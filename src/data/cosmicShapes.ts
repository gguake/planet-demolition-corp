/**
 * cosmicShapes.ts — T5~T10 천체 청사진(복셀 배치·색) 생성기.
 * three.js·DOM 의존 없음. BodyGenerator 와 estimateBody 가 같은 청사진을 읽으므로 물량이 어긋나지 않는다.
 */
import { fbm, noise3 } from '../core/noise.ts';
import { hashInt, mulberry32 } from '../core/rng.ts';
import type { Rng, Vec3 } from '../core/rng.ts';
import type { MaterialId } from './materials.ts';
import type { MaterialWeight } from './celestialBodies.ts';

export type CosmicShapeId =
  | 'spiral'
  | 'hoag_ring'
  | 'elliptical'
  | 'quasar'
  | 'local_group'
  | 'virgo'
  | 'bullet'
  | 'laniakea'
  | 'attractor'
  | 'void_shell'
  | 'wormhole'
  | 'false_vacuum'
  | 'string_knot'
  | 'baby_universe'
  | 'brane_collision'
  | 'archive'
  | 'binary_bridge'
  | 'pulsar_field'
  | 'dyson_swarm';

export interface CosmicNode {
  id: string;
  center: Vec3;
  radius: number;
}
export interface Blueprint {
  size: number;
  /** Ascending grid indices of candidate cells. */
  cells: Int32Array;
  coverage: Float32Array;
  mix: Uint8Array;
  /** packPaint() value, 0 = material color */
  paint: Uint32Array;
  mixes: ReadonlyArray<readonly MaterialWeight[]>;
  nodes: CosmicNode[];
  /** Soft light pools for the renderer; no gameplay meaning. */
  glows: CosmicGlow[];
}
export interface CosmicGlow {
  at: Vec3;
  radius: number;
  rgb: number;
  strength: number;
}

/** Draw coverage and composition in the same index order for previews and construction. */
export function sampleBlueprint(
  plan: Blueprint,
  rng: Rng,
  visit: (i: number, material: MaterialId, paint: number) => void,
) {
  for (let n = 0; n < plan.cells.length; n++) {
    if (rng() >= plan.coverage[n]) continue;
    const mix = plan.mixes[plan.mix[n]];
    let ticket = mix.length > 1 ? rng() * mix.reduce((sum, m) => sum + m.weight, 0) : 0,
      k = 0;
    while (k < mix.length - 1 && (ticket -= mix[k].weight) >= 0) k++;
    visit(plan.cells[n], mix[k].material, plan.paint[n]);
  }
}

// ── paint word: bits 0-24 rgb+1 · 25-27 shrink (0..7) · 28-31 glow (0..15) ──
export const packPaint = (rgb: number, shrink = 0, glow = 0) =>
  ((rgb + 1) |
    (Math.min(7, Math.max(0, Math.round(shrink))) << 25) |
    (Math.min(15, Math.max(0, Math.round(glow))) << 28)) >>>
  0;
export const paintRgb = (v: number) => (v & 0x1ffffff) - 1;
export const paintScale = (v: number) => 1 - 0.075 * ((v >>> 25) & 7);
export const paintGlow = (v: number) => (v >>> 28) / 15;

const TAU = Math.PI * 2;
const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const step = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const gauss = (v: number, s: number) => Math.exp(-(v * v) / (2 * s * s));
export function mixRgb(a: number, b: number, t: number) {
  t = clamp(t);
  let out = 0;
  for (const s of [0, 8, 16]) out |= Math.round(((a >> s) & 255) * (1 - t) + ((b >> s) & 255) * t) << s;
  return out;
}
const shade = (rgb: number, k: number) => (k <= 1 ? mixRgb(0, rgb, k) : mixRgb(rgb, 0xffffff, k - 1));
type Stops = ReadonlyArray<readonly [number, number]>;
function ramp(stops: Stops, t: number) {
  if (t <= stops[0][0]) return stops[0][1];
  for (let i = 1; i < stops.length; i++)
    if (t <= stops[i][0])
      return mixRgb(stops[i - 1][1], stops[i][1], (t - stops[i - 1][0]) / (stops[i][0] - stops[i - 1][0]));
  return stops[stops.length - 1][1];
}
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const V = (x: number, y: number, z: number): Vec3 => ({ x, y, z });
const sub = (a: Vec3, b: Vec3) => V(a.x - b.x, a.y - b.y, a.z - b.z);
const add = (a: Vec3, b: Vec3, k = 1) => V(a.x + b.x * k, a.y + b.y * k, a.z + b.z * k);
const dot = (a: Vec3, b: Vec3) => a.x * b.x + a.y * b.y + a.z * b.z;
const len = (a: Vec3) => Math.hypot(a.x, a.y, a.z);
const norm = (a: Vec3) => {
  const l = len(a) || 1;
  return V(a.x / l, a.y / l, a.z / l);
};
const cross = (a: Vec3, b: Vec3) => V(a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x);
const snap = (a: Vec3) => V(Math.round(a.x), Math.round(a.y), Math.round(a.z));
const O = V(0, 0, 0);

/** Unit vector tipped `deg` from +Y toward azimuth `azDeg` (opening camera: azimuth 24°, polar 68°). */
const leaning = (deg: number, azDeg = 24) => {
  const t = (deg * Math.PI) / 180,
    a = (azDeg * Math.PI) / 180;
  return V(Math.sin(t) * Math.sin(a), Math.cos(t), Math.sin(t) * Math.cos(a));
};
const VIEW = leaning(68);
interface Frame {
  u: Vec3;
  n: Vec3;
  w: Vec3;
}
function frame(normal: Vec3, phase = 0): Frame {
  const n = norm(normal),
    a = norm(cross(Math.abs(n.y) < 0.99 ? V(0, 1, 0) : V(1, 0, 0), n)),
    b = cross(n, a);
  const c = Math.cos(phase),
    s = Math.sin(phase);
  return { n, u: add(add(O, a, c), b, s), w: add(add(O, b, c), a, -s) };
}
const inFrame = (f: Frame, p: Vec3) => ({ x: dot(p, f.u), h: dot(p, f.n), z: dot(p, f.w) });
const fromFrame = (f: Frame, x: number, h: number, z: number) => add(add(add(O, f.u, x), f.n, h), f.w, z);

type Style = [rgb: number, shrink?: number, glow?: number, coverage?: number];
class Canvas {
  readonly N: number;
  readonly M: number;
  readonly K: number;
  readonly half: number;
  readonly c: number;
  readonly salt: number;
  private cov: Float32Array;
  private mixOf: Uint8Array;
  private paint: Uint32Array;
  /** Star systems are too wide for dense scratch arrays; they draw into this map instead. */
  private far: Map<number, [cov: number, mix: number, paint: number]> | null;
  private mixes: MaterialWeight[][] = [];
  private ids = new Map<string, number>();
  nodes: CosmicNode[] = [];
  glows: CosmicGlow[] = [];
  glow(at: Vec3, radius: number, rgb: number, strength: number) {
    this.glows.push({ at, radius, rgb, strength });
  }
  constructor(N: number, salt: number, scale: number) {
    this.K = scale;
    this.M = latticeSize(N, scale);
    this.half = (this.M - 1) / 2;
    this.N = N;
    this.c = (N - 1) / 2;
    this.salt = salt;
    this.far = this.M > 63 ? new Map() : null;
    const n = this.far ? 0 : this.M ** 3;
    this.cov = new Float32Array(n);
    this.mixOf = new Uint8Array(n);
    this.paint = new Uint32Array(n);
  }
  index(x: number, y: number, z: number) {
    const i = Math.round(x * this.K + this.half),
      j = Math.round(y * this.K + this.half),
      k = Math.round(z * this.K + this.half),
      N = this.M;
    return i < 0 || j < 0 || k < 0 || i >= N || j >= N || k >= N ? -1 : i + N * (j + N * k);
  }
  mat(...parts: Array<MaterialId | [MaterialId, number]>) {
    const key = JSON.stringify(parts);
    let id = this.ids.get(key);
    if (id === undefined) {
      id = this.mixes.length;
      this.mixes.push(
        parts.map((p) => (typeof p === 'string' ? { material: p, weight: 1 } : { material: p[0], weight: p[1] })),
      );
      this.ids.set(key, id);
    }
    return id;
  }
  /** First writer owns the cell: draw narrow features before broad ones. */
  put(p: Vec3, mix: number, rgb: number, shrink = 0, glow = 0, coverage = 1) {
    const i = this.index(p.x, p.y, p.z);
    if (i < 0 || coverage <= 0.02) return;
    if (this.far) {
      if (!this.far.has(i)) this.far.set(i, [Math.min(1, coverage), mix, packPaint(rgb, shrink, glow)]);
      return;
    }
    if (this.cov[i]) return;
    this.cov[i] = Math.min(1, coverage);
    this.mixOf[i] = mix;
    this.paint[i] = packPaint(rgb, shrink, glow);
  }
  /** Lattice cells within r of center: p = world cell, q = offset, d = |q|. */
  each(center: Vec3, r: number, fn: (p: Vec3, q: Vec3, d: number) => void) {
    const c = this.half,
      lo = (v: number) => Math.max(-c, Math.ceil((v - r) * this.K)),
      hi = (v: number) => Math.min(c, Math.floor((v + r) * this.K));
    for (let z = lo(center.z); z <= hi(center.z); z++)
      for (let y = lo(center.y); y <= hi(center.y); y++)
        for (let x = lo(center.x); x <= hi(center.x); x++) {
          const p = V(x / this.K, y / this.K, z / this.K), q = sub(p, center),
            d = len(q);
          if (d <= r) fn(p, q, d);
        }
  }
  /** Sweep a sphere of varying radius along a polyline. t = path position 0..1, u = off-axis depth 0..1. */
  tube(path: Vec3[], radius: (t: number) => number, mix: number, style: (t: number, u: number, p: Vec3) => Style) {
    const best = new Map<number, [number, number, Vec3]>();
    for (let s = 0; s + 1 < path.length; s++) {
      const a = path[s],
        d = sub(path[s + 1], a),
        n = Math.max(1, Math.ceil(len(d) * this.K / 0.5));
      for (let k = 0; k <= n; k++) {
        const t = (s + k / n) / (path.length - 1),
          r = radius(t),
          o = add(a, d, k / n);
        this.each(o, r, (p, _q, dist) => {
          const i = this.index(p.x, p.y, p.z),
            old = best.get(i),
            u = dist / r;
          if (!old || u < old[0]) best.set(i, [u, t, p]);
        });
        // sub-voxel strands still claim the nearest cell, so thin curves never break up
        const c = add(O, snap(add(O, o, this.K)), 1 / this.K),
          i = this.index(c.x, c.y, c.z);
        if (i >= 0 && !best.has(i)) best.set(i, [Math.min(1, len(sub(c, o)) / r), t, c]);
      }
    }
    for (const [u, t, p] of best.values()) {
      const [rgb, shrink, glow, cov] = style(t, u, p);
      this.put(p, mix, rgb, shrink, glow, cov);
    }
  }
  bake(): Blueprint {
    const nodes = this.nodes.map(n => ({ ...n, center: add(O, n.center, this.K), radius: n.radius * this.K }));
    const glows = this.glows.map(g => ({ ...g, at: add(O, g.at, this.K), radius: g.radius * this.K }));
    if (this.far) {
      const all = [...this.far].sort((a, b) => a[0] - b[0]);
      return {
        size: this.M, cells: Int32Array.from(all, (e) => e[0]), coverage: Float32Array.from(all, (e) => e[1][0]),
        mix: Uint8Array.from(all, (e) => e[1][1]), paint: Uint32Array.from(all, (e) => e[1][2]),
        mixes: this.mixes, nodes, glows,
      };
    }
    let n = 0;
    for (const v of this.cov) if (v) n++;
    const cells = new Int32Array(n),
      coverage = new Float32Array(n),
      mix = new Uint8Array(n),
      paint = new Uint32Array(n);
    n = 0;
    for (let i = 0; i < this.cov.length; i++)
      if (this.cov[i]) {
        cells[n] = i;
        coverage[n] = this.cov[i];
        mix[n] = this.mixOf[i];
        paint[n++] = this.paint[i];
      }
    return { size: this.M, cells, coverage, mix, paint, mixes: this.mixes, nodes, glows };
  }
}
function bezier(a: Vec3, b: Vec3, c: Vec3, n = 14) {
  return Array.from({ length: n + 1 }, (_, i) => {
    const t = i / n,
      s = 1 - t;
    return add(add(add(O, a, s * s), b, 2 * s * t), c, t * t);
  });
}
function fibonacci(n: number, jitter: number, rnd: () => number) {
  return Array.from({ length: n }, (_, i) => {
    const y = 1 - (2 * (i + 0.5)) / n,
      r = Math.sqrt(1 - y * y),
      a = i * 2.399963,
      j = () => jitter * (rnd() - 0.5);
    return norm(V(r * Math.cos(a) + j(), y + j(), r * Math.sin(a) + j()));
  });
}
/** Angular margins on the sphere: edge = 0 on a Voronoi border, vertex = 0 where three cells meet. */
function voronoi(sites: Vec3[], d: Vec3) {
  let a = 9,
    b = 9,
    c = 9;
  for (const s of sites) {
    const g = Math.acos(clamp(dot(s, d), -1, 1));
    if (g < a) {
      c = b;
      b = a;
      a = g;
    } else if (g < b) {
      c = b;
      b = g;
    } else if (g < c) c = g;
  }
  return { edge: b - a, vertex: c - a };
}

// ═══ palettes ═══
const GOLD_CORE = 0xfff3cf,
  OLD_STAR = 0xffd08a,
  AMBER = 0xe9a05c,
  YOUNG = 0xa9ccff,
  HOT = 0xe6f1ff,
  HII = 0xff5f9e,
  DUST = 0x3a2530;
const DISK_HEAT: Stops = [
  [0, 0xf4faff],
  [0.18, 0xcfe4ff],
  [0.38, 0xfff0c4],
  [0.6, 0xffb14f],
  [0.82, 0xf06a25],
  [1, 0x9c2c18],
];
const WEB: Stops = [
  [0, 0xfff2c4],
  [0.16, 0xffc46b],
  [0.36, 0xff8a7a],
  [0.6, 0xb06cf0],
  [0.82, 0x5a6cf0],
  [1, 0x3f8fe0],
];
const PLANCK: Stops = [
  [0, 0x10288c],
  [0.24, 0x2f7de0],
  [0.42, 0x9fe0f0],
  [0.5, 0xf6eccb],
  [0.6, 0xffc95c],
  [0.78, 0xf06a24],
  [1, 0x9c1620],
];

// ═══ shared parts ═══
function blackHole(g: Canvas, f: Frame, r: number, diskOuter: number) {
  const eh = g.mat('event_horizon'),
    disk = g.mat('fusion_core_plasma');
  g.each(O, r, (p) => g.put(p, eh, 0x05030b));
  g.each(O, diskOuter + 1, (p, q) => {
    const l = inFrame(f, q),
      rr = Math.hypot(l.x, l.z);
    if (rr >= r && rr <= diskOuter && Math.abs(l.h) <= 0.62)
      g.put(p, disk, ramp(DISK_HEAT, (rr - r) / (diskOuter - r)), 0, 14);
  });
}
/** Dark-matter wisps: curled sheets around the disk, nearly invisible until frozen. */
function darkHalo(g: Canvas, f: Frame, R: number, k = 1) {
  const dm = g.mat('dark_matter');
  g.each(O, g.c, (p, q, d) => {
    if (d < R * 0.62 || d > R * 0.97 || Math.abs(inFrame(f, q).h) < 3) return;
    if (
      Math.abs(fbm(91, p.x * 0.11, p.y * 0.11, p.z * 0.11)) < 0.011 * k &&
      noise3(92, p.x * 0.09, p.y * 0.09, p.z * 0.09) > -0.1
    )
      g.put(p, dm, 0x2c2766, 1, 2, 0.5);
  });
}
interface Mini {
  id: string;
  at: Vec3;
  n: Vec3;
  r: number;
  type: 'spiral' | 'elliptical' | 'irregular';
  arm?: number;
  core?: number;
  phase?: number;
}
/** A whole galaxy a few voxels across: one-cell-thin two-armed disk, soft ellipsoid, or ragged dwarf. */
function miniGalaxy(g: Canvas, m: Mini) {
  const star = g.mat('star_cluster'),
    core = g.mat('carbon_diamond_core'),
    hub = g.mat('dyson_panel');
  const f = frame(m.n, m.phase ?? 0),
    armC = m.arm ?? YOUNG,
    coreC = m.core ?? GOLD_CORE,
    at = snap(m.at);
  g.nodes.push({ id: m.id, center: at, radius: m.r });
  g.put(at, core, coreC, 0, 15);
  g.glow(
    at,
    m.r * 1.9,
    m.type === 'irregular' ? armC : mixRgb(coreC, OLD_STAR, 0.5),
    m.type === 'elliptical' ? 0.5 : 0.36,
  );
  g.each(at, m.r + 1, (p, q, d) => {
    const l = inFrame(f, q),
      r = Math.hypot(l.x, l.z),
      h = Math.abs(l.h),
      u = r / m.r;
    const rnd = hashInt(g.salt ^ (p.x * 131 + p.y * 1741 + p.z * 90007)) / 4294967296;
    if (m.type === 'spiral') {
      const bulge = Math.max(1, 0.24 * m.r);
      if (Math.hypot(r, h * 1.35) <= bulge)
        return g.put(p, d < bulge * 0.62 ? core : hub, mixRgb(coreC, OLD_STAR, d / bulge), 0, 14);
      if (u > 1 || h > 0.55) return;
      const arm =
        (Math.abs(wrap(2 * (Math.atan2(l.z, l.x) - Math.log(Math.max(r, 1) / 1.2) / Math.tan(0.36)))) / 2) * r * 0.36;
      const on = gauss(arm, 0.55 + 0.035 * m.r),
        pink = on > 0.55 && rnd > 0.86;
      const between = mixRgb(shade(AMBER, 0.6), shade(armC, 0.55), u),
        ridge = mixRgb(OLD_STAR, armC, step(0.15, 0.5, u));
      g.put(
        p,
        star,
        pink ? HII : mixRgb(between, ridge, on),
        on > 0.5 ? 0 : 3,
        on > 0.5 ? 10 : 3,
        on > 0.42 ? 1 : 0.55 * (1 - u) + 0.1,
      );
    } else if (m.type === 'elliptical') {
      const e = Math.hypot(l.x, l.h / 0.72, l.z / 0.86) / m.r;
      if (e <= 1)
        g.put(
          p,
          e < 0.3 ? core : e < 0.45 ? hub : star,
          ramp(
            [
              [0, coreC],
              [0.45, 0xffdf9f],
              [1, 0xd9925a],
            ],
            e,
          ),
          e < 0.55 ? 0 : 5 * e - 1,
          13 - 9 * e,
          e < 0.62 ? 1 : 1.25 - 1.15 * e,
        );
    } else {
      const e = d / m.r + 0.55 * fbm(g.salt + 5, p.x * 0.5, p.y * 0.5, p.z * 0.5);
      if (e < 0.85) g.put(p, star, rnd > 0.75 ? HII : armC, 2, 8, 0.8);
    }
  });
}

/** Every nucleus is claimed before any disk is drawn, so overlaps can never erase a node. */
function galaxies(g: Canvas, list: Mini[]) {
  const core = g.mat('carbon_diamond_core');
  for (const m of list) g.put(snap(m.at), core, m.core ?? GOLD_CORE, 0, 15);
  for (const m of list) miniGalaxy(g, m);
}

// ═══ T6 ═══
type Build = (g: Canvas, rnd: () => number, layout?: BinaryLayout) => void;
const spiral: Build = (g, rnd) => {
  const R = g.c - 1,
    f = frame(leaning(26 + 8 * rnd()), TAU * rnd()),
    sinP = Math.sin(0.3),
    tanP = Math.tan(0.3);
  blackHole(g, f, 1.75, 3.4);
  g.glow(O, 15, 0xffd08a, 0.5);
  g.glow(O, 30, 0x6f8fd8, 0.16);
  const star = g.mat('star_cluster'),
    old = g.mat(['star_cluster', 3], ['stellar_plasma', 1]),
    gas = g.mat('nebula_gas'),
    dust = g.mat('regolith');
  for (const d of fibonacci(14, 0.5, rnd)) {
    const k = snap(V(d.x * R * 0.72, d.y * R * 0.55 + Math.sign(d.y) * 5, d.z * R * 0.72));
    g.put(k, star, 0xffe2ab, 1, 12);
    g.put(add(k, V(1, 0, 0)), star, 0xffc98a, 3, 7);
    g.put(add(k, V(0, 1, 0)), star, 0xffc98a, 3, 7);
  }
  g.each(O, g.c, (p, q) => {
    const l = inFrame(f, q),
      r = Math.hypot(l.x, l.z),
      h = Math.abs(l.h),
      u = r / R,
      th = Math.atan2(l.z, l.x);
    if (u > 1) return;
    const n1 = noise3(501, l.x * 0.42, l.h * 0.42, l.z * 0.42),
      n2 = fbm(g.salt + 9, p.x * 0.2, p.y * 0.2, p.z * 0.2);
    // polar funnel 1-2 cells wide: keeps the horizon exposed without a visible bore
    if (r < 1.45 + 0.12 * h && h > 0.6) return;
    const bulge = Math.hypot(l.x / 6.4, l.h / 3.5, l.z / 5.2),
      bar = Math.hypot(Math.max(0, Math.abs(l.x) - 5.5), l.z, l.h / 0.8) / 2.1,
      b = Math.min(bulge, bar);
    if (b <= 1)
      return g.put(
        p,
        old,
        ramp(
          [
            [0, 0xffffff],
            [0.35, 0xfff3cc],
            [0.7, 0xffd891],
            [1, 0xf0a862],
          ],
          Math.hypot(l.x / 7.6, l.z / 5.4),
        ),
        0,
        15 - 4 * b,
      );
    if (h > 1.15 - 0.35 * u) return;
    // signed distance across the nearest arm; s<0 is the concave side, where the dust lane sits
    let s = 99;
    for (const [off, start, w] of [
      [0, 5.5, 1],
      [Math.PI, 5.5, 1],
      [Math.PI / 2 + 0.25, 10, 1.7],
      [-Math.PI / 2 + 0.25, 10, 1.7],
    ]) {
      if (r < start) continue;
      const k = wrap(th - off - Math.log(r / 7.5) / tanP) * r * sinP * w;
      if (Math.abs(k) < Math.abs(s)) s = k;
    }
    const width = 1.15 + 1.1 * u,
      ridge = gauss(s, width * 0.8),
      fade = 1 - step(0.84, 1, u + 0.12 * n2);
    if (s < -0.75 * width && s > -0.75 * width - 1.45 && u < 0.86 && u > 0.17 && h < 0.75)
      return g.put(p, dust, n1 > 0.1 ? DUST : 0x54343a, 1, 0, 0.82);
    if (ridge > 0.42) {
      if (n1 > 0.5 && u > 0.24) return g.put(p, gas, mixRgb(HII, 0xffa6cf, n2 + 0.5), 0, 13, fade);
      const c = mixRgb(mixRgb(0xffd79a, YOUNG, step(0.2, 0.46, u)), HOT, n1 * 1.4 + 0.15);
      return g.put(
        p,
        star,
        c,
        n1 > 0 ? 0 : 2,
        7 + 6 * ridge * (n1 > 0.1 ? 1 : 0.6),
        fade * (h < 0.6 ? 1 : 0.55 * ridge),
      );
    }
    if (h < 0.62)
      g.put(
        p,
        n1 > 0.25 ? gas : star,
        mixRgb(0xc88a58, 0x4468b8, step(0.2, 0.7, u)),
        3,
        5,
        fade * (0.78 * (1 - 0.6 * u) + 0.4 * n2),
      );
  });
  darkHalo(g, f, R);
};
const hoagRing: Build = (g, rnd) => {
  const R = g.c - 1,
    f = frame(leaning(30 + 8 * rnd()), TAU * rnd());
  blackHole(g, f, 1.75, 3.2);
  g.glow(O, 17, 0xffc878, 0.55);
  g.glow(O, 33, 0x5f8cf0, 0.14);
  const star = g.mat('star_cluster'),
    old = g.mat(['star_cluster', 3], ['stellar_plasma', 2]),
    gas = g.mat('nebula_gas');
  g.each(O, g.c, (p, q) => {
    const l = inFrame(f, q),
      r = Math.hypot(l.x, l.z),
      h = Math.abs(l.h),
      th = Math.atan2(l.z, l.x);
    if (r < 1.45 + 0.12 * h && h > 0.6) return;
    const n1 = noise3(502, l.x * 0.45, l.h * 0.45, l.z * 0.45),
      n2 = fbm(g.salt + 4, p.x * 0.17, p.y * 0.17, p.z * 0.17);
    const e = Math.hypot(r, l.h * 1.25) / 7.6;
    if (e < 1)
      return g.put(
        p,
        old,
        ramp(
          [
            [0, 0xffffff],
            [0.4, 0xffefc0],
            [0.75, 0xffc878],
            [1, 0xd98a4c],
          ],
          r / 7.6,
        ),
        e < 0.7 ? 0 : 4 * e - 1,
        15 - 9 * e,
        e < 0.68 ? 1 : 1.9 - 1.7 * e,
      );
    const mid = 0.755 * R + 0.5 * Math.sin(3 * th),
      width = 2.7 + 0.7 * n2,
      on = gauss((r - mid) / width, 0.75);
    if (r > 0.52 * R && r < R + 0.4 && h < 1.2) {
      const knot = n1 > 0.42;
      if (on > 0.5)
        return g.put(
          p,
          knot ? gas : star,
          knot ? mixRgb(HII, 0xffb3d8, n2 + 0.5) : mixRgb(0x6fa4ff, 0xf0f7ff, 0.35 + 1.3 * n1 + 0.4 * on),
          n1 > -0.1 ? 0 : 2,
          8 + 6 * on,
          h < 0.62 ? 1 : 0.6 * on,
        );
      if (h < 0.62) return g.put(p, star, 0x4a72c8, 4, 4, 0.75 * on + 0.06);
    }
    // Cartwheel-style faint spokes across the gap
    if (h < 0.6 && r > 8.2 && r < 0.6 * R && (Math.abs(wrap(9 * (th + 0.035 * (r - 8)))) / 9) * r < 0.62)
      g.put(p, star, mixRgb(0xc98a5c, 0x5f86d8, (r - 8) / 8), 5, 4, 0.42);
  });
  darkHalo(g, f, R);
};
const elliptical: Build = (g, rnd) => {
  const R = g.c - 1,
    f = frame(leaning(34 + 8 * rnd(), -20), 0.5 + 0.4 * rnd()),
    jf = frame(leaning(22, 70));
  blackHole(g, jf, 2.2, 4);
  g.glow(O, 22, 0xffdfa0, 0.75);
  g.glow(O, 42, 0xe8a468, 0.28);
  const star = g.mat(['star_cluster', 4], ['stellar_plasma', 1]),
    glob = g.mat('star_cluster'),
    jet = g.mat('fusion_core_plasma');
  for (const s of [1, -1])
    g.tube(
      [add(O, jf.n, 2.6 * s), add(O, jf.n, (g.c - 1.5) * s)],
      (t) => 0.95 + 0.5 * t,
      jet,
      (t, u) => [
        mixRgb(0xffffff, 0x78b8ff, t),
        0,
        (s > 0 ? 15 : 11) * (1 - 0.3 * t),
        u < 0.8 && (Math.sin(t * 26) > -0.5 || t < 0.4) ? 1 : 0,
      ],
    );
  for (const d of fibonacci(30, 0.6, rnd)) {
    const k = snap(add(O, d, R * (0.74 + 0.22 * rnd())));
    g.put(k, glob, 0xfff0c8, 0, 13);
    g.put(add(k, V(0, -1, 0)), glob, 0xffca8c, 3, 7);
    g.put(add(k, V(1, 0, 0)), glob, 0xffca8c, 3, 7);
  }
  g.each(O, g.c, (p, q) => {
    const l = inFrame(f, q),
      j = inFrame(jf, q);
    if (Math.hypot(j.x, j.z) < 2.3 + 0.1 * Math.abs(j.h) && Math.abs(j.h) > 0.6) return;
    const m = Math.hypot(l.x, l.h / 0.68, l.z / 0.78) / R;
    if (m > 1) return;
    const n = noise3(g.salt, p.x * 0.5, p.y * 0.5, p.z * 0.5);
    // King-like falloff; a ripple in density breaks the envelope into merger shells
    const rho = m < 0.3 ? 1 : 0.62 * Math.pow(1 + ((m - 0.3) / 0.2) ** 2, -1.5) * (1 + 0.35 * Math.sin(34 * m)) + 0.012;
    g.put(
      p,
      star,
      mixRgb(
        ramp(
          [
            [0, 0xffffff],
            [0.25, 0xfff4d4],
            [0.45, 0xffe0a8],
            [0.7, 0xf0b47c],
            [1, 0xc0805c],
          ],
          m,
        ),
        0xffffff,
        n > 0.5 ? 0.35 : 0,
      ),
      m < 0.34 ? 0 : 1 + 5.5 * m,
      15 - 7 * m,
      rho,
    );
  });
  darkHalo(g, f, R, 0.9);
};
const quasar: Build = (g, rnd) => {
  const R = g.c - 1,
    f = frame(leaning(30 + 6 * rnd()), TAU * rnd()),
    rh = 2.3,
    aD = 11.5;
  const eh = g.mat('event_horizon'),
    hot = g.mat('fusion_core_plasma'),
    jet = g.mat(['fusion_core_plasma', 3], ['stellar_plasma', 2]),
    disk = g.mat(['stellar_plasma', 3], ['star_cluster', 2]);
  const dust = g.mat('neutron_crust'),
    star = g.mat('star_cluster'),
    gas = g.mat('nebula_gas'),
    he = g.mat('superfluid_helium');
  g.each(O, rh, (p) => g.put(p, eh, 0x05030b));
  g.glow(O, 20, 0xcfe4ff, 0.6);
  g.glow(O, 40, 0x7c88ff, 0.2);
  for (const s of [1, -1])
    g.tube(
      [add(O, f.n, 3 * s), add(O, f.n, (g.c - 0.5) * s)],
      (t) => 1.05 + 0.95 * t,
      jet,
      (t, u) => {
        const knot = gauss(((t * 5.2) % 1) - 0.5, 0.2);
        return [
          mixRgb(mixRgb(0xffffff, 0x8fd0ff, t), 0x7a6cff, u * u * (0.3 + t)),
          u > 0.7 ? 2 : 0,
          15 - 5 * t,
          u < 0.55 ? 1 : 0.35 + 0.6 * knot,
        ];
      },
    );
  g.each(O, g.c, (p, q) => {
    const l = inFrame(f, q),
      r = Math.hypot(l.x, l.z),
      h = Math.abs(l.h),
      th = Math.atan2(l.z, l.x),
      u = r / R;
    const n1 = noise3(503, l.x * 0.45, l.h * 0.45, l.z * 0.45),
      n2 = fbm(504, l.x * 0.2, l.h * 0.2, l.z * 0.2);
    if (r <= aD && r > rh && h < 0.6 + 0.07 * r) {
      const t = (r - rh) / (aD - rh),
        swirl = Math.sin(3 * (th - 2.6 * Math.log(r))),
        beam = 1 + 0.28 * Math.cos(th - 0.6); // Doppler-bright side
      return g.put(
        p,
        t < 0.4 ? hot : disk,
        shade(ramp(DISK_HEAT, clamp(t * 0.92 + 0.07 * swirl)), clamp(beam * (0.86 + 0.16 * swirl), 0.5, 1.2)),
        t > 0.75 ? 2 : 0,
        15 - 4 * t,
        t < 0.86 ? 1 : 0.6,
      );
    }
    // obscuring dust torus, gap, then the luminous host
    if (Math.hypot((r - 14.2) / 1.9, h / 2.1) < 1)
      return g.put(p, dust, n1 > 0 ? 0x4a2c34 : 0x30202e, 1, 0, 0.7 + 0.5 * n2);
    if (h > 0.95 || u > 1 || r < 16.5) return;
    const on = gauss((Math.abs(wrap(2 * (th - Math.log(r / 8) / 0.34))) / 2) * r * 0.32, 2),
      fade = 1 - step(0.86, 1, u + 0.1 * n2);
    if (on > 0.35)
      return g.put(
        p,
        n1 > 0.45 ? gas : n1 < -0.4 ? he : star,
        n1 > 0.45 ? HII : mixRgb(0x86a8ff, 0xf2f6ff, n1 + 0.3),
        n1 > 0 ? 0 : 2,
        6 + 5 * on,
        fade,
      );
    if (h < 0.6) g.put(p, star, 0x5a5fa8, 4, 3, 0.36 * fade);
  });
  darkHalo(g, f, R, 0.8);
};

// ═══ T7 ═══
/** Hot intracluster gas: ridged noise leaves curling filaments instead of a solid fog bank. */
function icm(g: Canvas, axes: Vec3, color: (u: number) => number, strength: number, salt: number) {
  const gas = g.mat('icm_plasma');
  g.each(O, g.c, (p) => {
    const u = Math.hypot(p.x / axes.x, p.y / axes.y, p.z / axes.z);
    if (u > 1) return;
    const ridge = 1 - Math.abs(fbm(salt, p.x * 0.13, p.y * 0.13, p.z * 0.13)) * 5.5,
      cov = ridge * (1 - u * u);
    if (cov > 1 - strength) g.put(p, gas, shade(color(u), 0.42), 0, 3, 0.85);
  });
}
const localGroup: Build = (g, rnd) => {
  const j = () => (rnd() - 0.5) * 1.6,
    mw = V(-13 + j(), -5 + j(), 7 + j()),
    m31 = V(12 + j(), 6 + j(), -7 + j()),
    gas = g.mat('icm_plasma');
  const minis: Mini[] = [
    { id: 'milky_way', at: mw, n: leaning(38, 5), r: 12, type: 'spiral', phase: rnd() * TAU, arm: 0x9cc8ff },
    {
      id: 'andromeda',
      at: m31,
      n: leaning(36, 50),
      r: 14.5,
      type: 'spiral',
      phase: rnd() * TAU,
      arm: 0xb9c9ff,
      core: 0xffe9b8,
    },
    { id: 'triangulum', at: V(15 + j(), -10, 8), n: leaning(35, 20), r: 6, type: 'spiral', phase: 1, arm: 0x7fe0ff },
    { id: 'm32', at: V(20, 13, -2), n: V(0, 1, 0.3), r: 2.4, type: 'elliptical' },
    { id: 'm110', at: V(3, 15, -12), n: V(0.4, 1, 0), r: 2.9, type: 'elliptical' },
    { id: 'lmc', at: V(-19, -15, 13), n: V(0, 1, 0), r: 3.2, type: 'irregular', arm: 0xa6e3ff },
    { id: 'smc', at: V(-10, -17, 16), n: V(0, 1, 0), r: 2.4, type: 'irregular', arm: 0xc5dcff },
    { id: 'ngc6822', at: V(-21, 9, -9), n: V(0.2, 1, 0.5), r: 2.4, type: 'irregular', arm: 0xd2b8ff },
    { id: 'leo_i', at: V(-5, 13, 14), n: V(0.2, 1, 0.5), r: 2, type: 'elliptical' },
  ];
  galaxies(g, minis);
  for (const [k, r] of [
    [6, 1.5],
    [-5, 1.05],
  ])
    g.tube(
      bezier(mw, V(0, k * 1.4, k), m31, 20),
      (t) => r * (0.7 + 0.6 * Math.abs(2 * t - 1)),
      gas,
      (t, u) => [mixRgb(0xff9ec4, 0x8aa8ff, t), 1 + 2 * u, 5, 0.78 - 0.45 * u],
    );
  g.tube(
    bezier(mw, V(-20, -10, 14), V(-19, -15, 13), 8),
    () => 0.8,
    gas,
    () => [0x86c8ff, 3, 5, 0.6],
  ); // Magellanic stream
  icm(g, V(27, 19, 22), (u) => mixRgb(0xa05cc8, 0x4a64d8, u), 0.52, 17);
  g.glow(O, 44, 0x6a4cc0, 0.2);
};
const virgo: Build = (g, rnd) => {
  miniGalaxy(g, { id: 'm87', at: O, n: V(0.25, 1, 0.2), r: 9, type: 'elliptical', core: 0xfffbe8 });
  const jn = norm(V(0.75, 0.5, 0.45));
  g.tube(
    [add(O, jn, 5), add(O, jn, 17)],
    (t) => 0.95 - 0.1 * t,
    g.mat('star_cluster'),
    (t, u) => [mixRgb(0xffffff, 0x58b4ff, t), u > 0.7 ? 2 : 0, 15 - 4 * t, Math.sin(t * 19) > -0.75 ? 1 : 0.4],
  );
  const list: Array<[string, number, number, number, number, Mini['type'], number?]> = [
    ['m86', -15, 8, -5, 5, 'elliptical'],
    ['m84', -20, 3, 4, 3.6, 'elliptical'],
    ['m49', 5, -19, 8, 5.4, 'elliptical'],
    ['m60', 18, -5, -8, 3.8, 'elliptical'],
    ['m89', 11, 17, -15, 2.8, 'elliptical'],
    ['m100', 9, 18, 8, 6.2, 'spiral', 0x9fd0ff],
    ['m58', 20, -9, 9, 5, 'spiral', 0xc0d4ff],
    ['m90', -9, -11, 17, 6, 'spiral', 0x8fc2ff],
    ['m99', -17, -14, -8, 5.4, 'spiral', 0x86e2ff],
    ['m61', -4, 19, -14, 4.6, 'spiral', 0xb6c4ff],
    ['m88', 22, 8, 2, 4.4, 'spiral', 0xa8ccff],
    ['m98', -21, -5, 13, 3.8, 'spiral', 0x96d6ff],
    ['ngc4438', -10, 17, 12, 3, 'irregular', 0xffb6dc],
    ['ic3418', 3, -10, -19, 3, 'irregular', 0x9fe8ff],
  ];
  galaxies(
    g,
    list.map(([id, x, y, z, r, type, arm]) => ({
      id,
      at: V(x + 2 * rnd() - 1, y + 2 * rnd() - 1, z + 2 * rnd() - 1),
      n: V(rnd() - 0.15, 0.45 + 0.5 * rnd(), rnd() + 0.25),
      r,
      type,
      arm,
      phase: TAU * rnd(),
    })),
  );
  icm(
    g,
    V(25, 22, 25),
    (u) =>
      ramp(
        [
          [0, 0xff9a6a],
          [0.5, 0xe0589c],
          [1, 0x7448b8],
        ],
        u,
      ),
    0.55,
    23,
  );
  g.glow(O, 50, 0xc0487c, 0.26);
};
const bullet: Build = (g, rnd) => {
  // local x = collision axis, running left to right across the opening view
  const u = norm(V(0.9, 0.16, -0.4)),
    n = norm(add(V(0, 1, 0), u, -u.y)),
    f: Frame = { u, n, w: cross(u, n) };
  const gas = g.mat('icm_plasma'),
    dm = g.mat('dark_matter');
  const members: Array<[number, number, number, number, Mini['type']]> = [
    [-17, 0, 0, 4.6, 'elliptical'],
    [-21, 6, 5, 3.4, 'spiral'],
    [-12, 8, -4, 3.2, 'elliptical'],
    [-22, -6, -4, 3.2, 'spiral'],
    [-14, -8, 6, 3.6, 'spiral'],
    [-12, 2, 10, 2.6, 'elliptical'],
    [-19, 10, -8, 2.5, 'spiral'],
    [-16, -4, -11, 2.8, 'elliptical'],
    [19, 0, 0, 3.9, 'elliptical'],
    [22, 5, 4, 2.8, 'spiral'],
    [17, -6, 3, 2.8, 'spiral'],
    [21, -3, -6, 2.5, 'elliptical'],
    [16, 6, -4, 2.3, 'elliptical'],
  ];
  galaxies(
    g,
    members.map(([x, h, z, r, type], i) => ({
      id: 'node_' + i,
      at: fromFrame(f, x + rnd() - 0.5, h + rnd() - 0.5, z + rnd() - 0.5),
      n: V(rnd() - 0.3, 0.6, rnd()),
      r,
      type,
      arm: 0xa8d0ff,
      phase: rnd() * TAU,
    })),
  );
  g.glow(fromFrame(f, 11, 0, 0), 14, 0xff9cc8, 0.6);
  g.glow(fromFrame(f, -5, 0, 0), 26, 0xf0407c, 0.36);
  g.glow(fromFrame(f, -18, 0, 0), 32, 0x3c58ff, 0.42);
  g.glow(fromFrame(f, 20, 0, 0), 24, 0x3c58ff, 0.42);
  g.each(O, g.c, (p, q) => {
    const l = inFrame(f, q),
      rho = Math.hypot(l.h, l.z),
      nz = fbm(61, p.x * 0.16, p.y * 0.16, p.z * 0.16);
    // bow shock: paraboloid nose at x=+12.5, opening back toward the main cluster
    const back = 12.5 - (rho * rho) / 9.5 - l.x;
    if (rho < 13.2 && back >= -0.2 && back < 1.35 + 0.6 * (1 - rho / 13))
      return g.put(
        p,
        gas,
        ramp(
          [
            [0, 0xffffff],
            [0.22, 0xffd2e4],
            [0.5, 0xff4c90],
            [1, 0x9a2070],
          ],
          rho / 13,
        ),
        rho < 5.5 ? 0 : 1,
        rho < 5.5 ? 15 - rho : 6,
        rho < 9.5 ? 1 : 0.8,
      );
    // the "bullet": compact cold core trailing just behind the nose
    const core = Math.hypot((l.x - 7.4) / 3.6, rho / 2.7);
    if (core < 1)
      return g.put(
        p,
        gas,
        ramp(
          [
            [0, 0xfff0dc],
            [0.6, 0xff8a86],
            [1, 0xe04890],
          ],
          core,
        ),
        0,
        13 - 4 * core,
      );
    // stripped wake and the main cluster's lagging gas
    const main = Math.hypot((l.x + 6.5) / 8.4, l.h / 8.6, l.z / 7.6) - 0.55 * nz,
      wake = Math.hypot((l.x - 1.5) / 7, rho / 3.4) - 0.6 * nz;
    if (main < 1 && Math.abs(nz) < 0.16 + 0.12 * (1 - main))
      return g.put(
        p,
        gas,
        ramp(
          [
            [0, 0xff9aa8],
            [0.55, 0xf0487e],
            [1, 0x9c2874],
          ],
          main,
        ),
        1,
        6,
        0.8,
      );
    if (wake < 1 && nz > -0.12) return g.put(p, gas, mixRgb(0xff86a4, 0xb8387c, wake), 1, 6, 0.55);
    // collisionless dark matter kept going: two blue lenses outside the gas
    for (const [x, a, b] of [
      [-17.5, 9.5, 12.5],
      [19, 7, 9.5],
    ]) {
      const e = Math.hypot((l.x - x) / a, rho / b);
      if (e < 1 && e > 0.55 && Math.abs(nz) < 0.05 + 0.02 * (1 - e))
        return g.put(p, dm, mixRgb(0x5a7cf0, 0x2c38c8, e), 0, 5, 0.9);
    }
  });
};

// ═══ T8 ═══
interface WebOpts {
  nodes: number;
  R: number;
  flat: number;
  links: number;
  strand: number;
  nodeR: [number, number];
  salt: number;
  twigs: number;
  core: number;
  heart: number;
  strandMat: number;
  dust: number;
  palette: Stops;
  glow: number;
}
/** Blue-noise supernodes joined by bowed strands. Bows bend away from local voids, so cavities stay round. */
function cosmicWeb(g: Canvas, o: WebOpts) {
  const rnd = mulberry32(o.salt),
    pts: Vec3[] = [],
    dir = () => norm(V(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5));
  while (pts.length < o.nodes) {
    let best = O,
      far = -1;
    for (let k = 0; k < 24; k++) {
      const p = add(O, dir(), o.R * Math.cbrt(0.06 + 0.94 * rnd()));
      p.y *= o.flat;
      const d = Math.min(99, ...pts.map((q) => len(sub(p, q))));
      if (d > far) {
        far = d;
        best = p;
      }
    }
    pts.push(best);
  }
  pts.forEach((p, i) => {
    const r = o.nodeR[1] - (o.nodeR[1] - o.nodeR[0]) * Math.sqrt(i / Math.max(1, o.nodes - 1));
    g.each(snap(p), r, (c, _q, d) =>
      g.put(c, d / r < 0.5 ? o.heart : o.core, mixRgb(0xffffff, o.palette[1][1], 0.15 + (0.75 * d) / r), 0, 15),
    );
    g.glow(snap(p), 3.4 * r, o.palette[1][1], 0.5);
  });
  const voids = fibonacci(8, 0.4, rnd).map((d) => V(d.x * o.R * 0.55, d.y * o.R * 0.55 * o.flat, d.z * o.R * 0.55)),
    done = new Set<string>(),
    paths: Vec3[][] = [];
  pts.forEach((a, i) => {
    const near = pts
      .map((b, k) => [len(sub(a, b)), k])
      .filter(([, k]) => k !== i)
      .sort((p, q) => p[0] - q[0])
      .slice(0, o.links);
    for (const [L, k] of near) {
      const key = Math.min(i, k) + ':' + Math.max(i, k);
      if (done.has(key)) continue;
      done.add(key);
      const m = add(a, sub(pts[k], a), 0.5),
        v = voids.reduce((x, y) => (len(sub(x, m)) < len(sub(y, m)) ? x : y));
      const path = bezier(a, add(m, norm(sub(m, v)), L * (0.16 + 0.22 * rnd())), pts[k], 18),
        thick = o.strand * (0.75 + 0.5 * rnd());
      paths.push(path);
      g.tube(
        path,
        (t) => thick * (0.62 + 0.75 * Math.pow(Math.abs(2 * t - 1), 2.2)),
        o.strandMat,
        (t, w, p) => {
          const s = 1 - Math.abs(2 * t - 1),
            bead = noise3(o.salt, p.x * 0.5, p.y * 0.5, p.z * 0.5) > 0.45;
          return [
            mixRgb(ramp(o.palette, 0.2 + 0.8 * s), 0xffffff, bead ? 0.45 : 0),
            w > 0.75 ? 2 : 0,
            o.glow - 5 * s + (bead ? 5 : 0),
            w < 0.8 ? 1 : 0.7,
          ];
        },
      );
    }
  });
  for (let k = 0; k < o.twigs; k++) {
    const path = paths[Math.floor(rnd() * paths.length)],
      a = path[3 + Math.floor(rnd() * (path.length - 6))],
      d = dir(),
      L = o.R * (0.22 + 0.28 * rnd()),
      e = add(a, V(d.x, d.y * o.flat, d.z), L);
    if (len(e) <= o.R * 1.08)
      g.tube(
        bezier(a, add(add(a, d, L * 0.5), dir(), L * 0.3), e, 10),
        (t) => 0.95 - 0.35 * t,
        o.dust,
        (t) => [ramp(o.palette, 0.75 + 0.25 * t), 2 + 2 * t, 5 - 3 * t, 0.95 - 0.45 * t],
      );
  }
}
const laniakea: Build = (g) =>
  cosmicWeb(g, {
    nodes: 27,
    R: g.c - 2.5,
    flat: 0.74,
    links: 3,
    strand: 1.12,
    nodeR: [1.2, 3.3],
    salt: 4127,
    twigs: 60,
    palette: WEB,
    glow: 9,
    core: g.mat('exotic_negative_matter'),
    heart: g.mat('carbon_diamond_core'),
    strandMat: g.mat(['cosmic_web_strand', 4], ['axion_mist', 1]),
    dust: g.mat('axion_mist'),
  });
const attractor: Build = (g) => {
  const rnd = mulberry32(880),
    R = g.c - 1,
    f = frame(leaning(24)),
    core = g.mat('exotic_negative_matter'),
    heart = g.mat('carbon_diamond_core');
  const strand = g.mat(['cosmic_web_strand', 4], ['axion_mist', 1]),
    dust = g.mat('axion_mist');
  g.glow(O, 20, 0xffc060, 0.7);
  g.glow(O, 46, 0x3f70e0, 0.2);
  g.each(O, 5.6, (p, q, d) => {
    const u = d / (5 + 0.9 * fbm(31, q.x * 0.5, q.y * 0.5, q.z * 0.5));
    if (u < 1)
      g.put(
        p,
        u < 0.55 ? heart : core,
        ramp(
          [
            [0, 0xffffff],
            [0.6, 0xfff6d8],
            [1, 0xffc868],
          ],
          u,
        ),
        0,
        15,
      );
  });
  const heat = (t: number) =>
    ramp(
      [
        [0, 0x4a3fc8],
        [0.3, 0x3f86f0],
        [0.55, 0x54d4f0],
        [0.75, 0xd8f4e0],
        [0.9, 0xffdf8a],
        [1, 0xffb85a],
      ],
      t,
    );
  // infall streamline: a log-spiral sweep that straightens as it accelerates inward
  const stream = (az: number, el: number, r0: number, twist: number, from = 0) =>
    Array.from({ length: 25 }, (_, i) => {
      const t = from + ((1 - from) * i) / 24,
        r = r0 * Math.pow(1 - t, 1.25) + 3.4,
        a = az + twist * Math.pow(1 - t, 1.6),
        h = Math.sin(el) * r * (0.35 + 0.65 * (1 - t)),
        s = Math.sqrt(Math.max(0, r * r - h * h));
      return fromFrame(f, s * Math.cos(a), h, s * Math.sin(a));
    });
  for (let k = 0; k < 21; k++) {
    const az = k * 2.399963,
      el = 0.95 * Math.sin(k * 1.7 + 0.4) * (k % 3 === 0 ? 1 : 0.55),
      twist = 0.85 + 0.35 * rnd(),
      r0 = R - 3 - 3.5 * rnd(),
      shaft = stream(az, el, r0, twist);
    g.tube(
      shaft,
      (t) => 0.8 + 1.15 * t * t,
      strand,
      (t, u, p) => [
        mixRgb(heat(t), 0xffffff, noise3(5, p.x * 0.55, p.y * 0.55, p.z * 0.55) > 0.5 ? 0.5 : 0),
        u > 0.75 && t < 0.7 ? 2 : 0,
        4 + 10 * t,
        t < 0.12 ? 0.75 : 1,
      ],
    );
    // feather barbs joining the shaft at acute angles
    for (let b = 0; b < 5; b++) {
      const from = 0.08 + 0.13 * b,
        side = b % 2 ? 1 : -1,
        join = shaft[Math.round((from + 0.22) * 24)],
        tail = stream(az + side * (0.3 + 0.1 * rnd()), el + side * 0.22, r0, twist, from)[0];
      if (len(tail) < g.c)
        g.tube(
          bezier(tail, add(add(tail, sub(join, tail), 0.5), norm(tail), 1.5), join, 10),
          (t) => 0.62 + 0.3 * t,
          dust,
          (t) => [heat(from * 0.9 + 0.2 * t), 3 - 2 * t, 3 + 5 * from, 0.6 + 0.4 * t],
        );
    }
  }
};
const voidShell: Build = (g) => {
  const R = g.c - 2.4,
    sites = fibonacci(34, 0.34, mulberry32(77));
  const strand = g.mat(['cosmic_web_strand', 4], ['axion_mist', 1]),
    mist = g.mat('axion_mist'),
    neg = g.mat('exotic_negative_matter');
  // a handful of lonely galaxies: the real void holds about sixty
  for (const [x, y, z] of [
    [0, 0, 0],
    [7, 5, -4],
    [-8, -3, 5],
    [3, -9, -6],
    [-4, 9, 7],
  ])
    g.each(V(x, y, z), x || y ? 1.1 : 2.3, (p, _q, d) =>
      g.put(p, neg, mixRgb(0xfff2cf, 0x58b8b8, d / 2.4), d > 1.5 ? 2 : 0, 12 - 3 * d),
    );
  g.each(O, g.c, (p, q, d) => {
    if (d < R - 5) return;
    const dir = norm(q),
      v = voronoi(sites, dir),
      n = fbm(12, dir.x * 3, dir.y * 3, dir.z * 3),
      off = Math.abs(d - R - 1.6 * n),
      knot = 1 - v.vertex / 0.085,
      w = 0.034 + 0.02 * n;
    if (knot > 0 && off < 1 + 1.7 * knot)
      return g.put(p, strand, mixRgb(0xffffff, 0xffc46b, 1 - knot + 0.2 * off), 0, 15 - 2 * off);
    if (v.edge < w && off < 0.95)
      return g.put(
        p,
        strand,
        mixRgb(
          ramp(WEB, 0.45 + 0.5 * step(0.2, 0.6, v.vertex)),
          0xffffff,
          noise3(3, p.x * 0.5, p.y * 0.5, p.z * 0.5) > 0.5 ? 0.5 : 0,
        ),
        v.edge > w * 0.7 ? 2 : 0,
        8,
      );
    if (v.edge < w * 2.6 && off < 0.55) g.put(p, mist, 0x35349a, 2, 4, 0.5);
  });
};

// ═══ T9 ═══
const wormhole: Build = (g, rnd) => {
  const f = frame(leaning(34)),
    b0 = 6.4,
    rim = g.c - 2,
    zMax = b0 * Math.acosh(rim / b0),
    spin = rnd() * TAU;
  g.glow(O, 20, 0x9fe8ff, 0.85);
  const line = g.mat('topological_defect'),
    wall = g.mat('cmb_fossil_crust'),
    higgs = g.mat('higgs_condensate');
  g.each(O, g.c, (p, q) => {
    const l = inFrame(f, q),
      r = Math.hypot(l.x, l.z),
      th = Math.atan2(l.z, l.x),
      z = Math.abs(l.h),
      top = l.h > 0;
    // glowing aperture: a swirling lens of exotic matter spanning the throat
    if (z < 0.6 && r < b0 - 0.5)
      return g.put(
        p,
        higgs,
        mixRgb(
          mixRgb(0xffffff, 0x58d8ff, r / b0),
          0x6a3cf0,
          Math.sin(3 * th + 1.4 * r - spin) > 0.2 ? (0.55 * r) / b0 : 0,
        ),
        0,
        15,
      );
    // catenoid r = b0·cosh(z/b0), the Morris-Thorne embedding surface; first-order normal distance
    const k = Math.min(z, zMax) / b0,
      d = (r - b0 * Math.cosh(k)) / Math.hypot(1, Math.sinh(k));
    if (Math.hypot(r - rim + 0.4, z - zMax + 0.4) < 1.15)
      return g.put(p, higgs, mixRgb(0xffffff, top ? 0x8fdcff : 0xb48cff, 0.35), 0, 15);
    if (z > zMax || Math.abs(d) > 0.78) return;
    const t = (r - b0) / (rim - b0);
    if (t < 0.07) return g.put(p, higgs, mixRgb(0xffffff, 0x7fe6ff, t / 0.07), 0, 15);
    // embedding-diagram graticule: 20 meridians that twist near the throat, proper-distance parallels
    const mer = (Math.abs(wrap(20 * (th - 1.5 * (1 - t) ** 2))) / 20) * r,
      par = Math.abs(((b0 * Math.sinh(z / b0) + 1.9) % 3.8) - 1.9);
    const hue = ramp(
      top
        ? [
            [0, 0xa8f0ff],
            [0.3, 0x3fa8ff],
            [0.7, 0x4a5cf0],
            [1, 0x6a3cd8],
          ]
        : [
            [0, 0xe0b8ff],
            [0.3, 0xb05cff],
            [0.7, 0xd0489c],
            [1, 0xff7a5c],
          ],
      t,
    );
    if (mer < 0.55 || par < 0.5) return g.put(p, line, mixRgb(hue, 0xffffff, 0.28), 0, 11 - 4 * t);
    // warped accretion light dragged into the mouth
    if (top && Math.sin(3 * (th - spin) + 5.2 * Math.log(r / b0)) > 0.62)
      return g.put(
        p,
        wall,
        ramp(
          [
            [0, 0xfff6dc],
            [0.5, 0xffc060],
            [1, 0xff7a38],
          ],
          t,
        ),
        0,
        13 - 5 * t,
      );
    g.put(p, wall, shade(hue, 0.3), 1, 1);
  });
};
const falseVacuum: Build = (g, rnd) => {
  const R = g.c - 2,
    C = V(4.5, 1.5, 7),
    r1 = 16.5,
    plates = fibonacci(38, 0.5, mulberry32(8)),
    hex = fibonacci(150, 0.05, mulberry32(3)),
    s0 = Math.floor(rnd() * 99);
  const shell = g.mat(['cmb_fossil_crust', 3], ['topological_defect', 1]),
    wave = g.mat('topological_defect'),
    core = g.mat('higgs_condensate');
  g.glow(C, 19, 0x5af0ff, 0.6);
  g.glow(C, 44, 0xffa640, 0.3);
  g.each(C, 6.2, (p, _q, d) =>
    g.put(
      p,
      core,
      ramp(
        [
          [0, 0xffffff],
          [0.55, 0xb8fbff],
          [1, 0x22d8f0],
        ],
        d / 6.2,
      ),
      0,
      15,
    ),
  );
  // nucleation front: Voronoi crackle, white-hot along the fractures
  g.each(C, r1 + 3, (p, q, d) => {
    if (d < r1 - 4) return;
    const dir = norm(q),
      n = fbm(19, dir.x * 2.4, dir.y * 2.4, dir.z * 2.4),
      off = Math.abs(d - r1 - 2.6 * n),
      hot = 1 - voronoi(plates, dir).edge / 0.085;
    if (off > 0.95 || len(p) > R + 0.5) return;
    if (hot > 0)
      return g.put(
        p,
        wave,
        ramp(
          [
            [0, 0xe8601c],
            [0.4, 0xffb43c],
            [1, 0xfffbe0],
          ],
          hot,
        ),
        0,
        9 + 6 * hot,
      );
    // plates stay open on the near side so the cyan true vacuum shows through
    if (dot(dir, VIEW) < -0.1 && off < 0.6) g.put(p, wave, mixRgb(0x3a1030, 0x7a2430, n + 0.5), 0, 2);
  });
  // surviving false vacuum: deep indigo shell, dissolved where the front has broken through
  g.each(O, R + 1, (p, q, d) => {
    if (Math.abs(d - R) > 0.62) return;
    const dir = norm(q),
      open = len(sub(p, C)) - r1 - 5.5 + 4 * fbm(s0, dir.x * 3, dir.y * 3, dir.z * 3);
    if (open < 0 || dot(dir, VIEW) > 0.42) return;
    if (open < 2.2) return g.put(p, shell, mixRgb(0xffc05a, 0x8a4cf0, open / 2.2), 0, 12 - 4 * open);
    const cell = voronoi(hex, dir);
    if (cell.edge < 0.052) g.put(p, shell, cell.vertex < 0.07 ? 0xb4a8ff : 0x5446d8, 0, cell.vertex < 0.07 ? 13 : 7);
  });
};
const stringKnot: Build = (g) => {
  const S = (g.c - 3.2) / 3.05,
    f = frame(leaning(48), 0.35),
    n = 220;
  const core = g.mat('topological_defect'),
    braid = g.mat(['topological_defect', 2], ['higgs_condensate', 1]),
    lens = g.mat('higgs_condensate'),
    fossil = g.mat('cmb_fossil_crust');
  const at = Array.from({ length: n + 1 }, (_, i) => {
    const a = (TAU * i) / n;
    return fromFrame(
      f,
      S * (Math.sin(a) + 2 * Math.sin(2 * a)),
      -1.75 * S * Math.sin(3 * a),
      S * (Math.cos(a) - 2 * Math.cos(2 * a)),
    );
  });
  const hue = (t: number) =>
    ramp(
      [
        [0, 0xffc860],
        [0.22, 0xff6a8a],
        [0.42, 0xa85cf8],
        [0.6, 0x4a8cff],
        [0.8, 0x58e8ff],
        [1, 0xffc860],
      ],
      t,
    );
  const around = (i: number, a: number) => {
    const T = norm(sub(at[(i + 1) % n], at[(i + n - 1) % n])),
      N = norm(cross(T, norm(add(at[i], V(0.3, 0.2, 0.1)))));
    return add(add(O, N, Math.cos(a)), cross(T, N), Math.sin(a));
  };
  // cusps: points momentarily at light speed, flaring with gravitational waves
  for (const t of [1 / 12, 5 / 12, 9 / 12])
    g.each(snap(at[Math.round(t * n)]), 2.9, (p, _q, d) => g.put(p, fossil, mixRgb(0xffffff, hue(t), d / 4), 0, 15));
  for (const t of [1 / 12, 5 / 12, 9 / 12]) g.glow(at[Math.round(t * n)], 15, hue(t), 0.8);
  g.tube(
    at,
    () => 1.3,
    core,
    (t, u) => [mixRgb(0xffffff, hue(t), 0.1 + 0.6 * u), 0, 15],
  );
  for (const k of [0, 1])
    g.tube(
      at.map((p, i) => add(p, around(i, (TAU * 15 * i) / n + Math.PI * k), 2.9)),
      () => 0.5,
      braid,
      (t) => [mixRgb(hue((t + 0.08 * k) % 1), 0xffffff, 0.15), 1, 11],
    );
  // chromatic double image: red arc inside, blue arc outside the string
  for (const [k, c] of [
    [-1, 0xff5a5a],
    [1, 0x5a9cff],
  ])
    g.tube(
      at.map((p) => add(p, norm(p), 5.2 * k)),
      () => 0.62,
      lens,
      (t) => [c, 4, 4, Math.sin(TAU * t * 18) > 0 ? 0.8 : 0],
    );
};

// ═══ T10 ═══
const babyUniverse: Build = (g, rnd) => {
  const R = g.c - 1.6,
    salt = Math.floor(rnd() * 1e6),
    prim = g.mat('primordial_singularity'),
    shell = g.mat(['cmb_fossil_crust', 3], ['chronon_lattice', 2]),
    web = g.mat('chronon_lattice');
  // Big Bang: white-hot core with inflationary flares
  g.each(O, 7, (p, q, d) => {
    const u = d / (4.6 + 2.4 * Math.max(0, noise3(6, q.x * 0.6, q.y * 0.6, q.z * 0.6)));
    if (u < 1)
      g.put(
        p,
        prim,
        ramp(
          [
            [0, 0xffffff],
            [0.7, 0xfff6d8],
            [1, 0xffc860],
          ],
          u,
        ),
        0,
        15,
      );
  });
  g.glow(O, 26, 0xffd48a, 0.8);
  cosmicWeb(g, {
    nodes: 15,
    R: 19.5,
    flat: 0.95,
    links: 3,
    strand: 0.98,
    nodeR: [1.3, 2.1],
    salt: 991,
    twigs: 16,
    core: prim,
    heart: prim,
    strandMat: web,
    dust: web,
    glow: 10,
    palette: [
      [0, 0xffffff],
      [0.2, 0xffe6a0],
      [0.5, 0xff8ac0],
      [0.8, 0x8a7cff],
      [1, 0x58c8ff],
    ],
  });
  // Planck-map horizon with a ragged window toward the opening camera
  g.each(O, g.c, (p, q, d) => {
    if (d < R - 2.4) return;
    const dir = norm(q),
      cut = dot(dir, VIEW) - 0.5 + 0.11 * fbm(2, dir.x * 4, dir.y * 4, dir.z * 4),
      lip = cut > -0.022;
    if (cut > 0 || (Math.abs(d - R) > 0.6 && !(lip && d < R))) return;
    const t = 0.5 + 1.1 * fbm(salt, dir.x * 4.6, dir.y * 4.6, dir.z * 4.6, 2);
    g.put(p, shell, lip ? mixRgb(0xffe9a8, ramp(PLANCK, t), 0.15) : ramp(PLANCK, t), 0, lip ? 15 : 5);
  });
};
const braneCollision: Build = (g) => {
  // leaned slightly away from the camera, so the opening view looks between the sheets
  const f = frame(leaning(-6)),
    R = g.c - 1.2,
    sheet = g.mat(['chronon_lattice', 3], ['topological_defect', 1]),
    prim = g.mat('primordial_singularity'),
    plasma = g.mat('higgs_condensate');
  const height = (x: number, z: number, s: number) => {
    const r = Math.hypot(x, z);
    return (
      s * (13 - 10.8 * Math.exp(-(r * r) / 110)) +
      2.3 * Math.sin(0.62 * r - 0.6 * s) * Math.exp(-r / 34) * step(4, 10, r) +
      1.7 * fbm(s > 0 ? 41 : 57, x * 0.075, 0, z * 0.075)
    );
  };
  g.glow(O, 24, 0xffd48a, 0.95);
  g.each(O, 7.5, (p, q) => {
    const l = inFrame(f, q),
      u = Math.hypot(Math.hypot(l.x, l.z) / 5.4, l.h / 3.8) - 0.22 * noise3(9, p.x * 0.6, p.y * 0.6, p.z * 0.6);
    if (u < 1)
      g.put(
        p,
        prim,
        ramp(
          [
            [0, 0xffffff],
            [0.5, 0xfff2b8],
            [0.8, 0xffa63c],
            [1, 0xff4e3c],
          ],
          u,
        ),
        0,
        15,
      );
  });
  // plasma tendrils arc across the closing gap
  for (let k = 0; k < 11; k++) {
    const a = k * 2.399963,
      r0 = 7 + 5.5 * ((k * 0.618) % 1);
    g.tube(
      Array.from({ length: 15 }, (_, i) => {
        const t = i / 14,
          r = r0 - 2.6 * Math.sin(Math.PI * t),
          b = a + 0.35 * Math.sin(TAU * t),
          x = r * Math.cos(b),
          z = r * Math.sin(b);
        return fromFrame(f, x, height(x, z, 1) * t + height(x, z, -1) * (1 - t), z);
      }),
      (t) => 0.72 + 0.35 * Math.abs(2 * t - 1),
      plasma,
      (t) => [
        ramp(
          [
            [0, 0xff5cc8],
            [0.5, 0xfff0c0],
            [1, 0x58e0ff],
          ],
          t,
        ),
        0,
        13,
      ],
    );
  }
  // Cache both sheets in their tilted local frame. Interpolate the height and slope
  // at lattice crossings instead of sampling three noise fields per empty voxel.
  const N = g.N + 2,
    C = g.c + 1;
  for (const s of [1, -1]) {
    const heights = new Float32Array(N * N);
    for (let z = -C; z <= C; z++) for (let x = -C; x <= C; x++) heights[x + C + N * (z + C)] = height(x, z, s);
    const extent = Math.floor(g.c * g.K), pad = Math.ceil(4 * g.K);
    for (let iz = -extent; iz <= extent; iz++)
      for (let ix = -extent; ix <= extent; ix++) {
        const x = ix / g.K, z = iz / g.K;
        // The sheet normal is within 6° of world Y. Bound the crossing using its center height.
        const mid = inFrame(f, V(x, s * 10, z));
        const h0 = heights[Math.round(mid.x) + C + N * (Math.round(mid.z) + C)];
        const centerY = Math.round((s * 10 + (h0 - mid.h) / f.n.y) * g.K);
        for (let jy = centerY - pad; jy <= centerY + pad; jy++) {
          const j = jy / g.K;
          if (x * x + j * j + z * z > g.c * g.c) continue;
          const p = V(x, j, z),
            l = inFrame(f, p),
            r = Math.hypot(l.x, l.z);
          if (r > R - 1.6 + 1.6 * Math.sin(5 * Math.atan2(l.z, l.x))) continue;
          const u = Math.floor(l.x),
            v = Math.floor(l.z),
            a = l.x - u,
            b = l.z - v;
          const i = u + C + N * (v + C),
            h = heights[i],
            hx = heights[i + 1],
            hz = heights[i + N],
            hxz = heights[i + N + 1];
          const dx = (hx - h) * (1 - b) + (hxz - hz) * b,
            dz = (hz - h) * (1 - a) + (hxz - hx) * a;
          const y = h + (hz - h) * b + dx * a;
          if (Math.abs(l.h - y) > 0.62 * Math.sqrt(1 + dx * dx + dz * dz)) continue;
          const heat = Math.exp(-(r * r) / 60),
            crest = 0.5 + 0.5 * Math.sin(0.62 * r - 0.6 * s),
            grid = Math.min(Math.abs(((l.x + 60) % 5) - 2.5), Math.abs(((l.z + 60) % 5) - 2.5)) < 0.5;
          const base = ramp(
            s > 0
              ? [
                  [0, 0x103a78],
                  [0.5, 0x1f9cc4],
                  [1, 0x8ff6ff],
                ]
              : [
                  [0, 0x3c1470],
                  [0.5, 0xa034b4],
                  [1, 0xff9ce0],
                ],
            crest,
          );
          g.put(
            p,
            sheet,
            mixRgb(grid ? mixRgb(base, 0xffffff, 0.3) : base, 0xfff0b8, heat * 1.15),
            0,
            3 + 4 * crest + 8 * heat + (grid ? 2 : 0),
          );
        }
      }
  }
};
const archive: Build = (g) => {
  // Resolve decorative stripes against the nearest physical lattice plane.
  const onPlane = (v: number, plane: number) => Math.round((v - plane) * g.K + 1e-8) === 0;
  const H = 17,
    I = 8,
    paper = g.mat('bureaucratic_paperwork'),
    lattice = g.mat('chronon_lattice'),
    prim = g.mat('primordial_singularity');
  g.glow(V(0, 0, 0), 22, 0xffa040, 0.8);
  // central stamp: red seal head, gold grip, floating in the inner cube
  g.each(O, 7.6, (p) => {
    const r = Math.hypot(p.x, p.z);
    if (p.y >= -4 && p.y <= -2 && r < 4.4) g.put(p, prim, onPlane(p.y, -4) ? 0xff3838 : 0xd8262c, 0, 14);
    else if (p.y > -2 && p.y < 4 && r < 1.7) g.put(p, prim, 0xffc65a, 0, 12);
    else if (p.y >= 4 && Math.hypot(r, p.y - 5) < 2.5) g.put(p, prim, 0xffe9a8, 0, 15);
  });
  const beam = (a: Vec3, b: Vec3, rgb: number, glow: number) =>
    g.tube(
      [a, b],
      () => 0.8,
      lattice,
      (t) => [Math.abs(((t * 24) % 2) - 1) < 0.16 ? 0xffffff : rgb, 0, glow],
    );
  // tesseract: inner cube and eight corner struts
  for (const a of [-I, I])
    for (const b of [-I, I]) {
      beam(V(-I, a, b), V(I, a, b), 0x58f0e0, 12);
      beam(V(a, -I, b), V(a, I, b), 0x58f0e0, 12);
      beam(V(a, b, -I), V(a, b, I), 0x58f0e0, 12);
      for (const c of [-I, I]) beam(V(a, b, c), V(a * 2, b * 2, c * 2), 0x38b8d8, 9);
    }
  g.each(O, H * 1.8, (p) => {
    const ax = Math.abs(p.x),
      ay = Math.abs(p.y),
      az = Math.abs(p.z),
      m = Math.max(ax, ay, az),
      depth = H - m;
    if (depth < 0 || depth > 2) return;
    if ([ax, ay, az].filter((v) => v >= H - 1).length >= 2) {
      // brass edge frame with lamps
      const lamp = onPlane((p.x + p.y + p.z) % 6, 0);
      return g.put(p, paper, depth ? 0x9c7434 : lamp ? 0xfff0b0 : 0xd2a048, 0, lamp ? 13 : 4);
    }
    const u = ay === m || az === m ? p.x : p.z,
      v = ay === m ? p.z : p.y,
      cu = (u + 40) % 8,
      cv = (v + 40) % 8;
    const side =
        (ay === m ? 1 : ax === m ? 2 : 3) *
        (p.x * (ax === m ? 1 : 0) + p.y * (ay === m ? 1 : 0) + p.z * (az === m ? 1 : 0) > 0 ? 1 : 7),
      id = hashInt(Math.floor((u + 44) / 8) * 71 + Math.floor((v + 44) / 8) * 977 + side * 13);
    if (onPlane(cu, 4) || onPlane(cv, 4)) {
      // concrete mullions, chronon rivets
      const rivet = onPlane(cu, 4) && onPlane(cv, 4);
      if (depth < 2) g.put(p, rivet ? lattice : paper, rivet ? 0x7cf4e8 : 0x6a5844, 0, rivet ? 13 : 0);
      return;
    }
    if (id % 2 === 0 || Math.max(Math.abs(u), Math.abs(v)) < 4) return; // open shafts reveal the interior
    if (onPlane(depth, 2)) return g.put(p, paper, id % 3 ? 0xffb84a : 0xffdf90, 0, 11); // lit corridor wall
    if (depth > 0.7 && depth < 1.9 && id % 10 === 1)
      g.put(
        p,
        paper,
        [0xf4e6bc, 0xe6d09a, 0xd8bc84, 0xf8f0d4, 0xb8483c, 0x4c7c8c, 0xead8a8][
          hashInt(p.x * 91 + p.y * 331 + p.z * 1733) % 7
        ],
      ); // ledger spines
  });
  // floating containment rings with clockwork ticks
  for (const [n, R] of [
    [leaning(18), g.c - 1.5],
    [leaning(62, 120), g.c - 3.2],
  ] as const) {
    const f = frame(n);
    g.tube(
      Array.from({ length: 97 }, (_, i) => fromFrame(f, R * Math.cos((TAU * i) / 96), 0, R * Math.sin((TAU * i) / 96))),
      () => 0.6,
      lattice,
      (t) => [(t * 48) % 2 < 0.5 ? 0xffe9a0 : 0x2fa8c0, 0, (t * 48) % 2 < 0.5 ? 14 : 8],
    );
  }
};

// ═══ T5 extras (drawn around the bodies that BodyGenerator places) ═══
const pulsarField: Build = (g) => {
  const mag = frame(leaning(30, -35)),
    R = g.c - 1,
    jet = g.mat('silicon_carbide'),
    arc = g.mat('tech_core');
  for (const s of [1, -1])
    g.tube(
      [add(O, mag.n, 10.4 * s), add(O, mag.n, R * s)],
      (t) => 1.3 + 2.4 * t,
      jet,
      (t, u) => [
        mixRgb(0xffffff, u > 0.5 ? 0x4a7cff : 0x8fe8ff, t * 0.8 + 0.2 * u),
        u > 0.6 ? 2 : 0,
        15 - 6 * t,
        1 - 0.55 * t * u,
      ],
    );
  // dipole field line: r = L·sin²θ
  for (let k = 0; k < 12; k++) {
    const L = k < 8 ? 19 : 29,
      a = k < 8 ? (TAU * k) / 8 : (TAU * (k + 0.5)) / 4,
      path: Vec3[] = [];
    for (let i = 0; i <= 60; i++) {
      const th = Math.PI * (0.12 + (0.76 * i) / 60),
        r = L * Math.sin(th) ** 2;
      if (r > 10.4)
        path.push(fromFrame(mag, r * Math.sin(th) * Math.cos(a), r * Math.cos(th), r * Math.sin(th) * Math.sin(a)));
    }
    g.tube(
      path,
      () => 0.9,
      arc,
      (t) => [mixRgb(0x9c7cff, 0x58e8ff, Math.abs(2 * t - 1)), 4, 9],
    );
  }
};
export const DYSON_OUTER_RADIUS = 28.5;
const dysonSwarm: Build = (g) => {
  const panel = g.mat(['tech_core', 2], ['silicon_carbide', 1]),
    hot = g.mat('tech_core');
  for (const [n, R, w] of [
    [leaning(10), 18.5, 4.2],
    [leaning(64, 114), 23.5, 2.2],
    [leaning(64, -66), DYSON_OUTER_RADIUS, 2.2],
  ] as const) {
    const f = frame(n), steps = Math.ceil(TAU * R * 2);
    // Walk the hoop surface instead of scanning its bounding sphere.
    for (let a = 0; a < steps; a++) {
      const th = (TAU * a) / steps, u = (a / steps) * 28, seg = u % 1, odd = Math.floor(u) % 2;
      if (seg < 0.14) continue;
      for (let h = -w; h <= w + 1e-9; h += 0.5) {
        const lit = seg > 0.88 || Math.abs(h) > w - 0.3;
        g.put(fromFrame(f, R * Math.cos(th), h, R * Math.sin(th)), lit ? hot : panel,
          lit ? 0x86ecff : odd ? 0x3a5aa8 : 0xf6c260, 0, lit ? 10 : odd ? 2 : 8);
      }
    }
  }
};
export interface BinaryLayout {
  a: Vec3;
  ra: number;
  b: Vec3;
  rb: number;
  n?: Vec3;
}
const binaryBridge: Build = (g, _rnd, at = { a: V(-5, 0, 0), ra: 5.4, b: V(9.5, 0, 0), rb: 3 }) => {
  const gas = g.mat('stellar_plasma'),
    hot = g.mat('fusion_core_plasma'),
    ax = norm(sub(at.b, at.a)),
    up = at.n ?? V(0, 1, 0),
    side = norm(cross(ax, up)),
    f = frame(up);
  g.each(at.a, at.ra + 9, (p, q) => {
    // accretion disk around the primary
    const l = inFrame(f, q),
      t = (Math.hypot(l.x, l.z) - at.ra - 1.5) / 6.5;
    if (Math.abs(l.h) <= 0.6 + 0.8 * t && t >= 0 && t <= 1)
      g.put(p, t < 0.4 ? hot : gas, ramp(DISK_HEAT, 0.12 + 0.8 * t), t > 0.7 ? 2 : 0, 14 - 5 * t, t > 0.75 ? 0.7 : 1);
  });
  // Roche-lobe stream leaves L1, overshoots the primary and winds into its disk
  g.tube(
    bezier(
      add(at.b, ax, -at.rb * 0.8),
      add(add(at.a, ax, at.ra + 9), side, 5),
      add(add(at.a, side, at.ra + 5), ax, 3),
      40,
    ),
    (t) => 3.4 - 1.7 * t,
    gas,
    (t) => [
      ramp(
        [
          [0, 0xff7a3c],
          [0.5, 0xffb054],
          [1, 0xfff0c0],
        ],
        t,
      ),
      0,
      11 + 3 * t,
    ],
  );
};

const BUILD: Record<CosmicShapeId, Build> = {
  spiral,
  hoag_ring: hoagRing,
  elliptical,
  quasar,
  local_group: localGroup,
  virgo,
  bullet,
  laniakea,
  attractor,
  void_shell: voidShell,
  wormhole,
  false_vacuum: falseVacuum,
  string_knot: stringKnot,
  baby_universe: babyUniverse,
  brane_collision: braneCollision,
  archive,
  binary_bridge: binaryBridge,
  pulsar_field: pulsarField,
  dyson_swarm: dysonSwarm,
};
export function latticeSize(size: number, scale = 1) {
  return scale === 1 ? size : 2 * Math.round(size * scale / 2) + 1;
}
/** Seed 0 is the reference build used by estimateBody. */
export function buildBlueprint(shape: CosmicShapeId, size: number, seed: number, layout?: BinaryLayout, scale = 1): Blueprint {
  const g = new Canvas(size, hashInt(seed ^ 0x6d2b) & 0xfffff, scale);
  BUILD[shape](g, mulberry32(seed ^ 0x5bd1e995), layout);
  return g.bake();
}
