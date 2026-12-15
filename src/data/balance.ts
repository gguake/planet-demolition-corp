/**
 * balance.ts — 전역 밸런스 상수, 온도 모델, 보상 공식, 물량 추정기
 *
 * 이 파일의 함수는 전부 순수 함수다 (three.js·DOM 의존 없음).
 * 게임 코드와 검증 스크립트(scripts/verify-balance.ts)가 같은 함수를 쓴다.
 */

import { MATERIAL_BY_ID, MATERIAL_CATEGORIES } from './materials.ts';
import type { MaterialCategory, MaterialDef, MaterialId, MaterialState } from './materials.ts';
import { CELESTIAL_BODIES, COSMIC_TIERS, getBodyHpScale } from './celestialBodies.ts';
import type {
  CelestialBodyTemplate,
  CosmicTier,
  ExpansionStructure,
  LayerDef,
  MaterialWeight,
  SubBodyDef,
} from './celestialBodies.ts';

// ─────────────────────────────────────────────────────────────────────────────
// 전역 상수
// ─────────────────────────────────────────────────────────────────────────────

/** 새 게임 시작 자금 (폭탄 서너 개 값) */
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

function addSubBody(acc: Map<MaterialId, number>, sub: SubBodyDef, weight: number): void {
  const v = SPHERE(sub.radiusVoxels) * weight;
  addLayers(acc, sub.layers, v);
  if (sub.atmosphere) {
    addMix(
      acc,
      [{ material: sub.atmosphere.material, weight: 1 }],
      shellVoxels(sub.radiusVoxels, sub.atmosphere.thicknessVoxels) * sub.atmosphere.coverage * weight,
    );
  }
  if (sub.rings) {
    const R = sub.radiusVoxels;
    const area = Math.PI * (Math.pow(sub.rings.outerRadiusFrac * R, 2) - Math.pow(sub.rings.innerRadiusFrac * R, 2));
    addMix(acc, sub.rings.materials, area * sub.rings.thicknessVoxels * sub.rings.density * weight);
  }
  if (sub.cities) {
    const c = sub.cities;
    const clusters = (c.clusters[0] + c.clusters[1]) / 2;
    const towers = (c.towersPerCluster[0] + c.towersPerCluster[1]) / 2;
    acc.set(c.blockMaterial, (acc.get(c.blockMaterial) ?? 0) + clusters * towers * ((1 + c.maxHeightVoxels) / 2) * weight);
    acc.set(c.coreMaterial, (acc.get(c.coreMaterial) ?? 0) + clusters * c.coresPerCluster * weight);
  }
}

/** Probability and material weights for one lattice site, before drawing its material. */
export interface VoxelPlacement {
  coverage: number;
  materials: readonly MaterialWeight[];
}

type VoxelSampler = (x: number, y: number, z: number) => VoxelPlacement | undefined;

function layerSampler(layers: readonly LayerDef[]) {
  const regions = layers.map(l => ({ ...l, placement: { coverage: 1, materials: l.materials } }));
  return (radius: number) => regions.find(l => radius >= l.rMin && (radius < l.rMax || l.rMax === 1 && radius <= 1))?.placement;
}

function deposit(material: MaterialId | undefined, coverage: number): VoxelPlacement | undefined {
  return material && coverage > 0 ? { coverage, materials: [{ material, weight: 1 }] } : undefined;
}

/** Coordinates are centered integer voxel centers. Use the returned sampler once per site. */
export function createExpansionSampler(s: ExpansionStructure, gridSize: number): VoxelSampler {
  const c = (gridSize - 1) / 2;
  const core = layerSampler(s.coreLayers);
  if (s.kind === 'cluster') {
    const outer = layerSampler(s.outerLayers);
    const nodes = Array.from({ length: s.nodeCount }, (_, i) => {
      const a = 2 * Math.PI * i / s.nodeCount;
      const spread = s.spreadRadiusVoxels;
      const [small, large] = s.nodeRadiusRange;
      return { x: spread * Math.cos(a), y: 0.25 * spread * Math.sin(2 * a), z: spread * Math.sin(a),
        r: small + (large - small) * i / Math.max(1, s.nodeCount - 1) };
    });
    const halo = deposit(s.haloMaterial, s.haloCoverage);
    const bridge = deposit(s.bridgeMaterial, 1);
    return (x, y, z) => {
      let rim = false;
      for (const n of nodes) {
        const d = Math.hypot(x - n.x, y - n.y, z - n.z);
        if (d <= n.r / 2) return core(2 * d / n.r);
        if (d <= n.r) return outer(2 * d / n.r - 1);
        if (d <= n.r + 1) rim = true;
      }
      for (let i = 0; bridge && i < s.bridgeCount; i++) {
        const a = nodes[i], b = nodes[(i + 1) % nodes.length];
        const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z;
        const u = Math.max(0, Math.min(1, ((x-a.x)*dx + (y-a.y)*dy + (z-a.z)*dz) / (dx*dx + dy*dy + dz*dz)));
        if (Math.hypot(x-a.x-u*dx, y-a.y-u*dy, z-a.z-u*dz) <= 1.35) return bridge;
      }
      return rim ? halo : undefined;
    };
  }
  if (s.kind === 'filament') {
    const sheath = layerSampler(s.sheathLayers);
    const dust = deposit(s.dustMaterial, s.dustCoverage);
    const axes = Array.from({ length: s.strands }, (_, i) => {
      const a = Math.PI * i / s.strands, elevation = 0.38 * Math.cos(2 * a);
      return [Math.cos(a) * Math.cos(elevation), Math.sin(elevation), Math.sin(a) * Math.cos(elevation)];
    });
    return (x, y, z) => {
      const r2 = x*x + y*y + z*z;
      if (r2 <= s.junctionRadiusVoxels ** 2) return core(Math.sqrt(r2) / s.junctionRadiusVoxels);
      let distance = Infinity;
      for (const [dx, dy, dz] of axes) {
        const axial = x*dx + y*dy + z*dz;
        if (Math.abs(axial) <= c - 2) distance = Math.min(distance, Math.sqrt(Math.max(0, r2 - axial*axial)));
      }
      if (distance <= s.strandRadiusVoxels) return sheath(distance / s.strandRadiusVoxels);
      return distance <= s.strandRadiusVoxels + 1 ? dust : undefined;
    };
  }
  const shell = layerSampler(s.shellLayers);
  const R = c * s.outerRadiusFrac, thickness = s.shellThicknessVoxels, coreR = c * s.coreRadiusFrac;
  const throat = deposit(s.throatMaterial, 1);
  const tilt = 55 * Math.PI / 180, azimuth = 24 * Math.PI / 180;
  const axis = [Math.sin(tilt) * Math.sin(azimuth), Math.cos(tilt), Math.sin(tilt) * Math.cos(azimuth)];
  const lattice = deposit('chronon_lattice', 1);
  const paper = deposit('bureaucratic_paperwork', 1);
  return (x, y, z) => {
    const r = Math.hypot(x, y, z), rho = Math.hypot(x, z);
    if (s.style !== 'wormhole' && r <= coreR) return core(r / coreR);
    // Depth from each style's outer surface; a negative value is outside.
    let depth = R - r;
    switch (s.style) {
      case 'archive_cube': {
        const ax = Math.abs(x), ay = Math.abs(y), az = Math.abs(z);
        depth = R - Math.max(ax, ay, az);
        if (depth >= 0 && depth < 1) {
          const edge = Math.floor(R);
          return (ax === edge && az === edge) || (ay % 4 === 0 && ay !== edge) ? lattice : paper;
        }
        break;
      }
      case 'wormhole': {
        const axial = x * axis[0] + y * axis[1] + z * axis[2];
        const radial = Math.sqrt(Math.max(0, r*r - axial*axial));
        // The core forms a collar around the open bore.
        const collar = Math.hypot(radial - 0.52 * R, axial);
        if (collar <= coreR / 2) return core(2 * collar / coreR);
        const portals = s.portalRingCount ?? 0;
        for (let i = 0; i < portals; i++) {
          const h = 0.82 * R * (2 * i / Math.max(1, portals - 1) - 1);
          if (Math.hypot(radial - 0.52 * R, axial - h) <= 1.05) return throat;
        }
        return radial >= 0.52 * R && depth >= 0 && depth <= thickness ? shell(1 - depth / thickness) : undefined;
      }
      case 'brane_pair':
        depth = rho <= R ? thickness - 2 * Math.abs(Math.abs(y) - 0.36 * R) : -1;
        break;
      case 'string_knot': {
        // A (2,3) torus knot passes each azimuth twice, with opposite minor-circle offsets.
        const a = 1.5 * Math.atan2(z, x);
        const dr = 0.22 * R * Math.cos(a), dy = 0.27 * R * Math.sin(a);
        const mid = rho - 0.64 * R;
        const line = Math.min(Math.hypot(mid - dr, y - dy), Math.hypot(mid + dr, y + dy));
        depth = 1.35 * thickness - line;
        break;
      }
    }
    if (depth >= 0 && depth <= thickness) return shell(1 - depth / thickness);
    const rings = s.portalRingCount ?? 0;
    for (let i = 0; throat && i < rings; i++) {
      const height = R * ((i + 1) / (rings + 1) - 0.5);
      if (Math.hypot(rho - 0.44 * R, y - height) <= 0.9) return throat;
    }
    return undefined;
  };
}

/**
 * 템플릿으로부터 기대 물량을 계산한다 (확률 요소는 기댓값으로 반영).
 * 실제 생성 결과와 ±15% 안에서 맞아야 한다. 생성기를 고칠 때 이 함수도 같이 맞출 것.
 */
export function estimateBody(template: CelestialBodyTemplate): BodyEstimate {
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
    addSubBody(acc, s.star, 1);
    for (const p of s.planets) addSubBody(acc, p, p.spawnChance);
    addMix(acc, s.belt.materials, s.belt.targetVoxels);
  } else if (s.kind === 'galaxy') {
    for (const comp of s.components) addMix(acc, comp.materials, comp.targetVoxels);
    acc.set('event_horizon', (acc.get('event_horizon') ?? 0) + SPHERE(s.blackHoleRadiusVoxels));
  } else {
    const sample = createExpansionSampler(s, template.gridSize);
    for (let x = -c; x <= c; x++) {
      for (let y = -c; y <= c; y++) {
        for (let z = -c; z <= c; z++) {
          const cell = sample(x, y, z);
          if (cell) addMix(acc, cell.materials, cell.coverage);
        }
      }
    }
  }

  const byMaterial: Partial<Record<MaterialId, number>> = {};
  const byCategory = Object.fromEntries(MATERIAL_CATEGORIES.map((k) => [k, 0])) as Record<MaterialCategory, number>;
  const stages = new Set<number>();
  let voxelCount = 0;
  let totalHp = 0;
  let minableHp = 0;
  let credits = 0;
  let maxVoxelHp = 0;

  const effectiveHpScale = getBodyHpScale(template);
  for (const [id, rawCount] of acc) {
    const count = Math.max(0, rawCount);
    if (count < 0.5) continue;
    const m = MATERIAL_BY_ID[id];
    const hp = getVoxelMaxHp(m, true, effectiveHpScale);
    byMaterial[id] = Math.round(count);
    byCategory[m.category] += count;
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

  for (const k of MATERIAL_CATEGORIES) byCategory[k] = Math.round(byCategory[k]);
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

/** 우주 규모 배율 표기: 1 → "×1", 1e11 → "×1,000억", 1e24 → "×1자", 1e31 → "×1,000양" */
export function formatCosmicMult(scale: number): string {
  if (!Number.isFinite(scale) || scale <= 1) return '×1';
  if (scale < 1e4) return `×${Math.round(scale).toLocaleString('ko-KR')}`;
  const exp4 = Math.floor(Math.log10(scale) / 4);
  if (exp4 >= 1 && exp4 <= KOREAN_LARGE_UNITS.length) {
    const unit = KOREAN_LARGE_UNITS[exp4 - 1] as string;
    const scaled = scale / Math.pow(10, exp4 * 4);
    const num = Math.abs(scaled - Math.round(scaled)) < 1e-6
      ? Math.round(scaled).toLocaleString('ko-KR')
      : trim1(scaled);
    return `×${num}${unit}`;
  }
  return `×${formatScientific(scale)}`;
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
