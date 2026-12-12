import { BoxGeometry, CylinderGeometry, DoubleSide, Group, IcosahedronGeometry, Mesh, MeshBasicMaterial, MeshStandardMaterial, Object3D, OctahedronGeometry, PlaneGeometry, ShaderMaterial, SphereGeometry, TorusGeometry } from 'three';
import { createHexShieldMaterial } from './HexShieldShader';
import { cloneGlbModel } from './ModelLibrary';

export type BotKind = 'striker' | 'heavy' | 'drone' | 'boss';

export interface BuiltBotModel {
  group: Group;
  hitMeshes: Object3D[];
  headTarget: Object3D;
  bodyMaterials: MeshStandardMaterial[];
  hpBarGroup: Group;
  hpBarFill: Mesh;
  /** Boss 专属 GLSL 六边形蜂窝能量护盾 */
  shieldMesh?: Mesh;
  shieldMat?: ShaderMaterial;
  /** Animated sub-parts updated every frame */
  animParts: {
    leftLeg?: Object3D;
    rightLeg?: Object3D;
    rotors?: Object3D[];
    rings?: Object3D[];
    pylons?: Object3D;
    core?: Object3D;
  };
}

function createHpBar(width: number, yPos: number): { group: Group; fill: Mesh } {
  const group = new Group();
  group.position.set(0, yPos, 0);
  group.visible = false;

  const bg = new Mesh(
    new PlaneGeometry(width, 0.13),
    new MeshBasicMaterial({ color: 0x050914, transparent: true, opacity: 0.85, side: DoubleSide })
  );
  group.add(bg);

  const fillGeo = new PlaneGeometry(width - 0.06, 0.08);
  fillGeo.translate((width - 0.06) * 0.5, 0, 0);
  const fill = new Mesh(
    fillGeo,
    new MeshBasicMaterial({ color: 0x38d6ff, side: DoubleSide })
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
  const group = new Group();
  const hitMeshes: Object3D[] = [];
  const bodyMaterials: MeshStandardMaterial[] = [];
  const animParts: BuiltBotModel['animParts'] = {};

  const tagBody = (m: Object3D) => {
    m.userData = { botId: id, zone: 'body' };
    m.castShadow = true;
    hitMeshes.push(m);
  };
  const tagHead = (m: Object3D) => {
    m.userData = { botId: id, zone: 'head' };
    if (m instanceof Mesh && (m.material as MeshBasicMaterial).visible !== false) m.castShadow = true;
    hitMeshes.push(m);
  };

  // Prefer high-detail Blender hard-surface PBR GLB model when preloaded!
  const glb = cloneGlbModel(kind, true);
  if (glb) {
    group.add(glb);
    const headNodeName = kind === 'boss' ? 'CoreGroup' : 'HeadGroup';
    const headNode = glb.getObjectByName(headNodeName) ?? glb;
    const isDescendantOf = (obj: Object3D, anc: Object3D): boolean => {
      let cur: Object3D | null = obj;
      while (cur) {
        if (cur === anc) return true;
        cur = cur.parent;
      }
      return false;
    };

    const seenMats = new Set<MeshStandardMaterial>();
    glb.traverse((obj) => {
      if (obj instanceof Mesh) {
        const inHead = headNode !== glb && isDescendantOf(obj, headNode);
        if (inHead) tagHead(obj);
        else tagBody(obj);

        const mat = obj.material;
        if (mat instanceof MeshStandardMaterial && !seenMats.has(mat)) {
          const n = (mat.name || '').toLowerCase();
          if (!n.includes('neon') && !n.includes('glow') && !n.includes('glass')) {
            seenMats.add(mat);
            bodyMaterials.push(mat);
          }
        }
      }
    });

    // Attach forgiving scaled headshot/core invisible sphere inside HeadGroup / CoreGroup
    const hitRadius =
      kind === 'boss' ? 1.05 : kind === 'heavy' ? 0.39 : kind === 'drone' ? 0.4 : 0.32;
    const headHit = new Mesh(
      new SphereGeometry(hitRadius * headHitboxScale, 12, 12),
      new MeshBasicMaterial({ visible: false })
    );
    headNode.add(headHit);
    tagHead(headHit);

    // Bind Blender named animation pivots
    const leftLeg = glb.getObjectByName('LeftLeg');
    const rightLeg = glb.getObjectByName('RightLeg');
    if (leftLeg && rightLeg) {
      animParts.leftLeg = leftLeg;
      animParts.rightLeg = rightLeg;
    }
    const rotorL = glb.getObjectByName('RotorL');
    const rotorR = glb.getObjectByName('RotorR');
    if (rotorL && rotorR) animParts.rotors = [rotorL, rotorR];
    const ring1 = glb.getObjectByName('Ring1');
    const ring2 = glb.getObjectByName('Ring2');
    if (ring1 && ring2) animParts.rings = [ring1, ring2];
    const pylons = glb.getObjectByName('Pylons');
    if (pylons) animParts.pylons = pylons;
    const core = glb.getObjectByName('GoldenCore');
    if (core) animParts.core = core;

    const hpBar =
      kind === 'boss'
        ? createHpBar(3.6, 3.2)
        : kind === 'heavy'
          ? createHpBar(1.5, 2.95)
          : kind === 'drone'
            ? createHpBar(1.3, 0.85)
            : createHpBar(1.05, 2.38);
    group.add(hpBar.group);

    let shieldMesh: Mesh | undefined;
    let shieldMat: ShaderMaterial | undefined;
    if (kind === 'boss') {
      shieldMat = createHexShieldMaterial();
      shieldMesh = new Mesh(new CylinderGeometry(3.65, 3.65, 5.4, 36, 1, true), shieldMat);
      shieldMesh.userData = { botId: id, zone: 'shield' };
      group.add(shieldMesh);
      hitMeshes.push(shieldMesh);
    }

    return {
      group,
      hitMeshes,
      headTarget: headNode,
      bodyMaterials,
      hpBarGroup: hpBar.group,
      hpBarFill: hpBar.fill,
      shieldMesh,
      shieldMat,
      animParts,
    };
  }

  if (kind === 'striker') {
    const armorMat = new MeshStandardMaterial({
      color: 0x1e2c44,
      emissive: 0x0a1628,
      metalness: 0.7,
      roughness: 0.3,
    });
    const darkJoint = new MeshStandardMaterial({
      color: 0x0f172a,
      metalness: 0.65,
      roughness: 0.4,
    });
    const visorMat = new MeshBasicMaterial({ color: 0xff3b5c });
    const glowTrim = new MeshBasicMaterial({ color: 0x38d6ff });
    bodyMaterials.push(armorMat);

    // Animated bipedal legs
    const makeLeg = (xOff: number) => {
      const legPivot = new Group();
      legPivot.position.set(xOff, 0.78, 0);
      const thigh = new Mesh(new BoxGeometry(0.22, 0.44, 0.24), darkJoint);
      thigh.position.y = -0.2;
      const shin = new Mesh(new BoxGeometry(0.24, 0.44, 0.28), armorMat);
      shin.position.set(0, -0.56, 0.03);
      const kneeGlow = new Mesh(new BoxGeometry(0.16, 0.08, 0.3), glowTrim);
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
    const pelvis = new Mesh(new BoxGeometry(0.56, 0.22, 0.34), darkJoint);
    pelvis.position.y = 0.84;
    const torso = new Mesh(new BoxGeometry(0.72, 0.68, 0.44), armorMat);
    torso.position.y = 1.28;
    const chestPlate = new Mesh(new BoxGeometry(0.58, 0.38, 0.48), armorMat);
    chestPlate.position.set(0, 1.36, 0.04);
    const reactor = new Mesh(new OctahedronGeometry(0.12, 0), visorMat);
    reactor.position.set(0, 1.34, 0.29);
    group.add(pelvis, torso, chestPlate, reactor);
    tagBody(torso);
    tagBody(chestPlate);

    // Angled shoulder pauldrons & rifle arm
    for (const sx of [-0.46, 0.46]) {
      const pauldron = new Mesh(new BoxGeometry(0.26, 0.28, 0.38), armorMat);
      pauldron.position.set(sx, 1.54, 0);
      pauldron.rotation.z = sx < 0 ? 0.28 : -0.28;
      group.add(pauldron);
      tagBody(pauldron);
    }
    const rightArm = new Mesh(new BoxGeometry(0.18, 0.18, 0.56), darkJoint);
    rightArm.position.set(0.42, 1.24, 0.24);
    const rifle = new Mesh(new BoxGeometry(0.12, 0.14, 0.68), armorMat);
    rifle.position.set(0.42, 1.26, 0.55);
    const rifleTip = new Mesh(new BoxGeometry(0.06, 0.06, 0.16), visorMat);
    rifleTip.position.set(0.42, 1.26, 0.92);
    group.add(rightArm, rifle, rifleTip);

    // Sleek cyber helmet + glowing wrap-around visor + clear headshot hitbox
    const headGroup = new Group();
    headGroup.position.set(0, 1.84, 0.02);
    const helmet = new Mesh(new OctahedronGeometry(0.27, 1), armorMat);
    helmet.scale.set(0.95, 1.08, 1.05);
    const visor = new Mesh(new BoxGeometry(0.42, 0.16, 0.24), visorMat);
    visor.position.set(0, 0.02, 0.16);
    const crest = new Mesh(new BoxGeometry(0.08, 0.14, 0.34), glowTrim);
    crest.position.set(0, 0.24, -0.02);
    const headHit = new Mesh(
      new SphereGeometry(0.32 * headHitboxScale, 12, 12),
      new MeshBasicMaterial({ visible: false })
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
    const hullMat = new MeshStandardMaterial({
      color: 0x311842,
      emissive: 0x1a0a24,
      metalness: 0.76,
      roughness: 0.28,
    });
    const steelMat = new MeshStandardMaterial({
      color: 0x181c2e,
      metalness: 0.8,
      roughness: 0.32,
    });
    const goldVisor = new MeshBasicMaterial({ color: 0xfbbf24 });
    const purpleGlow = new MeshBasicMaterial({ color: 0xc084fc });
    bodyMaterials.push(hullMat);

    const makeHeavyLeg = (xOff: number) => {
      const p = new Group();
      p.position.set(xOff, 0.96, 0);
      const leg = new Mesh(new BoxGeometry(0.38, 0.94, 0.42), steelMat);
      leg.position.y = -0.46;
      const plate = new Mesh(new BoxGeometry(0.42, 0.5, 0.46), hullMat);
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
    const torso = new Mesh(new BoxGeometry(1.18, 1.05, 0.72), hullMat);
    torso.position.y = 1.54;
    const reactor = new Mesh(new CylinderGeometry(0.22, 0.22, 0.14, 14), purpleGlow);
    reactor.rotation.x = Math.PI / 2;
    reactor.position.set(0, 1.58, 0.36);
    group.add(torso, reactor);
    tagBody(torso);

    // Towering shoulder armor blocks + dual arm cannons
    for (const sx of [-0.78, 0.78]) {
      const shoulder = new Mesh(new BoxGeometry(0.48, 0.56, 0.64), hullMat);
      shoulder.position.set(sx, 1.94, 0);
      const strip = new Mesh(new BoxGeometry(0.5, 0.1, 0.66), purpleGlow);
      strip.position.set(sx, 2.08, 0);
      const cannon = new Mesh(new CylinderGeometry(0.11, 0.13, 0.85, 10), steelMat);
      cannon.rotation.x = Math.PI / 2;
      cannon.position.set(sx, 1.44, 0.42);
      group.add(shoulder, strip, cannon);
      tagBody(shoulder);
    }

    // Armoured dreadnought helm with bright gold twin optics
    const headGroup = new Group();
    headGroup.position.set(0, 2.32, 0.08);
    const helm = new Mesh(new BoxGeometry(0.54, 0.48, 0.52), steelMat);
    const goldMask = new Mesh(new BoxGeometry(0.46, 0.2, 0.24), goldVisor);
    goldMask.position.set(0, 0.02, 0.2);
    const crownHalo = new Mesh(new TorusGeometry(0.34, 0.04, 8, 20), goldVisor);
    crownHalo.rotation.x = Math.PI / 2;
    crownHalo.position.y = 0.26;
    const headHit = new Mesh(
      new SphereGeometry(0.39 * headHitboxScale, 12, 12),
      new MeshBasicMaterial({ visible: false })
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
    const hullMat = new MeshStandardMaterial({
      color: 0x16243b,
      emissive: 0x071529,
      metalness: 0.78,
      roughness: 0.24,
    });
    const cyanGlow = new MeshBasicMaterial({ color: 0x38d6ff });
    const eyeGlow = new MeshBasicMaterial({ color: 0xff3b5c });
    bodyMaterials.push(hullMat);

    // Sleek central fuselage + wings
    const pod = new Mesh(new OctahedronGeometry(0.56, 1), hullMat);
    pod.scale.set(1.25, 0.65, 1.3);
    const wingBar = new Mesh(new BoxGeometry(2.1, 0.12, 0.32), hullMat);
    group.add(pod, wingBar);
    tagBody(pod);
    tagBody(wingBar);

    // Twin spinning neon turbine rotors
    const rotors: Object3D[] = [];
    for (const sx of [-1.05, 1.05]) {
      const rotorGroup = new Group();
      rotorGroup.position.set(sx, 0.08, 0);
      const shroud = new Mesh(new TorusGeometry(0.42, 0.055, 8, 20), cyanGlow);
      shroud.rotation.x = Math.PI / 2;
      const blade = new Mesh(new BoxGeometry(0.74, 0.03, 0.09), cyanGlow);
      const blade2 = new Mesh(new BoxGeometry(0.09, 0.03, 0.74), cyanGlow);
      rotorGroup.add(shroud, blade, blade2);
      group.add(rotorGroup);
      rotors.push(rotorGroup);
    }
    animParts.rotors = rotors;

    // Prominent glowing central optic eye (headshot crit core!)
    const eyeGroup = new Group();
    eyeGroup.position.set(0, 0, 0.56);
    const eye = new Mesh(new SphereGeometry(0.32, 14, 14), eyeGlow);
    const eyeRing = new Mesh(new TorusGeometry(0.38, 0.04, 8, 20), cyanGlow);
    const eyeHit = new Mesh(
      new SphereGeometry(0.4 * headHitboxScale, 12, 12),
      new MeshBasicMaterial({ visible: false })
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
  const bossArmor = new MeshStandardMaterial({
    color: 0x1a152d,
    emissive: 0x3b0718,
    metalness: 0.82,
    roughness: 0.22,
  });
  const crimsonGlow = new MeshBasicMaterial({ color: 0xff2e63 });
  const goldCoreMat = new MeshBasicMaterial({ color: 0xfbbf24 });
  bodyMaterials.push(bossArmor);

  const shell = new Mesh(new IcosahedronGeometry(1.95, 0), bossArmor);
  group.add(shell);
  tagBody(shell);

  // Dual counter-rotating energy rings
  const ring1 = new Mesh(new TorusGeometry(2.75, 0.14, 10, 36), crimsonGlow);
  const ring2 = new Mesh(new TorusGeometry(3.25, 0.1, 10, 36), goldCoreMat);
  ring2.rotation.x = Math.PI / 3;
  group.add(ring1, ring2);
  animParts.rings = [ring1, ring2];

  // 4 Orbiting Fortress Pylons
  const pylons = new Group();
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2;
    const pylon = new Mesh(new BoxGeometry(0.65, 1.5, 0.65), bossArmor);
    pylon.position.set(Math.cos(a) * 2.55, 0, Math.sin(a) * 2.55);
    const tip = new Mesh(new OctahedronGeometry(0.32, 0), crimsonGlow);
    tip.position.set(Math.cos(a) * 2.55, 0.95, Math.sin(a) * 2.55);
    pylons.add(pylon, tip);
    tagBody(pylon);
  }
  group.add(pylons);
  animParts.pylons = pylons;

  // Massive pulsing golden critical core in front
  const coreGroup = new Group();
  coreGroup.position.set(0, 0, 1.55);
  const coreSphere = new Mesh(new OctahedronGeometry(0.92, 1), goldCoreMat);
  const coreHit = new Mesh(
    new SphereGeometry(1.05 * headHitboxScale, 14, 14),
    new MeshBasicMaterial({ visible: false })
  );
  coreGroup.add(coreSphere, coreHit);
  group.add(coreGroup);
  tagHead(coreSphere);
  tagHead(coreHit);
  animParts.core = coreSphere;

  const hpBar = createHpBar(3.6, 3.2);
  group.add(hpBar.group);

  const shieldMat = createHexShieldMaterial();
  const shieldMesh = new Mesh(new CylinderGeometry(3.65, 3.65, 5.4, 36, 1, true), shieldMat);
  shieldMesh.userData = { botId: id, zone: 'shield' };
  group.add(shieldMesh);
  hitMeshes.push(shieldMesh);

  return {
    group,
    hitMeshes,
    headTarget: coreGroup,
    bodyMaterials,
    hpBarGroup: hpBar.group,
    hpBarFill: hpBar.fill,
    shieldMesh,
    shieldMat,
    animParts,
  };
}
