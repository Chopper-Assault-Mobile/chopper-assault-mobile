// The game's helicopters redrawn from new angles, as inked pixel art: khaki paint over heavy black,
// panel lines, rivets, stains and bullet holes. Modelled on the original sprites (heli1 and heli3),
// but none of their pixels are used. Nothing to install.
//
//   node tools/chopper_ink.mjs POSES.json FOLDER
//
// POSES.json: { "name": { model: "scout" | "gunship", yaw, pitch, roll, dist, fov, x, y, size,
//   light: [x,y,z], rim: [x,y,z], rimColour, tint: [r,g,b], rotor... } }
// Writes FOLDER/name.rgba, size x size pixels, four bytes each, and name.points.json (muzzles, nose). make_grit.py puts them into the icons.
//
// Model space: x forward, y up, z to the pilot's right. How it stays flat: no cast shadows, few tones
// with rough edges, solid black where the light ends, and an ink line around every part.
import { readFileSync, writeFileSync } from "node:fs";

const len = Math.hypot, { max, min, abs, sin, cos, PI, floor } = Math;
const clamp = (v, a, b) => max(a, min(b, v));
const ellipsoid = (x, y, z, a, b, c) => {
  const k0 = len(x / a, y / b, z / c), k1 = len(x / (a * a), y / (b * b), z / (c * c));
  return k1 === 0 ? -min(a, b, c) : (k0 * (k0 - 1)) / k1;
};
const box = (x, y, z, a, b, c, r = 0) => {
  const qx = abs(x) - a + r, qy = abs(y) - b + r, qz = abs(z) - c + r;
  return len(max(qx, 0), max(qy, 0), max(qz, 0)) + min(max(qx, qy, qz), 0) - r;
};
const rod = (x, y, z, a, b, r0, r1 = r0) => {
  const bx = b[0] - a[0], by = b[1] - a[1], bz = b[2] - a[2], px = x - a[0], py = y - a[1], pz = z - a[2];
  const t = clamp((px * bx + py * by + pz * bz) / (bx * bx + by * by + bz * bz), 0, 1);
  return len(px - bx * t, py - by * t, pz - bz * t) - (r0 + (r1 - r0) * t);
};
/** A flat-ended pipe along x. */
const tube = (x, y, z, half, r) => {
  const a = len(y, z) - r, b = abs(x) - half;
  return min(max(a, b), 0) + len(max(a, 0), max(b, 0));
};
const melt = (a, b, k) => {
  const h = clamp(0.5 + (0.5 * (b - a)) / k, 0, 1);
  return b + (a - b) * h - k * h * (1 - h);
};
const hash = (x, y, z) => { const s = sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return s - floor(s); };
/** Smooth random hills, 0 to 1. */
const noise = (x, y, z) => {
  const [i, j, k] = [floor(x), floor(y), floor(z)], s = (t) => t * t * (3 - 2 * t), [a, b, c] = [s(x - i), s(y - j), s(z - k)];
  const m = (p, q, t) => p + (q - p) * t, h = (u, v, w) => hash(i + u, j + v, k + w);
  return m(m(m(h(0, 0, 0), h(1, 0, 0), a), m(h(0, 1, 0), h(1, 1, 0), a), b), m(m(h(0, 0, 1), h(1, 0, 1), a), m(h(0, 1, 1), h(1, 1, 1), a), b), c);
};

const BODY = 1, STEEL = 2, POD = 3, GLASS = 4, RED = 5, NOSE = 6, GUN = 7, CREAM = 8, HOLE = 9, BRASS = 10;

function parts() {
  let d = 1e9, part = 0;
  return { take: (v, p) => { if (v < d) { d = v; part = p; } }, get: () => [d, part] };
}
/** Skids: bright steel, as in the game. */
function skids(take, x, y, m, front, back, low, wide) {
  take(rod(x, y, m, [front, low, wide], [back, low, wide], 0.085), STEEL);
  take(rod(x, y, m, [front, low, wide], [front + 0.42, low + 0.28, wide], 0.085, 0.07), STEEL);
  for (const at of [front - 0.35, back + 0.4]) take(rod(x, y, m, [at, low + 0.75, wide * 0.55], [at + 0.03, low, wide], 0.075), STEEL);
}
/** The many-barrelled gun, slung on one side or both. */
function minigun(take, x, y, z, ax, ay, az, dip = 0.1) {
  const u = x - ax, v = y - ay + u * dip, w = z - az;
  take(rod(u, v, w, [-0.42, 0, 0], [0.12, 0, 0], 0.2), GUN);
  take(rod(u, v, w, [-0.12, -0.02, 0], [-0.11, -0.02, 0], 0.225), BRASS);
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * 2 * PI;
    take(rod(u, v, w, [0, cos(a) * 0.105, sin(a) * 0.105], [1.05, cos(a) * 0.1, sin(a) * 0.1], 0.042), GUN);
  }
  take(rod(u, v, w, [0.78, 0, 0], [0.86, 0, 0], 0.16), GUN);
}

const MODELS = {
  scout: {
    points: { gunR: [1.72, -0.98, 0.72], gunL: [1.72, -0.98, -0.72], nose: [1.8, -0.36, 0] },
    mast: [-0.2, 1.44, 0], tail: [-3.62, 0.66, 0.2],
    near(x, y, z) {
      const m = abs(z), { take, get } = parts();
      let b = ellipsoid(x - 0.12, y - 0.02, z, 1.28, 0.95, 0.88);
      b = melt(b, ellipsoid(x - 0.85, y + 0.36, z, 0.66, 0.5, 0.62), 0.28);
      b = melt(b, ellipsoid(x + 0.7, y - 0.05, z, 0.95, 0.72, 0.66), 0.3);
      b = melt(b, ellipsoid(x + 0.25, y - 0.88, z, 0.72, 0.34, 0.44), 0.2);
      b = melt(b, rod(x, y, z, [-1.1, 0.28, 0], [-3.5, 0.5, 0], 0.36, 0.15), 0.3);
      take(b, BODY);
      take(rod(x, y, z, [-1.0, -0.38, 0], [-2.9, 0.34, 0], 0.09), BODY);
      take(box(x + 3.55 + (y - 1.0) * 0.5, y - 1.0, z, 0.24, 0.6, 0.075, 0.05), BODY);
      take(box(x + 3.55 - (y - 0.1) * 0.45, y - 0.1, z, 0.2, 0.42, 0.075, 0.05), BODY);
      take(box(x + 2.9 + m * 0.2, y - 0.48, z, 0.18, 0.05, 0.62, 0.04), BODY);
      take(rod(x, y, z, [-0.2, 1.1, 0], [-0.2, 1.44, 0], 0.1), BODY);
      take(rod(x, y, z, [-0.2, 1.2, 0], [-0.2, 1.26, 0], 0.26), BODY);
      take(ellipsoid(x + 0.2, y - 1.44, z, 0.24, 0.14, 0.24), STEEL);
      take(ellipsoid(x - 1.44, y + 0.36, z, 0.36, 0.35, 0.42), NOSE);
      skids(take, x, y, m, 0.9, -1.15, -1.42, 0.82);
      minigun(take, x, y, m, 0.62, -0.86, 0.72);
      return get();
    },
    glass(x, y, z, m) {
      // two panes in front, frowning a little, and one in each door
      const Y = y - 0.3 * (m - 0.4), front = ((m - 0.42) / 0.335) ** 4 + ((Y - 0.36) / 0.32) ** 4, door = ((x - 0.1) / 0.33) ** 4 + ((y - 0.3) / 0.33) ** 4;
      if (x > 0.52) return front;
      return m > 0.5 ? door : 9;
    },
    lines(x, y, z, m) {
      return min(abs(x + 0.42), abs(x - 0.46) + (y > 0.7 ? 9 : 0), abs(y + 0.16) + (x < -0.4 ? 9 : 0), abs(x + 1.25), abs(y + 0.5) + (x > -0.4 || x < -1.2 ? 9 : 0), abs(x + 2.05), abs(x + 3.0));
    },
    rivets: (x, y, m) => [[x + 0.32, y], [x + 1.15, y], [y + 0.27, x], [x - 0.98 + m * 0.4, y + 0.02]],
    red: (x, y, m) => (x < -2.28 && x > -2.68) || (len((x + 0.72) / 1.1, y - 0.52) < 0.3 && m > 0.2),
    mark: (x, y, m) => len((x + 0.72) / 1.1, y - 0.52) < 0.2 && m > 0.2 && abs(y - 0.54 + 0.07 * sin(x * 24)) < 0.05,
    holes: [[0.75, -0.5, 1], [0.3, -0.52, 1], [-0.15, -0.44, 1], [0.6, -0.3, -1], [-0.7, -0.1, -1], [-0.9, 0.05, 1], [-0.1, -0.6, -1]],
  },
  gunship: {
    points: { gunR: [2.66, -0.9, 0], podR: [0.7, -0.46, 1.19], podL: [0.7, -0.46, -1.19], nose: [2.2, -0.34, 0] },
    mast: [-0.35, 1.56, 0], tail: [-3.95, 1.3, 0.2],
    near(x, y, z) {
      const m = abs(z), { take, get } = parts();
      let b = ellipsoid(x - 0.35, y + 0.12, z, 1.5, 0.62, 0.56);
      b = melt(b, rod(x, y, z, [1.1, -0.12, 0], [2.0, -0.3, 0], 0.44, 0.2), 0.25);
      b = melt(b, ellipsoid(x - 0.62, y - 0.48, z, 0.98, 0.5, 0.43), 0.14);
      b = melt(b, box(x + 0.4, y - 0.7, z, 0.72, 0.48, 0.42, 0.18), 0.16);
      b = melt(b, rod(x, y, z, [-1.0, 0.1, 0], [-3.6, 0.45, 0], 0.46, 0.17), 0.35);
      take(b, BODY);
      take(rod(x, y, m, [0.08, 0.5, 0.64], [-1.05, 0.46, 0.62], 0.31, 0.27), POD);
      take(box(x + 3.75 + (y - 0.95) * 0.55, y - 0.95, z, 0.28, 0.75, 0.08, 0.05), BODY);
      take(box(x + 2.9 + m * 0.2, y - 0.42, z, 0.2, 0.05, 0.75, 0.04), BODY);
      take(box(x + 0.35 + m * 0.14, y + 0.08, z, 0.32, 0.075, 1.5, 0.05), BODY);
      for (const [a, c] of [[-0.3, 1.02], [-0.3, 1.36], [-0.62, 1.02], [-0.62, 1.36]]) take(tube(x + 0.15, y - a, m - c, 0.72, 0.16), CREAM);
      take(box(x + 0.15, y + 0.42, m - 1.19, 0.13, 0.4, 0.37, 0.05), BODY);
      take(rod(x, y, z, [-0.35, 1.1, 0], [-0.35, 1.56, 0], 0.14), CREAM);
      take(rod(x, y, z, [-0.35, 1.3, 0], [-0.35, 1.38, 0], 0.27), CREAM);
      take(ellipsoid(x + 0.35, y - 1.56, z, 0.27, 0.13, 0.27), STEEL);
      take(ellipsoid(x - 1.3, y + 0.66, z, 0.27, 0.22, 0.27), GUN);
      minigun(take, x, y, z, 1.55, -0.76, 0, 0.12);
      skids(take, x, y, m, 0.95, -1.2, -1.36, 0.8);
      return get();
    },
    glass(x, y, z, m) {
      const Y = y - 0.34 * (m - 0.2); // sloping panes, front and back, split by frames
      if (y < 0.3) return 9;
      if (x > 1.02) return max(((m - 0.21) / 0.17) ** 6, ((Y - 0.5) / 0.2) ** 6, m < 0.045 ? 2 : 0);
      if (m > 0.14) return x > 0.52 ? max(((x - 0.76) / 0.2) ** 6, ((y - 0.6) / 0.24) ** 6) : max(((x - 0.24) / 0.2) ** 6, ((y - 0.62) / 0.24) ** 6);
      return 9;
    },
    lines(x, y, z, m) {
      return min(abs(x - 1.32), abs(x + 0.02) + (y > 0.2 ? 9 : 0), abs(y - 0.12) + (x < 0 ? 9 : 0), abs(y + 0.36), abs(x + 1.35), abs(x + 2.4), abs(y - 0.92) + (x > 0.4 || x < -1.2 ? 9 : 0), abs(x + 0.4) + (y < 0.72 ? 9 : 0));
    },
    rivets: (x, y, m) => [[y - 0.02, x], [x - 1.23, y], [y + 0.26, x], [x + 1.45, y]],
    red: (x, y, m) => (x < -1.7 && x > -2.25 && y > 0.28) || (len(x + 0.02, y - 0.02) < 0.13 && m > 0.4),
    mark: (x, y, m) => x < -1.8 && x > -2.15 && y > 0.4 && abs(((x * 7) % 1) + 0.5) < 0.3,
    holes: [[1.5, -0.05, 1], [1.2, -0.2, -1], [0.7, -0.1, 1], [0.4, -0.25, -1], [-0.6, 0.0, 1]],
  },
};

const RAMP = {
  [BODY]: ["0b0c05", "27280f", "47482a", "6e6e45", "98975f", "c3c188", "efebbd"],
  [POD]: ["0b0c05", "23240e", "3e3f22", "605f3a", "878553", "b3b07a", "e4e0b0"],
  [CREAM]: ["100f08", "35321f", "66614a", "989273", "c4bd99", "e6e0c0", "fffbe6"],
  [STEEL]: ["0c0d0d", "2e3132", "5a5f5f", "8b9190", "b9bebb", "e0e3df", "ffffff"],
  [GUN]: ["060707", "17191a", "2e3233", "505657", "7d8484", "b2b8b6", "eef0ec"],
  [BRASS]: ["1a1004", "4a300a", "8a5c10", "c48a1c", "eab838", "ffdc6a", "fff4b8"],
  [RED]: ["1c0403", "4c0a08", "8a1410", "bd2018", "dc3a26", "f4664a", "ffb09a"],
  [NOSE]: ["040404", "0a0a0a", "151617", "2c2f30", "5a6060", "a8aeac", "ffffff"],
  [GLASS]: ["030405", "07090b", "0e1215", "1c2428", "4a5658", "aab6b4", "ffffff"],
  [HOLE]: ["000000", "000000", "000000", "050504", "0b0c05", "0b0c05", "0b0c05"],
};
const rgb = (h) => [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];

function draw(o) {
  const M = MODELS[o.model ?? "scout"], n = o.size ?? 128, R = PI / 180, INK = [...rgb("070804"), 255];
  const [cy, sy, cp, sp, cr, sr] = [o.yaw, o.pitch, o.roll].flatMap((a) => [cos(a * R), sin(a * R)]);
  const out = (x, y, z) => {
    let a = y * cr - z * sr, b = y * sr + z * cr;
    y = a; z = b; a = x * cp - y * sp; b = x * sp + y * cp; x = a; y = b;
    return [x * cy + z * sy, y, -x * sy + z * cy];
  };
  const inn = (x, y, z) => {
    let a = x * cy - z * sy, b = x * sy + z * cy;
    x = a; z = b; a = x * cp + y * sp; b = -x * sp + y * cp; x = a; y = b;
    return [x, y * cr + z * sr, -y * sr + z * cr];
  };
  const unit = (v) => { const k = len(...v); return v.map((c) => c / k); };
  const dist = o.dist ?? 6, f = 1 / Math.tan(((o.fov ?? 50) * R) / 2), eye = inn(-(o.x ?? 0), -(o.y ?? 0), dist);
  const sun = inn(...unit(o.light ?? [0.3, 0.9, 0.4])), back = inn(...unit(o.rim ?? [0.8, 0.3, -0.6]));
  const depth = new Float32Array(n * n).fill(1e9), mat = new Uint8Array(n * n), tone = new Float32Array(n * n), rimmed = new Float32Array(n * n);
  const norm = Array.from({ length: n * n }, () => [0, 0, 0]);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const votes = new Map();
    for (let s = 0; s < 9; s++) {
      const u = (((i + ((s % 3) + 0.5) / 3) / n) * 2 - 1) / f, v = (1 - ((j + (((s / 3) | 0) + 0.5) / 3) / n) * 2) / f;
      const k = len(u, v, 1), d = inn(u / k, v / k, -1 / k);
      let t = max(0.2, (dist - 5) * 0.8), hit = 0;
      for (let q = 0; q < 100 && t < dist + 6; q++) {
        const [e] = M.near(eye[0] + d[0] * t, eye[1] + d[1] * t, eye[2] + d[2] * t);
        if (e < 0.004 * t) { hit = 1; break; }
        t += e * 0.88;
      }
      if (!hit) continue;
      const [x, y, z] = [eye[0] + d[0] * t, eye[1] + d[1] * t, eye[2] + d[2] * t], h = 0.012, m = abs(z);
      const nn = unit([M.near(x + h, y, z)[0] - M.near(x - h, y, z)[0], M.near(x, y + h, z)[0] - M.near(x, y - h, z)[0], M.near(x, y, z + h)[0] - M.near(x, y, z - h)[0]]);
      let p = M.near(x, y, z)[1];
      const facing = -(nn[0] * d[0] + nn[1] * d[1] + nn[2] * d[2]), l = nn[0] * sun[0] + nn[1] * sun[1] + nn[2] * sun[2];
      // the original's airbrush: pale on top, black below and toward the edges
      let b = 0.25 + 0.55 * l + 0.2 * facing - 0.12 * (1 - facing) ** 2;
      if (l > 0.86) b += (l - 0.86) * 1.6;
      const main = p === BODY && !(m > 0.95 && x > -1.5), g = main ? M.glass(x, y, z, m) : 9;
      if (g < 1) {
        p = GLASS;
        const w = out(d[0] + 2 * facing * nn[0], d[1] + 2 * facing * nn[1], d[2] + 2 * facing * nn[2]), r = w[1] + w[0] * 0.4 * (o.glint ?? 1);
        b = r > 0.42 && r < 0.6 ? 0.98 : r > 0.62 && r < 0.68 ? 0.7 : r > 0.1 && r < 0.42 ? 0.42 : 0.16;
        if (g > 0.72) b = 0.05;
      } else if (p === NOSE) {
        b = 0.12 + (l > 0.72 ? 0.8 : l > 0.5 ? 0.42 : 0) + (abs(len(y + 0.36, z) - 0.2) < 0.035 ? 0.4 : 0);
      } else {
        if (g < 1.9) b += 0.24; // window frames catch the light
        if (main || p === POD || p === CREAM) {
          if (main && x > -3.3) {
            if (M.lines(x, y, z, m) < 0.03) b -= 0.42;
            for (const [across, along] of M.rivets(x, y, m)) {
              const q = ((along * 5.4) % 1 + 1) % 1 - 0.5;
              if (abs(across) < 0.045 && abs(q) < 0.2) b += across > 0 ? 0.3 : -0.3;
            }
            if (M.red(x, y, m)) p = M.mark(x, y, m) ? CREAM : RED;
          }
          if (p === CREAM && x > 0.55) { // the mouth of a tube, and the rocket in it
            const q = len(abs(y + 0.46) - 0.16, abs(m - 1.19) - 0.17);
            b = q < 0.05 ? 0.85 : q < 0.11 ? 0.02 : 0.7;
            if (q < 0.05) p = RED;
          }
          if (p === CREAM && abs(((x * 2.2) % 1 + 1) % 1 - 0.5) < 0.05) b -= 0.3;
          // dirt: stains, streaks running down and back, paint worn to metal
          const stain = noise(x * 2.1 + 7, y * 2.6, z * 2.1) * 0.6 + noise(x * 5.3, y * 5.3 + 3, z * 5.3) * 0.4;
          if (stain > 0.5) b -= (stain - 0.5) * 1.5 * (o.dirt ?? 1);
          const run = noise(x * 9, y * 1.2, z * 9);
          if (run > 0.66 && y < 0.5) b -= (run - 0.66) * 1.1 * (o.dirt ?? 1);
          if (p !== RED && noise(x * 11, y * 11, z * 11) > 0.86) b += 0.26;
          if (p === RED && noise(x * 9 + 4, y * 9, z * 9) > 0.7) p = BODY;
          if (main) for (const [hx, hy, side] of M.holes) {
            const q = len(x - hx, y - hy);
            if (Math.sign(z) === side && m > 0.2) { if (q < 0.05) p = HOLE; else if (q < 0.1) b += 0.3; }
          }
        }
        if (p === STEEL) b = b * 0.92 - 0.06 - max(0, noise(x * 6, y * 6, z * 6) - 0.45) * 0.9;
        if (p === GUN) b = b * 0.9 + (noise(x * 14, y * 14, z * 14) - 0.5) * 0.2;
      }
      const e = votes.get(p) ?? [0, 0, 0, 0, 0, 0, 0];
      const rim = p === HOLE ? 0 : max(0, nn[0] * back[0] + nn[1] * back[1] + nn[2] * back[2]) * (1 - facing) ** 1.3;
      [1, b, t, nn[0], nn[1], nn[2], rim].forEach((c, a) => { e[a] += c; });
      votes.set(p, e);
    }
    let best = null, total = 0;
    for (const [p, e] of votes) { total += e[0]; if (!best || e[0] > best[1][0]) best = [p, e]; }
    if (best && total >= 4) {
      const q = j * n + i, e = best[1], c = e[0];
      mat[q] = best[0]; tone[q] = e[1] / c; depth[q] = e[2] / c; norm[q] = [e[3] / c, e[4] / c, e[5] / c]; rimmed[q] = e[6] / c;
    }
  }
  const px = Array.from({ length: n * n }, () => [0, 0, 0, 0]), steps = [0.16, 0.3, 0.44, 0.58, 0.73, 0.9], tint = o.tint ?? [1, 1, 1], rc = o.rimColour ? rgb(o.rimColour) : null;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const q = j * n + i;
    if (!mat[q]) continue;
    const rough = mat[q] === GLASS || mat[q] === NOSE ? 0 : (hash(i, j, 3) - 0.5) * 0.09 + (((i + j) & 1) - 0.5) * 0.05;
    const c = rgb(RAMP[mat[q]][steps.filter((s) => tone[q] + rough > s).length]);
    px[q] = [...c.map((v, a) => clamp(Math.round(v * tint[a]), 0, 255)), 255];
    if (rc && rimmed[q] > (o.rimAt ?? 0.3) + rough) px[q] = [...(rimmed[q] > (o.rimAt ?? 0.3) + 0.2 ? rc : rc.map((v, a) => Math.round(v * 0.6 + px[q][a] * 0.4))), 255];
  }
  const lined = px.map((p) => p.slice());
  for (let j = 1; j < n - 1; j++) for (let i = 1; i < n - 1; i++) {
    const q = j * n + i;
    if (!mat[q]) continue;
    for (const r of [q - 1, q + 1, q - n, q + n]) {
      if (!mat[r]) continue;
      const fold = norm[q][0] * norm[r][0] + norm[q][1] * norm[r][1] + norm[q][2] * norm[r][2];
      if (depth[q] - depth[r] > 0.16 || (fold < 0.45 && depth[q] >= depth[r] && mat[q] !== GUN)) lined[q] = INK;
    }
  }
  for (let pass = 0; pass < (o.outline ?? 1); pass++) {
    const was = lined.map((p) => p[3]);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const q = j * n + i;
      if (!was[q] && ((i && was[q - 1]) || (i < n - 1 && was[q + 1]) || (j && was[q - n]) || (j < n - 1 && was[q + n]))) lined[q] = INK;
    }
  }
  // rotors: dark blades with a dry-brushed smear behind them
  const disc = (c, axis, radius, blades, turn, wide, streak, strength) => {
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const q = j * n + i;
      let hit = 0, smear = 0;
      for (const [si, sj] of [[0.25, 0.25], [0.75, 0.25], [0.25, 0.75], [0.75, 0.75]]) {
        const u = (((i + si) / n) * 2 - 1) / f, v = (1 - ((j + sj) / n) * 2) / f, k = len(u, v, 1), d = inn(u / k, v / k, -1 / k);
        if (abs(d[axis]) < 1e-4) continue;
        const t = (c[axis] - eye[axis]) / d[axis];
        if (t < 0.1 || t > depth[q] + 0.02) continue;
        const p = [eye[0] + d[0] * t - c[0], eye[1] + d[1] * t - c[1], eye[2] + d[2] * t - c[2]], a = axis === 1 ? p[2] : p[1], r = len(p[0], a);
        if (r > radius) continue;
        const w = (((Math.atan2(a, p[0]) / (2 * PI)) * blades + turn) % 1 + 1) % 1, half = ((wide / max(r, 0.25)) * blades) / (2 * PI);
        if (w < half || w > 1 - half) hit++;
        else if (w < half + streak) smear = max(smear, (1 - (w - half) / streak) * (0.55 + 0.45 * noise(r * 9, 1, turn * 9)));
      }
      if (hit >= 1) lined[q] = INK;
      else if (smear > 0) {
        const al = strength * smear, under = lined[q], aa = under[3] / 255, na = al + aa * (1 - al), col = o.sweep ? rgb(o.sweep) : [20, 21, 14];
        lined[q] = [...[0, 1, 2].map((z) => Math.round((col[z] * al + under[z] * aa * (1 - al)) / na)), Math.round(na * 255)];
      }
    }
  };
  if (o.rotor !== 0) disc(M.mast, 1, o.radius ?? 3.1, o.blades ?? 2, o.turn ?? 0.3, 0.12, o.streak ?? 0.16, o.smear ?? 0.6);
  disc(M.tail, 2, 0.62, 2, 0.2, 0.07, 0.4, 0.5);
  // where the guns and the nose came out, for flashes and beams
  const at = Object.fromEntries(Object.entries(M.points).map(([k, p]) => {
    const w = out(...p), far = dist - w[2];
    return [k, [(((w[0] + (o.x ?? 0)) / far) * f + 1) / 2 * n, (1 - ((w[1] + (o.y ?? 0)) / far) * f) / 2 * n]];
  }));
  return [Buffer.from(lined.flat()), JSON.stringify(at)];
}

const [, , poses, folder] = process.argv;
for (const [name, o] of Object.entries(JSON.parse(readFileSync(poses, "utf8")))) {
  const [picture, points] = draw(o);
  writeFileSync(`${folder}/${name}.rgba`, picture);
  writeFileSync(`${folder}/${name}.points.json`, points);
}
