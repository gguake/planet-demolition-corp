import { instantiateTemplate, systemPlan } from './instantiate.ts';
/**
 * balance.ts — 전역 밸런스 상수, 온도 모델, 보상 공식, 물량 추정기
 *
 * 이 파일의 함수는 전부 순수 함수다 (three.js·DOM 의존 없음).
 * 게임 코드와 검증 스크립트(scripts/verify-balance.ts)가 같은 함수를 쓴다.
 */

import { MATERIAL_BY_ID, MATERIAL_CATEGORIES } from './materials.ts';
import type { MaterialCategory, MaterialDef, MaterialId, MaterialState } from './materials.ts';
import { mulberry32 } from '../core/rng.ts';
import { buildBlueprint, sampleBlueprint } from './cosmicShapes.ts';
import type { Blueprint, CosmicShapeId } from './cosmicShapes.ts';
import { CELESTIAL_BODIES, COSMIC_TIERS } from './celestialBodies.ts';
import type {
  CelestialBodyTemplate,
  CosmicTier,
  LayerDef,
  MaterialWeight,
} from './celestialBodies.ts';

// ─────────────────────────────────────────────────────────────────────────────
// 전역 상수
// ─────────────────────────────────────────────────────────────────────────────

/**
 * 우주 규모 리밸런스 지수 (α = 2.5).
 * 도구 위력과 천체 내구도가 거듭제곱 규모로 확장됨에 따라,
 * 고정 체력(8~120)을 가진 외계 생물 대상 전투 피해는 이 지수의 역수로 환산해 기존 전투 감각을 유지한다.
 */
export const POWER_SCALE_EXPONENT = 2.5;

/** 복셀 철거 위력을 외계 생물 고정 체력 기준 전투 피해로 환산한다. */
export function toAlienCombatPower(demolitionPower: number): number {
  if (!Number.isFinite(demolitionPower) || demolitionPower <= 0) return 0;
  return Math.pow(demolitionPower, 1 / POWER_SCALE_EXPONENT);
}
/** 시작 자금 — 첫 소행성 철거 전에도 소모품/탐색 여유를 확보하는 초기 크레딧 */
export const START_CREDITS = 60;

/** 처음 복셀 수 대비 이만큼 부수면 계약 완료. 구석에 남은 한 칸을 찾아 헤매지 않게 한다. */
export const COMPLETION_THRESHOLD = 0.97;

/** 은하 계약은 위 조건에 더해 사건의 지평선 복셀을 전부 부숴야 끝난다. */
export const GALAXY_REQUIRES_BLACK_HOLE = true;

/** 얼지 않은 유체에 대한 기본 피해·보상 배율 (장비별 예외는 tools.ts 의 fluid 규칙) */
export const UNFROZEN_DAMAGE_MULT = 0.15;
export const UNFROZEN_YIELD_MULT = 0;

/** 언 복셀은 유효 온도가 어는점 × 이 값을 넘어야 다시 녹는다 (경계에서 깜빡이지 않게 하는 이력 폭) */
export const THAW_HYSTERESIS = 1.12;
/** 액체 → 기체 기화 시 경계 깜빡임 방지 이력 배율 (6%) */
export const BOIL_HYSTERESIS = 1.06;

/** 우주배경복사 온도. 이 아래로 내려가면 HUD 에 경고 문구를 띄운다 (연출) */
export const CMB_TEMP_K = 2.725;

/** 목표 시간 안에 끝내면 계약 보상에 붙는 공기 단축 장려금 */
export const SPEED_BONUS_MULT = 1.2;

/** 계약 사이(정산 화면 → 수주 게시판 → 이동 연출)에 쓰는 시간의 설계 가정(초) */
export const BETWEEN_CONTRACT_SEC = 14;

/** 수주 게시판에 동시에 뜨는 계약 수 */
export const CONTRACT_BOARD_SIZE = 3;

/** 자동 저장 간격(초)과 localStorage 키 */
export const AUTOSAVE_INTERVAL_SEC = 10;
export const LEGACY_SAVE_KEY = 'planet-demolition-corp/save/v1';
export const SAVE_KEY = 'pdc_save_v1';
export const SIM_STEP_SEC = 1 / 30;
export const MAX_FRAME_SEC = 0.1;
export const MAX_FRAME_STEPS = 8;
export const MARKET_INTERVAL_SEC = 75;
export const MARKET_SURGE_SEC = 20;
export const MARKET_SURGE_MULT = 1.5;
export const RESOURCE_RESALE_MULT = 0.5;
export const RESEARCH_STIPEND = 25;
export const ROBOT_STUN_SEC = 3;
export const SURFACE_FALL_SPEED = 8;
export const DYSON_HOVER_HEIGHT = 2;
export const MAX_SPEECH_BUBBLES = 3;
export const MAX_RECEIPT_STAMPS = 3;
export const SLOW_RECEIPT_TIME_MULT = 2;
export const WASTEFUL_FLUID_FRACTION = 0.3;
export const MIN_TEMPERATURE_K = 0.000001;
export const BYPASS_PREVIEW_SEC = 0.8;
export const CRUSHER_IMPLOSION_SEC = 0.4;

/** 관료제 팝업 이벤트: 계약당 최대 횟수, 첫 등장까지의 지연(초), 간격 범위(초) */
export const POPUP_EVENTS_PER_CONTRACT_MAX = 2;
export const POPUP_FIRST_DELAY_SEC = 25;
export const POPUP_INTERVAL_SEC: readonly [number, number] = [40, 70];

// ─────────────────────────────────────────────────────────────────────────────
// 복셀 체력·보상
// ─────────────────────────────────────────────────────────────────────────────

/** 복셀 최대 체력 */
export function getVoxelMaxHp(
  material: MaterialDef,
  frozenOrPhase: boolean | MaterialState,
  hpScale: number,
): number {
  const isFrozenSolid = typeof frozenOrPhase === 'boolean' ? frozenOrPhase : frozenOrPhase === 'solid';
  const d = material.state !== 'solid' && isFrozenSolid && material.frozenDurability !== null
    ? material.frozenDurability
    : material.durability;
  return d * hpScale;
}

/**
 * 복셀 1칸을 부쉈을 때의 크레딧.
 * @param yieldMult 장비·상태에 따른 보상 배율 (얼지 않은 유체 0, 우회도로 0.7 등)
 * @param voxelCreditMult getGlobalStat('voxelCreditMult')
 */
export function getVoxelCredits(
  material: MaterialDef,
  valueScale: number,
  voxelCreditMult: number,
  yieldMult = 1,
): number {
  return material.basePrice * valueScale * voxelCreditMult * yieldMult;
}

/**
 * 복셀 1칸을 부쉈을 때의 자원 개수 (재질 분류 단위).
 * 소수로 누적하고 UI 에서 내림해 보여 준다.
 */
export function getVoxelResourceUnits(resourceYieldMult: number, yieldMult = 1): number {
  return resourceYieldMult * yieldMult;
}

/** 계약 완료 보상 */
export function getContractReward(
  template: CelestialBodyTemplate,
  contractRewardMult: number,
  elapsedSec: number,
): { credits: number; speedBonus: boolean } {
  const speedBonus = elapsedSec <= template.targetClearSec;
  const credits = Math.round(template.baseRewardCredits * contractRewardMult * (speedBonus ? SPEED_BONUS_MULT : 1));
  return { credits, speedBonus };
}

/** 면허로 열린 최고 등급의 현장 물가 지수 (자원 교환소 가격에 쓴다) */
export function getPriceIndexForLicense(licenseLevel: number): number {
  let tier: CosmicTier = 1;
  for (const t of COSMIC_TIERS) if (t.unlockLicenseLevel <= licenseLevel) tier = t.tier;
  return getTierPriceIndex(tier);
}

export function getTierPriceIndex(tier: CosmicTier): number {
  let min = Infinity;
  for (const b of CELESTIAL_BODIES) if (b.tier === tier) min = Math.min(min, b.siteCostMult);
  return Number.isFinite(min) ? min : 1;
}

// ─────────────────────────────────────────────────────────────────────────────
// 온도 모델
// ─────────────────────────────────────────────────────────────────────────────

export interface CoolingSource {
  /** 냉각량 K/s */
  coolingKps: number;
  /** 전역 온도가 이 값 이하면 이 냉각원은 작동하지 않는다 */
  floorTempK: number;
}

/**
 * 전역 온도를 dt 초만큼 전진시킨다.
 *   dT/dt = -Σ(작동 중인 냉각원) + reheatRate × (ambientTempK - T)
 * 결과는 MIN_TEMPERATURE_K 아래로 내려가지 않는다.
 */
export function stepTemperature(
  currentK: number,
  ambientK: number,
  reheatRate: number,
  sources: readonly CoolingSource[],
  dt: number,
): number {
  // Integrate to each thermostat crossing in order. A unit at its floor may offset
  // ambient heat, but cannot contribute cooling below that floor.
  let temp = currentK, remaining = dt;
  for (let i = 0; i <= sources.length && remaining > 0; i++) {
    let cooling = 0, holding = 0;
    let lower = MIN_TEMPERATURE_K, upper = Infinity;
    for (const s of sources) {
      if (s.coolingKps <= 0) continue;
      if (temp === s.floorTempK) holding += s.coolingKps;
      if (temp > s.floorTempK) {
        cooling += s.coolingKps;
        lower = Math.max(lower, s.floorTempK);
      } else if (temp < s.floorTempK) {
        upper = Math.min(upper, s.floorTempK);
      }
    }
    const rate = reheatRate * (ambientK - temp) - cooling;
    if (rate >= 0 && holding >= rate) break;
    const slope = rate - (rate > 0 ? holding : 0);
    const delta = reheatRate > 0 ? -Math.expm1(-remaining * reheatRate) / reheatRate : remaining;
    const next = temp + slope * delta;
    const boundary = slope > 0 ? upper : lower;
    if ((slope > 0 && next <= boundary) || (slope < 0 && next >= boundary) || temp === boundary) {
      temp = next;
      break;
    }
    const linearTime = (boundary - temp) / slope;
    remaining -= reheatRate > 0 ? -Math.log1p(-reheatRate * linearTime) / reheatRate : linearTime;
    temp = boundary;
  }
  return Math.max(MIN_TEMPERATURE_K, temp);
}

/** 하한이 없는 단일 계수의 온도. 장비별 냉각 하한은 getLocalAuraTemp에서 적용한다. */
export function getEffectiveTemp(globalTempK: number, auraFactor = 1): number {
  return globalTempK * auraFactor;
}

/**
 * 복셀의 동적 상(phase)을 판정한다.
 * - `prevPhase === null`: 초기 생성 또는 급속 동결 해제 시의 열평형 판정 (히스테리시스 미적용).
 * - 냉각 방향은 정확히 `boilingPointK` / `freezingPointK` 에서 전환되어 HUD 눈금과 일치한다.
 * - 가열 방향은 `fp * THAW_HYSTERESIS` / `bp * BOIL_HYSTERESIS` 를 초과해야 전환된다.
 */
export function resolvePhase(
  material: MaterialDef,
  prevPhase: MaterialState | null,
  effectiveTempK: number,
  flashFrozen: boolean,
): MaterialState {
  if (material.state === 'solid' || material.freezingPointK === null) return 'solid';
  if (flashFrozen && !material.requiresFreeze) return 'solid';

  const fp = material.freezingPointK;
  const bp = material.boilingPointK ?? null;

  // 2상 재질 (승화 기체, 초임계 액체, 플라스마, requiresFreeze 이종 물질)
  if (bp === null) {
    const frozen =
      prevPhase === 'solid' ? effectiveTempK <= fp * THAW_HYSTERESIS : effectiveTempK <= fp;
    return frozen ? 'solid' : material.state;
  }

  // 3상 재질 (불변식: fp * THAW_HYSTERESIS < bp)
  if (prevPhase === null) {
    if (effectiveTempK <= fp) return 'solid';
    if (effectiveTempK <= bp) return 'liquid';
    return 'gas';
  }

  if (prevPhase === 'solid') {
    if (effectiveTempK <= fp * THAW_HYSTERESIS) return 'solid';
    if (effectiveTempK <= bp * BOIL_HYSTERESIS) return 'liquid';
    return 'gas';
  }

  if (prevPhase === 'liquid') {
    if (effectiveTempK <= fp) return 'solid';
    if (effectiveTempK > bp * BOIL_HYSTERESIS) return 'gas';
    return 'liquid';
  }

  // prevPhase === 'gas'
  if (effectiveTempK <= fp) return 'solid';
  if (effectiveTempK <= bp) return 'liquid';
  return 'gas';
}

/**
 * 일정한 냉각량으로 startK 에서 targetK 까지 식히는 데 걸리는 시간(초).
 * 도달할 수 없으면 Infinity.
 */
export function estimateCoolTimeSec(
  startK: number,
  targetK: number,
  ambientK: number,
  reheatRate: number,
  coolingKps: number,
): number {
  if (startK <= targetK) return 0;
  if (coolingKps <= 0) return Infinity;
  if (reheatRate <= 0) return (startK - targetK) / coolingKps;
  const eq = ambientK - coolingKps / reheatRate;
  if (eq >= targetK) return Infinity;
  return Math.log((startK - eq) / (targetK - eq)) / reheatRate;
}

/** 목표 온도를 "유지"하는 데 필요한 최소 냉각량 (K/s) */
export function getHoldCoolingKps(targetK: number, ambientK: number, reheatRate: number): number {
  return Math.max(0, reheatRate * (ambientK - targetK));
}

// ─────────────────────────────────────────────────────────────────────────────
// 물량 추정기 (템플릿 → 예상 복셀 수·체력·매각가)
// ─────────────────────────────────────────────────────────────────────────────

export interface BodyEstimate {
  voxelCount: number;
  /** 전부 얼렸을 때의 총 체력 (hpScale 적용) */
  totalHp: number;
  /** 얼리기 전(초기 온도 기준) 채굴 가능한 복셀의 체력 합 */
  initiallyMinableHp: number;
  /** 전부 회수했을 때의 총 매각가 (valueScale 적용, 업그레이드 배율 제외) */
  totalVoxelCredits: number;
  /** 복셀 평균 체력 */
  avgVoxelHp: number;
  /** 가장 단단한 복셀의 체력 */
  maxVoxelHp: number;
  /** 재질별 예상 복셀 수 */
  byMaterial: Partial<Record<MaterialId, number>>;
  /** 재질 분류별 예상 자원 개수 */
  byCategory: Record<MaterialCategory, number>;
  /** 이 현장에 있는 유체들의 어는점 (높은 순). 냉각 단계 표시용 */
  freezeStagesK: number[];
  /** 전부 얼리려면 내려가야 하는 온도 (가장 낮은 어는점). 유체가 없으면 null */
  lowestFreezePointK: number | null;
}

const SPHERE = (r: number): number => (4 / 3) * Math.PI * r * r * r;

function addMix(acc: Map<MaterialId, number>, mix: readonly MaterialWeight[], voxels: number): void {
  let total = 0;
  for (const m of mix) total += m.weight;
  if (total <= 0) return;
  for (const m of mix) acc.set(m.material, (acc.get(m.material) ?? 0) + (voxels * m.weight) / total);
}

function addLayers(acc: Map<MaterialId, number>, layers: readonly LayerDef[], bodyVoxels: number): void {
  for (const l of layers) {
    const share = Math.pow(l.rMax, 3) - Math.pow(l.rMin, 3);
    addMix(acc, l.materials, bodyVoxels * share);
  }
}

/** 표면 껍질 1칸 두께의 대략적인 복셀 수 */
function shellVoxels(r: number, thickness: number): number {
  return SPHERE(r + thickness) - SPHERE(r);
}

const meanCache = new WeakMap<CelestialBodyTemplate, BodyEstimate>();
function meanSystem(template: CelestialBodyTemplate): BodyEstimate {
  const cached = meanCache.get(template);
  if (cached) return cached;
  const all = Array.from({ length: 24 }, (_,i) => estimateBody(template, i * 7919 + 1));
  const mean = (fn: (e: BodyEstimate) => number) => all.reduce((sum,e) => sum + fn(e),0)/all.length;
  const stages = [...new Set(all.flatMap(e => e.freezeStagesK))].sort((a,b) => b-a);
  const byMaterial: BodyEstimate['byMaterial'] = {};
  for (const m of Object.values(MATERIAL_BY_ID)) {
    const n = mean(e => e.byMaterial[m.id] ?? 0);
    if (n) byMaterial[m.id] = n;
  }
  const byCategory = { ...all[0].byCategory };
  for (const k of MATERIAL_CATEGORIES) byCategory[k] = mean(e => e.byCategory[k]);
  const estimate = {
    voxelCount: Math.round(mean(e => e.voxelCount)), totalHp: mean(e => e.totalHp),
    initiallyMinableHp: mean(e => e.initiallyMinableHp), totalVoxelCredits: mean(e => e.totalVoxelCredits),
    avgVoxelHp: mean(e => e.totalHp)/mean(e => e.voxelCount), maxVoxelHp: Math.max(...all.map(e => e.maxVoxelHp)),
    byMaterial, byCategory, freezeStagesK: stages, lowestFreezePointK: stages.at(-1) ?? null,
  };
  meanCache.set(template,estimate);
  return estimate;
}

function addBlueprint(acc: Map<MaterialId, number>, b: Blueprint) {
  const totals = b.mixes.map(() => 0);
  for (let i = 0; i < b.cells.length; i++) totals[b.mix[i]] += b.coverage[i];
  b.mixes.forEach((m, i) => addMix(acc, m, totals[i]));
}
const references = new Map<string, Blueprint>();
export function referenceBlueprint(shape: CosmicShapeId, size: number): Blueprint {
  const key = shape + size;
  let b = references.get(key);
  if (!b) references.set(key, b = buildBlueprint(shape, size, 0));
  return b;
}
/**
 * 템플릿으로부터 기대 물량을 계산한다 (확률 요소는 기댓값으로 반영).
 * 시드별 실제 생성 결과와 복셀 수 및 총 내구도 오차가 각각 5% 미만이어야 한다. 생성기를 고칠 때 이 함수도 같이 맞출 것.
 */
export function estimateBody(template: CelestialBodyTemplate, seed?: number): BodyEstimate {
  if (template.structure.kind === 'star_system' && !template.structure.resolved) {
    if (seed === undefined) return meanSystem(template);
    template = instantiateTemplate(template,seed);
  }
  const acc = new Map<MaterialId, number>();
  const c = (template.gridSize - 1) / 2;
  const s = template.structure;

  if (s.kind === 'single') {
    const R = s.radiusFrac * c;
    const bodyVoxels = SPHERE(R) * s.fillFactor;
    addLayers(acc, s.layers, bodyVoxels);
    if (s.veins) {
      for (const v of s.veins) {
        const n = ((v.count[0] + v.count[1]) / 2) * ((v.length[0] + v.length[1]) / 2);
        addLayers(acc, s.layers, -n);
        acc.set(v.material, (acc.get(v.material) ?? 0) + n);
      }
    }
    if (s.ocean) {
      // 바다는 표면층 복셀을 대체한다: 표면 껍질에서 coverage 만큼을 바다 재질로 바꾼다.
      const oceanVoxels = (SPHERE(R) - SPHERE(R - s.ocean.depthVoxels)) * s.ocean.coverage;
      const surface = s.layers.find((l) => l.rMax >= 1);
      if (surface) addMix(acc, surface.materials, -oceanVoxels);
      acc.set(s.ocean.material, (acc.get(s.ocean.material) ?? 0) + oceanVoxels);
    }
    if (s.polarCaps) {
      const capFrac = 1 - Math.sin((s.polarCaps.minLatitudeDeg * Math.PI) / 180);
      addMix(acc, s.polarCaps.materials, shellVoxels(R, s.polarCaps.thicknessVoxels) * capFrac);
    }
    if (s.atmosphere) {
      addMix(
        acc,
        [{ material: s.atmosphere.material, weight: 1 }],
        shellVoxels(R, s.atmosphere.thicknessVoxels) * s.atmosphere.coverage,
      );
    }
    if (s.rings) {
      const area = Math.PI * (Math.pow(s.rings.outerRadiusFrac * R, 2) - Math.pow(s.rings.innerRadiusFrac * R, 2));
      addMix(acc, s.rings.materials, area * s.rings.thicknessVoxels * s.rings.density * template.hasRingsChance);
    }
    if (s.cities) {
      const ct = s.cities;
      const clusters = (ct.clusters[0] + ct.clusters[1]) / 2;
      const towers = (ct.towersPerCluster[0] + ct.towersPerCluster[1]) / 2;
      const p = template.hasCitiesChance;
      acc.set(ct.blockMaterial, (acc.get(ct.blockMaterial) ?? 0) + clusters * towers * ((1 + ct.maxHeightVoxels) / 2) * p);
      acc.set(ct.coreMaterial, (acc.get(ct.coreMaterial) ?? 0) + clusters * ct.coresPerCluster * p);
    }
  } else if (s.kind === 'star_system') {
    for (const [id,n] of systemPlan(s).counts) acc.set(id,n);
  } else if (seed === undefined) {
    addBlueprint(acc, referenceBlueprint(s.shape, template.gridSize));
  } else {
    sampleBlueprint(buildBlueprint(s.shape, template.gridSize, seed), mulberry32(seed), (_, id) => {
      acc.set(id, (acc.get(id) ?? 0) + 1);
    });
  }

  const byMaterial: Partial<Record<MaterialId, number>> = {};
  const byCategory = Object.fromEntries(MATERIAL_CATEGORIES.map((k) => [k, 0])) as Record<MaterialCategory, number>;
  const stages = new Set<number>();
  let voxelCount = 0;
  let totalHp = 0;
  let minableHp = 0;
  let credits = 0;
  let maxVoxelHp = 0;

  for (const [id, rawCount] of acc) {
    const count = Math.max(0, rawCount);
    if (count < 0.5) continue;
    const m = MATERIAL_BY_ID[id];
    const hp = getVoxelMaxHp(m, true, template.hpScale);
    byMaterial[id] = Math.round(count);
    if (!m.noYield) byCategory[m.category] += count * template.resourceScale;
    voxelCount += count;
    totalHp += count * hp;
    credits += count * m.basePrice * template.valueScale;
    maxVoxelHp = Math.max(maxVoxelHp, hp);
    if (m.freezingPointK !== null) {
      if (m.freezingPointK < template.initialTempK) stages.add(m.freezingPointK);
      else minableHp += count * hp;
    } else {
      minableHp += count * hp;
    }
  }

  const freezeStagesK = [...stages].sort((a, b) => b - a);

  return {
    voxelCount: Math.round(voxelCount),
    totalHp: Math.round(totalHp),
    initiallyMinableHp: Math.round(minableHp),
    totalVoxelCredits: Math.round(credits),
    avgVoxelHp: voxelCount > 0 ? totalHp / voxelCount : 0,
    maxVoxelHp,
    byMaterial,
    byCategory,
    freezeStagesK,
    lowestFreezePointK: freezeStagesK.length > 0 ? (freezeStagesK[freezeStagesK.length - 1] as number) : null,
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// 숫자 표기 (한국식 만·억·조 단위)
// ─────────────────────────────────────────────────────────────────────────────

/** 12345678 → "1,234만", 1234 → "1,234", 3.2e12 → "3.2조" */
export function formatCredits(n: number): string {
  const v = Math.floor(Math.abs(n));
  const sign = n < 0 ? '-' : '';
  if (v < 100000) return sign + v.toLocaleString('ko-KR');
  if (v < 1e8) return `${sign}${trim1(v / 1e4)}만`;
  if (v < 1e12) return `${sign}${trim1(v / 1e8)}억`;
  if (v < 1e16) return `${sign}${trim1(v / 1e12)}조`;
  return `${sign}${trim1(v / 1e16)}경`;
}

const KOREAN_LARGE_UNITS = [
  '만', '억', '조', '경', '해', '자', '양', '구', '간', '정', '재', '극',
] as const;

const SUPERSCRIPT_DIGITS = '⁰¹²³⁴⁵⁶⁷⁸⁹';

/** 과학적 표기법: 4.68e34 → "4.68 ×10³⁴" */
export function formatScientific(value: number, digits = 2): string {
  if (!Number.isFinite(value) || value === 0) return '0';
  const [mantissa, exponent] = value.toExponential(digits).split('e');
  const power = String(Number(exponent)).replace(/[-0-9]/g, (ch) =>
    ch === '-' ? '⁻' : SUPERSCRIPT_DIGITS[Number(ch)] ?? ch,
  );
  return `${mantissa} ×10${power}`;
}

/** 체력·위력 표기: 살아 있는 블럭이 0으로 표시되지 않도록 10 미만은 소수 1자리 올림. 만~극(10⁴⁸) 지원 후 과학 표기 전환 */
export function formatHp(n: number): string {
  if (!Number.isFinite(n) || n <= 0) return '0';
  if (n < 10) return (Math.ceil(n * 10) / 10).toLocaleString('ko-KR', { maximumFractionDigits: 1 });
  if (n < 100000) return Math.ceil(n).toLocaleString('ko-KR');
  const exp4 = Math.floor(Math.log10(n) / 4);
  if (exp4 >= 1 && exp4 <= KOREAN_LARGE_UNITS.length) {
    const unit = KOREAN_LARGE_UNITS[exp4 - 1] as string;
    const scaled = n / Math.pow(10, exp4 * 4);
    if (scaled >= 9999.95 && exp4 < KOREAN_LARGE_UNITS.length) {
      return `1${KOREAN_LARGE_UNITS[exp4] as string}`;
    }
    return `${trim1(scaled)}${unit}`;
  }
  return formatScientific(n);
}

function trim1(x: number): string {
  if (x >= 100) return Math.floor(x).toLocaleString('ko-KR');
  return (Math.floor(x * 10) / 10).toLocaleString('ko-KR', { maximumFractionDigits: 1 });
}

/** 온도 표기: 100 K 이상은 정수, 그 아래는 소수 1~3자리 */
export function formatTemp(k: number): string {
  if (k >= 100) return `${Math.round(k).toLocaleString('ko-KR')} K`;
  if (k >= 10) return `${k.toFixed(1)} K`;
  if (k >= 1) return `${k.toFixed(2)} K`;
  const milli = k >= 0.001;
  return `${Number((k * (milli ? 1000 : 1e6)).toPrecision(3))} ${milli ? 'mK' : 'µK'}`;
}

// ─────────────────────────────────────────────────────────────────────────────
// 등급별 검증 결과와 생성 규약은 docs/EXPANSION_SPEC.md 참고.

export const LIQUID_REGEN_BASE_PCT_PER_SEC = 0.20;
/** 유효 온도가 어는점의 3배 이상일 때 추가되는 최대 열적 회복 가산 배율 */
export const LIQUID_REGEN_SUPERHEAT_BONUS = 0.75;

export function getLiquidRegenPerSec(
  maxHp: number,
  effectiveTempK: number,
  freezingPointK: number,
): number {
  if (maxHp <= 0 || freezingPointK <= 0) return 0;
  const superheat = Math.max(0, Math.min(1, (effectiveTempK / freezingPointK - 1) / 2));
  return maxHp * LIQUID_REGEN_BASE_PCT_PER_SEC * (1 + LIQUID_REGEN_SUPERHEAT_BONUS * superheat);
}

export const GAS_OVERHEAD_DECAY_PER_LAYER = 0.80;
/** 상공 미동결 기체 패널티 하한 배율 (깊은 층이 무적이 되지 않도록 25% 보장) */
export const GAS_OVERHEAD_MIN_MULT = 0.25;

export function getGasOverheadDamageMult(unfrozenGasAbove: number): number {
  if (unfrozenGasAbove <= 0) return 1;
  return Math.max(GAS_OVERHEAD_MIN_MULT, Math.pow(GAS_OVERHEAD_DECAY_PER_LAYER, unfrozenGasAbove));
}

export function getLocalAuraTemp(globalTempK: number, factor: number, floorTempK: number): number {
  return Math.min(globalTempK, Math.max(floorTempK, globalTempK * factor));
}
