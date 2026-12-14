import {
  getLocalAuraTemp, getLiquidRegenPerSec,
  getVoxelMaxHp,
  resolveFrozen,
  stepTemperature,
  MATERIALS,
  THAW_HYSTERESIS,
} from '../data/index.ts';
import type { CoolingSource } from '../data/index.ts';
import type { Vec3 } from '../core/rng.ts';
import { FLAG_FLASH, FLAG_FROZEN, VoxelGrid } from './VoxelGrid.ts';
import type { Site } from './Site.ts';

export interface AuraEmitter {
  pos: Vec3;
  radius: number;
  factor: number;
  floorTempK: number;
}

export function freezeGrid(grid: VoxelGrid, hpScale: number, tempK: number, time: number, localTemp?: Float64Array, thermal?: Thermal) {
  // Resolve the entire shell before notifying observers of the final exposed faces.
  const changed = new Set<number>();
  const include = (i: number) => changed.add(i);
  let count = 0,
    thawed = 0,
    nextExpiry = Infinity;
  for (let i = 0; i < grid.material.length; i++) {
    const mat = grid.materialDef(i);
    if (!mat || mat.state === 'solid') continue;
    const flags = grid.flags[i];
    const wasFrozen = !!(flags & FLAG_FROZEN);
    const flash = !mat.requiresFreeze && grid.flashUntil[i] > time;
    if (flash) nextExpiry = Math.min(nextExpiry, grid.flashUntil[i]);
    else grid.flashUntil[i] = 0;
    const effective = mat.requiresFreeze ? tempK : localTemp?.[i] ?? tempK;
    const frozen = resolveFrozen(mat, wasFrozen, effective, flash);
    grid.flags[i] = (flags & ~(FLAG_FROZEN | FLAG_FLASH)) | (flash ? FLAG_FLASH : 0) | (frozen ? FLAG_FROZEN : 0);
    if (wasFrozen !== frozen) {
      grid.hp[i] = (grid.hp[i] / getVoxelMaxHp(mat, wasFrozen, hpScale)) * getVoxelMaxHp(mat, frozen, hpScale);
      if (frozen) count++;
      else thawed++;
      if (mat.state === 'gas') {
        grid.unfrozenGasCount += frozen ? -1 : 1;
        grid.forEachNeighbor(i, include);
      }
      if (mat.state === 'liquid' && !mat.requiresFreeze) {
        if (frozen) thermal?.untrackLiquid(i);
        else if (grid.hp[i] < getVoxelMaxHp(mat, false, hpScale)) thermal?.trackLiquid(i);
      }
    }
    if (flags !== grid.flags[i]) {
      grid.topologyRevision++;
      changed.add(i);
    }
  }
  for (const i of changed) grid.refreshExposure(i);
  return { count, thawed, nextExpiry };
}

export class Thermal {
  private site: Site;
  private localTemp: Float64Array;
  private lastMarkedHp = new Map<number, number>();
  private emitters: AuraEmitter[] = [];
  private untilPass = 0.2;
  private nextExpiry = Infinity;
  private readonly protectedThresholds: number[];

  constructor(site: Site) {
    this.site = site;
    this.protectedThresholds = [...new Set(MATERIALS.flatMap(m =>
      m.requiresFreeze && m.freezingPointK !== null && site.meta.compositionByMaterial[m.id] ? [m.freezingPointK] : []
    ))];
    this.localTemp = new Float64Array(site.grid.material.length);
  }

  effectiveTemp(index: number) {
    const g = this.site.grid;
    return g.materialDef(index)?.requiresFreeze ? this.site.tempK : this.effectiveTempAtPos(g.worldOf(index));
  }

  effectiveTempAtPos(pos: Vec3) {
    const global = this.site.tempK;
    let temp = global;
    for (const e of this.emitters) {
      if (Math.hypot(pos.x - e.pos.x, pos.y - e.pos.y, pos.z - e.pos.z) <= e.radius)
        temp = Math.min(temp, getLocalAuraTemp(global, e.factor, e.floorTempK));
    }
    return temp;
  }

  nearestColdEmitter(pos: Vec3, minK: number) {
    let nearest: Vec3 | undefined, best = Infinity;
    for (const e of this.emitters) {
      const d = Math.hypot(pos.x - e.pos.x, pos.y - e.pos.y, pos.z - e.pos.z);
      if (d <= e.radius && d < best && getLocalAuraTemp(this.site.tempK, e.factor, e.floorTempK) < minK) {
        nearest = e.pos;
        best = d;
      }
    }
    return nearest;
  }

  trackLiquid(i: number) {
    this.site.damagedLiquids.add(i);
    this.lastMarkedHp.set(i, this.site.grid.hp[i]);
  }

  untrackLiquid(i: number) {
    this.site.damagedLiquids.delete(i);
    this.lastMarkedHp.delete(i);
  }

  private regenerate(dt: number) {
    const { grid, hpScale, damagedLiquids } = this.site;
    for (const i of damagedLiquids) {
      const m = grid.materialDef(i);
      if (m?.state !== 'liquid' || m.requiresFreeze || grid.flags[i] & FLAG_FROZEN || grid.hp[i] <= 0) {
        this.untrackLiquid(i);
        continue;
      }
      const max = getVoxelMaxHp(m, false, hpScale);
      if (!this.lastMarkedHp.has(i)) this.trackLiquid(i);
      grid.hp[i] = Math.min(max, grid.hp[i] + getLiquidRegenPerSec(max, this.effectiveTemp(i), m.freezingPointK!) * dt);
      if (grid.hp[i] === max || grid.hp[i] - this.lastMarkedHp.get(i)! >= max * 0.03) {
        grid.markChanged(i);
        if (grid.hp[i] === max) this.untrackLiquid(i);
        else this.lastMarkedHp.set(i, grid.hp[i]);
      }
    }
  }

  setEmitters(emitters: readonly AuraEmitter[]) {
    if (
      emitters.length === this.emitters.length &&
      emitters.every((e, i) => {
        const last = this.emitters[i];
        return (
          e.radius === last.radius &&
          e.factor === last.factor && e.floorTempK === last.floorTempK &&
          e.pos.x === last.pos.x &&
          e.pos.y === last.pos.y &&
          e.pos.z === last.pos.z
        );
      })
    )
      return;
    this.emitters = emitters.map((e) => ({ ...e, pos: { ...e.pos } }));
    this.freezePass();
  }

  flashFreeze(center: Vec3, radius: number, seconds: number) {
    const { grid, elapsedSec } = this.site;
    grid.forEachInSphere(center.x, center.y, center.z, radius, (i) => {
      const mat = grid.materialDef(i);
      if (mat && mat.state !== 'solid' && !mat.requiresFreeze && !(grid.flags[i] & FLAG_FROZEN)) {
        grid.flashUntil[i] = elapsedSec + seconds;
      }
    });
    this.freezePass();
  }

  freezePass() {
    const s = this.site;
    // Re-evaluate overlapping floors whenever global temperature changes.
    if (this.emitters.length) {
      this.localTemp.fill(s.tempK);
      for (const e of this.emitters) {
        const local = getLocalAuraTemp(s.tempK, e.factor, e.floorTempK);
        s.grid.forEachInSphere(e.pos.x, e.pos.y, e.pos.z, e.radius, i => {
          this.localTemp[i] = Math.min(this.localTemp[i], local);
        });
      }
    }
    const { count, thawed, nextExpiry } = freezeGrid(s.grid, s.hpScale, s.tempK, s.elapsedSec,
      this.emitters.length ? this.localTemp : undefined, this);
    this.nextExpiry = nextExpiry;
    if (count || thawed) s.bus.emit('voxel:frozen', { count, thawed });
  }

  /** Site time is advanced by the simulation clock before this step. */
  update(dt: number, sources: readonly CoolingSource[] = [], emitters?: readonly AuraEmitter[]) {
    const s = this.site,
      previous = s.tempK;
    const heatKps = sources.reduce((heat, source) => heat + Math.max(0, -source.coolingKps), 0);
    // A constant heat input shifts the equilibrium of the linear reheat term.
    const ambient = s.reheatRate > 0 ? s.ambientTempK + heatKps / s.reheatRate : s.ambientTempK;
    const start = s.reheatRate > 0 ? previous : previous + heatKps * dt;
    s.tempK = stepTemperature(start, ambient, s.reheatRate, sources, dt);
    const recovered = sources.some(source => source.coolingKps > 0 && previous > source.floorTempK)
      ? Math.max(0, previous - s.tempK) * s.template.siteCostMult * s.buffs.policyStats.cryoHeatToCreditsPct : 0;
    if (recovered) {
      s.account.credits += recovered;
      s.bus.emit('credits:changed', { credits: s.account.credits, delta: recovered, reason: 'cool' });
    }
    if (s.tempK !== previous) s.bus.emit('temp:changed', { tempK: s.tempK });
    if (emitters) this.setEmitters(emitters);
    this.untilPass -= dt;
    const crossed = this.protectedThresholds.some(fp =>
      (previous > fp && s.tempK <= fp) || (previous <= fp && s.tempK > fp) ||
      (previous <= fp * THAW_HYSTERESIS && s.tempK > fp * THAW_HYSTERESIS));
    if (crossed || this.untilPass <= 1e-9 || s.elapsedSec >= this.nextExpiry) {
      this.freezePass();
      if (this.untilPass <= 1e-9) this.untilPass = 0.2;
    }
    this.regenerate(dt);
  }
}
