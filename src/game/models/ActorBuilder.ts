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
  hipL: THREE.Group;
  hipR: THREE.Group;
  kneeL: THREE.Group;
  kneeR: THREE.Group;
  brainCluster?: THREE.Group;
  wingsL?: THREE.Mesh;
  wingsR?: THREE.Mesh;
  chainsaw?: THREE.Group;
  extraHeads?: THREE.Group;
  jawDrop?: THREE.Mesh;
  actor: CorridorActor;
}

function makeMat(color: string, roughness = 0.85, metalness = 0.05): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness });
}

export function buildActorRig(actor: CorridorActor, tex: ProceduralTexturePack): ArticulatedActorRig {
  const look = HUMAN_LOOKS[actor.humanLook];
  const m = actor.monsterType;
  const isOvertMonster = actor.role === 'monster' && m && actor.transformAt === 0;

  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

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

  const coatMat = makeMat(coatHex, 0.78, 0.06);
  const pantsMat = makeMat(
    isOvertMonster && m === 'hasshaku' ? '#e5e0d7' : look.pantsColor,
    0.82,
    0.05
  );
  const skinMat = makeMat(
    isOvertMonster && (m === 'zombie' || m === 'anomaly') ? '#b6b8ab' : look.skinColor,
    0.66,
    0.02
  );
  const shoeMat = makeMat('#1a1b1d', 0.58, 0.14);
  const hairMat = makeMat(look.hairColor, 0.88, 0.03);

  // Face material (front-mapped plane/curved hemisphere patch)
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
  spine.add(torsoMesh);

  // Organic neck cylinder joining collar and head
  const neckCyl = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.06, 0.16, 10), skinMat);
  neckCyl.position.y = 0.04;
  neck.add(neckCyl);

  // Inner shirt/blouse V-accent or scarf
  if (look.hasScarf && !isOvertMonster) {
    const scarfGeo = new THREE.TorusGeometry(0.115, 0.042, 8, 16);
    scarfGeo.rotateX(Math.PI / 2);
    const scarf = new THREE.Mesh(scarfGeo, makeMat(look.accentColor, 0.9, 0));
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
    hips.add(skirt);
  }

  // Arms (shoulder joint cap + smooth CapsuleGeometry upper + forearm + hands)
  const armLen = isOvertMonster && (m === 'long_arms' || m === 'anomaly') ? 0.72 : 0.31;
  const armRad = isOvertMonster && m === 'boilerman' ? 0.08 : isOvertMonster && m === 'anomaly' ? 0.036 : 0.056;
  const buildArm = (pivot: THREE.Group, side: number): void => {
    const cap = new THREE.Mesh(new THREE.SphereGeometry(armRad * 1.18, 8, 8), coatMat);
    cap.position.set(0, 0.01, 0);
    pivot.add(cap);

    const upper = new THREE.Mesh(new THREE.CapsuleGeometry(armRad, armLen, 6, 8), coatMat);
    upper.position.y = -armLen * 0.56;
    pivot.add(upper);

    const lower = new THREE.Mesh(new THREE.CapsuleGeometry(armRad * 0.86, armLen * 0.9, 6, 8), coatMat);
    lower.position.set(0, -armLen * 1.48, 0.02);
    pivot.add(lower);

    const hand = new THREE.Mesh(new THREE.SphereGeometry(armRad * 0.85, 8, 8), skinMat);
    hand.position.set(0, -armLen * 1.98, 0.03);
    pivot.add(hand);

    // Spindly long fingers for Anomaly
    if (isOvertMonster && m === 'anomaly') {
      for (let f = -1; f <= 1; f++) {
        const finger = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.004, 0.26, 5), skinMat);
        finger.position.set(f * 0.016, -armLen * 2.15, 0.04);
        pivot.add(finger);
      }
    }

    // Briefcase in right hand for commuters
    if (side > 0 && look.hasBriefcase && !isOvertMonster) {
      const bag = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.26, 0.36), makeMat('#3b2d22', 0.5, 0.16));
      bag.position.set(0.05, -armLen * 2.12, 0.05);
      pivot.add(bag);
    }
  };
  buildArm(shoulderL, -1);
  buildArm(shoulderR, 1);

  // Legs (hip -> thigh -> knee -> shin -> shoe)
  const legRad = isOvertMonster && m === 'boilerman' ? 0.095 : 0.068;
  const buildLeg = (hipPivot: THREE.Group, kneePivot: THREE.Group): void => {
    const thigh = new THREE.Mesh(new THREE.CapsuleGeometry(legRad, 0.34, 6, 8), pantsMat);
    thigh.position.y = -0.22;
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

  // Head mesh (organic sphere + front-facing textured face mask)
  const headRadius = isOvertMonster && m === 'boilerman' ? 0.145 : 0.125;
  const headCore = new THREE.Mesh(new THREE.SphereGeometry(headRadius, 14, 14), skinMat);
  headCore.scale.set(0.92, 1.08, 0.96);
  head.add(headCore);

  const faceGeo = new THREE.SphereGeometry(headRadius + 0.004, 14, 14, -Math.PI * 0.42, Math.PI * 0.84, Math.PI * 0.14, Math.PI * 0.72);
  faceGeo.rotateY(Math.PI * 0.5);
  faceGeo.scale(0.93, 1.08, 0.97);
  const facePatch = new THREE.Mesh(faceGeo, faceMat);
  head.add(facePatch);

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
    // Inner dark stretched lower jaw cavity that drops open dramatically on transform!
    jawDrop = new THREE.Mesh(
      new THREE.CylinderGeometry(0.055, 0.045, 0.16, 8),
      makeMat('#1d0507', 0.9, 0)
    );
    jawDrop.position.set(0, -0.09, 0.09);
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
    hipL,
    hipR,
    kneeL,
    kneeR,
    brainCluster,
    wingsL,
    wingsR,
    chainsaw,
    extraHeads,
    jawDrop,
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

  // Map progress (0..1) into corridor Z distance: z=-13.8m far -> z=-0.45m elevator doorway
  let z = -13.8 + progress * 13.35;
  let x = actor.laneX;
  if (actor.spawnMode === 'left_door') {
    const out = Math.min(1, progress * 2.5);
    x = -1.05 + out * (1.05 + actor.laneX);
    z = -4.2 + progress * 3.75;
  } else if (actor.spawnMode === 'right_door') {
    const out = Math.min(1, progress * 2.8);
    x = 1.05 - out * (1.05 - actor.laneX);
    z = -3.8 + progress * 3.35;
  }

  // Ceiling drop plunges vertically from y=3.2m
  const baseY = dropHeight > 0 ? dropHeight * 3.2 : 0;
  rig.root.position.set(x, baseY, z);

  const isStill = state.state === 'left_behind' || actor.silentSteps;
  const walkFreq = actor.humanLook === 'elder_grandma' ? 6.5 : m === 'runner' ? 16 : 9.5;
  const walkPhase = animTime * walkFreq + (x * 4);
  const swing = isStill ? 0 : Math.sin(walkPhase);

  // Base articulated human walking cycle
  const bob = isStill ? 0 : Math.abs(Math.cos(walkPhase)) * 0.045;
  rig.body.position.y = bob;
  rig.hips.rotation.set(0, swing * 0.05, 0);
  rig.spine.rotation.set(actor.humanLook === 'elder_grandma' ? 0.14 : 0.03, -swing * 0.04, 0);
  rig.neck.rotation.set(0, 0, 0);
  rig.head.rotation.set(0, Math.sin(animTime * 1.4 + x) * 0.04, 0);
  rig.hipL.rotation.x = swing * 0.48;
  rig.hipR.rotation.x = -swing * 0.48;
  rig.kneeL.rotation.x = Math.max(0, -swing * 0.42);
  rig.kneeR.rotation.x = Math.max(0, swing * 0.42);
  rig.shoulderL.rotation.set(-swing * 0.36, 0, 0.06);
  rig.shoulderR.rotation.set(swing * 0.36, 0, -0.06);

  // Reset mimic face/head before applying active monster morph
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
    rig.jawDrop.scale.set(1.0, 1.35 + Math.sin(animTime * 11) * 0.12, 1.0);
    rig.head.rotation.x = 0.18;
  } else if (m === 'sack_head') {
    rig.head.rotation.z = Math.sin(animTime * 18) * 0.14;
  } else if (m === 'spiral_mimic') {
    rig.head.rotation.z = Math.sin(animTime * 3) * 0.08;
  } else if (m === 'boilerman' && rig.chainsaw) {
    rig.shoulderR.rotation.set(-0.95, -0.2, -0.1);
    rig.chainsaw.rotation.z = Math.sin(animTime * 55) * 0.05;
    rig.spine.rotation.x = dropHeight > 0 ? 0.35 : 0.12;
  } else if (m === 'back_bent') {
    // Twisted spider-arched pose rising from wet puddle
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
