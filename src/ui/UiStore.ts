import { COSMIC_ENTITIES } from '../data/cosmicEntities.ts';
import { evolvedName, EVOLVED } from '../data/aliens.ts';
import { isCosmicDevice } from '../data/cosmicTools.ts';
import { toolAccess } from '../core/progression.ts';
import { bayKey } from '../core/GameState.ts';
import {
  formatTemp, getGasOverheadDamageMult, getTool, requireToolStat, MIN_TEMPERATURE_K, resolveAlienComfortTemp,
  CMB_TEMP_K,
  COMPLETION_THRESHOLD,
  estimateBody,
  getLicenseLevelDef,
  getLicenseProgress,
  getPriceIndexForLicense,
  getToolStat,
  getToolUsageCost,
  getVoxelMaxHp, phaseColorHex,

  MATERIALS,
  TOOLS,
  UI_TEXT,
} from '../data/index.ts';
import type { CelestialBodyTemplate, MaterialId } from '../data/index.ts';
import type { Game } from '../core/Game.ts';
import { isCoolingDevice } from '../entities/Device.ts';
import { dying } from '../entities/Alien.ts';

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
  upgradeVersion = 0,
) {
  const { state, site: s, tools } = game,
    level = game.licenseLevel,
    rank = getLicenseLevelDef(level).rank;
  // Grid counters include silent clears during restore and settlement, and in-place replacements.
  const composition: Partial<Record<MaterialId, number>> = {};
  if (s) for (const { id } of MATERIALS) {
    const count = s.grid.countMaterial(id);
    if (count) composition[id] = count;
  }
  const i = game.pick?.index ?? -1,
    m = i >= 0 ? s?.grid.materialDef(i) : undefined,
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
  const natives = game.entities?.aliens().filter(a => a.origin === 'native') ?? [];
  const native = natives[0] ?? (s?.species && resolveAlienComfortTemp(
    s.species.secondary ? [s.species.primary, s.species.secondary] : [s.species.primary],
    s.initialTempK, 'native', MIN_TEMPERATURE_K));
  const thermalSummaryKo = natives.some(a => a.thermalState === 'cold')
    ? '저체온 스트레스 감지 (냉각으로 동사 진행 중)' : natives.some(a => a.thermalState === 'heat')
      ? '과열 스트레스 감지 (고온으로 열사 진행 중)' : '안정 (적정 온도 범위 내)';
  const device = game.pick?.deviceId !== undefined ? game.entities?.get(game.pick.deviceId) : null;
  const actor = game.entities?.ecology?.actors.find(a => a.id === game.pick?.entityId);
  const hover = actor ? (() => {
    const d = actor.kind === 'cosmic' ? COSMIC_ENTITIES[actor.species] : null;
    return {
      kind: 'specimen' as const, targetKey: 'bio:'+actor.id,
      nameKo: actor.kind === 'evolved' ? evolvedName(actor.primary,actor.secondary) : d!.nameKo,
      formula: (d ? '신고대상 거대존재' : '광역종')+' · '+(actor.origin === 'native' ? '야생' : '방출'),
      colorHex: d ? '#'+d.color.toString(16).padStart(6,'0') : '#88e6fc',
      hp:0, maxHp:0, hpRatio:0, frozen:true, requiresFreeze:false, state:'solid' as const, phase:'solid' as const,
      warningKo: actor.kind === 'evolved' ? EVOLVED[actor.primary].evolvedUtilityKo :
        actor.origin === 'native' ? d!.wildDescKo : d!.deployedDescKo,
    };
  })() :
    s && device && (device.kind === 'cryo_tower' || device.kind === 'seismic_thumper' || isCosmicDevice(device.kind)) ? (() => {
      const tool = device.kind, cooling = isCoolingDevice(tool);
      const radius = requireToolStat(tool, cooling ? 'auraRadius' : tool === 'quasar_rig' ? 'shaftRadius' : 'aoeRadius', state.upgradeLevels).toFixed(1);
      const progress = 'progress' in device ? device.progress : null;
      const remain = Math.max(0, (progress?.readyAt ?? ('nextPulse' in device ? device.nextPulse : 0) ?? 0) - s.elapsedSec);
      const selected = device.id === tools.relocatingEntityId;
      return {
        kind: 'device' as const, targetKey: 'd:' + device.id, nameKo: getTool(tool).nameKo,
        formula: progress && !cooling ? '집중 지시 · ' + (progress.focusUntil > s.elapsedSec ? '2배속' :
          remain ? '재사용 ' + remain.toFixed(1) + '초' : '대기 중') : cooling ? '국소 돔 반경 ' + radius + '칸 · 하한 ' +
          formatTemp(requireToolStat(tool, 'floorTempK', state.upgradeLevels) * s.buffs.policyStats.freezeFloorMult)
          : '반경 ' + radius + '칸 · 다음 진동 ' + remain.toFixed(1) + '초',
        hp: 0, maxHp: 0, hpRatio: 0, colorHex: selected ? '#ffd166' : getTool(tool).accentHex,
        frozen: true, requiresFreeze: false, state: 'solid' as const, phase: 'solid' as const,
        warningKo: progress ? (progress.free ? '무상 지급' : '추가 배치 · 효율 50%') +
          (cooling ? ' · 취성 추가 피해 ' + Math.round(requireToolStat(tool,'brittlePct',state.upgradeLevels) * 100) + '%' :
            ' · 집중 지시 4초간 2배속 · 재사용 6초') : !selected ? UI_TEXT.seismicHoverHint
          : cooling ? '재배치 대상 선택됨 — 새 위치 클릭으로 무료 이동 (우클릭·ESC 취소)' : UI_TEXT.seismicHoverSelectedHint,
      };
    })() : s && alien?.kind === 'alien'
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
          state: 'solid' as const, phase: 'solid' as const,
          thermalState: alien.thermalState,
          warningKo: ['적정 온도 ' + formatTemp(alien.acclMinK) + ' ~ ' + formatTemp(alien.acclMaxK),
            alien.thermalState === 'ok' ? '안정' : (alien.thermalState === 'cold' ? '저체온' : '과열') +
              (deployed ? ' · 작업 효율 55%' : (dying(alien) ? ' · 임종 경고' : '') +
                ' ' + alien.thermalStressSec.toFixed(1) + '/' + alien.surviveSec + '초'),
            !deployed && ['평시', '비상 경보', '행성 붕괴'][s.disasterStage()],
            traitWarning || (
            s.elapsedSec < alien.fleeUntil
              ? '도망치는 중'
              : alien.traits.some((t) => t.id === 'boomer')
                ? '충격 시 폭발'
                : alien.origin === 'deployed'
                  ? '파견 인력'
                  : alien.traits.some((t) => t.id === 'metallic_gleaner')
                    ? '처치 시 현상금'
                    : alien.traits.some((t) => t.id === 'thermovore')
                      ? '행성 가열 중'
                      : alien.traits.some((t) => t.id === 'frost_mite')
                        ? '이동식 냉각 오라'
                        : '토착 방해 생물')].filter(Boolean).join(' · '),
        }
      : s && m
        ? (() => {
            const phase = s.grid.phaseOf(i)!;
            const frozen = phase === 'solid';
            const maxHp = getVoxelMaxHp(m, phase, s.hpScale);
            const cryo = isCoolingDevice(tools.selected) || tools.selected === 'cryo_bomb';
            const warnings: string[] = [];
            if (s.template.tier >= 6) {
              if (!frozen) warnings.push(m.requiresFreeze ? UI_TEXT.unfrozenCosmicRequiresFreezeWarning :
                phase === 'gas' ? UI_TEXT.unfrozenCosmicGasWarning : UI_TEXT.unfrozenCosmicFluidWarning);
              else if (m.state !== 'solid') warnings.push('동결 · 정산 100% · 취성 추가 피해 ' + Math.round(s.brittleAt(i) * 100) + '%');
            } else if (!frozen) {
              if (m.requiresFreeze) warnings.push(UI_TEXT.requiresFreezeWarning);
              else if (phase === 'gas' && m.state === 'liquid')
                warnings.push(cryo ? UI_TEXT.vaporizedLiquidCryoReady : UI_TEXT.vaporizedLiquidWarning);
              else if (phase === 'gas') warnings.push(cryo ? UI_TEXT.unfrozenGasCryoReady : UI_TEXT.unfrozenGasWarning);
              else if (phase === 'liquid' && m.state === 'gas') warnings.push(UI_TEXT.liquefiedGasWarning);
              else warnings.push(phase === 'liquid' ? UI_TEXT.unfrozenLiquidWarning : UI_TEXT.unfrozenWarning);
            }
            const layers = s.template.tier >= 6 ? 0 : s.grid.countUnfrozenGasAbove(i, s.gravityCenterAt(s.grid.worldOf(i)));
            if (layers > 0 && (frozen || (phase !== 'gas' && !m.requiresFreeze)))
              warnings.push(UI_TEXT.gasOverheadWarningFmt.replace('{layers}', String(layers))
                .replace('{pct}', String(Math.round(1000 * getGasOverheadDamageMult(layers)) / 10)));
            const palette = s.template.paletteOverrides?.[m.id];
            const colorHex = phaseColorHex(m, phase, palette);
            const name = frozen ? m.frozenNameKo : phase === 'liquid' ? m.liquidNameKo : phase === 'gas' ? m.gasNameKo : null;
            return {
              kind: 'voxel' as const,
              targetKey: 'v:' + i,
              materialId: m.id,
              nameKo: name ?? m.nameKo,
              formula: m.formula,
              hp: Math.max(0, s.grid.hp[i]),
              maxHp,
              hpRatio: Math.max(0, Math.min(1, s.grid.hp[i] / maxHp)),
              colorHex,
              frozen,
              requiresFreeze: m.requiresFreeze,
              state: m.state,
              phase,
              warningKo: warnings.join('\n') || null,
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
    license: { ...getLicenseProgress(level === 10 ? Math.min(36299, state.licenseXp) : state.licenseXp), level, xp: state.licenseXp, rank },
    upgradeVersion,
    upgradeLevels: state.upgradeLevels,
    relocatingEntityId: tools.relocatingEntityId,
    relocatingKind: tools.relocatingKind,
    cosmicTools: state.cosmicTools, project: state.cosmicProject, pendingChoice: state.pendingGrandfatherChoice,
    transitionSeen: state.cosmicTransitionSeen, lastSale: state.lastSale,
    tools: TOOLS.filter(t => t.era === ((s ? s.template.tier >= 6 : level >= 11) ? 'cosmic' : 'planetary') ||
      s?.template.tier === 5 && level >= 11 && t.era === 'cosmic').map((t) => {
      const moving = tools.isFreeRelocate(t.id, null);
      const cost = moving || tools.freeUses[t.id] || tools.placedCount(t.id) < (t.freeUnits ?? 0)
        ? 0
        : getToolUsageCost(t.id, state.upgradeLevels, s?.effectiveCostMult ?? 1);
      return {
        id: t.id,
        unlocked: toolAccess(t.id, state, s?.template.tier ?? null) === 'usable',
        upgrades: t.upgrades.map(u => ({ id: u.id, maxLevel: Number.isFinite(u.maxLevel) ? u.maxLevel : null })),
        selected: t.id === tools.selected,
        moving,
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
      reserved:game.entities?.ecology?.reserved ?? 0,
      deployed:game.entities?.ecology?.actors.filter(a => a.origin === 'deployed' && !(a.kind === 'evolved' && a.bred)).length ?? 0,
      deployLimit:game.entities?.ecology?.cap ?? 0,
      used: state.bayUsed,
      capacity: state.bayCapacity,
      stacks: Object.values(state.bay),
      selectedKey: selectedStack ? bayKey(selectedStack) : null,
    },
    site: s
      ? {
          templateId: s.template.id,
          seed: s.seed,
          tier: s.template.tier,
          targetName: s.targetName,
          noticeNumber: s.noticeNumber,
          initialTempK: s.initialTempK,
          tempK: s.tempK,
          ambientTempK: s.ambientTempK,
          freezeStagesK: s.freezeStagesK,
          phaseThresholds: s.phaseThresholds,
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
          disasterStage: s.disasterStage(),
          native: s.species && native && {
            acclMinK: native.acclMinK, acclMaxK: native.acclMaxK, thermalSummaryKo,
            name: s.species.fullNameKo,
            primary: s.species.primary,
            secondary: s.species.secondary,
          },
          nativeCount: natives.length,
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
  private listeners = new Set<Listener>();
  private off: Array<() => void> = [];
  constructor(game: Game) {
    this.game = game;
    this.state = uiSnapshot(game);
    this.off.push(
      game.bus.on('phase:changed', () => this.refresh()),
      game.bus.on('upgrade:bought', () => {
        this.upgradeVersion++;
        this.refresh();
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
    this.state = uiSnapshot(this.game, this.upgradeVersion);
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
