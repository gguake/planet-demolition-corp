import { areaDamage } from '../../world/damage.ts';
import { hitCells, stats } from './context.ts';
import type { Action } from './context.ts';
import { drillCylinder, source } from './mining.ts';
export const drill: Action = (ctx, p) => {
  const { site } = ctx,
    stat = stats(ctx, 'drill'),
    power = stat('power'),
    area = drillCylinder(site, p, ctx.camera.forward);
  const cells = new Set<number>(),
    damage = areaDamage(site, area.origin, source(site, 'drill'));
  site.grid.forEachInCylinder(area.origin, area.axis, area.radius, area.depth, (i) => {
    cells.add(i);
    damage(i, power);
  });
  hitCells(ctx, cells, power, { toolId: 'drill',
    pick: p,
    proximityRadius: area.radius + 0.65,
    minAlienFrac: 0.4,
  });
  return true;
};
