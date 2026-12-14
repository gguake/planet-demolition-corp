import type { Action } from './context.ts';
export const entropy_inverter: Action = (ctx, pick) => ctx.entities.spawnDevice('entropy_inverter', pick) !== null;
