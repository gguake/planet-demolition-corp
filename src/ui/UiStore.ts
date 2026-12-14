import {
  CMB_TEMP_K,
  COMPLETION_THRESHOLD,
  estimateBody,
  getLicenseLevelDef,
  getLicenseProgress,
  getPriceIndexForLicense,
  getToolStat,
  getToolUsageCost,
  getVoxelMaxHp,
  speciesStackKey,
  TOOLS,
  UI_TEXT,
} from '../data/index.ts';
import type { CelestialBodyTemplate, MaterialId } from '../data/index.ts';
import type { Game } from '../core/Game.ts';
import { FLAG_FROZEN } from '../world/VoxelGrid.ts';

const estimates = new WeakMap<CelestialBodyTemplate, ReturnType<typeof estimateBody>>();
export function bodyEstimate(template: CelestialBodyTemplate) {
  let e = estimates.get(template);
  if (!e) {
    e = estimateBody(template);
    estimates.set(template, e);
  }
  return e;
}
export function uiSnapshot(
  game: Game,
  composition = game.site?.meta.compositionByMaterial ?? {},
  upgradeVersion = 0,
) {
  const { state, site: s, tools } = game,
    level = game.licenseLevel,
    rank = getLicenseLevelDef(level).rank;
  const i = game.pick?.index ?? -1,
    m = i >= 0 ? s?.grid.materialDef(i) : undefined,
    frozen = !!(s && i >= 0 && s.grid.flags[i] & FLAG_FROZEN),
    alien = s && game.pick?.entityId !== undefined ? game.entities?.get(game.pick.entityId) : undefined;
  const deployed = alien?.kind === 'alien' && alien.origin === 'deployed';
  const traitWarnings: Record<string, string> = {
    void_leech: deployed ? '고경도 광맥 흡수' : '현장 계좌 흡수 중',
    quantum_slime: '양자 도약 · 위치 변동',
    chrono_turtle: deployed ? '인근 작업 가속 · 기한 연장' : '인근 로봇 작업 지연',
    bureaucrat_crab: deployed ? '결재 담당 · 준공 수당 가산' : '현장 감사 · 수동 타격 감액',
  };
  const traitWarning = alien?.kind === 'alien'
    ? alien.traits.map(t => traitWarnings[t.id]).filter(Boolean).join(' · ') : '';
  const unlockedAchievements = game.unlockedAchievements().map(a => a.id);
  const hover =
    s && alien?.kind === 'alien'
      ? {
          kind: 'alien' as const,
          targetKey: 'a:' + alien.id,
          nameKo: alien.species.nameKo,
          formula: alien.traits.map((t) => `${t.glyph} ${t.epithetKo}`).join(' · '),
          hp: Math.max(0, alien.hp),
          maxHp: alien.maxHp,
          hpRatio: Math.max(0, Math.min(1, alien.hp / alien.maxHp)),
          colorHex: alien.traits[0]?.colorHex ?? '#ff9ec9',
          frozen: true,
          requiresFreeze: false,
          state: 'solid' as const,
          warningKo: traitWarning || (
            s.elapsedSec < alien.fleeUntil
              ? '도망치는 중'
              : alien.traits.some((t) => t.id === 'boomer')
                ? '충격 시 폭발!'
                : alien.origin === 'deployed'
                  ? '파견 인력'
                  : alien.traits.some((t) => t.id === 'metallic_gleaner')
                    ? '처치 시 현상금'
                    : alien.traits.some((t) => t.id === 'thermovore')
                      ? '행성 가열 중'
                      : alien.traits.some((t) => t.id === 'frost_mite')
                        ? '이동식 냉각 오라'
                        : '토착 방해 생물'),
        }
      : s && m
        ? (() => {
            const maxHp = getVoxelMaxHp(m, frozen, s.hpScale);
            const palette = s.template.paletteOverrides?.[m.id];
            const colorHex =
              (frozen && m.state !== 'solid'
                ? (palette?.frozenColorHex ?? m.frozenColorHex)
                : palette?.colorHex) ?? m.colorHex;
            return {
              kind: 'voxel' as const,
              targetKey: 'v:' + i,
              nameKo: (frozen && m.frozenNameKo) || m.nameKo,
              formula: m.formula,
              hp: Math.max(0, s.grid.hp[i]),
              maxHp,
              hpRatio: Math.max(0, Math.min(1, s.grid.hp[i] / maxHp)),
              colorHex,
              frozen,
              requiresFreeze: m.requiresFreeze,
              state: m.state,
              warningKo: frozen
                ? null
                : m.requiresFreeze
                  ? UI_TEXT.requiresFreezeWarning
                  : UI_TEXT.unfrozenWarning,
            };
          })()
        : null;
  const unclaimedStipends = {
    materials: game.unclaimedStipends('materials').length,
    bodies: game.unclaimedStipends('bodies').length,
    traits: game.unclaimedStipends('traits').length,
    total: game.unclaimedStipends('all').length,
  };
  const selectedStack = state.bayStack(tools.selectedBayKey);
  const buffs = state.buffs;
  return structuredClone({
    phase: game.phase,
    credits: state.credits,
    resources: state.resources,
    license: { ...getLicenseProgress(state.licenseXp), xp: state.licenseXp, rank },
    upgradeVersion,
    upgradeLevels: state.upgradeLevels,
    tools: TOOLS.map((t) => {
      const cost = tools.freeUses[t.id]
        ? 0
        : getToolUsageCost(t.id, state.upgradeLevels, s?.effectiveCostMult ?? 1);
      return {
        id: t.id,
        unlocked: level >= t.unlockLicenseLevel,
        selected: t.id === tools.selected,
        affordable: state.credits >= cost,
        cost,
        cooldownRatio: tools.cooldownRatio(t.id),
        placed: tools.placedCount(t.id),
        limit:
          getToolStat(t.id, 'maxArmed', state.upgradeLevels) ??
          getToolStat(t.id, 'maxUnits', state.upgradeLevels) ??
          null,
        disabled: tools.disabled || (t.id === 'slave_robot' && !!game.entities?.robotsDisabled),
      };
    }),
    abductionMode: tools.abductionMode,
    bay: {
      used: state.bayUsed,
      capacity: state.bayCapacity,
      stacks: Object.values(state.bay),
      selectedKey: selectedStack ? speciesStackKey(selectedStack.primary, selectedStack.secondary) : null,
    },
    site: s
      ? {
          templateId: s.template.id,
          tier: s.template.tier,
          targetName: s.targetName,
          noticeNumber: s.noticeNumber,
          tempK: s.tempK,
          ambientTempK: s.ambientTempK,
          freezeStagesK: s.freezeStagesK,
          modifiers: s.modifiers,
          bonusTargetSec: s.bonusTargetSec,
          freezeGuidance: s.freezeGuidance(),
          deepFreeze: s.freezeStagesK.some(k => k < 1),
          belowCmb: s.tempK < CMB_TEMP_K,
          progress: s.progress(),
          threshold: COMPLETION_THRESHOLD,
          elapsedSec: s.elapsedSec,
          targetSec: s.targetSec,
          initialVoxelCount: s.initialVoxelCount,
          remainingVoxels: s.grid.countNonEmpty(),
          eventHorizonRemaining: s.eventHorizonRemaining(),
          effects: game.effects,
          composition, initialComposition: s.meta.compositionByMaterial,
          radius: Math.max(...s.meta.bodies.map((b) => b.radius), 0),
          reasonKo: s.reasonKo,
          native: s.species && {
            name: s.species.fullNameKo,
            primary: s.species.primary,
            secondary: s.species.secondary,
          },
          nativeCount: game.entities?.aliens().filter((a) => a.origin === 'native').length ?? 0,
          hover,
        }
      : null,
    board: state.board,
    rerollCost: Math.round(50 * getPriceIndexForLicense(level) * buffs.policyStats.rerollDiscountMult),
    receipt: game.receipt,
    promotion: game.promotions[0] ?? null,
    discovered: {
      materials: state.discoveredMaterials,
      bodies: state.completedTemplates,
      traits: state.seenAlienTraits,
      claimed: state.claimedStipends,
    },
    stats: state.stats, runStats: state.runStats,
    policies: state.policies,
    claimedAchievements: state.claimedAchievements,
    unlockedAchievements,
    unclaimedAchievementsCount: unlockedAchievements.length,
    unclaimedStipends,
    prestigeShares: state.prestigeShares,
    prestigePerks: state.prestigePerks,
    buffs,
    endingTier: state.endingTier === 20 ? 2 : 1,
    prestige: state.prestige,
    popup: game.popup,
    modal: game.modal,
    overlay: game.overlay,
    market: state.market,
    settings: state.settings,
  });
}

export type UiState = ReturnType<typeof uiSnapshot>;
export function siteKey(site: UiState['site']) {
  return site ? [site.templateId, site.noticeNumber, site.modifiers.join(','), site.freezeStagesK.join(',')].join('|') : '';
}
type Listener = (state: UiState, previous: UiState) => void;
export class UiStore {
  private game: Game;
  private state: UiState;
  private elapsed = 0;
  private upgradeVersion = 0;
  private counts: Partial<Record<MaterialId, number>> = {};
  private listeners = new Set<Listener>();
  private off: Array<() => void> = [];
  constructor(game: Game) {
    this.game = game;
    const syncSite = () => {
      if (!game.site) {
        this.counts = {};
        return;
      }
      const next: Partial<Record<MaterialId, number>> = {};
      const g = game.site.grid;
      for (let idx = 0; idx < g.material.length; idx++) {
        const id = g.materialDef(idx)?.id;
        if (id) next[id] = (next[id] ?? 0) + 1;
      }
      this.counts = next;
    };
    syncSite();
    this.state = uiSnapshot(game, this.counts);
    this.off.push(
      game.bus.on('phase:changed', () => {
        syncSite();
        this.refresh();
      }),
      game.bus.on('upgrade:bought', () => {
        this.upgradeVersion++;
        this.refresh();
      }),
      game.bus.on('voxel:placed', ({ material }) => {
        this.counts[material] = (this.counts[material] ?? 0) + 1;
      }),
      game.bus.on('voxel:destroyed', ({ material }) => {
        this.counts[material] = Math.max(0, (this.counts[material] ?? 0) - 1);
      }),
    );
    for (const e of [
      'ui:changed',
      'tool:selected',
      'beam:mode',
      'license:xp',
      'bay:changed',
      'event:shown',
      'event:resolved',
      'market:changed',
      'policy:bought', 'achievement:unlocked', 'achievement:claimed', 'stipend:claimed',
      'prestige:spinoff', 'prestige:perk', 'board:changed', 'alien:fused',
    ] as const)
      this.off.push(game.bus.on(e, () => this.refresh()));
  }
  getState() {
    return this.state;
  }
  refresh() {
    const previous = this.state;
    this.state = uiSnapshot(this.game, this.counts, this.upgradeVersion);
    for (const listener of this.listeners) listener(this.state, previous);
  }
  tick(dt: number) {
    this.elapsed += dt;
    if (this.elapsed >= 1 / 15) {
      this.elapsed %= 1 / 15;
      this.refresh();
    }
  }
  subscribe(fn: Listener) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }
  select<T>(selector: (s: UiState) => T, listener: (v: T, prev: T) => void) {
    return this.subscribe((s, p) => {
      const v = selector(s),
        prev = selector(p);
      if (!Object.is(v, prev)) listener(v, prev);
    });
  }
  dispose() {
    this.off.forEach((off) => off());
    this.listeners.clear();
  }
}
