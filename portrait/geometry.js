// Dimensions are in the 756 × 1344 sailor illustration's coordinates. Convert
// to Three's Y-up system once, at the boundary between the sculpt and renderer.
import * as T from 'three';

export const {sin, cos, PI, sqrt, abs, max, min, exp, pow} = Math;
export const {clamp, lerp} = T.MathUtils;
export const smooth = (x, a, b) => T.MathUtils.smoothstep(x, a, b);
export const bell = (x, center, radius) => exp(-(((x - center) / radius) ** 2));
export const tau = 2 * PI;
export const rgb = hex => new T.Color(hex);
export const mix = (a, b, t) => rgb(a).lerp(rgb(b), t);

export function canvas(w, h) {
  const el = document.createElement('canvas');
  el.width = w;
  el.height = h;
  return el;
}

export function texture(image, dynamic = false) {
  const map = new T.CanvasTexture(image);
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = dynamic ? 1 : 4;
  if (dynamic) {
    map.generateMipmaps = false;
    map.minFilter = T.LinearFilter;
  }
  return map;
}

// The painted vertex colours and UVs also work in unlit glTF viewers. The web
// viewer adds a soft cel shadow and a cool edge light as the model turns.
export function paint(name, map = null, kind = 'fabric') {
  const mat = new T.MeshBasicMaterial({ vertexColors: true, map });
  mat.name = name;
  if (kind === 'ink') return mat;
  const skin = kind === 'skin';
  const hair = kind === 'hair';
  const metal = kind === 'metal';
  const knit = kind === 'knit';
  const stretch = kind === 'stretch';
  mat.customProgramCacheKey = () => 'mio-' + kind;
  mat.onBeforeCompile = shader => {
    shader.vertexShader = 'varying vec3 vPaintNormal;\n' + shader.vertexShader
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        #ifdef USE_SKINNING
          vPaintNormal = normalize(normalMatrix * objectNormal);
        #else
          vPaintNormal = normalize(normalMatrix * normal);
        #endif
        `);
    shader.fragmentShader = 'varying vec3 vPaintNormal;\n' + shader.fragmentShader
      .replace('#include <color_fragment>', `
        ${hair && map ? `// The hair maps encode scalar strand light. If a mobile
          // driver supplies an empty texture, fall back to the vertex dye.
          float fibre = diffuseColor.g;
          // An empty mask leaves the hair colour intact.
          float glint = smoothstep(.70,.95,fibre);
          diffuseColor.rgb = vec3(fibre < .085 ? .53 : clamp(fibre,.24,1.));
        ` : ''}
        #include <color_fragment>
        vec3 n = normalize(vPaintNormal);
        if (!gl_FrontFacing) n = -n;
        float light = dot(n, vec3(-.43, .55, .714));
        float shade = .55 * smoothstep(-.52,.74,light) + .45 * smoothstep(.0,.16,light);
        ${stretch ? `// Diffused light preserves a continuous seam across panels.
          shade = .18 + .71*smoothstep(-.68,.98,light);
          float clothLight=max(0.,dot(n,vec3(-.28,.44,.85)));
          diffuseColor.rgb *= .98 + .11*pow(clothLight,6.);
        ` : ''}
        ${knit ? `// A wide, diffused key on the sweater follows the normals
          // across the whole panel, including the return into the armhole.
          shade = .84 * smoothstep(-.19,.96,light) + .16 * smoothstep(-.09,.30,light);
          float weaveLight = max(0.,dot(n,vec3(-.206,.352,.913)));
          diffuseColor.rgb *= .95 + .27 * pow(weaveLight, 10.);
        ` : ''}
        float rim = pow(clamp(1.0 - abs(n.z), 0., 1.), 3.);
        float edge = (.44 + .56 * smoothstep(-.25,.75,dot(n,vec3(.72,.56,-.4)))) * rim;
        diffuseColor.rgb *= mix(${skin ? 'vec3(.98,.72,.72)' : 'vec3(.60,.60,.74)'}, vec3(1.05,1.02,1.04), shade);
        diffuseColor.rgb += edge * ${hair ? 'vec3(.22,.26,.50)' : skin ? 'vec3(.10,.12,.20)' : 'vec3(.08,.095,.17)'};
        ${hair && map ? `
          float sky = smoothstep(-.5,.92,dot(n,vec3(-.20,.62,.76)));
          diffuseColor.rgb += glint * (.42+.58*sky) * vec3(.103,.079,.14);
        ` : ''}
        ${metal ? 'diffuseColor.rgb += vec3(.66,.65,.83) * pow(max(0.,dot(n,vec3(-.31,.43,.847))),16.);' : ''}
      `);
  };
  return mat;
}

export function group(parent, name, x = 0, y = 0, z = 0) {
  const g = new T.Group();
  g.name = name;
  g.position.set(x, -y, z);
  parent.add(g);
  return g;
}

export function joint(parent, name, x, y, z) {
  const pivot = group(parent, name, x, y, z);
  return {pivot, art: group(pivot, name + ' art', -x, -y, -z)};
}

// Evaluate a Catmull-Rom curve with arbitrary component count. Keeping the
// width and twist on the same curve avoids kinks at a section boundary.
export function spline(rows) {
  return t => {
    const u = clamp(t, 0, 1) * (rows.length - 1);
    const i = min(rows.length - 2, Math.floor(u));
    const a = rows[max(0, i - 1)], b = rows[i], c = rows[i + 1], d = rows[min(rows.length - 1, i + 2)];
    const f = u - i, f2 = f * f, f3 = f2 * f;
    return b.map((p, k) =>
      p + .5 * ((c[k] - a[k]) * f + (2 * a[k] - 5 * p + 4 * c[k] - d[k]) * f2
        + (3 * (p - c[k]) + d[k] - a[k]) * f3));
  };
}

// Hermite interpolation with limited tangents for sections sampled by height.
// Unlike a parametric curve, this can be evaluated at the same Y on a collar,
// a jacket and a line of piping, even with completely different tessellation.
export function profile(rows) {
  const slopes = rows.slice(1).map((r, j) => r.slice(1).map((v, k) =>
    (v - rows[j][k + 1]) / (r[0] - rows[j][0])));
  const tangents = rows.map((r, j) => r.slice(1).map((_, k) => {
    const a = slopes[max(0, j - 1)][k], b = slopes[min(slopes.length - 1, j)][k];
    return a * b > 0 ? 2 * a * b / (a + b) : 0;
  }));
  return y => {
    let j = 0;
    while (j < rows.length - 2 && rows[j + 1][0] < y) j++;
    const a = rows[j], b = rows[j + 1], h = b[0] - a[0];
    const f = clamp((y - a[0]) / h, 0, 1);
    return tangents[j].map((v, k) => lerp(a[k + 1], b[k + 1], f * f * (3 - 2 * f))
      + h * f * (1 - f) * ((1 - f) * v - f * tangents[j + 1][k]));
  };
}

const white = rgb(0xffffff);
const inks = new WeakMap();

function outline(parent, mesh, size, colour) {
  // Build the reversed hull explicitly. GLTFExporter cannot represent a
  // BackSide material, so this also preserves the contour in an exported pose.
  const source = mesh.geometry;
  const {position, normal} = source.attributes;
  const xyz = position.array.slice(), colors = new Float32Array(xyz.length);
  const c = rgb(colour ?? 0x231b35);
  const taper=typeof size==='function';
  const visible=taper ? new Uint8Array(position.count) : null;
  for (let i=0;i<position.count;i++) {
    const width=taper ? size(-position.getY(i)) : size;
    if(visible) visible[i]=width>0;
    const k=3*i;
    xyz[k]+=width*normal.array[k];
    xyz[k+1]+=width*normal.array[k+1];
    xyz[k+2]+=width*normal.array[k+2];
    c.toArray(colors,k);
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.BufferAttribute(xyz, 3));
  g.setAttribute('color', new T.BufferAttribute(colors, 3));
  if(visible) {
    // Fully faded lines must not leave a reversed face exactly on the
    // skin. Such triangles sparkle at grazing angles on a phone.
    const tri=source.index.array, indices=[];
    for(let i=0;i<tri.length;i+=3) {
      const a=tri[i], b=tri[i+1], c=tri[i+2];
      if(visible[a]||visible[b]||visible[c]) indices.push(c,b,a);
    }
    g.setIndex(indices);
  } else g.setIndex(new T.BufferAttribute(source.index.array.slice().reverse(),1));
  g.computeVertexNormals();
  if (!inks.has(parent)) inks.set(parent, paint('Ink', null, 'ink'));
  const stroke = new T.Mesh(g, inks.get(parent));
  stroke.name = mesh.name + ' outline';
  parent.add(stroke);
}

// point(u,v) returns [x, y, z, colour, optionalU, optionalV]. u travels from
// left to right across the front. The first and last columns share normals
// on a sealed surface even if they need distinct texture coordinates.
export function grid(parent, name, mat, cols, rows, point, options = {}) {
  const count = (rows + 1) * (cols + 1);
  const xyz = new Float32Array(count * 3), colors = new Float32Array(count * 3);
  const uv = mat.map ? new Float32Array(count * 2) : null;
  const indices = [];
  for (let j = 0, k = 0; j <= rows; j++) {
    for (let i = 0; i <= cols; i++, k++) {
      const u = i / cols, v = j / rows;
      const [x, y, z, c = white, s = u, t = v] = point(u, v, i, j);
      xyz.set([x, -y, z], k * 3);
      (c.isColor ? c : rgb(c)).toArray(colors, k * 3);
      if (uv) uv.set([s, 1 - t], k * 2);
      if (i && j && !options.omit?.(i-1, j-1)) {
        const a = k - cols - 2, b = k - cols - 1;
        indices.push(a, k - 1, k, a, k, b);
      }
    }
  }
  if (options.flip) indices.reverse();
  const g = new T.BufferGeometry();
  g.setIndex(indices);
  g.setAttribute('position', new T.BufferAttribute(xyz, 3));
  g.setAttribute('color', new T.BufferAttribute(colors, 3));
  if (uv) g.setAttribute('uv', new T.BufferAttribute(uv, 2));
  g.computeVertexNormals();
  if (options.wrap) {
    const n = g.attributes.normal;
    const n1 = new T.Vector3(), n2 = new T.Vector3();
    for (let j = 0; j <= rows; j++) {
      const a = (cols + 1) * j, b = a + cols;
      n1.fromBufferAttribute(n, a).add(n2.fromBufferAttribute(n, b)).normalize();
      n.setXYZ(a, n1.x, n1.y, n1.z);
      n.setXYZ(b, n1.x, n1.y, n1.z);
    }
  }
  const mesh = new T.Mesh(g, mat);
  mesh.name = name;
  parent.add(mesh);
  if (options.ink) outline(parent, mesh, options.ink, options.line);
  return mesh;
}

export function lathe(parent, name, mat, cols, rows, point, opts) {
  return grid(parent, name, mat, cols, rows, (u, v, i, j) =>
    point((u - .5) * tau, v, i, j), {...opts, wrap: true});
}

export function oval(parent, name, mat, center, radius, color, opts = {}) {
  return lathe(parent, name, mat, opts.cols || 16, opts.rows || 12, (a, t) => {
    const b = PI * t;
    const x = sin(a) * sin(b) * radius[0], y = -cos(b) * radius[1], z = cos(a) * sin(b) * radius[2];
    const f = opts.angle || 0;
    return [center[0] + x * cos(f) - y * sin(f), center[1] + y * cos(f) + x * sin(f),
      center[2] + z, typeof color === 'function' ? color(a, t) : color];
  }, opts);
}

// Sweep a closed elliptical section along a curve. Choose a front-facing
// reference axis for very bent sections such as hands and ribbon loops.
export function sweep(parent, name, mat, path, shade, opts = {}) {
  const rows = opts.rows || (path.length - 1) * 4;
  const at = spline(path);
  const frames = Array.from({length: rows + 1}, (_, j) => {
    const t = j / rows, [x, y, z, w, d = w, twist = 0] = at(t);
    const along = new T.Vector3().fromArray(at(t + .001)).sub(new T.Vector3().fromArray(at(t - .001))).normalize();
    const front = new T.Vector3(sin(twist), 0, cos(twist));
    const side = new T.Vector3().crossVectors(along, front);
    if (side.lengthSq() < .001) side.set(1, 0, 0);
    side.normalize();
    front.crossVectors(side, along).normalize();
    return {x, y, z, w: max(.006, w), d: max(.006, d), side, front};
  });
  return lathe(parent, name, mat, opts.cols || 12, rows, (a, t, i, j) => {
    const {x, y, z, w, d, side, front} = frames[j];
    const sx = sin(a), cz = cos(a);
    const r = opts.scale ? opts.scale(a, t) : 1;
    const m = sx * w * r, n = cz * d * r;
    const px = x + m * side.x + n * front.x;
    const py = y + m * side.y + n * front.y;
    const pz = z + m * side.z + n * front.z;
    const color = typeof shade === 'function' ? shade(a, t, px, py, pz) : shade;
    const uv = opts.uv ? opts.uv(a, t, px, py, pz) : [];
    return [px, py, pz, color, ...uv];
  }, opts);
}

export function line(parent, name, mat, path, radius, color, opts) {
  return sweep(parent, name, mat, path.map(([x, y, z, s = 1]) =>
    [x, y, z, s * radius]), color, {cols: 6, rows: (path.length - 1) * 2, ...opts});
}

// Combine rigid pieces sharing a material in each local joint. No per-frame
// CPU vertex updates. Moving parts remain independently articulated.
export function batch(parent) {
  const sets = new Map();
  for (const child of parent.children) {
    if (child.isGroup) { batch(child); continue; }
    if (!child.isMesh) continue;
    if (!sets.has(child.material)) sets.set(child.material, []);
    sets.get(child.material).push(child);
  }
  for (const [mat, pieces] of sets) {
    if (pieces.length < 2) continue;
    const total = pieces.reduce((n, m) => n + m.geometry.attributes.position.count, 0);
    const g = new T.BufferGeometry();
    const attrs = Object.entries(pieces[0].geometry.attributes);
    for (const [name, {itemSize,array}] of attrs) {
      g.setAttribute(name, new T.BufferAttribute(new array.constructor(total * itemSize), itemSize));
    }
    const indices = [];
    let offset = 0;
    for (const mesh of pieces) {
      const src = mesh.geometry;
      for (const [key, {itemSize}] of attrs)
        g.attributes[key].array.set(src.attributes[key].array, offset * itemSize);
      for (const i of src.index.array) indices.push(i + offset);
      offset += src.attributes.position.count;
      parent.remove(mesh);
      src.dispose();
    }
    g.setIndex(indices);
    const merged = new T.Mesh(g, mat);
    merged.name = parent.name + ' · ' + mat.name;
    parent.add(merged);
  }
}
