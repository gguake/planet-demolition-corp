import type { Action } from './context.ts';
export const nanite_swarm: Action = (ctx, pick) => ctx.entities.spawnDevice('nanite_hive', pick) !== null;
