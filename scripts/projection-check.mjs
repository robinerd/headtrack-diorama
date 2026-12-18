import assert from "node:assert/strict";
import { Vector3 } from "three";
import { createServer } from "vite";

const vite = await createServer({
  configFile: false,
  server: { middlewareMode: true, ws: false, watch: null },
});

try {
  const { HeadCoupledCamera } = await vite.ssrLoadModule("/src/view/HeadCoupledCamera.ts");
  const view = new HeadCoupledCamera(0.35);
  const halfWidth = 0.0323;
  const halfHeight = 0.055;
  for (const centerY of [-0.0011, 0.007]) {
    view.setViewportSize(2 * halfWidth, 2 * halfHeight, 0, centerY);
    for (const [x, y, z] of [[0, 0, 0.35], [0.06, -0.03, 0.23], [-0.045, 0.07, 0.48]]) {
      view.updateFromHead({ x, y, z, tracking: true }, 16);
      view.camera.updateMatrixWorld();
      for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
        const corner = new Vector3(sx * halfWidth, centerY + sy * halfHeight, 0);
        assert.ok(corner.project(view.camera).distanceTo(new Vector3(sx, sy, -1)) < 1e-9,
          "glass moved");
      }
      // Reconstruct a sight line from the measured eye through the rendered
      // pixel. It must hit the same world point at every viewing position.
      const eye = new Vector3(x, y, z);
      for (const point of [
        new Vector3(0.02, -0.025, -0.02),
        new Vector3(-0.012, -0.016, -0.068),
        new Vector3(0.004, 0.015, -0.103),
      ]) {
        const pixel = point.clone().project(view.camera);
        const glass = new Vector3(pixel.x * halfWidth, centerY + pixel.y * halfHeight, 0);
        const hit = eye.clone().lerp(glass, (z - point.z) / z);
        assert.ok(hit.distanceTo(point) < 1e-9, "rendered ray missed stationary object");
      }
    }
  }
  console.log("Projection: four fixed corners and stationary room across eye poses");
} finally {
  await vite.close();
}
