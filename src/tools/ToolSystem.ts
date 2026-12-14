import {
  getLicenseLevelForXp,
  getTool,
  getToolStat,
  getToolUsageCost,
  requireToolStat,
  UI_TEXT,
} from '../data/index.ts';
import type { AbductionMode, ToolId } from '../data/index.ts';
import type { EntityKind, GameEvents } from '../core/EventBus.ts';
import type { GameState } from '../core/GameState.ts';
import type { PickResult } from '../world/Picking.ts';
import { isCoolingDevice } from '../entities/Device.ts';
import type { DeviceKind } from '../entities/Device.ts';
import { ray } from './actions/context.ts';
import type { Action, ToolContext } from './actions/context.ts';
import { pickaxe } from './actions/pickaxe.ts';
import { drill } from './actions/drill.ts';
import { bomb } from './actions/bomb.ts';
import { slave_robot } from './actions/slave_robot.ts';
import { cryo_tower } from './actions/cryo_tower.ts';
import { abduction_beam } from './actions/abduction_beam.ts';
import { cryo_bomb } from './actions/cryo_bomb.ts';
import { orbital_laser } from './actions/orbital_laser.ts';
import { singularity_crusher } from './actions/singularity_crusher.ts';
import { dyson_cooler } from './actions/dyson_cooler.ts';
import { hyperspace_bypass } from './actions/hyperspace_bypass.ts';
import { seismic_thumper } from './actions/seismic_thumper.ts';
import { nanite_swarm } from './actions/nanite_swarm.ts';
import { entropy_inverter } from './actions/entropy_inverter.ts';
import { dimensional_slicer } from './actions/dimensional_slicer.ts';
import { reality_shredder } from './actions/reality_shredder.ts';
export type { ToolContext } from './actions/context.ts';
const actions: Record<ToolId, Action> = {
  pickaxe,
  drill,
  bomb,
  slave_robot,
  cryo_tower,
  abduction_beam,
  cryo_bomb,
  orbital_laser,
  singularity_crusher,
  dyson_cooler,
  hyperspace_bypass,
  seismic_thumper,
  nanite_swarm,
  entropy_inverter,
  dimensional_slicer,
  reality_shredder,
};
const placed: Partial<Record<ToolId, EntityKind>> = {
  slave_robot: 'robot',
  nanite_swarm: 'nanite_hive',
  seismic_thumper: 'seismic_thumper',
  entropy_inverter: 'entropy_inverter',
  bomb: 'bomb',
  cryo_bomb: 'cryo_bomb',
  cryo_tower: 'cryo_tower',
  dyson_cooler: 'dyson_cooler',
};
export const HOVER_MINE_TOOLS = new Set<ToolId>(['pickaxe', 'drill']);
export const relocatable = (id: ToolId): id is 'cryo_tower' | 'seismic_thumper' =>
  id === 'cryo_tower' || id === 'seismic_thumper';

export class ToolSystem {
  relocatingEntityId: number | null = null;
  relocatingKind: DeviceKind | null = null;
  cancelRelocate() {
    this.relocatingEntityId = this.relocatingKind = null;
  }
  private checkRelocation(c: ToolContext) {
    if (this.relocatingEntityId !== null && !c.entities.get(this.relocatingEntityId)) this.cancelRelocate();
  }
  isFreeRelocate(id: ToolId, pick: PickResult | null, c = this.context()) {
    if (c) this.checkRelocation(c);
    return !!c && relocatable(id) && (this.relocatingKind === id ||
      (pick?.deviceId !== undefined && c.entities.get(pick.deviceId)?.kind === id) ||
      c.entities.count(id) >= requireToolStat(id, 'maxUnits', c.levels));
  }
  selected: ToolId = 'pickaxe';
  abductionMode: AbductionMode = 'abduct';
  selectedBayKey: string | null = null;
  disabled = false;
  hovering = false;
  freeUses: Partial<Record<ToolId, number>> = {};
  private ready: Partial<Record<ToolId, number>> = {};
  private held = false;
  private clock = 0;
  private delayed: { at: number; action: () => void }[] = [];
  private state: GameState;
  private context: () => ToolContext | null;
  private notify: (id: ToolId) => void;
  constructor(state: GameState, ctx: () => ToolContext | null, notify: (id: ToolId) => void) {
    this.state = state;
    this.context = ctx;
    this.notify = notify;
  }
  select(id: ToolId) {
    if (!Object.hasOwn(actions, id) || getTool(id).unlockLicenseLevel > getLicenseLevelForXp(this.state.licenseXp))
      return false;
    this.held = false;
    this.hovering = false;
    this.cancelRelocate();
    this.selected = id;
    this.notify(id);
    return true;
  }
  setAbductionMode(mode: AbductionMode) {
    this.abductionMode = mode;
    this.context()?.site.bus.emit('beam:mode', { mode });
  }
  toggleAbductionMode() {
    this.setAbductionMode(this.abductionMode === 'abduct' ? 'deploy' : 'abduct');
  }
  selectBaySpecies(key: string | null) {
    this.selectedBayKey = key;
  }
  cooldownRemaining(id: ToolId) {
    return Math.max(0, (this.ready[id] ?? 0) - this.clock);
  }
  private interval(id: ToolId) {
    const levels = this.state.upgradeLevels;
    if (id === 'pickaxe') return 1 / requireToolStat(id, 'swingsPerSec', levels);
    if (id === 'orbital_laser' || id === 'reality_shredder') return 1 / requireToolStat(id, 'ticksPerSec', levels);
    return getToolStat(id, 'cooldownSec', levels) ?? 0;
  }
  cooldownRatio(id: ToolId) {
    const interval = this.interval(id) || (relocatable(id) ? 0.5 : 0);
    return interval ? Math.min(1, this.cooldownRemaining(id) / interval) : 0;
  }
  placedCount(id: ToolId) {
    const kind = placed[id];
    return kind ? (this.context()?.entities.count(kind) ?? 0) : 0;
  }
  resetCooldowns() {
    this.ready = {};
  }
  reset() {
    this.cancelRelocate();
    this.resetCooldowns();
    this.delayed = [];
    this.freeUses = {};
    this.held = this.hovering = this.disabled = false;
    this.clock = 0;
  }
  later(delay: number, action: () => void) {
    this.delayed.push({ at: this.clock + delay, action });
  }
  use(p: PickResult | null, c = this.context()) {
    const id = this.selected;
    if (!c) return false;
    this.checkRelocation(c);
    const { site } = c,
      def = getTool(id);
    const refuse = (reason: GameEvents['tool:refused']['reason']) => {
      site.bus.emit('tool:refused', { toolId: id, reason });
      if (reason === 'credits') site.bus.emit('toast', { textKo: UI_TEXT.notEnoughCredits, tone: 'bad' });
      return false;
    };
    if (def.unlockLicenseLevel > getLicenseLevelForXp(this.state.licenseXp)) return refuse('locked');
    if (this.disabled) return refuse('disabled');
    if (p?.deviceId !== undefined) {
      if (!relocatable(id) || c.entities.get(p.deviceId)?.kind !== id) return refuse('no_target');
      if (this.relocatingEntityId === p.deviceId) this.cancelRelocate();
      else {
        this.relocatingEntityId = p.deviceId;
        this.relocatingKind = id;
      }
      return true;
    }
    if (p && (p.isUnfrozenGas || (p.entityId === undefined && site.grid.isUnfrozenGas(p.index))) &&
        !isCoolingDevice(id) && id !== 'cryo_bomb') return refuse('no_target');
    if (this.cooldownRemaining(id) > 1e-8) return refuse('cooldown');
    const allowAlienHit = !placed[id] && !(id === 'abduction_beam' && this.abductionMode === 'deploy');
    if (!p || (site.grid.isEmpty(p.index) && !(allowAlienHit && p.entityId !== undefined)))
      return refuse('no_target');
    if (relocatable(id) && this.isFreeRelocate(id, p, c)) {
      const auto = this.relocatingEntityId === null;
      const target = this.relocatingEntityId ?? c.entities.oldestDevice(id)?.id;
      const move = id === 'cryo_tower' ? cryo_tower : seismic_thumper;
      if (target === undefined || !move(c, p, target)) return refuse('no_target');
      this.cancelRelocate();
      this.ready[id] = this.clock + (getToolStat(id, 'cooldownSec', c.levels) ?? 0.5);
      const textKo = id === 'cryo_tower'
        ? auto ? UI_TEXT.cryoAutoRelocatedToast : UI_TEXT.cryoRelocatedToast
        : auto ? UI_TEXT.seismicAutoRelocatedToast : UI_TEXT.seismicRelocatedToast;
      site.bus.emit('toast', { textKo, tone: 'good' });
      return true;
    }
    const free = (this.freeUses[id] ?? 0) > 0;
    const cost = free ? 0 : getToolUsageCost(id, this.state.upgradeLevels, site.effectiveCostMult);
    if (this.state.credits < cost) {
      this.held = false;
      return refuse('credits');
    }
    const perTick = def.costKind === 'per_tick';
    if (perTick && cost) this.charge(site, cost);
    if (!actions[id](c, p)) {
      return refuse(placed[id] ? 'limit' : 'no_target');
    }
    if (def.costKind !== 'free') site.tally.consumablesUsed++;
    if (free) this.freeUses[id] = (this.freeUses[id] ?? 1) - 1;
    if (!perTick && cost) this.charge(site, cost);
    this.ready[id] = this.clock + this.interval(id);
    site.bus.emit('tool:used', { toolId: id, index: p.index, cost, point: p.point, direction: ray(c, p) });
    return true;
  }
  private charge(site: ToolContext['site'], cost: number) {
    this.state.credits -= cost;
    site.tally.consumableSpend += cost;
    site.bus.emit('credits:changed', { credits: this.state.credits, delta: -cost, reason: 'consumable' });
  }
  pointerDown(p: PickResult | null) {
    this.held = !!p && getTool(this.selected).inputMode !== 'place' && this.selected !== 'dimensional_slicer';
    return this.use(p);
  }
  get firingHold() {
    return this.held && !this.disabled && (this.selected === 'reality_shredder' || this.selected === 'orbital_laser');
  }
  get firingLaser() {
    return this.held && !this.disabled && this.selected === 'orbital_laser';
  }
  pointerUp() {
    if (this.firingHold) this.context()?.site.bus.emit('tool:released', { toolId: this.selected });
    this.held = false;
  }
  update(context: ToolContext, dt: number, p: PickResult | null) {
    this.clock += dt;
    const due = this.delayed.filter((a) => a.at <= this.clock + 1e-9);
    this.delayed = this.delayed.filter((a) => a.at > this.clock + 1e-9);
    for (const a of due) a.action();
    const autoMine = this.hovering && HOVER_MINE_TOOLS.has(this.selected);
    const hasTarget = !!p && !p.isUnfrozenGas && p.deviceId === undefined && (!context.site.grid.isEmpty(p.index) || p.entityId !== undefined);
    if ((this.held || (autoMine && hasTarget)) && p && this.cooldownRemaining(this.selected) <= 1e-8 && !this.disabled) {
      const dueAt = this.ready[this.selected] ?? this.clock;
      if (this.use(p, context))
        this.ready[this.selected] = Math.max(this.clock - dt, dueAt) + this.interval(this.selected);
    }
  }
}
