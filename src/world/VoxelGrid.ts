import type { Vec3 } from '../core/rng.ts';
import { MATERIALS } from '../data/index.ts';
import type { MaterialDef, MaterialId, MaterialState } from '../data/index.ts';

export const FLAG_FROZEN = 1;
export const FLAG_FLASH = 2;
export const FLAG_EXPOSED = 4;
export const FLAG_PHASE_LIQUID = 8; // bit 3: 동적 상 === 'liquid'
export const FLAG_PHASE_GAS = 16;   // bit 4: 동적 상 === 'gas'
export const FLAG_PHASE_MASK = FLAG_FROZEN | FLAG_PHASE_LIQUID | FLAG_PHASE_GAS;

export function phaseToFlag(phase: MaterialState): number {
  if (phase === 'solid') return FLAG_FROZEN;
  if (phase === 'liquid') return FLAG_PHASE_LIQUID;
  if (phase === 'gas') return FLAG_PHASE_GAS;
  return 0; // 'plasma'
}

const codes = new Map(MATERIALS.map((m, i) => [m.id, i + 1]));
export interface GridCoords {
  i: number;
  j: number;
  k: number;
}

export function corridorAxes(dir: Vec3) {
  const length = Math.hypot(dir.x, dir.y, dir.z);
  if (!length) return null;
  const forward = { x: dir.x / length, y: dir.y / length, z: dir.z / length };
  const horizontal = Math.hypot(forward.x, forward.z);
  const right = horizontal ? { x: forward.z / horizontal, y: 0, z: -forward.x / horizontal } : { x: 1, y: 0, z: 0 };
  const up = { x: forward.y * right.z, y: forward.z * right.x - forward.x * right.z, z: -forward.y * right.x };
  return { forward, right, up };
}

export const BRICK_BITS = 3;
export const BRICK_SIZE = 1 << BRICK_BITS;
export const BRICK_CELLS = BRICK_SIZE ** 3;

/** Dense grids keep the historical i + n*(j + n*k) order. Sparse grids page 8^3 bricks, so an index
 *  is a storage slot and -1 means unallocated vacuum. */
export class VoxelGrid {
  readonly size: number;
  readonly center: number;
  readonly sparse: boolean;
  readonly capacity: number;
  readonly brickCount: number;
  /** bricks per axis (sparse only) */
  private readonly span: number = 0;
  private readonly table: Int32Array = new Int32Array(0);
  /** low lattice corner of each brick, xyz triples */
  private readonly origins: Int16Array = new Int16Array(0);
  private readonly brickActive: Uint16Array = new Uint16Array(0);
  readonly material: Uint8Array;
  readonly hp: Float64Array;
  readonly flags: Uint8Array;
  readonly flashUntil: Float32Array;
  readonly colorOverride: Uint32Array;
  revision = 0;
  topologyRevision = 0;
  unfrozenGasCount = 0;
  readonly active: Uint32Array;
  readonly activePos: Int32Array;
  activeCount = 0;
  readonly fluid: Uint32Array;
  readonly fluidPos: Int32Array;
  fluidCount = 0;
  private materialCounts = new Uint32Array(MATERIALS.length + 1);
  countMaterial(id: MaterialId) {
    return this.materialCounts[codes.get(id)!];
  }
  private watchers = new Set<(index: number) => void>();

  /** `lattice`: dense keys i + size*(j + size*k) of every cell that must be storable. */
  constructor(size: number, lattice?: Iterable<number>) {
    this.size = size;
    this.center = (size - 1) / 2;
    this.sparse = lattice !== undefined;
    let n = size ** 3;
    if (lattice) {
      const span = this.span = Math.ceil(size / BRICK_SIZE);
      const table = this.table = new Int32Array(span ** 3).fill(-1);
      const end = size - 1, hi = BRICK_SIZE - 1;
      // One-cell apron: slag, builders and BFS headroom always have storage beside matter.
      for (const key of lattice) {
        const row = Math.floor(key / size), i = key % size, j = row % size, k = Math.floor(row / size);
        const x = i >> 3, y = j >> 3, z = k >> 3;
        const x0 = (i & hi) === 0 && i > 0 ? x - 1 : x, x1 = (i & hi) === hi && i < end ? x + 1 : x;
        const y0 = (j & hi) === 0 && j > 0 ? y - 1 : y, y1 = (j & hi) === hi && j < end ? y + 1 : y;
        const z0 = (k & hi) === 0 && k > 0 ? z - 1 : z, z1 = (k & hi) === hi && k < end ? z + 1 : z;
        for (let c = z0; c <= z1; c++)
          for (let b = y0; b <= y1; b++) for (let a = x0; a <= x1; a++) table[a + span * (b + span * c)] = 0;
      }
      let count = 0;
      for (let t = 0; t < table.length; t++) if (table[t] === 0) table[t] = count++;
      this.brickCount = count;
      this.origins = new Int16Array(count * 3);
      this.brickActive = new Uint16Array(count);
      for (let t = 0; t < table.length; t++) {
        const b = table[t];
        if (b < 0) continue;
        this.origins[3 * b] = (t % span) * BRICK_SIZE;
        this.origins[3 * b + 1] = (Math.floor(t / span) % span) * BRICK_SIZE;
        this.origins[3 * b + 2] = Math.floor(t / (span * span)) * BRICK_SIZE;
      }
      n = count * BRICK_CELLS;
    } else this.brickCount = 0;
    this.capacity = n;
    this.active = new Uint32Array(n);
    this.activePos = new Int32Array(n).fill(-1);
    this.fluid = new Uint32Array(n);
    this.fluidPos = new Int32Array(n).fill(-1);
    this.material = new Uint8Array(n);
    this.hp = new Float64Array(n);
    this.flags = new Uint8Array(n);
    this.flashUntil = new Float32Array(n);
    this.colorOverride = new Uint32Array(n);
  }

  onChange(fn: (index: number) => void) {
    this.watchers.add(fn);
    return () => {
      this.watchers.delete(fn);
    };
  }
  markChanged(index: number) {
    if (index < 0 || index >= this.capacity) return;
    this.revision++;
    for (const fn of this.watchers) fn(index);
  }
  /** Out-of-bounds coordinates and unallocated vacuum have no storage slot. */
  index(i: number, j: number, k: number) {
    if (!this.inBounds(i, j, k)) return -1;
    if (!this.sparse) return i + this.size * (j + this.size * k);
    const b = this.table[(i >> 3) + this.span * ((j >> 3) + this.span * (k >> 3))];
    return b < 0 ? -1 : (b << 9) | (i & 7) | ((j & 7) << 3) | ((k & 7) << 6);
  }
  latticeKey(index: number) {
    if (index < 0 || index >= this.capacity) return -1;
    const { i, j, k } = this.coords(index);
    return this.inBounds(i, j, k) ? i + this.size * (j + this.size * k) : -1;
  }
  fromLatticeKey(key: number) {
    if (!Number.isSafeInteger(key) || key < 0 || key >= this.size ** 3) return -1;
    const row = Math.floor(key / this.size);
    return this.index(key % this.size, row % this.size, Math.floor(row / this.size));
  }
  brickOf(index: number) {
    return index >> (3 * BRICK_BITS);
  }
  brickCenter(brick: number): Vec3 {
    const p = this.worldOf(brick * BRICK_CELLS), half = (BRICK_SIZE - 1) / 2;
    return { x: p.x + half, y: p.y + half, z: p.z + half };
  }
  coords(index: number): GridCoords {
    if (this.sparse) {
      const b = 3 * (index >> 9), o = this.origins;
      return { i: o[b] + (index & 7), j: o[b + 1] + ((index >> 3) & 7), k: o[b + 2] + ((index >> 6) & 7) };
    }
    const row = Math.floor(index / this.size);
    return { i: index % this.size, j: row % this.size, k: Math.floor(row / this.size) };
  }
  inBounds(i: number, j: number, k: number) {
    return i >= 0 && i < this.size && j >= 0 && j < this.size && k >= 0 && k < this.size;
  }
  worldOf(index: number): Vec3 {
    const { i, j, k } = this.coords(index);
    return { x: i - this.center, y: j - this.center, z: k - this.center };
  }
  voxelAtWorld(x: number, y: number, z: number) {
    const i = Math.round(x + this.center),
      j = Math.round(y + this.center),
      k = Math.round(z + this.center);
    return this.inBounds(i, j, k) ? this.index(i, j, k) : -1;
  }
  isEmpty(index: number) {
    return index < 0 || !this.material[index];
  }
  phaseOf(index: number): MaterialState | null {
    if (!this.material[index]) return null;
    const f = this.flags[index];
    if (f & FLAG_FROZEN) return 'solid';
    if (f & FLAG_PHASE_LIQUID) return 'liquid';
    if (f & FLAG_PHASE_GAS) return 'gas';
    return 'plasma';
  }
  isUnfrozenGas(index: number): boolean {
    return !this.isEmpty(index) && !!(this.flags[index] & FLAG_PHASE_GAS);
  }
  isLiquid(index: number): boolean {
    return !this.isEmpty(index) && !!(this.flags[index] & FLAG_PHASE_LIQUID);
  }
  isSolidSupport(index: number): boolean {
    return !this.isEmpty(index) && !this.isUnfrozenGas(index);
  }
  countUnfrozenGasAbove(index: number, center: Vec3) {
    if (!this.unfrozenGasCount) return 0;
    const p = this.worldOf(index);
    const dx = p.x - center.x, dy = p.y - center.y, dz = p.z - center.z;
    const d = Math.hypot(dx, dy, dz);
    const out = d < 0.5 ? { x: 0, y: 1, z: 0 } : { x: dx / d, y: dy / d, z: dz / d };
    let count = 0, last = index, vacuum = 0;
    // Each coordinate is monotonic, so repeated samples can only be consecutive.
    for (let s = 1; s <= this.size; s++) {
      const next = this.voxelAtWorld(p.x + out.x * s, p.y + out.y * s, p.z + out.z * s);
      // An atmosphere belongs to one body: stop at open space instead of reading the next planet.
      if (this.sparse) {
        vacuum = this.isEmpty(next) ? vacuum + 1 : 0;
        if (vacuum > 3) break;
      } else if (next < 0) break;
      if (next !== last && this.isUnfrozenGas(next)) count++;
      last = next;
    }
    return count;
  }
  nextCarry(index: number, center: Vec3) {
    let next = this.stepToward(index, center);
    for (let skips = 0; skips < this.size && this.isUnfrozenGas(next); skips++)
      next = this.stepToward(next, center);
    return next;
  }
  materialDef(index: number): MaterialDef | null {
    return MATERIALS[this.material[index] - 1] ?? null;
  }

  forEachNeighbor(index: number, fn: (index: number) => void) {
    if (index < 0 || index >= this.capacity) return;
    if (this.sparse) {
      const x = index & 7, y = (index >> 3) & 7, z = (index >> 6) & 7;
      // In a partial edge brick an interior slot can still lie on the lattice boundary.
      if ((this.size & 7) <= 1 && x > 0 && x < 7 && y > 0 && y < 7 && z > 0 && z < 7) {
        fn(index - 1); fn(index + 1); fn(index - 8); fn(index + 8); fn(index - 64); fn(index + 64);
        return;
      }
      const { i, j, k } = this.coords(index), end = this.size - 1;
      const go = (next: number) => { if (next >= 0) fn(next); };
      if (i > 0) go(x > 0 ? index - 1 : this.index(i - 1, j, k));
      if (i < end) go(x < 7 ? index + 1 : this.index(i + 1, j, k));
      if (j > 0) go(y > 0 ? index - 8 : this.index(i, j - 1, k));
      if (j < end) go(y < 7 ? index + 8 : this.index(i, j + 1, k));
      if (k > 0) go(z > 0 ? index - 64 : this.index(i, j, k - 1));
      if (k < end) go(z < 7 ? index + 64 : this.index(i, j, k + 1));
      return;
    }
    const { i, j, k } = this.coords(index),
      n = this.size;
    if (i > 0) fn(index - 1);
    if (i + 1 < n) fn(index + 1);
    if (j > 0) fn(index - n);
    if (j + 1 < n) fn(index + n);
    if (k > 0) fn(index - n * n);
    if (k + 1 < n) fn(index + n * n);
  }
  refreshExposure(index: number) {
    if (this.isEmpty(index)) return;
    const gas = this.isUnfrozenGas(index);
    let occupied = 0;
    this.forEachNeighbor(index, (other) => {
      if (this.material[other] && (gas || !this.isUnfrozenGas(other))) occupied++;
    });
    if (occupied < 6) this.flags[index] |= FLAG_EXPOSED;
    else this.flags[index] &= ~FLAG_EXPOSED;
    this.markChanged(index);
  }
  sortedActive() {
    return this.active.slice(0, this.activeCount).sort();
  }
  private removeFrom(list: Uint32Array, positions: Int32Array, index: number, last: number) {
    const slot = positions[index];
    list[slot] = list[last];
    positions[list[slot]] = slot;
    positions[index] = -1;
  }
  set(index: number, material: MaterialId, hp: number) {
    if (index < 0 || index >= this.capacity || (this.sparse && this.latticeKey(index) < 0)) return;
    const wasEmpty = this.isEmpty(index);
    const code = codes.get(material)!;
    const flags = phaseToFlag(MATERIALS[code - 1].state);
    if (this.material[index] !== code || (this.flags[index] & (FLAG_PHASE_MASK | FLAG_FLASH)) !== flags)
      this.topologyRevision++;
    if (this.isUnfrozenGas(index)) this.unfrozenGasCount--;
    if (wasEmpty) {
      if (this.sparse) this.brickActive[index >> 9]++;
      this.activePos[index] = this.activeCount;
      this.active[this.activeCount++] = index;
    }
    const fluid = MATERIALS[code - 1].state !== 'solid';
    if (fluid && this.fluidPos[index] < 0) {
      this.fluidPos[index] = this.fluidCount;
      this.fluid[this.fluidCount++] = index;
    } else if (!fluid && this.fluidPos[index] >= 0) this.removeFrom(this.fluid, this.fluidPos, index, --this.fluidCount);
    if (!wasEmpty) this.materialCounts[this.material[index]]--;
    this.material[index] = code;
    this.materialCounts[this.material[index]]++;
    this.hp[index] = hp;
    this.flags[index] = flags;
    if (this.isUnfrozenGas(index)) this.unfrozenGasCount++;
    this.colorOverride[index] = this.flashUntil[index] = 0;
    this.refreshWithNeighbors(index);
  }
  refreshWithNeighbors(index: number) {
    this.refreshExposure(index);
    this.forEachNeighbor(index, (other) => this.refreshExposure(other));
  }
  clear(index: number) {
    if (this.isEmpty(index)) return;
    if (this.isUnfrozenGas(index)) this.unfrozenGasCount--;
    this.topologyRevision++;
    this.materialCounts[this.material[index]]--;
    this.material[index] = this.hp[index] = this.flags[index] = this.flashUntil[index] = this.colorOverride[index] = 0;
    if (this.sparse) this.brickActive[index >> 9]--;
    this.removeFrom(this.active, this.activePos, index, --this.activeCount);
    if (this.fluidPos[index] >= 0) this.removeFrom(this.fluid, this.fluidPos, index, --this.fluidCount);
    this.markChanged(index);
    this.forEachNeighbor(index, (other) => {
      if (this.material[other]) {
        this.flags[other] |= FLAG_EXPOSED;
        this.markChanged(other);
      }
    });
  }
  countNonEmpty() {
    return this.activeCount;
  }

  forEachInSphere(cx: number, cy: number, cz: number, r: number, fn: (index: number, dist: number) => void) {
    const c = this.center,
      end = this.size - 1;
    if (this.sparse) {
      const x = cx + c, y = cy + c, z = cz + c, r2 = r * r;
      const i0 = Math.max(0, Math.ceil(x - r)), i1 = Math.min(end, Math.floor(x + r));
      const j0 = Math.max(0, Math.ceil(y - r)), j1 = Math.min(end, Math.floor(y + r));
      const k0 = Math.max(0, Math.ceil(z - r)), k1 = Math.min(end, Math.floor(z + r));
      for (let bk = k0 >> 3; bk <= k1 >> 3; bk++)
        for (let bj = j0 >> 3; bj <= j1 >> 3; bj++)
          for (let bi = i0 >> 3; bi <= i1 >> 3; bi++) {
            const b = this.table[bi + this.span * (bj + this.span * bk)];
            if (b < 0) continue;
            for (let k = Math.max(k0, bk << 3); k <= Math.min(k1, (bk << 3) + 7); k++)
              for (let j = Math.max(j0, bj << 3); j <= Math.min(j1, (bj << 3) + 7); j++)
                for (let i = Math.max(i0, bi << 3); i <= Math.min(i1, (bi << 3) + 7); i++) {
                  const d2 = (i - x) ** 2 + (j - y) ** 2 + (k - z) ** 2;
                  if (d2 <= r2) fn((b << 9) | (i & 7) | ((j & 7) << 3) | ((k & 7) << 6), Math.sqrt(d2));
                }
          }
      return;
    }
    for (let k = Math.max(0, Math.ceil(cz + c - r)); k <= Math.min(end, cz + c + r); k++)
      for (let j = Math.max(0, Math.ceil(cy + c - r)); j <= Math.min(end, cy + c + r); j++)
        for (let i = Math.max(0, Math.ceil(cx + c - r)); i <= Math.min(end, cx + c + r); i++) {
          const d2 = (i - c - cx) ** 2 + (j - c - cy) ** 2 + (k - c - cz) ** 2;
          if (d2 <= r * r) fn(this.index(i, j, k), Math.sqrt(d2));
        }
  }
  forEachInCylinder(origin: Vec3, dir: Vec3, radius: number, depth: number, fn: (index: number) => void) {
    const axes = corridorAxes(dir);
    if (!axes) return;
    const f = axes.forward,
      h = depth / 2;
    this.forEachInSphere(origin.x + h * f.x, origin.y + h * f.y, origin.z + h * f.z, Math.hypot(radius, h), (index) => {
      const p = this.worldOf(index),
        x = p.x - origin.x,
        y = p.y - origin.y,
        z = p.z - origin.z;
      const along = x * f.x + y * f.y + z * f.z;
      if (along >= -1e-8 && along <= depth + 1e-8 && x * x + y * y + z * z - along * along <= radius * radius + 1e-8)
        fn(index);
    });
  }
  forEachInCorridor(origin: Vec3, dir: Vec3, halfWidth: number, fn: (index: number) => void) {
    const axes = corridorAxes(dir);
    if (!axes) return;
    const { right, up } = axes;
    for (const index of this.sortedActive()) {
      const p = this.worldOf(index),
        x = p.x - origin.x,
        y = p.y - origin.y,
        z = p.z - origin.z;
      if (
        Math.abs(x * right.x + z * right.z) < halfWidth + 0.5 &&
        Math.abs(x * up.x + y * up.y + z * up.z) < halfWidth + 0.5
      )
        fn(index);
    }
  }
  stepToward(index: number, target: Vec3) {
    const p = this.worldOf(index),
      x = target.x - p.x,
      y = target.y - p.y,
      z = target.z - p.z;
    const d = Math.hypot(x, y, z);
    if (!d || this.voxelAtWorld(target.x, target.y, target.z) === index) return -1;
    for (let s = 1; s <= 2; s++) {
      const step = Math.min(s, d) / d;
      const next = this.voxelAtWorld(p.x + x * step, p.y + y * step, p.z + z * step);
      if (next !== index) return next;
    }
    return -1;
  }
  nearestExposed(from: Vec3, predicate: (index: number) => boolean, maxRadius: number, allowGas = false) {
    const x = from.x + this.center, y = from.y + this.center, z = from.z + this.center;
    const a = Math.round(x), b = Math.round(y), c = Math.round(z), end = this.size - 1;
    let best = -1, d2 = maxRadius * maxRadius;
    const visit = (i: number, j: number, k: number) => {
      const index = this.index(i, j, k);
      if (!(this.flags[index] & FLAG_EXPOSED) || (!allowGas && !this.isSolidSupport(index))) return;
      const d = (i - x) ** 2 + (j - y) ** 2 + (k - z) ** 2;
      if ((d < d2 || (d === d2 && (best < 0 || index < best))) && predicate(index)) {
        best = index;
        d2 = d;
      }
    };
    if (this.sparse) {
      // Best-first over populated bricks; empty space between bodies costs nothing.
      const near: { b: number; d: number }[] = [];
      for (let b = 0; b < this.brickCount; b++) {
        if (!this.brickActive[b]) continue;
        const o = 3 * b, dx = Math.max(this.origins[o] - x, 0, x - this.origins[o] - 7),
          dy = Math.max(this.origins[o + 1] - y, 0, y - this.origins[o + 1] - 7),
          dz = Math.max(this.origins[o + 2] - z, 0, z - this.origins[o + 2] - 7);
        const d = dx * dx + dy * dy + dz * dz;
        if (d <= d2) near.push({ b, d });
      }
      near.sort((p, q) => p.d - q.d || p.b - q.b);
      for (const { b, d } of near) {
        if (d > d2) break;
        const o = 3 * b;
        for (let cell = 0; cell < BRICK_CELLS; cell++) {
          const index = (b << 9) | cell;
          if (!(this.flags[index] & FLAG_EXPOSED)) continue;
          visit(this.origins[o] + (cell & 7), this.origins[o + 1] + ((cell >> 3) & 7), this.origins[o + 2] + (cell >> 6));
        }
      }
      return best;
    }
    if (!this.inBounds(a, b, c)) {
      // Outside the lattice a distant origin could require arbitrarily many empty shells.
      for (const index of this.active.subarray(0, this.activeCount)) {
        const { i, j, k } = this.coords(index);
        visit(i, j, k);
      }
      return best;
    }
    for (let r = 0; r <= Math.min(end, Math.ceil(maxRadius)); r++) {
      for (let k = Math.max(0, c - r); k <= Math.min(end, c + r); k++)
        for (let j = Math.max(0, b - r); j <= Math.min(end, b + r); j++) {
          if (Math.abs(k - c) === r || Math.abs(j - b) === r) {
            for (let i = Math.max(0, a - r); i <= Math.min(end, a + r); i++) visit(i, j, k);
          } else {
            if (a >= r) visit(a - r, j, k);
            if (a + r <= end) visit(a + r, j, k);
          }
        }
      if (d2 < (r + 0.5) ** 2) break;
    }
    return best;
  }
}
