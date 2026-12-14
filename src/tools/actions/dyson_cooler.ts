import type { Action } from './context.ts';
export const dyson_cooler: Action = ({ entities }, p) => entities.spawnDevice('dyson_cooler', p) !== null;
