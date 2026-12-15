/**
 * prestige.ts — 분사(分社)와 주주 특전
 *
 * 규칙
 * - 면허가 PRESTIGE_MIN_LICENSE_LEVEL 급 이상이면 "분사"를 결의할 수 있다.
 *   분사하면 크레딧·자원·장비 개조·면허·사규가 초기화되고, 실적에 따라 주식(株)을 받는다.
 * - 주식으로 주주 특전을 산다. 특전과 남은 주식은 분사를 거듭해도 유지된다.
 * - 분사 횟수 자체도 소소한 영구 보너스를 준다 (PRESTIGE_COUNT_BONUS_*).
 *
 * 특전 비용: n 단계 → n+1 단계 = ceil(baseShares × shareGrowth^n)
 * 특전 효과: 단계 × perLevel. 배율류(damageMult 등)는 1 + 합, 나머지는 합 그대로.
 */

export type PrestigeStat = 'damageMult' | 'creditMult' | 'xpMult' | 'coolingMult' | 'startCredits' | 'critChance';

export const PRESTIGE_PERK_IDS = [
  'share_power',
  'share_income',
  'share_xp',
  'share_cooling',
  'share_start',
  'share_crit',
] as const;

export type PrestigePerkId = (typeof PRESTIGE_PERK_IDS)[number];

export interface PrestigePerkDef {
  id: PrestigePerkId;
  glyph: string;
  nameKo: string;
  descKo: string;
  maxLevel: number;
  /** 1단계 가격 (주) */
  baseShares: number;
  /** 단계마다 가격에 곱하는 값 */
  shareGrowth: number;
  stat: PrestigeStat;
  /** 단계당 효과. 배율류는 가산 비율(0.08 = +8%), startCredits 는 크레딧, critChance 는 확률 */
  perLevel: number;
}

export const PRESTIGE_PERKS: readonly PrestigePerkDef[] = [
  {
    id: 'share_power',
    glyph: '💪',
    nameKo: '대주주 압력',
    descKo:
      '주주총회에서 "더 세게 내리칠 것"이 원안 가결됩니다. 의결 사항은 곡괭이 날에도 엄격히 적용됩니다. 단계당 전 장비 피해 +8%.',
    maxLevel: 25,
    baseShares: 2,
    shareGrowth: 1.32,
    stat: 'damageMult',
    perLevel: 0.08,
  },
  {
    id: 'share_income',
    glyph: '📈',
    nameKo: '배당 성향 조정',
    descKo:
      '주주 배당을 줄여 현장 영업비로 돌립니다. 소액 주주의 반발 발언은 의사록 정리 과정에서 단순 오타로 삭제됩니다. 단계당 복셀 매각가·계약 보상 +6%.',
    maxLevel: 25,
    baseShares: 2,
    shareGrowth: 1.34,
    stat: 'creditMult',
    perLevel: 0.06,
  },
  {
    id: 'share_xp',
    glyph: '🎓',
    nameKo: '경력 승계 특약',
    descKo:
      '이전 법인의 근속 연수를 신설 법인이 그대로 인정합니다. 까다로운 노사 협상을 거쳤으며, 양측 대표 모두 귀하였습니다. 단계당 면허 경험치 +7%.',
    maxLevel: 20,
    baseShares: 3,
    shareGrowth: 1.36,
    stat: 'xpMult',
    perLevel: 0.07,
  },
  {
    id: 'share_cooling',
    glyph: '❄️',
    nameKo: '냉각 설비 현물 출자',
    descKo:
      '주주들이 집에서 안 쓰던 냉장고를 자본금 대신 현물로 납입합니다. 회계법인 감정가란에는 "제법 시원함"이 기재됩니다. 단계당 모든 냉각량 +6%.',
    maxLevel: 15,
    baseShares: 3,
    shareGrowth: 1.4,
    stat: 'coolingMult',
    perLevel: 0.06,
  },
  {
    id: 'share_start',
    glyph: '🏦',
    nameKo: '설립 자본금 증액',
    descKo:
      '신설 법인이 빈손으로 출근하지 않도록 창업 자금을 넉넉히 꽂아 둡니다. 자금 출처는 직전 법인의 "행방불명된 금고"입니다. 단계당 분사 직후 시작 크레딧 +2,500.',
    maxLevel: 20,
    baseShares: 1,
    shareGrowth: 1.45,
    stat: 'startCredits',
    perLevel: 2500,
  },
  {
    id: 'share_crit',
    glyph: '🎯',
    nameKo: '급소 타격 자문 계약',
    descKo:
      '천체 구조역학 고문을 선임합니다. 자문 보고서는 매달 "정가운데를 치십시오" 한 줄뿐이지만 신기하게도 성과가 납니다. 단계당 치명타 확률 +1.5%.',
    maxLevel: 10,
    baseShares: 4,
    shareGrowth: 1.5,
    stat: 'critChance',
    perLevel: 0.015,
  },
] as const;

export const PRESTIGE_PERK_BY_ID: Readonly<Record<PrestigePerkId, PrestigePerkDef>> = Object.fromEntries(
  PRESTIGE_PERKS.map((p) => [p.id, p]),
) as Record<PrestigePerkId, PrestigePerkDef>;

/** 분사를 결의할 수 있는 최소 면허 등급 */
export const PRESTIGE_MIN_LICENSE_LEVEL = 10;
/** 분사 1회당 전 장비 피해·수익에 붙는 영구 가산 비율과 그 상한 */
export const PRESTIGE_COUNT_BONUS_PER = 0.05;
export const PRESTIGE_COUNT_BONUS_MAX = 1;

/** 분사 결의서 문구 */
export const SPIN_OFF_NOTICE = {
  titleKo: '분사 결의서',
  senderKo: '행성철거공사 임시 주주총회',
  bodyKo: [
    '이사회는 현 법인을 물적 분할하여 신설 법인 「행성철거공사 (제{n}기)」를 설립할 것을 결의합니다.',
    '신설 법인은 곡괭이 1자루와 수습 면허로 새 출발합니다. 기존 법인의 장비, 사규, 부채, 미납 과태료, 산더미 같은 민원 서류는 기존 법인에 깔끔히 남겨 두며, 기존 법인은 내일 철거 예정입니다.',
    '귀하에게는 그동안의 실적에 비례해 주식이 배정됩니다. 해당 주식은 어느 기수 법인에서도 유효합니다. 정관에 그렇게 못 박아 두었기 때문입니다.',
  ],
  confirmLabelKo: '분사 결의 (처음부터 다시)',
  cancelLabelKo: '안건 보류',
} as const;

/** 특전을 level → level+1 로 올리는 데 드는 주식. 최고 단계면 null */
export function getPrestigePerkCost(perkId: string, currentLevel: number): number | null {
  const perk = (PRESTIGE_PERK_BY_ID as Readonly<Record<string, PrestigePerkDef | undefined>>)[perkId];
  if (!perk) return null;
  const level = Math.max(0, Math.floor(currentLevel));
  if (level >= perk.maxLevel) return null;
  return Math.ceil(perk.baseShares * Math.pow(perk.shareGrowth, level));
}

/**
 * 지금 분사하면 받을 주식 수. 순수 함수.
 * - 면허가 PRESTIGE_MIN_LICENSE_LEVEL 급 미만이면 0.
 * - 면허 등급이 가장 큰 몫이고, 누적 수익(자릿수)·계약 수·파괴량·사규 수가 보탠다.
 *   전부 완만한 곡선이라 한 판을 길게 끌기보다 적당한 때 분사하는 편이 유리하다.
 */
export function calculateSpinOffShares(
  stats: { contractsCompleted: number; voxelsDestroyed: number; totalCreditsEarned: number },
  licenseLevel: number,
  policiesCount: number,
): number {
  if (!Number.isFinite(licenseLevel) || licenseLevel < PRESTIGE_MIN_LICENSE_LEVEL) return 0;
  const safe = (n: number): number => (Number.isFinite(n) && n > 0 ? n : 0);
  const fromLicense = 4 + Math.pow(licenseLevel - PRESTIGE_MIN_LICENSE_LEVEL, 1.5) * 2.2;
  const fromCredits = Math.max(0, Math.log10(1 + safe(stats.totalCreditsEarned)) - 6) * 1.5;
  const fromContracts = Math.sqrt(safe(stats.contractsCompleted)) * 0.5;
  const fromVoxels = Math.max(0, Math.log10(1 + safe(stats.voxelsDestroyed)) - 4.4) * 1.2;
  const fromPolicies = safe(policiesCount) * 0.5;
  return Math.max(1, Math.floor(fromLicense + fromCredits + fromContracts + fromVoxels + fromPolicies));
}

/** 주주 특전과 분사 횟수를 합친 결과 */
export interface PrestigeStats {
  damageMult: number;
  creditMult: number;
  xpMult: number;
  coolingMult: number;
  /** 분사 직후 지급되는 시작 크레딧 */
  startCredits: number;
  critChance: number;
}

/**
 * 특전 단계(저장 파일의 { perkId: level })와 분사 횟수에서 최종 수치를 계산한다. 순수 함수.
 * 모르는 ID 는 무시하고 단계는 0~maxLevel 로 자른다.
 */
export function getPrestigeStats(levels: Readonly<Record<string, number>>, prestigeCount: number): PrestigeStats {
  const sum: Record<PrestigeStat, number> = {
    damageMult: 0,
    creditMult: 0,
    xpMult: 0,
    coolingMult: 0,
    startCredits: 0,
    critChance: 0,
  };
  for (const perk of PRESTIGE_PERKS) {
    const raw = levels[perk.id];
    const level = Math.min(perk.maxLevel, Math.max(0, Math.floor(typeof raw === 'number' && Number.isFinite(raw) ? raw : 0)));
    sum[perk.stat] += level * perk.perLevel;
  }
  const count = Number.isFinite(prestigeCount) ? Math.max(0, Math.floor(prestigeCount)) : 0;
  const countBonus = Math.min(PRESTIGE_COUNT_BONUS_MAX, count * PRESTIGE_COUNT_BONUS_PER);
  return {
    damageMult: (1 + sum.damageMult) * (1 + countBonus),
    creditMult: (1 + sum.creditMult) * (1 + countBonus),
    xpMult: 1 + sum.xpMult,
    coolingMult: 1 + sum.coolingMult,
    startCredits: sum.startCredits,
    critChance: sum.critChance,
  };
}
