import { applyDamage } from '../../world/damage.ts';
import { source } from './mining.ts';
import { stats, ray, hitCells } from './context.ts';
import type { Action } from './context.ts';
export const orbital_laser: Action = (ctx, p) => {
  const { site } = ctx,
    origin = p.index >= 0 && !site.grid.isEmpty(p.index) ? site.grid.worldOf(p.index) : p.point,
    stat = stats(ctx, 'orbital_laser'),
    power = stat('power'),
    src = source(site, 'orbital_laser');
  const cells = new Set<number>();
  site.grid.forEachInCylinder(origin, ray(ctx, p), stat('beamRadius'), stat('pierceDepth'), (i) => {
    cells.add(i);
    applyDamage(site, i, power, src);
  });
  hitCells(ctx, cells, power, {
    laser: true,
    pick: p,
    proximityRadius: stat('beamRadius') + 0.7,
    minAlienFrac: 0.35,
  });
  return true;
};
