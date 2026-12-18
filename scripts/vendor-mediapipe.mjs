/**
 * Copies MediaPipe vision WASM from node_modules and downloads face_landmarker.task
 * into public/ for same-origin runtime loading (no CDN at runtime).
 *
 * Re-run after upgrading @mediapipe/tasks-vision: npm run vendor:mediapipe
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(__dirname, "..");

const wasmSrc = path.join(
  root,
  "node_modules",
  "@mediapipe",
  "tasks-vision",
  "wasm",
);
const wasmDest = path.join(root, "public", "mediapipe", "wasm");
const modelDest = path.join(root, "public", "models", "face_landmarker.task");

const MODEL_URL =
  "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task";

function copyDir(src, dest) {
  fs.mkdirSync(dest, { recursive: true });
  for (const name of fs.readdirSync(src)) {
    const from = path.join(src, name);
    const to = path.join(dest, name);
    if (fs.statSync(from).isDirectory()) {
      copyDir(from, to);
    } else {
      fs.copyFileSync(from, to);
    }
  }
}

if (!fs.existsSync(wasmSrc)) {
  console.error("Missing @mediapipe/tasks-vision — run npm install first.");
  process.exit(1);
}

console.log("Copying WASM to public/mediapipe/wasm …");
copyDir(wasmSrc, wasmDest);

if (!fs.existsSync(modelDest)) {
  console.log("Downloading face_landmarker.task …");
  const res = await fetch(MODEL_URL);
  if (!res.ok) {
    console.error(`Model download failed: ${res.status} ${res.statusText}`);
    process.exit(1);
  }
  fs.mkdirSync(path.dirname(modelDest), { recursive: true });
  const buf = Buffer.from(await res.arrayBuffer());
  fs.writeFileSync(modelDest, buf);
  console.log(`Wrote ${modelDest} (${buf.length} bytes)`);
} else {
  console.log("Model already present, skipping download.");
}

console.log("MediaPipe assets vendored.");
