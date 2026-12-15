import { between, integer, mulberry32, shuffle } from '../core/rng.ts';
import type { Rng, Vec3 } from '../core/rng.ts';
import { ALIEN_TRAIT_BY_ID, createExpansionSampler, estimateBody, generateAlienSpecies, getBodyHpScale, getMaterial, getVoxelMaxHp } from '../data/index.ts';
import type {
  AlienSpecies,
  CelestialBodyTemplate,
  CityDef,
  GalaxyStructure,
  LayerDef,
  MaterialId,
  MaterialWeight,
  RingDef,
  SingleBodyStructure,
  SubBodyDef,
} from '../data/index.ts';
import { fbm, noise3 } from './noise.ts';
import { freezeGrid } from './Thermal.ts';
import { FLAG_EXPOSED, FLAG_FROZEN, VoxelGrid } from './VoxelGrid.ts';

export interface SiteMeta {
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

export function generateBody(
  template: CelestialBodyTemplate,
  seed: number,
  nativeSpawnMult = 1,
  hpScaleOverride?: number,
): { grid: VoxelGrid; meta: SiteMeta } {
  const rng = mulberry32(seed),
    grid = new VoxelGrid(template.gridSize),
    effectiveHpScale = hpScaleOverride ?? getBodyHpScale(template);
  const meta: SiteMeta = {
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
    grid.set(i, id, getVoxelMaxHp(m, m.state === 'solid', effectiveHpScale));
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

  function body(center: Vec3, radius: number, def: SingleBodyStructure | SubBodyDef, plane = 0) {
    const single = 'shape' in def ? def : undefined;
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
    // For irregular bodies normalize to the fitted surface so each shell has its data-defined share.
    const edge = terrain[bulk - 1].r;
    const layers = new Map<LayerDef, number[]>(def.layers.map((l) => [l, []]));
    for (const cell of terrain) {
      const r = Math.min(0.999999, cell.r / edge);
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
      const pool = terrain.filter((c) => c.r / edge >= vein.rMin && c.r / edge <= vein.rMax).map((c) => c.i);
      const available = new Set(pool);
      const count = integer(rng, vein.count);
      for (let v = 0; v < count && available.size; v++) {
        let i = pool[integer(rng, [0, pool.length - 1])];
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
    const bands = single?.bands;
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
    if (def.cities && (('inhabited' in def && def.inhabited) || rng() < template.hasCitiesChance)) {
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
        const interior = terrain.filter((c) => c.r / edge > 0.25 && c.r / edge < 0.6);
        for (const { i } of shuffle(interior, rng).slice(0, Math.max(0, expected - existing))) put(i, m.material);
      }
    }
  }

  function galaxy(s: GalaxyStructure) {
    const radius = grid.center * s.radiusFrac,
      angle = radians * between(rng, s.tiltDeg),
      phase = tau * rng();
    grid.forEachInSphere(0, 0, 0, s.blackHoleRadiusVoxels, (i) => put(i, 'event_horizon'));
    // Reserve the narrow features first, before filling broad overlapping components.
    const priority = [
      'jet',
      'accretion_disk',
      'globulars',
      'arms',
      'ring',
      'bulge',
      'ellipsoid',
      'halo_filaments',
      'disk',
    ];
    const knots = Array.from({ length: 8 }, () => {
      const a = direction(rng);
      return { x: a.x * radius * 0.86, y: a.y * radius * 0.86, z: a.z * radius * 0.86 };
    });
    for (const comp of [...s.components].sort((a, b) => priority.indexOf(a.id) - priority.indexOf(b.id))) {
      const candidates: Array<{ i: number; score: number }> = [];
      grid.forEachInSphere(0, 0, 0, Math.min(grid.center + 0.4, radius + 1), (i, d) => {
        if (!grid.isEmpty(i)) return;
        const p = rotateX(grid.worldOf(i), -angle),
          r = Math.hypot(p.x, p.z),
          h = Math.abs(p.y);
        // Preserve a flared axial sightline through the bulge on either side of the disk.
        if (comp.id !== 'accretion_disk' && r < s.blackHoleRadiusVoxels + 2.4 + h * 1.25) {
          if (comp.id !== 'jet' || h < radius * 0.55) return;
        }
        const theta = Math.atan2(p.z, p.x) - phase;
        let score: number;
        switch (comp.id) {
          case 'accretion_disk':
            score = Math.hypot((r - s.blackHoleRadiusVoxels - 1) * 0.75, h * 2);
            break;
          case 'jet':
            score = r * 2 + Math.abs(h - radius * 0.45) * 0.2;
            break;
          case 'bulge':
            score = d / s.bulgeRadiusVoxels;
            break;
          case 'disk':
            score = h / Math.max(1, s.diskThicknessVoxels * 0.5) + (r / radius) * 0.45 + rng() * 2.3;
            break;
          case 'ring': {
            const inner = s.ringInnerVoxels!,
              outer = s.ringOuterVoxels!;
            score = Math.max(0, inner - r, r - outer) * 2 + h / s.diskThicknessVoxels + rng() * 0.85;
            break;
          }
          case 'arms': {
            const arms = s.armCount!,
              twist = (tau * s.armWindingTurns! * Math.log1p(r / 3)) / Math.log1p(radius / 3);
            const arc =
              (Math.abs(Math.atan2(Math.sin(arms * (theta - twist)), Math.cos(arms * (theta - twist)))) / arms) * r;
            score = Math.hypot(arc / s.armWidthVoxels!, h / s.diskThicknessVoxels) + rng() * 0.65;
            break;
          }
          case 'ellipsoid': {
            const [a, b, c] = s.axisRatio!;
            score = Math.hypot(p.x / a, p.y / b, p.z / c) / radius + rng() * 0.7;
            break;
          }
          case 'globulars':
            score = Math.min(...knots.map((k) => distance(p, k)));
            break;
          case 'halo_filaments': {
            const shell = radius * (0.83 + 0.1 * Math.sin(3 * theta + phase));
            const wave = 0.52 * radius * Math.sin(2 * theta + phase);
            score = Math.abs(d - shell) * 0.65 + Math.min(Math.abs(p.y - wave), Math.abs(p.y + wave)) + rng();
            break;
          }
        }
        candidates.push({ i, score: score + rng() * 0.12 });
      });
      candidates.sort((a, b) => a.score - b.score);
      const chosen = candidates.slice(0, comp.targetVoxels).map((c) => c.i);
      fill(chosen, comp.materials, 0.38);
      if (comp.id === 'accretion_disk') {
        for (const i of chosen) grid.colorOverride[i] = 0xff9b44 + 1;
      }
    }
  }

  const s = template.structure;
  if (s.kind === 'star_system') {
    const tilt = radians * between(rng, s.planeTiltDeg);
    meta.beltPlaneTiltRad = tilt;
    const planets = s.planets.filter((p) => rng() < p.spawnChance);
    const separation = radians * s.minAngularSeparationDeg;
    const freeArc = tau - planets.length * separation;
    const gaps = planets.map(() => 0.2 + rng());
    const sum = gaps.reduce((a, b) => a + b, 0);
    let angle = rng() * tau;
    for (const [n, sub] of [s.star, ...shuffle(planets, rng)].entries()) {
      const orbit = sub.orbitRadiusVoxels;
      const center = rotateX({ x: orbit * Math.cos(angle), y: 0, z: orbit * Math.sin(angle) }, tilt);
      meta.bodies.push({ id: sub.id, center, radius: sub.radiusVoxels, role: sub.role });
      body(center, sub.radiusVoxels, sub, tilt);
      if (n) angle += separation + (freeArc * gaps[n - 1]) / sum;
    }
    const belt = s.belt;
    fill(
      annulus(origin, belt.innerRadiusVoxels, belt.outerRadiusVoxels, belt.thicknessVoxels, tilt).slice(
        0,
        belt.targetVoxels,
      ),
      belt.materials,
    );
  } else if (s.kind === 'cluster' || s.kind === 'filament' || s.kind === 'shell_anomaly') {
    const sample = createExpansionSampler(s, template.gridSize);
    const groups = new Map<readonly MaterialWeight[], number[]>();
    const c = grid.center;
    for (let z = -c; z <= c; z++) {
      for (let y = -c; y <= c; y++) {
        for (let x = -c; x <= c; x++) {
          const place = sample(x, y, z);
          if (!place || rng() >= place.coverage) continue;
          const index = grid.voxelAtWorld(x, y, z);
          if (place.materials.length === 1) put(index, place.materials[0].material);
          else {
            const group = groups.get(place.materials);
            if (group) group.push(index);
            else groups.set(place.materials, [index]);
          }
        }
      }
    }
    for (const [mix, cells] of groups) fill(cells, mix, 0.48);
    if (s.kind === 'cluster') {
      for (let i = 0; i < s.nodeCount; i++) {
        const angle = tau * i / s.nodeCount;
        const spread = s.spreadRadiusVoxels;
        const center = { x: spread * Math.cos(angle), y: 0.25 * spread * Math.sin(2 * angle), z: spread * Math.sin(angle) };
        const [lo, hi] = s.nodeRadiusRange;
        meta.bodies.push({ id: 'node_' + i, center, radius: lo + (hi - lo) * i / (s.nodeCount - 1), role: 'planet' });
      }
    } else meta.bodies.push({ id: template.id, center: { ...origin }, radius: c * 0.78, role: 'main' });
  } else {
    const radius = grid.center * s.radiusFrac;
    meta.bodies.push({ id: template.id, center: { ...origin }, radius, role: 'main' });
    if (s.kind === 'single') body(origin, radius, s);
    else galaxy(s);
  }

  freezeGrid(grid, effectiveHpScale, template.initialTempK, 0, undefined, undefined, true);
  const surface: number[] = [];
  for (let i = 0; i < grid.material.length; i++) {
    const m = grid.materialDef(i);
    if (!m) continue;
    meta.compositionByMaterial[m.id] = (meta.compositionByMaterial[m.id] ?? 0) + 1;
    if ((grid.flags[i] & (FLAG_EXPOSED | FLAG_FROZEN)) === (FLAG_EXPOSED | FLAG_FROZEN)) surface.push(i);
  }
  meta.initialVoxelCount = grid.countNonEmpty();
  if (rng() < template.alienChance || meta.hasCities) {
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
