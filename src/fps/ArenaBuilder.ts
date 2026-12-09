import * as THREE from 'three';

export interface BoxCollider {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
}

export interface JumpPad {
  x: number;
  z: number;
  radius: number;
  boostY: number;
}

export interface ArenaData {
  colliders: BoxCollider[];
  jumpPads: JumpPad[];
  spawnPoints: THREE.Vector3[];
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
  ctx.font = '900 72px "Segoe UI", system-ui, sans-serif';
  ctx.fillText(title, 512, 130);

  ctx.fillStyle = '#38d6ff';
  ctx.font = '800 30px "Segoe UI", system-ui, sans-serif';
  ctx.fillText(subtitle, 512, 194);

  return new THREE.CanvasTexture(c);
}

export function buildArena(scene: THREE.Scene): ArenaData {
  const colliders: BoxCollider[] = [];
  const jumpPads: JumpPad[] = [];
  const worldMeshes: THREE.Object3D[] = [];

  // Atmospheric cyber sky + subtle fog for dramatic depth
  scene.background = new THREE.Color(0x050c1d);
  scene.fog = new THREE.FogExp2(0x061024, 0.0155);

  // Lighting rig
  const hemi = new THREE.HemisphereLight(0x7dd3fc, 0x0f172a, 1.15);
  scene.add(hemi);

  const dirLight = new THREE.DirectionalLight(0xe0f2fe, 1.45);
  dirLight.position.set(18, 34, 16);
  scene.add(dirLight);

  const rimBlue = new THREE.PointLight(0x00aeff, 26, 48, 1.6);
  rimBlue.position.set(-14, 10, -14);
  scene.add(rimBlue);

  const rimWarm = new THREE.PointLight(0xff4d6d, 18, 42, 1.6);
  rimWarm.position.set(14, 9, 14);
  scene.add(rimWarm);

  // Materials
  const floorTex = makeGridTexture('#0b1528', 'rgba(56,214,255,0.12)', 'rgba(0,174,255,0.34)');
  floorTex.repeat.set(14, 14);
  const floorMat = new THREE.MeshStandardMaterial({
    map: floorTex,
    roughness: 0.55,
    metalness: 0.25,
  });

  const wallTex = makeGridTexture('#12223d', 'rgba(148,163,184,0.16)', 'rgba(56,214,255,0.45)');
  wallTex.repeat.set(6, 2);
  const wallMat = new THREE.MeshStandardMaterial({
    map: wallTex,
    roughness: 0.48,
    metalness: 0.3,
  });

  const coverTex = makeGridTexture('#1a2c4b', 'rgba(56,214,255,0.22)', 'rgba(56,214,255,0.75)');
  const coverMat = new THREE.MeshStandardMaterial({
    map: coverTex,
    roughness: 0.4,
    metalness: 0.35,
  });

  const neonMat = new THREE.MeshBasicMaterial({ color: 0x38d6ff });
  const goldNeonMat = new THREE.MeshBasicMaterial({ color: 0xfbbf24 });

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

  // Floor (48m x 48m)
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(48, 48), floorMat);
  floor.rotation.x = -Math.PI / 2;
  scene.add(floor);
  worldMeshes.push(floor);

  // Outer perimeter walls (48m x 48m, height 9m)
  addBox(0, 4.5, -24, 48, 9, 1, wallMat, true, true);
  addBox(0, 4.5, 24, 48, 9, 1, wallMat, true, true);
  addBox(-24, 4.5, 0, 1, 9, 48, wallMat, true, true);
  addBox(24, 4.5, 0, 1, 9, 48, wallMat, true, true);

  // Arena overhead stadium billboard banners
  const bannerTex = makeBannerTexture('SKYLINE OPS // 3D BOOTH FPS', 'CLOUD9 × JETBRAINS ARENA');
  const bannerMat = new THREE.MeshBasicMaterial({ map: bannerTex });
  for (const [bx, bz, rotY] of [
    [0, -23.3, 0],
    [0, 23.3, Math.PI],
    [-23.3, 0, Math.PI / 2],
    [23.3, 0, -Math.PI / 2],
  ] as const) {
    const b = new THREE.Mesh(new THREE.PlaneGeometry(16, 4), bannerMat);
    b.position.set(bx, 6.2, bz);
    b.rotation.y = rotY;
    scene.add(b);
  }

  // Central elevated sniper platform (height 2.8m) + stepped climbable ledges on sides
  addBox(0, 1.4, -4, 9.5, 2.8, 6.5, coverMat, true, true);
  addBox(-6.3, 0.7, -4, 3.2, 1.4, 4.2, coverMat, true, false);
  addBox(6.3, 0.7, -4, 3.2, 1.4, 4.2, coverMat, true, false);

  // 4 Tactical Pillars with neon crowns
  for (const [px, pz] of [
    [-12, -11],
    [12, -11],
    [-12, 9],
    [12, 9],
  ] as const) {
    addBox(px, 3.2, pz, 2.6, 6.4, 2.6, coverMat, true, true);
  }

  // 4 Low tactical chest-high peek barriers
  addBox(-8, 0.9, 1.5, 4.2, 1.8, 1.1, coverMat, true, true);
  addBox(8, 0.9, 1.5, 4.2, 1.8, 1.1, coverMat, true, true);
  addBox(0, 0.9, 12.5, 6.8, 1.8, 1.2, coverMat, true, true);
  addBox(0, 0.9, -15.5, 6.8, 1.8, 1.2, coverMat, true, true);

  // 2 Glowing Cyber Jump Pads (launch player 10m into air for mid-air trickshots!)
  for (const [jx, jz] of [
    [-16.5, -1.5],
    [16.5, -1.5],
  ] as const) {
    const padBase = new THREE.Mesh(new THREE.CylinderGeometry(1.75, 2.0, 0.28, 24), coverMat);
    padBase.position.set(jx, 0.14, jz);
    scene.add(padBase);

    const padGlow = new THREE.Mesh(new THREE.RingGeometry(0.65, 1.45, 24), goldNeonMat);
    padGlow.rotation.x = -Math.PI / 2;
    padGlow.position.set(jx, 0.3, jz);
    scene.add(padGlow);

    jumpPads.push({ x: jx, z: jz, radius: 1.85, boostY: 14.5 });
  }

  // Distant cyber city skyline silhouettes beyond the arena walls
  const skyMat = new THREE.MeshStandardMaterial({
    color: 0x0a1930,
    emissive: 0x041126,
    roughness: 0.8,
  });
  for (let i = 0; i < 28; i++) {
    const angle = (i / 28) * Math.PI * 2;
    const dist = 36 + (i % 4) * 7;
    const bw = 4 + (i % 3) * 2.5;
    const bh = 16 + ((i * 7) % 26);
    const tower = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, bw), skyMat);
    tower.position.set(Math.cos(angle) * dist, bh * 0.5 - 2, Math.sin(angle) * dist);
    scene.add(tower);

    const crown = new THREE.Mesh(
      new THREE.BoxGeometry(bw + 0.15, 0.25, bw + 0.15),
      i % 3 === 0 ? goldNeonMat : neonMat
    );
    crown.position.set(Math.cos(angle) * dist, bh - 2.4, Math.sin(angle) * dist);
    scene.add(crown);
  }

  const spawnPoints = [
    new THREE.Vector3(-18, 0, -18),
    new THREE.Vector3(18, 0, -18),
    new THREE.Vector3(0, 0, -19.5),
    new THREE.Vector3(-19, 0, 14),
    new THREE.Vector3(19, 0, 14),
    new THREE.Vector3(-16, 0, 0),
    new THREE.Vector3(16, 0, 0),
    new THREE.Vector3(0, 2.8, -4), // High ground flanker!
  ];

  return { colliders, jumpPads, spawnPoints, worldMeshes };
}
