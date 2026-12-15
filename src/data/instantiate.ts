import { between, hashInt, integer, mulberry32, shuffle } from '../core/rng.ts';
import type { Vec3 } from '../core/rng.ts';
import { fbm, noise3 } from '../core/noise.ts';
import { MATERIAL_BY_ID } from './materials.ts';
import type { MaterialId } from './materials.ts';
import type { CelestialBodyTemplate, MaterialWeight, StarSystemStructure } from './celestialBodies.ts';
import { FEATURE_BY_ID, bodyReach, featurePaint, rollSystem } from './systemFeatures.ts';
import { buildBlueprint, mixRgb, packPaint } from './cosmicShapes.ts';

export interface SystemZone {
  id: string;
  nameKo: string;
  kind: 'star' | 'planet' | 'mega' | 'natural' | 'belt';
  /** what the camera frames */
  center: Vec3;
  radius: number;
  /** what surface walkers call down */
  gravity: Vec3;
}
export interface SystemPlan {
  /** key = dense lattice key on a size^3 grid, not a storage index */
  cells: Map<number, { material: MaterialId; paint: number; zone: number }>;
  zones: SystemZone[];
  counts: Map<MaterialId, number>;
  tilt: number;
  bodies: { center: Vec3; radius: number; clear: number; id: string; role: 'star' | 'planet' }[];
  cities: Vec3[];
  rings: boolean;
}
type CompiledPlan = Readonly<Omit<SystemPlan, 'cells' | 'counts'> & {
  cells: ReadonlyMap<number, Readonly<{ material: MaterialId; paint: number; zone: number }>>;
  counts: ReadonlyMap<MaterialId, number>;
}>;
const plans = new WeakMap<StarSystemStructure, CompiledPlan>();
export function systemPlan(s: StarSystemStructure) {
  const plan = plans.get(s);
  if (!plan) throw new Error('Instantiate the star system before reading its layout');
  return plan;
}

// Compile one sparse lattice for the offer, estimate and site. Overlaps, partial
// shells and replaced city foundations are counted only after the final pass.
function compile(s: StarSystemStructure, size: number, seed: number, templateId: string): SystemPlan {
  const rng = mulberry32(hashInt(seed ^ 0x41ef)),
    c = (size - 1) / 2;
  const tilt = (between(rng, s.planeTiltDeg) * Math.PI) / 180,
    sn = Math.sin(tilt),
    cs = Math.cos(tilt);
  const plan: SystemPlan = {
    cells: new Map(),
    zones: [],
    counts: new Map(),
    tilt,
    bodies: [],
    cities: [],
    rings: false,
  };
  const { cells, bodies } = plan;
  const centerAt = (x: number, z: number) => ({ x: Math.round(x), y: Math.round(-sn * z), z: Math.round(cs * z) });
  const index = (x: number, y: number, z: number) => x + c + size * (y + c + size * (z + c));
  let zone = -1;
  const open = (z: SystemZone) => { zone = plan.zones.push(z) - 1; };
  const put = (i: number, material: MaterialId, paint = 0) => cells.set(i, { material, paint, zone });
  function fill(indices: number[], mix: readonly MaterialWeight[], paint: (i: number) => number) {
    shuffle(indices, rng);
    const sum = mix.reduce((a, m) => a + m.weight, 0);
    let at = 0,
      end = 0;
    for (const m of mix) {
      end += (indices.length * m.weight) / sum;
      while (at < Math.round(end)) {
        const i = indices[at++];
        put(i, m.material, paint(i));
      }
    }
  }
  // Scattered material must clear the entire landmark, including rings and city towers.
  const exclusions: { center: Vec3; clear: number }[] = [];
  const reserved = (x: number, y: number, z: number) => exclusions.some(
    (b) => (x - b.center.x) ** 2 + (y - b.center.y) ** 2 + (z - b.center.z) ** 2 < (b.clear + 4) ** 2,
  );
  function ring(
    center: Vec3,
    lo: number,
    hi: number,
    thickness: number,
    angle: number,
    n: number,
    mix: readonly MaterialWeight[],
    isBelt: boolean,
  ) {
    const candidates: number[] = [],
      colors = new Map<number, number>();
    const sin = Math.sin(angle),
      cos = Math.cos(angle),
      bound = Math.ceil(hi + thickness / 2);
    for (let z = -bound; z <= bound; z++)
      for (let x = -bound; x <= bound; x++) {
        const mid = (-z * sin) / cos,
          half = thickness / (2 * cos);
        for (let y = Math.ceil(mid - half); y <= mid + half; y++) {
          const X = center.x + x,
            Y = center.y + y,
            Z = center.z + z;
          if (Math.max(Math.abs(X), Math.abs(Y), Math.abs(Z)) > c) continue;
          const d = Math.sqrt(x * x + (z * cos - y * sin) ** 2),
            i = index(X, Y, Z);
          if (d < lo || d > hi || cells.has(i)) continue;
          if (isBelt && reserved(X, Y, Z)) continue;
          candidates.push(i);
          colors.set(
            i,
            isBelt
              ? packPaint(mixRgb(0x605567, 0xc3af9b, rng()), Math.floor(rng() * 7))
              : packPaint(mixRgb(0xffedc4, 0xb69175, (d - lo) / (hi - lo)), 1, 8),
          );
        }
      }
    const selected = shuffle(candidates, rng).slice(0, n);
    fill(selected, mix, (i) => colors.get(i)!);
  }

  for (const b of [s.star, ...s.planets]) {
    const a = b.angle ?? 0,
      R = b.radiusVoxels;
    const center = centerAt(b.orbitRadiusVoxels * Math.cos(a), b.orbitRadiusVoxels * Math.sin(a));
    const clear = bodyReach(b);
    bodies.push({ id: b.id, role: b.role, center, radius: R, clear });
    exclusions.push({ center, clear });
    open({ id: b.id, nameKo: b.nameKo === b.id ? '행성 ' + b.id : b.nameKo, kind: b.role, center, radius: clear, gravity: center });
    // Feature size follows the body, so an r=8 world has a handful of continents instead of static.
    const salt = integer(rng, [0, 1000000]),
      wave = 1.35 / R,
      bound = Math.ceil(R + (b.atmosphere?.thicknessVoxels ?? 0));
    const terrain: (Vec3 & { d: number; i: number })[] = [],
      clouds: number[] = [];
    let edge = 0;
    for (let z = -bound; z <= bound; z++)
      for (let y = -bound; y <= bound; y++)
        for (let x = -bound; x <= bound; x++) {
          const d = Math.sqrt(x * x + y * y + z * z),
            i = index(center.x + x, center.y + y, center.z + z);
          if (d < R) {
            terrain.push({ x, y, z, d, i });
            edge = Math.max(edge, d);
          } else if (b.atmosphere && d <= R + b.atmosphere.thicknessVoxels) clouds.push(i);
        }
    for (const l of b.layers) {
      const group = terrain.filter((p) => {
        const u = Math.min(0.999999, p.d / edge);
        return u >= l.rMin && u < l.rMax;
      });
      if (l.materials.length > 1 && l.patchiness > 0) {
        const field = group.map((p) => ({
          i: p.i,
          h: l.patchiness * 1.6 * fbm(salt + 77, p.x * wave, p.y * wave, p.z * wave, 2) + (1 - l.patchiness) * (rng() - 0.5),
        })).sort((p, q) => p.h - q.h || p.i - q.i);
        const sum = l.materials.reduce((n, m) => n + m.weight, 0);
        let at = 0, end = 0;
        for (const m of l.materials) {
          end += (field.length * m.weight) / sum;
          while (at < Math.round(end)) put(field[at++].i, m.material);
        }
      } else fill(group.map((p) => p.i), l.materials, () => 0);
    }
    if (b.ocean) {
      const sea = b.ocean;
      const shore = terrain
        .filter((p) => p.d >= edge - sea.depthVoxels)
        .map((p) => ({ i: p.i, h: fbm(salt, p.x * wave, p.y * wave, p.z * wave, 2) }))
        .sort((a, b) => a.h - b.h || a.i - b.i);
      for (const p of shore.slice(0, Math.round(shore.length * sea.coverage))) put(p.i, sea.material);
    }
    for (const { x, y, z, i } of terrain) {
      const cell = cells.get(i)!;
      if (b.photosphere) {
        const [hot, mid, spot] = b.photosphere;
        const g = fbm(salt, x * 0.34, y * 0.34, z * 0.34),
          dark = noise3(salt + 9, x * 0.21, y * 0.21, z * 0.21) > 0.6;
        cell.paint = packPaint(dark ? spot : mixRgb(mid, hot, 0.5 + 1.6 * g), 0, dark ? 10 : 15);
      } else if (b.bands && cell.material === 'hydrogen_helium') {
        const { tintHexes, bandCount, turbulence } = b.bands;
        const stripe = Math.floor(((y / R + 1) * bandCount) / 2 + turbulence * noise3(salt, x * 0.22, y * 0.5, z * 0.22));
        const base = parseInt(tintHexes[(stripe + tintHexes.length) % tintHexes.length].slice(1), 16);
        cell.paint = packPaint(mixRgb(base, 0xfff0d8, rng() * 0.28), 0, 8);
      } else if (cell.material === 'water') cell.paint = packPaint(mixRgb(0x14508c, 0x3c9cdc, 0.5 + 0.9 * fbm(salt + 5, x * 0.3, y * 0.3, z * 0.3) + 0.15 * rng()), 0, 1);
      else if (cell.material === 'magma') cell.paint = packPaint(mixRgb(0xff5a1c, 0xffd060, rng()), 0, 13);
    }
    if (b.cities && b.inhabited) {
      const city = b.cities;
      const lots = shuffle(
        terrain.filter((p) => p.d > R - 1 && MATERIAL_BY_ID[cells.get(p.i)!.material].state === 'solid'),
        rng,
      );
      for (let k = integer(rng, city.clusters); k > 0 && lots.length; k--) {
        // Farthest-point sites: towns ring the planet instead of piling onto one face.
        const here = plan.cities.filter((q) => Math.hypot(q.x - center.x, q.y - center.y, q.z - center.z) <= R + 1);
        let at = lots.length - 1, best = -1;
        if (here.length) lots.forEach((p, i) => {
          const d = Math.min(...here.map((q) => Math.hypot(p.x + center.x - q.x, p.y + center.y - q.y, p.z + center.z - q.z)));
          if (d > best) { best = d; at = i; }
        });
        const home = lots.splice(at, 1)[0];
        plan.cities.push({ x: center.x + home.x, y: center.y + home.y, z: center.z + home.z });
        lots.sort(
          (a, b) =>
            (b.x - home.x) ** 2 +
            (b.y - home.y) ** 2 +
            (b.z - home.z) ** 2 -
            ((a.x - home.x) ** 2 + (a.y - home.y) ** 2 + (a.z - home.z) ** 2),
        );
        const cluster = [home, ...lots.splice(-integer(rng, city.towersPerCluster) + 1)];
        cluster.forEach((p, k) => {
          const d = Math.max(Math.abs(p.x), Math.abs(p.y), Math.abs(p.z));
          const dy = Math.abs(p.y) === d ? Math.sign(p.y) : 0;
          const dx = !dy && Math.abs(p.x) === d ? Math.sign(p.x) : 0;
          const dz = dx || dy ? 0 : Math.sign(p.z);
          put(p.i, k < city.coresPerCluster ? city.coreMaterial : city.blockMaterial, packPaint(0x91d6d2, 0, 6));
          const height = integer(rng, [1, city.maxHeightVoxels]);
          for (let h = 1; h <= height; h++) {
            const x = center.x + p.x + dx * h, y = center.y + p.y + dy * h, z = center.z + p.z + dz * h;
            if (Math.max(Math.abs(x), Math.abs(y), Math.abs(z)) > c) break;
            const key = index(x, y, z);
            if (cells.has(key)) break;
            put(
              key,
              city.blockMaterial,
              h === height ? packPaint([0xffca68, 0x8de5db, 0xf59899, 0xbba2ed][k % 4], 0, 3) : packPaint(0xdce6ef, 0, 2),
            );
          }
        });
      }
    }
    if (b.atmosphere)
      for (const i of shuffle(clouds, rng).slice(0, Math.round(clouds.length * b.atmosphere.coverage)))
        if (!cells.has(i)) put(i, b.atmosphere.material, packPaint(0xf4faff, 3, 0));
    if (b.rings) {
      const r = b.rings,
        lo = R * r.innerRadiusFrac,
        hi = R * r.outerRadiusFrac;
      ring(
        center,
        lo,
        hi,
        r.thicknessVoxels,
        tilt + (between(rng, r.tiltDeg) * Math.PI) / 180,
        Math.round(Math.PI * (hi * hi - lo * lo) * r.thicknessVoxels * r.density),
        r.materials,
        false,
      );
      plan.rings = true;
    }
  }

  for (const f of s.features ?? []) {
    const def = FEATURE_BY_ID[f.id],
      compact = def.slot === 'orbit' || def.slot === 'trojan';
    const center = centerAt(f.x, f.z),
      host = bodies[f.host + 1];
    const R = def.slot === 'planet' ? host.radius : s.star.radiusVoxels;
    const hub = compact ? center : def.slot === 'planet' ? host.center : bodies[0].center;
    if (f.reach > 0) exclusions.push({ center: hub, clear: f.reach });
    const twin = def.slot === 'trojan' ? (plan.zones.some((z) => z.id === f.id) ? ' L5' : ' L4') : '';
    open({
      id: f.id, nameKo: def.nameKo + twin, kind: def.kind, center: hub, gravity: hub,
      radius: compact || def.slot === 'planet' ? f.reach
        : def.slot === 'outer' ? c
          : def.slot === 'polar' && f.id !== 'shkadov_mirror' ? R + 24 : Math.max(f.reach, R + 10),
    });
    const shape =
      f.id === 'mass_transfer'
        ? 'binary_bridge'
        : f.id === 'relativistic_jets' && templateId === 'pulsar_system'
          ? 'pulsar_field'
          : f.id === 'dyson_swarm' && s.fixedFeatures?.includes(f.id)
            ? 'dyson_swarm'
            : null;
    if (shape) {
      const [a, b] = bodies;
      const bp = buildBlueprint(shape, size, seed, {
        a: a.center,
        ra: a.radius,
        b: b.center,
        rb: b.radius,
        n: { x: 0, y: cs, z: sn },
      });
      const chosen = Array.from(bp.cells).filter((i, k) => !cells.has(i) && rng() < bp.coverage[k]);
      const colors = new Map(Array.from(bp.cells, (i, k) => [i, bp.paint[k]]));
      fill(chosen, def.materials, (i) => colors.get(i)!);
      f.targetVoxels = chosen.length;
      continue;
    }
    const yaw = compact ? (Math.round(f.yaw / (Math.PI / 2)) * Math.PI) / 2 : f.yaw;
    const u = Math.cos(yaw),
      v = Math.sin(yaw);
    const choices: { i: number; score: number; x: number; y: number; z: number }[] = [];
    const box = def.box(R, c);
    // Compact landmarks turn in quarter steps, so scan their cube. Others are tilted cylinders.
    const side = compact ? Math.ceil(Math.max(box.r, box.h)) : box.r;
    const zMax = compact ? side : Math.ceil(side * cs + box.h * sn), yMax = compact ? side : Math.ceil(box.h * cs + side * sn);
    for (let Z = -zMax; Z <= zMax; Z++)
      for (let Y = -yMax; Y <= yMax; Y++) {
        const y = compact ? Y : Y * cs + Z * sn,
          w = compact ? Z : Z * cs - Y * sn;
        if (!compact && (Math.abs(y) > box.h || Math.abs(w) > side)) continue;
        const xMax = compact ? side : Math.floor(Math.sqrt(side * side - w * w));
        for (let X = -xMax; X <= xMax; X++) {
          const x = compact ? Math.round(X * u + w * v) : X * u + w * v,
            z = compact ? Math.round(w * u - X * v) : w * u - X * v;
          const a = X + center.x,
            b = Y + center.y,
            d = Z + center.z;
          if (Math.max(Math.abs(a), Math.abs(b), Math.abs(d)) > c) continue;
          const i = index(a, b, d);
          const score = def.score(x, y, z, R, c, i);
          if (score === Infinity || cells.has(i) || (def.slot === 'outer' && reserved(a, b, d))) continue;
          choices.push({ i, score, x, y, z });
        }
      }
    choices.sort((a, b) => a.score - b.score || a.i - b.i);
    const chosen = choices.slice(0, f.targetVoxels);
    f.targetVoxels = chosen.length;
    const colors = new Map(chosen.map((p) => [p.i, featurePaint(f.id, p.x, p.y, p.z, R)]));
    fill(
      chosen.map((p) => p.i),
      def.materials,
      (i) => colors.get(i)!,
    );
  }
  const belt = s.belt;
  if (belt.targetVoxels) {
    open({
      id: 'belt', nameKo: belt.nameKo, kind: 'belt', center: bodies[0].center,
      radius: belt.outerRadiusVoxels, gravity: bodies[0].center,
    });
    ring(
      bodies[0].center,
      belt.innerRadiusVoxels,
      belt.outerRadiusVoxels,
      belt.thicknessVoxels,
      tilt,
      belt.targetVoxels,
      belt.materials,
      true,
    );
  }
  for (const { material } of cells.values()) plan.counts.set(material, (plan.counts.get(material) ?? 0) + 1);
  return plan;
}

/** Freeze plain metadata only. The large cell maps stay private to the compiled layout. */
function freezeMetadata(value: unknown) {
  if (!value || typeof value !== 'object' || Object.isFrozen(value)) return;
  for (const child of Object.values(value)) freezeMetadata(child);
  Object.freeze(value);
}

const compiled = new WeakMap<CelestialBodyTemplate, Map<number, CelestialBodyTemplate>>();
const COMPILED_PER_TEMPLATE = 3;

export function instantiateTemplate(t: CelestialBodyTemplate, seed: number): CelestialBodyTemplate {
  if (t.structure.kind !== 'star_system' || t.structure.resolved) return t;
  let bySeed = compiled.get(t);
  if (!bySeed) compiled.set(t, (bySeed = new Map()));
  const hit = bySeed.get(seed);
  if (hit) return { ...hit };
  // Detach nested catalog data before freezing. Callers may override top-level stats per contract.
  const copy = structuredClone({ ...t, structure: { ...t.structure, ...rollSystem(t, seed), resolved: true as const } });
  const { structure } = copy;
  const plan = compile(structure, t.gridSize, seed, t.id);
  freezeMetadata(plan.zones);
  freezeMetadata(plan.bodies);
  freezeMetadata(plan.cities);
  plans.set(structure, Object.freeze(plan));
  let hp = 0,
    price = 0;
  for (const [id, n] of plan.counts) {
    const m = MATERIAL_BY_ID[id];
    hp += n * (m.frozenDurability ?? m.durability);
    price += n * m.basePrice;
  }
  const b = t.budget!;
  const result: CelestialBodyTemplate = {
    ...copy,
    structure,
    hpScale: (t.hpScale * b.durability) / hp,
    valueScale: (t.valueScale * b.price) / price,
    resourceScale: b.voxels / plan.cells.size,
  };
  freezeMetadata(result);
  if (bySeed.size >= COMPILED_PER_TEMPLATE) bySeed.delete(bySeed.keys().next().value!);
  bySeed.set(seed, result);
  return { ...result };
}
