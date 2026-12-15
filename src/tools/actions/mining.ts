import type { Vec3 } from '../../core/rng.ts';
import { getTool, getToolStat, getToolStrikeStats, requireToolStat } from '../../data/index.ts';
import type { ToolId } from '../../data/index.ts';
import { applyDamage } from '../../world/damage.ts';
import type { DamageSource } from '../../world/damage.ts';
import type { PickResult } from '../../world/Picking.ts';
import type { Site } from '../../world/Site.ts';
import { direction } from '../../world/Surface.ts';

export interface CylinderArea {
  origin: Vec3;
  axis: Vec3;
  radius: number;
  depth: number;
}
export function drillCylinder(site: Site, hit: PickResult, cameraForward: Vec3): CylinderArea {
  const origin = hit.index >= 0 && !site.grid.isEmpty(hit.index) ? site.grid.worldOf(hit.index) : hit.point;
  const levels = site.account.upgradeLevels;
  const axis =
    site.template.structure.kind === 'single' ? direction(origin, site.gravityCenterAt(origin)) : cameraForward;
  return {
    origin,
    axis,
    radius: requireToolStat('drill', 'aoeRadius', levels),
    depth: requireToolStat('drill', 'depth', levels),
  };
}
export function laserCylinder(site: Site, hit: PickResult, cameraOrigin: Vec3): CylinderArea {
  const origin = hit.index >= 0 && !site.grid.isEmpty(hit.index) ? site.grid.worldOf(hit.index) : hit.point;
  const levels = site.account.upgradeLevels;
  return {
    origin,
    axis: direction(cameraOrigin, hit.point),
    radius: requireToolStat('orbital_laser', 'beamRadius', levels),
    depth: requireToolStat('orbital_laser', 'pierceDepth', levels),
  };
}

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
    src = { ...source(s, 'pickaxe'), toolId: by },
    strike = getToolStrikeStats(by ?? 'pickaxe', levels);
  let power = strike.power * mult;
  const carry = strike.carryVoxels;
  const center = s.gravityCenterAt(s.grid.worldOf(index));
  for (let n = 0; n <= carry && index >= 0; n++) {
    const result = applyDamage(s, index, power, n ? { ...src, carry: true } : src, n === 0 ? s.damageMult : 1);
    if (!result.destroyed || result.overflow <= 0) break;
    power = result.overflow;
    index = s.grid.nextCarry(index, center);
  }
}
