import { isCosmicDevice, requireToolStat } from '../data/index.ts';
import type { CoolingDeviceKind, DeviceKind, UpgradeLevels } from '../data/index.ts';
import type { EntityBase, EntitySystem } from './EntitySystem.ts';
import { source } from '../tools/actions/mining.ts';
import { areaDamage } from '../world/damage.ts';

export type { CoolingDeviceKind, DeviceKind } from '../data/index.ts';
export const isCoolingDevice = (kind: string): kind is CoolingDeviceKind =>
  kind === 'dyson_cooler' || kind === 'cryo_tower' || kind === 'heat_death_executor';
export function isDevice<T extends { kind: string }>(entity: T): entity is Extract<T, { kind: DeviceKind }> {
  return isCosmicDevice(entity.kind) || isCoolingDevice(entity.kind) || entity.kind === 'seismic_thumper' || entity.kind === 'nanite_hive';
}
export const deviceTool = (kind: DeviceKind) => kind === 'nanite_hive' ? 'nanite_swarm' : kind;
export interface DeviceProgress {
  free: boolean;
  focusUntil: number;
  readyAt: number;
  relocateAt: number;
  pulses: number;
  pressure: number;
  mined: number;
  advance: number;
  charge: number;
}
export const deviceProgress = (free: boolean): DeviceProgress => ({
  free, focusUntil: 0, readyAt: 0, relocateAt: 0, pulses: 0, pressure: 0, mined: 0, advance: 0, charge: 0,
});
export interface Device extends EntityBase {
  progress?: DeviceProgress;
  kind: DeviceKind;
  lastPlacedAt: number;
  nextPulse?: number;
}
export function deviceCooling(e: Device, levels: UpgradeLevels) {
  return {
    coolingKps: (e.progress && !e.progress.free ? .5 : 1) * requireToolStat(deviceTool(e.kind), 'coolingKps', levels),
    floorTempK: requireToolStat(deviceTool(e.kind), 'floorTempK', levels),
  };
}
export function deviceAura(e: Device, levels: UpgradeLevels) {
  return {
    pos: e.pos,
    floorTempK: requireToolStat(deviceTool(e.kind), 'floorTempK', levels),
    radius: requireToolStat(deviceTool(e.kind), 'auraRadius', levels),
    factor: requireToolStat(deviceTool(e.kind), 'auraTempFactor', levels),
  };
}

export function pulseDevice(sys: EntitySystem, e: Device) {
  if (e.kind !== 'seismic_thumper' && e.kind !== 'nanite_hive') return;
  const { site, levels } = sys;
  const tool = deviceTool(e.kind);
  const interval = requireToolStat(tool, 'pulseIntervalSec', levels);
  e.nextPulse ??= site.elapsedSec + interval;
  if (site.elapsedSec + 1e-9 < e.nextPulse) return;
  e.nextPulse += interval;
  const pos = { ...e.pos }, radius = requireToolStat(tool, 'aoeRadius', levels);
  const power = requireToolStat(tool, 'power', levels), damage = areaDamage(site, pos, source(site, tool));
  site.grid.forEachInSphere(pos.x, pos.y, pos.z, radius, i => damage(i, power));
  if (e.kind === 'seismic_thumper') {
    for (const a of sys.aliensInSphere(pos, radius))
      if (a.origin === 'native') a.stunnedUntil = Math.max(a.stunnedUntil, site.elapsedSec + requireToolStat(tool, 'stunSec', levels));
    site.bus.emit('seismic:pulse', { pos, radius });
  } else site.bus.emit('nanite:pulse', { pos, radius });
}
