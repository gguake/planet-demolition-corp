import { branchComplete, branchUpgrades } from '../src/core/progression.ts';
import { cosmicFluidRule } from '../src/world/damage.ts';
import { GATE_TOOLS, PROJECT_PAYMENTS, gateResources, gateBranches, developCost, powerId, isCosmicDevice } from '../src/data/cosmicTools.ts';
import type { GateToolId, Requirements } from '../src/data/cosmicTools.ts';
import { getVoxelCredits, getVoxelMaxHp } from '../src/data/balance.ts';
/**
 * verify-balance.ts — 데이터 무결성 검사 + 밸런스 시뮬레이션
 *
 * 실행:  node scripts/verify-balance.ts            (Node 22.18+/24: 타입 스트리핑으로 .ts 직접 실행)
 *        node scripts/verify-balance.ts --calibrate  (목표 시간에 맞는 hpScale 제안값도 출력)
 *
 * 하는 일
 *  1) src/data 의 참조 무결성·범위 검사 (재질 ID, 단축키 중복, 가격표 누락 등)
 *  2) 템플릿별 예상 물량표 (복셀 수 / 총 체력 / 매각가 / 냉각 단계)
 *  3) "성실한 플레이어" 탐욕 시뮬레이션: 등급별 DPS·수입·철거 시간·누적 플레이 시간
 *
 * 시뮬레이션의 플레이어 가정 (실제 플레이는 이보다 15~25% 느리다고 본다)
 *  - 곡괭이·드릴·레이저·현실 분쇄기 중 지불 가능한 최고 DPS 장비를 사용한다.
 *  - 폭탄류·파쇄기·차원 절단기·우회도로는 수지가 맞으면 대기 시간마다 쓴다.
 *  - 로봇·냉각 설비는 계약 시작 때 살 수 있는 만큼 깐다.
 *  - 2초마다 비용 대비 DPS 증가율과 냉각 필요를 기준으로 업그레이드를 구매한다.
 *  - 계약 사이에 구매 여력이 있는 사규를 결재하고 달성한 훈장을 모두 수령한다.
 *  - 면허가 모자라면 방문한 최고 등급 현장을 번갈아 재수주한다. 치명타는 기댓값을 쓴다.
 *  - 외계인은 쓰지 않는다 (보너스 요소이므로 없어도 진행되어야 한다).
 *  - 얼지 않은 유체는 냉각을 기다린다. 미동결 강행이 필요한 계약은 실패로 기록한다.
 */

import * as catalog from '../src/data/index.ts';
import { systemPlan, instantiateTemplate,
  rollContractModifiers, combineModifierEffects, getAchievementBuffs, isAchievementReached, MIN_TEMPERATURE_K,
  BOIL_HYSTERESIS, THAW_HYSTERESIS,
  ACHIEVEMENTS,
  ALIEN_TRAITS,
  ALL_UPGRADES,
  BETWEEN_CONTRACT_SEC,
  CELESTIAL_BODIES,
  CELESTIAL_BODY_BY_ID,
  COMPLETION_THRESHOLD,
  CONTRACT_MODIFIERS,
  CONTRACT_MODIFIER_BY_ID,
  CORPORATE_POLICIES,
  COSMIC_TIERS,
  GLOBAL_UPGRADES,
  LICENSE_LEVELS,
  MATERIALS,
  MATERIAL_BY_ID,
  MATERIAL_CATEGORIES,
  PRESTIGE_PERKS,
  SPEED_BONUS_MULT,
  START_CREDITS,
  TOOLS,
  TOOL_BY_ID,
  UPGRADE_BY_ID,
  UPGRADE_COSTS,

  estimateBody,
  estimateCoolTimeSec,
  formatCredits,
  formatHp,
  generateTargetName,
  getGasOverheadDamageMult, getLocalAuraTemp, getGlobalStat,
  getLicenseLevelDef,
  getLicenseLevelForXp,
  getPolicyStats,
  getPrestigeStats,
  getPriceIndexForLicense,
  getResourceExchangePrice,
  getToolStat,
  getToolUsageCost,
  getUpgradeCost,
  stepTemperature,
} from '../src/data/index.ts';
import { generateBody } from '../src/world/BodyGenerator.ts';
import { mulberry32 } from '../src/core/rng.ts';
import type {
  CorporatePolicyId, AchievementMetric,
  BodyEstimate,
  CelestialBodyTemplate,
  CoolingSource,
  MaterialCategory,
  MaterialId,
  ToolId,
  ToolStatKey,
} from '../src/data/index.ts';
import {
  BUREAUCRATIC_EVENTS,
  DEMOLITION_NOTICE_REASONS,
  EXTRA_DEMOLITION_REASONS,
  RANK_BY_ID,
  RANKS,
  RECEIPT_STAMPS,
  ROBOT_SPEECH,
} from '../src/data/flavorText.ts';

const proc = (globalThis as { process?: { argv?: string[]; exitCode?: number } }).process;
const CALIBRATE = proc?.argv?.includes('--calibrate') ?? false;
/** --breakdown : 계약 종료 시점의 장비별 DPS 를 함께 출력 */
const BREAKDOWN = proc?.argv?.includes('--breakdown') ?? false;
/** 시뮬레이션 플레이어는 실제 평균 플레이어보다 빠르다고 본다: 보정 목표 = targetClearSec × 이 값 */
const SIM_SPEED_FACTOR = 0.8;
/** --skill=0.6 : 수동 조작·조준 효율에 곱하는 값. 서툰 플레이어로도 막히지 않는지 볼 때 쓴다. */
const SKILL = Number(proc?.argv?.find((x) => x.startsWith('--skill='))?.slice(8) ?? '1') || 1;
/** 보정에서 제외하고 템플릿 값을 그대로 쓰는 천체 (첫 현장의 동결 체력은 1,537 고정) */
const PINNED = new Set(['asteroid_c']);
/** --calibrate 가 찾아낸 hpScale. 템플릿 값을 덮어쓴 채로 시뮬레이션한다. */
const hpOverride = new Map<string, number>();
function withOverride(body: CelestialBodyTemplate): CelestialBodyTemplate {
  const h = hpOverride.get(body.id);
  return h === undefined ? body : { ...body, hpScale: h };
}

// ═════════════════════════════════════════════════════════════════════════════
// 1) 무결성 검사
// ═════════════════════════════════════════════════════════════════════════════

const errors: string[] = [];
const warn: string[] = [];
function check(cond: boolean, msg: string): void {
  if (!cond) errors.push(msg);
}

/** Exercise the placement contract with seeded coverage and weighted draws. */
function validateExpansionGeometry(): void {
  let samples = 0, maxCountError = 0, maxHpError = 0;
  for (const body of CELESTIAL_BODIES) {
    if (body.tier < 6) continue;
    const expected = estimateBody(body);
    for (const seed of [11, 29, 47, 83]) {
      const { voxelCount: count, totalHp: hp } = estimateBody(body, seed);
      const countError = Math.abs(count / expected.voxelCount - 1);
      const hpError = Math.abs(hp / expected.totalHp - 1);
      check(countError <= 0.15 && hpError <= 0.15, `${body.id}/seed ${seed}: 물량 편차 15% 초과`);
      maxCountError = Math.max(maxCountError, countError);
      maxHpError = Math.max(maxHpError, hpError);
      samples++;
    }
  }
  console.log(`확장 배치 표본 ${samples}개 · 최대 복셀 편차 ${(100*maxCountError).toFixed(2)}% · 최대 HP 편차 ${(100*maxHpError).toFixed(2)}%`);
}

function validate(): void {
  for (const [key, value] of Object.entries(catalog)) {
    check(!/[\u{1fa70}-\u{10ffff}]/u.test(JSON.stringify(value) ?? ''), key + ': 지원되지 않는 글리프');
  }
  // 재질
  check(MATERIALS.length === 53 && MATERIAL_CATEGORIES.length === 8, '재질 53종 및 분류 8종 필요');
  const mIds = new Set<string>();
  for (const m of MATERIALS) {
    check(!mIds.has(m.id), `재질 ID 중복: ${m.id}`);
    mIds.add(m.id);
    check(m.durability >= 1 && m.durability <= 9500, `${m.id}: durability 범위 밖`);
    check(/^#[0-9a-f]{6}$/i.test(m.colorHex), `${m.id}: colorHex 형식`);
    check(m.triviaKo.length >= 60, `${m.id}: triviaKo 가 너무 짧다`);
    if (m.boilingPointK != null) {
      check(Number.isFinite(m.boilingPointK * BOIL_HYSTERESIS), `${m.id}: 기화 이력 상한 오류`);
      check(m.state === 'liquid' || m.state === 'gas', `${m.id}: 3상 재질은 liquid 또는 gas만 허용`);
      check(!m.requiresFreeze, `${m.id}: requiresFreeze 재질에 boilingPointK 지정 불가`);
      check(
        m.freezingPointK !== null && m.boilingPointK > m.freezingPointK * THAW_HYSTERESIS,
        `${m.id}: boilingPointK가 동결 이력 상한(fp×${THAW_HYSTERESIS}) 이하`,
      );
      if (m.state === 'gas') {
        check(!!m.liquidNameKo && /^#[0-9a-f]{6}$/i.test(m.liquidColorHex ?? ''), `${m.id}: 액화 이름/색 누락`);
        check((m.liquidOpacity ?? 0) >= 0.5 && (m.liquidOpacity ?? 0) <= 0.9, `${m.id}: liquidOpacity 범위 밖`);
      } else {
        check(!!m.gasNameKo && /^#[0-9a-f]{6}$/i.test(m.gasColorHex ?? ''), `${m.id}: 기화 이름/색 누락`);
        check((m.gasOpacity ?? 0) >= 0.35 && (m.gasOpacity ?? 0) <= 0.65, `${m.id}: gasOpacity 범위 밖`);
      }
    }
    if (m.state === 'solid') {
      check(m.freezingPointK === null, `${m.id}: 고체인데 freezingPointK 가 있다`);
      check(m.opacity === 1, `${m.id}: 고체 opacity 는 1`);
      check(m.frozenNameKo === null && m.frozenDurability === null, `${m.id}: 고체인데 frozen 필드가 있다`);
    } else {
      check(m.freezingPointK !== null && m.freezingPointK > 0, `${m.id}: 유체인데 freezingPointK 없음`);
      check(m.opacity >= 0.45 && m.opacity <= 0.85, `${m.id}: 유체 opacity 0.45~0.85`);
      check(!!m.frozenNameKo && !!m.frozenColorHex, `${m.id}: frozen 이름/색 없음`);
      check(
        m.frozenDurability !== null && m.frozenDurability >= 1 && m.frozenDurability <= 4000,
        `${m.id}: frozenDurability 범위 밖`,
      );
    }
  }
  check(mIds.size === Object.keys(MATERIAL_BY_ID).length, '재질 조회표 크기 불일치');

  // 천체
  const tierSizes: Record<number, [number, number]> = {
    1: [11, 11], 2: [23, 25], 3: [43, 47], 4: [177, 177], 5: [225, 225],
    6: [99, 127], 7: [121, 131], 8: [133, 149], 9: [117, 165], 10: [111, 153],
  };
  // Occupied volume sets the visual step between the three single-body tiers.
  const singleBodyCounts: Record<number, [number, number]> = {
    1: [180, 240], 2: [3400, 4800], 3: [16000, 22000],
  };
  check(CELESTIAL_BODIES.length === 42 && COSMIC_TIERS.length === 10, '천체 42종 및 등급 10종 필요');
  const bIds = new Set<string>();
  const traitIds = new Set<string>(ALIEN_TRAITS.map((a) => a.id));
  const checkMix = (owner: string, mix: readonly { material: MaterialId; weight: number }[]): void => {
    check(mix.length > 0, `${owner}: 재질이 비어 있다`);
    for (const mw of mix) {
      check(mIds.has(mw.material), `${owner}: 알 수 없는 재질 ${mw.material}`);
      check(mw.weight > 0, `${owner}: 가중치 0 이하 (${mw.material})`);
    }
  };
  for (const b of CELESTIAL_BODIES) {
    check(!bIds.has(b.id), `천체 ID 중복: ${b.id}`);
    bIds.add(b.id);
    check([b.hpScale, b.valueScale, b.resourceScale, b.siteCostMult, b.targetClearSec, b.baseRewardCredits, b.licenseXp].every(n => Number.isFinite(n) && n > 0), `${b.id}: 잘못된 계약 수치`);
    const range = tierSizes[b.tier] as [number, number];
    check(b.gridSize >= range[0] && b.gridSize <= range[1], `${b.id}: gridSize ${b.gridSize} 가 등급 범위 밖`);
    check(b.gridSize % 2 === 1, `${b.id}: gridSize 는 홀수여야 중심 복셀이 생긴다`);
    for (const t of b.allowedAlienTraits) check(traitIds.has(t), `${b.id}: 알 수 없는 외계 특성 ${t}`);
    const tierInfo = COSMIC_TIERS.find((t) => t.tier === b.tier);
    check(!!tierInfo && b.unlockLicenseLevel >= tierInfo.unlockLicenseLevel, `${b.id}: 등급보다 먼저 열린다`);
    const s = b.structure;
    if (s.kind === 'single') {
      for (const l of s.layers) checkMix(`${b.id}/${l.id}`, l.materials);
      const sorted = [...s.layers].sort((x, y) => x.rMin - y.rMin);
      let cursor = 0;
      for (const l of sorted) {
        check(Math.abs(l.rMin - cursor) < 1e-9, `${b.id}/${l.id}: 층 사이에 틈 또는 겹침 (rMin ${l.rMin}, 기대 ${cursor})`);
        cursor = l.rMax;
      }
      check(Math.abs(cursor - 1) < 1e-9, `${b.id}: 최외곽 층의 rMax 가 1 이 아니다`);
      const c = (b.gridSize - 1) / 2;
      const radius = s.radiusFrac * c;
      if (s.rings) {
        const extent = Math.hypot(radius * s.rings.outerRadiusFrac, s.rings.thicknessVoxels / 2);
        check(extent <= c, `${b.id}: 고리가 격자 밖으로 나간다`);
        checkMix(`${b.id}/rings`, s.rings.materials);
      }
      const shell = Math.max(s.atmosphere?.thicknessVoxels ?? 0, s.polarCaps?.thicknessVoxels ?? 0);
      check(radius + shell <= c, `${b.id}: 대기 또는 극관이 격자 밖으로 나간다`);
    } else if (s.kind === 'star_system') {
      const c = (b.gridSize - 1) / 2;
      for (const sub of [s.star, ...s.planets]) {
        for (const l of sub.layers) checkMix(`${b.id}/${sub.id}/${l.id}`, l.materials);
        const ring = sub.rings ? Math.hypot(sub.radiusVoxels * sub.rings.outerRadiusFrac, sub.rings.thicknessVoxels / 2) : 0;
        const shell = Math.max(sub.atmosphere?.thicknessVoxels ?? 0, sub.cities?.maxHeightVoxels ?? 0);
        const reach = sub.orbitRadiusVoxels + Math.max(ring, sub.radiusVoxels + shell);
        check(reach <= c, `${b.id}/${sub.id}: 격자 밖으로 나간다 (${reach.toFixed(2)} > ${c})`);
      }
      check(Math.hypot(s.belt.outerRadiusVoxels, s.belt.thicknessVoxels / 2) <= c, `${b.id}: 소행성대가 격자 밖으로 나간다`);
      checkMix(`${b.id}/belt`, s.belt.materials);
      if (b.tier === 5) check(s.planets.some((p) => p.inhabited), `${b.id}: 거주 행성이 없다`);
    } else if (s.kind === 'galaxy') {
      for (const comp of s.components) checkMix(`${b.id}/${comp.id}`, comp.materials);
      check(s.blackHoleRadiusVoxels > 0, `${b.id}: 블랙홀이 없다`);
    } else {
      const layers = s.kind === 'cluster' ? s.outerLayers : s.kind === 'filament' ? s.sheathLayers : s.shellLayers;
      for (const group of [s.coreLayers, layers]) {
        let end = 0;
        for (const l of [...group].sort((a, b) => a.rMin - b.rMin)) {
          checkMix(b.id, l.materials);
          check(l.rMin === end && l.rMax > l.rMin, `${b.id}: 층 범위 오류`);
          end = l.rMax;
        }
        check(end === 1, `${b.id}: 불완전한 층`);
      }
      if (s.kind === 'cluster') {
        check(s.nodeCount >= 2 && s.bridgeCount >= 0 && s.bridgeCount <= s.nodeCount, `${b.id}: 은하단 연결 수 오류`);
        check(s.haloCoverage >= 0 && s.haloCoverage <= 1, `${b.id}: 헤일로 점유율 오류`);
      }
      if (s.kind === 'filament') check(s.strands > 0 && s.dustCoverage >= 0 && s.dustCoverage <= 1, `${b.id}: 필라멘트 설정 오류`);
    }
    for (const offset of (b.tier >= 6 ? [0] : [0, 80, 400, 480])) {
      const { grid } = generateBody({ ...b, initialTempK: b.initialTempK + offset }, 11);
      check(grid.material.some((_, i) => grid.isSolidSupport(i)), `${b.id} +${offset} K: 지지 복셀 없음`);
    }
    const { voxelCount } = estimateBody(b);
    const target = [27000,35000,44000,54000,68000][b.tier - 6];
    const [minCount, maxCount] = target ? [target * .9, target * 1.1] : singleBodyCounts[b.tier] ?? [150, 26000];
    check(voxelCount >= minCount && voxelCount <= maxCount,
      `${b.id}: 예상 복셀 ${voxelCount}개 (설계 범위 ${minCount}~${maxCount})`);
    // 이름 생성기가 모든 원형을 처리하는지
    const name = generateTargetName(b, () => 0.37);
    check(typeof name === 'string' && name.length > 3, `${b.id}: 이름 생성 실패`);
  }
  for (const t of COSMIC_TIERS) {
    check(CELESTIAL_BODIES.some((b) => b.tier === t.tier && b.unlockLicenseLevel === t.unlockLicenseLevel),
      `T${t.tier}: 등급이 열리는 순간 수주 가능한 천체가 없다`);
  }

  // 장비
  check(TOOLS.length === 21, '장비 21종 필요');
  const hot = new Set<string>();
  const upIds = new Set<string>();
  for (const t of TOOLS) {
    check(!hot.has(t.era + t.hotkey), `단축키 중복: ${t.hotkey}`);
    hot.add(t.era + t.hotkey);
    for (const up of t.upgrades) {
      check(!upIds.has(up.id), `업그레이드 ID 중복: ${up.id}`);
      upIds.add(up.id);
      let previous = 0;
      for (let n = 0; n < Math.min(up.maxLevel, 200); n++) {
        const cost = getUpgradeCost(up.id, n)!;
        check(cost.credits > previous && Number.isFinite(cost.credits) && Number.isSafeInteger(cost.resource?.amount ?? 0),
          up.id + ': 가격 곡선 오류 ' + n);
        previous = cost.credits;
      }
      check(t.baseStats[up.stat] !== undefined, `${up.id}: ${t.id} 의 baseStats 에 ${up.stat} 이 없다`);
      check(UPGRADE_COSTS[up.id] !== undefined, `${up.id}: 가격표 없음`);
    }
    if (t.costKind !== 'free' && t.costKind !== 'per_tick') check(t.usageCostCredits > 0, `${t.id}: 유료인데 사용료 0`);
  }
  const codes = ['Digit1','Digit2','Digit3','Digit4','Digit5','Digit6','Digit7','Digit8','Digit9','Digit0','Minus','Equal','KeyZ','KeyX','KeyC','KeyV'];
  check(TOOLS.every((t, i) => t.order === i % 13 + 1 && t.hotkeyCode === codes[i % 13]), '장비 순서 또는 단축키 코드 오류');
  for (const id of Object.keys(UPGRADE_COSTS)) check(upIds.has(id), `가격표에만 있고 장비에는 없는 업그레이드: ${id}`);
  for (const g of GLOBAL_UPGRADES) check(!upIds.has(g.id), `전역 업그레이드 ID 가 장비 업그레이드와 겹친다: ${g.id}`);

  check(getToolStat('heat_death_executor', 'floorTempK', { heat_floor: 3 })! < .00005, '최종 동결점 미달');

  // 외계인
  check(ALIEN_TRAITS.length === 14, `외계 특성 수 ${ALIEN_TRAITS.length} (14개 필요)`);
  for (const a of ALIEN_TRAITS) {
    for (const c of a.comboWith) check(traitIds.has(c), `${a.id}: comboWith 에 알 수 없는 특성 ${c}`);
    const { minK, maxK, surviveSec } = a.comfortTempK;
    check(minK > 0 && maxK > minK && surviveSec > 0 && Number.isFinite(maxK + surviveSec), a.id + ': 적정 온도 오류');
    for (const key of ['idle', 'abducted', 'deployed', 'working', 'special', 'disaster', 'cold', 'heat', 'dying'] as const) {
      check(a.speech[key].length >= 4, `${a.id}: 말풍선 ${key} 가 4개 미만`);
    }
  }

  // 계약 특약 · 사규 · 훈장 · 분사
  check(CONTRACT_MODIFIERS.length === 10, `계약 특약 수 ${CONTRACT_MODIFIERS.length} (10개 필요)`);
  check(Object.keys(CONTRACT_MODIFIER_BY_ID).length === 10, '특약 조회표 크기 불일치');
  check(CORPORATE_POLICIES.length === 18, `사규 수 ${CORPORATE_POLICIES.length} (18개 필요)`);
  const polLevels = new Set<number>();
  for (const p of CORPORATE_POLICIES) {
    check(p.unlockLicenseLevel >= 2 && p.unlockLicenseLevel <= 19, `${p.id}: 사규 해금 면허 범위 오류`);
    check(!polLevels.has(p.unlockLicenseLevel), `${p.id}: 사규 해금 등급 중복`);
    polLevels.add(p.unlockLicenseLevel);
    if (p.resourceCost) check(MATERIAL_CATEGORIES.includes(p.resourceCost.category), `${p.id}: 잘못된 자원 분류`);
  }
  check(getPolicyStats(CORPORATE_POLICIES.map((p) => p.id)).ownedCount === 18, '사규 합산 오류');
  check(ACHIEVEMENTS.length === 28, `공로 훈장 수 ${ACHIEVEMENTS.length} (28개 필요)`);
  const achIds = new Set<string>();
  for (const a of ACHIEVEMENTS) {
    check(!achIds.has(a.id), `훈장 ID 중복: ${a.id}`);
    achIds.add(a.id);
    check(a.target > 0 && a.buff.value > 0, `${a.id}: 잘못된 훈장 수치`);
  }
  check(PRESTIGE_PERKS.length === 6, `주주 특전 수 ${PRESTIGE_PERKS.length} (6개 필요)`);
  check(getPrestigeStats({}, 0).damageMult === 1, '분사 특전 기본 배율 오류');

  // 면허
  check(LICENSE_LEVELS.length === 20, '면허 20단계 필요');
  let prevXp = -1;
  for (const [index, l] of LICENSE_LEVELS.entries()) {
    check(l.level === index + 1, `면허 순서 오류: ${l.level}`);
    check(l.xpRequired > prevXp, `면허 ${l.level}급: 경험치가 단조 증가하지 않는다`);
    prevXp = l.xpRequired;
    check(Object.hasOwn(RANK_BY_ID, l.rank), `면허 ${l.level}급: 알 수 없는 직급 ${l.rank}`);
  }
  for (const t of COSMIC_TIERS) {
    const def = getLicenseLevelDef(t.unlockLicenseLevel);
    check(def.unlocksTier === t.tier, `T${t.tier}: 면허 ${t.unlockLicenseLevel}급의 unlocksTier 와 불일치`);
  }

  // 문구
  check(DEMOLITION_NOTICE_REASONS.length >= 20, `철거 사유 ${DEMOLITION_NOTICE_REASONS.length}개 (20개 이상)`);
  check(EXTRA_DEMOLITION_REASONS.length >= 18, `심우주 철거 사유 ${EXTRA_DEMOLITION_REASONS.length}개 (18개 이상)`);
  check(BUREAUCRATIC_EVENTS.length >= 54, `관료제 이벤트 ${BUREAUCRATIC_EVENTS.length}개 (54개 이상)`);
  const evIds = new Set<string>();
  for (const e of BUREAUCRATIC_EVENTS) {
    check(!evIds.has(e.id), `이벤트 ID 중복: ${e.id}`);
    evIds.add(e.id);
    check(e.choices.length === 2, `${e.id}: 선택지는 정확히 2개`);
  }
  check(RANKS.length === 8, `직급 수 ${RANKS.length} (8개 필요)`);
  check(RECEIPT_STAMPS.length === 16, `영수증 도장 수 ${RECEIPT_STAMPS.length} (16개 필요)`);
  check(ROBOT_SPEECH.working.length >= 6, '로봇 말풍선(작업) 6개 이상');
}

// ═════════════════════════════════════════════════════════════════════════════
// 2) DPS 모델
// ═════════════════════════════════════════════════════════════════════════════

type Levels = Record<string, number>;

interface SimState {
  starter: GateToolId;
  stage: number;
  cooler: boolean;
  budget: number;
  gateStart: number;
  approved: number;
  policies: CorporatePolicyId[];
  claimed: string[];
  bodies: Set<string>;
  materials: Set<string>;
  metrics: Partial<Record<AchievementMetric, number>>;
  promotionsPaid: number;
  heatIncome: number;
  credits: number;
  resources: Record<MaterialCategory, number>;
  levels: Levels;
  xp: number;
  license: number;
  timeSec: number;
  spentUpgrades: number;
  spentConsumables: number;
  spentExchange: number;
  exchangeUnits: Record<MaterialCategory, number>;
  earnedVoxels: number;
  earnedRewards: number;
}

const AIM = {
  pickaxe: 0.85 * SKILL,
  drill: 0.65 * SKILL,
  laser: 0.8 * SKILL,
  bomb: 0.75 * SKILL,
  cryoBomb: 0.6 * SKILL,
  crusher: 0.7 * SKILL,
  robots: 0.75,
};

function st(tool: ToolId, key: ToolStatKey, levels: Levels): number {
  const v = getToolStat(tool, key, levels);
  if (v === undefined) throw new Error(`${tool}.${key} 없음`);
  return v;
}

function crossSection(r: number): number {
  return r < 1 ? 1 : Math.PI * r * r + 1.9;
}

interface DpsPart {
  dps: number;
  /** 초당 사용료 */
  costPerSec: number;
  /** 보상 배율 */
  yieldMult: number;
}

interface DpsBreakdown {
  manualTool: 'pickaxe' | 'drill';
  manual: DpsPart;
  pick: DpsPart;
  drill: DpsPart;
  laser: DpsPart;
  seismic: DpsPart;
  nanites: DpsPart;
  naniteCreditBonus: number;
  bomb: DpsPart;
  cryoBomb: DpsPart;
  robots: DpsPart;
  crusher: DpsPart;
  bypass: DpsPart;

}

const ZERO: DpsPart = { dps: 0, costPerSec: 0, yieldMult: 1 };

/** What a tool meets around its aim point. A star system is mostly vacuum, so lattice-wide averages say nothing. */
interface LocalGeometry { fill: number; span: number; zones: number }
const geometryCache = new Map<string, LocalGeometry>();
function localGeometry(body: CelestialBodyTemplate, est: BodyEstimate): LocalGeometry {
  if (body.structure.kind !== 'star_system') {
    const fill = body.structure.kind === 'single' ? 1 : est.voxelCount / body.gridSize ** 3;
    return { fill, span: body.gridSize, zones: 1 };
  }
  const cached = geometryCache.get(body.id);
  if (cached) return cached;
  const base = CELESTIAL_BODY_BY_ID[body.id] as CelestialBodyTemplate, n = base.gridSize;
  let fill = 0, span = 0, zones = 0;
  const SEEDS = 6;
  for (let seed = 0; seed < SEEDS; seed++) {
    const t = instantiateTemplate(base, seed * 7919 + 1);
    if (t.structure.kind !== 'star_system') continue;
    const plan = systemPlan(t.structure), keys = [...plan.cells.keys()];
    let hit = 0, total = 0;
    // Occupied share of the radius-3 ball around every 40th voxel.
    for (let q = 0; q < keys.length; q += 40)
      for (let z = -3; z <= 3; z++) for (let y = -3; y <= 3; y++) for (let x = -3; x <= 3; x++) {
        if (x * x + y * y + z * z > 9) continue;
        total++;
        if (plan.cells.has((keys[q] as number) + x + n * (y + n * z))) hit++;
      }
    fill += hit / total / SEEDS;
    const volume = plan.bodies.reduce((a, b) => a + b.radius ** 3, 0);
    span += (2 * plan.bodies.reduce((a, b) => a + b.radius ** 4, 0)) / volume / SEEDS;
    zones += plan.zones.length / SEEDS;
  }
  const g = { fill, span, zones };
  geometryCache.set(body.id, g);
  return g;
}
/** Focus-bar jump plus re-aiming, per landmark. */
const HOP_SEC = 1.5;

function computeDps(levels: Levels, license: number, body: CelestialBodyTemplate, est: BodyEstimate, damageMult: number, policy: ReturnType<typeof getPolicyStats>): DpsBreakdown {
  const V = est.avgVoxelHp;
  const gm = getLicenseLevelDef(license).globalDamageMult * damageMult;
  const site = body.siteCostMult;
  const aoeCap = est.voxelCount * 0.12;
  // Aimed attacks hit one known voxel. Nearby positions on fragmented sites can be empty.
  // Cube-root fill is the occupied linear scale, a conservative proxy for local continuity.
  const local = localGeometry(body, est);
  const continuity = Math.cbrt(local.fill);
  const occupied = (candidateCells: number) => 1 + (Math.max(1, candidateCells) - 1) * continuity;
  const unlocked = (id: ToolId): boolean => TOOL_BY_ID[id].unlockLicenseLevel <= license;

  // 곡괭이
  const carry = st('pickaxe', 'carryVoxels', levels);
  const pickP = st('pickaxe', 'power', levels) * gm;
  const pick: DpsPart = {
    dps: st('pickaxe', 'swingsPerSec', levels) * Math.min(pickP, V * (1 + carry)) * AIM.pickaxe,
    costPerSec: 0,
    yieldMult: 1,
  };
  let manualTool: DpsBreakdown['manualTool'] = 'pickaxe';
  let manual = pick;
  let drill = ZERO;

  // 드릴
  if (unlocked('drill')) {
    const n = Math.min(aoeCap, crossSection(st('drill', 'aoeRadius', levels)) * st('drill', 'depth', levels));
    const dps = (n * Math.min(st('drill', 'power', levels) * gm + V * st('drill', 'armorPiercePct', levels), V) * AIM.drill) / st('drill', 'cooldownSec', levels);
    drill = { dps, costPerSec: 0, yieldMult: 1 };
    if (dps > manual.dps) {
      manual = drill;
      manualTool = 'drill';
    }
  }

  // 레이저
  let laser: DpsPart = ZERO;
  if (unlocked('orbital_laser')) {
    const ticks = st('orbital_laser', 'ticksPerSec', levels);
    const n = Math.min(aoeCap, st('orbital_laser', 'pierceDepth', levels) * crossSection(st('orbital_laser', 'beamRadius', levels)));
    laser = {
      dps: ticks * occupied(n) * Math.min(st('orbital_laser', 'power', levels) * gm + st('orbital_laser', 'armorPiercePct', levels) * V, V) * AIM.laser,
      costPerSec: ticks * getToolUsageCost('orbital_laser', levels, site),
      yieldMult: 1,
    };
  }

  // 산업용 폭탄
  let bomb: DpsPart = ZERO;
  if (unlocked('bomb')) {
    const r = st('bomb', 'aoeRadius', levels);
    const n = Math.min(aoeCap, (2 / 3) * Math.PI * r * r * r * AIM.bomb);
    const falloff = 1 - 0.75 * (1 - st('bomb', 'edgeFalloff', levels));
    const maxArmed = st('bomb', 'maxArmed', levels);
    const chain = 1 + (st('bomb', 'chainBonusPct', levels) + policy.chainBonusAdd) * Math.min(maxArmed - 1, 4) * 0.5;
    const cd = Math.max(st('bomb', 'cooldownSec', levels), (st('bomb', 'fuseSec', levels) + 1.8) / maxArmed + 0.3);
    const bombHit = (st('bomb', 'power', levels) * gm + V * (getToolStat('bomb', 'armorPiercePct', levels) ?? 0)) * falloff * chain;
    bomb = {
      dps: (n * Math.min(bombHit, V)) / cd,
      costPerSec: getToolUsageCost('bomb', levels, site) / cd,
      yieldMult: 1,
    };
  }

  // 극저온 폭탄
  let cryoBomb: DpsPart = ZERO;
  if (unlocked('cryo_bomb')) {
    const r = st('cryo_bomb', 'aoeRadius', levels);
    const n = Math.min(aoeCap, (2 / 3) * Math.PI * r * r * r * AIM.cryoBomb);
    const falloff = 1 - 0.75 * (1 - st('cryo_bomb', 'edgeFalloff', levels));
    const maxArmed = st('cryo_bomb', 'maxArmed', levels);
    const cd = Math.max(
      st('cryo_bomb', 'cooldownSec', levels),
      (st('cryo_bomb', 'fuseSec', levels) + 1.8) / maxArmed + 0.35,
    );
    cryoBomb = {
      dps: (n * Math.min(st('cryo_bomb', 'power', levels) * gm * falloff, V)) / cd,
      costPerSec: getToolUsageCost('cryo_bomb', levels, site) / cd,
      yieldMult: 1,
    };
  }

  // 로봇
  let robots: DpsPart = ZERO;

  if (unlocked('slave_robot')) {
    const n = st('slave_robot', 'maxUnits', levels);
    const hit = Math.min(pickP * st('slave_robot', 'powerMult', levels), V * (1 + carry));
    const uptime = Math.min(0.92, AIM.robots + 0.03 * (levels['robot_move'] ?? 0));
    robots = { dps: (n * hit * uptime * policy.robotSpeedMult) / st('slave_robot', 'swingIntervalSec', levels), costPerSec: 0, yieldMult: 1 };

  }

  // 중력 파쇄기
  let crusher: DpsPart = ZERO;
  if (unlocked('singularity_crusher')) {
    const r = st('singularity_crusher', 'aoeRadius', levels);
    const n = occupied(Math.min(aoeCap, (4 / 3) * Math.PI * r ** 3)) * AIM.crusher;
    const dmg = Math.min(st('singularity_crusher', 'power', levels) * gm + st('singularity_crusher', 'armorPiercePct', levels) * V, V);
    const cd = st('singularity_crusher', 'cooldownSec', levels);
    crusher = { dps: (n * dmg) / cd, costPerSec: getToolUsageCost('singularity_crusher', levels, site) / cd, yieldMult: 1 };
  }

  // 우회도로
  let bypass: DpsPart = ZERO;
  if (unlocked('hyperspace_bypass')) {
    const w = st('hyperspace_bypass', 'corridorHalfWidth', levels);
    const n = Math.min(est.voxelCount * 0.25, (2 * w + 1) * (2 * w + 1) * local.span * 0.4);
    const dmg = Math.min(st('hyperspace_bypass', 'power', levels) * gm + st('hyperspace_bypass', 'armorPiercePct', levels) * V, V);
    const cd = st('hyperspace_bypass', 'cooldownSec', levels);
    bypass = {
      dps: (occupied(n) * dmg * SKILL) / cd,
      costPerSec: getToolUsageCost('hyperspace_bypass', levels, site) / cd,
      yieldMult: Math.min(1, st('hyperspace_bypass', 'yieldMult', levels)),
    };
  }

  const pulse = (id: 'seismic_thumper' | 'nanite_swarm'): DpsPart => {
    if (!unlocked(id)) return ZERO;
    const n = Math.min(aoeCap, (2 / 3) * Math.PI * st(id, 'aoeRadius', levels) ** 3);
    const perUnit = occupied(n) * Math.min(V, gm * st(id, 'power', levels) + V * (getToolStat(id, 'armorPiercePct', levels) ?? 0)) / st(id, 'pulseIntervalSec', levels);
    return { dps: perUnit * st(id, 'maxUnits', levels) * 0.72, costPerSec: 0, yieldMult: 1 };
  };

  const crit = 1 + policy.critChance * (policy.critMult - 1);
  for (const part of [pick, drill, laser, crusher, bypass]) part.dps *= crit;
  return { manualTool, manual, pick, drill, laser, bomb, cryoBomb, robots, crusher, bypass,
    seismic: pulse('seismic_thumper'), nanites: pulse('nanite_swarm'),
    naniteCreditBonus: st('nanite_swarm', 'creditSharePct', levels) };
}

function effectiveDps(b: DpsBreakdown, creditPerHp: number, credits: number, levels: Levels, units: DeployedUnits) {
  const affordable = (p: DpsPart) => p.costPerSec === 0 ||
    (p.dps * creditPerHp * p.yieldMult > p.costPerSec * 1.3 && credits >= p.costPerSec * 8);
  let manual = b.manual, tool: ToolId = b.manualTool;
  for (const [id, part] of [['orbital_laser', b.laser]] as const) {
    if (part.dps > manual.dps && affordable(part)) { manual = part; tool = id; }
  }
  let dps = 0, costPerSec = 0, yieldSum = 0;
  for (const part of [manual, b.bomb, b.cryoBomb, b.crusher, b.bypass]) {
    if (!affordable(part)) continue;
    dps += part.dps;
    costPerSec += part.costPerSec;
    yieldSum += part.dps * part.yieldMult;
  }
  let creditExtra = 0;
  for (const [id, part] of [['slave_robot', b.robots], ['seismic_thumper', b.seismic], ['nanite_swarm', b.nanites]] as const) {
    const deployedDps = part.dps * units[id] / st(id, 'maxUnits', levels);
    dps += deployedDps;
    yieldSum += deployedDps;
    if (id === 'nanite_swarm') creditExtra = deployedDps * b.naniteCreditBonus;
  }
  return { dps, tool, costPerSec, yieldWeighted: yieldSum / dps, creditWeighted: (yieldSum + creditExtra) / dps };
}

type DeployedUnits = Record<'slave_robot' | 'seismic_thumper' | 'nanite_swarm', number>;

// ═════════════════════════════════════════════════════════════════════════════
// 3) 탐욕 구매자
// ═════════════════════════════════════════════════════════════════════════════

const DPS_UPGRADES = new Set([
  'pickaxe_power', 'pickaxe_speed', 'pickaxe_carry',
  'drill_power', 'drill_radius', 'drill_depth', 'drill_cooldown',
  'bomb_power', 'bomb_radius', 'bomb_max_armed', 'bomb_chain',
  'robot_swing', 'robot_move', 'robot_capacity', 'robot_overclock',
  'cryobomb_power', 'cryobomb_radius',
  'laser_power', 'laser_pierce', 'laser_width',
  'crusher_power', 'crusher_radius', 'crusher_cooldown', 'crusher_pierce',
  'bypass_power', 'bypass_width', 'bypass_cooldown',
  ...TOOLS.slice(11).flatMap(t => t.upgrades.filter(u =>
    ['power','aoeRadius','pulseIntervalSec','maxUnits','sliceThickness','armorPiercePct','cooldownSec','ticksPerSec'].includes(u.stat)
    && t.era === 'planetary').map(u => u.id)),
]);
const COOLING_UPGRADES = ['cryo_rate', 'cryo_range', 'cryo_capacity', 'dyson_rate', 'dyson_capacity'];

function totalCost(state: SimState, id: string): number | null {
  const cost = getUpgradeCost(id, state.levels[id] ?? 0);
  if (!cost) return null;
  let credits = cost.credits;
  if (cost.resource) {
    const lack = cost.resource.amount - state.resources[cost.resource.category];
    if (lack > 0) credits += lack * getResourceExchangePrice(cost.resource.category, getPriceIndexForLicense(state.license));
  }
  return credits;
}

function buy(state: SimState, id: string): void {
  const cost = getUpgradeCost(id, state.levels[id] ?? 0);
  if (!cost) return;
  const price = totalCost(state, id) as number;
  state.credits -= price;
  state.spentUpgrades += price;
  state.spentExchange += price - cost.credits;
  if (cost.resource) {
    const lack = cost.resource.amount - state.resources[cost.resource.category];
    if (lack > 0) state.exchangeUnits[cost.resource.category] += lack;
  }
  if (cost.resource) {
    state.resources[cost.resource.category] = Math.max(0, state.resources[cost.resource.category] - cost.resource.amount);
  }
  state.levels[id] = (state.levels[id] ?? 0) + 1;
}

function sumDps(b: DpsBreakdown): number {
  return Math.max(b.manual.dps, b.laser.dps) + b.bomb.dps + b.cryoBomb.dps +
    b.robots.dps + b.crusher.dps + b.bypass.dps + b.seismic.dps + b.nanites.dps;
}

function shop(
  state: SimState,
  body: CelestialBodyTemplate,
  est: BodyEstimate,
  reserve: number,
  coolingShort: boolean,
  needHawking: boolean,
  damageMult: number, policy: ReturnType<typeof getPolicyStats>,
): void {
  if (state.license === 10) return;
  for (let guard = 0; guard < 200; guard++) {
    const budget = state.credits - reserve;
    if (budget <= 0) return;

    const needHelium = state.license >= 6 && est.lowestFreezePointK !== null && est.lowestFreezePointK < 8;
    if (needHelium && !state.levels.cryo_helium && (totalCost(state, 'cryo_helium') ?? Infinity) <= budget) {
      buy(state, 'cryo_helium');
      continue;
    }
    if (needHawking && (state.levels['dyson_hawking'] ?? 0) === 0) {
      const c = totalCost(state, 'dyson_hawking');
      if (c !== null && c <= state.credits) {
        buy(state, 'dyson_hawking');
        continue;
      }
    }

    const base = sumDps(computeDps(state.levels, state.license, body, est, damageMult, policy));
    let bestId: string | null = null;
    let bestScore = 0;

    for (const u of ALL_UPGRADES) {
      if (u.unlockLicenseLevel > state.license) continue;
      const lv = state.levels[u.id] ?? 0;
      if (lv >= u.maxLevel || u.cost.cosmic && lv >= u.cost.cosmic.fromLevel && state.license < 11) continue;
      const price = totalCost(state, u.id);
      if (price === null || price > budget) continue;

      let score = 0;
      if (DPS_UPGRADES.has(u.id)) {
        // 몇 단계 앞까지 내다본다 (새 장비는 첫 단계의 이득이 0 일 수 있으므로)
        let cum = 0;
        for (let k = 1; k <= 8 && lv + k <= u.maxLevel; k++) {
          const stepCost = getUpgradeCost(u.id, lv + k - 1);
          if (!stepCost) break;
          cum += k === 1 ? price : stepCost.credits;
          const next = sumDps(computeDps({ ...state.levels, [u.id]: lv + k }, state.license, body, est, damageMult, policy));
          score = Math.max(score, (next - base) / Math.max(1, base) / cum);
        }
      } else if (u.id === 'ore_purity') {
        score = (0.65 * 0.1) / (1 + 0.1 * lv) / price * 0.6;
      } else if (u.id === 'market_negotiation') {
        score = (0.35 * 0.08) / (1 + 0.08 * lv) / price * 0.6;
      } else if (COOLING_UPGRADES.includes(u.id)) {
        score = coolingShort ? 1 / price : price <= budget * 0.04 ? 0.02 / price : 0;
      } else if (u.id === 'dyson_hawking') {
        score = 0; // 필요할 때 위에서 강제 구매
      } else {
        // 편의·할인류: 푼돈일 때만 산다
        score = price <= budget * 0.04 ? 0.02 / price : 0;
      }
      if (score > bestScore) {
        bestScore = score;
        bestId = u.id;
      }
    }
    if (!bestId) return;
    buy(state, bestId);
  }
}

// ═════════════════════════════════════════════════════════════════════════════
// 4) 계약 시뮬레이션
// ═════════════════════════════════════════════════════════════════════════════

interface ContractResult {
  body: CelestialBodyTemplate;
  est: BodyEstimate;
  seconds: number;
  coolWaitSec: number;
  avgDps: number;
  endDps: number;
  manualTool: string;
  voxelIncome: number;
  reward: number;
  consumables: number;
  speedBonus: boolean;
  licenseAfter: number;
  creditsAfter: number;
  bruteForced: boolean;
  completed: boolean;
  breakdown: string;
}

function coolingSources(levels: Levels, license: number, towers: number, siphons: number): CoolingSource[] {
  const out: CoolingSource[] = [];

  if (towers > 0) {
    out.push({ coolingKps: towers * st('cryo_tower', 'coolingKps', levels), floorTempK: st('cryo_tower', 'floorTempK', levels) });
  }
  if (siphons > 0 && TOOL_BY_ID.dyson_cooler.unlockLicenseLevel <= license) {
    out.push({ coolingKps: siphons * st('dyson_cooler', 'coolingKps', levels), floorTempK: st('dyson_cooler', 'floorTempK', levels) });
  }
  return out;
}

// Buy policies between jobs with at most a fifth of available working capital per purchase.
function buyPolicies(state: SimState) {
  for (const p of CORPORATE_POLICIES) {
    const r = p.resourceCost;
    if (state.policies.includes(p.id) || p.unlockLicenseLevel > state.license ||
        p.creditCost > state.credits / 5 || (r && state.resources[r.category] < r.amount)) continue;
    state.credits -= p.creditCost;
    if (r) state.resources[r.category] -= r.amount;
    state.policies.push(p.id);
  }
}

// Only post-approval income funds cosmic upgrades, starting with the Lv11 promotion.
function creditIncome(state: SimState, amount: number) {
  state.credits += amount;
  if (state.stage === 4) state.budget += 0.6 * amount;
}

function settleXp(state: SimState, xp: number) {
  state.xp = Math.min(state.stage === 4 ? Infinity : getLicenseLevelDef(12).xpRequired - 1, state.xp + xp);
  const level = Math.min(state.stage === 4 ? 20 : 10, getLicenseLevelForXp(state.xp));
  while (state.license < level) {
    const bonus = getLicenseLevelDef(++state.license).promotionBonusCredits;
    creditIncome(state, bonus);
    state.promotionsPaid += bonus;
  }
  state.metrics.maxLicenseLevel = level;
  state.metrics.totalCreditsEarned = state.earnedVoxels + state.earnedRewards + state.promotionsPaid + state.heatIncome;
}

function claimMedals(state: SimState) {
  let reached;
  do {
    reached = ACHIEVEMENTS.filter(a => !state.claimed.includes(a.id) && isAchievementReached(a, state.metrics));
    for (const medal of reached) {
      state.claimed.push(medal.id);
      creditIncome(state, medal.rewardCredits);
      settleXp(state, medal.rewardXp);
    }
  } while (reached.length);
}

function finishContract(state: SimState, body: CelestialBodyTemplate, est: BodyEstimate, xp: number, critChance: number) {
  state.bodies.add(body.id);
  for (const id of Object.keys(est.byMaterial)) state.materials.add(id);
  state.metrics.contractsCompleted = (state.metrics.contractsCompleted ?? 0) + 1;
  state.metrics.bodiesCompleted = state.bodies.size;
  state.metrics.materialsDiscovered = state.materials.size;
  state.metrics.voxelsDestroyed = (state.metrics.voxelsDestroyed ?? 0) + Math.round(est.voxelCount);
  state.metrics.criticalHits = (state.metrics.criticalHits ?? 0) + Math.round(critChance * est.voxelCount * SKILL);
  settleXp(state, Math.round(xp));
  claimMedals(state);
}

function payMaterials(state: SimState, credits: number, resources: Requirements) {
  const unit = getPriceIndexForLicense(state.license);
  let exchange = 0;
  for (const c of MATERIAL_CATEGORIES)
    exchange += Math.ceil(Math.max(0, (resources[c] ?? 0) - state.resources[c])) * getResourceExchangePrice(c, unit);
  if (credits + exchange > state.credits) return false;
  for (const c of MATERIAL_CATEGORIES) {
    const n = resources[c] ?? 0, buy = Math.ceil(Math.max(0, n - state.resources[c]));
    state.exchangeUnits[c] += buy;
    state.resources[c] += buy - n;
  }
  state.credits -= credits + exchange;
  state.spentUpgrades += credits + exchange;
  state.spentExchange += exchange;
  return true;
}

function approval(state: SimState) {
  const branches = gateBranches(state.starter);
  while (state.stage < 4) {
    if (state.stage === 1 || state.stage === 2) {
      const branch = branches[state.stage - 1];
      const upgrades = branchUpgrades(branch);
      while (!branchComplete(branch, state.levels)) {
        const next = upgrades.filter(u => (state.levels[u.id] ?? 0) < u.maxLevel)
          .sort((a,b) => totalCost(state,a.id)! - totalCost(state,b.id)!)[0];
        if (totalCost(state, next.id)! > state.credits) return;
        buy(state, next.id);
      }
    }
    if (!payMaterials(state, PROJECT_PAYMENTS[state.stage], state.stage === 3 ? gateResources(state.starter) : {})) return;
    state.stage++;
  }
  settleXp(state, Math.max(0, getLicenseLevelDef(11).xpRequired - state.xp));
}

// Analytical route, independent of the real-action reachability runs. One hybrid,
// 60% reinvestment, one cooler when affordable. Count discrete hits per material.
function cosmicContract(state: SimState, body: CelestialBodyTemplate): ContractResult {
  claimMedals(state);
  const id = state.starter, power = powerId(id), est = estimateBody(body);
  const policy = getPolicyStats(state.policies), medals = getAchievementBuffs(state.claimed);
  const cooler = developCost('heat_death_executor', [id])!;
  if (!state.cooler && state.credits - state.budget >= cooler.credits) {
    state.cooler = payMaterials(state, cooler.credits, cooler.resources);
  }
  const shop = () => {
    for (;;) {
      const cost = totalCost(state, power);
      if (!cost || cost > Math.min(state.credits, state.budget)) break;
      buy(state, power);
      state.budget -= cost;
    }
  };
  shop();
  if (state.cooler) {
    while (st('heat_death_executor', 'floorTempK', state.levels) > (est.lowestFreezePointK ?? 1)) {
      const cost = totalCost(state, 'heat_floor');
      if (!cost || cost > state.credits) break;
      buy(state, 'heat_floor');
    }
  }
  const reach = TOOL_BY_ID[id].upgrades[1].id;
  const reachCost = totalCost(state, reach);
  if (reachCost && reachCost <= Math.min(state.budget, state.credits)) {
    buy(state, reach);
    state.budget -= reachCost;
  }
  // Conservative focus usage: four boosted seconds per sixteen seconds of work.
  const contacts = (isCosmicDevice(id) ? 190 * (1 + 4 / 16) : 240) * SKILL * 1.10 ** (state.levels[reach] ?? 0);
  const bonus = getLicenseLevelDef(state.license).globalDamageMult * policy.damageMult * medals.damageMult;
  const mult = getGlobalStat('voxelCreditMult', state.levels) * policy.voxelCreditMult * medals.creditMult;
  const revenue = getToolStat(id,'yieldMult',state.levels) ?? 1;
  let seconds = 0, voxelIncome = 0;
  // Spend at each tenth of a contract, so the first contract can fund its own upgrades.
  for (let step = 0; step < 10; step++) {
    let income = 0;
    const flat = st(id, 'power', state.levels) * bonus;
    const pierce = st(id, 'armorPiercePct', state.levels);
    const echo = getToolStat(id, 'aftershockPct', state.levels) ?? 0;
    for (const [key, n] of Object.entries(est.byMaterial)) {
      const m = MATERIAL_BY_ID[key as MaterialId];
      const frozen = m.state === 'solid' || state.cooler && (m.freezingPointK ?? 0) >= st('heat_death_executor','floorTempK',state.levels);
      const rule = frozen ? { damageMult: 1, yieldMult: 1 } : cosmicFluidRule(!!m.requiresFreeze, m.state === 'gas');
      const hp = getVoxelMaxHp(m, frozen, body.hpScale);
      const hits = Math.ceil(hp / ((flat + hp * pierce) * (1 + echo) * rule.damageMult));
      seconds += hits * n / (10 * contacts);
      const recovered = rule.yieldMult * revenue;
      income += n * getVoxelCredits(m, body.valueScale, mult, recovered) / 10;
      state.resources[m.category] += n * body.resourceScale * recovered * getGlobalStat('resourceYieldMult', state.levels) / 10;
    }
    creditIncome(state, income);
    voxelIncome += income;
    shop();
  }
  const speedBonus = seconds <= body.targetClearSec;
  const reward = Math.round(body.baseRewardCredits * policy.contractRewardMult * medals.creditMult *
    getGlobalStat('contractRewardMult',state.levels) * (speedBonus ? SPEED_BONUS_MULT : 1));
  creditIncome(state, reward);
  state.earnedRewards += reward;
  state.earnedVoxels += voxelIncome;
  state.timeSec += seconds + BETWEEN_CONTRACT_SEC;
  finishContract(state, body, est, body.licenseXp * policy.xpMult * medals.xpMult, isCosmicDevice(id) ? 0 : policy.critChance);
  const avgDps = est.totalHp / seconds;
  return { body, est, seconds, coolWaitSec: 0, avgDps, endDps: avgDps, manualTool: id,
    voxelIncome, reward, consumables: 0, speedBonus, licenseAfter: state.license, creditsAfter: state.credits,
    bruteForced: false, completed: Number.isFinite(seconds) && seconds > 0, breakdown: power + '=' + state.levels[power] };
}

function runContract(state: SimState, template: CelestialBodyTemplate): ContractResult {
  if (template.tier >= 6) return cosmicContract(state, template);
  buyPolicies(state);
  state.metrics.policiesOwned = state.policies.length;
  claimMedals(state);
  const policy = getPolicyStats(state.policies), medals = getAchievementBuffs(state.claimed);
  const sequence = state.metrics.contractsCompleted ?? 0;
  const rng = mulberry32(42 + sequence * 7919);
  const mods = combineModifierEffects(template.id !== 'asteroid_c' ? rollContractModifiers(template.tier, rng) : []);
  const damageMult = policy.damageMult * medals.damageMult;
  const body = { ...template, hpScale: template.hpScale * mods.hpMult,
    ambientTempK: Math.max(0.01, template.ambientTempK + mods.tempOffsetK),
    initialTempK: Math.max(MIN_TEMPERATURE_K, template.initialTempK + mods.tempOffsetK),
    reheatRate: template.reheatRate * mods.reheatMult,
    siteCostMult: template.siteCostMult * mods.costMult * policy.consumableCostMult };
  // Contract modifiers scale HP uniformly. Reuse the same 24-seed system
  // average instead of rebuilding every planetary layout for each purchase route.
  const base = estimateBody(template);
  const est = { ...base, avgVoxelHp: base.avgVoxelHp * mods.hpMult, maxVoxelHp: base.maxVoxelHp * mods.hpMult,
    totalHp: base.totalHp * mods.hpMult, initiallyMinableHp: base.initiallyMinableHp * mods.hpMult };
  const dt = 0.5;
  const local = localGeometry(body, est);
  let hops = 0, travel = 0;
  const site = body.siteCostMult;

  // 냉각 단계: 어는점이 초기 온도보다 낮은 유체들의 체력 묶음
  const gasShells: { gasPointK: number; count: number }[] = [];
  const stages: { fp: number; hp: number; requiresFreeze: boolean }[] = [];
  for (const [id, count] of Object.entries(est.byMaterial) as [MaterialId, number][]) {
    const m = MATERIAL_BY_ID[id];
    const gasPointK = m.boilingPointK ?? m.freezingPointK;
    if (!m.requiresFreeze && gasPointK !== null && (m.boilingPointK != null || m.state === 'gas'))
      gasShells.push({ gasPointK, count });
    if (m.freezingPointK !== null && m.freezingPointK < body.initialTempK) {
      const hp = count * (m.frozenDurability ?? m.durability) * body.hpScale;
      const s = stages.find((x) => x.fp === m.freezingPointK && x.requiresFreeze === !!m.requiresFreeze);
      if (s) s.hp += hp;
      else stages.push({ fp: m.freezingPointK, hp, requiresFreeze: !!m.requiresFreeze });
    }
  }
  stages.sort((a, b) => b.fp - a.fp);
  const stageHpTotal = stages.reduce((a, s) => a + s.hp, 0);
  const solidHp = est.totalHp - stageHpTotal;
  const isGalaxy = body.structure.kind === 'galaxy';
  const goalHp = est.totalHp * (isGalaxy ? 0.99 : COMPLETION_THRESHOLD);
  const lowestFp = est.lowestFreezePointK;

  let temp = body.initialTempK;
  let mined = 0;
  let horizonHp = isGalaxy
    ? (est.byMaterial.event_horizon ?? 0) * (MATERIAL_BY_ID.event_horizon.frozenDurability ?? 0) * body.hpScale
    : 0;
  const horizonFp = MATERIAL_BY_ID.event_horizon.freezingPointK ?? 0;
  const complete = () => mined >= goalHp && horizonHp <= 0;
  let t = 0;
  let coolWait = 0;
  let towers = 0;
  let siphons = 0;
  const units: DeployedUnits = { slave_robot: 0, seismic_thumper: 0, nanite_swarm: 0 };
  const deploy = (id: keyof DeployedUnits): void => {
    if (TOOL_BY_ID[id].unlockLicenseLevel > state.license) return;
    const price = getToolUsageCost(id, state.levels, site);
    while (units[id] < st(id, 'maxUnits', state.levels) && state.credits >= price) {
      spend(price);
      units[id]++;
    }
  };
  let voxelIncome = 0;
  let consumables = 0;
  let dpsIntegral = 0;
  let activeSec = 0;
  let bruteForced = false;
  let lastManual = 'pickaxe';
  let endDps = 0;

  const creditMult = (): number => getGlobalStat('voxelCreditMult', state.levels) * mods.valueMult * policy.voxelCreditMult * medals.creditMult;
  const resourceMult = (): number => getGlobalStat('resourceYieldMult', state.levels);
  const baseCreditPerHp = est.totalVoxelCredits / est.totalHp;

  const spend = (amount: number): void => {
    state.credits -= amount;
    state.spentConsumables += amount;
    consumables += amount;
  };

  while (!complete() && t < 1800) {
    // ── 냉각 설비 설치 ──
    const needsCooling = lowestFp !== null && temp > lowestFp;
    if (needsCooling) {
      if (TOOL_BY_ID.dyson_cooler.unlockLicenseLevel <= state.license) {
        const max = st('dyson_cooler', 'maxUnits', state.levels);
        const price = getToolUsageCost('dyson_cooler', state.levels, site);
        while (siphons < max && state.credits >= price) {
          spend(price);
          siphons++;
        }
      }
      if (TOOL_BY_ID.cryo_tower.unlockLicenseLevel <= state.license) {
        const max = st('cryo_tower', 'maxUnits', state.levels);
        const price = getToolUsageCost('cryo_tower', state.levels, site);
        while (towers < max && state.credits >= price) {
          spend(price);
          towers++;
        }
      }
    }
    const sources = coolingSources(state.levels, state.license, towers, siphons);
    for (const source of sources) { source.coolingKps *= policy.coolingMult; source.floorTempK *= policy.freezeFloorMult; }
    const totalCooling = sources.reduce((a, s) => a + (temp > s.floorTempK ? s.coolingKps : 0), 0);
    const floorOk = lowestFp === null || sources.some((s) => s.floorTempK <= lowestFp);
    const coolEta =
      lowestFp === null || temp <= lowestFp
        ? 0
        : estimateCoolTimeSec(temp, lowestFp, body.ambientTempK, body.reheatRate, totalCooling);
    const coolingShort = needsCooling && (!floorOk || coolEta > 30);
    const needHawking = isGalaxy && needsCooling && !floorOk;

    // ── 로봇 투하 ──
    const b0 = computeDps(state.levels, state.license, body, est, damageMult, policy);
    deploy('slave_robot');
    deploy('seismic_thumper');
    deploy('nanite_swarm');

    const creditPerHp = baseCreditPerHp * creditMult();
    // Revisit the shop every two seconds, keeping eight seconds of operating cash in reserve.
    if (t % 2 === 0) {
      const before = effectiveDps(b0, creditPerHp, state.credits, state.levels, units);
      shop(state, body, est, before.costPerSec * 8, coolingShort, needHawking, damageMult, policy);
    }
    const b = computeDps(state.levels, state.license, body, est, damageMult, policy);
    const eff = effectiveDps(b, creditPerHp, state.credits, state.levels, units);
    lastManual = eff.tool;
    endDps = eff.dps;

    // Wait for ice instead of spending DPS on regenerating liquid or immune gas.
    const domeTemp = towers ? getLocalAuraTemp(temp, st('cryo_tower', 'auraTempFactor', state.levels),
      st('cryo_tower', 'floorTempK', state.levels) * policy.freezeFloorMult) : Infinity;
    const domeRadius = st('cryo_tower', 'auraRadius', state.levels);
    const domeFill = body.structure.kind === 'star_system' ? local.fill : 1;
    const coverage = Math.min(1, towers * (4 / 3) * Math.PI * domeRadius ** 3 * domeFill / Math.max(1, est.voxelCount));
    const localEff = 0.42 + 0.58 * coverage;
    const globalUnlockedHp = solidHp + stages.reduce((a, s) => a + (temp <= s.fp ? s.hp : 0), 0);
    const localOnlyHp = stages.reduce((a, s) => a + (!s.requiresFreeze && temp > s.fp && domeTemp <= s.fp ? s.hp : 0), 0);
    const frozenAvail = Math.max(0, globalUnlockedHp + localOnlyHp - mined);
    const nextStage = stages.find(s => temp > s.fp && (s.requiresFreeze || domeTemp > s.fp));

    if (hops < local.zones - 1 && mined / goalHp >= (hops + 1) / local.zones) {
      hops++;
      travel += HOP_SEC / SKILL;
    }
    if (travel > 0) {
      travel -= dt; // the crew flies to the next body; cooling keeps running
    } else if (frozenAvail > 0) {
      const unfrozenGasCount = gasShells.reduce((sum, shell) => sum + (temp > shell.gasPointK ? shell.count : 0), 0);
      const gasFrac = unfrozenGasCount / Math.max(1, est.voxelCount);
      const gasLayers = gasFrac > 0
        ? Math.max(1, Math.round(local.span * 0.5 * (1 - Math.cbrt(Math.max(0, 1 - gasFrac)))))
        : 0;
      const overheadMult = gasLayers > 0 ? coverage + (1 - coverage) * getGasOverheadDamageMult(gasLayers) : 1;
      const availableDamage = eff.dps * dt;
      const globalDamage = Math.min(Math.max(0, globalUnlockedHp - mined), availableDamage * overheadMult);
      const dmg = Math.min(frozenAvail, globalDamage + (availableDamage - globalDamage) * localEff);
      mined += dmg;
      if (temp <= horizonFp) horizonHp = Math.max(0, horizonHp - dmg);
      const credits = dmg * creditPerHp * eff.creditWeighted;
      state.credits += credits;
      state.earnedVoxels += credits;
      voxelIncome += credits;
      const frac = dmg / est.totalHp;
      for (const k of MATERIAL_CATEGORIES) state.resources[k] += est.byCategory[k] * frac * resourceMult() * eff.yieldWeighted;
      spend(eff.costPerSec * dt * (dmg / Math.max(1e-9, availableDamage)));
      dpsIntegral += dmg;
      activeSec += dt;
    } else if (nextStage) {
      if (totalCooling > 0 && Number.isFinite(coolEta)) {
        coolWait += dt; // 식기를 기다린다
      } else {
        // Record the first step that would require an unfrozen hit. The route fails here.
        bruteForced = true;
        break;
      }
    } else {
      break;
    }

    const nextTemp = stepTemperature(temp, body.ambientTempK, body.reheatRate, sources, dt);
    if (totalCooling > 0) {
      const recovered = Math.max(0, temp - nextTemp) * template.siteCostMult * policy.cryoHeatToCreditsPct;
      state.credits += recovered;
      state.heatIncome += recovered;
    }
    temp = nextTemp;
    t += dt;
  }

  // ── 정산 ──
  const speedBonus = complete() && t <= body.targetClearSec;
  const reward = Math.round(
    (complete() ? body.baseRewardCredits : 0) * mods.rewardMult * policy.contractRewardMult * medals.creditMult * getGlobalStat('contractRewardMult', state.levels) * (speedBonus ? SPEED_BONUS_MULT : 1),
  );
  state.credits += reward;
  state.earnedRewards += reward;
  const before = state.license;
  if (complete()) {
    finishContract(state, body, est, body.licenseXp * mods.xpMult * policy.xpMult * medals.xpMult, policy.critChance);
  }
  state.timeSec += t + BETWEEN_CONTRACT_SEC;
  if (state.license === 10) {
    if (!state.gateStart) state.gateStart = state.timeSec;
    approval(state);
    if (state.stage === 4) state.approved = state.timeSec;
  }

  const avgDps = activeSec > 0 ? dpsIntegral / activeSec : 0;
  const fb = computeDps(state.levels, before, body, est, damageMult, policy);
  const breakdown =
    `곡괭이 ${hpNum(fb.pick.dps)} · 드릴 ${hpNum(fb.drill.dps)} · 레이저 ${hpNum(fb.laser.dps)}` +
    ` · 폭탄 ${hpNum(fb.bomb.dps)} · 냉동탄 ${hpNum(fb.cryoBomb.dps)} · 로봇 ${hpNum(fb.robots.dps)}` +
    ` · 파쇄기 ${hpNum(fb.crusher.dps)} · 우회도로 ${hpNum(fb.bypass.dps)} · 진동기 ${hpNum(fb.seismic.dps)} · 나노봇 ${hpNum(fb.nanites.dps)}`;
  return {
    body,
    est,
    seconds: t,
    coolWaitSec: coolWait,
    avgDps,
    endDps,
    manualTool: lastManual,
    voxelIncome,
    reward,
    consumables,
    speedBonus,
    licenseAfter: state.license,
    creditsAfter: state.credits,
    bruteForced,
    completed: complete(),
    breakdown,
  };
}

function* routeJobs(route: string[], state: SimState): Generator<[number, string]> {
  // Revisit unlocked jobs in this itinerary until the next permit is available.
  let next = 0, repeats = 0;
  for (let i = 0; i < route.length * 4 && (next < route.length || state.license < 20); i++) {
    while (state.stage === 4 && next < route.length && CELESTIAL_BODY_BY_ID[route[next]].tier < 6) next++;
    const requested = CELESTIAL_BODY_BY_ID[route[next] ?? route[route.length - 1]];
    if (!requested) throw new Error('Unknown route template: ' + route[next]);
    let id = requested.id;
    if (next < route.length && requested.unlockLicenseLevel <= state.license) {
      next++;
      repeats = 0;
    } else {
      const available = route.slice(0, next).map(key => CELESTIAL_BODY_BY_ID[key]);
      const tier = Math.max(...available.map(b => b.tier));
      const jobs = available.filter(b => b.tier === tier);
      if (!jobs.length) throw new Error('No unlocked job in itinerary');
      id = jobs[repeats++ % jobs.length].id;
    }
    yield [i, id];
  }
}

function cloneState(s: SimState): SimState {
  return structuredClone(s);
}

/**
 * 경로를 앞에서부터 한 계약씩 진행하면서, 그 시점의 플레이어 상태로
 * "철거 시간 = targetClearSec × SIM_SPEED_FACTOR" 가 되는 hpScale 을 이분법으로 찾는다.
 * 뒤 계약의 hpScale 은 앞 계약에 영향을 주지 않으므로 한 번 훑으면 수렴한다.
 * 체력 비례 피해(파쇄기·우회도로) 때문에 hpScale 을 아무리 올려도 목표 시간에 못 미치는 경우에는
 * 포화 시간의 97%에 도달하는 최소 hpScale 을 고른다.
 */
function calibrateRoute(route: string[]): void {
  const state = newState();
  for (const [, id] of routeJobs(route, state)) {
    const base = CELESTIAL_BODY_BY_ID[id];
    if (!base) throw new Error(`경로에 알 수 없는 천체: ${id}`);
    if (base.tier >= 6) break;
    if (PINNED.has(id)) hpOverride.set(id, base.hpScale);
    if (!hpOverride.has(id)) {
      const goal = base.targetClearSec * SIM_SPEED_FACTOR;
      const timeAt = (h: number): number => {
        const result = runContract(cloneState(state), { ...base, hpScale: h });
        return result.completed ? result.seconds : Infinity;
      };
      let lo = base.hpScale / 200;
      let hi = base.hpScale * 200;
      const tHi = timeAt(hi);
      const target = tHi < goal ? tHi * 0.97 : goal;
      for (let i = 0; i < 15; i++) {
        const mid = Math.sqrt(lo * hi);
        if (timeAt(mid) < target) lo = mid;
        else hi = mid;
      }
      hpOverride.set(id, Number(Math.sqrt(lo * hi).toPrecision(2)));
    }
    runContract(state, withOverride(base));
  }
}

function newState(): SimState {
  return {
    starter: GATE_TOOLS[0], stage: 0, cooler: false, budget: 0, gateStart: 0, approved: 0,
    claimed: [], policies: [], materials: new Set(), bodies: new Set(), metrics: {}, promotionsPaid: 0, heatIncome: 0,
    credits: START_CREDITS,
    resources: Object.fromEntries(MATERIAL_CATEGORIES.map((k) => [k, 0])) as Record<MaterialCategory, number>,
    levels: {},
    xp: 0,
    license: 1,
    timeSec: 0,
    spentUpgrades: 0,
    spentConsumables: 0,
    spentExchange: 0,
    exchangeUnits: Object.fromEntries(MATERIAL_CATEGORIES.map((k) => [k, 0])) as Record<MaterialCategory, number>,
    earnedVoxels: 0,
    earnedRewards: 0,
  };
}

// ═════════════════════════════════════════════════════════════════════════════
// 5) 출력
// ═════════════════════════════════════════════════════════════════════════════

function pad(s: string, w: number): string {
  // 한글은 터미널에서 2칸을 차지한다
  let width = 0;
  for (const ch of s) width += ch.charCodeAt(0) > 0x2e80 ? 2 : 1;
  return s + ' '.repeat(Math.max(0, w - width));
}
function num(n: number): string {
  return formatCredits(n);
}
function hpNum(n: number): string {
  return formatHp(n);
}
function mmss(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${(s < 10 ? '0' : '') + s}`;
}

function printBodyTable(): void {
  console.log('\n━━ 템플릿별 예상 물량 ━━');
  console.log(
    pad('천체', 34) + pad('격자', 6) + pad('복셀', 8) + pad('총 체력', 12) + pad('평균HP', 10) + pad('최대HP', 10) +
      pad('매각가', 12) + pad('계약보상', 12) + '냉각 단계(K)',
  );
  for (const b of CELESTIAL_BODIES) {
    const e = estimateBody(b);
    console.log(
      pad(`T${b.tier} ${b.nameKo}`, 34) + pad(String(b.gridSize), 6) + pad(String(e.voxelCount), 8) + pad(hpNum(e.totalHp), 12) +
        pad(hpNum(e.avgVoxelHp), 10) + pad(hpNum(e.maxVoxelHp), 10) + pad(num(e.totalVoxelCredits), 12) +
        pad(num(b.baseRewardCredits), 12) + (e.freezeStagesK.length ? `${b.initialTempK} → ${e.freezeStagesK.join(' → ')}` : '-'),
    );
  }
}

// The starter has no effect until the first approval payment. Cache the
// deterministic pre-gate prefix across the six runs of the same itinerary.
const prefixes = new Map<string[], { snapshot: SimState; result: ContractResult }[]>();
function runRoute(title: string, route: string[], starter: GateToolId) {
  console.log(`\n━━ 시뮬레이션: ${title} ━━`);
  console.log(
    pad('#', 4) + pad('천체', 34) + pad('시간', 7) + pad('목표', 6) + pad('냉각대기', 9) + pad('평균DPS', 10) + pad('종료DPS', 10) +
    pad('주력', 18) + pad('복셀수입', 11) + pad('계약보상', 11) + pad('소모품', 11) + pad('수입/분', 11) + pad('면허', 5) + '누적',
  );
  const state = newState();
  state.starter = starter;
  const prefix = prefixes.get(route) ?? [];
  prefixes.set(route, prefix);
  const perTier = new Map<number, { sec: number; income: number; n: number; dps: number; hp: number }>();
  let softlock = false;
  let license20Sec = 0;
  for (const [i, id] of routeJobs(route, state)) {
    const baseBody = CELESTIAL_BODY_BY_ID[id];
    if (!baseBody) throw new Error(`경로에 알 수 없는 천체: ${id}`);
    const body = withOverride(baseBody);

    if (body.unlockLicenseLevel > state.license) {
      errors.push(`[${title}] ${id}: 면허 ${state.license}급으로는 수주할 수 없다 (필요 ${body.unlockLicenseLevel}급)`);
    }
    const cached = prefix[i];
    const r = cached ? cached.result : runContract(state, body);
    if (cached) Object.assign(state, cloneState(cached.snapshot), { starter });
    else if (state.license < 10) prefix.push({ snapshot: cloneState(state), result: r });
    if (!license20Sec && state.license === 20) license20Sec = state.timeSec - BETWEEN_CONTRACT_SEC;
    if (BREAKDOWN) console.log('      XP ' + state.xp + ' · 훈장 ' + state.claimed.length + ' · 규정 ' + state.policies.length);
    if (!r.completed) softlock = true;
    if (r.bruteForced) errors.push(`[${title}] ${id}: 미동결 강행`);
    const income = r.voxelIncome + r.reward - r.consumables;
    console.log(
      pad(String(i + 1), 4) + pad(`T${body.tier} ${body.nameKo}`, 34) + pad(mmss(r.seconds), 7) + pad(mmss(body.targetClearSec), 6) +
        pad(`${Math.round(r.coolWaitSec)}s`, 9) + pad(hpNum(r.avgDps), 10) + pad(hpNum(r.endDps), 10) + pad(r.manualTool, 18) +
        pad(num(r.voxelIncome), 11) + pad(num(r.reward) + (r.speedBonus ? '*' : ''), 11) + pad(num(r.consumables), 11) +
        pad(num((income / r.seconds) * 60), 11) + pad(String(r.licenseAfter), 5) + mmss(state.timeSec) +
        (r.bruteForced ? '  (!) 미동결 강행' : '') +
        (CALIBRATE ? `  [hpScale ${body.hpScale}]` : ''),
    );
    if (BREAKDOWN) console.log('      └ ' + r.breakdown);
    const agg = perTier.get(body.tier) ?? { sec: 0, income: 0, n: 0, dps: 0, hp: 0 };
    agg.sec += r.seconds + BETWEEN_CONTRACT_SEC;
    agg.income += income;
    agg.n += 1;
    agg.dps += r.avgDps;
    agg.hp += r.est.totalHp;
    perTier.set(body.tier, agg);
  }

  console.log('\n  등급별 요약');
  console.log('  ' + pad('등급', 25) + pad('계약', 6) + pad('소요', 9) + pad('평균 천체HP', 13) + pad('평균 DPS', 11) + pad('순수입', 12) + '크레딧/분');
  for (const t of COSMIC_TIERS) {
    const a = perTier.get(t.tier);
    if (!a) continue;
    console.log(
      '  ' + pad(`T${t.tier} ${t.nameKo}`, 25) + pad(String(a.n), 6) + pad(mmss(a.sec), 9) + pad(hpNum(a.hp / a.n), 13) +
        pad(hpNum(a.dps / a.n), 11) + pad(num(a.income), 12) + num((a.income / a.sec) * 60),
    );
  }
  const bought = Object.entries(state.levels).filter(([, v]) => v > 0);
  console.log(
    `\n  면허 20 도달 ${mmss(license20Sec)} · 총 플레이 시간 ${mmss(state.timeSec)} · 최종 면허 ${state.license}급 · 잔액 ${num(state.credits)}` +
      ` · 업그레이드 지출 ${num(state.spentUpgrades)} (그중 자원 교환 ${num(state.spentExchange)}) · 소모품 지출 ${num(state.spentConsumables)}` +
      ` · 복셀 수입 ${num(state.earnedVoxels)} · 계약 보상 ${num(state.earnedRewards)}`,
  );
  console.log('  자원 재고(끝): ' + MATERIAL_CATEGORIES.map((k) => `${k} ${Math.round(state.resources[k])}`).join(' · '));
  console.log('  교환소에서 산 자원: ' + MATERIAL_CATEGORIES.map((k) => `${k} ${Math.round(state.exchangeUnits[k])}`).join(' · '));
  console.log(
    '  최종 업그레이드: ' +
      bought
        .sort((a, b) => a[0].localeCompare(b[0]))
        .map(([k, v]) => `${k}=${v}/${UPGRADE_BY_ID[k]?.maxLevel ?? '?'}`)
        .join(', '),
  );
  if (state.license < LICENSE_LEVELS.length) errors.push(`[${title}] 경로를 다 돌고도 최고 면허에 도달하지 못했다 (${state.license}급)`);
  if (softlock) errors.push(`[${title}] 동결 또는 완료 조건을 충족하지 못한 계약이 있다`);
  check(perTier.size === COSMIC_TIERS.length, `[${title}] 누락된 우주 등급`);
  const gate = (state.approved - state.gateStart) / 60, entry = state.approved / 60;
  const prev = perTier.get(5)!, curr = perTier.get(6)!;
  if (!prev || !curr) throw Error(title + ' gate failed ' + state.stage);
  const hp = (curr.hp / curr.n) / (prev.hp / prev.n);
  const income = (curr.income / curr.n) / (prev.income / prev.n);
  const t3 = perTier.get(3)!;
  console.log('ROUTE', title, 'gate', gate.toFixed(2), 'entry',entry.toFixed(2), 'Lv20', (license20Sec/60).toFixed(2),
    'HP', hp.toFixed(1), 'income', income.toFixed(1), 'T3', t3.n, mmss(t3.sec));
  if (SKILL === 1) {
    check(t3.n <= 12, title + ' T3 contracts');
    check(t3.sec <= 22 * 60, title + ' T3 time');
    check(gate >= 9 && gate <= 13, title + ' gate time');
    check(entry >= 60 && entry <= 78, title + ' T6 entry');
    check(hp >= 400 && hp <= 1000 && income >= 200 && income <= 400, title + ' T5 → T6 scale');
    check(license20Sec / 60 >= 145 && license20Sec / 60 <= 175, title + ' Lv20 time');
  }
  return license20Sec;
}

// ═════════════════════════════════════════════════════════════════════════════

validate();
validateExpansionGeometry();
printBodyTable();

const ROUTE_STANDARD = [
  'asteroid_c', 'asteroid_s', 'asteroid_m', 'pyrite_asteroid', 'comet_nucleus',
  'desert_planet', 'lava_planet', 'ocean_world', 'methane_moon', 'crystal_planet',
  'ice_giant', 'hot_jupiter', 'gas_giant', 'ringed_megagiant', 'superfluid_giant',
  'red_dwarf', 'red_dwarf', 'yellow_star', 'white_dwarf', 'blue_supergiant',
  'star_system', 'pulsar_system', 'binary_system', 'dyson_swarm_system', 'trinary_system',
  'spiral_galaxy', 'ring_galaxy', 'elliptical_galaxy', 'quasar_galaxy', 'spiral_galaxy',
  'local_group', 'virgo_cluster', 'bullet_cluster', 'local_group', 'virgo_cluster',
  'laniakea_filament', 'great_attractor', 'bootes_void_shell', 'laniakea_filament', 'great_attractor',
  'wormhole_throat', 'false_vacuum_bubble', 'cosmic_string_knot', 'wormhole_throat', 'false_vacuum_bubble',
  'baby_universe', 'brane_collision', 'bureaucratic_archive_universe', 'brane_collision', 'bureaucratic_archive_universe',
];
const ROUTE_ALT = [
  'asteroid_s', 'asteroid_c', 'pyrite_asteroid', 'asteroid_m', 'comet_nucleus',
  'sulfur_moon', 'desert_planet', 'crystal_planet', 'lava_planet', 'ocean_world',
  'hot_jupiter', 'ice_giant', 'ringed_megagiant', 'gas_giant', 'superfluid_giant',
  'red_dwarf', 'red_dwarf', 'white_dwarf', 'yellow_star', 'neutron_star',
  'pulsar_system', 'star_system', 'dyson_swarm_system', 'binary_system', 'pulsar_system',
  'ring_galaxy', 'spiral_galaxy', 'quasar_galaxy', 'elliptical_galaxy', 'spiral_galaxy',
  'virgo_cluster', 'local_group', 'local_group', 'bullet_cluster', 'virgo_cluster',
  'great_attractor', 'laniakea_filament', 'laniakea_filament', 'bootes_void_shell', 'great_attractor',
  'false_vacuum_bubble', 'wormhole_throat', 'wormhole_throat', 'cosmic_string_knot', 'false_vacuum_bubble',
  'brane_collision', 'baby_universe', 'brane_collision', 'baby_universe', 'bureaucratic_archive_universe',
];

if (CALIBRATE) {
  // 표준 경로를 먼저 보정하고 나머지 천체는 대체 경로의 구매 상태로 보정한다.
  calibrateRoute(ROUTE_STANDARD);
  calibrateRoute(ROUTE_ALT);
  console.log('\n━━ 보정된 hpScale (이 값을 celestialBodies.ts 에 옮겨 적는다) ━━');
  console.log('@@JSON@@' + JSON.stringify(Object.fromEntries([...hpOverride].map(([id, h]) => [id, { hpScale: h }]))));
}

const covered = new Set([...ROUTE_STANDARD, ...ROUTE_ALT]);
for (const body of CELESTIAL_BODIES) {
  if (!covered.has(body.id)) errors.push('검증 경로에서 누락된 천체 ' + body.id);
}
const times = GATE_TOOLS.map(id => runRoute(id, ROUTE_STANDARD, id));
runRoute('대체 경로', ROUTE_ALT, 'stellar_excavator');
const mean = times.reduce((a,b) => a+b) / times.length;
check(times.every(t => Math.abs(t / mean - 1) <= .2), '첫 기종별 소요 시간 편차 초과');

console.log('\n━━ 검사 결과 ━━');
for (const w of warn) console.log(`  경고: ${w}`);
if (errors.length === 0) {
  console.log(`  무결성 검사 통과 (등급 ${COSMIC_TIERS.length} · 재질 ${MATERIALS.length} · 천체 ${CELESTIAL_BODIES.length} · 장비 ${TOOLS.length} · 면허 ${LICENSE_LEVELS.length} · 업그레이드 ${ALL_UPGRADES.length} · 이벤트 ${BUREAUCRATIC_EVENTS.length})`);
} else {
  for (const e of errors) console.log(`  오류: ${e}`);
  if (proc) proc.exitCode = 1;
}
