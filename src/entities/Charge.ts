import { CHAIN_DETONATION_DELAY_SEC, MAX_CHAIN_DEPTH, requireToolStat, toAlienCombatPower } from '../data/index.ts';
import { source } from '../tools/actions/mining.ts';
import { areaDamage } from '../world/damage.ts';
import { FLAG_FROZEN } from '../world/VoxelGrid.ts';
import type { EntityBase, EntitySystem } from './EntitySystem.ts';
export type ChargeKind = 'bomb' | 'cryo_bomb';
export interface Charge extends EntityBase {
  kind: ChargeKind;
  detonateAt: number;
  chainDepth: number;
}
export function triggerCharge(sys: EntitySystem, e: Charge, depth: number) {
  if (e.chainDepth > 0) return;
  e.chainDepth = Math.min(MAX_CHAIN_DEPTH, depth + 1);
  e.detonateAt = sys.site.elapsedSec + CHAIN_DETONATION_DELAY_SEC;
  sys.recordChain(e.chainDepth);
}
export function detonate(sys: EntitySystem, e: Charge) {
  const { site, levels } = sys;
  sys.remove(e, 'expired');
  const stat = (key: 'aoeRadius' | 'power' | 'edgeFalloff' | 'chainBonusPct' | 'freezeDurationSec') =>
    requireToolStat(e.kind, key, levels);
  const radius = stat('aoeRadius'),
    basePower = stat('power'),
    chainMult = 1 + e.chainDepth * (stat('chainBonusPct') + site.buffs.policyStats.chainBonusAdd),
    power = basePower * chainMult,
    edge = stat('edgeFalloff');
  const cryo = e.kind === 'cryo_bomb',
    hits: { i: number; dist: number }[] = [];
  site.grid.forEachInSphere(e.pos.x, e.pos.y, e.pos.z, radius, (i, dist) => {
    if (!site.grid.isEmpty(i) && (!cryo || site.grid.flags[i] & FLAG_FROZEN)) hits.push({ i, dist });
  });
  if (cryo) site.thermal.flashFreeze(e.pos, radius, stat('freezeDurationSec'));
  sys.shockwave(e.pos, radius, toAlienCombatPower(basePower) * chainMult, e.chainDepth, cryo ? 'cryo' : 'bomb', { by: 'player', toolId: e.kind });
  const damage = areaDamage(site, e.pos, source(site, e.kind));
  for (const { i, dist } of hits) damage(i, power * (1 + ((edge - 1) * dist) / radius));
}
