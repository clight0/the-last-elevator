import * as THREE from 'three';
import type { EngineSnapshot } from './GameEngine';
import {
  applyMorphFace,
  buildActorRig,
  updateActorPose,
  type ArticulatedActorRig
} from './models/ActorBuilder';
import { createProceduralTextures, type ProceduralTexturePack } from './textures/ProceduralTextures';

/**
 * Real-time Three.js 3D First-Person Elevator & Corridor Horror Renderer.
 * Matches the gritty photorealistic atmosphere of photo-20261230-183541-krn3f6.jpg:
 * - Peeling plaster angled cabin walls + rusted brushed-steel jambs & sliding doors
 * - Right-side 3D control panel with dynamic amber 7-segment LED, glowing round button & >|< button
 * - Deep 18m concrete / apartment / crimson-carpet corridors with ceiling cable tray, conduit pipes,
 *   hinged left & right side apartment doors, flickering fluorescent lamp & wet puddle reflections
 * - Articulated 3D humans, morphing mimics & overt monsters + 1F lobby daylight exit
 */
export class ElevatorRenderer {
  private readonly canvas: HTMLCanvasElement;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly tex: ProceduralTexturePack;

  // Dynamic doors & panel
  private doorLeft: THREE.Group;
  private doorRight: THREE.Group;
  private leftAptDoorPivot: THREE.Group;
  private rightAptDoorPivot: THREE.Group;
  private closeBtnMesh: THREE.Mesh;
  private crackLinesGroup: THREE.Group;
  private slammedFaceMesh: THREE.Mesh;

  // Corridor & Lobby swapping
  private corridorGroup: THREE.Group;
  private corridorWallMat: THREE.MeshStandardMaterial;
  private corridorFloorMat: THREE.MeshStandardMaterial;
  private corridorLampTube: THREE.MeshStandardMaterial;
  private corridorLampLight: THREE.PointLight;
  private corridorMidLight: THREE.PointLight;
  private corridorMidTube: THREE.MeshStandardMaterial;
  private corridorBackLight: THREE.PointLight;
  private cabinLight: THREE.PointLight;
  private breachRedLight: THREE.PointLight;
  private lobbyGroup: THREE.Group;
  private lobbySurvivors: THREE.Group[] = [];

  // Actors container & active rigs
  private actorsGroup: THREE.Group;
  private reflectionGroup: THREE.Group;
  private activeRigs = new Map<string, ArticulatedActorRig>();
  private breachRig: ArticulatedActorRig | null = null;
  private breachMonsterRendered: string | null = null;

  private readonly camBasePos = new THREE.Vector3(0.04, 1.24, 2.5);
  private animTime = 0;

  // Cached screen-space bounding box of the 3D >|< close button for touch hits
  private closeBtnScreenRect = { minX: 0, maxX: 0, minY: 0, maxY: 0 };

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: false,
      powerPreference: 'high-performance',
      alpha: false
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.88;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#080a0b');
    this.scene.fog = new THREE.FogExp2('#080a0b', 0.105);

    this.camera = new THREE.PerspectiveCamera(68, 0.56, 0.1, 40);
    this.camera.position.copy(this.camBasePos);
    this.camera.lookAt(0.02, 1.22, -4.8);

    this.tex = createProceduralTextures();

    // Procedural PMREM environment reflection map gives brushed steel & wet floor puddles realistic sheen
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    pmrem.compileEquirectangularShader();
    const envRT = pmrem.fromEquirectangular(this.tex.envTexture);
    this.scene.environment = envRT.texture;
    pmrem.dispose();

    // Restrained cool ambient fill keeps rust, peeling plaster & approaching faces readable in dark horror mood
    const hemi = new THREE.HemisphereLight('#b2c2bc', '#26201a', 0.52);
    this.scene.add(hemi);

    // Cabin overhead bulb illuminating peeling plaster walls, brushed steel frame & right control panel
    this.cabinLight = new THREE.PointLight('#d8ceba', 3.1, 8.2, 1.3);
    this.cabinLight.position.set(0.0, 2.18, 1.52);
    this.scene.add(this.cabinLight);

    // Emergency crimson strobe light (only active during breach stare)
    this.breachRedLight = new THREE.PointLight('#dc2626', 0, 5.5, 1.3);
    this.breachRedLight.position.set(0.0, 1.8, 0.8);
    this.scene.add(this.breachRedLight);

    // Build 3D Elevator Cabin & Doorframe
    const cabin = this.buildCabin();
    this.scene.add(cabin.group);
    this.doorLeft = cabin.doorLeft;
    this.doorRight = cabin.doorRight;
    this.closeBtnMesh = cabin.closeBtnMesh;
    this.crackLinesGroup = cabin.crackLinesGroup;
    this.slammedFaceMesh = cabin.slammedFaceMesh;

    // Build 3D Corridor Environment
    this.corridorGroup = new THREE.Group();
    this.corridorWallMat = new THREE.MeshStandardMaterial({
      map: this.tex.corridorWallMap,
      roughness: 0.9,
      metalness: 0.05
    });
    this.corridorFloorMat = new THREE.MeshStandardMaterial({
      map: this.tex.wetConcreteMap,
      roughnessMap: this.tex.wetConcreteRough,
      roughness: 0.72,
      metalness: 0.24,
      envMapIntensity: 0.95
    });
    this.corridorLampTube = new THREE.MeshStandardMaterial({
      color: '#dceae5',
      emissive: '#cfe5dc',
      emissiveIntensity: 1.9,
      roughness: 0.25
    });
    this.corridorMidTube = new THREE.MeshStandardMaterial({
      color: '#aec4be',
      emissive: '#94b2a8',
      emissiveIntensity: 1.25,
      roughness: 0.3
    });
    this.corridorLampLight = new THREE.PointLight('#cbe0d8', 9.2, 15, 1.18);
    this.corridorLampLight.position.set(0, 2.34, -3.5);
    this.corridorMidLight = new THREE.PointLight('#9ab4ac', 4.6, 12, 1.25);
    this.corridorMidLight.position.set(0, 2.32, -9.2);
    this.corridorBackLight = new THREE.PointLight('#f5a642', 3.2, 11, 1.25);
    this.corridorBackLight.position.set(0, 2.15, -13.5);

    const cor = this.buildCorridor();
    this.leftAptDoorPivot = cor.leftDoorPivot;
    this.rightAptDoorPivot = cor.rightDoorPivot;
    this.scene.add(this.corridorGroup);

    // Build 1F Daylight Lobby Exit Scene
    this.lobbyGroup = this.buildLobby();
    this.lobbyGroup.visible = false;
    this.scene.add(this.lobbyGroup);

    // Dynamic Actors & Subtle Wet-Floor Mirrored Reflections
    this.actorsGroup = new THREE.Group();
    this.scene.add(this.actorsGroup);
    this.reflectionGroup = new THREE.Group();
    this.scene.add(this.reflectionGroup);

    this.resize();
  }

  private buildCabin(): {
    group: THREE.Group;
    doorLeft: THREE.Group;
    doorRight: THREE.Group;
    closeBtnMesh: THREE.Mesh;
    crackLinesGroup: THREE.Group;
    slammedFaceMesh: THREE.Mesh;
  } {
    const group = new THREE.Group();

    const plasterMat = new THREE.MeshStandardMaterial({
      map: this.tex.peelingWallMap,
      bumpMap: this.tex.peelingWallBump,
      bumpScale: 0.04,
      roughness: 0.9,
      metalness: 0.04
    });

    const steelJambMat = new THREE.MeshStandardMaterial({
      map: this.tex.rustedSteelMap,
      roughnessMap: this.tex.rustedSteelRough,
      roughness: 0.56,
      metalness: 0.52,
      envMapIntensity: 1.15
    });

    const doorLeafMat = new THREE.MeshStandardMaterial({
      map: this.tex.doorSteelMap,
      roughness: 0.5,
      metalness: 0.48,
      envMapIntensity: 1.05
    });

    // Outer peeling plaster cabin side walls flanking the steel frame (tall enough to avoid black gaps)
    const leftOuter = new THREE.Mesh(new THREE.BoxGeometry(0.42, 4.2, 3.0), plasterMat);
    leftOuter.position.set(-1.04, 1.55, 1.44);
    leftOuter.rotation.y = 0.14;
    group.add(leftOuter);

    const rightOuter = new THREE.Mesh(new THREE.BoxGeometry(0.42, 4.2, 3.0), plasterMat);
    rightOuter.position.set(1.06, 1.55, 1.44);
    rightOuter.rotation.y = -0.14;
    group.add(rightOuter);

    // Cabin interior ceiling & floor framing
    const cabinCeil = new THREE.Mesh(
      new THREE.BoxGeometry(2.8, 0.3, 3.4),
      new THREE.MeshStandardMaterial({ color: '#2b2d30', roughness: 0.82 })
    );
    cabinCeil.position.set(0, 3.45, 1.4);
    group.add(cabinCeil);

    const cabinFloor = new THREE.Mesh(
      new THREE.BoxGeometry(2.8, 0.16, 3.4),
      new THREE.MeshStandardMaterial({ color: '#212326', roughness: 0.65, metalness: 0.32, envMapIntensity: 0.55 })
    );
    cabinFloor.position.set(0, -0.08, 1.4);
    group.add(cabinFloor);

    // Grooved aluminum door threshold sill
    const sill = new THREE.Mesh(
      new THREE.BoxGeometry(1.24, 0.05, 0.24),
      new THREE.MeshStandardMaterial({ color: '#83898f', roughness: 0.38, metalness: 0.72 })
    );
    sill.position.set(-0.04, 0.025, 0.05);
    group.add(sill);

    // Rusted brushed-steel left jamb (ends cleanly at y=2.48 under transom — zero Z-fighting!)
    const leftJamb = new THREE.Mesh(new THREE.BoxGeometry(0.32, 2.48, 0.22), steelJambMat);
    leftJamb.position.set(-0.72, 1.24, 0.08);
    group.add(leftJamb);

    // Recessed inner bevel molding on left
    const leftTrim = new THREE.Mesh(new THREE.BoxGeometry(0.06, 2.48, 0.18), steelJambMat);
    leftTrim.position.set(-0.55, 1.24, 0.01);
    group.add(leftTrim);

    // Right jamb mounting the elevator control panel (ends cleanly at y=2.48 under transom)
    const rightJamb = new THREE.Mesh(new THREE.BoxGeometry(0.42, 2.48, 0.22), steelJambMat);
    rightJamb.position.set(0.69, 1.24, 0.08);
    group.add(rightJamb);

    const rightTrim = new THREE.Mesh(new THREE.BoxGeometry(0.06, 2.48, 0.18), steelJambMat);
    rightTrim.position.set(0.47, 1.24, 0.01);
    group.add(rightTrim);

    // Heavy overhead steel lintel transom (steps cleanly forward at z=0.21 above y=2.48)
    const transom = new THREE.Mesh(new THREE.BoxGeometry(2.12, 0.44, 0.28), steelJambMat);
    transom.position.set(0, 2.7, 0.07);
    group.add(transom);

    // Peeling plaster bulkhead above the transom so portrait 9:16 top edge shows masonry instead of black void
    const bulkhead = new THREE.Mesh(new THREE.BoxGeometry(2.4, 1.4, 0.24), plasterMat);
    bulkhead.position.set(0, 3.62, 0.05);
    group.add(bulkhead);

    // Right-Side Gunmetal Control Panel Box
    const panelPlate = new THREE.Mesh(
      new THREE.BoxGeometry(0.28, 0.92, 0.05),
      new THREE.MeshStandardMaterial({ color: '#272c31', roughness: 0.48, metalness: 0.56 })
    );
    panelPlate.position.set(0.66, 1.48, 0.2);
    group.add(panelPlate);

    // Recessed Amber 7-Segment LED Display
    const ledScreen = new THREE.Mesh(
      new THREE.PlaneGeometry(0.2, 0.11),
      new THREE.MeshBasicMaterial({ map: this.tex.ledTexture })
    );
    ledScreen.position.set(0.66, 1.81, 0.228);
    group.add(ledScreen);

    // 2x3 Recessed Circular Steel Floor Buttons (one glowing amber-orange like reference photo)
    const ringGeo = new THREE.TorusGeometry(0.026, 0.006, 8, 16);
    const btnGeo = new THREE.CylinderGeometry(0.022, 0.022, 0.02, 14);
    btnGeo.rotateX(Math.PI / 2);
    const metalRingMat = new THREE.MeshStandardMaterial({ color: '#6b7278', roughness: 0.4, metalness: 0.8 });
    const darkBtnMat = new THREE.MeshStandardMaterial({ color: '#272a2e', roughness: 0.5, metalness: 0.65 });
    const litBtnMat = new THREE.MeshStandardMaterial({
      color: '#f59e0b',
      emissive: '#d97706',
      emissiveIntensity: 2.2,
      roughness: 0.25
    });

    for (let r = 0; r < 3; r++) {
      for (let col = 0; col < 2; col++) {
        const bx = 0.615 + col * 0.09;
        const by = 1.63 - r * 0.095;
        const isLit = r === 2 && col === 1;
        const ring = new THREE.Mesh(ringGeo, metalRingMat);
        ring.position.set(bx, by, 0.228);
        group.add(ring);

        const b = new THREE.Mesh(btnGeo, isLit ? litBtnMat : darkBtnMat);
        b.position.set(bx, by, 0.226);
        group.add(b);
      }
    }

    // Physical tactile >|< Close Door button at bottom of control panel
    const closeBtnMat = new THREE.MeshStandardMaterial({
      color: '#7c8084',
      roughness: 0.42,
      metalness: 0.7
    });
    const closeBtnMesh = new THREE.Mesh(new THREE.BoxGeometry(0.115, 0.095, 0.032), closeBtnMat);
    closeBtnMesh.position.set(0.66, 1.24, 0.228);
    group.add(closeBtnMesh);

    // Painted >|< glyph plane on the close button face
    const iconCanvas = document.createElement('canvas');
    iconCanvas.width = 96;
    iconCanvas.height = 72;
    const ic = iconCanvas.getContext('2d');
    if (ic) {
      ic.fillStyle = '#5a5f64';
      ic.fillRect(0, 0, 96, 72);
      ic.strokeStyle = '#e7e5e4';
      ic.lineWidth = 4;
      ic.strokeRect(4, 4, 88, 64);
      ic.fillStyle = '#18181b';
      ic.font = '700 32px ui-monospace, monospace';
      ic.textAlign = 'center';
      ic.textBaseline = 'middle';
      ic.fillText('>|<', 48, 38);
    }
    const iconTex = new THREE.CanvasTexture(iconCanvas);
    iconTex.colorSpace = THREE.SRGBColorSpace;
    const iconFace = new THREE.Mesh(
      new THREE.PlaneGeometry(0.105, 0.085),
      new THREE.MeshBasicMaterial({ map: iconTex })
    );
    iconFace.position.set(0, 0, 0.017);
    closeBtnMesh.add(iconFace);

    // Sliding Steel Doors (left & right leaves) with rubber meeting bumper
    const leafW = 0.56;
    const buildLeaf = (isLeft: boolean): THREE.Group => {
      const leafGroup = new THREE.Group();
      const slab = new THREE.Mesh(new THREE.BoxGeometry(leafW, 2.46, 0.05), doorLeafMat);
      slab.position.set(isLeft ? -leafW * 0.5 : leafW * 0.5, 1.23, 0);
      leafGroup.add(slab);

      const rubber = new THREE.Mesh(
        new THREE.BoxGeometry(0.025, 2.46, 0.06),
        new THREE.MeshStandardMaterial({ color: '#0d0e10', roughness: 0.95 })
      );
      rubber.position.set(isLeft ? -0.012 : 0.012, 1.23, 0);
      leafGroup.add(rubber);

      // Narrow vertical wired-glass observation slit
      const glass = new THREE.Mesh(
        new THREE.PlaneGeometry(0.11, 0.65),
        new THREE.MeshStandardMaterial({
          color: '#0e1318',
          roughness: 0.25,
          metalness: 0.3,
          transparent: true,
          opacity: 0.72
        })
      );
      glass.position.set(isLeft ? -0.18 : 0.18, 1.56, 0.028);
      leafGroup.add(glass);

      return leafGroup;
    };

    const doorLeft = buildLeaf(true);
    doorLeft.position.set(-0.04, 0, -0.02);
    group.add(doorLeft);

    const doorRight = buildLeaf(false);
    doorRight.position.set(-0.04, 0, -0.02);
    group.add(doorRight);

    // Impact cracks/scratches drawn across the door plane when monsters slam shut doors
    const crackLinesGroup = new THREE.Group();
    crackLinesGroup.position.set(-0.04, 0, 0.035);
    const crackMat = new THREE.LineBasicMaterial({ color: '#cbd5e1', transparent: true, opacity: 0.78 });
    const crackSpecs = [
      [-0.14, 1.38], [0.16, 1.52], [-0.08, 1.12], [0.12, 1.25]
    ];
    for (const [cx, cy] of crackSpecs) {
      const pts = [
        new THREE.Vector3(cx, cy, 0), new THREE.Vector3(cx - 0.12, cy + 0.11, 0),
        new THREE.Vector3(cx, cy, 0), new THREE.Vector3(cx + 0.14, cy - 0.06, 0),
        new THREE.Vector3(cx, cy, 0), new THREE.Vector3(cx + 0.05, cy + 0.17, 0)
      ];
      const line = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(pts), crackMat);
      line.visible = false;
      crackLinesGroup.add(line);
    }
    group.add(crackLinesGroup);

    // Pale face pressed briefly against closed glass right after blocking a monster
    const slammedFaceMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(0.32, 0.38),
      new THREE.MeshBasicMaterial({
        map: this.tex.faces.monsterPale,
        transparent: true,
        opacity: 0
      })
    );
    slammedFaceMesh.position.set(-0.04, 1.5, 0.015);
    group.add(slammedFaceMesh);

    return { group, doorLeft, doorRight, closeBtnMesh, crackLinesGroup, slammedFaceMesh };
  }

  private buildCorridor(): { leftDoorPivot: THREE.Group; rightDoorPivot: THREE.Group } {
    const g = this.corridorGroup;
    const len = 18;
    const w = 2.15;
    const h = 2.65;

    // Floor
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(w, len), this.corridorFloorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(0, 0, -len / 2);
    g.add(floor);

    // Ceiling
    const ceil = new THREE.Mesh(
      new THREE.PlaneGeometry(w, len),
      new THREE.MeshStandardMaterial({ map: this.tex.ceilingConcreteMap, roughness: 0.94 })
    );
    ceil.rotation.x = Math.PI / 2;
    ceil.position.set(0, h, -len / 2);
    g.add(ceil);

    // Left & Right corridor walls
    const wallGeo = new THREE.PlaneGeometry(len, h);
    const leftWall = new THREE.Mesh(wallGeo, this.corridorWallMat);
    leftWall.rotation.y = Math.PI / 2;
    leftWall.position.set(-w / 2, h / 2, -len / 2);
    g.add(leftWall);

    const rightWall = new THREE.Mesh(wallGeo, this.corridorWallMat);
    rightWall.rotation.y = -Math.PI / 2;
    rightWall.position.set(w / 2, h / 2, -len / 2);
    g.add(rightWall);

    // Far dark end wall
    const endWall = new THREE.Mesh(
      new THREE.PlaneGeometry(w, h),
      new THREE.MeshStandardMaterial({ color: '#050607', roughness: 1 })
    );
    endWall.position.set(0, h / 2, -len);
    g.add(endWall);

    // Structural transverse concrete ceiling beams & pillars
    const beamMat = new THREE.MeshStandardMaterial({ color: '#242523', roughness: 0.92 });
    for (let z = -2.0; z >= -16; z -= 2.8) {
      const topBeam = new THREE.Mesh(new THREE.BoxGeometry(w, 0.2, 0.24), beamMat);
      topBeam.position.set(0, h - 0.1, z);
      g.add(topBeam);

      const pilL = new THREE.Mesh(new THREE.BoxGeometry(0.14, h, 0.22), beamMat);
      pilL.position.set(-w / 2 + 0.05, h / 2, z);
      g.add(pilL);

      const pilR = new THREE.Mesh(new THREE.BoxGeometry(0.14, h, 0.22), beamMat);
      pilR.position.set(w / 2 - 0.05, h / 2, z);
      g.add(pilR);
    }

    // Overhead industrial conduit pipes running down the left wall ceiling corner (matches photo!)
    const pipeMat = new THREE.MeshStandardMaterial({ color: '#45433e', roughness: 0.65, metalness: 0.5 });
    for (const [py, px, pr] of [[2.38, -0.88, 0.04], [2.22, -0.94, 0.032]] as const) {
      const pipe = new THREE.Mesh(new THREE.CylinderGeometry(pr, pr, len, 8), pipeMat);
      pipe.rotation.x = Math.PI / 2;
      pipe.position.set(px, py, -len / 2);
      g.add(pipe);
    }

    // Overhead ceiling wire cable tray
    const tray = new THREE.Mesh(
      new THREE.BoxGeometry(0.46, 0.04, len),
      new THREE.MeshStandardMaterial({ color: '#2c2f30', roughness: 0.7, metalness: 0.5 })
    );
    tray.position.set(-0.35, h - 0.06, -len / 2);
    g.add(tray);

    // Fluorescent ceiling tube fixtures (primary foreground + dimmer deep hallway pool)
    const lampBox = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.06, 0.18), this.corridorLampTube);
    lampBox.position.set(0.02, h - 0.04, -3.2);
    g.add(lampBox);
    g.add(this.corridorLampLight);

    const midLampBox = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.05, 0.16), this.corridorMidTube);
    midLampBox.position.set(0.02, h - 0.04, -9.2);
    g.add(midLampBox);
    g.add(this.corridorMidLight);

    // Tiny distant warm corridor bulb
    const bulb = new THREE.Mesh(
      new THREE.SphereGeometry(0.07, 8, 8),
      new THREE.MeshBasicMaterial({ color: '#fbbf24' })
    );
    bulb.position.set(0, 2.25, -13.6);
    g.add(bulb);
    g.add(this.corridorBackLight);

    // Hinged Apartment Side Doors (2nd left bay & 1st right bay)
    const doorMat = new THREE.MeshStandardMaterial({ map: this.tex.woodDoorMap, roughness: 0.85, metalness: 0.08 });
    const leftDoorPivot = new THREE.Group();
    leftDoorPivot.position.set(-w / 2 + 0.03, 0, -4.6);
    const lLeaf = new THREE.Mesh(new THREE.BoxGeometry(0.05, 2.08, 0.92), doorMat);
    lLeaf.position.set(0, 1.04, 0.46);
    leftDoorPivot.add(lLeaf);
    g.add(leftDoorPivot);

    const rightDoorPivot = new THREE.Group();
    rightDoorPivot.position.set(w / 2 - 0.03, 0, -4.2);
    const rLeaf = new THREE.Mesh(new THREE.BoxGeometry(0.05, 2.08, 0.92), doorMat);
    rLeaf.position.set(0, 1.04, 0.46);
    rightDoorPivot.add(rLeaf);
    g.add(rightDoorPivot);

    return { leftDoorPivot, rightDoorPivot };
  }

  private buildLobby(): THREE.Group {
    const g = new THREE.Group();
    const bg = new THREE.Mesh(
      new THREE.BoxGeometry(6.4, 3.6, 8),
      new THREE.MeshBasicMaterial({ color: '#9ab4c4', side: THREE.BackSide })
    );
    bg.position.set(0, 1.8, -4.0);
    g.add(bg);

    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(6.4, 8),
      new THREE.MeshBasicMaterial({ color: '#475569' })
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(0, 0, -4.0);
    g.add(floor);

    const silMat = new THREE.MeshBasicMaterial({ color: '#141e28' });
    for (let i = 0; i < 15; i++) {
      const s = new THREE.Group();
      const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.14, 0.56, 4, 6), silMat);
      torso.position.y = 1.05;
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 8), silMat);
      head.position.y = 1.56;
      s.add(torso, head);
      s.visible = false;
      g.add(s);
      this.lobbySurvivors.push(s);
    }

    return g;
  }

  /** Projects the 3D close button onto screen space for direct touch/click hit detection */
  public isPanelCloseHit(clientX: number, clientY: number): boolean {
    const rect = this.canvas.getBoundingClientRect();
    const x = clientX - rect.left;
    const y = clientY - rect.top;
    const b = this.closeBtnScreenRect;
    return x >= b.minX - 12 && x <= b.maxX + 12 && y >= b.minY - 12 && y <= b.maxY + 12;
  }

  public resize(): void {
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const w = Math.round(rect.width);
    const h = Math.round(rect.height);
    const aspect = w / h;

    this.renderer.setSize(w, h, false);
    this.camera.aspect = aspect;

    // Responsive FOV ensures left peeling wall, full doorway AND right control panel always fit cleanly in 9:16
    const targetHalfW = 1.04;
    const distToDoor = this.camBasePos.z;
    const tanHalfV = targetHalfW / (distToDoor * aspect);
    this.camera.fov = THREE.MathUtils.clamp((2 * Math.atan(tanHalfV) * 180) / Math.PI, 42, 76);
    this.camera.updateProjectionMatrix();
  }

  private updateCloseBtnHitRect(): void {
    const corners = [
      new THREE.Vector3(-0.06, -0.05, 0.02),
      new THREE.Vector3(0.06, 0.05, 0.02)
    ];
    const rect = this.canvas.getBoundingClientRect();
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (const c of corners) {
      c.applyMatrix4(this.closeBtnMesh.matrixWorld).project(this.camera);
      const sx = (c.x * 0.5 + 0.5) * rect.width;
      const sy = (-c.y * 0.5 + 0.5) * rect.height;
      minX = Math.min(minX, sx);
      maxX = Math.max(maxX, sx);
      minY = Math.min(minY, sy);
      maxY = Math.max(maxY, sy);
    }
    this.closeBtnScreenRect = { minX, maxX, minY, maxY };
  }

  private applyCorridorTheme(theme: EngineSnapshot['theme']): void {
    if (theme === 'apartment') {
      if (this.corridorWallMat.map !== this.tex.apartmentWallMap) {
        this.corridorWallMat.map = this.tex.apartmentWallMap;
        this.corridorWallMat.needsUpdate = true;
      }
      if (this.corridorFloorMat.map !== this.tex.wetConcreteMap) {
        this.corridorFloorMat.map = this.tex.wetConcreteMap;
        this.corridorFloorMat.roughnessMap = this.tex.wetConcreteRough;
        this.corridorFloorMat.needsUpdate = true;
      }
    } else if (theme === 'red_carpet') {
      if (this.corridorWallMat.map !== this.tex.apartmentWallMap) {
        this.corridorWallMat.map = this.tex.apartmentWallMap;
        this.corridorWallMat.needsUpdate = true;
      }
      if (this.corridorFloorMat.map !== this.tex.redCarpetMap) {
        this.corridorFloorMat.map = this.tex.redCarpetMap;
        this.corridorFloorMat.roughnessMap = null;
        this.corridorFloorMat.roughness = 0.94;
        this.corridorFloorMat.needsUpdate = true;
      }
    } else {
      if (this.corridorWallMat.map !== this.tex.corridorWallMap) {
        this.corridorWallMat.map = this.tex.corridorWallMap;
        this.corridorWallMat.needsUpdate = true;
      }
      if (this.corridorFloorMat.map !== this.tex.wetConcreteMap) {
        this.corridorFloorMat.map = this.tex.wetConcreteMap;
        this.corridorFloorMat.roughnessMap = this.tex.wetConcreteRough;
        this.corridorFloorMat.roughness = 0.72;
        this.corridorFloorMat.needsUpdate = true;
      }
    }
  }

  public render(snap: EngineSnapshot, dtSeconds: number): void {
    this.animTime += dtSeconds;

    // 1. Update LED readout & 3D close button depression
    this.tex.updateLed(snap.floorDisplay, snap.phase === 'breach');
    this.closeBtnMesh.position.z = 0.228 - snap.panelButtonPressed * 0.016;

    // 2. Slide elevator doors left & right
    const doorSlide = snap.doorOpen * 0.56;
    this.doorLeft.position.x = -0.04 - doorSlide;
    this.doorRight.position.x = -0.04 + doorSlide;

    // 3. Persistent door impact cracks & brief slammed face
    for (let i = 0; i < this.crackLinesGroup.children.length; i++) {
      this.crackLinesGroup.children[i].visible = i < snap.doorCracks && snap.doorOpen < 0.7;
    }
    const faceMat = this.slammedFaceMesh.material as THREE.MeshBasicMaterial;
    faceMat.opacity = snap.doorOpen < 0.25 ? Math.min(0.75, snap.windowFaceTimer) : 0;

    // 4. First-person handheld breathing, descent rumble & impact shake
    const breathX = Math.sin(this.animTime * 0.9) * 0.008;
    const breathY = Math.sin(this.animTime * 1.6) * 0.006;
    const shake = snap.shakeIntensity * 0.0045;
    const descendVib = snap.phase === 'descending' ? Math.sin(this.animTime * 48) * 0.006 : 0;
    const breachZoom = snap.phase === 'breach' ? snap.breachProgress * 0.42 : 0;

    this.camera.position.set(
      this.camBasePos.x + breathX + (Math.random() - 0.5) * shake,
      this.camBasePos.y + breathY + descendVib + (Math.random() - 0.5) * shake,
      this.camBasePos.z - breachZoom
    );
    this.camera.lookAt(0.02, 1.22, -4.8);

    // 5. Switch between 3D corridor and 1F daylight lobby
    const isLobby = snap.phase === 'lobby_exit';
    this.corridorGroup.visible = !isLobby;
    this.lobbyGroup.visible = isLobby;

    if (isLobby) {
      this.scene.fog = new THREE.FogExp2('#8ca8ba', 0.08);
      this.actorsGroup.visible = false;
      this.reflectionGroup.visible = false;
      const t = snap.lobbyProgress;
      for (let i = 0; i < this.lobbySurvivors.length; i++) {
        const s = this.lobbySurvivors[i];
        const show = i < snap.rescuedCount;
        s.visible = show;
        if (show) {
          const walk = Math.max(0, t - i * 0.045) * 3.8;
          s.position.set(((i % 5) - 2) * 0.34, 0, -0.8 - walk);
        }
      }
    } else {
      this.scene.fog = new THREE.FogExp2('#080a0b', snap.blackoutActive ? 0.28 : 0.105);
      this.applyCorridorTheme(snap.theme);
      this.actorsGroup.visible = true;
      this.reflectionGroup.visible = false;

      // Dynamic lamp flicker & blackout darkness
      const l = snap.lampFlickerLevel;
      this.corridorLampLight.intensity = snap.blackoutActive ? 0.0 : 9.2 * l;
      this.corridorLampTube.emissiveIntensity = snap.blackoutActive ? 0.0 : 1.9 * l;
      this.corridorMidLight.intensity = snap.blackoutActive ? 0.0 : 4.6 * (0.85 + 0.15 * l);
      this.corridorMidTube.emissiveIntensity = snap.blackoutActive ? 0.0 : 1.25 * l;
      this.corridorBackLight.intensity = snap.blackoutActive ? 0.45 : 3.2;

      // Hinged apartment side doors physically swing open
      this.leftAptDoorPivot.rotation.y = snap.leftDoorOpen * 1.18;
      this.rightAptDoorPivot.rotation.y = -snap.rightDoorOpen * 1.45;

      // Emergency red flicker during breach stare
      this.breachRedLight.intensity =
        snap.phase === 'breach' ? (Math.sin(this.animTime * 28) > 0 ? 6.5 : 1.8) : 0;

      // Sync active 3D actor rigs
      const activeIds = new Set<string>();
      for (const item of snap.actors) {
        const show =
          item.state === 'approaching' ||
          item.state === 'left_behind' ||
          item.state === 'breached';
        if (!show) continue;

        activeIds.add(item.actor.id);
        let rig = this.activeRigs.get(item.actor.id);
        if (!rig) {
          rig = buildActorRig(item.actor, this.tex);
          this.activeRigs.set(item.actor.id, rig);
          this.actorsGroup.add(rig.root);
        }

        if (item.transformed && item.actor.monsterType) {
          applyMorphFace(rig, this.tex);
        }
        updateActorPose(rig, item, this.animTime);

        // If monster is breaching right inside the cab, pull it uncomfortably close!
        if (snap.phase === 'breach' && item.state === 'breached') {
          rig.root.position.set(0.0, 0, 1.35);
          this.breachMonsterRendered = item.actor.id;
        }
      }

      // Cleanup finished rigs
      for (const [id, rig] of this.activeRigs.entries()) {
        if (!activeIds.has(id)) {
          this.actorsGroup.remove(rig.root);
          this.activeRigs.delete(id);
        }
      }

      // Fallback breach rig if needed
      if (snap.phase === 'breach' && !this.breachMonsterRendered && snap.breachMonster) {
        if (!this.breachRig) {
          this.breachRig = buildActorRig(
            {
              id: 'breach_fx',
              role: 'monster',
              humanLook: 'beige_suit_woman',
              monsterType: snap.breachMonster,
              spawnMode: 'walk',
              spawnDelayMs: 0,
              durationMs: 1000,
              laneX: 0,
              startProgress: 1,
              teleportJumpOnSecondBlackout: 0,
              transformAt: 0,
              doorBreachThreshold: 0.32,
              silentSteps: true
            },
            this.tex
          );
          applyMorphFace(this.breachRig, this.tex);
          this.actorsGroup.add(this.breachRig.root);
        }
        this.breachRig.root.position.set(0, 0, 1.35);
      } else if (this.breachRig && snap.phase !== 'breach') {
        this.actorsGroup.remove(this.breachRig.root);
        this.breachRig = null;
        this.breachMonsterRendered = null;
      }
    }

    this.renderer.render(this.scene, this.camera);
    this.updateCloseBtnHitRect();
  }
}
