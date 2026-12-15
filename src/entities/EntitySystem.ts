import { CosmicEcology, factor, has } from './CosmicEntity.ts';
import { evolvedYield } from './Evolved.ts';
import { BIO_TOO_BIG } from '../data/aliens.ts';
import type { AuraEmitter } from '../world/Thermal.ts';
import { isCosmicDevice } from '../data/cosmicTools.ts';
import { focusDevice, runCosmicDevice } from '../tools/actions/cosmic.ts';
import { deviceProgress } from './Device.ts';
import { canHarm } from './harm.ts';
import type { HarmCause } from './harm.ts';
import { bioSoft } from '../data/bio.ts';
import {
  getToolUsageCost, resolveAlienComfortTemp, MIN_TEMPERATURE_K, MAX_ALIENS_PER_SITE, GLOBAL_BASE_STATS, getToolStat,
  MAX_SPEECH_BUBBLES,
  DYSON_HOVER_HEIGHT,
  MAX_CHAIN_DEPTH,
  requireToolStat,
  ROBOT_SPEECH,
  ROBOT_STUN_SEC,
  SPEECH_BUBBLE_DURATION_SEC,
  SPEECH_BUBBLE_MIN_INTERVAL_SEC,
  speciesStackKey,
} from '../data/index.ts';
import type { AlienSpecies, CoolingSource, MaterialState, UpgradeLevels } from '../data/index.ts';
import type { EntityKind, GameEvents } from '../core/EventBus.ts';
import { bayKey, baySlots, GameState } from '../core/GameState.ts';
import type { SavedEntity } from '../core/GameState.ts';
import { mulberry32 } from '../core/rng.ts';
import type { Vec3 } from '../core/rng.ts';
import type { ToolContext } from '../tools/actions/context.ts';
import type { PickResult } from '../world/Picking.ts';
import { distance, isExposed, land, nearestStandable, offset, settle } from '../world/Surface.ts';
import type { SurfacePose } from '../world/Surface.ts';
import type { Site } from '../world/Site.ts';
import { disasterResponse, dying, civilian, workFactor, behavior, blink, ignite, traitsOf, updateAlien } from './Alien.ts';
import type { Alien } from './Alien.ts';
import { updateRobot } from './Robot.ts';
import type { Robot } from './Robot.ts';
import { deviceAura, deviceCooling, deviceTool, isCoolingDevice, isDevice, pulseDevice } from './Device.ts';
import type { Device, DeviceKind } from './Device.ts';
import { detonate, triggerCharge } from './Charge.ts';
import type { Charge, ChargeKind } from './Charge.ts';

export interface EntityBase extends SurfacePose {
  id: number;
  kind: EntityKind;
  scale: number;
  lastSwing: number;
  speakAt: number;
}
export type Entity = Alien | Robot | Device | Charge;
export class EntitySystem {
  readonly ecology: CosmicEcology | null;
  readonly site: Site;
  readonly state: GameState;
  readonly rng: () => number;
  private actors = new Map<number, Entity>();
  private sequence = 0;
  private recentLines = new Map<string, number>();
  private speechExpires: number[] = [];
  robotSpeed = 1;
  robotsDisabled = false;
  constructor(site: Site, state: GameState, skipNativeSpawn = false) {
    this.site = site;
    this.state = state;
    this.rng = mulberry32(site.seed ^ 0xdecaf);
    this.ecology = site.template.tier >= 6 ? new CosmicEcology(this, !skipNativeSpawn) : null;
    site.localYield = i => this.ecology ? evolvedYield(this.ecology,site.grid.worldOf(i),site.grid.materialDef(i)?.category === 'exotic') :
      this.localYield(site.grid.worldOf(i));
    site.disturb = pos => {
      if (site.disasterStage() !== 1) return;
      for (const a of this.actors.values()) {
        if (a.kind !== 'alien' || a.origin !== 'native' || !civilian(a) || distance(pos, a.pos) > 5) continue;
        a.fleeUntil = Math.max(a.fleeUntil, site.elapsedSec + 3.5);
        a.fleeFrom = { ...pos };
        a.fleeTarget = -1;
      }
    };
    site.brittleAt = i => {
      let frost = 0;
      for (const a of this.ecology?.workers ?? []) if (distance(site.grid.worldOf(i),a.pos) <= 7)
        frost = Math.max(frost,.1*factor(a,'frost_mite'));
      for (const e of this.actors.values())
        if (e.kind === 'heat_death_executor' && distance(site.grid.worldOf(i), e.pos) <= requireToolStat(e.kind, 'auraRadius', this.levels))
          return frost + requireToolStat(e.kind, 'brittlePct', this.levels);
      return frost;
    };
    site.auditDamage = i => this.auditAt(site.grid.worldOf(i));
    if (!skipNativeSpawn && site.species)
      for (const pos of site.meta.nativeSpawns) this.spawnAlien(site.species, 'native', pos);
  }
  get levels() {
    return this.state.upgradeLevels;
  }
  all() {
    return [...this.actors.values()];
  }
  get(id: number) {
    return this.actors.get(id);
  }
  aliens() {
    return this.all().filter((e): e is Alien => e.kind === 'alien');
  }
  count(kind: EntityKind) {
    let n = 0;
    for (const e of this.actors.values()) if (e.kind === kind) n++;
    return n;
  }
  aliensInSphere(p: Vec3, r: number) {
    return this.aliens().filter((e) => distance(p, e.pos) <= r);
  }
  private auditAt(pos: Vec3) {
    let factor = 1;
    for (const a of this.aliens()) {
      const b = behavior(a, 'clerk');
      if (a.origin === 'native' && b && a.stunnedUntil <= this.site.elapsedSec && distance(pos, a.pos) <= b.auraRadius) {
        factor = Math.min(factor, b.nativeAuditTaxMult);
        this.say(a, ['쾅. 반려. 사전 신고 미제출.', '서류 미비. 타격 30% 감액.']);
      }
    }
    return factor;
  }
  // The leech catalog supplies its bonus chance but has no local range.
  get bioEfficiency() {
    return requireToolStat('abduction_beam', 'efficiencyMult', this.levels) * this.site.buffs.policyStats.alienEffMult;
  }
  private static readonly leechYieldRadius = 4;
  private localYield(pos: Vec3) {
    let duplicate = 0, bonus = 0;
    for (const a of this.aliens()) {
      if (a.origin !== 'deployed' || a.swellUntil) continue;
      const quantum = behavior(a, 'quantum'), leech = behavior(a, 'leech');
      if (quantum && distance(pos, a.pos) <= quantum.blinkRadius) duplicate += quantum.duplicateOreChance * workFactor(a) * bioSoft(this.bioEfficiency, .5);
      if (leech && distance(pos, a.pos) <= EntitySystem.leechYieldRadius) bonus += leech.bonusExoticChance * workFactor(a) * this.bioEfficiency;
    }
    const units = duplicate > 0 && this.rng() < Math.min(.15, duplicate) ? 2 : 1;
    return { credits: units * (1 + bonus), units };
  }
  chronoSpeed(pos: Vec3) {
    let slow = 1, boost = 1;
    for (const a of this.aliens()) {
      const b = behavior(a, 'chrono');
      if (!b || a.stunnedUntil > this.site.elapsedSec || distance(pos, a.pos) > b.auraRadius) continue;
      if (a.origin === 'native') slow = Math.min(slow, b.nativeSlowFactor);
      else boost = Math.max(boost, 1 + (b.deployedSpeedBoost - 1) * workFactor(a));
    }
    return slow * boost;
  }
  clerkBonuses() {
    let xp = 0, reward = 0;
    for (const a of this.aliens()) {
      const b = behavior(a, 'clerk');
      if (!b || a.origin !== 'deployed' || a.swellUntil) continue;
      xp = Math.min(b.maxXpBonus, xp + b.xpBonusPerUnit * workFactor(a) * bioSoft(this.bioEfficiency, .5));
      reward = Math.min(b.maxRewardBonus, reward + b.rewardBonusPerUnit * workFactor(a) * bioSoft(this.bioEfficiency, .5));
    }
    for (const a of this.ecology?.workers ?? []) {
      const f = factor(a,'bureaucrat_crab')*bioSoft(this.bioEfficiency,.5);
      xp = Math.min(.2,xp+.04*f);
      reward = Math.min(.15,reward+.03*f);
    }
    return { xp, reward };
  }
  private base(index: number, pos: Vec3): EntityBase {
    return {
      id: ++this.sequence,
      kind: 'robot',
      pos: { ...pos },
      up: { x: 0, y: 1, z: 0 },
      supportIndex: index,
      scale: 1,
      movement: 0,
      moving: false,
      stepTarget: -1,
      stepFrom: { ...pos },
      stepTo: { ...pos },
      stepUpFrom: { x: 0, y: 1, z: 0 },
      stepUpTo: { x: 0, y: 1, z: 0 },
      stepProgress: 0,
      lastSupport: -1,
      facing: { x: 0, y: 0, z: 1 },
      lastSwing: -100,
      speakAt: 0,
    };
  }
  private add(e: Entity) {
    this.actors.set(e.id, e);
    if (e.kind === 'alien' && e.origin === 'deployed' && behavior(e, 'clerk')) this.site.hasDeployedCrab = true;
    this.site.bus.emit('entity:spawned', { id: e.id, kind: e.kind });
    return e.id;
  }
  remove(e: Entity, reason: GameEvents['entity:removed']['reason']) {
    if (!this.actors.delete(e.id)) return;
    if (e.kind === 'alien' && e.origin === 'native' && reason === 'killed') {
      const hoarder = behavior(e, 'hoarder');
      if (hoarder && !e.bred) this.bounty(hoarder.killBounty);
    }
    if (e.kind === 'alien' && e.origin === 'deployed' && behavior(e, 'clerk'))
      this.site.hasDeployedCrab = this.clerkBonuses().xp > 0;
    if (isCoolingDevice(e.kind) || e.kind === 'alien') this.refreshAuras();
    this.site.bus.emit('entity:removed', {
      id: e.id,
      kind: e.kind,
      reason,
      thermalCause: reason === 'thermal' && e.kind === 'alien' && e.thermalState !== 'ok' ? e.thermalState : undefined,
      pos: { ...e.pos },
      colorHex: e.kind === 'alien' ? e.traits[0].colorHex : undefined,
    });
  }
  say(e: EntityBase, lines: readonly string[]) {
    const t = this.site.elapsedSec;
    if (t < e.speakAt) return;
    const actor = this.get(e.id);
    if (actor?.kind === 'alien' && dying(actor)) lines = actor.traits[0].speech.dying;
    this.speechExpires = this.speechExpires.filter((exp) => exp > t);
    if (this.speechExpires.length >= MAX_SPEECH_BUBBLES) return;
    const available = lines.filter(line => (this.recentLines.get(line) ?? -Infinity) + 3 <= t);
    if (!available.length) return;
    const textKo = available[Math.floor(this.rng() * available.length)];
    this.recentLines.set(textKo, t);
    this.speechExpires.push(t + SPEECH_BUBBLE_DURATION_SEC);
    const cadence = actor?.kind === 'alien' ? disasterResponse(actor, this.site.disasterStage()).speech : 1;
    e.speakAt = t + (SPEECH_BUBBLE_MIN_INTERVAL_SEC + this.rng() * SPEECH_BUBBLE_DURATION_SEC) * cadence;
    this.site.bus.emit('speech', { entityId: e.id, textKo });
  }
  spawnRobot(p: PickResult) {
    const at = isExposed(this.site, p.index) ? p.index : nearestStandable(this.site, p.point, () => true, 3);
    if (at < 0) return null;
    if (this.count('robot') >= requireToolStat('slave_robot', 'maxUnits', this.levels)) return null;
    const e: Robot = {
      ...this.base(at, p.point),
      kind: 'robot',
      nextSwing: this.site.elapsedSec + requireToolStat('slave_robot', 'swingIntervalSec', this.levels),
      stunnedUntil: 0,
      target: -1,
      path: [],
      pathRev: -1,
      noTargetRev: -1,
      spreadRev: -1,
      spreadCheckAt: 0,
    };
    land(this.site, e, at);
    this.add(e);
    this.say(e, ROBOT_SPEECH.deployed);
    return e.id;
  }
  oldestDevice(kind: DeviceKind) {
    let oldest: Device | undefined;
    for (const e of this.actors.values())
      if (isDevice(e) && e.kind === kind && (!oldest || e.lastPlacedAt < oldest.lastPlacedAt)) oldest = e;
    return oldest;
  }
  private anchor(e: Device, p: PickResult) {
    const g = this.site.grid;
    if (g.isEmpty(p.index) || p.deviceId !== undefined) return false;
    const gas = g.isUnfrozenGas(p.index) || p.isUnfrozenGas;
    if (gas && !isCoolingDevice(e.kind) && !isCosmicDevice(e.kind)) return false;
    e.supportIndex = gas && !isCosmicDevice(e.kind) ? -1 : p.index;
    e.up = { ...p.normal };
    e.pos = gas ? { ...p.point } : offset(g.worldOf(p.index), e.up, e.kind === 'dyson_cooler' ? 0.5 + DYSON_HOVER_HEIGHT : 0.5);
    e.lastPlacedAt = this.site.elapsedSec;
    e.stepTarget = -1;
    e.stepProgress = 0;
    return true;
  }
  relocateDevice(id: number, p: PickResult, ctx?: ToolContext) {
    const e = this.get(id);
    if (!e || !isDevice(e) || (!isCosmicDevice(e.kind) && e.kind !== 'seismic_thumper' && e.kind !== 'cryo_tower') || !this.anchor(e, p)) return false;
    const t = this.site.elapsedSec;
    // Equal timestamps (including pre-upgrade saves) rotate in placement order.
    this.actors.delete(id);
    this.actors.set(id, e);
    if (e.progress && ctx) focusDevice(ctx, e);
    if (e.kind === 'seismic_thumper') {
      const interval = requireToolStat(e.kind, 'pulseIntervalSec', this.levels);
      e.nextPulse = Math.max(e.nextPulse ?? t + interval, t + Math.min(0.6, interval * 0.5));
    } else this.refreshAuras();
    this.site.bus.emit('device:relocated', {
      id, kind: e.kind, pos: { ...e.pos }, up: { ...e.up },
      radius: requireToolStat(e.kind, isCoolingDevice(e.kind) ? 'auraRadius' : e.kind === 'quasar_rig' ? 'shaftRadius' : 'aoeRadius', this.levels),
    });
    return true;
  }
  spawnDevice(kind: DeviceKind, p: PickResult) {
    if (this.count(kind) >= requireToolStat(deviceTool(kind), 'maxUnits', this.levels)) return null;
    const e: Device = { ...this.base(p.index, p.point), kind, lastPlacedAt: this.site.elapsedSec };
    if (!this.anchor(e, p)) return null;
    if (isCosmicDevice(kind)) e.progress = deviceProgress(!this.count(kind));
    const interval = getToolStat(deviceTool(kind), 'pulseIntervalSec', this.levels);
    if (interval) e.nextPulse = this.site.elapsedSec + interval;
    this.add(e);
    this.refreshAuras();
    return e.id;
  }
  armCharge(kind: ChargeKind, p: PickResult) {
    if (this.count(kind) >= requireToolStat(kind, 'maxArmed', this.levels)) return null;
    const gas = this.site.grid.isUnfrozenGas(p.index) || p.isUnfrozenGas;
    if (gas && kind !== 'cryo_bomb') return null;
    const pos = gas ? { ...p.point } : offset(this.site.grid.worldOf(p.index), p.normal, 1);
    return this.add({
      ...this.base(gas ? -1 : p.index, pos),
      kind,
      up: { ...p.normal },
      detonateAt: this.site.elapsedSec + requireToolStat(kind, 'fuseSec', this.levels),
      chainDepth: 0,
    });
  }
  spawnAlien(species: AlienSpecies, origin: Alien['origin'], pos: Vec3, bred = false) {
    if (this.count('alien') >= MAX_ALIENS_PER_SITE) return null;
    const cap = GLOBAL_BASE_STATS.bayCapacity + this.site.buffs.policyStats.deployedCapAdd;
    if (origin === 'deployed' && this.aliens().filter(a => a.origin === 'deployed').length >= cap) return null;
    const g = this.site.grid;
    let i = g.voxelAtWorld(pos.x, pos.y, pos.z);
    if (!isExposed(this.site, i)) i = nearestStandable(this.site, pos, () => true, g.size * 2);
    if (i < 0) return null;
    const traits = traitsOf(species),
      baseSize = Math.max(...traits.map((t) => t.stats.sizeVoxels)),
      maxHp = Math.max(...traits.map((t) => t.stats.hp)) * (origin === 'deployed' ? this.bioEfficiency : 1);
    const e: Alien = {
      ...this.base(i, pos),
      kind: 'alien',
      species, bred,
      origin,
      traits,
      ...resolveAlienComfortTemp(traits, this.site.initialTempK, origin, MIN_TEMPERATURE_K),
      thermalStressSec: 0, thermalState: 'ok',
      scale: baseSize,
      baseSize,
      hp: maxHp,
      maxHp,
      stunnedUntil: 0,
      hurtAt: -100,
      speed: traits.reduce((n, t) => n + t.stats.moveSpeed, 0) / traits.length,
      meals: 0,
      prey: -1,
      eatSince: 0,
      frenzyUntil: 0,
      swellUntil: 0,
      fleeUntil: 0,
      fleeFrom: { ...pos },
      fleeTarget: -1,
      bites: 0,
      chainDepth: 0,
      target: -1,
      path: [],
      pathRev: -1,
      noTargetRev: -1,
      spreadRev: -1,
      spreadCheckAt: 0,
      next: {},
      home: g.worldOf(i),
    };
    const eff = origin === 'deployed' ? requireToolStat('abduction_beam', 'efficiencyMult', this.levels) * this.site.buffs.policyStats.alienEffMult : 1;
    const divider = behavior(e, 'divider');
    if (divider) e.next.divider = this.site.elapsedSec + divider.mitosisIntervalSec / bioSoft(eff, .5);
    if (e.origin === 'deployed' && behavior(e, 'exploder')) e.next.exploder = this.site.elapsedSec + 18;
    const thumper = behavior(e, 'thumper');
    if (thumper) e.next.thumper = this.site.elapsedSec + thumper.thumpIntervalSec;
    for (const trait of traits)
      if (!this.state.seenAlienTraits.includes(trait.id)) this.state.seenAlienTraits.push(trait.id);
    land(this.site, e, i);
    this.add(e);
    if (origin === 'deployed') this.say(e, traits[0].speech.deployed);
    return e.id;
  }
  bounty(base: number) {
    const delta = base * this.site.template.siteCostMult;
    this.state.credits += delta;
    this.site.bus.emit('credits:changed', { credits: this.state.credits, delta, reason: 'bounty' });
  }
  bayChanged() {
    this.site.bus.emit('bay:changed', { used: this.state.bayUsed, capacity: this.state.bayCapacity });
  }
  get freeBerths() {
    const reserved = this.aliens().reduce((sum, e) => sum + (e.origin === 'deployed' && !e.bred ? baySlots(e.species) : 0), 0);
    return this.state.bayCapacity - this.state.bayUsed - reserved - (this.ecology?.reserved ?? 0);
  }
  abduct(p: Vec3, r: number) {
    let changed = false;
    for (const a of this.aliensInSphere(p, r)) {
      if (a.bred) {
        this.remove(a, 'abducted');
        this.site.bus.emit('toast', { textKo: '출생신고 누락(분열 증식 개체)으로 수용소 인수가 거부되었습니다.', tone: 'bad' });
        changed = true;
        continue;
      }
      if (
        a.swellUntil ||
        (a.origin === 'native' && baySlots(a.species) > this.freeBerths) ||
        !this.state.addToBay(a.origin === 'native' ? { ...a.species, originTier: this.site.template.tier } : a.species)
      )
        continue;
      this.say(a, a.traits[0].speech.abducted);
      if (a.origin === 'native') {
        this.state.stats.aliensAbducted++;
        this.bounty(a.traits[0].stats.captureBounty);
      }
      this.site.tally.abducted++;
      this.remove(a, 'abducted');
      changed = true;
    }
    if (changed) this.bayChanged();
    return changed;
  }
  deploy(key: string | null, pos: Vec3) {
    const stack = this.state.bayStack(key);
    if (!stack) return false;
    if (this.ecology) {
      if (!this.ecology.deploy(stack,pos)) return false;
      if (--stack.count === 0) delete this.state.bay[bayKey(stack)];
      this.refreshAuras();
      this.bayChanged();
      return true;
    }
    if (stack.form !== 'base') {
      this.site.bus.emit('toast',{ textKo: BIO_TOO_BIG, tone: 'bad' });
      return false;
    }
    const names = traitsOf({ ...stack, fullNameKo: '' }).map((t) => t.epithetKo);
    const id = this.spawnAlien({ ...stack, fullNameKo: stack.nameKo + ' (' + names.join('·') + ')' }, 'deployed', pos);
    if (id === null) return false;
    if (--stack.count === 0) delete this.state.bay[speciesStackKey(stack.primary, stack.secondary)];
    this.bayChanged();
    return true;
  }
  coolingSources(levels: UpgradeLevels = this.levels, ambient = this.site.ambientTempK) {
    const result: CoolingSource[] = [];
    if (this.ecology) for (const a of this.ecology.workers) {
      const f = factor(a,'entropy_eater');
      if (f) result.push({ coolingKps:60*this.ecology.efficiency*f, floorTempK:.008 });
    }
    const { policyStats, prestigeStats } = this.site.buffs;
    for (const e of this.actors.values()) {
      if (isDevice(e) && isCoolingDevice(e.kind)) {
        const source = deviceCooling(e, levels);
        if (e.progress && this.site.elapsedSec < e.progress.focusUntil) source.coolingKps *= 2;
        if (this.ecology) source.coolingKps *= this.ecology.deviceSpeed(e);
        source.floorTempK *= policyStats.freezeFloorMult;
        result.push(source);
      }
      if (e.kind === 'alien' && !e.swellUntil) {
        const eff = e.origin === 'deployed' ? workFactor(e) * requireToolStat('abduction_beam', 'efficiencyMult', levels) * this.site.buffs.policyStats.alienEffMult : 1;
        const floorMult = e.origin === 'deployed' ? policyStats.freezeFloorMult : 1;
        const b = behavior(e, 'cooler');
        if (b)
          result.push({
            coolingKps: (b.coolingKps + ambient * b.coolingPctOfAmbient) * eff,
            floorTempK: b.floorTempK * floorMult,
          });
        const frost = behavior(e, 'frost_aura');
        if (frost) result.push({ coolingKps: frost.coolingKps * eff, floorTempK: frost.floorTempK * floorMult });
        const melter = behavior(e, 'melter');
        if (melter && e.origin === 'native') {
          const period = disasterResponse(e, this.site.disasterStage()).interval * (e.thermalState === 'cold' ? 1.35 : 1);
          result.push({ coolingKps: -melter.heatingKps / period, floorTempK: 0 });
        }
      }
    }
    for (const source of result) {
      if (source.coolingKps <= 0) continue;
      source.coolingKps *= policyStats.coolingMult * prestigeStats.coolingMult;
    }
    return result;
  }
  auraEmitters(levels: UpgradeLevels = this.levels) {
    const out: AuraEmitter[] = this.all()
      .filter((e): e is Device => isCoolingDevice(e.kind))
      .map((e) => deviceAura(e, levels));
    const floorMult = this.site.buffs.policyStats.freezeFloorMult;
    for (const emitter of out) emitter.floorTempK *= floorMult;
    if (this.ecology) for (const a of this.ecology.workers) if (has(a,'frost_mite')) out.push({
      pos: a.pos, radius: 7*bioSoft(this.ecology.efficiency,.6)*Math.sqrt(factor(a,'frost_mite')),
      factor: 0, floorTempK: 1e-10, special: has(a,'entropy_eater'),
    });
    for (const a of this.aliens()) {
      if (a.swellUntil) continue;
      const frost = behavior(a, 'frost_aura');
      if (!frost) continue;
      const deployed = a.origin === 'deployed';
      const eff = deployed ? workFactor(a) * requireToolStat('abduction_beam', 'efficiencyMult', levels) * this.site.buffs.policyStats.alienEffMult : 1;
      out.push({
        pos: { ...a.pos },
        radius: frost.auraRadius * bioSoft(eff, .6),
        floorTempK: frost.floorTempK * (deployed ? floorMult : 1),
        factor: deployed ? frost.deployedAuraTempFactor : frost.auraTempFactor,
      });
    }
    return out;
  }
  refreshAuras() {
    this.site.thermal.setEmitters(this.auraEmitters());
  }
  hit(e: Entity, power: number, depth = 0, triggerBombs = true, minAlienFrac = 0, cause: HarmCause = { by: 'player', toolId: 'pickaxe' }) {
    if (!canHarm(e, cause)) return;
    if (e.kind === 'alien') {
      if (ignite(this, e, Math.min(MAX_CHAIN_DEPTH, depth + 1), cause)) return;
      const dmg = Math.max(power, e.maxHp * minAlienFrac);
      e.hp -= dmg;
      e.hurtAt = this.site.elapsedSec;
      if (e.hp <= 0) {
        this.remove(e, 'killed');
      } else {
        const t = this.site.elapsedSec;
        e.fleeUntil = t + 4.5;
        e.fleeFrom = { ...e.pos };
        if (e.origin === 'native' && behavior(e, 'quantum')) blink(this, e);
        e.fleeTarget = -1;
        e.target = -1;
        e.path.length = 0;
        e.prey = -1;
        for (const other of this.aliensInSphere(e.pos, 2.6)) {
          if (other.id !== e.id && other.origin === 'native' && !other.swellUntil) {
            other.fleeUntil = Math.max(other.fleeUntil, t + 3);
            other.fleeFrom = { ...e.pos };
            other.fleeTarget = -1;
            other.path.length = 0;
          }
        }
        this.site.bus.emit('entity:damaged', {
          id: e.id,
          kind: 'alien',
          pos: { ...e.pos },
          up: { ...e.up },
          hpRatio: e.hp / e.maxHp,
          colorHex: e.traits[0].colorHex,
        });
        e.speakAt = Math.min(e.speakAt, t);
        this.say(e, ['아야! 사람 잡네!', '작업 구역 위반으로 신고할 거야!', '공구로 생물 치지 마세요!', '살려 주세요! 민원 넣을 거야!']);
      }
    } else if ((e.kind === 'bomb' || e.kind === 'cryo_bomb') && triggerBombs) triggerCharge(this, e, depth);
  }
  recordChain(depth: number) {
    this.site.tally.maxChainDepth = Math.max(this.site.tally.maxChainDepth, depth);
    if (depth > this.state.stats.maxChainDepth) {
      this.state.stats.maxChainDepth = depth;
      this.site.bus.emit('chain:record', { depth });
    }
  }
  shockwave(center: Vec3, radius: number, power: number, depth: number, kind: GameEvents['explosion']['kind'], cause: HarmCause = { by: 'player', toolId: 'bomb' }) {
    if (kind === 'boomer') this.site.disturb(center);
    this.recordChain(depth);
    const minAlienFrac = kind === 'cryo' ? 0.65 : 1;
    for (const e of this.all()) {
      const reach = e.kind === 'alien' ? radius + 0.85 : radius;
      if (distance(center, e.pos) <= reach) {
        if (e.kind === 'robot') e.stunnedUntil = this.site.elapsedSec + ROBOT_STUN_SEC;
        else this.hit(e, power, depth, true, minAlienFrac, cause);
      }
    }
    this.site.bus.emit('explosion', { ...center, radius, kind, chainDepth: depth });
  }
  update(_context: ToolContext, dt: number) {
    this.ecology?.update(dt);
    for (const e of this.all()) {
      if (!this.actors.has(e.id)) continue;
      e.moving = false;
      if (e.kind === 'bomb' || e.kind === 'cryo_bomb') {
        if (this.site.elapsedSec + 1e-9 >= e.detonateAt || (!e.chainDepth && e.supportIndex >= 0 && !this.site.grid.isSolidSupport(e.supportIndex)))
          detonate(this, e);
        else {
          const left = e.detonateAt - this.site.elapsedSec;
          // Half-second fuse marks are measured on the simulation clock.
          if (Math.ceil(left * 2) !== Math.ceil((left + dt) * 2))
            this.site.bus.emit('charge:beep', { id: e.id, remainingSec: left });
        }
      } else if (e.kind === 'robot' || e.kind === 'alien') {
        const settled = settle(this.site, e, dt);
        if (settled === 'evicted') {
          e.path.length = 0;
          e.target = e.noTargetRev = e.pathRev = e.spreadRev = -1;
          if (e.kind === 'alien') e.fleeTarget = -1;
        }
        if (e.kind === 'robot') updateRobot(this, e, dt, settled);
        else updateAlien(this, e, dt, settled);
      } else if (isDevice(e)) {
        if (e.progress) { runCosmicDevice(_context, e, dt); continue; }
        // Freezing a shell around a stationary emitter must not move its own dome.
        if (!this.site.grid.isSolidSupport(e.supportIndex) && (e.supportIndex !== -1 || !isCoolingDevice(e.kind)))
          settle(this.site, e, Infinity, e.kind === 'dyson_cooler' ? DYSON_HOVER_HEIGHT : 0);
        pulseDevice(this, e);
      }
    }
    let bonusSum = 0,
      bonusCap = 0;
    for (const a of this.aliens()) {
      if (a.origin !== 'deployed' || a.swellUntil) continue;
      const hoarder = behavior(a, 'hoarder');
      if (hoarder) {
        bonusSum += hoarder.creditBonusPerUnit * workFactor(a) * this.bioEfficiency;
        bonusCap = Math.max(bonusCap, hoarder.maxCreditBonus);
      }
    }
    this.site.alienCreditMult = 1 + Math.min(bonusCap, bonusSum);
    this.refreshAuras();
  }
  recallAll() {
    this.ecology?.recall();
    for (const e of this.all()) {
      if (e.kind === 'alien' && e.origin === 'deployed' && !e.bred && !e.swellUntil) this.state.addToBay(e.species);
      this.remove(e, 'recalled');
    }
    this.bayChanged();
  }
  serialize(): SavedEntity[] {
    const out: SavedEntity[] = [];
    for (const e of this.actors.values()) {
      if (e.kind === 'robot') {
        out.push({ kind: 'robot', pos: { ...e.pos }, supportIndex: e.supportIndex, stunnedUntil: e.stunnedUntil });
      } else if (isDevice(e)) {
        out.push({ kind: e.kind, progress: e.progress ? { ...e.progress } : undefined, pos: { ...e.pos }, up: { ...e.up }, supportIndex: e.supportIndex, lastPlacedAt: e.lastPlacedAt, nextPulse: e.nextPulse });
      } else if (e.kind === 'bomb' || e.kind === 'cryo_bomb') {
        out.push({
          kind: e.kind,
          pos: { ...e.pos },
          supportIndex: e.supportIndex,
          up: { ...e.up }, detonateAt: e.detonateAt,
          chainDepth: e.chainDepth,
        });
      } else if (e.kind === 'alien') {
        out.push({
          kind: 'alien',
          species: e.species, bred: e.bred,
          origin: e.origin,
          pos: { ...e.pos },
          supportIndex: e.supportIndex,
          hp: e.hp,
          maxHp: e.maxHp,
          stunnedUntil: e.stunnedUntil, next: { ...e.next },
          acclMinK: e.acclMinK, acclMaxK: e.acclMaxK,
          thermalState: e.thermalState, thermalStressSec: e.thermalStressSec,
          meals: e.meals,
          scale: e.scale,
          swellUntil: e.swellUntil,
          chainDepth: e.chainDepth,
          home: { ...e.home },
        });
      }
    }
    return out;
  }
  restore(saved: readonly SavedEntity[], history?: ReadonlyMap<number, MaterialState>, migrate = false) {
    const g = this.site.grid;
    const support = (raw: SavedEntity) =>
      raw.supportIndex >= 0 && raw.supportIndex < g.material.length && !g.isEmpty(raw.supportIndex)
        ? raw.supportIndex : -1;
    const reLand = (e: Device | Robot, hover = 0) => {
      if (settle(this.site, e, Infinity, hover) === 'stranded') {
        const near = g.nearestExposed(e.pos, i => isExposed(this.site, i, hover), g.size * 2);
        if (near >= 0) land(this.site, e, near, hover);
        else {
          const tool = e.kind === 'robot' ? 'slave_robot' : deviceTool(e.kind);
          this.state.credits += getToolUsageCost(tool, this.levels, this.site.effectiveCostMult);
          return;
        }
      }
      this.add(e);
    };
    // A cooling device can turn gas into the surface supporting the saved actors.
    for (const raw of saved) {
      if (!isDevice(raw)) continue;
      const idx = support(raw);
      const e: Device = { ...this.base(idx, raw.pos), kind: raw.kind, lastPlacedAt: raw.lastPlacedAt ?? 0, nextPulse: raw.nextPulse, progress: isCosmicDevice(raw.kind) ? raw.progress ?? deviceProgress(!this.count(raw.kind)) : undefined };
      const hover = raw.kind === 'dyson_cooler' ? DYSON_HOVER_HEIGHT : 0;
      if (migrate) { reLand(e, hover); continue; }
      if (raw.up && (idx >= 0 || e.progress || isCoolingDevice(raw.kind))) e.up = { ...raw.up };
      else if (idx >= 0) land(this.site, e, idx, hover);
      else if (!e.progress && !isCoolingDevice(raw.kind)) settle(this.site, e, Infinity, hover);
      this.add(e);
    }
    this.site.thermal.setEmitters(this.auraEmitters(), history);
    for (const raw of saved) {
      if (isDevice(raw)) continue;
      const idx = support(raw);
      if (raw.kind === 'robot') {
        const e: Robot = {
          ...this.base(idx, raw.pos),
          kind: 'robot',
          nextSwing: this.site.elapsedSec + requireToolStat('slave_robot', 'swingIntervalSec', this.levels),
          stunnedUntil: raw.stunnedUntil,
          target: -1,
          path: [],
          pathRev: -1,
          noTargetRev: -1,
          spreadRev: -1,
          spreadCheckAt: 0,
        };
        if (migrate) { reLand(e); continue; }
        if (idx >= 0) land(this.site, e, idx);
        else settle(this.site, e, Infinity);
        this.add(e);
      } else if (raw.kind === 'bomb' || raw.kind === 'cryo_bomb') {
        const e: Charge = {
          ...this.base(idx, raw.pos),
          kind: raw.kind,
          detonateAt: raw.detonateAt,
          chainDepth: raw.chainDepth,
        };
        if (raw.up) e.up = { ...raw.up };
        else if (idx >= 0) land(this.site, e, idx, 0.5);
        this.add(e);
      } else if (raw.kind === 'alien') {
        const traits = traitsOf(raw.species),
          baseSize = Math.max(...traits.map((t) => t.stats.sizeVoxels));
        const comfort = resolveAlienComfortTemp(traits, this.site.initialTempK, raw.origin, MIN_TEMPERATURE_K);
        const e: Alien = {
          ...comfort,
          acclMinK: raw.acclMinK ?? comfort.acclMinK,
          acclMaxK: raw.acclMaxK ?? comfort.acclMaxK,
          thermalState: raw.thermalState ?? 'ok', thermalStressSec: raw.thermalStressSec ?? 0,
          ...this.base(idx, raw.pos),
          kind: 'alien',
          species: raw.species, bred: !!raw.bred,
          origin: raw.origin,
          traits,
          scale: raw.scale || baseSize,
          baseSize,
          hp: raw.hp,
          maxHp: Math.max(raw.maxHp, raw.hp),
          stunnedUntil: raw.stunnedUntil ?? 0,
          hurtAt: -100,
          speed: traits.reduce((n, t) => n + t.stats.moveSpeed, 0) / traits.length,
          meals: raw.meals,
          prey: -1,
          eatSince: 0,
          frenzyUntil: 0,
          swellUntil: raw.swellUntil,
          fleeUntil: 0,
          fleeFrom: { ...raw.pos },
          fleeTarget: -1,
          bites: 0,
          chainDepth: raw.chainDepth,
          target: -1,
          path: [],
          pathRev: -1,
          noTargetRev: -1,
          spreadRev: -1,
          spreadCheckAt: 0,
          next: {},
          home: { ...raw.home },
        };
        const eff = raw.origin === 'deployed' ? requireToolStat('abduction_beam', 'efficiencyMult', this.levels) * this.site.buffs.policyStats.alienEffMult : 1;
        if (e.acclMinK >= e.acclMaxK) Object.assign(e, comfort);
        const divider = behavior(e, 'divider');
        if (divider) e.next.divider = this.site.elapsedSec + divider.mitosisIntervalSec / bioSoft(eff, .5);
        if (e.origin === 'deployed' && behavior(e, 'exploder')) e.next.exploder = this.site.elapsedSec + 18;
        const miner = behavior(e, 'miner');
        if (miner) e.next.miner = this.site.elapsedSec + miner.swingIntervalSec;
        const eater = behavior(e, 'rock_eater');
        if (eater) e.next.rock_eater = e.next.nibble = this.site.elapsedSec + eater.biteIntervalSec;
        const thumper = behavior(e, 'thumper');
        if (thumper) e.next.thumper = this.site.elapsedSec + thumper.thumpIntervalSec;
        Object.assign(e.next, raw.next);
        for (const trait of traits)
          if (!this.state.seenAlienTraits.includes(trait.id)) this.state.seenAlienTraits.push(trait.id);
        if (raw.origin === 'deployed' && !raw.bred && !raw.swellUntil) {
          const key = speciesStackKey(raw.species.primary, raw.species.secondary);
          const stack = this.state.bay[key];
          if (stack && stack.count > 0 && --stack.count === 0) delete this.state.bay[key];
        }
        if (idx >= 0) land(this.site, e, idx);
        else settle(this.site, e, Infinity);
        this.add(e);
      }
    }
    // Only frost-bearing aliens add another source after the device pass.
    if (this.aliens().some(a => !a.swellUntil && behavior(a, 'frost_aura')))
      this.site.thermal.setEmitters(this.auraEmitters(), history);
  }
}
