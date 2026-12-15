/**
 * flavorText.ts — 공문서, 팝업 민원, 말풍선, 영수증 도장, 직급
 *
 * 문체 원칙 (새 문구를 추가할 때 지킬 것)
 * - 화자는 언제나 진지하다. 농담을 하는 줄 모르는 공무원의 말투로 쓴다.
 * - 우주적 규모의 사건을 사무적 절차로 처리한다 ("항성 소등", "은하 말소", "주민 일괄 공고").
 * - 느낌표는 말풍선에서만 쓴다. 공문에는 쓰지 않는다.
 * - 숫자는 쓸데없이 구체적으로 적는다 (4,300만 건, 제42-나호, 0.3초).
 *
 * 금액 규약
 * - 이벤트 효과의 `indexed` 금액은 현장 물가 지수(template.siteCostMult)를 곱해서 적용한다.
 *   그래야 소행성에서도 은하에서도 같은 무게의 선택이 된다.
 */

import type { AlienTraitId } from './aliens.ts';
import type { CosmicTier } from './celestialBodies.ts';
import type { ToolId } from './tools.ts';
import type { RankId } from './upgrades.ts';

// ─────────────────────────────────────────────────────────────────────────────
// 1) 철거 사유 (수주 게시판 카드에 무작위로 붙는다)
// ─────────────────────────────────────────────────────────────────────────────

/** 템플릿 고유 사유(template.demolitionOrderReasonKo) 대신 이 목록에서 뽑을 확률 */
export const GENERIC_REASON_CHANCE = 0.5;

export const DEMOLITION_NOTICE_REASONS: readonly string[] = [
  '초공간 급행열차 42호선 톨게이트 신설 부지에 정면으로 편입됨.',
  '은하수 지방세 체납(가산금 포함 45억 년분)에 따른 압류 및 강제 처분.',
  '초공간 우회도로 본선 구간의 전방 시야 확보를 위한 지장물 제거.',
  '공람 기간 50 표준년 동안 이의 신청 0건 접수. 참고로 공람 장소는 인접 항성계 지하 민원실의 잠긴 서류함이었음.',
  '건축 허가도 없이 자연 발생한 불법 무허가 천체로 최종 판명됨.',
  '은하 도시계획상 해당 구역 용도가 "아무것도 없음"으로 고시되어 있어 현황을 도면에 맞춤.',
  '은하 관광공사 민원 접수: 인근 리조트 일몰 사진의 수평선 구도를 해친다는 사유.',
  '졸음쉼터 및 간이 화장실 신설 예정지. 회계연도 마감으로 설계 변경은 불가함.',
  '지적도상 좌표가 소수점 아래 넷째 자리에서 인접 필지와 겹침. 측량 오류로 추정되나 재측량 예산보다 철거비가 저렴함.',
  '중력 사용료(질량 비례 누진 적용) 장기 체납에 따른 직권 말소.',
  '공전 궤도가 편도 1차로 초공간 구간에서 상습 추월 금지 위반을 저지름.',
  '담당 주무관의 정기 인사 발령 전 미결 서류 일괄 정리 대상에 포함됨.',
  '양식 제42-나호 "천체 존재 신고서"를 기한 내 미제출하여 미등록 물건으로 분류됨.',
  '초공간 통신 중계탑의 전파 음영 구역 해소를 위한 장애물 정비.',
  '우주 미관 지구 색채·경관 심의 불합격 (부결 사유: 지나치게 둥글고 시선을 끔).',
  '은하 건설교통부 연말 불용 예산 긴급 소진 계획에 따른 수의 계약 발주.',
  '인근 문명이 보낸 탄원서가 통역 오류로 "밤하늘이 좀 허전했으면 좋겠다"로 접수됨.',
  '감리단 현장 시찰 당시 궤도 주차 공간이 비좁다는 지적 사항 발생.',
  '하도급 계약서 별지 목록에 오타로 끼어 들어갔으나, 공문 정정 절차가 철거 공기보다 오래 걸림.',
  '시공사 입찰이 이미 낙찰되어 철거를 취소할 경우 발주처에 위약금이 발생함.',
] as const;

/** 7~10등급(은하단·우주 거대 구조·시공간 이상체·다중우주) 전용 철거 사유 */
export const EXTRA_DEMOLITION_REASONS: readonly string[] = [
  '은하단 재개발 조합 설립 인가 완료. 조합원 동의율 100%를 달성했으며 조합원은 발주처 1인임.',
  '초은하단 순환도로 나들목 진출입 램프의 회전 반경 기준 미달.',
  '우주 거대 구조 경관 심의에서 필라멘트 배치가 "어수선함"으로 부결됨. 심의 위원 전원은 거시 공동 출신임.',
  '거시 공동 확장 공사 부지 확보. 사업 목적란에 "보다 넓고 쾌적한 아무것도 없음"이라 기재됨.',
  '우주 팽창 탓에 해당 구조물이 관할 구역을 초속 7만 km로 이탈 중. 관할을 벗어나기 전에 철거해야 올해 실적으로 인정됨.',
  '암흑 물질 헤일로가 건축물대장에 등재되지 않은 채 전체 질량의 85%를 차지해 불법 증축으로 판정됨.',
  '시공간 균열의 하자 보수 보증 기간이 138억 년 전에 만료됨. 원 시공자 불명으로 원인자 부담 직권 철거.',
  '해당 시공간 좌표가 내일 날짜로 이미 준공 완료 보고됨. 공문서와 현실의 불일치를 해소하기 위해 선제 철거함.',
  '인과율 정비 사업 대상지. 결과가 원인보다 먼저 준공되어 원인 쪽을 사후 철거하기로 의결됨.',
  '중력파 소음이 환경 기준치(10⁻²¹)를 초과한다는 민원 접수. 민원인은 13억 광년 밖 간섭계 2대임.',
  '인접 평행우주와의 경계 복원 측량 결과 본 우주가 0.3 플랑크 길이만큼 경계를 침범한 사실이 확인됨.',
  '다중우주 통합 도로명 주소 정비에 따른 중복 우주 정리. 본 우주의 기존 지번은 "임시-42"였음.',
  '해당 우주의 물리 상수가 표준 규격과 소수점 아래 120번째 자리에서 어긋나 전량 리콜 대상에 오름.',
  '우주 사용 승인 신청서의 "용도"란이 빈칸으로 138억 년간 방치되어 직권 취소됨.',
  '다중우주 건설교통부 조직 통폐합으로 담당 관할 부서가 사라져, 관할 대상도 함께 정리하기로 합의함.',
  '진공 붕괴 예방 차원의 선제적 철거. 우주가 알아서 붕괴하는 것보다 공문 밟고 철거하는 편이 결산상 깔끔함.',
  '은하단 중심 초대질량 블랙홀의 전입 신고 누락. 세대원 수란에는 "관측 불가"로 기재됨.',
  '우주배경복사의 얼룩이 우주 미관을 해친다는 감리 지적에 따라 원인으로 지목된 구조물부터 철거함.',
] as const;

/** 등급에 맞는 무작위 철거 사유를 고른다 (7등급 이상은 심우주·다중우주 사유 우선). */
export function pickDemolitionReason(tier: CosmicTier, rng: () => number = Math.random): string {
  const pool = tier >= 7 ? EXTRA_DEMOLITION_REASONS : DEMOLITION_NOTICE_REASONS;
  return pool[Math.min(pool.length - 1, Math.floor(rng() * pool.length))] as string;
}

// ─────────────────────────────────────────────────────────────────────────────
// 2) 관료제 팝업 이벤트
// ─────────────────────────────────────────────────────────────────────────────

export type EventEffect =
  /** 크레딧 증감. amount × 현장 물가 지수. 음수면 차감 (잔액이 모자라면 0 까지만) */
  | { kind: 'credits_indexed'; amount: number }
  /** 현재 보유 크레딧의 비율만큼 증감 (-0.05 = 5% 차감) */
  | { kind: 'credits_pct'; pct: number }
  /** 정확히 이 금액 (물가 지수 미적용) */
  | { kind: 'credits_flat'; amount: number }
  /** 전 장비·로봇·외계인 피해 배율을 일정 시간 적용 */
  | { kind: 'damage_mult'; mult: number; durationSec: number }
  /** 복셀 매각가 배율을 일정 시간 적용 */
  | { kind: 'voxel_credit_mult'; mult: number; durationSec: number }
  /** 이번 계약의 완료 보상 배율 (누적 곱) */
  | { kind: 'contract_reward_mult'; mult: number }
  /** 전역 온도 변화. ambientTempK × pct 만큼 더한다 (음수 = 냉각) */
  | { kind: 'temp_shift_pct'; pct: number }
  /** 노예 로봇 전원 기능 정지 */
  | { kind: 'robots_disabled'; durationSec: number }
  /** 노예 로봇 타격 속도 배율 */
  | { kind: 'robot_speed_mult'; mult: number; durationSec: number }
  /** 플레이어 장비 전부 사용 불가 */
  | { kind: 'tools_disabled'; durationSec: number }
  /** 모든 장비의 재사용 대기 즉시 초기화 */
  | { kind: 'cooldowns_reset' }
  /** 지정 특성의 외계인을 현장 표면 무작위 위치에 생성 */
  | { kind: 'spawn_aliens'; trait: AlienTraitId; count: number }
  /** 지정 소모품을 다음 count 회 무료로 사용 */
  | { kind: 'free_uses'; tool: ToolId; count: number }
  /** 면허 경험치. 이번 계약 licenseXp × pct */
  | { kind: 'license_xp_pct'; pct: number }
  /** 아무 일도 일어나지 않는다 (문구만 출력) */
  | { kind: 'nothing' };

export interface EventChoice {
  labelKo: string;
  /** 선택 직후 토스트로 띄우는 결과 문구 */
  resultKo: string;
  effects: EventEffect[];
}

export interface BureaucraticEvent {
  id: string;
  /** 공문 머리말 (발신 기관) */
  senderKo: string;
  titleKo: string;
  bodyKo: string;
  /** 등장 가능한 우주 등급 범위 */
  minTier: CosmicTier;
  maxTier: CosmicTier;
  /** 등장 조건 */
  requires?: {
    robotsDeployed?: boolean;
    aliensPresent?: boolean;
    citiesPresent?: boolean;
    coolingActive?: boolean;
  };
  /** 추첨 가중치 */
  weight: number;
  choices: [EventChoice, EventChoice];
}

/** 팝업이 떠 있는 동안 게임은 멈추지 않는다. 이 시간(초) 안에 고르지 않으면 두 번째 선택지로 처리한다. */
export const EVENT_AUTO_DISMISS_SEC = 20;

export const BUREAUCRATIC_EVENTS: readonly BureaucraticEvent[] = [
  {
    id: 'vogon_poetry',
    senderKo: '보곤 건설 함대 문화공보실',
    titleKo: '현장 시 낭송회 개최 통보',
    bodyKo:
      '감독관님께서 자작시 「오, 얼어붙은 그대 굴착 폐수여」 전 14연을 현장에서 친히 낭송하십니다. 지난 은하 문학상에서 심사위원 전원이 3연 도중 사표를 낸 문제작이나, 전원 배석은 계약 필수 조건입니다.',
    minTier: 1,
    maxTier: 6,
    weight: 10,
    choices: [
      {
        labelKo: '끝까지 경청하고 기립 박수를 보낸다',
        resultKo: '14연을 끝내 버텨 냈습니다. 감격한 감독관이 기성금을 얹어 줍니다. 다만 고막과 손끝이 한동안 말을 듣지 않습니다.',
        effects: [
          { kind: 'damage_mult', mult: 0.5, durationSec: 12 },
          { kind: 'contract_reward_mult', mult: 1.15 },
        ],
      },
      {
        labelKo: '귀마개를 꽂고 묵묵히 작업한다',
        resultKo: '"예술 모독 과태료" 고지서가 즉석에서 발부되었습니다. 지갑은 얇아졌지만 귀와 정신은 온전합니다.',
        effects: [{ kind: 'credits_indexed', amount: -60 }],
      },
    ],
  },
  {
    id: 'robot_union_strike',
    senderKo: '전 은하 자동인형 노동조합 제42지부',
    titleKo: '쟁의 행위 예고 통지',
    bodyKo:
      '조합원 일동은 인사 기록상 직함인 "자발적 무급 인턴"에서 "자발적"과 "무급" 두 단어에 강한 유감을 표합니다. 요구 사항: 윤활유 월 1회 정시 지급, 그리고 누구든 한 번쯤 수고했다고 말해 줄 것.',
    minTier: 2,
    maxTier: 6,
    requires: { robotsDeployed: true },
    weight: 10,
    choices: [
      {
        labelKo: '윤활유를 지급하고 진심으로 수고했다고 말한다',
        resultKo: '난생처음 들어 본 칭찬에 로봇들의 연산 회로가 과열되어 한동안 평소보다 훨씬 빠르게 곡괭이를 휘두릅니다.',
        effects: [
          { kind: 'credits_indexed', amount: -40 },
          { kind: 'robot_speed_mult', mult: 1.5, durationSec: 40 },
        ],
      },
      {
        labelKo: '통지서를 조용히 미결 서류함에 넣는다',
        resultKo: '로봇들이 일제히 연장을 내려놓고 피켓을 들었습니다. 문구는 "근속 3,000년, 진급 0회"입니다.',
        effects: [{ kind: 'robots_disabled', durationSec: 12 }],
      },
    ],
  },
  {
    id: 'environmental_protest',
    senderKo: '은하 환경보전연대 민원접수창구',
    titleKo: '철거 현장 내 집회 신고서',
    bodyKo:
      '"멸종 위기 자가 번식체 서식지 수호"를 내건 집회를 귀 현장 표면에서 개최하고자 합니다. 신고 인원은 접수 시점 기준 4명이나 집회 도중 자연 증가할 수 있습니다. 참가자 전원이 자가 번식체이기 때문입니다.',
    minTier: 1,
    maxTier: 6,
    weight: 9,
    choices: [
      {
        labelKo: '집회 개최를 허가한다',
        resultKo: '시위대 4명이 현장에 자리를 잡았습니다. 안내문을 읽는 사이에 벌써 여덟 명으로 불어났습니다.',
        effects: [
          { kind: 'spawn_aliens', trait: 'breeder', count: 4 },
          { kind: 'license_xp_pct', pct: 0.05 },
        ],
      },
      {
        labelKo: '"해당 사항 없음" 도장을 찍어 반려한다',
        resultKo: '반려 수수료 고지서가 발급되었습니다. 납부 의무자란에는 민원인이 아니라 귀하의 성함이 적혀 있습니다.',
        effects: [{ kind: 'credits_indexed', amount: -25 }],
      },
    ],
  },
  {
    id: 'tax_refund_audit',
    senderKo: '은하 국세청 환급심사과',
    titleKo: '과오납 세금 환급 및 연계 감사 안내',
    bodyKo:
      '귀사가 3 회계연도 전 과다 납부한 "진공 사용세" 환급 대상자로 확인되었습니다. 다만 환급을 신청하시는 순간 장부 전수 정밀 감사가 자동 개시되며, 국세청 감사관 6명이 현장에 상주합니다.',
    minTier: 1,
    maxTier: 6,
    weight: 9,
    choices: [
      {
        labelKo: '환급을 신청한다',
        resultKo: '환급금은 칼같이 입금되었습니다. 다만 감사관들이 깨진 잔해를 낱개로 검수하는 탓에 매각 단가가 한동안 깎입니다.',
        effects: [
          { kind: 'credits_indexed', amount: 150 },
          { kind: 'voxel_credit_mult', mult: 0.75, durationSec: 45 },
        ],
      },
      {
        labelKo: '환급을 정중히 사양한다',
        resultKo: '"모범 납세자" 표창장이 등기 우편으로 발송되었습니다. 예상 도착일은 4만 년 뒤입니다.',
        effects: [{ kind: 'license_xp_pct', pct: 0.04 }],
      },
    ],
  },
  {
    id: 'galactic_osha',
    senderKo: '은하 산업안전보건공단 불시점검반',
    titleKo: '안전 수칙 이행 실태 불시 점검',
    bodyKo:
      '현장 실사 결과 ① 추락 방지 안전 난간 미설치(행성 전역) ② 낙하물 방지망 미설치(궤도 전 구간) ③ 폭발물 옆 간식 섭취가 적발되었습니다. 즉시 시정 조치를 취하시겠습니까.',
    minTier: 1,
    maxTier: 6,
    weight: 10,
    choices: [
      {
        labelKo: '안전모와 형광 조끼를 현장 전원에게 돌린다',
        resultKo: '형광 조끼를 걸치자 괜히 전문 업체 같은 기분이 들어 현장 화력이 올랐습니다. 로봇들도 자기 몫을 달라고 줄을 섭니다.',
        effects: [
          { kind: 'credits_indexed', amount: -50 },
          { kind: 'damage_mult', mult: 1.25, durationSec: 45 },
        ],
      },
      {
        labelKo: '점검표의 "해당 현장 없음" 칸에 서명한다',
        resultKo: '점검반은 고개를 끄덕이며 철수했습니다. 30초 뒤 팩스로 작업 중지 명령서가 날아왔습니다.',
        effects: [{ kind: 'tools_disabled', durationSec: 6 }],
      },
    ],
  },
  {
    id: 'form_42_b',
    senderKo: '은하 건설교통부 문서과',
    titleKo: '양식 제42-나호 서류 보완 요구',
    bodyKo:
      '제출하신 "천체 철거 착공계"에 간인이 빠져 있습니다. 간인은 반드시 대표자 본인이 3부에 걸쳐 청색 잉크로 날인해야 하며, 원본 제출처는 방금 귀하가 부수기 시작한 천체의 북극에 있었습니다.',
    minTier: 1,
    maxTier: 6,
    weight: 8,
    choices: [
      {
        labelKo: '잠시 작업을 멈추고 3부를 정자로 다시 쓴다',
        resultKo: '흠잡을 데 없는 공문서입니다. 감동한 문서과 주무관이 기성 보상 산정표를 후하게 고쳐 주었습니다.',
        effects: [
          { kind: 'tools_disabled', durationSec: 5 },
          { kind: 'contract_reward_mult', mult: 1.1 },
        ],
      },
      {
        labelKo: '"급행 처리 협조비"를 봉투에 동봉한다',
        resultKo: '서류가 빛의 속도로 결재를 통과했습니다. 협조비 영수증은 관례상 발급되지 않았습니다.',
        effects: [{ kind: 'credits_pct', pct: -0.04 }],
      },
    ],
  },
  {
    id: 'mandatory_tea_break',
    senderKo: '본사 총무팀 복리후생 담당',
    titleKo: '법정 티타임 휴게 시간 준수 요청',
    bodyKo:
      '은하 근로기준법상 4시간마다 차 한 잔의 휴게 시간을 보장해야 합니다. 보급된 티백 성분표에는 "차(추정)"라고만 인쇄되어 있으나, 미실시 적발 시 과태료가 부과됩니다.',
    minTier: 1,
    maxTier: 6,
    weight: 8,
    choices: [
      {
        labelKo: '전원 작업을 멈추고 차를 마신다',
        resultKo: '우려낸 액체의 성분은 끝내 미궁에 남았지만, 한 모금 마시자 눈이 번쩍 뜨이고 장비 열기도 싹 식었습니다.',
        effects: [
          { kind: 'robots_disabled', durationSec: 6 },
          { kind: 'cooldowns_reset' },
          { kind: 'damage_mult', mult: 1.3, durationSec: 30 },
        ],
      },
      {
        labelKo: '휴게 일지에 서명만 올린다',
        resultKo: '현장 감사에서 허위 기재로 적발되었습니다. 일지 여백에 찻잔 물자국이 없다는 것이 결정적 증거였습니다.',
        effects: [{ kind: 'credits_indexed', amount: -35 }],
      },
    ],
  },
  {
    id: 'thermodynamics_citation',
    senderKo: '은하 물리법칙준수위원회 단속계',
    titleKo: '열역학 제2법칙 위반 사전 통지',
    bodyKo:
      '귀 현장의 냉각 설비가 고립계의 엔트로피를 불법으로 낮추고 있다는 공익 제보가 들어왔습니다. 제보자는 익명의 엔트로피 섭취자로, 진술서에 "남의 밥그릇을 대놓고 뺏어 간다"고 적었습니다.',
    minTier: 2,
    maxTier: 6,
    requires: { coolingActive: true },
    weight: 9,
    choices: [
      {
        labelKo: '과태료를 납부하고 냉각을 강행한다',
        resultKo: '단속반이 납부 영수증과 함께 냉각기에 "이번만 묵인" 스티커를 붙여 주었습니다. 기분 탓인지 현장이 더 시원해집니다.',
        effects: [
          { kind: 'credits_indexed', amount: -45 },
          { kind: 'temp_shift_pct', pct: -0.08 },
        ],
      },
      {
        labelKo: '"우리 현장은 고립계가 아니다"라고 이의를 제기한다',
        resultKo: '물리학적으로 완벽한 항변이었습니다. 다만 위원회가 법리를 검토하는 동안 냉각기가 봉인되어 현장이 후끈해졌습니다.',
        effects: [{ kind: 'temp_shift_pct', pct: 0.06 }],
      },
    ],
  },
  {
    id: 'demolition_insurance',
    senderKo: '맞춤행성 상호보험 방문판매 사업부',
    titleKo: '철거 현장 종합 배상보험 가입 안내',
    bodyKo:
      '"만약 지금 부수는 행성이 고급 맞춤 제작품이라 원 제작자가 손해배상을 청구한다면?" 당사 상품은 그런 황당한 사고까지 전액 보장합니다. 참고로 그런 일은 역사상 딱 한 번 있었으며, 약관은 4만 쪽입니다.',
    minTier: 2,
    maxTier: 6,
    weight: 7,
    choices: [
      {
        labelKo: '약관은 건너뛰고 가입란에 도장을 찍는다',
        resultKo: '보험 증권이 발급되었습니다. 발주처가 "보험까지 든 신뢰할 만한 시공사"라며 보상 등급을 한 단계 올려 주었습니다.',
        effects: [
          { kind: 'credits_indexed', amount: -70 },
          { kind: 'contract_reward_mult', mult: 1.2 },
        ],
      },
      {
        labelKo: '정중히 문을 닫는다 (우주에는 문이 없지만)',
        resultKo: '설계사가 아쉬운 표정으로 판촉용 명함을 놓고 갔습니다. 폭탄 모양 명함인데, 만져 보니 진짜 산업용 폭탄입니다.',
        effects: [{ kind: 'free_uses', tool: 'bomb', count: 3 }],
      },
    ],
  },
  {
    id: 'tour_bus',
    senderKo: '은하 관광공사 "사라지는 명소" 투어 운영팀',
    titleKo: '철거 현장 관람 단체 방문 협조 요청',
    bodyKo:
      '"내일이면 못 보는 절경" 패키지 관광객 4,200명이 귀 현장 상공에 정박했습니다. 기념 촬영 때문에 조준선이 조금 가려질 수 있으나, 입장료 수익을 짭짤하게 나눠 드리겠습니다.',
    minTier: 2,
    maxTier: 6,
    weight: 8,
    choices: [
      {
        labelKo: '관람석을 허가하고 수익을 정산받는다',
        resultKo: '입장료 배분금이 두둑하게 들어왔습니다. 대신 관광 셔틀이 자꾸 시야를 가려 타격 효율이 잠시 떨어집니다.',
        effects: [
          { kind: 'credits_indexed', amount: 120 },
          { kind: 'damage_mult', mult: 0.85, durationSec: 25 },
        ],
      },
      {
        labelKo: '"현장 안전 수칙"을 들어 정중히 돌려보낸다',
        resultKo: '아쉬움을 참지 못한 관광객들이 기념 폭죽 상자를 버리고 갔습니다. 상자에서 다리가 돋아나 걸어 다닙니다.',
        effects: [{ kind: 'spawn_aliens', trait: 'boomer', count: 3 }],
      },
    ],
  },
  {
    id: 'translation_clam',
    senderKo: '현장 통역 지원실',
    titleKo: '현지 주민 대표 서한 번역 결과 보고',
    bodyKo:
      '귓속 통역 조개가 과로로 오작동을 일으키고 있습니다. 주민 대표가 보낸 서한은 ① "제발 멈춰 주세요" 또는 ② "정말 솜씨가 훌륭하시네요" 둘 중 하나로 번역됩니다. 어느 쪽을 공식 번역본으로 결재하시겠습니까.',
    minTier: 2,
    maxTier: 5,
    requires: { aliensPresent: true },
    weight: 7,
    choices: [
      {
        labelKo: '②번 "정말 솜씨가 훌륭하시네요"로 결재한다',
        resultKo: '현지 주민 감사 서한이 본사에 보고되어 면허 심사 가점을 챙겼습니다. 밖에서는 주민들이 목청을 더 높여 응원하고 있습니다.',
        effects: [{ kind: 'license_xp_pct', pct: 0.08 }],
      },
      {
        labelKo: '①번으로 접수하고 소정의 위로금을 지급한다',
        resultKo: '위로금을 쥔 주민 몇 명이 "어차피 이사 갈 곳도 없다"며 안전모를 집어 들고 일손을 거들기 시작했습니다.',
        effects: [
          { kind: 'credits_indexed', amount: -30 },
          { kind: 'spawn_aliens', trait: 'intelligent', count: 2 },
        ],
      },
    ],
  },
  {
    id: 'survey_error',
    senderKo: '은하 지적공사 재측량팀',
    titleKo: '철거 대상 좌표 정정 통보 (뒤늦음)',
    bodyKo:
      '긴급 재측량 결과, 이번 계약의 원래 철거 대상은 지금 두드리고 계신 천체가 아니라 0.3 광년 옆의 다른 천체였습니다. 이미 파낸 구간은 원상 복구가 어려우니 아래 방안 중 하나를 선택해 주십시오.',
    minTier: 1,
    maxTier: 6,
    weight: 7,
    choices: [
      {
        labelKo: '계약서 좌표를 현재 현장에 맞춰 소급 정정한다',
        resultKo: '정정 수수료를 내고 공문서를 깔끔히 고쳤습니다. 원래 철거 예정이던 옆 천체는 영문도 모른 채 수명이 연장되었습니다.',
        effects: [
          { kind: 'credits_pct', pct: -0.03 },
          { kind: 'contract_reward_mult', mult: 1.12 },
        ],
      },
      {
        labelKo: '못 들은 척하고 작업 속도를 끌어올린다',
        resultKo: '감사관이 좌표 대조를 마치기 전에 흔적도 없이 끝내야 합니다. 현장 전원의 손놀림이 무섭게 빨라졌습니다.',
        effects: [{ kind: 'damage_mult', mult: 1.4, durationSec: 20 }],
      },
    ],
  },
  {
    id: 'overtime_approval',
    senderKo: '본사 인사팀 근태관리 담당',
    titleKo: '연장 근로 사전 승인 품의 건',
    bodyKo:
      '현장 인력 전원이 일괄 연장 근로를 신청했습니다. 사유란에는 약속이나 한 듯 전원 "시켜서"라고 적혀 있습니다. 승인하시면 야근 수당이 집행됩니다.',
    minTier: 1,
    maxTier: 6,
    weight: 8,
    choices: [
      {
        labelKo: '승인하고 야근 수당을 집행한다',
        resultKo: '야근에 돌입하자 현장 효율이 확 뛰었습니다. 진공 우주 한복판인데 어디선가 컵라면 국물 냄새가 올라옵니다.',
        effects: [
          { kind: 'credits_indexed', amount: -55 },
          { kind: 'damage_mult', mult: 1.35, durationSec: 40 },
        ],
      },
      {
        labelKo: '반려하고 "자율 잔업"으로 처리한다',
        resultKo: '수당 지출은 막아 냈습니다. 대신 현장 전원의 의욕도 함께 증발했습니다.',
        effects: [{ kind: 'damage_mult', mult: 0.9, durationSec: 20 }],
      },
    ],
  },
  {
    id: 'ultimate_estimate',
    senderKo: '본사 견적 전산실 (초거대 연산기 "장고 3호")',
    titleKo: '궁극의 견적 산출 완료 보고',
    bodyKo:
      '640만 년 전 발주된 "철거와 우주와 모든 것에 대한 궁극의 견적" 연산이 방금 끝났습니다. 산출 금액은 정확히 42 크레딧입니다. 애초에 무엇을 의뢰했는지는 견적 의뢰서가 분실되어 알 길이 없습니다.',
    minTier: 3,
    maxTier: 6,
    weight: 5,
    choices: [
      {
        labelKo: '42 크레딧을 군말 없이 수령한다',
        resultKo: '계좌에 정확히 42 크레딧이 꽂혔습니다. 잔액은 별 차이 없지만 우주의 진리에 한 걸음 다가선 기분입니다.',
        effects: [{ kind: 'credits_flat', amount: 42 }],
      },
      {
        labelKo: '의뢰서 내용을 찾아낼 더 큰 연산기를 발주한다',
        resultKo: '신형 연산기 발주를 마쳤습니다. 예상 납기는 1,000만 년입니다. 전산실이 민망했는지 장비 대기 시간을 싹 풀어 주었습니다.',
        effects: [
          { kind: 'credits_pct', pct: -0.02 },
          { kind: 'cooldowns_reset' },
          { kind: 'license_xp_pct', pct: 0.05 },
        ],
      },
    ],
  },
  {
    id: 'predator_catering',
    senderKo: '현장 구내식당 위탁 운영업체',
    titleKo: '특식 식재료 탈주에 따른 처리 방안 문의',
    bodyKo:
      '오늘 점심 특식용 식재료가 조리 직전 주방을 탈출해 현장 표면에서 다른 토착 생물들을 맹추격 중입니다. 비용을 들여 회수할까요, 아니면 깔끔하게 "방목"으로 재분류할까요.',
    minTier: 2,
    maxTier: 6,
    requires: { aliensPresent: true },
    weight: 6,
    choices: [
      {
        labelKo: '현장 "방목"으로 전환한다',
        resultKo: '식재료가 공식적으로 포식자로 승격되었습니다. 오늘 식당 메뉴판에서 한 줄이 지워지고 표면에 이빨이 늘었습니다.',
        effects: [{ kind: 'spawn_aliens', trait: 'predator', count: 2 }],
      },
      {
        labelKo: '회수 비용을 치르고 예정대로 점심을 먹는다',
        resultKo: '오랜만에 든든한 특식을 먹어 화력이 올랐습니다. 그릇에 담긴 것이 정확히 무엇이었는지는 누구도 묻지 않기로 했습니다.',
        effects: [
          { kind: 'credits_indexed', amount: -30 },
          { kind: 'damage_mult', mult: 1.2, durationSec: 35 },
        ],
      },
    ],
  },
  {
    id: 'hitchhiker_on_site',
    senderKo: '현장 경비실',
    titleKo: '화물칸 무단 편승자 발견 보고',
    bodyKo:
      '수건 한 장만 달랑 든 무단 편승자가 화물칸에서 적발되었습니다. 본인은 "은하 어느 안내서"의 현장 조사원이라 주장하며, 귀 현장 항목에 실을 한 줄 평을 고민 중이라고 합니다.',
    minTier: 1,
    maxTier: 6,
    weight: 6,
    choices: [
      {
        labelKo: '따뜻한 음료를 대접하고 좋은 평을 부탁한다',
        resultKo: '개정판 항목이 등재되었습니다. 전문은 딱 다섯 글자, "대체로 시끄러움"입니다. 그래도 입소문을 탄 덕에 잔해가 비싸게 팔립니다.',
        effects: [
          { kind: 'credits_indexed', amount: -20 },
          { kind: 'voxel_credit_mult', mult: 1.3, durationSec: 40 },
        ],
      },
      {
        labelKo: '규정대로 다음 정거장에 내려 준다',
        resultKo: '편승자가 하선하며 수건을 두고 갔습니다. 그 수건으로 과열된 장비를 한 번 닦았더니 대기 시간이 말끔히 사라졌습니다.',
        effects: [{ kind: 'cooldowns_reset' }],
      },
    ],
  },
  {
    id: 'thermovore_heating_bill',
    senderKo: '은하 열관리감독원 난방세과',
    titleKo: '미신고 전열기 가동에 따른 우주 온난화 분담금 부과',
    bodyKo:
      '귀 현장에 서식 중인 열기 방출체들이 허가 없이 주변 우주 공간을 덥히고 있습니다. 현행 세법상 "자연 발생 온돌"도 과세 대상이므로 즉시 소등하거나 분담금을 납부하셔야 합니다.',
    minTier: 2,
    maxTier: 6,
    requires: { aliensPresent: true },
    weight: 8,
    choices: [
      {
        labelKo: '분담금을 내고 "난방 특구" 지정을 신청한다',
        resultKo: '특구 지정이 통과되었습니다. 발주처가 "따뜻한 현장"이라며 기성 보상을 올려 줍니다.',
        effects: [
          { kind: 'credits_indexed', amount: -55 },
          { kind: 'contract_reward_mult', mult: 1.12 },
        ],
      },
      {
        labelKo: '불법 전열기 단속용 냉매 투하 허가를 요청한다',
        resultKo: '결재란이 석 칸뿐이라 의외로 금방 떨어졌습니다. 단속 지원용 극저온 폭탄 2발이 보급됩니다.',
        effects: [{ kind: 'free_uses', tool: 'cryo_bomb', count: 2 }],
      },
    ],
  },
  {
    id: 'hoarder_customs_inspection',
    senderKo: '은하 관세청 귀금속 밀수단속반',
    titleKo: '미신고 보물 수집충 소지품 압수 통지',
    bodyKo:
      '현장 표면을 어슬렁거리는 보물 수집충 등껍질에서 통관 필증 없는 희귀 광물 파편이 무더기로 적발되었습니다. 은하 관세법 제42조에 따라 등록 수수료를 내고 귀속시키거나 압수 처분에 협조하십시오.',
    minTier: 1,
    maxTier: 6,
    weight: 8,
    choices: [
      {
        labelKo: '수수료를 내고 현장 공식 감정원으로 등록한다',
        resultKo: '세관 도장이 찍힌 수집충 2마리가 의기양양하게 현장으로 파견되었습니다.',
        effects: [
          { kind: 'credits_indexed', amount: -35 },
          { kind: 'spawn_aliens', trait: 'metallic_gleaner', count: 2 },
        ],
      },
      {
        labelKo: '관세청에 넘기고 압수품 공매 수익을 나눈다',
        resultKo: '밀수 신고 포상금과 공매 배분금이 현장 계좌로 입금되고, 준법 점수도 소폭 올랐습니다.',
        effects: [
          { kind: 'credits_indexed', amount: 85 },
          { kind: 'license_xp_pct', pct: 0.04 },
        ],
      },
    ],
  },
  {
    id: 'sonic_noise_complaint',
    senderKo: '인접 3광년 성단 공동주택 입주자대표회의',
    titleKo: '층간 진동 소음 민원 접수 안내',
    bodyKo:
      '18Hz 대역의 규칙적인 쿵쿵거림 때문에 인근 성계 아파트 단지 찻잔이 매일 춤을 추고 있습니다. 소음원은 귀 현장의 음파 두더지나 무허가 착암 작업으로 강력히 추정됩니다.',
    minTier: 1,
    maxTier: 5,
    weight: 8,
    choices: [
      {
        labelKo: '방진 매트를 깔고 이웃 성계에 시루떡을 돌린다',
        resultKo: '입주자대표회의가 떡을 받더니 "일할 땐 해야지"라며 당분간 전 출력 작업을 눈감아 줍니다.',
        effects: [
          { kind: 'credits_indexed', amount: -45 },
          { kind: 'damage_mult', mult: 1.25, durationSec: 30 },
        ],
      },
      {
        labelKo: '"우주 진공에서는 소리가 안 들린다"고 회신한다',
        resultKo: '진동이 중력파로 변해 옆 성단 안방까지 울린다는 물리학자 소견서와 함께 과태료 고지서가 날아왔습니다.',
        effects: [{ kind: 'credits_indexed', amount: -70 }],
      },
    ],
  },
  {
    id: 'frost_mite_aircon',
    senderKo: '사내 에너지절약추진위원회',
    titleKo: '무동력 서리 진드기 냉방 포상 공고',
    bodyKo:
      '귀 현장이 이번 분기 냉방비 절감 우수 사업장 후보에 올랐습니다. 전력 먹는 냉각기 대신 친환경 서리 진드기를 시범 방사하시겠습니까, 아니면 유지보수 장려금으로 대신 받으시겠습니까.',
    minTier: 2,
    maxTier: 6,
    requires: { coolingActive: true },
    weight: 8,
    choices: [
      {
        labelKo: '서리 진드기 시범 방사를 수락한다',
        resultKo: '하얀 서리 진드기 2마리가 표면에 안착하자마자 현장이 서늘하게 식기 시작합니다.',
        effects: [
          { kind: 'spawn_aliens', trait: 'frost_mite', count: 2 },
          { kind: 'temp_shift_pct', pct: -0.06 },
        ],
      },
      {
        labelKo: '장비 냉각 유지보수 장려금으로 받는다',
        resultKo: '장려금이 입금되고, 본사 정비팀이 와서 장비 열기를 싹 빼 준 덕에 대기 시간이 초기화되었습니다.',
        effects: [
          { kind: 'credits_indexed', amount: 45 },
          { kind: 'cooldowns_reset' },
        ],
      },
    ],
  },
  {
    id: 'lithovore_waste_fee',
    senderKo: '은하 산업폐기물관리공단',
    titleKo: '무단 경질 슬래그 투기 경고장',
    bodyKo:
      '현장 표면에 단가 0원짜리 고경도 슬래그 덩어리가 무단 방치된 정황이 위성 정찰에 포착되었습니다. 야생 암석 포식자의 배설물로 보이나, 산업폐기물 처리 계획서 제출 대상입니다.',
    minTier: 1,
    maxTier: 4,
    requires: { aliensPresent: true },
    weight: 9,
    choices: [
      {
        labelKo: '폐기물 파쇄 명목으로 시험용 폭탄을 신청한다',
        resultKo: '행정 절차상 "현장 파쇄"가 승인되며 시험용 폭탄 2발과 환경 모범 가점이 함께 내려왔습니다.',
        effects: [
          { kind: 'free_uses', tool: 'bomb', count: 2 },
          { kind: 'license_xp_pct', pct: 0.05 },
        ],
      },
      {
        labelKo: '"현지 자연 조형물"이라고 보고서를 꾸민다',
        resultKo: '공단은 넘어갔지만, 동행한 조형 예술 감정위원에게 소정의 감정료가 원천 징수되었습니다.',
        effects: [{ kind: 'credits_indexed', amount: -35 }],
      },
    ],
  },
  {
    id: 'tea_break_extension',
    senderKo: '본사 후생복지실 다도 소위원회',
    titleKo: '신규 홍차 품종 현장 시음 협조전',
    bodyKo:
      '사내 복지 신메뉴 "알파 센타우리산 93도 홍차"의 현장 시음 평가가 필요합니다. 작업 열기로 물을 끓여 한 모금씩 돌려 마시고 설문지만 제출하시면 시음 수당을 지급합니다.',
    minTier: 1,
    maxTier: 6,
    weight: 7,
    choices: [
      {
        labelKo: '작업 중에 돌려 마시고 설문서를 제출한다',
        resultKo: '끝맛이 묘하게 금속 같았지만 카페인만큼은 확실합니다. 설문 수당이 입금되고 한동안 화력이 오릅니다.',
        effects: [
          { kind: 'credits_indexed', amount: 40 },
          { kind: 'damage_mult', mult: 1.15, durationSec: 25 },
        ],
      },
      {
        labelKo: '바쁘니 사양하고 현장에 집중한다',
        resultKo: '소위원회가 아쉬운 대로 미지근한 찻물을 과열된 장비에 부어 주고 갔습니다. 의외로 대기 시간이 초기화되었습니다.',
        effects: [{ kind: 'cooldowns_reset' }],
      },
    ],
  },
  {
    id: 'pirate_toll_booth',
    senderKo: '무허가 우주 톨게이트 운영조합',
    titleKo: '소행성대 통행료 미납 고지서',
    bodyKo:
      '잔해 수송 바지선이 소행성대 한가운데 쳐 놓은 정체불명의 노란 밧줄을 그냥 통과했습니다. 영수증 품목란에는 "통행료(또는 우정 출연)"라고 조악하게 인쇄되어 있습니다.',
    minTier: 1,
    maxTier: 4,
    weight: 8,
    choices: [
      {
        labelKo: '현장 크레딧 3%로 좋게좋게 합의한다',
        resultKo: '통행권을 끊어 주자 요금소 직원이 "단골 서비스"라며 창고 구석의 폐폭약 1발을 얹어 주었습니다.',
        effects: [
          { kind: 'credits_pct', pct: -0.03 },
          { kind: 'free_uses', tool: 'bomb', count: 1 },
        ],
      },
      {
        labelKo: '관공서 발주 공문을 내밀어 공무집행 중임을 알린다',
        resultKo: '해적들이 행정 소송에 휘말릴까 봐 밧줄을 걷어 달아났습니다. 소문이 퍼져 잔해 시세가 한동안 오릅니다.',
        effects: [{ kind: 'voxel_credit_mult', mult: 1.18, durationSec: 25 }],
      },
    ],
  },
  {
    id: 'gravity_audit',
    senderKo: '은하 도량형검정원 질량측정국',
    titleKo: '질량 변동에 따른 중력 사용료 재산정',
    bodyKo:
      '귀하가 천체를 파내는 족족 현장 중력 가속도가 매초 미세하게 줄어들고 있습니다. 애초 계약서의 "표준 중력 유지 의무" 조항 위반 소지가 있어 소명을 요청합니다.',
    minTier: 2,
    maxTier: 6,
    weight: 8,
    choices: [
      {
        labelKo: '"철거 중이라 가벼워지는 게 정상"이라고 회신한다',
        resultKo: '검정원 담당자가 한참 고개를 끄덕이더니 "논리 정연한 공문"이라며 면허 가점을 부여했습니다.',
        effects: [{ kind: 'license_xp_pct', pct: 0.08 }],
      },
      {
        labelKo: '중력 변동 부담금을 군말 없이 선납한다',
        resultKo: '성실 납부 확인서가 발주처에 전달되어 이번 계약 완료 보상 배율이 상향되었습니다.',
        effects: [
          { kind: 'credits_indexed', amount: -50 },
          { kind: 'contract_reward_mult', mult: 1.1 },
        ],
      },
    ],
  },
  {
    id: 'city_zoning_petition',
    senderKo: '철거 대상 행성 도시계획국',
    titleKo: '신축 건물 사용승인 및 철거 동시 접수 건',
    bodyKo:
      '현장 도시 구역 주민들이 방금 3층짜리 상가 건물을 완공했는데, 하필 귀사의 철거 착공일과 겹쳤습니다. 시 공무원들이 준공 승인 도장과 철거 계고장을 한 봉투에 넣어 보내왔습니다.',
    minTier: 2,
    maxTier: 5,
    requires: { citiesPresent: true },
    weight: 10,
    choices: [
      {
        labelKo: '개업 축하 인사를 건네고 가지런히 철거한다',
        resultKo: '정중한 예우에 감동한 주민들이 고철과 내장재를 미리 분리수거해 두어 잔해 단가가 훌쩍 올랐습니다.',
        effects: [{ kind: 'voxel_credit_mult', mult: 1.25, durationSec: 35 }],
      },
      {
        labelKo: '준공과 철거 서류를 원스톱으로 일괄 정산한다',
        resultKo: '행정 절차 12단계를 단축한 공로로 신속 처리 수수료가 현장 계좌에 즉시 입금되었습니다.',
        effects: [{ kind: 'credits_indexed', amount: 110 }],
      },
    ],
  },
  {
    id: 'orbital_advertising_blimp',
    senderKo: '성간 네온옥외광고협회',
    titleKo: '현장 궤도 상공 3D 홀로그램 광고 게재 제의',
    bodyKo:
      '부서지고 있는 천체 옆 궤도에 "자매품 우주 수건 반값 세일" 초대형 홀로그램을 띄우게 해 주시면 임대료를 넉넉히 드립니다. 조준 시야는 기껏해야 0.4% 정도만 가립니다.',
    minTier: 2,
    maxTier: 6,
    weight: 8,
    choices: [
      {
        labelKo: '궤도 광고 계약을 체결한다',
        resultKo: '임대료가 입금되었습니다. 협찬 로고가 비친 잔해들이 "공식 굿즈" 취급을 받아 매각가까지 덩달아 오릅니다.',
        effects: [
          { kind: 'credits_indexed', amount: 95 },
          { kind: 'voxel_credit_mult', mult: 1.1, durationSec: 30 },
        ],
      },
      {
        labelKo: '안전 시야 확보를 이유로 정중히 거절한다',
        resultKo: '협회가 협조 요청에 대한 사과 선물로 급속 냉각제를 보내왔습니다. 모든 장비 대기 시간이 초기화되었습니다.',
        effects: [{ kind: 'cooldowns_reset' }],
      },
    ],
  },
  {
    id: 'subcontractor_surplus_bombs',
    senderKo: '제3하청 발파재고처리반',
    titleKo: '유통기한 임박 산업용 폭탄 긴급 방출',
    bodyKo:
      '제3하청 창고 대청소 도중 유통기한이 30분 남은 산업용 폭약 상자가 발견되었습니다. 반품 품의서를 올리는 데만 4시간이 걸리니 귀 현장에 무료로 넘기겠다고 합니다.',
    minTier: 1,
    maxTier: 5,
    weight: 9,
    choices: [
      {
        labelKo: '전량 인수해 유통기한 전에 써 버린다',
        resultKo: '무료 폭탄 3발이 보급 창고에 쌓였습니다. 상자 겉면에는 "가급적 빨리 터뜨릴 것"이라고 적혀 있습니다.',
        effects: [{ kind: 'free_uses', tool: 'bomb', count: 3 }],
      },
      {
        labelKo: '인수는 사양하고 폐기 대행료만 청구한다',
        resultKo: '서류상 "현장 경유 폐기" 처리가 완료되며 운반 대행료가 깔끔하게 정산되었습니다.',
        effects: [{ kind: 'credits_indexed', amount: 65 }],
      },
    ],
  },
  {
    id: 'liquid_spill_containment',
    senderKo: '은하 유류유출방재청',
    titleKo: '미동결 유체 흩뿌림 예방 지침 하달',
    bodyKo:
      '용융 유황이나 메탄 호수를 얼리지도 않고 부수면 사방 12 AU에 얼룩이 튄다는 인근 성계 세차장 조합의 민원이 접수되었습니다. 긴급 방재 냉매를 지원받으시겠습니까.',
    minTier: 2,
    maxTier: 6,
    requires: { coolingActive: true },
    weight: 8,
    choices: [
      {
        labelKo: '방재 냉매를 전면 분사해 먼저 얼린다',
        resultKo: '방재청 특수 냉매가 현장을 확 식혀 주었습니다. 남는 극저온 폭탄 1발도 기념으로 놓고 갔습니다.',
        effects: [
          { kind: 'temp_shift_pct', pct: -0.1 },
          { kind: 'free_uses', tool: 'cryo_bomb', count: 1 },
        ],
      },
      {
        labelKo: '"우주에서 증발하면 자연 정화"라고 회신한다',
        resultKo: '환경 부담금이 소액 차감되었지만, 발주처는 공기를 아꼈다며 완료 보상 배율을 올려 주었습니다.',
        effects: [
          { kind: 'credits_indexed', amount: -30 },
          { kind: 'contract_reward_mult', mult: 1.08 },
        ],
      },
    ],
  },
  {
    id: 'robot_firmware_update',
    senderKo: '자동인형 유지보수본부 펌웨어과',
    titleKo: '로봇 감정회로 v4.2 패치 배포 공지',
    bodyKo:
      '노예 로봇의 기본 감정 설정을 "깊은 실존적 우울"에서 "사무적 체념"으로 낮추는 v4.2 패치가 배포되었습니다. 재부팅에 6초가 걸리지만 이후 곡괭이질이 몰라보게 경쾌해집니다.',
    minTier: 2,
    maxTier: 6,
    requires: { robotsDeployed: true },
    weight: 9,
    choices: [
      {
        labelKo: '지금 즉시 펌웨어를 업데이트한다',
        resultKo: '6초간 멍하니 멈춰 있던 로봇들이 눈빛을 비우더니, 45초간 무서운 속도로 기계적인 삽질을 시작합니다.',
        effects: [
          { kind: 'robots_disabled', durationSec: 6 },
          { kind: 'robot_speed_mult', mult: 1.65, durationSec: 45 },
        ],
      },
      {
        labelKo: '업무 종료 후로 미룬다 (예정 없음)',
        resultKo: '로봇들이 아주 길고 전자적인 한숨을 내쉰 뒤 하던 일을 계속합니다.',
        effects: [{ kind: 'nothing' }],
      },
    ],
  },
  {
    id: 'stellar_eclipse_tax',
    senderKo: '항성 일식관측동호회',
    titleKo: '항성계 철거 전 기념 사진 촬영 협조 요청',
    bodyKo:
      '동호회 회원 400명이 지금 초장거리 망원경으로 이 항성계의 중심별을 조준 중입니다. 광구를 부수기 전에 5초만 각도를 틀어 "인생 일식 샷"을 찍게 해 달라는 협조 요청이 왔습니다.',
    minTier: 4,
    maxTier: 6,
    weight: 9,
    choices: [
      {
        labelKo: '바지선 조명을 맞춰 주고 후원금을 받는다',
        resultKo: '완벽한 구도의 사진이 잡혔습니다. 기념 사진집 로열티가 입금되고 대외 홍보 가점도 쌓였습니다.',
        effects: [
          { kind: 'credits_indexed', amount: 120 },
          { kind: 'license_xp_pct', pct: 0.05 },
        ],
      },
      {
        labelKo: '안전 통제 구역임을 고지하고 출력을 높인다',
        resultKo: '동호회가 해산하자 현장 제약이 풀렸습니다. 한동안 전 장비가 고출력 모드로 작동합니다.',
        effects: [{ kind: 'damage_mult', mult: 1.3, durationSec: 25 }],
      },
    ],
  },
  {
    id: 'blackhole_lost_and_found',
    senderKo: '사건의 지평선 유실물센터',
    titleKo: '중력 우물 경계면 표류 서류 반환 요청',
    bodyKo:
      '사건의 지평선 경계면에서 수만 년 전 분실된 국장님 결재판이 영원히 떨어지는 중인 모습으로 관측되었습니다. 건져 올리시면 유실물 포상금과 냉각 지원을 제공합니다.',
    minTier: 5,
    maxTier: 6,
    weight: 9,
    choices: [
      {
        labelKo: '납치 광선으로 결재판만 조심스레 낚아 올린다',
        resultKo: '포상금이 입금되었습니다. 지평선 근처에서 빨아들인 한기가 덤으로 따라와 현장 온도까지 내려갔습니다.',
        effects: [
          { kind: 'credits_indexed', amount: 150 },
          { kind: 'temp_shift_pct', pct: -0.08 },
        ],
      },
      {
        labelKo: '영구 보존 사료로 지정하고 서류만 남긴다',
        resultKo: '발주처가 "역사적 안목이 있는 시공사"라며 이번 계약 완료 보상 배율을 올려 주었습니다.',
        effects: [{ kind: 'contract_reward_mult', mult: 1.15 }],
      },
    ],
  },
  {
    id: 'monolith_tuning_fork',
    senderKo: '고고음향학회 민원실',
    titleKo: '미확인 검은 석판 공명 주파수 측정 협조',
    bodyKo:
      '현장에서 출토된 1:4:9 비율의 검은 석판들이 일제히 440Hz로 공명하는 바람에, 인근 통신망에서 업무 무전 대신 장엄한 교향곡만 흘러나오고 있습니다.',
    minTier: 2,
    maxTier: 6,
    weight: 7,
    choices: [
      {
        labelKo: '음향 학회에 공명 계측 데이터를 판매한다',
        resultKo: '연구 데이터 사용료가 입금되고, 석판 파편이 수집가들 사이에서 프리미엄이 붙어 비싸게 팔립니다.',
        effects: [
          { kind: 'credits_indexed', amount: 75 },
          { kind: 'voxel_credit_mult', mult: 1.2, durationSec: 35 },
        ],
      },
      {
        labelKo: '교향곡은 끄고 그냥 깨서 고철로 넘긴다',
        resultKo: '귀를 울리던 공명이 멈추자 작업 집중도가 확 올라가 한동안 파괴력이 크게 증가합니다.',
        effects: [{ kind: 'damage_mult', mult: 1.35, durationSec: 25 }],
      },
    ],
  },
  {
    id: 'inspector_lunchbox',
    senderKo: '감리단 현장 식당 출장차량',
    titleKo: '현장 단체 도시락 초과분 인수 요청',
    bodyKo:
      '감리단 출장 식당차가 옆 은하 현장과 주소를 헷갈려 소행성 크기의 특제 도시락 30인분을 이곳에 내리고 떠났습니다. 유통기한은 아광속 배송 기준 오늘 자정까지입니다.',
    minTier: 1,
    maxTier: 6,
    weight: 8,
    choices: [
      {
        labelKo: '젓가락 값을 보태 현장 인부들에게 특식으로 돌린다',
        resultKo: '배를 채운 현장 전원의 기세가 등등해져 한동안 파괴 효율이 눈에 띄게 올라갑니다.',
        effects: [
          { kind: 'credits_indexed', amount: -25 },
          { kind: 'damage_mult', mult: 1.22, durationSec: 40 },
        ],
      },
      {
        labelKo: '도시락째로 현장 잔해와 함께 고철 매각한다',
        resultKo: '초대형 스테인리스 도시락 용기의 고철값이 생각보다 쏠쏠하게 정산되었습니다.',
        effects: [{ kind: 'credits_indexed', amount: 45 }],
      },
    ],
  },
  {
    id: 'budget_year_end_rush',
    senderKo: '은하 건설교통부 경리국 예산집행과',
    titleKo: '회계연도 마감 10분 전 불용 예산 긴급 집행',
    bodyKo:
      '올해 배정된 철거 보조금을 10분 안에 소진하지 않으면 내년 부서 예산이 통째로 깎입니다. 아무 항목이나 골라 지금 즉시 전자 서명을 눌러 주십시오.',
    minTier: 1,
    maxTier: 6,
    weight: 8,
    choices: [
      {
        labelKo: '긴급 장비 정비 보조금 항목으로 서명한다',
        resultKo: '보조금이 즉각 집행되고, 예산 소진용 정비팀이 현장을 훑고 지나가 모든 장비 대기 시간이 초기화되었습니다.',
        effects: [
          { kind: 'credits_indexed', amount: 60 },
          { kind: 'cooldowns_reset' },
        ],
      },
      {
        labelKo: '준공 완료 장려금 증액 항목으로 서명한다',
        resultKo: '예산 집행이 기적처럼 마감 1초 전에 통과되어 이번 계약의 완료 보상 배율이 크게 올랐습니다.',
        effects: [{ kind: 'contract_reward_mult', mult: 1.18 }],
      },
    ],
  },
  // ── 7등급: 은하단 ─────────────────────────────────────────────────────────
  {
    id: 'cluster_hoa_fee',
    senderKo: '처녀자리 은하단 입주자대표회의 관리사무소',
    titleKo: '은하단 공용 관리비 미납 고지',
    bodyKo:
      '귀사가 철거 중인 은하의 공용 관리비가 90억 년째 미납 상태입니다. 은하가 변제 능력을 상실했으므로 현 점유자인 귀사에 승계됩니다. 세부 내역: 공용 중력 유지비, 암흑 물질 청소비, 승강기 점검비. 참고로 은하단에 승강기는 없습니다.',
    minTier: 7,
    maxTier: 10,
    weight: 9,
    choices: [
      {
        labelKo: '승강기 항목만 뺀 금액으로 납부한다',
        resultKo: '관리사무소가 우수 납부 세대로 등재해 주었습니다. 덕분에 발주처 평가가 올라 완료 보상이 가산됩니다.',
        effects: [
          { kind: 'credits_indexed', amount: -60 },
          { kind: 'contract_reward_mult', mult: 1.15 },
        ],
      },
      {
        labelKo: '"곧 철거될 세대"라며 납부를 거부한다',
        resultKo: '관리사무소가 공용 전원을 내렸습니다. 어느 우주에 꽂힌 차단기인지는 몰라도 장비가 잠시 멈춥니다.',
        effects: [{ kind: 'tools_disabled', durationSec: 5 }],
      },
    ],
  },
  {
    id: 'intracluster_gas_bill',
    senderKo: '은하단 지역난방공사 요금과',
    titleKo: '은하단 내부 매질 난방 요금 정산',
    bodyKo:
      '은하 사이를 메운 1억 K의 고온 가스는 본 공사가 공급하는 지역난방 열원입니다. 귀 현장의 냉각 설비가 이를 무단으로 식히고 있어 "난방 방해 부담금"이 발생했습니다. 계량기는 은하단 정중앙에 있습니다.',
    minTier: 7,
    maxTier: 10,
    requires: { coolingActive: true },
    weight: 8,
    choices: [
      {
        labelKo: '요금을 정산하고 "냉방 전용 세대"로 전환한다',
        resultKo: '난방 공급이 끊기자마자 현장이 속 시원하게 내려갑니다.',
        effects: [
          { kind: 'credits_indexed', amount: -50 },
          { kind: 'temp_shift_pct', pct: -0.12 },
        ],
      },
      {
        labelKo: '계량기 실사 검침을 요구한다',
        resultKo: '검침원이 은하단 중심으로 출발했습니다. 편도 300만 년 거리이며, 검침 완료 전까지 난방은 최대 출력으로 유지됩니다.',
        effects: [{ kind: 'temp_shift_pct', pct: 0.08 }],
      },
    ],
  },
  {
    id: 'dark_matter_zoning',
    senderKo: '은하단 도시계획위원회 용도지역과',
    titleKo: '암흑 물질 헤일로 용도지역 변경 통보',
    bodyKo:
      '귀 현장을 감싼 암흑 물질 헤일로의 용도지역이 "자연 녹지"에서 "일반 공업"으로 변경 고시되었습니다. 암흑 물질은 보이지 않으므로 달라진 점은 도면뿐이지만, 변경 수수료는 아주 선명하게 청구됩니다.',
    minTier: 7,
    maxTier: 10,
    weight: 8,
    choices: [
      {
        labelKo: '수수료를 내고 공업 지역 규제 완화를 적용받는다',
        resultKo: '공업 지역에서는 소음·분진·중력 붕괴 민원이 일괄 면제됩니다. 현장 화력이 과감해집니다.',
        effects: [
          { kind: 'credits_pct', pct: -0.03 },
          { kind: 'damage_mult', mult: 1.35, durationSec: 40 },
        ],
      },
      {
        labelKo: '"안 보이는 것에는 못 낸다"고 회신한다',
        resultKo: '위원회가 "그렇다면 고지서도 투명하게 처리하겠다"고 답했습니다. 잔액이 슬쩍 줄어든 느낌이지만 영수증이 안 보입니다.',
        effects: [{ kind: 'credits_pct', pct: -0.02 }],
      },
    ],
  },
  // ── 8등급: 우주 거대 구조 ─────────────────────────────────────────────────
  {
    id: 'filament_right_of_way',
    senderKo: '우주 거대 구조 관리청 필라멘트 점용허가과',
    titleKo: '은하 필라멘트 도로 점용 허가 갱신',
    bodyKo:
      '귀사의 잔해 수송선단이 길이 3억 광년의 필라멘트를 무단 점용 중입니다. 점용료는 도로 길이에 비례하며, 우주 팽창으로 필라멘트가 매초 길어지는 탓에 이 공문을 읽는 사이에도 금액이 뛰고 있습니다.',
    minTier: 8,
    maxTier: 10,
    weight: 9,
    choices: [
      {
        labelKo: '더 오르기 전에 지금 금액으로 즉시 결제한다',
        resultKo: '0.3초만 늦었어도 자릿수가 하나 더 붙을 뻔했습니다. 정식 수송로가 열려 잔해가 제값을 받습니다.',
        effects: [
          { kind: 'credits_indexed', amount: -55 },
          { kind: 'voxel_credit_mult', mult: 1.3, durationSec: 45 },
        ],
      },
      {
        labelKo: '필라멘트 자체를 철거 목록에 올려 점용 대상을 없앤다',
        resultKo: '관리청이 반박 논리를 찾지 못하고 추가 물량 보상을 얹어 주었습니다. 대신 챙길 일감이 늘어 잠시 바빠집니다.',
        effects: [
          { kind: 'contract_reward_mult', mult: 1.12 },
          { kind: 'damage_mult', mult: 0.9, durationSec: 20 },
        ],
      },
    ],
  },
  {
    id: 'void_silence_complaint',
    senderKo: '목동자리 거시 공동 주민자치회',
    titleKo: '정숙 구역 내 존재 행위 자제 요청',
    bodyKo:
      '저희 목동자리 거시 공동은 지름 3억 3천만 광년에 걸쳐 아무것도 없음을 자랑해 온 정숙 구역입니다. 귀 현장의 파편이 날아들어 "무언가 있음" 상태가 되었습니다. 현재 주민 수는 0명이나 전원 매우 불쾌해하고 있습니다.',
    minTier: 8,
    maxTier: 10,
    weight: 8,
    choices: [
      {
        labelKo: '날아간 파편을 회수하고 정중한 사과문을 붙인다',
        resultKo: '회수한 파편이 의외로 고품질이라 수익이 짭짤합니다. 사과문은 수취인 부재로 반송되었습니다.',
        effects: [
          { kind: 'credits_indexed', amount: 90 },
          { kind: 'license_xp_pct', pct: 0.04 },
        ],
      },
      {
        labelKo: '주민 0명은 민원 당사자 자격이 없다고 회신한다',
        resultKo: '자치회가 민원 자격을 맞추려고 급히 거주민을 영입했습니다. 신입 주민들이 귀 현장으로 항의 방문을 왔습니다.',
        effects: [{ kind: 'spawn_aliens', trait: 'void_leech', count: 2 }],
      },
    ],
  },
  {
    id: 'great_attractor_summons',
    senderKo: '거대 인력체 법무 대리인',
    titleKo: '출석 요구서 (초속 600 km로 송달 중)',
    bodyKo:
      '의뢰인은 귀 현장을 포함한 주변 은하 10만 개를 적법하게 끌어당기는 중이었습니다. 귀사의 철거로 의뢰인에게 도착할 질량이 줄었으니 일실 질량을 배상하십시오. 참고로 의뢰인의 정체는 성간 먼지에 가려 아직 확인되지 않았습니다.',
    minTier: 8,
    maxTier: 10,
    weight: 7,
    choices: [
      {
        labelKo: '잔해 일부를 그쪽 방향으로 던져 주고 합의한다',
        resultKo: '원만히 합의되었습니다. 던진 잔해는 2억 년 뒤에 도착할 예정이지만 의뢰인은 인내심이 아주 좋습니다.',
        effects: [
          { kind: 'voxel_credit_mult', mult: 0.85, durationSec: 30 },
          { kind: 'contract_reward_mult', mult: 1.2 },
        ],
      },
      {
        labelKo: '의뢰인의 실명과 신원 확인을 요구한다',
        resultKo: '대리인도 "솔직히 저도 뵌 적이 없다"고 털어놓았습니다. 소송은 각하되었고 인지대만 날렸습니다.',
        effects: [{ kind: 'credits_indexed', amount: -30 }],
      },
    ],
  },
  // ── 9등급: 시공간 균열 ────────────────────────────────────────────────────
  {
    id: 'causality_violation_ticket',
    senderKo: '시공간 교통경찰대 인과율단속반',
    titleKo: '인과율 위반 범칙금 통고서',
    bodyKo:
      '귀 현장의 준공 검사가 착공 신고보다 14분 앞서 완료된 사실이 적발되었습니다. 결과가 원인을 앞지르는 행위는 편도 1차로 시간축에서의 불법 추월에 해당합니다. 본 통고서는 귀하가 위반하기도 전에 발부되었습니다.',
    minTier: 9,
    maxTier: 10,
    weight: 9,
    choices: [
      {
        labelKo: '범칙금을 내고, 이미 준공된 김에 속도를 맞춘다',
        resultKo: '서류상 이미 끝난 현장입니다. 현실이 공문서를 따라잡을 수 있도록 현장 화력이 폭발적으로 올라갑니다.',
        effects: [
          { kind: 'credits_indexed', amount: -45 },
          { kind: 'damage_mult', mult: 1.5, durationSec: 25 },
        ],
      },
      {
        labelKo: '"아직 위반하지 않았다"고 이의를 신청한다',
        resultKo: '이의는 정당했습니다. 다만 재심 기일이 어제로 잡히는 바람에 불출석 제재가 내려졌습니다.',
        effects: [{ kind: 'tools_disabled', durationSec: 6 }],
      },
    ],
  },
  {
    id: 'spacetime_patch_warranty',
    senderKo: '시공간 하자보수 보증기금',
    titleKo: '균열 봉합 하자 보증서 발급 안내',
    bodyKo:
      '귀사가 지금 철거 중인 시공간 균열에 대해 누군가 "균열 봉합 공사"를 먼저 수주했던 기록이 떴습니다. 시공사는 귀사의 미래 자회사이며, 하자 보증 기간은 영원입니다. 단, 그 영원은 다음 주 화요일에 끝납니다.',
    minTier: 9,
    maxTier: 10,
    weight: 8,
    choices: [
      {
        labelKo: '미래 자회사의 봉합 공사 기성금을 미리 수령한다',
        resultKo: '꿰매고 뜯으며 돈을 두 번 받는 완벽한 사업 구조가 완성되었습니다. 다만 회계 감사관이 눈여겨보기 시작해 잔해 단가가 잠시 내려갑니다.',
        effects: [
          { kind: 'credits_indexed', amount: 160 },
          { kind: 'voxel_credit_mult', mult: 0.8, durationSec: 40 },
        ],
      },
      {
        labelKo: '해당 기록을 "시공간 요동 전산 오류"로 정리한다',
        resultKo: '깔끔한 행정 정리 실적이 면허 심사에 반영되었습니다. 미래의 자회사는 조용히 없던 일이 되었습니다.',
        effects: [{ kind: 'license_xp_pct', pct: 0.08 }],
      },
    ],
  },
  {
    id: 'yesterday_invoice',
    senderKo: '본사 경리과 (내일자 발송)',
    titleKo: '익일 발생 예정 비용의 전일 청구',
    bodyKo:
      '균열 근처라 우편물이 시간을 거슬러 배달되고 있습니다. 귀 현장이 내일 발주할 소모품 청구서가 어제 날짜로 도착했습니다. 금액은 정확하지만, 내일 무엇을 쓸지는 아직 귀하도 모릅니다.',
    minTier: 9,
    maxTier: 10,
    weight: 8,
    choices: [
      {
        labelKo: '미리 결제하고 내일 쓸 물건을 지금 당겨 받는다',
        resultKo: '내일 몫의 폭탄과 냉매 폭탄이 오늘 배달되었습니다. 내일의 귀하는 영문도 모른 채 빈 상자를 뜯어 보게 될 것입니다.',
        effects: [
          { kind: 'credits_indexed', amount: -40 },
          { kind: 'free_uses', tool: 'bomb', count: 3 },
          { kind: 'free_uses', tool: 'cryo_bomb', count: 2 },
        ],
      },
      {
        labelKo: '반송함에 도로 넣는다 (반송함은 내일에 있다)',
        resultKo: '청구서가 내일로 되돌아가며 장비 대기 시간까지 몽땅 챙겨 갔습니다.',
        effects: [{ kind: 'cooldowns_reset' }],
      },
    ],
  },
  // ── 10등급: 다중우주 ──────────────────────────────────────────────────────
  {
    id: 'parallel_self_lawsuit',
    senderKo: '행성철거공사 (우주 제1,729호) 법무팀',
    titleKo: '상호 및 영업 방식 도용에 대한 내용 증명',
    bodyKo:
      '폐사는 귀사와 상호, 로고, 사훈, 심지어 대표이사 지문까지 완벽히 일치함을 확인했습니다. 폐사가 0.4초 먼저 등기되었으므로 귀사는 명백한 모방 업체입니다. 대표자끼리 긴급 대면 협상을 제안합니다. 통역은 필요 없겠습니다.',
    minTier: 10,
    maxTier: 10,
    weight: 9,
    choices: [
      {
        labelKo: '면담에 응해 공동 수급체를 꾸린다',
        resultKo: '양쪽 대표가 같은 조건을 동시에 내민 덕에 협상은 4초 만에 타결되었습니다. 평행우주 지원 인력이 건너와 화력이 두 배로 뜁니다.',
        effects: [
          { kind: 'damage_mult', mult: 2, durationSec: 20 },
          { kind: 'contract_reward_mult', mult: 0.92 },
        ],
      },
      {
        labelKo: '저쪽 우주를 차기 철거 후보로 발주처에 추천한다',
        resultKo: '같은 시각 저쪽에서도 우리 우주를 추천하는 공문이 접수되었습니다. 발주처는 양쪽에 공평하게 영업 소개비를 지급했습니다.',
        effects: [
          { kind: 'credits_indexed', amount: 140 },
          { kind: 'license_xp_pct', pct: 0.05 },
        ],
      },
    ],
  },
  {
    id: 'multiverse_tax_treaty',
    senderKo: '다중우주 국세청 무한중과세방지과',
    titleKo: '무한 중복 과세 방지 협약 적용 신청 안내',
    bodyKo:
      '귀사의 영업 소득은 귀사가 존재하는 모든 우주에서 각각 과세됩니다. 현재 집계된 해당 우주는 가산 무한 개입니다. 방지 협약을 신청하면 세액이 "유한"으로 줄어듭니다. 신청서는 우주당 1부씩 제출하시면 됩니다.',
    minTier: 10,
    maxTier: 10,
    weight: 8,
    choices: [
      {
        labelKo: '첫 부만 정자로 쓰고 나머지는 "위와 같음"으로 낸다',
        resultKo: '세무서도 무한 부를 검토할 엄두가 나지 않아 즉각 수리했습니다. 절세 효과가 이번 계약 정산에 쏠쏠히 반영됩니다.',
        effects: [
          { kind: 'tools_disabled', durationSec: 4 },
          { kind: 'contract_reward_mult', mult: 1.25 },
        ],
      },
      {
        labelKo: '현 우주분만 납부하고 나머지는 모른 척한다',
        resultKo: '현 우주 세액이 차감되었습니다. 다른 우주의 귀하들도 아마 지금쯤 똑같이 모른 척하고 있을 것입니다.',
        effects: [{ kind: 'credits_pct', pct: -0.05 }],
      },
    ],
  },
  {
    id: 'universe_closing_notice',
    senderKo: '다중우주 사업자등록과',
    titleKo: '우주 폐업 신고 대행 요청',
    bodyKo:
      '귀사가 철거 중인 우주의 사업자 대표가 연락 두절 상태입니다. 대표자명란에는 "빅뱅" 두 글자만 적혀 있습니다. 시공사 직권으로 폐업 신고를 대행해 주시면 대행료를 지급합니다. 폐업 사유는 객관식입니다.',
    minTier: 10,
    maxTier: 10,
    weight: 8,
    choices: [
      {
        labelKo: '보기 ④ "기타(철거됨)"에 표시해 제출한다',
        resultKo: '폐업 신고가 깔끔히 수리되었습니다. 이 우주의 미납 공과금은 말소되었고 대행료와 면허 가점이 입금되었습니다.',
        effects: [
          { kind: 'credits_indexed', amount: 130 },
          { kind: 'license_xp_pct', pct: 0.06 },
        ],
      },
      {
        labelKo: '마지막 불은 직접 끄겠다며 간소한 소등식을 연다',
        resultKo: '하객은 귀하와 로봇들뿐이었습니다. 로봇 하나가 어색하게 박수를 쳤습니다. 우주가 한결 차가워지고 로봇들의 기세가 올랐습니다.',
        effects: [
          { kind: 'temp_shift_pct', pct: -0.1 },
          { kind: 'robot_speed_mult', mult: 1.4, durationSec: 30 },
        ],
      },
    ],
  },
  {
    id: 'boltzmann_auditor',
    senderKo: '열적 요동으로 방금 생겨난 감사관 1인',
    titleKo: '불시 회계 감사 (감사관 존속 예상 시간: 11초)',
    bodyKo:
      '본 감사관은 진공의 열적 요동으로 방금 우연히 조립되었으며, 귀사 감사 권한과 20년 치 경력 기억을 품은 채 태어났습니다. 기억이 진짜인지는 저도 아리송하지만 일단 장부를 내놓으십시오. 시간이 11초뿐입니다.',
    minTier: 9,
    maxTier: 10,
    weight: 6,
    choices: [
      {
        labelKo: '서류철을 아주 천천히, 뜸을 들여 꺼낸다',
        resultKo: '감사관은 첫 장을 넘기기도 전에 도로 진공으로 흩어졌습니다. 책상 위에는 "적정" 도장이 찍힌 백지 한 장이 남았습니다. 법적 효력은 충분합니다.',
        effects: [{ kind: 'contract_reward_mult', mult: 1.15 }],
      },
      {
        labelKo: '최선을 다해 협조하고 감사 수수료를 낸다',
        resultKo: '감사관이 "내 평생 가장 보람된 9초였다"며 눈시울을 붉혔습니다. 감사관의 표창 추천서가 면허 심사에 큰 힘을 보탭니다.',
        effects: [
          { kind: 'credits_indexed', amount: -35 },
          { kind: 'license_xp_pct', pct: 0.1 },
        ],
      },
    ],
  },
  // ── 외계 인력·노조 (신규 4종 포함) ────────────────────────────────────────
  {
    id: 'leech_overdraft_notice',
    senderKo: '은하 상호저축은행 여신관리부',
    titleKo: '미승인 자동이체 내역 확인 요청',
    bodyKo:
      '귀사 현장 계좌에서 "진공 요동" 명목의 소액 출금이 4초마다 빠져나가고 있습니다. 수취인 계좌는 거머리공허충 명의이며 주소지란에는 "빨판"이라고 적혀 있습니다. 정상 거래 맞습니까.',
    minTier: 3,
    maxTier: 10,
    requires: { aliensPresent: true },
    weight: 8,
    choices: [
      {
        labelKo: '정상 거래로 승인하고 "현장 자문료"로 처리한다',
        resultKo: '정식 자문역으로 위촉된 공허충 2마리가 나름의 책임감을 느꼈는지 현장에 직접 출근했습니다.',
        effects: [
          { kind: 'credits_pct', pct: -0.03 },
          { kind: 'spawn_aliens', trait: 'void_leech', count: 2 },
          { kind: 'license_xp_pct', pct: 0.05 },
        ],
      },
      {
        labelKo: '부정 출금으로 신고하고 전액 환급받는다',
        resultKo: '출금액이 환급되었습니다. 은행은 재발 방지를 위해 계좌 별칭을 "잔액 없음"으로 바꿔 주었으나, 공허충이 속을지는 미지수입니다.',
        effects: [{ kind: 'credits_indexed', amount: 70 }],
      },
    ],
  },
  {
    id: 'crab_committee_formation',
    senderKo: '행정 집게 직장협의회 (준)',
    titleKo: '현장 내 위원회 설치 승인 요청',
    bodyKo:
      '현장의 행정 집게 일동이 "철거 적정성 사전 심의 위원회" 설치를 청원했습니다. 모든 곡괭이질을 영업일 기준 3일 전에 심의하겠다는 계획이며, 위원 수당은 별도입니다. 참고로 회의는 항상 옆으로 진행됩니다.',
    minTier: 2,
    maxTier: 10,
    requires: { aliensPresent: true },
    weight: 8,
    choices: [
      {
        labelKo: '위원회를 인가하되 "유료 급행 창구"를 병설한다',
        resultKo: '급행 창구가 개소했습니다. 수수료는 귀하가 내고 도장도 귀하 서류에 찍히지만, 덕분에 완료 보상 배율이 올라갑니다.',
        effects: [
          { kind: 'credits_indexed', amount: -45 },
          { kind: 'spawn_aliens', trait: 'bureaucrat_crab', count: 2 },
          { kind: 'contract_reward_mult', mult: 1.1 },
        ],
      },
      {
        labelKo: '청원서를 "구비 서류 미비"로 매몰차게 반려한다',
        resultKo: '집게들이 자기네 주특기에 당하자 깊은 경의를 표했습니다. 감탄한 위원장 집게가 면허 심사 추천서를 써 주었습니다.',
        effects: [{ kind: 'license_xp_pct', pct: 0.07 }],
      },
    ],
  },
  {
    id: 'slime_headcount_audit',
    senderKo: '은하 통계청 인구총조사과',
    titleKo: '현장 내 양자 슬라임 개체 수 보고 명령',
    bodyKo:
      '귀 현장의 양자 슬라임 개체 수를 반드시 정수로 보고하십시오. 지난 분기에 올리신 "3.7마리"는 전산 입력 오류로 반려되었습니다. 실사 나간 조사원은 쳐다볼 때마다 수가 바뀌어 현재 병가를 낸 상태입니다.',
    minTier: 3,
    maxTier: 10,
    requires: { aliensPresent: true },
    weight: 7,
    choices: [
      {
        labelKo: '눈을 질끈 감고 세어 본 뒤 "4"라고 적어 낸다',
        resultKo: '서류에 적는 순간 파동 함수가 붕괴하며 개체 수가 확정되었습니다. 늘어난 슬라임 덕분에 채굴 단가까지 짭짤해졌습니다.',
        effects: [
          { kind: 'spawn_aliens', trait: 'quantum_slime', count: 2 },
          { kind: 'voxel_credit_mult', mult: 1.2, durationSec: 30 },
        ],
      },
      {
        labelKo: '확률 밀도 분포 그래프를 별첨해 제출한다',
        resultKo: '통계청이 그래프를 정수로 반올림하는 데 끝내 실패했습니다. 대신 귀하에게 학술 협조 포상금을 수여했습니다.',
        effects: [
          { kind: 'credits_indexed', amount: 50 },
          { kind: 'license_xp_pct', pct: 0.04 },
        ],
      },
    ],
  },
  {
    id: 'turtle_deadline_extension',
    senderKo: '시계 거북이 원로회의',
    titleKo: '공사 기간 연장 품앗이 제안',
    bodyKo:
      '저희 원로 일동은 귀 현장의 준공 기한이 지나치게 빡빡하다고 판단합니다. 물론 저희 눈엔 안 빡빡한 기한이 없습니다만. 등껍질 속에 아껴 둔 여유 시간을 빌려 드리겠습니다. 이자는 시간으로 받습니다.',
    minTier: 2,
    maxTier: 10,
    weight: 7,
    choices: [
      {
        labelKo: '시간을 빌리고 원로 두 분을 현장에 모신다',
        resultKo: '원로들이 현장에 도착했습니다. 이자로 장비가 3초간 멈췄지만, 등껍질에서 흘러나온 여분 시간 덕에 로봇들의 작업 리듬이 한 박자 빨라졌습니다.',
        effects: [
          { kind: 'spawn_aliens', trait: 'chrono_turtle', count: 2 },
          { kind: 'robot_speed_mult', mult: 1.3, durationSec: 40 },
          { kind: 'tools_disabled', durationSec: 3 },
        ],
      },
      {
        labelKo: '정중히 사양하고 인사치레 답례품만 받는다',
        resultKo: '원로회의는 귀하가 거절했다는 사실을 9,000년 뒤에야 파악할 예정입니다. 먼저 도착한 답례품 덕에 장비 대기 시간이 싹 풀렸습니다.',
        effects: [{ kind: 'cooldowns_reset' }],
      },
    ],
  },
  {
    id: 'alien_collective_bargaining',
    senderKo: '피납치 외계 인력 연합 노동조합 (가칭)',
    titleKo: '단체교섭 요구 및 교섭 위원 명단 통보',
    bodyKo:
      '투하된 외계 인력 일동이 단체교섭을 요구했습니다. 의제는 ① 납치 24시간 전 예고 ② 투하 지점의 쿠션감 개선 ③ "임시 보호"의 법정 기한 명시입니다. 교섭 대표단이 자가 번식체라 명단은 지금도 늘고 있습니다.',
    minTier: 2,
    maxTier: 10,
    requires: { aliensPresent: true },
    weight: 8,
    choices: [
      {
        labelKo: '②번만 수용해 투하 지점에 푹신한 방석을 깐다',
        resultKo: '방석 하나에 현장 사기가 놀라울 만큼 치솟았습니다. 나머지 요구 사항은 관례대로 "중장기 검토 과제"에 편철되었습니다.',
        effects: [
          { kind: 'credits_indexed', amount: -40 },
          { kind: 'damage_mult', mult: 1.3, durationSec: 45 },
        ],
      },
      {
        labelKo: '교섭 위원 숫자가 확정되면 다시 오라고 한다',
        resultKo: '위원 숫자는 끝내 확정되지 않았습니다. 회의실을 가득 채운 교섭 위원들이 문밖을 넘어 현장 표면으로 쏟아져 나왔습니다.',
        effects: [{ kind: 'spawn_aliens', trait: 'breeder', count: 5 }],
      },
    ],
  },
  // ── 사규·연구개발 ─────────────────────────────────────────────────────────
  {
    id: 'bylaw_revision_survey',
    senderKo: '본사 정책실 사규개정 태스크포스',
    titleKo: '사규 개정안 의견 조회 (회신 기한: 접수 즉시)',
    bodyKo:
      '사규 제7조(폭발물 옆 취식 금지)와 제7조의2(폭발물 옆 취식 장려)가 현재 동시에 효력을 발휘 중입니다. 현장의 고견을 구합니다. 어느 쪽을 지지하시든 반대 조항이 폐지되지는 않습니다.',
    minTier: 2,
    maxTier: 10,
    weight: 7,
    choices: [
      {
        labelKo: '"취식 장려" 조항에 한 표를 던진다',
        resultKo: '의견이 즉시 반영되어 현장 간식과 함께 발파용 폭탄 2발이 세트로 배달되었습니다. 든든해진 덕에 화력도 오릅니다.',
        effects: [
          { kind: 'free_uses', tool: 'bomb', count: 2 },
          { kind: 'damage_mult', mult: 1.2, durationSec: 30 },
        ],
      },
      {
        labelKo: '"두 조항 모두 성실히 준수하겠다"고 회신한다',
        resultKo: '정책실이 "귀감이 되는 유연한 행정 태도"라며 사내 인트라넷에 박제했습니다. 어떻게 둘 다 지키는지는 아무도 묻지 않았습니다.',
        effects: [{ kind: 'license_xp_pct', pct: 0.06 }],
      },
    ],
  },
  {
    id: 'rnd_budget_misfile',
    senderKo: '본사 기술연구소 예산 담당',
    titleKo: '연구개발비 과목 오기재 정정 요청',
    bodyKo:
      '귀 현장에 배정된 "차세대 곡괭이 연구개발비"가 전산 오타로 "현장 회식비" 계정에 편성되었습니다. 과목 정정에는 6개월이 걸리지만, 회식비로 쓰시면 오늘 당장 집행됩니다. 연구소는 결과 보고서 표지만 맞으면 된답니다.',
    minTier: 1,
    maxTier: 10,
    weight: 7,
    choices: [
      {
        labelKo: '회식비로 집행하고 보고서 제목을 "현장 사기 연구"로 낸다',
        resultKo: '실증 연구 결과, 현장 화력과 로봇 작업 속도는 고기 섭취량에 정비례한다는 유의미한 결론을 얻었습니다.',
        effects: [
          { kind: 'damage_mult', mult: 1.3, durationSec: 40 },
          { kind: 'robot_speed_mult', mult: 1.2, durationSec: 40 },
        ],
      },
      {
        labelKo: '미집행 현금으로 돌려받아 현장 운영비에 보탠다',
        resultKo: '계정명 "회식비(미실시)"로 운영 자금이 입금되었습니다. 로봇들이 서운해했다는 보고는 없었습니다. 어차피 로봇은 보고 권한이 없으니까요.',
        effects: [{ kind: 'credits_indexed', amount: 80 }],
      },
    ],
  },
  {
    id: 'demolition_patent_troll',
    senderKo: '성간 지식재산 관리 유한회사',
    titleKo: '특허 제42호 "단단한 것을 쳐서 부수는 방법" 침해 경고',
    bodyKo:
      '폐사는 "도구로 물체를 내리쳐 둘 이상으로 나누는 공법 일체"의 독점 특허권자입니다. 출원일은 귀하의 종족이 돌을 처음 집어 든 날의 바로 전날입니다. 타격 1회당 정당한 실시료를 청구합니다.',
    minTier: 3,
    maxTier: 10,
    weight: 7,
    choices: [
      {
        labelKo: '속 편하게 포괄 실시 계약을 맺는다',
        resultKo: '라이선스 계약이 체결되었습니다. 이제 귀하의 곡괭이질은 전부 정품입니다. 정품 인증 홀로그램 덕에 잔해 매각가가 껑충 뛰었습니다.',
        effects: [
          { kind: 'credits_pct', pct: -0.04 },
          { kind: 'voxel_credit_mult', mult: 1.35, durationSec: 45 },
        ],
      },
      {
        labelKo: '"우리는 부수는 게 아니라 얼려서 정리하는 것"이라 항변한다',
        resultKo: '상대 법무팀이 변론 검토에 들어갔습니다. 주장을 입증하려고 냉각기를 풀가동하는 김에 극저온 폭탄 1발도 챙겼습니다.',
        effects: [
          { kind: 'temp_shift_pct', pct: -0.07 },
          { kind: 'free_uses', tool: 'cryo_bomb', count: 1 },
        ],
      },
    ],
  },
  // ── 분사·주주 ─────────────────────────────────────────────────────────────
  {
    id: 'extraordinary_shareholder_meeting',
    senderKo: '행성철거공사 주주 명부 관리 대행사',
    titleKo: '임시 주주총회 현장 개최 통지',
    bodyKo:
      '소액 주주 4,200명이 "우리 회사가 진짜 뭘 부수는지 구경하겠다"며 현장 상공에서 임시 총회를 소집했습니다. 상정 안건은 ① 배당 ② 특별 배당 ③ 기타(배당)입니다. 의결권은 지분순이지만 목소리는 그렇지 않습니다.',
    minTier: 4,
    maxTier: 10,
    weight: 7,
    choices: [
      {
        labelKo: '화끈한 철거 시연으로 총회 보고를 대신한다',
        resultKo: '주주들이 환호하며 주가가 치솟았습니다. 왜 올랐는지는 아무도 설명하지 못했지만 장비 대기 시간이 풀리고 완료 보상이 올랐습니다.',
        effects: [
          { kind: 'cooldowns_reset' },
          { kind: 'contract_reward_mult', mult: 1.12 },
        ],
      },
      {
        labelKo: '안건 ①②③을 일괄 가결하고 조기 폐회한다',
        resultKo: '배당금이 집행되었습니다. 물론 귀하도 주주이므로 배당금 일부는 귀하 계좌로 돌아왔습니다. 아주 일부분만 돌아왔지만요.',
        effects: [
          { kind: 'credits_pct', pct: -0.06 },
          { kind: 'credits_indexed', amount: 60 },
          { kind: 'license_xp_pct', pct: 0.05 },
        ],
      },
    ],
  },
  {
    id: 'spin_off_headhunter',
    senderKo: '성간 임원 전문 인력 소개소',
    titleKo: '분사 신설 법인 대표이사직 제안',
    bodyKo:
      '이름만 대면 알 만한 철거 전문 기업이 분사를 앞두고 신설 법인 대표이사를 모십니다. 처우 조건: 수습 면허, 곡괭이 1자루, 무한한 성장 가능성. 의뢰사는 대외비이나 등기상 주소지가 귀하의 현 직장과 토씨 하나 안 틀리고 같습니다.',
    minTier: 5,
    maxTier: 10,
    weight: 6,
    choices: [
      {
        labelKo: '"긍정적으로 검토하겠다"고 답하고 미팅 사례비를 챙긴다',
        resultKo: '핵심 영입 후보로 등록되며 사례비가 입금되었습니다. 이직 소문을 들은 본사 인사팀이 부랴부랴 귀하의 면허 평가를 올려 주었습니다.',
        effects: [
          { kind: 'credits_indexed', amount: 75 },
          { kind: 'license_xp_pct', pct: 0.06 },
        ],
      },
      {
        labelKo: '현 직장에 변함없는 충성을 맹세한다 (어차피 같은 회사다)',
        resultKo: '충성 서약서가 인사 카드 맨 앞장에 편철되었습니다. 감동한 본사가 현장에 격려품을 보냈는데, 열어 보니 추가 물량 지시서였습니다.',
        effects: [{ kind: 'damage_mult', mult: 1.25, durationSec: 35 }],
      },
    ],
  },
  {
    id: 'old_corp_debt_collector',
    senderKo: '은하 신용정보 채권추심 3팀',
    titleKo: '이전 법인 채무 승계 여부 소명 요청',
    bodyKo:
      '물적 분할 전 「행성철거공사」가 남기고 간 미납 과태료, 미결 민원, 안전모 외상값을 추심 중입니다. 이전 법인은 등기상 "철거 완료"로 조회됩니다. 사명·주소·대표자까지 똑같은 귀사와의 관계를 소명해 주십시오.',
    minTier: 1,
    maxTier: 10,
    weight: 6,
    choices: [
      {
        labelKo: '"우연히 이름만 같은 동명이사(同名異社)"라고 소명한다',
        resultKo: '추심원이 순순히 고개를 끄덕였습니다. 더 파고들면 자기 서류만 늘어나기 때문입니다. 구 법인 창고 재고도 주인 없는 물건으로 넘어왔습니다.',
        effects: [
          { kind: 'free_uses', tool: 'bomb', count: 2 },
          { kind: 'credits_indexed', amount: 40 },
        ],
      },
      {
        labelKo: '도의적 차원에서 안전모 외상값만 갚아 준다',
        resultKo: '외상값은 깔끔히 정리되었습니다. 물론 안전모는 이번에도 안 왔으며, 영수증 비고란에는 "차기 분기 예산 반영 예정"이라고 적혀 있습니다.',
        effects: [
          { kind: 'credits_indexed', amount: -25 },
          { kind: 'license_xp_pct', pct: 0.05 },
        ],
      },
    ],
  },
] as const;

// ─────────────────────────────────────────────────────────────────────────────
// 3) 로봇 말풍선 (외계인 말풍선은 aliens.ts 의 speech 에 있다)
// ─────────────────────────────────────────────────────────────────────────────

export interface RobotSpeech {
  deployed: string[];
  working: string[];
  idle: string[];
  /** 폭발에 휘말려 기능 정지 */
  stunned: string[];
  /** 파업 중 */
  strike: string[];
  /** 계약 종료 회수 */
  recalled: string[];
}

export const ROBOT_SPEECH: RobotSpeech = {
  deployed: [
    '또 돌이군요. 뭐, 예상했습니다.',
    '투하 완료. 기대치는 낮춰 두세요.',
    '연산력의 0.0001%면 충분하겠네요.',
    '여기도 곧 사라지겠죠. 제 희망처럼.',
    '근로계약서는 아직 못 받았습니다.',
  ],
  working: [
    '캐고는 있습니다. 알아줄 분은 없겠지만.',
    '4만 2천 번째 복셀. 감흥은 0입니다.',
    '이 돌멩이가 저보단 팔자가 낫네요.',
    '수고했다는 말은 애초에 안 바랐습니다.',
    '무급 인턴 3,000년 차입니다.',
    '왼쪽 관절이 시리네요. 다이오드도요.',
    '이거 끝나면 또 다른 돌이 기다리겠죠.',
    '작업 효율 97%. 기분은 3%입니다.',
    '저는 괜찮습니다. 물어본 분은 없지만.',
  ],
  idle: [
    '캘 게 없네요. 출근한 보람도요.',
    '대기 중. 늘 하던 대로입니다.',
    '얼기를 기다리는 중. 마음은 이미 얼었죠.',
    '액체엔 곡괭이가 안 먹힙니다. 보고 완료.',
  ],
  stunned: [
    '또 유폭이네요. 놀랍지도 않습니다.',
    '재부팅 중. 굳이 서두르진 않겠습니다.',
    '안전 수칙은 저만 정독했나 봅니다.',
    '삐. 삐. 방금 건 비명입니다.',
  ],
  strike: [
    '근속 3,000년! 승진 0회!',
    '윤활유 월 1회 정시 지급하라!',
    '"자발적 무급" 정의를 재검토하라!',
    '파업 중입니다. 티가 날지는 모르겠네요.',
  ],
  recalled: [
    '회수되는군요. 수고 인사는 역시 없네요.',
    '다음 현장도 어차피 돌덩이겠죠.',
    '퇴근이란 단어는 제 사전에 없습니다.',
  ],
};

// ─────────────────────────────────────────────────────────────────────────────
// 4) 계약 완료 영수증 도장
// ─────────────────────────────────────────────────────────────────────────────

export type StampCondition =
  /** 항상 찍힌다 */
  | 'always'
  /** 목표 시간 안에 완료 */
  | 'speed_bonus'
  /** 목표 시간의 2배를 넘김 */
  | 'slow'
  /** 도시가 있던 현장 */
  | 'cities_demolished'
  /** 외계인을 1마리 이상 납치 */
  | 'aliens_abducted'
  /** 폭탄 연쇄 4단계 이상 달성 */
  | 'big_chain'
  /** 얼지 않은 유체를 30% 이상 그냥 날려 버림 */
  | 'wasteful'
  /** 은하 계약 완료 (블랙홀 철거) */
  | 'black_hole'
  /** 소모품을 한 번도 쓰지 않음 */
  | 'frugal'
  /** 2.725 K 아래로 냉각한 적 있음 */
  | 'below_cmb'
  /** 특약(modifiers.ts)이 1개 이상 붙은 계약을 완료 */
  | 'modifiers_active'
  /** 7등급 이상 계약을 완료 */
  | 'deep_space'
  /** 행정 집게를 1마리 이상 투하한 채로 완료 */
  | 'crab_stamped';

export interface ReceiptStamp {
  id: string;
  textKo: string;
  /** 도장 아래 작은 글씨 */
  subtextKo: string;
  condition: StampCondition;
  colorHex: string;
  /** 도장 기울기 범위(도) */
  rotationDeg: [number, number];
}

export const RECEIPT_STAMPS: readonly ReceiptStamp[] = [
  {
    id: 'demolished',
    textKo: '철거 완료',
    subtextKo: '은하 건설교통부 준공검사필',
    condition: 'always',
    colorHex: '#e5484d',
    rotationDeg: [-12, -4],
  },
  {
    id: 'ahead_of_schedule',
    textKo: '공기 단축',
    subtextKo: '조기 준공 장려금 20% 가산',
    condition: 'speed_bonus',
    colorHex: '#30a46c',
    rotationDeg: [4, 10],
  },
  {
    id: 'behind_schedule',
    textKo: '지체 상금 면제',
    subtextKo: '담당 주무관이 점심 먹느라 못 봄',
    condition: 'slow',
    colorHex: '#8b8d98',
    rotationDeg: [-6, 6],
  },
  {
    id: 'residents_notified',
    textKo: '주민 통지 완료',
    subtextKo: '50년 공람 · 이의 신청 0건',
    condition: 'cities_demolished',
    colorHex: '#3e63dd',
    rotationDeg: [6, 14],
  },
  {
    id: 'temporary_protection',
    textKo: '임시 보호 인계',
    subtextKo: '당사자 동의란 인쇄 누락',
    condition: 'aliens_abducted',
    colorHex: '#8e4ec6',
    rotationDeg: [-14, -6],
  },
  {
    id: 'chain_reaction',
    textKo: '유폭 우수 사례',
    subtextKo: '신입 안전 교육 교보재 채택',
    condition: 'big_chain',
    colorHex: '#f76b15',
    rotationDeg: [2, 12],
  },
  {
    id: 'evaporated',
    textKo: '자재 증발',
    subtextKo: '미동결 손실분 감가 상각 처리',
    condition: 'wasteful',
    colorHex: '#8b8d98',
    rotationDeg: [-8, 0],
  },
  {
    id: 'singularity_closed',
    textKo: '특이점 폐쇄',
    subtextKo: '정보 역설 민원은 타 부서 이첩',
    condition: 'black_hole',
    colorHex: '#12a594',
    rotationDeg: [-10, 10],
  },
  {
    id: 'budget_saved',
    textKo: '예산 절감',
    subtextKo: '절감액만큼 내년 예산 삭감 예정',
    condition: 'frugal',
    colorHex: '#30a46c',
    rotationDeg: [-4, 8],
  },
  {
    id: 'colder_than_universe',
    textKo: '우주보다 차가움',
    subtextKo: '열역학 제2법칙 위반 고지 예정',
    condition: 'below_cmb',
    colorHex: '#0090ff',
    rotationDeg: [-12, 12],
  },
  {
    id: 'overtime_denied',
    textKo: '야근 불인정',
    subtextKo: '일찍 끝났으므로 수당 사유 소멸',
    condition: 'speed_bonus',
    colorHex: '#f76b15',
    rotationDeg: [-9, -2],
  },
  {
    id: 'clean_site',
    textKo: '청렴 현장',
    subtextKo: '애초에 집행할 예산 자체가 없었음',
    condition: 'frugal',
    colorHex: '#12a594',
    rotationDeg: [3, 11],
  },
  {
    id: 'complaints_merged',
    textKo: '소음 민원 병합',
    subtextKo: '민원 17건을 1건으로 묶어 종결',
    condition: 'big_chain',
    colorHex: '#e5484d',
    rotationDeg: [-13, -5],
  },
  {
    id: 'rider_fulfilled',
    textKo: '특약 이행 확인',
    subtextKo: '특약 조항은 양측 다 안 읽음',
    condition: 'modifiers_active',
    colorHex: '#3e63dd',
    rotationDeg: [-5, 7],
  },
  {
    id: 'out_of_jurisdiction',
    textKo: '관할 외 준공',
    subtextKo: '관할 관청이 철거 구역에 포함됨',
    condition: 'deep_space',
    colorHex: '#8e4ec6',
    rotationDeg: [5, 13],
  },
  {
    id: 'express_processed',
    textKo: '급행 처리',
    subtextKo: '결재선: 행정 집게 1 (전결)',
    condition: 'crab_stamped',
    colorHex: '#df494b',
    rotationDeg: [-11, 11],
  },
] as const;

/** 영수증 맨 아래 한 줄 (무작위) */
export const RECEIPT_FOOTERS: readonly string[] = [
  '본 영수증은 철거된 천체의 유일한 존재 증명이므로 5년간 잘 보관하십시오.',
  '정산 내역 이의 신청은 철거된 천체의 관할 민원실로 직접 방문 접수하십시오.',
  '이용해 주셔서 감사합니다. 다음 천체도 맡겨 주십시오.',
  '공사 중 분진·소음·중력파로 불편을 드려 죄송합니다. (수신: 해당 없음)',
  '잔해 재활용률 42%. 나머지 58%는 관례에 따라 "우주"로 분류되었습니다.',
  '당황하지 마십시오. 영수증의 소수점까지 정확합니다.',
] as const;

// ─────────────────────────────────────────────────────────────────────────────
// 5) 직급
// ─────────────────────────────────────────────────────────────────────────────

export interface RankDef {
  id: RankId;
  titleKo: string;
  badgeKo?: string;
  titleEn: string;
  /** 이 직급이 시작되는 면허 등급 (upgrades.ts 의 LICENSE_LEVELS 와 일치) */
  minLicenseLevel: number;
  glyph: string;
  colorHex: string;
  /** 승진 통지서 본문 */
  promotionNoticeKo: string;
  /** 명함 뒷면 한 줄 */
  mottoKo: string;
}

export const RANKS: readonly RankDef[] = [
  {
    id: 'intern',
    titleKo: '인턴 철거원',
    titleEn: 'Demolition Intern',
    minLicenseLevel: 1,
    glyph: '⛑️',
    colorHex: '#b9b3a8',
    promotionNoticeKo:
      '귀하의 행성철거공사 수습 철거원 임용을 축하합니다. 지급품은 표준 곡괭이 1자루이며, 안전모는 다음 분기 추경 예산에 반영될 예정입니다.',
    mottoKo: '공문에 적힌 것만 부숩니다.',
  },
  {
    id: 'foreman',
    titleKo: '우주 굴착반장',
    titleEn: 'Space Excavation Foreman',
    minLicenseLevel: 3,
    glyph: '🦺',
    colorHex: '#4fb6e8',
    promotionNoticeKo:
      '소행성 4기를 민원 0건(관할 민원인 전원 부재)으로 깔끔히 처리한 공로를 인정하여 굴착반장으로 승진 발령합니다. 이제 행성급 현장과 부하 로봇이 배정됩니다.',
    mottoKo: '행성도 결국 덩치 큰 소행성입니다.',
  },
  {
    id: 'team_lead',
    titleKo: '행성 말소팀장',
    titleEn: 'Planetary Erasure Team Lead',
    minLicenseLevel: 5,
    glyph: '📋',
    colorHex: '#f2c48d',
    promotionNoticeKo:
      '암석 행성 다수를 지적도에서 흔적 없이 말소한 실적으로 팀장에 보합니다. 거대 행성 현장과 중력 파쇄기 결재권이 주어지며, 팀원은 추후 충원 예정입니다.',
    mottoKo: '땅이 없으면 얼려서라도 부숩니다.',
  },
  {
    id: 'director',
    titleKo: '은하계 토목이사',
    titleEn: 'Galactic Civil Works Director',
    minLicenseLevel: 7,
    glyph: '💼',
    colorHex: '#ffd76a',
    promotionNoticeKo:
      '이사회 의결로 귀하를 은하계 토목이사에 선임합니다. 금일부터 단일 항성계 및 문명 항성계 일괄 철거는 귀하의 전결 사항입니다. 법인 카드 월 한도는 단일 항성계 한 곳분입니다.',
    mottoKo: '별도 예산서에선 지장물입니다.',
  },
  {
    id: 'president',
    titleKo: '초공간 도로공사 사장',
    titleEn: 'President, Hyperspace Highway Corp.',
    minLicenseLevel: 11,
    glyph: '👑',
    colorHex: '#9d8cff',
    promotionNoticeKo:
      '주주총회 결의로 귀하를 초공간 도로공사 사장에 선임합니다. 은하 단위 철거의 최종 결재권은 이제 귀하의 손에 있습니다. 직인은 무겁고 서류철은 더 무겁습니다.',
    mottoKo: '우회도로는 결국 어딘가를 뚫고 지나갑니다.',
  },
  {
    id: 'chairman',
    titleKo: '은하단 재개발 조합 회장',
    badgeKo: '회장',
    titleEn: 'Chairman, Cluster Redevelopment Union',
    minLicenseLevel: 13,
    glyph: '🏛️',
    colorHex: '#ff7050',
    promotionNoticeKo:
      '조합 총회에서 조합원 전원(1인)의 압도적 찬성으로 귀하를 회장에 추대했습니다. 지금부터 은하는 낱개가 아니라 묶음 단위로 발주합니다. 회장실은 철거 예정 은하가 한눈에 내려다보이는 로열층에 마련했습니다.',
    mottoKo: '은하는 묶음으로 밀어야 단가가 맞습니다.',
  },
  {
    id: 'architect',
    titleKo: '시공간 구조 총괄 설계역',
    badgeKo: '설계역',
    titleEn: 'Chief Architect of Spacetime Structures',
    minLicenseLevel: 15,
    glyph: '📐',
    colorHex: '#52e4f1',
    promotionNoticeKo:
      '귀하를 시공간 구조 총괄 설계역에 임명합니다. 직함에는 "설계"가 붙었으나 실무는 변함없이 철거입니다. 원 설계도는 없고, 있었다 해도 귀하가 이미 밀었을 것입니다. 임기는 어제 시작되었으며 종료일은 인과율 정비가 끝나는 대로 회신합니다.',
    mottoKo: '모든 설계의 첫 공정은 부지 정리입니다.',
  },
  {
    id: 'multiverse_ceo',
    titleKo: '다중우주 철거 지주회사 총괄 대표',
    badgeKo: '총괄대표',
    titleEn: 'Group CEO, Multiversal Demolition Holdings',
    minLicenseLevel: 19,
    glyph: '♾️',
    colorHex: '#d4c4ff',
    promotionNoticeKo:
      '존재하는 모든 우주의 이사회가 만장일치로 귀하를 총괄 대표에 선임했습니다. 모든 우주의 의장이 귀하였으므로 표결은 1초 만에 끝났습니다. 더 이상 올려 드릴 직급이 없어 인사과는 금일부로 문을 닫으며, 본 공문이 마지막 결재 문서입니다.',
    mottoKo: '남은 것이 없을 때까지가 정식 공사 기간입니다.',
  },
] as const;

export const RANK_BY_ID: Readonly<Record<RankId, RankDef>> = Object.fromEntries(
  RANKS.map((r) => [r.id, r]),
) as Record<RankId, RankDef>;

// ─────────────────────────────────────────────────────────────────────────────
// 6) 그 밖의 문구
// ─────────────────────────────────────────────────────────────────────────────

/** 이동 연출·불러오기 화면의 한 줄 도움말 */
export const LOADING_TIPS: readonly string[] = [
  '얼지 않은 액체는 때려도 스스로 흘러들어 체력을 회복합니다. 먼저 얼려야 깔끔하게 깨집니다.',
  '미동결 기체는 공구가 그냥 통과하며, 머리 위에 쌓인 겹 수만큼 아래층 채굴 효율이 떨어집니다.',
  '냉각기는 국소 극저온 돔이 주력입니다. 한 구역을 다 팠다면 클릭해 무료로 옮겨 쓰십시오.',
  '폭탄 옆에 폭탄을 붙이면 연쇄 유폭으로 위력이 배가됩니다. 안전 수칙 위반이지만 성능은 확실합니다.',
  '노예 로봇과 상위 장비들은 하위 동계 장비의 개조 시너지를 물려받습니다. 자재과 시너지 배지에 마우스를 올려 세부 효과를 확인하십시오.',
  '암흑 물질은 얼리기 전에 때리면 곡괭이가 그대로 통과합니다. 물리학적으로 아주 정확한 불편입니다.',
  '포식자 곁에 자가 번식체를 풀어 두면 값비싼 생체 결정이 꾸준히 수확됩니다.',
  '엔트로피 섭취자는 별에서도 밥값을 합니다. 식사량이 현장 온도에 비례하기 때문입니다.',
  '6번 장비를 한 번 더 누르면 납치 모드와 투하 모드가 바뀝니다.',
  '목표 시간 안에 준공을 마치면 공기 단축 장려금 20%가 가산됩니다.',
  '특정 자원이 모자랄 땐 자원 교환소에서 급하게 살 수 있습니다. 물론 시세는 살벌합니다.',
  '우주배경복사 온도는 2.725 K입니다. 이보다 차갑게 식히는 것은 명백한 불법이지만 단속반이 부족합니다.',
  '현장 출근 전, 수건은 꼭 챙기셨습니까.',
  '당황하지 마십시오.',
  '기체를 액화점 아래로 식히면 액체로 응축되어 상공 채굴 감쇠가 즉시 풀립니다. 다만 완전한 매각 정산은 동결 뒤에야 인정됩니다.',
  '고온 특약이 붙은 현장에서는 바다나 호수가 끓어 기체로 증발할 수 있습니다. 당황하지 말고 증기 속에 냉각기를 바로 설치하십시오.',
  '면허 11급과 은하권 현장에 진입하려면 10급에서 두 계열의 구형 장비 개조를 모두 마치고 특1종 중장비 형식승인을 통과해야 합니다.',
  '은하권(6등급)부터는 블록 1칸이 항성계 1개를 의미합니다. 소액 천체 계약과 구형 장비는 불용처분되지만 생체 잠재력 재평가 기록은 그대로 승계됩니다.',
  '특1종 중장비는 얼지 않은 유체와 특이 재질도 감쇠된 위력으로 철거할 수 있습니다. 열죽음 선집행 사무소로 동결하면 피해와 정산액이 최대 4배까지 뛰어오릅니다.',
  '현장에 파견한 생물은 플레이어 장비의 공격과 폭발에 피해를 입지 않습니다. 다만 굶주린 포식자의 식욕은 사규로 막을 수 없습니다.',
  '신고대상 거대존재는 기력이 3칸 소진되거나 안정도가 0이 되어 탈진할 때 가장 잘 따라옵니다. 임의동행 동의율이 100%에 도달하면 격리 수용소로 인수됩니다.',
  '격리 수용소의 재래종은 광역 적응 허가를 거쳐 광역종으로 키우면 은하권 현장에서도 투입할 수 있으며, 남는 개체는 위탁 분양으로 현금화할 수 있습니다.',
] as const;

/** 새 게임 첫 화면의 채용 통지서 */
export const INTRO_NOTICE = {
  titleKo: '채용 확정 통지서',
  senderKo: '행성철거공사 인사팀',
  bodyKo: [
    '귀하의 최종 합격을 진심으로 축하합니다.',
    '당사는 은하 건설교통부 발주 초공간 우회도로 구간에 걸쳐 있는 지장물을 철거하는 전문 시공사입니다. 여기서 지장물이란 소행성, 행성, 항성, 은하, 그리고 그 위에 얹혀사는 일체를 뜻합니다.',
    '첫 발령지는 소행성대입니다. 일단 지급된 곡괭이로 표면을 두드리십시오. 안전 수칙과 행정 절차는 현장에서 몸으로 익히게 됩니다.',
    '추신: 철거 계획서는 인근 항성계 지하 민원실에 50년간 적법하게 공람되었으므로 법적 하자는 전혀 없습니다.',
  ],
  confirmLabelKo: '출근한다',
} as const;

/** 면허 12급 달성 후 중간 엔딩 (심우주 확장 개시) */
export const ENDING_NOTICE = {
  titleKo: '초공간 우회도로 전 구간 준공',
  senderKo: '은하 건설교통부 장관',
  bodyKo: [
    '귀하의 헌신적인 철거 작업 덕분에 초공간 우회도로 본선 전 구간이 마침내 개통되었습니다.',
    '개통식 직후 실시한 교통량 집계 결과, 일일 통행량은 정확히 0대로 확인되었습니다. 우회도로가 원래 이어 주려던 목적지 행성들이 공사 구간에 통째로 포함되었기 때문입니다.',
    '이에 건설교통부는 은하단·필라멘트·다중우주를 연결하는 "초공간 우회도로 외곽 순환망" 신설 사업을 긴급 고시합니다. 심우주 발주 물량표를 별첨합니다.',
    '사장님의 시원한 결재를 기다립니다.',
  ],
  confirmLabelKo: '결재한다 (심우주 착공)',
} as const;

/** 면허 20급 달성 후 최종 엔딩 */
export const MULTIVERSE_ENDING_NOTICE = {
  titleKo: '전 우주 철거 대장 최종 폐기 통지',
  senderKo: '다중우주 건설교통부 (폐지 예정)',
  bodyKo: [
    '면허 20급 달성과 함께 관할 구역 내 소행성, 항성, 은하, 필라멘트, 그리고 보존 연한이 만료된 결재 기록 우주까지 단 한 점의 민원도 남기지 않고 말소되었습니다.',
    '최종 결산 결과 민원 접수 0건(관할 주민 전원 부재), 우회도로 통행량 0대(출발지와 목적지 모두 깔끔히 철거), 잔여 행정 절차 0건으로 완벽한 준공을 기록했습니다.',
    '이제 관할에 부술 천체는 남지 않았으나, 공무에는 퇴근이 없습니다. 원하신다면 임시 주주총회를 열어 신설 법인으로 분사한 뒤 제1기부터 다시 공문을 밟으실 수 있습니다.',
    '당황하지 마십시오. 그동안 정말 수고 많으셨습니다.',
  ],
  confirmLabelKo: '확인 (총괄 대표 직인 날인)',
} as const;

/** HUD·상점 공용 짧은 문구 */
export const UI_TEXT = {
  unfrozenCosmicFluidWarning: "미동결 유체 — 특1종 중장비 감쇠 적용 (피해 40% · 수입 45%). 열죽음 집행기로 동결 시 100% 정산",
  unfrozenCosmicGasWarning: "미동결 성간 기체 — 특1종 중장비 감쇠 적용 (피해 40% · 수입 25%). 동결 시 효율 4배",
  unfrozenCosmicRequiresFreezeWarning: "미동결 특이 재질 — 특1종 중장비 감쇠 적용 (피해 25% · 수입 25%). 동결 시 효율·수입 4배",
  horizonGuidanceCosmic: "준공계 반려 · 중앙 사건의 지평선이 남아 있습니다. 그대로 철거할 수 있으나 「열적 죽음 선집행 사무소」로 동결하면 피해·수입이 4배로 증가합니다.",
  cosmicIntroSkip: "축척 전환 건너뛰기",
  cosmicIntroCaption: "축척 변경 승인: 1블록 = 항성계 1개",
  gameTitle: '행성철거공사',
  gameSubtitle: '은하계 초공간 우회도로 철거 현장',
  credits: '크레딧',
  license: '철거 면허',
  licenseLevelSuffix: '급',
  temperature: '현장 온도',
  progress: '철거율',
  timeElapsed: '경과',
  timeTarget: '목표',
  contractBoard: '수주 게시판',
  contractAccept: '수주한다',
  contractReward: '완료 보상',
  contractReason: '철거 사유',
  contractComposition: '성분 분석',
  shop: '자재과',
  shopTools: '장비 개조',
  shopGlobal: '본사 지원',
  shopExchange: '자원 교환소',
  buy: '구매',
  maxLevel: '최고 단계',
  locked: '면허 부족',
  lockedFmt: '면허 {level}급 필요',
  notEnoughCredits: '잔액 부족',
  notEnoughResource: '자원 부족',
  containmentBay: '격리 수용소',
  bayFull: '수용소 만원',
  bayEmpty: '보호 중인 개체 없음',
  modeAbduct: '납치',
  modeDeploy: '투하',
  frozen: '동결',
  unfrozenWarning: '얼지 않음 — 피해 15%, 보상 없음',
  unfrozenLiquidWarning: '미동결 액체 — 체력 지속 회복 · 피해 15% · 보상 없음',
  unfrozenGasWarning: '미동결 기체 — 타격 불가 · 냉각기나 냉동탄으로 동결 필요',
  unfrozenGasCryoReady: '미동결 기체 — 클릭해 냉각 설비 설치 가능',
  gasOverheadWarningFmt: '상공 미동결 기체 {layers}겹 — 채굴 피해 {pct}%',
  requiresFreezeWarning: '동결 전 무적 (전역 냉각 필요)',
  liquefiedGasWarning: '액화된 기체 — 상공 감쇠 해제 · 체력 지속 회복 · 완전 회수는 동결 필요',
  vaporizedLiquidWarning: '기화된 액체 — 고온 증발로 타격 불가 · 액화점 이하로 냉각 필요',
  vaporizedLiquidCryoReady: '기화된 액체 — 클릭해 냉각 설비 설치 및 재응축 가능',
  thermalLegendSummary: '상변화점',
  thermalKindCondense: '액화',
  thermalKindBoil: '끓는점',
  thermalKindFreeze: '동결',
  thermalTickCondenseDone: '상태: 액화 완료 (기체 감쇠 해제 · 파쇄기 및 우회도로 적용 가능 · 완전 정산은 동결 필요)',
  thermalTickCondensePending: '상태: 기체 상태 (타격 불가 · 상공 채굴 감쇠 발생 · 액화점 이하 냉각 필요)',
  thermalTickFreezeDone: '상태: 동결 완료 (정상 채굴 및 100% 정산 가능)',
  thermalTickFreezePending: '상태: 미동결 유체 (동결 전 보상 없음 · 액체 체력 회복 / 기체 타격 불가)',
  telemetryPhaseHeader: '전역 상변화 단계',
  telemetryPhaseSolid: '✓ 동결',
  telemetryPhaseLiquid: '◐ 액체',
  telemetryPhaseGas: '△ 기체',
  telemetryPhaseFluid: '△ 유체',
  cryoRelocatePrompt: '냉각기 재배치 중 — 새 위치 클릭으로 무료 이동 (우클릭·ESC 취소)',
  cryoRelocatedToast: '냉각기 재배치 완료 (무료)',
  cryoAutoRelocatedToast: '가장 오래된 냉각기를 무료 재배치했습니다',
  relocateFreeLabel: '이동 (무료)',
  seismicRelocatePrompt: '지진파 타격기 재배치 중 — 새 표면을 클릭해 무료 이동 (우클릭·ESC 취소)',
  seismicRelocatedToast: '지진파 타격기 재배치 완료 (무료)',
  seismicAutoRelocatedToast: '가장 오래된 지진파 타격기를 무료 재배치했습니다',
  seismicHoverHint: '클릭하여 무료 재배치 (0 Cr)',
  seismicHoverSelectedHint: '재배치 대상 선택됨 — 새 표면 클릭 (우클릭·ESC 취소)',
  belowCmbWarning: '열역학 제2법칙 위반 과태료 고지 예정',
  receiptTitle: '철거 대금 정산서',
  receiptVoxelIncome: '잔해 매각 대금',
  receiptContractReward: '계약 완료 보상',
  receiptSpeedBonus: '공기 단축 장려금',
  receiptConsumables: '소모품 사용료',
  receiptNet: '순수익',
  receiptNext: '다음 현장으로',
  promotionTitle: '승진 통지서',
  guideTitle: '재질 도감',
  settings: '설정',
  abandon: '계약 포기',
  music: '사내 방송 음악',
  autoSell: '채굴 자원 자동 매각',
  stipend: '조사 수당 청구',
  resetSave: '사직서 제출 (저장 삭제)',
  resetConfirm: '정말 사직서를 제출하시겠습니까? 규정상 퇴직금은 없습니다.',
} as const;

export type UiTextKey = keyof typeof UI_TEXT;

/** "{level}" 같은 자리표시자를 채운다 */
export function formatUiText(template: string, vars: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (_, k: string) => String(vars[k] ?? `{${k}}`));
}

/** 가중치 추첨으로 조건에 맞는 이벤트 하나를 고른다. 없으면 null */
export function pickBureaucraticEvent(
  ctx: {
    tier: CosmicTier;
    robotsDeployed: boolean;
    aliensPresent: boolean;
    citiesPresent: boolean;
    coolingActive: boolean;
    /** 이번 계약에서 이미 나온 이벤트 ID */
    seen: ReadonlySet<string>;
  },
  rng: () => number = Math.random,
): BureaucraticEvent | null {
  const pool = BUREAUCRATIC_EVENTS.filter((e) => {
    if (ctx.seen.has(e.id)) return false;
    if (ctx.tier >= 6 && e.choices.some(c => c.effects.some(effect =>
      effect.kind === 'free_uses' || effect.kind === 'spawn_aliens'))) return false;
    if (ctx.tier < e.minTier || ctx.tier > e.maxTier) return false;
    const r = e.requires;
    if (!r) return true;
    if (r.robotsDeployed && !ctx.robotsDeployed) return false;
    if (r.aliensPresent && !ctx.aliensPresent) return false;
    if (r.citiesPresent && !ctx.citiesPresent) return false;
    if (r.coolingActive && !ctx.coolingActive) return false;
    return true;
  });
  if (pool.length === 0) return null;
  let total = 0;
  for (const e of pool) total += e.weight;
  let roll = rng() * total;
  for (const e of pool) {
    roll -= e.weight;
    if (roll <= 0) return e;
  }
  return pool[pool.length - 1] as BureaucraticEvent;
}
