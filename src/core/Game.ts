import { bankXp, branchComplete, canUpgrade, defaultTool, effectiveLicenseLevel } from './progression.ts';
import { evolvedName } from '../data/aliens.ts';
import { consignment, evolutionPrice } from '../data/bio.ts';
import { PROJECT_PAYMENTS, developCost, gateBranches, gateResources, isGateTool, isCosmicTool, powerId, transferLevel } from '../data/cosmicTools.ts';
import type { Requirements, CosmicToolId, GateToolId } from '../data/cosmicTools.ts';
import { packHp, unpackHp, legacyLayoutOf, packCleared, restoreCleared } from './voxelSave.ts';
import {
  ALIEN_TRAIT_IDS,
  ALL_UPGRADES,
  AUTOSAVE_INTERVAL_SEC,
  BUREAUCRATIC_EVENTS,
  CELESTIAL_BODY_BY_ID,
  CMB_TEMP_K,
  ACHIEVEMENTS, ACHIEVEMENT_BY_ID, isAchievementReached, POLICY_BY_ID, getPolicyStats,
  PRESTIGE_PERK_IDS, PRESTIGE_MIN_LICENSE_LEVEL, calculateSpinOffShares, getPrestigePerkCost, START_CREDITS,
  speciesStackKey,
  CONTRACT_BOARD_SIZE,
  EVENT_AUTO_DISMISS_SEC,
  formatCredits,
  getAvailableBodies,
  getContractReward,
  getGlobalStat,
  getLicenseLevelDef,

  getMaxTierForLicense,
  getPriceIndexForLicense,
  getResourceExchangePrice,
  getUpgradeCost,
  getVoxelMaxHp, resolvePhase,
  MARKET_INTERVAL_SEC,
  MARKET_SURGE_MULT,
  MARKET_SURGE_SEC,
  MATERIAL_CATEGORIES,
  MAX_CHAIN_DEPTH,
  MAX_RECEIPT_STAMPS,
  SLOW_RECEIPT_TIME_MULT,
  WASTEFUL_FLUID_FRACTION,
  MIN_TEMPERATURE_K,
  MAX_FRAME_SEC,
  MAX_FRAME_STEPS,

  pickBureaucraticEvent,
  POPUP_EVENTS_PER_CONTRACT_MAX,
  POPUP_FIRST_DELAY_SEC,
  POPUP_INTERVAL_SEC,
  RECEIPT_FOOTERS,
  RECEIPT_STAMPS,
  RESEARCH_STIPEND,
  RESOURCE_RESALE_MULT,
  SIM_STEP_SEC,
  UI_TEXT,
  UPGRADE_BY_ID,
  generateAlienSpecies,
  getAlienTrait,
  getMaterial,
} from '../data/index.ts';
import type {
  AchievementMetric, AchievementDef, ContractModifierId, CorporatePolicyId,
  AbductionMode,
  AlienTraitId,
  BureaucraticEvent,
  EventEffect,
  LicenseLevelDef,
  MaterialCategory,
  MaterialId,
  StampCondition,
  ToolId,
} from '../data/index.ts';
import { EntitySystem } from '../entities/EntitySystem.ts';
import { ToolSystem } from '../tools/ToolSystem.ts';
import { SETTLEMENT_SOURCE } from '../world/damage.ts';
import type { ToolContext } from '../tools/actions/context.ts';
import { applyDamage } from '../world/damage.ts';
import { createOffer, Site } from '../world/Site.ts';
import { FLAG_EXPOSED, FLAG_FLASH, FLAG_FROZEN } from '../world/VoxelGrid.ts';
import type { PickResult } from '../world/Picking.ts';
import { EventBus } from './EventBus.ts';
import type { CreditReason, GamePhase, Receipt } from './EventBus.ts';
import { between, mulberry32, shuffle } from './rng.ts';
import { GameState, baySlots, fusionCost } from './GameState.ts';
import type { SavedSite } from './GameState.ts';
import { SaveSystem } from './SaveSystem.ts';
import type { SaveStorage } from './SaveSystem.ts';

const medalsByMetric = new Map<AchievementMetric, AchievementDef[]>();
for (const medal of ACHIEVEMENTS) {
  const group = medalsByMetric.get(medal.metric);
  if (group) group.push(medal);
  else medalsByMetric.set(medal.metric, [medal]);
}

const expansionStamps = new Set<StampCondition>(['modifiers_active', 'deep_space', 'crab_stamped']);
type TimedEffect = Extract<EventEffect, { durationSec: number }> & { remainingSec: number };
export class Game {
  bayTab = 0;
  readonly bus: EventBus;
  readonly state: GameState;
  readonly tools: ToolSystem;
  phase: GamePhase = 'loading';
  site: Site | null = null;
  entities: EntitySystem | null = null;
  receipt: Receipt | null = null;
  promotions: LicenseLevelDef[] = [];
  popup: { event: BureaucraticEvent; remainingSec: number } | null = null;
  effects: TimedEffect[] = [];
  overlay: string | null = null;
  pick: PickResult | null = null;
  camera = { origin: { x: 0, y: 0, z: 40 }, forward: { x: 0, y: 0, z: -1 } };
  timeScale = 1;
  simMsPerStep = 0;
  rng: () => number;
  private siteRng = Math.random;
  private accumulator = 0;
  private saveElapsed = 0;
  private saveDirty = false;
  private dirtyElapsed = 0;
  private nextEvent = 0;
  private seen = new Set<string>();
  private rewardMult = 1;
  private extraXp = 0;
  private announced = new Set<string>();
  private belowCmb = false;
  private horizonNoticeShown = false;
  private readonly storage: SaveStorage | null;
  constructor(state = GameState.createNew(), bus = new EventBus(), rng = Math.random, deferStart = false,
    storage: SaveStorage | null = null) {
    this.storage = storage;
    this.state = state;
    this.bus = bus;
    this.rng = rng;
    this.tools = new ToolSystem(
      state,
      () => this.getToolContext(),
      (toolId) => bus.emit('tool:selected', { toolId }),
    );
    bus.on('credits:changed', (e) => {
      if (e.delta > 0 && e.reason !== 'debug' && e.reason !== 'achievement' && e.reason !== 'consignment') {
        state.stats.totalCreditsEarned += e.delta;
        this.checkMetric('totalCreditsEarned', state.stats.totalCreditsEarned);
      }
      this.saveDirty = true;
    });
    bus.on('voxel:destroyed', (e) => {
      this.entities?.ecology?.destroyed(e.index,e.material,e.credits);
      this.checkMetric('voxelsDestroyed', ++state.stats.voxelsDestroyed);
      if (e.material === 'coprolite_slag') this.checkMetric('slagDestroyed', ++state.stats.slagDestroyed);
      if (state.settings.autoSell && e.units && this.site) {
        const before = state.credits;
        this.sellResource(getMaterial(e.material).category, e.units, true);
        this.site.tally.voxelIncome += state.credits - before;
      }
      if (!state.discoveredMaterials.includes(e.material)) {
        state.discoveredMaterials.push(e.material);
        this.checkMetric('materialsDiscovered', state.discoveredMaterials.length);
      }
      this.saveDirty = true;
    });
    bus.on('entity:removed', ({ id }) => {
      if (id === this.tools.relocatingEntityId) this.tools.cancelRelocate();
    });
    bus.on('bay:changed', ({ used }) => {
      if (!used && this.tools.abductionMode === 'deploy') this.tools.setAbductionMode('abduct');
      this.saveDirty = true;
    });
    for (const evt of ['resources:changed', 'entity:spawned', 'entity:removed', 'device:relocated', 'tool:used', 'event:resolved', 'tool:selected'] as const)
      bus.on(evt, () => {
        this.saveDirty = true;
      });
    bus.on('temp:changed', ({ tempK }) => {
      if (tempK < CMB_TEMP_K) this.belowCmb = true;
    });
    bus.on('crit:hit', () => this.checkMetric('criticalHits', ++state.stats.criticalHits));
    bus.on('license:xp', () => {
      state.stats.maxLicenseLevel = Math.max(state.stats.maxLicenseLevel, this.licenseLevel);
      this.checkMetric('maxLicenseLevel', state.stats.maxLicenseLevel);
    });
    bus.on('chain:record', ({ depth }) => this.checkMetric('maxChainDepth', depth));
    bus.on('entity:spawned', () => this.checkMetric('traitsDiscovered', state.seenAlienTraits.length));
    bus.on('bay:changed', () => {
      this.checkMetric('traitsDiscovered', state.seenAlienTraits.length);
      this.checkMetric('aliensAbducted', state.stats.aliensAbducted);
    });
    bus.on('site:completed', () => {
      this.checkMetric('contractsCompleted', state.stats.contractsCompleted);
      this.checkMetric('bodiesCompleted', state.completedTemplates.length);
    });
    bus.on('policy:bought', () => this.checkMetric('policiesOwned', state.stats.maxPoliciesOwned));
    bus.on('prestige:spinoff', () => this.checkMetric('prestige', state.prestige));
    this.announced = new Set(this.unlockedAchievements().map(a => a.id));
    if (!deferStart) this.start();
  }
  start() {
    if (this.phase === 'loading') this.enterSavedPhase();
  }
  private enterSavedPhase() {
    if (SaveSystem.backupFailed) this.bus.emit('toast', { textKo: '이전 저장 자료의 백업 공간이 부족합니다.', tone: 'bad' });
    if (this.state.board.length !== this.boardSize || this.state.board.some(o => !this.canAccept(o.templateId))) this.refreshBoard();
    if (!this.state.activeSite) this.selectTool(defaultTool(this.state, null));
    const pending = this.state.pendingPromotions.map(getLicenseLevelDef);
    const restored = this.state.activeSite && this.restoreSite(this.state.activeSite);
    if (restored) {
      this.promotions = pending;
      if (restored.migrate) this.save();
      if (pending.length) this.bus.emit('ui:changed', { overlay: null });
      return;
    }
    this.promotions = pending;
    this.state.activeSite = null;
    if (pending.length) this.changePhase('board');
    else if (this.state.stats.introSeen) this.afterReceipt();
    else this.changePhase('intro');
  }
  get licenseLevel() {
    return effectiveLicenseLevel(this.state);
  }
  get modal() {
    if (this.phase === 'intro' || this.phase === 'ending') return { kind: this.phase, payload: null };
    if (!this.overlay && this.promotions.length) return { kind: 'promotion', payload: this.promotions[0] };
    if (this.phase === 'receipt') return { kind: 'receipt', payload: this.receipt };
    return null;
  }
  getToolContext(): ToolContext | null {
    if (this.phase !== 'site' || !this.site || !this.entities) return null;
    return {
      site: this.site,
      state: this.state,
      bus: this.bus,
      levels: this.state.upgradeLevels,
      licenseLevel: this.licenseLevel,
      siteTime: this.site.elapsedSec,
      entities: this.entities,
      camera: this.camera,
      abductionMode: this.tools.abductionMode,
      selectedBayKey: this.tools.selectedBayKey,
      later: (delay, action) => this.tools.later(delay, action),
    };
  }
  private changePhase(to: GamePhase) {
    const from = this.phase;
    this.phase = to;
    this.bus.emit('phase:changed', { from, to });
  }
  get boardSize() { return CONTRACT_BOARD_SIZE + getPolicyStats(this.state.policies).boardSlotsAdd; }
  refreshBoard() {
    const pool = shuffle(getAvailableBodies(this.licenseLevel), this.rng);
    const tier = getMaxTierForLicense(this.licenseLevel);
    const buckets = [pool.filter(b => b.tier === tier), pool.filter(b => b.tier === tier - 1),
      pool.filter(b => b.tier < tier - 1)];
    const offers = [createOffer(buckets[0].pop()!, this.seed())];
    while (offers.length < this.boardSize) {
      const roll = this.rng();
      const bucket = buckets[roll < 0.6 ? 0 : roll < 0.9 ? 1 : 2];
      const body = bucket.pop() ?? buckets.find(b => b.length)?.pop() ?? pool[offers.length % pool.length];
      offers.push(createOffer(body, this.seed()));
    }
    this.state.board = offers;
    this.bus.emit('board:changed', { size: this.state.board.length });
  }
  rerollContractBoard() {
    const cost = Math.round(50 * getPriceIndexForLicense(this.licenseLevel) * getPolicyStats(this.state.policies).rerollDiscountMult);
    if (!this.spend(cost, 'reroll')) return false;
    this.refreshBoard();
    this.save();
    return true;
  }
  private seed() {
    return Math.floor(this.rng() * 0x100000000);
  }
  confirmIntro() {
    if (this.phase !== 'intro') return;
    this.state.stats.introSeen = true;
    this.startContract('asteroid_c');
    this.save();
  }
  acceptOffer(index: number) {
    const o = this.state.board[index];
    if (this.phase === 'board' && o) this.startContract(o.templateId, o.seed, o.modifiers);
  }
  canAccept(id: string) {
    if (!Object.hasOwn(CELESTIAL_BODY_BY_ID, id)) return false;
    const { tier } = CELESTIAL_BODY_BY_ID[id];
    return CELESTIAL_BODY_BY_ID[id].unlockLicenseLevel <= this.licenseLevel && tier <= getMaxTierForLicense(this.licenseLevel) && (tier >= 6) === (this.licenseLevel >= 11);
  }
  startContract(id: string, seed = this.seed(), modifiers?: ContractModifierId[]) {
    if (!this.canAccept(id) || this.state.pendingGrandfatherChoice) return false;
    this.entities?.recallAll();
    this.tools.reset();
    this.pick = null;
    this.overlay = null;
    this.popup = null;
    this.receipt = null;
    this.promotions = [];
    this.effects = [];
    this.accumulator = 0;
    this.siteRng = mulberry32(seed ^ 0x504443);
    this.site = new Site(CELESTIAL_BODY_BY_ID[id], seed, this.bus, this.state,
      modifiers, this.state.buffs);
    this.rewardMult = 1;
    this.extraXp = 0;
    this.belowCmb = this.site.tempK < CMB_TEMP_K;
    this.nextEvent = POPUP_FIRST_DELAY_SEC;
    this.seen.clear();
    this.horizonNoticeShown = false;
    this.entities = new EntitySystem(this.site, this.state);
    this.state.stats.introSeen = true;
    this.changePhase('site');
    if (!this.selectTool(this.tools.selected)) this.selectTool(defaultTool(this.state, this.site.template.tier));
    this.bus.emit('site:started', { templateId: id, seed, targetName: this.site.targetName });
    this.save();
    return true;
  }
  private restoreSite(saved: SavedSite) {
    if (!Object.hasOwn(CELESTIAL_BODY_BY_ID, saved.templateId)) return false;
    this.entities?.recallAll();
    this.tools.reset();
    this.pick = null;
    this.overlay = null;
    this.popup = null;
    this.receipt = null;
    this.promotions = [];
    this.effects = [];
    this.accumulator = 0;
    this.siteRng = mulberry32(saved.seed ^ 0x504443);
    this.site = new Site(CELESTIAL_BODY_BY_ID[saved.templateId], saved.seed, this.bus, this.state, saved.modifiers, this.state.buffs);
    this.site.bonusTargetSec = saved.bonusTargetSec;
    this.site.elapsedSec = saved.elapsedSec;
    this.site.tempK = saved.tempK;
    Object.assign(this.site.tally, saved.tally);
    this.rewardMult = 1;
    this.extraXp = 0;
    this.belowCmb = saved.belowCmb || this.site.tempK < CMB_TEMP_K;
    this.nextEvent = saved.elapsedSec + POPUP_FIRST_DELAY_SEC;
    this.seen.clear();
    this.horizonNoticeShown = saved.horizonNoticeShown;
    const { indices, migrate } = restoreCleared(this.site, saved);
    if (migrate) {
      const scale = this.site.grid.size / legacyLayoutOf(saved, this.site).size;
      const limit = this.site.grid.center;
      const project = (v: number) => Math.max(-limit, Math.min(limit, v * scale));
      const entities = saved.entities.filter(e => e.kind !== 'alien' && e.kind !== 'bomb' && e.kind !== 'cryo_bomb')
        .map(e => ({ ...e, supportIndex: -1, pos: { x: project(e.pos.x), y: project(e.pos.y), z: project(e.pos.z) } }));
      saved = { ...saved, entities, damaged: [], added: [], addedVoxelCount: 0, phaseHistory: [] };
    }
    this.site.applySavedVoxels(indices, [], saved.added ?? []);
    if (saved.addedVoxelCount !== undefined && saved.addedVoxelCount > this.site.addedVoxels) {
      // A dynamic block can be created and mined between saves, leaving no grid delta.
      this.site.destroyedVoxels += saved.addedVoxelCount - this.site.addedVoxels;
      this.site.addedVoxels = saved.addedVoxelCount;
    }
    this.entities = new EntitySystem(this.site, this.state, this.site.template.tier < 6 || !!saved.ecology);
    if (saved.ecology && !migrate) this.entities.ecology?.load(saved.ecology);
    const history = new Map<number, 'solid' | 'liquid'>();
    for (const [index, phase, until] of saved.phaseHistory ?? []) {
      const mat = this.site.grid.materialDef(index);
      if (!mat || mat.state === 'solid') continue;
      if (until > saved.elapsedSec && !mat.requiresFreeze) this.site.grid.flashUntil[index] = until;
      history.set(index, phase);
    }
    this.entities.restore(saved.entities, history, migrate);
    // Added voxels also use the max HP of the restored local phase.
    const damaged = saved.hpRatios ? unpackHp(this.site, saved.hpRatios) : [...saved.damaged];
    for (const [index, id, hp] of saved.added ?? [])
      if (this.site.grid.materialDef(index)?.id === id) damaged.push([index, hp]);
    this.site.restoreDamage(damaged);
    this.changePhase('site');
    if (!this.tools.select(saved.selectedTool)) this.tools.select(defaultTool(this.state, this.site.template.tier));
    this.tools.setAbductionMode(saved.abductionMode);
    this.tools.selectBaySpecies(saved.selectedBayKey);
    this.state.stats.introSeen = true;
    this.bus.emit('site:started', {
      templateId: saved.templateId,
      seed: saved.seed,
      targetName: this.site.targetName,
    });
    if (migrate) {
      this.bus.emit('toast', { textKo: '현장 재측량 완료 — 공정률은 승계되었습니다.', tone: 'info' });
    }
    return { migrate };
  }
  private releaseSite() {
    this.entities?.recallAll();
    this.entities = null;
    this.tools.reset();
    this.site = null;
    this.state.activeSite = null;
    if (!this.selectTool(this.tools.selected)) this.selectTool(defaultTool(this.state, null));
    this.pick = null;
    this.popup = null;
    this.effects = [];
    this.overlay = null;
  }
  abandonContract() {
    if (this.phase !== 'site' || !this.site) return;
    const templateId = this.site.template.id;
    this.releaseSite();
    this.refreshBoard();
    this.changePhase('board');
    this.bus.emit('site:abandoned', { templateId });
    this.save();
  }
  abandonSite() {
    this.abandonContract();
  }
  credits(delta: number, reason: CreditReason) {
    if (!Number.isFinite(delta)) return;
    const actual = Math.max(-this.state.credits, delta);
    this.state.credits += actual;
    this.bus.emit('credits:changed', { credits: this.state.credits, delta: actual, reason });
  }
  spend(amount: number, reason: CreditReason) {
    if (!Number.isFinite(amount) || amount < 0 || this.state.credits < amount) return false;
    this.credits(-amount, reason);
    return true;
  }
  resource(category: MaterialCategory, delta: number) {
    if (!MATERIAL_CATEGORIES.includes(category) || !Number.isFinite(delta)) return;
    this.state.resources[category] = Math.max(0, this.state.resources[category] + delta);
    const purchased = this.state.purchasedResources[category];
    if (purchased) purchased.quantity = Math.min(purchased.quantity, this.state.resources[category]);
    this.bus.emit('resources:changed', { category, amount: this.state.resources[category] });
  }
  private refreshBuffs() {
    if (this.site) this.site.buffs = this.state.buffs;
  }
  buyPolicy(id: CorporatePolicyId) {
    const s = this.state;
    if (!Object.hasOwn(POLICY_BY_ID, id) || s.policies.includes(id)) return false;
    const p = POLICY_BY_ID[id], resource = p.resourceCost;
    if (this.licenseLevel < p.unlockLicenseLevel || (resource && s.resources[resource.category] < resource.amount) ||
      !this.spend(p.creditCost, 'policy')) return false;
    if (resource) this.resource(resource.category, -resource.amount);
    s.policies.push(id);
    s.stats.maxPoliciesOwned = Math.max(s.stats.maxPoliciesOwned, s.policies.length);
    this.refreshBuffs();
    if (p.effects.boardSlotsAdd) this.refreshBoard();
    this.bus.emit('policy:bought', { id });
    this.save();
    return true;
  }
  unlockedAchievements() {
    const metrics = this.state.metrics;
    return ACHIEVEMENTS.filter(a => !this.state.claimedAchievements.includes(a.id) && isAchievementReached(a, metrics));
  }
  private checkMetric(metric: AchievementMetric, value: number) {
    for (const medal of medalsByMetric.get(metric) ?? []) {
      if (value < medal.target || this.announced.has(medal.id) || this.state.claimedAchievements.includes(medal.id)) continue;
      this.announced.add(medal.id);
      this.bus.emit('achievement:unlocked', { id: medal.id });
    }
  }
  claimAchievement(id: string) {
    if (!Object.hasOwn(ACHIEVEMENT_BY_ID, id) || this.state.claimedAchievements.includes(id)) return false;
    const medal = ACHIEVEMENT_BY_ID[id];
    if (!isAchievementReached(medal, this.state.metrics)) return false;
    return this.claimMedals([medal]);
  }
  claimAllAchievements() {
    return this.claimMedals(this.unlockedAchievements());
  }
  private claimMedals(medals: AchievementDef[]) {
    if (!medals.length) return false;
    const ids = medals.map(a => a.id);
    this.state.claimedAchievements.push(...ids);
    this.refreshBuffs();
    this.credits(medals.reduce((sum, a) => sum + a.rewardCredits, 0), 'achievement');
    const promotions = this.gainXp(medals.reduce((sum, a) => sum + a.rewardXp, 0));
    this.promotions.push(...promotions);
    if (promotions.length && this.phase === 'board') this.refreshBoard();
    this.bus.emit('achievement:claimed', { id: ids[0], ids });
    this.save();
    return true;
  }
  spinOff() {
    const s = this.state;
    if (this.licenseLevel < PRESTIGE_MIN_LICENSE_LEVEL) return false;
    const shares = calculateSpinOffShares(s.runStats, this.licenseLevel, s.policies.length);
    if (this.phase === 'ending') {
      s.stats.endingSeen = true;
      if (s.endingTier === 20) s.stats.multiverseEndingSeen = true;
    }
    this.releaseSite();
    const { contractsCompleted, voxelsDestroyed, totalCreditsEarned } = s.stats;
    s.spinOffBaseline = { contractsCompleted, voxelsDestroyed, totalCreditsEarned };
    s.prestigeShares += shares;
    s.prestige++;
    const fresh = new GameState();
    s.credits = START_CREDITS + s.buffs.prestigeStats.startCredits;
    s.resources = fresh.resources;
    s.purchasedResources = {};
    s.cosmicTools = [];
    s.cosmicProject = s.lastSale = null;
    s.cosmicTransitionSeen = s.firstCosmicReceiptSeen = s.pendingGrandfatherChoice = false;
    s.cosmicVouchers = 0;
    s.zoomSeen = false;
    s.migrationRefund = 0;
    s.market = fresh.market;
    s.upgradeLevels = {};
    s.policies = [];
    s.bay = {};
    s.licenseXp = 0;
    s.claimedStipends = [];
    s.stats.introSeen = true;
    this.tools.select('pickaxe');
    this.tools.setAbductionMode('abduct');
    this.tools.selectBaySpecies(null);
    this.receipt = null;
    this.promotions = [];
    this.refreshBoard();
    this.changePhase('board');
    this.bus.emit('prestige:spinoff', { shares, prestige: s.prestige });
    this.save();
    return true;
  }
  buyPrestigePerk(id: string) {
    if (!PRESTIGE_PERK_IDS.some(key => key === id)) return false;
    const s = this.state, level = s.prestigePerks[id] ?? 0, cost = getPrestigePerkCost(id, level);
    if (cost === null || s.prestigeShares < cost) return false;
    s.prestigeShares -= cost;
    s.prestigePerks[id] = level + 1;
    this.refreshBuffs();
    this.bus.emit('prestige:perk', { id, level: level + 1 });
    this.save();
    return true;
  }
  fuseAliens(keyA: string, keyB: string) {
    const s = this.state;
    if (this.licenseLevel < 3 || keyA === keyB || !Object.hasOwn(s.bay, keyA) || !Object.hasOwn(s.bay, keyB)) return false;
    const a = s.bay[keyA], b = s.bay[keyB];
    if (a.locked || b.locked || a.form !== 'base' || b.form !== 'base' || a.secondary || b.secondary || a.primary === b.primary || a.count < 1 || b.count < 1) return false;
    const hybrid = { primary: a.primary, secondary: b.primary, nameKo: a.nameKo + '·' + b.nameKo };
    if (s.bayUsed - baySlots(a) - baySlots(b) + baySlots(hybrid) > s.bayCapacity ||
      !this.spend(fusionCost(this.licenseLevel), 'fusion')) return false;
    if (--a.count === 0) delete s.bay[keyA];
    if (--b.count === 0) delete s.bay[keyB];
    s.addToBay({ ...hybrid, originTier: a.originTier < b.originTier ? a.originTier : b.originTier });
    this.bus.emit('alien:fused', { key: speciesStackKey(a.primary, b.primary) });
    this.bus.emit('bay:changed', { used: s.bayUsed, capacity: s.bayCapacity });
    this.save();
    return true;
  }
  setStackLock(key: string, locked: boolean) {
    if (!Object.hasOwn(this.state.bay, key)) return false;
    this.state.bay[key].locked = locked;
    return this.bayChanged();
  }
  private bayChanged() {
    this.bus.emit('bay:changed', { used: this.state.bayUsed, capacity: this.state.bayCapacity });
    this.save();
    return true;
  }
  evolveAlien(key: string) {
    const s = this.state;
    if (this.licenseLevel < 11 || !s.cosmicTools.includes('cosmic_menagerie') || !Object.hasOwn(s.bay,key)) return false;
    const stack = s.bay[key];
    if (!stack.count || stack.locked || stack.form !== 'base') return false;
    const tier = getMaxTierForLicense(this.licenseLevel);
    const { credits, carbon, exotic } = evolutionPrice(tier,!!stack.secondary);
    if (!this.payDevelopment(credits,{ carbon, exotic })) return false;
    if (--stack.count === 0) delete s.bay[key];
    s.addToBay({ ...stack, form:'evolved', originTier:tier, nameKo:evolvedName(stack.primary,stack.secondary) });
    for (const id of [stack.primary,stack.secondary]) if (id && !s.seenEvolvedTraits.includes(id)) s.seenEvolvedTraits.push(id);
    return this.bayChanged();
  }
  sellAlien(key: string, count = 1) {
    const s = this.state;
    if (!Object.hasOwn(s.bay, key)) return false;
    const stack = s.bay[key];
    if (stack.locked || !Number.isSafeInteger(count) || count < 1 || count > stack.count) return false;
    const { price, venue, receipt } = consignment(stack), amount = price * count;
    s.lastSale = { stack: { ...stack, count }, amount, expires: Date.now() + 10000 };
    stack.count -= count;
    if (!stack.count) delete s.bay[key];
    this.credits(amount, 'consignment');
    this.bus.emit('toast', { textKo: venue + ' · ' + formatCredits(amount) + ' — ' + receipt, tone: 'good' });
    return this.bayChanged();
  }
  undoSale() {
    const s = this.state, sale = s.lastSale;
    if (!sale || Date.now() >= sale.expires || sale.stack.count * baySlots(sale.stack) >
      (this.entities?.freeBerths ?? s.bayCapacity - s.bayUsed) || !this.spend(sale.amount, 'consignment')) return false;
    s.addToBay(sale.stack, sale.stack.count);
    s.lastSale = null;
    return this.bayChanged();
  }
  startCosmicProject(target: GateToolId) {
    if (!isGateTool(target) || this.licenseLevel !== 10 || this.state.cosmicProject) return false;
    this.state.cosmicProject = { target, stage: 0, paidCredits: 0 };
    this.save();
    return true;
  }
  retargetCosmicProject(target: GateToolId) {
    if (!isGateTool(target) || this.licenseLevel !== 10 || !this.state.cosmicProject) return false;
    this.state.cosmicProject.target = target;
    this.save();
    return true;
  }
  private payDevelopment(credits: number, required: Requirements) {
    if (MATERIAL_CATEGORIES.some(c => this.state.resources[c] < (required[c] ?? 0)) || !this.spend(credits, 'upgrade')) return false;
    for (const c of MATERIAL_CATEGORIES) if (required[c]) this.resource(c, -required[c]!);
    return true;
  }
  advanceCosmicProject() {
    const s = this.state, p = s.cosmicProject;
    if (!p || this.licenseLevel !== 10) return false;
    const { stage, target } = p, branches = gateBranches(target);
    const complete = (i: number) => branchComplete(branches[i], s.upgradeLevels);
    if ((stage === 1 || stage === 3) && !complete(0) || stage >= 2 && !complete(1)) return false;
    const cost = PROJECT_PAYMENTS[stage];
    if (!this.payDevelopment(cost, stage === 3 ? gateResources(target) : {})) return false;
    if (stage < 3) {
      p.stage++;
      p.paidCredits += cost;
    } else {
      s.cosmicProject = null;
      s.cosmicTools.push(target);
      this.promotions.push(...this.gainXp(Math.max(0, getLicenseLevelDef(11).xpRequired - s.licenseXp), 10));
      this.refreshBoard();
      if (!this.site) this.selectTool(target);
      this.openModal(null);
    }
    this.save();
    return true;
  }
  chooseGrandfatherTool(id: GateToolId) {
    const s = this.state;
    if (!s.pendingGrandfatherChoice || !isGateTool(id)) return false;
    s.cosmicTools.push(id);
    s.pendingGrandfatherChoice = false;
    this.setUpgradeLevel(powerId(id), Math.round((getMaxTierForLicense(this.licenseLevel) - 6) * 3.75));
    if (!this.site) this.selectTool(id);
    this.refreshBoard();
    this.save();
    return true;
  }
  developCosmicTool(id: CosmicToolId) {
    const s = this.state;
    if (!isCosmicTool(id) || s.pendingGrandfatherChoice) return false;
    const cost = developCost(id, s.cosmicTools);
    if (!cost || this.licenseLevel < cost.license || !this.payDevelopment(cost.credits, cost.resources)) return false;
    if (isGateTool(id)) this.setUpgradeLevel(powerId(id), transferLevel(id, s.cosmicTools, s.upgradeLevels));
    s.cosmicTools.push(id);
    this.save();
    return true;
  }
  upgradePrice(id: string) {
    const u = UPGRADE_BY_ID[id];
    const cost = getUpgradeCost(id,this.state.upgradeLevels[id] ?? 0);
    if (cost && isCosmicTool(u.owner) && this.state.cosmicVouchers > 0)
      return { ...cost, credits:Math.ceil(.9*cost.credits), voucher:true };
    return cost && { ...cost, voucher:false };
  }
  buyUpgrade(id: string) {
    const u = Object.hasOwn(UPGRADE_BY_ID, id) ? UPGRADE_BY_ID[id] : null;
    if (!u || u.unlockLicenseLevel > this.licenseLevel) return false;
    const level = this.state.upgradeLevels[id] ?? 0,
      cost = this.upgradePrice(id);
    if (!cost || !canUpgrade(u, this.state, level)) return false;
    if (cost.resource && this.state.resources[cost.resource.category] < cost.resource.amount) {
      this.bus.emit('toast', { textKo: UI_TEXT.notEnoughResource, tone: 'bad' });
      return false;
    }
    if (!this.spend(cost.credits, 'upgrade')) {
      this.bus.emit('toast', { textKo: UI_TEXT.notEnoughCredits, tone: 'bad' });
      return false;
    }
    if (cost.resource) this.resource(cost.resource.category, -cost.resource.amount);
    if (cost.voucher) this.state.cosmicVouchers--;
    this.setUpgradeLevel(id, level + 1);
    this.save();
    return true;
  }
  upgrade(id: string) {
    return this.buyUpgrade(id);
  }
  setUpgradeLevel(id: string, level: number) {
    if (!Object.hasOwn(UPGRADE_BY_ID, id) || !Number.isFinite(level)) return;
    const previous = this.entities?.bioEfficiency;
    this.state.upgradeLevels[id] = Math.max(0, Math.min(9999, UPGRADE_BY_ID[id].maxLevel, Math.floor(level)));
    if (this.entities && previous && previous !== this.entities.bioEfficiency) {
      const ratio = this.entities.bioEfficiency / previous;
      for (const alien of this.entities.aliens()) {
        if (alien.origin !== 'deployed') continue;
        alien.hp *= ratio;
        alien.maxHp *= ratio;
      }
    }
    this.entities?.refreshAuras();
    this.bus.emit('upgrade:bought', { id, level: this.state.upgradeLevels[id] });
  }
  maxUpgrades() {
    for (const u of ALL_UPGRADES) if (Number.isFinite(u.maxLevel)) this.setUpgradeLevel(u.id, u.maxLevel);
  }
  setLicenseLevel(level: number) {
    if (!Number.isFinite(level)) return;
    this.state.licenseXp = getLicenseLevelDef(Math.floor(level)).xpRequired;
    this.state.pendingGrandfatherChoice = false;
    if (level < 11) this.state.cosmicTools = [];
    else if (!this.state.cosmicTools.some(isGateTool)) this.state.cosmicTools.push('stellar_excavator');
    this.refreshBoard();
    if (!this.selectTool(this.tools.selected)) this.selectTool(defaultTool(this.state, this.site?.template.tier ?? null));
    this.bus.emit('license:xp', { xp: this.state.licenseXp, level: this.licenseLevel });
  }
  exchangePrice(c: MaterialCategory) {
    return (
      getResourceExchangePrice(c, getPriceIndexForLicense(this.licenseLevel)) *
      (this.state.market.category === c ? MARKET_SURGE_MULT : 1)
    );
  }
  buyResource(c: MaterialCategory, n: number) {
    if (
      !MATERIAL_CATEGORIES.includes(c) ||
      !Number.isSafeInteger(n) ||
      n <= 0 ||
      !this.spend(this.exchangePrice(c) * n, 'exchange')
    )
      return false;
    const prev = this.state.purchasedResources[c] ?? { quantity: 0, unitCost: 0 };
    this.state.purchasedResources[c] = { quantity: prev.quantity + n,
      unitCost: (prev.unitCost * prev.quantity + n * this.exchangePrice(c)) / (prev.quantity + n) };
    this.resource(c, n);
    this.save();
    return true;
  }
  resaleValue(c: MaterialCategory, n: number) {
    const lot = this.state.purchasedResources[c], rate = this.exchangePrice(c) * RESOURCE_RESALE_MULT;
    if (!lot) return rate * n;
    const bought = Math.max(0, n - (this.state.resources[c] - lot.quantity));
    return (n - bought) * rate + bought * Math.min(rate, lot.unitCost);
  }
  sellResource(c: MaterialCategory, n: number, automatic = false) {
    if (!MATERIAL_CATEGORIES.includes(c) || !Number.isFinite(n) || n <= 0 || this.state.resources[c] < n)
      return false;
    const proceeds = this.resaleValue(c, n);
    this.resource(c, -n);
    this.credits(proceeds, 'exchange');
    if (automatic) this.saveDirty = true;
    else this.save();
    return true;
  }
  setAutoSell(enabled: boolean) {
    this.state.settings.autoSell = enabled;
    this.save();
  }
  setHoverMine(enabled: boolean) {
    if (this.state.settings.hoverMine === enabled) return;
    this.state.settings.hoverMine = enabled;
    if (!enabled) this.tools.hovering = false;
    this.bus.emit('ui:changed', { overlay: this.overlay });
    this.save();
  }
  unclaimedStipends(scope: 'all' | 'materials' | 'bodies' | 'traits' = 'all'): string[] {
    const s = this.state;
    const claimed = new Set(s.claimedStipends);
    const pool =
      scope === 'materials'
        ? s.discoveredMaterials
        : scope === 'bodies'
          ? s.completedTemplates
          : scope === 'traits'
            ? s.seenAlienTraits
            : [...s.discoveredMaterials, ...s.completedTemplates, ...s.seenAlienTraits];
    const seen = new Set<string>();
    const out: string[] = [];
    for (const id of pool) {
      if (!claimed.has(id) && !seen.has(id)) {
        seen.add(id);
        out.push(id);
      }
    }
    return out;
  }
  private awardStipends(ids: string[]) {
    if (!ids.length) return 0;
    const each = RESEARCH_STIPEND * getPriceIndexForLicense(this.licenseLevel);
    const total = each * ids.length;
    this.state.claimedStipends.push(...ids);
    this.credits(total, 'bounty');
    this.bus.emit('stipend:claimed', { ids, credits: total });
    this.save();
    return total;
  }
  claimStipend(id: string) {
    const s = this.state;
    if (
      ![...s.discoveredMaterials, ...s.seenAlienTraits, ...s.completedTemplates].some((v) => v === id) ||
      s.claimedStipends.includes(id)
    )
      return false;
    this.awardStipends([id]);
    return true;
  }
  claimAllStipends(scope: 'all' | 'materials' | 'bodies' | 'traits' = 'all') {
    const ids = this.unclaimedStipends(scope);
    if (!ids.length) return false;
    const total = this.awardStipends(ids);
    this.bus.emit('toast', {
      textKo: `조사 수당 ${ids.length}건 수령 · +${formatCredits(total)} Cr`,
      tone: 'good',
    });
    return true;
  }
  selectTool(id: ToolId) {
    return this.tools.select(id);
  }
  setAbductionMode(mode: AbductionMode) {
    this.tools.setAbductionMode(mode);
  }
  selectBayStack(key: string | null) {
    this.tools.selectBaySpecies(key);
    this.bus.emit('ui:changed', { overlay: this.overlay });
  }
  get blockingOverlay() {
    return this.state.pendingGrandfatherChoice || !!this.modal || this.overlay !== null && !['shop', 'bay', 'market', 'telemetry', 'policies'].includes(this.overlay);
  }
  openModal(name: string | null) {
    this.tools.cancelRelocate();
    this.tools.pointerUp(true);
    this.overlay = name;
    this.bus.emit('ui:changed', { overlay: name });
  }
  private gainXp(xpGained: number, old = this.licenseLevel) {
    this.state.licenseXp = bankXp(this.state, xpGained);
    this.bus.emit('license:xp', { xp: this.state.licenseXp, level: this.licenseLevel });
    const levelUps: LicenseLevelDef[] = [];
    for (let n = old + 1; n <= this.licenseLevel; n++) {
      const def = getLicenseLevelDef(n);
      levelUps.push(def);
      this.credits(def.promotionBonusCredits, 'promotion');
      this.bus.emit('license:levelup', { level: n, def, rankChanged: def.rank !== getLicenseLevelDef(n - 1).rank });
    }
    return levelUps;
  }
  completeContract() {
    this.tools.cancelRelocate();
    const s = this.site;
    if (!s || this.phase !== 'site') return;
    const { template, tally } = s;
    // Sweep minable leftovers through the same payout pipeline. Protected fluid has zero salvage.
    const src = SETTLEMENT_SOURCE;
    for (const i of s.grid.sortedActive()) {
      if (s.grid.isEmpty(i)) continue;
      const result = applyDamage(s, i, Number.MAX_VALUE, src);
      if (result.immune) {
        s.grid.clear(i);
        s.destroyedVoxels++;
      }
    }
    const { policyStats, prestigeStats, achievementBuffs } = s.buffs;
    const clerk = this.entities!.clerkBonuses();
    const multiplier = getGlobalStat('contractRewardMult', this.state.upgradeLevels) * this.rewardMult *
      s.modEffects.rewardMult * policyStats.contractRewardMult * prestigeStats.creditMult * achievementBuffs.creditMult * (1 + clerk.reward);
    const reward = getContractReward(template, multiplier, s.elapsedSec - s.bonusTargetSec);
    this.credits(reward.credits, 'contract');
    const xpGained = Math.round((template.licenseXp + this.extraXp) * s.modEffects.xpMult *
      policyStats.xpMult * prestigeStats.xpMult * achievementBuffs.xpMult * (1 + clerk.xp));
    const levelUps = this.gainXp(xpGained);
    const conditions: Record<StampCondition, boolean> = {
      modifiers_active: s.modifiers.length > 0,
      deep_space: template.tier >= 7,
      crab_stamped: s.hasDeployedCrab,
      always: true,
      speed_bonus: reward.speedBonus,
      slow: s.elapsedSec > SLOW_RECEIPT_TIME_MULT * s.targetSec,
      cities_demolished: s.meta.hasCities,
      aliens_abducted: tally.abducted > 0,
      big_chain: tally.maxChainDepth >= MAX_CHAIN_DEPTH,
      wasteful:
        tally.fluidDestroyed > 0 && tally.unfrozenDestroyed / tally.fluidDestroyed >= WASTEFUL_FLUID_FRACTION,
      black_hole: template.structure.kind === 'galaxy',
      frugal: tally.consumablesUsed === 0,
      below_cmb: this.belowCmb,
    };
    this.receipt = {
      templateId: template.id,
      targetName: s.targetName,
      noticeNumber: s.noticeNumber,
      elapsedSec: s.elapsedSec,
      targetSec: s.targetSec,
      voxelIncome: tally.voxelIncome,
      contractReward: reward.credits,
      baseContractReward: getContractReward(template, multiplier, Infinity).credits,
      speedBonus: reward.speedBonus,
      consumableSpend: tally.consumableSpend,
      net: tally.voxelIncome + reward.credits - tally.consumableSpend,
      xpGained,
      levelUps,
      stamps: RECEIPT_STAMPS.filter(st => conditions[st.condition])
        .sort((a, b) => Number(expansionStamps.has(b.condition)) - Number(expansionStamps.has(a.condition)))
        .slice(0, MAX_RECEIPT_STAMPS),
      footerKo: RECEIPT_FOOTERS[Math.floor(this.siteRng() * RECEIPT_FOOTERS.length)],
    };
    if (template.tier >= 6 && !this.state.firstCosmicReceiptSeen) {
      this.receipt.scaleVoxels = s.initialVoxelCount;
      this.state.firstCosmicReceiptSeen = true;
    }
    const st = this.state.stats;
    st.contractsCompleted++;
    st.completedByTemplate[template.id] = (st.completedByTemplate[template.id] ?? 0) + 1;
    if (!this.state.completedTemplates.includes(template.id)) this.state.completedTemplates.push(template.id);
    this.promotions.push(...levelUps);
    this.releaseSite();
    this.refreshBoard();
    this.changePhase('receipt');
    this.bus.emit('site:completed', { receipt: this.receipt });
    this.save();
  }
  confirmReceipt() {
    if (this.phase !== 'receipt' && !this.promotions.length) return;
    if (this.promotions.length) {
      this.promotions.shift();
      if (!this.promotions.length && this.phase === 'board' &&
          ((this.licenseLevel >= 12 && !this.state.stats.endingSeen) ||
           (this.licenseLevel >= 20 && !this.state.stats.multiverseEndingSeen))) this.afterReceipt();
      this.bus.emit('ui:changed', { overlay: null });
    } else this.afterReceipt();
    this.save();
  }
  private afterReceipt() {
    if (this.licenseLevel >= 20 && !this.state.stats.multiverseEndingSeen) this.state.endingTier = 20;
    else if (this.licenseLevel >= 12 && !this.state.stats.endingSeen) this.state.endingTier = 12;
    else {
      this.changePhase('board');
      return;
    }
    this.changePhase('ending');
  }
  confirmEnding() {
    if (this.phase === 'ending') {
      this.state.stats.endingSeen = true;
      if (this.state.endingTier === 20) this.state.stats.multiverseEndingSeen = true;
      this.changePhase('board');
      this.save();
    }
  }
  confirmModal() {
    if (this.overlay) this.openModal(null);
    else if (this.phase === 'intro') this.confirmIntro();
    else if (this.promotions.length || this.phase === 'receipt') this.confirmReceipt();
    else this.confirmEnding();
  }
  spawnAlien(trait: AlienTraitId, count = 1, secondary: AlienTraitId | null = null) {
    if (
      !this.entities ||
      !this.site ||
      !ALIEN_TRAIT_IDS.includes(trait) ||
      (secondary !== null && !ALIEN_TRAIT_IDS.includes(secondary)) ||
      !Number.isFinite(count)
    )
      return 0;
    const e = this.entities,
      g = this.site.grid,
      indices: number[] = [];
    for (const i of g.sortedActive()) if (g.flags[i] & FLAG_EXPOSED && g.isSolidSupport(i)) indices.push(i);
    if (!indices.length) return 0;
    const species = this.makeSpecies(trait, secondary);
    let n = 0;
    for (; n < Math.floor(count); n++) {
      const pos = g.worldOf(indices[Math.floor(this.siteRng() * indices.length)]);
      if (e.ecology) {
        if (e.ecology.fauna.length >= 24) break;
        e.ecology.evolve(trait,secondary,pos,'native');
      } else if (e.spawnAlien(species, 'native', pos) === null) break;
    }
    return n;
  }
  makeSpecies(trait: AlienTraitId, secondary: AlienTraitId | null = null) {
    const s = generateAlienSpecies([trait], false, this.siteRng);
    s.secondary = secondary;
    s.fullNameKo =
      s.nameKo +
      ' (' +
      [getAlienTrait(trait).epithetKo, ...(secondary ? [getAlienTrait(secondary).epithetKo] : [])].join('·') +
      ')';
    return s;
  }
  setTemperature(tempK: number) {
    if (!this.site || !Number.isFinite(tempK)) return;
    this.site.tempK = Math.max(MIN_TEMPERATURE_K, tempK);
    this.site.thermal.freezePass();
    this.bus.emit('temp:changed', { tempK: this.site.tempK });
  }
  triggerEvent(id: string) {
    const event = BUREAUCRATIC_EVENTS.find((e) => e.id === id);
    if (!event || !this.site || this.popup) return false;
    this.popup = { event, remainingSec: EVENT_AUTO_DISMISS_SEC };
    this.seen.add(id);
    this.nextEvent = this.site.elapsedSec + between(this.siteRng, POPUP_INTERVAL_SEC);
    this.bus.emit('event:shown', { event });
    return true;
  }
  private applyEffect(e: EventEffect) {
    const s = this.site!;
    switch (e.kind) {
      case 'credits_indexed':
        this.credits(e.amount * s.template.siteCostMult, 'event');
        break;
      case 'credits_flat':
        this.credits(e.amount, 'event');
        break;
      case 'credits_pct':
        this.credits(this.state.credits * e.pct, 'event');
        break;
      case 'contract_reward_mult':
        this.rewardMult *= e.mult;
        break;
      case 'temp_shift_pct':
        this.setTemperature(s.tempK + s.ambientTempK * e.pct);
        break;
      case 'free_uses':
        this.tools.freeUses[e.tool] = (this.tools.freeUses[e.tool] ?? 0) + e.count;
        break;
      case 'license_xp_pct':
        this.extraXp += s.template.licenseXp * e.pct;
        break;
      case 'spawn_aliens':
        this.spawnAlien(e.trait, e.count);
        break;
      case 'cooldowns_reset':
        this.tools.resetCooldowns();
        break;
      case 'nothing':
        break;
      default:
        this.effects.push({ ...e, remainingSec: e.durationSec });
    }
  }
  private syncEffects() {
    const s = this.site!,
      entities = this.entities!;
    s.eventDamageMult = s.eventVoxelCreditMult = entities.robotSpeed = 1;
    this.tools.disabled = entities.robotsDisabled = false;
    for (const e of this.effects) {
      switch (e.kind) {
        case 'damage_mult':
          s.eventDamageMult *= e.mult;
          break;
        case 'voxel_credit_mult':
          s.eventVoxelCreditMult *= e.mult;
          break;
        case 'robot_speed_mult':
          entities.robotSpeed *= e.mult;
          break;
        case 'robots_disabled':
          entities.robotsDisabled = true;
          break;
        case 'tools_disabled':
          this.tools.disabled = true;
          break;
      }
    }
  }
  chooseEvent(choice: 0 | 1, auto = false) {
    if (!this.popup || !this.site || !(choice === 0 || choice === 1)) return;
    const event = this.popup.event;
    this.popup = null;
    for (const e of event.choices[choice].effects) this.applyEffect(e);
    this.syncEffects();
    this.bus.emit('event:resolved', { eventId: event.id, choice, auto });
    this.bus.emit('toast', { textKo: event.choices[choice].resultKo, tone: 'info' });
    this.save();
  }
  resolveEvent(choice: 0 | 1) {
    this.chooseEvent(choice);
  }
  private updateEvents(dt: number) {
    for (const e of this.effects) e.remainingSec -= dt;
    if (this.effects.some((e) => e.remainingSec <= 0)) {
      this.effects = this.effects.filter((e) => e.remainingSec > 0);
      this.syncEffects();
    }
    if (this.popup) {
      this.popup.remainingSec -= dt;
      if (this.popup.remainingSec <= 1e-8) this.chooseEvent(1, true);
      return;
    }
    const s = this.site!,
      entities = this.entities!;
    if (s.elapsedSec + 1e-9 < this.nextEvent || this.seen.size >= POPUP_EVENTS_PER_CONTRACT_MAX) return;
    const ev = pickBureaucraticEvent(
      {
        tier: s.template.tier,
        robotsDeployed: !!entities.count('robot'),
        aliensPresent: !!entities.count('alien') || !!entities.ecology?.fauna.length,
        citiesPresent: s.meta.hasCities,
        coolingActive: entities.coolingSources().length > 0,
        seen: this.seen,
      },
      this.siteRng,
    );
    if (ev) this.triggerEvent(ev.id);
    else this.nextEvent = s.elapsedSec + between(this.siteRng, POPUP_INTERVAL_SEC);
  }
  private tick(dt: number) {
    if (this.phase !== 'site' || !this.site || !this.entities || this.blockingOverlay) return;
    const s = this.site,
      m = this.state.market;
    s.elapsedSec += dt;
    this.state.stats.playSec += dt;
    const context = this.getToolContext()!;
    this.tools.update(context, dt, this.pick);
    this.entities.update(context, dt);
    s.thermal.update(dt, this.entities.coolingSources());
    if (!this.horizonNoticeShown) {
      const guidance = s.freezeGuidance();
      if (guidance) {
        this.horizonNoticeShown = true;
        this.bus.emit('toast', { tone: 'info', textKo: UI_TEXT[guidance] });
      }
    }
    if (s.isComplete()) {
      this.completeContract();
      return;
    }
    this.updateEvents(dt);
    m.remainingSec -= dt;
    if (m.remainingSec <= 0) {
      m.category = m.category ? null : MATERIAL_CATEGORIES[Math.floor(this.siteRng() * MATERIAL_CATEGORIES.length)];
      m.remainingSec = m.category ? MARKET_SURGE_SEC : MARKET_INTERVAL_SEC;
      this.bus.emit('market:changed', { ...m });
    }
  }
  private advance(seconds: number, cap: number) {
    if (!Number.isFinite(seconds) || seconds <= 0) return;
    this.accumulator += seconds;
    const steps = Math.min(cap, Math.floor((this.accumulator + 1e-9) / SIM_STEP_SEC));
    const start = performance.now();
    for (let n = 0; n < steps; n++) this.tick(SIM_STEP_SEC);
    if (steps) this.simMsPerStep = (performance.now() - start) / steps;
    this.accumulator = Math.max(0, this.accumulator - steps * SIM_STEP_SEC);
    if (steps === cap && this.accumulator >= SIM_STEP_SEC) this.accumulator %= SIM_STEP_SEC;
  }
  private autosave(real: number) {
    if (this.saveDirty) {
      this.dirtyElapsed += real;
      if (this.dirtyElapsed >= 1.5) {
        this.saveDirty = false;
        this.dirtyElapsed = 0;
        this.saveElapsed = 0;
        this.save();
        return;
      }
    }
    this.saveElapsed += real;
    if (this.saveElapsed >= AUTOSAVE_INTERVAL_SEC) {
      this.saveDirty = false;
      this.dirtyElapsed = 0;
      this.saveElapsed %= AUTOSAVE_INTERVAL_SEC;
      this.save();
    }
  }
  step(seconds: number) {
    this.advance(seconds, Infinity);
    if (Number.isFinite(seconds) && seconds > 0) this.autosave(seconds);
  }
  update(dtReal: number) {
    if (!Number.isFinite(dtReal) || dtReal < 0) return;
    this.advance(Math.min(dtReal, MAX_FRAME_SEC) * this.timeScale, MAX_FRAME_STEPS);
    this.autosave(dtReal);
  }
  private serializeActiveSite(): SavedSite | null {
    const s = this.site;
    if (this.phase !== 'site' || !s || !this.entities) return null;
    const g = s.grid;
    const phaseHistory: NonNullable<SavedSite['phaseHistory']> = [];
    const cleared = packCleared(s);
    const damaged: Array<[number, number]> = [];
    const added: Array<[number, MaterialId, number]> = [];
    for (const i of g.sortedActive()) {
      const m = g.materialDef(i);
      const phase = g.phaseOf(i);
      let savedHp = g.hp[i];
      let savedMaxHp = m ? getVoxelMaxHp(m, phase ?? 'solid', s.hpScale) : 0;
      if (m && phase) {
        const wasFlash = !!(g.flags[i] & FLAG_FLASH);
        const flash = !m.requiresFreeze && g.flashUntil[i] > s.elapsedSec;
        const effective = s.thermal.effectiveTemp(i);
        const prevPhase = wasFlash && !flash ? null : phase;
        const resolved = m.state === 'solid' ? 'solid' : resolvePhase(m, prevPhase, effective, flash);
        savedMaxHp = getVoxelMaxHp(m, resolved, s.hpScale);
        if ((phase === 'solid') !== (resolved === 'solid')) {
          const prevMaxHp = getVoxelMaxHp(m, phase, s.hpScale);
          savedHp = g.hp[i] >= prevMaxHp ? savedMaxHp : (g.hp[i] / prevMaxHp) * savedMaxHp;
        }
        if ((resolved === 'solid' || resolved === 'liquid') && m.state !== 'solid' &&
            (flash || resolved !== resolvePhase(m, null, effective, false))) {
          phaseHistory.push([i, resolved, flash ? g.flashUntil[i] : 0]);
        }
      }
      if (!m) continue;
      if (g.material[i] !== s.initialMaterial[i]) {
        added.push([i, m.id, savedHp]);
        continue;
      }
      if (s.template.tier < 6 && savedHp < savedMaxHp) {
        damaged.push([i, savedHp]);
      }
    }
    return {
      templateId: s.template.id,
      seed: s.seed,
      modifiers: [...s.modifiers],
      bonusTargetSec: s.bonusTargetSec,
      addedVoxelCount: s.addedVoxels,
      elapsedSec: s.elapsedSec,
      tempK: s.tempK,
      belowCmb: this.belowCmb,
      horizonNoticeShown: this.horizonNoticeShown,
      tally: { ...s.tally },
      selectedTool: this.tools.selected,
      abductionMode: this.tools.abductionMode,
      selectedBayKey: this.tools.selectedBayKey,
      cleared,
      ...(s.template.tier >= 6 ? { hpRatios: packHp(s) } : {}),
      damaged,
      ...(phaseHistory.length ? { phaseHistory } : {}),
      ...(added.length ? { added } : {}),
      ecology: this.entities.ecology?.save(),
      entities: this.entities.serialize(),
    };
  }
  saveState() {
    const snapshot = Object.assign(new GameState(), this.state, {
      bay: structuredClone(this.state.bay),
      activeSite: this.serializeActiveSite(),
      pendingPromotions: this.promotions.map(p => p.level),
    });
    for (const e of this.entities?.aliens() ?? [])
      if (e.origin === 'deployed' && !e.bred && !e.swellUntil) snapshot.addToBay(e.species);
    return snapshot;
  }
  save() {
    this.saveDirty = false;
    this.dirtyElapsed = 0;
    if (!this.storage) return false;
    const written = SaveSystem.save(this.saveState(), this.storage);
    if (written) this.bus.emit('save:written', { at: Date.now() });
    return written;
  }
  replaceState(next: GameState) {
    this.releaseSite();
    Object.assign(this.state, next);
    this.announced = new Set(this.unlockedAchievements().map(a => a.id));
    this.receipt = null;
    this.promotions = [];
    this.tools.select('pickaxe');
    this.tools.setAbductionMode('abduct');
    this.tools.selectBaySpecies(null);
    this.accumulator = this.saveElapsed = 0;
    this.enterSavedPhase();
  }
  startNewGame() {
    const replayIntro = this.phase !== 'ending';
    if (this.spinOff() && replayIntro) this.changePhase('intro');
  }
  resetSave() {
    this.replaceState(SaveSystem.reset(this.storage));
  }
}
