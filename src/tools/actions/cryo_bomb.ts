import type { Action } from './context.ts';
export const cryo_bomb: Action = ({ entities }, p) => entities.armCharge('cryo_bomb', p) !== null;
