import { COSMIC_ENTITY_IDS, isEntityId } from '../data/cosmicEntities.ts';
import type { CosmicActor, EcologySave } from '../entities/CosmicEntity.ts';
import { REV5_UPGRADES, REV5_REWARDS } from '../data/rev5Snapshot.ts';
import { COSMIC_IDS, isGateTool, PROJECT_PAYMENTS, curveCost, getMaxTierForLicense, UPGRADE_BY_ID } from '../data/index.ts';
import type { CosmicTier } from '../data/index.ts';
import { bankXp, effectiveLicenseLevel, defaultTool, toolAccess } from './progression.ts';
import { LEGACY_VOXELS, savedProgress } from './voxelSave.ts';
import { validPacked } from './voxelSave.ts';
import {
  ALIEN_TRAIT_IDS,
  ALL_UPGRADES,
  CELESTIAL_BODIES,
  CELESTIAL_BODY_BY_ID,
  CONTRACT_BOARD_SIZE, CONTRACT_MODIFIER_IDS, CORPORATE_POLICY_IDS, ACHIEVEMENTS, PRESTIGE_PERKS,
  getPolicyStats, getLicenseLevelDef, getLicenseLevelForXp,
  LEGACY_SAVE_KEY,
  MATERIAL_CATEGORIES,
  MATERIAL_IDS,
  SAVE_KEY,
  TOOL_IDS,
} from '../data/index.ts';
import type { AlienSpecies, MaterialId } from '../data/index.ts';
import { GameState } from './GameState.ts';
import { consignment } from '../data/bio.ts';
import type { BayStack, ContractOffer, SavedEntity, SavedSite } from './GameState.ts';
import type { Vec3 } from './rng.ts';

export interface SaveStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}
function record(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}
function positive(n: unknown, fallback = 0) {
  return typeof n === 'number' && Number.isFinite(n) && n >= 0 ? n : fallback;
}
function known<T extends string>(values: readonly T[], value: unknown): value is T {
  return values.includes(value as T);
}
function ids<T extends string>(input: unknown, valid: readonly T[]): T[] {
  return Array.isArray(input) ? [...new Set(input.filter((v): v is T => known(valid, v)))] : [];
}
const bodies = CELESTIAL_BODIES.map((b) => b.id);
function vec3(value: unknown, fallback: Vec3 = { x: 0, y: 0, z: 0 }): Vec3 {
  const r = record(value);
  return {
    x: typeof r.x === 'number' && Number.isFinite(r.x) ? r.x : fallback.x,
    y: typeof r.y === 'number' && Number.isFinite(r.y) ? r.y : fallback.y,
    z: typeof r.z === 'number' && Number.isFinite(r.z) ? r.z : fallback.z,
  };
}
function parseDeviceProgress(value: unknown) {
  const p = record(value);
  return { free: p.free === true, focusUntil: positive(p.focusUntil), readyAt: positive(p.readyAt),
    relocateAt: positive(p.relocateAt), pulses: Math.floor(positive(p.pulses)), pressure: positive(p.pressure),
    mined: Math.floor(positive(p.mined)), advance: positive(p.advance), charge: positive(p.charge) };
}
function parseSavedEntity(value: unknown): SavedEntity | null {
  const e = record(value);
  const pos = vec3(e.pos);
  const supportIndex = typeof e.supportIndex === 'number' && Number.isInteger(e.supportIndex) ? e.supportIndex : -1;
  switch (e.kind) {
    case 'robot':
      return { kind: 'robot', pos, supportIndex, stunnedUntil: positive(e.stunnedUntil) };
    case 'cryo_tower':
    case 'dyson_cooler':
    case 'heat_death_executor':
    case 'von_neumann_union':
    case 'quasar_rig':
    case 'vacuum_collapse_post':
    case 'nanite_hive':
    case 'seismic_thumper':
      return { kind: e.kind, pos, progress: e.progress ? parseDeviceProgress(e.progress) : undefined, up: e.up ? vec3(e.up) : undefined, supportIndex,
        lastPlacedAt: positive(e.lastPlacedAt), nextPulse: typeof e.nextPulse === 'number' ? positive(e.nextPulse) : undefined };
    case 'bomb':
    case 'cryo_bomb':
      return {
        kind: e.kind,
        pos,
        supportIndex,
        up: e.up ? vec3(e.up) : undefined,
        detonateAt: positive(e.detonateAt),
        chainDepth: Math.floor(positive(e.chainDepth)),
      };
    case 'alien': {
      const sp = record(e.species);
      if (
        !known(ALIEN_TRAIT_IDS, sp.primary) ||
        (sp.secondary !== null && !known(ALIEN_TRAIT_IDS, sp.secondary)) ||
        typeof sp.nameKo !== 'string'
      )
        return null;
      const species: AlienSpecies = {
        ...(typeof sp.originTier === 'number' ? { originTier: Math.max(1, Math.min(10, Math.floor(sp.originTier))), locked: sp.locked === true } : {}),
        primary: sp.primary,
        secondary: sp.secondary,
        nameKo: sp.nameKo,
        fullNameKo: typeof sp.fullNameKo === 'string' ? sp.fullNameKo : sp.nameKo,
      };
      return {
        kind: 'alien', bred: e.bred === true,
        species,
        origin: e.origin === 'deployed' ? 'deployed' : 'native',
        pos,
        supportIndex,
        hp: Math.max(0.1, positive(e.hp, 10)),
        maxHp: Math.max(0.1, positive(e.maxHp, 10)),
        stunnedUntil: positive(e.stunnedUntil),
        next: Object.fromEntries(Object.entries(record(e.next)).filter(([key, time]) =>
          ['exploder', 'divider', 'leech', 'quantum', 'miner', 'rock_eater', 'thumper', 'nibble', 'poop', 'wander', 'melter', 'thermalSay'].includes(key) &&
          typeof time === 'number' && Number.isFinite(time) && time >= 0)),
        meals: Math.floor(positive(e.meals)),
        scale: Math.max(0.2, positive(e.scale, 1)),
        acclMinK: positive(e.acclMinK) || undefined,
        acclMaxK: positive(e.acclMaxK) || undefined,
        thermalState: e.thermalState === 'heat' || e.thermalState === 'cold' ? e.thermalState : 'ok',
        thermalStressSec: positive(e.thermalStressSec),
        swellUntil: positive(e.swellUntil),
        chainDepth: Math.floor(positive(e.chainDepth)),
        home: vec3(e.home, pos),
      };
    }
    default:
      return null;
  }
}
function parseEcology(value: unknown): EcologySave | undefined {
  const raw = record(value);
  if (!Array.isArray(raw.actors)) return;
  const actors: CosmicActor[] = [];
  const array = (v: unknown): unknown[] => Array.isArray(v) ? v : [];
  const used: EcologySave['used'] = {};
  for (const [id, n] of Object.entries(record(raw.used))) if (isGateTool(id)) used[id] = positive(n);
  const halted = record(raw.halted);
  for (const v of raw.actors.slice(0,64)) {
    const a = record(v);
    const base = { id: -Math.max(1,Math.floor(positive(-(Number(a.id)),actors.length+1))),
      pos: vec3(a.pos), origin: a.origin === 'deployed' ? 'deployed' as const : 'native' as const,
      originTier: Math.max(1,Math.min(10,Math.floor(positive(a.originTier,6)))) as CosmicTier,
      locked: a.locked === true, next: positive(a.next) };
    if (actors.some(b => b.id === base.id)) continue;
    if (a.kind === 'cosmic' && isEntityId(a.species)) {
      if (base.origin === 'native' && actors.some(b => b.kind === 'cosmic' && b.origin === 'native')) continue;
      actors.push({ ...base, kind:'cosmic', species:a.species, stability:Math.min(100,positive(a.stability)),
        consent:Math.min(100,positive(a.consent)), stamina:Math.min(3,Math.floor(positive(a.stamina))),
        thresholds:positive(a.thresholds)&7, stunnedUntil:positive(a.stunnedUntil), exhaustedUntil:positive(a.exhaustedUntil),
        restUntil:positive(a.restUntil), trailUntil:positive(a.trailUntil), from:vec3(a.from), to:vec3(a.to),
        flightStart:positive(a.flightStart), flightEnd:positive(a.flightEnd), dodgeAt:positive(a.dodgeAt),
        past:array(a.past).slice(-30).map(p => ({time:positive(record(p).time),pos:vec3(record(p).pos)})),
        target:vec3(a.target), warningUntil:positive(a.warningUntil), activeUntil:positive(a.activeUntil),
        device:positive(a.device), audited:typeof a.audited === 'string' && isGateTool(a.audited) ? a.audited : null,
        line:Math.min(2,Math.floor(positive(a.line))), speakUntil:positive(a.speakUntil), tether:positive(a.tether),
        phase:a.phase === 'alert' || a.phase === 'fleeing' || a.phase === 'exhausted' ? a.phase : 'calm' });
    } else if (a.kind === 'evolved' && known(ALIEN_TRAIT_IDS,a.primary)) {
      const timers: Partial<Record<typeof ALIEN_TRAIT_IDS[number],number>> = {};
      for (const [id,t] of Object.entries(record(a.timers))) if (known(ALIEN_TRAIT_IDS,id)) timers[id] = positive(t);
      actors.push({ ...base, kind:'evolved', primary:a.primary, secondary:known(ALIEN_TRAIT_IDS,a.secondary) ? a.secondary : null,
        bred:a.bred === true, guard:a.guard === true, meals:positive(a.meals), timers,
        colonies:array(a.colonies).slice(0,4).map(p => vec3(p)) });
    }
  }
  return { actors, used, restored:Math.floor(positive(raw.restored)), last:raw.last ? vec3(raw.last) : null,
    zeroYield:array(raw.zeroYield).filter((n): n is number => Number.isSafeInteger(n) && Number(n)>=0 && Number(n)<700000),
    history:array(raw.history).flatMap(v => {
      const h = record(v);
      return known(MATERIAL_IDS,h.material) && Number.isSafeInteger(h.index) && Number(h.index)>=0 && Number(h.index)<700000 ?
        [{index:Number(h.index), material:h.material, time:positive(h.time), credits:positive(h.credits)}] : [];
    }),
    repeats:array(raw.repeats).slice(0,256).map(record).map(r => ({ pos:vec3(r.pos), radius:Math.min(32,positive(r.radius)),
      power:positive(r.power), due:positive(r.due) })),
    halted:typeof halted.kind === 'string' ? { kind:halted.kind,pos:vec3(halted.pos),until:positive(halted.until) } : null };
}
function parseSavedSite(value: unknown): SavedSite | null {
  const s = record(value);
  if (!known(bodies, s.templateId) || !Number.isInteger(s.seed)) return null;
  const tl = record(s.tally);
  const limit = Math.max(33, CELESTIAL_BODY_BY_ID[s.templateId].gridSize) ** 3;
  const cleared = Array.isArray(s.cleared)
    ? [...new Set(s.cleared.filter((n): n is number => Number.isSafeInteger(n) && n >= 0 && n < limit))]
    : validPacked(s.cleared) ? s.cleared : null;
  if (!cleared && s.cleared !== undefined) return null;
  let hpRatios: string | undefined;
  if (s.hpRatios !== undefined) {
    if (!cleared || Array.isArray(cleared) || typeof s.hpRatios !== 'string' ||
      s.hpRatios.length !== 4 * Math.ceil(cleared.n / 3) || atob(s.hpRatios).length !== cleared.n ||
      btoa(atob(s.hpRatios)) !== s.hpRatios || CELESTIAL_BODY_BY_ID[s.templateId].tier < 6) return null;
    hpRatios = s.hpRatios;
  }
  const damaged = Array.isArray(s.damaged)
    ? s.damaged.filter(
        (pair): pair is [number, number] =>
          Array.isArray(pair) &&
          pair.length === 2 &&
          typeof pair[0] === 'number' &&
          Number.isInteger(pair[0]) &&
          pair[0] >= 0 &&
          typeof pair[1] === 'number' &&
          Number.isFinite(pair[1]) &&
          pair[1] > 0,
      )
    : [];
  const phaseHistory: SavedSite['phaseHistory'] = [];
  if (Array.isArray(s.phaseHistory)) {
    for (const entry of s.phaseHistory) {
      if (!Array.isArray(entry) || entry.length !== 3) continue;
      const [index, phase, until] = entry;
      if (Number.isSafeInteger(index) && index >= 0 && (phase === 'solid' || phase === 'liquid'))
        phaseHistory.push([index, phase, positive(until)]);
    }
  }
  const added = Array.isArray(s.added)
    ? s.added.filter(
        (entry): entry is [number, MaterialId, number] =>
          Array.isArray(entry) &&
          entry.length === 3 &&
          typeof entry[0] === 'number' &&
          Number.isInteger(entry[0]) &&
          entry[0] >= 0 &&
          known(MATERIAL_IDS, entry[1]) &&
          typeof entry[2] === 'number' &&
          Number.isFinite(entry[2]) &&
          entry[2] > 0,
      )
    : [];
  const entities = Array.isArray(s.entities)
    ? s.entities.map(parseSavedEntity).filter((e): e is SavedEntity => e !== null)
    : [];
  return {
    templateId: s.templateId,
    seed: s.seed as number,
    elapsedSec: positive(s.elapsedSec),
    bonusTargetSec: positive(s.bonusTargetSec),
    addedVoxelCount: Number.isSafeInteger(s.addedVoxelCount) ? positive(s.addedVoxelCount) : undefined,
    modifiers: ids(s.modifiers, CONTRACT_MODIFIER_IDS),
    tempK: positive(s.tempK, 160),
    belowCmb: s.belowCmb === true,
    horizonNoticeShown: s.horizonNoticeShown === true,
    tally: {
      voxelIncome: positive(tl.voxelIncome),
      consumableSpend: positive(tl.consumableSpend),
      consumablesUsed: Math.floor(positive(tl.consumablesUsed)),
      maxChainDepth: Math.floor(positive(tl.maxChainDepth)),
      abducted: Math.floor(positive(tl.abducted)),
      fluidDestroyed: Math.floor(positive(tl.fluidDestroyed)),
      unfrozenDestroyed: Math.floor(positive(tl.unfrozenDestroyed)),
      civilizationDestroyed: Math.floor(positive(tl.civilizationDestroyed)),
    },
    selectedTool: known(TOOL_IDS, s.selectedTool) ? s.selectedTool : 'pickaxe',
    abductionMode: s.abductionMode === 'deploy' ? 'deploy' : 'abduct',
    selectedBayKey: typeof s.selectedBayKey === 'string' ? s.selectedBayKey : null,
    cleared: cleared ?? [],
    ...(s.legacyLayout === 3 || s.legacyLayout === 4 ? { legacyLayout: s.legacyLayout } : s.legacyLayout === true ? { legacyLayout: 3 as const } : {}),
    damaged, hpRatios, ecology:parseEcology(s.ecology),
    ...(phaseHistory.length ? { phaseHistory } : {}),
    ...(added.length ? { added } : {}),
    entities,
  };
}

const LICENSE_CURVE = 3;
const V1_XP = [0, 200, 500, 940, 1600, 2440, 3700, 5100, 7200, 9400, 12700, 15900,
  20700, 25200, 31950, 38050, 47200, 55200, 67200, 77600];
// Curves 2 and 3 are identical from Lv11 onward.
const V2_XP = [0, 200, 500, 940, 1600, 2440, 10200, 14400, 20400, 26900, 36300];

function migrateLicenseXp(xp: number, curve: number) {
  if (curve >= LICENSE_CURVE) return xp;
  const old = curve === 2 ? V2_XP : V1_XP;
  const level = old.filter(start => xp >= start).length;
  const base = getLicenseLevelDef(level).xpRequired;
  const progress = xp - old[level - 1];
  if (level === old.length) return base + progress;
  const span = getLicenseLevelDef(level + 1).xpRequired - base;
  return base + Math.floor(progress * span / (old[level] - old[level - 1]));
}

export class SaveSystem {
  static export(state: GameState) {
    return JSON.stringify({ ...state, licenseCurve: LICENSE_CURVE, cosmicScaleRev: 6, version: 1, savedAt: Date.now() });
  }
  static parse(json: string): GameState | null {
    try {
      const raw = record(JSON.parse(json));
      if (raw.version !== 1 || typeof raw.credits !== 'number' || !Number.isFinite(raw.credits)) return null;
      let cosmicRev = 0;
      if (raw.cosmicScaleRev !== undefined) {
        if (typeof raw.cosmicScaleRev !== 'number' || !Number.isInteger(raw.cosmicScaleRev) || raw.cosmicScaleRev < 0 || raw.cosmicScaleRev > 6) {
          return null;
        }
        cosmicRev = raw.cosmicScaleRev;
      }
      const state = new GameState();
      state.credits = positive(raw.credits);
      const curve = positive(raw.licenseCurve, 1);
      state.licenseXp = migrateLicenseXp(positive(raw.licenseXp), curve);
      if (curve < 2 && !Object.hasOwn(raw, 'claimedAchievements')) state.licenseXp = Math.min(state.licenseXp, getLicenseLevelDef(12).xpRequired);
      if (cosmicRev === 6) {
        state.cosmicVouchers = Math.floor(positive(raw.cosmicVouchers));
        state.seenCosmicEntities = ids(raw.seenCosmicEntities,COSMIC_ENTITY_IDS);
        state.seenEvolvedTraits = ids(raw.seenEvolvedTraits,ALIEN_TRAIT_IDS);
        state.zoomSeen = raw.zoomSeen === true;
        state.cosmicTools = ids(raw.cosmicTools, COSMIC_IDS);
        state.pendingGrandfatherChoice = raw.pendingGrandfatherChoice === true && !state.cosmicTools.some(isGateTool);
        state.cosmicTransitionSeen = raw.cosmicTransitionSeen === true;
        state.firstCosmicReceiptSeen = raw.firstCosmicReceiptSeen === true;
        state.migrationRefund = positive(raw.migrationRefund);
        const project = record(raw.cosmicProject);
        const stage = project.stage;
        if (typeof project.target === 'string' && isGateTool(project.target) &&
            (stage === 0 || stage === 1 || stage === 2 || stage === 3) && !state.pendingGrandfatherChoice &&
            !state.cosmicTools.length && effectiveLicenseLevel(state) === 10)
          state.cosmicProject = { target: project.target, stage, paidCredits: PROJECT_PAYMENTS.slice(0,stage).reduce<number>((a,b) => a+b,0) };
        state.licenseXp = bankXp(state, 0);
      } else state.pendingGrandfatherChoice = getLicenseLevelForXp(state.licenseXp) >= 11;
      const currentLevel = effectiveLicenseLevel(state);
      state.pendingPromotions = Array.isArray(raw.pendingPromotions) ? [...new Set(raw.pendingPromotions.filter(
        (v): v is number => Number.isInteger(v) && v >= 2 && v <= currentLevel))].sort((a, b) => a - b) : [];
      state.prestige = Math.floor(positive(raw.prestige));
      state.policies = ids(raw.policies, CORPORATE_POLICY_IDS);
      state.claimedAchievements = ids(raw.claimedAchievements, ACHIEVEMENTS.map(a => a.id));
      state.prestigeShares = Math.floor(positive(raw.prestigeShares));
      state.endingTier = raw.endingTier === 20 ? 20 : 12;
      for (const perk of PRESTIGE_PERKS) {
        const level = Math.min(perk.maxLevel, Math.floor(positive(record(raw.prestigePerks)[perk.id])));
        if (level) state.prestigePerks[perk.id] = level;
      }
      for (const c of MATERIAL_CATEGORIES) state.resources[c] = positive(record(raw.resources)[c]);
      for (const category of MATERIAL_CATEGORIES) {
        const basis = record(record(raw.purchasedResources)[category]);
        const quantity = Math.min(state.resources[category], positive(basis.quantity));
        if (quantity && cosmicRev === 6) state.purchasedResources[category] = { quantity, unitCost: positive(basis.unitCost) };
      }
      if (cosmicRev < 6) {
        for (const [id, old] of Object.entries(REV5_UPGRADES)) {
          const level = Math.min(old.cap, Math.floor(positive(record(raw.upgradeLevels)[id])));
          for (let n = UPGRADE_BY_ID[id]?.maxLevel ?? 0; n < level; n++) {
            const cost = curveCost(old.cost, n);
            state.migrationRefund += cost.credits;
            if (cost.resource) state.resources[cost.resource.category] += cost.resource.amount;
          }
        }
        state.credits += state.migrationRefund;
      }
      for (const u of ALL_UPGRADES) {
        const n = Math.min(u.maxLevel, 9999, Math.floor(positive(record(raw.upgradeLevels)[u.id])));
        if (n) state.upgradeLevels[u.id] = n;
      }
      const st = record(raw.stats);
      for (const k of ['contractsCompleted', 'voxelsDestroyed', 'totalCreditsEarned', 'playSec', 'slagDestroyed', 'criticalHits', 'maxChainDepth', 'aliensAbducted'] as const)
        state.stats[k] = positive(st[k]);
      const baseline = record(raw.spinOffBaseline);
      for (const key of ['contractsCompleted', 'voxelsDestroyed', 'totalCreditsEarned'] as const) {
        state.spinOffBaseline[key] = Math.min(state.stats[key], positive(baseline[key],
          state.prestige > 0 ? state.stats[key] : 0));
      }
      for (const id of bodies) {
        const n = Math.floor(positive(record(st.completedByTemplate)[id]));
        if (n) state.stats.completedByTemplate[id] = n;
      }
      state.stats.maxLicenseLevel = Math.max(currentLevel, positive(st.maxLicenseLevel));
      state.stats.maxPoliciesOwned = Math.max(state.policies.length, positive(st.maxPoliciesOwned));
      state.stats.multiverseEndingSeen = st.multiverseEndingSeen === true;
      state.stats.introSeen = st.introSeen === true;
      state.stats.endingSeen = st.endingSeen === true;
      const prefs = record(raw.settings);
      for (const k of ['reducedMotion', 'music', 'autoSell'] as const) state.settings[k] = prefs[k] === true;
      state.settings.hoverMine = prefs.hoverMine !== false;
      state.settings.sfxVolume = Math.min(1, positive(prefs.sfxVolume, state.settings.sfxVolume));
      const parseStack = (value: unknown): BayStack | null => {
        const s = record(value);
        if (s.form === 'cosmic' && !isEntityId(s.entityId)) return null;
        if (!known(ALIEN_TRAIT_IDS, s.primary) ||
            !(s.secondary === null || known(ALIEN_TRAIT_IDS, s.secondary)) || typeof s.nameKo !== 'string' ||
            !Number.isSafeInteger(s.count) || !positive(s.count)) return null;
        return {
          primary: s.primary, secondary: s.secondary, nameKo: s.nameKo, count: positive(s.count),
          form: cosmicRev === 6 && (s.form === 'evolved' || s.form === 'cosmic') ? s.form : 'base',
          originTier: (cosmicRev === 6 ? Math.min(10, Math.max(1, Math.floor(positive(s.originTier, 1)))) :
            Math.min(getMaxTierForLicense(currentLevel), 5)) as CosmicTier,
          locked: s.locked === true, entityId: typeof s.entityId === 'string' ? s.entityId : undefined,
        };
      };
      for (const value of Object.values(record(raw.bay))) {
        const stack = parseStack(value);
        if (stack) state.addToBay(stack, stack.count);
      }
      if (cosmicRev === 6 && raw.lastSale) {
        const sale = record(raw.lastSale), stack = parseStack(sale.stack);
        if (stack && !stack.locked && sale.amount === consignment(stack).price * stack.count)
          state.lastSale = { stack, amount: sale.amount, expires: positive(sale.expires) };
      }
      if (Array.isArray(raw.board))
        state.board = raw.board
          .filter((v): v is ContractOffer => {
            const o = record(v);
            return (
              known(bodies, o.templateId) &&
              Number.isInteger(o.seed) &&
              ['targetName', 'reasonKo', 'noticeNumber'].every((k) => typeof o[k] === 'string')
            );
          })
          .slice(0, CONTRACT_BOARD_SIZE + getPolicyStats(state.policies).boardSlotsAdd)
          .map(o => ({ ...o, modifiers: ids(o.modifiers, CONTRACT_MODIFIER_IDS) }));
      state.discoveredMaterials = ids(raw.discoveredMaterials, MATERIAL_IDS);
      state.seenAlienTraits = ids(
        [...ids(raw.seenAlienTraits, ALIEN_TRAIT_IDS), ...state.seenAlienTraits],
        ALIEN_TRAIT_IDS,
      );
      state.completedTemplates = ids(raw.completedTemplates ?? Object.keys(state.stats.completedByTemplate), bodies);
      state.claimedStipends = ids(raw.claimedStipends, [
        ...state.discoveredMaterials,
        ...state.seenAlienTraits,
        ...state.completedTemplates,
      ]);
      const market = record(raw.market);
      if (known(MATERIAL_CATEGORIES, market.category)) state.market.category = market.category;
      state.market.remainingSec = positive(market.remainingSec, state.market.remainingSec);
      if (raw.activeSite !== undefined && raw.activeSite !== null) {
        const site = parseSavedSite(raw.activeSite);
        if (!site) return null;
        if (cosmicRev < 4) site.legacyLayout = 3;
        // Revision 5 re-laid only the star systems. Every other revision 4 dig keeps its exact voxels.
        else if (cosmicRev === 4 && CELESTIAL_BODY_BY_ID[site.templateId].structure.kind === 'star_system') site.legacyLayout ??= 4;
        const tier = CELESTIAL_BODY_BY_ID[site.templateId].tier;
        if (cosmicRev < 6 && tier >= 6) {
          // Rev 5 already put deployed survivors into the serialized bay.
          state.credits += Math.round(savedProgress(site, LEGACY_VOXELS[site.templateId]?.count ?? 1) * REV5_REWARDS[site.templateId]);
        } else {
          if (tier >= 6 && !state.cosmicTools.some(isGateTool)) return null;
          if (toolAccess(site.selectedTool, state, tier) !== 'usable') site.selectedTool = defaultTool(state, tier);
          state.activeSite = site;
        }
      }
      if (state.pendingGrandfatherChoice || state.board.some(o => {
        const b = CELESTIAL_BODY_BY_ID[o.templateId];
        return b.unlockLicenseLevel > currentLevel || (b.tier >= 6) !== (currentLevel >= 11);
      })) state.board = [];
      return state;
    } catch {
      return null;
    }
  }
  static backupFailed = false;
  static load(store: SaveStorage | null = null) {
    try {
      const key = store?.getItem(SAVE_KEY) != null ? SAVE_KEY : LEGACY_SAVE_KEY;
      const json = store?.getItem(key);
      if (json != null) {
        const state = this.parse(json);
        if (state) {
          const migrate = (JSON.parse(json).cosmicScaleRev ?? 0) < 6;
          if (migrate) {
            try {
              if (store?.getItem(SAVE_KEY + '.pre6') == null) store?.setItem(SAVE_KEY + '.pre6', json);
            } catch { this.backupFailed = true; }
          }
          if ((migrate || key === LEGACY_SAVE_KEY) && this.save(state, store) && key === LEGACY_SAVE_KEY) {
            try {
              store?.removeItem(key);
            } catch {
              /* The new key already takes precedence. */
            }
          }
          return state;
        }
        store?.setItem(key + '.bak', json);
      }
    } catch {
      /* Storage may be disabled. */
    }
    return GameState.createNew();
  }
  static save(state: GameState, store: SaveStorage | null = null) {
    try {
      if (!store) return false;
      store.setItem(SAVE_KEY, this.export(state));
      return true;
    } catch {
      return false;
    }
  }
  static reset(store: SaveStorage | null = null) {
    try {
      for (const k of [SAVE_KEY, LEGACY_SAVE_KEY]) {
        store?.removeItem(k);
        store?.removeItem(k + '.bak');
        store?.removeItem(k + '.pre6');
      }
    } catch {
      /* Private browsing. */
    }
    return GameState.createNew();
  }
}
