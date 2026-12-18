import type { EyeSample } from "./tracking/FaceTracker";

type Result = { span: number; fov: number; rest: number };

export function solveCalibration(
  first: EyeSample, second: EyeSample, distanceCm: number, travelMm: number,
): Result | string {
  if (first.aspect !== second.aspect) return "Camera rotated. Start over.";
  if (Math.abs(second.span / first.span - 1) > 0.06) {
    return "Distance or head angle changed. Keep your face parallel to the screen.";
  }
  // Dividing by apparent eye span cancels the unknown focal length and
  // compensates for small changes in distance between captures.
  const dx = Math.abs(second.x / second.span - first.x / first.span);
  const dy = Math.abs(second.y / second.span - first.y / first.span);
  if (dy > dx * 0.2) return "Too much vertical movement. Keep the screen level.";
  const span = travelMm / dx;
  if (!(span >= 50 && span <= 140)) return "Sideways travel didn't match. Check your marks and retry.";
  const focal = first.span * distanceCm * 10 / span;
  const fov = 360 / Math.PI * Math.atan(0.5 / focal);
  if (!(fov >= 20 && fov <= 140)) return "Check the measured distance and start over.";
  return { span, fov, rest: distanceCm };
}

function medianSample(samples: EyeSample[]): EyeSample {
  function median(key: "x" | "y" | "span") {
    const values = samples.map(s => s[key]).sort((a, b) => a - b);
    return values[Math.floor(values.length / 2)];
  }
  return { ...samples[0], x: median("x"), y: median("y"), span: median("span") };
}

export function setupGuide(panel: HTMLDialogElement, accept: (result: Result) => void) {
  const guide = panel.querySelector<HTMLDetailsElement>("#guide")!;
  const distance = guide.querySelector<HTMLInputElement>("#distance")!;
  const travel = guide.querySelector<HTMLInputElement>("#travel")!;
  const step = guide.querySelector<HTMLElement>("#guide-step")!;
  const progress = guide.querySelector<HTMLProgressElement>("#capture-progress")!;
  const capture = guide.querySelector<HTMLButtonElement>("#capture")!;
  const restart = guide.querySelector<HTMLButtonElement>("#restart-guide")!;
  let first: EyeSample | undefined;
  let result: Result | undefined;
  let samples: EyeSample[] = [];
  let timeout: number | undefined;

  function stopCapture() {
    window.clearTimeout(timeout);
    samples = [];
    progress.value = 0;
    progress.hidden = true;
    capture.disabled = false;
  }

  function reset() {
    stopCapture();
    first = result = undefined;
    distance.disabled = travel.disabled = false;
    restart.hidden = true;
    capture.textContent = "Capture center";
    step.textContent = "1 of 2 · Center the screen in front of your face. Hold still during capture.";
  }

  restart.onclick = reset;
  panel.addEventListener("close", reset);
  guide.ontoggle = () => { if (!guide.open) reset(); };
  window.addEventListener("orientationchange", reset);
  reset();

  capture.onclick = () => {
    if (result) {
      accept(result);
      reset();
      step.textContent = "Applied. Return to center and check that Z matches your measured distance in mm.";
      return;
    }
    if (!distance.reportValidity() || !travel.reportValidity()) return;
    distance.disabled = travel.disabled = capture.disabled = true;
    progress.hidden = restart.hidden = false;
    step.textContent = "Hold still…";
    timeout = window.setTimeout(() => {
      stopCapture();
      step.textContent = "No steady reading. Start the camera and keep both eyes visible, then retry.";
    }, 6500);
  };

  function update(sample?: EyeSample) {
    if (progress.hidden) return;
    if (!sample) {
      samples = [];
      progress.value = 0;
      step.textContent = "Waiting for both eyes…";
      return;
    }
    if (samples.at(-1)?.frame === sample.frame) return;
    samples.push(sample);
    const steady = samples.every(s => s.aspect === sample.aspect &&
      Math.abs(s.span / sample.span - 1) < 0.05 &&
      Math.hypot(s.x - sample.x, s.y - sample.y) < sample.span * 0.06);
    if (!steady) samples = [sample];
    progress.value = samples.length;
    step.textContent = "Hold still…";
    if (samples.length < progress.max) return;
    const reading = medianSample(samples);
    stopCapture();
    if (!first) {
      first = reading;
      step.textContent = `2 of 2 · Slide the screen ${travel.value} mm sideways. Keep your head still and don't turn the screen. On a laptop, shift your head instead.`;
      capture.textContent = "Capture side";
      return;
    }
    const estimate = solveCalibration(first, reading, distance.valueAsNumber, travel.valueAsNumber);
    if (typeof estimate === "string") {
      step.textContent = estimate;
      return;
    }
    result = estimate;
    step.textContent = `FOV ${result.fov.toFixed(1)}° · Eye span ${result.span.toFixed(1)} mm · Rest ${result.rest} cm. Applying sets sideways movement to 100%.`;
    capture.textContent = "Apply to active preset";
  }
  return { reset, update };
}
