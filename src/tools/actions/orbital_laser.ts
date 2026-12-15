import { applyDamage } from '../../world/damage.ts';
import { laserCylinder, source } from './mining.ts';
import { stats, hitCells } from './context.ts';
import type { Action } from './context.ts';
export const orbital_laser: Action = (ctx, p) => {
  const { site } = ctx,
    stat = stats(ctx, 'orbital_laser'),
    power = stat('power'),
    src = source(site, 'orbital_laser'),
    area = laserCylinder(site, p, ctx.camera.origin);
  const cells = new Set<number>();
  site.grid.forEachInCylinder(area.origin, area.axis, area.radius, area.depth, (i) => {
    cells.add(i);
    applyDamage(site, i, power, src);
  });
  hitCells(ctx, cells, power, { toolId: 'orbital_laser',
    laser: true,
    pick: p,
    proximityRadius: area.radius + 0.7,
    minAlienFrac: 0.35,
  });
  return true;
};
