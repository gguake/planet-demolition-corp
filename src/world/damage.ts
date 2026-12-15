import { isGateTool, isCosmicTool, getGasOverheadDamageMult, getGlobalStat, getTool, getToolStat, getVoxelCredits, getVoxelMaxHp, getVoxelResourceUnits } from '../data/index.ts';
import type { ToolFluidRule, ToolId } from '../data/index.ts';
import type { Vec3 } from '../core/rng.ts';
import type { Site } from './Site.ts';

export interface DamageSource {
  toolId: ToolId | null;
  fluid: ToolFluidRule;
  armorPiercePct: number;
  yieldMult: number;
  harvestPlasma?: boolean;
  carry?: boolean;
  settlement?: boolean;
  skipDisturb?: boolean;
}
export const SETTLEMENT_SOURCE: DamageSource = {
  toolId: null, settlement: true, armorPiercePct: 0, yieldMult: 1, fluid: { damageMult: .15, yieldMult: 0 },
};
export const acceptsGas = (site: Site, id: ToolId) => site.template.tier >= 6 && isCosmicTool(id);
export function cosmicFluidRule(requiresFreeze: boolean, gas: boolean) {
  return { damageMult: requiresFreeze ? .25 : .4, yieldMult: requiresFreeze || gas ? .25 : .45 };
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
  const phase = grid.phaseOf(index);
  const frozen = phase === 'solid';
  const cosmic = site.template.tier >= 6 && (src.toolId === null || isGateTool(src.toolId));
  const immune = !cosmic && !frozen && (!!material?.requiresFreeze || (phase === 'gas' && !src.settlement));
  const empty = { dealt: 0, destroyed: false, overflow: 0, immune };
  if (!material || !phase || immune) return empty;
  const fluid = !frozen;
  const rule = src.harvestPlasma ? src.fluid : cosmic && fluid ? cosmicFluidRule(!!material.requiresFreeze, phase === 'gas') : src.fluid;
  const multiplier = fluid ? rule.damageMult + (cosmic && src.toolId ? getToolStat(src.toolId, 'unfrozenBonus', site.account.upgradeLevels) ?? 0 : 0)
    : cosmic && material.state !== 'solid' ? 1 + site.brittleAt(index) : 1;
  if (multiplier === 0) return empty;
  const max = getVoxelMaxHp(material, frozen, site.hpScale);
  const { policyStats, prestigeStats, achievementBuffs } = site.buffs;
  const manual = src.toolId && getTool(src.toolId).inputMode !== 'place' && !src.settlement;
  const audit = manual && !src.carry ? site.auditDamage(index) : 1;
  const critChance = Math.min(1, policyStats.critChance + prestigeStats.critChance);
  const critical = manual && !src.carry && critChance > 0 && site.rng() < critChance;
  if (critical && src.toolId) site.bus.emit('crit:hit', { index, toolId: src.toolId });
  const overhead = site.template.tier >= 6 || src.settlement || !grid.unfrozenGasCount ? 1 : getGasOverheadDamageMult(
    grid.countUnfrozenGasAbove(index, site.gravityCenterAt(grid.worldOf(index))),
  );
  const damage = overhead * (basePower * flatMult + src.armorPiercePct * max) * multiplier * audit * (critical ? policyStats.critMult : 1);
  if (!src.skipDisturb && !src.settlement && damage > 0 && site.disasterStage() === 1) site.disturb(grid.worldOf(index));
  const before = grid.hp[index],
    left = before - damage;
  if (left > 0) {
    grid.hp[index] = left;
    if (!cosmic && phase === 'liquid' && !material.requiresFreeze) site.thermal.trackLiquid(index);
    grid.markChanged(index);
    site.bus.emit('voxel:damaged', { index, hpRatio: left / max });
    return { dealt: damage, destroyed: false, overflow: 0, immune: false };
  }
  if (site.zeroYield.delete(index)) {
    site.thermal.untrackLiquid(index);
    grid.clear(index);
    site.destroyedVoxels++;
    return { dealt: before, destroyed: true, overflow: -left, immune: false };
  }
  const yieldScale = !cosmic && phase === 'gas' ? 0 : (fluid ? rule.yieldMult : 1) * src.yieldMult;
  const local = site.localYield(index);
  const account = site.account, levels = account.upgradeLevels;
  const valueMult = getGlobalStat('voxelCreditMult', levels) * site.eventVoxelCreditMult * site.alienCreditMult *
    site.modEffects.valueMult * policyStats.voxelCreditMult * prestigeStats.creditMult * achievementBuffs.creditMult *
    local.credits * audit;
  const nanite = src.toolId === 'nanite_swarm' ? 1 + (getToolStat(src.toolId, 'creditSharePct', levels) ?? 0) : 1;
  const credits = material.id === 'coprolite_slag'
    ? policyStats.slagCreditValue * site.template.valueScale * valueMult * yieldScale * nanite
    : getVoxelCredits(material, site.template.valueScale, valueMult * nanite, material.noYield ? 0 : yieldScale);
  const units = site.template.resourceScale * getVoxelResourceUnits(getGlobalStat('resourceYieldMult', levels), material.noYield ? 0 : yieldScale * local.units);
  account.credits += credits;
  account.resources[material.category] += units;
  site.tally.voxelIncome += credits;
  if (material.state !== 'solid') site.tally.fluidDestroyed++;
  if (fluid) site.tally.unfrozenDestroyed++;
  if (material.category === 'civilization') site.tally.civilizationDestroyed++;
  site.thermal.untrackLiquid(index);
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
    phase,
  });
  return { dealt: before, destroyed: true, overflow: -left, immune: false };
}
