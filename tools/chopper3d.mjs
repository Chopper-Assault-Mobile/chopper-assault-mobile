// A small helicopter in three dimensions, drawn straight to hard-edged pixels in a few flat colours,
// so that the app icon can show it from any angle in the game's own style. Nothing to install.
//
//   node tools/chopper3d.mjs POSES.json FOLDER
//
// POSES.json: { "name": { yaw, pitch, roll, dist, fov, x, y, size, light: [x,y,z], look: "day" | "dusk", rotor } }
// Writes FOLDER/name.rgba: size x size pixels, four bytes each. make_icons.py puts them into the icons.
//
// Model space: x forward, y up, z to the pilot's right. The body is made of round shapes melted
// together (signed distances), and each ray walks toward it until it touches.
import { readFileSync, writeFileSync } from "node:fs";

const len = Math.hypot, { max, min, abs, sin, cos, sqrt, PI } = Math;
const clamp = (v, a, b) => max(a, min(b, v));

const ellipsoid = (x, y, z, a, b, c) => {
  const k0 = len(x / a, y / b, z / c), k1 = len(x / (a * a), y / (b * b), z / (c * c));
  return k1 === 0 ? -min(a, b, c) : (k0 * (k0 - 1)) / k1;
};
const box = (x, y, z, a, b, c, r = 0) => {
  const qx = abs(x) - a + r, qy = abs(y) - b + r, qz = abs(z) - c + r;
  return len(max(qx, 0), max(qy, 0), max(qz, 0)) + min(max(qx, qy, qz), 0) - r;
};
/** A rod from one point to another, with a radius at each end. */
const rod = (x, y, z, a, b, r0, r1) => {
  const bx = b[0] - a[0], by = b[1] - a[1], bz = b[2] - a[2], px = x - a[0], py = y - a[1], pz = z - a[2];
  const t = clamp((px * bx + py * by + pz * bz) / (bx * bx + by * by + bz * bz), 0, 1);
  return len(px - bx * t, py - by * t, pz - bz * t) - (r0 + (r1 - r0) * t);
};
const melt = (a, b, k) => {
  const h = clamp(0.5 + (0.5 * (b - a)) / k, 0, 1);
  return b + (a - b) * h - k * h * (1 - h);
};

const BODY = 1, METAL = 2, POD = 3, FIN = 4, GLASS = 5, RED = 6, WHITE = 7, MOUTH = 8, TIP = 9;

/** Distance to the nearest part, and which part. */
function near(x, y, z) {
  const m = abs(z);
  let body = ellipsoid(x - 0.1, y, z, 1.55, 0.86, 0.82);
  body = melt(body, ellipsoid(x + 0.45, y - 0.62, z, 1.05, 0.5, 0.52), 0.3);
  body = melt(body, rod(x, y, z, [-1.0, 0.22, 0], [-3.7, 0.5, 0], 0.4, 0.13), 0.35);
  let d = body, part = BODY;
  const take = (v, p) => { if (v < d) { d = v; part = p; } };
  // tail: a swept fin and two small planes
  take(box(x + 3.75 + (y - 1.0) * 0.45, y - 1.02, z, 0.28, 0.68, 0.055, 0.04), FIN);
  take(box(x + 2.85 + m * 0.2, y - 0.42, z, 0.22, 0.05, 0.85, 0.04), FIN);
  // mast and hub
  take(rod(x, y, z, [-0.25, 0.9, 0], [-0.25, 1.5, 0], 0.13, 0.13), METAL);
  take(ellipsoid(x + 0.25, y - 1.5, z, 0.3, 0.13, 0.3), METAL);
  // stub wings with a rocket pod under each
  take(box(x + 0.15 + m * 0.12, y + 0.12 - m * 0.02, z, 0.34, 0.07, 1.45, 0.05), BODY);
  take(rod(x, y, m, [0.42, -0.36, 1.3], [-0.72, -0.36, 1.3], 0.27, 0.27), POD);
  take(ellipsoid(x - 0.62, y + 0.36, m - 1.3, 0.24, 0.17, 0.17), TIP);
  // skids
  take(rod(x, y, m, [1.0, -1.32, 0.78], [-1.25, -1.32, 0.78], 0.085, 0.085), METAL);
  take(rod(x, y, m, [1.0, -1.32, 0.78], [1.38, -1.08, 0.78], 0.085, 0.07), METAL);
  take(rod(x, y, m, [0.55, -0.6, 0.45], [0.6, -1.32, 0.78], 0.075, 0.075), METAL);
  take(rod(x, y, m, [-0.7, -0.6, 0.45], [-0.75, -1.32, 0.78], 0.075, 0.075), METAL);
  // chin gun
  take(rod(x, y, z, [1.0, -0.78, 0], [1.95, -0.86, 0], 0.1, 0.075), METAL);
  take(ellipsoid(x - 1.0, y + 0.74, z, 0.27, 0.2, 0.24), METAL);
  return [d, part];
}

/** The paint on the body: windows, a shark's mouth, a stripe on the tail. */
function paint(part, x, y, z) {
  if (part === FIN) return y > 1.28 ? RED : BODY;
  if (part !== BODY) return part;
  const m = abs(z);
  if (m > 0.86 && x > -0.9) return BODY; // the wings
  if (x > 0.12 && y > 0.02 && y < 0.74) {
    const frame = m < 0.055 || (abs(x - 0.62) < 0.055 && m > 0.3) || y < 0.07;
    if (!frame) return GLASS;
  }
  const u = Math.atan2(z, x - 0.25); // around the nose
  if (x > 0.45 && abs(u) < 1.35) {
    const top = -0.1 - 0.08 * abs(u), low = -0.62 + 0.22 * abs(u);
    if (y < top && y > low) {
      const saw = abs((((u * 2.9 + 100.5) % 1) + 1) % 1 - 0.5) * 2;
      if (y > top - 0.23 * saw || y < low + 0.17 * (1 - saw)) return WHITE;
      return MOUTH;
    }
    if (y < top + 0.05 && y > low - 0.05) return METAL;
  }
  if (x < -2.15 && x > -2.5) return RED;
  return BODY;
}

const LOOKS = {
  day: {
    [BODY]: ["23291a", "46532b", "72843f", "a3b45c", "dbe398"], [GLASS]: ["10203a", "1c477a", "3b8cc0", "8fd6ee", "f4ffff"],
    [METAL]: ["15181a", "33393b", "5e6766", "98a19b", "dfe4da"], [POD]: ["1c2218", "3c4632", "667253", "97a37c", "d2dab4"],
    [RED]: ["5a0a10", "9c1518", "d62f27", "f56a48", "ffb494"], [WHITE]: ["b4b8a4", "dde0cc", "f6f8e8", "ffffff", "ffffff"],
    [MOUTH]: ["35050a", "6a0b12", "a3151a", "c42420", "e2463a"], [TIP]: ["6a1408", "b02a10", "ec5a1c", "ff9a3a", "ffe08a"],
    edge: "0c100a", blade: "1a1f18",
  },
  dusk: {
    [BODY]: ["2c1a30", "5c3f44", "98784a", "d8ae5a", "fff0ac"], [GLASS]: ["34145a", "8a3476", "e4604e", "ffb04e", "fffad8"],
    [METAL]: ["180e20", "3a2838", "705348", "bf8a58", "ffdf9e"], [POD]: ["20142a", "44303c", "745840", "b88c4e", "ffd68c"],
    [RED]: ["4c0a20", "921a26", "da3a28", "ff7a3c", "ffc87e"], [WHITE]: ["c49a92", "f0cfae", "fff0cc", "fffaea", "ffffff"],
    [MOUTH]: ["2c0418", "5c0a1c", "981a1e", "c43022", "f0602e"], [TIP]: ["6a1408", "b02a10", "ec5a1c", "ff9a3a", "ffe08a"],
    edge: "160a1a", blade: "1e1022",
  },
  night: {
    [BODY]: ["0c1428", "1a2c46", "32506a", "6a92a0", "c4e6dc"], [GLASS]: ["0a1a3a", "1a4478", "3e8ec8", "a0e4f8", "ffffff"],
    [METAL]: ["080e1c", "1a2638", "384c62", "7890a0", "d0e4ec"], [POD]: ["0c1628", "1c3048", "38566c", "7298a2", "c8e8e0"],
    [RED]: ["3a0818", "7a1424", "c42c30", "ff6048", "ffb090"], [WHITE]: ["5a7088", "a0b8c8", "dcecf0", "ffffff", "ffffff"],
    [MOUTH]: ["240414", "4c0a1c", "8a1420", "c02428", "e84a40"], [TIP]: ["6a1408", "b02a10", "ec5a1c", "ff9a3a", "ffe08a"],
    edge: "040814", blade: "060c1a",
  },
};
const rgb = (h) => [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];

function draw(o) {
  const n = o.size ?? 128, look = LOOKS[o.look ?? "day"], R = PI / 180;
  const [cy, sy, cp, sp, cr, sr] = [o.yaw, o.pitch, o.roll].flatMap((a) => [cos(a * R), sin(a * R)]);
  // model -> world: roll about x, then pitch about z, then yaw about y
  const out = (x, y, z) => {
    let a = y * cr - z * sr, b = y * sr + z * cr;
    y = a; z = b;
    a = x * cp - y * sp; b = x * sp + y * cp;
    x = a; y = b;
    return [x * cy + z * sy, y, -x * sy + z * cy];
  };
  const inn = (x, y, z) => {
    let a = x * cy - z * sy, b = x * sy + z * cy;
    x = a; z = b;
    a = x * cp + y * sp; b = -x * sp + y * cp;
    x = a; y = b;
    return [x, y * cr + z * sr, -y * sr + z * cr];
  };
  // the camera looks along -z from +z; yaw 0 shows the right side, nose to the right
  const dist = o.dist ?? 9, f = 1 / Math.tan(((o.fov ?? 40) * R) / 2);
  const eye = inn(-(o.x ?? 0), -(o.y ?? 0), dist);
  const sun = (() => { const l = o.light ?? [0.4, 0.8, 0.5], k = len(...l); return inn(l[0] / k, l[1] / k, l[2] / k); })();
  const depth = new Float32Array(n * n).fill(1e9), mat = new Uint8Array(n * n), tone = new Float32Array(n * n);
  const px = Array.from({ length: n * n }, () => [0, 0, 0, 0]);
  const sub = 3; // each pixel takes the part most of its nine samples see
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const votes = new Map();
      for (let s = 0; s < sub * sub; s++) {
        const u = (((i + ((s % sub) + 0.5) / sub) / n) * 2 - 1) / f, v = (1 - ((j + (((s / sub) | 0) + 0.5) / sub) / n) * 2) / f;
        const k = len(u, v, 1), d = inn(u / k, v / k, -1 / k);
        let t = dist - 6.2 > 0 ? (dist - 6.2) * 0.8 : 0.2, hit = 0;
        for (let q = 0; q < 90 && t < dist + 7; q++) {
          const [e] = near(eye[0] + d[0] * t, eye[1] + d[1] * t, eye[2] + d[2] * t);
          if (e < 0.004 * t) { hit = 1; break; }
          t += e * 0.9;
        }
        if (!hit) continue;
        const [x, y, z] = [eye[0] + d[0] * t, eye[1] + d[1] * t, eye[2] + d[2] * t], h = 0.012;
        const g = [near(x + h, y, z)[0] - near(x - h, y, z)[0], near(x, y + h, z)[0] - near(x, y - h, z)[0], near(x, y, z + h)[0] - near(x, y, z - h)[0]];
        const gl = len(...g) || 1, nn = g.map((c) => c / gl), m = paint(near(x, y, z)[1], x, y, z);
        let l = nn[0] * sun[0] + nn[1] * sun[1] + nn[2] * sun[2];
        let sh = 1; // its own shadow
        for (let q = 0.12; q < 2.6 && l > 0; q += 0.16) if (near(x + nn[0] * 0.05 + sun[0] * q, y + nn[1] * 0.05 + sun[1] * q, z + nn[2] * 0.05 + sun[2] * q)[0] < 0.02) { sh = 0.35; break; }
        const facing = -(nn[0] * d[0] + nn[1] * d[1] + nn[2] * d[2]);
        let b = 0.2 + 0.72 * max(0, l) * sh + 0.12 * nn[1] + 0.1 * facing;
        if (m === GLASS) { // the sky above, the ground below and one bright streak
          const w = out(d[0] + 2 * facing * nn[0], d[1] + 2 * facing * nn[1], d[2] + 2 * facing * nn[2]), g = w[1] + w[0] * 0.35 * (o.glint ?? 1);
          b = 0.34 + 0.36 * w[1] + (g > 0.3 && g < 0.52 ? 0.5 : 0); }
        const e = votes.get(m) ?? [0, 0, 0]; e[0]++; e[1] += b; e[2] += t; votes.set(m, e);
      }
      let best = null, total = 0;
      for (const [m, e] of votes) { total += e[0]; if (!best || e[0] > best[1][0]) best = [m, e]; }
      if (best && total >= 4) { const q = j * n + i; mat[q] = best[0]; tone[q] = best[1][1] / best[1][0]; depth[q] = best[1][2] / best[1][0]; }
    }
  }
  const steps = [0.24, 0.44, 0.66, 0.88], edge = [...rgb(look.edge), 255];
  for (let q = 0; q < n * n; q++) if (mat[q]) px[q] = [...rgb(look[mat[q]][steps.filter((s) => tone[q] > s).length]), 255];
  // dark lines where one part passes in front of another
  const lined = px.map((p) => p.slice());
  for (let j = 1; j < n - 1; j++) for (let i = 1; i < n - 1; i++) {
    const q = j * n + i;
    if (!mat[q]) continue;
    for (const r of [q - 1, q + 1, q - n, q + n]) if (mat[r] && depth[q] - depth[r] > 0.32) lined[q] = edge;
  }
  // the outline, two pixels thick
  for (let pass = 0; pass < (o.outline ?? 1); pass++) {
    const was = lined.map((p) => p[3]);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const q = j * n + i;
      if (!was[q] && ((i && was[q - 1]) || (i < n - 1 && was[q + 1]) || (j && was[q - n]) || (j < n - 1 && was[q + n]))) lined[q] = edge;
    }
  }
  // rotors: a see-through disc with blurred blades, in front of or behind the body as it falls
  const blade = rgb(look.blade);
  const disc = (c, axis, radius, blades, turn, wide, fill, streak) => {
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const q = j * n + i;
      let al = 0;
      for (const [si, sj] of [[0.25, 0.25], [0.75, 0.25], [0.25, 0.75], [0.75, 0.75]]) {
        const u = (((i + si) / n) * 2 - 1) / f, v = (1 - ((j + sj) / n) * 2) / f, k = len(u, v, 1), d = inn(u / k, v / k, -1 / k);
        const den = d[axis];
        if (abs(den) < 1e-4) continue;
        const t = (c[axis] - eye[axis]) / den;
        if (t < 0.1 || t > depth[q] + 0.02) continue;
        const p = [eye[0] + d[0] * t - c[0], eye[1] + d[1] * t - c[1], eye[2] + d[2] * t - c[2]], a = axis === 1 ? p[2] : p[1], r = len(p[0], a);
        if (r > radius) continue;
        const ang = (Math.atan2(a, p[0]) / (2 * PI)) * blades + turn, w = ((ang % 1) + 1) % 1;
        const half = ((wide / max(r, 0.25)) * blades) / (2 * PI);
        let here = fill;
        if (w < half || w > 1 - half) here = 1;
        else if (w < half + streak) here = fill + (0.55 - fill) * (1 - (w - half) / streak > 0.5 ? 1 : 0.45);
        if (r > radius - 0.09) here = max(here, 0.5);
        al = max(al, here);
      }
      if (!al) continue;
      const under = lined[q], col = al === 1 ? blade : (o.sweep ? rgb(o.sweep) : [232, 240, 236]);
      const aa = under[3] / 255, na = al + aa * (1 - al);
      lined[q] = [...[0, 1, 2].map((z) => Math.round((col[z] * al + under[z] * aa * (1 - al)) / na)), Math.round(na * 255)];
    }
  };
  if (o.rotor !== 0) disc([-0.25, 1.56, 0], 1, o.radius ?? 3.5, o.blades ?? 4, o.turn ?? 0.3, 0.1, o.fill ?? 0.16, 0.34);
  disc([-3.95, 1.05, 0.16], 2, 0.72, 2, 0.2, 0.08, 0.3, 0.3);
  return Buffer.from(lined.flat());
}

const [, , poses, folder] = process.argv;
for (const [name, o] of Object.entries(JSON.parse(readFileSync(poses, "utf8")))) writeFileSync(`${folder}/${name}.rgba`, draw(o));
