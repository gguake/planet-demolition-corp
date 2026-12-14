import type { Action } from './context.ts';
export const cryo_tower: Action = ({ entities }, p) => entities.spawnDevice('cryo_tower', p) !== null;
