import * as THREE from 'three';
import { HUMAN_LOOKS, type CorridorActor } from '../../data/entities';
import type { ActiveActorState } from '../GameEngine';
import type { ProceduralTexturePack } from '../textures/ProceduralTextures';

export interface ArticulatedActorRig {
  root: THREE.Group;
  body: THREE.Group;
  hips: THREE.Group;
  spine: THREE.Group;
  neck: THREE.Group;
  head: THREE.Group;
  faceMat: THREE.MeshStandardMaterial;
  humanFaceTex: THREE.CanvasTexture;
  shoulderL: THREE.Group;
  shoulderR: THREE.Group;
  elbowL: THREE.Group;
  elbowR: THREE.Group;
  hipL: THREE.Group;
  hipR: THREE.Group;
  kneeL: THREE.Group;
  kneeR: THREE.Group;
  contactShadow: THREE.Mesh;
  brainCluster?: THREE.Group;
  wingsL?: THREE.Mesh;
  wingsR?: THREE.Mesh;
  chainsaw?: THREE.Group;
  extraHeads?: THREE.Group;
  jawDrop?: THREE.Mesh;
  briefcase?: THREE.Mesh;
  actor: CorridorActor;
}

function makeMat(
  color: string,
  roughness = 0.85,
  metalness = 0.05,
  bumpMap?: THREE.CanvasTexture,
  bumpScale = 0.016
): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({ color, roughness, metalness });
  if (bumpMap) {
    mat.bumpMap = bumpMap;
    mat.bumpScale = bumpScale;
  }
  return mat;
}

export function buildActorRig(actor: CorridorActor, tex: ProceduralTexturePack): ArticulatedActorRig {
  const look = HUMAN_LOOKS[actor.humanLook];
  const m = actor.monsterType;
  const isOvertMonster = actor.role === 'monster' && m && actor.transformAt === 0;

  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  // Grounded contact AO shadow blob anchors feet physically to concrete
  const contactShadowMat = new THREE.MeshBasicMaterial({
    map: tex.contactShadowMap,
    transparent: true,
    opacity: 0.78,
    depthWrite: false
  });
  const contactShadow = new THREE.Mesh(new THREE.PlaneGeometry(0.66, 0.66), contactShadowMat);
  contactShadow.rotation.x = -Math.PI / 2;
  contactShadow.position.y = 0.008;
  contactShadow.renderOrder = 1;
  root.add(contactShadow);

  const hips = new THREE.Group();
  hips.position.y = 0.92 * look.heightScale;
  body.add(hips);

  const spine = new THREE.Group();
  hips.add(spine);

  const neck = new THREE.Group();
  neck.position.y = 0.56;
  spine.add(neck);

  const head = new THREE.Group();
  head.position.y = 0.14;
  neck.add(head);

  const shoulderL = new THREE.Group();
  shoulderL.position.set(-0.165 * look.shoulderScale, 0.43, 0);
  spine.add(shoulderL);

  const shoulderR = new THREE.Group();
  shoulderR.position.set(0.165 * look.shoulderScale, 0.43, 0);
  spine.add(shoulderR);

  const armLen = isOvertMonster && (m === 'long_arms' || m === 'anomaly') ? 0.72 : 0.31;
  const elbowL = new THREE.Group();
  elbowL.position.set(0, -armLen * 1.02, 0);
  shoulderL.add(elbowL);

  const elbowR = new THREE.Group();
  elbowR.position.set(0, -armLen * 1.02, 0);
  shoulderR.add(elbowR);

  const hipL = new THREE.Group();
  hipL.position.set(-0.09, 0, 0);
  hips.add(hipL);

  const hipR = new THREE.Group();
  hipR.position.set(0.09, 0, 0);
  hips.add(hipR);

  const kneeL = new THREE.Group();
  kneeL.position.set(0, -0.44, 0);
  hipL.add(kneeL);

  const kneeR = new THREE.Group();
  kneeR.position.set(0, -0.44, 0);
  hipR.add(kneeR);

  const isFem = look.hairStyle === 'bob' || look.hairStyle === 'long' || look.hairStyle === 'bun';
  const humanFaceTex = isFem ? tex.faces.humanFemale : tex.faces.human;

  // Color palette adjusted only for overt monsters; mimics start 100% indistinguishable from humans!
  const coatHex =
    isOvertMonster && m === 'red_woman'
      ? '#8a1e24'
      : isOvertMonster && m === 'hasshaku'
        ? '#ebe7df'
        : isOvertMonster && m === 'boilerman'
          ? '#463c35'
          : isOvertMonster && m === 'anomaly'
            ? '#cfc9be'
            : isOvertMonster && m === 'zombie'
              ? '#5d685e'
              : isOvertMonster && (m === 'moth_host' || m === 'crawler' || m === 'back_bent')
                ? '#2a282c'
                : look.coatColor;

  const coatMat = makeMat(coatHex, 0.80, 0.05, tex.fabricBump, 0.016);
  const pantsMat = makeMat(
    isOvertMonster && m === 'hasshaku' ? '#e5e0d7' : look.pantsColor,
    0.84,
    0.04,
    tex.fabricBump,
    0.014
  );
  const skinMat = makeMat(
    isOvertMonster && (m === 'zombie' || m === 'anomaly') ? '#b6b8ab' : look.skinColor,
    0.66,
    0.02
  );
  const shoeMat = makeMat('#1a1b1d', 0.58, 0.14);
  const hairMat = makeMat(look.hairColor, 0.88, 0.03);

  const faceMat = new THREE.MeshStandardMaterial({
    map: isOvertMonster && m === 'boilerman' ? tex.faces.boilerman : isOvertMonster ? tex.faces.monsterPale : humanFaceTex,
    roughness: 0.68,
    metalness: 0.02
  });

  // Torso (smooth tapered anatomical capsule/cylinder)
  const torsoH = isOvertMonster && m === 'hasshaku' ? 0.66 : isOvertMonster && m === 'boilerman' ? 0.64 : 0.56;
  const torsoRTop = isOvertMonster && m === 'boilerman' ? 0.25 : 0.175 * look.shoulderScale;
  const torsoRBot = isOvertMonster && m === 'boilerman' ? 0.23 : 0.148;
  const torsoGeo = new THREE.CylinderGeometry(torsoRTop, torsoRBot, torsoH, 12);
  torsoGeo.scale(1, 1, 0.68);
  const torsoMesh = new THREE.Mesh(torsoGeo, coatMat);
  torsoMesh.position.y = torsoH * 0.45;
  torsoMesh.castShadow = true;
  spine.add(torsoMesh);

  // Organic neck cylinder joining collar and head
  const neckCyl = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.06, 0.16, 10), skinMat);
  neckCyl.position.y = 0.04;
  neck.add(neckCyl);

  // Inner shirt/blouse V-accent or scarf
  if (look.hasScarf && !isOvertMonster) {
    const scarfGeo = new THREE.TorusGeometry(0.115, 0.042, 8, 16);
    scarfGeo.rotateX(Math.PI / 2);
    const scarf = new THREE.Mesh(scarfGeo, makeMat(look.accentColor, 0.9, 0, tex.fabricBump, 0.012));
    scarf.position.y = torsoH - 0.02;
    spine.add(scarf);
  } else if (!isOvertMonster || m === 'red_woman') {
    const accent = new THREE.Mesh(
      new THREE.ConeGeometry(0.08, 0.22, 6),
      makeMat(look.accentColor, 0.82, 0.05)
    );
    accent.rotation.z = Math.PI;
    accent.position.set(0, torsoH - 0.12, 0.092);
    spine.add(accent);
  }

  // Skirt / long coat flare (organic Lathe profile matching beige suit woman & Hasshaku dress)
  if ((look.hasSkirt && !isOvertMonster) || m === 'hasshaku' || m === 'red_woman') {
    const skirtPts = [
      new THREE.Vector2(0.14, 0),
      new THREE.Vector2(0.21, -0.32),
      new THREE.Vector2(m === 'hasshaku' ? 0.31 : 0.25, m === 'hasshaku' ? -0.92 : -0.58)
    ];
    const skirtGeo = new THREE.LatheGeometry(skirtPts, 14);
    const skirt = new THREE.Mesh(skirtGeo, coatMat);
    skirt.position.y = 0.08;
    skirt.castShadow = true;
    hips.add(skirt);
  }

  // Arms (shoulder cap + upper arm -> real elbow joint -> forearm -> hand/fingers/briefcase)
  const armRad = isOvertMonster && m === 'boilerman' ? 0.08 : isOvertMonster && m === 'anomaly' ? 0.036 : 0.056;
  const buildArm = (shoulderPivot: THREE.Group, elbowPivot: THREE.Group, side: number): void => {
    const cap = new THREE.Mesh(new THREE.SphereGeometry(armRad * 1.18, 8, 8), coatMat);
    cap.position.set(0, 0.01, 0);
    shoulderPivot.add(cap);

    const upper = new THREE.Mesh(new THREE.CapsuleGeometry(armRad, armLen, 6, 8), coatMat);
    upper.position.y = -armLen * 0.56;
    upper.castShadow = true;
    shoulderPivot.add(upper);

    const elbowCap = new THREE.Mesh(new THREE.SphereGeometry(armRad * 0.92, 6, 6), coatMat);
    elbowPivot.add(elbowCap);

    const lower = new THREE.Mesh(new THREE.CapsuleGeometry(armRad * 0.86, armLen * 0.9, 6, 8), coatMat);
    lower.position.set(0, -armLen * 0.48, 0.01);
    elbowPivot.add(lower);

    const hand = new THREE.Mesh(new THREE.SphereGeometry(armRad * 0.85, 8, 8), skinMat);
    hand.position.set(0, -armLen * 0.98, 0.02);
    elbowPivot.add(hand);

    // Spindly long fingers for Anomaly
    if (isOvertMonster && m === 'anomaly') {
      for (let f = -1; f <= 1; f++) {
        const finger = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.004, 0.28, 5), skinMat);
        finger.position.set(f * 0.016, -armLen * 1.14, 0.04);
        elbowPivot.add(finger);
      }
    }

    // Briefcase in right hand for commuters
    if (side > 0 && look.hasBriefcase && !isOvertMonster) {
      const bag = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.26, 0.36), makeMat('#3b2d22', 0.5, 0.16));
      bag.position.set(0.05, -armLen * 1.12, 0.05);
      elbowPivot.add(bag);
      briefcase = bag;
    }
  };
  let briefcase: THREE.Mesh | undefined;
  buildArm(shoulderL, elbowL, -1);
  buildArm(shoulderR, elbowR, 1);

  // Legs (hip -> thigh -> knee -> shin -> shoe)
  const legRad = isOvertMonster && m === 'boilerman' ? 0.095 : 0.068;
  const buildLeg = (hipPivot: THREE.Group, kneePivot: THREE.Group): void => {
    const thigh = new THREE.Mesh(new THREE.CapsuleGeometry(legRad, 0.34, 6, 8), pantsMat);
    thigh.position.y = -0.22;
    thigh.castShadow = true;
    hipPivot.add(thigh);

    const shin = new THREE.Mesh(
      new THREE.CapsuleGeometry(legRad * 0.84, 0.34, 6, 8),
      look.hasSkirt && !isOvertMonster ? skinMat : pantsMat
    );
    shin.position.y = -0.22;
    kneePivot.add(shin);

    const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.08, 0.23), shoeMat);
    shoe.position.set(0, -0.44, 0.05);
    kneePivot.add(shoe);
  };
  buildLeg(hipL, kneeL);
  buildLeg(hipR, kneeR);

  // Head mesh (organic sphere + front face patch + subtle tucked nose bridge without eye-shadowing brow box)
  const headRadius = isOvertMonster && m === 'boilerman' ? 0.145 : 0.125;
  const headCore = new THREE.Mesh(new THREE.SphereGeometry(headRadius, 14, 14), skinMat);
  headCore.scale.set(0.92, 1.08, 0.96);
  head.add(headCore);

  const faceGeo = new THREE.SphereGeometry(headRadius + 0.004, 14, 14, -Math.PI * 0.42, Math.PI * 0.84, Math.PI * 0.14, Math.PI * 0.72);
  faceGeo.rotateY(Math.PI * 0.5);
  faceGeo.scale(0.93, 1.08, 0.97);
  const facePatch = new THREE.Mesh(faceGeo, faceMat);
  head.add(facePatch);

  if (!(isOvertMonster && m === 'boilerman')) {
    const noseBridge = new THREE.Mesh(new THREE.ConeGeometry(0.013, 0.036, 4), skinMat);
    noseBridge.position.set(0, -0.005, headRadius * 0.92);
    noseBridge.rotation.x = Math.PI * 0.15;
    head.add(noseBridge);
  }

  // Hair volume (matches bob, long curtain, bun, short)
  if (!isOvertMonster || m === 'red_woman' || m === 'hasshaku') {
    const hairBack = new THREE.Mesh(
      new THREE.SphereGeometry(headRadius + 0.014, 12, 12, 0, Math.PI * 2, 0, Math.PI * 0.62),
      hairMat
    );
    hairBack.scale.set(0.98, 1.08, 1.02);
    hairBack.position.set(0, 0.02, -0.015);
    head.add(hairBack);

    if (look.hairStyle === 'bob' || look.hairStyle === 'long' || m === 'red_woman') {
      const len = m === 'red_woman' ? 0.52 : look.hairStyle === 'long' ? 0.36 : 0.2;
      const curtain = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, len, 10, 1, false, Math.PI * 0.3, Math.PI * 1.4), hairMat);
      curtain.position.set(0, -len * 0.36, -0.02);
      head.add(curtain);
      if (m === 'red_woman') {
        // Long black hair strands draping over face
        const drape = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.34, 0.04), hairMat);
        drape.position.set(0, -0.06, 0.11);
        head.add(drape);
      }
    } else if (look.hairStyle === 'bun') {
      const bun = new THREE.Mesh(new THREE.SphereGeometry(0.065, 8, 8), hairMat);
      bun.position.set(0, 0.06, -0.13);
      head.add(bun);
    }
  }

  // Optional 3D monster organs/props
  let brainCluster: THREE.Group | undefined;
  let wingsL: THREE.Mesh | undefined;
  let wingsR: THREE.Mesh | undefined;
  let chainsaw: THREE.Group | undefined;
  let extraHeads: THREE.Group | undefined;
  let jawDrop: THREE.Mesh | undefined;

  if (m === 'brain_mimic') {
    brainCluster = new THREE.Group();
    const brainMat = new THREE.MeshStandardMaterial({ color: '#a84752', roughness: 0.42, metalness: 0.06 });
    for (let i = 0; i < 6; i++) {
      const lobe = new THREE.Mesh(new THREE.SphereGeometry(0.065, 8, 8), brainMat);
      lobe.position.set(((i % 3) - 1) * 0.06, 0.13 + Math.floor(i / 3) * 0.05, (i % 2 === 0 ? 1 : -1) * 0.03);
      brainCluster.add(lobe);
    }
    brainCluster.scale.setScalar(0.001);
    head.add(brainCluster);
  }

  if (m === 'veil_mimic') {
    // Inner dark stretched lower jaw cavity anchored under upper lip so it opens downward!
    const jawGeo = new THREE.CylinderGeometry(0.042, 0.036, 0.11, 8);
    jawGeo.translate(0, -0.055, 0);
    jawDrop = new THREE.Mesh(jawGeo, makeMat('#1d0507', 0.9, 0));
    jawDrop.position.set(0, -0.052, 0.092);
    jawDrop.scale.setScalar(0.001);
    head.add(jawDrop);
  }

  if (isOvertMonster && m === 'hasshaku') {
    // Wide-brimmed iconic pale hat scraping the ceiling pipes
    const hatMat = makeMat('#ebe7df', 0.9, 0.02);
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.48, 0.025, 20), hatMat);
    brim.position.y = 0.12;
    head.add(brim);
    const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 0.11, 14), hatMat);
    crown.position.y = 0.18;
    head.add(crown);
    body.scale.set(1.02, 1.32, 1.02); // ~2.35m tall!
  }

  if (isOvertMonster && m === 'boilerman') {
    body.scale.set(1.26, 1.2, 1.22); // Hulking 2.18m brute!
    chainsaw = new THREE.Group();
    const motor = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.16, 0.28), makeMat('#881b1b', 0.55, 0.35));
    const bar = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.09, 0.62), makeMat('#9ca3af', 0.32, 0.8));
    bar.position.z = 0.4;
    chainsaw.add(motor, bar);
    chainsaw.position.set(0.02, -0.45, 0.22);
    shoulderR.add(chainsaw);
  }

  if (isOvertMonster && m === 'three_faces') {
    extraHeads = new THREE.Group();
    const hMat = new THREE.MeshStandardMaterial({ map: tex.faces.monsterPale, roughness: 0.72 });
    for (const ox of [-0.17, 0.17]) {
      const eh = new THREE.Mesh(new THREE.SphereGeometry(0.1, 10, 10), hMat);
      eh.position.set(ox, -0.02, 0.02);
      extraHeads.add(eh);
    }
    head.add(extraHeads);
  }

  if (isOvertMonster && m === 'moth_host') {
    const wingMat = new THREE.MeshStandardMaterial({
      color: '#3a2d24',
      roughness: 0.9,
      side: THREE.DoubleSide
    });
    const wingGeo = new THREE.PlaneGeometry(0.95, 1.05);
    wingsL = new THREE.Mesh(wingGeo, wingMat);
    wingsL.position.set(-0.48, 0.36, -0.14);
    wingsR = new THREE.Mesh(wingGeo, wingMat);
    wingsR.position.set(0.48, 0.36, -0.14);
    spine.add(wingsL, wingsR);
  }

  // Enable realistic self- and floor-cast shadows on all opaque actor meshes
  body.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.castShadow = true;
      obj.receiveShadow = true;
    }
  });

  return {
    root,
    body,
    hips,
    spine,
    neck,
    head,
    faceMat,
    humanFaceTex,
    shoulderL,
    shoulderR,
    elbowL,
    elbowR,
    hipL,
    hipR,
    kneeL,
    kneeR,
    contactShadow,
    brainCluster,
    wingsL,
    wingsR,
    chainsaw,
    extraHeads,
    jawDrop,
    briefcase,
    actor
  };
}

export function updateActorPose(
  rig: ArticulatedActorRig,
  state: ActiveActorState,
  animTime: number
): void {
  const { actor, progress, dropHeight, uncurlFactor, transformed } = state;
  const m = actor.monsterType;

  // Map progress (0..1) into corridor Z distance: z=-13.8m far -> z=-0.45m doorway
  let z = -13.8 + progress * 13.35;
  let x = actor.laneX;
  let sideBank = 0;

  if (actor.spawnMode === 'left_door') {
    const out = Math.min(1, progress * 2.5);
    x = -1.06 + out * (1.06 + actor.laneX);
    z = -4.55 + progress * 4.1;
    sideBank = (1 - out) * -0.28;
  } else if (actor.spawnMode === 'right_door') {
    const out = Math.min(1, progress * 2.8);
    x = 1.06 - out * (1.06 - actor.laneX);
    z = -4.15 + progress * 3.7;
    sideBank = (1 - out) * 0.28;
  } else if (actor.spawnMode === 'ceiling_drop') {
    // Drop straight into the foreground spotlight so the player clearly sees the crash!
    z = -4.35 + progress * 3.9;
  }

  // Handle post-arrival physical states (walk-in boarding, pounding glass, left behind)
  if (state.state === 'boarded') {
    const t = 1 - Math.max(0, Math.min(1, state.boardedTimer / 0.68));
    const sideX = actor.laneX >= 0 ? 0.52 : -0.52;
    x = actor.laneX * (1 - t) + sideX * t;
    z = -0.45 + t * 1.3;
  } else if (state.state === 'blocked') {
    x = actor.laneX * 0.45;
    z = -0.23; // right behind the transparent wired-glass elevator window!
  } else if (state.state === 'left_behind') {
    x = actor.laneX * 0.5;
    z = -0.34;
  }

  // Ceiling drop plunges vertically from y=2.9m directly into the spotlight cone
  const baseY = state.state === 'approaching' && dropHeight > 0 ? dropHeight * 2.9 : 0;
  rig.root.position.set(x, baseY, z);

  // Contact AO shadow shrinks & fades when airborne during ceiling_drop
  const airFactor = state.state === 'approaching' ? dropHeight : 0;
  rig.contactShadow.position.y = -baseY + 0.008;
  rig.contactShadow.scale.setScalar(1.0 + airFactor * 0.4);
  (rig.contactShadow.material as THREE.MeshBasicMaterial).opacity = Math.max(0.14, 0.78 * (1 - airFactor * 0.78));

  const isPounding = state.state === 'blocked';
  const isLeftBehind = state.state === 'left_behind';
  const isStill = isLeftBehind || (actor.silentSteps && !isPounding);

  // Stride-locked walking phase driven by actual world Z travel (prevents foot sliding!)
  const walkPhase = isPounding
    ? animTime * 16
    : -z * 3.6 + x * 3.0;
  const swing = isStill ? 0 : Math.sin(walkPhase);

  // Base articulated human walking cycle + hip weight shift + elbow flex
  const bob = isStill || isPounding ? 0 : Math.abs(Math.cos(walkPhase)) * 0.048;
  rig.body.position.y = bob;
  rig.hips.position.x = isStill || isPounding ? 0 : swing * 0.022;
  rig.hips.rotation.set(0, swing * 0.06, 0);
  rig.spine.rotation.set(actor.humanLook === 'elder_grandma' ? 0.14 : 0.03, -swing * 0.05, sideBank);
  rig.neck.rotation.set(0, 0, 0);
  rig.head.rotation.set(0, Math.sin(animTime * 1.3 + x) * 0.04, 0);
  rig.hipL.rotation.x = swing * 0.5;
  rig.hipR.rotation.x = -swing * 0.5;
  rig.kneeL.rotation.x = Math.max(0, -swing * 0.46);
  rig.kneeR.rotation.x = Math.max(0, swing * 0.46);
  rig.shoulderL.rotation.set(-swing * 0.34, 0, 0.06);
  rig.shoulderR.rotation.set(swing * 0.34, 0, -0.06);
  rig.elbowL.rotation.set(-0.22 - Math.max(0, -swing) * 0.42, 0, 0);
  rig.elbowR.rotation.set(-0.22 - Math.max(0, swing) * 0.42, 0, 0);

  // Ceiling drop landing impact crouch (progress 0.24..0.38)
  if (state.state === 'approaching' && actor.spawnMode === 'ceiling_drop' && progress >= 0.22 && progress < 0.40) {
    const u = (progress - 0.22) / 0.18;
    const crouch = Math.sin(u * Math.PI);
    rig.body.position.y = -0.34 * crouch;
    rig.spine.rotation.x = 0.55 * crouch;
    rig.kneeL.rotation.x = 0.85 * crouch;
    rig.kneeR.rotation.x = 0.85 * crouch;
  }

  // Left-behind human reaches toward closed transparent glass door
  if (isLeftBehind) {
    rig.shoulderR.rotation.set(-0.78, 0.08, -0.05);
    rig.elbowR.rotation.set(-0.52, 0, 0);
  }

  // Blocked monster pounds frantically against the shut transparent glass!
  if (isPounding) {
    const pound = Math.sin(animTime * 26) * 0.45;
    rig.spine.rotation.x = 0.18;
    rig.head.rotation.set(0.08, Math.sin(animTime * 19) * 0.14, Math.sin(animTime * 22) * 0.08);
    rig.shoulderL.rotation.set(-1.25 + pound, 0.12, 0.14);
    rig.shoulderR.rotation.set(-1.25 - pound, -0.12, -0.14);
    rig.elbowL.rotation.set(-0.55, 0, 0);
    rig.elbowR.rotation.set(-0.55, 0, 0);
  }

  // Keep disguise face intact until transformAt (100% silent morph!)
  const isMorphed = actor.role === 'monster' && m && (actor.transformAt === 0 || transformed);
  if (!isMorphed) {
    rig.faceMat.map = rig.humanFaceTex;
    rig.faceMat.needsUpdate = true;
    return;
  }

  // Overt monsters & morphed mimics specific horror kinematics
  if (m === 'broken_neck') {
    rig.neck.rotation.z = 1.42;
    rig.neck.rotation.x = 0.25;
  } else if (m === 'brain_mimic' && rig.brainCluster) {
    const pulse = 1.0 + Math.sin(animTime * 8) * 0.1;
    rig.brainCluster.scale.setScalar(pulse);
  } else if (m === 'veil_mimic' && rig.jawDrop) {
    rig.jawDrop.scale.set(1.0, 1.38 + Math.sin(animTime * 11) * 0.14, 1.0);
    rig.head.rotation.x = 0.18;
  } else if (m === 'sack_head') {
    rig.head.rotation.z = Math.sin(animTime * 18) * 0.14;
  } else if (m === 'spiral_mimic') {
    rig.head.rotation.z = Math.sin(animTime * 3) * 0.08;
  } else if (m === 'boilerman' && rig.chainsaw) {
    rig.shoulderR.rotation.set(-0.95, -0.2, -0.1);
    rig.elbowR.rotation.set(-0.28, 0, 0);
    rig.chainsaw.rotation.z = Math.sin(animTime * 55) * 0.05;
    rig.spine.rotation.x = dropHeight > 0 ? 0.35 : 0.14;
  } else if (m === 'back_bent') {
    rig.body.position.y = -0.35 + uncurlFactor * 0.1;
    rig.spine.rotation.x = -1.65;
    rig.shoulderL.rotation.x = 1.9 + swing * 0.4;
    rig.shoulderR.rotation.x = 1.9 - swing * 0.4;
  } else if (m === 'crawler') {
    rig.body.position.y = -0.72 + Math.sin(animTime * 12) * 0.04;
    rig.spine.rotation.x = 1.32;
    rig.shoulderL.rotation.x = -1.1 + swing * 0.55;
    rig.shoulderR.rotation.x = -1.1 - swing * 0.55;
    rig.head.rotation.x = -0.95;
  } else if (m === 'long_arms') {
    rig.body.position.y = -0.32;
    rig.spine.rotation.x = 0.68;
    rig.shoulderL.rotation.set(-0.85, 0, -0.45);
    rig.shoulderR.rotation.set(-0.85, 0, 0.45);
  } else if (m === 'moth_host' && rig.wingsL && rig.wingsR) {
    const spread = Math.min(1, progress * 2.2);
    rig.wingsL.rotation.y = 0.4 + Math.sin(animTime * 7) * 0.12;
    rig.wingsR.rotation.y = -0.4 - Math.sin(animTime * 7) * 0.12;
    rig.wingsL.scale.set(0.3 + spread * 0.9, 1, 1);
    rig.wingsR.scale.set(0.3 + spread * 0.9, 1, 1);
  } else if (m === 'zombie') {
    rig.spine.rotation.z = 0.24;
    rig.spine.rotation.x = 0.26;
    rig.hipR.rotation.x = 0.08;
    rig.kneeR.rotation.x = 0.4;
  } else if (m === 'runner') {
    rig.spine.rotation.x = 0.36;
    rig.hipL.rotation.x = swing * 0.85;
    rig.hipR.rotation.x = -swing * 0.85;
    rig.shoulderL.rotation.x = -swing * 0.8;
    rig.shoulderR.rotation.x = swing * 0.8;
    rig.elbowL.rotation.x = -0.65;
    rig.elbowR.rotation.x = -0.65;
  }
}

/** Violent 3D lunge jumpscare straight into the camera lens! */
export function updateBreachJumpscarePose(
  rig: ArticulatedActorRig,
  breachProgress: number,
  animTime: number
): void {
  const lunge = Math.min(1, breachProgress / 0.16);
  const eased = 1 - (1 - lunge) * (1 - lunge) * (1 - lunge);

  // Lunge cleanly to z=1.48m (~1.0m from z=2.50 lens) and drop Y by -0.34m so screaming FACE fills center!
  const jitterX = Math.sin(animTime * 57) * 0.032;
  const jitterY = Math.cos(animTime * 49) * 0.022;
  rig.root.position.set(0.02 * eased + jitterX, -0.34 * eased + jitterY, -0.1 + eased * 1.58);
  rig.body.position.y = 0;

  rig.spine.rotation.set(0.14, Math.sin(animTime * 28) * 0.09, Math.sin(animTime * 34) * 0.08);
  rig.head.rotation.set(-0.04 + Math.sin(animTime * 32) * 0.08, Math.sin(animTime * 38) * 0.10, Math.sin(animTime * 44) * 0.18);

  // Clawing arms thrust WIDE on either side framing the horrified face instead of covering it
  rig.shoulderL.rotation.set(-1.32, 0.34, 0.58);
  rig.shoulderR.rotation.set(-1.32, -0.34, -0.58);
  rig.elbowL.rotation.set(-0.48, 0, 0);
  rig.elbowR.rotation.set(-0.48, 0, 0);

  if (rig.briefcase) {
    rig.briefcase.visible = false;
  }
  if (rig.jawDrop) {
    rig.jawDrop.scale.set(1.12, 1.18 + Math.sin(animTime * 28) * 0.18, 1.0);
  }
  if (rig.brainCluster) {
    rig.brainCluster.scale.setScalar(1.35 + Math.sin(animTime * 20) * 0.16);
  }
  if (rig.chainsaw) {
    rig.chainsaw.rotation.z = Math.sin(animTime * 75) * 0.1;
  }
}

export function applyMorphFace(rig: ArticulatedActorRig, tex: ProceduralTexturePack): void {
  const m = rig.actor.monsterType;
  if (!m) return;
  if (m === 'spiral_mimic') rig.faceMat.map = tex.faces.spiral;
  else if (m === 'veil_mimic') rig.faceMat.map = tex.faces.veil;
  else if (m === 'brain_mimic') rig.faceMat.map = tex.faces.brain;
  else if (m === 'broken_neck') rig.faceMat.map = tex.faces.brokenNeck;
  else if (m === 'sack_head') rig.faceMat.map = tex.faces.sack;
  else if (m === 'boilerman') rig.faceMat.map = tex.faces.boilerman;
  else rig.faceMat.map = tex.faces.monsterPale;
  rig.faceMat.needsUpdate = true;
}
