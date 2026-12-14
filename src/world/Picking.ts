import type { Vec3 } from '../core/rng.ts';
import type { GridCoords, VoxelGrid } from './VoxelGrid.ts';
import type { DeviceKind } from '../data/index.ts';

export interface PickOptions { includeUnfrozenGas?: boolean }
export interface PickResult extends GridCoords {
  index: number;
  normal: Vec3;
  point: Vec3;
  hitPoint: Vec3;
  adjacentIndex: number;
  adjacentCoords: GridCoords;
  entityId?: number;
  deviceId?: number;
  deviceKind?: DeviceKind;
  isUnfrozenGas?: boolean;
}

export function pickVoxel(grid: VoxelGrid, origin: Vec3, direction: Vec3, opts?: PickOptions): PickResult | null {
  const o = [origin.x, origin.y, origin.z],
    d = [direction.x, direction.y, direction.z];
  const half = grid.size / 2;
  if (!d.some((v) => v !== 0)) return null;
  let enter = -Infinity,
    exit = Infinity,
    face = 0;
  for (let a = 0; a < 3; a++) {
    if (d[a] === 0) {
      if (o[a] < -half || o[a] >= half) return null;
      continue;
    }
    const t1 = (-half - o[a]) / d[a],
      t2 = (half - o[a]) / d[a];
    const near = Math.min(t1, t2);
    if (near > enter) {
      enter = near;
      face = a;
    }
    exit = Math.min(exit, Math.max(t1, t2));
  }
  let t = Math.max(enter, 0);
  if (exit <= t) return null;
  const step = d.map(Math.sign);
  const cell = d.map((_, a) => {
    const entry = o[a] + t * d[a] + half;
    return Math.min(grid.size - 1, Math.max(0, step[a] < 0 ? Math.ceil(entry) - 1 : Math.floor(entry)));
  });
  const delta = d.map((v) => (!v ? Infinity : Math.abs(1 / v)));
  const next = d.map((v, a) => (v ? (cell[a] + Number(v > 0) - half - o[a]) / v : Infinity));
  let fallback: PickResult | null = null;
  while (grid.inBounds(cell[0], cell[1], cell[2])) {
    const [i, j, k] = cell,
      index = grid.index(i, j, k);
    if (!grid.isEmpty(index)) {
      const normal = { x: face === 0 ? -step[0] : 0, y: face === 1 ? -step[1] : 0, z: face === 2 ? -step[2] : 0 };
      const ai = i + normal.x,
        aj = j + normal.y,
        ak = k + normal.z;
      const point = { x: o[0] + t * d[0], y: o[1] + t * d[1], z: o[2] + t * d[2] };
      const hit: PickResult = {
        index,
        i,
        j,
        k,
        normal,
        point,
        hitPoint: point,
        adjacentCoords: { i: ai, j: aj, k: ak },
        adjacentIndex: grid.inBounds(ai, aj, ak) ? grid.index(ai, aj, ak) : -1,
      };
      if (!grid.isUnfrozenGas(index)) return hit;
      hit.isUnfrozenGas = true;
      if (opts?.includeUnfrozenGas) return hit;
      fallback ??= hit;
    }
    t = Math.min(...next);
    if (t >= exit) break;
    face = next.indexOf(t);
    // At an edge/corner skip cells that the ray touches only at one point.
    for (let a = 0; a < 3; a++)
      if (Math.abs(next[a] - t) <= 1e-12 * Math.max(1, Math.abs(t))) {
        cell[a] += step[a];
        next[a] += delta[a];
      }
  }
  return fallback;
}
