import * as THREE from 'three';

export interface HorrorPostUniforms {
  exposure: number;
  tension: number;
  jumpscare: number;
  flash: number;
  blackout: number;
  time: number;
}

const VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

const FRAG = /* glsl */ `
  uniform sampler2D tDiffuse;
  uniform float uTime;
  uniform float uExposure;
  uniform float uTension;
  uniform float uJumpscare;
  uniform float uFlash;
  uniform float uBlackout;
  varying vec2 vUv;

  float hash12(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
  }

  vec3 aces(vec3 x) {
    return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
  }

  void main() {
    vec2 centered = vUv - 0.5;
    float r2 = dot(centered, centered);

    // Subtle radial lens barrel warp intensifies during jumpscare
    float k = 0.035 + uJumpscare * 0.095;
    vec2 uv = 0.5 + centered * (1.0 + k * r2);

    // Subtle VHS tear glitch during jumpscare (keeps monster face crisp!)
    if (uJumpscare > 0.04) {
      float band = floor(uv.y * 42.0 + floor(uTime * 30.0));
      float tear = (hash12(vec2(band, floor(uTime * 24.0))) - 0.5);
      if (abs(tear) > 0.45) {
        uv.x += tear * 0.028 * uJumpscare;
      }
    }

    uv = clamp(uv, 0.001, 0.999);

    // Edge-weighted chromatic aberration
    float ca = (0.0018 + uTension * 0.0024 + uJumpscare * 0.011) * (0.35 + r2 * 2.0);
    vec2 caDir = normalize(centered + vec2(0.0001)) * ca;

    float r = texture2D(tDiffuse, clamp(uv + caDir, 0.0, 1.0)).r;
    float g = texture2D(tDiffuse, uv).g;
    float b = texture2D(tDiffuse, clamp(uv - caDir, 0.0, 1.0)).b;
    vec3 col = vec3(r, g, b);

    // Linear exposure + ACES Filmic tone mapping (renderer uses NoToneMapping)
    col = aces(col * uExposure);

    // Cold gritty horror grading (desaturate slightly toward sickly slate)
    float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
    vec3 cold = vec3(luma * 0.90, luma * 0.98, luma * 1.02);
    col = mix(col, cold, 0.16 + uBlackout * 0.18);

    // Gentle contrast curve keeps dark figures & steel readable while deepening gloom
    vec3 contrasted = col * col * (3.0 - 2.0 * col);
    col = mix(col, contrasted, 0.24);

    // Claustrophobic dark vignette (keeps center doorway & right LED panel crisp)
    float vigDist = length(centered * vec2(1.06, 0.94));
    float vig = smoothstep(1.02, 0.30, vigDist);
    float vigFloor = mix(0.28, 0.12, max(uBlackout, uTension * 0.45));
    col *= mix(vigFloor, 1.0, vig);

    // Jumpscare crimson / stark white flash shockwave
    if (uFlash > 0.001) {
      vec3 shockCol = uFlash > 0.65 ? vec3(0.96, 0.88, 0.86) : vec3(0.88, 0.10, 0.09);
      col = mix(col, shockCol, clamp(uFlash * 0.72, 0.0, 0.82));
    }

    // Linear to sRGB encoding FIRST so film grain does not blow up in dark shadows!
    col = pow(max(col, vec3(0.0)), vec3(1.0 / 2.2));

    // Subtle 35mm cinema film grain (applied cleanly in sRGB space)
    float grain = (hash12(vUv * vec2(512.0, 910.0) + fract(uTime * 17.3) * 250.0) - 0.5);
    col += grain * (0.022 + uBlackout * 0.012 + uJumpscare * 0.026);

    gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
  }
`;

export class HorrorPostPass {
  private readonly target: THREE.WebGLRenderTarget;
  private readonly postScene: THREE.Scene;
  private readonly postCam: THREE.OrthographicCamera;
  private readonly material: THREE.ShaderMaterial;

  constructor(width = 390, height = 844) {
    this.target = new THREE.WebGLRenderTarget(Math.max(1, width), Math.max(1, height), {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      format: THREE.RGBAFormat,
      type: THREE.UnsignedByteType,
      depthBuffer: true,
      stencilBuffer: false
    });

    this.material = new THREE.ShaderMaterial({
      uniforms: {
        tDiffuse: { value: this.target.texture },
        uTime: { value: 0 },
        uExposure: { value: 0.80 },
        uTension: { value: 0 },
        uJumpscare: { value: 0 },
        uFlash: { value: 0 },
        uBlackout: { value: 0 }
      },
      vertexShader: VERT,
      fragmentShader: FRAG,
      depthWrite: false,
      depthTest: false
    });

    this.postScene = new THREE.Scene();
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.material);
    quad.frustumCulled = false;
    this.postScene.add(quad);
    this.postCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  }

  public setSize(pixelW: number, pixelH: number): void {
    const w = Math.max(1, Math.round(pixelW));
    const h = Math.max(1, Math.round(pixelH));
    if (this.target.width !== w || this.target.height !== h) {
      this.target.setSize(w, h);
    }
  }

  public render(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.Camera,
    u: HorrorPostUniforms
  ): void {
    this.material.uniforms.uTime.value = u.time;
    this.material.uniforms.uExposure.value = u.exposure;
    this.material.uniforms.uTension.value = u.tension;
    this.material.uniforms.uJumpscare.value = u.jumpscare;
    this.material.uniforms.uFlash.value = u.flash;
    this.material.uniforms.uBlackout.value = u.blackout;

    renderer.setRenderTarget(this.target);
    renderer.clear();
    renderer.render(scene, camera);

    renderer.setRenderTarget(null);
    renderer.render(this.postScene, this.postCam);
  }

  public dispose(): void {
    this.target.dispose();
    this.material.dispose();
  }
}
