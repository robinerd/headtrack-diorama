import * as THREE from "three";
import type { HeadPosition } from "../tracking/FaceTracker";
import { LAPTOP_CALIBRATION } from "../deviceCalibration";

const MIN_EYE_DISTANCE_METERS = 0.1;
const FAR_CLIP_METERS = 8;

/** Lerp speed toward default when `tracking` is false (1/s). */
const LOST_TRACKING_EASE = 1.2;

/**
 * Off-axis / head-coupled perspective: eye in front of the screen plane (z = 0),
 * scene in negative Z (“through the window”).
 */
export class HeadCoupledCamera {
  readonly camera: THREE.PerspectiveCamera;

  private appliedX = 0;
  private appliedY = 0;
  private appliedZ: number;
  private lastUpdateMs = 0;
  private viewportWidth = LAPTOP_CALIBRATION.display.width;
  private viewportHeight = LAPTOP_CALIBRATION.display.height;
  private viewportCenterX = 0;
  private viewportCenterY = 0;

  constructor(public restingDistance = LAPTOP_CALIBRATION.restingDistance) {
    this.appliedZ = restingDistance;
    this.camera = new THREE.PerspectiveCamera(50, 1, this.appliedZ, FAR_CLIP_METERS);
    this.camera.position.z = restingDistance;
    this.rebuildProjection();
  }

  /** Canvas size and center in meters, relative to the center of the display. */
  setViewportSize(widthMeters: number, heightMeters: number, centerX = 0, centerY = 0): void {
    if (widthMeters <= 0 || heightMeters <= 0) return;
    this.viewportWidth = widthMeters;
    this.viewportHeight = heightMeters;
    this.viewportCenterX = centerX;
    this.viewportCenterY = centerY;
    this.rebuildProjection();
  }

  /**
   * Drive camera from smoothed head pose (meters, screen-relative).
   * When tracking is lost, eases toward the center at the device's resting distance.
   */
  updateFromHead(head: HeadPosition, timestampMs: number): void {
    const dt =
      this.lastUpdateMs > 0
        ? Math.min(0.1, (timestampMs - this.lastUpdateMs) / 1000)
        : 1 / 60;
    this.lastUpdateMs = timestampMs;

    let targetX = head.x;
    let targetY = head.y;
    // All three coordinates must describe the same physical viewpoint.
    let targetZ = head.z;

    if (!head.tracking) {
      const t = 1 - Math.exp(-LOST_TRACKING_EASE * dt);
      targetX = this.appliedX * (1 - t);
      targetY = this.appliedY * (1 - t);
      targetZ = this.appliedZ + t * (this.restingDistance - this.appliedZ);
    }

    this.appliedX = targetX;
    this.appliedY = targetY;
    this.appliedZ = Math.max(MIN_EYE_DISTANCE_METERS, targetZ);

    this.camera.position.set(this.appliedX, this.appliedY, this.appliedZ);
    this.rebuildProjection();
  }

  private rebuildProjection(): void {
    const halfWidth = this.viewportWidth / 2;
    const halfHeight = this.viewportHeight / 2;
    const centerX = this.viewportCenterX - this.appliedX;
    const centerY = this.viewportCenterY - this.appliedY;
    // The display itself is the near plane: its edges stay fixed as the eye
    // moves, and only geometry on or behind the glass can be rendered.
    this.camera.near = this.appliedZ;
    this.camera.projectionMatrix.makePerspective(
      centerX - halfWidth,
      centerX + halfWidth,
      centerY + halfHeight,
      centerY - halfHeight,
      this.camera.near,
      this.camera.far,
    );
    this.camera.projectionMatrixInverse
      .copy(this.camera.projectionMatrix)
      .invert();
  }
}
