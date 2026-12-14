import type { Action } from './context.ts';
export const seismic_thumper: Action = (ctx, pick) => ctx.entities.spawnDevice('seismic_thumper', pick) !== null;
