# Headtrack Diorama

Fullscreen browser diorama with **local** head tracking: your laptop webcam drives an off-axis Three.js camera so a small interior feels like a window into another room. The 3D view is the experience — the webcam is never shown as the main view.

## Host (Tailscale HTTPS)

Primary URL (camera needs a secure context):

**https://robin-ny1.tail2ecdfd.ts.net:4189/**

The tailnet URL serves the production build through Vite on `127.0.0.1:5173`. To reproduce the setup, start the preview in one terminal:

```bash
npm install
npm run build
npm run preview -- --host 127.0.0.1 --port 5173 --strictPort
```

In another terminal:

```bash
tailscale serve --bg --https=4189 http://127.0.0.1:5173
```

Then open the URL above on your tailnet and click **Allow camera & enter**. For local development, use `npm run dev` in place of `npm run preview`.

Optional CI-style check (TypeScript + vendored asset paths, no camera):

```bash
npm run smoke
```

## Privacy & offline behavior

- Webcam frames stay in the browser process. Nothing is uploaded to a vision API or third-party analytics endpoint.
- Face Landmarker **model** (`.task`) and MediaPipe **WASM** are copied into `public/` and loaded same-origin at runtime — no Google CDN fetch when you use the app.
- After the first load, the app can run offline as long as cached assets and the vendored model are present.

## Vendored MediaPipe assets

After `npm install`, `postinstall` runs `scripts/vendor-mediapipe.mjs`, which:

1. Copies `@mediapipe/tasks-vision/wasm` → `public/mediapipe/wasm/`.
2. Downloads `face_landmarker.task` → `public/models/` (skipped if the file already exists; uses Google storage **only at install/vendor time**, not at runtime).

Refresh manually: `npm run vendor:mediapipe`. For air-gapped installs, copy a pre-downloaded `face_landmarker.task` into `public/models/` before running.

## Tuning parallax

Physical display size and front-camera defaults live in `src/deviceCalibration.ts`. The app uses the iPhone 13 / 13 Pro preset for iPhones reporting a 390 × 844 CSS-pixel display at 3× density (about 64.6 × 139.8 mm). Browsers don't expose the exact iPhone model, so other iPhones with the same display signature share the preset. The fallback is a 350 × 220 mm laptop display.

On the iPhone, the aperture follows the visible canvas as Chrome's toolbars change size. Chrome doesn't expose the screen position of its toolbars, so the app estimates the inset assuming a top address bar. If you've moved the address bar to the bottom, open `/?addressBar=bottom`. On laptops, use fullscreen at 100% zoom for best alignment; smaller browser windows are treated as centered on the display.

Open **Calibrate** to see the screen match and select a preset. Auto edits the matched preset. Changes apply immediately and are stored in this browser; **Reset this preset** restores only the active preset.

For **Guided calibration**, start tracking and measure the distance from your eyes to the screen. Mark two positions a known distance apart on a table (a standard bank card is 85.6 mm long). Capture the centered view, then slide the phone sideways between the marks without tilting it or moving your head. Capture again and review the estimated camera field of view and eye span before applying. This also sets the resting distance and returns sideways movement to 100%.

The selfie camera position and field of view are estimates. The phone preset uses the long edge of the video frame; the laptop preset uses its height. Eye span is the distance between the outer eye corners. If a measured 50 mm sideways movement changes the X readout by 60 mm at 100%, try **Sideways movement** at 85%. This adjusts only X.

Enable **Camera + landmarks** to see the mirrored camera frame, face outline, measured eye span in pixels and the tracked coordinates in millimeters. The preview stays on screen after closing the panel. Tap × to hide it. Video stays on the device.

## Status (v1)

- **S1:** Vite + TypeScript + Three.js shell, fullscreen canvas, start overlay.
- **S2:** MediaPipe Face Landmarker (`src/tracking/FaceTracker.ts`), vendored WASM/model, smoothed head XYZ.
- **S3:** Off-axis head-coupled camera (`src/view/HeadCoupledCamera.ts`).
- **S4:** Interior diorama (`src/scene/Diorama.ts`) — PBR materials, lights, PMREM environment.
- **S5:** UX copy, error paths, README, build/smoke checks.

## Manual smoke (human)

In Chromium, grant camera access and hold the display still. Look through one eye and lean sideways to see around foreground objects. Lean closer: the opening should reveal more of the room, with the rim fixed to the glass. Objects behind the glass occupy fewer pixels as you approach, even though they take up more of your field of view. Deny camera access and check that the overlay shows a clear error and **Allow camera & enter** works again after fixing permissions.
