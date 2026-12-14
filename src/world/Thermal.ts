import {
  getEffectiveTemp,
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
}

export function freezeGrid(grid: VoxelGrid, hpScale: number, tempK: number, time: number, aura?: Float64Array) {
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
    const effective = getEffectiveTemp(tempK, mat.requiresFreeze ? 1 : (aura?.[i] ?? 1));
    const frozen = resolveFrozen(mat, wasFrozen, effective, flash);
    grid.flags[i] = (flags & ~(FLAG_FROZEN | FLAG_FLASH)) | (flash ? FLAG_FLASH : 0) | (frozen ? FLAG_FROZEN : 0);
    if (wasFrozen !== frozen) {
      grid.hp[i] = (grid.hp[i] / getVoxelMaxHp(mat, wasFrozen, hpScale)) * getVoxelMaxHp(mat, frozen, hpScale);
      if (frozen) count++;
      else thawed++;
    }
    if (flags !== grid.flags[i]) grid.markChanged(i);
  }
  return { count, thawed, nextExpiry };
}

export class Thermal {
  private site: Site;
  private aura: Float64Array;
  private emitters: AuraEmitter[] = [];
  private untilPass = 0.2;
  private nextExpiry = Infinity;
  private readonly protectedThresholds: number[];

  constructor(site: Site) {
    this.site = site;
    this.protectedThresholds = [...new Set(MATERIALS.flatMap(m =>
      m.requiresFreeze && m.freezingPointK !== null && site.meta.compositionByMaterial[m.id] ? [m.freezingPointK] : []
    ))];
    this.aura = new Float64Array(site.grid.material.length).fill(1);
  }

  effectiveTemp(index: number) {
    return getEffectiveTemp(this.site.tempK, this.site.grid.materialDef(index)?.requiresFreeze ? 1 : this.aura[index]);
  }

  setEmitters(emitters: readonly AuraEmitter[]) {
    if (
      emitters.length === this.emitters.length &&
      emitters.every((e, i) => {
        const last = this.emitters[i];
        return (
          e.radius === last.radius &&
          e.factor === last.factor &&
          e.pos.x === last.pos.x &&
          e.pos.y === last.pos.y &&
          e.pos.z === last.pos.z
        );
      })
    )
      return;
    this.emitters = emitters.map((e) => ({ ...e, pos: { ...e.pos } }));
    this.aura.fill(1);
    for (const { pos, radius, factor } of emitters) {
      this.site.grid.forEachInSphere(pos.x, pos.y, pos.z, radius, (i) => {
        this.aura[i] = Math.min(this.aura[i], factor);
      });
    }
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
    const { count, thawed, nextExpiry } = freezeGrid(s.grid, s.hpScale, s.tempK, s.elapsedSec, this.aura);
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
  }
}
