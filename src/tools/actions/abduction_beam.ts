import { stats } from './context.ts';
import type { Action } from './context.ts';
export const abduction_beam: Action = (ctx, p) =>
  ctx.abductionMode === 'abduct'
    ? ctx.entities.abduct(p.point, stats(ctx, 'abduction_beam')('beamRadius'))
    : ctx.entities.deploy(ctx.selectedBayKey, ctx.site.grid.worldOf(p.index));
