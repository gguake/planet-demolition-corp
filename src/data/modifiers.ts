/**
 * modifiers.ts — 계약 특약 (수주 게시판 카드에 붙는 "현장 여건" 꼬리표)
 *
 * 규칙
 * - 계약이 생성될 때 rollContractModifiers 로 0~2개의 특약을 뽑아 카드에 붙인다.
 * - 특약은 그 계약 한 건에만 적용되고, 여러 개면 배율은 곱하고 온도 보정은 더한다.
 * - `positive` 는 카드 색을 정하는 표시일 뿐이다. 불리한 특약에는 반드시 보상이 딸려 있다.
 *   (은하 하도급법 제42조: "고생에는 수당이 따른다. 수당의 크기는 발주처가 정한다.")
 *
 * 수치 규약
 * - hpMult        : 현장 복셀 체력 배율
 * - rewardMult    : 계약 완료 보상 배율
 * - xpMult        : 이번 계약의 면허 경험치 배율
 * - valueMult     : 복셀 매각가 배율
 * - tempOffsetK   : 현장 기준 온도(ambientTempK)에 더하는 값 (K)
 * - reheatMult    : 냉각이 멈췄을 때 기준 온도로 되돌아가는 속도 배율
 * - nativeSpawnMult : 토착 외계인 수 배율
 * - slagRateMult  : 야생 암석 포식자의 광재 배설 빈도 배율 (배설 간격을 이 값으로 나눈다)
 * - costMult      : 소모품·투하 비용 배율
 */

export const CONTRACT_MODIFIER_IDS = [
  'dense_crust',
  'thermal_surge',
  'rich_veins',
  'rush_order',
  'alien_sanctuary',
  'union_audit',
  'slag_infestation',
  'low_budget',
  'quantum_flux',
  'superheated_core',
] as const;

export type ContractModifierId = (typeof CONTRACT_MODIFIER_IDS)[number];

export interface ContractModifierEffects {
  hpMult?: number;
  rewardMult?: number;
  xpMult?: number;
  valueMult?: number;
  tempOffsetK?: number;
  reheatMult?: number;
  nativeSpawnMult?: number;
  slagRateMult?: number;
  costMult?: number;
}

export interface ContractModifierDef {
  id: ContractModifierId;
  nameKo: string;
  descKo: string;
  glyph: string;
  /** true 면 유리한 특약(초록 꼬리표), false 면 불리하지만 수당이 붙는 특약(주황 꼬리표) */
  positive: boolean;
  /** 이 우주 등급 이상의 계약에만 붙는다 */
  minTier: number;
  effects: ContractModifierEffects;
}

export const CONTRACT_MODIFIERS: readonly ContractModifierDef[] = [
  {
    id: 'dense_crust',
    nameKo: '고밀도 지각',
    descKo:
      '지질 조사서 비고란에 "생각보다 안 깨짐" 한 줄만 적혀 올라온 현장. 조사원은 곡괭이 날이 나가자마자 철수했다. 복셀 체력 +35%, 완료 보상 +25%.',
    glyph: '🧱',
    positive: false,
    minTier: 1,
    effects: { hpMult: 1.35, rewardMult: 1.25 },
  },
  {
    id: 'thermal_surge',
    nameKo: '열 급등 주의보',
    descKo:
      '인근 항성이 사전 공지도 없이 출력을 높여 버렸다. 항의 공문을 보냈더니 "정기 시운전 중"이라는 자동 회신만 왔다. 기준 온도 +80 K, 재가열 속도 +40%, 완료 보상 +20%.',
    glyph: '🌡️',
    positive: false,
    minTier: 2,
    effects: { tempOffsetK: 80, reheatMult: 1.4, rewardMult: 1.2 },
  },
  {
    id: 'rich_veins',
    nameKo: '노다지 광맥',
    descKo:
      '발주처가 자원 매장량을 대폭 축소 기재한 현장. 정정 신고는 서로 모른 척하기로 원만한 구두 합의를 마쳤다. 복셀 매각가 +35%.',
    glyph: '💎',
    positive: true,
    minTier: 1,
    effects: { valueMult: 1.35 },
  },
  {
    id: 'rush_order',
    nameKo: '급행 발주',
    descKo:
      '담당 주무관 연차 전날 오후 5시 50분에 내려온 긴급 발주. 공문 하단에 "금일 중 처리 요망"이 붉은 글씨로 세 번 찍혀 있다. 완료 보상 +30%, 면허 경험치 +10%, 긴급 용달비로 소모품 비용 +20%.',
    glyph: '⏩',
    positive: true,
    minTier: 1,
    effects: { rewardMult: 1.3, xpMult: 1.1, costMult: 1.2 },
  },
  {
    id: 'alien_sanctuary',
    nameKo: '야생생물 보호구역',
    descKo:
      '철거 구역인 동시에 생태 보호구역으로 중복 고시된 현장. 두 공문 모두 같은 날 같은 팀장 결재로 나갔다. 토착 외계인 2배, 면허 경험치 +20%.',
    glyph: '🦎',
    positive: true,
    minTier: 2,
    effects: { nativeSpawnMult: 2, xpMult: 1.2 },
  },
  {
    id: 'union_audit',
    nameKo: '노조 입회 감사',
    descKo:
      '자동인형 노조 참관인이 현장에 상주하며 폭탄 한 발 쓸 때마다 영수증과 지출 품의서를 요구한다. 소모품·투하 비용 +35%, 참관 보고서 가점으로 면허 경험치 +30%.',
    glyph: '📢',
    positive: false,
    minTier: 2,
    effects: { costMult: 1.35, xpMult: 1.3 },
  },
  {
    id: 'slag_infestation',
    nameKo: '광재 범람',
    descKo:
      '야생 암석 포식자 산란기와 공사 일정이 정면으로 겹쳤다. 바닥이 단단하기만 하고 돈 안 되는 배설물로 채워지고 있다. 광재 배설 빈도 2.5배, 토착 외계인 +25%, 완료 보상 +20%.',
    glyph: '💩',
    positive: false,
    minTier: 2,
    effects: { slagRateMult: 2.5, nativeSpawnMult: 1.25, rewardMult: 1.2 },
  },
  {
    id: 'low_budget',
    nameKo: '저예산 현장',
    descKo:
      '연말 불용 예산을 긁어모아 발주한 알뜰 계약. 긁어모은 액수가 민망한 수준이라 완료 보상 -25%. 대신 본사 창고 떨이 자재를 넘겨받아 소모품 비용 -30%, 면허 경험치 +10%.',
    glyph: '💰',
    positive: false,
    minTier: 1,
    effects: { rewardMult: 0.75, costMult: 0.7, xpMult: 1.1 },
  },
  {
    id: 'quantum_flux',
    nameKo: '양자 요동 구역',
    descKo:
      '깨뜨려 보기 전까지는 단가도 경도도 확정되지 않는 현장. 감정평가사는 한참 고민하다 평가란에 "대체로 비쌈"이라고 적었다. 복셀 매각가 +20%, 면허 경험치 +25%, 복셀 체력 +15%.',
    glyph: '🌀',
    positive: true,
    minTier: 4,
    effects: { valueMult: 1.2, xpMult: 1.25, hpMult: 1.15 },
  },
  {
    id: 'superheated_core',
    nameKo: '과열 중심핵',
    descKo:
      '중심핵이 설계 허용 온도를 한참 넘겼으나, 천체에 설계자가 있을 리 없으므로 하자 보수는 불가하다. 기준 온도 +400 K, 재가열 속도 +80%, 복셀 체력 +20%, 위험 수당으로 완료 보상 +50%.',
    glyph: '☢️',
    positive: false,
    minTier: 3,
    effects: { tempOffsetK: 400, reheatMult: 1.8, hpMult: 1.2, rewardMult: 1.5 },
  },
] as const;

export const CONTRACT_MODIFIER_BY_ID: Readonly<Record<ContractModifierId, ContractModifierDef>> = Object.fromEntries(
  CONTRACT_MODIFIERS.map((m) => [m.id, m]),
) as Record<ContractModifierId, ContractModifierDef>;

/** 계약 한 건에 붙을 수 있는 특약 최대 개수 */
export const MAX_MODIFIERS_PER_CONTRACT = 3;

/** count 를 생략했을 때 등급별 기본 특약 개수 (1~3등급 1개, 4~6등급 2개, 7등급 이상 3개) */
export function getDefaultModifierCount(tier: number): number {
  if (tier >= 7) return 3;
  if (tier >= 4) return 2;
  return 1;
}

/**
 * 계약에 붙을 특약을 뽑는다. 순수 함수이며 같은 rng 열이면 같은 결과가 나온다.
 * - minTier 가 맞는 특약 중에서 중복 없이 뽑는다.
 * - 후보가 모자라면 있는 만큼만 돌려준다. count 가 0 이하면 빈 배열이다.
 */
export function rollContractModifiers(tier: number, rng: () => number, count?: number): ContractModifierId[] {
  const want = Math.min(MAX_MODIFIERS_PER_CONTRACT, Math.max(0, Math.floor(count ?? getDefaultModifierCount(tier))));
  const pool: ContractModifierId[] = CONTRACT_MODIFIERS.filter((m) => m.minTier <= tier).map((m) => m.id);
  const picked: ContractModifierId[] = [];
  while (picked.length < want && pool.length > 0) {
    const idx = Math.min(pool.length - 1, Math.max(0, Math.floor(rng() * pool.length)));
    picked.push(...pool.splice(idx, 1));
  }
  return picked;
}

/** 특약 여러 개를 합친 결과. 배율은 전부 1, tempOffsetK 는 0 이 기본값이다. */
export type CombinedModifierEffects = Required<ContractModifierEffects>;

export function combineModifierEffects(ids: readonly ContractModifierId[]): CombinedModifierEffects {
  const out: CombinedModifierEffects = {
    hpMult: 1,
    rewardMult: 1,
    xpMult: 1,
    valueMult: 1,
    tempOffsetK: 0,
    reheatMult: 1,
    nativeSpawnMult: 1,
    slagRateMult: 1,
    costMult: 1,
  };
  for (const id of ids) {
    const e = CONTRACT_MODIFIER_BY_ID[id]?.effects;
    if (!e) continue;
    out.hpMult *= e.hpMult ?? 1;
    out.rewardMult *= e.rewardMult ?? 1;
    out.xpMult *= e.xpMult ?? 1;
    out.valueMult *= e.valueMult ?? 1;
    out.tempOffsetK += e.tempOffsetK ?? 0;
    out.reheatMult *= e.reheatMult ?? 1;
    out.nativeSpawnMult *= e.nativeSpawnMult ?? 1;
    out.slagRateMult *= e.slagRateMult ?? 1;
    out.costMult *= e.costMult ?? 1;
  }
  return out;
}
