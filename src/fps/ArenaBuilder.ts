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
  stadiumAnim: {
    jumbotron: Group;
    searchlights: Object3D[];
    skyRing: Object3D;
  };
}

function makeGridTexture(bg: string, line: string, accent: string): CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 256, 256);

  ctx.strokeStyle = line;
  ctx.lineWidth = 1.5;
  for (let i = 0; i <= 256; i += 32) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, 256);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(256, i);
    ctx.stroke();
  }

  ctx.strokeStyle = accent;
  ctx.lineWidth = 2.5;
  ctx.strokeRect(2, 2, 252, 252);

  const tex = new CanvasTexture(c);
  tex.wrapS = RepeatWrapping;
  tex.wrapT = RepeatWrapping;
  return tex;
}

function makeChevronTexture(): CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#193557';
  ctx.fillRect(0, 0, 128, 128);

  ctx.strokeStyle = '#38d6ff';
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
  grad.addColorStop(0, '#0a2244');
  grad.addColorStop(0.5, '#134074');
  grad.addColorStop(1, '#0a2244');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 128);

  ctx.strokeStyle = '#38d6ff';
  ctx.lineWidth = 5;
  ctx.strokeRect(5, 5, 502, 118);

  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 28px "Segoe UI", system-ui, sans-serif';
  ctx.fillText(title, 256, 62);

  ctx.fillStyle = '#7dd3fc';
  ctx.font = '800 14px "Segoe UI", system-ui, sans-serif';
  ctx.fillText(subtitle, 256, 94);

  return new CanvasTexture(c);
}

function makeGrandstandTexture(): CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#0c1b33';
  ctx.fillRect(0, 0, 512, 256);

  // Tiered stadium seating rows + shimmering Cloud9 crowd LED lights
  for (let row = 0; row < 10; row++) {
    const y = row * 25;
    ctx.fillStyle = row % 2 === 0 ? '#122645' : '#0f203b';
    ctx.fillRect(0, y, 512, 23);
    ctx.fillStyle = 'rgba(56, 214, 255, 0.25)';
    ctx.fillRect(0, y, 512, 2);

    // Deterministic seeded crowd cheer sticks / phone LEDs
    for (let col = 0; col < 38; col++) {
      const h = (row * 97 + col * 53) % 100;
      if (h < 34) {
        const px = col * 13.5 + ((row * 7) % 6);
        const py = y + 8 + (h % 9);
        ctx.fillStyle =
          h < 16 ? '#38d6ff' : h < 24 ? '#fbbf24' : h < 30 ? '#e0f2fe' : '#f43f5e';
        ctx.fillRect(px, py, 4, 4);
      }
    }
  }

  // Bright aisle dividers
  ctx.fillStyle = 'rgba(56, 214, 255, 0.42)';
  for (const ax of [126, 254, 382]) {
    ctx.fillRect(ax, 0, 4, 256);
  }
  const tex = new CanvasTexture(c);
  tex.wrapS = RepeatWrapping;
  tex.wrapT = RepeatWrapping;
  tex.repeat.set(3, 1);
  return tex;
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

  // Sleek, high-contrast Cloud9 midnight-blue esports stadium atmosphere (zero glare!)
  scene.background = new Color(0x0b172c);
  scene.fog = new FogExp2(0x0d1b33, 0.0068);

  // Balanced 3-point stadium lighting + Crisp Real-time Soft Shadows
  const hemi = new HemisphereLight(0x93c5fd, 0x0f1b30, 0.62);
  scene.add(hemi);

  const sun = new DirectionalLight(0xfff7ed, 1.32);
  sun.position.set(28, 48, 22);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.near = 6;
  sun.shadow.camera.far = 125;
  sun.shadow.camera.left = -40;
  sun.shadow.camera.right = 40;
  sun.shadow.camera.top = 40;
  sun.shadow.camera.bottom = -40;
  sun.shadow.bias = -0.0006;
  scene.add(sun);

  // Controlled cyan & warm gold rim accents for architectural depth
  const rimBlue = new PointLight(0x38d6ff, 22, 68, 1.5);
  rimBlue.position.set(-20, 14, -18);
  scene.add(rimBlue);

  const rimGold = new PointLight(0xfbbf24, 16, 60, 1.5);
  rimGold.position.set(20, 14, 16);
  scene.add(rimGold);

  // Deep tactical steel-slate materials so metallic weapons, glowing neons & crimson enemies pop cleanly!
  const floorTex = makeGridTexture('#16243a', 'rgba(125,211,252,0.16)', 'rgba(56,214,255,0.34)');
  floorTex.repeat.set(18, 18);
  const floorMat = new MeshStandardMaterial({
    map: floorTex,
    roughness: 0.58,
    metalness: 0.24,
  });

  const wallTex = makeGridTexture('#1a2c47', 'rgba(148,197,255,0.16)', 'rgba(56,214,255,0.42)');
  wallTex.repeat.set(8, 2);
  const wallMat = new MeshStandardMaterial({
    map: wallTex,
    roughness: 0.54,
    metalness: 0.26,
  });

  const coverTex = makeGridTexture('#203654', 'rgba(148,197,255,0.22)', 'rgba(56,214,255,0.62)');
  const coverMat = new MeshStandardMaterial({
    map: coverTex,
    roughness: 0.44,
    metalness: 0.32,
  });

  const rampMat = new MeshStandardMaterial({
    map: makeChevronTexture(),
    roughness: 0.34,
    metalness: 0.35,
  });

  const neonMat = new MeshBasicMaterial({ color: 0x38d6ff });
  const goldNeonMat = new MeshBasicMaterial({ color: 0xfbbf24 });
  const greenNeonMat = new MeshBasicMaterial({ color: 0x10b981 });

  const addBox = (
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    mat: Material,
    addCollider = true,
    neonTrim = false
  ): Mesh => {
    const mesh = new Mesh(new BoxGeometry(w, h, d), mat);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    scene.add(mesh);
    worldMeshes.push(mesh);

    if (neonTrim) {
      const strip = new Mesh(new BoxGeometry(w + 0.08, 0.14, d + 0.08), neonMat);
      strip.position.set(x, y + h * 0.5 - 0.1, z);
      scene.add(strip);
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
        ? new BoxGeometry(0.12, 0.14, slopeLen)
        : new BoxGeometry(slopeLen, 0.14, 0.12);
    for (const s of [-1, 1]) {
      const rail = new Mesh(railGeo, neonMat);
      if (r.axis === 'z') {
        rail.position.set(cx + s * (widthX * 0.5 - 0.06), midY + 0.06, cz);
        rail.rotation.x = -tilt;
      } else {
        rail.position.set(cx, midY + 0.06, cz + s * (widthZ * 0.5 - 0.06));
        rail.rotation.z = tilt;
      }
      scene.add(rail);
    }
  };

  // Floor (receives crisp dynamic shadows from all pillars, ramps, enemies & boss!)
  const floor = new Mesh(new PlaneGeometry(halfSize * 2, halfSize * 2), floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);
  worldMeshes.push(floor);

  // Outer perimeter walls
  const S = halfSize;
  addBox(0, 5.25, -S, S * 2, 10.5, 1, wallMat, true, true);
  addBox(0, 5.25, S, S * 2, 10.5, 1, wallMat, true, true);
  addBox(-S, 5.25, 0, 1, 10.5, S * 2, wallMat, true, true);
  addBox(S, 5.25, 0, 1, 10.5, S * 2, wallMat, true, true);

  // Stadium Banners
  const bannerTex = makeBannerTexture('SKYLINE OPS // 3D BOOTH FPS', 'CLOUD9 × JETBRAINS ARENA');
  const bannerMat = new MeshBasicMaterial({ map: bannerTex });
  for (const [bx, bz, rotY] of [
    [0, -(S - 0.7), 0],
    [0, S - 0.7, Math.PI],
    [-(S - 0.7), 0, Math.PI / 2],
    [S - 0.7, 0, -Math.PI / 2],
  ] as const) {
    const b = new Mesh(new PlaneGeometry(20, 4.8), bannerMat);
    b.position.set(bx, 7.2, bz);
    b.rotation.y = rotY;
    scene.add(b);
  }

  // Central Sky Deck (+3.4m) + North & South Ramps + Golden King-of-the-Hill 1.25x Zone Frame
  addBox(0, 1.7, -3, 12, 3.4, 8, coverMat, true, true);
  for (const [gx, gz, gw, gd] of [
    [0, 0.9, 11.6, 0.22],
    [0, -6.9, 11.6, 0.22],
    [-5.8, -3, 0.22, 7.8],
    [5.8, -3, 0.22, 7.8],
  ] as const) {
    const strip = new Mesh(new BoxGeometry(gw, 0.06, gd), goldNeonMat);
    strip.position.set(gx, 3.44, gz);
    scene.add(strip);
  }
  addRamp({ minX: -2.4, maxX: 2.4, minZ: 1.0, maxZ: 9.5, axis: 'z', yAtMin: 3.4, yAtMax: 0.0 });
  addRamp({ minX: -2.4, maxX: 2.4, minZ: -15.5, maxZ: -7.0, axis: 'z', yAtMin: 0.0, yAtMax: 3.4 });
  addBox(-3.6, 4.05, -3, 1.1, 1.3, 4.2, coverMat, true, true);
  addBox(3.6, 4.05, -3, 1.1, 1.3, 4.2, coverMat, true, true);

  // West & East Sniper Balconies (+3.2m) + Ramps
  addBox(-21, 1.6, -2, 6.5, 3.2, 13, coverMat, true, true);
  addRamp({ minX: -23.2, maxX: -18.8, minZ: 4.5, maxZ: 12.5, axis: 'z', yAtMin: 3.2, yAtMax: 0.0 });
  addBox(21, 1.6, -2, 6.5, 3.2, 13, coverMat, true, true);
  addRamp({ minX: 18.8, maxX: 23.2, minZ: 4.5, maxZ: 12.5, axis: 'z', yAtMin: 3.2, yAtMax: 0.0 });

  // Tactical Pillars & Low Peek Walls
  for (const [px, pz] of [
    [-12, -16],
    [12, -16],
    [-12, 16],
    [12, 16],
  ] as const) {
    addBox(px, 3.5, pz, 2.8, 7.0, 2.8, coverMat, true, true);
  }
  addBox(-11, 0.9, -2, 1.4, 1.8, 5.2, coverMat, true, true);
  addBox(11, 0.9, -2, 1.4, 1.8, 5.2, coverMat, true, true);
  addBox(0, 0.9, 20.5, 8.2, 1.8, 1.4, coverMat, true, true);
  addBox(0, 0.9, -23.5, 8.2, 1.8, 1.4, coverMat, true, true);

  // 4 Cyber Jump Pads
  for (const [jx, jz, boostY] of [
    [-14.5, 4.5, 15.8],
    [14.5, 4.5, 15.8],
    [-21, -13.5, 15.2],
    [21, -13.5, 15.2],
  ] as const) {
    const padBase = new Mesh(new CylinderGeometry(1.85, 2.1, 0.28, 20), coverMat);
    padBase.position.set(jx, 0.14, jz);
    padBase.receiveShadow = true;
    scene.add(padBase);

    const padGlow = new Mesh(new RingGeometry(0.7, 1.55, 20), goldNeonMat);
    padGlow.rotation.x = -Math.PI / 2;
    padGlow.position.set(jx, 0.3, jz);
    scene.add(padGlow);

    jumpPads.push({ x: jx, z: jz, radius: 2.0, boostY });
  }

  // 2 Cyber Speed Boost Strips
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

  // Bright cyber skyline silhouette towers
  const skyMat = new MeshStandardMaterial({
    color: 0x223c63,
    emissive: 0x0c1e3a,
    roughness: 0.72,
  });
  for (let i = 0; i < 28; i++) {
    const angle = (i / 28) * Math.PI * 2;
    const dist = 48 + (i % 4) * 9;
    const bw = 5 + (i % 3) * 3;
    const bh = 20 + ((i * 7) % 28);
    const tower = new Mesh(new BoxGeometry(bw, bh, bw), skyMat);
    tower.position.set(Math.cos(angle) * dist, bh * 0.5 - 2, Math.sin(angle) * dist);
    scene.add(tower);

    const crown = new Mesh(
      new BoxGeometry(bw + 0.15, 0.3, bw + 0.15),
      i % 3 === 0 ? goldNeonMat : neonMat
    );
    crown.position.set(Math.cos(angle) * dist, bh - 2.4, Math.sin(angle) * dist);
    scene.add(crown);
  }

  // === 3D ESPORTS MEGA-STADIUM: Grandstands, Roof Trusses, Floating Jumbotron & Volumetric Searchlights ===
  const standMat = new MeshStandardMaterial({
    map: makeGrandstandTexture(),
    emissive: 0x0b2242,
    emissiveIntensity: 0.65,
    roughness: 0.6,
    metalness: 0.25,
  });
  const trussMat = new MeshStandardMaterial({
    color: 0x1a2d4a,
    metalness: 0.78,
    roughness: 0.32,
  });

  // 4 Sloped 360-degree Spectator Grandstands rising behind the perimeter walls
  for (const [gx, gz, rotY] of [
    [0, -(S + 7.2), 0],
    [0, S + 7.2, Math.PI],
    [-(S + 7.2), 0, Math.PI / 2],
    [S + 7.2, 0, -Math.PI / 2],
  ] as const) {
    const standGroup = new Group();
    standGroup.position.set(gx, 15.8, gz);
    standGroup.rotation.y = rotY;

    const bleacher = new Mesh(new PlaneGeometry(S * 2 + 12, 16), standMat);
    bleacher.rotation.x = 0.56;
    standGroup.add(bleacher);

    const upperRail = new Mesh(new BoxGeometry(S * 2 + 12, 0.38, 0.45), neonMat);
    upperRail.position.set(0, 6.8, -4.2);
    standGroup.add(upperRail);

    const canopy = new Mesh(new BoxGeometry(S * 2 + 14, 0.7, 7.5), trussMat);
    canopy.position.set(0, 9.2, -3.5);
    standGroup.add(canopy);
    scene.add(standGroup);
  }

  // Overhead Roof Arch Trusses & Giant Sky Halo Ring
  for (const rz of [-18, 0, 18]) {
    const beam = new Mesh(new BoxGeometry(S * 2 + 16, 0.9, 1.1), trussMat);
    beam.position.set(0, 26.8, rz);
    scene.add(beam);
  }
  const skyRing = new Group();
  skyRing.position.set(0, 25.2, -2);
  const ringFrame = new Mesh(new TorusGeometry(24, 0.42, 10, 48), trussMat);
  ringFrame.rotation.x = Math.PI / 2;
  const ringGlow = new Mesh(new TorusGeometry(23.5, 0.16, 8, 48), neonMat);
  ringGlow.rotation.x = Math.PI / 2;
  skyRing.add(ringFrame, ringGlow);
  scene.add(skyRing);

  // Floating 4-Sided Holographic Jumbotron suspended high above center arena
  const jumbotron = new Group();
  jumbotron.position.set(0, 19.8, -2);
  const jumboTex = makeBannerTexture('SKYLINE OPS // LIVE FINALS', 'CLOUD9 × JETBRAINS · 3D ARENA');
  const jumboScreenMat = new MeshBasicMaterial({ map: jumboTex });
  const jumboCore = new Mesh(new BoxGeometry(8.6, 4.4, 8.6), trussMat);
  jumbotron.add(jumboCore);
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2;
    const screen = new Mesh(new PlaneGeometry(8.2, 3.6), jumboScreenMat);
    screen.position.set(Math.sin(a) * 4.35, 0, Math.cos(a) * 4.35);
    screen.rotation.y = a;
    jumbotron.add(screen);
  }
  const jumboTopRing = new Mesh(new TorusGeometry(6.4, 0.16, 8, 36), goldNeonMat);
  jumboTopRing.rotation.x = Math.PI / 2;
  jumboTopRing.position.y = 2.45;
  const jumboBotRing = new Mesh(new TorusGeometry(6.4, 0.14, 8, 36), neonMat);
  jumboBotRing.rotation.x = Math.PI / 2;
  jumboBotRing.position.y = -2.45;
  jumbotron.add(jumboTopRing, jumboBotRing);
  scene.add(jumbotron);

  // 4 Volumetric Sweeping Stadium Searchlights at the 4 Arena Corners
  const searchlights: Object3D[] = [];
  const beamGeo = new CylinderGeometry(0.45, 5.4, 44, 16, 1, true);
  beamGeo.translate(0, 22, 0); // pivot at corner emitter base!
  const beamMatBlue = new MeshBasicMaterial({
    color: 0x38d6ff,
    transparent: true,
    opacity: 0.085,
    side: DoubleSide,
    blending: AdditiveBlending,
    depthWrite: false,
  });
  const beamMatGold = new MeshBasicMaterial({
    color: 0xfbbf24,
    transparent: true,
    opacity: 0.07,
    side: DoubleSide,
    blending: AdditiveBlending,
    depthWrite: false,
  });

  const corners: Array<[number, number, boolean]> = [
    [-(S - 1.5), -(S - 1.5), true],
    [S - 1.5, -(S - 1.5), false],
    [-(S - 1.5), S - 1.5, false],
    [S - 1.5, S - 1.5, true],
  ];
  for (const [cx, cz, isBlue] of corners) {
    const pivot = new Group();
    pivot.position.set(cx, 10.6, cz);
    const beam = new Mesh(beamGeo, isBlue ? beamMatBlue : beamMatGold);
    pivot.add(beam);
    const lamp = new Mesh(new CylinderGeometry(0.7, 0.9, 0.6, 12), isBlue ? neonMat : goldNeonMat);
    pivot.add(lamp);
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
    stadiumAnim: {
      jumbotron,
      searchlights,
      skyRing,
    },
  };
}
