import {
  isCosmicDevice,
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
import { excavate, hammer, lance, menagerie } from './actions/cosmic.ts';
import { toolAccess } from '../core/progression.ts';
import { acceptsGas } from '../world/damage.ts';
import { distance } from '../world/Surface.ts';
import type { CosmicDeviceKind } from '../data/cosmicTools.ts';
const place = (id: CosmicDeviceKind): Action => (ctx, pick) => ctx.entities.spawnDevice(id, pick) !== null;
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
  stellar_excavator: excavate,
  nova_lance: lance,
  crunch_hammer: hammer,
  cosmic_menagerie: menagerie,
  von_neumann_union: place('von_neumann_union'),
  quasar_rig: place('quasar_rig'),
  vacuum_collapse_post: place('vacuum_collapse_post'),
  heat_death_executor: place('heat_death_executor'),
};
const placed: Partial<Record<ToolId, EntityKind>> = {
  slave_robot: 'robot',
  nanite_swarm: 'nanite_hive',
  seismic_thumper: 'seismic_thumper',
  von_neumann_union: 'von_neumann_union',
  quasar_rig: 'quasar_rig',
  vacuum_collapse_post: 'vacuum_collapse_post',
  heat_death_executor: 'heat_death_executor',
  bomb: 'bomb',
  cryo_bomb: 'cryo_bomb',
  cryo_tower: 'cryo_tower',
  dyson_cooler: 'dyson_cooler',
};
export const HOVER_MINE_TOOLS = new Set<ToolId>(['pickaxe', 'drill']);
export const relocatable = (id: ToolId): id is 'cryo_tower' | 'seismic_thumper' | CosmicDeviceKind => isCosmicDevice(id) ||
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
      (isCosmicDevice(id) && this.placedCount(id) > 0 &&
        this.state.credits < getToolUsageCost(id, c.levels, c.site.effectiveCostMult)) ||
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
  private chargeStart = 0;
  private autoStruck = false;
  private lastPick: PickResult | null = null;
  private spin = 0;
  private spinAt = 0;
  private spinTarget: PickResult | null = null;
  get chargeRatio() {
    return this.held && this.selected === 'crunch_hammer'
      ? Math.min(1, (this.clock - this.chargeStart) / requireToolStat(this.selected, 'chargeSec', this.state.upgradeLevels)) : 0;
  }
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
    if (!Object.hasOwn(actions, id) || toolAccess(id, this.state, this.context()?.site.template.tier ?? null) !== 'usable')
      return false;
    this.held = false;
    this.hovering = false;
    this.cancelRelocate();
    this.selected = id;
    this.notify(id);
    return true;
  }
  setAbductionMode(mode: AbductionMode) {
    this.held = false;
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
    const slow = this.context()?.entities.ecology?.slowdown ?? 1;
    if (id === 'nova_lance') return slow*requireToolStat(id,'cooldownSec',levels);
    if (id === 'stellar_excavator') return slow / (requireToolStat(id, 'swingsPerSec', levels) * (1 + this.spin));
    if (id === 'pickaxe') return 1 / requireToolStat(id, 'swingsPerSec', levels);
    if (id === 'orbital_laser') return 1 / requireToolStat(id, 'ticksPerSec', levels);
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
    this.clock = this.spin = this.spinAt = 0;
    this.spinTarget = this.lastPick = null;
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
    if (toolAccess(id, this.state, site.template.tier) !== 'usable') return refuse('locked');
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
        !acceptsGas(site, id) && !isCoolingDevice(id) && id !== 'cryo_bomb') return refuse('no_target');
    if (this.cooldownRemaining(id) > 1e-8) return refuse('cooldown');
    const allowAlienHit = !placed[id] && !(id === 'abduction_beam' && this.abductionMode === 'deploy');
    if (!p || (site.grid.isEmpty(p.index) && !(allowAlienHit && p.entityId !== undefined)))
      return refuse('no_target');
    if (isCosmicDevice(id) && this.placedCount(id) && this.isFreeRelocate(id, p, c)) {
      const unit = this.relocatingEntityId ?? c.entities.all().filter(e => e.kind === id)
        .sort((a, b) => distance(a.pos, p.point) - distance(b.pos, p.point))[0]?.id;
      if (!unit || !c.entities.relocateDevice(unit, p, c)) return refuse('no_target');
      this.cancelRelocate();
      this.ready[id] = this.clock + .25;
      return true;
    }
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
    const cost = free || this.placedCount(id) < (def.freeUnits ?? 0) ? 0 : getToolUsageCost(id, this.state.upgradeLevels, site.effectiveCostMult);
    if (this.state.credits < cost) {
      this.held = false;
      return refuse('credits');
    }
    const perTick = def.costKind === 'per_tick';
    if (perTick && cost) this.charge(site, cost);
    if (id === 'stellar_excavator') {
      const same = this.spinTarget && distance(p.point, this.spinTarget.point) <= 8;
      this.spin = same ? Math.min(requireToolStat(id, 'spinupMaxPct', c.levels), this.spin + .08) :
        Math.max(0, this.spin - (this.clock - this.spinAt));
      this.spinAt = this.clock;
      this.spinTarget = p;
    }
    if (!(id === 'crunch_hammer' && this.held ? hammer(c, p, this.clock - this.chargeStart) : actions[id](c, p))) {
      return refuse(placed[id] ? 'limit' : 'no_target');
    }
    if (def.costKind !== 'free' && (!def.freeUnits || cost)) site.tally.consumablesUsed++;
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
    this.held = !!p && getTool(this.selected).inputMode !== 'place' && !(this.selected === 'cosmic_menagerie' && this.abductionMode === 'deploy');
    this.lastPick = p;
    this.autoStruck = false;
    this.chargeStart = this.clock;
    if (this.selected === 'crunch_hammer') return this.held;
    return this.use(p);
  }
  get firingHold() {
    return this.held && !this.disabled && this.selected === 'orbital_laser';
  }
  get firingLaser() {
    return this.held && !this.disabled && this.selected === 'orbital_laser';
  }
  pointerUp(cancel = false) {
    if (!cancel && this.held && this.selected === 'crunch_hammer' &&
        (!this.autoStruck || this.clock - this.chargeStart > .18)) this.use(this.lastPick);
    if (this.firingHold) this.context()?.site.bus.emit('tool:released', { toolId: this.selected });
    this.held = false;
  }
  update(context: ToolContext, dt: number, p: PickResult | null) {
    this.clock += dt;
    if (context.entities.ecology) context.entities.ecology.aim = p?.point ?? null;
    const due = this.delayed.filter((a) => a.at <= this.clock + 1e-9);
    this.delayed = this.delayed.filter((a) => a.at > this.clock + 1e-9);
    for (const a of due) a.action();
    if (this.held && this.selected === 'cosmic_menagerie') {
      if (p && !this.disabled) context.entities.ecology?.tether(p.point,p.entityId);
      return;
    }
    if (this.held && this.selected === 'crunch_hammer') {
      this.lastPick = p;
      if (p && this.chargeRatio >= 1) {
        this.autoStruck = this.use(p, context);
        this.chargeStart = this.clock;
      }
      return;
    }
    if (this.spin && (!this.held || !p || this.spinTarget && distance(this.spinTarget.point, p.point) > 8))
      this.spin = Math.max(0, this.spin - dt * requireToolStat('stellar_excavator', 'spinupMaxPct', context.levels));
    const autoMine = this.hovering && HOVER_MINE_TOOLS.has(this.selected);
    const hasTarget = !!p && !p.isUnfrozenGas && p.deviceId === undefined && (!context.site.grid.isEmpty(p.index) || p.entityId !== undefined);
    if ((this.held || (autoMine && hasTarget)) && p && this.cooldownRemaining(this.selected) <= 1e-8 && !this.disabled) {
      const dueAt = this.ready[this.selected] ?? this.clock;
      if (this.use(p, context))
        this.ready[this.selected] = Math.max(this.clock - dt, dueAt) + this.interval(this.selected);
    }
  }
}
