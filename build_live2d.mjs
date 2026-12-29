import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

const DIR = process.cwd();
const RAW = path.join(DIR, 'raw');
const OUT_LAYERS = path.join(DIR, 'layers');
const OUT_DEBUG = path.join(DIR, 'debug');
const OUT_DIST = path.join(DIR, 'dist');
for (const d of [OUT_LAYERS, OUT_DEBUG, OUT_DIST]) fs.mkdirSync(d, { recursive: true });

async function loadRGBA(file) {
  const { data, info } = await sharp(file).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return { data: new Uint8Array(data), w: info.width, h: info.height };
}

function idx(x, y, w) { return (y * w + x) * 4; }
function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }

/**
 * Flood-fill near-white background from image borders, then decontaminate edge pixels
 * so dark anime lineart has zero white halo on dark backgrounds.
 */
function keyWhiteBg(img, opts = {}) {
  const { w, h, data } = img;
  const out = new Uint8Array(data);
  const thr = opts.thr ?? 242;
  const satMax = opts.satMax ?? 18;
  const fillInteriorPureWhite = opts.fillInteriorPureWhite ?? false;
  const fillInteriorBelowY = opts.fillInteriorBelowY ?? null;

  const isBgCandidate = (p) => {
    const r = data[p], g = data[p + 1], b = data[p + 2];
    const mn = Math.min(r, g, b), mx = Math.max(r, g, b);
    return mn >= thr && (mx - mn) <= satMax;
  };

  const visited = new Uint8Array(w * h);
  const q = new Int32Array(w * h);
  let head = 0, tail = 0;

  const push = (x, y) => {
    const i = y * w + x;
    if (visited[i]) return;
    if (!isBgCandidate(i * 4)) return;
    visited[i] = 1;
    q[tail++] = i;
  };

  for (let x = 0; x < w; x++) { push(x, 0); push(x, h - 1); }
  for (let y = 0; y < h; y++) { push(0, y); push(w - 1, y); }

  while (head < tail) {
    const cur = q[head++];
    const cx = cur % w, cy = (cur / w) | 0;
    if (cx > 0) push(cx - 1, cy);
    if (cx < w - 1) push(cx + 1, cy);
    if (cy > 0) push(cx, cy - 1);
    if (cy < h - 1) push(cx, cy + 1);
  }

  // Optional: remove isolated interior pure-white holes (e.g. between twin-tail strands, or enclosed arm-waist/leg gaps below collar!)
  if (fillInteriorPureWhite || fillInteriorBelowY !== null) {
    const startY = fillInteriorPureWhite ? 0 : fillInteriorBelowY;
    for (let y = startY; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = y * w + x;
        if (visited[i]) continue;
        const p = i * 4;
        const r = data[p], g = data[p + 1], b = data[p + 2];
        const mn = Math.min(r, g, b), mx = Math.max(r, g, b);
        if (mn >= (fillInteriorPureWhite ? 220 : 246) && (mx - mn) <= (fillInteriorPureWhite ? 18 : 8)) {
          visited[i] = 1;
        }
      }
    }
  }

  // Distance field (up to 2px) from background for smooth anti-aliased edge decontamination
  const dist = new Uint8Array(w * h).fill(255);
  for (let i = 0; i < w * h; i++) if (visited[i]) dist[i] = 0;

  for (let pass = 1; pass <= 2; pass++) {
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const i = y * w + x;
        if (dist[i] !== 255) continue;
        if (
          dist[i - 1] === pass - 1 || dist[i + 1] === pass - 1 ||
          dist[i - w] === pass - 1 || dist[i + w] === pass - 1
        ) {
          dist[i] = pass;
        }
      }
    }
  }

  for (let i = 0; i < w * h; i++) {
    const p = i * 4;
    if (dist[i] === 0) {
      out[p + 3] = 0;
    } else if (dist[i] === 1) {
      const r = data[p], g = data[p + 1], b = data[p + 2];
      const luma = 0.299 * r + 0.587 * g + 0.114 * b;
      // Compare against nearest interior (dist >= 2) neighbor to cleanly remove white anti-alias halo
      const cx = i % w, cy = (i / w) | 0;
      let ir = 0, ig = 0, ib = 0, cnt = 0;
      for (const [dx, dy] of [[-1,0],[1,0],[0,-1],[0,1],[-1,-1],[1,-1],[-1,1],[1,1]]) {
        const nx = cx + dx, ny = cy + dy;
        if (nx >= 0 && nx < w && ny >= 0 && ny < h) {
          const ni = ny * w + nx;
          if (dist[ni] >= 2) {
            ir += data[ni * 4]; ig += data[ni * 4 + 1]; ib += data[ni * 4 + 2]; cnt++;
          }
        }
      }
      if (cnt > 0) {
        ir /= cnt; ig /= cnt; ib /= cnt;
        const inLuma = 0.299 * ir + 0.587 * ig + 0.114 * ib;
        // If interior is darker than this boundary pixel, this pixel is white-blended AA!
        if (luma > inLuma + 18 && inLuma < 220) {
          const a = clamp((255 - luma) / Math.max(10, 255 - inLuma), 0, 1);
          out[p] = Math.round(ir);
          out[p + 1] = Math.round(ig);
          out[p + 2] = Math.round(ib);
          out[p + 3] = Math.round(a * 255);
        }
      }
    }
  }

  return { data: out, w, h };
}

function getBBox(img, alphaThr = 16, region = null) {
  const { w, h, data } = img;
  const x0 = region ? Math.max(0, region.x) : 0;
  const y0 = region ? Math.max(0, region.y) : 0;
  const x1 = region ? Math.min(w, region.x + region.w) : w;
  const y1 = region ? Math.min(h, region.y + region.h) : h;
  let minX = w, minY = h, maxX = -1, maxY = -1;
  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      if (data[idx(x, y, w) + 3] >= alphaThr) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX < minX) return null;
  return { x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1 };
}

function padBox(b, pad, W, H) {
  const x = Math.max(0, b.x - pad);
  const y = Math.max(0, b.y - pad);
  const x2 = Math.min(W, b.x + b.w + pad);
  const y2 = Math.min(H, b.y + b.h + pad);
  return { x, y, w: x2 - x, h: y2 - y };
}

function cropRGBA(img, box) {
  const { w, data } = img;
  const out = new Uint8Array(box.w * box.h * 4);
  for (let y = 0; y < box.h; y++) {
    const srcStart = idx(box.x, box.y + y, w);
    const dstStart = y * box.w * 4;
    out.set(data.subarray(srcStart, srcStart + box.w * 4), dstStart);
  }
  return { data: out, w: box.w, h: box.h };
}

function compositeOver(dst, src) {
  const n = dst.w * dst.h;
  for (let i = 0; i < n; i++) {
    const p = i * 4;
    const sa = src.data[p + 3] / 255;
    if (sa <= 0) continue;
    const da = dst.data[p + 3] / 255;
    const oa = sa + da * (1 - sa);
    if (oa <= 0) continue;
    for (let c = 0; c < 3; c++) {
      dst.data[p + c] = Math.round((src.data[p + c] * sa + dst.data[p + c] * da * (1 - sa)) / oa);
    }
    dst.data[p + 3] = Math.round(oa * 255);
  }
}

async function savePNG(img, file) {
  await sharp(Buffer.from(img.data), { raw: { width: img.w, height: img.h, channels: 4 } }).png().toFile(file);
}

async function toWebPDataURI(img, box) {
  const c = cropRGBA(img, box);
  const buf = await sharp(Buffer.from(c.data), { raw: { width: c.w, height: c.h, channels: 4 } })
    .webp({ quality: 96, alphaQuality: 100, smartSubsample: false })
    .toBuffer();
  return 'data:image/webp;base64,' + buf.toString('base64');
}

// Return detached arm fragments to the torso. On the assembled torso,
// remove only tiny isolated keying artifacts, retaining separate costume details.
function cleanComponents(layer, restoreToTorso, origData) {
  const { w, h, data } = layer;
  const label = new Int32Array(w * h);
  const q = new Int32Array(w * h);
  let curLbl = 0, bestLbl = 0, bestCnt = 0;

  for (let i = 0; i < w * h; i++) {
    if (label[i] || data[i * 4 + 3] < 20) continue;
    curLbl++;
    let head = 0, tail = 0;
    label[i] = curLbl;
    q[tail++] = i;
    while (head < tail) {
      const c = q[head++];
      const cx = c % w, cy = (c / w) | 0;
      for (const [dx, dy] of [[-1,0],[1,0],[0,-1],[0,1]]) {
        const nx = cx + dx, ny = cy + dy;
        if (nx >= 0 && nx < w && ny >= 0 && ny < h) {
          const ni = ny * w + nx;
          if (!label[ni] && data[ni * 4 + 3] >= 20) {
            label[ni] = curLbl;
            q[tail++] = ni;
          }
        }
      }
    }
    if (!restoreToTorso && tail <= 12) {
      for (let n = 0; n < tail; n++) data[q[n] * 4 + 3] = 0;
    }
    if (tail > bestCnt) { bestCnt = tail; bestLbl = curLbl; }
  }

  if (!restoreToTorso) return;
  for (let i = 0; i < w * h; i++) {
    if (label[i] && label[i] !== bestLbl) {
      const p = i * 4;
      data[p + 3] = 0;
      // Restore this detached scrap (e.g. gothic skirt hem tip) back to torso!
      restoreToTorso.data[p] = origData[p];
      restoreToTorso.data[p + 1] = origData[p + 1];
      restoreToTorso.data[p + 2] = origData[p + 2];
      restoreToTorso.data[p + 3] = origData[p + 3];
    }
  }
}

/**
 * Split a full-body 756x1344 outfit into (torso, armL, armR) with ball-joint shoulder caps
 * tucked cleanly behind the torso collar/shoulder seam (z = 16..19 behind body z = 20..22),
 * so arms rotate ±65° with zero collar clipping, zero skirt distortion, and zero armpit gap!
 */
function splitBodyAndArms(img, name) {
  const { w, h, data } = img;
  const mid = Math.floor(w / 2); // 378
  const shLX = name === 'cyber' ? 286 : 280;
  const shRX = w - shLX;
  const shY = 426;


  const anchorsL = name === 'gothic'
    ? [[380, 290], [460, 286], [540, 290], [610, 280], [665, 250], [720, 224], [765, 212], [810, 204], [850, 198]]
    : name === 'cyber'
    ? [[380, 292], [460, 290], [550, 292], [610, 286], [670, 264], [725, 238], [790, 212], [840, 195]]
    : [[380, 292], [460, 288], [550, 286], [610, 280], [670, 260], [725, 240], [790, 216], [840, 198]];

  const interp = (pts, y) => {
    if (y <= pts[0][0]) return pts[0][1];
    for (let i = 1; i < pts.length; i++) {
      if (y <= pts[i][0]) {
        const t = (y - pts[i - 1][0]) / (pts[i][0] - pts[i - 1][0]);
        return pts[i - 1][1] + t * (pts[i][1] - pts[i - 1][1]);
      }
    }
    return pts[pts.length - 1][1];
  };

  const cutL = new Float32Array(h);
  const cutR = new Float32Array(h);
  for (let y = 0; y < h; y++) {
    let lx = interp(anchorsL, y);
    let rx = w - lx;
    if (y >= 510 && y <= 815) {
      let gSum = 0, gCnt = 0;
      for (let x = Math.max(0, Math.round(lx - 18)); x <= Math.min(mid - 10, Math.round(lx + 18)); x++) {
        if (data[idx(x, y, w) + 3] < 35) { gSum += x; gCnt++; }
      }
      if (gCnt >= 2) lx = gSum / gCnt;

      let rSum = 0, rCnt = 0;
      for (let x = Math.max(mid + 10, Math.round(rx - 18)); x <= Math.min(w - 1, Math.round(rx + 18)); x++) {
        if (data[idx(x, y, w) + 3] < 35) { rSum += x; rCnt++; }
      }
      if (rCnt >= 2) rx = rSum / rCnt;
    }
    cutL[y] = lx;
    cutR[y] = rx;
  }

  const torso = { data: new Uint8Array(data), w, h };
  const armL = { data: new Uint8Array(w * h * 4), w, h };
  const armR = { data: new Uint8Array(w * h * 4), w, h };



  for (let y = 378; y < Math.min(h, 830); y++) {
    const lx = cutL[y], rx = cutR[y];
    for (let x = 0; x < w; x++) {
      const p = idx(x, y, w);
      const a = data[p + 3];
      if (a === 0) continue;
      const r = data[p], g = data[p + 1], b = data[p + 2];
      const luma = 0.299 * r + 0.587 * g + 0.114 * b;
      // Skin-colored hand pixels below y=710 (outer side of skirt) always belong to arm!
      const isHandSkin = y > 710 && Math.abs(x - mid) > 155 && r > 175 && (r - b) > 14;

      // Left arm (z behind torso collar)
      if (x < mid - 20) {
        const dSh = Math.hypot(x - shLX, y - shY);
        const outsideCut = x < lx || isHandSkin;
        if (outsideCut) {
          if (!(y < 435 && x > lx - 16 && luma > 185)) {
            armL.data[p] = r; armL.data[p + 1] = g; armL.data[p + 2] = b; armL.data[p + 3] = a;
          }

        }
        if (outsideCut) {
          const isCollar = y < 445 && x > lx - 22;
          if (!isCollar && dSh > 18) torso.data[p + 3] = 0;
          else if (!isCollar && dSh > 10) torso.data[p + 3] = Math.round(a * clamp((18 - dSh) / 8, 0, 1));
        }
      }

      // Right arm
      if (x > mid + 20) {
        const dSh = Math.hypot(x - shRX, y - shY);
        const outsideCut = x > rx || isHandSkin;
        if (outsideCut) {
          if (!(y < 435 && x < rx + 16 && luma > 185)) {
            armR.data[p] = r; armR.data[p + 1] = g; armR.data[p + 2] = b; armR.data[p + 3] = a;
          }

        }
        if (outsideCut) {
          const isCollar = y < 445 && x < rx + 22;
          if (!isCollar && dSh > 18) torso.data[p + 3] = 0;
          else if (!isCollar && dSh > 10) torso.data[p + 3] = Math.round(a * clamp((18 - dSh) / 8, 0, 1));
        }
      }
    }
  }

  // Remove any detached skirt/lace scraps from armL/armR and restore them to torso!
  cleanComponents(armL, torso, data);
  cleanComponents(armR, torso, data);
  cleanComponents(torso);

  // Restore the covered half of each sleeve behind the torso. Reflect fabric
  // from inside the seam, taper toward the elbow and shade the underside.
  for (const [arm, cut, side] of [[armL, cutL, -1], [armR, cutR, 1]]) {
    const width = name === 'gothic' ? 24 : name === 'cyber' ? 28 : 31;
    for (let y = 393; y < 595; y++) {
      const edge = side < 0 ? Math.ceil(cut[y]) - 1 : Math.floor(cut[y]) + 1;
      const cap = Math.sqrt(Math.max(0, 1 - Math.pow(Math.max(0, 433 - y) / 40, 2)));
      const f = clamp((y - 465) / 130, 0, 1);
      const span = width * cap * (1 - f * f * (3 - 2 * f));
      for (let i = 1; i <= span; i++) {
        const dst = idx(edge - side * i, y, w);
        const src = idx(edge + side * (6 + Math.floor(i * 0.40)), y, w);
        const shade = 1 - 0.24 * i / width;
        for (let c = 0; c < 3; c++) arm.data[dst+c] = Math.round(arm.data[src+c] * shade);
        arm.data[dst+3] = Math.round(arm.data[src+3] * Math.min(1, span - i));
      }
    }
  }

  return { torso, armL, armR, shL: { x: shLX, y: shY }, shR: { x: shRX, y: shY } };
}

/**
 * Split dangling cheek side-locks from front_hair (864x1152) below the silver star clips
 * so they get independent spring physics & wind flutter!
 */
function splitSideLocks(frontHair) {
  const { w, h, data } = frontHair;
  const bangs = { data: new Uint8Array(data), w, h };
  const lockL = { data: new Uint8Array(w * h * 4), w, h };
  const lockR = { data: new Uint8Array(w * h * 4), w, h };
  const cutY = 468; // just below silver star hairclips!
  const mid = Math.floor(w / 2);

  for (let y = cutY - 12; y < h; y++) {
    const fLock = clamp((y - (cutY - 12)) / 18, 0, 1);
    const fBang = clamp((cutY + 10 - y) / 18, 0, 1);
    for (let x = 0; x < w; x++) {
      // Only outer cheek strands (leave center bangs untouched!)
      if (Math.abs(x - mid) < 72) continue;
      const p = idx(x, y, w);
      const a = data[p + 3];
      if (a === 0) continue;
      const target = x < mid ? lockL : lockR;
      target.data[p] = data[p];
      target.data[p + 1] = data[p + 1];
      target.data[p + 2] = data[p + 2];
      target.data[p + 3] = Math.round(a * fLock);
      bangs.data[p + 3] = Math.round(a * fBang);
    }
  }
  return { bangs, lockL, lockR };
}

async function main() {
  const master = await loadRGBA(path.join(RAW, 'master.jpg'));
  const bodyFullSailorRaw = await loadRGBA(path.join(RAW, 'full_sailor.jpg'));
  const bodyFullGothicRaw = await loadRGBA(path.join(RAW, 'full_gothic.jpg'));
  const bodyFullCyberRaw = await loadRGBA(path.join(RAW, 'full_cyber.jpg'));
  const headRaw = await loadRGBA(path.join(RAW, 'head_base.jpg'));
  const fhairRaw = await loadRGBA(path.join(RAW, 'front_hair.jpg'));
  const tailsRaw = await loadRGBA(path.join(RAW, 'twintails.jpg'));
  const exprRaw = await loadRGBA(path.join(RAW, 'expr_swap.jpg'));
  const catEarsRaw = await loadRGBA(path.join(RAW, 'acc_catears.jpg'));
  const headphonesRaw = await loadRGBA(path.join(RAW, 'acc_headphones.jpg'));
  const glassesRaw = await loadRGBA(path.join(RAW, 'acc_glasses.jpg'));

  const W = master.w, H = master.h;
  const FW = bodyFullSailorRaw.w, FH = bodyFullSailorRaw.h; // 756 x 1344 full-body canvas
  const HEAD_SCALE = 0.56, HEAD_OFF_X = 135.8, HEAD_OFF_Y = 0;
  const mapX = (x) => x * HEAD_SCALE + HEAD_OFF_X;
  const mapY = (y) => y * HEAD_SCALE + HEAD_OFF_Y;
  const mapBox = (b) => b ? ({ x: mapX(b.x), y: mapY(b.y), w: b.w * HEAD_SCALE, h: b.h * HEAD_SCALE }) : null;
  console.log(`Head canvas: ${W} x ${H} -> Full-body canvas: ${FW} x ${FH}`);

  // 1. Key backgrounds (full-body outfits at 756x1344, head/hair/accessories at 864x1152 for crisp zoom detail!)
  const body = keyWhiteBg(bodyFullSailorRaw, { thr: 244, satMax: 14, fillInteriorBelowY: 470 });
  const bodyGothic = keyWhiteBg(bodyFullGothicRaw, { thr: 244, satMax: 14, fillInteriorBelowY: 470 });
  const bodyCyber = keyWhiteBg(bodyFullCyberRaw, { thr: 244, satMax: 14, fillInteriorBelowY: 470 });
  const frontHair = keyWhiteBg(fhairRaw, { thr: 242, satMax: 18, fillInteriorPureWhite: false });
  const twintails = keyWhiteBg(tailsRaw, { thr: 242, satMax: 18, fillInteriorPureWhite: true });
  const headBase = keyWhiteBg(headRaw, { thr: 242, satMax: 18, fillInteriorPureWhite: false });
  const accCatEars = keyWhiteBg(catEarsRaw, { thr: 242, satMax: 18, fillInteriorPureWhite: false });
  const accHeadphones = keyWhiteBg(headphonesRaw, { thr: 242, satMax: 18, fillInteriorPureWhite: false });
  const accGlasses = keyWhiteBg(glassesRaw, { thr: 242, satMax: 16, fillInteriorPureWhite: false });

  // Make enclosed lens interiors of accGlasses semi-transparent glossy glass so eyes shine through!
  for (let i = 0; i < W * H; i++) {
    const p = i * 4;
    if (accGlasses.data[p + 3] === 0) continue;
    const r = accGlasses.data[p], g = accGlasses.data[p + 1], b = accGlasses.data[p + 2];
    const luma = 0.299 * r + 0.587 * g + 0.114 * b;
    // Gold rim is warm (r > b + 12) or darker (luma < 215); lens interior is pale cool white/blue (luma >= 218 && r - b < 12)
    if (luma >= 218 && (r - b) < 12) {
      const isShine = luma > 246;
      accGlasses.data[p] = isShine ? 255 : 210;
      accGlasses.data[p + 1] = isShine ? 255 : 235;
      accGlasses.data[p + 2] = 255;
      accGlasses.data[p + 3] = isShine ? 92 : 38;
    }
  }

  // Split twintails into left and right for independent spring physics
  const tailL = { data: new Uint8Array(twintails.data), w: W, h: H };
  const tailR = { data: new Uint8Array(twintails.data), w: W, h: H };
  const midX = Math.floor(W / 2);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      if (x >= midX) tailL.data[idx(x, y, W) + 3] = 0;
      if (x < midX) tailR.data[idx(x, y, W) + 3] = 0;
    }
  }

  // Find chinY in headBase: scan along x = midX from bottom up? No, neck is below chin!
  // Detect the dark chin outline along x = midX in y = [0.45H .. 0.62H]
  let chinY = Math.round(H * 0.545);
  for (let y = Math.round(H * 0.50); y < Math.round(H * 0.60); y++) {
    const p = idx(midX, y, W);
    const luma = 0.299 * headRaw.data[p] + 0.587 * headRaw.data[p + 1] + 0.114 * headRaw.data[p + 2];
    if (luma < 175) { chinY = y; break; }
  }
  console.log('Detected chinY:', chinY);

  // Trim headBase cleanly below the jawline/chin contour:
  // 1) Everything strictly below chinY + 2 is always transparent (removes entire neck/collarbone)
  for (let y = chinY + 2; y < H; y++) {
    for (let x = 0; x < W; x++) headBase.data[idx(x, y, W) + 3] = 0;
  }
  // 2) Above chinY, scan downward from y=550 to stop at the dark jawline contour so the two vertical neck edges disappear too!
  for (let x = 0; x < W; x++) {
    for (let y = 550; y <= chinY + 1; y++) {
      const p = idx(x, y, W);
      if (headBase.data[p + 3] < 120) continue;
      const luma = 0.299 * headRaw.data[p] + 0.587 * headRaw.data[p + 1] + 0.114 * headRaw.data[p + 2];
      if (luma < 165) {
        for (let yy = y + 2; yy <= chinY + 1; yy++) headBase.data[idx(x, yy, W) + 3] = 0;
        break;
      }
    }
  }

  const headBox = getBBox(headBase, 20);
  console.log('headBox:', headBox);

  // 2. Extract facial features by diffing master vs headBase (and exprRaw vs headBase)
  // First find where the eyes, brows, and mouth actually are!
  const eyeWhite = { data: new Uint8Array(W * H * 4), w: W, h: H };
  const iris = { data: new Uint8Array(W * H * 4), w: W, h: H };
  const brows = { data: new Uint8Array(W * H * 4), w: W, h: H };
  const mouthClosed = { data: new Uint8Array(W * H * 4), w: W, h: H };
  const eyesClosed = { data: new Uint8Array(W * H * 4), w: W, h: H };
  const mouthOpen = { data: new Uint8Array(W * H * 4), w: W, h: H };

  // Helper: color diff between two RGBA buffers at pixel p
  const cdiff = (a, b, p) => Math.hypot(a[p] - b[p], a[p + 1] - b[p + 1], a[p + 2] - b[p + 2]);

  // Define vertical bands relative to headBox (very reliable on symmetrical front-facing anime heads)
  const faceX0 = headBox.x + Math.round(headBox.w * 0.14);
  const faceX1 = headBox.x + Math.round(headBox.w * 0.86);

  // Scan purple iris pixels in master to locate exact eye centers (restrict to eye vertical band, robust percentiles!)
  const isPurpleIris = (r, g, b) => {
    return (b - g > 20 && (r + b) * 0.5 - g > 16 && r < 225);
  };

  let lIrisPts = [], rIrisPts = [];
  const eyeBandY0 = headBox.y + Math.round(headBox.h * 0.52);
  const eyeBandY1 = headBox.y + Math.round(headBox.h * 0.74);

  for (let y = eyeBandY0; y < eyeBandY1; y++) {
    for (let x = faceX0; x < faceX1; x++) {
      const p = idx(x, y, W);
      if (frontHair.data[p + 3] > 30) continue;
      if (isPurpleIris(master.data[p], master.data[p + 1], master.data[p + 2])) {
        if (x < midX) lIrisPts.push([x, y]);
        else rIrisPts.push([x, y]);
      }
    }
  }

  function statsOfPts(pts) {
    const xs = pts.map((p) => p[0]).sort((a, b) => a - b);
    const ys = pts.map((p) => p[1]).sort((a, b) => a - b);
    const pct = (arr, q) => arr[Math.min(arr.length - 1, Math.max(0, Math.floor(arr.length * q)))];
    const minX = pct(xs, 0.02), maxX = pct(xs, 0.98);
    const minY = pct(ys, 0.02), maxY = pct(ys, 0.98);
    const cx = (minX + maxX) / 2, cy = (minY + maxY) / 2;
    return {
      x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1,
      cx, cy,
      rx: (maxX - minX) * 0.54, ry: (maxY - minY) * 0.54
    };
  }

  const irisLStats = statsOfPts(lIrisPts);
  const irisRStats = statsOfPts(rIrisPts);
  console.log('irisL:', irisLStats);
  console.log('irisR:', irisRStats);

  const eyeCenterY = Math.round((irisLStats.cy + irisRStats.cy) / 2);
  const eyeHApprox = Math.round((irisLStats.h + irisRStats.h) / 2);

  // Define tight, surgical non-overlapping regions per feature based on detected iris centers!
  const browY0 = eyeCenterY - 70;
  const browY1 = eyeCenterY - 34;
  const eyeY0 = eyeCenterY - 32;
  const eyeY1 = eyeCenterY + 26;
  const mouthY0 = 556;
  const mouthY1 = 604;
  const mouthX0 = midX - 42;
  const mouthX1 = midX + 42;

  console.log({ browY0, browY1, eyeY0, eyeY1, mouthY0, mouthY1 });

  // Helper: check if (x, y) is within either eye's tight horizontal span
  const inEyeX = (x, pad) => Math.abs(x - irisLStats.cx) <= pad || Math.abs(x - irisRStats.cx) <= pad;

  // 1) Extract BROWS: strictly dark charcoal/indigo eyebrow strokes (rejects peach bangs shadows!)
  for (let y = browY0; y < browY1; y++) {
    for (let x = faceX0; x < faceX1; x++) {
      if (!inEyeX(x, 42)) continue;
      const p = idx(x, y, W);
      if (frontHair.data[p + 3] > 35) continue;
      if (headBase.data[p + 3] < 200) continue;
      const r = master.data[p], g = master.data[p + 1], b = master.data[p + 2];
      const mLuma = 0.299 * r + 0.587 * g + 0.114 * b;
      const hLuma = 0.299 * headRaw.data[p] + 0.587 * headRaw.data[p + 1] + 0.114 * headRaw.data[p + 2];
      // Peach hair shadows have high red (r > 175) and high r-b; real brows are dark & cool/neutral!
      if (mLuma < 155 && hLuma - mLuma > 38 && (r - b) < 35) {
        const a = clamp((155 - mLuma) / 55, 0, 1);
        brows.data[p] = r;
        brows.data[p + 1] = g;
        brows.data[p + 2] = b;
        brows.data[p + 3] = Math.round(a * 255);
      }
    }
  }

  // 2) Extract EYE_WHITE + IRIS cleanly (zero peach bangs-shadow bleed, zero purple iris ghost!)
  const eyeMask = new Float32Array(W * H);
  for (let y = eyeY0; y < eyeY1; y++) {
    for (let x = faceX0; x < faceX1; x++) {
      if (!inEyeX(x, 46)) continue;
      const p = idx(x, y, W);
      if (frontHair.data[p + 3] > 45) continue;
      if (headBase.data[p + 3] < 200) continue;
      const r = master.data[p], g = master.data[p + 1], b = master.data[p + 2];
      const mLuma = 0.299 * r + 0.587 * g + 0.114 * b;
      const d = cdiff(master.data, headRaw.data, p);
      // Reject warm peach skin/bangs shadow (r > 185 && r - b > 16): only accept dark lashes/creases, purple iris, or cool-white sclera!
      const isWarmShadow = r > 170 && (r - b) > 14 && mLuma > 155;
      if (isWarmShadow) continue;
      const bDiff = b - headRaw.data[p + 2];
      const score = Math.max(d, bDiff * 1.6);
      if (score > 16) {
        eyeMask[y * W + x] = clamp((score - 16) / 26, 0, 1);
      }
    }
  }

  // Fill interior sclera cleanly between upper and lower eye boundaries for each eye
  for (const st of [irisLStats, irisRStats]) {
    const ex0 = Math.round(st.cx - 34);
    const ex1 = Math.round(st.cx + 34);
    for (let x = ex0; x <= ex1; x++) {
      let top = -1, bot = -1;
      for (let y = eyeY0 + 6; y < eyeY1; y++) {
        if (eyeMask[y * W + x] > 0.45) { if (top < 0) top = y; bot = y; }
      }
      if (top >= 0 && bot > top + 6) {
        for (let y = top; y <= bot; y++) {
          if (frontHair.data[idx(x, y, W) + 3] <= 45) {
            eyeMask[y * W + x] = Math.max(eyeMask[y * W + x], 1.0);
          }
        }
      }
    }
  }

  // Split into IRIS (full crisp iris) and EYE_WHITE (clean ghost-free sclera + dark eyelashes)
  for (let y = eyeY0; y < eyeY1; y++) {
    for (let x = faceX0; x < faceX1; x++) {
      const a = eyeMask[y * W + x];
      if (a <= 0.01) continue;
      const p = idx(x, y, W);
      const r = master.data[p], g = master.data[p + 1], b = master.data[p + 2];
      const luma = 0.299 * r + 0.587 * g + 0.114 * b;

      const st = x < midX ? irisLStats : irisRStats;
      const dx = (x - st.cx) / (st.rx * 1.18);
      const dy = (y - st.cy) / (st.ry * 1.16);
      const ell = Math.hypot(dx, dy);

      // Upper eyelash is dark warm brown (r > b + 6, luma < 105) above iris center
      const isUpperLash = (y < st.cy - st.ry * 0.45 && luma < 115 && (r - b) > 4) || (y < st.cy - st.ry * 0.85);
      // Lower eyelash / outer eye corner dark brown outline
      const isLowerLash = (y > st.cy + st.ry * 0.92 && luma < 140 && (r - b) > 8);

      if (ell <= 1.08 && !isUpperLash && !isLowerLash) {
        // Put pixel in IRIS with smooth anti-aliased edge
        const ia = clamp((1.08 - ell) / 0.12, 0, 1) * a;
        iris.data[p] = r;
        iris.data[p + 1] = g;
        iris.data[p + 2] = b;
        iris.data[p + 3] = Math.round(ia * 255);

        // Paint 100% clean smooth sclera white underneath in EYE_WHITE (zero purple ghost ring!)
        const shadeT = clamp((y - (st.cy - st.ry * 0.9)) / (st.ry * 1.0), 0, 1);
        eyeWhite.data[p] = Math.round(226 + 27 * shadeT);
        eyeWhite.data[p + 1] = Math.round(222 + 30 * shadeT);
        eyeWhite.data[p + 2] = Math.round(234 + 20 * shadeT);
        eyeWhite.data[p + 3] = Math.round(a * 255);
      } else {
        // Eyelashes, eyelid crease, and outer sclera go into EYE_WHITE
        // Replace any remaining purple/violet iris sliver inside the sclera with clean sclera white!
        const isStrayPurpleRim = ((b - g) > 6 && (b >= r - 6) && y > st.cy - st.ry * 1.0 && y < st.cy + st.ry * 1.15 && Math.abs(x - st.cx) < st.rx * 1.35);
        if (isStrayPurpleRim) {
          const shadeT = clamp((y - (st.cy - st.ry * 0.9)) / (st.ry * 1.0), 0, 1);
          eyeWhite.data[p] = Math.round(226 + 27 * shadeT);
          eyeWhite.data[p + 1] = Math.round(222 + 30 * shadeT);
          eyeWhite.data[p + 2] = Math.round(234 + 20 * shadeT);
        } else {
          eyeWhite.data[p] = r;
          eyeWhite.data[p + 1] = g;
          eyeWhite.data[p + 2] = b;
        }
        eyeWhite.data[p + 3] = Math.round(a * 255);
      }
    }
  }

  // 3) Extract EYES_CLOSED: strictly dark curved eyelashes inside tight eye boxes (zero peach bangs shadow!)
  for (let y = eyeY0; y < eyeY1; y++) {
    for (let x = faceX0; x < faceX1; x++) {
      if (!inEyeX(x, 48)) continue;
      const p = idx(x, y, W);
      if (frontHair.data[p + 3] > 45) continue;
      if (headBase.data[p + 3] < 200) continue;
      const r = exprRaw.data[p], g = exprRaw.data[p + 1], b = exprRaw.data[p + 2];
      const luma = 0.299 * r + 0.587 * g + 0.114 * b;
      const d = cdiff(exprRaw.data, headRaw.data, p);
      // Reject warm peach hair shadows above the closed eyes
      if (luma > 180 && (r - b) > 12) continue;
      if (d > 20 && luma < 195) {
        const a = clamp((d - 20) / 38, 0, 1);
        eyesClosed.data[p] = r;
        eyesClosed.data[p + 1] = g;
        eyesClosed.data[p + 2] = b;
        eyesClosed.data[p + 3] = Math.round(a * 255);
      }
    }
  }

  // Extract MOUTH_CLOSED from master vs headBase in mouth band
  for (let y = mouthY0; y < mouthY1; y++) {
    for (let x = mouthX0; x < mouthX1; x++) {
      const p = idx(x, y, W);
      if (headBase.data[p + 3] < 200) continue;
      const d = cdiff(master.data, headRaw.data, p);
      if (d > 14) {
        const a = clamp((d - 14) / 32, 0, 1);
        mouthClosed.data[p] = master.data[p];
        mouthClosed.data[p + 1] = master.data[p + 1];
        mouthClosed.data[p + 2] = master.data[p + 2];
        mouthClosed.data[p + 3] = Math.round(a * 255);
      }
    }
  }

  // Extract MOUTH_OPEN from exprRaw vs headBase in mouth band
  for (let y = mouthY0; y < mouthY1; y++) {
    for (let x = mouthX0; x < mouthX1; x++) {
      const p = idx(x, y, W);
      if (headBase.data[p + 3] < 200) continue;
      const d = cdiff(exprRaw.data, headRaw.data, p);
      if (d > 15) {
        const a = clamp((d - 15) / 30, 0, 1);
        mouthOpen.data[p] = exprRaw.data[p];
        mouthOpen.data[p + 1] = exprRaw.data[p + 1];
        mouthOpen.data[p + 2] = exprRaw.data[p + 2];
        mouthOpen.data[p + 3] = Math.round(a * 255);
      }
    }
  }

  // Split arms for all 3 outfits & side-locks for front_hair!
  const sailorSplit = splitBodyAndArms(body, 'sailor');
  const gothicSplit = splitBodyAndArms(bodyGothic, 'gothic');
  const cyberSplit = splitBodyAndArms(bodyCyber, 'cyber');
  const hairSplit = splitSideLocks(frontHair);

  // Save individual cropped PNGs (full-body outfits & arms in 756x1344 space; head/face/hair/acc mapped into 756x1344 space)
  const partDefs = [
    { id: 'hair_tail_l', role: 'hair_tail', z: 10, img: tailL, swing: 1.55, label: { zh: '左双马尾', en: 'Left Twin-tail', ja: '左ツインテール' } },
    { id: 'hair_tail_r', role: 'hair_tail', z: 11, img: tailR, swing: 1.55, label: { zh: '右双马尾', en: 'Right Twin-tail', ja: '右ツインテール' } },
    { id: 'arm_l_sailor', role: 'arm', z: 14, img: sailorSplit.armL, fullSpace: true, outfit: 'sailor', armSide: 'L', pivot: sailorSplit.shL, label: { zh: '左臂 (水手服)', en: 'Left Arm', ja: '左腕' } },
    { id: 'arm_r_sailor', role: 'arm', z: 15, img: sailorSplit.armR, fullSpace: true, outfit: 'sailor', armSide: 'R', pivot: sailorSplit.shR, label: { zh: '右臂 (水手服)', en: 'Right Arm', ja: '右腕' } },
    { id: 'arm_l_gothic', role: 'arm', z: 16, img: gothicSplit.armL, fullSpace: true, outfit: 'gothic', armSide: 'L', pivot: gothicSplit.shL, hidden: true, label: { zh: '左臂 (哥特)', en: 'Left Arm (Gothic)', ja: '左腕' } },
    { id: 'arm_r_gothic', role: 'arm', z: 17, img: gothicSplit.armR, fullSpace: true, outfit: 'gothic', armSide: 'R', pivot: gothicSplit.shR, hidden: true, label: { zh: '右臂 (哥特)', en: 'Right Arm (Gothic)', ja: '右腕' } },
    { id: 'arm_l_cyber', role: 'arm', z: 18, img: cyberSplit.armL, fullSpace: true, outfit: 'cyber', armSide: 'L', pivot: cyberSplit.shL, hidden: true, label: { zh: '左臂 (赛博)', en: 'Left Arm (Cyber)', ja: '左腕' } },
    { id: 'arm_r_cyber', role: 'arm', z: 19, img: cyberSplit.armR, fullSpace: true, outfit: 'cyber', armSide: 'R', pivot: cyberSplit.shR, hidden: true, label: { zh: '右臂 (赛博)', en: 'Right Arm (Cyber)', ja: '右腕' } },
    { id: 'body', role: 'body', z: 20, img: sailorSplit.torso, fullSpace: true, outfit: 'sailor', label: { zh: '学院水手服', en: 'Sailor Uniform', ja: 'セーラー服' } },
    { id: 'body_gothic', role: 'body', z: 21, img: gothicSplit.torso, fullSpace: true, outfit: 'gothic', hidden: true, label: { zh: '暗夜哥特裙', en: 'Gothic Lolita', ja: 'ゴスロリ' } },
    { id: 'body_cyber', role: 'body', z: 22, img: cyberSplit.torso, fullSpace: true, outfit: 'cyber', hidden: true, label: { zh: '赛博机能风', en: 'Cyber Techwear', ja: 'サイバー風' } },
    { id: 'head_base', role: 'head_base', z: 30, img: headBase },
    { id: 'eye_white', role: 'eye_white', z: 40, img: eyeWhite },
    { id: 'iris', role: 'iris', z: 41, img: iris },
    { id: 'eyes_closed', role: 'eyes_closed', z: 42, img: eyesClosed },
    { id: 'brows', role: 'brows', z: 45, img: brows },
    { id: 'mouth_closed', role: 'mouth_closed', z: 46, img: mouthClosed },
    { id: 'mouth_open', role: 'mouth_open', z: 47, img: mouthOpen },
    { id: 'acc_glasses', role: 'accessory_head', z: 48, img: accGlasses, acc: 'glasses', hidden: true, depth: 0.62, swing: 0.08, label: { zh: '金丝眼镜', en: 'Gold Glasses', ja: '丸メガネ' } },
    { id: 'front_hair', role: 'front_hair', z: 50, img: hairSplit.bangs, swing: 0.85 },
    { id: 'side_lock_l', role: 'side_lock', z: 51, img: hairSplit.lockL, swing: 1.45, label: { zh: '左侧发', en: 'Left Side Lock', ja: '左サイド髪' } },
    { id: 'side_lock_r', role: 'side_lock', z: 52, img: hairSplit.lockR, swing: 1.45, label: { zh: '右侧发', en: 'Right Side Lock', ja: '右サイド髪' } },
    { id: 'acc_headphones', role: 'accessory_head', z: 54, img: accHeadphones, acc: 'headphones', hidden: true, depth: 0.25, swing: 0.35, label: { zh: '赛博耳机', en: 'Headphones', ja: 'ヘッドホン' } },
    { id: 'acc_catears', role: 'accessory_head', z: 55, img: accCatEars, acc: 'catears', hidden: true, depth: 0.28, swing: 0.85, label: { zh: '猫耳发箍', en: 'Cat Ears', ja: '猫耳カチューシャ' } },
  ];

  const partsOut = [];
  for (const pd of partDefs) {
    const imgW = pd.img.w, imgH = pd.img.h;
    const rawBox = getBBox(pd.img, 10);
    if (!rawBox) {
      console.warn('WARNING: empty layer', pd.id);
      continue;
    }
    const pxCrop = padBox(rawBox, 6, imgW, imgH);
    const src = await toWebPDataURI(pd.img, pxCrop);
    await savePNG(cropRGBA(pd.img, pxCrop), path.join(OUT_LAYERS, pd.id + '.png'));
    const crop = pd.fullSpace ? pxCrop : mapBox(pxCrop);
    const entry = { id: pd.id, role: pd.role, z: pd.z, crop, src };
    if (pd.swing !== undefined) entry.swing = pd.swing;
    if (pd.depth !== undefined) entry.depth = pd.depth;
    if (pd.label) entry.label = pd.label;
    if (pd.outfit) entry.outfit = pd.outfit;
    if (pd.acc) entry.acc = pd.acc;
    if (pd.armSide) entry.armSide = pd.armSide;
    if (pd.pivot) entry.pivot = pd.pivot;
    if (pd.hidden) entry.hidden = true;
    partsOut.push(entry);
    console.log(`Part ${pd.id.padEnd(15)} z=${pd.z} crop=${JSON.stringify(crop)} bytes=${src.length}`);
  }

  // Calibrate landmarks in full-body 756 x 1344 space!
  const eyeLBox = mapBox(getBBox(eyeWhite, 20, { x: 0, y: 0, w: midX, h: H }));
  const eyeRBox = mapBox(getBBox(eyeWhite, 20, { x: midX, y: 0, w: W - midX, h: H }));
  const irisLBox = mapBox(getBBox(iris, 20, { x: 0, y: 0, w: midX, h: H }));
  const irisRBox = mapBox(getBBox(iris, 20, { x: midX, y: 0, w: W - midX, h: H }));
  const browLBox = mapBox(getBBox(brows, 20, { x: 0, y: 0, w: midX, h: H }));
  const browRBox = mapBox(getBBox(brows, 20, { x: midX, y: 0, w: W - midX, h: H }));
  const mouthBox = mapBox(getBBox(mouthClosed, 20));
  const mouthOpenBox = mapBox(getBBox(mouthOpen, 20));
  const fhairBox = mapBox(getBBox(frontHair, 20));
  const backHairBox = mapBox(getBBox(twintails, 20));
  const fHeadBox = mapBox(headBox);

  const headCenter = {
    x: fHeadBox.x + fHeadBox.w * 0.5,
    y: mapY(eyeCenterY + eyeHApprox * 0.15),
  };
  const landmarks = {
    head: fHeadBox,
    headCenter,
    face: { rx: fHeadBox.w * 0.48, ry: fHeadBox.h * 0.48 },
    headPivot: { x: headCenter.x, y: mapY(chinY + 14) },
    eyeL: eyeLBox,
    eyeR: eyeRBox,
    irisL: irisLBox,
    irisR: irisRBox,
    browL: browLBox,
    browR: browRBox,
    mouth: mouthBox,
    mouthOpen: mouthOpenBox,
    neckY: mapY(chinY + 28),
    hairTop: fhairBox.y,
    frontHair: fhairBox,
    backHair: backHairBox,
    fullBody: true,
    shL: { x: 306, y: 396 },
    shR: { x: 450, y: 396 },
  };

  const model = {
    schema: 'evolink-live2d/v1',
    width: FW,
    height: FH,
    meta: {
      name: { zh: '星野 澪', en: 'Mio Hoshino', ja: '星野 澪' },
      intro: {
        zh: '24 层 Nano Banana 全身部件（独立双臂关节 + 5 条头发物理链）· 支持 3 套全身换装、配饰、发色与 AI 全身+面部动捕。',
        en: '24-layer full-body Nano Banana rig (articulated arms + 5 hair chains) · 3 outfits, accessories, hair dye & AI face+pose tracking.',
        ja: '24パーツ全身構成（独立両腕関節＋5系統髪物理）· 3着せ替え・アクセ・髪色・AI顔＋腕トラッキング対応。',
      },
      tier: 'standard',
    },
    landmarks,
    parts: partsOut,
    tuning: { headTurn: 1.05, hairSwing: 1.12, breath: 1.0 },
  };

  // Bundle self-contained dist/index.html
  const tpl = fs.readFileSync(path.join(DIR, 'viewer', 'template.html'), 'utf8');
  const i18n = fs.readFileSync(path.join(DIR, 'viewer', 'i18n.js'), 'utf8');
  const runtime = fs.readFileSync(path.join(DIR, 'viewer', 'runtime.js'), 'utf8');
  const extras = fs.readFileSync(path.join(DIR, 'viewer', 'extras.js'), 'utf8');

  const html = tpl
    .replaceAll('__TITLE__', '星野 澪 · Live2D Studio Pro Demo')
    .replace('/*__I18N__*/', () => i18n)
    .replace('/*__MODEL__*/null', () => JSON.stringify(model))
    .replace('/*__RUNTIME__*/', () => runtime)
    .replace('/*__EXTRAS__*/', () => extras);

  const outHtml = path.join(OUT_DIST, 'index.html');
  fs.writeFileSync(outHtml, html, 'utf8');
  console.log(`Built ${outHtml} (${(Buffer.byteLength(html) / 1024).toFixed(1)} KB)`);
}

main().catch((err) => { console.error(err); process.exit(1); });
