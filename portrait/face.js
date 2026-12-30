import {abs, bell, canvas, cos, lathe, lerp, line, max, mix, oval, paint, pow, profile,
  sin, smooth, texture} from './geometry.js';
import model from './art.js?v=atelier1';

const skin = '#ffebdf';
const centerX = 377.72;
const resolution = 5;
const bounds = [-70, 222, 140, 122];

export async function artwork() {
  const layers = new Map();
  await Promise.all(model.parts.map(async ({id, src, crop}) => {
    const image = new Image();
    image.src = src;
    await image.decode();
    layers.set(id, {image, crop});
  }));
  return layers;
}

function fill(ctx, path, colour, line, width) {
  const p = new Path2D(path);
  ctx.fillStyle = colour;
  ctx.fill(p);
  if (line) {
    ctx.strokeStyle = line;
    ctx.lineWidth = width;
    ctx.stroke(p);
  }
  return p;
}

function detail(ctx, path, colour, width) {
  ctx.strokeStyle = colour;
  ctx.lineWidth = width;
  ctx.stroke(new Path2D(path));
}

function spot(ctx, x, y, w, h, color) {
  ctx.beginPath();
  ctx.ellipse(x, y, w, h, 0, 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.fill();
}

// Design both eyes in the right-eye frame. A single curved skin surface
// carries the lids, iris and brows, so none can separate at grazing angles.
function eye(ctx, layers, sign, state) {
  const {closed, smile, lookX, lookY, surprise} = state;
  ctx.save();
  ctx.scale(sign, 1);
  const eyeY = 281 - .8 * smile;
  const outer = 53.6;
  const openness = (1 - closed) * (1 - .13 * smile + .06 * surprise);
  const lift = 2.4 * smile;
  const top = eyeY + lerp(5.8 - 8 * smile, -13.8, openness);
  const bottom = eyeY + lerp(6 - lift * 2, 11.2 - lift, openness);
  const corner = eyeY + lerp(2 - lift, -5.6, openness);
  const inner = eyeY + lerp(3.7 - lift, -1.5, openness);
  // Both lids converge to exactly the same curve at full closure. A
  // smiling eye curves upwards, while an ordinary blink closes downwards.
  const rest = eyeY + 8.5 - 14.7 * smile;
  const u1 = lerp(rest, eyeY - 16.8, openness);
  const u2 = lerp(rest, eyeY - 19.8, openness);
  const l1 = lerp(rest, eyeY + 15.7 - lift, openness);
  const l2 = lerp(rest, eyeY + 16.6 - lift, openness);
  const upper = `M17.8 ${inner} C21 ${u1} 42 ${u2} ${outer} ${corner}`;
  const lower = `C${42 + 7*openness} ${l2} ${21 - 2.1*openness} ${l1} 17.8 ${inner}`;
  const lid = new Path2D(upper + ' ' + lower + 'Z');

  const rise = 2.7 * smile + 3.5 * surprise - .6 * closed;
  ctx.save();
  ctx.translate(0, -rise);
  fill(ctx, 'M16 250 C25 243 41 244 51 250 Q37 245 24 249 L17 251Z', '#593444');
  detail(ctx, 'M16.3 250.7 Q31 242.4 49 249.5', '#452439', .55);
  ctx.restore();

  if (openness > .045) {
    ctx.save();
    ctx.clip(lid);
    const whites = ctx.createLinearGradient(0, top, 0, bottom);
    whites.addColorStop(0, '#a090a6');
    whites.addColorStop(.42, '#f7f4fd');
    whites.addColorStop(1, '#fffdf7');
    ctx.fillStyle = whites;
    ctx.fillRect(11, 254, 49, 45);

    const x = 33.4 + sign * lookX * 3.4;
    const y = 281.1 + lookY * 2.7;
    const r = 10.9 - surprise * .8;
    const iris = ctx.createLinearGradient(0, y - 12, 0, y + 12);
    iris.addColorStop(0, '#2a193c');
    iris.addColorStop(.42, '#683f91');
    iris.addColorStop(.8, '#b581dc');
    iris.addColorStop(1, '#f7cbfc');
    spot(ctx, x, y, r, 12.4, iris);
    ctx.strokeStyle = '#472947';
    ctx.lineWidth = .95;
    ctx.stroke();
    // The original purple irises include the artist's pupil and reflections.
    // Keep the direction of the catchlights consistent on the two source eyes.
    const {image, crop} = layers.get('iris');
    ctx.save();
    ctx.clip();
    ctx.translate(x, y);
    ctx.scale(sign, 1);
    ctx.drawImage(image, crop.x - centerX - sign * 33.4, crop.y - 281.1, crop.w, crop.h);
    spot(ctx, 0, -.6, 3.45, 5.35, '#422550cf');
    spot(ctx, -.35, -1.65, 2.5, 3.2, '#28173cbf');
    spot(ctx, -4.65, -6.2, 2.68, 2.45, '#fffcff');
    spot(ctx, -.6, -6.7, .96, .9, '#fff6f8');
    spot(ctx, 5.9, 5.2, 1.08, 1.12, '#fff0ff');
    spot(ctx, -3.8, 6.8, .85, .85, '#fdebff');
    ctx.restore();
    const shadow = ctx.createLinearGradient(0, top - 2, 0, top + 8);
    shadow.addColorStop(0, '#3916369c');
    shadow.addColorStop(1, '#39244700');
    ctx.fillStyle = shadow;
    ctx.fillRect(12, top - 6, 48, 16);
    ctx.restore();
    ctx.save();
    ctx.globalAlpha = smooth(openness, .35, .83);
    detail(ctx, `M26.2 ${bottom - 1} Q35 ${bottom + 1.4} 40 ${bottom - .7}`, '#723a4a', .59);
    detail(ctx, `M44 ${bottom - .9} l2 -.7 M47 ${bottom - 2.6} l1.2 -.4`, '#72404c', .59);
    ctx.restore();
    if (openness > .6)
      detail(ctx, `M18 ${top + 3} Q27 ${top - 8.9} 42 ${top - 4.1}`, '#955e5a', .6);
  }

  const wing = lerp(3.9, 7.6, openness);
  const lash = `M17.5 ${inner + .55}
    C20.4 ${u1 - 2.3} 37 ${u2 - 6.4} 48 ${corner - wing}
    L49 ${corner - wing - 3} Q50.3 ${corner - wing + 1.3} 56.2 ${corner - wing + .5}
    L53.6 ${corner - wing * .57} L59 ${corner - wing * .64}
    Q55 ${corner - .8} 52.1 ${corner + 1.2 + openness * 3.2}
    C44 ${u2 + 2} 22.2 ${u1 + 1.2} 17.5 ${inner + .55}Z`;
  const lashColor = ctx.createLinearGradient(16, 0, 56, 0);
  lashColor.addColorStop(0, '#85443c');
  lashColor.addColorStop(.45, '#371c2e');
  lashColor.addColorStop(1, '#643232');
  fill(ctx, lash, lashColor);
  ctx.restore();
}

function mouth(ctx, {smile, mouth: openness, round}) {
  const w = 11.7 + 3.4 * smile - round * 5;
  const h = openness * (12 + 2 * round);
  ctx.save();
  ctx.translate(0, 323.5);
  const lift = 1.8 + 2.5 * smile;
  spot(ctx, 0, 3 + .55 * h, 6.1, 1.8, '#e8918229');
  const curve = `M${-w} ${-lift} Q0 ${lift + 2 - h * .76} ${w} ${-lift}`;
  if (h > .5) {
    const path = fill(ctx, curve + `C${w * .65} ${h + lift} ${-w * .65} ${h + lift} ${-w} ${-lift}`,
      '#8d344c', '#622640', .72);
    ctx.clip(path);
    spot(ctx, 0, .88 * h, w * .88, .56 * h, '#f9868b');
    spot(ctx, 0, .66 * h, w * .36, .12 * h, '#ffadb2');
    if (h > 3) detail(ctx, curve, '#fff3e5', 2.2 + smile);
  } else {
    detail(ctx, curve, '#753844', .98);
    spot(ctx, 1, 1.4, 3, .47, '#fff3ed');
  }
  ctx.restore();
}

function expressions(layers) {
  const [x, y, w, h] = bounds;
  const image = canvas(w * resolution, h * resolution);
  const ctx = image.getContext('2d', {alpha: false});
  ctx.setTransform(resolution, 0, 0, resolution, -x * resolution, -y * resolution);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.fillStyle = skin;
  ctx.fillRect(x, y, w, h);
  const base = layers.get('head_base');
  const b = base.crop;
  // Keep the blush, nose light and subtle skin tone from the painted face.
  // The new jaw and ears have their own contours, outside the source mask.
  const patch = canvas(base.image.width, base.image.height);
  const source = patch.getContext('2d');
  source.drawImage(base.image, 0, 0);
  const pixels = source.getImageData(0, 0, patch.width, patch.height);
  for (let j = 0; j < patch.height; j++) {
    const y = b.y + j * b.h / patch.height;
    const width = 61 - 12 * smooth(y, 278, 310) - 25 * smooth(y, 310, 335);
    for (let i = 0; i < patch.width; i++) {
      const x = (i / patch.width - .5) * b.w;
      const fade = 1 - smooth(abs(x), width - 12, width);
      pixels.data[(j * patch.width + i) * 4 + 3] *= fade * (1 - smooth(y, 316, 336)) * smooth(y, 226, 256);
    }
  }
  source.putImageData(pixels, 0, 0);
  ctx.drawImage(patch, b.x - centerX, b.y, b.w, b.h);
  const blush = canvas(image.width, image.height);
  blush.getContext('2d').drawImage(image, 0, 0);
  const map = texture(image, true);
  let key = '';
  function update(state) {
    // Static between expressions. Quantise sub-pixel gaze changes to avoid
    // unnecessary canvas uploads on high-refresh phones.
    const quantized = {};
    for (const [name, n] of Object.entries(state)) quantized[name] = Math.round(n * 18) / 18;
    const next = Object.values(quantized).join('/');
    if (key === next) return;
    key = next;
    ctx.drawImage(blush, x, y, w, h);
    for (const sign of [-1, 1]) eye(ctx, layers, sign, quantized);
    mouth(ctx, quantized);
    map.needsUpdate = true;
  }
  return {map, update};
}

const contour = profile([
  // height, half-width, side plane, front, back
  [155, .15, -2, -1.9, -2.1], [159, 25, -2, 21, -26], [175, 51, -2, 46, -51],
  [204, 70, -2, 64, -68], [236, 75, -1, 70, -71], [260, 71, 0, 70, -66],
  [276, 66.8, 2, 69, -62], [295, 61.5, 4, 71, -55], [309, 55.8, 8, 70, -43],
  [322, 48.8, 15, 67.4, -28], [333, 37.7, 24, 64.7, -9], [343, 21.5, 36, 60.2, 14],
  [349.8, 7.6, 47, 56.2, 38], [352, .14, 52, 52.15, 51.8]
]);

export function buildFace(parent, layers, mats) {
  const expression = expressions(layers);
  const face = paint('Blush & expression', expression.map, 'skin');
  const [u, v, w, h] = bounds;
  lathe(parent, 'Face_front', face, 72, 62, (angle, t) => {
    // Put samples around the eyes, nose and jaw. The hair hides the
    // coarser part of the skull, including its UV seam.
    const a = angle - .29 * sin(angle);
    const y = 352 - 197 * pow(1 - t, 1.4);
    const [width, side, front, back] = contour(y);
    const k = cos(a), x = width * sin(a);
    const cheek = 1.9 * bell(abs(x), 33, 19) * bell(y, 302, 17);
    const eye = 2.6 * bell(abs(x), 34, 18) * bell(y, 277, 12);
    const nose = bell(x, 0, 8.5) * (6.45 * bell(y, 300.9, 6.75) + 2.6 * bell(y, 293, 13));
    const lip = bell(x, 0, 10) * (1.4 * bell(y, 323, 4) - .8 * bell(y, 331, 4.5));
    const z = k < 0 ? lerp(side, back, -k) :
      lerp(side, front, pow(k, .82)) + smooth(k, .1, .6) * (cheek - eye + nose + lip);
    const fringe = (1 - smooth(y + 5 * sin(x * .13), 223, 269)) * .42;
    const shade = max(fringe, .38 * (1 - smooth(k, 0, .67)), .28 * smooth(y, 333, 352));
    const c = mix(0xffffff, 0xee9586, shade);
    return [x, y, z, c, k > 0 ? (x - u) / w : 0, (y - v) / h];
  }, {ink: .85, line: 0x723946});

  for (const s of [-1, 1]) {
    // The ear is a shallow cup, tilted forward from the side of the skull.
    const ear = (u, v, height) => [s * (66.1 + .55 * u + .836 * height - .19 * v),
      288.6 + v, 4 - .836 * u + .55 * height];
    const rings = [[.01, -10], [.78, -6.7], [1, .2], [.95, 5.3], [.81, 8.6],
      [.71, 7.7], [.64, 5.6], [.48, 5.5], [.24, 5.1], [.01, 5]];
    lathe(parent, 'Ear', mats.skin, 28, rings.length - 1, (a, t, i, j) => {
      const [r, d] = rings[j], v = -cos(a) * r;
      const color = [0xf5a097, 0xffb9ad, 0xf7b6a8, 0xffdbcb, 0xffeee0,
        0xf1b09d, 0xd77f7b, 0xf7a499, 0xf7b3a5, 0xec9389][j];
      return [...ear(14.4 * sin(a) * r * (1 - .23 * v), v * 21.8, d), color];
    }, {flip: s < 0, ink: .64, line: 0x884652});
    const edge = [[-5,-12,6.6,.1],[1,-8.4,7.9,1],[5,-2,7.8,1],[5,4,8.8,1],[1,9,8.6,.24]];
    line(parent, 'Antihelix', mats.skin, edge.map(([u, v, d, k]) => [...ear(u, v, d), k]),
      1.5, 0xffdfcb, {rows: 14});
    oval(parent, 'Tragus', mats.skin, ear(-6, 4, 7.3), [2.4, 4, 3], 0xffcfbb, {cols: 10, rows: 7});
  }
  return expression.update;
}
