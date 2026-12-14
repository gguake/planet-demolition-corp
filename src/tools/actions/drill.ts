import { applyDamage } from '../../world/damage.ts';
import { direction } from '../../world/Surface.ts';
import { hitCells, stats } from './context.ts';
import type { Action } from './context.ts';
import { source } from './mining.ts';
export const drill: Action = (ctx, p) => {
  const { site } = ctx,
    origin = p.index >= 0 && !site.grid.isEmpty(p.index) ? site.grid.worldOf(p.index) : p.point,
    stat = stats(ctx, 'drill'),
    power = stat('power');
  const axis =
    site.template.structure.kind === 'single' ? direction(origin, site.gravityCenterAt(origin)) : ctx.camera.forward;
  const cells = new Set<number>(),
    src = source(site, 'drill');
  site.grid.forEachInCylinder(origin, axis, stat('aoeRadius'), stat('depth'), (i) => {
    cells.add(i);
    applyDamage(site, i, power, src);
  });
  hitCells(ctx, cells, power, {
    pick: p,
    proximityRadius: stat('aoeRadius') + 0.65,
    minAlienFrac: 0.4,
  });
  return true;
};
