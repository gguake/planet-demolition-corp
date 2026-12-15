import { swing } from './mining.ts';
import { hitCells, stats } from './context.ts';
import type { Action } from './context.ts';
export const pickaxe: Action = (ctx, p) => {
  const cells = p.index >= 0 ? new Set([p.index]) : new Set<number>();
  hitCells(ctx, cells, stats(ctx, 'pickaxe')('power'), { toolId: 'pickaxe',
    pick: p,
    proximityRadius: 1.05,
    minAlienFrac: 0.25,
  });
  if (p.entityId === undefined && p.index >= 0 && !ctx.site.grid.isEmpty(p.index)) swing(ctx.site, p.index);
  return true;
};
