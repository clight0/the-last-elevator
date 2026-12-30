import type { EngineSnapshot } from './GameEngine';
import type { AimPoint } from '../input/PointerController';

/**
 * 60 FPS optimized HTML5 Canvas 2D renderer for The Last Elevator.
 * - Caps devicePixelRatio at 2.
 * - Zero ctx.filter blur and zero shadowBlur during per-frame rendering.
 * - Caches static corridor & door surfaces on offscreen canvases (rebuilt only on resize).
 */
export class ElevatorRenderer {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly pulseCanvas: HTMLCanvasElement;
  private readonly pulseCtx: CanvasRenderingContext2D;

  private width = 360;
  private height = 460;
  private dpr = 1;

  private corridorCache: HTMLCanvasElement;
  private doorLeafCache: HTMLCanvasElement;
  private pulseHistory: Array<{ val: number; anomaly: boolean }> = [];
  private animTime = 0;

  private aim: AimPoint = { active: false, x: 180, y: 200, rawX: 180, rawY: 200, isTouchOffset: false };

  constructor(canvas: HTMLCanvasElement, pulseCanvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) throw new Error('2D canvas unavailable');
    this.ctx = ctx;

    this.pulseCanvas = pulseCanvas;
    const pCtx = pulseCanvas.getContext('2d');
    if (!pCtx) throw new Error('Pulse 2D canvas unavailable');
    this.pulseCtx = pCtx;

    this.corridorCache = document.createElement('canvas');
    this.doorLeafCache = document.createElement('canvas');

    this.resize();
  }

  public setAim(aim: AimPoint): void {
    this.aim = aim;
  }

  public getAimRatios(): { x: number; y: number } {
    return {
      x: this.width > 0 ? this.aim.x / this.width : 0.5,
      y: this.height > 0 ? this.aim.y / this.height : 0.5
    };
  }

  public resize(): void {
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.width = Math.round(rect.width);
    this.height = Math.round(rect.height);

    this.canvas.width = Math.round(this.width * this.dpr);
    this.canvas.height = Math.round(this.height * this.dpr);
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

    const pRect = this.pulseCanvas.getBoundingClientRect();
    if (pRect.width > 0 && pRect.height > 0) {
      this.pulseCanvas.width = Math.round(pRect.width * this.dpr);
      this.pulseCanvas.height = Math.round(pRect.height * this.dpr);
      this.pulseCtx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    }

    this.bakeCorridorCache();
    this.bakeDoorLeafCache();
  }

  private bakeCorridorCache(): void {
    this.corridorCache.width = this.width;
    this.corridorCache.height = this.height;
    const c = this.corridorCache.getContext('2d');
    if (!c) return;

    const w = this.width;
    const h = this.height;
    const horizonY = h * 0.56;
    const innerW = w * 0.34;
    const innerH = h * 0.34;
    const innerX = (w - innerW) * 0.5;
    const innerY = h * 0.25;

    // Far dark void
    c.fillStyle = '#07090d';
    c.fillRect(0, 0, w, h);

    // Ceiling perspective trapezoid
    const ceilGrad = c.createLinearGradient(0, 0, 0, innerY);
    ceilGrad.addColorStop(0, '#161b22');
    ceilGrad.addColorStop(1, '#090c11');
    c.fillStyle = ceilGrad;
    c.beginPath();
    c.moveTo(0, 0);
    c.lineTo(w, 0);
    c.lineTo(innerX + innerW, innerY);
    c.lineTo(innerX, innerY);
    c.closePath();
    c.fill();

    // Left wall
    const leftGrad = c.createLinearGradient(0, 0, innerX, 0);
    leftGrad.addColorStop(0, '#222931');
    leftGrad.addColorStop(1, '#0c1015');
    c.fillStyle = leftGrad;
    c.beginPath();
    c.moveTo(0, 0);
    c.lineTo(innerX, innerY);
    c.lineTo(innerX, innerY + innerH);
    c.lineTo(0, h);
    c.closePath();
    c.fill();

    // Right wall
    const rightGrad = c.createLinearGradient(w, 0, innerX + innerW, 0);
    rightGrad.addColorStop(0, '#20262e');
    rightGrad.addColorStop(1, '#0c1015');
    c.fillStyle = rightGrad;
    c.beginPath();
    c.moveTo(w, 0);
    c.lineTo(innerX + innerW, innerY);
    c.lineTo(innerX + innerW, innerY + innerH);
    c.lineTo(w, h);
    c.closePath();
    c.fill();

    // Right side apartment door (used by ambush breach)
    c.fillStyle = '#171c22';
    c.beginPath();
    c.moveTo(w * 0.78, h * 0.14);
    c.lineTo(w * 0.91, h * 0.08);
    c.lineTo(w * 0.91, h * 0.85);
    c.lineTo(w * 0.78, h * 0.72);
    c.closePath();
    c.fill();
    c.strokeStyle = '#333b46';
    c.lineWidth = 2;
    c.stroke();

    // Left side apartment door (hidden survivor)
    c.fillStyle = '#171c22';
    c.beginPath();
    c.moveTo(w * 0.22, h * 0.14);
    c.lineTo(w * 0.09, h * 0.08);
    c.lineTo(w * 0.09, h * 0.85);
    c.lineTo(w * 0.22, h * 0.72);
    c.closePath();
    c.fill();
    c.stroke();

    // Horizontal trim line on walls (reference for Rigid Glider anomaly)
    c.strokeStyle = 'rgba(184, 212, 207, 0.16)';
    c.lineWidth = 2;
    c.beginPath();
    c.moveTo(0, h * 0.44);
    c.lineTo(innerX, innerY + innerH * 0.56);
    c.moveTo(w, h * 0.44);
    c.lineTo(innerX + innerW, innerY + innerH * 0.56);
    c.stroke();

    // Wet tiled floor
    const floorGrad = c.createLinearGradient(0, innerY + innerH, 0, h);
    floorGrad.addColorStop(0, '#090d11');
    floorGrad.addColorStop(0.5, '#131a20');
    floorGrad.addColorStop(1, '#1e2730');
    c.fillStyle = floorGrad;
    c.beginPath();
    c.moveTo(innerX, innerY + innerH);
    c.lineTo(innerX + innerW, innerY + innerH);
    c.lineTo(w, h);
    c.lineTo(0, h);
    c.closePath();
    c.fill();

    // Subtle brass threshold strip (reflection guide)
    c.strokeStyle = 'rgba(200, 155, 60, 0.36)';
    c.lineWidth = 3;
    c.beginPath();
    c.moveTo(w * 0.1, h * 0.84);
    c.lineTo(w * 0.9, h * 0.84);
    c.stroke();

    // Floor perspective lines
    c.strokeStyle = 'rgba(255,255,255,0.05)';
    c.lineWidth = 1;
    for (let i = 1; i <= 4; i++) {
      const t = i / 5;
      const topX = innerX + innerW * t;
      const botX = w * t;
      c.beginPath();
      c.moveTo(topX, innerY + innerH);
      c.lineTo(botX, h);
      c.stroke();
    }

    // Overhead cold fluorescent panel
    c.fillStyle = '#c8e0db';
    c.fillRect(w * 0.34, h * 0.06, w * 0.32, 8);
    const lightCone = c.createRadialGradient(w * 0.5, h * 0.12, 10, w * 0.5, horizonY, w * 0.65);
    lightCone.addColorStop(0, 'rgba(184, 212, 207, 0.22)');
    lightCone.addColorStop(1, 'rgba(0, 0, 0, 0)');
    c.fillStyle = lightCone;
    c.fillRect(0, 0, w, h);
  }

  private bakeDoorLeafCache(): void {
    const leafW = Math.ceil(this.width * 0.5) + 2;
    this.doorLeafCache.width = leafW;
    this.doorLeafCache.height = this.height;
    const c = this.doorLeafCache.getContext('2d');
    if (!c) return;

    const grad = c.createLinearGradient(0, 0, leafW, 0);
    grad.addColorStop(0, '#171c23');
    grad.addColorStop(0.65, '#252d38');
    grad.addColorStop(1, '#1c222a');
    c.fillStyle = grad;
    c.fillRect(0, 0, leafW, this.height);

    // Brushed metal vertical streaks (baked once, zero per-frame cost)
    c.fillStyle = 'rgba(255,255,255,0.025)';
    for (let x = 0; x < leafW; x += 4) {
      if ((x * 7) % 13 < 4) {
        c.fillRect(x, 0, 1, this.height);
      }
    }

    // Wired glass inspection window
    const winW = leafW * 0.36;
    const winH = this.height * 0.28;
    const winX = leafW * 0.32;
    const winY = this.height * 0.22;

    c.fillStyle = '#090e13';
    c.fillRect(winX, winY, winW, winH);
    c.strokeStyle = '#3d4756';
    c.lineWidth = 3;
    c.strokeRect(winX, winY, winW, winH);

    // Wire mesh lines
    c.strokeStyle = 'rgba(130, 150, 170, 0.28)';
    c.lineWidth = 1;
    c.beginPath();
    for (let y = winY + 18; y < winY + winH; y += 18) {
      c.moveTo(winX, y);
      c.lineTo(winX + winW, y);
    }
    for (let x = winX + 18; x < winX + winW; x += 18) {
      c.moveTo(x, winY);
      c.lineTo(x, winY + winH);
    }
    c.stroke();

    // Inner brass edge strip
    c.fillStyle = 'rgba(200, 155, 60, 0.55)';
    c.fillRect(leafW - 3, 0, 3, this.height);
  }

  public render(snap: EngineSnapshot, dtSeconds: number): void {
    this.animTime += dtSeconds;
    const ctx = this.ctx;
    const w = this.width;
    const h = this.height;

    ctx.save();

    // Subtle elevator descent rumble or impact screen shake
    let shakeX = 0;
    let shakeY = 0;
    if (snap.shakeIntensity > 0.2) {
      shakeX = (Math.random() * 2 - 1) * snap.shakeIntensity;
      shakeY = (Math.random() * 2 - 1) * snap.shakeIntensity;
    } else if (snap.phase === 'descending') {
      shakeY = Math.sin(this.animTime * 42) * 1.4;
    }
    ctx.translate(shakeX, shakeY);

    // 1. Cached static corridor
    ctx.drawImage(this.corridorCache, 0, 0, w, h);

    // 2. Crimson Blackout lighting anomaly
    const isBlackout = snap.encounter?.anomalyId === 'crimson_blackout' && snap.doorOpen > 0.1;
    if (isBlackout) {
      ctx.fillStyle = `rgba(120, 10, 14, ${0.58 + Math.sin(this.animTime * 9) * 0.08})`;
      ctx.fillRect(0, 0, w, h);
    }

    // 3. Corridor wall painted floor number (False Floor tell)
    if (snap.encounter) {
      const signMismatch = snap.encounter.anomalyId === 'false_floor';
      ctx.save();
      ctx.translate(w * 0.145, h * 0.34);
      ctx.rotate(0.18);
      ctx.fillStyle = 'rgba(10, 14, 19, 0.85)';
      ctx.fillRect(-26, -16, 52, 30);
      ctx.strokeStyle = signMismatch ? 'rgba(220, 38, 38, 0.45)' : 'rgba(200, 155, 60, 0.4)';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(-26, -16, 52, 30);
      ctx.fillStyle = '#c8d2dc';
      ctx.font = '700 13px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(snap.encounter.wallSignText, 0, -1);
      ctx.restore();
    }

    // 4. Visitor / Anomaly figure + Wet floor reflection
    if (snap.encounter && snap.doorOpen > 0.05) {
      this.drawVisitorAndReflection(ctx, snap, w, h, isBlackout);
    }

    // 5. UV Flashlight cone + Hidden UV anomalies
    if (snap.uvOn) {
      this.drawUvOverlay(ctx, snap, w, h);
    }

    // 6. CCTV Night-vision scan overlay
    if (snap.cctvOn) {
      this.drawCctvOverlay(ctx, snap, w, h);
    }

    // 7. Sliding elevator doors + persistent glass cracks
    this.drawDoors(ctx, snap, w, h);

    // 8. Descending floor motion glow inside door crack
    if (snap.phase === 'descending') {
      const bandY = (this.animTime * 280) % h;
      ctx.fillStyle = 'rgba(200, 155, 60, 0.14)';
      ctx.fillRect(w * 0.48, bandY, w * 0.04, 48);
    }

    // 9. Intense Jumpscare sequence
    if (snap.phase === 'jumpscare') {
      this.drawJumpscare(ctx, snap, w, h);
    }

    // 10. Crisp vignette frame (no blur filter)
    const vig = ctx.createRadialGradient(w * 0.5, h * 0.48, w * 0.25, w * 0.5, h * 0.5, Math.max(w, h) * 0.72);
    vig.addColorStop(0, 'rgba(0,0,0,0)');
    vig.addColorStop(1, 'rgba(0,0,0,0.62)');
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, w, h);

    ctx.restore();

    // Update Audio Pulse strip oscilloscope
    this.renderPulseMeter(snap);
  }

  private drawVisitorAndReflection(
    ctx: CanvasRenderingContext2D,
    snap: EngineSnapshot,
    w: number,
    h: number,
    isBlackout: boolean
  ): void {
    const enc = snap.encounter;
    if (!enc) return;

    const p = Math.min(1, snap.approachProgress);
    const scale = 0.42 + p * 0.74;
    const isGlider = enc.anomalyId === 'rigid_glider';
    const isTall = enc.anomalyId === 'hasshaku';
    const isCrawler = enc.anomalyId === 'inverted_crawler';
    const isAmbush = enc.anomalyId === 'ambush_breach';
    const bob = isGlider || isBlackout ? 0 : Math.abs(Math.sin(p * Math.PI * 5)) * 7 * scale;

    let baseX = w * 0.5;
    if (isAmbush) {
      baseX = w * (0.76 - p * 0.26);
    } else if (enc.kind === 'hidden_survivor') {
      baseX = w * (0.28 + p * 0.22);
    }
    const baseY = h * (0.58 + p * 0.26) - (isGlider ? 12 * scale : 0);

    // Draw Crimson Blackout glowing eyes in the dark
    if (isBlackout) {
      ctx.fillStyle = '#fef2f2';
      const eyePairs = [
        [0.42, 0.42], [0.58, 0.41], [0.32, 0.52], [0.67, 0.5], [0.5, 0.36]
      ];
      for (const [ex, ey] of eyePairs) {
        const blink = Math.sin(this.animTime * 4 + ex * 10) > -0.82;
        if (!blink) continue;
        ctx.fillRect(w * ex - 7, h * ey, 5, 3);
        ctx.fillRect(w * ex + 3, h * ey, 5, 3);
      }
      return;
    }

    // Draw wet-floor reflection (skip for Missing Reflection anomaly; distort for Mirror Grin)
    const hideReflection = enc.anomalyId === 'mirror_face';
    if (!hideReflection) {
      ctx.save();
      ctx.translate(baseX, baseY + 4);
      ctx.scale(scale, -scale * 0.56);
      ctx.globalAlpha = 0.26;
      this.drawFigureSilhouette(ctx, enc, isTall, isCrawler, isAmbush, false, false, false);
      ctx.restore();
    } else {
      // Mirror Grin creepy red smile in the wet floor reflection even when real face is calm!
      ctx.save();
      ctx.translate(baseX, baseY + 26 * scale);
      ctx.globalAlpha = 0.45;
      ctx.strokeStyle = '#ef4444';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(0, -6, 14 * scale, 0.15 * Math.PI, 0.85 * Math.PI);
      ctx.stroke();
      ctx.fillStyle = '#fecaca';
      ctx.fillRect(-7 * scale, -14 * scale, 3 * scale, 3 * scale);
      ctx.fillRect(4 * scale, -14 * scale, 3 * scale, 3 * scale);
      ctx.restore();
    }

    // Draw trailing Pursuer dark shadow behind real runner
    if (enc.isPursuit) {
      ctx.save();
      const px = baseX + Math.sin(this.animTime * 11) * 5;
      const py = baseY - 22 * scale;
      ctx.translate(px, py);
      ctx.scale(scale * 0.86, scale * 0.96);
      ctx.fillStyle = '#0c0507';
      ctx.beginPath();
      ctx.ellipse(0, -102, 22, 28, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillRect(-26, -78, 52, 92);
      ctx.fillStyle = '#ef4444';
      ctx.fillRect(-9, -106, 5, 5);
      ctx.fillRect(5, -106, 5, 5);
      ctx.restore();
    }

    // Draw primary visitor figure
    ctx.save();
    ctx.translate(baseX, baseY - bob);
    ctx.scale(scale, scale);
    this.drawFigureSilhouette(ctx, enc, isTall, isCrawler, isAmbush, false, snap.cctvOn, false);
    ctx.restore();
  }

  private drawFigureSilhouette(
    ctx: CanvasRenderingContext2D,
    enc: NonNullable<EngineSnapshot['encounter']>,
    isTall: boolean,
    isCrawler: boolean,
    isAmbush: boolean,
    uvMode: boolean,
    cctvMode: boolean,
    _mirror: boolean
  ): void {
    const coat = uvMode ? '#1c2b48' : enc.passenger?.coatColor ?? '#2a2f38';
    const heightMul = isTall ? 1.48 : isAmbush ? 1.24 : 1.0;

    if (isCrawler) {
      ctx.fillStyle = uvMode ? '#38bdf8' : '#0f1217';
      ctx.beginPath();
      ctx.ellipse(0, -24, 34, 15, 0, 0, Math.PI * 2);
      ctx.fill();
      // Inverted bent limbs
      ctx.strokeStyle = uvMode ? '#7dd3fc' : '#1b2029';
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.moveTo(-26, -24); ctx.lineTo(-42, -52); ctx.lineTo(-46, 0);
      ctx.moveTo(26, -24); ctx.lineTo(42, -52); ctx.lineTo(46, 0);
      ctx.stroke();
      ctx.fillStyle = '#fecaca';
      ctx.fillRect(-10, -18, 4, 4);
      ctx.fillRect(6, -18, 4, 4);
      return;
    }

    // Shoes (floating gap visible when UV shines on Rigid Glider)
    ctx.fillStyle = '#0d1015';
    ctx.fillRect(-18, -8, 12, 8);
    ctx.fillRect(6, -8, 12, 8);

    // Legs
    ctx.fillStyle = '#181c24';
    ctx.fillRect(-16, -64 * heightMul, 12, 58 * heightMul);
    ctx.fillRect(4, -64 * heightMul, 12, 58 * heightMul);

    // Coat / torso
    ctx.fillStyle = coat;
    ctx.beginPath();
    ctx.moveTo(-24, -124 * heightMul);
    ctx.lineTo(24, -124 * heightMul);
    ctx.lineTo(30, -54 * heightMul);
    ctx.lineTo(-30, -54 * heightMul);
    ctx.closePath();
    ctx.fill();

    // Scarf/collar accent
    ctx.fillStyle = uvMode ? '#22d3ee' : enc.passenger?.accentColor ?? '#7f1d1d';
    ctx.fillRect(-14, -128 * heightMul, 28, 8);

    // Umbrella or Briefcase props
    if (enc.passenger?.hasBriefcase) {
      ctx.fillStyle = '#2d231c';
      ctx.fillRect(24, -68 * heightMul, 20, 16);
    }

    // Head
    ctx.fillStyle = cctvMode && enc.anomalyId === 'mirror_face' ? '#1a0a0d' : '#c8b4a0';
    ctx.beginPath();
    ctx.ellipse(0, -148 * heightMul, 15, 19, 0, 0, Math.PI * 2);
    ctx.fill();

    // Hair / dark shadow on face
    ctx.fillStyle = '#151920';
    ctx.beginPath();
    ctx.arc(0, -155 * heightMul, 16, Math.PI, 0);
    ctx.fill();

    // Eyes / creepy reveals
    if (cctvMode && enc.anomalyId === 'mirror_face') {
      ctx.fillStyle = '#ef4444';
      ctx.fillRect(-7, -152 * heightMul, 4, 6);
      ctx.fillRect(4, -152 * heightMul, 4, 6);
      ctx.strokeStyle = '#fef2f2';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, -142 * heightMul, 9, 0.1 * Math.PI, 0.9 * Math.PI);
      ctx.stroke();
    } else if (isAmbush) {
      ctx.fillStyle = '#f87171';
      ctx.fillRect(-9, -153 * heightMul, 5, 5);
      ctx.fillRect(4, -153 * heightMul, 5, 5);
      ctx.fillStyle = '#09090b';
      ctx.fillRect(-8, -142 * heightMul, 16, 10);
    } else {
      ctx.fillStyle = '#14171c';
      ctx.fillRect(-6, -150 * heightMul, 3, 3);
      ctx.fillRect(4, -150 * heightMul, 3, 3);
    }

    // Tendril Mimic shoulder tendrils (subtle normally, bright cyan-red in UV)
    if (enc.anomalyId === 'tendril_mimic') {
      ctx.strokeStyle = uvMode ? '#38bdf8' : '#090b0f';
      ctx.lineWidth = uvMode ? 3.5 : 2.5;
      const sway = Math.sin(this.animTime * 6) * 8;
      ctx.beginPath();
      ctx.moveTo(-22, -120 * heightMul);
      ctx.quadraticCurveTo(-48, -138 * heightMul + sway, -38, -168 * heightMul);
      ctx.moveTo(22, -120 * heightMul);
      ctx.quadraticCurveTo(48, -136 * heightMul - sway, 38, -166 * heightMul);
      ctx.stroke();
    }

    // Coat of Eyes (bioluminescent pins beneath collar; dramatically revealed in UV)
    if (enc.anomalyId === 'coat_of_eyes') {
      const eyes = [[-10, -98], [8, -94], [-2, -84], [-14, -74], [12, -76], [2, -108]];
      ctx.fillStyle = uvMode ? '#f43f5e' : 'rgba(220, 232, 240, 0.45)';
      for (const [ex, ey] of eyes) {
        const r = uvMode ? 4 : 1.7;
        ctx.beginPath();
        ctx.arc(ex, ey * heightMul, r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  private drawUvOverlay(ctx: CanvasRenderingContext2D, snap: EngineSnapshot, w: number, h: number): void {
    const ax = this.aim.x;
    const ay = this.aim.y;
    const radius = Math.min(w, h) * 0.28;

    // Slight dark tint outside the UV cone
    ctx.save();
    ctx.fillStyle = 'rgba(4, 10, 22, 0.34)';
    ctx.fillRect(0, 0, w, h);

    // UV circular beam
    ctx.globalCompositeOperation = 'screen';
    const uvGrad = ctx.createRadialGradient(ax, ay, 8, ax, ay, radius);
    uvGrad.addColorStop(0, 'rgba(56, 189, 248, 0.65)');
    uvGrad.addColorStop(0.55, 'rgba(37, 99, 235, 0.28)');
    uvGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = uvGrad;
    ctx.beginPath();
    ctx.arc(ax, ay, radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Clipped UV signature reveal inside the flashlight circle
    const enc = snap.encounter;
    if (enc && enc.kind === 'anomaly' && snap.doorOpen > 0.25) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(ax, ay, radius * 0.78, 0, Math.PI * 2);
      ctx.clip();

      const scale = 0.42 + Math.min(1, snap.approachProgress) * 0.74;
      const baseY = h * (0.58 + Math.min(1, snap.approachProgress) * 0.26);
      ctx.translate(w * 0.5, baseY);
      ctx.scale(scale, scale);

      if (enc.anomalyId === 'rigid_glider') {
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(-28, 4);
        ctx.lineTo(28, 4);
        ctx.stroke();
      } else {
        this.drawFigureSilhouette(
          ctx,
          enc,
          enc.anomalyId === 'hasshaku',
          enc.anomalyId === 'inverted_crawler',
          enc.anomalyId === 'ambush_breach',
          true,
          false,
          false
        );
      }
      ctx.restore();
    }

    // Crisp UV aiming reticle at the offset aim coordinate
    ctx.save();
    ctx.strokeStyle = 'rgba(125, 211, 252, 0.85)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(ax, ay, 14, 0, Math.PI * 2);
    ctx.stroke();

    // Faint touch-anchor dot showing where finger actually rests below the -45px offset
    if (this.aim.active && this.aim.isTouchOffset) {
      ctx.strokeStyle = 'rgba(125, 211, 252, 0.35)';
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(this.aim.rawX, this.aim.rawY);
      ctx.lineTo(ax, ay + 14);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = 'rgba(186, 230, 253, 0.5)';
      ctx.beginPath();
      ctx.arc(this.aim.rawX, this.aim.rawY, 4, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  private drawCctvOverlay(ctx: CanvasRenderingContext2D, _snap: EngineSnapshot, w: number, h: number): void {
    ctx.save();
    ctx.fillStyle = 'rgba(16, 48, 28, 0.24)';
    ctx.fillRect(0, 0, w, h);

    // Lightweight scanlines (drawn at 4px stride to keep 60 FPS)
    ctx.fillStyle = 'rgba(0, 0, 0, 0.16)';
    for (let y = 0; y < h; y += 4) {
      ctx.fillRect(0, y, w, 1);
    }

    // Blinking REC dot
    if (Math.sin(this.animTime * 6) > 0) {
      ctx.fillStyle = '#ef4444';
      ctx.beginPath();
      ctx.arc(20, 48, 5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#bbf7d0';
    ctx.font = '700 11px "JetBrains Mono", monospace';
    ctx.fillText('REC • CAB-CAM 01', 31, 52);
    ctx.restore();
  }

  private drawDoors(ctx: CanvasRenderingContext2D, snap: EngineSnapshot, w: number, h: number): void {
    const open = snap.doorOpen;
    const leafW = this.doorLeafCache.width;
    const shift = open * (leafW * 0.94);

    // Left door leaf
    ctx.drawImage(this.doorLeafCache, -shift, 0);

    // Right door leaf (mirrored cached surface)
    ctx.save();
    ctx.translate(w + shift, 0);
    ctx.scale(-1, 1);
    ctx.drawImage(this.doorLeafCache, 0, 0);
    ctx.restore();

    // Persistent impact cracks on wired glass (up to 4)
    if (snap.doorCracks > 0 && open < 0.72) {
      ctx.save();
      ctx.strokeStyle = 'rgba(226, 232, 240, 0.78)';
      ctx.lineWidth = 1.6;
      const cxBase = leafW * 0.5 - shift;
      for (let i = 0; i < snap.doorCracks; i++) {
        const cx = cxBase + (i % 2 === 0 ? -6 : 12);
        const cy = h * (0.28 + i * 0.055);
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(cx - 14, cy - 10);
        ctx.moveTo(cx, cy);
        ctx.lineTo(cx + 16, cy - 6);
        ctx.moveTo(cx, cy);
        ctx.lineTo(cx + 8, cy + 16);
        ctx.stroke();
      }
      ctx.restore();
    }

    // Outer metallic frame
    ctx.strokeStyle = '#363f4c';
    ctx.lineWidth = 8;
    ctx.strokeRect(0, 0, w, h);
  }

  private drawJumpscare(ctx: CanvasRenderingContext2D, snap: EngineSnapshot, w: number, h: number): void {
    const t = snap.jumpscareProgress;
    const flash = Math.sin(this.animTime * 55) > 0;
    ctx.fillStyle = flash ? 'rgba(130, 8, 12, 0.82)' : 'rgba(5, 5, 8, 0.92)';
    ctx.fillRect(0, 0, w, h);

    const sc = 1.6 + t * 1.4;
    ctx.save();
    ctx.translate(w * 0.5 + (Math.random() - 0.5) * 26, h * 0.48 + (Math.random() - 0.5) * 22);
    ctx.scale(sc, sc);
    ctx.fillStyle = '#09090b';
    ctx.beginPath();
    ctx.ellipse(0, 0, 56, 74, 0, 0, Math.PI * 2);
    ctx.fill();

    // Terrifying wide hollow eyes & mouth
    ctx.fillStyle = '#fef2f2';
    ctx.beginPath();
    ctx.ellipse(-20, -18, 11, 16, -0.1, 0, Math.PI * 2);
    ctx.ellipse(20, -18, 11, 16, 0.1, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#dc2626';
    ctx.beginPath();
    ctx.arc(-20, -16, 3.5, 0, Math.PI * 2);
    ctx.arc(20, -16, 3.5, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#140406';
    ctx.beginPath();
    ctx.ellipse(0, 26, 22, 34, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  private renderPulseMeter(snap: EngineSnapshot): void {
    const pRect = this.pulseCanvas.getBoundingClientRect();
    const w = pRect.width;
    const h = pRect.height;
    if (w <= 0 || h <= 0) return;

    const val = snap.stepPulseLevel > 0.05 ? snap.stepPulseLevel : 0.08 + Math.random() * 0.06;
    this.pulseHistory.push({ val, anomaly: snap.ghostPulseActive });
    if (this.pulseHistory.length > 52) {
      this.pulseHistory.shift();
    }

    const pCtx = this.pulseCtx;
    pCtx.clearRect(0, 0, w, h);

    // Baseline
    pCtx.strokeStyle = 'rgba(184, 212, 207, 0.18)';
    pCtx.lineWidth = 1;
    pCtx.beginPath();
    pCtx.moveTo(0, h * 0.5);
    pCtx.lineTo(w, h * 0.5);
    pCtx.stroke();

    const stepX = w / 51;
    for (let i = 1; i < this.pulseHistory.length; i++) {
      const prev = this.pulseHistory[i - 1];
      const curr = this.pulseHistory[i];
      pCtx.strokeStyle = curr.anomaly ? '#ef4444' : '#4ade80';
      pCtx.lineWidth = curr.anomaly ? 2.2 : 1.6;
      pCtx.beginPath();
      const y1 = h * 0.5 - prev.val * (h * 0.42) * (i % 2 === 0 ? 1 : -1);
      const y2 = h * 0.5 - curr.val * (h * 0.42) * (i % 2 === 0 ? -1 : 1);
      pCtx.moveTo((i - 1) * stepX, y1);
      pCtx.lineTo(i * stepX, y2);
      pCtx.stroke();
    }
  }
}
