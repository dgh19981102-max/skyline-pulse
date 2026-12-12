import {
  AdditiveBlending,
  BoxGeometry,
  CanvasTexture,
  Color,
  CylinderGeometry,
  DirectionalLight,
  DoubleSide,
  FogExp2,
  Group,
  HemisphereLight,
  Material,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  Object3D,
  PlaneGeometry,
  PointLight,
  RepeatWrapping,
  RingGeometry,
  Scene,
  TorusGeometry,
  Vector3,
} from 'three';
import {
  makeConcretePbrSet,
  makeGodRayTexture,
  makeHazardStripeTexture,
  makeSectorStencilTexture,
} from './IndustrialTextures';

export interface BoxCollider {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
}

export interface RampCollider {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  axis: 'x' | 'z';
  yAtMin: number;
  yAtMax: number;
}

export interface JumpPad {
  x: number;
  z: number;
  radius: number;
  boostY: number;
}

export interface SpeedPad {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  dirX: number;
  dirZ: number;
  boostSpeed: number;
}

export interface GlassPane3D {
  id: string;
  mesh: Mesh;
  center: Vector3;
  broken: boolean;
}

export interface ArenaData {
  halfSize: number;
  colliders: BoxCollider[];
  ramps: RampCollider[];
  jumpPads: JumpPad[];
  speedPads: SpeedPad[];
  spawnPoints: Vector3[];
  barrelSpawns: Vector3[];
  powerUpSpawns: Vector3[];
  worldMeshes: Object3D[];
  glassPanes: GlassPane3D[];
  stadiumAnim: {
    jumbotron: Group;
    searchlights: Object3D[];
    skyRing: Object3D;
  };
}

function makeChevronTexture(): CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#1b2029';
  ctx.fillRect(0, 0, 128, 128);

  ctx.strokeStyle = '#f59e0b';
  ctx.lineWidth = 7;
  for (let y = 16; y < 128; y += 32) {
    ctx.beginPath();
    ctx.moveTo(20, y + 15);
    ctx.lineTo(64, y - 4);
    ctx.lineTo(108, y + 15);
    ctx.stroke();
  }
  const tex = new CanvasTexture(c);
  tex.wrapS = RepeatWrapping;
  tex.wrapT = RepeatWrapping;
  return tex;
}

function makeBannerTexture(title: string, subtitle: string): CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createLinearGradient(0, 0, 512, 128);
  grad.addColorStop(0, '#0c1018');
  grad.addColorStop(0.5, '#18202c');
  grad.addColorStop(1, '#0c1018');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 128);

  ctx.strokeStyle = '#f59e0b';
  ctx.lineWidth = 4;
  ctx.strokeRect(5, 5, 502, 118);

  ctx.textAlign = 'center';
  ctx.fillStyle = '#f8fafc';
  ctx.font = '900 28px "Segoe UI", system-ui, sans-serif';
  ctx.fillText(title, 256, 62);

  ctx.fillStyle = '#38d6ff';
  ctx.font = '800 14px "Segoe UI", system-ui, sans-serif';
  ctx.fillText(subtitle, 256, 94);

  return new CanvasTexture(c);
}

export function sampleRampHeight(ramps: RampCollider[], x: number, z: number): number | null {
  let highest: number | null = null;
  for (const r of ramps) {
    if (x >= r.minX && x <= r.maxX && z >= r.minZ && z <= r.maxZ) {
      const t =
        r.axis === 'z'
          ? (z - r.minZ) / Math.max(0.01, r.maxZ - r.minZ)
          : (x - r.minX) / Math.max(0.01, r.maxX - r.minX);
      const y = r.yAtMin + (r.yAtMax - r.yAtMin) * Math.max(0, Math.min(1, t));
      if (highest === null || y > highest) highest = y;
    }
  }
  return highest;
}

/** Central Sky Deck King-of-the-Hill zone (+3.4m deck, eyeHeight ~1.7m => y >= 4.2m) */
export function isInSkyDeckZone(x: number, eyeY: number, z: number): boolean {
  return Math.abs(x) <= 6.2 && z >= -7.2 && z <= 1.2 && eyeY >= 4.2;
}

export function buildArena(scene: Scene): ArenaData {
  const halfSize = 33;
  const colliders: BoxCollider[] = [];
  const ramps: RampCollider[] = [];
  const jumpPads: JumpPad[] = [];
  const speedPads: SpeedPad[] = [];
  const worldMeshes: Object3D[] = [];
  const glassPanes: GlassPane3D[] = [];

  // Atmospheric Brutalist Sci-Fi Research Facility (Obsidian Charcoal + Dusty Skylight Shafts)
  scene.background = new Color(0x141820);
  scene.fog = new FogExp2(0x161c26, 0.0082);

  // Grounded cinematic skylight illumination + crisp 2048x2048 soft shadows
  const hemi = new HemisphereLight(0xdbeafe, 0x1b2028, 0.64);
  scene.add(hemi);

  const sun = new DirectionalLight(0xfff1dc, 1.52);
  sun.position.set(22, 46, 18);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.near = 6;
  sun.shadow.camera.far = 125;
  sun.shadow.camera.left = -40;
  sun.shadow.camera.right = 40;
  sun.shadow.camera.top = 40;
  sun.shadow.camera.bottom = -40;
  sun.shadow.bias = -0.0005;
  scene.add(sun);

  // Warm industrial amber & cool Cloud9 cyan bounce accent lights
  const rimAmber = new PointLight(0xf59e0b, 26, 56, 1.5);
  rimAmber.position.set(-16, 10, -14);
  scene.add(rimAmber);

  const rimCyan = new PointLight(0x38d6ff, 22, 56, 1.5);
  rimCyan.position.set(18, 10, 14);
  scene.add(rimCyan);

  // === Procedural Weathered Concrete & Brushed Metal PBR Materials ===
  const floorPbr = makeConcretePbrSet([54, 60, 70], 101, 14, 14);
  const floorMat = new MeshStandardMaterial({
    map: floorPbr.map,
    bumpMap: floorPbr.bumpMap,
    bumpScale: 0.045,
    roughnessMap: floorPbr.roughnessMap,
    roughness: 0.84,
    metalness: 0.16,
  });

  const wallPbr = makeConcretePbrSet([68, 74, 84], 202, 8, 2);
  const wallMat = new MeshStandardMaterial({
    map: wallPbr.map,
    bumpMap: wallPbr.bumpMap,
    bumpScale: 0.055,
    roughnessMap: wallPbr.roughnessMap,
    roughness: 0.88,
    metalness: 0.12,
  });

  const coverPbr = makeConcretePbrSet([46, 52, 62], 303, 2, 1);
  const coverMat = new MeshStandardMaterial({
    map: coverPbr.map,
    bumpMap: coverPbr.bumpMap,
    bumpScale: 0.04,
    roughnessMap: coverPbr.roughnessMap,
    roughness: 0.72,
    metalness: 0.34,
  });

  const darkSteelMat = new MeshStandardMaterial({
    color: 0x1a1f28,
    roughness: 0.42,
    metalness: 0.82,
  });

  const hazardTex = makeHazardStripeTexture();
  hazardTex.repeat.set(3, 1);
  const hazardMat = new MeshStandardMaterial({
    map: hazardTex,
    roughness: 0.58,
    metalness: 0.25,
  });

  const rampMat = new MeshStandardMaterial({
    map: makeChevronTexture(),
    roughness: 0.52,
    metalness: 0.4,
  });

  const amberNeonMat = new MeshBasicMaterial({ color: 0xf59e0b });
  const cyanNeonMat = new MeshBasicMaterial({ color: 0x38d6ff });
  const greenNeonMat = new MeshBasicMaterial({ color: 0x10b981 });

  const glassMat = new MeshPhysicalMaterial({
    color: 0xbae6fd,
    transparent: true,
    opacity: 0.32,
    roughness: 0.08,
    metalness: 0.1,
    side: DoubleSide,
  });

  const addBox = (
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    mat: Material,
    addCollider = true,
    trimMode: 'none' | 'amber' | 'cyan' | 'hazard' = 'none'
  ): Mesh => {
    const mesh = new Mesh(new BoxGeometry(w, h, d), mat);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    scene.add(mesh);
    worldMeshes.push(mesh);

    if (trimMode === 'amber' || trimMode === 'cyan') {
      const strip = new Mesh(
        new BoxGeometry(w + 0.06, 0.1, d + 0.06),
        trimMode === 'amber' ? amberNeonMat : cyanNeonMat
      );
      strip.position.set(x, y + h * 0.5 - 0.08, z);
      scene.add(strip);
    } else if (trimMode === 'hazard') {
      const base = new Mesh(new BoxGeometry(w + 0.06, 0.36, d + 0.06), hazardMat);
      base.position.set(x, y - h * 0.5 + 0.2, z);
      base.receiveShadow = true;
      scene.add(base);
    }

    if (addCollider) {
      colliders.push({
        minX: x - w * 0.5,
        maxX: x + w * 0.5,
        minY: y - h * 0.5,
        maxY: y + h * 0.5,
        minZ: z - d * 0.5,
        maxZ: z + d * 0.5,
      });
    }
    return mesh;
  };

  let glassSeq = 0;
  const addShatterableGlass = (
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    rotY = 0
  ) => {
    const id = `glass_${++glassSeq}`;
    const pane = new Mesh(new BoxGeometry(w, h, 0.08), glassMat);
    pane.position.set(x, y, z);
    pane.rotation.y = rotY;
    pane.userData = { glassId: id };
    scene.add(pane);

    // Metallic top/bottom glazing channel frame
    const frameBot = new Mesh(new BoxGeometry(w + 0.12, 0.1, 0.14), darkSteelMat);
    frameBot.position.set(x, y - h * 0.5, z);
    frameBot.rotation.y = rotY;
    scene.add(frameBot);

    glassPanes.push({
      id,
      mesh: pane,
      center: new Vector3(x, y, z),
      broken: false,
    });
  };

  const addRamp = (r: RampCollider) => {
    ramps.push(r);
    const widthX = r.maxX - r.minX;
    const widthZ = r.maxZ - r.minZ;
    const cx = (r.minX + r.maxX) * 0.5;
    const cz = (r.minZ + r.maxZ) * 0.5;
    const dy = r.yAtMax - r.yAtMin;
    const run = r.axis === 'z' ? widthZ : widthX;
    const slopeLen = Math.hypot(run, dy);
    const midY = (r.yAtMin + r.yAtMax) * 0.5;
    const tilt = Math.atan2(dy, run);

    const geo =
      r.axis === 'z'
        ? new BoxGeometry(widthX, 0.28, slopeLen)
        : new BoxGeometry(slopeLen, 0.28, widthZ);
    const mesh = new Mesh(geo, rampMat);
    mesh.position.set(cx, midY - 0.14, cz);
    if (r.axis === 'z') mesh.rotation.x = -tilt;
    else mesh.rotation.z = tilt;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    scene.add(mesh);
    worldMeshes.push(mesh);

    const railGeo =
      r.axis === 'z'
        ? new BoxGeometry(0.14, 0.16, slopeLen)
        : new BoxGeometry(slopeLen, 0.16, 0.14);
    for (const s of [-1, 1]) {
      const rail = new Mesh(railGeo, darkSteelMat);
      if (r.axis === 'z') {
        rail.position.set(cx + s * (widthX * 0.5 - 0.06), midY + 0.08, cz);
        rail.rotation.x = -tilt;
      } else {
        rail.position.set(cx, midY + 0.08, cz + s * (widthZ * 0.5 - 0.06));
        rail.rotation.z = tilt;
      }
      scene.add(rail);
    }
  };

  // Floor
  const floor = new Mesh(new PlaneGeometry(halfSize * 2, halfSize * 2), floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);
  worldMeshes.push(floor);

  // Brutalist Perimeter Concrete Walls + Recessed Dark Steel Buttress Columns
  const S = halfSize;
  addBox(0, 11.5, -S, S * 2, 23, 1.2, wallMat, true, 'none');
  addBox(0, 11.5, S, S * 2, 23, 1.2, wallMat, true, 'none');
  addBox(-S, 11.5, 0, 1.2, 23, S * 2, wallMat, true, 'none');
  addBox(S, 11.5, 0, 1.2, 23, S * 2, wallMat, true, 'none');

  // Heavy architectural steel buttress ribs + glowing amber vertical light slits along walls
  for (let i = -24; i <= 24; i += 12) {
    for (const wz of [-(S - 0.8), S - 0.8]) {
      const rib = new Mesh(new BoxGeometry(1.1, 22, 1.1), darkSteelMat);
      rib.position.set(i, 11, wz);
      rib.receiveShadow = true;
      scene.add(rib);
      const slit = new Mesh(new BoxGeometry(0.12, 14, 0.12), i % 24 === 0 ? amberNeonMat : cyanNeonMat);
      slit.position.set(i, 9, wz + (wz < 0 ? 0.58 : -0.58));
      scene.add(slit);
    }
    for (const wx of [-(S - 0.8), S - 0.8]) {
      const rib = new Mesh(new BoxGeometry(1.1, 22, 1.1), darkSteelMat);
      rib.position.set(wx, 11, i);
      rib.receiveShadow = true;
      scene.add(rib);
      const slit = new Mesh(new BoxGeometry(0.12, 14, 0.12), i % 24 === 0 ? amberNeonMat : cyanNeonMat);
      slit.position.set(wx + (wx < 0 ? 0.58 : -0.58), 9, i);
      scene.add(slit);
    }
  }

  // Giant Weathered Industrial Sector Stencils ("07", "09", "C9 // R-09") on Perimeter Walls
  const stencils: Array<[number, number, number, string, string, string]> = [
    [0, -(S - 0.72), 0, '09', 'CLOUD9 // SECTOR 09 · TEST CHAMBER', '#f59e0b'],
    [0, S - 0.72, Math.PI, '07', 'OBSIDIAN ARENA · JETBRAINS LAB', '#38d6ff'],
    [-(S - 0.72), 0, Math.PI / 2, 'R/07', 'WEST CATWALK · HIGH GROUND', '#f59e0b'],
    [S - 0.72, 0, -Math.PI / 2, 'C9', 'EAST BALCONY · LIVE ARENA', '#38d6ff'],
  ];
  for (const [bx, bz, rotY, code, sub, col] of stencils) {
    const tex = makeSectorStencilTexture(code, sub, col);
    const panel = new Mesh(
      new PlaneGeometry(18, 9),
      new MeshStandardMaterial({ map: tex, roughness: 0.86, metalness: 0.12 })
    );
    panel.position.set(bx, 10.5, bz);
    panel.rotation.y = rotY;
    panel.receiveShadow = true;
    scene.add(panel);
  }

  // Central Sky Deck (+3.4m) + North & South Ramps + Golden King-of-the-Hill 1.25x Trim + Shatterable Glass!
  addBox(0, 1.7, -3, 12, 3.4, 8, coverMat, true, 'hazard');
  for (const [gx, gz, gw, gd] of [
    [0, 0.9, 11.6, 0.18],
    [0, -6.9, 11.6, 0.18],
    [-5.8, -3, 0.18, 7.8],
    [5.8, -3, 0.18, 7.8],
  ] as const) {
    const strip = new Mesh(new BoxGeometry(gw, 0.06, gd), amberNeonMat);
    strip.position.set(gx, 3.44, gz);
    scene.add(strip);
  }
  addRamp({ minX: -2.4, maxX: 2.4, minZ: 1.0, maxZ: 9.5, axis: 'z', yAtMin: 3.4, yAtMax: 0.0 });
  addRamp({ minX: -2.4, maxX: 2.4, minZ: -15.5, maxZ: -7.0, axis: 'z', yAtMin: 0.0, yAtMax: 3.4 });
  addBox(-3.6, 4.05, -3, 1.1, 1.3, 4.2, darkSteelMat, true, 'amber');
  addBox(3.6, 4.05, -3, 1.1, 1.3, 4.2, darkSteelMat, true, 'amber');
  // 4 Shatterable Tempered Glass Railings on Sky Deck!
  addShatterableGlass(-4.1, 4.15, 0.9, 3.2, 1.4, 0);
  addShatterableGlass(4.1, 4.15, 0.9, 3.2, 1.4, 0);
  addShatterableGlass(-4.1, 4.15, -6.9, 3.2, 1.4, 0);
  addShatterableGlass(4.1, 4.15, -6.9, 3.2, 1.4, 0);

  // West & East Elevated Concrete Catwalks (+3.2m) + Ramps + 8 Shatterable Glass Railings!
  addBox(-21, 1.6, -2, 6.5, 3.2, 13, coverMat, true, 'hazard');
  addRamp({ minX: -23.2, maxX: -18.8, minZ: 4.5, maxZ: 12.5, axis: 'z', yAtMin: 3.2, yAtMax: 0.0 });
  addBox(21, 1.6, -2, 6.5, 3.2, 13, coverMat, true, 'hazard');
  addRamp({ minX: 18.8, maxX: 23.2, minZ: 4.5, maxZ: 12.5, axis: 'z', yAtMin: 3.2, yAtMax: 0.0 });

  for (const gz of [-6.0, -2.0, 2.0]) {
    addShatterableGlass(-17.8, 3.95, gz, 3.6, 1.45, Math.PI / 2);
    addShatterableGlass(17.8, 3.95, gz, 3.6, 1.45, Math.PI / 2);
  }
  addShatterableGlass(-21, 3.95, -8.4, 5.4, 1.45, 0);
  addShatterableGlass(21, 3.95, -8.4, 5.4, 1.45, 0);

  // Brutalist Monolith Pillars with Glowing Vertical Amber Light Slits!
  for (const [px, pz] of [
    [-12, -16],
    [12, -16],
    [-12, 16],
    [12, 16],
  ] as const) {
    addBox(px, 4.5, pz, 2.9, 9.0, 2.9, darkSteelMat, true, 'hazard');
    for (const [ox, oz] of [
      [0, 1.48],
      [0, -1.48],
      [1.48, 0],
      [-1.48, 0],
    ]) {
      const vStrip = new Mesh(new BoxGeometry(0.14, 6.8, 0.14), amberNeonMat);
      vStrip.position.set(px + ox, 4.8, pz + oz);
      scene.add(vStrip);
    }
  }

  // Industrial Cover Crates with Hazard Stripes
  addBox(-11, 0.9, -2, 1.5, 1.8, 5.2, coverMat, true, 'hazard');
  addBox(11, 0.9, -2, 1.5, 1.8, 5.2, coverMat, true, 'hazard');
  addBox(0, 0.9, 20.5, 8.2, 1.8, 1.5, coverMat, true, 'hazard');
  addBox(0, 0.9, -23.5, 8.2, 1.8, 1.5, coverMat, true, 'hazard');

  // 4 Industrial Jump Pads
  for (const [jx, jz, boostY] of [
    [-14.5, 4.5, 15.8],
    [14.5, 4.5, 15.8],
    [-21, -13.5, 15.2],
    [21, -13.5, 15.2],
  ] as const) {
    const padBase = new Mesh(new CylinderGeometry(1.85, 2.1, 0.28, 20), darkSteelMat);
    padBase.position.set(jx, 0.14, jz);
    padBase.receiveShadow = true;
    scene.add(padBase);

    const padGlow = new Mesh(new RingGeometry(0.7, 1.55, 20), amberNeonMat);
    padGlow.rotation.x = -Math.PI / 2;
    padGlow.position.set(jx, 0.3, jz);
    scene.add(padGlow);

    jumpPads.push({ x: jx, z: jz, radius: 2.0, boostY });
  }

  // 2 Speed Boost Strips
  const speedTex = makeChevronTexture();
  speedTex.repeat.set(1, 3);
  const speedMat = new MeshBasicMaterial({ map: speedTex, transparent: true, opacity: 0.92 });
  for (const [sx, sz, dz] of [
    [-27.5, 0, -1],
    [27.5, 0, -1],
  ] as const) {
    const strip = new Mesh(new PlaneGeometry(3.2, 12), speedMat);
    strip.rotation.x = -Math.PI / 2;
    strip.position.set(sx, 0.04, sz);
    scene.add(strip);

    const border = new Mesh(new BoxGeometry(3.4, 0.06, 12.2), greenNeonMat);
    border.position.set(sx, 0.01, sz);
    scene.add(border);

    speedPads.push({
      minX: sx - 1.7,
      maxX: sx + 1.7,
      minZ: sz - 6.0,
      maxZ: sz + 6.0,
      dirX: 0,
      dirZ: dz,
      boostSpeed: 18.5,
    });
  }

  // === OVERHEAD COFFERED CONCRETE SKYLIGHT CEILING GRID + VOLUMETRIC GOD RAYS ===
  const ceilingY = 23.0;
  const skylightGlowMat = new MeshBasicMaterial({ color: 0xe6eef8 });
  // Coffered concrete ceiling grid beams
  for (let gx = -26; gx <= 26; gx += 13) {
    const beamZ = new Mesh(new BoxGeometry(1.8, 1.6, S * 2), darkSteelMat);
    beamZ.position.set(gx, ceilingY, 0);
    scene.add(beamZ);
  }
  for (let gz = -26; gz <= 26; gz += 13) {
    const beamX = new Mesh(new BoxGeometry(S * 2, 1.6, 1.8), darkSteelMat);
    beamX.position.set(0, ceilingY, gz);
    scene.add(beamX);
  }
  // Recessed luminous skylight panes inside central ceiling bays
  for (const sx of [-13, 0, 13]) {
    for (const sz of [-13, 0, 13]) {
      const skyPane = new Mesh(new PlaneGeometry(10.8, 10.8), skylightGlowMat);
      skyPane.rotation.x = Math.PI / 2;
      skyPane.position.set(sx, ceilingY + 0.9, sz);
      scene.add(skyPane);
    }
  }

  // 6 Soft Diagonal Volumetric God-Ray Shafts streaming from overhead skylights!
  const godRayMat = new MeshBasicMaterial({
    map: makeGodRayTexture(),
    transparent: true,
    opacity: 0.13,
    blending: AdditiveBlending,
    depthWrite: false,
    side: DoubleSide,
  });
  const rayPositions: Array<[number, number]> = [
    [-12, -10],
    [0, -10],
    [12, -10],
    [-12, 8],
    [0, 8],
    [12, 8],
  ];
  for (const [rx, rz] of rayPositions) {
    const shaft = new Mesh(new PlaneGeometry(9.5, 28), godRayMat);
    shaft.position.set(rx - 3.5, 11.5, rz - 2.5);
    shaft.rotation.z = -0.26;
    shaft.rotation.y = Math.PI / 6;
    scene.add(shaft);
  }

  // Overhead Glowing Sky Halo Ring + Suspended 4-Sided Holographic Jumbotron
  const skyRing = new Group();
  skyRing.position.set(0, 21.2, -2);
  const ringFrame = new Mesh(new TorusGeometry(19, 0.36, 10, 48), darkSteelMat);
  ringFrame.rotation.x = Math.PI / 2;
  const ringGlow = new Mesh(new TorusGeometry(18.6, 0.12, 8, 48), cyanNeonMat);
  ringGlow.rotation.x = Math.PI / 2;
  skyRing.add(ringFrame, ringGlow);
  scene.add(skyRing);

  const jumbotron = new Group();
  jumbotron.position.set(0, 17.8, -2);
  const jumboTex = makeBannerTexture('SKYLINE OPS // SECTOR 09', 'CLOUD9 × JETBRAINS · LIVE ARENA');
  const jumboScreenMat = new MeshBasicMaterial({ map: jumboTex });
  const jumboCore = new Mesh(new BoxGeometry(7.8, 3.8, 7.8), darkSteelMat);
  jumbotron.add(jumboCore);
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2;
    const screen = new Mesh(new PlaneGeometry(7.4, 3.2), jumboScreenMat);
    screen.position.set(Math.sin(a) * 3.95, 0, Math.cos(a) * 3.95);
    screen.rotation.y = a;
    jumbotron.add(screen);
  }
  const jumboTopRing = new Mesh(new TorusGeometry(5.8, 0.14, 8, 36), amberNeonMat);
  jumboTopRing.rotation.x = Math.PI / 2;
  jumboTopRing.position.y = 2.15;
  const jumboBotRing = new Mesh(new TorusGeometry(5.8, 0.12, 8, 36), cyanNeonMat);
  jumboBotRing.rotation.x = Math.PI / 2;
  jumboBotRing.position.y = -2.15;
  jumbotron.add(jumboTopRing, jumboBotRing);
  scene.add(jumbotron);

  // 4 Sweeping Volumetric Corner Searchlights
  const searchlights: Object3D[] = [];
  const beamGeo = new CylinderGeometry(0.4, 4.6, 36, 16, 1, true);
  beamGeo.translate(0, 18, 0);
  const beamMatAmber = new MeshBasicMaterial({
    color: 0xf59e0b,
    transparent: true,
    opacity: 0.065,
    side: DoubleSide,
    blending: AdditiveBlending,
    depthWrite: false,
  });
  const beamMatCyan = new MeshBasicMaterial({
    color: 0x38d6ff,
    transparent: true,
    opacity: 0.065,
    side: DoubleSide,
    blending: AdditiveBlending,
    depthWrite: false,
  });
  for (const [cx, cz, isAmber] of [
    [-(S - 1.5), -(S - 1.5), true],
    [S - 1.5, -(S - 1.5), false],
    [-(S - 1.5), S - 1.5, false],
    [S - 1.5, S - 1.5, true],
  ] as const) {
    const pivot = new Group();
    pivot.position.set(cx, 10.6, cz);
    pivot.add(new Mesh(beamGeo, isAmber ? beamMatAmber : beamMatCyan));
    scene.add(pivot);
    searchlights.push(pivot);
  }

  const spawnPoints = [
    new Vector3(-25, 0, -24),
    new Vector3(25, 0, -24),
    new Vector3(0, 0, -27),
    new Vector3(-26, 0, 22),
    new Vector3(26, 0, 22),
    new Vector3(-15, 0, -8),
    new Vector3(15, 0, -8),
    new Vector3(0, 3.4, -3),
    new Vector3(-21, 3.2, -4),
    new Vector3(21, 3.2, -4),
  ];

  const barrelSpawns = [
    new Vector3(-7.5, 0, -12),
    new Vector3(7.5, 0, -12),
    new Vector3(-8.5, 0, 8),
    new Vector3(8.5, 0, 8),
    new Vector3(-16, 0, -18),
    new Vector3(16, 0, -18),
  ];

  const powerUpSpawns = [
    new Vector3(0, 3.4, -3),
    new Vector3(-21, 3.2, -2),
    new Vector3(21, 3.2, -2),
    new Vector3(0, 0, 15),
    new Vector3(0, 0, -19.5),
    new Vector3(-16, 0, 12),
    new Vector3(16, 0, 12),
    new Vector3(0, 0, -9.5),
  ];

  return {
    halfSize,
    colliders,
    ramps,
    jumpPads,
    speedPads,
    spawnPoints,
    barrelSpawns,
    powerUpSpawns,
    worldMeshes,
    glassPanes,
    stadiumAnim: {
      jumbotron,
      searchlights,
      skyRing,
    },
  };
}
