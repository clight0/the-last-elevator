import * as THREE from 'three';

export interface HorrorPostUniforms {
  exposure: number;
  tension: number;
  jumpscare: number;
  flash: number;
  blackout: number;
  time: number;
  bloomStrength?: number;
}

const FULLSCREEN_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

const BRIGHT_EXTRACT_FRAG = /* glsl */ `
  uniform sampler2D tDiffuse;
  uniform vec2 uTexelSize;
  uniform float uThreshold;
  uniform float uKnee;
  varying vec2 vUv;

  vec3 sampleBright(vec2 uv) {
    vec3 c = max(texture2D(tDiffuse, clamp(uv, 0.0, 1.0)).rgb, vec3(0.0));
    float br = max(max(c.r, c.g), c.b);
    float soft = clamp(br - uThreshold + uKnee, 0.0, 2.0 * uKnee);
    soft = (soft * soft) / (4.0 * uKnee + 0.00001);
    float contrib = max(soft, br - uThreshold) / max(br, 0.00001);
    return c * contrib;
  }

  void main() {
    vec2 o = uTexelSize * 0.5;
    vec3 col = sampleBright(vUv) * 0.36;
    col += sampleBright(vUv + vec2(-o.x, -o.y)) * 0.16;
    col += sampleBright(vUv + vec2( o.x, -o.y)) * 0.16;
    col += sampleBright(vUv + vec2(-o.x,  o.y)) * 0.16;
    col += sampleBright(vUv + vec2( o.x,  o.y)) * 0.16;
    gl_FragColor = vec4(clamp(col, 0.0, 8.0), 1.0);
  }
`;

const BLUR_FRAG = /* glsl */ `
  uniform sampler2D tInput;
  uniform vec2 uDirection;
  uniform vec2 uTexelSize;
  varying vec2 vUv;

  void main() {
    vec2 stepUv = uDirection * uTexelSize * 1.45;
    vec3 col = texture2D(tInput, clamp(vUv, 0.0, 1.0)).rgb * 0.227027;
    col += texture2D(tInput, clamp(vUv + stepUv * 1.0, 0.0, 1.0)).rgb * 0.1945946;
    col += texture2D(tInput, clamp(vUv - stepUv * 1.0, 0.0, 1.0)).rgb * 0.1945946;
    col += texture2D(tInput, clamp(vUv + stepUv * 2.0, 0.0, 1.0)).rgb * 0.1216216;
    col += texture2D(tInput, clamp(vUv - stepUv * 2.0, 0.0, 1.0)).rgb * 0.1216216;
    col += texture2D(tInput, clamp(vUv + stepUv * 3.0, 0.0, 1.0)).rgb * 0.054054;
    col += texture2D(tInput, clamp(vUv - stepUv * 3.0, 0.0, 1.0)).rgb * 0.054054;
    col += texture2D(tInput, clamp(vUv + stepUv * 4.0, 0.0, 1.0)).rgb * 0.016216;
    col += texture2D(tInput, clamp(vUv - stepUv * 4.0, 0.0, 1.0)).rgb * 0.016216;
    gl_FragColor = vec4(col, 1.0);
  }
`;

const COMPOSITE_FRAG = /* glsl */ `
  uniform sampler2D tDiffuse;
  uniform sampler2D tBloom;
  uniform float uTime;
  uniform float uExposure;
  uniform float uTension;
  uniform float uJumpscare;
  uniform float uFlash;
  uniform float uBlackout;
  uniform float uBloomStrength;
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

    // Additive radial bloom BEFORE ACES tone mapping for realistic highlight halation
    vec3 bloom = texture2D(tBloom, uv).rgb;
    col += bloom * uBloomStrength;

    // Linear exposure + ACES Filmic tone mapping (renderer uses NoToneMapping)
    col = aces(col * uExposure);

    // Cold gritty horror grading (desaturate slightly toward sickly slate)
    float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
    vec3 cold = vec3(luma * 0.89, luma * 0.97, luma * 1.03);
    col = mix(col, cold, 0.18 + uBlackout * 0.20);

    // Gentle contrast curve keeps dark figures & steel readable while deepening gloom
    vec3 contrasted = col * col * (3.0 - 2.0 * col);
    col = mix(col, contrasted, 0.26);

    // Organic screen-edge vignette for atmospheric depth (intensifies with tension & blackout)
    float vigDist = length(centered * vec2(1.08, 0.96));
    float vig = smoothstep(0.98, 0.27, vigDist);
    float vigFloor = mix(0.22, 0.09, max(uBlackout, uTension * 0.5));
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
  private readonly bloomTargetA: THREE.WebGLRenderTarget;
  private readonly bloomTargetB: THREE.WebGLRenderTarget;

  private readonly brightScene: THREE.Scene;
  private readonly blurScene: THREE.Scene;
  private readonly postScene: THREE.Scene;
  private readonly postCam: THREE.OrthographicCamera;

  private readonly brightMaterial: THREE.ShaderMaterial;
  private readonly blurMaterial: THREE.ShaderMaterial;
  private readonly compositeMaterial: THREE.ShaderMaterial;
  private readonly quadGeo: THREE.PlaneGeometry;

  constructor(width = 390, height = 844) {
    const w = Math.max(1, Math.round(width));
    const h = Math.max(1, Math.round(height));
    const bw = Math.max(1, Math.round(w * 0.25));
    const bh = Math.max(1, Math.round(h * 0.25));

    this.target = new THREE.WebGLRenderTarget(w, h, {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      format: THREE.RGBAFormat,
      type: THREE.UnsignedByteType,
      depthBuffer: true,
      stencilBuffer: false
    });

    const bloomOpts: THREE.RenderTargetOptions = {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      format: THREE.RGBAFormat,
      type: THREE.UnsignedByteType,
      depthBuffer: false,
      stencilBuffer: false
    };
    this.bloomTargetA = new THREE.WebGLRenderTarget(bw, bh, bloomOpts);
    this.bloomTargetB = new THREE.WebGLRenderTarget(bw, bh, bloomOpts);

    this.quadGeo = new THREE.PlaneGeometry(2, 2);
    this.postCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

    this.brightMaterial = new THREE.ShaderMaterial({
      uniforms: {
        tDiffuse: { value: this.target.texture },
        uTexelSize: { value: new THREE.Vector2(1 / w, 1 / h) },
        uThreshold: { value: 0.5 },
        uKnee: { value: 0.24 }
      },
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: BRIGHT_EXTRACT_FRAG,
      depthWrite: false,
      depthTest: false
    });

    this.blurMaterial = new THREE.ShaderMaterial({
      uniforms: {
        tInput: { value: this.bloomTargetA.texture },
        uDirection: { value: new THREE.Vector2(1, 0) },
        uTexelSize: { value: new THREE.Vector2(1 / bw, 1 / bh) }
      },
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: BLUR_FRAG,
      depthWrite: false,
      depthTest: false
    });

    this.compositeMaterial = new THREE.ShaderMaterial({
      uniforms: {
        tDiffuse: { value: this.target.texture },
        tBloom: { value: this.bloomTargetA.texture },
        uTime: { value: 0 },
        uExposure: { value: 0.86 },
        uTension: { value: 0 },
        uJumpscare: { value: 0 },
        uFlash: { value: 0 },
        uBlackout: { value: 0 },
        uBloomStrength: { value: 0.58 }
      },
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: COMPOSITE_FRAG,
      depthWrite: false,
      depthTest: false
    });

    const brightQuad = new THREE.Mesh(this.quadGeo, this.brightMaterial);
    brightQuad.frustumCulled = false;
    this.brightScene = new THREE.Scene();
    this.brightScene.add(brightQuad);

    const blurQuad = new THREE.Mesh(this.quadGeo, this.blurMaterial);
    blurQuad.frustumCulled = false;
    this.blurScene = new THREE.Scene();
    this.blurScene.add(blurQuad);

    const compQuad = new THREE.Mesh(this.quadGeo, this.compositeMaterial);
    compQuad.frustumCulled = false;
    this.postScene = new THREE.Scene();
    this.postScene.add(compQuad);
  }

  public setSize(pixelW: number, pixelH: number): void {
    const w = Math.max(1, Math.round(pixelW));
    const h = Math.max(1, Math.round(pixelH));
    const bw = Math.max(1, Math.round(w * 0.25));
    const bh = Math.max(1, Math.round(h * 0.25));

    if (this.target.width !== w || this.target.height !== h) {
      this.target.setSize(w, h);
      this.brightMaterial.uniforms.uTexelSize.value.set(1 / w, 1 / h);
    }
    if (this.bloomTargetA.width !== bw || this.bloomTargetA.height !== bh) {
      this.bloomTargetA.setSize(bw, bh);
      this.bloomTargetB.setSize(bw, bh);
      this.blurMaterial.uniforms.uTexelSize.value.set(1 / bw, 1 / bh);
    }
  }

  public render(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.Camera,
    u: HorrorPostUniforms
  ): void {
    // 1) Render 3D scene
    renderer.setRenderTarget(this.target);
    renderer.clear();
    renderer.render(scene, camera);

    // 2) Extract bright lights & highlights into quarter-res bloomTargetA
    this.brightMaterial.uniforms.tDiffuse.value = this.target.texture;
    renderer.setRenderTarget(this.bloomTargetA);
    renderer.render(this.brightScene, this.postCam);

    // 3) Separable 9-tap Gaussian blur (H: A -> B, V: B -> A)
    this.blurMaterial.uniforms.tInput.value = this.bloomTargetA.texture;
    this.blurMaterial.uniforms.uDirection.value.set(1, 0);
    renderer.setRenderTarget(this.bloomTargetB);
    renderer.render(this.blurScene, this.postCam);

    this.blurMaterial.uniforms.tInput.value = this.bloomTargetB.texture;
    this.blurMaterial.uniforms.uDirection.value.set(0, 1);
    renderer.setRenderTarget(this.bloomTargetA);
    renderer.render(this.blurScene, this.postCam);

    // 4) Composite scene + radial bloom + ACES + cold grade + vignette + grain
    this.compositeMaterial.uniforms.uTime.value = u.time;
    this.compositeMaterial.uniforms.uExposure.value = u.exposure;
    this.compositeMaterial.uniforms.uTension.value = u.tension;
    this.compositeMaterial.uniforms.uJumpscare.value = u.jumpscare;
    this.compositeMaterial.uniforms.uFlash.value = u.flash;
    this.compositeMaterial.uniforms.uBlackout.value = u.blackout;
    this.compositeMaterial.uniforms.uBloomStrength.value = u.bloomStrength ?? 0.58;

    renderer.setRenderTarget(null);
    renderer.render(this.postScene, this.postCam);
  }

  public dispose(): void {
    this.target.dispose();
    this.bloomTargetA.dispose();
    this.bloomTargetB.dispose();
    this.quadGeo.dispose();
    this.brightMaterial.dispose();
    this.blurMaterial.dispose();
    this.compositeMaterial.dispose();
  }
}
