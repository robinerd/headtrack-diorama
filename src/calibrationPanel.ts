import { cameraAngles, DEVICE_PRESETS, type DeviceCalibration } from "./deviceCalibration";
import { setupGuide } from "./guidedCalibration";
import type { EyeSample, HeadPosition } from "./tracking/FaceTracker";

const selectionKey = "diorama.activePreset";
const presetKey = (id: string) => `diorama.calibration.v1.${id}`;

function read(key: string) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function setupCalibration(
  detected: DeviceCalibration,
  apply: (device: DeviceCalibration) => void,
) {
  const panel = document.querySelector<HTMLDialogElement>("#calibration")!;
  const selector = panel.querySelector<HTMLSelectElement>("#preset")!;
  const fields = panel.querySelector<HTMLElement>("#measurements")!;
  const status = panel.querySelector<HTMLElement>("#save-state")!;
  const slider = panel.querySelector<HTMLInputElement>("#lateral")!;
  const gain = panel.querySelector<HTMLOutputElement>("#gain")!;
  const smoothing = panel.querySelector<HTMLInputElement>("#smoothing")!;
  const smoothingValue = panel.querySelector<HTMLOutputElement>("#smoothing-value")!;
  const position = panel.querySelector<HTMLElement>("#eye-position")!;
  const viewingEye = panel.querySelector<HTMLSelectElement>("#viewing-eye")!;
  const angles = panel.querySelector<HTMLElement>("#camera-angles")!;
  const edits = new Map<string, Record<string, number>>();
  let device: DeviceCalibration;

  const preview = document.querySelector<HTMLElement>("#camera-debug")!;
  const previewHome = preview.parentElement!;
  document.querySelector("#calibrate")!.addEventListener("click", () => {
    panel.querySelector(".debug-toggle")!.after(preview);
    panel.showModal();
  });
  panel.addEventListener("close", () => previewHome.append(preview));
  panel.querySelector("#close-calibration")!.addEventListener("click", () => panel.close());
  panel.addEventListener("click", event => {
    if (event.target === panel && event.clientX < panel.getBoundingClientRect().left) panel.close();
  });
  panel.querySelector("#detected")!.textContent = detected.phoneScreen
    ? `Screen match: ${detected.name}`
    : "No phone match · Laptop fallback";
  selector.add(new Option(`Auto · ${detected.name}`, "auto"));
  for (const preset of DEVICE_PRESETS) {
    selector.add(new Option(preset.name, preset.id));
    let saved;
    try {
      saved = JSON.parse(read(presetKey(preset.id)) ?? "{}");
    } catch {
      saved = {};
    }
    edits.set(preset.id, saved && typeof saved === "object" && !Array.isArray(saved) ? saved : {});
  }
  selector.value = read(selectionKey) ?? "auto";
  if (!selector.value) selector.value = "auto";

  function save() {
    apply(device);
    try {
      localStorage.setItem(selectionKey, selector.value);
      localStorage.setItem(presetKey(device.id), JSON.stringify(edits.get(device.id)));
      status.textContent = `Saved locally · ${device.name}`;
    } catch {
      status.textContent = "Storage unavailable · changes apply for this visit.";
    }
  }

  function populate() {
    const preset = DEVICE_PRESETS.find(p => p.id === selector.value) ?? detected;
    device = { ...preset, camera: { ...preset.camera }, display: { ...preset.display } };
    const values = edits.get(device.id)!;
    viewingEye.value = values.eye === 1 || values.eye === 2 ? String(values.eye) : "0";
    const eyeChoice = () => viewingEye.value === "1" ? "left" : viewingEye.value === "2" ? "right" : "midpoint";
    device.viewingEye = eyeChoice();
    viewingEye.onchange = () => {
      values.eye = Number(viewingEye.value);
      device.viewingEye = eyeChoice();
      save();
    };
    fields.replaceChildren();
    status.textContent = `Edits apply to ${device.name} on this browser.`;

    function bind(input: HTMLInputElement, key: string, initial: number, set: (n: number) => void) {
      const saved = values[key];
      let current = Number.isFinite(saved) && saved >= Number(input.min) && saved <= Number(input.max)
        ? saved : initial;
      input.value = String(Number(current.toFixed(2)));
      set(current);
      input.oninput = () => {
        if (!input.validity.valid || !Number.isFinite(input.valueAsNumber)) return;
        current = input.valueAsNumber;
        values[key] = current;
        set(current);
        save();
      };
      input.onblur = () => { input.value = String(Number(current.toFixed(2))); };
    }
    function number(key: string, label: string, initial: number, min: number, max: number,
      set: (n: number) => void) {
      const row = document.createElement("label");
      const input = document.createElement("input");
      input.type = "number";
      input.step = "any";
      input.min = String(min);
      input.max = String(max);
      row.append(label, input);
      fields.append(row);
      bind(input, key, initial, set);
    }
    function group(title: string, description: string) {
      const heading = document.createElement("h3");
      const hint = document.createElement("p");
      heading.textContent = title;
      hint.textContent = description;
      fields.append(heading, hint);
    }

    bind(slider, "sideways", preset.lateralScale * 100, n => {
      gain.value = `${n}%`;
      device.lateralScale = n / 100;
    });
    bind(smoothing, "smoothingMs", preset.smoothingMs, n => {
      smoothingValue.value = n ? `${n} ms` : "Off";
      device.smoothingMs = n;
    });
    const axis = preset.camera.focalLengthAxis === "long-edge" ? "long edge" : "height";
    group("Front camera", `FOV along the image ${axis}. Offsets from screen center: right and up are positive${preset.phoneScreen ? " in portrait" : ""}.`);
    const focal = document.createElement("p");
    number("fov", `FOV · ${axis} (°)`, 360 / Math.PI * Math.atan(0.5 / preset.camera.focalLength),
      20, 140, n => {
        device.camera.focalLength = 0.5 / Math.tan(n * Math.PI / 360);
        focal.textContent = `Focal length: ${device.camera.focalLength.toFixed(3)} × image ${axis}`;
      });
    fields.append(focal);
    number("x", "Camera X (mm)", preset.camera.x * 1000, -500, 500, n => device.camera.x = n / 1000);
    number("y", "Camera Y (mm)", preset.camera.y * 1000, -500, 500, n => device.camera.y = n / 1000);
    group("Viewer", "Measure eye span from outer corner to outer corner, not pupil to pupil.");
    number("span", "Eye span (mm)", preset.eyeSpan * 1000, 50, 140, n => device.eyeSpan = n / 1000);
    number("rest", "Rest distance (cm)", preset.restingDistance * 100, 10, 160, n => device.restingDistance = n / 100);
    number("near", "Minimum (cm)", preset.minDistance * 100, 10, 100, n => device.minDistance = n / 100);
    group("Display", `Full lit screen${device.phoneScreen ? " in portrait" : ""}, including the area behind browser bars.`);
    number("width", "Width (mm)", preset.display.width * 1000, 30, 1200, n => device.display.width = n / 1000);
    number("height", "Height (mm)", preset.display.height * 1000, 30, 1200, n => device.display.height = n / 1000);
  }

  const guide = setupGuide(panel, result => {
    Object.assign(edits.get(device.id)!, result, { sideways: 100 });
    populate();
    save();
  });
  selector.onchange = () => { guide.reset(); populate(); save(); };
  panel.querySelector("#reset-preset")!.addEventListener("click", () => {
    guide.reset();
    edits.set(device.id, {});
    populate();
    save();
  });
  populate();
  apply(device!);

  let lastReadout = 0;
  return (head: HeadPosition, now: number, sample?: EyeSample) => {
    if (!panel.open) return;
    guide.update(sample);
    if (now - lastReadout < 100) return;
    lastReadout = now;
    if (sample) {
      const { horizontal, vertical } = cameraAngles(device.camera, sample.aspect);
      angles.textContent = `Camera FOV · ${horizontal.toFixed(1)}° H × ${vertical.toFixed(1)}° V`;
    } else {
      angles.textContent = "";
    }
    position.textContent = head.tracking
      ? `X ${Math.round(head.x * 1000)}   Y ${Math.round(head.y * 1000)}   Z ${Math.round(head.z * 1000)}`
      : "Waiting for tracking";
  };
}
