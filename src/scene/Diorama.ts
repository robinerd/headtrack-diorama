import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import type { DeviceCalibration } from "../deviceCalibration";

function makeWoodGrainTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    return new THREE.CanvasTexture(canvas);
  }

  ctx.fillStyle = "#6b4f3a";
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 48; i++) {
    const y = (i / 48) * size;
    const wobble = Math.sin(i * 0.7) * 3;
    ctx.strokeStyle = `rgba(40, 28, 18, ${0.08 + (i % 3) * 0.04})`;
    ctx.lineWidth = 1 + (i % 2);
    ctx.beginPath();
    ctx.moveTo(0, y + wobble);
    ctx.bezierCurveTo(
      size * 0.33,
      y + wobble + 2,
      size * 0.66,
      y + wobble - 2,
      size,
      y + wobble,
    );
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4, 4);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeWallTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    return new THREE.CanvasTexture(canvas);
  }

  ctx.fillStyle = "#e8e0d4";
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 800; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const a = 0.02 + Math.random() * 0.04;
    ctx.fillStyle = `rgba(120, 110, 100, ${a})`;
    ctx.fillRect(x, y, 1, 1);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Interior diorama behind the screen plane (open front at z = 0, room in −Z).
 */
export function createDiorama(
  renderer: THREE.WebGLRenderer,
  device: DeviceCalibration,
) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x1a1816);

  // Fit the model to the physical panel once. Browser bars and rotation crop
  // the view through the glass rather than resizing the furniture.
  const roomW = 0.35;
  const phone = !!device.phoneScreen;
  const roomH = phone ? 0.51 : 0.319;
  const roomD = phone ? 0.56 : 0.42;
  const halfW = roomW / 2;
  const halfH = roomH / 2;

  const woodTex = makeWoodGrainTexture();
  const wallTex = makeWallTexture();

  if (phone) {
    // A narrow lip at the glass gives a stationary reference for parallax.
    // Extend the surround beyond the opening so oblique views stay enclosed.
    const casing = new THREE.Shape();
    casing.moveTo(-1, -1);
    casing.lineTo(1, -1);
    casing.lineTo(1, 1);
    casing.lineTo(-1, 1);
    casing.closePath();
    const opening = new THREE.Path();
    const x = halfW - 0.012;
    const y = halfH - 0.014;
    opening.moveTo(-x, -y);
    opening.lineTo(-x, y);
    opening.lineTo(x, y);
    opening.lineTo(x, -y);
    opening.closePath();
    casing.holes.push(opening);
    const rim = new THREE.Mesh(
      new THREE.ExtrudeGeometry(casing, {
        depth: 0.018, bevelSize: 0.003, bevelThickness: 0.003, bevelSegments: 2,
      }),
      new THREE.MeshStandardMaterial({ color: 0x68442d, roughness: 0.56 }),
    );
    rim.position.z = -0.022;
    scene.add(rim);
  }

  // FrontSide only — DoubleSide on zero-thickness planes z-fights with itself.
  const wallPaint = new THREE.MeshStandardMaterial({
    map: wallTex,
    color: 0xf2ebe0,
    roughness: 0.92,
    metalness: 0,
    side: THREE.FrontSide,
  });

  const floorMat = new THREE.MeshStandardMaterial({
    map: woodTex,
    color: 0x8b6b4f,
    roughness: 0.55,
    metalness: 0.02,
    side: THREE.FrontSide,
  });

  const ceilingMat = new THREE.MeshStandardMaterial({
    color: 0xf5f0ea,
    roughness: 0.95,
    metalness: 0,
    side: THREE.FrontSide,
  });

  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(roomW, roomD),
    floorMat,
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(0, -halfH, -roomD / 2);
  floor.receiveShadow = true;
  scene.add(floor);

  const ceiling = new THREE.Mesh(
    new THREE.PlaneGeometry(roomW, roomD),
    ceilingMat,
  );
  ceiling.rotation.x = Math.PI / 2;
  ceiling.position.set(0, halfH, -roomD / 2);
  scene.add(ceiling);

  // Window opening: cut a hole in the back wall so the pane never shares a depth plane.
  const windowW = roomW * 0.42;
  const windowH = roomH * 0.38;
  const windowCx = -halfW * 0.35;
  const windowCy = halfH * 0.22;
  const winHalfW = windowW / 2;
  const winHalfH = windowH / 2;

  const backWallShape = new THREE.Shape();
  backWallShape.moveTo(-halfW, -halfH);
  backWallShape.lineTo(halfW, -halfH);
  backWallShape.lineTo(halfW, halfH);
  backWallShape.lineTo(-halfW, halfH);
  backWallShape.lineTo(-halfW, -halfH);

  const windowHole = new THREE.Path();
  windowHole.moveTo(windowCx - winHalfW, windowCy - winHalfH);
  windowHole.lineTo(windowCx + winHalfW, windowCy - winHalfH);
  windowHole.lineTo(windowCx + winHalfW, windowCy + winHalfH);
  windowHole.lineTo(windowCx - winHalfW, windowCy + winHalfH);
  windowHole.closePath();
  backWallShape.holes.push(windowHole);

  // Thick back wall (extruded) so the opening has real depth — no thin-plane flicker.
  const wallThickness = 0.028;
  const backWallGeom = new THREE.ExtrudeGeometry(backWallShape, {
    depth: wallThickness,
    bevelEnabled: false,
  });
  const backWall = new THREE.Mesh(backWallGeom, wallPaint);
  // Extrude goes +Z; place so the interior face sits at z = -roomD.
  backWall.position.set(0, 0, -roomD - wallThickness);
  backWall.receiveShadow = true;
  scene.add(backWall);

  const leftWall = new THREE.Mesh(
    new THREE.PlaneGeometry(roomD, roomH),
    wallPaint,
  );
  leftWall.rotation.y = Math.PI / 2;
  leftWall.position.set(-halfW, 0, -roomD / 2);
  leftWall.receiveShadow = true;
  scene.add(leftWall);

  const rightWall = new THREE.Mesh(
    new THREE.PlaneGeometry(roomD, roomH),
    wallPaint,
  );
  rightWall.rotation.y = -Math.PI / 2;
  rightWall.position.set(halfW, 0, -roomD / 2);
  rightWall.receiveShadow = true;
  scene.add(rightWall);

  // Sky pane fully behind the wall slab (outside). Use a box, not a plane.
  const windowLightMat = new THREE.MeshStandardMaterial({
    color: 0xdce8f5,
    emissive: new THREE.Color(0xa8c8e8),
    emissiveIntensity: 0.85,
    roughness: 0.35,
    metalness: 0,
    side: THREE.FrontSide,
  });
  const windowPane = new THREE.Mesh(
    new THREE.BoxGeometry(windowW * 1.04, windowH * 1.04, 0.01),
    windowLightMat,
  );
  windowPane.position.set(
    windowCx,
    windowCy,
    -roomD - wallThickness - 0.02,
  );
  scene.add(windowPane);

  // Frame entirely inside the room — gap after the wall face, no shared planes.
  const windowFrameMat = new THREE.MeshStandardMaterial({
    color: 0x3a342e,
    roughness: 0.7,
    metalness: 0.05,
  });
  const frameDepth = 0.018;
  const frameThick = 0.014;
  const frameZ = -roomD + 0.012 + frameDepth / 2;
  // Top/bottom span full width; sides sit between them (no corner volume overlap).
  const frameParts: Array<[number, number, number, number]> = [
    [windowCx, windowCy + winHalfH + frameThick / 2, windowW + frameThick * 2, frameThick],
    [windowCx, windowCy - winHalfH - frameThick / 2, windowW + frameThick * 2, frameThick],
    [windowCx - winHalfW - frameThick / 2, windowCy, frameThick, windowH],
    [windowCx + winHalfW + frameThick / 2, windowCy, frameThick, windowH],
  ];
  for (const [fx, fy, fw, fh] of frameParts) {
    const part = new THREE.Mesh(
      new THREE.BoxGeometry(fw, fh, frameDepth),
      windowFrameMat,
    );
    part.position.set(fx, fy, frameZ);
    scene.add(part);
  }

  const deskMat = new THREE.MeshStandardMaterial({
    color: 0x5c4030,
    roughness: 0.48,
    metalness: 0.04,
  });
  const deskHeight = phone ? 0.16 : 0.094;
  const deskThickness = 0.018;
  const legHeight = deskHeight - deskThickness / 2;
  const deskTop = new THREE.Mesh(
    new THREE.BoxGeometry(roomW * 0.62, deskThickness, roomD * 0.28),
    deskMat,
  );
  deskTop.position.set(0.02, -halfH + deskHeight, -roomD * (phone ? 0.66 : 0.57));
  deskTop.castShadow = true;
  deskTop.receiveShadow = true;
  scene.add(deskTop);

  const legGeo = new THREE.BoxGeometry(0.02, legHeight, 0.02);
  for (const [lx, lz] of [
    [-0.09, -0.04],
    [0.09, -0.04],
    [-0.09, 0.04],
    [0.09, 0.04],
  ] as const) {
    const leg = new THREE.Mesh(legGeo, deskMat);
    leg.position.set(
      deskTop.position.x + lx,
      -halfH + legHeight / 2,
      deskTop.position.z + lz,
    );
    leg.castShadow = true;
    scene.add(leg);
  }

  const chairSeat = new THREE.Mesh(
    new THREE.BoxGeometry(0.1, 0.025, 0.1),
    new THREE.MeshStandardMaterial({
      color: 0x3d4a5c,
      roughness: 0.88,
      metalness: 0.05,
    }),
  );
  const seatHeight = deskHeight * 0.54;
  chairSeat.position.set(-0.1, -halfH + seatHeight, -roomD * 0.28);
  chairSeat.castShadow = true;
  scene.add(chairSeat);

  const chairLegHeight = seatHeight - 0.0125;
  const chairLeg = new THREE.BoxGeometry(0.011, chairLegHeight, 0.011);
  for (const x of [-0.038, 0.038]) {
    for (const z of [-0.038, 0.038]) {
      const leg = new THREE.Mesh(chairLeg, deskMat);
      leg.position.set(chairSeat.position.x + x, -halfH + chairLegHeight / 2, chairSeat.position.z + z);
      leg.castShadow = true;
      scene.add(leg);
    }
  }

  const chairBack = new THREE.Mesh(
    new THREE.BoxGeometry(0.1, 0.09, 0.02),
    chairSeat.material,
  );
  chairBack.position.set(-0.1, chairSeat.position.y + 0.0575, chairSeat.position.z + 0.04);
  chairBack.castShadow = true;
  scene.add(chairBack);

  const potMat = new THREE.MeshPhysicalMaterial({
    color: 0xc4785a,
    roughness: 0.35,
    metalness: 0,
    clearcoat: 0.4,
    clearcoatRoughness: 0.25,
  });
  const pot = new THREE.Mesh(
    new THREE.CylinderGeometry(0.035, 0.03, 0.055, 20),
    potMat,
  );
  pot.position.set(0.11, -halfH + 0.0275, -0.11);
  pot.castShadow = true;
  scene.add(pot);

  const foliage = new THREE.Mesh(
    new THREE.SphereGeometry(0.055, 24, 18),
    new THREE.MeshStandardMaterial({
      color: 0x3d6b3a,
      roughness: 0.92,
      metalness: 0,
    }),
  );
  foliage.position.set(0.11, -halfH + 0.095, pot.position.z);
  foliage.castShadow = true;
  scene.add(foliage);

  const frameMat = new THREE.MeshStandardMaterial({
    color: 0x2a2218,
    roughness: 0.55,
    metalness: 0.1,
  });
  // Thick picture frame + recessed art slab (avoids plane-on-wall z-fight).
  const frame = new THREE.Mesh(
    new THREE.BoxGeometry(0.11, 0.08, 0.016),
    frameMat,
  );
  frame.position.set(halfW * 0.55, halfH * 0.05, -roomD + 0.02);
  scene.add(frame);

  const artMat = new THREE.MeshStandardMaterial({
    color: 0x6a8a9a,
    roughness: 0.7,
    metalness: 0,
  });
  const art = new THREE.Mesh(
    new THREE.BoxGeometry(0.09, 0.06, 0.004),
    artMat,
  );
  art.position.set(halfW * 0.55, halfH * 0.05, -roomD + 0.03);
  scene.add(art);

  const bookColors = [0x8b3a3a, 0x3a5a6b, 0x5a4a38];
  for (let i = 0; i < 3; i++) {
    const book = new THREE.Mesh(
      new THREE.BoxGeometry(0.028, 0.055, 0.07),
      new THREE.MeshStandardMaterial({
        color: bookColors[i],
        roughness: 0.75,
        metalness: 0.02,
      }),
    );
    book.position.set(
      deskTop.position.x - 0.06 + i * 0.032,
      deskTop.position.y + 0.038,
      deskTop.position.z + 0.02,
    );
    book.rotation.y = -0.15 + i * 0.08;
    book.castShadow = true;
    scene.add(book);
  }

  const lampBase = new THREE.Mesh(
    new THREE.CylinderGeometry(0.022, 0.028, 0.01, 16),
    new THREE.MeshStandardMaterial({
      color: 0x2a2a2a,
      roughness: 0.4,
      metalness: 0.75,
    }),
  );
  lampBase.position.set(
    deskTop.position.x + 0.079,
    deskTop.position.y + 0.012,
    deskTop.position.z - 0.03,
  );
  scene.add(lampBase);

  const lampStem = new THREE.Mesh(
    new THREE.CylinderGeometry(0.004, 0.004, 0.12, 8),
    lampBase.material,
  );
  lampStem.position.set(
    lampBase.position.x,
    lampBase.position.y + 0.065,
    lampBase.position.z,
  );
  scene.add(lampStem);

  const lampShade = new THREE.Mesh(
    new THREE.ConeGeometry(0.045, 0.05, 20, 1, true),
    new THREE.MeshStandardMaterial({
      color: 0xfff0d8,
      emissive: new THREE.Color(0xffc878),
      emissiveIntensity: 0.55,
      roughness: 0.65,
      metalness: 0,
      side: THREE.DoubleSide,
    }),
  );
  lampShade.position.set(
    lampStem.position.x,
    lampStem.position.y + 0.07,
    lampStem.position.z,
  );
  scene.add(lampShade);

  const shelfBox = new THREE.Mesh(
    new THREE.BoxGeometry(0.08, 0.06, 0.14),
    new THREE.MeshStandardMaterial({
      color: 0x4a3d32,
      roughness: 0.65,
      metalness: 0.03,
    }),
  );
  shelfBox.position.set(-halfW + 0.04, halfH - 0.052, -roomD * 0.64);
  shelfBox.castShadow = true;
  scene.add(shelfBox);

  const hemi = new THREE.HemisphereLight(0xfff2e6, 0x3a4558, 0.35);
  scene.add(hemi);

  const ambient = new THREE.AmbientLight(0xffffff, 0.12);
  scene.add(ambient);

  const key = new THREE.DirectionalLight(0xffe8cc, 1.15);
  key.position.set(0.25, 1.2, 0.6);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  key.shadow.bias = -0.0002;
  scene.add(key);

  const windowDir = new THREE.DirectionalLight(0xc8daf0, 0.45);
  windowDir.position.set(-0.4, 0.5, -roomD);
  scene.add(windowDir);

  const lampLight = new THREE.PointLight(0xffc890);
  lampLight.position.copy(lampShade.position);
  scene.add(lampLight);

  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();
  const roomEnv = new RoomEnvironment();
  const envMap = pmrem.fromScene(roomEnv, 0.04).texture;
  scene.environment = envMap;
  roomEnv.dispose();
  pmrem.dispose();

  function setWidth(width: number) {
    const scale = width / roomW;
    scene.scale.setScalar(scale);
    // Keep shadow coverage and inverse-square falloff consistent at each scale.
    const camera = key.shadow.camera;
    camera.near = 0.1 * scale;
    camera.far = 3 * scale;
    camera.left = camera.bottom = -0.5 * scale;
    camera.right = camera.top = 0.5 * scale;
    camera.updateProjectionMatrix();
    lampLight.intensity = 0.55 * scale ** 2;
    lampLight.distance = 1.2 * scale;
  }
  setWidth(device.display.width);
  return { scene, setWidth };
}
