import * as THREE from 'three';

export type BotKind = 'striker' | 'heavy' | 'drone' | 'boss';

export interface BuiltBotModel {
  group: THREE.Group;
  hitMeshes: THREE.Object3D[];
  headTarget: THREE.Object3D;
  bodyMaterials: THREE.MeshStandardMaterial[];
  hpBarGroup: THREE.Group;
  hpBarFill: THREE.Mesh;
  /** Animated sub-parts updated every frame */
  animParts: {
    leftLeg?: THREE.Object3D;
    rightLeg?: THREE.Object3D;
    rotors?: THREE.Object3D[];
    rings?: THREE.Object3D[];
    pylons?: THREE.Object3D;
    core?: THREE.Object3D;
  };
}

function createHpBar(width: number, yPos: number): { group: THREE.Group; fill: THREE.Mesh } {
  const group = new THREE.Group();
  group.position.set(0, yPos, 0);
  group.visible = false;

  const bg = new THREE.Mesh(
    new THREE.PlaneGeometry(width, 0.13),
    new THREE.MeshBasicMaterial({ color: 0x050914, transparent: true, opacity: 0.85, side: THREE.DoubleSide })
  );
  group.add(bg);

  const fillGeo = new THREE.PlaneGeometry(width - 0.06, 0.08);
  fillGeo.translate((width - 0.06) * 0.5, 0, 0);
  const fill = new THREE.Mesh(
    fillGeo,
    new THREE.MeshBasicMaterial({ color: 0x38d6ff, side: THREE.DoubleSide })
  );
  fill.position.set(-(width - 0.06) * 0.5, 0, 0.01);
  group.add(fill);

  return { group, fill };
}

/**
 * High-detail articulated procedural 3D enemy models:
 * - Striker: bipedal cyber-trooper with animated legs, sloped armor, glowing visor helmet & rifle
 * - Heavy: armored juggernaut mech with shoulder pauldrons, glowing reactor & dual-optic helm
 * - Drone: twin-rotor hovering interceptor with spinning neon turbine rings & glowing optic core
 * - Boss (APEX SENTINEL): multi-ring floating mechanical fortress with 4 orbiting pylons & pulsing core
 */
export function buildBotModel(
  id: string,
  kind: BotKind,
  headHitboxScale: number
): BuiltBotModel {
  const group = new THREE.Group();
  const hitMeshes: THREE.Object3D[] = [];
  const bodyMaterials: THREE.MeshStandardMaterial[] = [];
  const animParts: BuiltBotModel['animParts'] = {};

  const tagBody = (m: THREE.Object3D) => {
    m.userData = { botId: id, zone: 'body' };
    hitMeshes.push(m);
  };
  const tagHead = (m: THREE.Object3D) => {
    m.userData = { botId: id, zone: 'head' };
    hitMeshes.push(m);
  };

  if (kind === 'striker') {
    const armorMat = new THREE.MeshStandardMaterial({
      color: 0x1e2c44,
      emissive: 0x0a1628,
      metalness: 0.7,
      roughness: 0.3,
    });
    const darkJoint = new THREE.MeshStandardMaterial({
      color: 0x0f172a,
      metalness: 0.65,
      roughness: 0.4,
    });
    const visorMat = new THREE.MeshBasicMaterial({ color: 0xff3b5c });
    const glowTrim = new THREE.MeshBasicMaterial({ color: 0x38d6ff });
    bodyMaterials.push(armorMat);

    // Animated bipedal legs
    const makeLeg = (xOff: number) => {
      const legPivot = new THREE.Group();
      legPivot.position.set(xOff, 0.78, 0);
      const thigh = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.44, 0.24), darkJoint);
      thigh.position.y = -0.2;
      const shin = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.44, 0.28), armorMat);
      shin.position.set(0, -0.56, 0.03);
      const kneeGlow = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.08, 0.3), glowTrim);
      kneeGlow.position.set(0, -0.38, 0.04);
      legPivot.add(thigh, shin, kneeGlow);
      tagBody(shin);
      return legPivot;
    };
    const leftLeg = makeLeg(-0.2);
    const rightLeg = makeLeg(0.2);
    group.add(leftLeg, rightLeg);
    animParts.leftLeg = leftLeg;
    animParts.rightLeg = rightLeg;

    // Pelvis & sloped armored torso
    const pelvis = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.22, 0.34), darkJoint);
    pelvis.position.y = 0.84;
    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.68, 0.44), armorMat);
    torso.position.y = 1.28;
    const chestPlate = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.38, 0.48), armorMat);
    chestPlate.position.set(0, 1.36, 0.04);
    const reactor = new THREE.Mesh(new THREE.OctahedronGeometry(0.12, 0), visorMat);
    reactor.position.set(0, 1.34, 0.29);
    group.add(pelvis, torso, chestPlate, reactor);
    tagBody(torso);
    tagBody(chestPlate);

    // Angled shoulder pauldrons & rifle arm
    for (const sx of [-0.46, 0.46]) {
      const pauldron = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.28, 0.38), armorMat);
      pauldron.position.set(sx, 1.54, 0);
      pauldron.rotation.z = sx < 0 ? 0.28 : -0.28;
      group.add(pauldron);
      tagBody(pauldron);
    }
    const rightArm = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.18, 0.56), darkJoint);
    rightArm.position.set(0.42, 1.24, 0.24);
    const rifle = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.14, 0.68), armorMat);
    rifle.position.set(0.42, 1.26, 0.55);
    const rifleTip = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 0.16), visorMat);
    rifleTip.position.set(0.42, 1.26, 0.92);
    group.add(rightArm, rifle, rifleTip);

    // Sleek cyber helmet + glowing wrap-around visor + clear headshot hitbox
    const headGroup = new THREE.Group();
    headGroup.position.set(0, 1.84, 0.02);
    const helmet = new THREE.Mesh(new THREE.OctahedronGeometry(0.27, 1), armorMat);
    helmet.scale.set(0.95, 1.08, 1.05);
    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.16, 0.24), visorMat);
    visor.position.set(0, 0.02, 0.16);
    const crest = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.14, 0.34), glowTrim);
    crest.position.set(0, 0.24, -0.02);
    const headHit = new THREE.Mesh(
      new THREE.SphereGeometry(0.32 * headHitboxScale, 12, 12),
      new THREE.MeshBasicMaterial({ visible: false })
    );
    headGroup.add(helmet, visor, crest, headHit);
    group.add(headGroup);
    tagHead(helmet);
    tagHead(visor);
    tagHead(headHit);

    const hpBar = createHpBar(1.05, 2.38);
    group.add(hpBar.group);

    return {
      group,
      hitMeshes,
      headTarget: headGroup,
      bodyMaterials,
      hpBarGroup: hpBar.group,
      hpBarFill: hpBar.fill,
      animParts,
    };
  }

  if (kind === 'heavy') {
    const hullMat = new THREE.MeshStandardMaterial({
      color: 0x311842,
      emissive: 0x1a0a24,
      metalness: 0.76,
      roughness: 0.28,
    });
    const steelMat = new THREE.MeshStandardMaterial({
      color: 0x181c2e,
      metalness: 0.8,
      roughness: 0.32,
    });
    const goldVisor = new THREE.MeshBasicMaterial({ color: 0xfbbf24 });
    const purpleGlow = new THREE.MeshBasicMaterial({ color: 0xc084fc });
    bodyMaterials.push(hullMat);

    const makeHeavyLeg = (xOff: number) => {
      const p = new THREE.Group();
      p.position.set(xOff, 0.96, 0);
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.94, 0.42), steelMat);
      leg.position.y = -0.46;
      const plate = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.5, 0.46), hullMat);
      plate.position.y = -0.62;
      p.add(leg, plate);
      tagBody(leg);
      tagBody(plate);
      return p;
    };
    const leftLeg = makeHeavyLeg(-0.34);
    const rightLeg = makeHeavyLeg(0.34);
    group.add(leftLeg, rightLeg);
    animParts.leftLeg = leftLeg;
    animParts.rightLeg = rightLeg;

    // Massive titan chest + reactor core
    const torso = new THREE.Mesh(new THREE.BoxGeometry(1.18, 1.05, 0.72), hullMat);
    torso.position.y = 1.54;
    const reactor = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.14, 14), purpleGlow);
    reactor.rotation.x = Math.PI / 2;
    reactor.position.set(0, 1.58, 0.36);
    group.add(torso, reactor);
    tagBody(torso);

    // Towering shoulder armor blocks + dual arm cannons
    for (const sx of [-0.78, 0.78]) {
      const shoulder = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.56, 0.64), hullMat);
      shoulder.position.set(sx, 1.94, 0);
      const strip = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.1, 0.66), purpleGlow);
      strip.position.set(sx, 2.08, 0);
      const cannon = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 0.85, 10), steelMat);
      cannon.rotation.x = Math.PI / 2;
      cannon.position.set(sx, 1.44, 0.42);
      group.add(shoulder, strip, cannon);
      tagBody(shoulder);
    }

    // Armoured dreadnought helm with bright gold twin optics
    const headGroup = new THREE.Group();
    headGroup.position.set(0, 2.32, 0.08);
    const helm = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.48, 0.52), steelMat);
    const goldMask = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.2, 0.24), goldVisor);
    goldMask.position.set(0, 0.02, 0.2);
    const crownHalo = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.04, 8, 20), goldVisor);
    crownHalo.rotation.x = Math.PI / 2;
    crownHalo.position.y = 0.26;
    const headHit = new THREE.Mesh(
      new THREE.SphereGeometry(0.39 * headHitboxScale, 12, 12),
      new THREE.MeshBasicMaterial({ visible: false })
    );
    headGroup.add(helm, goldMask, crownHalo, headHit);
    group.add(headGroup);
    tagHead(helm);
    tagHead(goldMask);
    tagHead(headHit);

    const hpBar = createHpBar(1.5, 2.95);
    group.add(hpBar.group);

    return {
      group,
      hitMeshes,
      headTarget: headGroup,
      bodyMaterials,
      hpBarGroup: hpBar.group,
      hpBarFill: hpBar.fill,
      animParts,
    };
  }

  if (kind === 'drone') {
    const hullMat = new THREE.MeshStandardMaterial({
      color: 0x16243b,
      emissive: 0x071529,
      metalness: 0.78,
      roughness: 0.24,
    });
    const cyanGlow = new THREE.MeshBasicMaterial({ color: 0x38d6ff });
    const eyeGlow = new THREE.MeshBasicMaterial({ color: 0xff3b5c });
    bodyMaterials.push(hullMat);

    // Sleek central fuselage + wings
    const pod = new THREE.Mesh(new THREE.OctahedronGeometry(0.56, 1), hullMat);
    pod.scale.set(1.25, 0.65, 1.3);
    const wingBar = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.12, 0.32), hullMat);
    group.add(pod, wingBar);
    tagBody(pod);
    tagBody(wingBar);

    // Twin spinning neon turbine rotors
    const rotors: THREE.Object3D[] = [];
    for (const sx of [-1.05, 1.05]) {
      const rotorGroup = new THREE.Group();
      rotorGroup.position.set(sx, 0.08, 0);
      const shroud = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.055, 8, 20), cyanGlow);
      shroud.rotation.x = Math.PI / 2;
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.74, 0.03, 0.09), cyanGlow);
      const blade2 = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.03, 0.74), cyanGlow);
      rotorGroup.add(shroud, blade, blade2);
      group.add(rotorGroup);
      rotors.push(rotorGroup);
    }
    animParts.rotors = rotors;

    // Prominent glowing central optic eye (headshot crit core!)
    const eyeGroup = new THREE.Group();
    eyeGroup.position.set(0, 0, 0.56);
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.32, 14, 14), eyeGlow);
    const eyeRing = new THREE.Mesh(new THREE.TorusGeometry(0.38, 0.04, 8, 20), cyanGlow);
    const eyeHit = new THREE.Mesh(
      new THREE.SphereGeometry(0.4 * headHitboxScale, 12, 12),
      new THREE.MeshBasicMaterial({ visible: false })
    );
    eyeGroup.add(eye, eyeRing, eyeHit);
    group.add(eyeGroup);
    tagHead(eye);
    tagHead(eyeHit);

    const hpBar = createHpBar(1.3, 0.85);
    group.add(hpBar.group);

    return {
      group,
      hitMeshes,
      headTarget: eyeGroup,
      bodyMaterials,
      hpBarGroup: hpBar.group,
      hpBarFill: hpBar.fill,
      animParts,
    };
  }

  // BOSS: APEX SENTINEL — Multi-ring floating mechanical citadel
  const bossArmor = new THREE.MeshStandardMaterial({
    color: 0x1a152d,
    emissive: 0x3b0718,
    metalness: 0.82,
    roughness: 0.22,
  });
  const crimsonGlow = new THREE.MeshBasicMaterial({ color: 0xff2e63 });
  const goldCoreMat = new THREE.MeshBasicMaterial({ color: 0xfbbf24 });
  bodyMaterials.push(bossArmor);

  const shell = new THREE.Mesh(new THREE.IcosahedronGeometry(1.95, 0), bossArmor);
  group.add(shell);
  tagBody(shell);

  // Dual counter-rotating energy rings
  const ring1 = new THREE.Mesh(new THREE.TorusGeometry(2.75, 0.14, 10, 36), crimsonGlow);
  const ring2 = new THREE.Mesh(new THREE.TorusGeometry(3.25, 0.1, 10, 36), goldCoreMat);
  ring2.rotation.x = Math.PI / 3;
  group.add(ring1, ring2);
  animParts.rings = [ring1, ring2];

  // 4 Orbiting Fortress Pylons
  const pylons = new THREE.Group();
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2;
    const pylon = new THREE.Mesh(new THREE.BoxGeometry(0.65, 1.5, 0.65), bossArmor);
    pylon.position.set(Math.cos(a) * 2.55, 0, Math.sin(a) * 2.55);
    const tip = new THREE.Mesh(new THREE.OctahedronGeometry(0.32, 0), crimsonGlow);
    tip.position.set(Math.cos(a) * 2.55, 0.95, Math.sin(a) * 2.55);
    pylons.add(pylon, tip);
    tagBody(pylon);
  }
  group.add(pylons);
  animParts.pylons = pylons;

  // Massive pulsing golden critical core in front
  const coreGroup = new THREE.Group();
  coreGroup.position.set(0, 0, 1.55);
  const coreSphere = new THREE.Mesh(new THREE.OctahedronGeometry(0.92, 1), goldCoreMat);
  const coreHit = new THREE.Mesh(
    new THREE.SphereGeometry(1.05 * headHitboxScale, 14, 14),
    new THREE.MeshBasicMaterial({ visible: false })
  );
  coreGroup.add(coreSphere, coreHit);
  group.add(coreGroup);
  tagHead(coreSphere);
  tagHead(coreHit);
  animParts.core = coreSphere;

  const hpBar = createHpBar(3.6, 3.2);
  group.add(hpBar.group);

  return {
    group,
    hitMeshes,
    headTarget: coreGroup,
    bodyMaterials,
    hpBarGroup: hpBar.group,
    hpBarFill: hpBar.fill,
    animParts,
  };
}
