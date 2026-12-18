import {
  FaceLandmarker,
  FilesetResolver,
} from "@mediapipe/tasks-vision";
import {
  cameraAxisInHeights,
  cameraOffset,
  LAPTOP_CALIBRATION,
  type DeviceCalibration,
} from "../deviceCalibration";

/** Smoothed head position relative to screen center (approximate meters). */
export interface HeadPosition {
  /** Right from screen center. */
  x: number;
  /** Up from screen center. */
  y: number;
  /** Toward the user (depth). */
  z: number;
  tracking: boolean;
}

/** Unscaled measurements in units of the preset's camera image axis. */
export interface EyeSample {
  x: number;
  y: number;
  span: number;
  aspect: number;
  frame: number;
}

/**
 * Monocular tracking uses a typical eye span, with face height as a fallback.
 */
export const FACE_TRACKER_CALIBRATION = {
  FACE_HEIGHT_METERS: 0.18,
  Z_MAX_METERS: 1.6,
} as const;

// MediaPipe's outer eye corners give a stable midpoint between the eyes.
export const EYE_CORNER_INDICES = [33, 263] as const;
const WASM_BASE = "/mediapipe/wasm/";
const MODEL_PATH = "/models/face_landmarker.task";

export class FaceTracker {
  eyeSample?: EyeSample;
  onDetection?: (
    video: HTMLVideoElement,
    landmarks: { x: number; y: number }[] | undefined,
    position: HeadPosition,
  ) => void;
  private landmarker: FaceLandmarker | null = null;
  private video: HTMLVideoElement;
  private stream: MediaStream | null = null;
  private lastTimestamp = 0;
  private smoothed: HeadPosition;
  private cameraOffset: { x: number; y: number };
  private initialized = false;

  constructor(
    video?: HTMLVideoElement,
    private device: DeviceCalibration = LAPTOP_CALIBRATION,
  ) {
    this.smoothed = { x: 0, y: 0, z: device.restingDistance, tracking: false };
    this.cameraOffset = cameraOffset(device, 0);
    this.video = video ?? document.createElement("video");
    this.video.setAttribute("playsinline", "");
    this.video.muted = true;
    this.video.autoplay = true;
    this.video.classList.add("tracking-video");
  }

  setCalibration(device: DeviceCalibration, angle: number): void {
    this.device = device;
    this.cameraOffset = cameraOffset(device, angle);
  }

  getVideoElement(): HTMLVideoElement {
    return this.video;
  }

  /** Latest smoothed head pose (read each frame after `update`). */
  getPosition(): HeadPosition {
    return { ...this.smoothed };
  }

  async start(): Promise<void> {
    await this.requestCamera();
    await this.initLandmarker();
    this.initialized = true;
  }

  private async requestCamera(): Promise<void> {
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error("Camera API is not available in this browser.");
    }
    this.stream = await navigator.mediaDevices.getUserMedia({
      video: {
        facingMode: "user",
        width: { ideal: 640 },
        height: { ideal: 480 },
        frameRate: { ideal: 60 },
      },
      audio: false,
    });
    this.video.srcObject = this.stream;
    await this.video.play();
  }

  private async initLandmarker(): Promise<void> {
    const fileset = await FilesetResolver.forVisionTasks(WASM_BASE);

    const baseOptions = {
      modelAssetPath: MODEL_PATH,
    };

    try {
      this.landmarker = await FaceLandmarker.createFromOptions(fileset, {
        baseOptions: { ...baseOptions, delegate: "GPU" },
        runningMode: "VIDEO",
        numFaces: 1,
        outputFaceBlendshapes: false,
        outputFacialTransformationMatrixes: false,
      });
    } catch {
      this.landmarker = await FaceLandmarker.createFromOptions(fileset, {
        baseOptions: { ...baseOptions, delegate: "CPU" },
        runningMode: "VIDEO",
        numFaces: 1,
        outputFaceBlendshapes: false,
        outputFacialTransformationMatrixes: false,
      });
    }
  }

  /**
   * Run detection on the current video frame. Call from the render loop.
   * @param timestampMs Monotonic time for VIDEO mode (e.g. performance.now()).
   */
  update(timestampMs: number): void {
    this.eyeSample = undefined;
    if (
      !this.initialized ||
      !this.landmarker ||
      this.video.readyState < 2 ||
      this.video.videoHeight === 0
    ) {
      return;
    }
    if (timestampMs <= this.lastTimestamp) {
      timestampMs = this.lastTimestamp + 1;
    }
    const elapsedMs = timestampMs - this.lastTimestamp;
    this.lastTimestamp = timestampMs;

    const result = this.landmarker.detectForVideo(this.video, timestampMs);
    const landmarks = result.faceLandmarks[0];
    if (!landmarks || landmarks.length === 0) {
      this.smoothed = { ...this.smoothed, tracking: false };
      this.onDetection?.(this.video, undefined, this.smoothed);
      return;
    }

    const raw = this.landmarksToMeters(
      landmarks,
      this.video.videoWidth / this.video.videoHeight,
    );
    // Smooth small landmark jitter, but shorten the time constant as motion
    // grows. Depth is noisier than X/Y, so give it less weight in the gate.
    const motion = Math.hypot(
      raw.x - this.smoothed.x,
      raw.y - this.smoothed.y,
      (raw.z - this.smoothed.z) * 0.5,
    );
    const timeConstant = this.device.smoothingMs / (1 + (motion / 0.003) ** 2);
    const a = this.smoothed.tracking && timeConstant > 0
      ? 1 - Math.exp(-elapsedMs / timeConstant)
      : 1;
    this.smoothed = {
      x: this.smoothed.x + a * (raw.x - this.smoothed.x),
      y: this.smoothed.y + a * (raw.y - this.smoothed.y),
      z: this.smoothed.z + a * (raw.z - this.smoothed.z),
      tracking: true,
    };
    this.onDetection?.(this.video, landmarks, this.smoothed);
  }

  private landmarksToMeters(
    landmarks: { x: number; y: number }[],
    videoAspect: number,
  ): Pick<HeadPosition, "x" | "y" | "z"> {
    const calibration = FACE_TRACKER_CALIBRATION;
    const [leftCorner, rightCorner] = EYE_CORNER_INDICES;
    const leftEye = landmarks[leftCorner];
    const rightEye = landmarks[rightCorner];
    let minX = 1;
    let maxX = 0;
    let minY = 1;
    let maxY = 0;
    for (const lm of landmarks) {
      minX = Math.min(minX, lm.x);
      maxX = Math.max(maxX, lm.x);
      minY = Math.min(minY, lm.y);
      maxY = Math.max(maxY, lm.y);
    }
    const faceHeight = Math.max(maxY - minY, 0.05);

    const eyeX = ((leftEye?.x ?? minX) + (rightEye?.x ?? maxX)) / 2;
    const eyeY = ((leftEye?.y ?? minY) + (rightEye?.y ?? maxY)) / 2;

    // Measure between visible eyes so cutting off the forehead or chin doesn't
    // make a close viewer look farther away. Convert both axes to image heights.
    const eyeSpan = leftEye && rightEye
      ? Math.hypot((leftEye.x - rightEye.x) * videoAspect, leftEye.y - rightEye.y)
      : 0;
    const imageScale = eyeSpan > 0
      ? eyeSpan / this.device.eyeSpan
      : faceHeight / calibration.FACE_HEIGHT_METERS;
    const { focalLength } = this.device.camera;
    const axis = cameraAxisInHeights(this.device.camera, videoAspect);
    if (eyeSpan > 0) {
      this.eyeSample = {
        x: (0.5 - eyeX) * videoAspect / axis,
        y: (0.5 - eyeY) / axis,
        span: eyeSpan / axis,
        aspect: videoAspect,
        frame: this.video.currentTime,
      };
    }
    const focalLengthInImageHeights = focalLength * axis;
    const z = Math.min(
      calibration.Z_MAX_METERS,
      Math.max(
        this.device.minDistance,
        focalLengthInImageHeights / imageScale,
      ),
    );
    const metersPerImageHeight = z / focalLengthInImageHeights;

    // Keep the guided calibration and depth based on both eyes. For a
    // monocular view use the selected eye's corners, not the moving iris.
    // MediaPipe 33 is the user's right outer corner in unmirrored video.
    const pair = this.device.viewingEye === "right" ? [33, 133]
      : this.device.viewingEye === "left" ? [263, 362] : null;
    const outer = pair && landmarks[pair[0]];
    const inner = pair && landmarks[pair[1]];
    const dx = outer && inner ? (outer.x + inner.x) / 2 - eyeX : 0;
    const dy = outer && inner ? (outer.y + inner.y) / 2 - eyeY : 0;
    const horizontalScale = videoAspect * metersPerImageHeight;
    // The raw webcam faces the viewer, so its horizontal axis is reversed.
    // Translate from the physical camera position to the display center.
    return {
      x: (this.cameraOffset.x + (0.5 - eyeX) * horizontalScale)
        * this.device.lateralScale - dx * horizontalScale,
      y: this.cameraOffset.y + (0.5 - eyeY - dy) * metersPerImageHeight,
      z,
    };
  }

  stop(): void {
    if (this.stream) {
      for (const track of this.stream.getTracks()) {
        track.stop();
      }
      this.stream = null;
    }
    this.video.srcObject = null;
    this.landmarker?.close();
    this.landmarker = null;
    this.initialized = false;
    this.smoothed = { ...this.smoothed, tracking: false };
  }
}
