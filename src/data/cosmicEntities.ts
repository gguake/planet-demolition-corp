export interface CosmicEntityDef {
  tier: number;
  nameKo: string;
  epithetKo: string;
  rarity: '일반' | '희귀' | '전설';
  resistSec: number;
  weight: number;
  flight: 'arc' | 'spiral' | 'echo' | 'blink' | 'filament' | 'lure' | 'bloom' | 'rewind' | 'zigzag' | 'herd';
  period: number;
  warning: number;
  color: number;
  wildDescKo: string;
  deployedDescKo: string;
  triviaKo: string;
  speech: readonly string[];
}

export const COSMIC_ENTITIES = {
  stellar_grazer: {
    tier: 6, nameKo: '항성 방목수', epithetKo: '방목수', rarity: '일반', resistSec: 8, weight: 1,
    flight: 'arc', period: 14, warning: 2, color: 0xffd963,
    wildDescKo: '노란 예고 원 뒤 주변 블록을 삼켜 안정도를 회복합니다 (수입 0). 타격하면 중단됩니다.',
    deployedDescKo: '주변 블록을 삼키며 매각가 130%로 고부가 정산합니다.',
    triviaKo: '별을 먹고 사는 성간 유기체 가설이 실물로 입증된 사례. 은하 농림수산위원회는 항성 방목 금지 조례를 상정했으나, 조례를 심의하던 위원회 본부 항성이 먼저 먹혀 안건이 자동 폐기되었다.',
    speech: ["항성계 세 개쯤은 식전 애피타이저지!", "방목 허가증? 별들이 먼저 자란 게 잘못 아닌가!", "음, 이 은하 원반은 중원소 간이 딱 맞네!", "잠깐, 방금 씹은 건 주계열성이었나 백색왜성이었나!", "먹이 구역에 중장비를 들이대다니 예의가 없군!"],
  },
  accretion_moth: {
    tier: 6, nameKo: '강착원반 나방', epithetKo: '광원충', rarity: '희귀', resistSec: 14, weight: 1.6,
    flight: 'spiral', period: 16, warning: 3, color: 0xff95d8,
    wildDescKo: '3초간 맴돈 뒤 장비 빛에 달라붙어 작동 주기를 +50% 늦춥니다. 조준 이동이나 설비 이전으로 떨쳐냅니다.',
    deployedDescKo: '현장 배치 특1종 중장비에 달라붙어 작동 주기를 25% 단축합니다.',
    triviaKo: '주광성을 지닌 나방과 습성이 같으나 끌리는 광원의 등급이 퀘이사급이다. 활동은하핵 주변에 방충망을 설치하자는 민원이 4,200건 접수되었으나 예산 부족으로 전면 반려되었다.',
    speech: ["저 눈부신 퀘이사 램프... 만져 보고 싶어!", "앗, 불빛이 도망갔잖아! 이리 와!", "장비 회전축이 아주 따끈해서 좋네!", "이 광원 출력, 은하 중심보다 훨씬 눈부신걸!", "날갯짓 한 번이면 강착원반 먼지가 반짝반짝해!"],
  },
  echo_mimic: {
    tier: 7, nameKo: '회신 전용 신호체', epithetKo: '메아리', rarity: '일반', resistSec: 8, weight: 1,
    flight: 'echo', period: 14, warning: 1.5, color: 0x62efff,
    wildDescKo: '1.5초 윤곽 예고 뒤 마지막 타격 위치에 블록 12~20칸을 복제 복원합니다. 다른 곳을 타격하면 무효화됩니다.',
    deployedDescKo: '플레이어 타격을 1.2초 뒤 35% 위력으로 한 번 더 메아리 반복합니다.',
    triviaKo: '의미를 이해하지 못한 채 수신한 신호를 완벽하게 되돌려 보내는 비의식적 지성체. 외교부가 보낸 불가침 조약서에 조항 그대로 서명해 회신했으나, 정작 자신이 서명했다는 사실 자체를 모른다.',
    speech: ["[수신 확인] 방금 내리친 자리, 그대로 되돌려 드립니다!", "뜻은 모르겠지만 흉내는 완벽하게 낼 수 있습니다!", "[회신] 타격 신호 35% 출력으로 재전송 완료!", "[반향] 귀하의 철거 공문을 귀하의 현장으로 되돌립니다!", "[응답 대기] 새로운 입력 좌표를 관측하는 중입니다!"],
  },
  silent_sniper: {
    tier: 7, nameKo: '침묵의 이웃', epithetKo: '관측자', rarity: '희귀', resistSec: 14, weight: 1.6,
    flight: 'blink', period: 12, warning: 4, color: 0xa09fff,
    wildDescKo: '4초간 조준선 예고 뒤 추가 설치 설비 1대를 8초 정지시킵니다 (무료 1대는 3초). 집중 지시로 회피합니다.',
    deployedDescKo: '8초마다 현장에서 가장 단단한 블록과 반경 3칸을 정밀 제거합니다.',
    triviaKo: '먼저 위치를 드러낸 쪽이 즉각 제거된다는 심우주 생존 가설의 신봉자. 본 공사의 소음 민원 접수처로 4만 년째 침묵을 요구하는 고에너지 조준선만 발송하고 있다.',
    speech: ["먼저 전파를 쏜 쪽이 잘못입니다. 조용히 끄십시오.", "좌표 발각. 해당 설비 전원 차단 절차를 집행합니다.", "가장 시끄러운 고경도 표적부터 소거 완료!", "이 구역은 정숙 구역입니다. 중장비 소음을 멈추십시오!", "움직임을 감지했습니다. 4초 뒤 정밀 차단합니다!"],
  },
  web_nerve: {
    tier: 8, nameKo: '우주 그물 신경절', epithetKo: '신경절', rarity: '일반', resistSec: 8, weight: 1,
    flight: 'filament', period: 16, warning: 2, color: 0xaafa69,
    wildDescKo: '맥동선으로 연결된 필라멘트의 손상 체력을 초당 2% 회복합니다. 연결선을 끊으면 멈춥니다.',
    deployedDescKo: '노드 하나를 타격하면 연결된 인접 노드 2곳에 피해의 30%를 전달합니다.',
    triviaKo: '초은하단 필라멘트의 분포가 대뇌 신경망과 구조적으로 흡사하다는 천문학 논문이 하필 실화였던 사례. 은하단 하나를 철거할 때마다 수억 광년 밖에서 편두통 경보가 울린다.',
    speech: ["필라멘트가 끊어지면 신경통이 온단 말이다!", "우주 거대 구조 전체가 내 시냅스다!", "좋아, 타격 신호를 인접 은하단까지 동시 전달한다!", "신경 경로 보수 중! 함부로 절단하지 마라!", "접합부 전압 상승! 인접 노드까지 한꺼번에 울린다!"],
  },
  void_angler: {
    tier: 8, nameKo: '공동(空洞) 아귀', epithetKo: '아귀', rarity: '희귀', resistSec: 14, weight: 1.6,
    flight: 'lure', period: 16, warning: 2, color: 0x437afa,
    wildDescKo: '반경 14칸을 암전시키고 일정 주기로 깜박이는 가짜 미끼 노드를 띄웁니다.',
    deployedDescKo: '흩어진 주변 블록을 한곳으로 끌어모아 광역 피해 +25%를 부여합니다.',
    triviaKo: '거시 공동의 텅 빈 어둠 속에 가짜 은하 한 점을 매달아 지나가는 탐사선을 유인하는 심우주 포식자. 지적도 측량팀은 세 차례나 가짜 은하에 철거 공고문을 붙이고 돌아왔다.',
    speech: ["어둠 속에 빛나는 은하 하나... 다가와 보시지!", "가짜 노드에 속다니, 측량 기사 자격 있나?", "흩어진 잔해들, 전부 내 등불 아래로 모여라!", "어라, 깜박임 주기를 눈치챈 건가?!", "텅 빈 공동 한복판에 걸린 미끼가 제법 그럴싸하지!"],
  },
  vacuum_gardener: {
    tier: 9, nameKo: '신규 진공 정원사', epithetKo: '정원사', rarity: '일반', resistSec: 8, weight: 1,
    flight: 'bloom', period: 18, warning: 3, color: 0xff91bd,
    wildDescKo: '3초간 무지갯빛 경계를 친 뒤 구역 재질을 더 단단한 물질로 경화합니다. 경계 안을 부수면 취소됩니다.',
    deployedDescKo: '구역 내 블록을 한 단계 더 비싼 고가 재질로 변환합니다.',
    triviaKo: '기존 진공 위에 미세하게 다른 물리 상수의 새 진공을 파종하는 원예가형 실체. 건설교통부는 표준 물리 상수 훼손죄로 과태료를 부과했으나, 해당 구역에서는 과태료의 화폐 단위 자체가 성립하지 않았다.',
    speech: ["이 우주 물리 상수는 너무 물러. 좀 더 단단하게 심어 볼까!", "화단 경계 밟지 마! 새 진공 씨앗이 싹트고 있다고!", "귀한 원소로 품종 개량 완료! 시세가 꽤 나올 걸?", "무지갯빛 울타리 안쪽은 올해 최우수 작황 구역이야!", "물리 법칙 가지치기 끝! 이제 광물 등급이 한 단계 올라간다!"],
  },
  causality_clerk: {
    tier: 9, nameKo: '인과율 정정 담당관', epithetKo: '담당관', rarity: '희귀', resistSec: 14, weight: 1.6,
    flight: 'rewind', period: 20, warning: 3, color: 0xffc68a,
    wildDescKo: '20초마다 역회전 시계 예고 뒤 최근 4초간 철거된 블록의 40%를 원상 복구합니다 (수입 0). 기절로 취소합니다.',
    deployedDescKo: '45초마다 최근 4초간의 잔해 매각 대금을 한 번 더 정산합니다.',
    triviaKo: '결재 도장이 마르기 전에 집행된 철거 공사를 4초 전 시간선으로 되돌리는 인과율 감사 실체. 민원인도 발주처도 아직 태어나지 않은 시점의 서류를 근거로 반려 도장을 찍는다.',
    speech: ["결재 도장이 마르기도 전에 철거라니! 4초 전으로 반려합니다!", "시계 반대 방향으로 돌립니다. 서류 재접수 하십시오!", "착오 정산 발견! 방금 매각 대금 한 번 더 입금합니다!", "원인과 결과의 선후가 어긋났습니다! 직권 원상 복구합니다!", "회계 시계 역회전 완료! 방금 전 수입이 장부에 두 번 찍혔군!"],
  },
  boltzmann_auditor: {
    tier: 10, nameKo: '우발적 볼츠만 감사관', epithetKo: '감사관', rarity: '전설', resistSec: 22, weight: 2.5,
    flight: 'zigzag', period: 10, warning: 2, color: 0xff7757,
    wildDescKo: '10초마다 가장 많이 쓴 중장비 1종의 피해를 30% 감액합니다. 다른 장비를 쓰면 감사 대상이 해제됩니다.',
    deployedDescKo: '이번 현장에서 사용한 특1종 중장비 종류마다 전체 위력 +8%를 가산합니다.',
    triviaKo: '우주 열요동이 우연히 만들어 낸 완전한 기억을 지닌 감사관. 탄생 확률은 10⁻¹⁰¹²⁰ 미만이나, 태어나자마자 처음 한 일이 본 공사의 장비 편중 운용 실태 감사였다.',
    speech: ["열요동 확률 10⁻¹⁰¹²⁰을 뚫고 감사하러 왔다! 주력 장비 감액!", "장비 편중 사용 적발! 다각화 계획서 제출하십시오!", "다양한 장비 운용 확인! 모범 사업장 가산점 지급!", "단일 기종 과다 사용은 직무 태만이다! 다른 장비를 꺼내라!", "열역학적 기적으로 탄생한 감사원이다! 영수증 철을 내놓아라!"],
  },
  universe_shepherd: {
    tier: 10, nameKo: '우주 목축업자', epithetKo: '목축자', rarity: '전설', resistSec: 22, weight: 2.5,
    flight: 'herd', period: 24, warning: 2.5, color: 0xe1e7ff,
    wildDescKo: '2.5초 피리 신호 뒤 야생 광역종 호위대를 불러냅니다 (최대 4체). 방출 포식자가 호위를 차단합니다.',
    deployedDescKo: '현장 동시 방출 한도 +2체, 다른 방출 개체 작업 효율 +20%를 부여합니다.',
    triviaKo: '아기 우주 수십 개를 양 떼처럼 몰고 다니는 초월적 축산업자. 본 공사의 다중우주 철거 사업은 해당 목장의 무단 도축 행위로 간주되어, 피리 소리가 울릴 때마다 광역종 목양견이 출동한다.',
    speech: ["양 떼처럼 몰아 온 우주를 누가 허락도 없이 깎아 먹는가!", "휘파람 한 번이면 광역종 호위대가 몰려온다!", "내 목장 식구들 전원 출동! 작업 효율을 끌어올려라!", "울타리 너머 평행우주까지 건드리다니, 배짱이 두둑하군!", "목장 정원 증축 완료! 다들 한 구획씩 맡아 뜯어내라!"],
  },
} as const satisfies Record<string, CosmicEntityDef>;
export type CosmicEntityId = keyof typeof COSMIC_ENTITIES;
export const COSMIC_ENTITY_IDS = Object.keys(COSMIC_ENTITIES) as CosmicEntityId[];
export const isEntityId = (x: unknown): x is CosmicEntityId => typeof x === 'string' && Object.hasOwn(COSMIC_ENTITIES, x);
