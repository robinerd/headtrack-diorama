import { FaceLandmarker } from "@mediapipe/tasks-vision";
import { EYE_CORNER_INDICES, type FaceTracker } from "./tracking/FaceTracker";

export function attachCameraDebug(tracker: FaceTracker) {
  const toggle = document.querySelector<HTMLInputElement>("#show-camera")!;
  const preview = document.querySelector<HTMLElement>("#camera-debug")!;
  const canvas = preview.querySelector("canvas")!;
  const caption = preview.querySelector("figcaption")!;
  const context = canvas.getContext("2d");
  if (!context) {
    toggle.disabled = true;
    return;
  }
  const contours = [
    ...FaceLandmarker.FACE_LANDMARKS_FACE_OVAL,
    ...FaceLandmarker.FACE_LANDMARKS_LEFT_EYE,
    ...FaceLandmarker.FACE_LANDMARKS_RIGHT_EYE,
    ...FaceLandmarker.FACE_LANDMARKS_LIPS,
  ];

  // Draw the exact frame submitted to detection, mirroring video and points
  // together. The underlying tracking coordinates stay unmirrored.
  const draw: NonNullable<FaceTracker["onDetection"]> = (video, points, head) => {
    const { videoWidth: w, videoHeight: h } = video;
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    context.setTransform(-1, 0, 0, 1, w, 0);
    context.drawImage(video, 0, 0, w, h);
    if (!points) {
      caption.textContent = "No face detected";
      return;
    }
    const unit = Math.max(w, h) / 320;
    context.lineWidth = unit;
    context.strokeStyle = "#75ffdd";
    context.beginPath();
    for (const { start, end } of contours) {
      const a = points[start], b = points[end];
      context.moveTo(a.x * w, a.y * h);
      context.lineTo(b.x * w, b.y * h);
    }
    context.stroke();
    const a = points[EYE_CORNER_INDICES[0]], b = points[EYE_CORNER_INDICES[1]];
    context.strokeStyle = context.fillStyle = "#ffcf57";
    context.beginPath();
    context.moveTo(a.x * w, a.y * h);
    context.lineTo(b.x * w, b.y * h);
    context.stroke();
    for (const p of [a, b]) {
      context.beginPath();
      context.arc(p.x * w, p.y * h, 3 * unit, 0, Math.PI * 2);
      context.fill();
    }
    const span = Math.hypot((a.x - b.x) * w, (a.y - b.y) * h);
    caption.textContent = `${w}×${h} · eyes ${Math.round(span)} px\n` +
      `X ${Math.round(head.x * 1000)} Y ${Math.round(head.y * 1000)} Z ${Math.round(head.z * 1000)} mm`;
  };
  function sync() {
    preview.hidden = !toggle.checked;
    tracker.onDetection = toggle.checked ? draw : undefined;
    if (!toggle.checked) canvas.width = 0;
  }
  toggle.onchange = sync;
  preview.querySelector("button")!.onclick = () => {
    toggle.checked = false;
    sync();
  };
  sync();
}
