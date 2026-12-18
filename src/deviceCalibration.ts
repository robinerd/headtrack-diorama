export interface DeviceCalibration {
  id: string;
  name: string;
  eyeSpan: number;
  lateralScale: number;
  smoothingMs: number;
  viewingEye: "left" | "right" | "midpoint";
  display: { width: number; height: number };
  camera: {
    x: number;
    y: number;
    focalLength: number;
    focalLengthAxis: "height" | "long-edge";
  };
  restingDistance: number;
  minDistance: number;
  phoneScreen?: { width: number; height: number; pixelRatio: number };
}

export const LAPTOP_CALIBRATION: DeviceCalibration = {
  id: "laptop",
  name: "Laptop",
  eyeSpan: 0.09,
  lateralScale: 1,
  smoothingMs: 24,
  viewingEye: "midpoint",
  display: { width: 0.35, height: 0.22 },
  camera: { x: 0, y: 0.12, focalLength: 0.67, focalLengthAxis: "height" },
  restingDistance: 0.55,
  minDistance: 0.25,
};

const PHONE_CALIBRATIONS = [
  {
    id: "iphone13pro",
    name: "iPhone 13 / 13 Pro",
    eyeSpan: 0.09,
    lateralScale: 1,
    smoothingMs: 24,
    viewingEye: "midpoint",
    // iPhone 13 / 13 Pro display class. Apple: 1170 × 2532 pixels at 460 ppi.
    phoneScreen: { width: 390, height: 844, pixelRatio: 3 },
    display: { width: 1170 * 0.0254 / 460, height: 2532 * 0.0254 / 460 },
    // Approximate RGB selfie camera position and focal length in image units.
    camera: { x: -0.008, y: 0.064, focalLength: 0.67, focalLengthAxis: "long-edge" },
    restingDistance: 0.35,
    minDistance: 0.18,
  },
] as const satisfies readonly DeviceCalibration[];

export const DEVICE_PRESETS: readonly DeviceCalibration[] = [
  ...PHONE_CALIBRATIONS, LAPTOP_CALIBRATION,
];

export function cameraAxisInHeights(camera: DeviceCalibration["camera"], aspect: number) {
  return camera.focalLengthAxis === "long-edge" ? Math.max(1, aspect) : 1;
}

export function cameraAngles(camera: DeviceCalibration["camera"], aspect: number) {
  const focal = camera.focalLength * cameraAxisInHeights(camera, aspect);
  const degrees = (length: number) => 360 / Math.PI * Math.atan(length / (2 * focal));
  return { horizontal: degrees(aspect), vertical: degrees(1) };
}

export function selectDeviceCalibration(
  userAgent: string,
  screenWidth: number,
  screenHeight: number,
  pixelRatio: number,
): DeviceCalibration {
  if (!/\biPhone\b/.test(userAgent)) return LAPTOP_CALIBRATION;
  return PHONE_CALIBRATIONS.find(({ phoneScreen }) =>
    phoneScreen.width === Math.min(screenWidth, screenHeight) &&
    phoneScreen.height === Math.max(screenWidth, screenHeight) &&
    phoneScreen.pixelRatio === pixelRatio
  ) ?? LAPTOP_CALIBRATION;
}

export function cameraOffset(calibration: DeviceCalibration, angle: number) {
  const { x, y } = calibration.camera;
  switch (angle) {
    case 90: return { x: -y, y: x };
    case 180: return { x: -x, y: -y };
    case 270: return { x: y, y: -x };
    default: return { x, y };
  }
}

export function chromePortraitInset(
  hiddenHeight: number,
  addressBarAtBottom: boolean,
): number {
  // The iPhone 13 Pro Chrome screenshot puts the page between y=101 and
  // y=776 on an 844-point screen. Scale the toolbar split if the bars shrink.
  const statusBar = Math.min(47, hiddenHeight);
  const toolbarHeight = Math.max(0, hiddenHeight - statusBar - 34);
  return statusBar + (addressBarAtBottom ? 0 : Math.min(54, toolbarHeight * 54 / 88));
}
