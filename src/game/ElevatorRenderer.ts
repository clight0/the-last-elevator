import { HUMAN_LOOKS, type MonsterType } from '../data/entities';
import type { ActiveActorState, EngineSnapshot } from './GameEngine';

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * Gritty retro-realistic 60 FPS Canvas 2D renderer for Elevator:
 * - Outer peeling plaster cabin walls & rusted brushed-steel doorframe
 * - Right-side control panel with amber 7-segment LED, round buttons & tactile >|< button
 * - Deep damp concrete hallway with ceiling pipes, flickering fluorescent light, wet reflections,
 *   and animated left/right side apartment doors
 * - Distinct visuals for 10 human looks, 5 transforming mimics, 11 overt monsters,
 *   breach confrontation close-up, and 1F lobby exit scene
 * - Strictly caps DPR <= 2, caches static surfaces & grain pattern, zero per-frame blur filters
 */
export class ElevatorRenderer {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;

  private width = 360;
  private height = 620;
  private dpr = 1;

  private doorway: Rect = { x: 76, y: 0, w: 190, h: 620 };
  private panelRect: Rect = { x: 274, y: 120, w: 54, h: 290 };
  private panelCloseBtn: Rect = { x: 282, y: 344, w: 38, h: 42 };

  private hallwayCache: HTMLCanvasElement;
  private cabinFrameCache: HTMLCanvasElement;
  private doorLeafCache: HTMLCanvasElement;
  private grainPattern: CanvasPattern | null = null;
  private animTime = 0;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) throw new Error('2D canvas unavailable');
    this.ctx = ctx;

    this.hallwayCache = document.createElement('canvas');
    this.cabinFrameCache = document.createElement('canvas');
    this.doorLeafCache = document.createElement('canvas');

    this.bakeGrainPattern();
    this.resize();
  }

  /** Allows tapping directly on the in-world right-side elevator panel >|< button */
  public isPanelCloseHit(clientX: number, clientY: number): boolean {
    const rect = this.canvas.getBoundingClientRect();
    const x = clientX - rect.left;
    const y = clientY - rect.top;
    const b = this.panelCloseBtn;
    return x >= b.x - 12 && x <= b.x + b.w + 12 && y >= b.y - 12 && y <= b.y + b.h + 12;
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

    const doorW = Math.round(this.width * 0.51);
    const doorX = Math.round((this.width - doorW) * 0.42);
    this.doorway = { x: doorX, y: 0, w: doorW, h: this.height };

    const panelW = Math.max(48, Math.round(this.width * 0.148));
    const panelH = Math.min(Math.round(this.height * 0.52), 320);
    const panelX = Math.min(
      this.width - panelW - Math.round(this.width * 0.08),
      doorX + doorW + Math.round(this.width * 0.03)
    );
    const panelY = Math.round(this.height * 0.22);
    this.panelRect = { x: panelX, y: panelY, w: panelW, h: panelH };

    this.panelCloseBtn = {
      x: panelX + Math.round(panelW * 0.16),
      y: panelY + Math.round(panelH * 0.77),
      w: Math.round(panelW * 0.68),
      h: Math.round(panelH * 0.16)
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
      data[i + 3] = 16;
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
    const innerH = h * 0.24;
    const innerX = (w - innerW) * 0.48;
    const innerY = h * 0.35;

    // Deep pitch void at the far end of the corridor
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

    // Industrial grime streaks
    c.fillStyle = 'rgba(0, 0, 0, 0.28)';
    for (let i = 0; i < 6; i++) {
      const t = (i + 0.3) / 6;
      const lx = innerX * t;
      c.fillRect(lx, h * 0.14 + t * innerY * 0.6, 5, h * 0.64 * (1 - t * 0.45));
      const rx = w - (w - (innerX + innerW)) * t;
      c.fillRect(rx - 4, h * 0.16 + t * innerY * 0.6, 4, h * 0.6 * (1 - t * 0.45));
    }

    // Overhead pipes running down the left ceiling edge
    c.strokeStyle = '#3c3e3a';
    c.lineWidth = 5;
    c.beginPath();
    c.moveTo(0, h * 0.13);
    c.lineTo(innerX + 2, innerY + 11);
    c.moveTo(0, h * 0.18);
    c.lineTo(innerX + 2, innerY + 20);
    c.stroke();

    c.strokeStyle = '#1d1e1b';
    c.lineWidth = 2;
    c.beginPath();
    c.moveTo(0, h * 0.145);
    c.lineTo(innerX + 2, innerY + 14);
    c.stroke();

    // Structural ceiling ribs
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

    // Subtle dado trim lines along corridor walls
    c.strokeStyle = 'rgba(130, 122, 104, 0.25)';
    c.lineWidth = 2;
    c.beginPath();
    c.moveTo(0, h * 0.56);
    c.lineTo(innerX, innerY + innerH * 0.6);
    c.moveTo(w, h * 0.56);
    c.lineTo(innerX + innerW, innerY + innerH * 0.6);
    c.stroke();

    // Wet grimy concrete floor
    const floorGrad = c.createLinearGradient(0, innerY + innerH, 0, h);
    floorGrad.addColorStop(0, '#090a09');
    floorGrad.addColorStop(0.35, '#1b1b17');
    floorGrad.addColorStop(0.7, '#2d2b24');
    floorGrad.addColorStop(1, '#1b1a16');
    c.fillStyle = floorGrad;
    c.beginPath();
    c.moveTo(innerX, innerY + innerH);
    c.lineTo(innerX + innerW, innerY + innerH);
    c.lineTo(w, h);
    c.lineTo(0, h);
    c.closePath();
    c.fill();

    // Specular wet puddle reflection beneath corridor ceiling lamp
    const puddle = c.createRadialGradient(w * 0.5, h * 0.78, 6, w * 0.5, h * 0.78, w * 0.58);
    puddle.addColorStop(0, 'rgba(195, 200, 185, 0.24)');
    puddle.addColorStop(0.45, 'rgba(110, 106, 92, 0.14)');
    puddle.addColorStop(1, 'rgba(0, 0, 0, 0)');
    c.fillStyle = puddle;
    c.fillRect(0, innerY + innerH, w, h - (innerY + innerH));

    // Irregular floor moisture blotches
    for (let i = 0; i < 40; i++) {
      const fx = ((i * 53) % 100) / 100;
      const fy = 0.62 + ((i * 37) % 38) / 100;
      const rw = 8 + (i % 7) * 5;
      const rh = 3 + (i % 4) * 2;
      c.fillStyle = i % 3 === 0 ? 'rgba(18, 16, 12, 0.36)' : 'rgba(95, 90, 74, 0.14)';
      c.beginPath();
      c.ellipse(w * fx, h * fy, rw, rh, 0, 0, Math.PI * 2);
      c.fill();
    }

    // Distant warm tiny bulb at corridor end
    const farBulb = c.createRadialGradient(
      innerX + innerW * 0.5,
      innerY + innerH * 0.36,
      1,
      innerX + innerW * 0.5,
      innerY + innerH * 0.36,
      16
    );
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
    c.clearRect(0, 0, w, h);

    // Outer peeling plaster concrete cabin walls
    const drawPeelingWall = (x0: number, wallW: number, side: 'left' | 'right'): void => {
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

      for (let i = 0; i < 30; i++) {
        const px = x0 + ((i * 29 + (side === 'left' ? 7 : 19)) % Math.max(12, Math.floor(wallW)));
        const py = (i * 61) % Math.max(20, h);
        const pw = 8 + (i % 6) * 4;
        const ph = 12 + (i % 5) * 6;
        c.fillStyle = i % 3 === 0 ? 'rgba(92, 54, 32, 0.56)' : 'rgba(32, 30, 28, 0.48)';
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

    const leftWallW = Math.round(w * 0.08);
    const rightWallX = Math.round(w * 0.91);
    drawPeelingWall(0, leftWallW, 'left');
    drawPeelingWall(rightWallX, w - rightWallX, 'right');

    // Heavy brushed-steel elevator doorframe
    const leftJambW = Math.max(12, d.x - leftWallW);
    const ljGrad = c.createLinearGradient(leftWallW, 0, d.x, 0);
    ljGrad.addColorStop(0, '#1e2124');
    ljGrad.addColorStop(0.28, '#5a6063');
    ljGrad.addColorStop(0.55, '#2b2e30');
    ljGrad.addColorStop(0.84, '#6d7375');
    ljGrad.addColorStop(1, '#121416');
    c.fillStyle = ljGrad;
    c.fillRect(leftWallW, 0, leftJambW, h);

    c.fillStyle = 'rgba(0,0,0,0.45)';
    c.fillRect(leftWallW + Math.round(leftJambW * 0.42), 0, 2, h);
    c.fillRect(leftWallW + Math.round(leftJambW * 0.72), 0, 2, h);

    const rightJambW = Math.max(12, rightWallX - (d.x + d.w));
    const rjGrad = c.createLinearGradient(d.x + d.w, 0, rightWallX, 0);
    rjGrad.addColorStop(0, '#101214');
    rjGrad.addColorStop(0.18, '#666c6f');
    rjGrad.addColorStop(0.35, '#2c3032');
    rjGrad.addColorStop(0.88, '#1b1f22');
    rjGrad.addColorStop(1, '#111315');
    c.fillStyle = rjGrad;
    c.fillRect(d.x + d.w, 0, rightJambW, h);

    // Rust corrosion patches
    const drawRust = (rx: number, ry: number, rw: number, rh: number): void => {
      const rGrad = c.createRadialGradient(
        rx + rw * 0.5,
        ry + rh * 0.5,
        2,
        rx + rw * 0.5,
        ry + rh * 0.5,
        Math.max(rw, rh) * 0.7
      );
      rGrad.addColorStop(0, 'rgba(138, 68, 28, 0.72)');
      rGrad.addColorStop(0.6, 'rgba(84, 42, 20, 0.45)');
      rGrad.addColorStop(1, 'rgba(0,0,0,0)');
      c.fillStyle = rGrad;
      c.fillRect(rx, ry, rw, rh);
    };
    drawRust(leftWallW - 4, h * 0.2, 28, 74);
    drawRust(leftWallW, h * 0.72, leftJambW + 6, 100);
    drawRust(d.x + d.w - 4, h * 0.16, 26, 60);
    drawRust(d.x + d.w, h * 0.68, rightJambW, 120);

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

    c.fillStyle = '#6b7278';
    const rivets = [
      [p.x + 6, p.y + 6],
      [p.x + p.w - 6, p.y + 6],
      [p.x + 6, p.y + p.h - 6],
      [p.x + p.w - 6, p.y + p.h - 6]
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

    c.fillStyle = 'rgba(255,255,255,0.035)';
    for (let x = 0; x < leafW; x += 3) {
      if ((x * 7) % 11 < 4) c.fillRect(x, 0, 1, this.doorway.h);
    }

    const rGrad = c.createRadialGradient(
      leafW * 0.6,
      this.doorway.h * 0.78,
      4,
      leafW * 0.6,
      this.doorway.h * 0.78,
      leafW * 0.6
    );
    rGrad.addColorStop(0, 'rgba(120, 62, 26, 0.35)');
    rGrad.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = rGrad;
    c.fillRect(0, this.doorway.h * 0.5, leafW, this.doorway.h * 0.5);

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

    let shakeX = 0;
    let shakeY = 0;
    if (snap.shakeIntensity > 0.2) {
      shakeX = (Math.random() * 2 - 1) * snap.shakeIntensity;
      shakeY = (Math.random() * 2 - 1) * snap.shakeIntensity;
    } else if (snap.phase === 'descending') {
      shakeY = Math.sin(this.animTime * 42) * 1.3;
    }
    ctx.translate(shakeX, shakeY);

    ctx.fillStyle = '#070808';
    ctx.fillRect(0, 0, w, h);

    // 1. Clipped central doorway viewport
    ctx.save();
    ctx.beginPath();
    ctx.rect(d.x, d.y, d.w, d.h);
    ctx.clip();

    if (snap.phase === 'lobby_exit') {
      this.drawLobbyExit(ctx, snap, d);
    } else {
      ctx.drawImage(this.hallwayCache, d.x, d.y, d.w, d.h);
      this.drawSideApartmentDoors(ctx, snap, d);

      // Flickering cold fluorescent ceiling tube
      const flicker = Math.sin(this.animTime * 19) * Math.sin(this.animTime * 7) > 0.86 ? 0.35 : 0.92;
      const tubeW = d.w * 0.28;
      const tubeX = d.x + d.w * 0.34;
      const tubeY = d.y + d.h * 0.08;
      ctx.fillStyle = `rgba(226, 238, 232, ${flicker})`;
      ctx.fillRect(tubeX, tubeY, tubeW, 6);

      const lightCone = ctx.createRadialGradient(
        tubeX + tubeW * 0.5,
        tubeY + 8,
        6,
        d.x + d.w * 0.5,
        d.y + d.h * 0.32,
        d.w * 0.65
      );
      lightCone.addColorStop(0, `rgba(210, 224, 214, ${0.24 * flicker})`);
      lightCone.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = lightCone;
      ctx.fillRect(d.x, d.y, d.w, d.h * 0.62);

      // Draw active actors sorted back-to-front (progress ascending)
      if (snap.doorOpen > 0.04) {
        const visible = snap.actors
          .filter(
            (a) =>
              a.state === 'approaching' ||
              a.state === 'left_behind'
          )
          .sort((a, b) => a.progress - b.progress);
        for (const item of visible) {
          this.drawActorWithReflection(ctx, item, d);
        }
      }
    }

    // Sliding steel elevator doors
    this.drawDoors(ctx, snap, d);

    // Subtle pale face & fingers pressed against shut door right after blocking a monster
    if (snap.windowFaceTimer > 0 && snap.doorOpen < 0.25) {
      this.drawDoorSlamFace(ctx, d, Math.min(1, snap.windowFaceTimer));
    }

    // Descent floor-passing shaft glow
    if (snap.phase === 'descending') {
      const bandY = (this.animTime * 290) % d.h;
      ctx.fillStyle = 'rgba(220, 175, 80, 0.22)';
      ctx.fillRect(d.x + d.w * 0.48, bandY, d.w * 0.04, 42);
    }

    ctx.restore(); // end doorway clip

    // 2. Peeling plaster walls & rusted brushed-steel doorframe
    ctx.drawImage(this.cabinFrameCache, 0, 0, w, h);

    // 3. Right-side in-world elevator panel
    this.drawControlPanel(ctx, snap);

    // 4. Bottom-left retro rescued counter ("🧍 0 / 15")
    if (snap.phase !== 'menu' && snap.phase !== 'ended') {
      this.drawCornerCounter(ctx, snap, h);
    }

    // 5. Breach dread close-up confrontation
    if (snap.phase === 'breach') {
      this.drawBreachConfrontation(ctx, snap, w, h);
    }

    // 6. Subtle retro grain
    if (this.grainPattern) {
      ctx.fillStyle = this.grainPattern;
      ctx.fillRect(0, 0, w, h);
    }

    // 7. Crisp industrial edge vignette
    const vig = ctx.createRadialGradient(
      w * 0.48,
      h * 0.48,
      w * 0.22,
      w * 0.5,
      h * 0.5,
      Math.max(w, h) * 0.72
    );
    vig.addColorStop(0, 'rgba(0,0,0,0)');
    vig.addColorStop(1, 'rgba(0,0,0,0.52)');
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, w, h);

    ctx.restore();
  }

  private drawSideApartmentDoors(ctx: CanvasRenderingContext2D, snap: EngineSnapshot, d: Rect): void {
    // Left side door (hidden survivor peeks out)
    const lx = d.x + d.w * 0.03;
    const ly = d.y + d.h * 0.25;
    const lw = d.w * 0.14;
    const lh = d.h * 0.44;
    ctx.fillStyle = snap.leftDoorOpen > 0.05 ? '#1b1d1c' : '#26231e';
    ctx.beginPath();
    ctx.moveTo(lx, ly);
    ctx.lineTo(lx + lw, ly + lh * 0.12);
    ctx.lineTo(lx + lw, ly + lh * 0.88);
    ctx.lineTo(lx, ly + lh);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#3b352d';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    if (snap.leftDoorOpen > 0.05) {
      ctx.fillStyle = `rgba(210, 195, 155, ${0.14 * snap.leftDoorOpen})`;
      ctx.fillRect(lx, ly + lh * 0.08, lw * snap.leftDoorOpen, lh * 0.84);
    }

    // Right side door (three_faces smashes straight out)
    const rx = d.x + d.w * 0.83;
    const ry = d.y + d.h * 0.25;
    ctx.fillStyle = snap.rightDoorOpen > 0.05 ? '#180707' : '#26231e';
    ctx.beginPath();
    ctx.moveTo(rx + lw, ry);
    ctx.lineTo(rx, ry + lh * 0.12);
    ctx.lineTo(rx, ry + lh * 0.88);
    ctx.lineTo(rx + lw, ry + lh);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = snap.rightDoorOpen > 0.1 ? '#7f1d1d' : '#3b352d';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    if (snap.rightDoorOpen > 0.15) {
      ctx.fillStyle = `rgba(185, 28, 28, ${0.28 * snap.rightDoorOpen})`;
      ctx.fillRect(rx, ry + lh * 0.08, lw, lh * 0.84);
    }
  }

  private drawLobbyExit(ctx: CanvasRenderingContext2D, snap: EngineSnapshot, d: Rect): void {
    const t = snap.lobbyProgress;
    // Cool morning daylight ground-floor lobby
    const grad = ctx.createLinearGradient(0, d.y, 0, d.y + d.h);
    grad.addColorStop(0, '#4c6173');
    grad.addColorStop(0.55, '#8fa6b5');
    grad.addColorStop(0.75, '#46525c');
    grad.addColorStop(1, '#262e36');
    ctx.fillStyle = grad;
    ctx.fillRect(d.x, d.y, d.w, d.h);

    // Bright glass entrance doors straight ahead
    ctx.fillStyle = 'rgba(224, 242, 254, 0.72)';
    ctx.fillRect(d.x + d.w * 0.22, d.y + d.h * 0.16, d.w * 0.56, d.h * 0.44);
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 3;
    ctx.strokeRect(d.x + d.w * 0.22, d.y + d.h * 0.16, d.w * 0.56, d.h * 0.44);
    ctx.beginPath();
    ctx.moveTo(d.x + d.w * 0.5, d.y + d.h * 0.16);
    ctx.lineTo(d.x + d.w * 0.5, d.y + d.h * 0.6);
    ctx.stroke();

    // Rescued survivor silhouettes walking out into morning light
    const count = Math.min(15, snap.rescuedCount);
    for (let i = 0; i < count; i++) {
      const stagger = i * 0.045;
      const walk = Math.max(0, Math.min(1, (t - stagger) * 1.45));
      if (walk <= 0) continue;
      const lane = ((i % 5) - 2) * 0.14;
      const px = d.x + d.w * (0.5 + lane * (1 - walk * 0.35));
      const py = d.y + d.h * (0.9 - walk * 0.32);
      const sc = Math.max(0.28, 0.78 - walk * 0.42);

      ctx.fillStyle = 'rgba(15, 23, 32, 0.85)';
      ctx.beginPath();
      ctx.arc(px, py - 58 * sc, 9 * sc, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillRect(px - 10 * sc, py - 48 * sc, 20 * sc, 36 * sc);
      ctx.fillRect(px - 8 * sc, py - 14 * sc, 6 * sc, 16 * sc);
      ctx.fillRect(px + 2 * sc, py - 14 * sc, 6 * sc, 16 * sc);
    }
  }

  private drawControlPanel(ctx: CanvasRenderingContext2D, snap: EngineSnapshot): void {
    const p = this.panelRect;
    const ledX = p.x + 7;
    const ledY = p.y + 14;
    const ledW = p.w - 14;
    const ledH = Math.round(p.h * 0.18);

    // Amber 7-segment style LED floor readout
    ctx.save();
    ctx.fillStyle = snap.phase === 'breach' ? '#ef4444' : '#e6b25e';
    ctx.font = `700 ${Math.max(16, Math.round(ledH * 0.52))}px ui-monospace, monospace`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(snap.floorDisplay, ledX + ledW * 0.5, ledY + ledH * 0.52);
    ctx.restore();

    // 2x3 circular brushed buttons
    const gridTop = ledY + ledH + Math.round(p.h * 0.08);
    const colOffsets = [0.31, 0.69];
    const rowGap = Math.round(p.h * 0.115);
    const btnR = Math.max(6, Math.round(p.w * 0.125));
    const litIdx = snap.phase === 'descending' ? 5 : 3;

    for (let r = 0; r < 3; r++) {
      for (let col = 0; col < 2; col++) {
        const idx = r * 2 + col;
        const bx = p.x + p.w * colOffsets[col];
        const by = gridTop + r * rowGap;
        const isLit = idx === litIdx;

        ctx.fillStyle = '#3b4044';
        ctx.beginPath();
        ctx.arc(bx, by, btnR + 2, 0, Math.PI * 2);
        ctx.fill();

        if (isLit) {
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

    // Tactile Close Door (>|<) button
    const b = this.panelCloseBtn;
    ctx.fillStyle = snap.canCloseDoor ? '#4d5154' : '#26292c';
    ctx.fillRect(b.x, b.y, b.w, b.h);
    ctx.strokeStyle = snap.canCloseDoor ? '#b4b8bc' : '#374151';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(b.x, b.y, b.w, b.h);

    ctx.fillStyle = snap.canCloseDoor ? '#f5f5f4' : '#6b7280';
    ctx.font = `700 ${Math.max(10, Math.round(b.h * 0.42))}px ui-monospace, monospace`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('>|<', b.x + b.w * 0.5, b.y + b.h * 0.52);
  }

  private drawCornerCounter(ctx: CanvasRenderingContext2D, snap: EngineSnapshot, h: number): void {
    const x = 14;
    const y = h - 20;
    const flash = snap.counterFlash;
    ctx.save();
    ctx.fillStyle = flash > 0.1 ? `rgba(217, 119, 6, ${0.42 * flash})` : 'rgba(0, 0, 0, 0.58)';
    ctx.fillRect(x - 6, y - 16, 84, 24);

    ctx.fillStyle = flash > 0.1 ? '#fef08a' : '#f3f4f6';
    ctx.beginPath();
    ctx.arc(x + 6, y - 10, 3, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillRect(x + 3, y - 6, 6, 6);
    ctx.fillRect(x + 3, y, 2.2, 4);
    ctx.fillRect(x + 6.8, y, 2.2, 4);

    ctx.font = '700 13px ui-monospace, monospace';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(`${snap.rescuedCount} / 15`, x + 18, y - 4);
    ctx.restore();
  }

  private drawActorWithReflection(
    ctx: CanvasRenderingContext2D,
    item: ActiveActorState,
    d: Rect
  ): void {
    const { actor, progress, transformed, state } = item;
    const p = state === 'left_behind' ? Math.min(0.95, progress) : Math.min(1, progress);
    const scale = 0.34 + p * 0.98;

    let baseX = d.x + d.w * 0.5;
    if (actor.entryOrigin === 'left_door') {
      baseX = d.x + d.w * (0.14 + Math.min(1, p * 2.2) * 0.36);
    } else if (actor.entryOrigin === 'right_door') {
      baseX = d.x + d.w * (0.86 - Math.min(1, p * 2.4) * 0.36);
    }
    const baseY = d.y + d.h * (0.55 + p * 0.35);

    const isStill = state === 'left_behind' || actor.silentSteps;
    const bob = isStill ? 0 : Math.abs(Math.sin(p * Math.PI * 6)) * 6.5 * scale;
    const twitchX = transformed && Math.abs(p - actor.transformAt) < 0.1 ? (Math.random() - 0.5) * 8 : 0;

    // Contact shadow
    ctx.fillStyle = 'rgba(0, 0, 0, 0.48)';
    ctx.beginPath();
    ctx.ellipse(baseX, baseY + 2, 22 * scale, 5 * scale, 0, 0, Math.PI * 2);
    ctx.fill();

    // Wet concrete reflection
    ctx.save();
    ctx.translate(baseX + twitchX, baseY + 3);
    ctx.scale(scale, -scale * 0.52);
    ctx.globalAlpha = 0.22;
    this.drawActorBody(ctx, item, isStill);
    ctx.restore();

    // Primary figure
    ctx.save();
    ctx.translate(baseX + twitchX, baseY - bob);
    ctx.scale(scale, scale);
    this.drawActorBody(ctx, item, isStill);
    ctx.restore();
  }

  private drawActorBody(ctx: CanvasRenderingContext2D, item: ActiveActorState, isStill: boolean): void {
    const { actor, transformed, progress } = item;
    const isActiveMonster =
      actor.role === 'monster' && actor.monsterType && (actor.transformAt === 0 || transformed);

    if (isActiveMonster && actor.monsterType) {
      // Mimics keep their human clothes and only morph head/upper horror features!
      const m = actor.monsterType;
      if (
        m === 'spiral_mimic' ||
        m === 'brain_mimic' ||
        m === 'veil_mimic' ||
        m === 'broken_neck' ||
        m === 'sack_head'
      ) {
        this.drawHumanLook(ctx, actor.humanLook, isStill, m);
        return;
      }
      this.drawOvertMonster(ctx, m, progress);
      return;
    }

    this.drawHumanLook(ctx, actor.humanLook, isStill, null);
  }

  private drawHumanLook(
    ctx: CanvasRenderingContext2D,
    lookId: ActiveActorState['actor']['humanLook'],
    isStill: boolean,
    mimicMorph: MonsterType | null
  ): void {
    const look = HUMAN_LOOKS[lookId];
    const hMul = look.heightScale;
    const walkSwing = isStill ? 0 : Math.sin(this.animTime * 9) * 5;

    // Shoes
    ctx.fillStyle = '#151515';
    ctx.fillRect(-13, -7 + walkSwing * 0.4, 9, 7);
    ctx.fillRect(4, -7 - walkSwing * 0.4, 9, 7);

    // Legs
    ctx.fillStyle = look.hasSkirt ? '#7a6c61' : '#1e2126';
    ctx.fillRect(-11, -40 * hMul, 7.5, 35 * hMul);
    ctx.fillRect(3.5, -40 * hMul, 7.5, 35 * hMul);

    // Lower coat / skirt
    ctx.fillStyle = look.coatColor;
    ctx.beginPath();
    if (look.hasSkirt) {
      ctx.moveTo(-18, -74 * hMul);
      ctx.lineTo(18, -74 * hMul);
      ctx.lineTo(25, -28 * hMul);
      ctx.lineTo(-25, -28 * hMul);
    } else {
      ctx.moveTo(-19, -74 * hMul);
      ctx.lineTo(19, -74 * hMul);
      ctx.lineTo(21, -36 * hMul);
      ctx.lineTo(-21, -36 * hMul);
    }
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = look.shadeColor;
    ctx.fillRect(-11, -74 * hMul, 4, look.hasSkirt ? 46 * hMul : 38 * hMul);
    ctx.fillRect(7, -74 * hMul, 4, look.hasSkirt ? 46 * hMul : 38 * hMul);

    // Arms & briefcase
    ctx.fillStyle = look.coatColor;
    ctx.fillRect(-24, -108 * hMul + walkSwing * 0.6, 8, 42 * hMul);
    ctx.fillRect(16, -108 * hMul - walkSwing * 0.6, 8, 42 * hMul);
    ctx.fillStyle = look.skinColor;
    ctx.fillRect(-23, -68 * hMul + walkSwing * 0.6, 6, 8);
    ctx.fillRect(17, -68 * hMul - walkSwing * 0.6, 6, 8);

    if (look.hasBriefcase) {
      ctx.fillStyle = '#241b15';
      ctx.fillRect(18, -62 * hMul - walkSwing * 0.6, 16, 13);
    }

    // Torso / jacket
    ctx.fillStyle = look.coatColor;
    ctx.beginPath();
    ctx.moveTo(-20, -116 * hMul);
    ctx.lineTo(20, -116 * hMul);
    ctx.lineTo(17, -70 * hMul);
    ctx.lineTo(-17, -70 * hMul);
    ctx.closePath();
    ctx.fill();

    // Inner blouse/tie/scarf
    ctx.fillStyle = look.accentColor;
    if (look.hasScarf) {
      ctx.fillRect(-14, -118 * hMul, 28, 12);
    } else {
      ctx.beginPath();
      ctx.moveTo(-7, -116 * hMul);
      ctx.lineTo(7, -116 * hMul);
      ctx.lineTo(0, -90 * hMul);
      ctx.closePath();
      ctx.fill();
    }

    // Head group (rotated 85 deg for broken_neck mimic!)
    ctx.save();
    ctx.translate(0, -122 * hMul);
    if (mimicMorph === 'broken_neck') {
      ctx.translate(10, 4);
      ctx.rotate(1.42);
    }

    if (mimicMorph === 'sack_head') {
      // Stained burlap sack tied at the neck
      ctx.fillStyle = '#8b7355';
      ctx.beginPath();
      ctx.ellipse(0, -16, 16, 20, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#3b2e1e';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(-11, 2);
      ctx.lineTo(11, 2);
      ctx.stroke();
      ctx.fillStyle = '#0c0907';
      ctx.beginPath();
      ctx.ellipse(-5, -18, 3.2, 4.5, 0.2, 0, Math.PI * 2);
      ctx.ellipse(5, -17, 3.2, 4.5, -0.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      return;
    }

    // Hair / hood
    ctx.fillStyle = look.hasHood ? look.coatColor : look.hairColor;
    ctx.beginPath();
    ctx.ellipse(0, -16, 16.5, 19.5, 0, 0, Math.PI * 2);
    ctx.fill();

    // Base pale face
    ctx.fillStyle = look.skinColor;
    ctx.beginPath();
    ctx.ellipse(0, -14, 11.5, 14, 0, 0, Math.PI * 2);
    ctx.fill();

    if (mimicMorph === 'spiral_mimic') {
      // Hypnotic concentric black & white spiral vortex replacing face (Fixed 45F mimic!)
      ctx.fillStyle = '#0a0a0a';
      ctx.beginPath();
      ctx.arc(0, -14, 12.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#e5e7eb';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      const spin = this.animTime * 4;
      for (let a = 0; a < Math.PI * 6; a += 0.25) {
        const r = a * 0.62;
        const px = Math.cos(a + spin) * r;
        const py = -14 + Math.sin(a + spin) * r;
        if (a === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();
    } else if (mimicMorph === 'brain_mimic') {
      // Swollen split crown with exposed fleshy brain mass
      ctx.fillStyle = '#b95c66';
      ctx.beginPath();
      ctx.ellipse(-6, -28, 9, 8, 0, 0, Math.PI * 2);
      ctx.ellipse(6, -29, 9.5, 8.5, 0, 0, Math.PI * 2);
      ctx.ellipse(0, -33, 8, 7, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#5c141c';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(-10, -28); ctx.quadraticCurveTo(0, -24, 10, -29);
      ctx.moveTo(0, -39); ctx.lineTo(0, -22);
      ctx.stroke();
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(-6, -15, 3.5, 3.5);
      ctx.fillRect(3, -15, 3.5, 3.5);
      ctx.fillStyle = '#180507';
      ctx.fillRect(-5, -8, 10, 4);
    } else if (mimicMorph === 'veil_mimic') {
      // Face splits vertically into a long cavernous dark jaw
      ctx.fillStyle = '#090506';
      ctx.beginPath();
      ctx.ellipse(0, -9, 7, 15, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fef2f2';
      ctx.fillRect(-7, -18, 3, 2);
      ctx.fillRect(4, -18, 3, 2);
      ctx.fillStyle = '#dc2626';
      ctx.fillRect(-2, -16, 4, 18);
    } else if (mimicMorph === 'broken_neck') {
      // Dead wide staring eyes & slack mouth on snapped head
      ctx.fillStyle = '#0c0808';
      ctx.beginPath();
      ctx.arc(-4.5, -16, 2.8, 0, Math.PI * 2);
      ctx.arc(4.5, -16, 2.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#240808';
      ctx.fillRect(-4, -9, 8, 5);
    } else {
      // Normal calm human hair bangs & face
      ctx.fillStyle = look.hairColor;
      ctx.beginPath();
      ctx.arc(0, -20, 12, Math.PI, 0);
      ctx.fill();
      ctx.fillStyle = '#1b1917';
      ctx.fillRect(-5, -17, 2.4, 2.4);
      ctx.fillRect(2.6, -17, 2.4, 2.4);
      ctx.fillRect(-2.5, -9, 5, 1.4);
    }

    ctx.restore();
  }

  private drawOvertMonster(ctx: CanvasRenderingContext2D, m: MonsterType, progress: number): void {
    const t = this.animTime;

    if (m === 'hasshaku') {
      // Towering ~2.35m pale woman brushing ceiling pipes in total silence
      ctx.fillStyle = '#d4d0c8';
      ctx.beginPath();
      ctx.moveTo(-18, -165);
      ctx.lineTo(18, -165);
      ctx.lineTo(30, -2);
      ctx.lineTo(-30, -2);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#c4b8aa';
      ctx.beginPath();
      ctx.ellipse(0, -182, 11, 16, 0, 0, Math.PI * 2);
      ctx.fill();
      // Wide-brimmed hat
      ctx.fillStyle = '#f5f5f4';
      ctx.beginPath();
      ctx.ellipse(0, -196, 34, 7, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(0, -198, 13, Math.PI, 0);
      ctx.fill();
      // Wide black smile
      ctx.fillStyle = '#140606';
      ctx.fillRect(-5, -184, 3, 3);
      ctx.fillRect(2, -184, 3, 3);
      ctx.beginPath();
      ctx.arc(0, -175, 6, 0.1 * Math.PI, 0.9 * Math.PI);
      ctx.strokeStyle = '#140606';
      ctx.lineWidth = 2;
      ctx.stroke();
      return;
    }

    if (m === 'boilerman') {
      // Massive hulking masked brute with revving chainsaw
      ctx.fillStyle = '#2d2824';
      ctx.fillRect(-30, -142, 60, 108);
      ctx.fillStyle = '#171514';
      ctx.fillRect(-24, -40, 20, 40);
      ctx.fillRect(4, -40, 20, 40);
      ctx.fillStyle = '#524438';
      ctx.beginPath();
      ctx.ellipse(0, -158, 18, 22, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#09090b';
      ctx.fillRect(-10, -162, 6, 6);
      ctx.fillRect(4, -162, 6, 6);
      // Vibrating chainsaw
      const vib = Math.sin(t * 60) * 2;
      ctx.fillStyle = '#991b1b';
      ctx.fillRect(22, -88 + vib, 24, 14);
      ctx.fillStyle = '#9ca3af';
      ctx.fillRect(44, -84 + vib, 30, 6);
      return;
    }

    if (m === 'three_faces') {
      // Three-faced horror lunging from the right door
      ctx.fillStyle = '#241a1d';
      ctx.fillRect(-22, -118, 44, 118);
      const offsets = [[-16, -132], [0, -144], [16, -132]];
      for (const [ox, oy] of offsets) {
        ctx.fillStyle = '#c8bab0';
        ctx.beginPath();
        ctx.ellipse(ox, oy, 11, 14, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#0c0808';
        ctx.fillRect(ox - 5, oy - 3, 3, 4);
        ctx.fillRect(ox + 2, oy - 3, 3, 4);
        ctx.fillRect(ox - 4, oy + 4, 8, 5);
      }
      return;
    }

    if (m === 'red_woman') {
      // Woman in crimson coat with long black hair hiding face
      ctx.fillStyle = '#6e161b';
      ctx.beginPath();
      ctx.moveTo(-18, -114);
      ctx.lineTo(18, -114);
      ctx.lineTo(26, -4);
      ctx.lineTo(-26, -4);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#0e0c0d';
      ctx.beginPath();
      ctx.ellipse(0, -130, 17, 24, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillRect(-15, -130, 30, 34);
      if (progress > 0.66) {
        ctx.fillStyle = '#ef4444';
        ctx.fillRect(-7, -132, 4, 4);
        ctx.fillRect(3, -132, 4, 4);
      }
      return;
    }

    if (m === 'moth_host') {
      const wingSpread = progress > 0.35 ? Math.min(1, (progress - 0.35) * 2.2) : 0.1;
      // Flared tattered moth wings
      ctx.fillStyle = '#332922';
      ctx.beginPath();
      ctx.moveTo(0, -96);
      ctx.lineTo(-18 - wingSpread * 54, -140 - wingSpread * 16);
      ctx.lineTo(-20 - wingSpread * 48, -56);
      ctx.lineTo(0, -76);
      ctx.lineTo(20 + wingSpread * 48, -56);
      ctx.lineTo(18 + wingSpread * 54, -140 - wingSpread * 16);
      ctx.closePath();
      ctx.fill();
      if (wingSpread > 0.3) {
        ctx.fillStyle = '#d97706';
        ctx.beginPath();
        ctx.arc(-20 - wingSpread * 24, -108, 6 * wingSpread, 0, Math.PI * 2);
        ctx.arc(20 + wingSpread * 24, -108, 6 * wingSpread, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = '#141210';
      ctx.fillRect(-16, -124, 32, 124);
      ctx.fillStyle = '#fef08a';
      ctx.fillRect(-5, -134, 3, 3);
      ctx.fillRect(2, -134, 3, 3);
      return;
    }

    if (m === 'anomaly') {
      // Pale ~2m figure with unnaturally long spindly fingers
      ctx.fillStyle = '#c2bcb2';
      ctx.fillRect(-13, -158, 26, 108);
      ctx.fillRect(-11, -50, 8, 50);
      ctx.fillRect(3, -50, 8, 50);
      ctx.beginPath();
      ctx.ellipse(0, -172, 12, 16, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#c2bcb2';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(-14, -146); ctx.lineTo(-26, -34);
      ctx.moveTo(14, -146); ctx.lineTo(26, -34);
      ctx.stroke();
      ctx.fillStyle = '#0a0a0a';
      ctx.fillRect(-6, -175, 4, 5);
      ctx.fillRect(2, -175, 4, 5);
      return;
    }

    if (m === 'back_bent' || m === 'crawler') {
      const lowY = m === 'crawler' ? -18 : -32;
      ctx.fillStyle = '#141315';
      ctx.beginPath();
      ctx.ellipse(0, lowY, m === 'crawler' ? 32 : 28, 13, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#2b2829';
      ctx.lineWidth = 5;
      ctx.beginPath();
      const s = Math.sin(t * 14) * 6;
      ctx.moveTo(-24, lowY); ctx.lineTo(-38, lowY - 22 + s); ctx.lineTo(-42, 0);
      ctx.moveTo(24, lowY); ctx.lineTo(38, lowY - 22 - s); ctx.lineTo(42, 0);
      ctx.stroke();
      ctx.fillStyle = '#fca5a5';
      ctx.fillRect(-8, lowY - 3, 3.5, 3.5);
      ctx.fillRect(4.5, lowY - 3, 3.5, 3.5);
      return;
    }

    if (m === 'long_arms') {
      ctx.fillStyle = '#2c292b';
      ctx.fillRect(-16, -98, 32, 62);
      ctx.fillStyle = '#a89f97';
      ctx.beginPath();
      ctx.ellipse(0, -110, 12, 14, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#a89f97';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(-16, -92); ctx.lineTo(-46, -24); ctx.lineTo(-48, 0);
      ctx.moveTo(16, -92); ctx.lineTo(46, -24); ctx.lineTo(48, 0);
      ctx.stroke();
      ctx.fillStyle = '#09090b';
      ctx.fillRect(-5, -112, 3, 4);
      ctx.fillRect(2, -112, 3, 4);
      return;
    }

    if (m === 'zombie') {
      const limp = Math.sin(t * 6) * 0.14;
      ctx.save();
      ctx.rotate(limp);
      ctx.fillStyle = '#474f48';
      ctx.fillRect(-18, -110, 36, 70);
      ctx.fillStyle = '#262b26';
      ctx.fillRect(-14, -40, 10, 40);
      ctx.fillRect(4, -36, 10, 36);
      ctx.fillStyle = '#8b9485';
      ctx.beginPath();
      ctx.ellipse(0, -126, 12, 15, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#111612';
      ctx.fillRect(-6, -129, 3, 3);
      ctx.fillRect(3, -129, 3, 3);
      ctx.fillRect(-4, -120, 8, 5);
      ctx.restore();
      return;
    }

    // 'runner' frantic sprinter
    const lean = Math.sin(t * 20) * 6;
    ctx.fillStyle = '#17171a';
    ctx.fillRect(-16, -116, 32, 68);
    ctx.fillRect(-14 + lean, -48, 9, 48);
    ctx.fillRect(5 - lean, -48, 9, 48);
    ctx.fillStyle = '#d6d3d1';
    ctx.beginPath();
    ctx.ellipse(0, -130, 12, 15, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#09090b';
    ctx.beginPath();
    ctx.ellipse(-4.5, -132, 2.5, 4, 0, 0, Math.PI * 2);
    ctx.ellipse(4.5, -132, 2.5, 4, 0, 0, Math.PI * 2);
    ctx.ellipse(0, -123, 5, 7, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  private drawDoors(ctx: CanvasRenderingContext2D, snap: EngineSnapshot, d: Rect): void {
    const open = snap.doorOpen;
    const leafW = this.doorLeafCache.width;
    const shift = open * (leafW * 0.96);

    ctx.drawImage(this.doorLeafCache, d.x - shift, d.y);

    ctx.save();
    ctx.translate(d.x + d.w + shift, d.y);
    ctx.scale(-1, 1);
    ctx.drawImage(this.doorLeafCache, 0, 0);
    ctx.restore();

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

  private drawDoorSlamFace(ctx: CanvasRenderingContext2D, d: Rect, alpha: number): void {
    ctx.save();
    ctx.globalAlpha = alpha * 0.65;
    ctx.fillStyle = '#d1ccc4';
    ctx.beginPath();
    ctx.ellipse(d.x + d.w * 0.5, d.y + d.h * 0.36, 22, 30, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#09090b';
    ctx.fillRect(d.x + d.w * 0.5 - 9, d.y + d.h * 0.34, 5, 6);
    ctx.fillRect(d.x + d.w * 0.5 + 4, d.y + d.h * 0.34, 5, 6);
    ctx.restore();
  }

  private drawBreachConfrontation(ctx: CanvasRenderingContext2D, snap: EngineSnapshot, w: number, h: number): void {
    const t = snap.breachProgress;
    const dim = Math.min(0.95, 0.45 + t * 0.55);
    const flicker = Math.sin(this.animTime * 28) > 0.3 ? 0.16 : 0;
    ctx.fillStyle = `rgba(38, 6, 8, ${dim - flicker})`;
    ctx.fillRect(0, 0, w, h);

    // Draw the actual monster that breached looming right inside the cab
    const sc = 2.0 + t * 1.1;
    ctx.save();
    ctx.translate(w * 0.5 + (Math.random() - 0.5) * 14, h * 0.94);
    ctx.scale(sc, sc);
    const m = snap.breachMonster ?? 'spiral_mimic';
    if (
      m === 'spiral_mimic' ||
      m === 'brain_mimic' ||
      m === 'veil_mimic' ||
      m === 'broken_neck' ||
      m === 'sack_head'
    ) {
      this.drawHumanLook(ctx, 'suit_man', true, m);
    } else {
      this.drawOvertMonster(ctx, m, 1);
    }
    ctx.restore();
  }
}
