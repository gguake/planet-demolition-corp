import type { DeviceAction } from './context.ts';

export const cryo_tower: DeviceAction = ({ entities }, pick, relocateId) =>
  relocateId === undefined ? entities.spawnDevice('cryo_tower', pick) !== null
    : entities.get(relocateId)?.kind === 'cryo_tower' && entities.relocateDevice(relocateId, pick);
