import * as THREE from "three";
import { setupCalibration } from "./calibrationPanel";
import { attachCameraDebug } from "./cameraDebug";
import { chromePortraitInset, selectDeviceCalibration } from "./deviceCalibration";
import { createDiorama } from "./scene/Diorama";
import { FaceTracker } from "./tracking/FaceTracker";
import { HeadCoupledCamera } from "./view/HeadCoupledCamera";

const canvasEl = document.querySelector<HTMLCanvasElement>("#canvas");
const overlayEl = document.querySelector<HTMLDivElement>("#overlay");
const startBtnEl = document.querySelector<HTMLButtonElement>("#start-btn");
const overlayMessageEl = document.querySelector<HTMLParagraphElement>(
  "#overlay-message",
);
const trackingStatusEl = document.querySelector<HTMLDivElement>(
  "#tracking-status",
);
const trackingStatusTextEl = document.querySelector<HTMLSpanElement>(
  "#tracking-status-text",
);

if (!canvasEl || !overlayEl || !startBtnEl || !overlayMessageEl) {
  throw new Error("Missing required DOM elements");
}

const canvas = canvasEl;
const point = document.querySelector<HTMLElement>("#vanishing-point")!;
const showPoint = document.querySelector<HTMLInputElement>("#show-point")!;
const overlay = overlayEl;
const startBtn = startBtnEl;
const overlayMessage = overlayMessageEl;

const detected = selectDeviceCalibration(
  navigator.userAgent,
  window.screen.width,
  window.screen.height,
  window.devicePixelRatio,
);
const isChromeOnIPhone = /\bCriOS\//.test(navigator.userAgent);
const addressBarAtBottom = new URLSearchParams(location.search).get("addressBar") === "bottom";

let renderer: THREE.WebGLRenderer | null = null;
let faceTracker: FaceTracker | null = null;
let headCoupledCamera: HeadCoupledCamera | null = null;

let device = detected;
let scene: THREE.Scene;
const rooms = new Map<boolean, ReturnType<typeof createDiorama>>();
const updateReadout = setupCalibration(detected, selected => {
  device = selected;
  if (renderer && headCoupledCamera) {
    applyCalibration();
  }
});

function applyCalibration() {
  if (!renderer || !headCoupledCamera) return;
  const phone = !!device.phoneScreen;
  let room = rooms.get(phone);
  if (!room) {
    room = createDiorama(renderer, device);
    rooms.set(phone, room);
  }
  room.setWidth(device.display.width);
  scene = room.scene;
  // Only calibration changes can move the static room or its lights.
  renderer.shadowMap.needsUpdate = true;
  headCoupledCamera.restingDistance = device.restingDistance;
  onResize();
}

function onResize(): void {
  if (!renderer || !headCoupledCamera) return;
  const bounds = canvas.getBoundingClientRect();
  if (bounds.width <= 0 || bounds.height <= 0) return;
  renderer.setSize(bounds.width, bounds.height, false);

  const { display, phoneScreen } = device;
  const rotation = phoneScreen ? phoneRotation() : 0;
  faceTracker?.setCalibration(device, rotation);
  if (!phoneScreen) {
    headCoupledCamera.setViewportSize(
      bounds.width * display.width / (window.screen.width || bounds.width),
      bounds.height * display.height / (window.screen.height || bounds.height),
    );
    return;
  }

  // Use the device orientation, not the canvas aspect: toolbar space can
  // change the canvas aspect without physically rotating the front camera.
  const landscape = rotation % 180 !== 0;
  const screenWidth = landscape ? phoneScreen.height : phoneScreen.width;
  const screenHeight = landscape ? phoneScreen.width : phoneScreen.height;
  const metersPerPixelX = (landscape ? display.height : display.width) / screenWidth;
  const metersPerPixelY = (landscape ? display.width : display.height) / screenHeight;
  const viewport = window.visualViewport;
  const scale = viewport?.scale ?? 1;
  const visibleWidth = (viewport?.width ?? window.innerWidth) * scale;
  const visibleHeight = (viewport?.height ?? window.innerHeight) * scale;
  const insetLeft = (screenWidth - visibleWidth) / 2;
  const hiddenHeight = Math.max(0, screenHeight - visibleHeight);
  const insetTop = isChromeOnIPhone && !landscape
    ? chromePortraitInset(hiddenHeight, addressBarAtBottom)
    : hiddenHeight / 2;
  const canvasCenterX = insetLeft + (bounds.left + bounds.width / 2 - (viewport?.offsetLeft ?? 0)) * scale;
  const canvasCenterY = insetTop + (bounds.top + bounds.height / 2 - (viewport?.offsetTop ?? 0)) * scale;

  headCoupledCamera.setViewportSize(
    bounds.width * scale * metersPerPixelX,
    bounds.height * scale * metersPerPixelY,
    (canvasCenterX - screenWidth / 2) * metersPerPixelX,
    (screenHeight / 2 - canvasCenterY) * metersPerPixelY,
  );
}

function phoneRotation(): number {
  const angle = window.screen.orientation?.angle || window.orientation;
  if (angle) return (angle + 360) % 360;
  return window.matchMedia("(orientation: landscape)").matches ? 90 : 0;
}

function tick(): void {
  if (!renderer || !headCoupledCamera) return;
  const now = performance.now();
  faceTracker?.update(now);
  const head = faceTracker?.getPosition() ?? {
    x: 0,
    y: 0,
    z: device.restingDistance,
    tracking: false,
  };
  headCoupledCamera.updateFromHead(head, now);
  point.hidden = !showPoint.checked || !head.tracking;
  if (!point.hidden) {
    // Project the direction straight into the room (0, 0, -1, 0).
    const matrix = headCoupledCamera.camera.projectionMatrix.elements;
    point.style.left = `${50 * (1 - matrix[8])}%`;
    point.style.top = `${50 * (1 + matrix[9])}%`;
  }
  updateReadout(head, now, faceTracker?.eyeSample);
  if (trackingStatusEl && trackingStatusTextEl && faceTracker) {
    trackingStatusTextEl.textContent = head.tracking
      ? "Tracking"
      : "Searching for face…";
    trackingStatusEl.dataset.state = head.tracking ? "active" : "searching";
    trackingStatusEl.hidden = false;
  }
  renderer.render(scene, headCoupledCamera.camera);
  requestAnimationFrame(tick);
}

async function startExperience(): Promise<void> {
  overlay.classList.add("hidden");

  renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: false,
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.autoUpdate = false;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  headCoupledCamera = new HeadCoupledCamera(device.restingDistance);
  applyCalibration();

  window.addEventListener("resize", onResize);
  window.visualViewport?.addEventListener("resize", onResize);
  window.visualViewport?.addEventListener("scroll", onResize);
  window.screen.orientation?.addEventListener("change", onResize);
  tick();
}

function cameraErrorMessage(err: unknown): string {
  if (err instanceof DOMException) {
    switch (err.name) {
      case "NotAllowedError":
        return "Camera access was denied. Allow the camera in your browser (or site settings), then try again.";
      case "NotFoundError":
        return "No camera was found on this device.";
      case "NotReadableError":
        return "The camera is in use by another app or could not be opened.";
      case "SecurityError":
        return "Camera access requires a secure context. Open this page via localhost or HTTPS.";
      default:
        break;
    }
  }
  if (err instanceof Error) {
    return err.message;
  }
  return "Could not start the camera or face tracking. Check permissions and try again.";
}

function showOverlayError(message: string): void {
  overlay.classList.remove("hidden");
  overlayMessage.textContent = message;
  overlayMessage.classList.add("overlay-error");
  startBtn.disabled = false;
  if (trackingStatusEl) {
    trackingStatusEl.hidden = true;
  }
}

startBtn.addEventListener("click", async () => {
  startBtn.disabled = true;
  overlayMessage.textContent = "";
  overlayMessage.classList.remove("overlay-error");

  const videoEl = document.querySelector<HTMLVideoElement>("#tracking-video");
  faceTracker = new FaceTracker(videoEl ?? undefined, device);
  if (!videoEl && faceTracker.getVideoElement().parentElement === null) {
    document.body.appendChild(faceTracker.getVideoElement());
  }

  try {
    await faceTracker.start();
    attachCameraDebug(faceTracker);
    await startExperience();
  } catch (err) {
    faceTracker.stop();
    faceTracker = null;
    showOverlayError(cameraErrorMessage(err));
  }
});
