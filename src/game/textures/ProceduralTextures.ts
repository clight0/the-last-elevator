import * as THREE from 'three';

function seededRand(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Could not create canvas 2D context');
  return [canvas, ctx];
}

function toTexture(canvas: HTMLCanvasElement, repeatX = 1, repeatY = 1, isColor = true): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  if (isColor) {
    tex.colorSpace = THREE.SRGBColorSpace;
  }
  tex.needsUpdate = true;
  return tex;
}

export interface ProceduralTexturePack {
  peelingWallMap: THREE.CanvasTexture;
  peelingWallBump: THREE.CanvasTexture;
  rustedSteelMap: THREE.CanvasTexture;
  rustedSteelRough: THREE.CanvasTexture;
  doorSteelMap: THREE.CanvasTexture;
  wetConcreteMap: THREE.CanvasTexture;
  wetConcreteRough: THREE.CanvasTexture;
  wetConcreteBump: THREE.CanvasTexture;
  corridorWallMap: THREE.CanvasTexture;
  corridorWallBump: THREE.CanvasTexture;
  apartmentWallMap: THREE.CanvasTexture;
  redCarpetMap: THREE.CanvasTexture;
  woodDoorMap: THREE.CanvasTexture;
  ceilingConcreteMap: THREE.CanvasTexture;
  wiredGlassMap: THREE.CanvasTexture;
  fabricBump: THREE.CanvasTexture;
  contactShadowMap: THREE.CanvasTexture;
  shaftWallMap: THREE.CanvasTexture;
  faces: {
    human: THREE.CanvasTexture;
    humanFemale: THREE.CanvasTexture;
    spiral: THREE.CanvasTexture;
    veil: THREE.CanvasTexture;
    brain: THREE.CanvasTexture;
    brokenNeck: THREE.CanvasTexture;
    sack: THREE.CanvasTexture;
    boilerman: THREE.CanvasTexture;
    monsterPale: THREE.CanvasTexture;
  };
  ledCanvas: HTMLCanvasElement;
  ledTexture: THREE.CanvasTexture;
  envTexture: THREE.CanvasTexture;
  lightHaloMap: THREE.CanvasTexture;
  mistPuffMap: THREE.CanvasTexture;
  updateLed: (text: string, alert?: boolean) => void;
  dispose: () => void;
}

export function createProceduralTextures(): ProceduralTexturePack {
  const created: THREE.CanvasTexture[] = [];
  const track = (t: THREE.CanvasTexture): THREE.CanvasTexture => {
    created.push(t);
    return t;
  };

  // 1. Peeling Painted Concrete Cabin Wall (fine grey-beige plaster with crisp jagged peeling flakes)
  const [pwC, pw] = makeCanvas(512, 512);
  const [pwbC, pwb] = makeCanvas(512, 512);
  {
    const rng = seededRand(101);
    pw.fillStyle = '#80827c';
    pw.fillRect(0, 0, 512, 512);
    pwb.fillStyle = '#b4b4b4';
    pwb.fillRect(0, 0, 512, 512);

    // Subtle vertical grime & damp streaking
    for (let i = 0; i < 60; i++) {
      const x = rng() * 512;
      const w = 4 + rng() * 18;
      pw.fillStyle = `rgba(52, 48, 42, ${0.05 + rng() * 0.1})`;
      pw.fillRect(x, 0, w, 512);
    }

    // Fine mineral concrete grain
    for (let i = 0; i < 11000; i++) {
      const x = rng() * 512;
      const y = rng() * 512;
      const v = Math.floor(96 + rng() * 48);
      pw.fillStyle = `rgba(${v},${v + 1},${v - 2},0.28)`;
      pw.fillRect(x, y, 2, 2);
    }

    // Crisp vertical flaking paint patches exposing weathered grey-brown concrete beneath
    for (let i = 0; i < 95; i++) {
      const cx = rng() * 512;
      const cy = rng() * 512;
      const radX = 5 + rng() * 18;
      const radY = 8 + rng() * 34;
      const pts = 7 + Math.floor(rng() * 6);

      pw.beginPath();
      pwb.beginPath();
      for (let k = 0; k < pts; k++) {
        const a = (k / pts) * Math.PI * 2;
        const j = 0.45 + rng() * 0.72;
        const px = cx + Math.cos(a) * radX * j;
        const py = cy + Math.sin(a) * radY * j;
        if (k === 0) {
          pw.moveTo(px, py);
          pwb.moveTo(px, py);
        } else {
          pw.lineTo(px, py);
          pwb.lineTo(px, py);
        }
      }
      pw.closePath();
      pwb.closePath();

      const tone = rng();
      pw.fillStyle = tone < 0.4 ? '#4d4137' : tone < 0.78 ? '#5d4736' : '#3a3530';
      pw.fill();
      pw.strokeStyle = 'rgba(182, 180, 170, 0.78)';
      pw.lineWidth = 1.6;
      pw.stroke();

      pwb.fillStyle = '#3c3c3c';
      pwb.fill();
      pwb.strokeStyle = '#f2f2f2';
      pwb.lineWidth = 2.2;
      pwb.stroke();

      // Tiny inner rust speckling
      if (tone > 0.35) {
        pw.fillStyle = 'rgba(118, 66, 36, 0.34)';
        pw.fillRect(cx - radX * 0.25, cy - radY * 0.25, radX * 0.5, radY * 0.5);
      }
    }

    // Hairline plaster cracks
    pw.strokeStyle = 'rgba(38, 35, 30, 0.45)';
    pw.lineWidth = 1;
    for (let i = 0; i < 28; i++) {
      let x = rng() * 512;
      let y = rng() * 512;
      pw.beginPath();
      pw.moveTo(x, y);
      for (let s = 0; s < 6; s++) {
        x += (rng() - 0.5) * 26;
        y += 8 + rng() * 24;
        pw.lineTo(x, y);
      }
      pw.stroke();
    }
  }
  const peelingWallMap = track(toTexture(pwC, 1.3, 1.8, true));
  const peelingWallBump = track(toTexture(pwbC, 1.3, 1.8, false));

  // 2. Brushed & Edge-Rusted Stainless Steel (cool metallic silver jambs matching reference photo)
  const [rsC, rs] = makeCanvas(512, 512);
  const [rsrC, rsr] = makeCanvas(512, 512);
  {
    const rng = seededRand(202);
    const grad = rs.createLinearGradient(0, 0, 512, 0);
    grad.addColorStop(0, '#5a6066');
    grad.addColorStop(0.18, '#9aa2a8');
    grad.addColorStop(0.38, '#737a80');
    grad.addColorStop(0.62, '#afb6bc');
    grad.addColorStop(0.84, '#6b7176');
    grad.addColorStop(1, '#484d52');
    rs.fillStyle = grad;
    rs.fillRect(0, 0, 512, 512);

    rsr.fillStyle = '#6c6c6c';
    rsr.fillRect(0, 0, 512, 512);

    // Fine vertical brushed steel grain
    for (let x = 0; x < 512; x++) {
      const a = 0.04 + rng() * 0.09;
      rs.fillStyle = rng() > 0.5 ? `rgba(255,255,255,${a})` : `rgba(10,14,18,${a * 1.15})`;
      rs.fillRect(x, 0, 1, 512);
      const rv = Math.floor(82 + rng() * 48);
      rsr.fillStyle = `rgb(${rv},${rv},${rv})`;
      rsr.fillRect(x, 0, 1, 512);
    }

    // Subtle vertical panel wear & grime streaks
    for (let i = 0; i < 40; i++) {
      const sx = rng() * 512;
      rs.fillStyle = `rgba(38, 32, 26, ${0.05 + rng() * 0.1})`;
      rs.fillRect(sx, rng() * 200, 2 + rng() * 6, 120 + rng() * 320);
    }

    // Localized gritty edge corrosion rust (concentrated near outer jamb seams & bottom, NOT orange blobs!)
    for (let i = 0; i < 240; i++) {
      const onEdge = rng() < 0.78;
      const rx = onEdge
        ? (rng() < 0.5 ? rng() * 92 : 420 + rng() * 92)
        : rng() * 512;
      const ry = rng() < 0.25 ? 390 + rng() * 122 : rng() * 512;
      const rw = 3 + rng() * 22;
      const rh = 6 + rng() * 34;
      const alpha = onEdge ? 0.18 + rng() * 0.36 : 0.08 + rng() * 0.16;
      rs.fillStyle = rng() > 0.45 ? `rgba(98, 50, 24, ${alpha})` : `rgba(62, 34, 18, ${alpha})`;
      rs.fillRect(rx - rw * 0.5, ry - rh * 0.5, rw, rh);

      rsr.fillStyle = `rgba(225, 225, 225, ${Math.min(1, alpha * 2.1)})`;
      rsr.fillRect(rx - rw * 0.5, ry - rh * 0.5, rw, rh);
    }
    // Fine dark rust pitting specks along edges
    for (let i = 0; i < 900; i++) {
      const rx = rng() < 0.5 ? rng() * 105 : 407 + rng() * 105;
      const ry = rng() * 512;
      rs.fillStyle = `rgba(48, 24, 12, ${0.22 + rng() * 0.45})`;
      rs.fillRect(rx, ry, 2, 2 + rng() * 3);
    }
  }
  const rustedSteelMap = track(toTexture(rsC, 1, 1, true));
  const rustedSteelRough = track(toTexture(rsrC, 1, 1, false));

  // 3. Sliding Steel Elevator Door Panel (cool brushed metal with subtle bottom grime)
  const [dsC, ds] = makeCanvas(256, 512);
  {
    const rng = seededRand(303);
    const grad = ds.createLinearGradient(0, 0, 256, 0);
    grad.addColorStop(0, '#596066');
    grad.addColorStop(0.42, '#7d858c');
    grad.addColorStop(0.92, '#4c5258');
    grad.addColorStop(1, '#262a2e');
    ds.fillStyle = grad;
    ds.fillRect(0, 0, 256, 512);

    for (let x = 0; x < 256; x += 2) {
      ds.fillStyle = rng() > 0.5 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.06)';
      ds.fillRect(x, 0, 1, 512);
    }
    const grime = ds.createLinearGradient(0, 350, 0, 512);
    grime.addColorStop(0, 'rgba(0,0,0,0)');
    grime.addColorStop(1, 'rgba(48, 30, 18, 0.52)');
    ds.fillStyle = grime;
    ds.fillRect(0, 350, 256, 162);
  }
  const doorSteelMap = track(toTexture(dsC, 1, 1, true));

  // 4. Wet Mottled Concrete Corridor Floor (organic value noise + streaked dampness, zero polka dots)
  const [wfC, wf] = makeCanvas(512, 512);
  const [wfrC, wfr] = makeCanvas(512, 512);
  const [wfbC, wfb] = makeCanvas(512, 512);
  {
    const rng = seededRand(404);
    const imgW = wf.createImageData(512, 512);
    const imgR = wfr.createImageData(512, 512);
    const imgB = wfb.createImageData(512, 512);

    // Coarse periodic grids for smooth organic value noise
    const g1 = 16;
    const n1 = new Float32Array(g1 * g1).map(() => rng());
    const g2 = 32;
    const n2 = new Float32Array(g2 * g2).map(() => rng());
    const sampleGrid = (grid: Float32Array, size: number, u: number, v: number): number => {
      const gx = u * size;
      const gy = v * size;
      const x0 = Math.floor(gx) % size;
      const y0 = Math.floor(gy) % size;
      const x1 = (x0 + 1) % size;
      const y1 = (y0 + 1) % size;
      const fx = gx - Math.floor(gx);
      const fy = gy - Math.floor(gy);
      const sx = fx * fx * (3 - 2 * fx);
      const sy = fy * fy * (3 - 2 * fy);
      const a = grid[y0 * size + x0];
      const b = grid[y0 * size + x1];
      const c = grid[y1 * size + x0];
      const d = grid[y1 * size + x1];
      return (a + (b - a) * sx) + ((c + (d - c) * sx) - (a + (b - a) * sx)) * sy;
    };

    for (let y = 0; y < 512; y++) {
      const v = y / 512;
      for (let x = 0; x < 512; x++) {
        const u = x / 512;
        const low = sampleGrid(n1, g1, u, v);
        const mid = sampleGrid(n2, g2, u, v);
        const fine = rng();
        const combined = low * 0.56 + mid * 0.28 + fine * 0.16;

        // Slightly darker worn concrete center path + organic damp patches
        const centerWet = Math.abs(u - 0.5) < 0.34 ? 0.12 : 0.0;
        const wetMask = combined - centerWet < 0.42 ? 1.0 - Math.max(0, (combined - centerWet) / 0.42) : 0;

        const base = Math.floor(42 + combined * 42 - wetMask * 15);
        const idx = (y * 512 + x) * 4;
        imgW.data[idx] = base + 3;
        imgW.data[idx + 1] = base + 1;
        imgW.data[idx + 2] = base - 2;
        imgW.data[idx + 3] = 255;

        const roughVal = Math.floor(Math.max(24, Math.min(238, 215 - wetMask * 188 + (fine - 0.5) * 28)));
        imgR.data[idx] = roughVal;
        imgR.data[idx + 1] = roughVal;
        imgR.data[idx + 2] = roughVal;
        imgR.data[idx + 3] = 255;

        // Flat glass-smooth water puddle (128), pitted concrete grit outside (85..175)
        const bumpVal = wetMask > 0.35
          ? 128
          : Math.floor(85 + (mid * 0.45 + fine * 0.55) * 90);
        imgB.data[idx] = bumpVal;
        imgB.data[idx + 1] = bumpVal;
        imgB.data[idx + 2] = bumpVal;
        imgB.data[idx + 3] = 255;
      }
    }
    wf.putImageData(imgW, 0, 0);
    wfr.putImageData(imgR, 0, 0);
    wfb.putImageData(imgB, 0, 0);

    // Faint slab expansion joints & recessed grooves in bump map
    wf.strokeStyle = 'rgba(18, 17, 15, 0.38)';
    wf.lineWidth = 2;
    wfb.strokeStyle = 'rgb(40, 40, 40)';
    wfb.lineWidth = 3;
    for (let k = 0; k < 512; k += 128) {
      wf.beginPath();
      wf.moveTo(k, 0);
      wf.lineTo(k, 512);
      wf.moveTo(0, k);
      wf.lineTo(512, k);
      wf.stroke();

      wfb.beginPath();
      wfb.moveTo(k, 0);
      wfb.lineTo(k, 512);
      wfb.moveTo(0, k);
      wfb.lineTo(512, k);
      wfb.stroke();
    }
  }
  const wetConcreteMap = track(toTexture(wfC, 1, 5, true));
  const wetConcreteRough = track(toTexture(wfrC, 1, 5, false));
  const wetConcreteBump = track(toTexture(wfbC, 1, 5, false));

  // 5. Industrial Concrete Corridor Wall + Bump + Corner AO Grime
  const [cwC, cw] = makeCanvas(512, 512);
  const [cwbC, cwb] = makeCanvas(512, 512);
  {
    const rng = seededRand(505);
    const g = cw.createLinearGradient(0, 0, 0, 512);
    g.addColorStop(0, '#5a5953');
    g.addColorStop(0.56, '#65625a');
    g.addColorStop(0.58, '#3a3833');
    g.addColorStop(1, '#2b2926');
    cw.fillStyle = g;
    cw.fillRect(0, 0, 512, 512);
    cwb.fillStyle = '#808080';
    cwb.fillRect(0, 0, 512, 512);

    // Vertical formwork panel joints
    cw.fillStyle = 'rgba(20, 18, 16, 0.35)';
    cwb.fillStyle = '#2c2c2c';
    for (let x = 0; x < 512; x += 128) {
      cw.fillRect(x, 0, 2, 512);
      cwb.fillRect(x, 0, 3, 512);
    }

    // Water seepage vertical stains
    for (let i = 0; i < 65; i++) {
      const x = rng() * 512;
      const w = 3 + rng() * 14;
      const h = 110 + rng() * 340;
      cw.fillStyle = `rgba(30, 24, 18, ${0.12 + rng() * 0.2})`;
      cw.fillRect(x, rng() * 100, w, h);
    }
    // Fine wall grit & bump pitting
    for (let i = 0; i < 7000; i++) {
      const x = rng() * 512;
      const y = rng() * 512;
      const v = Math.floor(64 + rng() * 44);
      cw.fillStyle = `rgba(${v},${v},${v - 4},0.22)`;
      cw.fillRect(x, y, 2, 2);
      const bv = Math.floor(96 + rng() * 68);
      cwb.fillStyle = `rgb(${bv},${bv},${bv})`;
      cwb.fillRect(x, y, 2, 2);
    }

    // Heavy top ceiling & bottom floor corner AO grime gradients
    const topAo = cw.createLinearGradient(0, 0, 0, 52);
    topAo.addColorStop(0, 'rgba(4, 5, 6, 0.62)');
    topAo.addColorStop(1, 'rgba(4, 5, 6, 0)');
    cw.fillStyle = topAo;
    cw.fillRect(0, 0, 512, 52);

    const botAo = cw.createLinearGradient(0, 452, 0, 512);
    botAo.addColorStop(0, 'rgba(4, 5, 6, 0)');
    botAo.addColorStop(1, 'rgba(4, 5, 6, 0.62)');
    cw.fillStyle = botAo;
    cw.fillRect(0, 452, 512, 60);
  }
  const corridorWallMap = track(toTexture(cwC, 4, 1, true));
  const corridorWallBump = track(toTexture(cwbC, 4, 1, false));

  // 6. Weathered Apartment Hallway Wall + Corner AO Grime
  const [awC, aw] = makeCanvas(512, 512);
  {
    const rng = seededRand(606);
    const g = aw.createLinearGradient(0, 0, 0, 512);
    g.addColorStop(0, '#6e6a5f');
    g.addColorStop(0.55, '#787163');
    g.addColorStop(0.57, '#3c3026');
    g.addColorStop(1, '#2b231c');
    aw.fillStyle = g;
    aw.fillRect(0, 0, 512, 512);

    for (let x = 0; x < 512; x += 24) {
      aw.fillStyle = 'rgba(0,0,0,0.06)';
      aw.fillRect(x, 0, 2, 290);
    }
    for (let i = 0; i < 42; i++) {
      const sx = rng() * 512;
      const sy = rng() * 480;
      aw.fillStyle = `rgba(46, 34, 22, ${0.1 + rng() * 0.18})`;
      aw.fillRect(sx, sy, 6 + rng() * 18, 22 + rng() * 54);
    }

    const topAo = aw.createLinearGradient(0, 0, 0, 48);
    topAo.addColorStop(0, 'rgba(4, 5, 6, 0.62)');
    topAo.addColorStop(1, 'rgba(4, 5, 6, 0)');
    aw.fillStyle = topAo;
    aw.fillRect(0, 0, 512, 48);

    const botAo = aw.createLinearGradient(0, 452, 0, 512);
    botAo.addColorStop(0, 'rgba(4, 5, 6, 0)');
    botAo.addColorStop(1, 'rgba(4, 5, 6, 0.62)');
    aw.fillStyle = botAo;
    aw.fillRect(0, 452, 512, 60);
  }
  const apartmentWallMap = track(toTexture(awC, 4, 1, true));

  // 7. Water-Stained Worn Crimson Carpet (lower horror floors)
  const [rcC, rc] = makeCanvas(256, 256);
  {
    const rng = seededRand(707);
    rc.fillStyle = '#4e1b1f';
    rc.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 4200; i++) {
      const x = rng() * 256;
      const y = rng() * 256;
      rc.fillStyle = rng() > 0.5 ? 'rgba(112, 30, 34, 0.35)' : 'rgba(26, 8, 10, 0.42)';
      rc.fillRect(x, y, 2, 2);
    }
    const center = rc.createLinearGradient(0, 0, 256, 0);
    center.addColorStop(0, 'rgba(20, 8, 8, 0.55)');
    center.addColorStop(0.5, 'rgba(12, 5, 5, 0.14)');
    center.addColorStop(1, 'rgba(20, 8, 8, 0.55)');
    rc.fillStyle = center;
    rc.fillRect(0, 0, 256, 256);
    rc.fillStyle = 'rgba(166, 122, 48, 0.4)';
    rc.fillRect(14, 0, 6, 256);
    rc.fillRect(236, 0, 6, 256);
  }
  const redCarpetMap = track(toTexture(rcC, 1, 6, true));

  // 8. Heavy Apartment Door Texture
  const [wdC, wd] = makeCanvas(256, 512);
  {
    const rng = seededRand(808);
    wd.fillStyle = '#4c3c30';
    wd.fillRect(0, 0, 256, 512);
    for (let x = 0; x < 256; x += 2) {
      wd.fillStyle = rng() > 0.5 ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.08)';
      wd.fillRect(x, 0, 1, 512);
    }
    wd.strokeStyle = '#241b14';
    wd.lineWidth = 8;
    wd.strokeRect(24, 34, 208, 190);
    wd.strokeRect(24, 260, 208, 210);
    wd.fillStyle = '#09090b';
    wd.beginPath();
    wd.arc(128, 145, 7, 0, Math.PI * 2);
    wd.fill();
    wd.fillStyle = '#c4a45c';
    wd.beginPath();
    wd.arc(204, 265, 11, 0, Math.PI * 2);
    wd.fill();
  }
  const woodDoorMap = track(toTexture(wdC, 1, 1, true));

  // 9. Grimy Ceiling Concrete
  const [ccC, cc] = makeCanvas(256, 256);
  {
    const rng = seededRand(909);
    cc.fillStyle = '#3b3d3b';
    cc.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 3000; i++) {
      const v = Math.floor(42 + rng() * 36);
      cc.fillStyle = `rgba(${v},${v},${v},0.32)`;
      cc.fillRect(rng() * 256, rng() * 256, 3, 3);
    }
  }
  const ceilingConcreteMap = track(toTexture(ccC, 2, 5, true));

  // 10. High-Res Uncanny Human & Horror Face Textures (256x256)
  const makeBaseFace = (skin: string, feminine: boolean): [HTMLCanvasElement, CanvasRenderingContext2D] => {
    const [c, ctx] = makeCanvas(256, 256);
    ctx.fillStyle = skin;
    ctx.fillRect(0, 0, 256, 256);

    // Subtle cheek / brow / forehead shading for realistic 3D head volume
    const brow = ctx.createLinearGradient(0, 62, 0, 130);
    brow.addColorStop(0, 'rgba(20, 14, 12, 0.35)');
    brow.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = brow;
    ctx.fillRect(0, 62, 256, 68);

    // Eye socket ambient occlusion
    for (const ex of [92, 164]) {
      const sg = ctx.createRadialGradient(ex, 108, 4, ex, 108, 28);
      sg.addColorStop(0, 'rgba(18, 12, 10, 0.65)');
      sg.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = sg;
      ctx.fillRect(ex - 28, 80, 56, 56);

      // Sclera & dark iris
      ctx.fillStyle = '#d6d2cc';
      ctx.beginPath();
      ctx.ellipse(ex, 108, 13, 7, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#181412';
      ctx.beginPath();
      ctx.arc(ex, 108, 5.5, 0, Math.PI * 2);
      ctx.fill();
    }

    // Eyebrows
    ctx.strokeStyle = '#1e1a18';
    ctx.lineWidth = feminine ? 4 : 6;
    ctx.beginPath();
    ctx.moveTo(74, 92);
    ctx.lineTo(108, 94);
    ctx.moveTo(148, 94);
    ctx.lineTo(182, 92);
    ctx.stroke();

    // Nose shadow
    ctx.fillStyle = 'rgba(60, 42, 34, 0.42)';
    ctx.beginPath();
    ctx.moveTo(128, 108);
    ctx.lineTo(118, 150);
    ctx.lineTo(138, 150);
    ctx.closePath();
    ctx.fill();

    // Natural somber lips
    ctx.fillStyle = feminine ? '#7d4d4c' : '#785751';
    ctx.beginPath();
    ctx.ellipse(128, 178, 22, 5.5, 0, 0, Math.PI * 2);
    ctx.fill();

    return [c, ctx];
  };

  const [hfM] = makeBaseFace('#cbb5a3', false);
  const [hfF] = makeBaseFace('#cfc0b4', true);

  // Spiral Mimic (hypnotic Uzumaki cavity)
  const [spC, sp] = makeCanvas(256, 256);
  {
    sp.fillStyle = '#c4b4a6';
    sp.fillRect(0, 0, 256, 256);
    sp.fillStyle = '#050406';
    sp.beginPath();
    sp.arc(128, 128, 92, 0, Math.PI * 2);
    sp.fill();
    sp.strokeStyle = '#d4d4d8';
    sp.lineWidth = 7;
    sp.beginPath();
    for (let a = 0; a < Math.PI * 10; a += 0.14) {
      const r = a * 2.85;
      const px = 128 + Math.cos(a) * r;
      const py = 128 + Math.sin(a) * r;
      if (a === 0) sp.moveTo(px, py);
      else sp.lineTo(px, py);
    }
    sp.stroke();
    sp.fillStyle = 'rgba(130, 18, 22, 0.35)';
    sp.beginPath();
    sp.arc(128, 128, 24, 0, Math.PI * 2);
    sp.fill();
  }

  // Veil Mimic (high-contrast screaming open-jaw woman)
  const [vlC, vl] = makeBaseFace('#b9afa6', true);
  {
    // Deep sunken black sockets with wet crimson pinpoint glare
    for (const ex of [92, 164]) {
      vl.fillStyle = '#050304';
      vl.beginPath();
      vl.ellipse(ex, 106, 18, 20, 0, 0, Math.PI * 2);
      vl.fill();
      vl.fillStyle = '#ef4444';
      vl.beginPath();
      vl.arc(ex, 106, 2.8, 0, Math.PI * 2);
      vl.fill();
      vl.fillStyle = 'rgba(255,255,255,0.65)';
      vl.beginPath();
      vl.arc(ex - 2, 104, 1.3, 0, Math.PI * 2);
      vl.fill();
    }
    // Torn cheek gore streaks
    vl.strokeStyle = 'rgba(92, 10, 14, 0.65)';
    vl.lineWidth = 4;
    vl.beginPath();
    vl.moveTo(96, 145);
    vl.lineTo(100, 178);
    vl.moveTo(160, 145);
    vl.lineTo(156, 178);
    vl.stroke();
    // Cavernous unhinged screaming mouth + jagged upper teeth
    vl.fillStyle = '#2d0608';
    vl.beginPath();
    vl.ellipse(128, 182, 34, 56, 0, 0, Math.PI * 2);
    vl.fill();
    vl.fillStyle = '#040203';
    vl.beginPath();
    vl.ellipse(128, 184, 24, 46, 0, 0, Math.PI * 2);
    vl.fill();
    vl.fillStyle = '#dcd4c4';
    for (let tx = 108; tx <= 148; tx += 8) {
      vl.beginPath();
      vl.moveTo(tx - 3, 142);
      vl.lineTo(tx + 3, 142);
      vl.lineTo(tx, 152 + ((tx / 8) % 2) * 3);
      vl.closePath();
      vl.fill();
    }
  }

  // Brain Mimic (rolled white eyes + bloody cortical fissures)
  const [brC, br] = makeBaseFace('#b5a398', false);
  {
    for (const ex of [92, 164]) {
      const sg = br.createRadialGradient(ex, 108, 6, ex, 108, 24);
      sg.addColorStop(0, 'rgba(60, 6, 10, 0.85)');
      sg.addColorStop(1, 'rgba(0,0,0,0)');
      br.fillStyle = sg;
      br.fillRect(ex - 24, 84, 48, 48);

      br.fillStyle = '#f8fafc';
      br.beginPath();
      br.ellipse(ex, 108, 16, 13, 0, 0, Math.PI * 2);
      br.fill();
      br.fillStyle = '#991b1b';
      br.beginPath();
      br.arc(ex, 101, 3.2, 0, Math.PI * 2);
      br.fill();
    }
    br.fillStyle = '#7f1d1d';
    br.fillRect(0, 0, 256, 76);
    br.strokeStyle = '#3c0b10';
    br.lineWidth = 5;
    for (let x = 20; x < 240; x += 26) {
      br.beginPath();
      br.moveTo(x, 8);
      br.bezierCurveTo(x - 14, 34, x + 16, 48, x, 76);
      br.stroke();
    }
    br.fillStyle = 'rgba(255, 220, 210, 0.25)';
    br.fillRect(10, 18, 236, 4);
  }

  // Broken Neck (dead wide staring eyes & slack darkened mouth)
  const [bnC, bn] = makeBaseFace('#a59e96', false);
  {
    for (const ex of [92, 164]) {
      bn.fillStyle = '#070506';
      bn.beginPath();
      bn.ellipse(ex, 108, 17, 17, 0, 0, Math.PI * 2);
      bn.fill();
      bn.fillStyle = '#f8fafc';
      bn.beginPath();
      bn.arc(ex, 108, 3.2, 0, Math.PI * 2);
      bn.fill();
    }
    bn.fillStyle = '#120405';
    bn.beginPath();
    bn.ellipse(128, 184, 26, 22, 0, 0, Math.PI * 2);
    bn.fill();
    bn.fillStyle = '#3b0a0e';
    bn.fillRect(112, 168, 32, 6);
  }

  // Burlap Sack Head
  const [skC, sk] = makeCanvas(256, 256);
  {
    const rng = seededRand(1212);
    sk.fillStyle = '#8b7254';
    sk.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 256; i += 6) {
      sk.fillStyle = 'rgba(42, 30, 18, 0.28)';
      sk.fillRect(i, 0, 2, 256);
      sk.fillRect(0, i, 256, 2);
    }
    for (let i = 0; i < 14; i++) {
      sk.fillStyle = 'rgba(48, 16, 10, 0.28)';
      sk.beginPath();
      sk.ellipse(rng() * 256, rng() * 256, 18 + rng() * 24, 14 + rng() * 22, 0, 0, Math.PI * 2);
      sk.fill();
    }
    sk.fillStyle = '#070504';
    sk.beginPath();
    sk.ellipse(90, 118, 20, 24, 0.15, 0, Math.PI * 2);
    sk.ellipse(166, 122, 19, 22, -0.2, 0, Math.PI * 2);
    sk.fill();
  }

  // Boilerman Rusted Iron Welder Mask
  const [bmC, bm] = makeCanvas(256, 256);
  {
    bm.fillStyle = '#342f2a';
    bm.fillRect(0, 0, 256, 256);
    bm.fillStyle = '#6b3319';
    bm.fillRect(0, 156, 256, 100);
    bm.strokeStyle = '#0e0c0a';
    bm.lineWidth = 8;
    bm.strokeRect(42, 74, 172, 64);
    bm.fillStyle = '#050507';
    bm.fillRect(54, 86, 62, 40);
    bm.fillRect(140, 86, 62, 40);
    // Faint dirty amber eye glints inside welder slit
    bm.fillStyle = 'rgba(220, 90, 30, 0.65)';
    bm.beginPath();
    bm.arc(85, 106, 4.5, 0, Math.PI * 2);
    bm.arc(171, 106, 4.5, 0, Math.PI * 2);
    bm.fill();
    for (let x = 76; x <= 180; x += 20) {
      bm.fillStyle = '#080706';
      bm.fillRect(x, 170, 8, 54);
    }
  }

  // Monster Pale Horror Face (high-contrast close-up jumpscare face)
  const [mpC, mp] = makeBaseFace('#c2bcb2', true);
  {
    for (const ex of [92, 164]) {
      mp.fillStyle = '#050304';
      mp.beginPath();
      mp.ellipse(ex, 108, 21, 22, 0, 0, Math.PI * 2);
      mp.fill();
      mp.fillStyle = '#ef4444';
      mp.beginPath();
      mp.arc(ex, 108, 3.6, 0, Math.PI * 2);
      mp.fill();
      mp.fillStyle = '#ffffff';
      mp.beginPath();
      mp.arc(ex - 2, 105, 1.4, 0, Math.PI * 2);
      mp.fill();
    }
    mp.fillStyle = '#200507';
    mp.beginPath();
    mp.ellipse(128, 184, 34, 42, 0, 0, Math.PI * 2);
    mp.fill();
    mp.fillStyle = '#050203';
    mp.beginPath();
    mp.ellipse(128, 186, 26, 33, 0, 0, Math.PI * 2);
    mp.fill();
    mp.fillStyle = '#e5dcc8';
    for (let tx = 106; tx <= 150; tx += 9) {
      mp.fillRect(tx - 2.5, 152, 5, 10);
      mp.fillRect(tx - 2.5, 206, 5, 8);
    }
  }

  // 12. Transparent Industrial Wired Safety Glass (elevator door windows)
  const [wgC, wg] = makeCanvas(256, 512);
  {
    const rng = seededRand(1313);
    wg.clearRect(0, 0, 256, 512);
    // Subtle translucent cool glass tint (~85% clear!)
    wg.fillStyle = 'rgba(170, 198, 192, 0.14)';
    wg.fillRect(0, 0, 256, 512);

    // 45° diamond industrial wire-mesh grid
    wg.strokeStyle = 'rgba(28, 34, 36, 0.46)';
    wg.lineWidth = 1.3;
    const step = 22;
    wg.beginPath();
    for (let k = -512; k <= 768; k += step) {
      wg.moveTo(k, 0);
      wg.lineTo(k + 512, 512);
      wg.moveTo(k, 512);
      wg.lineTo(k + 512, 0);
    }
    wg.stroke();

    // Subtle vertical diagonal glare reflection streak
    const glare = wg.createLinearGradient(0, 0, 256, 280);
    glare.addColorStop(0.2, 'rgba(220, 236, 232, 0)');
    glare.addColorStop(0.45, 'rgba(220, 236, 232, 0.10)');
    glare.addColorStop(0.58, 'rgba(220, 236, 232, 0)');
    wg.fillStyle = glare;
    wg.fillRect(0, 0, 256, 512);

    // Faint condensation & smudge spots
    for (let i = 0; i < 8; i++) {
      const sx = 24 + rng() * 208;
      const sy = 36 + rng() * 440;
      const rad = 28 + rng() * 52;
      const sg = wg.createRadialGradient(sx, sy, 2, sx, sy, rad);
      sg.addColorStop(0, 'rgba(210, 222, 218, 0.08)');
      sg.addColorStop(1, 'rgba(210, 222, 218, 0)');
      wg.fillStyle = sg;
      wg.fillRect(sx - rad, sy - rad, rad * 2, rad * 2);
    }

    // Dark rubber seal perimeter bezel vignette
    wg.strokeStyle = 'rgba(10, 12, 14, 0.68)';
    wg.lineWidth = 24;
    wg.strokeRect(0, 0, 256, 512);
  }
  const wiredGlassMap = track(toTexture(wgC, 1, 1, true));
  wiredGlassMap.wrapS = THREE.ClampToEdgeWrapping;
  wiredGlassMap.wrapT = THREE.ClampToEdgeWrapping;

  // 13. Woven Cloth Fabric Bump Map (gives coats/pants tactile weave & wrinkle depth)
  const [fbC, fb] = makeCanvas(128, 128);
  {
    const rng = seededRand(1414);
    const img = fb.createImageData(128, 128);
    for (let y = 0; y < 128; y++) {
      const fold = Math.sin(y * 0.2) * 8;
      for (let x = 0; x < 128; x++) {
        const weave = ((x + y) % 2 === 0 ? 10 : -10) + Math.sin(x * 0.15) * 6;
        const v = Math.floor(Math.max(92, Math.min(168, 128 + weave + fold + (rng() - 0.5) * 14)));
        const idx = (y * 128 + x) * 4;
        img.data[idx] = v;
        img.data[idx + 1] = v;
        img.data[idx + 2] = v;
        img.data[idx + 3] = 255;
      }
    }
    fb.putImageData(img, 0, 0);
  }
  const fabricBump = track(toTexture(fbC, 4, 4, false));

  // 14. Soft Grounded Contact AO Shadow Blob (anchors actor feet to wet concrete)
  const [csC, cs] = makeCanvas(128, 128);
  {
    cs.clearRect(0, 0, 128, 128);
    const cg = cs.createRadialGradient(64, 64, 4, 64, 64, 60);
    cg.addColorStop(0, 'rgba(0, 0, 0, 0.85)');
    cg.addColorStop(0.45, 'rgba(0, 0, 0, 0.42)');
    cg.addColorStop(1, 'rgba(0, 0, 0, 0)');
    cs.fillStyle = cg;
    cs.fillRect(0, 0, 128, 128);
  }
  const contactShadowMap = track(toTexture(csC, 1, 1, true));
  contactShadowMap.wrapS = THREE.ClampToEdgeWrapping;
  contactShadowMap.wrapT = THREE.ClampToEdgeWrapping;

  // 15. Dark Concrete Elevator Shaft Wall (seen scrolling through transparent glass doors during descent)
  const [swC, sw] = makeCanvas(256, 512);
  {
    const rng = seededRand(1515);
    sw.fillStyle = '#141618';
    sw.fillRect(0, 0, 256, 512);
    for (let i = 0; i < 3600; i++) {
      const v = Math.floor(14 + rng() * 24);
      sw.fillStyle = `rgba(${v},${v + 1},${v + 2},0.45)`;
      sw.fillRect(rng() * 256, rng() * 512, 2, 2);
    }
    // Vertical rust & oil drips
    for (let i = 0; i < 28; i++) {
      sw.fillStyle = `rgba(52, 34, 22, ${0.15 + rng() * 0.28})`;
      sw.fillRect(rng() * 256, 0, 2 + rng() * 8, 512);
    }
    // Heavy horizontal concrete slab beams every 256px (visible passing floors!)
    for (const by of [0, 256]) {
      sw.fillStyle = '#2d3135';
      sw.fillRect(0, by, 256, 26);
      sw.fillStyle = '#090a0b';
      sw.fillRect(0, by + 26, 256, 12);
      sw.fillStyle = 'rgba(130, 138, 144, 0.25)';
      sw.fillRect(0, by, 256, 3);
    }
  }
  const shaftWallMap = track(toTexture(swC, 1, 2, true));

  // Dynamic 7-Segment Amber LED Display Texture
  const [ledCanvas, ledCtx] = makeCanvas(192, 96);
  const ledTexture = track(toTexture(ledCanvas, 1, 1, true));
  ledTexture.wrapS = THREE.ClampToEdgeWrapping;
  ledTexture.wrapT = THREE.ClampToEdgeWrapping;

  let lastLedKey = '';
  const updateLed = (text: string, alert = false): void => {
    const key = `${text}|${alert ? 1 : 0}`;
    if (key === lastLedKey) return;
    lastLedKey = key;

    ledCtx.fillStyle = '#0a0908';
    ledCtx.fillRect(0, 0, 192, 96);

    ledCtx.font = '700 68px ui-monospace, Menlo, monospace';
    ledCtx.textAlign = 'center';
    ledCtx.textBaseline = 'middle';
    ledCtx.fillStyle = 'rgba(72, 46, 20, 0.22)';
    ledCtx.fillText('88', 96, 51);

    ledCtx.fillStyle = alert ? '#ef4444' : '#e6aa52';
    ledCtx.fillText(text, 96, 51);
    ledTexture.needsUpdate = true;
  };
  updateLed('50', false);

  // 11. Procedural Equirectangular Environment Reflection Map (gives stainless steel & wet floor realistic sheen)
  const [envC, envCtx] = makeCanvas(128, 64);
  {
    const eg = envCtx.createLinearGradient(0, 0, 0, 64);
    eg.addColorStop(0.0, '#c2d4cd');
    eg.addColorStop(0.18, '#7d8e8a');
    eg.addColorStop(0.45, '#464d4e');
    eg.addColorStop(0.55, '#584c3e');
    eg.addColorStop(1.0, '#1e2120');
    envCtx.fillStyle = eg;
    envCtx.fillRect(0, 0, 128, 64);

    envCtx.fillStyle = 'rgba(240, 250, 246, 0.9)';
    envCtx.fillRect(20, 4, 24, 5);
    envCtx.fillRect(84, 4, 24, 5);
    envCtx.fillStyle = 'rgba(245, 175, 72, 0.8)';
    envCtx.fillRect(60, 26, 8, 6);
  }
  const envTexture = track(toTexture(envC, 1, 1, true));
  envTexture.mapping = THREE.EquirectangularReflectionMapping;
  envTexture.wrapS = THREE.RepeatWrapping;
  envTexture.wrapT = THREE.ClampToEdgeWrapping;

  // 12. Soft Radial Light Halo (additive glow around light fixtures & indicator LEDs)
  const [haloC, haloCtx] = makeCanvas(128, 128);
  {
    const g = haloCtx.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0.0, 'rgba(255, 255, 255, 1.0)');
    g.addColorStop(0.14, 'rgba(255, 255, 255, 0.72)');
    g.addColorStop(0.36, 'rgba(255, 255, 255, 0.24)');
    g.addColorStop(0.68, 'rgba(255, 255, 255, 0.045)');
    g.addColorStop(1.0, 'rgba(255, 255, 255, 0.0)');
    haloCtx.fillStyle = g;
    haloCtx.fillRect(0, 0, 128, 128);
  }
  const lightHaloMap = track(toTexture(haloC, 1, 1, true));
  lightHaloMap.wrapS = THREE.ClampToEdgeWrapping;
  lightHaloMap.wrapT = THREE.ClampToEdgeWrapping;

  // 13. Soft Atmospheric Mist Puff (seamless borderless cloud for drifting corridor haze planes)
  const [mistC, mistCtx] = makeCanvas(256, 256);
  {
    const rng = seededRand(909);
    mistCtx.clearRect(0, 0, 256, 256);
    for (let i = 0; i < 18; i++) {
      const cx = 64 + rng() * 128;
      const cy = 64 + rng() * 128;
      const r = 38 + rng() * 54;
      const alpha = 0.09 + rng() * 0.09;
      const mg = mistCtx.createRadialGradient(cx, cy, r * 0.08, cx, cy, r);
      mg.addColorStop(0, `rgba(215, 226, 224, ${alpha})`);
      mg.addColorStop(0.55, `rgba(182, 198, 196, ${alpha * 0.45})`);
      mg.addColorStop(1, 'rgba(182, 198, 196, 0)');
      mistCtx.fillStyle = mg;
      mistCtx.beginPath();
      mistCtx.arc(cx, cy, r, 0, Math.PI * 2);
      mistCtx.fill();
    }
    // Enforce smooth zero-alpha border fade so plane edges are never visible
    mistCtx.globalCompositeOperation = 'destination-in';
    const mask = mistCtx.createRadialGradient(128, 128, 28, 128, 128, 124);
    mask.addColorStop(0, 'rgba(255,255,255,1)');
    mask.addColorStop(0.65, 'rgba(255,255,255,0.65)');
    mask.addColorStop(1, 'rgba(255,255,255,0)');
    mistCtx.fillStyle = mask;
    mistCtx.fillRect(0, 0, 256, 256);
    mistCtx.globalCompositeOperation = 'source-over';
  }
  const mistPuffMap = track(toTexture(mistC, 1, 1, true));
  mistPuffMap.wrapS = THREE.ClampToEdgeWrapping;
  mistPuffMap.wrapT = THREE.ClampToEdgeWrapping;

  return {
    peelingWallMap,
    peelingWallBump,
    rustedSteelMap,
    rustedSteelRough,
    doorSteelMap,
    wetConcreteMap,
    wetConcreteRough,
    wetConcreteBump,
    corridorWallMap,
    corridorWallBump,
    apartmentWallMap,
    redCarpetMap,
    woodDoorMap,
    ceilingConcreteMap,
    wiredGlassMap,
    fabricBump,
    contactShadowMap,
    shaftWallMap,
    faces: {
      human: track(toTexture(hfM, 1, 1, true)),
      humanFemale: track(toTexture(hfF, 1, 1, true)),
      spiral: track(toTexture(spC, 1, 1, true)),
      veil: track(toTexture(vlC, 1, 1, true)),
      brain: track(toTexture(brC, 1, 1, true)),
      brokenNeck: track(toTexture(bnC, 1, 1, true)),
      sack: track(toTexture(skC, 1, 1, true)),
      boilerman: track(toTexture(bmC, 1, 1, true)),
      monsterPale: track(toTexture(mpC, 1, 1, true))
    },
    ledCanvas,
    ledTexture,
    envTexture,
    lightHaloMap,
    mistPuffMap,
    updateLed,
    dispose: () => {
      for (const tex of created) tex.dispose();
    }
  };
}
