import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");

const required = [
  "public/models/face_landmarker.task",
  "public/mediapipe/wasm/vision_wasm_internal.js",
  "src/tracking/FaceTracker.ts",
  "src/view/HeadCoupledCamera.ts",
  "src/scene/Diorama.ts",
];

for (const rel of required) {
  const abs = path.join(root, rel);
  if (!fs.existsSync(abs)) {
    console.error(`smoke-check: missing ${rel}`);
    process.exit(1);
  }
}

console.log("smoke-check: vendored assets and core modules present");
