import type { DeviceAction } from './context.ts';

export const seismic_thumper: DeviceAction = ({ entities }, pick, relocateId) =>
  relocateId === undefined ? entities.spawnDevice('seismic_thumper', pick) !== null
    : entities.get(relocateId)?.kind === 'seismic_thumper' && entities.relocateDevice(relocateId, pick);
