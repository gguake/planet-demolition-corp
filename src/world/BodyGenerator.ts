import { between, integer, mulberry32, shuffle } from '../core/rng.ts';
import type { Rng, Vec3 } from '../core/rng.ts';
import { ALIEN_TRAIT_BY_ID, instantiateTemplate, systemPlan, buildBlueprint, sampleBlueprint, estimateBody, generateAlienSpecies, getMaterial, getVoxelMaxHp } from '../data/index.ts';
import type {
  AlienSpecies,
  CelestialBodyTemplate,
  CityDef,
  LayerDef,
  MaterialId,
  MaterialWeight,
  RingDef,
  SingleBodyStructure,
  SystemZone,
} from '../data/index.ts';
import { fbm, noise3 } from './noise.ts';
import { freezeGrid } from './Thermal.ts';
import { FLAG_EXPOSED, FLAG_FROZEN, VoxelGrid } from './VoxelGrid.ts';

export interface SiteMeta {
  navAnchors: Vec3[];
  zones: SystemZone[];
  /** 1 + index into zones for every storage slot; 0 = unowned. Empty on single-body sites. */
  zoneOf: Uint8Array;
  zoneInitial: Uint32Array;
  glows: Array<{ at: Vec3; radius: number; rgb: number; strength: number }>;
  bodies: Array<{ id: string; center: Vec3; radius: number; role: 'main' | 'star' | 'planet' }>;
  beltPlaneTiltRad?: number;
  hasCities: boolean;
  hasRings: boolean;
  citySites: Vec3[];
  nativeSpecies: AlienSpecies | null;
  nativeSpawns: Vec3[];
  initialVoxelCount: number;
  compositionByMaterial: Partial<Record<MaterialId, number>>;
}

const origin = { x: 0, y: 0, z: 0 };
const radians = Math.PI / 180;
const tau = Math.PI * 2;
const volume = (r: number) => ((4 * Math.PI) / 3) * r ** 3;
const distance = (a: Vec3, b: Vec3) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
const hex = (s: string) => parseInt(s.slice(1), 16);
function rotateX(p: Vec3, angle: number): Vec3 {
  const c = Math.cos(angle),
    s = Math.sin(angle);
  return { x: p.x, y: c * p.y - s * p.z, z: s * p.y + c * p.z };
}
function direction(rng: Rng): Vec3 {
  const y = between(rng, [-1, 1]),
    r = Math.sqrt(1 - y * y),
    angle = rng() * tau;
  return { x: r * Math.cos(angle), y, z: r * Math.sin(angle) };
}
function radialAxis(p: Vec3, center: Vec3): Vec3 {
  const x = p.x - center.x,
    y = p.y - center.y,
    z = p.z - center.z;
  if (Math.abs(y) >= Math.max(Math.abs(x), Math.abs(z))) return { x: 0, y: Math.sign(y), z: 0 };
  return Math.abs(x) >= Math.abs(z) ? { x: Math.sign(x), y: 0, z: 0 } : { x: 0, y: 0, z: Math.sign(z) };
}

export function generateBody(template: CelestialBodyTemplate, seed: number, nativeSpawnMult = 1): { grid: VoxelGrid; meta: SiteMeta } {
  template = instantiateTemplate(template, seed);
  const rng = mulberry32(seed),
    plan = template.structure.kind === 'star_system' ? systemPlan(template.structure) : null,
    shape = template.structure,
    blueprint = shape.kind === 'single' || shape.kind === 'star_system' ? null
      : buildBlueprint(shape.shape, shape.shapeSize, seed, undefined, template.latticeScale);
  const samples: [number, MaterialId, number][] = [];
  if (blueprint) sampleBlueprint(blueprint, rng, (key, id, paint) => samples.push([key, id, paint]));
  const grid = new VoxelGrid(template.gridSize, blueprint ? samples.map(v => v[0]) : plan?.cells.keys());
  const meta: SiteMeta = {
    zones: plan?.zones.map(zone => ({ ...zone, radius: 0 })) ?? [],
    zoneOf: new Uint8Array(plan ? grid.capacity : 0),
    zoneInitial: new Uint32Array((plan?.zones.length ?? 0) + 1),
    glows: [], navAnchors: [],
    bodies: [],
    hasCities: false,
    hasRings: false,
    citySites: [],
    nativeSpecies: null,
    nativeSpawns: [],
    initialVoxelCount: 0,
    compositionByMaterial: {},
  };
  let estimate: ReturnType<typeof estimateBody> | undefined;
  function expectedCount(id: MaterialId) {
    estimate ??= estimateBody(template);
    return estimate.byMaterial[id] ?? 0;
  }
  function put(i: number, id: MaterialId) {
    const m = getMaterial(id);
    grid.set(i, id, getVoxelMaxHp(m, m.state === 'solid', template.hpScale));
  }
  // Stratified material draws preserve the requested mix even in thin shells.
  // Sorting by a seeded spatial field gives high-patchiness layers coherent ore bodies.
  function fill(indices: number[], mix: readonly MaterialWeight[], patchiness = 0) {
    if (mix.length > 1) {
      const salt = integer(rng, [0, 0x7fffffff]);
      const sorted = indices
        .map((i) => {
          const p = grid.worldOf(i);
          return {
            i,
            key: patchiness * fbm(salt, p.x * 0.36, p.y * 0.36, p.z * 0.36) + (1 - patchiness) * (rng() * 2 - 1),
          };
        })
        .sort((a, b) => a.key - b.key);
      indices = sorted.map((a) => a.i);
    }
    const total = mix.reduce((s, m) => s + m.weight, 0);
    let end = 0,
      cursor = 0;
    for (const m of mix) {
      end += (indices.length * m.weight) / total;
      while (cursor < Math.round(end)) put(indices[cursor++], m.material);
    }
  }

  function annulus(center: Vec3, inner: number, outer: number, thickness: number, tilt: number) {
    const candidates: number[] = [];
    grid.forEachInSphere(center.x, center.y, center.z, Math.hypot(outer, thickness / 2), (i) => {
      if (!grid.isEmpty(i)) return;
      const w = grid.worldOf(i);
      const p = rotateX({ x: w.x - center.x, y: w.y - center.y, z: w.z - center.z }, -tilt);
      const r = Math.hypot(p.x, p.z);
      if (r >= inner && r <= outer && Math.abs(p.y) <= thickness / 2) candidates.push(i);
    });
    return shuffle(candidates, rng);
  }
  function ring(center: Vec3, radius: number, def: RingDef, plane: number) {
    const cells = annulus(
      center,
      radius * def.innerRadiusFrac,
      radius * def.outerRadiusFrac,
      def.thicknessVoxels,
      plane + radians * between(rng, def.tiltDeg),
    );
    const area = Math.PI * radius ** 2 * (def.outerRadiusFrac ** 2 - def.innerRadiusFrac ** 2);
    fill(cells.slice(0, Math.round(area * def.thicknessVoxels * def.density)), def.materials);
    meta.hasRings ||= cells.length > 0;
  }

  function cities(center: Vec3, terrain: number[], def: CityDef) {
    const land = shuffle(
      terrain.filter((i) => {
        const mat = grid.materialDef(i);
        if (!mat || mat.state !== 'solid') return false;
        const p = grid.worldOf(i),
          n = radialAxis(p, center);
        const above = grid.voxelAtWorld(p.x + n.x, p.y + n.y, p.z + n.z);
        return above >= 0 && grid.isEmpty(above);
      }),
      rng,
    );
    const clusters = integer(rng, def.clusters);
    const used = new Set<number>();
    for (let c = 0; c < clusters; c++) {
      // Farthest-point sites keep adjacent towns visually distinct, even on tiny moons.
      let root = -1,
        best = -1;
      for (const i of land) {
        if (used.has(i)) continue;
        const p = grid.worldOf(i);
        const score = meta.citySites.reduce((d, site) => Math.min(d, distance(p, site)), Infinity);
        if (score > best) {
          root = i;
          best = score;
        }
      }
      if (root < 0) break;
      const home = grid.worldOf(root);
      meta.citySites.push(home);
      const lots = land
        .filter((i) => !used.has(i))
        .sort((a, b) => distance(grid.worldOf(a), home) - distance(grid.worldOf(b), home));
      const expected = expectedCount(def.blockMaterial);
      const budget = expected > 50 ? Math.round(expected / clusters) : Infinity;
      let built = 0;
      // A stepped observatory dome sits in a cross-shaped plaza. Only pave
      // solid, outward-facing lots, so the foundation never bridges open sea.
      const outward = radialAxis(home, center);
      const plaza = new Set<number>([root]);
      grid.forEachNeighbor(root, (i) => {
        const p = grid.worldOf(i);
        if (
          (p.x - home.x) * outward.x + (p.y - home.y) * outward.y + (p.z - home.z) * outward.z === 0 &&
          land.includes(i)
        )
          plaza.add(i);
      });
      for (const i of plaza) {
        put(i, def.blockMaterial);
        grid.colorOverride[i] = (i === root ? 0x7accc9 : 0xe2d0aa) + 1;
        built++;
      }
      const buildings = Number.isFinite(budget)
        ? Math.min(def.towersPerCluster[1], Math.max(def.towersPerCluster[0], Math.ceil(budget / 2)))
        : integer(rng, def.towersPerCluster);
      for (let b = 0; b < Math.min(buildings, lots.length); b++) {
        const i = lots[b],
          p = grid.worldOf(i),
          n = radialAxis(p, center);
        used.add(i);
        if (b < def.coresPerCluster) put(grid.stepToward(i, center), def.coreMaterial);
        const desiredHeight = Number.isFinite(budget)
          ? Math.max(1, Math.min(def.maxHeightVoxels, Math.ceil((budget - built) / (buildings - b))))
          : b === 0
            ? def.maxHeightVoxels
            : integer(rng, [1, def.maxHeightVoxels]);
        const height = b === 0 ? Math.min(2, def.maxHeightVoxels) : desiredHeight;
        for (let h = 1; h <= height; h++) {
          const cell = grid.voxelAtWorld(p.x + h * n.x, p.y + h * n.y, p.z + h * n.z);
          if (cell < 0 || !grid.isEmpty(cell)) break;
          put(cell, def.blockMaterial);
          built++;
          // Plaza tiles, mint domes and amber beacon caps punctuate the pastel towers.
          const tint = h === height ? [0xffca68, 0x8de5db, 0xf59899, 0xbba2ed][b % 4] : 0xdde5e4;
          grid.colorOverride[cell] = tint + 1;
        }
      }
    }
    meta.hasCities = meta.citySites.length > 0;
  }

  function body(center: Vec3, radius: number, def: SingleBodyStructure, plane = 0) {
    const single = def;
    const salt = integer(rng, [0, 0x7fffffff]);
    const cells: Array<{ i: number; r: number }> = [];
    const craters = Array.from({ length: single?.craters ? integer(rng, single.craters) : 0 }, () => ({
      axis: direction(rng),
      width: between(rng, [0.16, 0.34]),
    }));
    const spin = (salt % 360) * radians;
    const cs = Math.cos(spin),
      sn = Math.sin(spin);
    grid.forEachInSphere(center.x, center.y, center.z, radius * 1.55 + 1, (i) => {
      const p = grid.worldOf(i),
        x = (p.x - center.x) / radius,
        y = (p.y - center.y) / radius,
        z = (p.z - center.z) / radius;
      const length = Math.hypot(x, y, z);
      let r = Math.hypot(x, y / (single?.polarRatio ?? 1), z);
      if (single?.shape === 'potato') {
        r = Math.hypot((cs * x + sn * z) / 1.26, y / 0.85, (-sn * x + cs * z) / 0.94);
      }
      if (single?.shape === 'bilobed') {
        r = Math.min(Math.hypot(x + 0.34, y, z) / 0.73, Math.hypot(x - 0.54, y - 0.11, z) / 0.55);
      }
      if (single?.lumpiness && length > 0) {
        r /= 1 + single.lumpiness * fbm(salt, (1.35 * x) / length, (1.35 * y) / length, (1.35 * z) / length);
      }
      for (const crater of craters) {
        const potato = single?.shape === 'potato';
        const norm = potato ? length || 1 : 1;
        const d = Math.hypot(x / norm - crater.axis.x, y / norm - crater.axis.y, z / norm - crater.axis.z);
        r += Math.max(0, crater.width - d) * (potato ? Math.min(1, length) * 1.2 : 0.72);
      }
      cells.push({ i, r });
    });
    cells.sort((a, b) => a.r - b.r);
    const bulk = single ? Math.round(volume(radius) * single.fillFactor) : cells.filter((cell) => cell.r < 1).length;
    const terrain = cells.slice(0, bulk);
    const edge = terrain[bulk - 1].r;
    const layers = new Map<LayerDef, number[]>(def.layers.map((l) => [l, []]));
    for (const [rank, cell] of terrain.entries()) {
      // Craters and lobes distort the apparent radius on small grids. Convert the
      // sorted volume percentile back to a radius for the catalog's cubic shares.
      const r = single?.shape === 'potato' || single?.shape === 'bilobed'
        ? Math.cbrt((rank + 0.5) / bulk)
        : Math.min(0.999999, cell.r / edge);
      const layer = def.layers.find((l) => r >= l.rMin && r < l.rMax)!;
      layers.get(layer)!.push(cell.i);
    }
    for (const [l, indices] of layers) fill(indices, l.materials, l.patchiness);
    const ocean = def.ocean;
    if (ocean) {
      const shell = terrain.filter((cell) => cell.r >= edge * (1 - ocean.depthVoxels / radius));
      const ranked = shell
        .map(({ i }) => {
          const p = grid.worldOf(i),
            len = distance(p, center);
          const x = (p.x - center.x) / len,
            y = (p.y - center.y) / len,
            z = (p.z - center.z) / len;
          const field = fbm(salt + 31, x * 2, y * 2, z * 2);
          return { i, level: ocean.distribution === 'polar' ? -Math.abs(y) + field * 0.09 : field };
        })
        .sort((a, b) => a.level - b.level);
      const water = ranked.slice(0, Math.round((volume(radius) - volume(radius - ocean.depthVoxels)) * ocean.coverage));
      // Excavating deep basins folds displaced lower crust into coastal highlands.
      const surface = def.layers.find((l) => l.rMax === 1)!;
      const flooded = new Set(water.map((c) => c.i));
      const topLayer = new Set(layers.get(surface)!);
      const coast = shuffle(
        [...topLayer].filter((i) => !flooded.has(i)),
        rng,
      );
      for (const { i } of water) {
        if (single && !topLayer.has(i) && coast.length) put(coast.pop()!, grid.materialDef(i)!.id);
        put(i, ocean.material);
      }
    }
    for (const vein of single?.veins ?? []) {
      const available = new Set(
        terrain.filter((c) => c.r / edge >= vein.rMin && c.r / edge <= vein.rMax).map((c) => c.i),
      );
      const count = integer(rng, vein.count);
      for (let v = 0; v < count && available.size; v++) {
        // Starting on a previous vein would erase an entire ore draw on small asteroids.
        const starts = [...available];
        let i = starts[integer(rng, [0, starts.length - 1])];
        const length = integer(rng, vein.length);
        for (let s = 0; s < length && available.has(i); s++) {
          put(i, vein.material);
          available.delete(i);
          const neighbors: number[] = [];
          grid.forEachNeighbor(i, (n) => {
            if (available.has(n)) neighbors.push(n);
          });
          if (!neighbors.length) break;
          i = neighbors[integer(rng, [0, neighbors.length - 1])];
        }
      }
    }
    const bands = def.bands;
    if (bands) {
      const storms = Array.from({ length: integer(rng, bands.stormSpots) }, () => direction(rng));
      for (const { i, r } of terrain) {
        if (r / edge < 0.84) continue;
        const p = grid.worldOf(i),
          d = distance(p, center) || 1;
        const normal = { x: (p.x - center.x) / d, y: (p.y - center.y) / d, z: (p.z - center.z) / d };
        const lat = Math.asin(normal.y) / Math.PI + 0.5;
        const wobble = bands.turbulence * noise3(salt, p.x * 0.3, p.y * 0.2, p.z * 0.3);
        let stripe = Math.floor(lat * bands.bandCount + wobble);
        for (const storm of storms) {
          const ds = Math.hypot(normal.x - storm.x, 2 * (normal.y - storm.y), normal.z - storm.z);
          if (ds < 0.38) stripe += 1 + Math.floor(ds * 10);
        }
        const tint = hex(bands.tintHexes[(stripe + bands.tintHexes.length) % bands.tintHexes.length]);
        const base = hex(
          template.paletteOverrides?.[grid.materialDef(i)!.id]?.colorHex ?? grid.materialDef(i)!.colorHex,
        );
        let rgb = 0;
        for (const shift of [0, 8, 16])
          rgb |= Math.round((((base >> shift) & 255) * ((tint >> shift) & 255)) / 255) << shift;
        grid.colorOverride[i] = rgb + 1;
      }
    }
    if (def.cities && rng() < template.hasCitiesChance) {
      cities(
        center,
        terrain.map((c) => c.i),
        def.cities,
      );
    }
    const cap = single?.polarCaps,
      air = def.atmosphere;
    const ice: number[] = [],
      clouds: number[] = [];
    grid.forEachInSphere(
      center.x,
      center.y,
      center.z,
      radius + Math.max(cap?.thicknessVoxels ?? 0, air?.thicknessVoxels ?? 0),
      (i, d) => {
        if (!grid.isEmpty(i) || d <= radius) return;
        const p = grid.worldOf(i);
        if (
          cap &&
          d <= radius + cap.thicknessVoxels &&
          Math.abs(p.y - center.y) / d >= Math.sin(cap.minLatitudeDeg * radians)
        )
          ice.push(i);
        else if (air && d <= radius + air.thicknessVoxels) clouds.push(i);
      },
    );
    if (cap) {
      fill(ice, cap.materials);
      for (const i of ice) grid.colorOverride[i] = 0xf4fbff + 1;
    }
    if (air) {
      const target = Math.round((volume(radius + air.thicknessVoxels) - volume(radius)) * air.coverage);
      for (const i of shuffle(clouds, rng).slice(0, target)) put(i, air.material);
    }
    if (def.rings && rng() < template.hasRingsChance) ring(center, radius, def.rings, plane);
    else if (def.rings && single) {
      // On ringless giants the ice reservoir remains below the gaseous envelope.
      for (const m of def.rings.materials) {
        const expected = expectedCount(m.material);
        if (expected <= 50) continue;
        const existing = terrain.filter((c) => grid.materialDef(c.i)?.id === m.material).length;
        const interior = terrain.filter((c) => c.r / edge > 0.67 && c.r / edge < 0.88);
        for (const { i } of shuffle(interior, rng).slice(0, Math.max(0, expected - existing))) put(i, m.material);
      }
    }
  }

  const s = template.structure;
  if (plan) {
    meta.beltPlaneTiltRad = plan.tilt;
    meta.bodies.push(...plan.bodies);
    meta.citySites.push(...plan.cities);
    meta.hasCities = plan.cities.length > 0;
    meta.hasRings = plan.rings;
    for (const [key, cell] of plan.cells) {
      const i = grid.fromLatticeKey(key);
      if (i < 0) throw new Error(`Missing storage for ${template.id} lattice key ${key}`);
      const zone = meta.zones[cell.zone];
      zone.radius = Math.max(zone.radius, distance(grid.worldOf(i), zone.center) + 0.5);
      put(i, cell.material);
      grid.colorOverride[i] = cell.paint;
      meta.zoneOf[i] = cell.zone + 1;
      meta.zoneInitial[cell.zone + 1]++;
    }
  } else if (s.kind !== 'single' && s.kind !== 'star_system') {
    const plan = blueprint!;
    for (const [key, material, paint] of samples) {
      const i = grid.fromLatticeKey(key);
      if (i < 0) throw new Error('Missing cosmic lattice key ' + key);
      put(i, material);
      grid.colorOverride[i] = paint;
    }
    meta.glows.push(...plan.glows);
    if (plan.nodes.length) for (const n of plan.nodes) meta.bodies.push({ ...n, role: 'planet' });
    else meta.bodies.push({ id: template.id, center: { ...origin }, radius: grid.center * 0.78, role: 'main' });
  } else if (s.kind === 'single') {
    const radius = grid.center * s.radiusFrac;
    meta.bodies.push({ id: template.id, center: { ...origin }, radius, role: 'main' });
    body(origin, radius, s);
  }

  freezeGrid(grid, template.hpScale, template.initialTempK, 0, undefined, undefined, true);
  const surface: number[] = [];
  for (const i of grid.sortedActive()) {
    const m = grid.materialDef(i);
    if (!m) continue;
    meta.compositionByMaterial[m.id] = (meta.compositionByMaterial[m.id] ?? 0) + 1;
    if ((grid.flags[i] & (FLAG_EXPOSED | FLAG_FROZEN)) === (FLAG_EXPOSED | FLAG_FROZEN)) surface.push(i);
  }
  meta.initialVoxelCount = grid.countNonEmpty();
  if (blueprint) {
    const points = Array.from(grid.active.subarray(0, grid.activeCount).filter(i => grid.flags[i] & FLAG_EXPOSED), i => grid.worldOf(i));
    const nearest = new Float64Array(points.length).fill(Infinity);
    let far = 0;
    while (meta.navAnchors.length < Math.min(24, points.length)) {
      const a = points[far];
      meta.navAnchors.push(a);
      far = 0;
      for (let i = 0; i < points.length; i++) {
        const p = points[i];
        nearest[i] = Math.min(nearest[i], (p.x-a.x)**2 + (p.y-a.y)**2 + (p.z-a.z)**2);
        if (nearest[i] > nearest[far]) far = i;
      }
    }
  } else if (rng() < template.alienChance || meta.hasCities) {
    meta.nativeSpecies = generateAlienSpecies(template.allowedAlienTraits, meta.hasCities, rng);
    const behavior = ALIEN_TRAIT_BY_ID[meta.nativeSpecies.primary].behavior;
    const homes =
      behavior.kind === 'miner' && meta.hasCities
        ? surface.filter((i) => meta.citySites.some((p) => distance(p, grid.worldOf(i)) <= behavior.homeWanderRadius))
        : surface;
    const count = Math.round(integer(rng, template.alienCount) * nativeSpawnMult);
    for (const i of shuffle(homes, rng).slice(0, count)) meta.nativeSpawns.push(grid.worldOf(i));
  }
  return { grid, meta };
}
