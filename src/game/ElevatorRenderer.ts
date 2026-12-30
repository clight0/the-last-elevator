import type { EngineSnapshot } from './GameEngine';
import type { AimPoint } from '../input/PointerController';

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * Gritty retro-realistic (PS1-style) 60 FPS Canvas 2D renderer inspired by the classic
 * concrete elevator hallway view:
 * - Peeling plaster cabin walls & rusted brushed-steel door frame
 * - Right-side in-world control panel with amber 7-segment LED, round buttons & >|< close button
 * - Deep damp concrete hallway with ceiling pipes, flickering fluorescent light & wet reflective floor
 * - Caps devicePixelRatio at 2, pre-bakes static layers & grain tile, zero per-frame blur filters
 */
export class ElevatorRenderer {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly pulseCanvas: HTMLCanvasElement;
  private readonly pulseCtx: CanvasRenderingContext2D;

  private width = 360;
  private height = 460;
  private dpr = 1;

  private doorway: Rect = { x: 80, y: 0, w: 200, h: 460 };
  private panelRect: Rect = { x: 286, y: 90, w: 46, h: 220 };
  private panelCloseBtn: Rect = { x: 294, y: 260, w: 30, h: 28 };

  private hallwayCache: HTMLCanvasElement;
  private cabinFrameCache: HTMLCanvasElement;
  private doorLeafCache: HTMLCanvasElement;
  private grainPattern: CanvasPattern | null = null;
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

    this.hallwayCache = document.createElement('canvas');
    this.cabinFrameCache = document.createElement('canvas');
    this.doorLeafCache = document.createElement('canvas');

    this.bakeGrainPattern();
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

  /** Allows tapping directly on the in-world right-side elevator panel >|< button */
  public isPanelCloseHit(clientX: number, clientY: number): boolean {
    const rect = this.canvas.getBoundingClientRect();
    const x = clientX - rect.left;
    const y = clientY - rect.top;
    const b = this.panelCloseBtn;
    return x >= b.x - 10 && x <= b.x + b.w + 10 && y >= b.y - 10 && y <= b.y + b.h + 10;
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

    // Geometry matching the gritty reference framing:
    // Peeling cabin walls on outer left/right, wide brushed steel frame, tall center doorway, right-side button panel
    const doorW = Math.round(this.width * 0.49);
    const doorX = Math.round((this.width - doorW) * 0.44);
    const doorY = 0;
    const doorH = this.height;
    this.doorway = { x: doorX, y: doorY, w: doorW, h: doorH };

    const panelW = Math.max(46, Math.round(this.width * 0.145));
    const panelH = Math.min(Math.round(this.height * 0.56), 290);
    const panelX = Math.min(this.width - panelW - Math.round(this.width * 0.085), doorX + doorW + Math.round(this.width * 0.032));
    const panelY = Math.round(this.height * 0.19);
    this.panelRect = { x: panelX, y: panelY, w: panelW, h: panelH };

    this.panelCloseBtn = {
      x: panelX + Math.round(panelW * 0.18),
      y: panelY + Math.round(panelH * 0.78),
      w: Math.round(panelW * 0.64),
      h: Math.round(panelH * 0.15)
    };

    this.bakeHallwayCache();
    this.bakeCabinFrameCache();
    this.bakeDoorLeafCache();
  }

  private bakeGrainPattern(): void {
    const tile = document.createElement('canvas');
    tile.width = 96;
    tile.height = 96;
    const c = tile.getContext('2d');
    if (!c) return;
    const img = c.createImageData(96, 96);
    const data = img.data;
    for (let i = 0; i < data.length; i += 4) {
      const v = Math.floor(Math.random() * 255);
      data[i] = v;
      data[i + 1] = v;
      data[i + 2] = v;
      data[i + 3] = 16; // subtle retro dithering/grain
    }
    c.putImageData(img, 0, 0);
    this.grainPattern = this.ctx.createPattern(tile, 'repeat');
  }

  private bakeHallwayCache(): void {
    const d = this.doorway;
    this.hallwayCache.width = Math.max(1, d.w);
    this.hallwayCache.height = Math.max(1, d.h);
    const c = this.hallwayCache.getContext('2d');
    if (!c) return;

    const w = d.w;
    const h = d.h;
    const innerW = w * 0.24;
    const innerH = h * 0.26;
    const innerX = (w - innerW) * 0.46;
    const innerY = h * 0.34;

    // Deep pitch void
    c.fillStyle = '#070808';
    c.fillRect(0, 0, w, h);

    // Ceiling concrete perspective
    const ceilGrad = c.createLinearGradient(0, 0, 0, innerY);
    ceilGrad.addColorStop(0, '#2a2b29');
    ceilGrad.addColorStop(0.6, '#141514');
    ceilGrad.addColorStop(1, '#080909');
    c.fillStyle = ceilGrad;
    c.beginPath();
    c.moveTo(0, 0);
    c.lineTo(w, 0);
    c.lineTo(innerX + innerW, innerY);
    c.lineTo(innerX, innerY);
    c.closePath();
    c.fill();

    // Left damp concrete wall
    const leftGrad = c.createLinearGradient(0, 0, innerX, 0);
    leftGrad.addColorStop(0, '#3a3934');
    leftGrad.addColorStop(0.55, '#1d1d1a');
    leftGrad.addColorStop(1, '#090909');
    c.fillStyle = leftGrad;
    c.beginPath();
    c.moveTo(0, 0);
    c.lineTo(innerX, innerY);
    c.lineTo(innerX, innerY + innerH);
    c.lineTo(0, h);
    c.closePath();
    c.fill();

    // Right damp concrete wall
    const rightGrad = c.createLinearGradient(w, 0, innerX + innerW, 0);
    rightGrad.addColorStop(0, '#2e2e2a');
    rightGrad.addColorStop(0.55, '#181816');
    rightGrad.addColorStop(1, '#080808');
    c.fillStyle = rightGrad;
    c.beginPath();
    c.moveTo(w, 0);
    c.lineTo(innerX + innerW, innerY);
    c.lineTo(innerX + innerW, innerY + innerH);
    c.lineTo(w, h);
    c.closePath();
    c.fill();

    // Industrial hallway wall grime & damp vertical bands
    c.fillStyle = 'rgba(0, 0, 0, 0.28)';
    for (let i = 0; i < 6; i++) {
      const t = (i + 0.3) / 6;
      const lx = innerX * t;
      c.fillRect(lx, h * 0.14 + t * innerY * 0.6, 5, h * 0.65 * (1 - t * 0.45));
      const rx = w - (w - (innerX + innerW)) * t;
      c.fillRect(rx - 4, h * 0.16 + t * innerY * 0.6, 4, h * 0.62 * (1 - t * 0.45));
    }

    // Overhead industrial pipes running along the left ceiling edge
    c.strokeStyle = '#3c3e3a';
    c.lineWidth = 5;
    c.beginPath();
    c.moveTo(0, h * 0.13);
    c.lineTo(innerX + 2, innerY + 12);
    c.moveTo(0, h * 0.18);
    c.lineTo(innerX + 2, innerY + 22);
    c.stroke();

    c.strokeStyle = '#1f201d';
    c.lineWidth = 2;
    c.beginPath();
    c.moveTo(0, h * 0.145);
    c.lineTo(innerX + 2, innerY + 15);
    c.stroke();

    // Vertical structural ribs inside ceiling
    c.strokeStyle = 'rgba(10, 10, 10, 0.55)';
    c.lineWidth = 3;
    for (let i = 1; i <= 5; i++) {
      const t = i / 6;
      const y = innerY * t;
      const lx = innerX * t;
      const rx = w - (w - (innerX + innerW)) * t;
      c.beginPath();
      c.moveTo(lx, y);
      c.lineTo(rx, y);
      c.stroke();
    }

    // Baseboard trim lines (reference guide for Rigid Glider)
    c.strokeStyle = 'rgba(130, 122, 104, 0.28)';
    c.lineWidth = 2;
    c.beginPath();
    c.moveTo(0, h * 0.57);
    c.lineTo(innerX, innerY + innerH * 0.62);
    c.moveTo(w, h * 0.57);
    c.lineTo(innerX + innerW, innerY + innerH * 0.62);
    c.stroke();

    // Wet grimy concrete floor
    const floorGrad = c.createLinearGradient(0, innerY + innerH, 0, h);
    floorGrad.addColorStop(0, '#090a09');
    floorGrad.addColorStop(0.35, '#1b1b17');
    floorGrad.addColorStop(0.7, '#2d2b24');
    floorGrad.addColorStop(1, '#1d1c18');
    c.fillStyle = floorGrad;
    c.beginPath();
    c.moveTo(innerX, innerY + innerH);
    c.lineTo(innerX + innerW, innerY + innerH);
    c.lineTo(w, h);
    c.lineTo(0, h);
    c.closePath();
    c.fill();

    // Wet floor mottled puddles & specular reflection sheen from ceiling tube
    const puddle = c.createRadialGradient(w * 0.52, h * 0.78, 6, w * 0.52, h * 0.78, w * 0.55);
    puddle.addColorStop(0, 'rgba(195, 200, 185, 0.24)');
    puddle.addColorStop(0.45, 'rgba(110, 106, 92, 0.14)');
    puddle.addColorStop(1, 'rgba(0, 0, 0, 0)');
    c.fillStyle = puddle;
    c.fillRect(0, innerY + innerH, w, h - (innerY + innerH));

    // Irregular wet dirt blotches on floor (deterministic pseudo-random)
    for (let i = 0; i < 42; i++) {
      const fx = ((i * 53) % 100) / 100;
      const fy = 0.62 + ((i * 37) % 38) / 100;
      const rw = 8 + (i % 7) * 5;
      const rh = 3 + (i % 4) * 2;
      c.fillStyle = i % 3 === 0 ? 'rgba(18, 16, 12, 0.36)' : 'rgba(95, 90, 74, 0.15)';
      c.beginPath();
      c.ellipse(w * fx, h * fy, rw, rh, 0, 0, Math.PI * 2);
      c.fill();
    }

    // Distant warm tiny bulb at the very end of the hallway
    const farBulb = c.createRadialGradient(innerX + innerW * 0.5, innerY + innerH * 0.36, 1, innerX + innerW * 0.5, innerY + innerH * 0.36, 16);
    farBulb.addColorStop(0, 'rgba(255, 210, 120, 0.85)');
    farBulb.addColorStop(0.3, 'rgba(200, 140, 50, 0.25)');
    farBulb.addColorStop(1, 'rgba(0, 0, 0, 0)');
    c.fillStyle = farBulb;
    c.fillRect(innerX, innerY, innerW, innerH);
  }

  private bakeCabinFrameCache(): void {
    this.cabinFrameCache.width = this.width;
    this.cabinFrameCache.height = this.height;
    const c = this.cabinFrameCache.getContext('2d');
    if (!c) return;

    const w = this.width;
    const h = this.height;
    const d = this.doorway;
    const p = this.panelRect;

    // Clear transparent so hallway renders through doorway cutout
    c.clearRect(0, 0, w, h);

    // 1. Peeling plaster / weathered concrete outer left & right cabin walls
    const drawPeelingWall = (x0: number, wallW: number, side: 'left' | 'right') => {
      const grad = c.createLinearGradient(x0, 0, x0 + wallW, 0);
      if (side === 'left') {
        grad.addColorStop(0, '#5a5b57');
        grad.addColorStop(0.7, '#3f403d');
        grad.addColorStop(1, '#262726');
      } else {
        grad.addColorStop(0, '#262726');
        grad.addColorStop(0.3, '#444542');
        grad.addColorStop(1, '#585955');
      }
      c.fillStyle = grad;
      c.fillRect(x0, 0, wallW, h);

      // Irregular peeling plaster patches revealing rusted brown/grey concrete underneath
      for (let i = 0; i < 28; i++) {
        const px = x0 + ((i * 29 + (side === 'left' ? 7 : 19)) % Math.max(12, Math.floor(wallW)));
        const py = ((i * 61) % Math.max(20, h));
        const pw = 8 + (i % 6) * 4;
        const ph = 12 + (i % 5) * 6;
        c.fillStyle = i % 3 === 0 ? 'rgba(92, 54, 32, 0.55)' : 'rgba(32, 30, 28, 0.48)';
        c.beginPath();
        c.moveTo(px, py);
        c.lineTo(px + pw * 0.8, py + 4);
        c.lineTo(px + pw, py + ph * 0.7);
        c.lineTo(px + pw * 0.3, py + ph);
        c.lineTo(px - 3, py + ph * 0.5);
        c.closePath();
        c.fill();
      }
    };

    const leftWallW = Math.round(w * 0.085);
    const rightWallX = Math.round(w * 0.905);
    drawPeelingWall(0, leftWallW, 'left');
    drawPeelingWall(rightWallX, w - rightWallX, 'right');

    // 2. Heavy dark brushed-steel elevator doorframe (left jamb & right jamb around doorway)
    const leftJambW = Math.max(12, d.x - leftWallW);
    const ljGrad = c.createLinearGradient(leftWallW, 0, d.x, 0);
    ljGrad.addColorStop(0, '#1e2124');
    ljGrad.addColorStop(0.28, '#5a6063');
    ljGrad.addColorStop(0.55, '#2b2e30');
    ljGrad.addColorStop(0.84, '#6d7375');
    ljGrad.addColorStop(1, '#121416');
    c.fillStyle = ljGrad;
    c.fillRect(leftWallW, 0, leftJambW, h);

    // Subtle vertical metallic groove lines
    c.fillStyle = 'rgba(0,0,0,0.45)';
    c.fillRect(leftWallW + Math.round(leftJambW * 0.42), 0, 2, h);
    c.fillRect(leftWallW + Math.round(leftJambW * 0.72), 0, 2, h);

    // Right jamb framing doorway and mounting the control panel
    const rightJambW = Math.max(12, rightWallX - (d.x + d.w));
    const rjGrad = c.createLinearGradient(d.x + d.w, 0, rightWallX, 0);
    rjGrad.addColorStop(0, '#101214');
    rjGrad.addColorStop(0.18, '#666c6f');
    rjGrad.addColorStop(0.35, '#2c3032');
    rjGrad.addColorStop(0.88, '#1b1f22');
    rjGrad.addColorStop(1, '#111315');
    c.fillStyle = rjGrad;
    c.fillRect(d.x + d.w, 0, rightJambW, h);

    // Rust corrosion patches along bottom and seams of steel frame
    const drawRust = (rx: number, ry: number, rw: number, rh: number) => {
      const rGrad = c.createRadialGradient(rx + rw * 0.5, ry + rh * 0.5, 2, rx + rw * 0.5, ry + rh * 0.5, Math.max(rw, rh) * 0.7);
      rGrad.addColorStop(0, 'rgba(138, 68, 28, 0.72)');
      rGrad.addColorStop(0.6, 'rgba(84, 42, 20, 0.45)');
      rGrad.addColorStop(1, 'rgba(0,0,0,0)');
      c.fillStyle = rGrad;
      c.fillRect(rx, ry, rw, rh);
    };
    drawRust(leftWallW - 4, h * 0.2, 28, 70);
    drawRust(leftWallW, h * 0.72, leftJambW + 6, 95);
    drawRust(d.x + d.w - 4, h * 0.16, 26, 56);
    drawRust(d.x + d.w, h * 0.68, rightJambW, 110);

    // Top steel lintel bar
    c.fillStyle = '#1b1e21';
    c.fillRect(leftWallW, 0, rightWallX - leftWallW, 14);
    c.fillStyle = 'rgba(160, 170, 175, 0.22)';
    c.fillRect(leftWallW, 12, rightWallX - leftWallW, 2);

    // Right-side weathered control panel housing
    c.fillStyle = '#181c1f';
    c.fillRect(p.x, p.y, p.w, p.h);
    c.strokeStyle = '#3f464b';
    c.lineWidth = 2;
    c.strokeRect(p.x, p.y, p.w, p.h);

    // Panel screws/rivets
    c.fillStyle = '#6b7278';
    const rivets = [
      [p.x + 6, p.y + 6], [p.x + p.w - 6, p.y + 6],
      [p.x + 6, p.y + p.h - 6], [p.x + p.w - 6, p.y + p.h - 6]
    ];
    for (const [rx, ry] of rivets) {
      c.beginPath();
      c.arc(rx, ry, 2, 0, Math.PI * 2);
      c.fill();
    }

    // Recessed LED housing box
    const ledX = p.x + 7;
    const ledY = p.y + 14;
    const ledW = p.w - 14;
    const ledH = Math.round(p.h * 0.18);
    c.fillStyle = '#090a0b';
    c.fillRect(ledX, ledY, ledW, ledH);
    c.strokeStyle = '#363b40';
    c.lineWidth = 1.5;
    c.strokeRect(ledX, ledY, ledW, ledH);
  }

  private bakeDoorLeafCache(): void {
    const leafW = Math.ceil(this.doorway.w * 0.5) + 2;
    this.doorLeafCache.width = Math.max(1, leafW);
    this.doorLeafCache.height = Math.max(1, this.doorway.h);
    const c = this.doorLeafCache.getContext('2d');
    if (!c) return;

    const grad = c.createLinearGradient(0, 0, leafW, 0);
    grad.addColorStop(0, '#2a2e30');
    grad.addColorStop(0.5, '#3c4245');
    grad.addColorStop(0.88, '#282c2f');
    grad.addColorStop(1, '#141719');
    c.fillStyle = grad;
    c.fillRect(0, 0, leafW, this.doorway.h);

    // Subtle vertical brushed streaks
    c.fillStyle = 'rgba(255,255,255,0.035)';
    for (let x = 0; x < leafW; x += 3) {
      if ((x * 7) % 11 < 4) c.fillRect(x, 0, 1, this.doorway.h);
    }

    // Rust patch near lower door seam
    const rGrad = c.createRadialGradient(leafW * 0.6, this.doorway.h * 0.78, 4, leafW * 0.6, this.doorway.h * 0.78, leafW * 0.6);
    rGrad.addColorStop(0, 'rgba(120, 62, 26, 0.35)');
    rGrad.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = rGrad;
    c.fillRect(0, this.doorway.h * 0.5, leafW, this.doorway.h * 0.5);

    // Tall narrow brushed seam highlight
    c.fillStyle = 'rgba(195, 200, 196, 0.25)';
    c.fillRect(leafW - 4, 0, 2, this.doorway.h);
    c.fillStyle = '#0c0d0e';
    c.fillRect(leafW - 2, 0, 2, this.doorway.h);
  }

  public render(snap: EngineSnapshot, dtSeconds: number): void {
    this.animTime += dtSeconds;
    const ctx = this.ctx;
    const w = this.width;
    const h = this.height;
    const d = this.doorway;

    ctx.save();

    // Descent rumble or impact shake
    let shakeX = 0;
    let shakeY = 0;
    if (snap.shakeIntensity > 0.2) {
      shakeX = (Math.random() * 2 - 1) * snap.shakeIntensity;
      shakeY = (Math.random() * 2 - 1) * snap.shakeIntensity;
    } else if (snap.phase === 'descending') {
      shakeY = Math.sin(this.animTime * 42) * 1.3;
    }
    ctx.translate(shakeX, shakeY);

    // Fill outer background
    ctx.fillStyle = '#070808';
    ctx.fillRect(0, 0, w, h);

    // 1. Clipped central doorway viewport: hallway + visitor + UV + CCTV + sliding doors
    ctx.save();
    ctx.beginPath();
    ctx.rect(d.x, d.y, d.w, d.h);
    ctx.clip();

    ctx.drawImage(this.hallwayCache, d.x, d.y, d.w, d.h);

    // Flickering cold fluorescent tube on hallway ceiling
    const flicker = Math.sin(this.animTime * 19) * Math.sin(this.animTime * 7) > 0.86 ? 0.35 : 0.92;
    const tubeW = d.w * 0.28;
    const tubeX = d.x + d.w * 0.34;
    const tubeY = d.y + d.h * 0.08;
    ctx.fillStyle = `rgba(226, 238, 232, ${flicker})`;
    ctx.fillRect(tubeX, tubeY, tubeW, 6);

    // Soft light glow beneath ceiling tube
    const lightCone = ctx.createRadialGradient(tubeX + tubeW * 0.5, tubeY + 8, 6, d.x + d.w * 0.5, d.y + d.h * 0.32, d.w * 0.65);
    lightCone.addColorStop(0, `rgba(210, 224, 214, ${0.24 * flicker})`);
    lightCone.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = lightCone;
    ctx.fillRect(d.x, d.y, d.w, d.h * 0.62);

    // Crimson blackout anomaly tint inside hallway
    const isBlackout = snap.encounter?.anomalyId === 'crimson_blackout' && snap.doorOpen > 0.1;
    if (isBlackout) {
      ctx.fillStyle = `rgba(110, 8, 12, ${0.64 + Math.sin(this.animTime * 9) * 0.08})`;
      ctx.fillRect(d.x, d.y, d.w, d.h);
    }

    // False Floor painted number on hallway left wall
    if (snap.encounter) {
      const signMismatch = snap.encounter.anomalyId === 'false_floor';
      ctx.save();
      ctx.translate(d.x + d.w * 0.16, d.y + d.h * 0.39);
      ctx.rotate(0.14);
      ctx.fillStyle = 'rgba(12, 14, 15, 0.85)';
      ctx.fillRect(-18, -11, 36, 22);
      ctx.strokeStyle = signMismatch ? 'rgba(220, 38, 38, 0.55)' : 'rgba(170, 160, 130, 0.42)';
      ctx.lineWidth = 1.2;
      ctx.strokeRect(-18, -11, 36, 22);
      ctx.fillStyle = '#cfcfc6';
      ctx.font = '700 10px ui-monospace, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(snap.encounter.wallSignText, 0, 0);
      ctx.restore();
    }

    // Approaching visitor / anomaly figure & wet concrete reflection
    if (snap.encounter && snap.doorOpen > 0.05 && !snap.humanBoardedThisFloor) {
      this.drawVisitorAndReflection(ctx, snap, d, isBlackout);
    } else if (snap.encounter && snap.encounter.isPursuit && snap.humanBoardedThisFloor && snap.phase === 'pursuit_window') {
      // Draw only the trailing pursuer rushing right into the cab!
      this.drawPursuerRush(ctx, snap, d);
    }

    // UV flashlight cone overlay
    if (snap.uvOn) {
      this.drawUvOverlay(ctx, snap, d);
    }

    // CCTV night-vision overlay
    if (snap.cctvOn) {
      this.drawCctvOverlay(ctx, d);
    }

    // Sliding steel elevator doors
    this.drawDoors(ctx, snap, d);

    // Subtle descent movement light in the crack
    if (snap.phase === 'descending') {
      const bandY = (this.animTime * 290) % d.h;
      ctx.fillStyle = 'rgba(220, 175, 80, 0.22)';
      ctx.fillRect(d.x + d.w * 0.48, bandY, d.w * 0.04, 42);
    }

    ctx.restore(); // end doorway clip

    // 2. Peeling plaster walls, rusted brushed-steel doorway frame & control panel plate
    ctx.drawImage(this.cabinFrameCache, 0, 0, w, h);

    // 3. Dynamic elements on the right-side in-world elevator panel (amber LED, glowing buttons, >|< close button)
    this.drawControlPanel(ctx, snap);

    // 4. Bottom-left retro rescued counter overlay matching reference ("🧍 1 / 15")
    if (snap.phase !== 'menu') {
      this.drawCornerCounter(ctx, snap, h);
    }

    // 5. Jumpscare sequence
    if (snap.phase === 'jumpscare') {
      this.drawJumpscare(ctx, snap, w, h);
    }

    // 6. Retro film grain tile (pre-baked, very cheap)
    if (this.grainPattern) {
      ctx.fillStyle = this.grainPattern;
      ctx.fillRect(0, 0, w, h);
    }

    // 7. Crisp industrial edge vignette
    const vig = ctx.createRadialGradient(w * 0.48, h * 0.48, w * 0.22, w * 0.5, h * 0.5, Math.max(w, h) * 0.72);
    vig.addColorStop(0, 'rgba(0,0,0,0)');
    vig.addColorStop(1, 'rgba(0,0,0,0.52)');
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, w, h);

    ctx.restore();

    this.renderPulseMeter(snap);
  }

  private drawControlPanel(ctx: CanvasRenderingContext2D, snap: EngineSnapshot): void {
    const p = this.panelRect;
    const ledX = p.x + 7;
    const ledY = p.y + 14;
    const ledW = p.w - 14;
    const ledH = Math.round(p.h * 0.18);

    // Warm amber 7-segment style LED floor number (matches reference "42")
    ctx.save();
    ctx.fillStyle = snap.phase === 'pursuit_window' || snap.phase === 'jumpscare' ? '#ef4444' : '#e6b25e';
    ctx.font = `700 ${Math.max(16, Math.round(ledH * 0.52))}px ui-monospace, monospace`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(snap.floorDisplay, ledX + ledW * 0.5, ledY + ledH * 0.52);
    ctx.restore();

    // 2x3 circular brushed elevator buttons
    const gridTop = ledY + ledH + Math.round(p.h * 0.08);
    const colOffsets = [0.31, 0.69];
    const rowGap = Math.round(p.h * 0.115);
    const btnR = Math.max(6, Math.round(p.w * 0.125));
    const litIdx = snap.phase === 'descending' ? 5 : 3; // glowing amber floor button like the screenshot

    for (let r = 0; r < 3; r++) {
      for (let col = 0; col < 2; col++) {
        const idx = r * 2 + col;
        const bx = p.x + p.w * colOffsets[col];
        const by = gridTop + r * rowGap;
        const isLit = idx === litIdx;

        // Outer metallic ring
        ctx.fillStyle = '#3b4044';
        ctx.beginPath();
        ctx.arc(bx, by, btnR + 2, 0, Math.PI * 2);
        ctx.fill();

        if (isLit) {
          // Warm glowing orange-amber button
          const g = ctx.createRadialGradient(bx, by, 1, bx, by, btnR + 5);
          g.addColorStop(0, '#ffd480');
          g.addColorStop(0.65, '#d97706');
          g.addColorStop(1, 'rgba(217, 119, 6, 0)');
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(bx, by, btnR + 5, 0, Math.PI * 2);
          ctx.fill();

          ctx.fillStyle = '#f59e0b';
          ctx.beginPath();
          ctx.arc(bx, by, btnR, 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.fillStyle = '#25292c';
          ctx.beginPath();
          ctx.arc(bx, by, btnR, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

    // Tactile rectangular Close Door (>|<) button at bottom of panel
    const b = this.panelCloseBtn;
    const isUrgent = snap.phase === 'pursuit_window' || Boolean(snap.encounter?.isAmbush && snap.phase === 'inspecting');
    const blink = Math.sin(this.animTime * 16) > 0;

    ctx.fillStyle = isUrgent && blink ? '#991b1b' : snap.canCloseDoor ? '#4d5154' : '#26292c';
    ctx.fillRect(b.x, b.y, b.w, b.h);
    ctx.strokeStyle = isUrgent ? '#fca5a5' : snap.canCloseDoor ? '#9ca3af' : '#374151';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(b.x, b.y, b.w, b.h);

    ctx.fillStyle = isUrgent ? '#fff' : '#d6d3d1';
    ctx.font = `700 ${Math.max(10, Math.round(b.h * 0.42))}px ui-monospace, monospace`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('>|<', b.x + b.w * 0.5, b.y + b.h * 0.52);
  }

  private drawCornerCounter(ctx: CanvasRenderingContext2D, snap: EngineSnapshot, h: number): void {
    const x = 14;
    const y = h - 22;
    ctx.save();
    ctx.fillStyle = 'rgba(0, 0, 0, 0.55)';
    ctx.fillRect(x - 6, y - 16, 78, 22);

    // Tiny white standing person glyph matching the screenshot
    ctx.fillStyle = '#f3f4f6';
    ctx.beginPath();
    ctx.arc(x + 6, y - 10, 3, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillRect(x + 3, y - 6, 6, 6);
    ctx.fillRect(x + 3, y, 2.2, 4);
    ctx.fillRect(x + 6.8, y, 2.2, 4);

    ctx.font = '700 13px ui-monospace, monospace';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    const label = snap.mode === 'classic' ? `${snap.rescuedCount} / 15` : `${snap.rescuedCount}`;
    ctx.fillText(label, x + 16, y - 4);
    ctx.restore();
  }

  private drawVisitorAndReflection(
    ctx: CanvasRenderingContext2D,
    snap: EngineSnapshot,
    d: Rect,
    isBlackout: boolean
  ): void {
    const enc = snap.encounter;
    if (!enc) return;

    const p = Math.min(1, snap.approachProgress);
    const scale = 0.36 + p * 0.96;
    const isGlider = enc.anomalyId === 'rigid_glider';
    const isTall = enc.anomalyId === 'hasshaku';
    const isCrawler = enc.anomalyId === 'inverted_crawler';
    const isAmbush = enc.anomalyId === 'ambush_breach';
    const bob = isGlider || isBlackout ? 0 : Math.abs(Math.sin(p * Math.PI * 5.5)) * 7 * scale;

    let baseX = d.x + d.w * 0.52;
    if (isAmbush) {
      baseX = d.x + d.w * (0.82 - p * 0.3);
    } else if (enc.kind === 'hidden_survivor') {
      baseX = d.x + d.w * (0.24 + p * 0.26);
    }
    const baseY = d.y + d.h * (0.56 + p * 0.33) - (isGlider ? 12 * scale : 0);

    // Crimson blackout glowing eyes
    if (isBlackout) {
      ctx.fillStyle = '#fef2f2';
      const eyePairs = [[0.38, 0.44], [0.62, 0.42], [0.28, 0.54], [0.7, 0.51], [0.5, 0.37]];
      for (const [ex, ey] of eyePairs) {
        if (Math.sin(this.animTime * 4 + ex * 10) <= -0.82) continue;
        ctx.fillRect(d.x + d.w * ex - 5, d.y + d.h * ey, 4, 2.5);
        ctx.fillRect(d.x + d.w * ex + 2, d.y + d.h * ey, 4, 2.5);
      }
      return;
    }

    // Soft contact shadow on wet concrete
    ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
    ctx.beginPath();
    ctx.ellipse(baseX, baseY + 2, 22 * scale, 5 * scale, 0, 0, Math.PI * 2);
    ctx.fill();

    // Wet floor reflection (missing or creepy red grin for mirror_face)
    const hideReflection = enc.anomalyId === 'mirror_face';
    if (!hideReflection) {
      ctx.save();
      ctx.translate(baseX, baseY + 3);
      ctx.scale(scale, -scale * 0.52);
      ctx.globalAlpha = 0.22;
      this.drawFigureSilhouette(ctx, enc, isTall, isCrawler, isAmbush, false, false);
      ctx.restore();
    } else {
      ctx.save();
      ctx.translate(baseX, baseY + 22 * scale);
      ctx.globalAlpha = 0.52;
      ctx.strokeStyle = '#ef4444';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(0, -5, 11 * scale, 0.15 * Math.PI, 0.85 * Math.PI);
      ctx.stroke();
      ctx.fillStyle = '#fecaca';
      ctx.fillRect(-6 * scale, -12 * scale, 2.5 * scale, 2.5 * scale);
      ctx.fillRect(3.5 * scale, -12 * scale, 2.5 * scale, 2.5 * scale);
      ctx.restore();
    }

    // Trailing Pursuer silhouette behind panicked runner
    if (enc.isPursuit) {
      ctx.save();
      ctx.translate(baseX + Math.sin(this.animTime * 10) * 6, baseY - 26 * scale);
      ctx.scale(scale * 0.82, scale * 0.94);
      this.drawDarkEntity(ctx);
      ctx.restore();
    }

    // Main approaching character
    ctx.save();
    ctx.translate(baseX, baseY - bob);
    ctx.scale(scale, scale);
    this.drawFigureSilhouette(ctx, enc, isTall, isCrawler, isAmbush, false, snap.cctvOn);
    ctx.restore();
  }

  private drawPursuerRush(ctx: CanvasRenderingContext2D, snap: EngineSnapshot, d: Rect): void {
    const p = 1 - snap.pursuitTimerRatio;
    const scale = 0.65 + p * 0.85;
    ctx.save();
    ctx.translate(d.x + d.w * 0.5 + (Math.random() - 0.5) * 6, d.y + d.h * (0.64 + p * 0.28));
    ctx.scale(scale, scale);
    this.drawDarkEntity(ctx);
    ctx.restore();
  }

  private drawDarkEntity(ctx: CanvasRenderingContext2D): void {
    ctx.fillStyle = '#090506';
    ctx.beginPath();
    ctx.ellipse(0, -112, 18, 22, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillRect(-22, -92, 44, 96);
    ctx.fillStyle = '#ef4444';
    ctx.fillRect(-7, -115, 4, 4);
    ctx.fillRect(4, -115, 4, 4);
    ctx.fillStyle = '#180507';
    ctx.beginPath();
    ctx.ellipse(0, -100, 6, 9, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  private drawFigureSilhouette(
    ctx: CanvasRenderingContext2D,
    enc: NonNullable<EngineSnapshot['encounter']>,
    isTall: boolean,
    isCrawler: boolean,
    isAmbush: boolean,
    uvMode: boolean,
    cctvMode: boolean
  ): void {
    const heightMul = isTall ? 1.44 : isAmbush ? 1.22 : 1.0;
    const walkSwing = enc.anomalyId === 'rigid_glider' ? 0 : Math.sin(this.animTime * 9) * 5;

    if (isCrawler) {
      ctx.fillStyle = uvMode ? '#38bdf8' : '#111214';
      ctx.beginPath();
      ctx.ellipse(0, -24, 30, 14, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = uvMode ? '#7dd3fc' : '#1e1f22';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(-22, -22); ctx.lineTo(-36, -48); ctx.lineTo(-40, 0);
      ctx.moveTo(22, -22); ctx.lineTo(36, -48); ctx.lineTo(40, 0);
      ctx.stroke();
      ctx.fillStyle = '#fecaca';
      ctx.fillRect(-8, -18, 3.5, 3.5);
      ctx.fillRect(5, -18, 3.5, 3.5);
      return;
    }

    // Shoes stepping on wet floor
    ctx.fillStyle = '#151515';
    ctx.fillRect(-13, -7 + walkSwing * 0.4, 9, 7);
    ctx.fillRect(4, -7 - walkSwing * 0.4, 9, 7);

    // Legs / pale calves
    ctx.fillStyle = uvMode ? '#334155' : '#6c635c';
    ctx.fillRect(-11, -34 * heightMul, 7, 29 * heightMul);
    ctx.fillRect(4, -34 * heightMul, 7, 29 * heightMul);

    // Lower coat / pleated skirt shading (evokes the creepy office woman in the reference screenshot)
    const coatBase = uvMode ? '#1e3a5f' : '#5e564e';
    const coatDark = uvMode ? '#122640' : '#3a342e';
    ctx.fillStyle = coatBase;
    ctx.beginPath();
    ctx.moveTo(-18, -74 * heightMul);
    ctx.lineTo(18, -74 * heightMul);
    ctx.lineTo(25, -28 * heightMul);
    ctx.lineTo(-25, -28 * heightMul);
    ctx.closePath();
    ctx.fill();

    // Vertical fabric folds
    ctx.fillStyle = coatDark;
    ctx.fillRect(-12, -74 * heightMul, 4, 46 * heightMul);
    ctx.fillRect(8, -74 * heightMul, 4, 46 * heightMul);

    // Arms swinging naturally
    ctx.fillStyle = coatBase;
    ctx.fillRect(-24, -108 * heightMul + walkSwing * 0.6, 8, 42 * heightMul);
    ctx.fillRect(16, -108 * heightMul - walkSwing * 0.6, 8, 42 * heightMul);

    // Upper jacket / blazer
    ctx.fillStyle = uvMode ? '#274469' : '#696058';
    ctx.beginPath();
    ctx.moveTo(-20, -116 * heightMul);
    ctx.lineTo(20, -116 * heightMul);
    ctx.lineTo(17, -70 * heightMul);
    ctx.lineTo(-17, -70 * heightMul);
    ctx.closePath();
    ctx.fill();

    // Collar & dark blouse
    ctx.fillStyle = '#2a2623';
    ctx.beginPath();
    ctx.moveTo(-8, -118 * heightMul);
    ctx.lineTo(8, -118 * heightMul);
    ctx.lineTo(0, -90 * heightMul);
    ctx.closePath();
    ctx.fill();

    // Hands
    ctx.fillStyle = '#9e8f82';
    ctx.fillRect(-23, -68 * heightMul + walkSwing * 0.6, 6, 8);
    ctx.fillRect(17, -68 * heightMul - walkSwing * 0.6, 6, 8);

    // Hair silhouette behind head (gritty bob/shoulder hair)
    ctx.fillStyle = '#1b1a19';
    ctx.beginPath();
    ctx.ellipse(0, -138 * heightMul, 17, 19, 0, 0, Math.PI * 2);
    ctx.fill();

    // Pale shaded face
    ctx.fillStyle = cctvMode && enc.anomalyId === 'mirror_face' ? '#1c0a0d' : '#a99e94';
    ctx.beginPath();
    ctx.ellipse(0, -136 * heightMul, 11.5, 14, 0, 0, Math.PI * 2);
    ctx.fill();

    // Bangs / dark shadow over eyes
    ctx.fillStyle = '#1f1d1b';
    ctx.beginPath();
    ctx.arc(0, -142 * heightMul, 12.5, Math.PI, 0);
    ctx.fill();

    // Eerie monster gaping mouth / dark eye sockets vs calm human eyes
    const isCreepyFace =
      enc.anomalyId === 'ambush_breach' ||
      enc.anomalyId === 'hasshaku' ||
      (cctvMode && enc.anomalyId === 'mirror_face') ||
      (uvMode && enc.kind === 'anomaly');

    if (isCreepyFace) {
      ctx.fillStyle = '#0c0808';
      ctx.beginPath();
      ctx.ellipse(-4.5, -139 * heightMul, 2.5, 3, 0, 0, Math.PI * 2);
      ctx.ellipse(4.5, -139 * heightMul, 2.5, 3, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#2a0909';
      ctx.beginPath();
      ctx.ellipse(0, -129 * heightMul, 5.2, 6.8, 0, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.fillStyle = '#1a1816';
      ctx.fillRect(-5, -140 * heightMul, 2.5, 2.5);
      ctx.fillRect(2.5, -140 * heightMul, 2.5, 2.5);
      ctx.fillRect(-2.5, -131 * heightMul, 5, 1.5);
    }

    // Tendril Mimic shoulder tendrils
    if (enc.anomalyId === 'tendril_mimic') {
      ctx.strokeStyle = uvMode ? '#38bdf8' : '#09090b';
      ctx.lineWidth = uvMode ? 3 : 2.2;
      const sway = Math.sin(this.animTime * 6) * 7;
      ctx.beginPath();
      ctx.moveTo(-18, -110 * heightMul);
      ctx.quadraticCurveTo(-40, -128 * heightMul + sway, -32, -152 * heightMul);
      ctx.moveTo(18, -110 * heightMul);
      ctx.quadraticCurveTo(40, -126 * heightMul - sway, 32, -150 * heightMul);
      ctx.stroke();
    }

    // Coat of Eyes
    if (enc.anomalyId === 'coat_of_eyes') {
      const eyes = [[-8, -94], [6, -91], [-1, -81], [-11, -70], [10, -72], [2, -102]];
      ctx.fillStyle = uvMode ? '#f43f5e' : 'rgba(220, 225, 220, 0.45)';
      for (const [ex, ey] of eyes) {
        const r = uvMode ? 3.6 : 1.5;
        ctx.beginPath();
        ctx.arc(ex, ey * heightMul, r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  private drawUvOverlay(ctx: CanvasRenderingContext2D, snap: EngineSnapshot, d: Rect): void {
    const ax = this.aim.x;
    const ay = this.aim.y;
    const radius = Math.min(d.w, d.h) * 0.34;

    ctx.save();
    ctx.fillStyle = 'rgba(4, 10, 22, 0.36)';
    ctx.fillRect(d.x, d.y, d.w, d.h);

    ctx.globalCompositeOperation = 'screen';
    const uvGrad = ctx.createRadialGradient(ax, ay, 8, ax, ay, radius);
    uvGrad.addColorStop(0, 'rgba(56, 189, 248, 0.65)');
    uvGrad.addColorStop(0.55, 'rgba(37, 99, 235, 0.28)');
    uvGrad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = uvGrad;
    ctx.beginPath();
    ctx.arc(ax, ay, radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    const enc = snap.encounter;
    if (enc && enc.kind === 'anomaly' && snap.doorOpen > 0.25 && !snap.humanBoardedThisFloor) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(ax, ay, radius * 0.78, 0, Math.PI * 2);
      ctx.clip();

      const scale = 0.36 + Math.min(1, snap.approachProgress) * 0.96;
      const baseY = d.y + d.h * (0.56 + Math.min(1, snap.approachProgress) * 0.33);
      ctx.translate(d.x + d.w * 0.52, baseY);
      ctx.scale(scale, scale);

      if (enc.anomalyId === 'rigid_glider') {
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(-24, 4);
        ctx.lineTo(24, 4);
        ctx.stroke();
      } else {
        this.drawFigureSilhouette(
          ctx,
          enc,
          enc.anomalyId === 'hasshaku',
          enc.anomalyId === 'inverted_crawler',
          enc.anomalyId === 'ambush_breach',
          true,
          false
        );
      }
      ctx.restore();
    }

    // UV aiming reticle
    ctx.save();
    ctx.strokeStyle = 'rgba(125, 211, 252, 0.85)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(ax, ay, 13, 0, Math.PI * 2);
    ctx.stroke();

    if (this.aim.active && this.aim.isTouchOffset) {
      ctx.strokeStyle = 'rgba(125, 211, 252, 0.35)';
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(this.aim.rawX, this.aim.rawY);
      ctx.lineTo(ax, ay + 13);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    ctx.restore();
  }

  private drawCctvOverlay(ctx: CanvasRenderingContext2D, d: Rect): void {
    ctx.save();
    ctx.fillStyle = 'rgba(16, 48, 28, 0.24)';
    ctx.fillRect(d.x, d.y, d.w, d.h);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.16)';
    for (let y = d.y; y < d.y + d.h; y += 4) {
      ctx.fillRect(d.x, y, d.w, 1);
    }
    if (Math.sin(this.animTime * 6) > 0) {
      ctx.fillStyle = '#ef4444';
      ctx.beginPath();
      ctx.arc(d.x + 16, d.y + 42, 4.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#bbf7d0';
    ctx.font = '700 10px ui-monospace, monospace';
    ctx.fillText('REC • CAM', d.x + 25, d.y + 45);
    ctx.restore();
  }

  private drawDoors(ctx: CanvasRenderingContext2D, snap: EngineSnapshot, d: Rect): void {
    const open = snap.doorOpen;
    const leafW = this.doorLeafCache.width;
    const shift = open * (leafW * 0.96);

    // Left door leaf
    ctx.drawImage(this.doorLeafCache, d.x - shift, d.y);

    // Right door leaf (mirrored)
    ctx.save();
    ctx.translate(d.x + d.w + shift, d.y);
    ctx.scale(-1, 1);
    ctx.drawImage(this.doorLeafCache, 0, 0);
    ctx.restore();

    // Persistent impact dents/scratches when monsters slam the closed doors
    if (snap.doorCracks > 0 && open < 0.7) {
      ctx.save();
      ctx.strokeStyle = 'rgba(220, 224, 228, 0.65)';
      ctx.lineWidth = 1.6;
      const cxBase = d.x + d.w * 0.5;
      for (let i = 0; i < snap.doorCracks; i++) {
        const cx = cxBase + (i % 2 === 0 ? -14 : 16);
        const cy = d.y + d.h * (0.28 + i * 0.08);
        ctx.beginPath();
        ctx.moveTo(cx, cy); ctx.lineTo(cx - 12, cy - 8);
        ctx.moveTo(cx, cy); ctx.lineTo(cx + 14, cy - 5);
        ctx.moveTo(cx, cy); ctx.lineTo(cx + 6, cy + 14);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  private drawJumpscare(ctx: CanvasRenderingContext2D, snap: EngineSnapshot, w: number, h: number): void {
    const t = snap.jumpscareProgress;
    const flash = Math.sin(this.animTime * 55) > 0;
    ctx.fillStyle = flash ? 'rgba(130, 8, 12, 0.85)' : 'rgba(5, 5, 8, 0.94)';
    ctx.fillRect(0, 0, w, h);

    const sc = 1.5 + t * 1.45;
    ctx.save();
    ctx.translate(w * 0.5 + (Math.random() - 0.5) * 24, h * 0.48 + (Math.random() - 0.5) * 20);
    ctx.scale(sc, sc);
    ctx.fillStyle = '#09090b';
    ctx.beginPath();
    ctx.ellipse(0, 0, 56, 74, 0, 0, Math.PI * 2);
    ctx.fill();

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

    ctx.fillStyle = '#180406';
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
