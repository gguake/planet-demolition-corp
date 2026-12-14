import { getTool, getToolStat, requireToolStat } from '../../data/index.ts';
import type { ToolId } from '../../data/index.ts';
import { applyDamage } from '../../world/damage.ts';
import type { DamageSource } from '../../world/damage.ts';
import type { Site } from '../../world/Site.ts';

export function source(s: Site, toolId: ToolId): DamageSource {
  const levels = s.account.upgradeLevels;
  return {
    toolId,
    fluid: getTool(toolId).fluid,
    armorPiercePct: getToolStat(toolId, 'armorPiercePct', levels) ?? 0,
    yieldMult: getToolStat(toolId, 'yieldMult', levels) ?? 1,
  };
}
export function swing(s: Site, index: number, mult = 1, by: ToolId | null = 'pickaxe') {
  const levels = s.account.upgradeLevels,
    src = { ...source(s, 'pickaxe'), toolId: by };
  let power = requireToolStat('pickaxe', 'power', levels) * mult;
  const carry = requireToolStat('pickaxe', 'carryVoxels', levels);
  const center = s.gravityCenterAt(s.grid.worldOf(index));
  for (let n = 0; n <= carry && index >= 0; n++) {
    const result = applyDamage(s, index, power, n ? { ...src, carry: true } : src, n === 0 ? s.damageMult : 1);
    if (!result.destroyed || result.overflow <= 0) break;
    power = result.overflow;
    index = s.grid.stepToward(index, center);
  }
}
