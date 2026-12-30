/* nano-banana-live2d runtime: zero-dependency WebGL 1 Live2D-style rig.
 * Reads window.__MODEL__ (rig with inlined WebP parts) and window.__I18N__.
 * Not affiliated with Live2D Inc.; no Cubism SDK is used. */
(function () {
  'use strict';
  const M = window.__MODEL__;
  const I18N = window.__I18N__;
  const L = M.landmarks;
  const W = M.width, H = M.height;
  const $ = (s) => document.querySelector(s);
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const smooth = (e0, e1, x) => { const t = clamp((x - e0) / (e1 - e0), 0, 1); return t * t * (3 - 2 * t); };
  const has = (role) => M.parts.some((p) => p.role === role);
  const T = Object.assign({ headTurn: 1, hairSwing: 1, breath: 1 }, M.tuning || {});

  // ---------------------------------------------------------------- params
  const KEYS = ['ax', 'ay', 'az', 'bx', 'bz', 'armL', 'armR', 'elbowL', 'elbowR', 'eyeL', 'eyeR', 'ebx', 'eby', 'browY', 'browA', 'mOpen', 'mForm', 'cheek'];
  const ZERO = { ax: 0, ay: 0, az: 0, bx: 0, bz: 0, armL: 0, armR: 0, elbowL: 0, elbowR: 0, eyeL: 1, eyeR: 1, ebx: 0, eby: 0, browY: 0, browA: 0, mOpen: 0, mForm: 0.15, cheek: 0 };
  // user settings (not eased): breathing amplitude, physics strength, hair sway, wind
  const S0 = { breath: 1, physics: 1, hair: 1, wind: 0, depth: 1, light: -0.65 };
  const S = Object.assign({}, S0);
  const P = Object.assign({}, ZERO);      // current (smoothed)
  const TG = Object.assign({}, ZERO);     // target
  const RATE = { ax: 7, ay: 7, az: 6, bx: 5, bz: 5, armL: 10, armR: 10, elbowL: 11, elbowR: 11, eyeL: 24, eyeR: 24, ebx: 18, eby: 18, browY: 11, browA: 11, mOpen: 26, mForm: 9, cheek: 4.5 };
  const EXPR = {
    normal: {},
    smile: { eyeL: 0, eyeR: 0, mForm: 1, cheek: 0.55, browY: 0.25 },
    tsun: { browA: 0.55, browY: -0.25, mForm: -0.55, ebx: 0.8, eby: -0.15, cheek: 0.5, az: -5, ax: 0.32, eyeL: 0.82, eyeR: 0.82 },
    wink: { eyeL: 1, eyeR: 0, mForm: 0.7, browY: 0.15, az: 6 },
    surprised: { eyeL: 1.18, eyeR: 1.18, browY: 1, mOpen: 0.55, mForm: -0.1 },
    sleepy: { eyeL: 0.32, eyeR: 0.32, browY: -0.35, mForm: 0, az: -8, ay: -0.2 },
    angry: { browA: 1, browY: -0.55, mForm: -0.8, eyeL: 0.85, eyeR: 0.85 },
    shy: { cheek: 1, eby: -0.6, ebx: 0.55, ay: -0.35, mForm: 0.35, az: 5 },
  };
  const state = {
    dimensional: true, mode: 'follow', talking: false, expr: 'normal', lang: 'en', bg: 'dark', wire: false, explode: 0, explodeTarget: 0,
    closeup: false, closeupCur: 0,
    zoom: 1, panX: 0, panY: 0, pointer: null, reactUntil: 0, reactExpr: null, auto: { blink: true, breath: true, idle: true, physics: true },
    t: 0, fps: 0, manual: {}, pin: {}, motion: null, gust: 0,
  };

  // ---------------------------------------------------------------- physics
  const spring = (k, c) => ({ x: 0, v: 0, k, c });
  const hairS = spring(42, 5.5), hairY = spring(60, 7), hop = spring(120, 9);
  // 2nd-order silky critically-damped springs for organic head & articulated arm motion (zero stiffness!)
  const hSprX = spring(42, 11.8), hSprY = spring(42, 11.8), hSprZ = spring(34, 10.2);
  const armSprL = spring(52, 9.6), armSprR = spring(52, 9.6);
  // every swinging part gets its own spring (slightly different stiffness), so strands never move in lockstep
  const SPRING_K = { back_hair: [30, 4.2], front_hair: [46, 5.5], side_lock: [32, 4], hair_tail: [24, 3.4], accessory_head: [64, 5.2], accessory_body: [38, 4.6], arm: [20, 4.4] };
  function stepSpring(s, target, dt, force = 0) {
    const a = -s.k * (s.x - target) - s.c * s.v + force;
    s.v += a * dt; s.x += s.v * dt;
  }
  let prevAx = 0, prevAy = 0, prevBx = 0, prevBz = 0;
  let blink = { next: 2, t: -1 };
  let talk = { next: 0, target: 0 };
  let look = { next: 0, x: 0, y: 0 };
  let breathPhase = 0, patUntil = 0;
  let gesture = null;
  const cloth = { hem: spring(64, 9), bow: spring(108, 12), L: spring(94, 11), R: spring(94, 11) };
  const drift = [spring(108, 13), spring(108, 13)];
  // Aperture, horizontal scale and corner lift, all relative to the drawn mouth.
  const vowels = { A: [0.99, 1.03, 0.06], I: [0.27, 1.29, 0.52],
    U: [0.34, 0.55, -0.12], E: [0.58, 1.19, 0.32], O: [0.83, 0.68, -0.16] };
  const sequence = 'AIUEO';
  let vowelIndex = 0, mouthWidth = 1, lastPat = -10, lastInput = 0, lastPoke = -10;
  let poutUntil = 0, pokeCount = 0, wasDrowsy = false, seekDone = false, sleepDone = false, leanCur = 0;
  const expression = { ...ZERO };
  Object.assign(state, { vowel: '', voice: '', affection: 0, annoyance: 0, idleAction: '', fpsLimit: 60 });
  function setVowel(name) {
    lastInput = state.t;
    state.vowel = Object.hasOwn(vowels, name) ? name : '';
    document.querySelectorAll('#vowels button').forEach(b =>
      b.setAttribute('aria-pressed', String(b.dataset.vowel === state.vowel)));
  }

  // ---------------------------------------------------------------- geometry helpers
  const hc = L.headCenter, rx = L.face.rx, ry = L.face.ry, pv = L.headPivot;
  const eyeOf = (x) => (x < hc.x ? 'L' : 'R');
  const box = { eyeL: L.eyeL, eyeR: L.eyeR };
  const center = (b) => ({ x: b.x + b.w / 2, y: b.y + b.h / 2 });
  const neckTop = L.neckY - L.head.h * 0.06;
  const neck = { dx: 0, dy: 0 };
  let breathV = 0;

  // Keep the exploded rig flat for inspection. All offsets share this blend.
  function relief() {
    return state.dimensional ? S.depth * (1 - smooth(0, 0.35, state.explode)) : 0;
  }
  function bodyXform(x, y, o) {
    const t = clamp((H - y) / Math.max(1, H - neckTop), 0, 1);
    const br = T.breath * S.breath;
    const sway = L.fullBody ? Math.pow(t, 1.55) : t * t;
    let X = x + P.bx * W * 0.024 * sway + P.bz * W * 0.012 * t;
    let Y = y - breathV * H * 0.0042 * t * br;
    const dx = X - W / 2;
    // twist: one side of the torso widens while the other narrows
    X = W / 2 + dx * (1 + breathV * 0.0038 * t * br + P.bz * 0.044 * t * Math.sign(dx) * Math.min(1, Math.abs(dx) / (W * 0.12)));
    const turn = (P.bz * 0.7 + P.ax * 0.3) * relief();
    const perspective = turn * t * clamp(dx / (W * 0.28), -1, 1);
    X -= dx * perspective * 0.065;
    Y += perspective * H * 0.012;
    o[0] = X; o[1] = Y + hop.x * (L.fullBody ? 0.55 : 1);
  }
  function headXform(x, y, depth, o, hang = false) {
    const u = (x - hc.x) / rx, v = (y - hc.y) / ry;
    const r2 = u * u + v * v;
    const bulge = 1 / (1 + 0.36 * r2);
    const k = T.headTurn;
    // Project a shallow ellipsoid. Keep the silhouette wide and compress the
    // features on the receding cheek. Use the same surface for both eyelids.
    const yaw = clamp(P.ax * k, -1.15, 1.15);
    const pitch = clamp(P.ay * k, -1.15, 1.15);
    const surface = smooth(0, 0.5, depth);
    const nose = depth === 0 ? 0.115 * Math.exp(-6 * u * u - 5 * (v - 0.28) ** 2) : 0;
    const z = bulge * (0.145 + 0.24 * depth + 0.055 * surface) + nose;
    const shorten = 1 - yaw * yaw * (0.026 + 0.058 * surface);
    const cheek = Math.min(u * u, 1.5) * (0.025 + 0.055 * surface);
    let X = hc.x + (x - hc.x) * shorten + yaw * rx * (z - cheek);
    let Y = hc.y + (y - hc.y) * (1 - pitch * pitch * 0.048)
      - (pitch + breathV * 0.03) * ry * (0.1 + 0.17 * depth) * bulge
      + ry * yaw * pitch * clamp(u, -1, 1) * 0.034;
    // Blend toward one curved surface instead of adding a second projection.
    // The iris, eyelids, brows and mouth share the same projection as the skin.
    const d = relief();
    if (d > 0) {
      const plane = hang ? depth * 0.18 - 0.09 : 0;
      const curve = Math.min(u * u, 1.4);
      const faceX = hc.x + (x - hc.x) * (1 - yaw * yaw * 0.072)
        + yaw * rx * ((0.32 + plane) * (0.82 + 0.18 * bulge) - 0.10 * curve + 0.48 * nose);
      const faceY = hc.y + (y - hc.y) * (1 - pitch * pitch * 0.035)
        - (pitch + breathV * 0.03) * ry * (0.185 + plane * 0.55) * (0.8 + 0.2 * bulge)
        + ry * yaw * pitch * clamp(u, -1, 1) * 0.018;
      X += (faceX - X) * d;
      Y += (faceY - Y) * d;
    }
    // hanging hair keeps pointing down: roll fades out with distance below the head pivot
    const g = hang ? 1 - 0.85 * clamp((y - (pv.y - ry * 0.6)) / (H * 0.22), 0, 1) : 1;
    const a = (P.az * Math.PI * g) / 180;
    // Natural neck S-curve arc when tilting head so it doesn't spin stiffly on a pin
    const arcX = Math.sin((P.az * Math.PI) / 180) * ry * 0.12;
    const dx = X - pv.x, dy = Y - pv.y, c = Math.cos(a), s = Math.sin(a);
    o[0] = pv.x + dx * c - dy * s + neck.dx + arcX;
    o[1] = pv.y + dx * s + dy * c + neck.dy;
  }
  function hairSwing(x, y, root, len, gain, sp, phase, o) {
    const w = Math.pow(clamp((y - root) / Math.max(1, len), 0, 1), 1.4);
    const wa = windAmt();
    // a travelling wave down the strand: idle shimmer, stronger flutter in wind
    const wave = Math.sin(state.t * (1.7 + wa * 3.2) + y * (0.012 + wa * 0.01) + phase) * (0.03 + wa * 0.07) * w;
    // Smoothly interpolate the root, middle and tip instead of bending as a sheet.
    let sx = sp ? sp.x : hairS.x;
    if (sp?.mid) {
      sx += (sp.mid.x - sx) * smooth(0, 0.62, w);
      sx += (sp.tip.x - sx) * smooth(0.32, 1, w);
      sx = 1.35 * Math.tanh(sx / 1.35);
    }
    o[0] = x + (sx + (state.auto.physics ? wave : 0)) * w * len * 0.2 * gain * T.hairSwing * S.hair;
    o[1] = y - Math.abs(sx) * w * len * 0.02 * S.hair + hairY.x * w * len * 0.04 * S.hair;
  }
  const windAmt = () => (state.auto.physics ? clamp(S.wind + state.gust, 0, 2) : 0);

  // ---------------------------------------------------------------- GL setup
  const canvas = $('#stage');
  const gl = canvas.getContext('webgl', { alpha: true, premultipliedAlpha: true, antialias: true, preserveDrawingBuffer: true });
  if (!gl) { $('#fallback').hidden = false; return; }
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

  function shader(type, src) {
    const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
    return s;
  }
  function program(vs, fs) {
    const p = gl.createProgram();
    gl.attachShader(p, shader(gl.VERTEX_SHADER, vs)); gl.attachShader(p, shader(gl.FRAGMENT_SHADER, fs));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    return p;
  }
  const VS = `
    attribute vec2 aPos; attribute vec2 aUV; attribute vec2 aMUV; attribute vec2 aRest; attribute float aA;
    uniform vec4 uView; varying vec2 vUV; varying vec2 vMUV; varying vec2 vRest; varying float vA;
    void main(){ vUV=aUV; vMUV=aMUV; vRest=aRest; vA=aA; gl_Position=vec4(aPos.x*uView.x+uView.z, aPos.y*uView.y+uView.w, 0.0, 1.0); }`;
  const FS = `
    precision mediump float;
    uniform sampler2D uTex; uniform sampler2D uMask; uniform float uUseMask; uniform float uAlpha;
    uniform float uBlush; uniform vec4 uCheek; uniform float uCheekR; uniform vec3 uTint; uniform float uTintAmt;
    uniform vec4 uFace, uFringe, uLighting;
    uniform float uMaterial;
    uniform vec4 uIris; uniform vec3 uLook; uniform vec3 uHairTint; uniform float uHairAmt;
    varying vec2 vUV; varying vec2 vMUV; varying vec2 vRest; varying float vA;
    void main(){
      vec4 c = texture2D(uTex, vUV);
      if (uUseMask > 0.5) {
        vec4 m = texture2D(uMask, vMUV);
        float inside = clamp((m.a - 0.08) / 0.28, 0.0, 1.0);
        vec3 mr = m.rgb / max(m.a, 0.001);
        float l = dot(mr, vec3(0.299, 0.587, 0.114));
        float behind = clamp((l - 0.34) / 0.24, 0.0, 1.0);
        if (vMUV.x < 0.0 || vMUV.y < 0.0 || vMUV.x > 1.0 || vMUV.y > 1.0) inside = 0.0;
        c *= inside * behind;
        vec2 eye = vRest - (vRest.x < (uIris.x + uIris.z) * 0.5 ? uIris.xy : uIris.zw);
        float pupil = 1.0 - smoothstep(uLook.z - 1.0, uLook.z + 1.0, length(eye * vec2(1.15, 0.9)));
        c.rgb = mix(c.rgb, vec3(0.12,0.065,0.20) * c.a, pupil * 0.55);
        vec2 reflection = eye + vec2(3.8, 4.1) + uLook.xy;
        float light = 1.0 - smoothstep(0.7, 2.25, length(reflection));
        c.rgb = mix(c.rgb, vec3(1.0,0.97,1.0) * c.a, light * 0.92);
      }
      if (uHairAmt > 0.001 && c.a > 0.001) {
        vec3 rgb = c.rgb / c.a;
        float lum = dot(rgb, vec3(0.299, 0.587, 0.114));
        vec3 dyed = clamp(uHairTint * (0.28 + lum * 1.45), 0.0, 1.0);
        // keep crisp dark lineart dark & specular highlights bright
        float keep = smoothstep(0.08, 0.22, lum) * (1.0 - smoothstep(0.86, 0.98, lum) * 0.65);
        c.rgb = mix(rgb, dyed, uHairAmt * keep) * c.a;
      }
      if (uBlush > 0.0) {
        float d1 = distance(vRest, uCheek.xy) / uCheekR; float d2 = distance(vRest, uCheek.zw) / uCheekR;
        float b = (exp(-d1 * d1 * 2.2) + exp(-d2 * d2 * 2.2)) * uBlush * 0.42;
        c.rgb = mix(c.rgb, vec3(1.0, 0.42, 0.5) * c.a, clamp(b, 0.0, 1.0));
      }
      c.rgb = mix(c.rgb, uTint * c.a, uTintAmt);
      // Shade in model space so the light follows the rig through zoom and pan.
      if (uLighting.x > 0.0 && c.a > 0.001 && uMaterial > 0.0) {
        vec2 q = (vRest - uFace.xy) / uFace.zw;
        float key = uLighting.y;
        float yaw = uLighting.z;
        float pitch = uLighting.w;
        bool cloth = uMaterial > 2.5;
        vec2 n = cloth ? vec2(q.x * 0.43, -0.14) : q * vec2(0.88, 0.72);
        n += vec2(yaw * 0.35, -pitch * 0.25);
        float z = sqrt(max(0.03, 1.0 - dot(n,n)));
        vec3 normal = normalize(vec3(n,z));
        vec3 lamp = normalize(vec3(key, -0.52, 0.68));
        float diffuse = dot(normal, lamp);
        float shade = 1.0 - smoothstep(-0.35, 0.78, diffuse);
        vec3 lit = c.rgb * (vec3(1.075,1.045,1.035) - vec3(0.20,0.19,0.13) * shade);
        if (uMaterial < 1.5) {
          // Project the actual fringe alpha onto the skin, with a soft penumbra.
          if (uFringe.z > 0.0) {
            vec2 offset = vec2(key * 9.0 - yaw * 5.0, -8.0 + pitch * 3.0);
            vec2 uv = (vRest - uFringe.xy + offset) / uFringe.zw;
            vec2 blur = vec2(1.6,1.2) / uFringe.zw;
            float shadow = texture2D(uMask,uv).a * 0.5
              + (texture2D(uMask,uv+blur).a + texture2D(uMask,uv-blur).a) * 0.25;
            lit *= 1.0 - vec3(0.07,0.11,0.09) * shadow;
          }
        } else if (!cloth) {
          // Cool grazing light follows the silhouette, including separate locks.
          float edge = max(0.0, c.a - texture2D(uTex, vUV + vec2(-key, -0.45) * 0.013).a);
          lit += vec3(0.10,0.16,0.24) * edge * (0.45 + 0.55 * shade);
          float band = q.y + 0.65 - 0.21*q.x*q.x + pitch*0.19;
          float sheen = (1.0 - smoothstep(0.0,0.19,abs(band))) * smoothstep(0.14,0.92,diffuse);
          lit += vec3(0.16,0.14,0.20) * sheen * c.a;
        }
        c.rgb = mix(c.rgb, clamp(lit, vec3(0.0), vec3(c.a)), uLighting.x);
      }
      gl_FragColor = c * uAlpha * vA;
    }`;
  const LVS = `attribute vec2 aPos; uniform vec4 uView; void main(){ gl_Position=vec4(aPos.x*uView.x+uView.z, aPos.y*uView.y+uView.w, 0.0, 1.0); }`;
  const LFS = `precision mediump float; uniform vec4 uColor; void main(){ gl_FragColor = vec4(uColor.rgb * uColor.a, uColor.a); }`;
  const prog = program(VS, FS), lprog = program(LVS, LFS);
  const loc = {
    aPos: gl.getAttribLocation(prog, 'aPos'), aUV: gl.getAttribLocation(prog, 'aUV'), aMUV: gl.getAttribLocation(prog, 'aMUV'),
    aRest: gl.getAttribLocation(prog, 'aRest'), aA: gl.getAttribLocation(prog, 'aA'),
  };
  const uni = {};
  ['uLighting','uFace','uFringe','uMaterial','uView', 'uTex', 'uMask', 'uUseMask', 'uAlpha', 'uBlush', 'uCheek', 'uCheekR', 'uTint', 'uTintAmt', 'uHairTint', 'uHairAmt', 'uIris', 'uLook'].forEach((n) => { uni[n] = gl.getUniformLocation(prog, n); });
  const HAIR_DYE = {
    orig: [[1, 1, 1], 0],
    sakura: [[1.0, 0.62, 0.78], 0.82],
    ice: [[0.52, 0.84, 1.0], 0.82],
    silver: [[0.90, 0.92, 0.98], 0.86],
    crimson: [[0.92, 0.24, 0.36], 0.82],
  };
  let curHair = 'orig', hairTintCur = [1, 1, 1], hairAmtCur = 0;
  const lAPos = gl.getAttribLocation(lprog, 'aPos');
  const lView = gl.getUniformLocation(lprog, 'uView'), lColor = gl.getUniformLocation(lprog, 'uColor');

  // ---------------------------------------------------------------- meshes
  const GRID = {
    body: [42, 72], back_hair: [26, 32], front_hair: [28, 28], head_base: [24, 24], eye_white: [24, 8], iris: [20, 10],
    eyes_closed: [16, 6], brows: [16, 4], mouth_closed: [12, 4], mouth_open: [12, 10],
    hair_tail: [10, 30], side_lock: [10, 26], accessory_head: [12, 12], accessory_body: [14, 20], arm: [18, 46],
  };
  const DEPTH = { back_hair: -0.5, head_base: 0, eye_white: 0.55, iris: 0.62, eyes_closed: 0.55, brows: 0.58, mouth_closed: 0.5, mouth_open: 0.5, front_hair: 0.35, hair_tail: -0.25, side_lock: 0.3, accessory_head: 0.25 };
  const ROLE_COLOR = {
    back_hair: [0.55, 0.45, 1], body: [0.3, 0.7, 1], head_base: [1, 0.7, 0.5], eye_white: [0.4, 1, 0.9], iris: [0.2, 0.9, 0.6],
    eyes_closed: [0.6, 1, 0.4], brows: [1, 0.85, 0.3], mouth_closed: [1, 0.4, 0.5], mouth_open: [1, 0.3, 0.3], front_hair: [0.8, 0.5, 1],
    hair_tail: [0.7, 0.6, 1], side_lock: [0.95, 0.55, 1], accessory_head: [1, 0.6, 0.9], accessory_body: [0.5, 0.8, 0.8], arm: [0.35, 0.85, 0.95],
  };
  const parts = M.parts.slice().sort((a, b) => a.z - b.z);
  const fringe = parts.find(p => p.role === 'front_hair');
  const eyeWhitePart = parts.find((p) => p.role === 'eye_white');

  function buildMesh(p) {
    const [cols, rows] = GRID[p.role] || [12, 12];
    const { x, y, w, h } = p.crop;
    const n = (cols + 1) * (rows + 1);
    const rest = new Float32Array(n * 2), uv = new Float32Array(n * 2);
    for (let j = 0; j <= rows; j++) for (let i = 0; i <= cols; i++) {
      const k = (j * (cols + 1) + i) * 2;
      uv[k] = i / cols; uv[k + 1] = j / rows;
      rest[k] = x + (w * i) / cols; rest[k + 1] = y + (h * j) / rows;
    }
    const tri = [], lines = [];
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
      const a = j * (cols + 1) + i, b = a + 1, c = a + cols + 1, d = c + 1;
      tri.push(a, c, b, b, c, d);
      lines.push(a, b, a, c);
      if (i === cols - 1) lines.push(b, d);
      if (j === rows - 1) lines.push(c, d);
    }
    const mk = (data, usage) => { const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, data, usage); return b; };
    p.n = n; p.rest = rest; p.pos = new Float32Array(n * 2); p.alpha = new Float32Array(n).fill(1); p.muv = p.role === 'iris' ? new Float32Array(n * 2) : null;
    // All other roles keep the opaque vertex weights uploaded at creation.
    p.dynamicAlpha = ['eye_white', 'iris', 'eyes_closed', 'mouth_closed', 'mouth_open'].includes(p.role);
    p.bPos = mk(p.pos, gl.DYNAMIC_DRAW); p.bUV = mk(uv, gl.STATIC_DRAW); p.bRest = mk(rest, gl.STATIC_DRAW);
    p.bA = mk(p.alpha, p.dynamicAlpha ? gl.DYNAMIC_DRAW : gl.STATIC_DRAW);
    if (p.muv) p.bMUV = mk(p.muv, gl.DYNAMIC_DRAW);
    p.bTri = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, p.bTri); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(tri), gl.STATIC_DRAW);
    p.nTri = tri.length;
    p.bLine = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, p.bLine); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(lines), gl.STATIC_DRAW);
    p.nLine = lines.length;
    // per-part anchors, visibility and an own spring for swinging parts
    p.top = y; p.len = h; p.visible = !p.hidden;
    p.phase = (p.z * 1.37 + p.id.length * 0.71) % (Math.PI * 2);
    const sk = SPRING_K[p.role];
    if (sk) { const v = 0.88 + 0.24 * ((p.z * 0.618) % 1); p.spr = spring(sk[0] * v, sk[1]); }
    if (p.spr && ['back_hair','front_hair','hair_tail','side_lock'].includes(p.role)) {
      const stiffness = p.spr.k / sk[0];
      p.spr.mid = spring(162 * stiffness, 19);
      p.spr.tip = spring(106 * stiffness, 14);
    }
  }
  function loadTex(p) {
    return new Promise((res, rej) => {
      const img = new Image();
      img.onload = () => {
        const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        p.tex = t; res();
      };
      img.onerror = () => rej(new Error('texture ' + p.id));
      img.src = p.src;
    });
  }

  // ---------------------------------------------------------------- deformation per role
  const o = [0, 0];
  const hasClosed = has('eyes_closed'), hasOpen = has('mouth_open');
  const frontTop = L.frontHair ? L.frontHair.y : L.head.y;
  const FR = { root: frontTop + L.head.h * 0.32, len: L.frontHair ? L.frontHair.y + L.frontHair.h - (frontTop + L.head.h * 0.32) : L.head.h };
  const BR = { root: hc.y - ry * 0.2, len: L.backHair ? L.backHair.y + L.backHair.h - (hc.y - ry * 0.2) : L.head.h };
  const mouthC = L.mouth ? center(L.mouth) : null;
  const mouthOC = L.mouthOpen ? center(L.mouthOpen) : mouthC;

  function eyeOpenAt(side) { return side === 'L' ? P.eyeL : P.eyeR; }
  function blinkXform(x, y, side, out) {
    const e = box['eye' + side];
    if (!e) { out[0] = x; out[1] = y; return; }
    const op = eyeOpenAt(side) * blinkF;
    const lid = e.y + e.h * 0.62;
    const f = 0.06 + 0.94 * clamp(op, 0, 1);
    let X = x, Y = lid + (y - lid) * f;
    if (op > 1) { const c = center(e), s = 1 + (op - 1) * 0.5; X = c.x + (X - c.x) * s; Y = c.y + (Y - c.y) * s; }
    out[0] = X; out[1] = Y;
  }
  function eyeAlpha(side, closedLayer) {
    const op = eyeOpenAt(side) * blinkF;
    if (!hasClosed) return closedLayer ? 0 : 1;
    return closedLayer ? 1 - smooth(0.08, 0.2, op) : smooth(0.06, 0.18, op);
  }

  function deform(p) {
    const n = p.n, R = p.rest, out = p.pos, A = p.alpha, MU = p.muv;
    const role = p.role, depth = p.depth ?? DEPTH[role] ?? 0;
    for (let k = 0; k < n; k++) {
      let x = R[2 * k], y = R[2 * k + 1];
      switch (role) {
        case 'body': {
          // Feather displacement back to zero at the waistband and the legs.
          const hem = smooth(675, 820, y) * (1 - smooth(818, 870, y));
          const bow = p.outfit === 'sailor' ? smooth(464, 533, y) * (1 - smooth(533, 590, y))
            * (1 - smooth(32, 75, Math.abs(x - W / 2))) : 0;
          const flutter = hem * cloth.hem.x;
          bodyXform(x + flutter + bow * cloth.bow.x, y + flutter * 0.32 * Math.sin(x * 0.07), o); out[2 * k] = o[0]; out[2 * k + 1] = o[1]; continue;
        }
        case 'accessory_body': {
          hairSwing(x, y, p.top, p.len, p.swing ?? 1.2, p.spr, p.phase, o); bodyXform(o[0], o[1], o);
          out[2 * k] = o[0]; out[2 * k + 1] = o[1]; continue;
        }
        case 'arm': {
          // Articulated shoulder ball-joint + smooth forearm elbow flex — zero finger stretching, zero skirt warp!
          const isL = p.armSide === 'L';
          const cx = p.pivot ? p.pivot.x : p.crop.x + p.crop.w / 2;
          const cy = p.pivot ? p.pivot.y : p.crop.y + 30;
          const sign = isL ? 1 : -1;
          const armVal = isL ? P.armL : P.armR;
          const elbowVal = isL ? P.elbowL : P.elbowR;
          const sprAng = (p.spr ? p.spr.x : 0) * 0.08 * (p.swing ?? 1);
          // 1) Gentle forearm elbow flex around elbow (~145px below shoulder)
          const elX = cx - sign * 24, elY = cy + 157;
          // Blend along the upper arm axis, with a rigid wrist and hand.
          const along = (y - cy) - sign * 0.24 * (x - cx);
          const wEl = smooth(112, 200, along);
          const shoulderWeight = 0.88 + 0.12 * smooth(0, 80, Math.hypot(x - cx, y - cy));
          const cuff = smooth(175, 255, along) * (1 - smooth(290, 345, along));
          let ax0 = x + cloth[p.armSide].x * cuff, ay0 = y;
          if (wEl > 0.001 && Math.abs(elbowVal) > 0.001) {
            const minBend = -0.24 - 0.76 * smooth(0, 0.5, armVal);
            const bend = clamp(elbowVal, minBend, 1);
            const flex = 0.84 + 0.68 * smooth(0.2, 0.86, armVal) * smooth(0, 0.6, bend);
            const ea = sign * bend * flex * wEl;
            const edx = ax0 - elX, edy = ay0 - elY, ec = Math.cos(ea), es = Math.sin(ea);
            ax0 = elX + edx * ec - edy * es;
            ay0 = elY + edx * es + edy * ec;
          }
          // Forearm foreshortening builds gradually beyond the elbow.
          ay0 -= relief() * wEl * elbowVal * elbowVal * (ay0 - elY) * 0.12;
          // 2) Shoulder rotation (up to ~65° raise/wave!)
          // Keep the sleeve seam attached and soften inward swings near the torso.
          const lift = armVal < 0 ? 0.12 * Math.tanh(armVal / 0.12) : Math.min(1.18, armVal);
          const a = (sign * (lift * 1.05 + breathV * 0.032) + sprAng) * shoulderWeight;
          const dx = ax0 - cx, dy = ay0 - cy, c = Math.cos(a), s = Math.sin(a);
          bodyXform(cx + dx * c - dy * s, cy + dx * s + dy * c, o);
          out[2 * k] = o[0]; out[2 * k + 1] = o[1]; continue;
        }
        case 'back_hair': hairSwing(x, y, BR.root, BR.len, p.swing ?? 0.8, p.spr, p.phase, o); x = o[0]; y = o[1]; break;
        case 'front_hair': hairSwing(x, y, FR.root, FR.len, p.swing ?? 1, p.spr, p.phase, o); x = o[0]; y = o[1]; break;
        case 'hair_tail': hairSwing(x, y, p.top, p.len, p.swing ?? 1.6, p.spr, p.phase, o); x = o[0]; y = o[1]; break;
        case 'side_lock': hairSwing(x, y, p.top + p.len * 0.04, p.len, p.swing ?? 1.35, p.spr, p.phase, o); x = o[0]; y = o[1]; break;
        case 'accessory_head': {
          const cx = p.crop.x + p.crop.w / 2, cy = p.crop.y + p.crop.h;
          const a = (p.spr ? p.spr.x : 0) * 0.12 * (p.swing ?? 1), dx = x - cx, dy = y - cy;
          x = cx + dx * Math.cos(a) - dy * Math.sin(a); y = cy + dx * Math.sin(a) + dy * Math.cos(a);
          break;
        }
        case 'eye_white': case 'iris': {
          const side = eyeOf(x);
          if (role === 'iris') {
            const e = box['eye' + side];
            const gx = e ? P.ebx * e.w * 0.14 : 0, gy = e ? -P.eby * e.h * 0.12 : 0;
            x += gx; y += gy;
            // Sample eye_white mask at the SHIFTED iris position so the iris clips cleanly behind lashes & never pops out!
            if (eyeWhitePart) {
              const c = eyeWhitePart.crop;
              MU[2 * k] = (x - c.x) / c.w; MU[2 * k + 1] = (y - c.y) / c.h;
            }
          }
          blinkXform(x, y, side, o); x = o[0]; y = o[1];
          A[k] = eyeAlpha(side, false);
          break;
        }
        case 'eyes_closed': A[k] = eyeAlpha(eyeOf(x), true); break;
        case 'brows': {
          const side = eyeOf(x), b = L['brow' + side];
          if (b) {
            const c = center(b), ang = P.browA * 0.2 * (side === 'L' ? 1 : -1);
            const dx = x - c.x, dy = y - c.y;
            const blinkDip = (1 - blinkF) * 0.14;
            x = c.x + dx * Math.cos(ang) - dy * Math.sin(ang);
            y = c.y + dx * Math.sin(ang) + dy * Math.cos(ang) - (P.browY - blinkDip) * (box.eyeL ? box.eyeL.h : 20) * 0.38;
          }
          break;
        }
        case 'mouth_closed': {
          if (mouthC) {
            const u = (x - mouthC.x) / (L.mouth.w / 2);
            y -= P.mForm * L.mouth.w * 0.07 * (u * u - 0.35);

          }
          A[k] = hasOpen ? 1 - smooth(0.06, 0.25, P.mOpen) : 1;
          break;
        }
        case 'mouth_open': {
          if (mouthOC) {
            const mo = L.mouthOpen, top = mo.y + mo.h * 0.25, op = clamp(P.mOpen, 0, 1);
            y = top + (y - top) * (0.25 + 0.75 * op);
            x = mouthOC.x + (x - mouthOC.x) * (mouthWidth * (0.89 + 0.11 * op + 0.05 * P.mForm));
            const u = (x - mouthOC.x) / (mo.w / 2);
            y -= P.mForm * mo.w * 0.05 * (u * u - 0.35);
          }
          A[k] = smooth(0.04, 0.2, P.mOpen);
          break;
        }
        default: break;
      }
      if (p.dynamicAlpha && state.explode > 0.02) A[k] += (1 - A[k]) * state.explode;
      headXform(x, y, depth, o, role === 'back_hair' || role === 'front_hair' || role === 'hair_tail' || role === 'side_lock');
      out[2 * k] = o[0]; out[2 * k + 1] = o[1];
    }
  }

  // ---------------------------------------------------------------- view + draw
  let dpr = 1, vw = 1, vh = 1, base = 1, ox = 0, oy = 0, insetL = 0, insetR = 0, insetT = 0, insetB = 0;
  const NARROW = 960;
  function resize() {
    dpr = Math.min(2, window.devicePixelRatio || 1);
    vw = window.innerWidth; vh = window.innerHeight;
    canvas.width = Math.round(vw * dpr); canvas.height = Math.round(vh * dpr);
    canvas.style.width = vw + 'px'; canvas.style.height = vh + 'px';
    gl.viewport(0, 0, canvas.width, canvas.height);
    // desktop: the character sits in the space between the two side panels, below the toolbar
    if (vw > NARROW) {
      insetL = $('#left').getBoundingClientRect().right + 8;
      insetR = vw - $('#right').getBoundingClientRect().left + 8;
      insetT = 56;
    } else {
      insetL = insetR = 0;
      insetT = $('#toolbar').getBoundingClientRect().bottom + 6;
      insetB = vh - $('#mobile-controls').getBoundingClientRect().top + 6;
    }
  }
  function computeView() {
    const ex = 1 - 0.56 * state.explode;
    const cu = state.closeupCur;
    const zoomEff = state.zoom * (1 + leanCur);
    if (vw <= NARROW) {
      // Reserve the permanent controls. Opening a tray never moves the pose.
      const available = Math.max(1, vh - insetT - insetB);
      const full = Math.min(vw / W, available / (H - L.hairTop));
      const bust = Math.min(1.65 * vw / W, 2.1 * full);
      base = (full + (bust - full) * cu) * zoomEff * ex;
      ox = vw / 2 - hc.x * base + state.panX + drift[0].x;
      const fullY = available / 2 - (H + L.hairTop) * base / 2;
      const bustY = available * 0.32 - hc.y * base;
      oy = insetT + fullY + (bustY - fullY) * cu + state.panY + drift[1].x;
      return;
    }
    const aw = Math.max(200, vw - insetL - insetR), ah = vh - insetT;
    const fitFull = Math.min(aw / W, (ah * 0.98) / H);
    const fitBust = fitFull * 1.82;
    base = (fitFull + (fitBust - fitFull) * cu) * zoomEff * ex;
    ox = insetL + aw / 2 - (W / 2) * base + state.panX + drift[0].x;
    const oyFull = vh - H * base - (ah - H * base) * 0.32;
    const oyBust = insetT + ah * 0.31 - hc.y * base;
    oy = oyFull + (oyBust - oyFull) * cu + state.panY + drift[1].x - (ah - H * base) * 0.5 * state.explode;
  }
  function viewFor(dx, dy) {
    const sx = (2 * base) / vw, sy = (-2 * base) / vh;
    return [sx, sy, ((ox + dx * base) * 2) / vw - 1, 1 - ((oy + dy * base) * 2) / vh];
  }
  const toScreen = (x, y) => [ox + x * base, oy + y * base];

  const cheek = box.eyeL && box.eyeR
    ? [center(box.eyeL).x, box.eyeL.y + box.eyeL.h * 1.75, center(box.eyeR).x, box.eyeR.y + box.eyeR.h * 1.75]
    : [hc.x - rx * 0.5, hc.y + ry * 0.2, hc.x + rx * 0.5, hc.y + ry * 0.2];
  const cheekR = box.eyeL ? box.eyeL.w * 0.6 : rx * 0.3;

  function bindAttr(locn, buf, size) { gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.enableVertexAttribArray(locn); gl.vertexAttribPointer(locn, size, gl.FLOAT, false, 0, 0); }
  function explodeOffset(i, n) {
    // diagonal "stack of transparent sheets": bottom layer lower-left, top layer upper-right
    const k = i - (n - 1) / 2, f = Math.min(1, 11 / n);
    return [k * W * 0.17 * f * state.explode, -k * H * 0.075 * f * state.explode];
  }
  function upload(buffer, data) {
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, data);
  }
  function drawPart(p, i, n, alphaMul) {
    const [dx, dy] = explodeOffset(i, n);
    if (state.wire) gl.useProgram(prog);
    gl.uniform4fv(uni.uView, viewFor(dx, dy));
    bindAttr(loc.aPos, p.bPos, 2); bindAttr(loc.aUV, p.bUV, 2); bindAttr(loc.aRest, p.bRest, 2); bindAttr(loc.aA, p.bA, 1);
    const useMask = p.role === 'iris' && eyeWhitePart && eyeWhitePart.visible && state.explode < 0.05;
    if (useMask) upload(p.bMUV, p.muv);
    bindAttr(loc.aMUV, p.role === 'iris' ? p.bMUV : p.bUV, 2);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, p.tex);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, useMask ? eyeWhitePart.tex : (p.role === 'head_base' && fringe?.visible ? fringe.tex : p.tex));
    if (useMask) {
      const l = center(L.irisL || L.eyeL), r = center(L.irisR || L.eyeR);
      gl.uniform4f(uni.uIris, l.x, l.y, r.x, r.y);
      gl.uniform3f(uni.uLook, P.ax * 1.8 + P.ebx, P.ay - P.eby,
        4.2 + P.cheek * 0.9 - P.browY * 0.75 + Math.sin(state.t * 1.8) * 0.2);
    }
    gl.uniform1f(uni.uUseMask, useMask ? 1 : 0);
    gl.uniform1f(uni.uAlpha, alphaMul);
    gl.uniform1f(uni.uBlush, p.role === 'head_base' ? P.cheek : 0);
    gl.uniform3fv(uni.uTint, ROLE_COLOR[p.role] || [1, 1, 1]); gl.uniform1f(uni.uTintAmt, 0);
    const isHair = p.role === 'front_hair' || p.role === 'hair_tail' || p.role === 'back_hair' || p.role === 'side_lock';
    const material = p.role === 'head_base' ? 1 : isHair ? 2 : (p.role === 'body' || p.role === 'arm') ? 3 : 0;
    gl.uniform1f(uni.uMaterial, material);
    gl.uniform1f(uni.uHairAmt, isHair ? hairAmtCur : 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, p.bTri);
    gl.drawElements(gl.TRIANGLES, p.nTri, gl.UNSIGNED_SHORT, 0);
    if (state.wire) {
      gl.useProgram(lprog);
      gl.uniform4fv(lView, viewFor(dx, dy));
      const c = ROLE_COLOR[p.role] || [1, 1, 1];
      gl.uniform4f(lColor, c[0], c[1], c[2], 0.55);
      bindAttr(lAPos, p.bPos, 2);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, p.bLine);
      gl.drawElements(gl.LINES, p.nLine, gl.UNSIGNED_SHORT, 0);
    }
  }

  // ---------------------------------------------------------------- motions
  function waveMotion(side) {
    const sign = side === 'R' ? 1 : -1;
    return {
      dur: 3.1,
      apply(u) {
        // Lift first, then wave. Let the forearm unfold before lowering the sleeve.
        const lift = smooth(0, 0.24, u) * (1 - smooth(0.74, 1, u));
        const bend = smooth(0.06, 0.30, u) * (1 - smooth(0.68, 0.95, u));
        const beat = smooth(0.18, 0.33, u) * (1 - smooth(0.66, 0.79, u));
        const wag = beat * Math.sin((u - 0.22) * Math.PI * 9);
        const arm = 'arm' + side, elbow = 'elbow' + side;
        TG[arm] += (0.93 - TG[arm]) * lift + 0.05 * wag;
        TG[elbow] += (0.83 - TG[elbow]) * bend + 0.17 * wag;
        TG.az += sign * (6 * lift + wag * 1.5);
        TG.ax -= sign * 0.15 * lift; TG.bx -= sign * 0.13 * lift;
        TG.mForm = Math.min(1, TG.mForm + 0.7 * lift); TG.cheek += 0.32 * lift;
      }
    };
  }
  const MOTIONS = {
    turn: { dur: 6, apply(u) {
      const angle = 2 * Math.PI * u;
      const turn = Math.sin(angle);
      const weight = smooth(0, 0.12, Math.min(u, 1 - u));
      TG.ax += (turn * 0.85 - TG.ax) * weight;
      TG.ay += (0.18 * Math.sin(angle * 2) - TG.ay) * weight;
      TG.az += (-4 * turn - TG.az) * weight;
      TG.bx = 0.45 * turn; TG.bz = 0.78 * turn;
      TG.ebx += (0.35 * Math.sin(angle + 0.35) - TG.ebx) * weight;
    } },
    wave: waveMotion('R'),
    waveLeft: waveMotion('L'),
    nod: { dur: 1.5, apply(u) { const e = Math.max(0, Math.sin(u * Math.PI * 4)) * (1 - u * 0.45); TG.ay -= 0.65 * e; TG.eby -= 0.25 * e; TG.mForm += 0.35 * e; } },
    tilt: { dur: 2.4, apply(u) { const e = Math.pow(Math.sin(Math.PI * u), 0.7); TG.az += 15 * e; TG.ax += 0.18 * e; TG.armL += 0.24 * e; TG.armR += 0.24 * e; TG.ebx += 0.3 * e; TG.mForm += 0.38 * e; TG.browY += 0.25 * e; } },
    breeze: { dur: 5.5, apply(u) { const e = Math.pow(Math.sin(Math.PI * u), 0.8); state.gust = 1.25 * e; TG.az += 4 * e; TG.armL += 0.22 * e; TG.armR -= 0.12 * e; TG.eyeL -= 0.12 * e; TG.eyeR -= 0.12 * e; TG.mForm += 0.4 * e; } },
    hop: { dur: 1.1, apply(u) { const e = Math.sin(Math.PI * u); TG.armL += 0.68 * e; TG.armR += 0.68 * e; TG.elbowL += 0.35 * e; TG.elbowR += 0.35 * e; TG.mForm += 0.85 * e; TG.cheek += 0.35 * e; } },
  };

  // ---------------------------------------------------------------- update loop
  let blinkF = 1;
  function update(dt) {
    state.t += dt;
    const t = state.t;
    const def = EXPR[state.expr] || {};
    const desired = Object.assign({}, ZERO, def);
    const ex = expression;
    const pouting = state.expr === 'normal' && t < poutUntil;
    if (state.reactExpr && t < state.reactUntil) Object.assign(desired, EXPR[state.reactExpr]);
    else if (pouting) Object.assign(desired, EXPR.tsun);
    else state.reactExpr = null;
    for (const k of KEYS) ex[k] += (desired[k] - ex[k]) * (1 - Math.exp(-dt * 13));
    Object.assign(TG, ex);
    const quiet = t - lastInput;
    const free = !gesture && !state.motion && !state.talking && !api.camTrack.active &&
      !state.reactExpr && state.mode !== 'manual' && !state.vowel && api.micLevel < 0.02;
    state.fpsLimit = free && quiet > 6 ? 30 : 60;
    if (t - lastPat > 7) state.affection = 0;
    if (t - lastPoke > 8 && !pouting) { pokeCount = 0; state.annoyance = 0; }
    let leanTarget = 0;
    const m = state.mode;
    if (api.camTrack && api.camTrack.active) {
      const ct = api.camTrack.target;
      TG.ax = clamp((ct.ax || 0) + ex.ax, -1, 1);
      TG.ay = clamp((ct.ay || 0) + (ex.ay || 0), -1, 1);
      TG.az = clamp((ct.az || 0) + (ex.az || 0), -15, 15);
      TG.bx = clamp(ct.bx || 0, -1, 1);
      TG.bz = clamp(ct.bz || 0, -1, 1);
      if ('ebx' in ct) TG.ebx = clamp(ct.ebx, -1, 1);
      if ('eby' in ct) TG.eby = clamp(ct.eby, -1, 1);
      if ('eyeL' in ct) TG.eyeL = clamp(ct.eyeL, 0, 1.2);
      if ('eyeR' in ct) TG.eyeR = clamp(ct.eyeR, 0, 1.2);
      if ('mOpen' in ct) TG.mOpen = Math.max(TG.mOpen, clamp(ct.mOpen, 0, 1));
      if ('mForm' in ct) TG.mForm = clamp(ct.mForm, -1, 1);
      if ('browY' in ct) TG.browY = clamp(ct.browY, -1, 1);
      if ('browA' in ct) TG.browA = clamp(ct.browA, -1, 1);
      if ('armL' in ct) TG.armL = clamp(ct.armL, -0.4, 1.2);
      if ('armR' in ct) TG.armR = clamp(ct.armR, -0.4, 1.2);
      if ('elbowL' in ct) TG.elbowL = clamp(ct.elbowL, -1, 1);
      if ('elbowR' in ct) TG.elbowR = clamp(ct.elbowR, -1, 1);
    } else if (m === 'follow' && state.pointer && quiet < 6) {
      const [hx, hy] = toScreen(hc.x, hc.y);
      // Smooth tanh saturation + natural coupled head tilt & subtle arm sway!
      const nx = Math.tanh((state.pointer[0] - hx) / (vw * 0.36));
      const ny = Math.tanh((hy - state.pointer[1]) / (vh * 0.36));
      TG.ax = clamp(nx * 0.9 + ex.ax, -1, 1); TG.ay = clamp(ny * 0.86 + (ex.ay || 0), -1, 1);
      TG.ebx = 'ebx' in def ? def.ebx : clamp(nx * 0.95, -1, 1); TG.eby = 'eby' in def ? def.eby : clamp(ny * 0.9, -1, 1);
      TG.az = clamp((ex.az || 0) - nx * 7.2 + ny * nx * 2.5, -16, 16);
      TG.bx = nx * 0.44; TG.bz = nx * 0.28;
      TG.armL = clamp(-nx * 0.14 + ny * 0.12 + 0.05, -0.02, 1);
      TG.armR = clamp(nx * 0.14 + ny * 0.12 + 0.05, -0.02, 1);
    } else if (m === 'idle' || (m === 'follow' && (!state.pointer || quiet >= 6))) {
      const amp = m === 'follow' ? 0.45 : 1;
      TG.ax = amp * (0.38 * Math.sin(t * 0.37) + 0.14 * Math.sin(t * 0.91 + 1)) + ex.ax;
      TG.ay = amp * 0.22 * Math.sin(t * 0.29 + 2) + (ex.ay || 0);
      TG.az = amp * 5.8 * Math.sin(t * 0.23) + (ex.az || 0);
      const shift = Math.sin(t * 0.65 + 0.32 * Math.sin(t * 0.23));
      TG.bx = TG.ax * 0.4 + amp * 0.21 * shift;
      TG.bz = amp * (0.23 * Math.sin(t * 0.29 + 1) - 0.14 * shift);
      TG.az -= amp * 1.6 * shift;
      TG.elbowL = amp * (0.06 + 0.055 * shift);
      TG.elbowR = amp * (0.06 - 0.055 * shift);
      TG.armL = clamp(amp * (0.08 + 0.1 * Math.sin(t * 0.45 + 0.5)), -0.02, 1);
      TG.armR = clamp(amp * (0.08 + 0.1 * Math.sin(t * 0.45 + 2.2)), -0.02, 1);
      if (t > look.next) {
        const glance = Math.random() < 0.42;
        look.next = t + (glance ? 0.5 + Math.random() : 1.6 + Math.random() * 2);
        look.x = glance ? (Math.random() - 0.5) * 1.15 : 0;
        look.y = glance ? (Math.random() - 0.5) * 0.55 : 0;
      }
      if (!ex.ebx) TG.ebx = look.x * amp + TG.ax * 0.46;
      if (!ex.eby) TG.eby = look.y * amp + TG.ay * 0.46;
    }
    state.idleAction = '';
    if (free && state.auto.idle && state.expr === 'normal' && !pouting && quiet > 9) {
      const phase = (quiet - 9) % 44;
      const i = Math.floor(phase / 11), u = (phase % 11) / 3.4;
      if (u < 1) {
        const f = Math.sin(Math.PI * u) ** 2;
        state.idleAction = ['look', 'seek', 'yawn', 'stretch'][i];
        if (i === 0) { TG.ax += 0.47*f; TG.ebx += 0.57*f; TG.az -= 5*f; }
        if (i === 1) {
          leanTarget = 0.055 * f;
          TG.ax *= 1 - f; TG.ay += 0.1 * f; TG.ebx *= 1 - f; TG.eby += 0.08 * f;
          TG.armR += 0.72 * f; TG.elbowR += 0.72 * f + 0.16 * Math.sin(u * Math.PI * 6) * f;
          TG.mForm = Math.min(1, TG.mForm + 0.55 * f);
          if (!seekDone && u > 0.18) { seekDone = true; api.onMood?.('seek'); }
        }
        if (i === 2) {
          TG.eyeL *= 1-f; TG.eyeR *= 1-f; TG.mOpen = 0.88*f; TG.ay += 0.25*f;
          wasDrowsy = true;
          if (!sleepDone && u > 0.2) { sleepDone = true; api.onMood?.('sleepy'); }
        }
        if (i === 3) { TG.armL += 0.78*f; TG.armR += 0.82*f; TG.elbowL += 0.75*f; TG.elbowR += 0.8*f; TG.az += 6*f; }
      }
    }
    leanCur += (leanTarget - leanCur) * (1 - Math.exp(-dt * 4.5));
    if (state.talking && m !== 'manual') {
      if (t > talk.next) {
        const pause = Math.random() < 0.12;
        talk.next = t + (pause ? 0.28 + Math.random() * 0.3 : 0.08 + Math.random() * 0.09);
        talk.target = pause ? 0 : 0.2 + Math.random() * 0.75;
        talk.vowel = pause ? '' : sequence[vowelIndex++ % sequence.length];
      }
      TG.mOpen = Math.max(TG.mOpen, talk.target);

      TG.ay += 0.07 * Math.sin(t * 5.3); TG.browY += 0.15 * Math.max(0, Math.sin(t * 2.1));
    }
    if (api.micLevel > 0.02) {
      TG.mOpen = Math.max(TG.mOpen, clamp(api.micLevel, 0, 1));
      TG.mForm = clamp(TG.mForm + api.micLevel * 0.25, -1, 1);
    }
    const voice = state.vowel || (api.micLevel > 0.035 ? api.micVowel :
      state.talking && m !== 'manual' ? talk.vowel : state.idleAction === 'yawn' ? 'O' : '');
    state.voice = voice || '';
    const shape = vowels[voice];
    mouthWidth += ((shape ? shape[1] : 1) - mouthWidth) * (1 - Math.exp(-dt * 24));
    if (shape) {
      if (state.vowel) TG.mOpen = shape[0];
      else if (state.idleAction !== 'yawn') TG.mOpen = shape[0] * clamp(TG.mOpen * 1.6, 0, 1);
      TG.mForm = shape[2];
    }
    state.gust = 0;
    if (state.motion) {
      const mo = MOTIONS[state.motion.name], u = (t - state.motion.t0) / mo.dur;
      if (u >= 1) { state.motion = null; markMotions(); } else mo.apply(u);
    }
    if (gesture?.kind === 'head' && gesture.moved) {
      TG.ax = gesture.ax; TG.ay = gesture.ay; TG.az = -gesture.ax * 8;
      TG.ebx = gesture.ax * 0.7; TG.eby = gesture.ay * 0.6;
    }
    if (patUntil > t && state.affection < 3) {
      const envelope = Math.sin((patUntil - t) * Math.PI / 1.4);
      TG.ay -= 0.26 * envelope;
      TG.az += 4 * envelope;
      TG.cheek = Math.max(TG.cheek, 0.78 * envelope);
      TG.eyeL = TG.eyeR = 1 - smooth(0, 0.62, envelope);
    }
    if (m === 'manual') Object.assign(TG, state.manual);
    if (state.vowel) { TG.mOpen = shape[0]; TG.mForm = shape[2]; }
    Object.assign(TG, state.pin);
    // blink (not while an eye slider is pinned or AI webcam tracks eyelids directly)
    const camEyes = api.camTrack && api.camTrack.active && api.camTrack.hasEyes;
    if (state.auto.blink && m !== 'manual' && !camEyes && !('eyeL' in state.pin) && !('eyeR' in state.pin)) {
      if (blink.t < 0 && t > blink.next) blink.t = 0;
      if (blink.t >= 0) {
        blink.t += dt;
        const d = 0.16;
        blinkF = blink.t < d / 2 ? 1 - blink.t / (d / 2) : blink.t < d ? (blink.t - d / 2) / (d / 2) : 1;
        if (blink.t >= d) { blink.t = -1; blink.next = t + (Math.random() < 0.15 ? 0.25 : 2.2 + Math.random() * 3.2); }
      }
    } else blinkF = 1;
    // Smooth 2nd-order spring easing for head (ax, ay, az) and arms (armL, armR) — eliminates stiff/robotic motion!
    const subH = 2, dtH = Math.min(dt, 0.05) / subH;
    for (let s = 0; s < subH; s++) {
      stepSpring(hSprX, TG.ax, dtH);
      stepSpring(hSprY, TG.ay, dtH);
      stepSpring(hSprZ, TG.az, dtH);
      stepSpring(armSprL, TG.armL, dtH);
      stepSpring(armSprR, TG.armR, dtH);
    }
    for (const k of KEYS) {
      if (k === 'ax') P.ax = hSprX.x;
      else if (k === 'ay') P.ay = hSprY.x;
      else if (k === 'az') P.az = hSprZ.x;
      else if (k === 'armL') P.armL = armSprL.x;
      else if (k === 'armR') P.armR = armSprR.x;
      else P[k] += (TG[k] - P[k]) * (1 - Math.exp(-dt * RATE[k]));
    }
    state.closeupCur += ((state.closeup ? 1 : 0) - state.closeupCur) * (1 - Math.exp(-dt * 9));
    const [ht, ha] = HAIR_DYE[curHair] || HAIR_DYE.orig;
    const hf = 1 - Math.exp(-dt * 8);
    hairTintCur[0] += (ht[0] - hairTintCur[0]) * hf;
    hairTintCur[1] += (ht[1] - hairTintCur[1]) * hf;
    hairTintCur[2] += (ht[2] - hairTintCur[2]) * hf;
    hairAmtCur += (ha - hairAmtCur) * hf;
    breathPhase += dt * (1.59 + 0.13 * Math.sin(t * 0.38) + (state.talking ? 0.22 : 0));
    const cycle = 0.5 - 0.5 * Math.cos(breathPhase + 0.22 * (1 - Math.cos(breathPhase)));
    breathV = state.auto.breath ? cycle * (0.91 + 0.09 * Math.sin(t * 0.52)) : 0;
    // physics: one spring per swinging part, driven by head/body velocity, hop and wind
    const inv = 1 / Math.max(dt, 1e-3);
    const vax = (P.ax - prevAx) * inv, vay = (P.ay - prevAy) * inv, vbx = (P.bx - prevBx) * inv, vbz = (P.bz - prevBz) * inv;
    prevAx = P.ax; prevAy = P.ay; prevBx = P.bx; prevBz = P.bz;
    const on = state.auto.physics, ph = on ? S.physics : 0, wa = windAmt();
    const sub = 4, h = Math.min(dt, 0.05) / sub;
    const hairT = -(P.ax * 0.18 + P.bx * 0.15 + P.az / 30 + P.bz * 0.12);
    for (let s = 0; s < sub; s++) {
      const hopF = hop.v / H;
      for (const d of drift) stepSpring(d, 0, h);
      const pull = clamp(drift[0].v / 400, -1, 1);
      stepSpring(cloth.hem, clamp((wa * (6 + 2*Math.sin(t*4)) - 3*vbx - 4*pull) * ph, -12, 12), h, -hopF*420*ph);
      stepSpring(cloth.bow, clamp((wa*3 - 2*vax - 5*pull)*ph, -7, 7), h);
      stepSpring(cloth.L, clamp((wa*2 + armSprL.v*1.7)*ph,-5,5), h);
      stepSpring(cloth.R, clamp((wa*2 - armSprR.v*1.7)*ph,-5,5), h);
      stepSpring(hairS, hairT, h, (-vax * 2.2 - vbx * 1.5) * ph);
      stepSpring(hairY, 0, h, (-vay * 1.2 - hopF * 64) * ph);
      stepSpring(hop, 0, h);
      for (const p of parts) {
        const sp = p.spr; if (!sp) continue;
        if (!on) {
          for (const link of [sp, sp.mid, sp.tip]) {
            if (link) { link.x *= Math.exp(-22 * h); link.v = 0; }
          }
          continue;
        }
        const gust = wa * sp.k * 0.22 * (0.65 + 0.35 * Math.sin(t * 1.9 + p.phase) + 0.2 * Math.sin(t * 4.3 + p.phase * 1.7));
        if (p.role === 'arm') {
          const side = p.crop.x + p.crop.w / 2 < W / 2 ? 1 : -1;
          stepSpring(sp, -(P.bx * 0.35 + P.bz * 0.25 * side), h, (-vbx * 1.6 - vbz * 1.1 * side - hopF * 6 * side) * ph + gust * 0.15);
        } else if (p.role === 'accessory_head') {
          stepSpring(sp, -P.ax * 0.2 - P.az / 45, h, (-vax * 3 - hopF * 18) * ph + gust * 0.6);
        } else {
          stepSpring(sp, hairT, h, (-vax * 2.2 - vbx * 1.5 - vbz * 1.2) * ph + gust);
          if (sp.mid) {
            stepSpring(sp.mid, sp.x, h, gust * 0.24);
            stepSpring(sp.tip, sp.mid.x, h, gust * 0.38);
          }
        }
      }
    }
    if (!on) { hairS.x *= 0.85; hairY.x *= 0.85; }
    // Exact head-to-neck lock: sample bodyXform at headPivot so the head NEVER separates from the neck on sway or hop!
    const nk = [0, 0];
    bodyXform(pv.x, pv.y, nk);
    neck.dx = nk[0] - pv.x; neck.dy = nk[1] - pv.y;
    state.explode += (state.explodeTarget - state.explode) * (1 - Math.exp(-dt * 5));
  }

  function render() {
    computeView();
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    const n = parts.length;
    gl.useProgram(prog);
    gl.uniform4f(uni.uFace, hc.x, hc.y, rx, ry);
    gl.uniform4f(uni.uLighting, relief(), S.light, P.ax, P.ay);
    const crop = fringe?.visible && fringe.crop;
    if (crop) gl.uniform4f(uni.uFringe, crop.x, crop.y, crop.w, crop.h);
    else gl.uniform4f(uni.uFringe, 0, 0, 0, 0);
    gl.uniform1i(uni.uTex, 0); gl.uniform1i(uni.uMask, 1);
    gl.uniform4fv(uni.uCheek, cheek); gl.uniform1f(uni.uCheekR, cheekR);
    gl.uniform3fv(uni.uHairTint, hairTintCur);
    parts.forEach((p, i) => {
      if (!p.visible) return;
      deform(p);
      // The second pass for brows reuses the same geometry.
      upload(p.bPos, p.pos);
      if (p.dynamicAlpha) upload(p.bA, p.alpha);
      drawPart(p, i, n, 1);
    });
    // anime convention: brows read through the bangs
    const brows = parts.find((p) => p.role === 'brows');
    const fh = parts.find((p) => p.role === 'front_hair');
    if (brows && brows.visible && fh && fh.visible && state.explode < 0.05) drawPart(brows, parts.indexOf(brows), n, 0.5);
    updateLabels();
  }

  // ---------------------------------------------------------------- UI
  const t = (key) => (I18N[state.lang] && I18N[state.lang][key]) || I18N.en[key] || key;
  const partName = (p) => (p.label && (p.label[state.lang] || p.label.en)) || t('role_' + p.role);
  const BGS = ['dark', 'studio', 'green', 'clear'];
  function applyLang(lang) {
    state.lang = I18N[lang] ? lang : 'en';
    document.documentElement.lang = { zh: 'zh-CN', en: 'en', ja: 'ja' }[state.lang];
    document.querySelectorAll('[data-i18n]').forEach((el) => { el.textContent = t(el.dataset.i18n); });
    $('#char-name').textContent = (M.meta.name && (M.meta.name[state.lang] || M.meta.name.en)) || '';
    $('#char-intro').textContent = (M.meta.intro && (M.meta.intro[state.lang] || M.meta.intro.en)) || '';
    document.querySelectorAll('#langs button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.lang === state.lang)));
    document.querySelectorAll('.layer span').forEach((s) => { s.textContent = partName(parts.find((p) => p.id === s.dataset.id)); });
    $('#btn-bg').textContent = `${t('tb_bg')}: ${t('bg_' + state.bg)}`;
    try { localStorage.setItem('l2d-lang', state.lang); } catch (e) { /* private mode */ }
    labelsBuilt = false;
  }
  function markToolbar() {
    const on = { dimensional: state.dimensional, follow: state.mode === 'follow', blink: state.auto.blink, breath: state.auto.breath, physics: state.auto.physics, wire: state.wire, layers: state.explodeTarget > 0.5 };
    document.querySelectorAll('#toolbar [data-act]').forEach((b) => { if (b.dataset.act in on) b.setAttribute('aria-pressed', String(on[b.dataset.act])); });
  }
  function markMotions() {
    document.querySelectorAll('#motions button').forEach((b) => {
      const n = b.dataset.motion;
      b.classList.toggle('playing', n === 'talk' ? state.talking : Boolean(state.motion && state.motion.name === n));
      b.setAttribute('aria-pressed', String(n === 'talk' && state.talking));
    });
  }
  function setMode(mode) {
    // kept for scripts: follow / idle / talk / manual
    if (mode === 'talk') { state.mode = 'idle'; state.talking = true; }
    else { state.mode = mode; if (mode !== 'manual') state.talking = false; }
    markToolbar(); markMotions();
  }
  function setExpr(name) {
    state.expr = EXPR[name] ? name : 'normal';
    document.querySelectorAll('#exprs button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.expr === state.expr)));
  }
  function setBg(bg) {
    state.bg = BGS.includes(bg) ? bg : 'dark'; document.body.dataset.bg = state.bg;
    $('#btn-bg').textContent = `${t('tb_bg')}: ${t('bg_' + state.bg)}`;
  }
  function toggle(name, on) {
    if (name === 'dimensional') state.dimensional = on ?? !state.dimensional;
    if (name === 'wire') state.wire = on ?? !state.wire;
    if (name === 'layers') state.explodeTarget = (on ?? state.explodeTarget < 0.5) ? 1 : 0;
    if (name in state.auto) state.auto[name] = on ?? !state.auto[name];
    markToolbar();
  }
  function playMotion(name) {
    if (name === 'talk') { setVowel(''); state.talking = !state.talking; if (state.mode === 'manual') state.mode = 'follow'; }
    else if (MOTIONS[name]) {
      state.motion = { name, t0: state.t };
      if (name === 'hop') hop.v -= H * 0.55;
    }
    markMotions();
  }
  function setPart(id, on) {
    const p = parts.find((q) => q.id === id); if (!p) return;
    p.visible = on ?? !p.visible;
    const row = document.querySelector(`.layer[data-id="${id}"]`);
    if (row) { row.classList.toggle('off', !p.visible); row.querySelector('input').checked = p.visible; }
  }
  function resetAll() {
    lastInput = state.t; lastPat = -10; lastPoke = -10; state.affection = 0; state.annoyance = 0;
    poutUntil = 0; pokeCount = 0; wasDrowsy = false; seekDone = false; sleepDone = false; leanCur = 0;
    setVowel('');
    for (const d of drift) d.x = d.v = 0;
    patUntil = 0; state.reactExpr = null; gesture = null; canvas.style.cursor = '';
    state.pin = {}; state.manual = {}; Object.assign(S, S0); state.motion = null; state.talking = false;
    setExpr('normal'); setMode('follow'); curHair = 'orig';
    parts.forEach((p) => setPart(p.id, !p.hidden));
    document.querySelectorAll('.srow').forEach((r) => r.classList.remove('pinned'));
    document.querySelectorAll('#outfits button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.outfit === 'sailor')));
    document.querySelectorAll('#accs button').forEach((b) => b.setAttribute('aria-pressed', 'false'));
    document.querySelectorAll('#hairs button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.hair === 'orig')));
  }

  // layer labels in exploded view
  const labelBox = $('#labels');
  let labelsBuilt = false;
  function updateLabels() {
    if (state.explode < 0.3) { labelBox.hidden = true; return; }
    labelBox.hidden = false;
    if (!labelsBuilt) {
      labelBox.innerHTML = '';
      parts.forEach((p) => { const d = document.createElement('div'); d.className = 'lbl'; d.textContent = partName(p); labelBox.appendChild(d); p.lbl = d; });
      labelsBuilt = true;
    }
    const n = parts.length, placed = [];
    parts.forEach((p, i) => {
      const [dx, dy] = explodeOffset(i, n);
      const below = i % 2 === 0;
      const [sx, sy] = toScreen(p.crop.x + p.crop.w / 2 + dx, (below ? p.crop.y + p.crop.h : p.crop.y) + dy);
      let y = clamp(below ? sy + 6 : sy - 30, 4, vh - 30);
      // greedy de-overlap: many small face parts sit close together
      const w = p.lbl.offsetWidth || 90, hgt = 26;
      for (let guard = 0; guard < 20; guard++) {
        const hit = placed.find((b) => Math.abs(b.x - sx) < (b.w + w) / 2 + 4 && Math.abs(b.y - y) < hgt);
        if (!hit) break;
        y = below ? hit.y + hgt : hit.y - hgt;
      }
      placed.push({ x: sx, y, w });
      p.lbl.style.transform = `translate(${sx}px, ${clamp(y, 4, vh - 30)}px) translateX(-50%)`;
      p.lbl.style.opacity = p.visible ? String(clamp((state.explode - 0.3) / 0.5, 0, 1)) : '0';
    });
  }

  // parameter panel: grouped sliders that show live values; dragging one pins that parameter
  const GROUPS = [
    ['g_depth', [['s:depth', 0, 1], ['s:light', -1, 1]]],
    ['g_angle', [['ax', -1, 1], ['ay', -1, 1], ['az', -15, 15]]],
    ['g_face', [['eyeL', 0, 1.2], ['eyeR', 0, 1.2], ['ebx', -1, 1], ['eby', -1, 1], ['browY', -1, 1], ['browA', -1, 1], ['mOpen', 0, 1], ['mForm', -1, 1], ['cheek', 0, 1]]],
    ['g_body', [['bx', -1, 1], ['bz', -1, 1], ['armL', -0.12, 1.18], ['elbowL', -0.8, 1], ['armR', -0.12, 1.18], ['elbowR', -0.8, 1], ['s:breath', 0, 2], ['s:physics', 0, 2], ['s:hair', 0, 2], ['s:wind', 0, 1.5]]],
  ];
  const rows = [];
  function buildPanel() {
    const host = $('#params');
    for (const [title, list] of GROUPS) {
      const g = document.createElement('section'); g.className = 'pgroup';
      const h = document.createElement('h3'); h.dataset.i18n = title; g.appendChild(h);
      for (const [key, lo, hi] of list) {
        if (key === 'mOpen' && !hasOpen) continue;
        const setting = key.startsWith('s:'), k = setting ? key.slice(2) : key;
        const row = document.createElement('label'); row.className = 'srow';
        const name = document.createElement('span'); name.dataset.i18n = setting ? 's_' + k : 'p_' + k;
        const inp = document.createElement('input'); inp.type = 'range'; inp.min = lo; inp.max = hi; inp.step = 0.01;
        const out = document.createElement('output');
        const r = { k, setting, lo, hi, inp, out, row, active: false };
        inp.addEventListener('pointerdown', () => { r.active = true; });
        inp.addEventListener('pointerup', () => { r.active = false; });
        inp.addEventListener('pointercancel', () => { r.active = false; });
        inp.addEventListener('lostpointercapture', () => { r.active = false; });
        inp.addEventListener('input', () => {
          r.lastValue = undefined;
          const val = Number(inp.value);
          if (setting) S[k] = val;
          else { state.pin[k] = val; row.classList.add('pinned'); if (state.mode === 'manual') state.manual[k] = val; }
          paint(r, val);
        });
        row.addEventListener('dblclick', () => { if (setting) S[k] = S0[k]; else { delete state.pin[k]; row.classList.remove('pinned'); } });
        row.append(name, inp, out); g.appendChild(row); rows.push(r);
      }
      host.appendChild(g);
    }
    const g = document.createElement('section'); g.className = 'pgroup';
    const h = document.createElement('h3'); h.dataset.i18n = 'g_parts'; g.appendChild(h);
    parts.slice().reverse().forEach((p) => {
      const row = document.createElement('label'); row.className = 'layer'; row.dataset.id = p.id;
      const cb = document.createElement('input'); cb.type = 'checkbox'; cb.checked = p.visible;
      if (!p.visible) row.classList.add('off');
      cb.addEventListener('change', () => setPart(p.id, cb.checked));
      const name = document.createElement('span'); name.dataset.id = p.id;
      const size = document.createElement('small'); size.textContent = `${Math.round(p.crop.w)}×${Math.round(p.crop.h)}`;
      row.append(cb, name, size); g.appendChild(row);
    });
    host.appendChild(g);
  }
  function paint(r, val) {
    const text = r.k === 'az' ? val.toFixed(1) : val.toFixed(2);
    if (r.out.textContent !== text) r.out.textContent = text;
    r.inp.style.setProperty('--f', `${((val - r.lo) / (r.hi - r.lo)) * 100}%`);
  }
  function syncPanel() {
    for (const r of rows) {
      if (r.active) continue;
      const val = r.setting ? S[r.k] : r.k === 'eyeL' || r.k === 'eyeR' ? P[r.k] * blinkF : P[r.k];
      if (r.lastValue === val && r.lastInput === r.inp.value) continue;
      r.inp.value = val;
      r.lastValue = val;
      r.lastInput = r.inp.value;
      paint(r, val);
    }
  }

  function onPointer(e) { state.pointer = [e.clientX, e.clientY]; }
  function finishGesture(e) {
    if (!gesture || (e.pointerId != null && e.pointerId !== gesture.id)) return;
    const g = gesture;
    gesture = null;
    canvas.style.cursor = '';
    if (g.kind === 'body' && g.moved && e.type === 'pointerup' && e.timeStamp - g.time < 100) {
      drift[0].v = g.vx; drift[1].v = g.vy;
    }
    if (e.type !== 'pointerup' || g.moved || g.kind === 'pan' || g.patted) return;
    if (g.kind === 'head') {
      api.pat();
    } else {
      api.poke();
    }
  }
  function wire() {
    for (const type of ['pointerdown', 'pointermove', 'wheel', 'keydown']) {
      window.addEventListener(type, () => {
        if (wasDrowsy && state.t - lastInput > 4) {
          wasDrowsy = false;
          api.hop(0.18);
          api.react('surprised', 0.55);
          api.onMood?.('wake');
        }
        seekDone = false; sleepDone = false;
        lastInput = state.t; state.fpsLimit = 60;
      }, {passive:true});
    }
    document.querySelectorAll('#vowels button').forEach(b => b.addEventListener('click', () => setVowel(b.dataset.vowel)));
    window.addEventListener('pointermove', (e) => {
      const g = gesture;
      if (!g) { onPointer(e); return; }
      if (g.id !== e.pointerId) return;
      const dx = e.clientX - g.x, dy = e.clientY - g.y;
      if (!g.moved && Math.hypot(dx, dy) < 5) return;
      g.moved = true;
      if (g.kind === 'head') {
        g.ax = clamp(g.startX + dx / g.radius, -1, 1);
        g.ay = clamp(g.startY - dy / g.radius, -1, 1);
      } else {
        state.panX = g.px + dx; state.panY = g.py + dy;
        if (g.kind === 'body') {
          const elapsed = Math.max(12, e.timeStamp - g.time);
          g.vx = clamp(650 * (e.clientX - g.lastX) / elapsed, -410, 410);
          g.vy = clamp(650 * (e.clientY - g.lastY) / elapsed, -410, 410);
          g.time = e.timeStamp; g.lastX = e.clientX; g.lastY = e.clientY;
          state.panX = clamp(state.panX, 32 - g.centerX, vw - 32 - g.centerX);
          state.panY = clamp(state.panY, 32 - g.centerY, vh - 32 - g.centerY);
        }
      }
    });
    document.addEventListener('pointerleave', () => { state.pointer = null; });
    window.addEventListener('blur', (e) => { state.pointer = null; finishGesture(e); });
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'])
      window.addEventListener(type, finishGesture);
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    canvas.addEventListener('pointerdown', (e) => {
      if (gesture || !e.isPrimary || (e.button !== 0 && e.button !== 2)) return;
      const b = api.headBox(), x = e.clientX, y = e.clientY;
      const cx = b.x + b.w / 2, cy = b.y + b.h / 2;
      const head = Math.hypot((x - cx) / (b.w * 0.45), (y - cy) / (b.h * 0.5)) <= 1;
      const body = Math.abs(x - (ox + hc.x * base)) < W * base * 0.34 && y > cy && y < oy + H * base;
      const kind = e.button === 2 ? 'pan' : head ? 'head' : body ? 'body' : null;
      if (!kind || (kind !== 'pan' && state.explode > 0.1)) return;
      if (kind !== 'head') {
        state.panX += drift[0].x; state.panY += drift[1].x;
        for (const d of drift) d.x = d.v = 0;
      }
      gesture = { kind, lastX:x, lastY:y, time:e.timeStamp, vx:0, vy:0, id: e.pointerId, x, y, px: state.panX, py: state.panY,
        centerX: cx - state.panX, centerY: cy - state.panY,
        startX: P.ax, startY: P.ay, radius: Math.max(36, b.w * 0.38) };
      canvas.setPointerCapture(e.pointerId);
      canvas.style.cursor = 'grabbing';
    });
    canvas.addEventListener('wheel', (e) => { e.preventDefault(); state.zoom = clamp(state.zoom * Math.exp(-e.deltaY * 0.0012), 0.6, 3); }, { passive: false });
    canvas.addEventListener('dblclick', () => { state.zoom = 1; state.panX = 0; state.panY = 0; for (const d of drift) d.x = d.v = 0; });
    document.querySelectorAll('#exprs button').forEach((b) => b.addEventListener('click', () => { setExpr(b.dataset.expr); if (state.mode === 'manual') setMode('follow'); }));
    document.querySelectorAll('#motions button').forEach((b) => b.addEventListener('click', () => playMotion(b.dataset.motion)));
    document.querySelectorAll('#langs button').forEach((b) => b.addEventListener('click', () => applyLang(b.dataset.lang)));
    document.querySelectorAll('#toolbar [data-act]').forEach((b) => b.addEventListener('click', () => {
      const a = b.dataset.act;
      if (a === 'cam' || a === 'mic' || a === 'fx' || a === 'snap' || a === 'bubble') return; // handled by extras.js
      if (a === 'closeup') {
        state.closeup = !state.closeup;
        state.zoom = 1; state.panX = 0; state.panY = 0;
        b.setAttribute('aria-pressed', String(state.closeup));
        b.dataset.i18n = state.closeup ? 'tb_fullbody' : 'tb_closeup';
        b.textContent = t(b.dataset.i18n);
      }
      else if (a === 'follow') setMode(state.mode === 'follow' ? 'idle' : 'follow');
      else if (a === 'bg') setBg(BGS[(BGS.indexOf(state.bg) + 1) % BGS.length]);
      else if (a === 'view') { state.zoom = 1; state.panX = 0; state.panY = 0; }
      else toggle(a);
    }));
    $('#btn-preset').addEventListener('click', resetAll);
    const controls = document.querySelectorAll('#mobile-controls button');
    function openTray(selected) {
      for (const button of controls) {
        const open = button === selected;
        button.setAttribute('aria-expanded', String(open));
        document.getElementById(button.getAttribute('aria-controls')).classList.toggle('open', open);
      }
    }
    controls.forEach(button => button.addEventListener('click', () => {
      openTray(button.getAttribute('aria-expanded') === 'true' ? null : button);
    }));
    matchMedia('(max-width: ' + NARROW + 'px)').addEventListener('change', () => openTray(null));
    window.addEventListener('resize', resize);
    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        const selected = $('#mobile-controls [aria-expanded="true"]');
        if (selected) { openTray(null); selected.focus(); }
        return;
      }
      if (e.target.tagName === 'INPUT' || e.altKey || e.ctrlKey || e.metaKey) return;
      if (e.key === ' ' && e.target.closest('button')) return;
      if (e.key === 'w') toggle('wire'); if (e.key === 'e') toggle('layers');
      if (e.key === ' ') { e.preventDefault(); playMotion('hop'); }
    });
  }

  // ---------------------------------------------------------------- boot
  function pickLang() {
    const q = new URLSearchParams(location.search).get('lang');
    if (q && I18N[q]) return q;
    try { const s = localStorage.getItem('l2d-lang'); if (s && I18N[s]) return s; } catch (e) { /* ignore */ }
    const n = (navigator.language || 'en').toLowerCase();
    return n.startsWith('zh') ? 'zh' : n.startsWith('ja') ? 'ja' : 'en';
  }

  let deadline = 0, last = performance.now(), frames = 0, fpsT = 0, sliderT = 0;
  document.addEventListener('visibilitychange', () => {
    last = performance.now(); deadline = 0; frames = fpsT = 0;
  });
  function frame(now) {
    const elapsed = (now - last) / 1000;
    if (document.hidden || now + 1 < deadline) {
      requestAnimationFrame(frame); return;
    }
    const period = 1000 / state.fpsLimit;
    deadline = Math.max(now - period * 0.45, deadline || now) + period;
    // Slow frames still advance the animation clock. Bound catch-up after a
    // stall and keep every physics step inside the 50 ms integration limit.
    const dt = clamp(elapsed, 0, 0.25); last = now;
    if (!api.frozen) {
      const steps = Math.ceil(dt / 0.05);
      for (let i = 0; i < steps; i++) update(dt / steps);
    }
    render();
    frames++; fpsT += elapsed; sliderT += dt;
    if (fpsT >= 0.5) { state.fps = Math.round(frames / fpsT); frames = 0; fpsT = 0; $('#fps').textContent = state.fps + ' FPS'; }
    if (sliderT > 0.08) { syncPanel(); sliderT = 0; }
    requestAnimationFrame(frame);
  }

  // public hooks for QA / recording scripts / extras
  const api = {
    ready: false, frozen: false, state, params: P, settings: S, parts, landmarks: L,
    camTrack: { active: false, hasEyes: false, target: {} },
    micLevel: 0, micVowel: null, setVowel,
    toScreen,
    hop(str = 0.42) { hop.v -= H * str; },
    react(expr, dur = 1.4) { state.reactExpr = expr; state.reactUntil = state.t + dur; },
    setHair(id) { if (id in HAIR_DYE) curHair = id; },
    setOutfit(id) {
      parts.forEach((p) => { if (p.outfit) setPart(p.id, p.outfit === id); });
    },
    toggleAcc(id, on) {
      const p = parts.find((x) => x.acc === id);
      if (!p) return false;
      const next = on === undefined ? !p.visible : Boolean(on);
      setPart(p.id, next);
      return next;
    },
    setParams(obj, opts = {}) {
      setMode('manual');
      if (opts.reset) state.manual = {};
      Object.assign(state.manual, obj);
      if (opts.instant) Object.assign(P, ZERO, state.manual);
    },
    get dragging() { return gesture?.kind; },
    pat() {
      if (gesture) gesture.patted = true;
      patUntil = state.t + 1.4;
      lastInput = state.t;
      wasDrowsy = false;
      if (state.t < poutUntil) {
        poutUntil = 0; pokeCount = 0; state.annoyance = 0;
        state.affection = 1; lastPat = state.t;
        api.react('smile', 2.4);
        playMotion('wave');
        api.burst?.('heart', 8);
        api.onMood?.('forgive');
        return;
      }
      state.affection = state.t - lastPat < 6 ? Math.min(3, state.affection + 1) : 1;
      lastPat = state.t;
      api.react(state.affection === 3 ? 'shy' : 'smile', state.affection === 3 ? 2.3 : 1.4);
      if (state.affection === 2) api.hop(0.14);
      api.burst?.('heart', 6);
      api.onMood?.(state.affection === 3 ? 'pat3' : state.affection === 2 ? 'pat2' : 'pat1');
    },
    poke() {
      lastInput = state.t;
      wasDrowsy = false;
      pokeCount = state.t - lastPoke < 7 ? pokeCount + 1 : 1;
      lastPoke = state.t;
      state.annoyance = Math.min(3, pokeCount);
      if (pokeCount >= 3) {
        poutUntil = state.t + 14;
        api.hop(0.22);
        api.react('angry', 3.2);
        api.burst?.('anger', 5);
        api.onMood?.('pout');
      } else if (pokeCount === 2) {
        api.hop(0.26);
        api.react('surprised', 1.2);
        api.burst?.('sparkle', 5);
        api.onMood?.('poke2');
      } else {
        api.hop(0.32);
        api.react('wink', 1.1);
        api.burst?.('sparkle', 4);
        api.onMood?.('poke1');
      }
    },
    reactWardrobe(kind) {
      lastInput = state.t;
      wasDrowsy = false;
      api.react('smile', 1.6);
      api.onMood?.(kind === 'acc' ? 'acc' : 'outfit');
    },
    headBox() {
      computeView();
      const top = Math.min(L.hairTop, L.head.y), x0 = L.head.x - L.head.w * 0.35, x1 = L.head.x + L.head.w * 1.35;
      const bottom = L.head.y + L.head.h * 1.25;
      const [sx, sy] = toScreen(x0, top - L.head.h * 0.08), [ex, ey] = toScreen(x1, bottom);
      const center = [0, 0];
      headXform(hc.x, hc.y, 0, center);
      return { x: sx + (center[0] - hc.x) * base, y: sy + (center[1] - hc.y) * base, w: ex - sx, h: ey - sy };
    },
    setExpression: setExpr, setMode, setLang: applyLang, setBackground: setBg, toggle,
    playMotion, setPart, reset: resetAll,
    setSetting(k, val) { if (k in S) S[k] = val; },
    pin(obj) { Object.assign(state.pin, obj); },
    setAuto(a) { Object.assign(state.auto, a); markToolbar(); },
    pointerAt(x, y) { state.pointer = [x, y]; },
    settle(seconds = 1) { for (let i = 0; i < seconds * 60; i++) update(1 / 60); render(); syncPanel(); },
    fps: () => state.fps,
  };
  window.live2d = api;

  // Lite rigs have no open-mouth layer: hide talking instead of faking it with a stretched lip line
  if (!hasOpen) { const tb = document.querySelector('#motions [data-motion="talk"]'); if (tb) tb.hidden = true; }
  parts.forEach(buildMesh);
  buildPanel(); resize(); wire();
  setBg(new URLSearchParams(location.search).get('bg') || 'dark');
  applyLang(pickLang()); setMode('follow'); setExpr('normal');
  Promise.all(parts.map(loadTex)).then(() => {
    document.body.classList.add('ready');
    api.ready = true;
    if (new URLSearchParams(location.search).get('demo') === 'depth') {
      $('#btn-closeup').click();
      state.closeupCur = 1;
      if (!matchMedia('(prefers-reduced-motion: reduce)').matches) playMotion('turn');
    }
    requestAnimationFrame((n) => { last = n; requestAnimationFrame(frame); });
  }).catch((e) => { console.error(e); $('#fallback').hidden = false; });
})();
