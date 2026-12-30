import * as THREE from 'three';
import type { EngineSnapshot } from './GameEngine';
import {
  applyMorphFace,
  buildActorRig,
  updateActorPose,
  updateBreachJumpscarePose,
  type ArticulatedActorRig
} from './models/ActorBuilder';
import { HorrorPostPass } from './shaders/HorrorPostShader';
import { createProceduralTextures, type ProceduralTexturePack } from './textures/ProceduralTextures';

interface DebrisChunk {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  vr: number;
}

interface MistLayer {
  mesh: THREE.Mesh;
  baseX: number;
  baseY: number;
  baseOpacity: number;
  speed: number;
  phase: number;
}

const VOLUMETRIC_CONE_VERT = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vNormalView;
  varying vec3 vViewDir;
  void main() {
    vUv = uv;
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    vNormalView = normalize(normalMatrix * normal);
    vViewDir = normalize(-mvPos.xyz);
    gl_Position = projectionMatrix * mvPos;
  }
`;

const VOLUMETRIC_CONE_FRAG = /* glsl */ `
  uniform vec3 uColor;
  uniform float uOpacity;
  varying vec2 vUv;
  varying vec3 vNormalView;
  varying vec3 vViewDir;
  void main() {
    float vertical = pow(clamp(vUv.y, 0.0, 1.0), 1.45);
    float topSoft = smoothstep(1.0, 0.86, vUv.y);
    float fresnel = pow(abs(dot(normalize(vNormalView), normalize(vViewDir))), 1.75);
    float alpha = vertical * topSoft * fresnel * uOpacity;
    gl_FragColor = vec4(uColor, alpha);
  }
`;

const DUST_VERT = /* glsl */ `
  attribute float aSeed;
  attribute float aSize;
  uniform float uTime;
  uniform float uPixelRatio;
  uniform float uCabinLight;
  uniform float uCorridorLight;
  uniform float uMidLight;
  varying float vBright;
  varying float vTwinkle;

  void main() {
    vec3 p = position;
    float t = uTime * 0.28 + aSeed * 19.3;
    p.x += sin(t * 0.72 + aSeed * 6.2831) * 0.14;
    p.y += sin(t * 0.43 + aSeed * 12.1) * 0.16;
    p.z += cos(t * 0.35 + aSeed * 9.4) * 0.11;

    // Gentle vertical wrap inside ceiling/floor height
    p.y = mod(p.y + uTime * 0.018 * (0.4 + fract(aSeed * 7.3)), 2.38) + 0.14;

    float dCabin = distance(p, vec3(0.0, 2.25, 1.25));
    float dSpot1 = distance(p, vec3(0.02, 1.95, -3.4));
    float dSpot2 = distance(p, vec3(0.02, 1.95, -8.8));

    float lightHit =
      exp(-dCabin * dCabin * 0.45) * uCabinLight * 0.95 +
      exp(-dSpot1 * dSpot1 * 0.28) * uCorridorLight * 1.15 +
      exp(-dSpot2 * dSpot2 * 0.24) * uMidLight * 0.75;

    vBright = clamp(0.08 + lightHit, 0.05, 1.25);
    vTwinkle = 0.65 + 0.35 * sin(uTime * 1.9 + aSeed * 43.0);

    vec4 mvPos = modelViewMatrix * vec4(p, 1.0);
    gl_PointSize = clamp((aSize * 11.5 * uPixelRatio) / max(-mvPos.z, 0.65), 1.2, 4.6);
    gl_Position = projectionMatrix * mvPos;
  }
`;

const DUST_FRAG = /* glsl */ `
  uniform vec3 uColor;
  varying float vBright;
  varying float vTwinkle;
  void main() {
    float d = length(gl_PointCoord - vec2(0.5));
    float falloff = smoothstep(0.5, 0.06, d);
    float alpha = falloff * falloff * 0.44 * vBright * vTwinkle;
    if (alpha < 0.01) discard;
    gl_FragColor = vec4(uColor * (0.75 + vBright * 0.35), alpha);
  }
`;

function computeOrganicFlicker(t: number, seed: number, stress: number): number {
  const breathe = 0.96 + 0.04 * Math.sin(t * 1.35 + seed * 3.7);
  const ballast = 0.985 + 0.015 * Math.sin(t * 53.0 + seed * 11.3) * Math.sin(t * 17.0 + seed * 5.1);
  const dipSignal =
    Math.sin(t * (2.6 + stress * 1.6) + seed * 7.1) *
    Math.sin(t * (6.9 + stress * 2.1) + seed * 2.3) *
    Math.sin(t * 1.13 + seed * 13.7);
  const sputterThreshold = 0.86 - stress * 0.14;
  let sputter = 1.0;
  if (dipSignal > sputterThreshold) {
    const depth = (dipSignal - sputterThreshold) / Math.max(0.08, 1.0 - sputterThreshold);
    sputter = 1.0 - depth * (0.28 + stress * 0.36);
  }
  return Math.max(0.18, Math.min(1.06, breathe * ballast * sputter));
}

/**
 * Real-time Three.js 3D First-Person Elevator & Corridor Horror Renderer (v1.5.0).
 * - Deepened moody lighting with shadow-mapped cabin & corridor SpotLights + realistic cast shadows
 * - Quarter-res separable Gaussian bloom + additive light halos + soft volumetric beams
 * - Atmospheric exponential fog, drifting mist planes, and 200 GPU-lit floating dust particles
 * - Continuous organic fluorescent/tungsten flicker + live ajar-door main menu showcase
 */
export class ElevatorRenderer {
  private readonly canvas: HTMLCanvasElement;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly tex: ProceduralTexturePack;
  private readonly postPass: HorrorPostPass;
  private readonly fog: THREE.FogExp2;

  // Dynamic doors & panel
  private doorLeft: THREE.Group;
  private doorRight: THREE.Group;
  private leftAptDoorPivot: THREE.Group;
  private rightAptDoorPivot: THREE.Group;
  private closeBtnMesh: THREE.Mesh;
  private crackLinesGroup: THREE.Group;

  // Corridor, Shaft & Lobby swapping
  private corridorGroup: THREE.Group;
  private corridorWallMat: THREE.MeshStandardMaterial;
  private corridorFloorMat: THREE.MeshStandardMaterial;
  private corridorLampTube: THREE.MeshStandardMaterial;
  private corridorMidTube: THREE.MeshStandardMaterial;
  private corridorBackBulbMat: THREE.MeshBasicMaterial;
  private cabinDiffuserMat: THREE.MeshStandardMaterial;
  private corridorSpotLight: THREE.SpotLight;
  private corridorMidLight: THREE.PointLight;
  private corridorBackLight: THREE.PointLight;
  private cabinSpotLight: THREE.SpotLight;
  private cabinLight: THREE.PointLight;
  private breachRedLight: THREE.PointLight;
  private breachFaceLight: THREE.PointLight;
  private debrisFlashLight: THREE.PointLight;

  // Radial light halos, volumetric cones, mist planes & floating dust particles
  private cabinHalo: THREE.Sprite;
  private corridorHalo: THREE.Sprite;
  private midHalo: THREE.Sprite;
  private backHalo: THREE.Sprite;
  private panelBtnHalo: THREE.Sprite;
  private panelLedHalo: THREE.Sprite;
  private corridorConeMat: THREE.ShaderMaterial;
  private midConeMat: THREE.ShaderMaterial;
  private mistLayers: MistLayer[] = [];
  private dustPoints: THREE.Points;
  private dustMaterial: THREE.ShaderMaterial;

  private shaftGroup: THREE.Group;
  private shaftLedgeMesh: THREE.Mesh;
  private shaftScrollY = 0;

  private lobbyGroup: THREE.Group;
  private lobbySurvivors: THREE.Group[] = [];

  // Ceiling-drop debris particles
  private debrisGroup: THREE.Group;
  private debrisChunks: DebrisChunk[] = [];
  private debrisActiveTimer = 0;
  private triggeredDebrisIds = new Set<string>();

  // Actors container & active rigs
  private actorsGroup: THREE.Group;
  private activeRigs = new Map<string, ArticulatedActorRig>();
  private breachRig: ArticulatedActorRig | null = null;
  private breachMonsterRendered: string | null = null;

  private readonly camBasePos = new THREE.Vector3(0.04, 1.24, 2.5);
  private baseFov = 68;
  private animTime = 0;
  private lastStopKey = '';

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
    // Post-processing shader owns ACES Filmic tone mapping + linear->sRGB conversion
    this.renderer.toneMapping = THREE.NoToneMapping;
    this.renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#030406');
    this.fog = new THREE.FogExp2('#05080b', 0.145);
    this.scene.fog = this.fog;

    this.camera = new THREE.PerspectiveCamera(this.baseFov, 0.56, 0.1, 40);
    this.camera.position.copy(this.camBasePos);
    this.camera.lookAt(0.02, 1.22, -4.8);

    this.tex = createProceduralTextures();
    this.postPass = new HorrorPostPass(390, 844);

    // Procedural PMREM environment reflection map gives brushed steel, wired glass & wet floor sheen
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    pmrem.compileEquirectangularShader();
    const envRT = pmrem.fromEquirectangular(this.tex.envTexture);
    this.scene.environment = envRT.texture;
    this.scene.environmentIntensity = 0.42;
    pmrem.dispose();

    // Deepened moody ambient fill keeps silhouettes readable without flattening dramatic shadows
    const hemi = new THREE.HemisphereLight('#7e9894', '#0d0b09', 0.11);
    this.scene.add(hemi);

    // Shadow-casting overhead cabin tungsten SpotLight carving dramatic frame & door shadows
    this.cabinSpotLight = new THREE.SpotLight('#ebd8b6', 4.6, 6.8, 0.98, 0.82, 1.45);
    this.cabinSpotLight.position.set(0.0, 2.54, 1.32);
    this.cabinSpotLight.target.position.set(0.0, 0.25, 0.32);
    this.cabinSpotLight.castShadow = true;
    this.cabinSpotLight.shadow.mapSize.set(512, 512);
    this.cabinSpotLight.shadow.camera.near = 0.3;
    this.cabinSpotLight.shadow.camera.far = 7.0;
    this.cabinSpotLight.shadow.bias = -0.0006;
    this.cabinSpotLight.shadow.normalBias = 0.02;
    this.cabinSpotLight.shadow.radius = 2.5;
    this.scene.add(this.cabinSpotLight);
    this.scene.add(this.cabinSpotLight.target);

    // Subtle non-shadow fill bounce for peeling cabin plaster & control panel readability
    this.cabinLight = new THREE.PointLight('#dfd2bc', 0.95, 6.5, 1.5);
    this.cabinLight.position.set(0.0, 2.08, 1.56);
    this.scene.add(this.cabinLight);

    // Emergency crimson breach strobe + harsh close face flash light for jumpscare
    this.breachRedLight = new THREE.PointLight('#dc2626', 0, 5.5, 1.2);
    this.breachRedLight.position.set(0.0, 1.75, 1.1);
    this.scene.add(this.breachRedLight);

    this.breachFaceLight = new THREE.PointLight('#ffe8e4', 0, 3.6, 1.05);
    this.breachFaceLight.position.set(0.0, 1.32, 2.28);
    this.scene.add(this.breachFaceLight);

    // Brief ceiling-drop spark flash light
    this.debrisFlashLight = new THREE.PointLight('#ffdca8', 0, 7.0, 1.4);
    this.debrisFlashLight.position.set(0, 2.48, -4.3);
    this.scene.add(this.debrisFlashLight);

    this.cabinDiffuserMat = new THREE.MeshStandardMaterial({
      color: '#f5e4c2',
      emissive: '#ebd09a',
      emissiveIntensity: 1.55,
      roughness: 0.32
    });
    this.corridorBackBulbMat = new THREE.MeshBasicMaterial({ color: '#fbbf24' });

    // Build 3D Elevator Cabin & Transparent Wired-Glass Doors
    const cabin = this.buildCabin();
    this.scene.add(cabin.group);
    this.doorLeft = cabin.doorLeft;
    this.doorRight = cabin.doorRight;
    this.closeBtnMesh = cabin.closeBtnMesh;
    this.crackLinesGroup = cabin.crackLinesGroup;

    // Build 3D Corridor Environment
    this.corridorGroup = new THREE.Group();
    this.corridorWallMat = new THREE.MeshStandardMaterial({
      map: this.tex.corridorWallMap,
      bumpMap: this.tex.corridorWallBump,
      bumpScale: 0.03,
      roughness: 0.92,
      metalness: 0.04
    });
    this.corridorFloorMat = new THREE.MeshStandardMaterial({
      map: this.tex.wetConcreteMap,
      roughnessMap: this.tex.wetConcreteRough,
      bumpMap: this.tex.wetConcreteBump,
      bumpScale: 0.022,
      roughness: 0.72,
      metalness: 0.24,
      envMapIntensity: 0.9
    });
    this.corridorLampTube = new THREE.MeshStandardMaterial({
      color: '#d8e8e2',
      emissive: '#c8e2d8',
      emissiveIntensity: 1.85,
      roughness: 0.25
    });
    this.corridorMidTube = new THREE.MeshStandardMaterial({
      color: '#9db4ae',
      emissive: '#82a096',
      emissiveIntensity: 1.0,
      roughness: 0.32
    });

    // Shadow-casting overhead fluorescent SpotLight carving tight dramatic cone onto concrete & ambushers
    this.corridorSpotLight = new THREE.SpotLight('#cce2da', 16.5, 15.5, 0.90, 0.78, 1.3);
    this.corridorSpotLight.position.set(0, 2.58, -3.4);
    this.corridorSpotLight.target.position.set(0, 0, -4.15);
    this.corridorSpotLight.castShadow = true;
    this.corridorSpotLight.shadow.mapSize.set(1024, 1024);
    this.corridorSpotLight.shadow.camera.near = 0.4;
    this.corridorSpotLight.shadow.camera.far = 13;
    this.corridorSpotLight.shadow.bias = -0.0005;
    this.corridorSpotLight.shadow.normalBias = 0.025;
    this.corridorSpotLight.shadow.radius = 2.6;

    this.corridorMidLight = new THREE.PointLight('#8ea8a0', 2.4, 9.5, 1.35);
    this.corridorMidLight.position.set(0, 2.32, -8.8);
    this.corridorBackLight = new THREE.PointLight('#e89530', 1.65, 8.8, 1.35);
    this.corridorBackLight.position.set(0, 2.15, -13.5);

    this.corridorConeMat = new THREE.ShaderMaterial({
      uniforms: {
        uColor: { value: new THREE.Color('#b6dcd2') },
        uOpacity: { value: 0.14 }
      },
      vertexShader: VOLUMETRIC_CONE_VERT,
      fragmentShader: VOLUMETRIC_CONE_FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide
    });
    this.midConeMat = new THREE.ShaderMaterial({
      uniforms: {
        uColor: { value: new THREE.Color('#8ab0a8') },
        uOpacity: { value: 0.095 }
      },
      vertexShader: VOLUMETRIC_CONE_VERT,
      fragmentShader: VOLUMETRIC_CONE_FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide
    });

    const makeHalo = (color: string, opacity: number, sx: number, sy: number, x: number, y: number, z: number): THREE.Sprite => {
      const mat = new THREE.SpriteMaterial({
        map: this.tex.lightHaloMap,
        color,
        transparent: true,
        opacity,
        depthWrite: false,
        blending: THREE.AdditiveBlending
      });
      const sprite = new THREE.Sprite(mat);
      sprite.scale.set(sx, sy, 1);
      sprite.position.set(x, y, z);
      sprite.renderOrder = 7;
      return sprite;
    };

    // Cabin light & control-panel additive glow halos
    this.cabinHalo = makeHalo('#f2d6a0', 0.42, 1.65, 1.05, 0.0, 2.54, 1.25);
    this.scene.add(this.cabinHalo);
    this.panelBtnHalo = makeHalo('#fbbf24', 0.56, 0.22, 0.22, 0.705, 1.44, 0.242);
    this.scene.add(this.panelBtnHalo);
    this.panelLedHalo = makeHalo('#ef4444', 0.34, 0.30, 0.20, 0.66, 1.81, 0.236);
    this.scene.add(this.panelLedHalo);

    // Corridor light halos (attached to corridorGroup so they hide in shaft/lobby)
    this.corridorHalo = makeHalo('#cbeee4', 0.58, 2.15, 1.25, 0.02, 2.52, -3.4);
    this.midHalo = makeHalo('#9dc2ba', 0.42, 1.85, 1.1, 0.02, 2.50, -8.8);
    this.backHalo = makeHalo('#f5a642', 0.62, 1.15, 1.15, 0, 2.25, -13.6);
    this.corridorGroup.add(this.corridorHalo, this.midHalo, this.backHalo);

    const cor = this.buildCorridor();
    this.leftAptDoorPivot = cor.leftDoorPivot;
    this.rightAptDoorPivot = cor.rightDoorPivot;
    this.scene.add(this.corridorGroup);

    // Build 200 ultra-fine floating dust motes illuminated by cabin & corridor lights
    const dust = this.buildDustParticles();
    this.dustPoints = dust.points;
    this.dustMaterial = dust.material;
    this.scene.add(this.dustPoints);

    // Build Scrolling Concrete Elevator Shaft (visible through transparent glass doors during descent)
    const shaft = this.buildShaft();
    this.shaftGroup = shaft.group;
    this.shaftLedgeMesh = shaft.ledge;
    this.shaftGroup.visible = false;
    this.scene.add(this.shaftGroup);

    // Build 1F Daylight Lobby Exit Scene
    this.lobbyGroup = this.buildLobby();
    this.lobbyGroup.visible = false;
    this.scene.add(this.lobbyGroup);

    // Ceiling-drop concrete debris chunks
    this.debrisGroup = this.buildDebrisPool();
    this.scene.add(this.debrisGroup);

    // Dynamic Actors
    this.actorsGroup = new THREE.Group();
    this.scene.add(this.actorsGroup);

    this.resize();
  }

  private buildDustParticles(): { points: THREE.Points; material: THREE.ShaderMaterial } {
    const count = 200;
    const positions = new Float32Array(count * 3);
    const seeds = new Float32Array(count);
    const sizes = new Float32Array(count);

    for (let i = 0; i < count; i++) {
      const inCabin = i < 72;
      if (inCabin) {
        positions[i * 3] = (Math.random() - 0.5) * 1.85;
        positions[i * 3 + 1] = 0.25 + Math.random() * 2.25;
        positions[i * 3 + 2] = 0.15 + Math.random() * 2.2;
      } else {
        positions[i * 3] = (Math.random() - 0.5) * 1.95;
        positions[i * 3 + 1] = 0.2 + Math.random() * 2.3;
        positions[i * 3 + 2] = -10.5 + Math.random() * 10.3;
      }
      seeds[i] = Math.random();
      sizes[i] = 0.55 + Math.random() * 1.15;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1));
    geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));

    const material = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
        uCabinLight: { value: 1 },
        uCorridorLight: { value: 1 },
        uMidLight: { value: 1 },
        uColor: { value: new THREE.Color('#dde5df') }
      },
      vertexShader: DUST_VERT,
      fragmentShader: DUST_FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending
    });

    const points = new THREE.Points(geo, material);
    points.frustumCulled = false;
    points.renderOrder = 8;
    return { points, material };
  }

  private buildCabin(): {
    group: THREE.Group;
    doorLeft: THREE.Group;
    doorRight: THREE.Group;
    closeBtnMesh: THREE.Mesh;
    crackLinesGroup: THREE.Group;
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
      envMapIntensity: 1.05
    });

    const doorLeafMat = new THREE.MeshStandardMaterial({
      map: this.tex.doorSteelMap,
      roughness: 0.52,
      metalness: 0.48,
      envMapIntensity: 0.92
    });

    const trimBezelMat = new THREE.MeshStandardMaterial({
      color: '#1b1f23',
      roughness: 0.65,
      metalness: 0.5
    });

    const wiredGlassMat = new THREE.MeshStandardMaterial({
      map: this.tex.wiredGlassMap,
      transparent: true,
      depthWrite: false,
      roughness: 0.14,
      metalness: 0.16,
      envMapIntensity: 0.95
    });

    // Outer peeling plaster cabin side walls flanking the steel frame
    const leftOuter = new THREE.Mesh(new THREE.BoxGeometry(0.42, 4.2, 3.0), plasterMat);
    leftOuter.position.set(-1.04, 1.55, 1.44);
    leftOuter.rotation.y = 0.14;
    leftOuter.receiveShadow = true;
    group.add(leftOuter);

    const rightOuter = new THREE.Mesh(new THREE.BoxGeometry(0.42, 4.2, 3.0), plasterMat);
    rightOuter.position.set(1.06, 1.55, 1.44);
    rightOuter.rotation.y = -0.14;
    rightOuter.receiveShadow = true;
    group.add(rightOuter);

    const cabinCeil = new THREE.Mesh(
      new THREE.BoxGeometry(2.8, 0.3, 3.4),
      new THREE.MeshStandardMaterial({ color: '#1b1d20', roughness: 0.85 })
    );
    cabinCeil.position.set(0, 3.45, 1.4);
    cabinCeil.receiveShadow = true;
    group.add(cabinCeil);

    // Recessed cabin ceiling tungsten light fixture & emissive diffuser plate
    const fixtureHousing = new THREE.Mesh(
      new THREE.BoxGeometry(0.72, 0.08, 0.28),
      new THREE.MeshStandardMaterial({ color: '#1a1c1f', roughness: 0.6, metalness: 0.62 })
    );
    fixtureHousing.position.set(0, 2.66, 1.25);
    group.add(fixtureHousing);

    const fixtureDiffuser = new THREE.Mesh(
      new THREE.PlaneGeometry(0.62, 0.2),
      this.cabinDiffuserMat
    );
    fixtureDiffuser.rotation.x = Math.PI / 2;
    fixtureDiffuser.position.set(0, 2.618, 1.25);
    group.add(fixtureDiffuser);

    const cabinFloor = new THREE.Mesh(
      new THREE.BoxGeometry(2.8, 0.16, 3.4),
      new THREE.MeshStandardMaterial({ color: '#1a1c1f', roughness: 0.65, metalness: 0.32, envMapIntensity: 0.45 })
    );
    cabinFloor.position.set(0, -0.08, 1.4);
    cabinFloor.receiveShadow = true;
    group.add(cabinFloor);

    // Grooved aluminum door threshold sill
    const sill = new THREE.Mesh(
      new THREE.BoxGeometry(1.24, 0.05, 0.24),
      new THREE.MeshStandardMaterial({ color: '#787e84', roughness: 0.4, metalness: 0.72 })
    );
    sill.position.set(-0.04, 0.025, 0.05);
    sill.receiveShadow = true;
    group.add(sill);

    // Rusted brushed-steel left jamb (ends cleanly at y=2.48 under transom)
    const leftJamb = new THREE.Mesh(new THREE.BoxGeometry(0.32, 2.48, 0.22), steelJambMat);
    leftJamb.position.set(-0.72, 1.24, 0.08);
    leftJamb.castShadow = true;
    leftJamb.receiveShadow = true;
    group.add(leftJamb);

    const leftTrim = new THREE.Mesh(new THREE.BoxGeometry(0.06, 2.48, 0.18), steelJambMat);
    leftTrim.position.set(-0.55, 1.24, 0.01);
    leftTrim.castShadow = true;
    leftTrim.receiveShadow = true;
    group.add(leftTrim);

    // Right jamb mounting the elevator control panel
    const rightJamb = new THREE.Mesh(new THREE.BoxGeometry(0.42, 2.48, 0.22), steelJambMat);
    rightJamb.position.set(0.69, 1.24, 0.08);
    rightJamb.castShadow = true;
    rightJamb.receiveShadow = true;
    group.add(rightJamb);

    const rightTrim = new THREE.Mesh(new THREE.BoxGeometry(0.06, 2.48, 0.18), steelJambMat);
    rightTrim.position.set(0.47, 1.24, 0.01);
    rightTrim.castShadow = true;
    rightTrim.receiveShadow = true;
    group.add(rightTrim);

    const transom = new THREE.Mesh(new THREE.BoxGeometry(2.12, 0.44, 0.28), steelJambMat);
    transom.position.set(0, 2.7, 0.07);
    transom.castShadow = true;
    transom.receiveShadow = true;
    group.add(transom);

    const bulkhead = new THREE.Mesh(new THREE.BoxGeometry(2.4, 1.4, 0.24), plasterMat);
    bulkhead.position.set(0, 3.62, 0.05);
    bulkhead.castShadow = true;
    bulkhead.receiveShadow = true;
    group.add(bulkhead);

    // Right-Side Gunmetal Control Panel Box
    const panelPlate = new THREE.Mesh(
      new THREE.BoxGeometry(0.28, 0.92, 0.05),
      new THREE.MeshStandardMaterial({ color: '#22262b', roughness: 0.48, metalness: 0.56 })
    );
    panelPlate.position.set(0.66, 1.48, 0.2);
    panelPlate.castShadow = true;
    panelPlate.receiveShadow = true;
    group.add(panelPlate);

    const ledScreen = new THREE.Mesh(
      new THREE.PlaneGeometry(0.2, 0.11),
      new THREE.MeshBasicMaterial({ map: this.tex.ledTexture })
    );
    ledScreen.position.set(0.66, 1.81, 0.228);
    group.add(ledScreen);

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

    const closeBtnMat = new THREE.MeshStandardMaterial({
      color: '#7c8084',
      roughness: 0.42,
      metalness: 0.7
    });
    const closeBtnMesh = new THREE.Mesh(new THREE.BoxGeometry(0.115, 0.095, 0.032), closeBtnMat);
    closeBtnMesh.position.set(0.66, 1.24, 0.228);
    group.add(closeBtnMesh);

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

    // Sliding Steel Doors with REAL cut-out transparent wired-glass observation windows!
    // Leaf width 0.56m, height 2.46m -> cutout window 0.22m x 0.90m (y: 1.00 .. 1.90)
    const buildLeaf = (isLeft: boolean): THREE.Group => {
      const sign = isLeft ? -1 : 1;
      const leafGroup = new THREE.Group();

      // Bottom solid kickplate/panel (0 .. 1.00)
      const bottomPanel = new THREE.Mesh(new THREE.BoxGeometry(0.56, 1.0, 0.05), doorLeafMat);
      bottomPanel.position.set(sign * 0.28, 0.5, 0);
      bottomPanel.castShadow = true;
      bottomPanel.receiveShadow = true;
      leafGroup.add(bottomPanel);

      // Top solid header panel (1.90 .. 2.46)
      const topPanel = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.56, 0.05), doorLeafMat);
      topPanel.position.set(sign * 0.28, 2.18, 0);
      topPanel.castShadow = true;
      topPanel.receiveShadow = true;
      leafGroup.add(topPanel);

      // Inner vertical stile next to center seam (0.00 .. 0.11)
      const innerStile = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.9, 0.05), doorLeafMat);
      innerStile.position.set(sign * 0.055, 1.45, 0);
      innerStile.castShadow = true;
      innerStile.receiveShadow = true;
      leafGroup.add(innerStile);

      // Outer vertical stile next to jamb (0.33 .. 0.56)
      const outerStile = new THREE.Mesh(new THREE.BoxGeometry(0.23, 0.9, 0.05), doorLeafMat);
      outerStile.position.set(sign * 0.445, 1.45, 0);
      outerStile.castShadow = true;
      outerStile.receiveShadow = true;
      leafGroup.add(outerStile);

      // Rubber meeting bumper
      const rubber = new THREE.Mesh(
        new THREE.BoxGeometry(0.025, 2.46, 0.06),
        new THREE.MeshStandardMaterial({ color: '#0b0c0e', roughness: 0.95 })
      );
      rubber.position.set(sign * 0.012, 1.23, 0);
      rubber.castShadow = true;
      rubber.receiveShadow = true;
      leafGroup.add(rubber);

      // Dark steel recessed window frame bezel (4 thin bars framing the transparent glass)
      const winX = sign * 0.22;
      const topBezel = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.022, 0.064), trimBezelMat);
      topBezel.position.set(winX, 1.89, 0);
      topBezel.castShadow = true;
      topBezel.receiveShadow = true;
      const botBezel = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.022, 0.064), trimBezelMat);
      botBezel.position.set(winX, 1.01, 0);
      botBezel.castShadow = true;
      botBezel.receiveShadow = true;
      const lBezel = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.9, 0.064), trimBezelMat);
      lBezel.position.set(winX - 0.109, 1.45, 0);
      lBezel.castShadow = true;
      lBezel.receiveShadow = true;
      const rBezel = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.9, 0.064), trimBezelMat);
      rBezel.position.set(winX + 0.109, 1.45, 0);
      rBezel.castShadow = true;
      rBezel.receiveShadow = true;
      leafGroup.add(topBezel, botBezel, lBezel, rBezel);

      // Transparent wired safety glass pane (clear sightline into corridor, shaft & actors!)
      const glass = new THREE.Mesh(new THREE.PlaneGeometry(0.22, 0.9), wiredGlassMat);
      glass.position.set(winX, 1.45, 0.0);
      glass.renderOrder = 5;
      leafGroup.add(glass);

      return leafGroup;
    };

    const doorLeft = buildLeaf(true);
    doorLeft.position.set(-0.04, 0, -0.02);
    group.add(doorLeft);

    const doorRight = buildLeaf(false);
    doorRight.position.set(-0.04, 0, -0.02);
    group.add(doorRight);

    // Impact cracks drawn right over the transparent left & right wired glass panes
    const crackLinesGroup = new THREE.Group();
    crackLinesGroup.position.set(-0.04, 0, 0.025);
    const crackMat = new THREE.LineBasicMaterial({ color: '#e2e8f0', transparent: true, opacity: 0.85 });
    const crackSpecs = [
      [-0.22, 1.52], [0.22, 1.44], [-0.20, 1.24], [0.20, 1.62]
    ];
    for (const [cx, cy] of crackSpecs) {
      const pts = [
        new THREE.Vector3(cx, cy, 0), new THREE.Vector3(cx - 0.08, cy + 0.12, 0),
        new THREE.Vector3(cx, cy, 0), new THREE.Vector3(cx + 0.09, cy - 0.08, 0),
        new THREE.Vector3(cx, cy, 0), new THREE.Vector3(cx + 0.04, cy + 0.15, 0)
      ];
      const line = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(pts), crackMat);
      line.visible = false;
      line.renderOrder = 6;
      crackLinesGroup.add(line);
    }
    group.add(crackLinesGroup);

    return { group, doorLeft, doorRight, closeBtnMesh, crackLinesGroup };
  }

  private buildCorridor(): { leftDoorPivot: THREE.Group; rightDoorPivot: THREE.Group } {
    const g = this.corridorGroup;
    const len = 18;
    const w = 2.15;
    const h = 2.65;

    const floor = new THREE.Mesh(new THREE.PlaneGeometry(w, len), this.corridorFloorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(0, 0, -len / 2);
    floor.receiveShadow = true;
    g.add(floor);

    const ceil = new THREE.Mesh(
      new THREE.PlaneGeometry(w, len),
      new THREE.MeshStandardMaterial({ map: this.tex.ceilingConcreteMap, roughness: 0.94 })
    );
    ceil.rotation.x = Math.PI / 2;
    ceil.position.set(0, h, -len / 2);
    ceil.receiveShadow = true;
    g.add(ceil);

    const wallGeo = new THREE.PlaneGeometry(len, h);
    const leftWall = new THREE.Mesh(wallGeo, this.corridorWallMat);
    leftWall.rotation.y = Math.PI / 2;
    leftWall.position.set(-w / 2, h / 2, -len / 2);
    leftWall.receiveShadow = true;
    g.add(leftWall);

    const rightWall = new THREE.Mesh(wallGeo, this.corridorWallMat);
    rightWall.rotation.y = -Math.PI / 2;
    rightWall.position.set(w / 2, h / 2, -len / 2);
    rightWall.receiveShadow = true;
    g.add(rightWall);

    const endWall = new THREE.Mesh(
      new THREE.PlaneGeometry(w, h),
      new THREE.MeshStandardMaterial({ color: '#030405', roughness: 1 })
    );
    endWall.position.set(0, h / 2, -len);
    g.add(endWall);

    const beamMat = new THREE.MeshStandardMaterial({ color: '#1b1d1e', roughness: 0.92 });
    for (let z = -2.0; z >= -16; z -= 2.8) {
      const topBeam = new THREE.Mesh(new THREE.BoxGeometry(w, 0.2, 0.24), beamMat);
      topBeam.position.set(0, h - 0.1, z);
      topBeam.castShadow = true;
      topBeam.receiveShadow = true;
      g.add(topBeam);

      const pilL = new THREE.Mesh(new THREE.BoxGeometry(0.14, h, 0.22), beamMat);
      pilL.position.set(-w / 2 + 0.05, h / 2, z);
      pilL.castShadow = true;
      pilL.receiveShadow = true;
      g.add(pilL);

      const pilR = new THREE.Mesh(new THREE.BoxGeometry(0.14, h, 0.22), beamMat);
      pilR.position.set(w / 2 - 0.05, h / 2, z);
      pilR.castShadow = true;
      pilR.receiveShadow = true;
      g.add(pilR);
    }

    const pipeMat = new THREE.MeshStandardMaterial({ color: '#393834', roughness: 0.65, metalness: 0.5 });
    for (const [py, px, pr] of [[2.38, -0.88, 0.04], [2.22, -0.94, 0.032]] as const) {
      const pipe = new THREE.Mesh(new THREE.CylinderGeometry(pr, pr, len, 8), pipeMat);
      pipe.rotation.x = Math.PI / 2;
      pipe.position.set(px, py, -len / 2);
      pipe.castShadow = true;
      pipe.receiveShadow = true;
      g.add(pipe);
    }

    const tray = new THREE.Mesh(
      new THREE.BoxGeometry(0.46, 0.04, len),
      new THREE.MeshStandardMaterial({ color: '#242728', roughness: 0.7, metalness: 0.5 })
    );
    tray.position.set(-0.35, h - 0.06, -len / 2);
    tray.castShadow = true;
    tray.receiveShadow = true;
    g.add(tray);

    // Overhead shadow-casting fluorescent SpotLight fixture + volumetric cone
    const lampBox = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.06, 0.18), this.corridorLampTube);
    lampBox.position.set(0.02, h - 0.04, -3.4);
    g.add(lampBox);
    g.add(this.corridorSpotLight);
    g.add(this.corridorSpotLight.target);

    const cone1 = new THREE.Mesh(
      new THREE.CylinderGeometry(0.32, 1.48, 2.58, 20, 1, true),
      this.corridorConeMat
    );
    cone1.position.set(0.02, h * 0.5 - 0.02, -3.55);
    cone1.renderOrder = 4;
    g.add(cone1);

    // Dimmer distant ceiling tube + softer volumetric cone
    const midLampBox = new THREE.Mesh(new THREE.BoxGeometry(0.74, 0.05, 0.16), this.corridorMidTube);
    midLampBox.position.set(0.02, h - 0.04, -8.8);
    g.add(midLampBox);
    g.add(this.corridorMidLight);

    const cone2 = new THREE.Mesh(
      new THREE.CylinderGeometry(0.28, 1.38, 2.56, 18, 1, true),
      this.midConeMat
    );
    cone2.position.set(0.02, h * 0.5 - 0.02, -8.8);
    cone2.renderOrder = 4;
    g.add(cone2);

    // Tiny distant warm corridor bulb
    const bulb = new THREE.Mesh(
      new THREE.SphereGeometry(0.065, 8, 8),
      this.corridorBackBulbMat
    );
    bulb.position.set(0, 2.25, -13.6);
    g.add(bulb);
    g.add(this.corridorBackLight);

    // 4 translucent drifting atmospheric mist / haze planes across corridor depth
    const mistSpecs = [
      { z: -4.8, y: 1.15, op: 0.11, speed: 0.16, phase: 0.3 },
      { z: -7.6, y: 1.25, op: 0.125, speed: 0.12, phase: 1.8 },
      { z: -10.5, y: 1.18, op: 0.13, speed: 0.1, phase: 3.1 },
      { z: -13.2, y: 1.22, op: 0.10, speed: 0.08, phase: 4.5 }
    ];
    for (const ms of mistSpecs) {
      const mMat = new THREE.MeshBasicMaterial({
        map: this.tex.mistPuffMap,
        color: '#5a706d',
        transparent: true,
        opacity: ms.op,
        depthWrite: false
      });
      const plane = new THREE.Mesh(new THREE.PlaneGeometry(2.8, 2.4), mMat);
      plane.position.set(0, ms.y, ms.z);
      plane.renderOrder = 3;
      g.add(plane);
      this.mistLayers.push({
        mesh: plane,
        baseX: 0,
        baseY: ms.y,
        baseOpacity: ms.op,
        speed: ms.speed,
        phase: ms.phase
      });
    }

    // Hinged Apartment Side Doors (2nd left & 1st right bays)
    const doorMat = new THREE.MeshStandardMaterial({ map: this.tex.woodDoorMap, roughness: 0.86, metalness: 0.08 });
    const leftDoorPivot = new THREE.Group();
    leftDoorPivot.position.set(-w / 2 + 0.03, 0, -4.6);
    const lLeaf = new THREE.Mesh(new THREE.BoxGeometry(0.05, 2.08, 0.92), doorMat);
    lLeaf.position.set(0, 1.04, 0.46);
    lLeaf.castShadow = true;
    lLeaf.receiveShadow = true;
    leftDoorPivot.add(lLeaf);
    g.add(leftDoorPivot);

    const rightDoorPivot = new THREE.Group();
    rightDoorPivot.position.set(w / 2 - 0.03, 0, -4.2);
    const rLeaf = new THREE.Mesh(new THREE.BoxGeometry(0.05, 2.08, 0.92), doorMat);
    rLeaf.position.set(0, 1.04, 0.46);
    rLeaf.castShadow = true;
    rLeaf.receiveShadow = true;
    rightDoorPivot.add(rLeaf);
    g.add(rightDoorPivot);

    return { leftDoorPivot, rightDoorPivot };
  }

  /** Dark concrete elevator shaft glimpsed through the transparent wired-glass doors while descending */
  private buildShaft(): { group: THREE.Group; ledge: THREE.Mesh } {
    const group = new THREE.Group();
    const wall = new THREE.Mesh(
      new THREE.PlaneGeometry(2.0, 4.6),
      new THREE.MeshStandardMaterial({
        map: this.tex.shaftWallMap,
        roughness: 0.92,
        metalness: 0.1
      })
    );
    wall.position.set(-0.04, 1.4, -0.46);
    group.add(wall);

    // Two dark vertical guide rails visible behind the glass panes
    const railMat = new THREE.MeshStandardMaterial({ color: '#3b4147', roughness: 0.45, metalness: 0.65 });
    for (const rx of [-0.46, 0.38]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.05, 4.6, 0.06), railMat);
      rail.position.set(rx, 1.4, -0.32);
      group.add(rail);
    }

    // Passing concrete floor ledge sweeping rapidly upward past the transparent windows
    const ledge = new THREE.Mesh(
      new THREE.BoxGeometry(1.9, 0.14, 0.12),
      new THREE.MeshStandardMaterial({ color: '#45494e', roughness: 0.88 })
    );
    ledge.position.set(-0.04, -1.2, -0.36);
    group.add(ledge);

    // Subtle dim shaft light catching passing concrete slabs
    const shaftLight = new THREE.PointLight('#8ea4a0', 1.8, 3.8, 1.4);
    shaftLight.position.set(-0.04, 1.45, -0.14);
    group.add(shaftLight);

    return { group, ledge };
  }

  private buildDebrisPool(): THREE.Group {
    const g = new THREE.Group();
    const mat = new THREE.MeshStandardMaterial({ color: '#4b4741', roughness: 0.94 });
    const geo = new THREE.BoxGeometry(0.06, 0.05, 0.06);
    for (let i = 0; i < 12; i++) {
      const mesh = new THREE.Mesh(geo, mat);
      mesh.visible = false;
      g.add(mesh);
      this.debrisChunks.push({ mesh, vx: 0, vy: 0, vz: 0, vr: 0 });
    }
    return g;
  }

  private triggerCeilingDebris(x: number, z: number): void {
    this.debrisActiveTimer = 1.1;
    this.debrisFlashLight.position.set(x, 2.48, z);
    this.debrisFlashLight.intensity = 9.0;
    for (let i = 0; i < this.debrisChunks.length; i++) {
      const c = this.debrisChunks[i];
      c.mesh.visible = true;
      c.mesh.position.set(
        x + (Math.random() - 0.5) * 0.65,
        2.56,
        z + (Math.random() - 0.5) * 0.65
      );
      c.vx = (Math.random() - 0.5) * 1.4;
      c.vy = -0.5 - Math.random() * 1.2;
      c.vz = (Math.random() - 0.5) * 1.4;
      c.vr = (Math.random() - 0.5) * 12;
    }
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
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const aspect = w / h;

    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(w, h, false);
    this.postPass.setSize(w * dpr, h * dpr);
    this.dustMaterial.uniforms.uPixelRatio.value = dpr;
    this.camera.aspect = aspect;

    const targetHalfW = 1.04;
    const distToDoor = this.camBasePos.z;
    const tanHalfV = targetHalfW / (distToDoor * aspect);
    this.baseFov = THREE.MathUtils.clamp((2 * Math.atan(tanHalfV) * 180) / Math.PI, 42, 76);
    this.camera.fov = this.baseFov;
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
        this.corridorFloorMat.bumpMap = this.tex.wetConcreteBump;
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
        this.corridorFloorMat.bumpMap = this.tex.fabricBump;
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
        this.corridorFloorMat.bumpMap = this.tex.wetConcreteBump;
        this.corridorFloorMat.roughness = 0.72;
        this.corridorFloorMat.needsUpdate = true;
      }
    }
  }

  public render(snap: EngineSnapshot, dtSeconds: number): void {
    this.animTime += dtSeconds;

    const stopKey = `${snap.stopIndex}_${snap.phase === 'menu' ? 'm' : 'r'}`;
    if (stopKey !== this.lastStopKey) {
      this.lastStopKey = stopKey;
      this.triggeredDebrisIds.clear();
    }

    // 1. Update LED readout & 3D close button depression
    this.tex.updateLed(snap.floorDisplay, snap.phase === 'breach');
    this.closeBtnMesh.position.z = 0.228 - snap.panelButtonPressed * 0.016;

    // 2. Slide elevator doors left & right (held slightly ajar on menu for live flickering depth!)
    const isMenu = snap.phase === 'menu';
    const doorEase = snap.doorOpen * snap.doorOpen * (3 - 2 * snap.doorOpen);
    const doorSlide = isMenu ? 0.042 : doorEase * 0.56;
    this.doorLeft.position.x = -0.04 - doorSlide;
    this.doorRight.position.x = -0.04 + doorSlide;

    // 3. Persistent glass impact cracks
    for (let i = 0; i < this.crackLinesGroup.children.length; i++) {
      this.crackLinesGroup.children[i].visible = i < snap.doorCracks && snap.doorOpen < 0.78;
    }

    // 4. First-person breathing, cabin brake-settle dip, descent rumble, shake & jumpscare FOV/roll
    const isBreach = snap.phase === 'breach';
    const isLobby = snap.phase === 'lobby_exit';
    const isDescending = snap.phase === 'descending';
    const breathX = isMenu
      ? Math.sin(this.animTime * 0.38) * 0.028
      : Math.sin(this.animTime * 0.9) * 0.008;
    const breathY = isMenu
      ? Math.sin(this.animTime * 0.62) * 0.012
      : Math.sin(this.animTime * 1.6) * 0.006;
    const shake = snap.shakeIntensity * 0.0045;
    const descendVib = isDescending ? Math.sin(this.animTime * 52) * 0.009 : 0;
    const settleDip = snap.cabinSettle * 0.032;

    const desiredFov = isBreach
      ? this.baseFov - 6 * Math.min(1, snap.breachProgress * 5)
      : this.baseFov;
    if (Math.abs(this.camera.fov - desiredFov) > 0.05) {
      this.camera.fov = desiredFov;
      this.camera.updateProjectionMatrix();
    }

    this.camera.position.set(
      this.camBasePos.x + breathX + (Math.random() - 0.5) * shake,
      this.camBasePos.y + breathY + descendVib + settleDip + (Math.random() - 0.5) * shake,
      this.camBasePos.z
    );
    const lookX = isMenu ? 0.02 + Math.sin(this.animTime * 0.28) * 0.055 : 0.02;
    this.camera.lookAt(lookX, isBreach ? 1.2 : 1.22, -4.8);
    if (isBreach) {
      this.camera.rotation.z = Math.sin(this.animTime * 44) * 0.15 * (1 - snap.breachProgress * 0.3);
    }

    // 5. Update ceiling-drop concrete debris chunks
    if (this.debrisActiveTimer > 0) {
      this.debrisActiveTimer = Math.max(0, this.debrisActiveTimer - dtSeconds);
      this.debrisFlashLight.intensity = Math.max(0, this.debrisFlashLight.intensity - dtSeconds * 42);
      for (const c of this.debrisChunks) {
        if (!c.mesh.visible) continue;
        c.vy -= 9.8 * dtSeconds;
        c.mesh.position.x += c.vx * dtSeconds;
        c.mesh.position.y += c.vy * dtSeconds;
        c.mesh.position.z += c.vz * dtSeconds;
        c.mesh.rotation.x += c.vr * dtSeconds;
        c.mesh.rotation.y += c.vr * 0.7 * dtSeconds;
        if (c.mesh.position.y < 0.03) {
          c.mesh.position.y = 0.03;
          c.vy = -c.vy * 0.25;
          c.vx *= 0.65;
          c.vz *= 0.65;
        }
        if (this.debrisActiveTimer <= 0.02) c.mesh.visible = false;
      }
    } else {
      this.debrisFlashLight.intensity = 0;
    }

    // Continuous independent organic flicker for all practical lights across every phase
    const stress = isMenu ? 0.35 : Math.min(1, snap.tensionLevel * 0.85 + (isDescending ? 0.25 : 0));
    const cabinFlicker = computeOrganicFlicker(this.animTime, 1.3, stress * 0.7);
    const descendTremor = isDescending ? 0.92 + 0.08 * Math.sin(this.animTime * 31.0) : 1.0;
    const cabinMul = isLobby ? 1.0 : cabinFlicker * descendTremor;

    this.cabinSpotLight.intensity = (isBreach ? 2.1 : 4.6) * cabinMul;
    this.cabinLight.intensity = (isBreach ? 0.45 : 0.95) * cabinMul;
    this.cabinDiffuserMat.emissiveIntensity = (isLobby ? 1.1 : 1.55) * cabinMul;
    (this.cabinHalo.material as THREE.SpriteMaterial).opacity = (isLobby ? 0.22 : 0.44) * cabinMul;

    const btnPulse = 0.88 + 0.12 * Math.sin(this.animTime * 3.1);
    (this.panelBtnHalo.material as THREE.SpriteMaterial).opacity = 0.56 * btnPulse;
    (this.panelLedHalo.material as THREE.SpriteMaterial).opacity = isBreach
      ? 0.52 + 0.24 * Math.sin(this.animTime * 28.0)
      : 0.34 * (0.9 + 0.1 * Math.sin(this.animTime * 6.5));

    // 6. Switch between scrolling Shaft, 3D Corridor, and 1F Lobby
    this.lobbyGroup.visible = isLobby;
    this.shaftGroup.visible = isDescending;
    this.corridorGroup.visible = !isLobby && !isDescending;
    this.dustPoints.visible = !isLobby;

    let corridorLightLevel = 0;
    let midLightLevel = 0;
    let jumpscareFlash = 0;

    if (isLobby) {
      this.fog.color.set('#8ca8ba');
      this.fog.density = 0.08;
      this.actorsGroup.visible = false;
      this.breachRedLight.intensity = 0;
      this.breachFaceLight.intensity = 0;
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
    } else if (isDescending) {
      this.fog.color.set('#030507');
      this.fog.density = 0.155;
      this.actorsGroup.visible = false;
      if (this.activeRigs.size > 0) {
        for (const rig of this.activeRigs.values()) this.actorsGroup.remove(rig.root);
        this.activeRigs.clear();
      }
      if (this.breachRig) {
        this.actorsGroup.remove(this.breachRig.root);
        this.breachRig = null;
        this.breachMonsterRendered = null;
      }
      this.breachRedLight.intensity = 0;
      this.breachFaceLight.intensity = 0;
      // Scroll concrete shaft wall upward past the transparent wired-glass doors
      this.shaftScrollY = (this.shaftScrollY + dtSeconds * 2.2) % 1;
      this.tex.shaftWallMap.offset.y = -this.shaftScrollY;
      this.shaftLedgeMesh.position.y = -1.8 + ((this.animTime * 4.5) % 4.6);
    } else {
      if (snap.blackoutActive) {
        this.fog.color.set('#020304');
        this.fog.density = 0.36;
      } else if (snap.theme === 'red_carpet') {
        this.fog.color.set('#0a0406');
        this.fog.density = 0.142;
      } else {
        this.fog.color.set('#05080b');
        this.fog.density = 0.145;
      }

      this.applyCorridorTheme(snap.theme);
      this.actorsGroup.visible = true;

      // Dynamic organic fluorescent & distant tungsten flicker layered with blackout state
      const l = snap.lampFlickerLevel;
      const spotFlicker = computeOrganicFlicker(this.animTime, 4.7, stress);
      const midFlicker = computeOrganicFlicker(this.animTime, 9.2, stress + 0.15);
      const backFlicker = computeOrganicFlicker(this.animTime, 14.8, stress * 0.5);

      corridorLightLevel = snap.blackoutActive ? 0.0 : l * spotFlicker;
      midLightLevel = snap.blackoutActive ? 0.0 : (0.85 + 0.15 * l) * midFlicker;

      this.corridorSpotLight.intensity = 16.5 * corridorLightLevel;
      this.corridorLampTube.emissiveIntensity = 1.95 * corridorLightLevel;
      (this.corridorHalo.material as THREE.SpriteMaterial).opacity = 0.58 * corridorLightLevel;
      this.corridorConeMat.uniforms.uOpacity.value = 0.14 * corridorLightLevel;

      this.corridorMidLight.intensity = 2.6 * midLightLevel;
      this.corridorMidTube.emissiveIntensity = 1.15 * midLightLevel;
      (this.midHalo.material as THREE.SpriteMaterial).opacity = 0.42 * midLightLevel;
      this.midConeMat.uniforms.uOpacity.value = 0.095 * midLightLevel;

      const backMul = snap.blackoutActive ? 0.24 * backFlicker : backFlicker;
      this.corridorBackLight.intensity = 1.65 * backMul;
      (this.backHalo.material as THREE.SpriteMaterial).opacity = 0.62 * backMul;
      this.corridorBackBulbMat.color.setHex(0xfbbf24).multiplyScalar(0.65 + 0.55 * backMul);

      // Gently drift translucent atmospheric mist planes across hallway depth
      const mistDim = snap.blackoutActive ? 0.35 : 0.72 + 0.28 * corridorLightLevel;
      for (const layer of this.mistLayers) {
        layer.mesh.position.x = layer.baseX + Math.sin(this.animTime * layer.speed + layer.phase) * 0.34;
        layer.mesh.position.y = layer.baseY + Math.cos(this.animTime * layer.speed * 0.7 + layer.phase) * 0.1;
        const mMat = layer.mesh.material as THREE.MeshBasicMaterial;
        mMat.opacity = layer.baseOpacity * mistDim;
      }

      // Hinged apartment side doors physically swing open
      this.leftAptDoorPivot.rotation.y = snap.leftDoorOpen * 1.18;
      this.rightAptDoorPivot.rotation.y = -snap.rightDoorOpen * 1.45;

      // Emergency red strobe + harsh close face flash light during jumpscare
      if (isBreach) {
        const bp = snap.breachProgress;
        jumpscareFlash = bp < 0.06 ? 0.85 : bp < 0.18 ? 0.42 * (Math.sin(this.animTime * 48) * 0.5 + 0.5) : Math.max(0, 0.24 - bp * 0.22);
        this.breachRedLight.intensity = Math.sin(this.animTime * 34) > 0 ? 10.0 : 2.8;
        this.breachFaceLight.intensity = bp < 0.32 ? 12.5 : 8.0;
      } else {
        this.breachRedLight.intensity = 0;
        this.breachFaceLight.intensity = 0;
      }

      // Sync active 3D actor rigs (keep boarded walk-in, glass-pounding blocked, and left_behind visible!)
      const activeIds = new Set<string>();
      for (const item of snap.actors) {
        const show =
          item.state === 'approaching' ||
          item.state === 'left_behind' ||
          item.state === 'breached' ||
          (item.state === 'boarded' && item.boardedTimer > 0) ||
          (item.state === 'blocked' && item.blockedTimer > 0);
        if (!show) continue;

        if (
          item.state === 'approaching' &&
          item.actor.spawnMode === 'ceiling_drop' &&
          !this.triggeredDebrisIds.has(item.actor.id)
        ) {
          this.triggeredDebrisIds.add(item.actor.id);
          this.triggerCeilingDebris(item.actor.laneX, -4.35);
        }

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

        if (isBreach && item.state === 'breached') {
          applyMorphFace(rig, this.tex);
          updateBreachJumpscarePose(rig, snap.breachProgress, this.animTime);
          this.breachMonsterRendered = item.actor.id;
        }
      }

      for (const [id, rig] of this.activeRigs.entries()) {
        if (!activeIds.has(id)) {
          this.actorsGroup.remove(rig.root);
          this.activeRigs.delete(id);
        }
      }

      if (isBreach && !this.breachMonsterRendered && snap.breachMonster) {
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
        updateBreachJumpscarePose(this.breachRig, snap.breachProgress, this.animTime);
      } else if (this.breachRig && !isBreach) {
        this.actorsGroup.remove(this.breachRig.root);
        this.breachRig = null;
        this.breachMonsterRendered = null;
      }
    }

    // Update GPU-lit floating dust particles every frame
    this.dustMaterial.uniforms.uTime.value = this.animTime;
    this.dustMaterial.uniforms.uCabinLight.value = cabinMul;
    this.dustMaterial.uniforms.uCorridorLight.value = corridorLightLevel;
    this.dustMaterial.uniforms.uMidLight.value = midLightLevel;

    // 7. Quarter-res Gaussian bloom + ACES + cold grade + vignette + grain + jumpscare flash
    this.postPass.render(this.renderer, this.scene, this.camera, {
      exposure: isLobby ? 1.05 : isBreach ? 1.08 : isMenu ? 0.80 : 0.86,
      tension: isMenu ? 0.25 : snap.tensionLevel,
      jumpscare: isBreach ? 1.0 : 0.0,
      flash: jumpscareFlash,
      blackout: snap.blackoutActive ? 1.0 : 0.0,
      time: this.animTime,
      bloomStrength: isLobby ? 0.35 : isBreach ? 0.72 : 0.58
    });
    this.updateCloseBtnHitRect();
  }
}
