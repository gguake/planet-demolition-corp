import type { MaterialWeight, MaterialId, CelestialBodyTemplate, SubBodyDef } from './index.ts';
import { DYSON_OUTER_RADIUS, mixRgb, packPaint } from './cosmicShapes.ts';
import { mulberry32, hashInt, shuffle } from '../core/rng.ts';

export type SystemFeatureId =
  | 'dyson_swarm'
  | 'dyson_shell'
  | 'ringworld'
  | 'starlifter'
  | 'shkadov_mirror'
  | 'oneill_pair'
  | 'stanford_torus'
  | 'bishop_ring'
  | 'monolith_array'
  | 'toll_gate'
  | 'orbital_ring'
  | 'trojan_camps'
  | 'lagrange_depot'
  | 'planetary_disk'
  | 'kuiper_ring'
  | 'debris_disk'
  | 'accretion_disk'
  | 'relativistic_jets'
  | 'mass_transfer'
  | 'comet_visitor';
export type Slot = 'stellar' | 'polar' | 'orbit' | 'trojan' | 'planet' | 'outer';
export interface FeatureDef {
  id: SystemFeatureId;
  nameKo: string;
  nameEn: string;
  kind: 'mega' | 'natural';
  slot: Slot;
  tiers: readonly (4 | 5)[];
  weight: number;
  /** outermost / innermost distance from the anchor */
  reach: (Rs: number) => number;
  target: (Rs: number) => number;
  materials: MaterialWeight[];
  /** local coords; y = orbital-plane normal. Lower score = kept first, Infinity = outside. */
  score: (x: number, y: number, z: number, Rs: number, c: number, latticeKey: number) => number;
  /** scan cylinder around the local y axis: radius and half height */
  box: (Rs: number, c: number) => { r: number; h: number };
}
export interface PlacedFeature {
  id: SystemFeatureId;
  x: number;
  y: number;
  z: number;
  yaw: number;
  host: number;
  targetVoxels: number;
  reach: number;
}
const I = Infinity,
  { hypot, abs, atan2, PI, cos, sin, max, min, round } = Math;
const m = (...p: (MaterialId | number)[]): MaterialWeight[] => {
  const o: MaterialWeight[] = [];
  for (let i = 0; i < p.length; i += 2) o.push({ material: p[i] as MaterialId, weight: p[i + 1] as number });
  return o;
};
const wrap = (a: number) => atan2(sin(a), cos(a));
/** thin band around a circle in the plane whose normal is n */
function hoop(x: number, y: number, z: number, nx: number, ny: number, nz: number, R: number, half: number) {
  const h = x * nx + y * ny + z * nz,
    r = Math.sqrt(max(0, x * x + y * y + z * z - h * h));
  return max(abs(r - R) / 0.72, abs(h) / half);
}
const SH = 7; // stellar shell stand-off
export const SYSTEM_FEATURES: readonly FeatureDef[] = [
  {
    id: 'dyson_swarm',
    nameKo: '다이슨 스웜',
    nameEn: 'Dyson Swarm',
    kind: 'mega',
    slot: 'stellar',
    tiers: [4, 5],
    weight: 5,
    reach: (R) => R + SH + 1.5,
    target: () => 2600,
    materials: m('silicon_carbide', 50, 'tech_core', 32, 'dyson_panel', 18),
    score: (x, y, z, R) => {
      let best = I;
      for (let k = 0; k < 3; k++) {
        const a = (k * 2 * PI) / 3,
          t = 0.95;
        const nx = sin(t) * cos(a),
          ny = cos(t),
          nz = sin(t) * sin(a);
        const s = hoop(x, y, z, nx, ny, nz, R + SH, 2.6);
        if (s > 1) continue;
        const ux = cos(t) * cos(a),
          uy = -sin(t),
          uz = cos(t) * sin(a);
        const vx = -sin(a),
          vz = cos(a);
        const th = atan2(x * vx + z * vz, x * ux + y * uy + z * uz) + PI;
        const seg = ((th / (2 * PI)) * 16) % 1;
        if (seg > 0.74) continue;
        best = min(best, s);
      }
      return best;
    },
    box: (R) => ({ r: R + SH + 1, h: R + SH + 1 }),
  },
  {
    id: 'dyson_shell',
    nameKo: '미준공 다이슨 구각',
    nameEn: 'Partial Dyson Shell',
    kind: 'mega',
    slot: 'stellar',
    tiers: [5],
    weight: 3,
    reach: (R) => R + SH + 1.5,
    target: () => 1700,
    materials: m('silicon_carbide', 60, 'tech_core', 28, 'dyson_panel', 12),
    score: (x, y, z, R) => {
      const d = hypot(x, y, z), s = abs(d - R - SH);
      if (s > 0.62) return I;
      const lat = Math.asin(y / d), lon = atan2(z, x);
      if (lat < -0.15) return I;
      const rib = min(abs(sin(lon * 8)) * cos(lat), abs(sin(lat * 9)));
      // finished tiles on one hemisphere, bare scaffolding on the other
      return s * 0.1 + (lat > 0.8 ? rib * 1.5 : rib * (x > 0 ? 0.5 : 1.2));
    },
    box: (R) => ({ r: R + SH + 1, h: R + SH + 1 }),
  },
  {
    id: 'ringworld',
    nameKo: '링월드',
    nameEn: 'Ringworld',
    kind: 'mega',
    slot: 'stellar',
    tiers: [5],
    weight: 3,
    reach: (R) => R + 12.6,
    target: () => I,
    materials: m('silicon_carbide', 45, 'basalt', 20, 'biosphere', 20, 'city_block', 15),
    score: (x, y, z, R) => {
      const r = hypot(x, z), h = abs(y);
      if (abs(r - R - 11) <= 0.62 && h <= 4.6) return abs(r - R - 11);
      if (h > 4.4 && h <= 5.5 && r <= R + 11.6 && r >= R + 8.6) return 0.3;
      return abs(r - R - 5) <= 0.55 && h <= 2.6 && (((atan2(z, x) + PI) / (2 * PI)) * 8) % 1 < 0.45 ? 0.1 : I;
    },
    box: (R) => ({ r: R + 13, h: 6 }),
  },
  {
    id: 'starlifter',
    nameKo: '항성 준설선',
    nameEn: 'Star Lifter',
    kind: 'mega',
    slot: 'polar',
    tiers: [4, 5],
    weight: 4,
    reach: (R) => R + 6,
    target: () => I,
    materials: m('stellar_plasma', 45, 'tech_core', 30, 'silicon_carbide', 25),
    score: (x, y, z, R, c) => {
      const r = hypot(x, z), h = abs(y), top = min(c - 2, R + 22);
      if (hypot(r - R - 4, y) <= 1.6) return 0;
      if (h > R - 1 && h < top && r <= 1.7) return 0.2;
      // magnetic nozzle rings along the column and a broad collector deck
      if (h > R + 2 && h < top - 3 && abs((h % 6) - 3) <= 0.5 && abs(r - 3.5) <= 0.6) return 0.1;
      return abs(h - top) <= 1 && r <= 6.2 ? 0.1 : I;
    },
    box: (R, c) => ({ r: R + 6, h: min(c, R + 24) }),
  },
  {
    id: 'shkadov_mirror',
    nameKo: '시카도프 거울 추진기',
    nameEn: 'Shkadov Thruster',
    kind: 'mega',
    slot: 'polar',
    tiers: [4, 5],
    weight: 3,
    reach: () => 0,
    target: () => I,
    materials: m('silicon_carbide', 70, 'tech_core', 20, 'dyson_panel', 10),
    score: (x, y, z, R) => {
      const d = hypot(x, y, z), a = Math.acos(y / d);
      return abs(d - R - 9) <= 0.62 && a <= 0.74 ? a : I;
    },
    box: (R) => ({ r: (R + 10) * 0.72, h: R + 10 }),
  },
  {
    id: 'oneill_pair',
    nameKo: '오닐 실린더 한 쌍',
    nameEn: "O'Neill Cylinder Pair",
    kind: 'mega',
    slot: 'orbit',
    tiers: [4, 5],
    weight: 5,
    reach: () => 13.5,
    target: () => I,
    materials: m('city_block', 45, 'silicon_carbide', 30, 'quartz', 15, 'biosphere', 10),
    score: (x, y, z) => {
      const ax = abs(abs(x) - 5), r = hypot(ax, y), h = abs(z);
      if (h <= 10 && abs(r - 2.9) <= 0.6) return 0;
      if (h > 8.5 && h <= 10 && r <= 2.9) return 0.1;
      if (h <= 11.5 && h > 9.5 && r <= 1.2) return 0.1;
      return abs(x) <= 2.4 && abs(y) <= 0.5 && abs(h - 6) <= 0.5 ? 0 : I;
    },
    box: () => ({ r: 13.5, h: 4 }),
  },
  {
    id: 'stanford_torus',
    nameKo: '스탠퍼드 토러스',
    nameEn: 'Stanford Torus',
    kind: 'mega',
    slot: 'orbit',
    tiers: [4, 5],
    weight: 4,
    reach: () => 9.6,
    target: () => I,
    materials: m('city_block', 50, 'silicon_carbide', 35, 'tech_core', 15),
    score: (x, y, z) => {
      const r = hypot(x, z), t = hypot(r - 7.5, y);
      if (t <= 1.9) return t * 0.5;
      if (hypot(r, y * 0.75) <= 2.3) return 0;
      return abs(y) <= 0.5 && r < 6 && min(abs(x), abs(z)) <= 0.5 ? 0.1 : I;
    },
    box: () => ({ r: 10, h: 4 }),
  },
  {
    id: 'bishop_ring',
    nameKo: '비숍 링',
    nameEn: 'Bishop Ring',
    kind: 'mega',
    slot: 'orbit',
    tiers: [5],
    weight: 3,
    reach: () => 9.2,
    target: () => I,
    materials: m('silicon_carbide', 45, 'biosphere', 30, 'city_block', 25),
    score: (x, y, z) => {
      const r = hypot(x, z), h = abs(y);
      if (abs(r - 8) <= 0.62 && h <= 4.5) return 0;
      return h > 3.5 && h <= 4.5 && r >= 6.6 && r < 8 ? 0.1 : I;
    },
    box: () => ({ r: 10, h: 6 }),
  },
  {
    id: 'monolith_array',
    nameKo: '1:4:9 석판 민원 창구',
    nameEn: 'Monolith Array',
    kind: 'mega',
    slot: 'orbit',
    tiers: [4, 5],
    weight: 2,
    reach: () => 12.1,
    target: () => I,
    materials: m('ancient_monolith', 100),
    score: (x, y, z) => {
      const slab = [-6, 0, 6].some((at) => x === at || x === at + 1);
      return slab && z >= -4 && z < 4 && abs(y) <= 9 ? abs(y) * 0.01 : I;
    },
    box: () => ({ r: 9, h: 10 }),
  },
  {
    id: 'toll_gate',
    nameKo: '초공간 요금소',
    nameEn: 'Hyperspace Toll Gate',
    kind: 'mega',
    slot: 'orbit',
    tiers: [4, 5],
    weight: 4,
    reach: () => 11.5,
    target: () => I,
    materials: m('tech_core', 35, 'city_block', 40, 'silicon_carbide', 25),
    score: (x, y, z) => {
      const o = max(abs(x), abs(y));
      if (abs(z) <= 1.1 && o >= 5.6 && o <= 8.4 && (abs(z) < 0.5 || o > 6.6)) return 0;
      // booths on the approach deck
      return abs(z) <= 4.1 && y >= -6.5 && y <= -4.5 && abs(x) % 3 < 1.1 && abs(x) <= 5 ? 0.3 : I;
    },
    box: () => ({ r: 9.2, h: 9 }),
  },
  {
    id: 'orbital_ring',
    nameKo: '행성 궤도 고리와 궤도 승강기',
    nameEn: 'Orbital Ring',
    kind: 'mega',
    slot: 'planet',
    tiers: [4, 5],
    weight: 4,
    reach: (R) => R + 6,
    target: () => I,
    materials: m('tech_core', 35, 'silicon_carbide', 40, 'city_block', 25),
    score: (x, y, z, R) => {
      const r = hypot(x, z), h = abs(y), axis = min(abs(x), abs(z));
      if (max(abs(r - R - 4), h) <= 0.95) return 0;
      if (axis <= 1.6 && h <= 1.6 && abs(r - R - 4) <= 1.6) return 0;
      return h <= 0.5 && axis <= 0.5 && r > R - 0.5 && r < R + 4 ? 0 : I;
    },
    box: (R) => ({ r: R + 6, h: 2.5 }),
  },
  {
    id: 'trojan_camps',
    nameKo: '트로이 소행성군',
    nameEn: 'Trojan Swarms',
    kind: 'natural',
    slot: 'trojan',
    tiers: [4, 5],
    weight: 5,
    reach: () => 8.5,
    target: () => 340,
    materials: m('carbonaceous_chondrite', 45, 'olivine', 30, 'iron_nickel', 25),
    score: (x, y, z) => {
      const d = hypot(x * 1.1, y * 1.5, z * 0.85);
      return d <= 8 ? d * 0.25 + 2.4 * abs(sin(x * 0.9 + 1) * sin(z * 0.8) + sin(y * 1.1 + 2) * 0.6) : I;
    },
    box: () => ({ r: 8, h: 6 }),
  },
  {
    id: 'lagrange_depot',
    nameKo: '라그랑주 자재 야적장',
    nameEn: 'Lagrange Depots',
    kind: 'mega',
    slot: 'trojan',
    tiers: [5],
    weight: 3,
    reach: () => 8.7,
    target: () => I,
    materials: m('iron_nickel', 40, 'city_block', 35, 'tech_core', 25),
    score: (x, y, z) => {
      const g = (v: number) => abs(v - 5 * round(v / 5)) <= 0.5, o = max(abs(x), abs(y), abs(z));
      if (o > 5.2) return I;
      if (Number(g(x)) + Number(g(y)) + Number(g(z)) >= 2) return 0;
      // stacked containers in alternating bays
      return abs(abs(x) - 2.5) <= 1 && abs(abs(z) - 2.5) <= 1 && y < 0 && abs(y + 2.5) <= 1 ? 0.1 : I;
    },
    box: () => ({ r: 7.2, h: 5.2 }),
  },
  {
    id: 'planetary_disk',
    nameKo: '원시행성계 원반',
    nameEn: 'Protoplanetary Disk',
    kind: 'natural',
    slot: 'outer',
    tiers: [4],
    weight: 4,
    reach: () => 0,
    target: () => 3200,
    materials: m('regolith', 40, 'carbonaceous_chondrite', 25, 'olivine', 20, 'ice_crystal', 15),
    score: (x, y, z, R, c, latticeKey) => {
      const r = hypot(x, z), u = (r - R - 9) / (c - 1 - R - 9);
      if (u < 0 || u > 1 || abs(y) > 0.75) return I;
      for (const g of [0.28, 0.56, 0.8]) if (abs(u - g) < 0.04) return I;
      // Hash the integer cell, before tilt/yaw rounding can affect the grain.
      const grain = hashInt(latticeKey) / 4294967296;
      return abs(y) * 0.2 + 0.55 * abs(sin(r * 0.62 + 0.35 * sin(3 * Math.atan2(z, x)))) + 0.6 * grain + u * 0.1;
    },
    box: (_R, c) => ({ r: c, h: 1.2 }),
  },
  {
    id: 'kuiper_ring',
    nameKo: '카이퍼대',
    nameEn: 'Kuiper Belt',
    kind: 'natural',
    slot: 'outer',
    tiers: [4, 5],
    weight: 5,
    reach: () => 0,
    target: () => 1700,
    materials: m('ice_crystal', 60, 'carbonaceous_chondrite', 25, 'regolith', 15),
    score: (x, y, z, _R, c) => {
      const r = hypot(x, z);
      return r < c - 9 || r > c - 0.5 || abs(y) > 2.6 ? I
        : abs(y) * 0.12 + abs(r - c + 4.5) * 0.05 + abs(sin(x * 0.71 + y) * sin(z * 0.83 + 2 * y));
    },
    box: (_R, c) => ({ r: c, h: 3 }),
  },
  {
    id: 'debris_disk',
    nameKo: '조석 파편 원반',
    nameEn: 'Tidal Debris Disk',
    kind: 'natural',
    slot: 'stellar',
    tiers: [],
    weight: 0,
    reach: (R) => R + 14,
    target: () => 1900,
    materials: m('iron_nickel', 30, 'olivine', 40, 'carbonaceous_chondrite', 30),
    score: (x, y, z, R) => {
      const r = hypot(x, z);
      return r < R + 2.5 || r > R + 13.7 || abs(y) > 1.3 ? I
        : abs(y) * 0.5 + 0.5 * abs(sin(3 * atan2(z, x) + r * 0.5)) + 0.35 * abs(sin(r * 1.3));
    },
    box: (R) => ({ r: R + 14, h: 1.6 }),
  },
  {
    id: 'accretion_disk',
    nameKo: '강착 원반',
    nameEn: 'Accretion Disk',
    kind: 'natural',
    slot: 'stellar',
    tiers: [],
    weight: 0,
    reach: (R) => R + 14,
    target: () => 2000,
    materials: m('stellar_plasma', 70, 'fusion_core_plasma', 30),
    score: (x, y, z, R) => {
      const r = hypot(x, z), flare = 0.6 + (r - R) * 0.14;
      return r < R + 2 || r > R + 13.7 || abs(y) > flare ? I
        : abs(y) * 0.5 + (r - R) * 0.03 + 0.4 * abs(sin(2 * atan2(z, x) - r * 0.45));
    },
    box: (R) => ({ r: R + 14, h: 3 }),
  },
  {
    id: 'relativistic_jets',
    nameKo: '상대론적 제트',
    nameEn: 'Relativistic Jets',
    kind: 'natural',
    slot: 'polar',
    tiers: [],
    weight: 0,
    reach: () => 0,
    target: () => 1300,
    materials: m('stellar_plasma', 60, 'fusion_core_plasma', 40),
    score: (x, y, z, R, c) => {
      const r = hypot(x, z), h = abs(y), w = 1.1 + (h - R) * 0.05;
      return h < R || h > c - 4 || r > w + 0.35 ? I : r / w + h * 0.01;
    },
    box: (_R, c) => ({ r: 6, h: c }),
  },
  {
    id: 'mass_transfer',
    nameKo: '질량 이전류',
    nameEn: 'Roche Mass-Transfer Stream',
    kind: 'natural',
    slot: 'stellar',
    tiers: [],
    weight: 0,
    reach: (R) => R + 8.5, // accretion disk, with the stream reserved separately
    target: (R) => round(2 * PI * (R + 2.2) * 0.55 * 3),
    materials: m('stellar_plasma', 100),
    score: (x, y, z, R) => {
      const r = hypot(x, z),
        a = wrap(atan2(z, x)) / PI,
        w = (a + 1) / 2,
        s = hypot(r - (R + 1.3 + 3.2 * w), y);
      return s <= 1.15 ? s + (1 - w) * 0.5 : I;
    },
    box: (R) => ({ r: R + 8, h: 3 }),
  },
  {
    id: 'comet_visitor',
    nameKo: '무단 진입 혜성',
    nameEn: 'Interloper Comet',
    kind: 'natural',
    slot: 'orbit',
    tiers: [4, 5],
    weight: 4,
    reach: () => 14.5,
    target: () => I,
    materials: m('ice_crystal', 70, 'carbonaceous_chondrite', 30),
    score: (x, y, z) => {
      const d = hypot(x + 9, y, z);
      if (d <= 3.9) return 0;
      const u = x + 9;
      // twin tails: a straight ion lane and a curved dust lane
      return u > 2 && u < 23 && min(hypot(y, z), hypot(y, z - u * u * 0.012)) <= 2.3 - u * 0.075 ? 0.3 : I;
    },
    box: () => ({ r: 15, h: 5 }),
  },
];
export const FEATURE_BY_ID = Object.fromEntries(SYSTEM_FEATURES.map((f) => [f.id, f])) as Record<
  SystemFeatureId,
  FeatureDef
>;

export function bodyReach(p: SubBodyDef) {
  return max(
    p.radiusVoxels * (p.rings?.outerRadiusFrac ?? 1),
    p.radiusVoxels + max(p.cities?.maxHeightVoxels ?? 0, p.atmosphere?.thicknessVoxels ?? 0),
  );
}

/** pure (template, seed) -> concrete system. Never touches the generator's own rng stream. */
export function rollSystem(t: CelestialBodyTemplate, seed: number) {
  const s = t.structure;
  if (s.kind !== 'star_system') throw new Error('Expected a star system');
  const rng = mulberry32(hashInt((seed ^ 0x5e57e4) >>> 0));
  const c = (t.gridSize - 1) / 2,
    Rs = s.star.radiusVoxels;
  // Companion stars and inhabited worlds are never evicted by a star-hugging structure.
  const room = min(
    c - 30,
    ...s.planets.filter((p) => p.role === 'star' || p.inhabited).map((p) => p.orbitRadiusVoxels - bodyReach(p) - 4),
  );
  const picks: FeatureDef[] = (s.fixedFeatures ?? []).map((id: SystemFeatureId) => FEATURE_BY_ID[id]);
  // Polar collectors share space with the inner hoops and plasma disk.
  const central = (f: FeatureDef) => f.slot === 'stellar' || f.slot === 'polar';
  const roll = (kind: string, n: number) => {
    while (n-- > 0) {
      const used = new Set(picks.map(p => p.id));
      const centralTaken = picks.some(central);
      const pool = SYSTEM_FEATURES.filter(
        (f) =>
          f.kind === kind &&
          f.tiers.includes(t.tier as 4 | 5) &&
          !(s.bannedFeatures ?? []).includes(f.id) &&
          !used.has(f.id) &&
          !(central(f) && (centralTaken || f.reach(Rs) > room)) &&
          !(f.slot === 'polar' && Rs + 24 > c) &&
          !(f.slot === 'trojan' && picks.some((p) => p.slot === 'trojan')),
      );
      if (!pool.length) return;
      let x = rng() * pool.reduce((a, f) => a + f.weight, 0);
      picks.push(pool.find((f) => (x -= f.weight) <= 0) ?? pool[pool.length - 1]);
    }
  };
  const count = (p: readonly number[]) => {
    let x = rng();
    for (let i = 0; i < p.length; i++) if ((x -= p[i]) < 0) return i;
    return p.length - 1;
  };
  roll('mega', count(s.megaCount));
  roll('natural', count(s.naturalCount));
  // Reserve all three collector hoops, including the outer panel thickness.
  const inner = max(
    s.fixedFeatures?.includes('dyson_swarm') ? DYSON_OUTER_RADIUS + 1.5 : 0,
    t.id === 'pulsar_system' ? 30 : Rs + 1, // outer dipole field line
    ...picks.filter(central).map((p) => p.reach(Rs)),
  );
  const eligible = s.planets.filter(
    (p) => p.inhabited || p.role === 'star' || p.orbitRadiusVoxels - bodyReach(p) >= inner + 4,
  );
  const planets = eligible.filter((p) => p.inhabited || p.role === 'star' || rng() < p.spawnChance);
  if (!planets.some((p) => p.role === 'planet')) planets.push(eligible.filter((p) => p.role === 'planet').at(-1)!);
  const outer = picks.find((p) => p.slot === 'outer');
  // angles: even spacing + jitter, then every orbit feature takes the middle of the widest gap
  const n = planets.length,
    phase = rng() * 2 * PI,
    order = shuffle(
      planets.map((_, i: number) => i),
      rng,
    );
  const ang: number[] = [];
  const step = 2 * PI / n;
  const jitter = min(step * 0.35, max(0, step - s.minAngularSeparationDeg * PI / 180));
  order.forEach((pi, k) => (ang[pi] = phase + step * k + (rng() - 0.5) * jitter));
  const features: PlacedFeature[] = [];
  const blobs = planets.map((p, i: number) => ({
    x: p.orbitRadiusVoxels * cos(ang[i]),
    z: p.orbitRadiusVoxels * sin(ang[i]),
    r: bodyReach(p),
  }));
  if (s.fixedFeatures?.includes('mass_transfer')) {
    // Protect the bend of the Roche stream between the disk and the inner companion.
    const companion = blobs[0];
    blobs.push({ x: companion.x * 0.6, z: companion.z * 0.6, r: 14 });
  }
  const rank: Record<Slot, number> = { stellar: 0, polar: 1, planet: 2, trojan: 3, orbit: 4, outer: 5 };
  picks.sort((a, b) => rank[a.slot] - rank[b.slot]);
  const add = (f: FeatureDef, x: number, y: number, z: number, yaw: number, host: number, R: number) =>
    features.push({ id: f.id, x, y, z, yaw, host, targetVoxels: f.target(R), reach: f.reach(R) });
  for (const f of picks) {
    const e = f.reach(Rs),
      clear = (d: number, at: number) =>
        min(d - e - inner, c - 0.5 - e - d, ...blobs.map((q) => hypot(q.x - d * cos(at), q.z - d * sin(at)) - q.r - e));
    if (f.slot === 'orbit') {
      let best = -I,
        bd = 0,
        ba = 0;
      for (let k = 0; k < 36; k++)
        for (let d = inner + e; d <= c - 0.5 - e + 0.01; d += 2) {
          const at = phase + (k * PI) / 18,
            v = min(clear(d, at), 10) + rng() * 0.01;
          if (v > best) {
            best = v;
            bd = d;
            ba = at;
          }
        }
      if (best < 5) continue;
      blobs.push({ x: bd * cos(ba), z: bd * sin(ba), r: e });
      add(f, bd * cos(ba), 0, bd * sin(ba), ba, -1, Rs);
    } else if (f.slot === 'trojan') {
      let best = -I,
        bi = -1,
        bd = 0;
      planets.forEach((p, i: number) => {
        const d = min(c - 0.5 - e, p.orbitRadiusVoxels),
          v = min(clear(d, ang[i] - PI / 3), clear(d, ang[i] + PI / 3));
        if (v > best) {
          best = v;
          bi = i;
          bd = d;
        }
      });
      if (best < 5) continue;
      for (const g of [-1, 1]) {
        const at = ang[bi] + (g * PI) / 3;
        blobs.push({ x: bd * cos(at), z: bd * sin(at), r: e });
        add(f, bd * cos(at), 0, bd * sin(at), at, bi, Rs);
      }
    } else if (f.slot === 'planet') {
      const fit = planets
        .map((p, i: number) => ({ p, i }))
        .filter((q) => q.p.role === 'planet' && !q.p.rings && q.p.orbitRadiusVoxels + f.reach(q.p.radiusVoxels) <= c)
        .sort((a, b) => b.p.radiusVoxels - a.p.radiusVoxels)[0];
      if (fit) {
        blobs[fit.i].r = f.reach(fit.p.radiusVoxels);
        add(
          f,
          fit.p.orbitRadiusVoxels * cos(ang[fit.i]),
          0,
          fit.p.orbitRadiusVoxels * sin(ang[fit.i]),
          0,
          fit.i,
          fit.p.radiusVoxels,
        );
      }
    } else add(f, 0, 0, 0, rng() * 2 * PI, -1, Rs);
  }
  // Keep an engineered landmark on inhabited systems even if a crowded orbit rejected a roll.
  if (t.tier === 5 && !features.some((f) => FEATURE_BY_ID[f.id].kind === 'mega' && !s.fixedFeatures?.includes(f.id))) {
    const f = FEATURE_BY_ID.monolith_array;
    for (let k = 0; k < 36; k++) {
      const a = phase + (k * PI) / 18,
        d = s.belt.innerRadiusVoxels - f.reach(Rs) - 5,
        x = d * cos(a),
        z = d * sin(a);
      if (blobs.every((q) => hypot(x - q.x, z - q.z) >= q.r + f.reach(Rs) + 5)) {
        add(f, x, 0, z, a, -1, Rs);
        break;
      }
    }
  }
  return {
    planets: planets.map((p, i: number) => ({ ...p, spawnChance: 1, angle: ang[i] })),
    features,
    belt: outer ? { ...s.belt, targetVoxels: 0 } : s.belt,
  };
}

/** Architectural paint follows local geometry, independent of the resource draw. */
export function featurePaint(id: SystemFeatureId, x: number, y: number, z: number, R: number) {
  const r = hypot(x, z),
    h = abs(y),
    a = atan2(z, x);
  const lamp = packPaint(0x70f6ff, 0, 14),
    gold = packPaint(0xf6bb54, 0, 8);
  const steel = packPaint(0x8296ac, 0, 3),
    edge = packPaint(0xc5dbea, 0, 5);
  switch (id) {
    case 'dyson_swarm':
    case 'dyson_shell':
      return abs(sin(6 * a)) < 0.12 ? lamp : h % 5 < 1 ? packPaint(0x345596, 0, 4) : gold;
    case 'ringworld':
      return r < R + 6
        ? packPaint(0x394675, 0, 2)
        : h > 4.4
          ? gold
          : abs(sin(12 * a)) < 0.12
            ? lamp
            : sin(5 * a + h * 0.5) > 0.35
              ? packPaint(0x3c8fd0, 0, 4)
              : packPaint(sin(9 * a) > 0 ? 0x55b06a : 0x8fae5c, 0, 3);
    case 'starlifter':
      return h > 2 ? r > 2 ? gold : packPaint(r < 1 ? 0xfff4b2 : 0xf88942, 0, 14) : abs(sin(5 * a)) < 0.25 ? lamp : gold;
    case 'shkadov_mirror':
      return h < (R + 9) * 0.8 ? gold : abs(sin(4 * a)) < 0.16 ? lamp : edge;
    case 'oneill_pair':
      return abs(z) > 9 ? steel : abs(z) % 5 === 0 ? gold : y === 0 || abs(x) === 5 ? lamp : abs(y) < 2 ? edge : packPaint(0x5fa878, 0, 3);
    case 'stanford_torus':
      return r <= 2.4 ? packPaint(0xffab42, 0, 12) : r < 5.6 ? gold : r < 6.6 || abs(sin(8 * a)) < 0.16 ? lamp : h > 1 ? edge : steel;
    case 'bishop_ring':
      return h >= 4 ? gold : abs(sin(6 * a)) < 0.12 ? lamp : h === 3 ? steel : sin(4 * a + y) > 0.3 ? packPaint(0x3c8fd0, 0, 3) : packPaint(0x55b06a, 0, 2);
    case 'monolith_array':
      return h === 9 || z === 3 ? packPaint(0x394359, 0, 2) : packPaint(0x111422);
    case 'toll_gate':
      return abs(x) >= 7 && abs(y) >= 7 ? packPaint(0xff5376, 0, 14) : max(abs(x), abs(y)) === 6 ? lamp : abs(z) > 1 ? gold : steel;
    case 'orbital_ring':
      return r < R + 2.4 ? gold : abs(sin(4 * a)) < 0.28 ? lamp : edge;
    case 'lagrange_depot':
      return h === 5 && abs(x) === 5 && abs(z) === 5 ? lamp
        : h % 5 && abs(x) % 5 && abs(z) % 5 ? packPaint([0xe07a4c, 0x4c8fc0, 0xd8b04c, 0x6aa66a][(x > 0 ? 1 : 0) + (z > 0 ? 2 : 0)], 0, 2)
        : h === 0 ? gold : steel;
    case 'trojan_camps':
      return packPaint(mixRgb(0x554643, 0xb6a393, abs(sin(3 * x + y))), 2);
    case 'comet_visitor':
      return x < -5 ? packPaint(0xc5ecff, 0, 7) : packPaint(z > 2 ? 0xffe2b0 : 0x66baff, min(6, (x + 8) / 3), 8);
    case 'planetary_disk':
      return packPaint(mixRgb(0xb06848, 0xffdc99, abs(sin(r))), 3, 4);
    case 'kuiper_ring':
      return packPaint(mixRgb(0x718cb4, 0xd4faff, abs(sin(r * 3))), 4, 2);
    case 'debris_disk':
      return packPaint(mixRgb(0xb47b63, 0xffd6b2, abs(sin(r * 2 + a))), 2, 5);
    case 'accretion_disk':
      return packPaint(mixRgb(0xfff8c6, 0xff5828, (r - R - 2) / 11), 1, 14 - min(7, (r - R) * 0.5));
    case 'relativistic_jets':
      return packPaint(mixRgb(0xffffff, 0x509cff, r / 4), 1, 14);
    case 'mass_transfer':
      return packPaint(0xffb254, 0, 13);
  }
}
