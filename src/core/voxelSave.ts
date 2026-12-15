import { getVoxelMaxHp } from '../data/balance.ts';
import type { Site } from '../world/Site.ts';
import type { SavedSite } from './GameState.ts';

type Packed = Exclude<SavedSite['cleared'], number[]>;

// Revision 3 catalog sizes, independent of future template tuning.
export const LEGACY_VOXELS: Readonly<Record<string, { count: number; size: number }>> = {
  asteroid_c: { count: 1188, size: 19 },
  asteroid_s: { count: 1381, size: 19 },
  asteroid_m: { count: 1150, size: 19 },
  comet_nucleus: { count: 1094, size: 19 },
  desert_planet: { count: 2091, size: 19 },
  ocean_world: { count: 2826, size: 21 },
  lava_planet: { count: 2572, size: 21 },
  methane_moon: { count: 2216, size: 19 },
  ice_giant: { count: 3630, size: 27 },
  gas_giant: { count: 3717, size: 29 },
  red_dwarf: { count: 4367, size: 27 },
  yellow_star: { count: 4290, size: 29 },
  blue_supergiant: { count: 4445, size: 31 },
  star_system: { count: 945, size: 31 },
  spiral_galaxy: { count: 1529, size: 33 },
  ring_galaxy: { count: 1275, size: 33 },
  elliptical_galaxy: { count: 1687, size: 33 },
  pyrite_asteroid: { count: 1245, size: 19 },
  sulfur_moon: { count: 1924, size: 19 },
  crystal_planet: { count: 2428, size: 21 },
  superfluid_giant: { count: 3190, size: 27 },
  neutron_star: { count: 4040, size: 27 },
  binary_system: { count: 932, size: 31 },
  quasar_galaxy: { count: 1326, size: 33 },
  hot_jupiter: { count: 2841, size: 29 },
  ringed_megagiant: { count: 2096, size: 29 },
  white_dwarf: { count: 2903, size: 31 },
  pulsar_system: { count: 1032, size: 31 },
  dyson_swarm_system: { count: 1398, size: 31 },
  local_group: { count: 1656, size: 33 },
  virgo_cluster: { count: 1113, size: 33 },
  bullet_cluster: { count: 2266, size: 33 },
  laniakea_filament: { count: 1595, size: 33 },
  great_attractor: { count: 2551, size: 33 },
  bootes_void_shell: { count: 2651, size: 33 },
  wormhole_throat: { count: 2860, size: 33 },
  false_vacuum_bubble: { count: 3259, size: 33 },
  cosmic_string_knot: { count: 2979, size: 33 },
  baby_universe: { count: 3673, size: 33 },
  brane_collision: { count: 2399, size: 33 },
  bureaucratic_archive_universe: { count: 1789, size: 33 },
};

/** Mean voxel count and lattice edge of revision 4 star systems. */
export const REV4_SYSTEMS: Readonly<Record<string, { count: number; size: number }>> = {
  red_dwarf: { count: 4870, size: 51 },
  yellow_star: { count: 6638, size: 53 },
  blue_supergiant: { count: 9930, size: 55 },
  white_dwarf: { count: 3057, size: 51 },
  neutron_star: { count: 2479, size: 51 },
  star_system: { count: 3746, size: 59 },
  binary_system: { count: 3043, size: 59 },
  pulsar_system: { count: 2840, size: 59 },
  dyson_swarm_system: { count: 3280, size: 59 },
};
export function legacyLayoutOf(saved: SavedSite, site: Site) {
  const { templateId, cleared, legacyLayout } = saved;
  if (legacyLayout === 4 && REV4_SYSTEMS[templateId]) return REV4_SYSTEMS[templateId];
  if (legacyLayout && LEGACY_VOXELS[templateId]) return LEGACY_VOXELS[templateId];
  // Early revision 5 masks predate the wider orbits. The voxel count alone can
  // stay identical even though brick order, coordinates and support slots changed.
  if (!Array.isArray(cleared) && site.grid.sparse) {
    const oldSize = site.template.tier === 4 ? 145 : 185;
    return { count: cleared.n, size: cleared.size ?? (REV4_SYSTEMS[templateId] ? oldSize : site.grid.size) };
  }
  return { count: site.initialActive.length, size: site.grid.size };
}

export function validPacked(value: unknown): value is Packed {
  if (!value || typeof value !== 'object' || !('n' in value) || !('bits' in value)) return false;
  if ('size' in value && (typeof value.size !== 'number' || !Number.isSafeInteger(value.size) || value.size <= 0)) return false;
  const { n, bits } = value;
  if (typeof n !== 'number' || !Number.isSafeInteger(n) || n < 0 || n > 63 ** 3 || typeof bits !== 'string')
    return false;
  const bytes = (n + 7) >> 3;
  if (bits.length !== 4 * Math.ceil(bytes / 3)) return false;
  try {
    const raw = atob(bits);
    return raw.length === bytes && btoa(raw) === bits && (!(n % 8) || !(raw.charCodeAt(bytes - 1) >> (n % 8)));
  } catch {
    return false;
  }
}

export function packCleared(s: Site): Packed {
  const n = s.initialActive.length,
    bytes = new Uint8Array((n + 7) >> 3);
  s.initialActive.forEach((i, k) => {
    if (s.grid.material[i] !== s.initialMaterial[i]) bytes[k >> 3] |= 1 << (k & 7);
  });
  return { n, bits: btoa(String.fromCharCode(...bytes)), ...(s.grid.sparse ? { size: s.grid.size } : {}) };
}

export function restoreCleared(site: Site, saved: SavedSite) {
  const { cleared, legacyLayout } = saved;
  const legacy = legacyLayoutOf(saved, site);
  let fraction: number;
  if (Array.isArray(cleared)) {
    if (!legacyLayout) return { indices: cleared, migrate: false };
    fraction = cleared.length / legacy.count;
  } else {
    const raw = validPacked(cleared) ? atob(cleared.bits) : '';
    const indices: number[] = [];
    const sameLayout = !legacyLayout && legacy.size === site.grid.size && cleared.n === site.initialActive.length;
    let removed = 0;
    for (let k = 0; k < raw.length * 8; k++) {
      if (!(raw.charCodeAt(k >> 3) & (1 << (k & 7)))) continue;
      removed++;
      if (sameLayout) indices.push(site.initialActive[k]);
    }
    if (sameLayout) return { indices, migrate: false };
    fraction = removed / Math.max(1, cleared.n);
  }
  const ranked = Array.from(site.initialActive, (i) => {
    const p = site.grid.worldOf(i),
      q = site.gravityCenterAt(p);
    return { i, d: (p.x - q.x) ** 2 + (p.y - q.y) ** 2 + (p.z - q.z) ** 2 };
  });
  ranked.sort((a, b) => b.d - a.d || a.i - b.i);
  const { zoneOf, zoneInitial } = site.meta;
  if (zoneOf.length) {
    // Erode every landmark by the same share; raw distance would strip the belt and leave the star whole.
    const seen = new Uint32Array(zoneInitial.length);
    for (const e of ranked) {
      const z = zoneOf[e.i];
      e.d = -seen[z]++ / zoneInitial[z];
    }
    ranked.sort((a, b) => b.d - a.d || a.i - b.i);
  }
  const count = Math.floor(Math.max(0, Math.min(0.95, fraction)) * ranked.length);
  return { indices: ranked.slice(0, count).map((e) => e.i), migrate: true };
}

/** Indices are initial-active ordinals, stable across swap-removal of live slots. */
export function packHp(site: Site) {
  const g = site.grid;
  const bytes = site.initialActive.map(i => {
    const m = g.materialDef(i);
    if (!m || g.material[i] !== site.initialMaterial[i]) return 0;
    const hp = getVoxelMaxHp(m, g.phaseOf(i)!, site.hpScale);
    return Math.max(1, Math.min(255, Math.ceil(255 * (g.hp[i] / hp) - 1e-12)));
  });
  let raw = '';
  for (let i = 0; i < bytes.length; i += 8192) raw += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(raw);
}
export function unpackHp(site: Site, bits: string): [number, number][] {
  const raw = atob(bits), g = site.grid;
  if (raw.length !== site.initialActive.length) return [];
  const damage: [number, number][] = [];
  site.initialActive.forEach((i, k) => {
    const v = raw.charCodeAt(k), mat = g.materialDef(i);
    if (v > 0 && v < 255 && mat && g.material[i] === site.initialMaterial[i])
      damage.push([i, v / 255 * getVoxelMaxHp(mat, g.phaseOf(i)!, site.hpScale)]);
  });
  return damage;
}
export function savedProgress(site: SavedSite, fallback: number) {
  const cleared = site.cleared;
  const count = Array.isArray(cleared) ? fallback : cleared.n;
  let removed = 0;
  if (Array.isArray(cleared)) removed = cleared.length;
  else for (const byte of atob(cleared.bits)) {
    for (let v = byte.charCodeAt(0); v; v &= v - 1) removed++;
  }
  const added = site.addedVoxelCount ?? site.added?.length ?? 0;
  return Math.max(0, Math.min(1, (removed + added - (site.added?.length ?? 0)) / Math.max(1, count + added)));
}
