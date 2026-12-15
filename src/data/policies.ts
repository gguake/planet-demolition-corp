/**
 * policies.ts — 사규 (본사 정책실에서 한 번 사면 영구 적용되는 경영 방침)
 *
 * 규칙
 * - 사규는 면허 등급이 unlockLicenseLevel 이상일 때 구매할 수 있고, 한 번 사면 끝이다 (단계 없음).
 * - 비용은 크레딧과, 있으면 자원(재질 분류 단위)이다.
 * - 효과는 getPolicyStats 로 합산한다. 합산 규칙은 CorporatePolicyEffects 의 각 항목 주석을 따른다.
 * - 면허 2급부터 19급까지 등급마다 정확히 1건씩 열린다.
 *
 * 문체: 사규는 언제나 직원을 위한 것처럼 쓰여 있다.
 */

import type { MaterialCategory } from './materials.ts';

export type PolicyCategory = 'operations' | 'cryo' | 'hr' | 'finance';

export const CORPORATE_POLICY_IDS = [
  'ergonomic_pickaxes',
  'overtime_act',
  'slag_recycling',
  'chain_detonation_manual',
  'alien_internship',
  'cryogenic_subsidy',
  'bulk_permit',
  'automated_payroll',
  'cryo_heat_recovery',
  'hazard_pay_waiver',
  'bureaucratic_bribe',
  'orbital_mirror_tax',
  'telemetry_monetization',
  'quantum_accounting',
  'hawking_patent',
  'void_insurance',
  'multiverse_charter',
  'eternal_archive_lease',
] as const;

export type CorporatePolicyId = (typeof CORPORATE_POLICY_IDS)[number];

export interface CorporatePolicyEffects {
  /** 전 장비·로봇·외계인 피해 배율 (곱) */
  damageMult?: number;
  /** 치명타 확률 가산 (합, 0~1) */
  critChance?: number;
  /** 치명타 피해 배율 가산 (합. 기본 배율 BASE_CRIT_MULT 에 더한다) */
  critMult?: number;
  /** 폭탄 연쇄 단계당 위력 보너스 가산 (합) */
  chainBonusAdd?: number;
  /** 냉각으로 뺀 열 1 K 당 현장 물가 지수 × 이 비율의 크레딧을 돌려받는다 (합) */
  cryoHeatToCreditsPct?: number;
  /** 냉각 하한 온도 배율 (곱, 1 미만이면 더 차갑게 내려간다) */
  freezeFloorMult?: number;
  /** 모든 냉각 수단의 냉각량 배율 (곱) */
  coolingMult?: number;
  /** 노예 로봇 타격 속도 배율 (곱) */
  robotSpeedMult?: number;
  /** 투하 외계인 작업 효율 배율 (곱) */
  alienEffMult?: number;
  /** 현장당 투하 가능 개체 수 가산 (합) */
  deployedCapAdd?: number;
  /** 수주 게시판 칸 수 가산 (합) */
  boardSlotsAdd?: number;
  /** 게시판 새로 고침 비용 배율 (곱) */
  rerollDiscountMult?: number;
  /** 광재(가치 0) 복셀 1칸을 부술 때 받는 크레딧 (합, 현장 물가 지수 적용 전) */
  slagCreditValue?: number;
  /** 소모품 비용 배율 (곱) */
  consumableCostMult?: number;
  /** 계약 완료 보상 배율 (곱) */
  contractRewardMult?: number;
  /** 면허 경험치 배율 (곱) */
  xpMult?: number;
  /** 복셀 매각가 배율 (곱) */
  voxelCreditMult?: number;
}

export interface CorporatePolicyDef {
  id: CorporatePolicyId;
  category: PolicyCategory;
  glyph: string;
  nameKo: string;
  /** 효과 설명 (수치 포함) */
  descKo: string;
  /** 사규 원문 발췌 */
  flavorKo: string;
  unlockLicenseLevel: number;
  creditCost: number;
  resourceCost?: { category: MaterialCategory; amount: number };
  effects: CorporatePolicyEffects;
}

export const POLICY_CATEGORY_META: Readonly<Record<PolicyCategory, { nameKo: string; glyph: string; colorHex: string }>> = {
  operations: { nameKo: '현장 운영', glyph: '⛏️', colorHex: '#f76b15' },
  cryo: { nameKo: '냉각·열관리', glyph: '🧊', colorHex: '#52e4f1' },
  hr: { nameKo: '인사·노무', glyph: '📇', colorHex: '#c9a8f0' },
  finance: { nameKo: '재무·대관', glyph: '🧾', colorHex: '#ffd76a' },
};

/** 사규가 하나도 없을 때의 치명타 피해 배율 */
export const BASE_CRIT_MULT = 2;

export const CORPORATE_POLICIES: readonly CorporatePolicyDef[] = [
  {
    id: 'ergonomic_pickaxes',
    category: 'operations',
    glyph: '⛏️',
    nameKo: '인체공학 곡괭이 보급 규정',
    descKo: '전 장비 피해 +10%, 치명타 확률 +4%.',
    flavorKo:
      '제1조. 곡괭이 자루에 인체공학적 손잡이 홈을 판다. 제2조. 홈은 은하 표준 손 규격을 따르며, 표준 손은 손가락이 여섯 개다. 제3조. 손가락 수가 맞지 않아 생기는 물집은 개인 적응 기간으로 본다.',
    unlockLicenseLevel: 2,
    creditCost: 250,
    effects: { damageMult: 1.1, critChance: 0.04 },
  },
  {
    id: 'overtime_act',
    category: 'operations',
    glyph: '🌙',
    nameKo: '자율 연장 근로 촉진법',
    descKo: '전 장비 피해 +15%, 노예 로봇 타격 속도 +10%.',
    flavorKo:
      '연장 근로는 전적으로 직원의 자유 의사에 따른다. 자유 의사 여부는 근태 전산망이 자동 판정하며, 시스템 가동 이래 단 한 건도 비자발로 판정된 바 없다.',
    unlockLicenseLevel: 3,
    creditCost: 900,
    resourceCost: { category: 'silicate', amount: 120 },
    effects: { damageMult: 1.15, robotSpeedMult: 1.1 },
  },
  {
    id: 'slag_recycling',
    category: 'finance',
    glyph: '♻️',
    nameKo: '광재 재활용 의무화 지침',
    descKo: '가치 0인 광재 복셀을 부술 때마다 6 Cr(현장 물가 지수 적용)을 받는다.',
    flavorKo:
      '암석 포식자의 배설물을 금일부로 "고밀도 재생 골재"로 재분류한다. 성분은 전과 동일하나 품목명이 바뀌었으므로 단가 책정에는 회계상 하자가 없다.',
    unlockLicenseLevel: 4,
    creditCost: 3000,
    resourceCost: { category: 'metal', amount: 80 },
    effects: { slagCreditValue: 6 },
  },
  {
    id: 'chain_detonation_manual',
    category: 'operations',
    glyph: '🧨',
    nameKo: '연쇄 발파 표준 작업서',
    descKo: '폭탄 연쇄 단계당 위력 보너스 +15%p.',
    flavorKo:
      '폭탄 옆에 폭탄을 배치하는 행위는 기존 안전 수칙 제7조 위반에 해당한다. 본 작업서는 제7조 자체를 삭제함으로써 현장의 안전 수칙 위반 건수를 0으로 만든다.',
    unlockLicenseLevel: 5,
    creditCost: 12_000,
    resourceCost: { category: 'volatile', amount: 150 },
    effects: { chainBonusAdd: 0.15 },
  },
  {
    id: 'alien_internship',
    category: 'hr',
    glyph: '🛸',
    nameKo: '외계 인력 체험형 인턴제',
    descKo: '투하 외계인 작업 효율 +20%, 현장당 투하 정원 +2.',
    flavorKo:
      '납치한 토착 개체를 "우주 토목 체험형 인턴"으로 전환 배치한다. 인턴십 기간은 현장 소멸 시까지이며, 수료증은 우편 발송 대상 주소지가 소멸하는 관계로 생략한다.',
    unlockLicenseLevel: 6,
    creditCost: 45_000,
    resourceCost: { category: 'carbon', amount: 200 },
    effects: { alienEffMult: 1.2, deployedCapAdd: 2 },
  },
  {
    id: 'cryogenic_subsidy',
    category: 'cryo',
    glyph: '🧊',
    nameKo: '극저온 설비 보조금 교부 요령',
    descKo: '모든 냉각 수단의 냉각량 +25%.',
    flavorKo:
      '현장 냉각 실적에 따라 설비 보조금을 지급한다. 실적 평가는 계측기 대신 현장 소장의 체감 진술서("입김이 언다" 이상)로 갈음한다.',
    unlockLicenseLevel: 7,
    creditCost: 160_000,
    resourceCost: { category: 'ice', amount: 300 },
    effects: { coolingMult: 1.25 },
  },
  {
    id: 'bulk_permit',
    category: 'finance',
    glyph: '📑',
    nameKo: '철거 허가 일괄 발급 특례',
    descKo: '수주 게시판 칸 +1, 게시판 새로 고침 비용 -25%.',
    flavorKo:
      '천체별 개별 인허가를 폐지하고 "해당 좌표 일대 전부"를 일괄 허가 대상으로 묶는다. 행정 처리 기간은 50년에서 도장 한 방으로 줄어든다.',
    unlockLicenseLevel: 8,
    creditCost: 600_000,
    resourceCost: { category: 'civilization', amount: 60 },
    effects: { boardSlotsAdd: 1, rerollDiscountMult: 0.75 },
  },
  {
    id: 'automated_payroll',
    category: 'hr',
    glyph: '🤖',
    nameKo: '급여 자동화 시스템 운영 규칙',
    descKo: '노예 로봇 타격 속도 +20%.',
    flavorKo:
      '로봇 급여 이체를 전면 자동화한다. 매월 25일 정각에 정확히 0 크레딧이 전 자동인형 계좌로 송금되며, 급여 명세서가 꼬박꼬박 발행된다는 점에서 복지 만족도가 상승한 것으로 보고되었다.',
    unlockLicenseLevel: 9,
    creditCost: 2_000_000,
    resourceCost: { category: 'metal', amount: 600 },
    effects: { robotSpeedMult: 1.2 },
  },
  {
    id: 'cryo_heat_recovery',
    category: 'cryo',
    glyph: '♨️',
    nameKo: '폐열 회수 및 판매 규정',
    descKo: '냉각으로 뺀 열 1 K 마다 현장 물가 지수 × 4% 의 크레딧을 받는다.',
    flavorKo:
      '냉각 과정에서 뽑아낸 폐열은 당사 귀속 자산으로 인근 문명에 난방용으로 유상 공급한다. 단, 해당 문명이 다음 분기 철거 예정지에 속할 경우 반드시 선불 결제를 원칙으로 한다.',
    unlockLicenseLevel: 10,
    creditCost: 7_000_000,
    resourceCost: { category: 'plasma', amount: 250 },
    effects: { cryoHeatToCreditsPct: 0.04 },
  },
  {
    id: 'hazard_pay_waiver',
    category: 'hr',
    glyph: '📝',
    nameKo: '위험 수당 포기 각서 일괄 징구',
    descKo: '소모품 비용 -20%, 치명타 확률 +3%.',
    flavorKo:
      '본인은 유폭, 급속 동결, 기화 및 사건의 지평선 추락을 통상적인 사무 환경으로 인지하고 위험 수당을 자진 반납한다. 입사 서류에 이미 날인된 필체가 본인 것과 다른 사유는 인쇄소 사정이다.',
    unlockLicenseLevel: 11,
    creditCost: 4250000000,
    resourceCost: { category: 'volatile', amount: 800 },
    effects: { consumableCostMult: 0.8, critChance: 0.03 },
  },
  {
    id: 'bureaucratic_bribe',
    category: 'finance',
    glyph: '💼',
    nameKo: '대관 업무 협조비 집행 기준',
    descKo: '계약 완료 보상 +15%, 게시판 새로 고침 비용 -20%.',
    flavorKo:
      '품의서 작성 시 "뇌물"이라는 비표준어 사용을 금한다. "급행 협조비", "행정 윤활유", "담당자 격려금" 중 택일하되, 영수증을 요구해 상대의 마음을 불편하게 하지 않는다.',
    unlockLicenseLevel: 12,
    creditCost: 15300000000,
    resourceCost: { category: 'civilization', amount: 400 },
    effects: { contractRewardMult: 1.15, rerollDiscountMult: 0.8 },
  },
  {
    id: 'orbital_mirror_tax',
    category: 'cryo',
    glyph: '🔭',
    nameKo: '궤도 차광 거울 일조세 징수 조례',
    descKo: '냉각 하한 온도 -30%, 냉각량 +15%.',
    flavorKo:
      '현장 상공에 초대형 차광 거울을 전개하고, 그늘이 드리운 현지 주민에게 "직사광선 차단 편익세"를 부과한다. 주민이 없는 천체에서는 세수만 빠지고 거울의 냉각 효과만 알뜰히 챙긴다.',
    unlockLicenseLevel: 13,
    creditCost: 275200000000,
    resourceCost: { category: 'ice', amount: 2500 },
    effects: { freezeFloorMult: 0.7, coolingMult: 1.15 },
  },
  {
    id: 'telemetry_monetization',
    category: 'finance',
    glyph: '📡',
    nameKo: '현장 원격 측정 자료 판매 방침',
    descKo: '복셀 매각가 +15%, 면허 경험치 +10%.',
    flavorKo:
      '천체가 조각나는 전 과정의 계측 데이터를 학계에 유상 제공한다. 학계는 멀쩡한 천체에는 연구비가 없다며 외면했으나, 사라지는 천체 데이터에는 예산을 아낌없이 풀었다.',
    unlockLicenseLevel: 14,
    creditCost: 1032000000000,
    resourceCost: { category: 'exotic', amount: 300 },
    effects: { voxelCreditMult: 1.15, xpMult: 1.1 },
  },
  {
    id: 'quantum_accounting',
    category: 'finance',
    glyph: '🧮',
    nameKo: '양자 복식 부기 도입안',
    descKo: '치명타 확률 +5%, 치명타 피해 배율 +0.5, 복셀 매각가 +10%.',
    flavorKo:
      '회계 장부는 국세청 감사관이 펼치기 전까지 흑자와 적자가 중첩된 상태로 보관한다. 관측 행위가 재무 상태를 확정하므로, 분식 회계 여부의 책임은 장부를 열어 본 감사관에게 귀속된다.',
    unlockLicenseLevel: 15,
    creditCost: 9450000000000,
    resourceCost: { category: 'exotic', amount: 900 },
    effects: { critChance: 0.05, critMult: 0.5, voxelCreditMult: 1.1 },
  },
  {
    id: 'hawking_patent',
    category: 'cryo',
    glyph: '🕳️',
    nameKo: '호킹 복사 특허 출원 및 사용료 청구',
    descKo: '냉각 하한 온도 -50%, 냉각으로 뺀 열 1 K 마다 현장 물가 지수 × 6% 의 크레딧 추가.',
    flavorKo:
      '블랙홀의 열복사 현상을 당사 독자 기술로 특허 출원한다. 선행 기술 보유자(우주)가 이의 신청 기한 내에 서류를 내지 않았으므로, 이후 증발하는 모든 블랙홀에 정당하게 로열티를 청구한다.',
    unlockLicenseLevel: 16,
    creditCost: 33600000000000,
    resourceCost: { category: 'exotic', amount: 2500 },
    effects: { freezeFloorMult: 0.5, cryoHeatToCreditsPct: 0.06 },
  },
  {
    id: 'void_insurance',
    category: 'hr',
    glyph: '☂️',
    nameKo: '공허 종합 보험 단체 가입',
    descKo: '소모품 비용 -25%, 계약 완료 보상 +10%, 투하 외계인 작업 효율 +15%.',
    flavorKo:
      '"아무것도 남아 있지 않음"으로 인한 영업 손실을 보장받는 단체 보험에 가입한다. 철거를 완수한 현장은 필연적으로 아무것도 남지 않으므로, 준공할 때마다 합법적으로 보험금을 수령한다. 보험사 약관팀은 아직 눈치채지 못했다.',
    unlockLicenseLevel: 17,
    creditCost: 276000000000000,
    resourceCost: { category: 'plasma', amount: 6000 },
    effects: { consumableCostMult: 0.75, contractRewardMult: 1.1, alienEffMult: 1.15 },
  },
  {
    id: 'multiverse_charter',
    category: 'operations',
    glyph: '🌌',
    nameKo: '다중우주 법인 설립 정관',
    descKo: '전 장비 피해 +25%, 수주 게시판 칸 +1, 현장당 투하 정원 +2.',
    flavorKo:
      '제1조. 당사는 관측 가능한 모든 평행우주에 본점을 둔다. 제2조. 특정 우주의 조세법이나 노동법이 당사에 불리할 경우, 본점은 애초에 그 우주에 없었던 것으로 간주한다. 제3조. 제2조는 소급 적용한다.',
    unlockLicenseLevel: 18,
    creditCost: 1012000000000000,
    resourceCost: { category: 'exotic', amount: 9000 },
    effects: { damageMult: 1.25, boardSlotsAdd: 1, deployedCapAdd: 2 },
  },
  {
    id: 'eternal_archive_lease',
    category: 'hr',
    glyph: '🗄️',
    nameKo: '영구 기록 보관소 임차 계약',
    descKo: '면허 경험치 +25%, 치명타 피해 배율 +0.5, 치명타 확률 +3%.',
    flavorKo:
      '철거 완료된 모든 천체의 서류철을 우주의 열죽음 이후까지 영구 보존하는 보관소를 임차한다. 임대인은 보관소 좌표를 끝내 함구했으며, 다음 분기 철거 수주 목록과 대조하지 말라는 특약을 넣었다.',
    unlockLicenseLevel: 19,
    creditCost: 13600000000000000,
    resourceCost: { category: 'civilization', amount: 5000 },
    effects: { xpMult: 1.25, critMult: 0.5, critChance: 0.03 },
  },
] as const;

export const POLICY_BY_ID: Readonly<Record<CorporatePolicyId, CorporatePolicyDef>> = Object.fromEntries(
  CORPORATE_POLICIES.map((p) => [p.id, p]),
) as Record<CorporatePolicyId, CorporatePolicyDef>;

/** 보유 사규를 전부 합친 결과. 배율은 1, 가산 항목은 0 이 기본값이다 (critMult 만 BASE_CRIT_MULT). */
export interface PolicyStats {
  damageMult: number;
  critChance: number;
  /** 최종 치명타 피해 배율 (BASE_CRIT_MULT + 사규 가산) */
  critMult: number;
  chainBonusAdd: number;
  cryoHeatToCreditsPct: number;
  freezeFloorMult: number;
  coolingMult: number;
  robotSpeedMult: number;
  alienEffMult: number;
  deployedCapAdd: number;
  boardSlotsAdd: number;
  rerollDiscountMult: number;
  slagCreditValue: number;
  consumableCostMult: number;
  contractRewardMult: number;
  xpMult: number;
  voxelCreditMult: number;
  /** 유효한 보유 사규 수 (중복·모르는 ID 제외) */
  ownedCount: number;
}

/**
 * 보유 사규 ID 목록에서 최종 수치를 계산한다. 순수 함수.
 * 저장 파일에서 온 문자열을 그대로 받으므로 모르는 ID 와 중복은 조용히 무시한다.
 */
export function getPolicyStats(ownedIds: readonly string[]): PolicyStats {
  const out: PolicyStats = {
    damageMult: 1,
    critChance: 0,
    critMult: BASE_CRIT_MULT,
    chainBonusAdd: 0,
    cryoHeatToCreditsPct: 0,
    freezeFloorMult: 1,
    coolingMult: 1,
    robotSpeedMult: 1,
    alienEffMult: 1,
    deployedCapAdd: 0,
    boardSlotsAdd: 0,
    rerollDiscountMult: 1,
    slagCreditValue: 0,
    consumableCostMult: 1,
    contractRewardMult: 1,
    xpMult: 1,
    voxelCreditMult: 1,
    ownedCount: 0,
  };
  const seen = new Set<string>();
  for (const id of ownedIds) {
    if (seen.has(id)) continue;
    seen.add(id);
    const def = (POLICY_BY_ID as Readonly<Record<string, CorporatePolicyDef | undefined>>)[id];
    if (!def) continue;
    const e = def.effects;
    out.ownedCount += 1;
    out.damageMult *= e.damageMult ?? 1;
    out.critChance += e.critChance ?? 0;
    out.critMult += e.critMult ?? 0;
    out.chainBonusAdd += e.chainBonusAdd ?? 0;
    out.cryoHeatToCreditsPct += e.cryoHeatToCreditsPct ?? 0;
    out.freezeFloorMult *= e.freezeFloorMult ?? 1;
    out.coolingMult *= e.coolingMult ?? 1;
    out.robotSpeedMult *= e.robotSpeedMult ?? 1;
    out.alienEffMult *= e.alienEffMult ?? 1;
    out.deployedCapAdd += e.deployedCapAdd ?? 0;
    out.boardSlotsAdd += e.boardSlotsAdd ?? 0;
    out.rerollDiscountMult *= e.rerollDiscountMult ?? 1;
    out.slagCreditValue += e.slagCreditValue ?? 0;
    out.consumableCostMult *= e.consumableCostMult ?? 1;
    out.contractRewardMult *= e.contractRewardMult ?? 1;
    out.xpMult *= e.xpMult ?? 1;
    out.voxelCreditMult *= e.voxelCreditMult ?? 1;
  }
  out.critChance = Math.min(1, out.critChance);
  return out;
}
