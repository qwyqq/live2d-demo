/* Live2D Studio Pro Extras:
 * - Wardrobe (3 full-body outfits + articulated arms), Accessories, Hair Dye
 * - Real-time Webcam AI Face + Upper-Body Pose Tracking (MediaPipe FaceLandmarker + PoseLandmarker + One-Euro Filter + Offline Fallback)
 * - Live Skeleton PiP Overlay, Mic Lip-Sync, Head-Pat Interaction, Idle-Skipping 2D Particle FX, Snapshot Export. */
(function () {
  'use strict';
  const api = window.live2d;
  if (!api) return;
  const $ = (s) => document.querySelector(s);
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const tStr = (k) => {
    const lang = api.state.lang || 'zh';
    const d = (window.__I18N__ && window.__I18N__[lang]) || {};
    return d[k] || k;
  };

  // ---------------------------------------------------------------- One-Euro Adaptive Filter (VTube Studio standard!)
  function makeOneEuro(minCutoff = 1.4, beta = 0.08, dCutoff = 1.0) {
    let xPrev = null, dxPrev = 0;
    const alpha = (cutoff, dt) => { const tau = 1 / (2 * Math.PI * cutoff); return 1 / (1 + tau / Math.max(dt, 1e-4)); };
    return {
      reset() { xPrev = null; dxPrev = 0; },
      filter(x, dt) {
        if (xPrev === null) { xPrev = x; dxPrev = 0; return x; }
        const dx = (x - xPrev) / Math.max(dt, 1e-4);
        const edx = dxPrev + alpha(dCutoff, dt) * (dx - dxPrev);
        dxPrev = edx;
        const cutoff = minCutoff + beta * Math.abs(edx);
        const out = xPrev + alpha(cutoff, dt) * (x - xPrev);
        xPrev = out;
        return out;
      },
    };
  }

  // ---------------------------------------------------------------- Toast & Mood Bubble
  let toastTimer = null;
  function showToast(msg, ms = 2200) {
    const el = $('#toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), ms);
  }

  let bubbleEnabled = true, bubbleTimer = null, bubbleVisible = false;
  const bubbleEl = $('#bubble');
  function positionBubble() {
    if (!bubbleEl || !bubbleVisible || !api.ready) return;
    const hb = api.headBox();
    const x = clamp(hb.x + hb.w * 0.78, 24, window.innerWidth - 220);
    const y = clamp(hb.y + hb.h * 0.14, 72, window.innerHeight - 60);
    bubbleEl.style.left = x + 'px';
    bubbleEl.style.top = y + 'px';
  }
  function showMoodBubble(key) {
    if (!bubbleEnabled || !bubbleEl || api.state.explode > 0.1) return;
    const lang = api.state.lang || 'zh';
    const d = (window.__I18N__ && window.__I18N__[lang] && window.__I18N__[lang].mood) || {};
    const list = d[key];
    if (!list || !list.length) return;
    bubbleEl.textContent = list[Math.floor(Math.random() * list.length)];
    bubbleVisible = true;
    positionBubble();
    bubbleEl.classList.add('show');
    clearTimeout(bubbleTimer);
    bubbleTimer = setTimeout(() => {
      bubbleVisible = false;
      bubbleEl.classList.remove('show');
    }, 2800);
  }
  api.onMood = showMoodBubble;
  const btnBubble = $('#btn-bubble');
  if (btnBubble) {
    btnBubble.addEventListener('click', () => {
      bubbleEnabled = !bubbleEnabled;
      btnBubble.setAttribute('aria-pressed', String(bubbleEnabled));
      if (!bubbleEnabled && bubbleEl) { bubbleVisible = false; bubbleEl.classList.remove('show'); }
    });
  }

  // ---------------------------------------------------------------- 2D Particle FX + Head-Pat (zero-cost when idle!)
  const fxCanvas = $('#fx');
  const fxCtx = fxCanvas ? fxCanvas.getContext('2d') : null;
  let fxEnabled = true, fxDirty = false;
  const particles = [];

  function resizeFx() {
    if (!fxCanvas) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    fxCanvas.width = Math.round(window.innerWidth * dpr);
    fxCanvas.height = Math.round(window.innerHeight * dpr);
    fxCanvas.style.width = window.innerWidth + 'px';
    fxCanvas.style.height = window.innerHeight + 'px';
    if (fxCtx) fxCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  resizeFx();
  window.addEventListener('resize', resizeFx);

  function spawnParticle(kind, x, y) {
    if (!fxEnabled || particles.length > 42) return;
    particles.push({
      kind,
      x: x + (Math.random() - 0.5) * 44,
      y: y + (Math.random() - 0.5) * 24,
      vx: (Math.random() - 0.5) * 28,
      vy: -(24 + Math.random() * 36),
      size: 13 + Math.random() * 10,
      rot: (Math.random() - 0.5) * 0.6,
      vrot: (Math.random() - 0.5) * 1.4,
      life: 0,
      maxLife: 1.1 + Math.random() * 0.7,
    });
    fxDirty = true;
  }

  function burstHead(kind, count = 6) {
    const hb = api.headBox();
    const cx = hb.x + hb.w * 0.5, cy = hb.y + hb.h * 0.25;
    for (let i = 0; i < count; i++) spawnParticle(kind, cx + (Math.random() - 0.5) * hb.w * 0.5, cy);
  }

  // Head-pat gesture detection
  let patLastX = null, patDir = 0, patCount = 0, patDecay = 0, patCooldown = 0;
  window.addEventListener('pointermove', (e) => {
    if (!api.ready || api.state.explode > 0.1 || e.target.id !== 'stage' ||
        (api.dragging && api.dragging !== 'head')) { patLastX = null; patCount = patDir = 0; return; }
    const hb = api.headBox();
    const inCrown = e.clientX >= hb.x + hb.w * 0.15 && e.clientX <= hb.x + hb.w * 0.85 &&
                    e.clientY >= hb.y - 10 && e.clientY <= hb.y + hb.h * 0.36;
    if (!inCrown) { patLastX = null; patDir = patCount = 0; return; }
    if (patLastX !== null) {
      const dx = e.clientX - patLastX;
      if (Math.abs(dx) > Math.max(6, hb.w * 0.055)) {
        const d = dx > 0 ? 1 : -1;
        if (patDir && d !== patDir) {
          patCount++;
          patDecay = 0.85;
          if (patCount >= 2 && patCooldown <= 0) {
            patCount = 0;
            patCooldown = 1.6;
            api.pat();
          }
        }
        patDir = d;
        patLastX = e.clientX;
      }
    } else {
      patLastX = e.clientX;
    }
  });

  let fxLast = performance.now(), ambientT = 0;
  function fxFrame(now) {
    if (document.hidden || now - fxLast < 1000 / api.state.fpsLimit - 1) {
      requestAnimationFrame(fxFrame); return;
    }
    const dt = Math.min(0.05, (now - fxLast) / 1000);
    fxLast = now;
    if (patDecay > 0) { patDecay -= dt; if (patDecay <= 0) patCount = 0; }
    if (patCooldown > 0) patCooldown -= dt;
    if (bubbleVisible) positionBubble();

    if (fxCtx) {
      if (fxEnabled && api.ready && api.state.explode < 0.1) {
        ambientT += dt;
        const ex = api.state.reactExpr || api.state.expr;
        if (ambientT > 0.55) {
          ambientT = 0;
          const hb = api.headBox();
          if (ex === 'smile') spawnParticle('sparkle', hb.x + hb.w * (0.2 + Math.random() * 0.6), hb.y + hb.h * 0.25);
          else if (ex === 'shy') spawnParticle('heart', hb.x + hb.w * (0.25 + Math.random() * 0.5), hb.y + hb.h * 0.3);
          else if (ex === 'angry' || ex === 'tsun') spawnParticle('anger', hb.x + hb.w * 0.72, hb.y + hb.h * 0.22);
          else if (ex === 'sleepy') spawnParticle('zzz', hb.x + hb.w * 0.68, hb.y + hb.h * 0.2);
        }
      }
      if (particles.length > 0 || fxDirty) {
        fxCtx.clearRect(0, 0, window.innerWidth, window.innerHeight);
        for (let i = particles.length - 1; i >= 0; i--) {
          const p = particles[i];
          p.life += dt;
          if (p.life >= p.maxLife) { particles.splice(i, 1); continue; }
          p.x += p.vx * dt; p.y += p.vy * dt; p.rot += p.vrot * dt;
          const u = p.life / p.maxLife;
          const alpha = u < 0.2 ? u / 0.2 : 1 - (u - 0.2) / 0.8;
          const scale = 0.75 + 0.35 * Math.sin(Math.min(1, u * 3) * Math.PI * 0.5);
          fxCtx.save();
          fxCtx.globalAlpha = clamp(alpha, 0, 1);
          fxCtx.translate(p.x, p.y); fxCtx.rotate(p.rot); fxCtx.scale(scale, scale);
          fxCtx.font = `700 ${Math.round(p.size)}px "Segoe UI Emoji","Apple Color Emoji",sans-serif`;
          fxCtx.textAlign = 'center'; fxCtx.textBaseline = 'middle';
          if (p.kind === 'heart') { fxCtx.fillStyle = '#ff7da4'; fxCtx.fillText('♥', 0, 0); }
          else if (p.kind === 'sparkle') { fxCtx.fillStyle = '#ffe28a'; fxCtx.fillText('✦', 0, 0); }
          else if (p.kind === 'anger') { fxCtx.fillStyle = '#ff5768'; fxCtx.fillText('💢', 0, 0); }
          else if (p.kind === 'zzz') { fxCtx.fillStyle = '#a5c8ff'; fxCtx.fillText('Z', 0, 0); }
          fxCtx.restore();
        }
        fxDirty = particles.length > 0;
      }
    }
    requestAnimationFrame(fxFrame);
  }
  requestAnimationFrame(fxFrame);

  // ---------------------------------------------------------------- Wardrobe / Acc / Hair UI
  document.querySelectorAll('#outfits button').forEach((b) => {
    b.addEventListener('click', () => {
      api.setOutfit(b.dataset.outfit);
      document.querySelectorAll('#outfits button').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
      api.hop(0.32);
      api.reactWardrobe?.('outfit');
      burstHead('sparkle', 8);
    });
  });

  document.querySelectorAll('#accs button').forEach((b) => {
    b.addEventListener('click', () => {
      const on = api.toggleAcc(b.dataset.acc);
      b.setAttribute('aria-pressed', String(on));
      api.hop(0.22);
      if (on) { api.reactWardrobe?.('acc'); burstHead('sparkle', 5); }
    });
  });

  document.querySelectorAll('#hairs button').forEach((b) => {
    b.addEventListener('click', () => {
      api.setHair(b.dataset.hair);
      document.querySelectorAll('#hairs button').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
      burstHead('sparkle', 6);
    });
  });

  const btnFx = $('#btn-fx');
  if (btnFx) {
    btnFx.addEventListener('click', () => {
      fxEnabled = !fxEnabled;
      btnFx.setAttribute('aria-pressed', String(fxEnabled));
      if (!fxEnabled) { particles.length = 0; fxDirty = true; }
    });
  }

  // ---------------------------------------------------------------- Snapshot Export
  const btnSnap = $('#btn-snap');
  if (btnSnap) {
    btnSnap.addEventListener('click', () => {
      const stage = $('#stage');
      if (!stage) return;
      const out = document.createElement('canvas');
      out.width = stage.width; out.height = stage.height;
      const ctx = out.getContext('2d');
      const bg = api.state.bg;
      if (bg === 'dark') {
        const g = ctx.createRadialGradient(out.width * 0.5, out.height * 0.3, 0, out.width * 0.5, out.height * 0.5, out.width * 0.7);
        g.addColorStop(0, '#3a2236'); g.addColorStop(0.45, '#241729'); g.addColorStop(1, '#150f1c');
        ctx.fillStyle = g; ctx.fillRect(0, 0, out.width, out.height);
      } else if (bg === 'studio') {
        ctx.fillStyle = '#f2eef7'; ctx.fillRect(0, 0, out.width, out.height);
      } else if (bg === 'green') {
        ctx.fillStyle = '#00b140'; ctx.fillRect(0, 0, out.width, out.height);
      }
      ctx.drawImage(stage, 0, 0);
      if (fxCanvas && fxEnabled && particles.length > 0) ctx.drawImage(fxCanvas, 0, 0, out.width, out.height);
      const a = document.createElement('a');
      a.download = `星野澪-Live2D-${Date.now().toString().slice(-5)}.png`;
      a.href = out.toDataURL('image/png');
      a.click();
      showToast(tStr('snap_saved'));
    });
  }

  // ---------------------------------------------------------------- Mic Lip-Sync
  // Rough formant proxy for animation only. No speech recognition or upload.
  function estimateVowel(bins, hz) {
    function peak(low, high) {
      let at = Math.ceil(low / hz);
      for (let i = at+1; i*hz < high && i < bins.length; i++) {
        if (bins[i] > bins[at]) at = i;
      }
      return at * hz;
    }
    const f1 = peak(230, 950), f2 = peak(950, 3050);
    if (f2 > 1660) return f1 < 425 ? 'I' : 'E';
    if (f1 >= 625) return 'A';
    return f1 < 395 ? 'U' : 'O';
  }
  let micStream = null, micCtx = null, micAnalyser = null, micData = null, micRaf = 0;
  const btnMic = $('#btn-mic');
  let micSession = null;
  function stopMic() {
    micSession = null;
    cancelAnimationFrame(micRaf);
    if (micStream) { micStream.getTracks().forEach((t) => t.stop()); micStream = null; }
    if (micCtx) { micCtx.close().catch(() => {}); micCtx = null; }
    micAnalyser = null; api.micLevel = 0; api.micVowel = null;
    if (btnMic) btnMic.setAttribute('aria-pressed', 'false');
  }
  async function startMic() {
    if (micSession) return;
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      const isFile = location.protocol === 'file:';
      showToast(isFile ? '直接双击 file:// 被浏览器禁止调用麦克风，请用 localhost 或 HTTPS 打开' : tStr('mic_denied'), 4200);
      return;
    }
    const session = micSession = {};
    btnMic?.setAttribute('aria-pressed', 'true');
    try {
      const input = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (micSession !== session) { input.getTracks().forEach(track => track.stop()); return; }
      micStream = input;
      input.getTracks().forEach(track => track.addEventListener("ended", () => {
        if (micSession === session) stopMic();
      }, { once: true }));
      micCtx = new (window.AudioContext || window.webkitAudioContext)();
      const src = micCtx.createMediaStreamSource(micStream);
      micAnalyser = micCtx.createAnalyser(); micAnalyser.fftSize = 2048;
      micAnalyser.smoothingTimeConstant = 0.55;
      const spectrum = new Float32Array(micAnalyser.frequencyBinCount);
      let nextSample = 0;
      src.connect(micAnalyser);
      micData = new Uint8Array(micAnalyser.fftSize);
      if (btnMic) btnMic.setAttribute('aria-pressed', 'true');
      showToast(tStr('mic_on'));
      const loop = () => {
        if (!micAnalyser) return;
        micAnalyser.getByteTimeDomainData(micData);
        let sum = 0;
        for (let i = 0; i < micData.length; i++) { const v = (micData[i] - 128) / 128; sum += v * v; }
        const rms = Math.sqrt(sum / micData.length);
        const level = clamp((rms - 0.018) * 7.5, 0, 1);
        api.micLevel = api.micLevel * 0.55 + level * 0.45;
        if (api.micLevel < 0.035) api.micVowel = null;
        else if (performance.now() >= nextSample) {
          micAnalyser.getFloatFrequencyData(spectrum);
          api.micVowel = estimateVowel(spectrum, micCtx.sampleRate / micAnalyser.fftSize);
          nextSample = performance.now() + 85;
        }
        micRaf = requestAnimationFrame(loop);
      };
      loop();
    } catch (err) {
      if (micSession !== session) return;
      stopMic(); showToast(tStr('mic_denied'));
    }
  }
  if (btnMic) btnMic.addEventListener('click', () => { if (micSession) stopMic(); else startMic(); });

  // ---------------------------------------------------------------- Webcam AI Face + Upper-Body Pose Tracking
  const btnCam = $('#btn-cam');
  const camBox = $('#cam-box');
  const camVid = $('#cam-vid');
  const camSkel = $('#cam-skel');
  const skelCtx = camSkel ? camSkel.getContext('2d') : null;
  const camStatus = $('#cam-status');
  const camStopBtn = $('#cam-stop');

  let camStream = null, camRaf = 0, faceLandmarker = null, poseLandmarker = null, aiLoading = false;
  const offC = document.createElement('canvas'); offC.width = 64; offC.height = 48;
  const offCtx = offC.getContext('2d', { willReadFrequently: true });
  let prevGray = null, baseCx = 0.5, baseCy = 0.46, baseSamples = 0, lastTrackMs = performance.now();

  // One-Euro filters for jitter-free, zero-stiffness head & arm tracking!
  const F = {
    ax: makeOneEuro(1.6, 0.14), ay: makeOneEuro(1.6, 0.14), az: makeOneEuro(1.4, 0.08),
    bx: makeOneEuro(1.2, 0.08), bz: makeOneEuro(1.2, 0.08),
    armL: makeOneEuro(2.2, 0.18), armR: makeOneEuro(2.2, 0.18),
    elbowL: makeOneEuro(2.2, 0.18), elbowR: makeOneEuro(2.2, 0.18),
    ebx: makeOneEuro(2.6, 0.16), eby: makeOneEuro(2.6, 0.16),
    mOpen: makeOneEuro(3.2, 0.22), mForm: makeOneEuro(2.0, 0.10),
  };

  // Hold brief occlusions, then release only the missing inputs to runtime springs.
  const groups = {
    face: ['ax','ay','az','ebx','eby','mOpen'],
    expression: ['eyeL','eyeR','mForm','browY','browA'],
    torso: ['bx','bz'],
    armL: ['armL'], armR: ['armR'], elbowL: ['elbowL'], elbowR: ['elbowR'],
  };
  const seen = new Map();
  function releaseMissing(now) {
    for (const [group, time] of seen) {
      if (now - time < 250) continue;
      for (const key of groups[group]) {
        delete api.camTrack.target[key];
        F[key]?.reset();
      }
      if (group === 'expression') api.camTrack.hasEyes = false;
      seen.delete(group);
    }
  }

  let camSession = null;
  function stopCam() {
    camSession = null;
    cancelAnimationFrame(camRaf);
    if (camStream) { camStream.getTracks().forEach((t) => t.stop()); camStream = null; }
    if (camVid) camVid.srcObject = null;
    if (camBox) camBox.hidden = true;
    if (btnCam) btnCam.setAttribute('aria-pressed', 'false');
    if (skelCtx) skelCtx.clearRect(0, 0, camSkel.width, camSkel.height);
    api.camTrack.active = false;
    api.camTrack.hasEyes = false;
    api.camTrack.target = {};
    seen.clear();
    prevGray = null; baseSamples = 0;
    Object.values(F).forEach((f) => f.reset());
  }

  // Offline skin-centroid + arm-height tracker (works 100% offline, holds raised hands!)
  function runOfflineTracker(dt) {
    if (!camVid || camVid.readyState < 2) return;
    offCtx.drawImage(camVid, 0, 0, 64, 48);
    const img = offCtx.getImageData(0, 0, 64, 48).data;
    let sx = 0, sy = 0, sw = 0, sxx = 0, syy = 0, sxy = 0, mouthMotion = 0;
    let lSkinY = 0, lSkinCnt = 0, rSkinY = 0, rSkinCnt = 0;
    const gray = new Uint8Array(64 * 48);

    for (let y = 0; y < 48; y++) {
      for (let x = 0; x < 64; x++) {
        const i = y * 64 + x, p = i * 4;
        const r = img[p], g = img[p + 1], b = img[p + 2];
        const l = (0.299 * r + 0.587 * g + 0.114 * b) | 0;
        gray[i] = l;
        const isSkin = r > 75 && g > 38 && b > 20 && r > g && r > b && (r - Math.min(g, b)) > 12 && Math.abs(r - g) > 8;
        if (isSkin) {
          if (x >= 18 && x <= 46) {
            const w = 1.0 - 0.35 * Math.hypot((x / 64) - 0.5, (y / 48) - 0.48);
            sx += x * w; sy += y * w; sw += w;
            sxx += x * x * w; syy += y * y * w; sxy += x * y * w;
          } else if (x > 46 && y > 4 && y < 44) {
            // Mirrored camera right edge -> screen-left arm (armL)
            lSkinY += 1 - y / 48; lSkinCnt++;
          } else if (x < 18 && y > 4 && y < 44) {
            // Mirrored camera left edge -> screen-right arm (armR)
            rSkinY += 1 - y / 48; rSkinCnt++;
          }
        }
        if (prevGray && y > 24 && y < 42 && x > 22 && x < 42) mouthMotion += Math.abs(l - prevGray[i]);
      }
    }
    prevGray = gray;
    const t = api.camTrack.target;
    if (sw > 40) {
      seen.set('face', performance.now()).set('torso', performance.now());
      const cx = (sx / sw) / 64, cy = (sy / sw) / 48;
      if (baseSamples < 14) {
        baseCx = (baseCx * baseSamples + cx) / (baseSamples + 1);
        baseCy = (baseCy * baseSamples + cy) / (baseSamples + 1);
        baseSamples++;
      } else {
        baseCx += (cx - baseCx) * 0.004;
        baseCy += (cy - baseCy) * 0.004;
      }
      const dx = clamp(-(cx - baseCx) * 5.2, -1, 1);
      const dy = clamp(-(cy - baseCy) * 5.0, -1, 1);
      const mx = sx / sw, my = sy / sw;
      const mu20 = sxx / sw - mx * mx, mu02 = syy / sw - my * my, mu11 = sxy / sw - mx * my;
      const tilt = clamp((0.5 * Math.atan2(2 * mu11, mu02 - mu20)) * (180 / Math.PI) * 0.6, -15, 15);
      t.ax = F.ax.filter(dx * 0.92, dt);
      t.ay = F.ay.filter(dy * 0.88, dt);
      t.az = F.az.filter(-tilt, dt);
      t.bx = F.bx.filter(dx * 0.5, dt);
      t.bz = F.bz.filter(dx * 0.28, dt);
      t.ebx = F.ebx.filter(clamp(dx * 0.92, -1, 1), dt);
      t.eby = F.eby.filter(clamp(dy * 0.88, -1, 1), dt);
      t.mOpen = F.mOpen.filter(clamp((mouthMotion / (20 * 18) - 6) / 18, 0, 0.8), dt);
      api.camTrack.hasEyes = false;
    }
    // Skin-blob height in left/right outer thirds holds arm up steadily when raised!
    const now = performance.now();
    for (const key of ['armL','armR','elbowL','elbowR']) seen.set(key, now);
    const rawArmL = lSkinCnt > 14 ? clamp((lSkinY / lSkinCnt) * 1.45 - 0.15, 0, 1.1) : 0;
    const rawArmR = rSkinCnt > 14 ? clamp((rSkinY / rSkinCnt) * 1.45 - 0.15, 0, 1.1) : 0;
    t.armL = F.armL.filter(rawArmL, dt);
    t.armR = F.armR.filter(rawArmR, dt);
    t.elbowL = F.elbowL.filter(rawArmL * 0.45, dt);
    t.elbowR = F.elbowR.filter(rawArmR * 0.45, dt);
  }

  function tracked(pt) {
    return pt && Number.isFinite(pt.x) && Number.isFinite(pt.y) &&
      (pt.visibility ?? 1) >= 0.4 && (pt.presence ?? 1) >= 0.4;
  }

  // Video is mirrored in CSS only. Measure in image-height units so that
  // changing camera aspect ratio doesn't change the inferred joint angle.
  function trackArm(side, shoulder, elbow, wrist, dt, now) {
    if (!tracked(shoulder) || !tracked(elbow)) return;
    const aspect = camVid.videoHeight && camVid.videoWidth ? camVid.videoWidth / camVid.videoHeight : 4 / 3;
    const scale = side === 'L' ? aspect : -aspect;
    const dx = (elbow.x - shoulder.x) * scale, dy = elbow.y - shoulder.y;
    if (Math.hypot(dx, dy) < 0.035) return;
    const angle = Math.atan2(dx, dy);
    const arm = 'arm' + side, bend = 'elbow' + side;
    // Above shoulder height, crossing the vertical must not flip the arm down.
    const lift = dy < 0 ? Math.PI / 2 : angle;
    const target = api.camTrack.target;
    target[arm] = F[arm].filter(clamp((lift - 0.14) / 1.15, -0.12, 1.18), dt);
    seen.set(arm, now);
    if (!tracked(wrist)) return;
    const fx = (wrist.x - elbow.x) * scale, fy = wrist.y - elbow.y;
    if (Math.hypot(fx, fy) < 0.025) return;
    const diff = Math.atan2(fx * dy - fy * dx, fx * dx + fy * dy);
    target[bend] = F[bend].filter(clamp(diff / 1.35, -0.8, 1), dt);
    seen.set(bend, now);
  }

  function applyMediaPipe(faceRes, poseRes, dt) {
    const t = api.camTrack.target;
    if (skelCtx) skelCtx.clearRect(0, 0, camSkel.width, camSkel.height);
    const sw = camSkel ? camSkel.width : 160, sh = camSkel ? camSkel.height : 120;

    // 1. Face landmarks & 52 blendshapes (One-Euro filtered for silky smooth head!)
    if (faceRes && faceRes.faceLandmarks && faceRes.faceLandmarks.length) {
      seen.set('face', performance.now()).set('expression', performance.now());
      const lm = faceRes.faceLandmarks[0];
      const bs = {};
      if (faceRes.faceBlendshapes && faceRes.faceBlendshapes[0]) {
        for (const c of faceRes.faceBlendshapes[0].categories) bs[c.categoryName] = c.score;
      }
      if (faceRes.facialTransformationMatrixes && faceRes.facialTransformationMatrixes[0]) {
        const m = faceRes.facialTransformationMatrixes[0].data;
        const yaw = Math.atan2(-m[8], Math.hypot(m[9], m[10]));
        const pitch = Math.asin(clamp(m[9], -1, 1));
        const roll = Math.atan2(m[1], m[5]);
        t.ax = F.ax.filter(clamp(-yaw * 2.45, -1, 1), dt);
        t.ay = F.ay.filter(clamp(pitch * 2.55, -1, 1), dt);
        t.az = F.az.filter(clamp(-roll * (180 / Math.PI) * 1.12, -18, 18), dt);
      } else {
        const nose = lm[1], lEye = lm[33], rEye = lm[263];
        const midX = (lEye.x + rEye.x) * 0.5, midY = (lEye.y + rEye.y) * 0.5;
        t.ax = F.ax.filter(clamp(-(nose.x - midX) * 14, -1, 1), dt);
        t.ay = F.ay.filter(clamp(-(nose.y - midY - 0.06) * 12, -1, 1), dt);
        t.az = F.az.filter(clamp(-Math.atan2(rEye.y - lEye.y, rEye.x - lEye.x) * (180 / Math.PI) * 1.1, -18, 18), dt);
      }
      const nose = lm[1];
      if (!tracked(poseRes?.landmarks?.[0]?.[11]) || !tracked(poseRes?.landmarks?.[0]?.[12])) {
        seen.set('torso', performance.now());
        t.bx = F.bx.filter(clamp(-(nose.x - 0.5) * 2.4, -1, 1), dt);
        t.bz = F.bz.filter(t.bx * 0.5, dt);
      }
      // Mirrored independent blink
      const blinkL = bs.eyeBlinkRight || 0, blinkR = bs.eyeBlinkLeft || 0;
      const wideL = bs.eyeWideRight || 0, wideR = bs.eyeWideLeft || 0;
      t.eyeL = clamp(1 - blinkL * 1.48 + wideL * 0.25, 0, 1.2);
      t.eyeR = clamp(1 - blinkR * 1.48 + wideR * 0.25, 0, 1.2);
      api.camTrack.hasEyes = true;

      t.ebx = F.ebx.filter(clamp(((bs.eyeLookOutLeft || 0) - (bs.eyeLookInLeft || 0)) * 1.45, -1, 1), dt);
      t.eby = F.eby.filter(clamp(((bs.eyeLookUpLeft || 0) - (bs.eyeLookDownLeft || 0)) * 1.45, -1, 1), dt);
      t.mOpen = F.mOpen.filter(clamp((bs.jawOpen || 0) * 1.7, 0, 1), dt);
      const smile = ((bs.mouthSmileLeft || 0) + (bs.mouthSmileRight || 0)) * 0.5;
      const frown = ((bs.mouthFrownLeft || 0) + (bs.mouthFrownRight || 0)) * 0.5;
      t.mForm = F.mForm.filter(clamp(0.15 + smile * 1.3 - frown * 1.2, -1, 1), dt);
      const bUp = (bs.browInnerUp || 0) * 1.35;
      const bDown = ((bs.browDownLeft || 0) + (bs.browDownRight || 0)) * 0.65;
      t.browY = clamp(bUp - bDown, -1, 1);
      t.browA = clamp(bDown * 1.2, -1, 1);

      // Draw crisp face tracking dots on mirrored PiP overlay
      if (skelCtx) {
        skelCtx.fillStyle = '#ff7d9d';
        for (const idx of [1, 33, 263, 61, 291]) {
          const pt = lm[idx];
          if (!pt) continue;
          skelCtx.beginPath();
          skelCtx.arc((1 - pt.x) * sw, pt.y * sh, 2.2, 0, Math.PI * 2);
          skelCtx.fill();
        }
      }
    }

    // 2. Real MediaPipe PoseLandmarker upper-body + arm/hand tracking!
    if (poseRes && poseRes.landmarks && poseRes.landmarks.length) {
      const p = poseRes.landmarks[0];
      const shL = p[11], shR = p[12], elL = p[13], elR = p[14], wrL = p[15], wrR = p[16];
      const now = performance.now();
      if (tracked(shL) && tracked(shR)) {
        seen.set('torso', performance.now());
        const shMidX = (shL.x + shR.x) * 0.5;
        t.bx = F.bx.filter(clamp(-(shMidX - 0.5) * 2.6, -1, 1), dt);
        t.bz = F.bz.filter(clamp(((shL.z ?? 0) - (shR.z ?? 0)) * 2.2, -1, 1), dt);
      }
      // A facing person's anatomical left appears on the right of raw video.
      trackArm('L', shL, elL, wrL, dt, now);
      trackArm('R', shR, elR, wrR, dt, now);

      // Draw glowing cyan shoulder-elbow-wrist skeleton on PiP overlay!
      if (skelCtx) {
        skelCtx.strokeStyle = '#68f0ff';
        skelCtx.lineWidth = 2;
        const line = (a, b) => {
          if (!tracked(a) || !tracked(b)) return;
          skelCtx.beginPath();
          skelCtx.moveTo((1 - a.x) * sw, a.y * sh);
          skelCtx.lineTo((1 - b.x) * sw, b.y * sh);
          skelCtx.stroke();
        };
        line(shL, shR); line(shL, elL); line(elL, wrL); line(shR, elR); line(elR, wrR);
        skelCtx.fillStyle = '#a8fbff';
        for (const pt of [shL, shR, elL, elR, wrL, wrR]) {
          if (!tracked(pt)) continue;
          skelCtx.beginPath(); skelCtx.arc((1 - pt.x) * sw, pt.y * sh, 2.8, 0, Math.PI * 2); skelCtx.fill();
        }
      }
    }
  }

  async function tryLoadMediaPipe() {
    if ((faceLandmarker && poseLandmarker) || aiLoading) return;
    aiLoading = true;
    try {
      const visionMod = await Promise.race([
        import('https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/vision_bundle.mjs'),
        new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), 8000)),
      ]);
      const { FilesetResolver, FaceLandmarker, PoseLandmarker } = visionMod;
      const fileset = await FilesetResolver.forVisionTasks('https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm');
      const [fl, pl] = await Promise.all([
        FaceLandmarker.createFromOptions(fileset, {
          baseOptions: {
            modelAssetPath: 'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task',
            delegate: 'GPU',
          },
          runningMode: 'VIDEO', numFaces: 1, outputFaceBlendshapes: true, outputFacialTransformationMatrixes: true,
        }),
        PoseLandmarker.createFromOptions(fileset, {
          baseOptions: {
            modelAssetPath: 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task',
            delegate: 'GPU',
          },
          runningMode: 'VIDEO', numPoses: 1,
        }).catch(() => null),
      ]);
      faceLandmarker = fl;
      poseLandmarker = pl;
      if (camStream && camStatus) camStatus.textContent = tStr('cam_ai');
    } catch (e) {
      if (camStream && camStatus) camStatus.textContent = tStr('cam_offline');
    } finally {
      aiLoading = false;
    }
  }

  async function startCam() {
    if (camSession) return;
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      const isFile = location.protocol === 'file:';
      showToast(isFile ? '直接双击 file:// 被浏览器禁止调用摄像头，请用 localhost 或 HTTPS 打开' : tStr('cam_denied'), 4200);
      return;
    }
    showToast(tStr('cam_loading'));
    const session = camSession = {};
    btnCam?.setAttribute('aria-pressed', 'true');
    try {
      const input = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 320 }, height: { ideal: 240 }, facingMode: 'user' },
        audio: false,
      });
      if (camSession !== session) { input.getTracks().forEach(track => track.stop()); return; }
      camStream = input;
      input.getTracks().forEach(track => track.addEventListener("ended", () => {
        if (camSession === session) stopCam();
      }, { once: true }));
      camVid.srcObject = camStream;
      await camVid.play();
      if (camSession !== session) return;
      camBox.hidden = false;
      if (btnCam) btnCam.setAttribute('aria-pressed', 'true');
      camStatus.textContent = faceLandmarker ? tStr('cam_ai') : tStr('cam_offline');
      api.camTrack.active = true;
      lastTrackMs = performance.now();
      tryLoadMediaPipe();

      let lastTs = -1;
      const loop = () => {
        if (!camStream) return;
        const now = performance.now();
        const dt = Math.min(0.1, Math.max(0.008, (now - lastTrackMs) / 1000));
        if (faceLandmarker && camVid.readyState >= 2 && camVid.currentTime !== lastTs) {
          lastTs = camVid.currentTime;
          lastTrackMs = now;
          try {
            const fRes = faceLandmarker.detectForVideo(camVid, now);
            const pRes = poseLandmarker ? poseLandmarker.detectForVideo(camVid, now) : null;
            applyMediaPipe(fRes, pRes, dt);
          } catch (e) {
            runOfflineTracker(dt);
          }
        } else if (!faceLandmarker) {
          lastTrackMs = now;
          runOfflineTracker(dt);
        }
        releaseMissing(now);
        camRaf = requestAnimationFrame(loop);
      };
      loop();
    } catch (err) {
      if (camSession !== session) return;
      stopCam();
      const name = (err && err.name) || '';
      if (name === 'NotFoundError' || name === 'DevicesNotFoundError') showToast('未检测到可用摄像头设备', 3600);
      else if (name === 'NotReadableError') showToast('摄像头正被其他软件占用', 3600);
      else showToast(tStr('cam_denied') + (name ? ` (${name})` : ''), 3600);
    }
  }

  if (btnCam) btnCam.addEventListener('click', () => { if (camSession) stopCam(); else startCam(); });
  if (camStopBtn) camStopBtn.addEventListener('click', stopCam);

  window.addEventListener('pagehide', () => { stopCam(); stopMic(); });
  api.startCam = startCam;
  api.stopCam = stopCam;
  api.burst = burstHead;
})();
