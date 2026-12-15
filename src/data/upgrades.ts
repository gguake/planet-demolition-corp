/**
 * upgrades.ts — 업그레이드 가격표, 전역 업그레이드, 면허 승급 특전
 *
 * 구성
 * 1) UPGRADE_COSTS      : tools.ts 에 정의된 장비 업그레이드의 가격 곡선
 * 2) GLOBAL_UPGRADES    : 화물 자석 · 광석 순도 · 격리 수용소 · 시장 협상술
 * 3) LICENSE_LEVELS     : 철거 면허 1~20급의 필요 경험치와 승급 특전
 * 4) 계산 함수          : 레벨 → 수치, 레벨 → 가격. 게임 코드는 반드시 이 함수들을 거친다.
 *
 * 가격 공식 (현재 레벨 n 에서 n+1 로 올릴 때)
 *   크레딧 = round2( baseCredits × creditGrowth ^ n )
 *   자원   = n < fromLevel ? 0 : ceil( base × growth ^ (n - fromLevel) )
 *
 * 자원은 재질이 아니라 재질 분류(MaterialCategory) 단위로 쌓이고 청구된다.
 * 부족한 자원은 자원 교환소에서 크레딧으로 살 수 있으므로(getResourceExchangePrice)
 * 어떤 업그레이드도 "구할 방법이 없는 자원" 때문에 막히지 않는다.
 *
 * ── 밸런스 검증 ───────────────────────────────────────────────────────────
 * `node scripts/verify-balance.ts` 가 이 파일과 celestialBodies.ts 를 읽어
 * 등급별 물량(HP)·수입·예상 DPS·철거 시간·누적 플레이 시간을 표로 출력한다.
 * 최근 실행 결과와 확장 규약은 docs/EXPANSION_SPEC.md 에 있다.
 */

import { COSMIC_TIERS, getTierCosmicScale } from './celestialBodies.ts';
import type { CosmicTier } from './celestialBodies.ts';
import type { MaterialCategory } from './materials.ts';
import { formatHp } from './balance.ts';
import { TOOLS, TOOL_BY_ID } from './tools.ts';
import type { ToolId, ToolStatKey, ToolUpgradeDef } from './tools.ts';

// ─────────────────────────────────────────────────────────────────────────────
// 1) 장비 업그레이드 가격표
// ─────────────────────────────────────────────────────────────────────────────

export interface ResourceCostCurve {
  category: MaterialCategory;
  /** 이 레벨부터 자원을 요구한다 (그 전에는 크레딧만) */
  fromLevel: number;
  base: number;
  growth: number;
}

export interface UpgradeCostCurve {
  baseCredits: number;
  creditGrowth: number;
  /** 단계별 고정 크레딧 가격표 (지정 시 baseCredits/creditGrowth 대신 사용) */
  creditsByLevel?: readonly number[];
  resource?: ResourceCostCurve;
}

export const UPGRADE_COSTS: Readonly<Record<string, UpgradeCostCurve>> = {
  seismic_power: { baseCredits: 4200, creditGrowth: 1.82, resource: { category: 'metal', fromLevel: 1, base: 12, growth: 1.32 } },
  seismic_aoe_radius: { baseCredits: 8400, creditGrowth: 3.5, resource: { category: 'metal', fromLevel: 1, base: 16, growth: 1.35 } },
  seismic_pulse_interval_sec: { baseCredits: 12600, creditGrowth: 3.3, resource: { category: 'metal', fromLevel: 1, base: 20, growth: 1.32 } },
  seismic_stun_sec: { baseCredits: 16800, creditGrowth: 2.5, resource: { category: 'metal', fromLevel: 1, base: 24, growth: 1.35 } },
  seismic_max_units: { baseCredits: 21000, creditGrowth: 4, resource: { category: 'metal', fromLevel: 1, base: 28, growth: 1.45 } },
  seismic_cost_mult: { baseCredits: 25200, creditGrowth: 2.5, resource: { category: 'metal', fromLevel: 1, base: 32, growth: 1.32 } },
  nanite_power: { baseCredits: 380000, creditGrowth: 1.85, resource: { category: 'civilization', fromLevel: 1, base: 12, growth: 1.32 } },
  nanite_aoe_radius: { baseCredits: 760000, creditGrowth: 2.6, resource: { category: 'civilization', fromLevel: 1, base: 16, growth: 1.35 } },
  nanite_pulse_interval_sec: { baseCredits: 1140000, creditGrowth: 2.5, resource: { category: 'civilization', fromLevel: 1, base: 20, growth: 1.32 } },
  nanite_credit_share_pct: { baseCredits: 1520000, creditGrowth: 2.6, resource: { category: 'civilization', fromLevel: 1, base: 24, growth: 1.35 } },
  nanite_max_units: { baseCredits: 1900000, creditGrowth: 3.3, resource: { category: 'civilization', fromLevel: 1, base: 28, growth: 1.45 } },
  nanite_cost_mult: { baseCredits: 2280000, creditGrowth: 2.5, resource: { category: 'civilization', fromLevel: 1, base: 32, growth: 1.32 } },
  entropy_cooling_kps: { baseCredits: 12000000, creditGrowth: 1.85, resource: { category: 'ice', fromLevel: 1, base: 12, growth: 1.32 } },
  entropy_aura_radius: { baseCredits: 24000000, creditGrowth: 2.5, resource: { category: 'ice', fromLevel: 1, base: 16, growth: 1.35 } },
  entropy_aura_temp_factor: { baseCredits: 36000000, creditGrowth: 2.4, resource: { category: 'ice', fromLevel: 1, base: 20, growth: 1.4 } },
  entropy_floor_temp_k: { baseCredits: 48000000, creditGrowth: 2.4, resource: { category: 'ice', fromLevel: 1, base: 24, growth: 1.4 } },
  entropy_max_units: { baseCredits: 60000000, creditGrowth: 3.2, resource: { category: 'ice', fromLevel: 1, base: 28, growth: 1.45 } },
  entropy_cost_mult: { baseCredits: 72000000, creditGrowth: 2.4, resource: { category: 'ice', fromLevel: 1, base: 32, growth: 1.4 } },
  dimensional_power: { baseCredits: 85000000, creditGrowth: 1.82, resource: { category: 'exotic', fromLevel: 1, base: 12, growth: 1.32 } },
  dimensional_slice_thickness: { baseCredits: 170000000, creditGrowth: 3.2, resource: { category: 'exotic', fromLevel: 1, base: 16, growth: 1.45 } },
  dimensional_armor_pierce_pct: { baseCredits: 255000000, creditGrowth: 2.5, resource: { category: 'exotic', fromLevel: 1, base: 20, growth: 1.35 } },
  dimensional_cooldown_sec: { baseCredits: 340000000, creditGrowth: 2.45, resource: { category: 'exotic', fromLevel: 1, base: 24, growth: 1.32 } },
  dimensional_yield_mult: { baseCredits: 425000000, creditGrowth: 2.4, resource: { category: 'exotic', fromLevel: 1, base: 28, growth: 1.4 } },
  reality_power: { baseCredits: 320000000, creditGrowth: 1.82, resource: { category: 'exotic', fromLevel: 1, base: 12, growth: 1.32 } },
  reality_aoe_radius: { baseCredits: 640000000, creditGrowth: 2.65, resource: { category: 'exotic', fromLevel: 1, base: 16, growth: 1.35 } },
  reality_ticks_per_sec: { baseCredits: 960000000, creditGrowth: 2.65, resource: { category: 'exotic', fromLevel: 1, base: 20, growth: 1.35 } },
  reality_armor_pierce_pct: { baseCredits: 1280000000, creditGrowth: 2.55, resource: { category: 'exotic', fromLevel: 1, base: 24, growth: 1.35 } },
  reality_cost_per_tick: { baseCredits: 1600000000, creditGrowth: 2.5, resource: { category: 'exotic', fromLevel: 1, base: 28, growth: 1.32 } },
  reality_yield_mult: { baseCredits: 1920000000, creditGrowth: 2.4, resource: { category: 'exotic', fromLevel: 1, base: 32, growth: 1.4 } },
  cryo_helium: { baseCredits: 12000, creditGrowth: 1, resource: { category: 'ice', fromLevel: 0, base: 20, growth: 1 } },
  // ── 곡괭이 ──
  pickaxe_power: {
    baseCredits: 15,
    creditGrowth: 1.64,
    resource: { category: 'silicate', fromLevel: 3, base: 12, growth: 1.1 },
  },
  pickaxe_speed: {
    baseCredits: 40,
    creditGrowth: 2.45,
    resource: { category: 'metal', fromLevel: 1, base: 10, growth: 1.32 },
  },
  pickaxe_carry: {
    baseCredits: 150,
    creditGrowth: 4.8,
    resource: { category: 'metal', fromLevel: 1, base: 25, growth: 1.5 },
  },

  // ── 드릴 ──
  drill_power: {
    baseCredits: 145,
    creditGrowth: 1.7,
    resource: { category: 'silicate', fromLevel: 3, base: 15, growth: 1.1 },
  },
  drill_radius: {
    baseCredits: 750,
    creditGrowth: 4.65,
    resource: { category: 'carbon', fromLevel: 1, base: 30, growth: 1.75 },
  },
  drill_depth: {
    baseCredits: 380,
    creditGrowth: 3,
    resource: { category: 'metal', fromLevel: 1, base: 20, growth: 1.42 },
  },
  drill_cooldown: {
    baseCredits: 320,
    creditGrowth: 2.85,
    resource: { category: 'ice', fromLevel: 2, base: 20, growth: 1.4 },
  },

  // ── 산업용 폭탄 ──
  bomb_power: {
    baseCredits: 49,
    creditGrowth: 1.71,
    resource: { category: 'volatile', fromLevel: 8, base: 8, growth: 1.1 },
  },
  bomb_radius: {
    baseCredits: 190,
    creditGrowth: 3.65,
    resource: { category: 'carbon', fromLevel: 2, base: 25, growth: 1.42 },
  },
  bomb_max_armed: {
    baseCredits: 300,
    creditGrowth: 4.3,
    resource: { category: 'metal', fromLevel: 1, base: 30, growth: 1.45 },
  },
  bomb_chain: {
    baseCredits: 240,
    creditGrowth: 3,
    resource: { category: 'volatile', fromLevel: 2, base: 20, growth: 1.4 },
  },
  bomb_discount: { baseCredits: 75, creditGrowth: 2.85 },

  // ── 노예 로봇 ──
  robot_swing: {
    baseCredits: 900,
    creditGrowth: 2.45,
    resource: { category: 'silicate', fromLevel: 1, base: 40, growth: 1.32 },
  },
  robot_move: { baseCredits: 500, creditGrowth: 2.65 },
  robot_capacity: {
    baseCredits: 1500,
    creditGrowth: 2.75,
    resource: { category: 'metal', fromLevel: 0, base: 40, growth: 1.3 },
  },
  robot_overclock: {
    baseCredits: 2500,
    creditGrowth: 2.75,
    resource: { category: 'civilization', fromLevel: 1, base: 5, growth: 1.28 },
  },
  robot_discount: { baseCredits: 800, creditGrowth: 3.4 },

  // ── 냉각기 ──
  cryo_rate: {
    baseCredits: 120,
    creditGrowth: 2.35,
    resource: { category: 'ice', fromLevel: 1, base: 20, growth: 1.28 },
  },
  cryo_range: {
    baseCredits: 200,
    creditGrowth: 3.3,
    resource: { category: 'ice', fromLevel: 1, base: 30, growth: 1.4 },
  },
  cryo_capacity: {
    baseCredits: 600,
    creditGrowth: 6,
    resource: { category: 'ice', fromLevel: 0, base: 30, growth: 1.65 },
  },
  cryo_discount: { baseCredits: 300, creditGrowth: 3.4 },

  // ── 납치 광선 ──
  beam_radius: { baseCredits: 600, creditGrowth: 4 },
  beam_cooldown: { baseCredits: 500, creditGrowth: 3.5 },
  beam_reeducation: {
    baseCredits: 1500,
    creditGrowth: 2.8,
    resource: { category: 'civilization', fromLevel: 1, base: 4, growth: 1.25 },
  },

  // ── 극저온 폭탄 ──
  cryobomb_power: {
    baseCredits: 900,
    creditGrowth: 1.58,
    resource: { category: 'ice', fromLevel: 3, base: 20, growth: 1.1 },
  },
  cryobomb_radius: {
    baseCredits: 3000,
    creditGrowth: 3.8,
    resource: { category: 'volatile', fromLevel: 1, base: 40, growth: 1.42 },
  },
  cryobomb_duration: { baseCredits: 2000, creditGrowth: 3.2 },

  // ── 궤도 레이저 ──
  laser_power: {
    baseCredits: 9000,
    creditGrowth: 1.58,
    resource: { category: 'volatile', fromLevel: 3, base: 25, growth: 1.1 },
  },
  laser_pierce: {
    baseCredits: 20000,
    creditGrowth: 3.0,
    resource: { category: 'silicate', fromLevel: 1, base: 60, growth: 1.35 },
  },
  laser_width: {
    baseCredits: 150000,
    creditGrowth: 5.2,
    resource: { category: 'volatile', fromLevel: 0, base: 120, growth: 1.7 },
  },
  laser_efficiency: { baseCredits: 15000, creditGrowth: 2.7 },

  // ── 중력 파쇄기 ──
  crusher_power: {
    baseCredits: 60000,
    creditGrowth: 1.55,
    resource: { category: 'plasma', fromLevel: 3, base: 40, growth: 1.1 },
  },
  crusher_radius: {
    baseCredits: 200000,
    creditGrowth: 3.4,
    resource: { category: 'plasma', fromLevel: 1, base: 80, growth: 1.35 },
  },
  crusher_cooldown: { baseCredits: 150000, creditGrowth: 2.85 },
  crusher_pierce: {
    baseCredits: 250000,
    creditGrowth: 3.1,
    resource: { category: 'plasma', fromLevel: 1, base: 120, growth: 1.35 },
  },

  // ── 다이슨 사이펀 ──
  dyson_rate: {
    baseCredits: 80000,
    creditGrowth: 2.2,
    resource: { category: 'ice', fromLevel: 2, base: 80, growth: 1.25 },
  },
  dyson_capacity: {
    baseCredits: 600000,
    creditGrowth: 10.0,
    resource: { category: 'plasma', fromLevel: 0, base: 150, growth: 1.9 },
  },
  // 필수 관문이므로 자원을 요구하지 않고, 면허 11급 승급 축하금(1,200만)으로 넉넉히 살 수 있게 한다.
  dyson_hawking: { baseCredits: 500000, creditGrowth: 1 },

  // ── 초공간 우회도로 ──
  bypass_power: {
    baseCredits: 800000,
    creditGrowth: 1.5,
    resource: { category: 'plasma', fromLevel: 3, base: 60, growth: 1.1 },
  },
  bypass_width: {
    baseCredits: 3000000,
    creditGrowth: 3.8,
    resource: { category: 'exotic', fromLevel: 1, base: 40, growth: 1.75 },
  },
  bypass_cooldown: { baseCredits: 2000000, creditGrowth: 2.35 },
  bypass_yield: { baseCredits: 1500000, creditGrowth: 2.2 },
};

// ─────────────────────────────────────────────────────────────────────────────
// 2) 전역 업그레이드
// ─────────────────────────────────────────────────────────────────────────────

export const GLOBAL_STAT_KEYS = [
  /** 파괴한 복셀이 주는 자원 개수 배율 */
  'resourceYieldMult',
  /** 파괴한 복셀이 주는 크레딧 배율 */
  'voxelCreditMult',
  /** 격리 수용소 정원 (칸) */
  'bayCapacity',
  /** 계약 완료 보상 배율 */
  'contractRewardMult',
  /** 소모품(폭탄·로봇·냉각기·레이저 등) 사용료 배율 */
  'consumableCostMult',
] as const;

export type GlobalStatKey = (typeof GLOBAL_STAT_KEYS)[number];

export const GLOBAL_BASE_STATS: Readonly<Record<GlobalStatKey, number>> = {
  resourceYieldMult: 1,
  voxelCreditMult: 1,
  bayCapacity: 4,
  contractRewardMult: 1,
  consumableCostMult: 1,
};

export interface GlobalUpgradeEffect {
  stat: GlobalStatKey;
  mode: 'add' | 'mul';
  perLevel: number;
}

export const COSMIC_OUTPUT_SPEC_ID = 'cosmic_output_spec';

/** 출력 규격이 현장 우주 등급에 미달할 때 장갑 관통률(최대 체력 비례 피해)에 곱해지는 감쇠 배율 */
export const UNDER_SPEC_PIERCE_MULT = 0.1;

export interface CosmicSpecStep {
  level: number;
  tier: CosmicTier;
  unlockLicenseLevel: number;
  nameKo: string;
  scale: number;
  costCredits: number;
}

/**
 * 출력 규격 개조 8단계 (T1 소행성 = 1 기준, T5 항성계는 T4 항성과 규격 공유).
 * 면허 승급만으로 출력이 자동 도약하지 않고, 플레이어가 자재과에서 직접 개조해 우주 규모 벽을 돌파한다.
 */
export const COSMIC_SPEC_STEPS: readonly CosmicSpecStep[] = [
  { level: 1, tier: 2, unlockLicenseLevel: 3, nameKo: '행성급 출력 규격', scale: 1e11, costCredits: 300 },
  { level: 2, tier: 3, unlockLicenseLevel: 5, nameKo: '거대 행성급 출력 규격', scale: 1e12, costCredits: 6_000 },
  { level: 3, tier: 4, unlockLicenseLevel: 7, nameKo: '항성급 출력 규격', scale: 1e14, costCredits: 75_000 },
  { level: 4, tier: 6, unlockLicenseLevel: 11, nameKo: '은하급 출력 규격', scale: 1e24, costCredits: 6_000_000 },
  { level: 5, tier: 7, unlockLicenseLevel: 13, nameKo: '은하단급 출력 규격', scale: 1e26, costCredits: 15_000_000 },
  { level: 6, tier: 8, unlockLicenseLevel: 15, nameKo: '거대 구조급 출력 규격', scale: 1e27, costCredits: 45_000_000 },
  { level: 7, tier: 9, unlockLicenseLevel: 17, nameKo: '이상체급 출력 규격', scale: 1e28, costCredits: 75_000_000 },
  { level: 8, tier: 10, unlockLicenseLevel: 19, nameKo: '다중우주급 출력 규격', scale: 1e31, costCredits: 105_000_000 },
] as const;

export interface GlobalUpgradeDef {
  id: string;
  glyph: string;
  nameKo: string;
  nameEn: string;
  descKo: string;
  flavorKo: string;
  maxLevel: number;
  unlockLicenseLevel: number;
  /** 단계별 필요 면허 등급 (0-indexed: currentLevel → currentLevel + 1) */
  licenseByLevel?: readonly number[];
  effects: GlobalUpgradeEffect[];
  cost: UpgradeCostCurve;
}

export const GLOBAL_UPGRADES: readonly GlobalUpgradeDef[] = [
  {
    id: COSMIC_OUTPUT_SPEC_ID,
    glyph: '⚡',
    nameKo: '출력 규격 개조',
    nameEn: 'Cosmic Output Spec',
    descKo: '전 장비의 우주 규모 출력 규격을 상위 등급으로 끌어올린다. 로봇과 파견 외계인에게도 적용된다.',
    flavorKo:
      '곡괭이는 그대로다. 바뀐 것은 곡괭이가 상대해도 된다고 본사가 허가한 대상의 크기다.',
    maxLevel: COSMIC_SPEC_STEPS.length,
    unlockLicenseLevel: COSMIC_SPEC_STEPS[0].unlockLicenseLevel,
    licenseByLevel: COSMIC_SPEC_STEPS.map((s) => s.unlockLicenseLevel),
    effects: [],
    cost: {
      baseCredits: COSMIC_SPEC_STEPS[0].costCredits,
      creditGrowth: 1,
      creditsByLevel: COSMIC_SPEC_STEPS.map((s) => s.costCredits),
    },
  },
  {
    id: 'cargo_magnet',
    glyph: '🧲',
    nameKo: '화물 자석',
    nameEn: 'Cargo Magnet',
    descKo: '부서진 복셀의 자원 회수량 +15%/레벨.',
    flavorKo:
      '파편이 우주로 흩어지기 전에 끌어당긴다. 철이 아닌 것도 끌려오는 이유는 제조사도 모르며, 보증서에는 "끌려오면 좋은 것"이라고만 적혀 있다.',
    maxLevel: 16,
    unlockLicenseLevel: 1,
    effects: [{ stat: 'resourceYieldMult', mode: 'add', perLevel: 0.15 }],
    cost: {
      baseCredits: 150,
      creditGrowth: 4.5,
      resource: { category: 'silicate', fromLevel: 0, base: 30, growth: 1.5 },
    },
  },
  {
    id: 'ore_purity',
    glyph: '💎',
    nameKo: '광석 순도 정제기',
    nameEn: 'Ore Purity Refiner',
    descKo: '부서진 복셀의 매각가 +10%/레벨.',
    flavorKo:
      '잔해를 감정 등급 "상"으로 재포장한다. 내용물은 그대로이나 은하 고철 시장은 포장을 믿는다.',
    maxLevel: 24,
    unlockLicenseLevel: 1,
    effects: [{ stat: 'voxelCreditMult', mode: 'add', perLevel: 0.1 }],
    cost: {
      baseCredits: 100,
      creditGrowth: 3.4,
      resource: { category: 'silicate', fromLevel: 1, base: 40, growth: 1.3 },
    },
  },
  {
    id: 'containment_bay',
    glyph: '📦',
    nameKo: '격리 수용소 증축',
    nameEn: 'Containment Bay Expansion',
    descKo: '생물 보관함 정원 +3칸/레벨 (기본 4칸).',
    flavorKo:
      '공식 명칭은 "임시 생활 지원 센터"다. 임시의 기준 기간은 우주의 남은 수명으로 정의되어 있다.',
    maxLevel: 12,
    unlockLicenseLevel: 3,
    effects: [{ stat: 'bayCapacity', mode: 'add', perLevel: 3 }],
    cost: {
      baseCredits: 2000,
      creditGrowth: 4,
      resource: { category: 'ice', fromLevel: 0, base: 30, growth: 1.5 },
    },
  },
  {
    id: 'market_negotiation',
    glyph: '🤝',
    nameKo: '시장 협상술',
    nameEn: 'Market Negotiation',
    descKo: '계약 완료 보상 +8%/레벨, 소모품 사용료 ×0.97/레벨.',
    flavorKo:
      '발주처 담당자와의 점심 식사 횟수를 늘린다. 영수증은 "현장 안전 간담회"로 처리한다.',
    maxLevel: 18,
    unlockLicenseLevel: 2,
    effects: [
      { stat: 'contractRewardMult', mode: 'add', perLevel: 0.08 },
      { stat: 'consumableCostMult', mode: 'mul', perLevel: 0.97 },
    ],
    cost: { baseCredits: 500, creditGrowth: 3.6 },
  },
] as const;

export const GLOBAL_UPGRADE_BY_ID: Readonly<Record<string, GlobalUpgradeDef>> = Object.fromEntries(
  GLOBAL_UPGRADES.map((g) => [g.id, g]),
);

// ─────────────────────────────────────────────────────────────────────────────
// 3) 철거 면허 등급과 승급 특전
// ─────────────────────────────────────────────────────────────────────────────

export type RankId = 'intern' | 'foreman' | 'team_lead' | 'director' | 'president' | 'chairman' | 'architect' | 'multiverse_ceo';

export interface LicenseLevelDef {
  level: number;
  /** 이 등급에 도달하는 데 필요한 누적 면허 경험치 */
  xpRequired: number;
  rank: RankId;
  /** 이 등급에서 새로 열리는 우주 등급 (없으면 null) */
  unlocksTier: CosmicTier | null;
  /** 승급 축하금 (크레딧, 승급 즉시 지급) */
  promotionBonusCredits: number;
  /** 누적 전역 피해 배율 (모든 장비·로봇·외계인 피해에 곱한다) */
  globalDamageMult: number;
  /** 승급 통지서에 적히는 특전 설명 */
  perkKo: string;
}

export const LICENSE_LEVELS: readonly LicenseLevelDef[] = [
  {
    level: 1,
    xpRequired: 0,
    rank: 'intern',
    unlocksTier: 1,
    promotionBonusCredits: 0,
    globalDamageMult: 1,
    perkKo: '수습 철거 면허 발급. 곡괭이 1자루와 산업용 폭탄 취급 임시 허가.',
  },
  {
    level: 2,
    xpRequired: 200,
    rank: 'intern',
    unlocksTier: null,
    promotionBonusCredits: 150,
    globalDamageMult: 1.05,
    perkKo: '드릴·냉각기 취급 허가. 금속 소행성과 혜성 수주 가능. 전 장비 피해 +5%.',
  },
  {
    level: 3,
    xpRequired: 500,
    rank: 'foreman',
    unlocksTier: 2,
    promotionBonusCredits: 600,
    globalDamageMult: 1.1,
    perkKo: '암석 행성 수주 자격. 노예 로봇 파견 계약과 납치 광선 사용 승인.',
  },
  {
    level: 4,
    xpRequired: 940,
    rank: 'foreman',
    unlocksTier: null,
    promotionBonusCredits: 2500,
    globalDamageMult: 1.16,
    perkKo: '지진파 타격기와 극저온 폭탄 취급 허가. 주민이 있는 행성도 수주 가능 (동의 불필요).',
  },
  {
    level: 5,
    xpRequired: 1600,
    rank: 'team_lead',
    unlocksTier: 3,
    promotionBonusCredits: 12000,
    globalDamageMult: 1.22,
    perkKo: '거대 행성 수주 자격. 궤도 채굴 레이저 위성 1기 배정.',
  },
  {
    level: 6,
    xpRequired: 2440,
    rank: 'team_lead',
    unlocksTier: null,
    promotionBonusCredits: 40000,
    globalDamageMult: 1.28,
    perkKo: '팀장 수당 지급 개시. 전 장비 피해 누적 +28%.',
  },
  {
    level: 7,
    xpRequired: 10200,
    rank: 'director',
    unlocksTier: 4,
    promotionBonusCredits: 150000,
    globalDamageMult: 1.35,
    perkKo: '항성 수주 자격. 다이슨 냉각 사이펀 설치 인가.',
  },
  {
    level: 8,
    xpRequired: 14400,
    rank: 'director',
    unlocksTier: null,
    promotionBonusCredits: 400000,
    globalDamageMult: 1.42,
    perkKo: '나노봇 군집과 중력 파쇄기 운용 자격. 청색 초거성 수주 가능.',
  },
  {
    level: 9,
    xpRequired: 20400,
    rank: 'director',
    unlocksTier: 5,
    promotionBonusCredits: 1500000,
    globalDamageMult: 1.5,
    perkKo: '항성계 종합 철거 자격. 초공간 우회도로 건설기 임차 계약 체결.',
  },
  {
    level: 10,
    xpRequired: 26900,
    rank: 'director',
    unlocksTier: null,
    promotionBonusCredits: 5000000,
    globalDamageMult: 1.6,
    perkKo: '이사회 참석권(발언권 없음). 전 장비 피해 누적 +60%.',
  },
  {
    level: 11,
    xpRequired: 36300,
    rank: 'president',
    unlocksTier: 6,
    promotionBonusCredits: 12000000,
    globalDamageMult: 1.7,
    perkKo: '은하 철거 자격. 호킹 동결 인가 신청 가능.',
  },
  {
    level: 12,
    xpRequired: 44800,
    rank: 'president',
    unlocksTier: null,
    promotionBonusCredits: 0,
    globalDamageMult: 1.8,
    perkKo: '초공간 도로공사 사장 취임. 더 철거할 것이 남아 있다면 그것은 사장님의 결재 사항이다.',
  },
  {
    level: 13, xpRequired: 60900, rank: 'chairman', unlocksTier: 7,
    promotionBonusCredits: 30000000, globalDamageMult: 1.9,
    perkKo: '은하단 철거권 및 엔트로피 역전기 설치 인가. 은하 사이 가스도 과세 대상에 포함.',
  },
  {
    level: 14, xpRequired: 77000, rank: 'chairman', unlocksTier: null,
    promotionBonusCredits: 60000000, globalDamageMult: 2,
    perkKo: '충돌 은하단 정리 권한 배정. 추돌 사고 과실 판정은 철거 뒤로 미룬다.',
  },
  {
    level: 15, xpRequired: 98000, rank: 'architect', unlocksTier: 8,
    promotionBonusCredits: 90000000, globalDamageMult: 2.1,
    perkKo: '우주 필라멘트 수주 자격 및 차원 절단기 사용 인가.',
  },
  {
    level: 16, xpRequired: 118300, rank: 'architect', unlocksTier: null,
    promotionBonusCredits: 120000000, globalDamageMult: 2.2,
    perkKo: '초거대 공동 외벽을 독립 필지로 수주 가능. 빈 공간의 공실 서류는 생략한다.',
  },
  {
    level: 17, xpRequired: 148400, rank: 'architect', unlocksTier: 9,
    promotionBonusCredits: 150000000, globalDamageMult: 2.3,
    perkKo: '시공간 이상체 수주 자격 및 경계면 개방 허가. 안팎 구분은 현장 재량.',
  },
  {
    level: 18, xpRequired: 177800, rank: 'architect', unlocksTier: null,
    promotionBonusCredits: 180000000, globalDamageMult: 2.4,
    perkKo: '우주끈 매듭 봉인 해제 권한 배정. 초기 우주 하자 보수 청구는 기각됨.',
  },
  {
    level: 19, xpRequired: 221200, rank: 'multiverse_ceo', unlocksTier: 10,
    promotionBonusCredits: 210000000, globalDamageMult: 2.5,
    perkKo: '다중우주 수주권 및 현실 분쇄기 배정. 평행 본사의 항의 공문은 자동 반려.',
  },
  {
    level: 20, xpRequired: 325000, rank: 'multiverse_ceo', unlocksTier: null,
    promotionBonusCredits: 240000000, globalDamageMult: 2.6,
    perkKo: '기록 우주 폐기 및 최종 결재권 위임. 이제 남은 서류는 전부 귀하의 서명란으로 온다.',
  },
] as const;

export const MAX_LICENSE_LEVEL = LICENSE_LEVELS.length;

export function getLicenseLevelDef(level: number): LicenseLevelDef {
  const clamped = Math.max(1, Math.min(MAX_LICENSE_LEVEL, Math.floor(level)));
  return LICENSE_LEVELS[clamped - 1] as LicenseLevelDef;
}

/** 현재 면허 등급으로 해금된 최고 우주 등급의 장비 출력 규격 배율 (상한/참조용) */
export function getLicenseCosmicScale(licenseLevel: number): number {
  let scale = 1;
  for (const tier of COSMIC_TIERS) {
    if (tier.unlockLicenseLevel <= licenseLevel) scale = tier.cosmicScale;
  }
  return scale;
}

/** 주어진 면허 등급으로 구매할 수 있는 최대 출력 규격 개조 단계 (0..8) */
export function getCosmicSpecLevelForLicense(licenseLevel: number): number {
  let lv = 0;
  for (const step of COSMIC_SPEC_STEPS) {
    if (step.unlockLicenseLevel <= licenseLevel) lv = step.level;
  }
  return lv;
}

/** 플레이어가 실제로 구매 완료한 출력 규격 배율 (미구매 시 1) */
export function getOwnedCosmicScale(levels: UpgradeLevels): number {
  const lv = Math.max(0, Math.min(COSMIC_SPEC_STEPS.length, Math.floor(levels[COSMIC_OUTPUT_SPEC_ID] ?? 0)));
  return lv === 0 ? 1 : (COSMIC_SPEC_STEPS[lv - 1] as CosmicSpecStep).scale;
}

/** 현장 우주 등급에서 실제 적용되는 출력 규격 배율 (하위 등급 과잉 철거 방지 조례로 현장 등급 규격이 상한) */
export function getSiteCosmicScale(levels: UpgradeLevels, siteTier: CosmicTier): number {
  return Math.min(getOwnedCosmicScale(levels), getTierCosmicScale(siteTier));
}

/** 해당 우주 등급 천체에 대해 플레이어의 출력 규격 개조가 미달인지 여부 */
export function isUnderSpecForTier(levels: UpgradeLevels, siteTier: CosmicTier): boolean {
  return getOwnedCosmicScale(levels) < getTierCosmicScale(siteTier);
}

/** 해당 우주 등급 천체를 정상 철거하기 위해 필요한 출력 규격 단계 (T1은 null) */
export function getRequiredCosmicSpecForTier(siteTier: CosmicTier): CosmicSpecStep | null {
  const needed = getTierCosmicScale(siteTier);
  if (needed <= 1) return null;
  return COSMIC_SPEC_STEPS.find((s) => s.scale >= needed) ?? null;
}

/** 면허 승급 특전(globalDamageMult) × 현장에 적용되는 구매 출력 규격 배율 */
export function getEffectiveDamageMult(licenseLevel: number, levels: UpgradeLevels, siteTier: CosmicTier): number {
  return getLicenseLevelDef(licenseLevel).globalDamageMult * getSiteCosmicScale(levels, siteTier);
}

/** @deprecated 자동 면허 배율 대신 getEffectiveDamageMult 사용. 참조용으로 유지. */
export function getLicenseEffectiveDamageMult(licenseLevel: number): number {
  return getLicenseLevelDef(licenseLevel).globalDamageMult * getLicenseCosmicScale(licenseLevel);
}

/** 누적 경험치 → 면허 등급 */
export function getLicenseLevelForXp(xp: number): number {
  let level = 1;
  for (const def of LICENSE_LEVELS) {
    if (xp >= def.xpRequired) level = def.level;
  }
  return level;
}

/** 다음 등급까지의 진행도. 최고 등급이면 progress = 1 */
export function getLicenseProgress(xp: number): { level: number; current: number; needed: number; progress: number } {
  const level = getLicenseLevelForXp(xp);
  if (level >= MAX_LICENSE_LEVEL) return { level, current: 0, needed: 0, progress: 1 };
  const cur = getLicenseLevelDef(level).xpRequired;
  const next = getLicenseLevelDef(level + 1).xpRequired;
  return { level, current: xp - cur, needed: next - cur, progress: (xp - cur) / (next - cur) };
}

// ─────────────────────────────────────────────────────────────────────────────
// 4) 통합 업그레이드 목록과 계산 함수
// ─────────────────────────────────────────────────────────────────────────────

/** 저장 데이터에 들어가는 업그레이드 레벨 표. 키는 업그레이드 ID. */
export type UpgradeLevels = Readonly<Record<string, number>>;

export interface UpgradeEntry {
  id: string;
  /** 'global' 이면 전역 업그레이드 */
  owner: ToolId | 'global';
  nameKo: string;
  descKo: string;
  maxLevel: number;
  unlockLicenseLevel: number;
  licenseByLevel?: readonly number[];
  cost: UpgradeCostCurve;
}

function buildUpgradeEntries(): UpgradeEntry[] {
  const out: UpgradeEntry[] = [];
  for (const tool of TOOLS) {
    for (const up of tool.upgrades) {
      const cost = UPGRADE_COSTS[up.id];
      if (!cost) throw new Error(`[upgrades] 가격표에 없는 업그레이드: ${up.id}`);
      out.push({
        id: up.id,
        owner: tool.id,
        nameKo: up.nameKo,
        descKo: up.descKo,
        maxLevel: up.maxLevel,
        unlockLicenseLevel: Math.max(tool.unlockLicenseLevel, up.unlockLicenseLevel ?? 0),
        cost,
      });
    }
  }
  for (const g of GLOBAL_UPGRADES) {
    out.push({
      id: g.id,
      owner: 'global',
      nameKo: g.nameKo,
      descKo: g.descKo,
      maxLevel: g.maxLevel,
      unlockLicenseLevel: g.unlockLicenseLevel,
      licenseByLevel: g.licenseByLevel,
      cost: g.cost,
    });
  }
  return out;
}

/** 장비 업그레이드 + 전역 업그레이드 전체 (상점 UI 는 이것만 순회하면 된다) */
export const ALL_UPGRADES: readonly UpgradeEntry[] = buildUpgradeEntries();

export const UPGRADE_BY_ID: Readonly<Record<string, UpgradeEntry>> = Object.fromEntries(
  ALL_UPGRADES.map((u) => [u.id, u]),
);

function levelOf(levels: UpgradeLevels, id: string): number {
  return levels[id] ?? 0;
}

function applyLevel(base: number, mode: 'add' | 'mul', perLevel: number, level: number): number {
  return mode === 'add' ? base + perLevel * level : base * Math.pow(perLevel, level);
}

/** 크레딧을 보기 좋은 유효숫자 2자리로 반올림 (1,234 → 1,200) */
function round2(n: number): number {
  if (n < 100) return Math.round(n);
  const mag = Math.pow(10, Math.floor(Math.log10(n)) - 1);
  return Math.round(n / mag) * mag;
}

export interface UpgradeCost {
  credits: number;
  resource: { category: MaterialCategory; amount: number } | null;
}

/** 현재 레벨에서 다음 단계를 구매하는 데 필요한 면허 등급 */
export function getUpgradeRequiredLicense(id: string, currentLevel: number): number {
  const entry = UPGRADE_BY_ID[id];
  if (!entry) throw new Error(`[upgrades] 알 수 없는 업그레이드: ${id}`);
  if (entry.licenseByLevel && currentLevel < entry.licenseByLevel.length) {
    return entry.licenseByLevel[currentLevel] as number;
  }
  return entry.unlockLicenseLevel;
}

/** 현재 레벨에서 다음 레벨로 올리는 가격. 이미 최고 레벨이면 null */
export function getUpgradeCost(id: string, currentLevel: number): UpgradeCost | null {
  const entry = UPGRADE_BY_ID[id];
  if (!entry) throw new Error(`[upgrades] 알 수 없는 업그레이드: ${id}`);
  if (currentLevel >= entry.maxLevel) return null;
  const c = entry.cost;
  const credits = c.creditsByLevel
    ? (c.creditsByLevel[currentLevel] as number)
    : round2(c.baseCredits * Math.pow(c.creditGrowth, currentLevel));
  let resource: UpgradeCost['resource'] = null;
  if (c.resource && currentLevel >= c.resource.fromLevel) {
    resource = {
      category: c.resource.category,
      amount: Math.ceil(c.resource.base * Math.pow(c.resource.growth, currentLevel - c.resource.fromLevel)),
    };
  }
  return { credits, resource };
}

/**
 * 장비 간 업그레이드 연동 시너지 (곡괭이·드릴·폭탄·노예 로봇의 다양한 개조가 후속 동계 장비에 승계된다).
 * - mode 'mul_pct'      : 스탯에 `1 + perLevel × levelOf(sourceUpgradeId)` 배율을 곱한다.
 * - mode 'mul_factor'   : 스탯에 `perLevel ^ levelOf(sourceUpgradeId)` 배율을 곱한다 (주기·대기·비용 단축용).
 * - mode 'add'          : 스탯에 `perLevel × levelOf(sourceUpgradeId)` 를 더한다.
 * - mode 'inherit_power': 대상 장비가 원본 장비의 현재 `power` 스탯을 그대로 물려받아 `powerMult` 배율로 사용한다.
 * - mode 'inherit_carry': 대상 장비가 원본 장비의 현재 `carryVoxels` 스탯을 그대로 물려받는다.
 */
export interface ToolSynergyDef {
  sourceTool: ToolId;
  sourceUpgradeId: string;
  targetTool: ToolId;
  stat: ToolStatKey;
  mode: 'mul_pct' | 'mul_factor' | 'add' | 'inherit_power' | 'inherit_carry';
  perLevel: number;
  labelKo: string;
}

export const TOOL_SYNERGIES: readonly ToolSynergyDef[] = [
  // 곡괭이 → 외계인 노예 로봇 (위력·관통 직접 계승 + 타격 간격·이동 속도 부분 승계)
  { sourceTool: 'pickaxe', sourceUpgradeId: 'pickaxe_power', targetTool: 'slave_robot', stat: 'powerMult', mode: 'inherit_power', perLevel: 1, labelKo: '곡괭이 날 재연마 연동' },
  { sourceTool: 'pickaxe', sourceUpgradeId: 'pickaxe_carry', targetTool: 'slave_robot', stat: 'carryVoxels', mode: 'inherit_carry', perLevel: 1, labelKo: '곡괭이 관성 전달 연동' },
  { sourceTool: 'pickaxe', sourceUpgradeId: 'pickaxe_speed', targetTool: 'slave_robot', stat: 'swingIntervalSec', mode: 'mul_factor', perLevel: 0.997, labelKo: '곡괭이 손목 보호대 연동' },
  { sourceTool: 'pickaxe', sourceUpgradeId: 'pickaxe_speed', targetTool: 'slave_robot', stat: 'moveSpeed', mode: 'add', perLevel: 0.04, labelKo: '곡괭이 손목 보호대 연동' },
  // 노예 로봇 → 나노봇 군집 (위력·작동 주기·선별 수당·설치비 부분 승계)
  { sourceTool: 'slave_robot', sourceUpgradeId: 'robot_overclock', targetTool: 'nanite_swarm', stat: 'power', mode: 'mul_pct', perLevel: 0.006, labelKo: '로봇 동기 부여 회로 연동' },
  { sourceTool: 'slave_robot', sourceUpgradeId: 'robot_swing', targetTool: 'nanite_swarm', stat: 'pulseIntervalSec', mode: 'mul_factor', perLevel: 0.996, labelKo: '로봇 관절 윤활유 연동' },
  { sourceTool: 'slave_robot', sourceUpgradeId: 'robot_move', targetTool: 'nanite_swarm', stat: 'creditSharePct', mode: 'add', perLevel: 0.005, labelKo: '로봇 무한궤도 교체 연동' },
  { sourceTool: 'slave_robot', sourceUpgradeId: 'robot_discount', targetTool: 'nanite_swarm', stat: 'costMult', mode: 'mul_factor', perLevel: 0.985, labelKo: '로봇 파견 수수료 인하 연동' },
  // 드릴 → 지진파 타격기 · 차원 절단기 (궤도 레이저 제외, 위력·반경·기절·두께·회수·주기/대기 승계)
  { sourceTool: 'drill', sourceUpgradeId: 'drill_power', targetTool: 'seismic_thumper', stat: 'power', mode: 'mul_pct', perLevel: 0.0025, labelKo: '드릴 초경 비트 연동' },
  { sourceTool: 'drill', sourceUpgradeId: 'drill_radius', targetTool: 'seismic_thumper', stat: 'aoeRadius', mode: 'add', perLevel: 0.01, labelKo: '드릴 광폭 헤드 연동' },
  { sourceTool: 'drill', sourceUpgradeId: 'drill_depth', targetTool: 'seismic_thumper', stat: 'stunSec', mode: 'add', perLevel: 0.05, labelKo: '드릴 연장 로드 연동' },
  { sourceTool: 'drill', sourceUpgradeId: 'drill_cooldown', targetTool: 'seismic_thumper', stat: 'pulseIntervalSec', mode: 'mul_factor', perLevel: 0.999, labelKo: '드릴 고회전 모터 연동' },
  { sourceTool: 'drill', sourceUpgradeId: 'drill_power', targetTool: 'dimensional_slicer', stat: 'power', mode: 'mul_pct', perLevel: 0.0025, labelKo: '드릴 초경 비트 연동' },
  { sourceTool: 'drill', sourceUpgradeId: 'drill_depth', targetTool: 'dimensional_slicer', stat: 'sliceThickness', mode: 'add', perLevel: 0.03, labelKo: '드릴 연장 로드 연동' },
  { sourceTool: 'drill', sourceUpgradeId: 'drill_depth', targetTool: 'dimensional_slicer', stat: 'yieldMult', mode: 'add', perLevel: 0.0015, labelKo: '드릴 연장 로드 연동' },
  { sourceTool: 'drill', sourceUpgradeId: 'drill_cooldown', targetTool: 'dimensional_slicer', stat: 'cooldownSec', mode: 'mul_factor', perLevel: 0.997, labelKo: '드릴 고회전 모터 연동' },
  // 산업용 폭탄 → 극저온 폭탄 · 중력 파쇄기 · 초공간 우회도로 (위력·반경·동결·연쇄·사용료 승계)
  { sourceTool: 'bomb', sourceUpgradeId: 'bomb_power', targetTool: 'cryo_bomb', stat: 'power', mode: 'mul_pct', perLevel: 0.0025, labelKo: '폭탄 고성능 장약 연동' },
  { sourceTool: 'bomb', sourceUpgradeId: 'bomb_radius', targetTool: 'cryo_bomb', stat: 'aoeRadius', mode: 'add', perLevel: 0.015, labelKo: '폭탄 성형 작약 연동' },
  { sourceTool: 'bomb', sourceUpgradeId: 'bomb_max_armed', targetTool: 'cryo_bomb', stat: 'freezeDurationSec', mode: 'add', perLevel: 1, labelKo: '폭탄 다연발 기폭기 연동' },
  { sourceTool: 'bomb', sourceUpgradeId: 'bomb_chain', targetTool: 'cryo_bomb', stat: 'chainBonusPct', mode: 'add', perLevel: 0.01, labelKo: '폭탄 유폭 배선 연동' },
  { sourceTool: 'bomb', sourceUpgradeId: 'bomb_discount', targetTool: 'cryo_bomb', stat: 'costMult', mode: 'mul_factor', perLevel: 0.985, labelKo: '폭탄 대량 구매 연동' },
  { sourceTool: 'bomb', sourceUpgradeId: 'bomb_power', targetTool: 'singularity_crusher', stat: 'power', mode: 'mul_pct', perLevel: 0.0025, labelKo: '폭탄 고성능 장약 연동' },
  { sourceTool: 'bomb', sourceUpgradeId: 'bomb_radius', targetTool: 'singularity_crusher', stat: 'aoeRadius', mode: 'add', perLevel: 0.015, labelKo: '폭탄 성형 작약 연동' },
  { sourceTool: 'bomb', sourceUpgradeId: 'bomb_discount', targetTool: 'singularity_crusher', stat: 'costMult', mode: 'mul_factor', perLevel: 0.985, labelKo: '폭탄 대량 구매 연동' },
  { sourceTool: 'bomb', sourceUpgradeId: 'bomb_power', targetTool: 'hyperspace_bypass', stat: 'power', mode: 'mul_pct', perLevel: 0.0025, labelKo: '폭탄 고성능 장약 연동' },
  { sourceTool: 'bomb', sourceUpgradeId: 'bomb_discount', targetTool: 'hyperspace_bypass', stat: 'costMult', mode: 'mul_factor', perLevel: 0.985, labelKo: '폭탄 대량 구매 연동' },
] as const;

const SYNERGY_STAT_KO: Partial<Record<ToolStatKey, { label: string; unit?: string; isPctPoint?: boolean }>> = {
  power: { label: '위력' },
  aoeRadius: { label: '반경', unit: '칸' },
  sliceThickness: { label: '절단 두께', unit: '칸' },
  chainBonusPct: { label: '연쇄 가산', isPctPoint: true },
  swingIntervalSec: { label: '타격 간격' },
  moveSpeed: { label: '이동 속도', unit: '칸/초' },
  pulseIntervalSec: { label: '작동 주기' },
  stunSec: { label: '기절 시간', unit: '초' },
  creditSharePct: { label: '선별 수당', isPctPoint: true },
  freezeDurationSec: { label: '급속 동결', unit: '초' },
  yieldMult: { label: '회수 배율', isPctPoint: true },
  cooldownSec: { label: '재사용 대기' },
  costMult: { label: '사용료' },
};

function fmtNum(n: number): string {
  return Number(n.toPrecision(3)).toString();
}

function synergyStatLabel(syn: ToolSynergyDef): string {
  if (syn.stat === 'costMult' && TOOL_BY_ID[syn.targetTool].costKind === 'per_unit') return '설치비';
  return SYNERGY_STAT_KO[syn.stat]?.label ?? '수치';
}

function synergyStepSummary(syn: ToolSynergyDef): string {
  const meta = SYNERGY_STAT_KO[syn.stat];
  const label = synergyStatLabel(syn);
  if (syn.mode === 'inherit_power') return '위력 직접 계승';
  if (syn.mode === 'inherit_carry') return '관통 칸 직접 계승';
  if (syn.mode === 'mul_pct') return `단계당 ${label} +${fmtNum(syn.perLevel * 100)}%`;
  if (syn.mode === 'mul_factor') return `단계당 ${label} -${fmtNum((1 - syn.perLevel) * 100)}%`;
  if (meta?.isPctPoint) return `단계당 ${label} +${fmtNum(syn.perLevel * 100)}%p`;
  return `단계당 ${label} +${fmtNum(syn.perLevel)}${meta?.unit ?? ''}`;
}

/** 타격형 장비(곡괭이·로봇)의 최종 1타 위력과 관통 칸 수를 TOOL_SYNERGIES 기준으로 계산 */
export function getToolStrikeStats(toolId: ToolId, levels: UpgradeLevels): { power: number; carryVoxels: number } {
  const powerSyn = TOOL_SYNERGIES.find((s) => s.targetTool === toolId && s.mode === 'inherit_power');
  const power = powerSyn
    ? (getToolStat(powerSyn.sourceTool, 'power', levels) ?? 1) * (getToolStat(toolId, powerSyn.stat, levels) ?? 1)
    : (getToolStat(toolId, 'power', levels) ?? 1);
  const carrySyn = TOOL_SYNERGIES.find((s) => s.targetTool === toolId && s.mode === 'inherit_carry');
  const carryVoxels = carrySyn
    ? (getToolStat(carrySyn.sourceTool, 'carryVoxels', levels) ?? 0)
    : (getToolStat(toolId, 'carryVoxels', levels) ?? 0);
  return { power, carryVoxels };
}

export function getToolSynergiesFor(toolId: ToolId, levels: UpgradeLevels, cosmicScale = getOwnedCosmicScale(levels)): Array<{
  def: ToolSynergyDef;
  sourceLevel: number;
  bonusTextKo: string;
}> {
  return TOOL_SYNERGIES.filter((s) => s.targetTool === toolId).map((def) => {
    const sourceLevel = levelOf(levels, def.sourceUpgradeId);
    const meta = SYNERGY_STAT_KO[def.stat];
    const label = synergyStatLabel(def);
    let bonusTextKo: string;
    if (def.mode === 'inherit_power') {
      const srcPower = (getToolStat(def.sourceTool, 'power', levels) ?? 1) * cosmicScale;
      const mult = getToolStat(toolId, def.stat, levels) ?? 1;
      const totalPower = getToolStrikeStats(toolId, levels).power * cosmicScale;
      bonusTextKo = `${def.labelKo} (Lv.${sourceLevel}): ${TOOL_BY_ID[def.sourceTool].nameKo} 위력 ${formatHp(srcPower)} × ${fmtNum(mult)}배 = ${formatHp(totalPower)}`;
    } else if (def.mode === 'inherit_carry') {
      const carry = getToolStrikeStats(toolId, levels).carryVoxels;
      bonusTextKo = `${def.labelKo} (Lv.${sourceLevel}): 관통 ${carry}칸 그대로 적용`;
    } else if (sourceLevel <= 0) {
      bonusTextKo = `${def.labelKo} (미개조): ${synergyStepSummary(def)}`;
    } else if (def.mode === 'mul_pct') {
      bonusTextKo = `${def.labelKo} (Lv.${sourceLevel}): ${label} +${fmtNum(def.perLevel * sourceLevel * 100)}%`;
    } else if (def.mode === 'mul_factor') {
      const pct = (1 - Math.pow(def.perLevel, sourceLevel)) * 100;
      bonusTextKo = `${def.labelKo} (Lv.${sourceLevel}): ${label} -${fmtNum(pct)}%`;
    } else if (meta?.isPctPoint) {
      bonusTextKo = `${def.labelKo} (Lv.${sourceLevel}): ${label} +${fmtNum(def.perLevel * sourceLevel * 100)}%p`;
    } else {
      bonusTextKo = `${def.labelKo} (Lv.${sourceLevel}): ${label} +${fmtNum(def.perLevel * sourceLevel)}${meta?.unit ?? ''}`;
    }
    return { def, sourceLevel, bonusTextKo };
  });
}

export function getOutgoingSynergiesFor(toolId: ToolId, levels: UpgradeLevels): string[] {
  const byUpgrade = new Map<string, { upgradeName: string; lv: number; targets: Set<string>; summary: string }>();
  for (const syn of TOOL_SYNERGIES) {
    if (syn.sourceTool !== toolId) continue;
    const up = TOOL_BY_ID[toolId].upgrades.find((u) => u.id === syn.sourceUpgradeId);
    const lv = levelOf(levels, syn.sourceUpgradeId);
    const targetName = TOOL_BY_ID[syn.targetTool].nameKo;
    const label = synergyStatLabel(syn);
    const key = syn.sourceUpgradeId + ':' + syn.mode + ':' + label + ':' + syn.perLevel;
    const existing = byUpgrade.get(key);
    if (existing) {
      existing.targets.add(targetName);
    } else {
      byUpgrade.set(key, {
        upgradeName: up?.nameKo ?? syn.labelKo,
        lv,
        targets: new Set([targetName]),
        summary: synergyStepSummary(syn),
      });
    }
  }
  return [...byUpgrade.values()].map(
    (e) => `${e.upgradeName} (Lv.${e.lv}) → ${[...e.targets].join(' · ')} (${e.summary})`,
  );
}

/** 장비의 현재 수치. 그 장비에 없는 스탯이면 undefined */
export function getToolStat(toolId: ToolId, stat: ToolStatKey, levels: UpgradeLevels): number | undefined {
  const tool = TOOL_BY_ID[toolId];
  const base = tool.baseStats[stat];
  if (base === undefined) return undefined;
  let value = base;
  for (const up of tool.upgrades) {
    if (up.stat === stat) value = applyLevel(value, up.mode, up.perLevel, levelOf(levels, up.id));
  }
  for (const syn of TOOL_SYNERGIES) {
    if (syn.targetTool !== toolId || syn.stat !== stat || syn.mode === 'inherit_power' || syn.mode === 'inherit_carry')
      continue;
    const lv = levelOf(levels, syn.sourceUpgradeId);
    if (lv <= 0) continue;
    if (syn.mode === 'mul_pct') value *= 1 + syn.perLevel * lv;
    else if (syn.mode === 'mul_factor') value *= Math.pow(syn.perLevel, lv);
    else value += syn.perLevel * lv;
  }
  if (stat === 'yieldMult') value = Math.min(1, value);
  return value;
}

/** 장비의 우주 규모 규격 배율을 반영한 실질 표기 위력 (UI 표시용) */
export function getToolEffectivePower(toolId: ToolId, levels: UpgradeLevels, siteTier?: CosmicTier): number | undefined {
  const power = getToolStat(toolId, 'power', levels);
  if (power === undefined) return undefined;
  const scale = siteTier !== undefined ? getSiteCosmicScale(levels, siteTier) : getOwnedCosmicScale(levels);
  return power * scale;
}

/** getToolStat 과 같지만 없는 스탯이면 예외를 던진다 (호출부에서 ! 를 쓰지 않도록) */
export function requireToolStat(toolId: ToolId, stat: ToolStatKey, levels: UpgradeLevels): number {
  const v = getToolStat(toolId, stat, levels);
  if (v === undefined) throw new Error(`[upgrades] ${toolId} 에는 ${stat} 스탯이 없다`);
  return v;
}

/** 장비의 모든 현재 수치 */
export function getToolStats(toolId: ToolId, levels: UpgradeLevels): Partial<Record<ToolStatKey, number>> {
  const out: Partial<Record<ToolStatKey, number>> = {};
  for (const key of Object.keys(TOOL_BY_ID[toolId].baseStats) as ToolStatKey[]) {
    out[key] = getToolStat(toolId, key, levels);
  }
  return out;
}

/** 업그레이드 한 단계가 수치를 어떻게 바꾸는지 (상점 UI 의 "8.0 → 10.8" 표시용) */
export function previewToolUpgrade(
  toolId: ToolId,
  upgrade: ToolUpgradeDef,
  levels: UpgradeLevels,
): { current: number; next: number | null } {
  const current = requireToolStat(toolId, upgrade.stat, levels);
  const lv = levelOf(levels, upgrade.id);
  if (lv >= upgrade.maxLevel) return { current, next: null };
  const next = requireToolStat(toolId, upgrade.stat, { ...levels, [upgrade.id]: lv + 1 });
  return { current, next };
}

export function getGlobalStat(stat: GlobalStatKey, levels: UpgradeLevels): number {
  let value = GLOBAL_BASE_STATS[stat];
  for (const g of GLOBAL_UPGRADES) {
    for (const e of g.effects) {
      if (e.stat === stat) value = applyLevel(value, e.mode, e.perLevel, levelOf(levels, g.id));
    }
  }
  return value;
}

/**
 * 소모품 1회 사용료(또는 1대 설치비).
 * per_tick 장비(궤도 레이저)는 판정 1회당 요금을 돌려준다.
 */
export function getToolUsageCost(toolId: ToolId, levels: UpgradeLevels, siteCostMult: number): number {
  const tool = TOOL_BY_ID[toolId];
  if (tool.costKind === 'free') return 0;
  const costMult = getToolStat(toolId, 'costMult', levels) ?? 1;
  const market = getGlobalStat('consumableCostMult', levels);
  const base = tool.costKind === 'per_tick' ? (getToolStat(toolId, 'costPerTick', levels) ?? 0) : tool.usageCostCredits;
  const raw = base * siteCostMult * costMult * market;
  return tool.costKind === 'per_tick' ? Math.round(raw * 100) / 100 : Math.max(1, Math.round(raw));
}

/**
 * 자원 교환소: 부족한 자원 1개를 크레딧으로 사는 가격.
 * priceIndex 에는 "현재 면허로 열린 최고 등급의 현장 물가 지수"(balance.ts 의 getPriceIndexForLicense)를 넣는다.
 * 지수를 그대로 곱하면 후반에 초반 자원 값이 터무니없어지므로 0.75 제곱으로 완만하게 올린다.
 * (T1 ×1 · T2 ×3.3 · T3 ×14 · T4 ×65 · T5 ×320 · T6 ×1,420)
 */
export const RESOURCE_EXCHANGE_INDEX_EXPONENT = 0.75;
export const RESOURCE_EXCHANGE_BASE_PRICE: Readonly<Record<MaterialCategory, number>> = {
  silicate: 4,
  carbon: 6,
  metal: 8,
  ice: 6,
  volatile: 7,
  plasma: 9,
  exotic: 12,
  civilization: 14,
};

export function getResourceExchangePrice(category: MaterialCategory, priceIndex: number): number {
  return Math.max(1, Math.round(RESOURCE_EXCHANGE_BASE_PRICE[category] * Math.pow(priceIndex, RESOURCE_EXCHANGE_INDEX_EXPONENT)));
}
