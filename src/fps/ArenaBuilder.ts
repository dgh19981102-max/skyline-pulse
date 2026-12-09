import * as THREE from 'three';

export interface BoxCollider {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
}

/** Walkable / slideable sloped ramp aligned to either X or Z axis */
export interface RampCollider {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  axis: 'x' | 'z';
  /** Height at min coordinate of axis */
  yAtMin: number;
  /** Height at max coordinate of axis */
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
  spawnPoints: THREE.Vector3[];
  barrelSpawns: THREE.Vector3[];
  powerUpSpawns: THREE.Vector3[];
  worldMeshes: THREE.Object3D[];
}

function makeGridTexture(bg: string, line: string, accent: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 512, 512);

  ctx.strokeStyle = line;
  ctx.lineWidth = 2;
  for (let i = 0; i <= 512; i += 64) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, 512);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(512, i);
    ctx.stroke();
  }

  ctx.strokeStyle = accent;
  ctx.lineWidth = 3;
  ctx.strokeRect(4, 4, 504, 504);

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function makeChevronTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#071b34';
  ctx.fillRect(0, 0, 256, 256);

  ctx.strokeStyle = '#38d6ff';
  ctx.lineWidth = 14;
  for (let y = 32; y < 256; y += 64) {
    ctx.beginPath();
    ctx.moveTo(42, y + 30);
    ctx.lineTo(128, y - 8);
    ctx.lineTo(214, y + 30);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function makeBannerTexture(title: string, subtitle: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createLinearGradient(0, 0, 1024, 256);
  grad.addColorStop(0, '#041226');
  grad.addColorStop(0.5, '#08274a');
  grad.addColorStop(1, '#041226');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 1024, 256);

  ctx.strokeStyle = '#38d6ff';
  ctx.lineWidth = 8;
  ctx.strokeRect(8, 8, 1008, 240);

  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 56px "Segoe UI", system-ui, sans-serif';
  ctx.fillText(title, 512, 124);

  ctx.fillStyle = '#38d6ff';
  ctx.font = '800 28px "Segoe UI", system-ui, sans-serif';
  ctx.fillText(subtitle, 512, 186);

  return new THREE.CanvasTexture(c);
}

/** Evaluates ramp elevation at world (x, z), or null if outside ramp footprint */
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

export function buildArena(scene: THREE.Scene): ArenaData {
  const halfSize = 33; // 66m x 66m spacious vertical cyber stadium!
  const colliders: BoxCollider[] = [];
  const ramps: RampCollider[] = [];
  const jumpPads: JumpPad[] = [];
  const speedPads: SpeedPad[] = [];
  const worldMeshes: THREE.Object3D[] = [];

  scene.background = new THREE.Color(0x050c1d);
  scene.fog = new THREE.FogExp2(0x061024, 0.0115);

  const hemi = new THREE.HemisphereLight(0x7dd3fc, 0x0f172a, 1.2);
  scene.add(hemi);

  const dirLight = new THREE.DirectionalLight(0xe0f2fe, 1.5);
  dirLight.position.set(24, 42, 22);
  scene.add(dirLight);

  const rimBlue = new THREE.PointLight(0x00aeff, 30, 62, 1.5);
  rimBlue.position.set(-18, 12, -18);
  scene.add(rimBlue);

  const rimWarm = new THREE.PointLight(0xff4d6d, 22, 56, 1.5);
  rimWarm.position.set(18, 11, 18);
  scene.add(rimWarm);

  const floorTex = makeGridTexture('#0b1528', 'rgba(56,214,255,0.12)', 'rgba(0,174,255,0.34)');
  floorTex.repeat.set(18, 18);
  const floorMat = new THREE.MeshStandardMaterial({
    map: floorTex,
    roughness: 0.55,
    metalness: 0.25,
  });

  const wallTex = makeGridTexture('#12223d', 'rgba(148,163,184,0.16)', 'rgba(56,214,255,0.45)');
  wallTex.repeat.set(8, 2);
  const wallMat = new THREE.MeshStandardMaterial({
    map: wallTex,
    roughness: 0.48,
    metalness: 0.3,
  });

  const coverTex = makeGridTexture('#1a2c4b', 'rgba(56,214,255,0.24)', 'rgba(56,214,255,0.75)');
  const coverMat = new THREE.MeshStandardMaterial({
    map: coverTex,
    roughness: 0.38,
    metalness: 0.38,
  });

  const rampMat = new THREE.MeshStandardMaterial({
    map: makeChevronTexture(),
    roughness: 0.35,
    metalness: 0.4,
  });

  const neonMat = new THREE.MeshBasicMaterial({ color: 0x38d6ff });
  const goldNeonMat = new THREE.MeshBasicMaterial({ color: 0xfbbf24 });
  const greenNeonMat = new THREE.MeshBasicMaterial({ color: 0x10b981 });

  const addBox = (
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    mat: THREE.Material,
    addCollider = true,
    neonTrim = false
  ): THREE.Mesh => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    mesh.position.set(x, y, z);
    scene.add(mesh);
    worldMeshes.push(mesh);

    if (neonTrim) {
      const strip = new THREE.Mesh(new THREE.BoxGeometry(w + 0.08, 0.12, d + 0.08), neonMat);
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

  /** Builds a visual + physically walkable sloped ramp */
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
        ? new THREE.BoxGeometry(widthX, 0.28, slopeLen)
        : new THREE.BoxGeometry(slopeLen, 0.28, widthZ);
    const mesh = new THREE.Mesh(geo, rampMat);
    mesh.position.set(cx, midY - 0.14, cz);
    if (r.axis === 'z') mesh.rotation.x = -tilt;
    else mesh.rotation.z = tilt;
    scene.add(mesh);
    worldMeshes.push(mesh);

    // Side glowing safety rails
    const railGeo =
      r.axis === 'z'
        ? new THREE.BoxGeometry(0.12, 0.14, slopeLen)
        : new THREE.BoxGeometry(slopeLen, 0.14, 0.12);
    for (const s of [-1, 1]) {
      const rail = new THREE.Mesh(railGeo, neonMat);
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

  // Floor (66m x 66m)
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(halfSize * 2, halfSize * 2), floorMat);
  floor.rotation.x = -Math.PI / 2;
  scene.add(floor);
  worldMeshes.push(floor);

  // Outer perimeter walls (height 10.5m)
  const S = halfSize;
  addBox(0, 5.25, -S, S * 2, 10.5, 1, wallMat, true, true);
  addBox(0, 5.25, S, S * 2, 10.5, 1, wallMat, true, true);
  addBox(-S, 5.25, 0, 1, 10.5, S * 2, wallMat, true, true);
  addBox(S, 5.25, 0, 1, 10.5, S * 2, wallMat, true, true);

  // Stadium banners on all 4 walls
  const bannerTex = makeBannerTexture('SKYLINE OPS // 3D BOOTH FPS', 'CLOUD9 × JETBRAINS ARENA');
  const bannerMat = new THREE.MeshBasicMaterial({ map: bannerTex });
  for (const [bx, bz, rotY] of [
    [0, -(S - 0.7), 0],
    [0, S - 0.7, Math.PI],
    [-(S - 0.7), 0, Math.PI / 2],
    [S - 0.7, 0, -Math.PI / 2],
  ] as const) {
    const b = new THREE.Mesh(new THREE.PlaneGeometry(20, 4.8), bannerMat);
    b.position.set(bx, 7.2, bz);
    b.rotation.y = rotY;
    scene.add(b);
  }

  // ===== 1. CENTRAL ELEVATED SKY DECK (+3.4m) + NORTH & SOUTH SMOOTH RAMPS =====
  addBox(0, 1.7, -3, 12, 3.4, 8, coverMat, true, true);
  // South ramp (z = 1 .. 9.5 rises from 0 at z=9.5 up to 3.4 at z=1)
  addRamp({ minX: -2.4, maxX: 2.4, minZ: 1.0, maxZ: 9.5, axis: 'z', yAtMin: 3.4, yAtMax: 0.0 });
  // North ramp (z = -15.5 .. -7.0 rises from 0 at z=-15.5 up to 3.4 at z=-7.0)
  addRamp({ minX: -2.4, maxX: 2.4, minZ: -15.5, maxZ: -7.0, axis: 'z', yAtMin: 0.0, yAtMax: 3.4 });

  // Low chest cover on top of central sky deck
  addBox(-3.6, 4.05, -3, 1.1, 1.3, 4.2, coverMat, true, true);
  addBox(3.6, 4.05, -3, 1.1, 1.3, 4.2, coverMat, true, true);

  // ===== 2. WEST & EAST ELEVATED SNIPER BALCONIES (+3.2m) WITH RAMPS =====
  addBox(-21, 1.6, -2, 6.5, 3.2, 13, coverMat, true, true);
  addRamp({ minX: -23.2, maxX: -18.8, minZ: 4.5, maxZ: 12.5, axis: 'z', yAtMin: 3.2, yAtMax: 0.0 });

  addBox(21, 1.6, -2, 6.5, 3.2, 13, coverMat, true, true);
  addRamp({ minX: 18.8, maxX: 23.2, minZ: 4.5, maxZ: 12.5, axis: 'z', yAtMin: 3.2, yAtMax: 0.0 });

  // ===== 3. TACTICAL PILLARS & MID-ARENA COVER =====
  for (const [px, pz] of [
    [-12, -16],
    [12, -16],
    [-12, 16],
    [12, 16],
  ] as const) {
    addBox(px, 3.5, pz, 2.8, 7.0, 2.8, coverMat, true, true);
  }
  // Low tactical peek walls
  addBox(-11, 0.9, -2, 1.4, 1.8, 5.2, coverMat, true, true);
  addBox(11, 0.9, -2, 1.4, 1.8, 5.2, coverMat, true, true);
  addBox(0, 0.9, 20.5, 8.2, 1.8, 1.4, coverMat, true, true);
  addBox(0, 0.9, -23.5, 8.2, 1.8, 1.4, coverMat, true, true);

  // ===== 4. FOUR HIGH-LAUNCH CYBER JUMP PADS =====
  for (const [jx, jz, boostY] of [
    [-14.5, 4.5, 15.8],
    [14.5, 4.5, 15.8],
    [-21, -13.5, 15.2],
    [21, -13.5, 15.2],
  ] as const) {
    const padBase = new THREE.Mesh(new THREE.CylinderGeometry(1.85, 2.1, 0.28, 24), coverMat);
    padBase.position.set(jx, 0.14, jz);
    scene.add(padBase);

    const padGlow = new THREE.Mesh(new THREE.RingGeometry(0.7, 1.55, 24), goldNeonMat);
    padGlow.rotation.x = -Math.PI / 2;
    padGlow.position.set(jx, 0.3, jz);
    scene.add(padGlow);

    jumpPads.push({ x: jx, z: jz, radius: 2.0, boostY });
  }

  // ===== 5. TWO CYBER SPEED BOOST STRIPS (high-mobility slide lanes!) =====
  const speedTex = makeChevronTexture();
  speedTex.repeat.set(1, 3);
  const speedMat = new THREE.MeshBasicMaterial({ map: speedTex, transparent: true, opacity: 0.9 });
  for (const [sx, sz, dz] of [
    [-27.5, 0, -1],
    [27.5, 0, -1],
  ] as const) {
    const strip = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 12), speedMat);
    strip.rotation.x = -Math.PI / 2;
    strip.position.set(sx, 0.04, sz);
    scene.add(strip);

    const border = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.06, 12.2), greenNeonMat);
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

  // Distant cyber city skyline
  const skyMat = new THREE.MeshStandardMaterial({
    color: 0x0a1930,
    emissive: 0x041126,
    roughness: 0.8,
  });
  for (let i = 0; i < 32; i++) {
    const angle = (i / 32) * Math.PI * 2;
    const dist = 48 + (i % 4) * 9;
    const bw = 5 + (i % 3) * 3;
    const bh = 20 + ((i * 7) % 30);
    const tower = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, bw), skyMat);
    tower.position.set(Math.cos(angle) * dist, bh * 0.5 - 2, Math.sin(angle) * dist);
    scene.add(tower);

    const crown = new THREE.Mesh(
      new THREE.BoxGeometry(bw + 0.15, 0.3, bw + 0.15),
      i % 3 === 0 ? goldNeonMat : neonMat
    );
    crown.position.set(Math.cos(angle) * dist, bh - 2.4, Math.sin(angle) * dist);
    scene.add(crown);
  }

  const spawnPoints = [
    new THREE.Vector3(-25, 0, -24),
    new THREE.Vector3(25, 0, -24),
    new THREE.Vector3(0, 0, -27),
    new THREE.Vector3(-26, 0, 22),
    new THREE.Vector3(26, 0, 22),
    new THREE.Vector3(-15, 0, -8),
    new THREE.Vector3(15, 0, -8),
    new THREE.Vector3(0, 3.4, -3),
    new THREE.Vector3(-21, 3.2, -4),
    new THREE.Vector3(21, 3.2, -4),
  ];

  // 6 Tactical Explosive Cyber Barrels (shoot to detonate for 9m AoE!)
  const barrelSpawns = [
    new THREE.Vector3(-7.5, 0, -12),
    new THREE.Vector3(7.5, 0, -12),
    new THREE.Vector3(-8.5, 0, 8),
    new THREE.Vector3(8.5, 0, 8),
    new THREE.Vector3(-16, 0, -18),
    new THREE.Vector3(16, 0, -18),
  ];

  // 8 Random Tactical Power-Up Spawn Nodes (high ground + flank lanes)
  const powerUpSpawns = [
    new THREE.Vector3(0, 3.4, -3),       // Top of central sky deck
    new THREE.Vector3(-21, 3.2, -2),     // West balcony
    new THREE.Vector3(21, 3.2, -2),      // East balcony
    new THREE.Vector3(0, 0, 15),         // South courtyard
    new THREE.Vector3(0, 0, -19.5),      // North lane
    new THREE.Vector3(-16, 0, 12),       // SW lane
    new THREE.Vector3(16, 0, 12),        // SE lane
    new THREE.Vector3(0, 0, -9.5),       // Mid lane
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
  };
}
