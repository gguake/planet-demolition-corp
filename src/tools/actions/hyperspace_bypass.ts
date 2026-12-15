import { BYPASS_PREVIEW_SEC } from '../../data/index.ts';
import { areaDamage } from '../../world/damage.ts';
import { source } from './mining.ts';
import { stats, ray, hitCells } from './context.ts';
import type { Action } from './context.ts';
export const hyperspace_bypass: Action = (ctx, p) => {
  const { site } = ctx,
    stat = stats(ctx, 'hyperspace_bypass'),
    dir = ray(ctx, p);
  const width = stat('corridorHalfWidth'),
    power = stat('power'),
    damage = areaDamage(site, p.point, source(site, 'hyperspace_bypass'));
  ctx.later(BYPASS_PREVIEW_SEC, () => {
    const cells = new Set<number>();
    site.grid.forEachInCorridor(p.point, dir, width, (i) => {
      cells.add(i);
      damage(i, power);
    });
    hitCells(ctx, cells, power, { toolId: 'hyperspace_bypass',
      bypass: true,
      pick: p,
      corridorDir: dir,
      corridorHalfWidth: width,
      minAlienFrac: 1,
    });
  });
  return true;
};
