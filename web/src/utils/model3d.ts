export type ModelShape =
  | 'cube'
  | 'sphere'
  | 'pyramid'
  | 'torus'
  | 'cylinder'
  | 'diamond';

export interface ModelSpec {
  shape: ModelShape;
  color: string;
  accent: string;
  label: string;
  spin: boolean;
  description: string;
}

const SHAPES: ModelShape[] = ['cube', 'sphere', 'pyramid', 'torus', 'cylinder', 'diamond'];

/** Extracts a JSON model spec from an AI reply, with safe fallbacks. */
export function parseModelSpec(raw: string): ModelSpec | null {
  if (!raw) return null;
  const cleaned = raw
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/```$/i, '')
    .trim();
  let obj: Record<string, unknown> | null = null;
  try {
    const start = cleaned.indexOf('{');
    const end = cleaned.lastIndexOf('}');
    if (start >= 0 && end > start) {
      obj = JSON.parse(cleaned.slice(start, end + 1)) as Record<string, unknown>;
    }
  } catch {
    obj = null;
  }
  if (!obj) return null;
  const shape = String(obj.shape || '').toLowerCase() as ModelShape;
  if (!SHAPES.includes(shape)) return null;
  const hex = (v: unknown, fallback: string) =>
    /^#[0-9a-f]{6}$/i.test(String(v || '')) ? String(v) : fallback;
  return {
    shape,
    color: hex(obj.color, '#22d3ee'),
    accent: hex(obj.accent, '#ec4899'),
    label: String(obj.label || shape).slice(0, 60),
    spin: obj.spin !== false,
    description: String(obj.description || '').slice(0, 500),
  };
}

export function looksLikeModelRequest(text: string): boolean {
  return /\b(3d|three.?d|three dimensional)\b/i.test(text) || /\b(model|3d)\s+(bna|ban|bola|do|create|make|generate)\b/i.test(text);
}

export const MODEL_SPEC_INSTRUCTION = `The user asked for a 3D model. Reply with ONLY valid JSON, no markdown, no explanation:
{"shape":"cube|sphere|pyramid|torus|cylinder|diamond","color":"#22d3ee","accent":"#ec4899","label":"short name","spin":true,"description":"one short line"}
Choose the closest shape to the user's request. Use hex colours.`;

// ---------------------------------------------------------------------------
// Minimal WebGL geometry + matrix helpers (no three.js, no CDN)
// ---------------------------------------------------------------------------
export interface Geometry {
  positions: Float32Array;
  normals: Float32Array;
  indices: Uint16Array;
}

function build(
  pos: number[],
  norm: number[],
  idx: number[]
): Geometry {
  return {
    positions: new Float32Array(pos),
    normals: new Float32Array(norm),
    indices: new Uint16Array(idx),
  };
}

export function makeGeometry(shape: ModelShape): Geometry {
  const pos: number[] = [];
  const norm: number[] = [];
  const idx: number[] = [];
  const pushTri = (a: number[], b: number[], c: number[]) => {
    const i = pos.length / 3;
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    let n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const len = Math.hypot(...n) || 1;
    n = n.map((x) => x / len);
    for (const p of [a, b, c]) {
      pos.push(...p);
      norm.push(...n);
    }
    idx.push(i, i + 1, i + 2);
  };
  const pushQuad = (a: number[], b: number[], c: number[], d: number[]) => {
    pushTri(a, b, c);
    pushTri(a, c, d);
  };

  if (shape === 'cube') {
    const f = (z: number, flip = false) => {
      const q = [
        [-1, -1, z],
        [1, -1, z],
        [1, 1, z],
        [-1, 1, z],
      ];
      flip ? pushQuad(q[0], q[2], q[1], q[3]) : pushQuad(q[0], q[1], q[2], q[3]);
    };
    f(1);
    f(-1, true);
    for (const x of [-1, 1]) {
      const flip = x === 1;
      const q = [
        [x, -1, -1],
        [x, 1, -1],
        [x, 1, 1],
        [x, -1, 1],
      ];
      flip ? pushQuad(q[0], q[1], q[2], q[3]) : pushQuad(q[0], q[3], q[2], q[1]);
    }
    for (const y of [-1, 1]) {
      const q = [
        [-1, y, -1],
        [1, y, -1],
        [1, y, 1],
        [-1, y, 1],
      ];
      y === 1 ? pushQuad(q[0], q[1], q[2], q[3]) : pushQuad(q[3], q[2], q[1], q[0]);
    }
  } else if (shape === 'pyramid') {
    const apex = [0, 1.6, 0];
    const base = [
      [-1, -1, -1],
      [1, -1, -1],
      [1, -1, 1],
      [-1, -1, 1],
    ];
    for (let i = 0; i < 4; i++) pushTri(base[i], base[(i + 1) % 4], apex);
    pushQuad(base[3], base[2], base[1], base[0]);
  } else if (shape === 'diamond') {
    const top = [0, 1.5, 0];
    const bottom = [0, -1.5, 0];
    const ring = [
      [1, 0, 0],
      [0, 0, 1],
      [-1, 0, 0],
      [0, 0, -1],
    ];
    for (let i = 0; i < 4; i++) {
      pushTri(ring[i], ring[(i + 1) % 4], top);
      pushTri(ring[(i + 1) % 4], ring[i], bottom);
    }
  } else if (shape === 'sphere') {
    const seg = 18;
    const rings = 12;
    const pt = (i: number, j: number) => {
      const u = (i / seg) * Math.PI * 2;
      const v = (j / rings) * Math.PI;
      return [Math.sin(v) * Math.cos(u), Math.cos(v), Math.sin(v) * Math.sin(u)];
    };
    for (let j = 0; j < rings; j++) {
      for (let i = 0; i < seg; i++) {
        pushQuad(pt(i, j), pt(i + 1, j), pt(i + 1, j + 1), pt(i, j + 1));
      }
    }
  } else if (shape === 'cylinder') {
    const seg = 20;
    for (let i = 0; i < seg; i++) {
      const a = (i / seg) * Math.PI * 2;
      const b = ((i + 1) / seg) * Math.PI * 2;
      pushQuad(
        [Math.cos(a), -1, Math.sin(a)],
        [Math.cos(b), -1, Math.sin(b)],
        [Math.cos(b), 1, Math.sin(b)],
        [Math.cos(a), 1, Math.sin(a)]
      );
      pushTri([0, 1, 0], [Math.cos(a), 1, Math.sin(a)], [Math.cos(b), 1, Math.sin(b)]);
      pushTri([0, -1, 0], [Math.cos(b), -1, Math.sin(b)], [Math.cos(a), -1, Math.sin(a)]);
    }
  } else {
    // torus
    const major = 20;
    const minor = 10;
    const R = 1.1;
    const r = 0.42;
    const pt = (i: number, j: number) => {
      const u = (i / major) * Math.PI * 2;
      const v = (j / minor) * Math.PI * 2;
      return [
        (R + r * Math.cos(v)) * Math.cos(u),
        r * Math.sin(v),
        (R + r * Math.cos(v)) * Math.sin(u),
      ];
    };
    for (let i = 0; i < major; i++) {
      for (let j = 0; j < minor; j++) {
        pushQuad(pt(i, j), pt(i + 1, j), pt(i + 1, j + 1), pt(i, j + 1));
      }
    }
  }
  return build(pos, norm, idx);
}

export function multiply(a: number[], b: number[]): number[] {
  const out = new Array(16).fill(0);
  for (let c = 0; c < 4; c++) {
    for (let r = 0; r < 4; r++) {
      for (let k = 0; k < 4; k++) out[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k];
    }
  }
  return out;
}

export function perspective(fov: number, aspect: number, near: number, far: number): number[] {
  const f = 1 / Math.tan(fov / 2);
  const nf = 1 / (near - far);
  return [
    f / aspect, 0, 0, 0,
    0, f, 0, 0,
    0, 0, (far + near) * nf, -1,
    0, 0, 2 * far * near * nf, 0,
  ];
}

export function rotation(x: number, y: number): number[] {
  const cx = Math.cos(x), sx = Math.sin(x);
  const cy = Math.cos(y), sy = Math.sin(y);
  return [
    cy, 0, -sy, 0,
    sy * sx, cx, cy * sx, 0,
    sy * cx, -sx, cy * cx, 0,
    0, 0, 0, 1,
  ];
}

export function hexToRgb(hex: string): [number, number, number] {
  const h = /^#[0-9a-f]{6}$/i.test(hex) ? hex : '#22d3ee';
  return [
    parseInt(h.slice(1, 3), 16) / 255,
    parseInt(h.slice(3, 5), 16) / 255,
    parseInt(h.slice(5, 7), 16) / 255,
  ];
}
