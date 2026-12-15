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

export class VoxelGrid {
  readonly size: number;
  readonly center: number;
  readonly material: Uint8Array;
  readonly hp: Float64Array;
  readonly flags: Uint8Array;
  readonly flashUntil: Float32Array;
  readonly colorOverride: Uint32Array;
  revision = 0;
  topologyRevision = 0;
  unfrozenGasCount = 0;
  private count = 0;
  private materialCounts = new Uint32Array(MATERIALS.length + 1);
  countMaterial(id: MaterialId) {
    return this.materialCounts[codes.get(id)!];
  }
  private watchers = new Set<(index: number) => void>();

  constructor(size: number) {
    this.size = size;
    this.center = (size - 1) / 2;
    const n = size ** 3;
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
    this.revision++;
    for (const fn of this.watchers) fn(index);
  }
  index(i: number, j: number, k: number) {
    return i + this.size * (j + this.size * k);
  }
  coords(index: number): GridCoords {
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
    return !this.material[index];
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
    let count = 0, last = index;
    // Each coordinate is monotonic, so repeated samples can only be consecutive.
    for (let s = 1; s <= this.size; s++) {
      const next = this.voxelAtWorld(p.x + out.x * s, p.y + out.y * s, p.z + out.z * s);
      if (next < 0) break;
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
  set(index: number, material: MaterialId, hp: number) {
    if (index < 0 || index >= this.material.length) return;
    const wasEmpty = this.isEmpty(index);
    const code = codes.get(material)!;
    const flags = phaseToFlag(MATERIALS[code - 1].state);
    if (this.material[index] !== code || (this.flags[index] & (FLAG_PHASE_MASK | FLAG_FLASH)) !== flags)
      this.topologyRevision++;
    if (this.isUnfrozenGas(index)) this.unfrozenGasCount--;
    if (wasEmpty) this.count++;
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
    this.count--;
    this.markChanged(index);
    this.forEachNeighbor(index, (other) => {
      if (this.material[other]) {
        this.flags[other] |= FLAG_EXPOSED;
        this.markChanged(other);
      }
    });
  }
  countNonEmpty() {
    return this.count;
  }

  forEachInSphere(cx: number, cy: number, cz: number, r: number, fn: (index: number, dist: number) => void) {
    const c = this.center,
      end = this.size - 1;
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
    for (let index = 0; index < this.material.length; index++) {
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
  nearestExposed(from: Vec3, predicate: (index: number) => boolean, maxRadius: number) {
    let best = -1,
      closest = Infinity;
    this.forEachInSphere(from.x, from.y, from.z, maxRadius, (index, distance) => {
      if (distance < closest && this.flags[index] & FLAG_EXPOSED && this.isSolidSupport(index) && predicate(index)) {
        best = index;
        closest = distance;
      }
    });
    return best;
  }
}
