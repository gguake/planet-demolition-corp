import type { Action } from './context.ts';
export const bomb: Action = ({ entities }, p) => entities.armCharge('bomb', p) !== null;
