import type { Action } from './context.ts';
export const slave_robot: Action = ({ entities }, p) => entities.spawnRobot(p) !== null;
