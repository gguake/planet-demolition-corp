import { getGasOverheadDamageMult, getGlobalStat, getTool, getToolStat, getVoxelCredits, getVoxelMaxHp, getVoxelResourceUnits } from '../data/index.ts';
import type { ToolFluidRule, ToolId } from '../data/index.ts';
import type { Vec3 } from '../core/rng.ts';
import type { Site } from './Site.ts';
import { FLAG_FROZEN } from './VoxelGrid.ts';

export interface DamageSource {
  toolId: ToolId | null;
  fluid: ToolFluidRule;
  armorPiercePct: number;
  yieldMult: number;
  carry?: boolean;
  settlement?: boolean;
  skipDisturb?: boolean;
}
export interface DamageResult {
  dealt: number;
  destroyed: boolean;
  overflow: number;
  immune: boolean;
}

/** One disturbance at the impact center on the first damaging hit of this action. */
export function areaDamage(site: Site, center: Vec3, source: DamageSource) {
  const src = { ...source, skipDisturb: true };
  let hit = false;
  return (index: number, power: number) => {
    const result = applyDamage(site, index, power, src);
    if (!hit && result.dealt > 0) {
      hit = true;
      if (site.disasterStage() === 1) site.disturb(center);
    }
  };
}

/** The optional flat multiplier is 1 for a carry hit whose power already includes the license bonus. */
export function applyDamage(
  site: Site,
  index: number,
  basePower: number,
  src: DamageSource,
  flatMult = site.damageMult,
): DamageResult {
  const grid = site.grid,
    material = grid.materialDef(index);
  const frozen = !!(grid.flags[index] & FLAG_FROZEN);
  const immune = !frozen && (!!material?.requiresFreeze || (material?.state === 'gas' && !src.settlement));
  const empty = { dealt: 0, destroyed: false, overflow: 0, immune };
  if (!material || immune) return empty;
  const fluid = material.state !== 'solid' && !frozen;
  const multiplier = fluid ? src.fluid.damageMult : 1;
  if (multiplier === 0) return empty;
  const max = getVoxelMaxHp(material, frozen, site.hpScale);
  const { policyStats, prestigeStats, achievementBuffs } = site.buffs;
  const manual = src.toolId && getTool(src.toolId).inputMode !== 'place' && !src.settlement;
  const audit = manual && !src.carry ? site.auditDamage(index) : 1;
  const critChance = Math.min(1, policyStats.critChance + prestigeStats.critChance);
  const critical = manual && !src.carry && critChance > 0 && site.rng() < critChance;
  if (critical && src.toolId) site.bus.emit('crit:hit', { index, toolId: src.toolId });
  const overhead = src.settlement || !grid.unfrozenGasCount ? 1 : getGasOverheadDamageMult(
    grid.countUnfrozenGasAbove(index, site.gravityCenterAt(grid.worldOf(index))),
  );
  const damage = overhead * (basePower * flatMult + src.armorPiercePct * max) * multiplier * audit * (critical ? policyStats.critMult : 1);
  if (!src.skipDisturb && !src.settlement && damage > 0 && site.disasterStage() === 1) site.disturb(grid.worldOf(index));
  const before = grid.hp[index],
    left = before - damage;
  if (left > 0) {
    grid.hp[index] = left;
    if (fluid && material.state === 'liquid' && !material.requiresFreeze) site.thermal.trackLiquid(index);
    grid.markChanged(index);
    site.bus.emit('voxel:damaged', { index, hpRatio: left / max });
    return { dealt: damage, destroyed: false, overflow: 0, immune: false };
  }
  const yieldScale = fluid && material.state === 'gas' ? 0 : (fluid ? src.fluid.yieldMult : 1) * src.yieldMult;
  const local = site.localYield(index);
  const account = site.account, levels = account.upgradeLevels;
  const valueMult = getGlobalStat('voxelCreditMult', levels) * site.eventVoxelCreditMult * site.alienCreditMult *
    site.modEffects.valueMult * policyStats.voxelCreditMult * prestigeStats.creditMult * achievementBuffs.creditMult *
    local.credits * audit;
  const nanite = src.toolId === 'nanite_swarm' ? 1 + (getToolStat(src.toolId, 'creditSharePct', levels) ?? 0) : 1;
  const credits = material.id === 'coprolite_slag'
    ? policyStats.slagCreditValue * site.template.valueScale * valueMult * yieldScale * nanite
    : getVoxelCredits(material, site.template.valueScale, valueMult * nanite, material.noYield ? 0 : yieldScale);
  const units = getVoxelResourceUnits(getGlobalStat('resourceYieldMult', levels), material.noYield ? 0 : yieldScale * local.units);
  account.credits += credits;
  account.resources[material.category] += units;
  site.tally.voxelIncome += credits;
  if (material.state !== 'solid') site.tally.fluidDestroyed++;
  if (fluid) site.tally.unfrozenDestroyed++;
  if (material.category === 'civilization') site.tally.civilizationDestroyed++;
  if (material.state === 'liquid') site.thermal.untrackLiquid(index);
  grid.clear(index);
  site.destroyedVoxels++;
  if (credits) site.bus.emit('credits:changed', { credits: account.credits, delta: credits, reason: 'voxel' });
  if (units)
    site.bus.emit('resources:changed', { category: material.category, amount: account.resources[material.category] });
  site.bus.emit('voxel:destroyed', {
    index,
    material: material.id,
    credits,
    units,
    byToolId: src.toolId,
    wasFrozen: frozen,
  });
  return { dealt: before, destroyed: true, overflow: -left, immune: false };
}
