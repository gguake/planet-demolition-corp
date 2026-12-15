import { toAlienCombatPower } from '../../data/index.ts';
import { stats } from './context.ts';
import type { Action } from './context.ts';
import { source } from './mining.ts';
import { applyDamage } from '../../world/damage.ts';

export const reality_shredder: Action = (ctx, pick) => {
  const { site, entities } = ctx;
  const stat = stats(ctx, 'reality_shredder');
  const radius = stat('aoeRadius'), power = stat('power'), pos = pick.point;
  const src = source(site, 'reality_shredder');
  site.grid.forEachInSphere(pos.x, pos.y, pos.z, radius, i => applyDamage(site, i, power, src));
  for (const alien of entities.aliensInSphere(pos, radius))
    if (alien.origin === 'native') entities.hit(alien, toAlienCombatPower(power));
  ctx.bus.emit('shredder:tick', { pos, radius });
  return true;
};
