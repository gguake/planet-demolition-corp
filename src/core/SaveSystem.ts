import {
  ALIEN_TRAIT_IDS,
  ALL_UPGRADES,
  CELESTIAL_BODIES,
  CELESTIAL_BODY_BY_ID,
  COSMIC_OUTPUT_SPEC_ID,
  CONTRACT_BOARD_SIZE, CONTRACT_MODIFIER_IDS, CORPORATE_POLICY_IDS, ACHIEVEMENTS, PRESTIGE_PERKS,
  getCosmicSpecLevelForLicense, getPolicyStats, getLicenseLevelDef, getLicenseLevelForXp, getTierCosmicScale,
  LEGACY_SAVE_KEY,
  MATERIAL_CATEGORIES,
  MATERIAL_IDS,
  SAVE_KEY,
  TOOL_IDS,
} from '../data/index.ts';
import type { AlienSpecies, MaterialId } from '../data/index.ts';
import { GameState } from './GameState.ts';
import type { ContractOffer, SavedEntity, SavedSite } from './GameState.ts';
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
function parseSavedEntity(value: unknown): SavedEntity | null {
  const e = record(value);
  const pos = vec3(e.pos);
  const supportIndex = typeof e.supportIndex === 'number' && Number.isInteger(e.supportIndex) ? e.supportIndex : -1;
  switch (e.kind) {
    case 'robot':
      return { kind: 'robot', pos, supportIndex, stunnedUntil: positive(e.stunnedUntil) };
    case 'cryo_tower':
    case 'dyson_cooler':
    case 'entropy_inverter':
    case 'nanite_hive':
    case 'seismic_thumper':
      return { kind: e.kind, pos, up: e.up ? vec3(e.up) : undefined, supportIndex,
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
        primary: sp.primary,
        secondary: sp.secondary,
        nameKo: sp.nameKo,
        fullNameKo: typeof sp.fullNameKo === 'string' ? sp.fullNameKo : sp.nameKo,
      };
      return {
        kind: 'alien',
        species,
        origin: e.origin === 'deployed' ? 'deployed' : 'native',
        pos,
        supportIndex,
        hp: Math.max(0.1, positive(e.hp, 10)),
        maxHp: Math.max(0.1, positive(e.maxHp, 10)),
        stunnedUntil: positive(e.stunnedUntil),
        next: Object.fromEntries(Object.entries(record(e.next)).filter(([key, time]) =>
          ['divider', 'leech', 'quantum', 'miner', 'rock_eater', 'thumper', 'nibble', 'poop', 'wander', 'melter', 'thermalSay'].includes(key) &&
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
function parseSavedSite(value: unknown): SavedSite | null {
  const s = record(value);
  if (!known(bodies, s.templateId) || !Number.isInteger(s.seed)) return null;
  const tl = record(s.tally);
  const cleared = Array.isArray(s.cleared)
    ? s.cleared.filter((n): n is number => typeof n === 'number' && Number.isInteger(n) && n >= 0)
    : [];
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
    cleared,
    damaged,
    ...(phaseHistory.length ? { phaseHistory } : {}),
    ...(added.length ? { added } : {}),
    entities,
  };
}
export class SaveSystem {
  static export(state: GameState) {
    return JSON.stringify({ ...state, licenseCurve: 2, cosmicScaleRev: 2, version: 1, savedAt: Date.now() });
  }
  static parse(json: string): GameState | null {
    try {
      const raw = record(JSON.parse(json));
      if (raw.version !== 1 || typeof raw.credits !== 'number' || !Number.isFinite(raw.credits)) return null;
      const state = new GameState();
      state.credits = positive(raw.credits);
      state.licenseXp = positive(raw.licenseXp);
      if (raw.licenseCurve !== 2) {
        // Preserve the old level and fractional progress when upgrading the XP curve.
        const old = [0, 200, 500, 940, 1600, 2440, 3700, 5100, 7200, 9400, 12700, 15900,
          20700, 25200, 31950, 38050, 47200, 55200, 67200, 77600];
        const xp = state.licenseXp;
        const index = old.filter(start => xp >= start).length - 1;
        const base = getLicenseLevelDef(index + 1).xpRequired;
        const fraction = old[index + 1] === undefined ? 0 : (xp - old[index]) / (old[index + 1] - old[index]);
        state.licenseXp = base + (index === old.length - 1 ? xp - old[index] :
          Math.floor(fraction * (getLicenseLevelDef(index + 2).xpRequired - base)));
      }
      if (!Object.hasOwn(raw, 'claimedAchievements')) state.licenseXp = Math.min(state.licenseXp, getLicenseLevelDef(12).xpRequired);
      const currentLevel = getLicenseLevelForXp(state.licenseXp);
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
      for (const u of ALL_UPGRADES) {
        const n = Math.min(u.maxLevel, Math.floor(positive(record(raw.upgradeLevels)[u.id])));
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
      state.stats.maxLicenseLevel = Math.max(getLicenseLevelForXp(state.licenseXp), positive(st.maxLicenseLevel));
      state.stats.maxPoliciesOwned = Math.max(state.policies.length, positive(st.maxPoliciesOwned));
      state.stats.multiverseEndingSeen = st.multiverseEndingSeen === true;
      state.stats.introSeen = st.introSeen === true;
      state.stats.endingSeen = st.endingSeen === true;
      const prefs = record(raw.settings);
      for (const k of ['reducedMotion', 'music', 'autoSell'] as const) state.settings[k] = prefs[k] === true;
      state.settings.hoverMine = prefs.hoverMine !== false;
      state.settings.sfxVolume = Math.min(1, positive(prefs.sfxVolume, state.settings.sfxVolume));
      for (const value of Object.values(record(raw.bay))) {
        const s = record(value);
        if (
          known(ALIEN_TRAIT_IDS, s.primary) &&
          (s.secondary === null || known(ALIEN_TRAIT_IDS, s.secondary)) &&
          typeof s.nameKo === 'string'
        )
          state.addToBay({ primary: s.primary, secondary: s.secondary, nameKo: s.nameKo }, positive(s.count));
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
      const cosmicRev = typeof raw.cosmicScaleRev === 'number' && Number.isFinite(raw.cosmicScaleRev) ? raw.cosmicScaleRev : 0;
      const maxAllowedSpec = getCosmicSpecLevelForLicense(currentLevel);
      if (cosmicRev < 2) {
        if (maxAllowedSpec > 0) {
          state.upgradeLevels[COSMIC_OUTPUT_SPEC_ID] = Math.max(
            state.upgradeLevels[COSMIC_OUTPUT_SPEC_ID] ?? 0,
            maxAllowedSpec,
          );
        }
      } else if ((state.upgradeLevels[COSMIC_OUTPUT_SPEC_ID] ?? 0) > maxAllowedSpec) {
        if (maxAllowedSpec > 0) state.upgradeLevels[COSMIC_OUTPUT_SPEC_ID] = maxAllowedSpec;
        else delete state.upgradeLevels[COSMIC_OUTPUT_SPEC_ID];
      }
      if (raw.activeSite !== undefined && raw.activeSite !== null) {
        const site = parseSavedSite(raw.activeSite);
        if (site && cosmicRev < 1) {
          const scale = getTierCosmicScale(CELESTIAL_BODY_BY_ID[site.templateId].tier);
          if (scale !== 1) {
            site.damaged = site.damaged.map(([idx, hp]) => [idx, hp * scale]);
            if (site.added) site.added = site.added.map(([idx, id, hp]) => [idx, id, hp * scale]);
          }
        }
        state.activeSite = site;
      }
      return state;
    } catch {
      return null;
    }
  }
  static load(store: SaveStorage | null = null) {
    try {
      const key = store?.getItem(SAVE_KEY) != null ? SAVE_KEY : LEGACY_SAVE_KEY;
      const json = store?.getItem(key);
      if (json != null) {
        const state = this.parse(json);
        if (state) {
          if (key === LEGACY_SAVE_KEY && this.save(state, store)) {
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
      }
    } catch {
      /* Private browsing. */
    }
    return GameState.createNew();
  }
}
