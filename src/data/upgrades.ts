import { COSMIC_COSTS, buildTagSynergies } from './cosmicTools.ts';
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
  resource?: ResourceCostCurve;
  cosmic?: { fromLevel: number; creditMult: number; unlockLicenseLevel: number };
}

export const UPGRADE_COSTS: Readonly<Record<string, UpgradeCostCurve>> = {
  ...COSMIC_COSTS,
  beam_genome: { baseCredits: 6000, creditGrowth: 1.42, resource: { category: 'civilization', fromLevel: 4, base: 3, growth: 1.12 } },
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
    baseCredits: 120000,
    creditGrowth: 1.62,
    resource: { category: 'volatile', fromLevel: 3, base: 25, growth: 1.1 },
  },
  laser_pierce: {
    baseCredits: 200000,
    creditGrowth: 2.6,
    resource: { category: 'silicate', fromLevel: 1, base: 60, growth: 1.35 },
  },
  laser_width: {
    baseCredits: 400000,
    creditGrowth: 3.6,
    resource: { category: 'volatile', fromLevel: 0, base: 120, growth: 1.7 },
  },
  laser_efficiency: { baseCredits: 150000, creditGrowth: 2.5 },

  // ── 중력 파쇄기 ──
  crusher_power: {
    baseCredits: 9000,
    creditGrowth: 1.62,
    resource: { category: 'plasma', fromLevel: 3, base: 40, growth: 1.1 },
  },
  crusher_radius: {
    baseCredits: 30000,
    creditGrowth: 3.2,
    resource: { category: 'plasma', fromLevel: 1, base: 80, growth: 1.35 },
  },
  crusher_cooldown: { baseCredits: 22000, creditGrowth: 2.7 },
  crusher_pierce: {
    baseCredits: 35000,
    creditGrowth: 2.9,
    resource: { category: 'plasma', fromLevel: 1, base: 120, growth: 1.35 },
  },

  // ── 다이슨 사이펀 ──
  dyson_rate: {
    baseCredits: 50000,
    creditGrowth: 2.2,
    resource: { category: 'ice', fromLevel: 2, base: 80, growth: 1.25 },
  },
  dyson_capacity: {
    baseCredits: 400000,
    creditGrowth: 8,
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

export interface GlobalUpgradeDef {
  id: string;
  glyph: string;
  nameKo: string;
  nameEn: string;
  descKo: string;
  flavorKo: string;
  maxLevel: number;
  unlockLicenseLevel: number;
  effects: GlobalUpgradeEffect[];
  cost: UpgradeCostCurve;
}

export const GLOBAL_UPGRADES: readonly GlobalUpgradeDef[] = [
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
    cost: { cosmic: { fromLevel: 8, creditMult: 150, unlockLicenseLevel: 11 },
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
    cost: { cosmic: { fromLevel: 12, creditMult: 150, unlockLicenseLevel: 11 },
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
    cost: { cosmic: { fromLevel: 7, creditMult: 150, unlockLicenseLevel: 11 },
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
    cost: { cosmic: { fromLevel: 10, creditMult: 150, unlockLicenseLevel: 11 }, baseCredits: 500, creditGrowth: 3.6 },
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
    promotionBonusCredits: 120_000,
    globalDamageMult: 1.22,
    perkKo: '거대 행성 수주 자격. 중력 파쇄기 운용 자격.',
  },
  {
    level: 6,
    xpRequired: 2440,
    rank: 'team_lead',
    unlocksTier: null,
    promotionBonusCredits: 250_000,
    globalDamageMult: 1.28,
    perkKo: '다이슨 냉각 사이펀 설치 인가. 전 장비 피해 누적 +28%.',
  },
  {
    level: 7,
    xpRequired: 8_200,
    rank: 'director',
    unlocksTier: 4,
    promotionBonusCredits: 150000,
    globalDamageMult: 1.35,
    perkKo: '단일 항성계 수주 자격. 궤도 채굴 레이저 위성 1기 배정.',
  },
  {
    level: 8,
    xpRequired: 12_400,
    rank: 'director',
    unlocksTier: null,
    promotionBonusCredits: 400000,
    globalDamageMult: 1.42,
    perkKo: '나노봇 군집 운용 및 호킹 동결 인가. 청색 초거성 수주 가능.',
  },
  {
    level: 9,
    xpRequired: 18_400,
    rank: 'director',
    unlocksTier: 5,
    promotionBonusCredits: 1500000,
    globalDamageMult: 1.5,
    perkKo: '문명 항성계 종합 철거 자격. 초공간 우회도로 건설기 임차 계약 체결.',
  },
  {
    level: 10,
    xpRequired: 24_900,
    rank: 'director',
    unlocksTier: null,
    promotionBonusCredits: 250_000_000,
    globalDamageMult: 1.6,
    perkKo: '이사회 참석권(발언권 없음). 전 장비 피해 누적 +60%.',
  },
  {
    level: 11,
    xpRequired: 36300,
    rank: 'president',
    unlocksTier: 6,
    promotionBonusCredits: 4500000000,
    globalDamageMult: 1.7,
    perkKo: '은하 철거 자격. 특1종 중장비 운용 개시.',
  },
  {
    level: 12,
    xpRequired: 44800,
    rank: 'president',
    unlocksTier: null,
    promotionBonusCredits: 4500000000,
    globalDamageMult: 1.8,
    perkKo: '초공간 도로공사 사장 취임. 더 철거할 것이 남아 있다면 그것은 사장님의 결재 사항이다.',
  },
  {
    level: 13, xpRequired: 60900, rank: 'chairman', unlocksTier: 7,
    promotionBonusCredits: 36000000000, globalDamageMult: 1.9,
    perkKo: '은하단 철거권. 은하 사이 가스도 과세 대상에 포함.',
  },
  {
    level: 14, xpRequired: 77000, rank: 'chairman', unlocksTier: null,
    promotionBonusCredits: 36000000000, globalDamageMult: 2,
    perkKo: '충돌 은하단 정리 권한 배정. 추돌 사고 과실 판정은 철거 뒤로 미룬다.',
  },
  {
    level: 15, xpRequired: 98000, rank: 'architect', unlocksTier: 8,
    promotionBonusCredits: 300000000000, globalDamageMult: 2.1,
    perkKo: '우주 필라멘트 수주 자격.',
  },
  {
    level: 16, xpRequired: 118300, rank: 'architect', unlocksTier: null,
    promotionBonusCredits: 300000000000, globalDamageMult: 2.2,
    perkKo: '초거대 공동 외벽을 독립 필지로 수주 가능. 빈 공간의 공실 서류는 생략한다.',
  },
  {
    level: 17, xpRequired: 148400, rank: 'architect', unlocksTier: 9,
    promotionBonusCredits: 2250000000000, globalDamageMult: 2.3,
    perkKo: '시공간 이상체 수주 자격 및 경계면 개방 허가. 안팎 구분은 현장 재량.',
  },
  {
    level: 18, xpRequired: 177800, rank: 'architect', unlocksTier: null,
    promotionBonusCredits: 2250000000000, globalDamageMult: 2.4,
    perkKo: '우주끈 매듭 봉인 해제 권한 배정. 초기 우주 하자 보수 청구는 기각됨.',
  },
  {
    level: 19, xpRequired: 221200, rank: 'multiverse_ceo', unlocksTier: 10,
    promotionBonusCredits: 18000000000000, globalDamageMult: 2.5,
    perkKo: '다중우주 수주권. 평행 본사의 항의 공문은 자동 반려.',
  },
  {
    level: 20, xpRequired: 325000, rank: 'multiverse_ceo', unlocksTier: null,
    promotionBonusCredits: 18000000000000, globalDamageMult: 2.6,
    perkKo: '기록 우주 폐기 및 최종 결재권 위임. 이제 남은 서류는 전부 귀하의 서명란으로 온다.',
  },
] as const;

export const MAX_LICENSE_LEVEL = LICENSE_LEVELS.length;

export function getLicenseLevelDef(level: number): LicenseLevelDef {
  const clamped = Math.max(1, Math.min(MAX_LICENSE_LEVEL, Math.floor(level)));
  return LICENSE_LEVELS[clamped - 1] as LicenseLevelDef;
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
  if (!Number.isFinite(n) || n >= 1e307) return 1e307;
  if (n < 100) return Math.round(n);
  const mag = Math.pow(10, Math.floor(Math.log10(n)) - 1);
  return Math.round(n / mag) * mag;
}

export interface UpgradeCost {
  credits: number;
  resource: { category: MaterialCategory; amount: number } | null;
}

/** 현재 레벨에서 다음 레벨로 올리는 가격. 이미 최고 레벨이면 null */
export function getUpgradeCost(id: string, currentLevel: number): UpgradeCost | null {
  const entry = UPGRADE_BY_ID[id];
  if (!entry) throw new Error(`[upgrades] 알 수 없는 업그레이드: ${id}`);
  if (currentLevel >= Math.min(9999, entry.maxLevel)) return null;
  return curveCost(entry.cost, currentLevel);
}
export function curveCost(c: UpgradeCostCurve, currentLevel: number): UpgradeCost {
  const factor = c.cosmic && currentLevel >= c.cosmic.fromLevel ? c.cosmic.creditMult : 1;
  const credits = round2(c.baseCredits * Math.pow(c.creditGrowth, currentLevel) * factor);
  let resource: UpgradeCost['resource'] = null;
  if (c.resource && currentLevel >= c.resource.fromLevel) {
    resource = {
      category: c.resource.category,
      amount: Math.min(1e307, Math.ceil(c.resource.base * Math.pow(c.resource.growth, currentLevel - c.resource.fromLevel))),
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
  cap?: number;
  sourceTool: ToolId;
  sourceUpgradeId: string;
  targetTool: ToolId;
  stat: ToolStatKey;
  mode: 'mul_pct' | 'mul_factor' | 'add' | 'inherit_power' | 'inherit_carry';
  perLevel: number;
  labelKo: string;
}

export const TOOL_SYNERGIES: readonly ToolSynergyDef[] = [
  ...buildTagSynergies(),
  { sourceTool: 'pickaxe', sourceUpgradeId: 'pickaxe_carry', targetTool: 'nanite_swarm', stat: 'aoeRadius', mode: 'add', perLevel: .05, labelKo: '공용 규격 부품 연동' },
  { sourceTool: 'drill', sourceUpgradeId: 'drill_power', targetTool: 'orbital_laser', stat: 'power', mode: 'mul_pct', perLevel: .008, labelKo: '공용 규격 부품 연동' },
  { sourceTool: 'drill', sourceUpgradeId: 'drill_depth', targetTool: 'orbital_laser', stat: 'pierceDepth', mode: 'add', perLevel: .4, labelKo: '공용 규격 부품 연동' },
  { sourceTool: 'seismic_thumper', sourceUpgradeId: 'seismic_aoe_radius', targetTool: 'orbital_laser', stat: 'beamRadius', mode: 'add', perLevel: .08, labelKo: '공용 규격 부품 연동' },
  { sourceTool: 'seismic_thumper', sourceUpgradeId: 'seismic_cost_mult', targetTool: 'orbital_laser', stat: 'costMult', mode: 'mul_factor', perLevel: .985, labelKo: '공용 규격 부품 연동' },
  { sourceTool: 'bomb', sourceUpgradeId: 'bomb_chain', targetTool: 'singularity_crusher', stat: 'armorPiercePct', mode: 'add', perLevel: .004, labelKo: '공용 규격 부품 연동' },
  { sourceTool: 'singularity_crusher', sourceUpgradeId: 'crusher_power', targetTool: 'hyperspace_bypass', stat: 'power', mode: 'mul_pct', perLevel: .015, labelKo: '공용 규격 부품 연동' },
  { sourceTool: 'singularity_crusher', sourceUpgradeId: 'crusher_cooldown', targetTool: 'hyperspace_bypass', stat: 'cooldownSec', mode: 'mul_factor', perLevel: .985, labelKo: '공용 규격 부품 연동' },
  { sourceTool: 'singularity_crusher', sourceUpgradeId: 'crusher_pierce', targetTool: 'hyperspace_bypass', stat: 'yieldMult', mode: 'add', perLevel: .008, labelKo: '공용 규격 부품 연동' },
  { sourceTool: 'cryo_tower', sourceUpgradeId: 'cryo_rate', targetTool: 'dyson_cooler', stat: 'coolingKps', mode: 'mul_pct', perLevel: .02, labelKo: '공용 규격 부품 연동' },
  { sourceTool: 'cryo_tower', sourceUpgradeId: 'cryo_range', targetTool: 'dyson_cooler', stat: 'auraRadius', mode: 'add', perLevel: .15, labelKo: '공용 규격 부품 연동' },
  { sourceTool: 'cryo_tower', sourceUpgradeId: 'cryo_discount', targetTool: 'dyson_cooler', stat: 'costMult', mode: 'mul_factor', perLevel: .985, labelKo: '공용 규격 부품 연동' },
  { sourceTool: 'cryo_tower', sourceUpgradeId: 'cryo_rate', targetTool: 'cryo_bomb', stat: 'freezeDurationSec', mode: 'add', perLevel: .5, labelKo: '공용 규격 부품 연동' },
  // 곡괭이 → 외계인 노예 로봇 (위력·관통 직접 계승 + 타격 간격·이동 속도 부분 승계)
  { sourceTool: 'pickaxe', sourceUpgradeId: 'pickaxe_power', targetTool: 'slave_robot', stat: 'powerMult', mode: 'inherit_power', perLevel: 1, labelKo: '곡괭이 날 재연마 연동' },
  { sourceTool: 'pickaxe', sourceUpgradeId: 'pickaxe_carry', targetTool: 'slave_robot', stat: 'carryVoxels', mode: 'inherit_carry', perLevel: 1, labelKo: '곡괭이 관성 전달 연동' },
  { sourceTool: 'pickaxe', sourceUpgradeId: 'pickaxe_speed', targetTool: 'slave_robot', stat: 'swingIntervalSec', mode: 'mul_factor', perLevel: 0.997, labelKo: '곡괭이 손목 보호대 연동' },
  { sourceTool: 'pickaxe', sourceUpgradeId: 'pickaxe_speed', targetTool: 'slave_robot', stat: 'moveSpeed', mode: 'add', perLevel: 0.04, labelKo: '곡괭이 손목 보호대 연동' },
  // 노예 로봇 → 나노봇 군집 (위력·작동 주기·선별 수당·설치비 부분 승계)
  { sourceTool: 'slave_robot', sourceUpgradeId: 'robot_overclock', targetTool: 'nanite_swarm', stat: 'power', mode: 'mul_pct', perLevel: 0.02, labelKo: '로봇 동기 부여 회로 연동' },
  { sourceTool: 'slave_robot', sourceUpgradeId: 'robot_swing', targetTool: 'nanite_swarm', stat: 'pulseIntervalSec', mode: 'mul_factor', perLevel: 0.99, labelKo: '로봇 관절 윤활유 연동' },
  { sourceTool: 'slave_robot', sourceUpgradeId: 'robot_move', targetTool: 'nanite_swarm', stat: 'creditSharePct', mode: 'add', perLevel: 0.005, labelKo: '로봇 무한궤도 교체 연동' },
  { sourceTool: 'slave_robot', sourceUpgradeId: 'robot_discount', targetTool: 'nanite_swarm', stat: 'costMult', mode: 'mul_factor', perLevel: 0.985, labelKo: '로봇 파견 수수료 인하 연동' },
  // 드릴 → 지진파 타격기 · 궤도 채굴 레이저 (위력·반경·깊이·기절·주기/요금 승계)
  { sourceTool: 'drill', sourceUpgradeId: 'drill_power', targetTool: 'seismic_thumper', stat: 'power', mode: 'mul_pct', perLevel: 0.008, labelKo: '드릴 초경 비트 연동' },
  { sourceTool: 'drill', sourceUpgradeId: 'drill_radius', targetTool: 'seismic_thumper', stat: 'aoeRadius', mode: 'add', perLevel: 0.06, labelKo: '드릴 광폭 헤드 연동' },
  { sourceTool: 'drill', sourceUpgradeId: 'drill_depth', targetTool: 'seismic_thumper', stat: 'stunSec', mode: 'add', perLevel: 0.05, labelKo: '드릴 연장 로드 연동' },
  { sourceTool: 'drill', sourceUpgradeId: 'drill_cooldown', targetTool: 'seismic_thumper', stat: 'pulseIntervalSec', mode: 'mul_factor', perLevel: 0.992, labelKo: '드릴 고회전 모터 연동' },
  // 산업용 폭탄 → 극저온 폭탄 · 중력 파쇄기 · 초공간 우회도로 (위력·반경·동결·연쇄·사용료 승계)
  { sourceTool: 'bomb', sourceUpgradeId: 'bomb_power', targetTool: 'cryo_bomb', stat: 'power', mode: 'mul_pct', perLevel: 0.0025, labelKo: '폭탄 고성능 장약 연동' },
  { sourceTool: 'bomb', sourceUpgradeId: 'bomb_radius', targetTool: 'cryo_bomb', stat: 'aoeRadius', mode: 'add', perLevel: 0.015, labelKo: '폭탄 성형 작약 연동' },
  { sourceTool: 'bomb', sourceUpgradeId: 'bomb_max_armed', targetTool: 'cryo_bomb', stat: 'freezeDurationSec', mode: 'add', perLevel: 1, labelKo: '폭탄 다연발 기폭기 연동' },
  { sourceTool: 'bomb', sourceUpgradeId: 'bomb_chain', targetTool: 'cryo_bomb', stat: 'chainBonusPct', mode: 'add', perLevel: 0.01, labelKo: '폭탄 유폭 배선 연동' },
  { sourceTool: 'bomb', sourceUpgradeId: 'bomb_discount', targetTool: 'cryo_bomb', stat: 'costMult', mode: 'mul_factor', perLevel: 0.985, labelKo: '폭탄 대량 구매 연동' },
  { sourceTool: 'bomb', sourceUpgradeId: 'bomb_power', targetTool: 'singularity_crusher', stat: 'power', mode: 'mul_pct', perLevel: 0.008, labelKo: '폭탄 고성능 장약 연동' },
  { sourceTool: 'bomb', sourceUpgradeId: 'bomb_radius', targetTool: 'singularity_crusher', stat: 'aoeRadius', mode: 'add', perLevel: 0.06, labelKo: '폭탄 성형 작약 연동' },
  { sourceTool: 'bomb', sourceUpgradeId: 'bomb_discount', targetTool: 'singularity_crusher', stat: 'costMult', mode: 'mul_factor', perLevel: 0.985, labelKo: '폭탄 대량 구매 연동' },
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

function synergyStepDelta(syn: ToolSynergyDef): string {
  const meta = SYNERGY_STAT_KO[syn.stat];
  if (syn.mode === 'inherit_power') return '위력 직접 계승';
  if (syn.mode === 'inherit_carry') return '관통 칸 직접 계승';
  if (syn.mode === 'mul_pct') return `+${fmtNum(syn.perLevel * 100)}%`;
  if (syn.mode === 'mul_factor') return `-${fmtNum((1 - syn.perLevel) * 100)}%`;
  if (meta?.isPctPoint) return `+${fmtNum(syn.perLevel * 100)}%p`;
  return `+${fmtNum(syn.perLevel)}${meta?.unit ?? ''}`;
}

function synergyStepSummary(syn: ToolSynergyDef): string {
  if (syn.mode === 'inherit_power' || syn.mode === 'inherit_carry') return synergyStepDelta(syn);
  return `단계당 ${synergyStatLabel(syn)} ${synergyStepDelta(syn)}`;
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

export interface ToolSynergyView {
  def: ToolSynergyDef;
  sourceNameKo: string;
  upgradeNameKo: string;
  sourceLevel: number;
  active: boolean;
  shortTextKo: string;
  detailTextKo: string;
}

export function getToolSynergiesFor(
  toolId: ToolId,
  levels: UpgradeLevels,
): ToolSynergyView[] {
  return TOOL_SYNERGIES.filter((s) => s.targetTool === toolId).map((def) => {
    const sourceTool = TOOL_BY_ID[def.sourceTool];
    const sourceNameKo = sourceTool.nameKo;
    const upgradeNameKo = sourceTool.upgrades.find((u) => u.id === def.sourceUpgradeId)?.nameKo ?? def.labelKo;
    const sourceLevel = Math.min(def.cap ?? Infinity, levelOf(levels, def.sourceUpgradeId));
    const meta = SYNERGY_STAT_KO[def.stat];
    const label = synergyStatLabel(def);
    const active = def.mode === 'inherit_power' || def.mode === 'inherit_carry' || sourceLevel > 0;
    let shortTextKo: string;
    let detailTextKo: string;
    if (def.mode === 'inherit_power') {
      const srcPower = getToolStat(def.sourceTool, 'power', levels) ?? 1;
      const mult = getToolStat(toolId, def.stat, levels) ?? 1;
      const totalPower = getToolStrikeStats(toolId, levels).power;
      const exact = Math.abs(srcPower - Math.round(srcPower)) < 1e-6 && srcPower < 1e5 && totalPower < 1e5;
      const eq = exact ? '=' : '≈';
      shortTextKo = `위력 ${formatHp(totalPower)}`;
      detailTextKo = `${upgradeNameKo} (Lv.${sourceLevel}): ${sourceNameKo} 위력 ${formatHp(srcPower)} × ${fmtNum(mult)}배 ${eq} ${formatHp(totalPower)}`;
    } else if (def.mode === 'inherit_carry') {
      const carry = getToolStrikeStats(toolId, levels).carryVoxels;
      shortTextKo = `관통 ${carry}칸`;
      detailTextKo = `${upgradeNameKo} (Lv.${sourceLevel}): 관통 ${carry}칸 그대로 적용`;
    } else if (sourceLevel <= 0) {
      shortTextKo = `${label} —`;
      detailTextKo = `${upgradeNameKo} (미개조): ${synergyStepSummary(def)}`;
    } else {
      let valueText: string;
      if (def.mode === 'mul_pct') valueText = `+${fmtNum(def.perLevel * sourceLevel * 100)}%`;
      else if (def.mode === 'mul_factor') valueText = `-${fmtNum((1 - Math.pow(def.perLevel, sourceLevel)) * 100)}%`;
      else if (meta?.isPctPoint) valueText = `+${fmtNum(def.perLevel * sourceLevel * 100)}%p`;
      else valueText = `+${fmtNum(def.perLevel * sourceLevel)}${meta?.unit ?? ''}`;
      shortTextKo = `${label} ${valueText}`;
      detailTextKo = `${upgradeNameKo} (Lv.${sourceLevel}): ${label} ${valueText} (단계당 ${synergyStepDelta(def)})`;
    }
    return { def, sourceNameKo, upgradeNameKo, sourceLevel, active, shortTextKo, detailTextKo };
  });
}

/** 장비의 현재 수치. 그 장비에 없는 스탯이면 undefined */
const statLinks = new Map<ToolId, Map<ToolStatKey, ToolSynergyDef[]>>();
for (const def of TOOL_SYNERGIES) {
  if (def.mode === 'inherit_power' || def.mode === 'inherit_carry') continue;
  const links = statLinks.get(def.targetTool) ?? new Map<ToolStatKey, ToolSynergyDef[]>();
  statLinks.set(def.targetTool, links);
  const group = links.get(def.stat) ?? [];
  group.push(def);
  links.set(def.stat, group);
}
export function getToolStat(toolId: ToolId, stat: ToolStatKey, levels: UpgradeLevels): number | undefined {
  const tool = TOOL_BY_ID[toolId];
  const base = tool.baseStats[stat];
  if (base === undefined) return undefined;
  let value = base;
  for (const up of tool.upgrades) {
    if (up.stat !== stat || up.id === 'beam_genome') continue;
    const lv = levelOf(levels, up.id);
    const early = Math.min(lv, up.late ? up.late.fromLevel - 1 : lv);
    value = applyLevel(value, up.mode, up.perLevel, early);
    if (up.late) value = applyLevel(value, up.mode, up.late.perLevel, lv - early);
  }
  if (stat === 'efficiencyMult') {
    if (toolId === 'cosmic_menagerie') return getToolStat('abduction_beam', stat, levels);
    value *= 1 + .06 * levelOf(levels, 'beam_genome');
  }
  if (toolId === 'nova_lance' && stat === 'depth') value += 4 * levelOf(levels, 'lance_reach');
  if (toolId === 'quasar_rig' && stat === 'advance') value += levelOf(levels, 'rig_reach');
  if (toolId === 'cosmic_menagerie' && stat === 'tetherRange') value += levelOf(levels, 'beam_radius');
  let additive = 0;
  for (const syn of statLinks.get(toolId)?.get(stat) ?? []) {
    const lv = Math.min(syn.cap ?? Infinity, levelOf(levels, syn.sourceUpgradeId));
    if (lv <= 0) continue;
    if (tool.era === 'cosmic' && syn.mode === 'mul_pct') additive += syn.perLevel * lv;
    else if (syn.mode === 'mul_pct') value *= 1 + syn.perLevel * lv;
    else if (syn.mode === 'mul_factor') value *= Math.pow(syn.perLevel, lv);
    else value += syn.perLevel * lv;
  }
  if (tool.era === 'cosmic') {
    value *= 1 + (stat === 'tetherPower' ? Math.min(.25, additive) : additive);
    if (stat === 'tetherPower') value *= 1 + .04 * levelOf(levels, 'beam_cooldown');
    if (stat === 'armorPiercePct') value = Math.min(.18, value);
    if (stat === 'aftershockPct') value = Math.min(1.2, value);
    if (stat === 'swingsPerSec') value = Math.min(base / .45, value);
    if (stat === 'pulseIntervalSec' || stat === 'chargeSec') value = Math.max(base * .45, value);
  }
  if (stat === 'yieldMult') value = Math.min(1, value);
  return value;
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
