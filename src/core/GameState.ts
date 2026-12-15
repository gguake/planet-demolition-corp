import type { CosmicEntityId } from '../data/cosmicEntities.ts';
import type { EcologySave } from '../entities/CosmicEntity.ts';
import type { CosmicProject } from './progression.ts';
import type { CosmicTier, CosmicToolId } from '../data/index.ts';
import type { DeviceProgress } from '../entities/Device.ts';
import {
  getAlienTrait, getPolicyStats, getPrestigeStats, getAchievementBuffs,
  getPriceIndexForLicense, getGlobalStat,
  MATERIAL_CATEGORIES,
  MARKET_INTERVAL_SEC,
  speciesStackKey,
  START_CREDITS,
} from '../data/index.ts';
import type { AchievementMetric, ContractModifierId, CorporatePolicyId, AbductionMode, AlienSpecies, AlienTraitId, MaterialCategory, MaterialId, ToolId } from '../data/index.ts';
import type { Alien } from '../entities/Alien.ts';
import type { DeviceKind } from '../entities/Device.ts';
import type { SiteTally } from '../world/Site.ts';
import type { Vec3 } from './rng.ts';

export interface ContractOffer {
  templateId: string;
  seed: number;
  targetName: string;
  noticeNumber: string;
  reasonKo: string;
  modifiers: ContractModifierId[];
}
export interface BayStack {
  form: 'base' | 'evolved' | 'cosmic';
  originTier: CosmicTier;
  locked: boolean;
  entityId?: string;
  primary: AlienTraitId;
  secondary: AlienTraitId | null;
  nameKo: string;
  count: number;
}
export interface PlayerStats {
  contractsCompleted: number;
  voxelsDestroyed: number;
  totalCreditsEarned: number;
  maxChainDepth: number;
  aliensAbducted: number;
  maxPoliciesOwned: number;
  maxLicenseLevel: number;
  slagDestroyed: number;
  criticalHits: number;
  multiverseEndingSeen: boolean;
  playSec: number;
  completedByTemplate: Record<string, number>;
  introSeen: boolean;
  endingSeen: boolean;
}
export type SavedEntity =
  | { kind: 'robot'; pos: Vec3; supportIndex: number; stunnedUntil: number }
  | { kind: DeviceKind; progress?: DeviceProgress; pos: Vec3; up?: Vec3; supportIndex: number; lastPlacedAt?: number; nextPulse?: number }
  | {
      kind: 'bomb' | 'cryo_bomb';
      up?: Vec3;
      pos: Vec3;
      supportIndex: number;
      detonateAt: number;
      chainDepth: number;
    }
  | {
      kind: 'alien';
      bred?: boolean;
      species: AlienSpecies;
      origin: 'native' | 'deployed';
      pos: Vec3;
      supportIndex: number;
      hp: number;
      maxHp: number;
      stunnedUntil?: number;
      next?: Alien['next'];
      meals: number;
      scale: number;
      acclMinK?: number;
      acclMaxK?: number;
      thermalState?: 'cold' | 'heat' | 'ok';
      thermalStressSec?: number;
      swellUntil: number;
      chainDepth: number;
      home: Vec3;
    };
export interface SavedSite {
  templateId: string;
  seed: number;
  modifiers: ContractModifierId[];
  bonusTargetSec: number;
  addedVoxelCount?: number;
  elapsedSec: number;
  tempK: number;
  belowCmb: boolean;
  horizonNoticeShown: boolean;
  tally: SiteTally;
  selectedTool: ToolId;
  abductionMode: AbductionMode;
  selectedBayKey: string | null;
  cleared: number[] | { n: number; bits: string; size?: number };
  /** layout revision this site was dug under, when it no longer matches the generator */
  legacyLayout?: 3 | 4;
  hpRatios?: string;
  damaged: Array<[number, number]>;
  /** Only phases held by heating hysteresis or an active flash need to be saved. */
  phaseHistory?: Array<[index: number, phase: 'solid' | 'liquid', flashUntil: number]>;
  added?: Array<[number, MaterialId, number]>;
  ecology?: EcologySave;
  entities: SavedEntity[];
}

export class GameState {
  cosmicVouchers = 0;
  zoomSeen = false;
  seenCosmicEntities: CosmicEntityId[] = [];
  seenEvolvedTraits: AlienTraitId[] = [];
  cosmicTools: CosmicToolId[] = [];
  cosmicProject: CosmicProject | null = null;
  pendingGrandfatherChoice = false;
  cosmicTransitionSeen = false;
  firstCosmicReceiptSeen = false;
  migrationRefund = 0;
  purchasedResources: Partial<Record<MaterialCategory, { quantity: number; unitCost: number }>> = {};
  lastSale: { stack: BayStack; amount: number; expires: number } | null = null;
  credits = START_CREDITS;
  resources = Object.fromEntries(MATERIAL_CATEGORIES.map((c) => [c, 0])) as Record<MaterialCategory, number>;
  licenseXp = 0;
  pendingPromotions: number[] = [];
  upgradeLevels: Record<string, number> = {};
  bay: Record<string, BayStack> = {};
  board: ContractOffer[] = [];
  stats: PlayerStats = {
    contractsCompleted: 0,
    voxelsDestroyed: 0,
    totalCreditsEarned: 0,
    maxChainDepth: 0,
    aliensAbducted: 0,
    maxPoliciesOwned: 0,
    maxLicenseLevel: 1,
    slagDestroyed: 0,
    criticalHits: 0,
    multiverseEndingSeen: false,
    playSec: 0,
    completedByTemplate: {},
    introSeen: false,
    endingSeen: false,
  };
  settings = { reducedMotion: false, sfxVolume: 0.5, music: false, autoSell: false, hoverMine: true };
  discoveredMaterials: MaterialId[] = [];
  completedTemplates: string[] = [];
  seenAlienTraits: AlienTraitId[] = [];
  claimedStipends: string[] = [];
  market: { category: MaterialCategory | null; remainingSec: number } = {
    category: null,
    remainingSec: MARKET_INTERVAL_SEC,
  };
  policies: CorporatePolicyId[] = [];
  claimedAchievements: string[] = [];
  prestigeShares = 0;
  prestigePerks: Record<string, number> = {};
  endingTier: 12 | 20 = 12;
  prestige = 0;
  spinOffBaseline = { contractsCompleted: 0, voxelsDestroyed: 0, totalCreditsEarned: 0 };
  get runStats() {
    const b = this.spinOffBaseline, s = this.stats;
    return { contractsCompleted: s.contractsCompleted - b.contractsCompleted,
      voxelsDestroyed: s.voxelsDestroyed - b.voxelsDestroyed, totalCreditsEarned: s.totalCreditsEarned - b.totalCreditsEarned };
  }
  get buffs() {
    return { policyStats: getPolicyStats(this.policies), prestigeStats: getPrestigeStats(this.prestigePerks, this.prestige),
      achievementBuffs: getAchievementBuffs(this.claimedAchievements) };
  }
  get metrics(): Record<AchievementMetric, number> {
    return { ...this.stats, prestige: this.prestige, policiesOwned: this.stats.maxPoliciesOwned,
      materialsDiscovered: this.discoveredMaterials.length, bodiesCompleted: this.completedTemplates.length,
      traitsDiscovered: this.seenAlienTraits.length };
  }
  activeSite: SavedSite | null = null;
  static createNew() {
    return new GameState();
  }
  bayStack(key: string | null): BayStack | undefined {
    if (key && Object.hasOwn(this.bay, key)) return this.bay[key];
    return Object.values(this.bay).reduce<BayStack | undefined>(
      (best, stack) => (!best || stack.count > best.count ? stack : best),
      undefined,
    );
  }
  get bayUsed() {
    return Object.values(this.bay).reduce((n, s) => n + s.count * baySlots(s), 0);
  }
  get bayCapacity() {
    return getGlobalStat('bayCapacity', this.upgradeLevels);
  }
  addToBay(species: Pick<AlienSpecies, 'nameKo' | 'primary' | 'secondary'> & Partial<BayStack>, count = 1) {
    const accepted = Math.max(
      0,
      Math.min(Math.floor(count), Math.floor((this.bayCapacity - this.bayUsed) / baySlots(species))),
    );
    if (!Number.isFinite(accepted) || !accepted) return 0;
    const key = bayKey(species);
    const tier = species.originTier ?? 1;
    const stack = (this.bay[key] ??= {
      form: species.form ?? 'base', originTier: tier, locked: species.locked ?? false, entityId: species.entityId,
      primary: species.primary,
      secondary: species.secondary,
      nameKo: species.nameKo,
      count: 0,
    });
    if (species.form !== 'cosmic') for (const trait of [species.primary, species.secondary])
      if (trait && !this.seenAlienTraits.includes(trait)) this.seenAlienTraits.push(trait);
    stack.originTier = Math.min(stack.originTier, tier) as CosmicTier;
    stack.locked ||= !!species.locked;
    stack.count += accepted;
    return accepted;
  }
}
export function fusionCost(license: number) { return 250 * getPriceIndexForLicense(license); }
export function bayKey(s: Pick<BayStack, 'primary' | 'secondary'> & Partial<BayStack>) {
  if (s.form === 'cosmic') return 'cos:' + s.entityId;
  return (s.form === 'evolved' ? 'evo:' : '') + speciesStackKey(s.primary, s.secondary);
}
export function baySlots(s: Pick<BayStack, 'primary' | 'secondary'> & Partial<BayStack>) {
  if (s.form === 'cosmic') return ['boltzmann_auditor','universe_shepherd'].includes(s.entityId ?? '') ? 6 :
    ['accretion_moth','silent_sniper','void_angler','causality_clerk'].includes(s.entityId ?? '') ? 4 : 3;
  return Math.max(getAlienTrait(s.primary).stats.baySlots, s.secondary ? getAlienTrait(s.secondary).stats.baySlots : 0);
}
