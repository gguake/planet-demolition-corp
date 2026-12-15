/**
 * achievements.ts — 공로 훈장 (인사 기록 카드 뒷면)
 *
 * 규칙
 * - 훈장은 누적 통계(metric)가 target 이상이 되면 "수령 가능"이 되고, 플레이어가 수령하면
 *   rewardCredits·rewardXp 를 한 번 받고 buff 가 영구 적용된다.
 * - rewardCredits 는 정액이다 (물가 지수 미적용). 후반 훈장일수록 금액 자체가 크다.
 * - buff 는 같은 stat 끼리 더한 뒤 1 을 더해 배율로 쓴다 (getAchievementBuffs).
 * - 훈장과 버프는 분사(prestige)해도 유지된다.
 *
 * metric 정의
 * - contractsCompleted  : 완료한 계약 수 (누적)
 * - voxelsDestroyed     : 부순 복셀 수 (누적)
 * - totalCreditsEarned  : 벌어들인 크레딧 총액 (누적, 지출 무관)
 * - maxChainDepth       : 한 번에 달성한 최대 폭탄 연쇄 단계
 * - aliensAbducted      : 납치한 외계인 수 (누적)
 * - policiesOwned       : 현재 보유 사규 수의 역대 최댓값
 * - maxLicenseLevel     : 도달한 최고 면허 등급
 * - prestige            : 분사 횟수
 * - slagDestroyed       : 부순 광재 복셀 수 (누적)
 * - traitsDiscovered    : 도감에 등록된 외계 특성 수
 * - bodiesCompleted     : 한 번 이상 철거한 천체 종류 수
 * - materialsDiscovered : 도감에 등록된 재질 수
 * - criticalHits        : 치명타 횟수 (누적)
 */

export type AchievementMetric =
  | 'contractsCompleted'
  | 'voxelsDestroyed'
  | 'totalCreditsEarned'
  | 'maxChainDepth'
  | 'aliensAbducted'
  | 'policiesOwned'
  | 'maxLicenseLevel'
  | 'prestige'
  | 'slagDestroyed'
  | 'traitsDiscovered'
  | 'bodiesCompleted'
  | 'materialsDiscovered'
  | 'criticalHits';

export type AchievementBuffStat = 'damageMult' | 'creditMult' | 'xpMult';

export interface AchievementDef {
  id: string;
  glyph: string;
  nameKo: string;
  descKo: string;
  metric: AchievementMetric;
  target: number;
  rewardCredits: number;
  rewardXp: number;
  /** 수령 시 영구 적용. value 는 가산 비율 (0.02 = +2%) */
  buff: { stat: AchievementBuffStat; value: number };
}

export const ACHIEVEMENTS: readonly AchievementDef[] = [
  // ── 수습 시절 (소행성대) ──────────────────────────────────────────────────
  {
    id: 'first_day',
    glyph: '⛑️',
    nameKo: '첫 출근',
    descKo: '첫 철거 계약을 완수했습니다. 안전모는 아직 지급되지 않았으나, 인사팀은 귀하의 두개골 강도를 깊이 신뢰합니다.',
    metric: 'contractsCompleted',
    target: 1,
    rewardCredits: 100,
    rewardXp: 20,
    buff: { stat: 'damageMult', value: 0.02 },
  },
  {
    id: 'gravel_counter',
    glyph: '⛰️',
    nameKo: '자갈 계수원',
    descKo: '복셀 1,000칸을 파냈습니다. 설마 하나하나 세어 가며 캐셨습니까. 참고로 본사 감시팀은 세고 있었습니다.',
    metric: 'voxelsDestroyed',
    target: 1_000,
    rewardCredits: 250,
    rewardXp: 30,
    buff: { stat: 'creditMult', value: 0.02 },
  },
  {
    id: 'petty_cash',
    glyph: '💰',
    nameKo: '소액 현금 출납 담당',
    descKo: '누적 수익 10,000 Cr을 달성했습니다. 경리과가 드디어 급여 대장에 귀하의 이름을 오타 없이 적기 시작했습니다.',
    metric: 'totalCreditsEarned',
    target: 10_000,
    rewardCredits: 500,
    rewardXp: 40,
    buff: { stat: 'creditMult', value: 0.02 },
  },
  {
    id: 'domino_trainee',
    glyph: '🧨',
    nameKo: '도미노 연수생',
    descKo: '폭탄 3단계 연쇄 폭발을 일으켰습니다. 신입 안전 교육 책자에 귀하의 현장 사진이 실렸습니다. 물론 "절대 금지" 예시 칸입니다.',
    metric: 'maxChainDepth',
    target: 3,
    rewardCredits: 400,
    rewardXp: 40,
    buff: { stat: 'damageMult', value: 0.02 },
  },
  {
    id: 'first_guest',
    glyph: '🛸',
    nameKo: '임시 보호 1호',
    descKo: '외계 생명체 1마리를 처음 수용했습니다. 법무팀 자문을 거쳐 서류상 공식 명칭을 "사전 협의 생략형 초청"으로 확정했습니다.',
    metric: 'aliensAbducted',
    target: 1,
    rewardCredits: 300,
    rewardXp: 40,
    buff: { stat: 'xpMult', value: 0.02 },
  },
  // ── 반장·팀장 (행성) ──────────────────────────────────────────────────────
  {
    id: 'ten_sites',
    glyph: '📋',
    nameKo: '현장 열 곳',
    descKo: '철거 계약 10건을 완료했습니다. 누적 민원 접수 0건이라는 빛나는 기록을 세웠습니다. 민원을 낼 당사자가 함께 정리된 덕분입니다.',
    metric: 'contractsCompleted',
    target: 10,
    rewardCredits: 2_500,
    rewardXp: 80,
    buff: { stat: 'damageMult', value: 0.03 },
  },
  {
    id: 'foreman_badge',
    glyph: '🦺',
    nameKo: '형광 조끼 수여',
    descKo: '철거 면허 5급에 올랐습니다. 반장용 형광 조끼 한 벌이 지급되었으며, 규정상 팀원과 번갈아 입어야 하지만 팀원 충원은 기약이 없습니다.',
    metric: 'maxLicenseLevel',
    target: 5,
    rewardCredits: 8_000,
    rewardXp: 120,
    buff: { stat: 'xpMult', value: 0.03 },
  },
  {
    id: 'slag_janitor',
    glyph: '🧹',
    nameKo: '광재 미화원',
    descKo: '광재 배설물 200칸을 치웠습니다. 단가 0원짜리 돌덩이를 200번 부쉈으니 총매출 암산이 참 쾌적합니다.',
    metric: 'slagDestroyed',
    target: 200,
    rewardCredits: 6_000,
    rewardXp: 100,
    buff: { stat: 'damageMult', value: 0.03 },
  },
  {
    id: 'first_bylaw',
    glyph: '📜',
    nameKo: '사규 숙지 서약',
    descKo: '사내 규정 3건을 시행했습니다. 사규집 전권을 정독했다는 확인서에 서명하셨으며, 실제로 읽었는지 확인하는 부서는 예산 삭감으로 폐지되었습니다.',
    metric: 'policiesOwned',
    target: 3,
    rewardCredits: 10_000,
    rewardXp: 120,
    buff: { stat: 'creditMult', value: 0.03 },
  },
  {
    id: 'field_naturalist',
    glyph: '🔬',
    nameKo: '현장 박물학자',
    descKo: '외계 생물 특성 6종을 기록실에 올렸습니다. 학계 등재 과정에서 해당 6종 전원이 "발견"이 아니라 "주거 침입"이라고 항의했습니다.',
    metric: 'traitsDiscovered',
    target: 6,
    rewardCredits: 12_000,
    rewardXp: 150,
    buff: { stat: 'xpMult', value: 0.03 },
  },
  {
    id: 'sharp_eye',
    glyph: '🎯',
    nameKo: '급소 감별사',
    descKo: '치명타를 500회 적중시켰습니다. 행성에도 치명적인 급소가 있다는 사실이 입증되었으며, 현장 경험상 대개 정가운데입니다.',
    metric: 'criticalHits',
    target: 500,
    rewardCredits: 15_000,
    rewardXp: 150,
    buff: { stat: 'damageMult', value: 0.03 },
  },
  {
    id: 'mineral_cabinet',
    glyph: '🗃️',
    nameKo: '광물 표본장',
    descKo: '재질 표본 20종을 수집했습니다. 사옥 로비에 멋진 표본장을 들였으나, 채굴한 광물을 족족 내다 판 탓에 유리 안은 텅 비어 있습니다.',
    metric: 'materialsDiscovered',
    target: 20,
    rewardCredits: 20_000,
    rewardXp: 180,
    buff: { stat: 'creditMult', value: 0.03 },
  },
  // ── 이사 (단일 항성계·문명 항성계) ────────────────────────────────────────────────────
  {
    id: 'hundred_thousand_voxels',
    glyph: '⛏️',
    nameKo: '십만 칸의 사나이',
    descKo: '복셀 100,000칸을 부쉈습니다. 곡괭이 자루가 이미 세 번 부러져 테이프로 감아 쓰고 계시지만, 교체 품의는 다음 분기 심사 대상입니다.',
    metric: 'voxelsDestroyed',
    target: 100_000,
    rewardCredits: 150_000,
    rewardXp: 300,
    buff: { stat: 'damageMult', value: 0.04 },
  },
  {
    id: 'million_club',
    glyph: '💰',
    nameKo: '백만 크레딧 구락부',
    descKo: '누적 수익 1,000,000 Cr을 돌파했습니다. 정회원 가입을 축하드리며, 유일한 회원 특전은 연회비 자동이체 자격입니다.',
    metric: 'totalCreditsEarned',
    target: 1_000_000,
    rewardCredits: 100_000,
    rewardXp: 250,
    buff: { stat: 'creditMult', value: 0.04 },
  },
  {
    id: 'chain_reaction_six',
    glyph: '💥',
    nameKo: '유폭 6단',
    descKo: '폭탄 6단계 연쇄 폭발을 일으켰습니다. 손해보험사가 귀하의 계약서 면책 조항에 형광펜을 쳐서 본사 복도 액자에 걸어 두었습니다.',
    metric: 'maxChainDepth',
    target: 6,
    rewardCredits: 250_000,
    rewardXp: 350,
    buff: { stat: 'damageMult', value: 0.04 },
  },
  {
    id: 'shelter_director',
    glyph: '🏚️',
    nameKo: '격리 수용소장',
    descKo: '외계 생명체 100마리를 격리 수용했습니다. 행정 통계상 "임시 보호"의 평균 체류 기간이 3,000년으로 집계되었습니다.',
    metric: 'aliensAbducted',
    target: 100,
    rewardCredits: 400_000,
    rewardXp: 400,
    buff: { stat: 'xpMult', value: 0.04 },
  },
  {
    id: 'grand_tour',
    glyph: '🗺️',
    nameKo: '은하 일주 답사',
    descKo: '천체 유형 15종을 철거했습니다. 은하 여행 안내서 개정판에서 "죽기 전에 꼭 가 볼 명소" 15곳이 사유 미상으로 통편집되었습니다.',
    metric: 'bodiesCompleted',
    target: 15,
    rewardCredits: 1_500_000,
    rewardXp: 500,
    buff: { stat: 'creditMult', value: 0.04 },
  },
  {
    id: 'fifty_sites',
    glyph: '🏗️',
    nameKo: '준공검사 50회',
    descKo: '철거 계약 50건을 완수했습니다. 이제 감리단도 귀하의 현장에는 굳이 나오지 않고 준공 도장만 택배로 보냅니다.',
    metric: 'contractsCompleted',
    target: 50,
    rewardCredits: 2_000_000,
    rewardXp: 600,
    buff: { stat: 'xpMult', value: 0.04 },
  },
  // ── 사장 (은하·블랙홀) ────────────────────────────────────────────────────
  {
    id: 'president_seal',
    glyph: '👑',
    nameKo: '사장 직인 인수',
    descKo: '철거 면허 11급에 올랐습니다. 이제 최종 결재란에 귀하의 서명만 남았습니다. 감사원 소환장 수신인란도 마찬가지입니다.',
    metric: 'maxLicenseLevel',
    target: 11,
    rewardCredits: 30_000_000,
    rewardXp: 1_000,
    buff: { stat: 'damageMult', value: 0.05 },
  },
  {
    id: 'bylaw_collector',
    glyph: '🗄️',
    nameKo: '사규집 전권 소장',
    descKo: '사내 규정 10건을 시행했습니다. 법무 검토 결과 정면으로 충돌하는 조항이 4쌍 발견되었으나, 전부 현행 유지로 의결되었습니다.',
    metric: 'policiesOwned',
    target: 10,
    rewardCredits: 50_000_000,
    rewardXp: 1_200,
    buff: { stat: 'creditMult', value: 0.05 },
  },
  {
    id: 'xenobiology_chair',
    glyph: '🧬',
    nameKo: '외계생물학 석좌',
    descKo: '외계 생물 특성 14종을 모두 등재했습니다. 은하 생물학회가 귀하의 간결한 이분법("돈 됨 / 터짐")을 정식 분류 체계로 채택했습니다.',
    metric: 'traitsDiscovered',
    target: 14,
    rewardCredits: 80_000_000,
    rewardXp: 1_500,
    buff: { stat: 'xpMult', value: 0.05 },
  },
  {
    id: 'slag_baron',
    glyph: '🏭',
    nameKo: '광재 남작',
    descKo: '광재 배설물 5,000칸을 분쇄했습니다. 야생 암석 포식자 생태 연구회가 귀하를 "소화 과정의 명예 최종 단계"로 위촉했습니다.',
    metric: 'slagDestroyed',
    target: 5_000,
    rewardCredits: 120_000_000,
    rewardXp: 1_500,
    buff: { stat: 'damageMult', value: 0.05 },
  },
  {
    id: 'critical_auditor',
    glyph: '⚡',
    nameKo: '급소 정밀 감사관',
    descKo: '치명타를 25,000회 적중시켰습니다. 우연으로 넘기기엔 횟수가 수상하고, 숙련도로 인정하기엔 수당을 올려 줘야 해서 본사가 곤란해하고 있습니다.',
    metric: 'criticalHits',
    target: 25_000,
    rewardCredits: 200_000_000,
    rewardXp: 1_800,
    buff: { stat: 'damageMult', value: 0.05 },
  },
  // ── 회장 이후 (은하단·우주 거대 구조·다중우주, 2시간 마일스톤) ─────────────
  {
    id: 'spin_off_founder',
    glyph: '🏢',
    nameKo: '분사 창업주',
    descKo: '첫 법인 분사를 결의했습니다. 직전 법인은 귀하가 퇴임한 바로 다음 날 철거 대상에 등재되었으며, 철거 발주자란에 익숙한 필체가 보입니다.',
    metric: 'prestige',
    target: 1,
    rewardCredits: 5_000,
    rewardXp: 500,
    buff: { stat: 'xpMult', value: 0.08 },
  },
  {
    id: 'periodic_table_owner',
    glyph: '⚛️',
    nameKo: '주기율표 등기 이전',
    descKo: '재질 표본 45종을 수집했습니다. 우주에 존재하는 거의 모든 물질을 직접 두드려 보셨으며, 남은 몇 종도 곧 착공 예정입니다.',
    metric: 'materialsDiscovered',
    target: 45,
    rewardCredits: 2_000_000_000,
    rewardXp: 3_000,
    buff: { stat: 'creditMult', value: 0.06 },
  },
  {
    id: 'ten_million_voxels',
    glyph: '🌌',
    nameKo: '천만 칸 결산',
    descKo: '복셀 10,000,000칸을 부쉈습니다. 집계에 지친 본사 통계과가 결국 복셀 계수 단위를 "칸"에서 "대충 많음"으로 개정했습니다.',
    metric: 'voxelsDestroyed',
    target: 10_000_000,
    rewardCredits: 20_000_000_000,
    rewardXp: 5_000,
    buff: { stat: 'damageMult', value: 0.08 },
  },
  {
    id: 'trillion_ledger',
    glyph: '🏦',
    nameKo: '조 단위 장부',
    descKo: '누적 수익 1조 Cr을 달성했습니다. 경리과 공학용 계산기의 자릿수가 모자라 끝의 몇 자리는 담당자가 입으로 불러 줍니다.',
    metric: 'totalCreditsEarned',
    target: 1_000_000_000_000,
    rewardCredits: 50_000_000_000,
    rewardXp: 8_000,
    buff: { stat: 'creditMult', value: 0.08 },
  },
  {
    id: 'multiverse_ceo_seal',
    glyph: '♾️',
    nameKo: '다중우주 총괄 직인',
    descKo: '최고 면허 20급에 도달했습니다. 더 이상 올려 드릴 직급이 없어 인사과가 발전적 해체되었으며, 빈 사무실은 다음 주 철거 예정입니다.',
    metric: 'maxLicenseLevel',
    target: 20,
    rewardCredits: 500_000_000_000,
    rewardXp: 0,
    buff: { stat: 'damageMult', value: 0.1 },
  },
] as const;

export const ACHIEVEMENT_BY_ID: Readonly<Record<string, AchievementDef>> = Object.fromEntries(
  ACHIEVEMENTS.map((a) => [a.id, a]),
);

/** 수령한 훈장의 영구 버프 합계. 전부 배율이며 기본값은 1 이다. */
export interface AchievementBuffs {
  damageMult: number;
  creditMult: number;
  xpMult: number;
}

/** 수령한 훈장 ID 목록에서 버프를 계산한다. 순수 함수. 모르는 ID 와 중복은 무시한다. */
export function getAchievementBuffs(claimedIds: readonly string[]): AchievementBuffs {
  const out: AchievementBuffs = { damageMult: 1, creditMult: 1, xpMult: 1 };
  const seen = new Set<string>();
  for (const id of claimedIds) {
    if (seen.has(id)) continue;
    seen.add(id);
    const def = ACHIEVEMENT_BY_ID[id] as AchievementDef | undefined;
    if (!def) continue;
    out[def.buff.stat] += def.buff.value;
  }
  return out;
}

/** 통계가 목표를 채웠는지. 수령 여부는 호출부가 따로 관리한다. */
export function isAchievementReached(def: AchievementDef, stats: Readonly<Partial<Record<AchievementMetric, number>>>): boolean {
  return (stats[def.metric] ?? 0) >= def.target;
}
