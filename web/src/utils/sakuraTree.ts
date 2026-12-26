/**
 * Procedural 3D particle tree ("imagination grows a tree out of code" style).
 * Zero external dependencies: raw WebGL points with additive glow blending.
 */

export type Vec3 = [number, number, number];
export type TreeThemeId = 'auto' | 'neon' | 'winter' | 'autumn' | 'sakura';
export type TreeQuality = 'low' | 'medium' | 'high';

export interface TreePalette {
  label: string;
  wood: Vec3;
  leafA: Vec3;
  leafB: Vec3;
  accent: Vec3;
  petal: Vec3;
  bg: Vec3;
}

export const TREE_PALETTES: Record<Exclude<TreeThemeId, 'auto'>, TreePalette> = {
  neon: {
    label: 'Neon Green',
    wood: [0.55, 0.78, 0.58],
    leafA: [0.1, 0.82, 0.3],
    leafB: [0.58, 1.0, 0.62],
    accent: [0.22, 1.0, 0.48],
    petal: [0.78, 1.0, 0.86],
    bg: [0.008, 0.022, 0.012],
  },
  winter: {
    label: 'Winter White',
    wood: [0.82, 0.86, 0.92],
    leafA: [0.72, 0.82, 0.95],
    leafB: [1.0, 1.0, 1.0],
    accent: [0.7, 0.88, 1.0],
    petal: [1.0, 1.0, 1.0],
    bg: [0.016, 0.018, 0.026],
  },
  autumn: {
    label: 'Autumn Gold',
    wood: [0.82, 0.62, 0.4],
    leafA: [1.0, 0.42, 0.1],
    leafB: [1.0, 0.82, 0.32],
    accent: [1.0, 0.66, 0.22],
    petal: [1.0, 0.58, 0.24],
    bg: [0.024, 0.014, 0.008],
  },
  sakura: {
    label: 'Sakura Pink',
    wood: [0.78, 0.62, 0.56],
    leafA: [1.0, 0.36, 0.64],
    leafB: [1.0, 0.82, 0.92],
    accent: [1.0, 0.55, 0.8],
    petal: [1.0, 0.72, 0.88],
    bg: [0.03, 0.01, 0.022],
  },
};

export const TREE_THEME_OPTIONS: Array<{ id: TreeThemeId; label: string; swatch: string }> = [
  { id: 'auto', label: 'Auto Seasons', swatch: 'linear-gradient(135deg,#22c55e,#e2e8f0,#f59e0b,#ec4899)' },
  { id: 'neon', label: 'Neon Green', swatch: '#22c55e' },
  { id: 'winter', label: 'Winter White', swatch: '#e2e8f0' },
  { id: 'autumn', label: 'Autumn Gold', swatch: '#f59e0b' },
  { id: 'sakura', label: 'Sakura Pink', swatch: '#ec4899' },
];

function lerp3(a: Vec3, b: Vec3, k: number): Vec3 {
  return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
}

function smooth(k: number): number {
  const c = Math.max(0, Math.min(1, k));
  return c * c * (3 - 2 * c);
}

function blendPalette(a: TreePalette, b: TreePalette, k: number): TreePalette {
  return {
    label: k < 0.5 ? a.label : b.label,
    wood: lerp3(a.wood, b.wood, k),
    leafA: lerp3(a.leafA, b.leafA, k),
    leafB: lerp3(a.leafB, b.leafB, k),
    accent: lerp3(a.accent, b.accent, k),
    petal: lerp3(a.petal, b.petal, k),
    bg: lerp3(a.bg, b.bg, k),
  };
}

const AUTO_CYCLE = 34;
const AUTO_KEYS: Array<[number, Exclude<TreeThemeId, 'auto'>]> = [
  [0, 'neon'],
  [4.5, 'neon'],
  [6.5, 'winter'],
  [8.5, 'winter'],
  [10.5, 'autumn'],
  [12.5, 'autumn'],
  [14.5, 'sakura'],
  [30, 'sakura'],
  [34, 'neon'],
];

export function paletteFor(theme: TreeThemeId, time: number): TreePalette {
  if (theme !== 'auto') return TREE_PALETTES[theme];
  const t = ((time % AUTO_CYCLE) + AUTO_CYCLE) % AUTO_CYCLE;
  for (let i = 0; i < AUTO_KEYS.length - 1; i++) {
    const [t0, id0] = AUTO_KEYS[i];
    const [t1, id1] = AUTO_KEYS[i + 1];
    if (t >= t0 && t <= t1) {
      if (id0 === id1 || t1 === t0) return TREE_PALETTES[id0];
      return blendPalette(TREE_PALETTES[id0], TREE_PALETTES[id1], smooth((t - t0) / (t1 - t0)));
    }
  }
  return TREE_PALETTES.neon;
}

// ---------------------------------------------------------------------------
// Deterministic random + vector helpers
// ---------------------------------------------------------------------------

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function norm(v: Vec3): Vec3 {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
}

function cross(a: Vec3, b: Vec3): Vec3 {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}

function perpBasis(d: Vec3): [Vec3, Vec3] {
  const ref: Vec3 = Math.abs(d[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
  const u = norm(cross(d, ref));
  const v = norm(cross(d, u));
  return [u, v];
}

// ---------------------------------------------------------------------------
// Particle data generation
// ---------------------------------------------------------------------------

export interface TreeParticleData {
  count: number;
  base: Float32Array;
  origin: Float32Array;
  meta: Float32Array; // birth(sec), size, phase, kind
  tint: Float32Array;
}

export interface TreeStats {
  wood: number;
  leaves: number;
  ring: number;
  petals: number;
  total: number;
  growTime: number;
}

interface Site {
  x: number;
  y: number;
  z: number;
  rx: number;
  ry: number;
  rz: number;
  birth: number;
  weight: number;
}

const QUALITY_CFG: Record<TreeQuality, { leaves: number; woodScale: number; ring: number; moss: number; petals: number; fireflies: number }> = {
  low: { leaves: 7200, woodScale: 0.85, ring: 720, moss: 560, petals: 240, fireflies: 46 },
  medium: { leaves: 14000, woodScale: 1.0, ring: 1150, moss: 900, petals: 480, fireflies: 78 },
  high: { leaves: 21000, woodScale: 1.15, ring: 1550, moss: 1220, petals: 680, fireflies: 108 },
};

export function generateTreeParticles(quality: TreeQuality): { data: TreeParticleData; stats: TreeStats } {
  const cfg = QUALITY_CFG[quality];
  const rand = mulberry32(0x5a4b17);
  const rnd = (a = 1, b?: number) => (b === undefined ? rand() * a : a + rand() * (b - a));

  const base: number[] = [];
  const origin: number[] = [];
  const meta: number[] = [];
  const tint: number[] = [];

  let woodCount = 0;
  let leafCount = 0;
  let ringCount = 0;
  let petalCount = 0;

  const push = (b: Vec3, o: Vec3, birth: number, size: number, phase: number, kind: number, t: number) => {
    base.push(b[0], b[1], b[2]);
    origin.push(o[0], o[1], o[2]);
    meta.push(birth, size, phase, kind);
    tint.push(t);
  };

  const sites: Site[] = [];

  const addWoodSegment = (start: Vec3, end: Vec3, radius: number, t0: number, t1: number, depth: number) => {
    const dx = end[0] - start[0];
    const dy = end[1] - start[1];
    const dz = end[2] - start[2];
    const len = Math.hypot(dx, dy, dz);
    const dir: Vec3 = [dx / (len || 1), dy / (len || 1), dz / (len || 1)];
    const [u, v] = perpBasis(dir);
    const density = (depth === 0 ? 54 : depth === 1 ? 40 : 33) * cfg.woodScale;
    const n = Math.max(4, Math.round(len * density));
    for (let i = 0; i < n; i++) {
      const t = (i + rand()) / n;
      const cx = start[0] + dx * t;
      const cy = start[1] + dy * t;
      const cz = start[2] + dz * t;
      const ang = rnd(Math.PI * 2);
      const rr = radius * rnd(0.72, 1.08);
      const ca = Math.cos(ang) * rr;
      const sa = Math.sin(ang) * rr;
      const b: Vec3 = [cx + u[0] * ca + v[0] * sa, cy + u[1] * ca + v[1] * sa, cz + u[2] * ca + v[2] * sa];
      const birth = t0 + (t1 - t0) * t;
      // Early trunk particles start slightly lower so the trunk visibly rises from the seed.
      const oT = Math.max(0, t - 0.2);
      const o: Vec3 = [start[0] + dx * oT * 0.4, start[1] + dy * oT * 0.4, start[2] + dz * oT * 0.4];
      const size = (depth === 0 ? rnd(1.7, 3.1) : rnd(1.2, 2.3)) * (0.8 + Math.min(1, radius * 1.8) * 0.4);
      push(b, o, birth, size, rand(), 0, rand());
      woodCount++;
    }
  };

  const grow = (start: Vec3, dir: Vec3, length: number, radius: number, depth: number, birth: number, maxDepth: number) => {
    const segs = depth === 0 ? 3 : 2;
    let p: Vec3 = [start[0], start[1], start[2]];
    let d: Vec3 = norm(dir);
    const segLen = length / segs;
    const span = (depth === 0 ? 1.45 : depth === 1 ? 1.05 : depth === 2 ? 0.86 : 0.72) / segs;
    let tBirth = birth;
    for (let s = 0; s < segs; s++) {
      const bend = depth === 0 ? 0.06 : 0.17;
      let nx = d[0] + rnd(-bend, bend);
      let ny = d[1] + (depth > 0 ? 0.05 : 0.02) + rnd(-bend * 0.35, bend * 0.35);
      let nz = d[2] + rnd(-bend, bend);
      // Outer branches flatten out into a wide umbrella-like sakura canopy.
      if (depth >= 2) ny -= 0.07;
      if (depth >= 1) {
        const pull = depth >= 2 ? 0.034 : 0.02;
        nx += p[0] * pull;
        nz += p[2] * pull;
      }
      d = norm([nx, ny, nz]);
      const end: Vec3 = [p[0] + d[0] * segLen, p[1] + d[1] * segLen, p[2] + d[2] * segLen];
      addWoodSegment(p, end, radius * (1 - (s / segs) * 0.28), tBirth, tBirth + span, depth);
      if (depth >= 2) {
        sites.push({
          x: end[0],
          y: end[1],
          z: end[2],
          rx: 0.72 + rnd(0.42) + (depth >= 3 ? 0.16 : 0),
          ry: 0.52 + rnd(0.32),
          rz: 0.72 + rnd(0.42),
          birth: tBirth + span + 0.14 + rnd(0.3),
          weight: depth >= 3 ? 1.1 : 0.4,
        });
      }
      p = end;
      tBirth += span;
    }
    if (depth < maxDepth) {
      const kids = depth === 0 ? 4 : rand() < 0.4 ? 3 : 2;
      const baseAz = rnd(Math.PI * 2);
      for (let k = 0; k < kids; k++) {
        const az = baseAz + (k * Math.PI * 2) / kids + rnd(-0.4, 0.4);
        const spread =
          (depth === 0 ? 0.78 : depth === 1 ? 0.68 : 0.74) + rnd(-0.1, 0.16);
        const side: Vec3 = [Math.cos(az), 0, Math.sin(az)];
        const cs = Math.cos(spread);
        const sn = Math.sin(spread);
        const cd = norm([
          d[0] * cs + side[0] * sn,
          d[1] * cs * (depth === 0 ? 0.82 : 1) + (depth === 0 ? 0.04 : 0.09) + sn * 0.1,
          d[2] * cs + side[2] * sn,
        ]);
        const childLen = length * (depth === 0 ? rnd(0.72, 0.88) : rnd(0.72, 0.86));
        grow(p, cd, childLen, radius * 0.68, depth + 1, tBirth, maxDepth);
      }
    } else {
      sites.push({
        x: p[0],
        y: p[1],
        z: p[2],
        rx: 0.85 + rnd(0.42),
        ry: 0.58 + rnd(0.3),
        rz: 0.85 + rnd(0.42),
        birth: tBirth + 0.16 + rnd(0.32),
        weight: 1.25,
      });
    }
  };

  // Trunk: shorter, thicker and slightly curved like a bonsai/sakura trunk.
  grow([0, 0.08, 0], [0.1, 1, 0.05], 2.45, 0.46, 0, 0.35, 4);

  // Root flare so the base looks anchored instead of a thin stick.
  const rootCount = 7;
  for (let i = 0; i < rootCount; i++) {
    const a = (i / rootCount) * Math.PI * 2 + rnd(-0.25, 0.25);
    const reach = rnd(0.74, 1.08);
    addWoodSegment(
      [0, 0.36, 0],
      [Math.cos(a) * reach, 0.05, Math.sin(a) * reach],
      0.09,
      0.18 + rnd(0, 0.1),
      0.7 + rnd(0, 0.12),
      1
    );
  }

  // Extra overlapping canopy cloud sites: fills the crown into one cohesive,
  // dense umbrella dome (no sparse isolated puffs).
  const cloudCount = 32;
  for (let i = 0; i < cloudCount; i++) {
    const a = rnd(Math.PI * 2);
    const rr = Math.sqrt(rand()) * 3.05;
    const dome = 1 - (rr / 3.05) * (rr / 3.05);
    const cx = Math.cos(a) * rr;
    const cz = Math.sin(a) * rr * 0.96;
    const cy = 4.95 + dome * 0.95 + rnd(-0.28, 0.32);
    sites.push({
      x: cx,
      y: cy,
      z: cz,
      rx: 0.9 + rnd(0.42),
      ry: 0.58 + rnd(0.32),
      rz: 0.9 + rnd(0.42),
      birth: 4.25 + rnd(0, 1.35),
      weight: 0.85,
    });
  }

  // Leaves: distribute particles across all leaf sites by weight.
  const totalWeight = sites.reduce((sum, s) => sum + s.weight, 0) || 1;
  for (const site of sites) {
    const n = Math.max(4, Math.round((cfg.leaves * site.weight) / totalWeight));
    for (let i = 0; i < n; i++) {
      // Random point in a soft ellipsoid shell (fluffy canopy, denser at the rim).
      const th = rnd(Math.PI * 2);
      const ph = Math.acos(2 * rand() - 1);
      const rr = Math.pow(rand(), 0.42);
      const sx = Math.sin(ph) * Math.cos(th) * rr * site.rx;
      const sy = Math.cos(ph) * rr * site.ry * 0.85;
      const sz = Math.sin(ph) * Math.sin(th) * rr * site.rz;
      const b: Vec3 = [site.x + sx, site.y + sy, site.z + sz];
      const o: Vec3 = [
        site.x + rnd(-0.07, 0.07),
        site.y + rnd(-0.06, 0.06),
        site.z + rnd(-0.07, 0.07),
      ];
      const blossom = rand() < 0.12;
      const size = blossom ? rnd(3.0, 5.0) : rnd(1.45, 3.35);
      const t = blossom ? rnd(0.72, 1.0) : rand();
      push(b, o, site.birth + rnd(0, 0.55), size, rand(), 1, t);
      leafCount++;
    }
  }

  // Ground glow ring (elliptical like the video's halo around the base).
  for (let i = 0; i < cfg.ring; i++) {
    const a = rnd(Math.PI * 2);
    const rx = 4.85 + rnd(-0.22, 0.22);
    const rz = 2.5 + rnd(-0.16, 0.16);
    const outer = rand() < 0.72;
    const shrink = outer ? 1 : rnd(0.55, 0.92);
    const b: Vec3 = [Math.cos(a) * rx * shrink, 0.03 + rnd(0, 0.07), Math.sin(a) * rz * shrink];
    const o: Vec3 = [rnd(-0.1, 0.1), 0.03, rnd(-0.1, 0.1)];
    const t = outer ? rnd(0.55, 1.0) : rnd(0.0, 0.45);
    push(b, o, rnd(0.02, 0.95), rnd(1.15, 3.6), rand(), 3, t);
    ringCount++;
  }

  // Moss tufts: bright clumps scattered around the base (like the reference video).
  const clumpCenters: Vec3[] = [];
  const clumpCount = 18;
  for (let i = 0; i < clumpCount; i++) {
    const a = (i / clumpCount) * Math.PI * 2 + rnd(-0.2, 0.2);
    const rr = rnd(0.62, 0.95);
    clumpCenters.push([Math.cos(a) * 3.5 * rr * 1.18, 0.03, Math.sin(a) * 2.05 * rr]);
  }
  const clumped = Math.round(cfg.moss * 0.72);
  for (let i = 0; i < clumped; i++) {
    const c = clumpCenters[Math.floor(rand() * clumpCenters.length)];
    const a = rnd(Math.PI * 2);
    const rad = Math.pow(rand(), 1.6) * rnd(0.22, 0.42);
    const b: Vec3 = [
      c[0] + Math.cos(a) * rad,
      0.02 + rnd(0, 0.26) * (1 - rad * 1.4),
      c[2] + Math.sin(a) * rad * 0.8,
    ];
    const o: Vec3 = [c[0] + rnd(-0.08, 0.08), 0.03, c[2] + rnd(-0.08, 0.08)];
    push(b, o, rnd(0.45, 1.5), rnd(1.4, 3.2), rand(), 3, rand());
    ringCount++;
  }

  // Sparse sparks filling the ground inside the ring.
  for (let i = clumped; i < cfg.moss; i++) {
    const a = rnd(Math.PI * 2);
    const rad = Math.pow(rand(), 0.6);
    const b: Vec3 = [Math.cos(a) * 4.4 * rad, 0.02 + rnd(0, 0.28) * (1 - rad * 0.5), Math.sin(a) * 2.2 * rad];
    const o: Vec3 = [0, 0.03, 0];
    push(b, o, rnd(0.1, 1.9), rnd(1.0, 2.9), rand(), 3, rand());
    ringCount++;
  }

  // Glowing seed at the base (fades once the trunk forms).
  for (let i = 0; i < 140; i++) {
    const th = rnd(Math.PI * 2);
    const ph = Math.acos(2 * rand() - 1);
    const rr = 0.3 * Math.pow(rand(), 0.5);
    const b: Vec3 = [
      Math.sin(ph) * Math.cos(th) * rr,
      0.32 + Math.cos(ph) * rr * 0.9,
      Math.sin(ph) * Math.sin(th) * rr,
    ];
    push(b, [0, 0.3, 0], 0, rnd(2.0, 4.6), rand(), 4, rand());
  }

  // Falling petals emitted from canopy sites.
  for (let i = 0; i < cfg.petals; i++) {
    // Weighted random site.
    let pick = rand() * totalWeight;
    let site = sites[0];
    for (const s of sites) {
      pick -= s.weight;
      if (pick <= 0) {
        site = s;
        break;
      }
    }
    if (!site) break;
    const th = rnd(Math.PI * 2);
    const rr = Math.pow(rand(), 0.5);
    const b: Vec3 = [
      site.x + Math.cos(th) * rr * site.rx * 0.8,
      site.y + rnd(-0.2, 0.25),
      site.z + Math.sin(th) * rr * site.rz * 0.8,
    ];
    push(b, b, 0, rnd(2.2, 4.6), rand(), 2, rand());
    petalCount++;
  }

  // Fireflies drifting around the tree after it grows.
  for (let i = 0; i < cfg.fireflies; i++) {
    const a = rnd(Math.PI * 2);
    const rad = rnd(1.6, 5.2);
    const b: Vec3 = [Math.cos(a) * rad, rnd(0.6, 8.6), Math.sin(a) * rad * 0.85];
    push(b, b, rnd(4.8, 6.4), rnd(1.6, 3.3), rand(), 5, rand());
  }

  const count = base.length / 3;
  return {
    data: {
      count,
      base: new Float32Array(base),
      origin: new Float32Array(origin),
      meta: new Float32Array(meta),
      tint: new Float32Array(tint),
    },
    stats: {
      wood: woodCount,
      leaves: leafCount,
      ring: ringCount,
      petals: petalCount,
      total: count,
      growTime: 7.8,
    },
  };
}

// ---------------------------------------------------------------------------
// Minimal column-major matrix math for WebGL
// ---------------------------------------------------------------------------

function mat4Perspective(fovy: number, aspect: number, near: number, far: number): Float32Array {
  const out = new Float32Array(16);
  const f = 1 / Math.tan(fovy / 2);
  out[0] = f / aspect;
  out[5] = f;
  out[10] = (far + near) / (near - far);
  out[11] = -1;
  out[14] = (2 * far * near) / (near - far);
  return out;
}

function mat4LookAt(eye: Vec3, target: Vec3, up: Vec3): Float32Array {
  const z = norm([eye[0] - target[0], eye[1] - target[1], eye[2] - target[2]]);
  const x = norm(cross(up, z));
  const y = cross(z, x);
  const out = new Float32Array(16);
  out[0] = x[0];
  out[1] = y[0];
  out[2] = z[0];
  out[3] = 0;
  out[4] = x[1];
  out[5] = y[1];
  out[6] = z[1];
  out[7] = 0;
  out[8] = x[2];
  out[9] = y[2];
  out[10] = z[2];
  out[11] = 0;
  out[12] = -(x[0] * eye[0] + x[1] * eye[1] + x[2] * eye[2]);
  out[13] = -(y[0] * eye[0] + y[1] * eye[1] + y[2] * eye[2]);
  out[14] = -(z[0] * eye[0] + z[1] * eye[1] + z[2] * eye[2]);
  out[15] = 1;
  return out;
}

const VERT_SRC = `
attribute vec3 aBase;
attribute vec3 aOrigin;
attribute vec4 aMeta;
attribute float aTint;

uniform mat4 uProj;
uniform mat4 uMV;
uniform float uTime;
uniform float uDpr;
uniform float uPointScale;
uniform vec3 uWood;
uniform vec3 uLeafA;
uniform vec3 uLeafB;
uniform vec3 uAccent;
uniform vec3 uPetal;

varying vec3 vColor;
varying float vAlpha;

void main() {
  float birth = aMeta.x;
  float size = aMeta.y;
  float phase = aMeta.z;
  float kind = aMeta.w;
  vec3 pos = aOrigin;
  vec3 col = uWood;
  float alpha = 0.0;

  if (kind < 0.5) {
    // Wood / branches: grow from parent point to final position.
    float g = clamp((uTime - birth) / 1.05, 0.0, 1.0);
    float e = 1.0 - pow(1.0 - g, 3.0);
    pos = mix(aOrigin, aBase, e);
    col = mix(uWood, uWood * 1.3 + 0.1, aTint);
    col *= 0.82 + 0.18 * sin(uTime * 1.2 + phase * 17.0);
    alpha = g * 0.95;
  } else if (kind < 1.5) {
    // Leaves & blossoms.
    float g = clamp((uTime - birth) / 1.5, 0.0, 1.0);
    float e = 1.0 - pow(1.0 - g, 2.4);
    pos = mix(aOrigin, aBase, e);
    float sway = sin(uTime * 1.15 + phase * 6.283 + pos.y * 0.6 + pos.x * 0.25);
    pos.x += sway * 0.06 * (0.3 + pos.y * 0.055);
    pos.z += cos(uTime * 0.95 + phase * 5.1 + pos.y * 0.45) * 0.05 * (0.3 + pos.y * 0.05);
    pos.y += sin(uTime * 1.4 + phase * 7.0) * 0.022;
    col = mix(uLeafA, uLeafB, aTint);
    col = mix(col, uLeafB * 1.25 + 0.12, smoothstep(0.72, 1.0, aTint) * 0.5);
    float tw = 0.62 + 0.38 * sin(uTime * 2.4 + phase * 31.0);
    alpha = g * (0.5 + 0.5 * tw);
    size *= 0.6 + 0.55 * e;
  } else if (kind < 2.5) {
    // Falling petals.
    float active = smoothstep(6.4, 7.5, uTime);
    float speed = 0.05 + 0.04 * fract(phase * 7.31);
    float pt = fract((uTime - 6.4) * speed + phase);
    pos = aBase;
    pos.y -= pt * 7.6;
    pos.x += sin(pt * 9.0 + phase * 20.0) * 0.9 * pt;
    pos.z += cos(pt * 7.0 + phase * 14.0) * 0.6 * pt;
    if (pos.y < 0.06) pos.y = 0.06;
    col = mix(uPetal, vec3(1.0), 0.3 * aTint);
    alpha = active * smoothstep(0.0, 0.08, pt) * (1.0 - smoothstep(0.82, 1.0, pt)) * (0.65 + 0.35 * sin(uTime * 5.0 + phase * 40.0));
  } else if (kind < 3.5) {
    // Ground ring + moss glow.
    float g = clamp((uTime - birth) / 1.0, 0.0, 1.0);
    float e = 1.0 - pow(1.0 - g, 3.0);
    pos = mix(aOrigin, aBase, e);
    float pulse = 0.72 + 0.28 * sin(uTime * 2.1 + phase * 12.0);
    col = mix(uAccent, uLeafB, aTint * 0.75);
    alpha = g * pulse * (0.4 + 0.6 * aTint);
  } else if (kind < 4.5) {
    // Glowing seed.
    float g = smoothstep(0.0, 0.4, uTime);
    float fade = 1.0 - 0.86 * smoothstep(1.2, 2.4, uTime);
    pos = aBase + vec3(
      sin(uTime * 2.0 + phase * 9.0),
      cos(uTime * 1.7 + phase * 7.0),
      sin(uTime * 1.3 + phase * 5.0)
    ) * 0.06;
    col = mix(uAccent, vec3(1.0), 0.62 + 0.25 * sin(uTime * 4.0 + phase * 20.0));
    alpha = g * fade * (0.62 + 0.38 * sin(uTime * 3.0 + phase * 25.0));
    size *= 1.0 + 0.25 * sin(uTime * 3.1 + phase * 12.0);
  } else {
    // Fireflies.
    float g = clamp((uTime - birth) / 1.8, 0.0, 1.0);
    pos = aBase;
    pos.x += sin(uTime * 0.55 + phase * 17.0) * 0.7;
    pos.y += sin(uTime * 0.8 + phase * 9.0) * 0.4 + cos(uTime * 0.4 + phase * 3.0) * 0.28;
    pos.z += cos(uTime * 0.62 + phase * 13.0) * 0.7;
    col = mix(uAccent, vec3(1.0), 0.45);
    alpha = g * smoothstep(0.15, 0.9, 0.5 + 0.5 * sin(uTime * 1.8 + phase * 22.0));
  }

  vec4 mv = uMV * vec4(pos, 1.0);
  gl_Position = uProj * mv;
  float depthScale = 16.0 / max(1.0, -mv.z);
  gl_PointSize = clamp(size * uPointScale * uDpr * depthScale, 1.0, 88.0);
  vColor = col;
  vAlpha = alpha;
}
`;

const FRAG_SRC = `
precision mediump float;
varying vec3 vColor;
varying float vAlpha;

void main() {
  vec2 c = gl_PointCoord - 0.5;
  float d = length(c);
  if (d > 0.5 || vAlpha <= 0.002) discard;
  float soft = smoothstep(0.5, 0.0, d);
  float core = pow(soft, 2.2);
  float a = soft * (0.42 + 0.78 * core);
  gl_FragColor = vec4(vColor * (0.62 + 0.8 * core), vAlpha * a);
}
`;

export interface TreeRenderState {
  time: number;
  yaw: number;
  pitch: number;
  dist: number;
  palette: TreePalette;
  width: number;
  height: number;
  dpr: number;
  /** 0 disables falling petals maybe? Currently always on. */
  petalBoost?: number;
}

export class SakuraTreeRenderer {
  private gl: WebGLRenderingContext;
  private program: WebGLProgram;
  private buffers: WebGLBuffer[] = [];
  private count = 0;
  private loc: Record<string, WebGLUniformLocation | null> = {};

  constructor(canvas: HTMLCanvasElement, data: TreeParticleData) {
    const gl =
      (canvas.getContext('webgl', { alpha: false, antialias: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' }) as WebGLRenderingContext | null) ||
      (canvas.getContext('experimental-webgl', { alpha: false, antialias: false, preserveDrawingBuffer: true }) as WebGLRenderingContext | null);
    if (!gl) throw new Error('WebGL not available');
    this.gl = gl;

    const compile = (type: number, src: string): WebGLShader => {
      const sh = gl.createShader(type);
      if (!sh) throw new Error('Shader create failed');
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
        const log = gl.getShaderInfoLog(sh) || 'shader compile error';
        gl.deleteShader(sh);
        throw new Error(log);
      }
      return sh;
    };
    const vs = compile(gl.VERTEX_SHADER, VERT_SRC);
    const fs = compile(gl.FRAGMENT_SHADER, FRAG_SRC);
    const prog = gl.createProgram();
    if (!prog) throw new Error('Program create failed');
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      throw new Error(gl.getProgramInfoLog(prog) || 'Program link failed');
    }
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    this.program = prog;
    gl.useProgram(prog);
    this.count = data.count;

    const mkBuffer = (arr: Float32Array, name: string, size: number) => {
      const buf = gl.createBuffer();
      if (!buf) return;
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(gl.ARRAY_BUFFER, arr, gl.STATIC_DRAW);
      const loc = gl.getAttribLocation(prog, name);
      if (loc >= 0) {
        gl.enableVertexAttribArray(loc);
        gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 0, 0);
      }
      this.buffers.push(buf);
    };
    mkBuffer(data.base, 'aBase', 3);
    mkBuffer(data.origin, 'aOrigin', 3);
    mkBuffer(data.meta, 'aMeta', 4);
    mkBuffer(data.tint, 'aTint', 1);

    for (const u of ['uProj', 'uMV', 'uTime', 'uDpr', 'uPointScale', 'uWood', 'uLeafA', 'uLeafB', 'uAccent', 'uPetal']) {
      this.loc[u] = gl.getUniformLocation(prog, u);
    }

    gl.disable(gl.DEPTH_TEST);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
  }

  render(state: TreeRenderState) {
    const gl = this.gl;
    const { width, height, dpr, palette, time } = state;
    const pw = Math.max(1, Math.round(width * dpr));
    const ph = Math.max(1, Math.round(height * dpr));
    if (gl.canvas.width !== pw || gl.canvas.height !== ph) {
      gl.canvas.width = pw;
      gl.canvas.height = ph;
    }
    gl.viewport(0, 0, pw, ph);
    gl.clearColor(palette.bg[0], palette.bg[1], palette.bg[2], 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.useProgram(this.program);

    const target: Vec3 = [0, 4.35, 0];
    const cp = Math.cos(state.pitch);
    const eye: Vec3 = [
      target[0] + Math.sin(state.yaw) * cp * state.dist,
      target[1] + Math.sin(state.pitch) * state.dist + 0.55,
      target[2] + Math.cos(state.yaw) * cp * state.dist,
    ];
    const proj = mat4Perspective((44 * Math.PI) / 180, width / Math.max(1, height), 0.1, 120);
    const view = mat4LookAt(eye, target, [0, 1, 0]);

    gl.uniformMatrix4fv(this.loc.uProj, false, proj);
    gl.uniformMatrix4fv(this.loc.uMV, false, view);
    gl.uniform1f(this.loc.uTime, time);
    gl.uniform1f(this.loc.uDpr, dpr);
    gl.uniform1f(this.loc.uPointScale, Math.max(0.7, Math.min(2.0, height / 600)));
    gl.uniform3f(this.loc.uWood, palette.wood[0], palette.wood[1], palette.wood[2]);
    gl.uniform3f(this.loc.uLeafA, palette.leafA[0], palette.leafA[1], palette.leafA[2]);
    gl.uniform3f(this.loc.uLeafB, palette.leafB[0], palette.leafB[1], palette.leafB[2]);
    gl.uniform3f(this.loc.uAccent, palette.accent[0], palette.accent[1], palette.accent[2]);
    gl.uniform3f(this.loc.uPetal, palette.petal[0], palette.petal[1], palette.petal[2]);

    gl.drawArrays(gl.POINTS, 0, this.count);
  }

  dispose() {
    const gl = this.gl;
    for (const b of this.buffers) gl.deleteBuffer(b);
    this.buffers = [];
    gl.deleteProgram(this.program);
  }
}
