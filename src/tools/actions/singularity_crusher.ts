import { direction, offset } from '../../world/Surface.ts';
import { CRUSHER_IMPLOSION_SEC, toAlienCombatPower } from '../../data/index.ts';
import { areaDamage } from '../../world/damage.ts';
import { source } from './mining.ts';
import { stats } from './context.ts';
import type { Action } from './context.ts';
export const singularity_crusher: Action = (ctx, p) => {
  const { site } = ctx,
    stat = stats(ctx, 'singularity_crusher'),
    radius = stat('aoeRadius'),
    power = stat('power');
  const pos = offset(p.point, direction(p.point, site.gravityCenterAt(p.point)), radius * 0.5);
  const damage = areaDamage(site, pos, source(site, 'singularity_crusher'));
  ctx.entities.shockwave(pos, radius, toAlienCombatPower(power), 0, 'crusher', { by: 'player', toolId: 'singularity_crusher' });
  ctx.later(CRUSHER_IMPLOSION_SEC, () =>
    site.grid.forEachInSphere(pos.x, pos.y, pos.z, radius, (i) => damage(i, power)),
  );
  return true;
};
