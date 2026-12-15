/**
 * aliens.ts — 외계 생명체 특성 14종 (은하 야생생물 "보호" 및 활용에 관한 법률 별표 2, 제3차 개정)
 *
 * 종(種) 생성 규칙
 * - 천체가 생성될 때 template.alienChance 확률로 그 현장의 "토착종" 1종이 정해진다.
 * - 토착종은 template.allowedAlienTraits 에서 주 특성 1개를 뽑고,
 *   SECONDARY_TRAIT_CHANCE 확률로 주 특성의 `comboWith` 중 하나를 부 특성으로 얻는다.
 *   (예: 자가 번식 + 엔트로피 섭취자 → 알아서 불어나는 냉각기)
 * - inhabited 천체(해양 문명 행성, 항성계의 제2행성)는 주 특성이 반드시 'intelligent' 다.
 * - 개체의 능력치는 두 특성 값을 합치되 hp·크기는 큰 쪽, 속도는 평균을 쓴다.
 *
 * 수치 규약
 * - "곡괭이 위력"은 getToolStat('pickaxe', 'power') 의 현재 값이다.
 * - 투하된 개체의 작업 효율에는 납치 광선의 efficiencyMult 가 곱해진다.
 * - 토착 엔트로피 섭취자·서리 진드기는 기본 효율로 일한다. 지능형·암석 포식자·포식자·열기 방출체·음파 두더지의 채굴·정련·보상은
 *   납치 후 투하한 개체에만 지급된다 (야생 암석 포식자는 초경도 배설물을 남길 뿐 수익이 되지 않는다).
 * - 투하 개체에는 직무 교육 배율이 적용된다. 분열·충격 기폭·도망은 토착종과 투하 개체 모두 가능하다.
 *
 * 제3차 개정 추가 4종 (심우주 현장 대응)
 * - 거머리공허충(leech): 야생은 현장 계좌에서 크레딧을 빨아 간다. 기절·납치 중에는 흡수가 멈춘다.
 *   투하하면 고경도·이색 복셀만 골라 빨아 먹고 이색 물질을 덤으로 떨군다.
 * - 양자 슬라임(quantum): 야생은 주기적으로 점멸(단거리 순간 이동)해 납치 광선을 피한다.
 *   투하하면 주변 채굴에 "광석 복제" 추가 판정을 걸고 천천히 분열한다.
 * - 시계 거북이(chrono): 야생은 반경 안 로봇의 타격 주기를 늦춘다. 투하하면 반대로 당기고 목표 시간을 벌어 준다.
 * - 행정 집게(clerk): 야생은 반경 안의 수동 타격에 "서류 미비" 감액을 매긴다.
 *   투하하면 마릿수에 비례해 면허 경험치와 계약 보상에 "급행 처리" 가산을 준다 (상한 있음).
 */

export const ALIEN_TRAIT_IDS = [
  'intelligent',
  'entropy_eater',
  'predator',
  'lithovore',
  'breeder',
  'boomer',
  'thermovore',
  'metallic_gleaner',
  'frost_mite',
  'sonic_burrower',
  'void_leech',
  'quantum_slime',
  'chrono_turtle',
  'bureaucrat_crab',
] as const;

export type AlienTraitId = (typeof ALIEN_TRAIT_IDS)[number];

export interface AlienStats {
  /** 폭발·레이저 등에 버티는 체력. 현장 hpScale 이 곱해지지 않는 고정값 */
  hp: number;
  /** 이동 속도(복셀/초) */
  moveSpeed: number;
  /** 몸 크기(복셀 단위, 1 = 복셀 한 칸) */
  sizeVoxels: number;
  /** 납치 시 지급되는 포획 수당 (현장 물가 지수 적용 전) */
  captureBounty: number;
  /** 격리 수용소에서 차지하는 칸 수 */
  baySlots: number;
}

/** 특성별 행동 규칙. 구현자는 kind 로 분기한다. */
export type AlienBehavior =
  | {
      kind: 'miner';
      /** 타격 간격(초) */
      swingIntervalSec: number;
      /** 곡괭이 위력 대비 배율 */
      powerMult: number;
      /** 투하 비용. 지능형은 무료다. */
      free: true;
      /** 토착 상태에서 도시 반경 몇 칸 안을 배회하는가 */
      homeWanderRadius: number;
    }
  | {
      kind: 'cooler';
      /** 개체당 고정 냉각량 (K/s) */
      coolingKps: number;
      /** 개체당 추가 냉각량 = 현장 ambientTempK × 이 값 (K/s). 별에서도 쓸모가 있게 해 준다. */
      coolingPctOfAmbient: number;
      /** 이 온도 아래로는 못 내린다 (K) */
      floorTempK: number;
    }
  | {
      kind: 'hunter';
      /** 사냥감 탐지 반지름(복셀) */
      senseRadius: number;
      /** 한 마리 먹는 데 걸리는 시간(초) */
      eatDurationSec: number;
      /** 먹을 때마다 크기·속도 증가율 */
      growthPerMeal: number;
      speedPerMeal: number;
      /** 성장 누적 최대 횟수 */
      maxMeals: number;
      /** 식후 광란 지속 시간(초)·타격 간격(초)·반지름(복셀)·곡괭이 위력 대비 배율 */
      frenzyDurationSec: number;
      frenzyIntervalSec: number;
      frenzyRadius: number;
      frenzyPowerMult: number;
      /** 몇 끼마다 생체 결정을 떨어뜨리는가 */
      mealsPerCrystal: number;
      /** 생체 결정 1개 값 (현장 물가 지수 적용 전) */
      crystalValue: number;
    }
  | {
      kind: 'rock_eater';
      biteIntervalSec: number;
      powerMult: number;
      /** 물어뜯는 복셀 최대 체력의 이 비율만큼 추가 피해 */
      armorPiercePct: number;
      /** 이 개체가 부순 복셀의 자원·크레딧 보상 배율 */
      yieldMult: number;
      /** 이 반지름 안에서 가장 단단한 복셀을 골라 간다 */
      seekRadius: number;
      /** 야생 상태에서 몇 번 파먹거나 몇 초가 지나면 고경도 슬래그 똥을 배설하는지 */
      poopEveryBites: number;
      poopIntervalSec: number;
    }
  | {
      kind: 'divider';
      /** 분열 주기(초) */
      mitosisIntervalSec: number;
      /** 현장당 이 종의 최대 개체 수 */
      planetCap: number;
      /** 분열로 태어난 개체가 다시 분열하기까지의 대기(초) */
      newbornDelaySec: number;
      /** 부 특성이 없을 때의 미약한 채굴: 간격(초)·곡괭이 위력 대비 배율 */
      nibbleIntervalSec: number;
      nibblePowerMult: number;
    }
  | {
      kind: 'exploder';
      /** 폭발 반지름(복셀) */
      blastRadius: number;
      /** 산업용 폭탄 현재 power 대비 배율 */
      bombPowerMult: number;
      /** 기폭 조건 */
      triggers: Array<'explosion' | 'tool_hit' | 'eaten' | 'laser'>;
      /** 기폭 전 부풀어 오르는 시간(초) */
      swellSec: number;
    }
  | {
      kind: 'melter';
      /** 야생 상태에서 행성을 데우는 열 출력 (K/s) */
      heatingKps: number;
      meltIntervalSec: number;
      powerMult: number;
      armorPiercePct: number;
      /** 광재 배설물/고내구 암석 추가 배율 */
      slagBonusMult: number;
    }
  | {
      kind: 'hoarder';
      /** 야생 처치 시 떨어뜨리는 보물 현상금 */
      killBounty: number;
      /** 투하 마릿수당 복셀 매각가 보너스 비율 */
      creditBonusPerUnit: number;
      maxCreditBonus: number;
    }
  | {
      kind: 'frost_aura';
      auraRadius: number;
      auraTempFactor: number;
      deployedAuraTempFactor: number;
      coolingKps: number;
      floorTempK: number;
    }
  | {
      kind: 'thumper';
      thumpIntervalSec: number;
      thumpRadius: number;
      powerMult: number;
      stunSec: number;
    }
  | {
      kind: 'leech';
      /** 야생 상태에서 개체당 초당 빨아 가는 고정 크레딧 (물가 지수 적용 전) */
      drainCreditsPerSec: number;
      /** 초당 추가 흡수량 = 현장 물가 지수(siteCostMult) × 이 값. 비싼 현장일수록 많이 빤다. */
      drainPctOfCostMult: number;
      /** 흡수 정산 주기(초). 이 주기마다 누적분을 한꺼번에 차감한다. 기절·납치 중에는 정산하지 않는다. */
      drainIntervalSec: number;
      /** 투하 시 곡괭이 위력 대비 배율 */
      powerMult: number;
      /** 투하 시 물어뜯는 복셀 최대 체력의 이 비율만큼 추가 피해 */
      armorPiercePct: number;
      /** 투하 개체가 복셀을 부쉈을 때 이색(exotic) 자원 1단위를 덤으로 떨굴 확률 */
      bonusExoticChance: number;
      /** 투하 시 흡입 간격(초) */
      attackIntervalSec: number;
    }
  | {
      kind: 'quantum';
      /** 야생 상태의 점멸 주기(초) */
      blinkIntervalSec: number;
      /** 점멸로 옮겨 가는 최대 거리(복셀) */
      blinkRadius: number;
      /** 투하 개체당 현장 전체 채굴에 붙는 "광석 복제" 추가 보상 판정 확률 (합산, 구현부에서 상한 적용) */
      duplicateOreChance: number;
      /** 분열 주기(초). 자가 번식보다 훨씬 느리다. */
      mitosisIntervalSec: number;
      /** 현장당 이 종의 최대 개체 수 */
      planetCap: number;
      /** 표면을 갉는 미약한 채굴의 곡괭이 위력 대비 배율 */
      powerMult: number;
    }
  | {
      kind: 'chrono';
      auraRadius: number;
      /** 야생: 반경 안 로봇의 타격 속도에 곱하는 값 (1 미만 = 느려짐) */
      nativeSlowFactor: number;
      /** 투하: 반경 안 로봇·투하 외계인의 타격 속도에 곱하는 값 (중첩 없음, 가장 큰 값만) */
      deployedSpeedBoost: number;
      /** 투하 개체당 매초 목표 시간에 더해 주는 여유(초) */
      timerExtensionPerSec: number;
    }
  | {
      kind: 'clerk';
      auraRadius: number;
      /** 야생: 반경 안에서 플레이어가 직접 부순 복셀의 피해·매각가에 곱하는 값 ("서류 미비" 감액) */
      nativeAuditTaxMult: number;
      /** 투하 마릿수당 면허 경험치 가산 비율과 상한 */
      xpBonusPerUnit: number;
      maxXpBonus: number;
      /** 투하 마릿수당 계약 완료 보상 가산 비율과 상한 */
      rewardBonusPerUnit: number;
      maxRewardBonus: number;
    };

export interface AlienComfortTemp {
  /** 고유 적정 최저 온도 (K) */
  minK: number;
  /** 고유 적정 최고 온도 (K) */
  maxK: number;
  /** 적정 범위를 벗어난 뒤 열 스트레스 누적으로 사망(토착종)까지 버티는 시간 (초) */
  surviveSec: number;
}

export interface AlienSpeech {
  disaster: string[];
  cold: string[];
  heat: string[];
  dying: string[];
  /** 토착 상태에서 가끔 띄우는 말 */
  idle: string[];
  /** 납치 광선에 끌려 올라갈 때 */
  abducted: string[];
  /** 다른 현장에 투하되었을 때 */
  deployed: string[];
  /** 일하는 중 */
  working: string[];
  /** 특성 고유 상황 (포식, 분열, 폭발 직전 등) */
  special: string[];
}

export interface AlienTraitDef {
  comfortTempK: AlienComfortTemp;
  id: AlienTraitId;
  nameKo: string;
  nameEn: string;
  /** 종 이름을 만들 때 붙는 수식어 */
  epithetKo: string;
  glyph: string;
  descKo: string;
  /** 격리 수용소 카드에 표시되는 "쓸모" 한 줄 */
  utilityKo: string;
  /** 도감용 잡학 */
  triviaKo: string;
  colorHex: string;
  accentHex: string;
  emissiveHex?: string;
  /** AssetLoader 의 모델 키. GLB 가 없으면 같은 키의 절차적 복셀 모델로 대체한다. */
  modelKey: string;
  stats: AlienStats;
  behavior: AlienBehavior;
  /** 부 특성으로 함께 붙을 수 있는 특성 */
  comboWith: AlienTraitId[];
  speech: AlienSpeech;
}

/** 토착종이 부 특성을 가질 확률 */
export const SECONDARY_TRAIT_CHANCE = 0.3;
/** 현장 하나에 동시에 존재할 수 있는 외계인 총수 (토착 + 투하) */
export const MAX_ALIENS_PER_SITE = 28;
/** 말풍선 표시 시간(초)과 개체당 최소 간격(초) */
export const SPEECH_BUBBLE_DURATION_SEC = 2.6;
export const SPEECH_BUBBLE_MIN_INTERVAL_SEC = 9;

export const ALIEN_TRAITS: readonly AlienTraitDef[] = [
  {
    id: 'intelligent',
    nameKo: '지능적',
    nameEn: 'Intelligent',
    epithetKo: '문명인',
    glyph: '🧠',
    descKo:
      '도구를 쓰고 도시를 짓고 철거 유예 청원서까지 작성한다. 모성에는 복셀 도시가 세워진다. 납치해 다른 현장에 내려놓으면 현재 곡괭이 위력을 그대로 물려받아 무급으로 채굴한다.',
    utilityKo: '무급 파견 광부로 일하며 1.2초마다 곡괭이 위력의 6배로 채굴합니다.',
    triviaKo:
      '드레이크 방정식의 마지막 항 L(문명의 존속 기간)은 천문학계의 오랜 난제다. 본 공사는 현장 표본을 꾸준히 축적해 왔으며, 현재까지의 관측 평균은 "철거 공고일 + 50년"이다.',
    colorHex: '#f2c4d6',
    accentHex: '#8fe3ff',
    modelKey: 'alien_intelligent',
    stats: { hp: 30, moveSpeed: 2.4, sizeVoxels: 0.8, captureBounty: 30, baySlots: 1 },
    behavior: { kind: 'miner', swingIntervalSec: 1.2, powerMult: 6, free: true, homeWanderRadius: 3 },
    comboWith: ['breeder'],
    comfortTempK: { minK: 230, maxK: 340, surviveSec: 16 },
    speech: {
      disaster: [
        '하늘이 조각나고 있어요! 시청 홈페이지 마비됐대요!',
        '공람 서류 찾으러 갈 시간도 없잖아요!',
        '대출 만기가 아직 28년 남았는데 집이 없어졌어요!',
        '비상 대피령이요? 어디로 대피하라는 거죠?!',
        '수건! 누구 여분 수건 있는 분 없나요!',
      ],
      cold: [
        '갑자기 한파 특보예요! 보일러가 안 켜져요!',
        '이 별 기상청은 도대체 뭘 예측한 거야!',
        '손이 얼어서 청원서에 서명을 못 하겠어요!',
        '에어컨을 누가 절대영도로 맞춰 놓은 거죠?!',
        '입김이 고드름이 돼서 떨어졌어요!',
      ],
      heat: [
        '폭염 경보 수준이 아닌데요! 아스팔트가 녹아요!',
        '전기세 걱정할 때가 아니야, 냉방기 최대 출력!',
        '구두 밑창이 바닥에 들러붙었어요!',
        '양산으로 막아질 온도가 아닌데요?!',
        '이건 지구 온난화가 아니라 행성 직화구이예요!',
      ],
      dying: [
        '아... 이의 신청 기한이... 끝났네요...',
        '수건만 챙겼으면... 버텼을 텐데...',
        '다음 생엔 초공간 도로 없는 은하에서...',
        '가스 밸브는... 결국 못 잠갔군요...',
        '공무원의 승리네요... 퇴근... 합니다...',
      ],
      idle: [
        '하늘에 뜬 네모난 건 뭐죠?',
        '50년 공람이요? 어딘데요?',
        '청원서 서식이 또 바뀌었대요.',
        '우리 별, 대체로 무해한데요.',
        '시장님이 수건부터 챙기랬어요.',
        '오늘 하늘엔 공고문이 많네요.',
      ],
      abducted: [
        '잠깐! 가스 밸브 안 잠갔어요!',
        '이게 말로만 듣던 이주 대책?',
        '저 그냥 출근하던 길인데요!',
        '변호사 불러요! 아, 같이 타네.',
      ],
      deployed: [
        '새 직장인가요? 월급날은요?',
        '계약서는 내일 준대요. 늘 내일.',
        '곡괭이는 처음인데... 해 보죠.',
        '저 원래 회계사였습니다만.',
      ],
      working: [
        '이 돌, 우리 뒷산이랑 닮았네요.',
        '점심시간은 몇 시부터죠?',
        '산재 보험은 들어 주나요?',
        '한 삽 뜰 때마다 고향 생각나네.',
        '퇴직금은 무슨 화폐로 주죠?',
      ],
      special: ['우리 도시가 견적서에 있었군요.', '저 건물, 제가 설계했는데요...', '기념품 가게부터 무너졌어요!', '청원서가 잔해 밑에 깔렸어요!'],
    },
  },
  {
    id: 'entropy_eater',
    nameKo: '엔트로피 섭취자',
    nameEn: 'Entropy Eater',
    epithetKo: '열먹이',
    glyph: '🌡️',
    descKo:
      '무질서를 먹고 질서를 내뱉는 생물. 표면에 찰싹 붙어 있기만 해도 천체의 열기를 빨아들여 온도를 꾸준히 떨어뜨린다. 냉각탑과 달리 설치비도 전기 요금도 청구하지 않는다.',
    utilityKo: '무동력 생체 냉각기 역할을 하며 개체당 초당 3 K와 현장 기준 온도의 0.4%를 추가로 냉각합니다.',
    triviaKo:
      '슈뢰딩거는 1944년 「생명이란 무엇인가」에서 생명이 "음의 엔트로피"를 먹고 산다고 적었다. 이 종은 그 문장을 비유가 아니라 급식표로 받아들였다. 열역학 제2법칙 위반 여부는 은하 물리학회에서 600년째 소위원회 계류 중이다.',
    colorHex: '#6fd6c8',
    accentHex: '#d6f1ff',
    emissiveHex: '#3fc6b4',
    modelKey: 'alien_entropy',
    stats: { hp: 18, moveSpeed: 0.8, sizeVoxels: 0.9, captureBounty: 45, baySlots: 1 },
    behavior: { kind: 'cooler', coolingKps: 3, coolingPctOfAmbient: 0.004, floorTempK: 0.005 },
    comboWith: ['breeder'],
    comfortTempK: { minK: 15, maxK: 6500, surviveSec: 28 },
    speech: {
      disaster: [
        '어어, 내 밥상이 통째로 뜯겨 나가잖아!',
        '열기까지 같이 부수면 난 뭘 먹고 살아!',
        '잠깐! 이 별 아직 절반도 못 먹었다고!',
        '식사 중에 상을 치우는 법이 어디 있어!',
        '무질서가 너무 과격하게 늘어나는데... 체하겠다!',
      ],
      cold: [
        '으으, 맛이 하나도 없어! 너무 차가워!',
        '열기가 0에 가까워지잖아! 굶어 죽으라는 거야?!',
        '냉각기 저거 내 밥도둑이야! 당장 꺼!',
        '얼음은 열량이 제로라고! 속이 텅 비었어!',
        '이러다 나 먼저 열죽음 맞겠네!',
      ],
      heat: [
        '잠깐, 이건 좀 과식인데... 배 터지겠어!',
        '열기가 너무 진해서 목이 타네! 천천히 줘!',
        '뷔페도 정도가 있지, 소화 효소가 과열됐어!',
        '앗 뜨거! 입천장 다 데었잖아!',
        '엔트로피 과다 섭취 경보! 물 좀 줘!',
      ],
      dying: [
        '열량... 잔고... 0.00 K...',
        '후루룩... 할 기운도... 없네...',
        '결국... 절대영도에... 졌구나...',
        '마지막 한 모금만... 따끈한 걸로...',
        '내 열역학... 여기서 마감...',
      ],
      idle: ['...따끈하네.', '무질서, 간이 딱 맞네.', '여기 열기가 싱싱한데.', '후루룩.', '미지근한 건 입맛 떨어져.'],
      abducted: ['어, 위쪽은 너무 추운데!', '먹던 열기 마저 마시고...', '뜨끈한 데로 보내 줘요.', '광선도 따뜻하네, 한 모금만!'],
      deployed: ['오, 갓 끓인 별이네.', '이 정도면 열기 뷔페지.', '잘 먹겠습니다!', '별 맛은 처음 보네.'],
      working: ['후루룩... 2도 빠졌다.', '엔트로피 한 그릇 더!', '내가 식혀 놓고 맛없대네.', '배부르면 절대 영도야.'],
      special: ['우주가 다 식으면 뭘 먹지?', '열죽음은 우리한텐 흉년이야.', '0.01 K... 후식은 여기까지.', '남은 복사열은 포장해 갈 수 있나?'],
    },
  },
  {
    id: 'predator',
    nameKo: '포식자',
    nameEn: 'Predator',
    epithetKo: '사냥꾼',
    glyph: '🦷',
    descKo:
      '표면의 다른 외계인(동족 제외)을 끝까지 쫓아가 삼킨다. 먹을수록 덩치와 속도가 불어나고, 식후에는 흥분을 못 이겨 주변 복셀을 닥치는 대로 부순다. 세 끼를 채우면 값비싼 생체 결정을 뱉어 낸다.',
    utilityKo: '다른 외계인을 삼키면 4초간 광란 상태로 곡괭이 위력의 18배로 파내며, 3끼마다 고가의 생체 결정을 뱉어 냅니다.',
    triviaKo:
      '생태학의 10% 법칙에 따르면 먹이 사슬을 한 단계 오를 때마다 에너지의 약 90%가 손실된다. 이 종은 사라진 90%를 모조리 성질머리로 전환하는 대사 경로를 진화시켰다. 자가 번식종 옆에 풀어 두면 자체 무한 리필 식당이 개업한다.',
    colorHex: '#ff6fa3',
    accentHex: '#4a4458',
    modelKey: 'alien_predator',
    stats: { hp: 60, moveSpeed: 3.2, sizeVoxels: 1.1, captureBounty: 80, baySlots: 2 },
    behavior: {
      kind: 'hunter',
      senseRadius: 9,
      eatDurationSec: 1.2,
      growthPerMeal: 0.15,
      speedPerMeal: 0.1,
      maxMeals: 6,
      frenzyDurationSec: 4,
      frenzyIntervalSec: 0.5,
      frenzyRadius: 1.5,
      frenzyPowerMult: 18,
      mealsPerCrystal: 3,
      crystalValue: 120,
    },
    comboWith: ['lithovore'],
    comfortTempK: { minK: 140, maxK: 420, surviveSec: 18 },
    speech: {
      disaster: [
        '사냥터가 무너진다! 도망치는 간식들 다 잡아!',
        '크아악! 내 영역을 감히 누가 뜯어 먹어!',
        '땅이 없어지기 전에 한 끼라도 더 먹어야 해!',
        '이 녀석들, 나보다 더 큰 포식자가 왔나?!',
        '발 디딜 곳이 줄어든다! 물어뜯어 버릴 테다!',
      ],
      cold: [
        '이빨이 딱딱 부딪혀서 씹을 수가 없어!',
        '발톱에 서리가 꼈잖아! 뛰기 힘드네!',
        '먹잇감도 얼고 나도 얼고, 냉동 식품은 질색이야!',
        '으르렁... 콧김이 눈보라로 나오잖아!',
        '누가 사냥터에 냉동고를 틀어 놨어!',
      ],
      heat: [
        '헥헥... 발바닥이 지글지글 익는다고!',
        '사냥은커녕 내가 먼저 구워지겠네!',
        '그늘이 없어! 성질이 두 배로 뻗친다!',
        '입안이 바짝 말라서 침도 안 나와!',
        '크르르... 이 열기부터 물어 죽일 수 없나!',
      ],
      dying: [
        '크윽... 결국 배고픈 채로... 가네...',
        '한 입만... 더 먹고 갈 수 있었는데...',
        '사냥꾼이... 날씨한테 당하다니...',
        '이빨이... 더는 안 벌어져...',
        '최상위 포식자... 오늘부로... 휴업...',
      ],
      idle: ['배고프다.', '방금 저기 뭐가 꿈틀댔는데.', '킁킁.', '오늘 점심 메뉴는 누구지.', '움직이기만 하면 다 식사야.'],
      abducted: ['놔! 아직 식사 중이라고!', '이 광선은 무슨 맛이야?', '위에도 간식 좀 있나?', '이건 사냥이 아니라 낚시잖아!'],
      deployed: ['오... 회전초밥 스타일이네.', '사냥터가 확 넓어졌군.', '누구부터 한입 할까.', '뛰는 애들이 쫄깃하지.'],
      working: ['으적으적.', '한 입만 더!', '소화시킬 겸 땅 좀 부술게.', '크와아아!', '이 돌은 퍽퍽해서 별로야!'],
      special: ['꺼억. (결정이 데구르르)', '덩치 커졌다! 더 들어간다!', '방금 걔, 입에서 톡 터지네...', '후식은 없나?'],
    },
  },
  {
    id: 'lithovore',
    nameKo: '암석 포식자',
    nameEn: 'Lithovore',
    epithetKo: '돌씹이',
    glyph: '⛰️',
    descKo:
      '암석과 금속을 주식으로 삼는다. 단단할수록 별미로 치며, 야생 상태에서는 광물을 소화한 뒤 무가치한 초경도 광재 배설물(가치 0)을 남겨 철거를 방해한다. 납치해 재배치하면 배설 없이 고순도 광석으로 정련해 보상이 25% 늘어난다.',
    utilityKo: '파견 시 장갑 관통 30%로 단단한 암반을 깨며 광석 보상을 25% 늘립니다. 야생 상태에서는 값어치 없는 초경도 슬래그를 배설합니다.',
    triviaKo:
      '지구에도 돌을 먹는 생물이 있다. 암석영양균은 지하 수 km 암반에서 철과 황을 산화시켜 살고, 배좀벌레조개 한 종(Lithoredo abatanica)은 석회암을 갉아 먹고 모래를 배설한다. 이 종은 거기에 치과 보험이 무의미한 이빨과 산업폐기물급 배변 능력을 얹었다.',
    colorHex: '#c98b6b',
    accentHex: '#f1e6c4',
    modelKey: 'alien_lithovore',
    stats: { hp: 90, moveSpeed: 1.4, sizeVoxels: 1.0, captureBounty: 60, baySlots: 2 },
    behavior: {
      kind: 'rock_eater',
      biteIntervalSec: 1.4,
      powerMult: 9,
      armorPiercePct: 0.3,
      yieldMult: 1.25,
      seekRadius: 6,
      poopEveryBites: 2,
      poopIntervalSec: 8,
    },
    comboWith: ['breeder'],
    comfortTempK: { minK: 100, maxK: 650, surviveSec: 22 },
    speech: {
      disaster: [
        '잠깐! 그건 내가 아껴 둔 특급 현무암이라고!',
        '내 뷔페를 통째로 헐어 가면 난 뭘 씹어!',
        '우르릉! 지반이 무너진다! 급하게 삼켜야 해!',
        '이 철거반 놈들, 나보다 식성이 더 좋잖아!',
        '돌가루 하나 남기지 말고 먹어 치워야겠어!',
      ],
      cold: [
        '으드득... 돌이 너무 얼어서 이빨이 시려!',
        '갑각 관절이 뻣뻣해졌어! 턱이 안 돌아가!',
        '차가운 돌은 소화가 안 돼서 위석만 생긴다고!',
        '냉각기 치워! 내 뱃속까지 얼음 동굴 되겠어!',
        '덜덜덜... 이빨 부딪히는 소리가 착암기 같네!',
      ],
      heat: [
        '앗! 돌이 녹아서 국물이 돼 버렸잖아! 난 바삭한 게 좋아!',
        '등껍질이 가마솥처럼 달아올랐어!',
        '씹으려는데 입안에서 용암이 줄줄 새잖아!',
        '너무 뜨거워! 광물 간이 다 타 버렸어!',
        '철분이 녹아내린다! 식혀 먹어야 하는데!',
      ],
      dying: [
        '아그작... 마지막 한 조각이... 안 넘어가네...',
        '내 튼튼한 갑각에... 금이 갔어...',
        '돌이 되어서... 돌아간다...',
        '치과 보험... 역시 쓸 일이 없었군...',
        '소화 불량으로... 생을 마감하다니...',
      ],
      idle: ['아그작.', '이 동네 현무암 고소하네.', '철분이 모자라.', '감람석은 가벼운 샐러드지.', '와드득.'],
      abducted: ['씹던 돌 들고 타도 돼요?', '어어, 내 밥그릇 놓친다!', '위에도 철광석 좀 있나?', '돌가루 좀 털고 탈게요!'],
      deployed: ['오, 금속 핵 냄새난다!', '여기 다이아몬드 있다며?', '제일 단단한 데가 어디야.', '식당 잘 옮겼네.'],
      working: [
        '으드득. 니켈 간이 딱이야.',
        '질기네. 내 취향이야.',
        '백금은 후식으로 아껴 둬.',
        '맨틀은 쫄깃해서 좋아.',
        '뉴트로늄... 턱 나가겠네.',
      ],
      special: ['고순도로 정련해 뒀어.', '껍질 말고 핵만 먹어.', '이빨은 또 나. 걱정 마.', '불순물은 알아서 따로 배출해 뒀어.'],
    },
  },
  {
    id: 'breeder',
    nameKo: '자가 번식',
    nameEn: 'Breeder',
    epithetKo: '분열체',
    glyph: '🧪',
    descKo:
      '12초마다 체세포 분열로 둘이 되며, 현장 정원(16마리)이 찰 때까지 쉼 없이 불어난다. 혼자서는 표면을 깨작거리는 수준이지만, 엔트로피 섭취 특성과 겹치면 냉각기가 저절로 증식하고 포식자 옆에 두면 무한 급식소가 된다.',
    utilityKo: '12초마다 둘로 분열해 현장당 최대 16마리까지 불어나며, 함께 붙은 특성의 효과를 머릿수로 증폭합니다.',
    triviaKo:
      '대장균은 조건이 맞으면 20분마다 분열해 이론상 이틀 만에 지구 질량을 넘긴다. 늘 먹이가 먼저 동날 뿐이다. 이 종은 12초가 한 세대라 가족 모임 출석부가 매분 개정판으로 인쇄된다.',
    colorHex: '#c9a8f0',
    accentHex: '#ffe3f1',
    modelKey: 'alien_breeder',
    stats: { hp: 10, moveSpeed: 1.6, sizeVoxels: 0.6, captureBounty: 15, baySlots: 1 },
    behavior: {
      kind: 'divider',
      mitosisIntervalSec: 12,
      planetCap: 16,
      newbornDelaySec: 6,
      nibbleIntervalSec: 2,
      nibblePowerMult: 1.5,
    },
    comboWith: ['entropy_eater', 'lithovore', 'boomer'],
    comfortTempK: { minK: 180, maxK: 360, surviveSec: 12 },
    speech: {
      disaster: [
        '으악! 반으로 갈라질 틈도 없이 땅이 사라져!',
        '형! 동생! 나! 다들 흩어지지 마!',
        '출석부 부를 시간이 없어! 일단 뛰어!',
        '우리 열여섯 명 중에 누가 살아남는 거야?!',
        '뽁! 무서워서 실수로 또 갈라졌어!',
      ],
      cold: [
        '세포막이 얼어붙었어! 분열이 안 돼!',
        '덜덜... 하나에서 둘이 못 되고 그냥 얼음알 되겠어!',
        '추워! 우리끼리 뭉쳐 있어도 똑같이 차가워!',
        '뽁... 소리가 쩍! 소리로 바뀌었어!',
        '냉동 보존은 동의한 적 없다고!',
      ],
      heat: [
        '말랑말랑을 넘어서 물처럼 녹아내린다!',
        '뜨거워! 세포가 삶아지는 기분이야!',
        '갈라지기 전에 증발하게 생겼어!',
        '우리 가족 전원이 온천 달걀 신세야!',
        '보글보글... 이건 분열 소리가 아니야!',
      ],
      dying: [
        '뽁... 이게 마지막... 분열이네...',
        '나머지 나들아... 잘 살아...',
        '출석부에서... 내 이름... 지워 줘...',
        '둘이 되려다... 영이 되네...',
        '다음 세대는... 없는 걸로...',
      ],
      idle: ['뽁.', '방금까진 하나였는데.', '너 나야? 내가 너야?', '둘이 되니 자리가 좁네.', '뽀득.'],
      abducted: ['나만 가? 나머지 나는!', '우리 중 누굴 뽑은 거야?', '올라가며 한 번 더 갈라질게.', '내 분신은 따로 태워 줘!'],
      deployed: ['여기 넓다! 어서 불어나자.', '하나, 둘, 넷, 여덟...', '자리부터 잡을게.', '금방 바글바글해질 거야.'],
      working: ['뽁! (둘이 되었다)', '내가 형이야, 네가 형이야?', '여기 정원이 몇 명이지?', '명단 또 다시 뽑아야겠네.', '깨작깨작.'],
      special: ['정원 초과래. 잠깐 참을게.', '이빨 달린 애가 자꾸 노려봐.', '먹혀도 괜찮아, 나 또 있어.', '인구 조사원이 또 도망갔네.'],
    },
  },
  {
    id: 'boomer',
    nameKo: '불안정 발광체',
    nameEn: 'Boomer',
    epithetKo: '반짝이',
    glyph: '💥',
    descKo:
      '몸속에 불안정한 발광 화합물을 품고 반짝이는 생물. 충격파에 닿거나 장비로 건드리거나 포식자에게 먹히면 소형 폭탄처럼 터진다. 폭탄과 서로 유폭하므로 요령껏 배치하면 공짜 연쇄 발파가 된다.',
    utilityKo: '충격이나 폭탄에 휘말리면 산업용 폭탄 위력의 60%로 연쇄 폭발하는 걸어 다니는 기폭제입니다.',
    triviaKo:
      '폭격수딱정벌레는 배 속에서 과산화수소와 하이드로퀴논을 섞어 100 °C의 벤조퀴논 증기를 초당 500회 뿜어낸다. 이 종은 같은 화학 반응을 전신으로 키웠고, 분사 방향 조절 기관은 진화 과정의 예산 심의에서 삭감되었다.',
    colorHex: '#ffd76a',
    accentHex: '#ff8a3d',
    emissiveHex: '#ffb52e',
    modelKey: 'alien_boomer',
    stats: { hp: 8, moveSpeed: 1.8, sizeVoxels: 0.8, captureBounty: 35, baySlots: 1 },
    behavior: {
      kind: 'exploder',
      blastRadius: 2.5,
      bombPowerMult: 0.6,
      triggers: ['explosion', 'tool_hit', 'eaten', 'laser'],
      swellSec: 0.35,
    },
    comboWith: ['breeder'],
    comfortTempK: { minK: 120, maxK: 520, surviveSec: 14 },
    speech: {
      disaster: [
        '진동! 진동이 너무 심해요! 나 곧 터진다고요!',
        '발밑이 흔들려요! 제발 조용히 철거해 줘요!',
        '깜빡깜빡깜빡! 심박수가 위험 수위예요!',
        '밀지 마! 부딪히면 다 같이 끝장이야!',
        '심호흡할 시간도 안 주네! 위험해, 위험해!',
      ],
      cold: [
        '발광액이 젤리처럼 굳어 가요! 빛이 안 나!',
        '추워서 떨리는데... 떨면 터질 수도 있단 말이에요!',
        '오한으로 진동하면 이게 기폭 조건인가요?!',
        '불씨가 꺼져 가요... 차가워...',
        '너무 얼어서 깜빡임이 3초에 한 번밖에 안 돼요!',
      ],
      heat: [
        '경고! 발화점 돌파 직전이에요! 다가오지 마요!',
        '몸속 화학약품을 누가 끓이고 있어요!',
        '뜨거워! 열폭주 카운트다운 시작됐다고!',
        '방열판이 없단 말이에요! 곧 크게 터집니다!',
        '땀이 아니라 니트로가 흐르고 있어요!',
      ],
      dying: [
        '어... 이번엔 진짜... 불발... 아니면 대폭발...',
        '깜빡... 깜... 꺼졌네...',
        '안전거리... 확보... 하셨나요...?',
        '신관이... 다 탔어요...',
        '마지막 반짝임... 갑니다...',
      ],
      idle: ['깜빡.', '제발 건드리지 마세요.', '오늘 컨디션 좀 아슬아슬.', '깜빡깜빡.', '발소리 죽이고 걸어야지.'],
      abducted: ['흔들지 마! 흔들지 말라고!', '살살, 아주 살살 올려요!', '광선이 간지러워... 위험해!', '신관은 건드리지 마요!'],
      deployed: ['날 여기 둔다고? 왜 하필?', '옆에 저거 폭탄 맞죠?', '분위기가 영 수상한데.', '나 지금 진동 모드야.'],
      working: ['깜빡... 깜빡...', '가만히 서 있는 게 업무예요.', '뒤에서 좀 밀지 마요!', '심호흡. 들숨, 날숨.'],
      special: ['어.', '아, 틀렸다.', '부풀어 오른다아아!', '옆 친구도 같이 가요!', '먹지 말랬잖아요!'],
    },
  },
  {
    id: 'thermovore',
    nameKo: '열기 방출체',
    nameEn: 'Thermovore',
    epithetKo: '난로충',
    glyph: '🔥',
    descKo:
      '배에 고열 대사기관을 달고 다니는 갑각 생물. 야생에서는 천체를 조금씩 데워 냉각 작업을 방해하지만, 납치해 재배치하면 그 화력으로 광재 배설물이나 경질 암반을 3배 위력으로 녹여 파낸다.',
    utilityKo: '파견 시 단단한 암반과 슬래그 배설물을 3배 위력으로 녹여 파냅니다. 야생 상태에서는 현장을 초당 6 K씩 가열합니다.',
    triviaKo:
      '심해 열수 분출공 근처에서 철 황화물 비늘을 두르고 사는 비늘발고둥(Chrysomallon squamiferum)이 우주 진출에 성공한 듯한 생물. 현장 안전점검표에는 "미인가 이동식 전열기"로 등재되어 매번 압수 대상에 오른다.',
    colorHex: '#f06449',
    accentHex: '#ffd166',
    emissiveHex: '#ff7b29',
    modelKey: 'alien_thermovore',
    stats: { hp: 45, moveSpeed: 1.9, sizeVoxels: 0.9, captureBounty: 65, baySlots: 1 },
    behavior: {
      kind: 'melter',
      heatingKps: 6,
      meltIntervalSec: 1.3,
      powerMult: 7,
      armorPiercePct: 0.15,
      slagBonusMult: 3,
    },
    comboWith: ['breeder'],
    comfortTempK: { minK: 380, maxK: 4500, surviveSec: 15 },
    speech: {
      disaster: [
        '감히 내 보일러실을 뜯어내?! 화력 최대로 올려!',
        '별이 무너져도 난 뜨겁게 버틴다!',
        '지글지글! 철거반 장비째로 녹여 버릴 테다!',
        '열기가 다 빠져나가잖아! 방열 벽 어디 갔어!',
        '이 현장, 내가 끝까지 데워 놓고 말겠어!',
      ],
      cold: [
        '으아악! 냉각기 꺼! 내 갑피가 식어 버린다고!',
        '이건 고문이야! 영하도 아니고 몇 켈빈이야 대체!',
        '화력이 뚝 떨어졌어! 불씨가 꺼지려 해!',
        '차가운 바람 쐬니까 관절이 다 굳어 버렸어!',
        '난로충한테 에어컨이라니! 이건 명백한 직무 학대야!',
      ],
      heat: [
        '어? 나도 뜨거운데... 이건 용광로 기준치 초과야!',
        '내 열기관이 과열 경보를 울리네! 뚜껑 날아가겠어!',
        '따끈한 건 좋지만 기화점은 좀 곤란하다고!',
        '배에서 쇳물 녹는 냄새가 나! 식힐 데가 없어!',
        '열출력 역류 중! 이건 나도 못 버텨!',
      ],
      dying: [
        '치익... 마지막 불씨가... 꺼졌네...',
        '따뜻한... 용암이... 그립다...',
        '난방... 가동... 종료...',
        '갑피가... 차갑게 식어 버렸어...',
        '보일러... 완전... 정지...',
      ],
      idle: ['따끈하다 못해 지글거리네.', '냉각탑? 보기만 해도 으슬해.', '갑피 예열하는 중.', '여기 보일러 누가 껐어?'],
      abducted: ['으악! 에어컨 좀 꺼요!', '열손실 비용 청구할 거야!', '잠깐, 껍질 다 식는다!', '진공은 단열재도 없나! 열 다 식잖아!'],
      deployed: ['작업 개시! 용융 출력 최대!', '제일 단단한 돌 어디 있어?', '슬래그 덩어리 다 내 거야.', '용광로 배달 왔다! 제일 단단한 놈부터 나와!'],
      working: ['지글지글.', '녹인다, 녹여!', '돌씹이 똥도 한입 거리야.', '고압 암반? 버터 같네.'],
      special: ['화력 과부하!', '열풍 분사!', '차가운 건 딱 질색이야!', '안전밸브 해제! 보일러 전출력!'],
    },
  },
  {
    id: 'metallic_gleaner',
    nameKo: '보물 수집충',
    nameEn: 'Treasury Magpie',
    epithetKo: '반짝수집가',
    glyph: '✨',
    descKo:
      '반짝이는 희귀 광물과 합금 조각만 골라 등껍질에 붙이고 다닌다. 야생 개체를 처치하면 주워 모은 장물 수당이 떨어지고, 납치해 현장에 풀어 두면 순도 감정을 거들어 잔해 매각가가 마리당 15%, 최대 60%까지 오른다.',
    utilityKo: '야생 개체를 처치하면 90 Cr의 현상금을 남기며, 현장에 파견하면 마리당 잔해 매각가를 15%씩(최대 60%) 올려 줍니다.',
    triviaKo:
      '까치가 은박지를 모으는 습성이 백금족·비스무트 감정 능력으로 진화한 사례. 본 공사 경리과 직원보다 0.4초 빠르게 합금 순도를 판별해 임시 감정사로 무보수 위촉되었다.',
    colorHex: '#43b3ae',
    accentHex: '#ffe066',
    modelKey: 'alien_hoarder',
    stats: { hp: 22, moveSpeed: 2.8, sizeVoxels: 0.75, captureBounty: 110, baySlots: 1 },
    behavior: {
      kind: 'hoarder',
      killBounty: 90,
      creditBonusPerUnit: 0.15,
      maxCreditBonus: 0.6,
    },
    comboWith: ['breeder'],
    comfortTempK: { minK: 130, maxK: 400, surviveSec: 16 },
    speech: {
      disaster: [
        '내 보물 창고가 통째로 날아가고 있어! 도둑이야!',
        '반짝이는 것부터 챙겨! 황철석은 버려!',
        '이 귀금속을 고철값으로 쓸어 담다니, 야만인들!',
        '등껍질이 무거워서 빨리 못 뛰겠어! 그래도 못 버려!',
        '비상 경매 개시! 아니, 일단 도망부터 쳐야 해!',
      ],
      cold: [
        '금속 등껍질이 얼음장 같아! 속살까지 시려!',
        '손이 얼어서 광석 순도 감정을 못 하겠어!',
        '다이아몬드에 성에가 끼니까 반짝임이 죽잖아!',
        '덜덜덜... 등껍질 보석이 죄다 서리랑 붙어 버렸어!',
        '추워서 장부 쓸 손가락이 안 펴져!',
      ],
      heat: [
        '으악! 내 금장식이 등 위에서 녹아내리고 있어!',
        '금속 껍질이 프라이팬이 됐잖아! 뜨거워!',
        '순도 떨어지게 왜 합금을 구워 버리는 거야!',
        '비스무트 녹는점 넘었어! 내 보물들이 흐른다!',
        '열전도율 좀 낮춰 줘! 껍질 벗고 싶어도 못 벗어!',
      ],
      dying: [
        '내... 반짝이들... 감정가... 손실...',
        '장부 마감... 적자... 처리...',
        '이 조각만은... 꼭 쥐고... 갈 거야...',
        '등껍질... 경매에... 넘기지 마...',
        '광택이... 사라지네...',
      ],
      idle: ['어머, 저거 반짝인다...', '황철석은 저리 치워.', '이거 순금 맞지?', '등껍질이 묵직하네.'],
      abducted: ['내 수집품 두고 못 가!', '세관 신고서 써야 하나요?', '흠집 나면 전액 배상해요!', '금속 탐지기에 걸릴 텐데!'],
      deployed: ['감정 모드 가동!', '어디 보자, 특급 골재네.', '시세 협상 들어갑니다.', '여기서 주운 건 제 거죠?'],
      working: ['이 조각, 시세 +15%짜리!', '부스러기 하나도 다 돈이야.', '오늘 장부 아주 짭짤하네.', '순도 99.9%? 이건 장부에 별표 쳐 둬야지!'],
      special: ['으악, 내 반짝이 떨어졌다!', '도둑이야!', '내 비스무트 돌려줘!', '영수증도 없이 압류라니!'],
    },
  },
  {
    id: 'frost_mite',
    nameKo: '서리 진드기',
    nameEn: 'Frost Mite',
    epithetKo: '고드름벌레',
    glyph: '❄️',
    descKo:
      '지나가는 자리마다 반경 2.6칸 안의 용암과 유체를 즉시 얼리는 이동식 국소 냉각기. 공짜로 쓸 수 있지만 냉각탑보다는 범위가 좁고, 납치해 재배치하면 극저온 배율이 한층 강해진다.',
    utilityKo: '반경 2.6칸을 즉시 얼리는 이동식 냉각 오라를 두르고 다니며, 현장 전체도 초당 1.5 K씩 냉각합니다.',
    triviaKo:
      '체액 대신 초유체 메탄이 흐르는 극지 절지동물. 홍보실은 "친환경 무동력 냉매 유닛"이라 선전하지만, 실제로는 지나가던 작업자의 곡괭이 자루까지 얼려 버려 현장 민원이 끊이지 않는다.',
    colorHex: '#b3eeff',
    accentHex: '#ffffff',
    emissiveHex: '#5ce1e6',
    modelKey: 'alien_frost_mite',
    stats: { hp: 20, moveSpeed: 1.5, sizeVoxels: 0.7, captureBounty: 55, baySlots: 1 },
    behavior: {
      kind: 'frost_aura',
      auraRadius: 2.6,
      auraTempFactor: 0.45,
      deployedAuraTempFactor: 0.25,
      coolingKps: 1.5,
      floorTempK: 10,
    },
    comboWith: ['breeder', 'entropy_eater'],
    comfortTempK: { minK: 2, maxK: 220, surviveSec: 16 },
    speech: {
      disaster: [
        '내 빙판이 조각조각 깨지고 있어! 미끄러질 데가 없잖아!',
        '서리 뿌려도 부서지는 속도를 못 따라가겠어!',
        '끼기기긱! 고드름 성채가 무너진다!',
        '이 철거반은 얼음에 대한 예의가 없네!',
        '얼어붙은 땅 끝까지 붙어 있을 거야!',
      ],
      cold: [
        '어라... 이 정도면 나한테도 좀 빡센데? 고체 메탄 되겠어!',
        '절대영도 만세긴 한데... 다리가 안 움직여요!',
        '체액이 초유체에서 진짜 얼음으로 굳으려 해!',
        '아무리 겨울이 좋아도 이건 우주 규격 위반이야!',
        '끼긱... 성에가 내 눈꺼풀까지 덮었어!',
      ],
      heat: [
        '으아악! 녹는다! 내 고드름 다리가 물이 되고 있어!',
        '실온이 너무 높아! 냉동실로 당장 들여보내 줘!',
        '사각사각이 아니라 철퍽철퍽 소리가 나잖아!',
        '찜질방에 들어온 눈사람 기분이 이런 거구나!',
        '서리 오라가 1초 만에 증발하고 있어! 살려 줘!',
      ],
      dying: [
        '뚝... 뚝... 물방울로... 돌아가네...',
        '더 차가운... 별에... 살고 싶었어...',
        '고드름... 완전... 해빙...',
        '성엣꽃이... 져 버렸네...',
        '시원한... 바람... 한 번만...',
      ],
      idle: ['사각사각...', '여긴 너무 미지근해.', '발끝에 고드름 맺혔네.', '따뜻한 게 제일 질색이야.'],
      abducted: ['오, 에어컨 바람 좋다~', '냉동실 칸으로 넣어 줘요.', '위쪽은 실온이 몇 도죠?', '광선에 성에가 꼈어요!'],
      deployed: ['서리 살포 개시!', '바다부터 꽁꽁 얼릴게요.', '냉각탑 전기세 아끼셨네요.', '무료 제빙 서비스 출장 왔습니다!'],
      working: ['끼기기긱... 급속 동결 중.', '발밑부터 딱딱해지네.', '빙판 주의, 미끄럽습니다.', '산재 예방용 미끄럼 주의 표지판은 챙기셨죠?'],
      special: ['급속 냉각!', '성엣꽃 만발!', '절대 영도 만세!', '초저온 한파 특보 발령!'],
    },
  },
  {
    id: 'sonic_burrower',
    nameKo: '음파 두더지',
    nameEn: 'Sonic Mole',
    epithetKo: '진동두더지',
    glyph: '🔊',
    descKo:
      '땅에 주둥이를 박고 저주파 충격파를 쏜다. 야생에서는 근처 노예 로봇의 자이로 센서를 마비시켜 작업을 방해하지만, 납치해 투입하면 2.6초마다 반경 2.2칸 전체에 광역 채굴 진동을 퍼뜨린다.',
    utilityKo: '파견 시 2.6초마다 주변 암반에 광역 채굴 충격파를 날립니다. 야생 상태에서는 근처 로봇의 작동을 잠시 멈춥니다.',
    triviaKo:
      '소리 대신 지각 진동으로 대화하는 지하 생물. 발성 강도가 160 dB을 넘어 암반을 타고 이웃 소행성의 감리단 찻잔까지 흔들어 놓는다. 층간소음 분쟁 조정 대상에서는 진공 구간이라는 이유로 제외되었다.',
    colorHex: '#8d7ca6',
    accentHex: '#f5b700',
    modelKey: 'alien_sonic_mole',
    stats: { hp: 55, moveSpeed: 1.7, sizeVoxels: 0.95, captureBounty: 75, baySlots: 2 },
    behavior: {
      kind: 'thumper',
      thumpIntervalSec: 2.6,
      thumpRadius: 2.2,
      powerMult: 4.5,
      stunSec: 1.6,
    },
    comboWith: ['lithovore'],
    comfortTempK: { minK: 110, maxK: 500, surviveSec: 20 },
    speech: {
      disaster: [
        '이 진동은 내가 낸 게 아니야! 바닥이 찢어지고 있어!',
        '쿠웅—! 맞불 진동으로 버텨 보겠다!',
        '굴을 파도 파도 바깥이 나와! 땅이 줄어들었어!',
        '층간소음이 아니라 건물 철거 소음이잖아!',
        '공진 주파수가 엉망진창이야! 귀가 먹먹해!',
      ],
      cold: [
        '얼어붙은 암반은 울림이 너무 딱딱해! 주둥이가 얼얼해!',
        '성대가 얼어서 18Hz가 아니라 삑사리가 나네!',
        '추워서 진동판이 안 떨어! 쿵쿵이 아니라 덜덜이야!',
        '얼음 땅은 소리 전달이 영 별로라고!',
        '몸이 굳어서 땅속으로 파고들 수가 없어!',
      ],
      heat: [
        '뜨거운 공기 때문에 음파가 다 흩어지잖아!',
        '주둥이 대면 바로 화상이야! 땅을 못 두드리겠어!',
        '지열이 너무 세서 내 진동 기관이 익고 있어!',
        '후끈해서 숨이 턱 막히네! 울림통이 찌그러진다!',
        '여긴 방음실이 아니라 찜통이야!',
      ],
      dying: [
        '두웅... 마지막... 잔향...',
        '진동수... 0 Hz... 침묵...',
        '진공처럼... 조용해... 지네...',
        '굴 하나... 마저 못 파고...',
        '음소거... 완료...',
      ],
      idle: ['두웅...', '여긴 층간소음 규정 없죠?', '땅울림 끝내주네.', '킁킁... 발진 준비.'],
      abducted: ['내 진동은 방음실도 뚫어!', '귀마개는 챙기셨나요?', '올라갈 때도 쿵쿵 울린다!', '굴 입구보다 좁잖아!'],
      deployed: ['착암 모드 전환!', '다 같이 흔들어 봅시다!', '기초 암반 해체 시작!', '소음 민원 접수되기 전에 끝내 드리지!'],
      working: ['쿠웅—!', '암반 균열 확인!', '한 번에 여러 칸 깨는 맛이지.', '지진파 발사!'],
      special: ['로봇 센서 먹통 만들기 완료!', '공진 주파수 포착!', '초저주파 펀치!', '로봇 나사 풀리는 소리 들리네!'],
    },
  },
  {
    id: 'void_leech',
    nameKo: '거머리공허충',
    nameEn: 'Void Leech',
    epithetKo: '공허흡수체',
    glyph: '🕳️',
    descKo:
      '진공에 빨판을 붙이고 사는 생물. 진공에는 빨아먹을 것이 없으므로 야생에서는 현장 계좌에 달라붙어 4초마다 크레딧을 빼 간다(기절시키거나 납치하면 멈춘다). 납치해 재배치하면 빨판을 고경도·이종 복셀로 돌려 최대 체력의 45%를 관통해 마시고 12% 확률로 이종 물질을 덤으로 토해 낸다.',
    utilityKo: '파견 시 장갑 관통 45%로 고경도·이종 복셀을 빨아들이고 12% 확률로 이종 물질을 덤으로 얻습니다. 야생 상태에서는 크레딧을 빼 갑니다.',
    triviaKo:
      '양자장론에 따르면 진공은 비어 있지 않고 영점 에너지로 들끓는다. 이 종은 그것을 빨아먹으려다 실패했고, 차선책으로 에너지 준위가 가장 비슷한 귀사의 당좌 예금을 골랐다. 경리과는 이 손실을 장부에 "진공 요동"으로 기재하며, 감사에서 지적된 적은 한 번도 없다.',
    colorHex: '#803e74',
    accentHex: '#d4c4ff',
    emissiveHex: '#ff7050',
    modelKey: 'alien_void_leech',
    stats: { hp: 40, moveSpeed: 2.0, sizeVoxels: 0.85, captureBounty: 130, baySlots: 2 },
    behavior: {
      kind: 'leech',
      drainCreditsPerSec: 1.5,
      drainPctOfCostMult: 0.5,
      drainIntervalSec: 4,
      powerMult: 8,
      armorPiercePct: 0.45,
      bonusExoticChance: 0.12,
      attackIntervalSec: 1.6,
    },
    comboWith: ['lithovore', 'metallic_gleaner'],
    comfortTempK: { minK: 2.5, maxK: 320, surviveSec: 20 },
    speech: {
      disaster: [
        '현장이 날아가면 당좌 예금도 같이 증발하잖아!',
        '빨리 마지막 이자까지 쪽쪽 빨아먹고 튀어야 해!',
        '이 철거반, 내 빨판보다 더 싹쓸이하는구만!',
        '기반이 사라지면 빨대를 어디다 꽂으라는 거야!',
        '거래처 폐업 위기! 잔액 전부 긴급 인출!',
      ],
      cold: [
        '빨판이 바닥에 얼어붙어서 안 떨어져! 이거 뭐야!',
        '우주배경복사 아래는 나도 못 버텨! 영점 에너지마저 얼었어!',
        '계좌가 동결됐다더니 진짜 얼어붙었잖아!',
        '추워서 흡입 압력이 안 나와! 쪼옥이 안 돼!',
        '냉각기 저거 내 압류 빨대를 방해하네!',
      ],
      heat: [
        '앗 뜨거! 진공이 왜 이렇게 펄펄 끓는 거야!',
        '빨판이 녹아서 눌어붙고 있어! 진공으로 돌려보내 줘!',
        '복사열이 너무 세서 껍질이 바삭해지겠어!',
        '이건 예금이 아니라 용광로에 빨대 꽂은 꼴이야!',
        '열기 때문에 영점 요동이 다 타 버렸어!',
      ],
      dying: [
        '쪼옥... 잔액... 0원... 빨아먹을 게 없네...',
        '계좌... 완전... 동결...',
        '진공으로... 환수... 됩니다...',
        '마지막 수수료도... 못 떼고...',
        '빨판... 힘... 풀린다...',
      ],
      idle: [
        '쪼옥.',
        '이 계좌, 잔고가 싱싱하네.',
        '진공은 밍밍해. 예금이 낫지.',
        '자동이체? 방금 내가 걸었어.',
        '소수점 아래는 내 몫이야.',
      ],
      abducted: ['어, 빨대 빠졌잖아!', '한 모금만 더. 이자라도!', '출금 한도가 있었구나.', '위에도 계좌 하나 있어?'],
      deployed: [
        '이번엔 돌을 빨라고? 좋지.',
        '단단하고 진한 걸로 줘.',
        '이종 물질 냄새가 나는데.',
        '거래처가 바뀌었네.',
      ],
      working: [
        '쪼오옥. 중성자 맛.',
        '속부터 싹 비워 줄게.',
        '껍데기만 남겼어. 곧 무너져.',
        '걸쭉하네. 목 넘김 좋다.',
        '단단할수록 깊은 맛이 나.',
      ],
      special: ['꺼억. (이종 물질이 툭)', '송금 수수료 명목이야.', '잔액 부족? 다음에 올게.', '영수증은 발급 안 해.'],
    },
  },
  {
    id: 'quantum_slime',
    nameKo: '양자 슬라임',
    nameEn: 'Quantum Slime',
    epithetKo: '중첩젤리',
    glyph: '⚛️',
    descKo:
      '관측하기 전까지 여기에도 저기에도 있는 젤리. 야생에서는 3.5초마다 근처로 점멸해 납치 광선을 조준할 때쯤 이미 다른 칸에 가 있다. 납치해 투하하면 중첩 오라를 퍼뜨려 부순 광석이 가끔 "양쪽 다" 정산되고, 30초마다 천천히 둘로 갈라지며 표면을 갉는다.',
    utilityKo: '파견 시 마리당 광석 복제 확률을 8% 높이고 30초마다 최대 6마리까지 분열합니다. 야생에서는 순간 이동으로 납치를 피합니다.',
    triviaKo:
      '슈뢰딩거의 고양이는 사고 실험이지만 이 종은 그냥 행정 사고다. 개체 수 조사는 지금까지 14회 실시되어 14개의 서로 다른 답을 냈고, 통계과는 그 평균인 3.7마리를 공식 수치로 채택했다. 0.7마리가 어느 쪽에 붙어 있는지는 상자를 열어 보지 않기로 했다.',
    colorHex: '#79d7c0',
    accentHex: '#d4c4ff',
    emissiveHex: '#52e4f1',
    modelKey: 'alien_quantum_slime',
    stats: { hp: 16, moveSpeed: 2.2, sizeVoxels: 0.7, captureBounty: 95, baySlots: 1 },
    behavior: {
      kind: 'quantum',
      blinkIntervalSec: 3.5,
      blinkRadius: 5,
      duplicateOreChance: 0.08,
      mitosisIntervalSec: 30,
      planetCap: 6,
      powerMult: 1.2,
    },
    comboWith: ['breeder', 'metallic_gleaner'],
    comfortTempK: { minK: 1, maxK: 280, surviveSec: 18 },
    speech: {
      disaster: [
        '여기 있던 바닥이 사라졌어! 저기 있던 바닥도!',
        '점멸할 좌표가 줄어들고 있어! 확률 분포가 좁아진다!',
        '살아남은 나랑 멸망한 나가 지금 중첩 중이야!',
        '관측하지 마! 관측하면 붕괴 쪽으로 확정되잖아!',
        '뽀잉! 어딜 뛰어도 공사장 한복판이야!',
      ],
      cold: [
        '파동 함수가 한 점에 꽁꽁 얼어붙었어! 점멸이 안 돼!',
        '보즈-아인슈타인 응축은 좋지만 움직일 수가 없잖아!',
        '너무 차가워서 위치 불확정성이 사라졌어!',
        '말랑말랑이 아니라 딱딱한 양자 얼음 됐어!',
        '추워! 0.7마리 부분이 동상 걸렸어!',
      ],
      heat: [
        '열잡음 때문에 결어긋남 발생! 중첩이 다 깨졌어!',
        '뜨거워서 젤리가 양자 수프로 끓고 있어!',
        '관측도 안 했는데 열기 때문에 상태가 확정돼 버렸잖아!',
        '온도가 올라가니 확률 구름이 증발하고 있어!',
        '고전역학적으로 익어 가는 중이야! 살려 줘!',
      ],
      dying: [
        '파동 함수... 영구... 붕괴...',
        '상자를 열었더니... 0마리였네...',
        '기댓값... 0.0으로... 수렴...',
        '말랑... 끝... 관측 종료...',
        '평행우주의 나야... 대신 살아 줘...',
      ],
      idle: [
        '말랑.',
        '나 지금 여기 있어. 아마도.',
        '보지 마! 보면 정해지잖아.',
        '방금 저기 있던 건 나고 아냐.',
        '출석 체크는 확률로 해 줘.',
      ],
      abducted: [
        '어, 관측당했다!',
        '절반은 아직 바닥에 있는데!',
        '파동 함수 붕괴됐어. 네 탓!',
        '잡혔다고? 해석 나름이지.',
      ],
      deployed: [
        '여기에 내렸어. 저기에도.',
        '광석 좀 겹쳐 놓을게.',
        '정산 두 번 받아. 둘 다 진짜.',
        '근무지는 확률 분포로 적어.',
      ],
      working: [
        '말랑말랑. 깨작.',
        '부서졌으면서 안 부서졌어.',
        '복제 아니야. 양자 중첩이야.',
        '감사관이 보면 하나로 줄어.',
        '뽀잉. (갈라질 준비 중)',
      ],
      special: ['뽀잉! 둘이 됐어. 원래 둘인가?', '점멸!', '광석이 하나 더? 원래 있었어.', '정원 6명? 세는 분 힘내세요.'],
    },
  },
  {
    id: 'chrono_turtle',
    nameKo: '시계 거북이',
    nameEn: 'Chrono Turtle',
    epithetKo: '시한거북',
    glyph: '🐢',
    descKo:
      '등껍질 안에서 시간이 제멋대로 흐르는 거북이. 야생에서는 반경 4칸의 시간을 자기 걸음에 맞춰 버려 로봇의 작업 속도가 40% 느려진다. 납치해 투하하면 반대로 주변 로봇과 외계인의 손놀림을 30% 재촉하고, 마리당 매초 0.05초씩 준공 기한을 벌어 준다. 정작 본인은 여전히 느긋하다.',
    utilityKo: '파견 시 반경 4칸 안의 작업 속도를 1.3배로 높이고 매초 준공 목표 시간을 0.05초씩 늘려 줍니다. 야생에서는 로봇 속도를 40% 늦춥니다.',
    triviaKo:
      '일반 상대성 이론에 따르면 중력이 강한 곳에서 시간이 느리게 간다. 이 종의 등껍질은 질량이 지극히 평범했으므로, 물리학회는 원인을 "그냥 느긋한 기질"로 결론지었다. 평균 수명은 9,000년째 조사 중이나 아직 한 마리도 수명을 다하지 않아 "미정"으로 남아 있다.',
    colorHex: '#bb773a',
    accentHex: '#fff2d2',
    emissiveHex: '#f5b700',
    modelKey: 'alien_chrono_turtle',
    stats: { hp: 120, moveSpeed: 0.6, sizeVoxels: 1.2, captureBounty: 140, baySlots: 2 },
    behavior: {
      kind: 'chrono',
      auraRadius: 4,
      nativeSlowFactor: 0.6,
      deployedSpeedBoost: 1.3,
      timerExtensionPerSec: 0.05,
    },
    comboWith: ['entropy_eater', 'frost_mite'],
    comfortTempK: { minK: 3, maxK: 450, surviveSec: 30 },
    speech: {
      disaster: [
        '어라... 이 별, 벌써 수명이 다 됐나 보네...',
        '급할 것 없어... 붕괴도 하나의 계절이지...',
        '땅이 꽤 빨리 줄어드네... 이번 세기는 분주하구나...',
        '다들 왜 저리 뛰어다니지... 어차피 10억 년 뒤엔 없는데...',
        '등껍질 안은 아직 평온해... 바깥만 시끄럽네...',
      ],
      cold: [
        '째...... 깍...... 초침에 서리가 꼈구나...',
        '시간이 얼어붙는 느낌이야... 평소보다 더 느려지네...',
        '등껍질에 냉기가 스며들어... 겨울잠 치곤 너무 추워...',
        '아무리 느긋해도... 절대영도는 좀 시리구나...',
        '태엽이... 뻑뻑해져서... 안 감겨...',
      ],
      heat: [
        '후우... 등껍질이 달궈지니... 시간이 조금 빨리 가네...',
        '열기 때문에 모래시계 모래가... 유리가 되겠어...',
        '느긋하게 쉬고 싶은데... 바닥이 너무 뜨겁구나...',
        '서두르지 않아도... 땀이 비 오듯 흐르네...',
        '시계 부품이... 열팽창으로... 어긋나고 있어...',
      ],
      dying: [
        '째... 깍... 마침내... 정각이네...',
        '긴... 낮잠... 시간이 왔구나...',
        '내 마감도... 오늘이었네...',
        '태엽이... 다 풀렸어...',
        '다음 분기엔... 못 깨어나겠구나...',
      ],
      idle: [
        '째...... 깍.',
        '급할 것 없어. 어제도 오늘.',
        '마감? 그게 몇 세기 전이지.',
        '한 걸음에 한 세기. 딱 좋아.',
        '너희는 왜 그리 빨리 늙니.',
      ],
      abducted: ['어... 벌써... 올라가네...', '천천히 해. 난 안 바빠.', '도착하면 깨워 줘. 다음 분기쯤.', '이 속도면... 내일 도착하겠네...'],
      deployed: [
        '공사 기한 모자라? 내 거 써.',
        '시간은 넉넉해. 내 주변에만.',
        '자, 다들 조금 빨리 감아 줄게.',
        '난 느긋할게. 그게 내 업무야.',
      ],
      working: [
        '째깍째깍째깍. (평소 세 배)',
        '기한 0.05초 늘렸어. 방금도.',
        '로봇들아, 초침이 느슨하구나.',
        '서두르는 건 너희 몫, 시간은 나.',
        '준공일은 원래 협상하는 거야.',
      ],
      special: ['시간 외 근무? 시간 밖에서 해.', '방금 그 1초, 두 번 돌려썼어.', '마감이 날 기다려 줄 거야.', '등껍질 안은 아직 지난주야.'],
    },
  },
  {
    id: 'bureaucrat_crab',
    nameKo: '행정 집게',
    nameEn: 'Bureaucrat Crab',
    epithetKo: '도장집게',
    glyph: '🦀',
    descKo:
      '한쪽 집게가 결재 도장으로 진화한 갑각류. 야생에서는 반경 3.5칸 안의 수동 타격을 일일이 감사해 "서류 미비"로 30%를 감액한다. 납치해 투하하면 같은 집게로 "급행 처리" 도장을 찍어 마리당 면허 경험치 +4%(최대 +20%), 계약 완료 보상 +3%(최대 +15%)를 얹어 준다. 옆으로만 걷는 것은 전결 규정 때문이다.',
    utilityKo: '파견 시 마리당 면허 경험치 4%(최대 20%)와 계약 보상 3%(최대 15%)를 더해 줍니다. 야생에서는 인근 수동 타격 수익을 30% 감액합니다.',
    triviaKo:
      '게와 무관한 갑각류가 거듭 게 모양으로 수렴 진화하는 현상을 "게화"라 하며 지구에서만 다섯 차례 이상 일어났다. 은하 행정학회는 조직이 거듭 관료제 모양으로 수렴하는 현상에 같은 이름을 붙였다. 이 종은 두 현상이 한 몸에서 만난 유일한 사례로, 본인은 이를 "겸직"으로 신고했다.',
    colorHex: '#df494b',
    accentHex: '#fff2d2',
    modelKey: 'alien_bureaucrat_crab',
    stats: { hp: 35, moveSpeed: 1.3, sizeVoxels: 0.85, captureBounty: 100, baySlots: 1 },
    behavior: {
      kind: 'clerk',
      auraRadius: 3.5,
      nativeAuditTaxMult: 0.7,
      xpBonusPerUnit: 0.04,
      maxXpBonus: 0.2,
      rewardBonusPerUnit: 0.03,
      maxRewardBonus: 0.15,
    },
    comboWith: ['intelligent', 'metallic_gleaner'],
    comfortTempK: { minK: 200, maxK: 320, surviveSec: 18 },
    speech: {
      disaster: [
        '이건 무허가 철거입니다! 당장 서류 대조를 요구합니다!',
        '청사가 무너지고 있소! 결재철부터 대피시켜!',
        '쾅! 쾅! 비상사태 선포문 직인 찍는 중입니다!',
        '민원 창구가 절반 넘게 사라졌소! 옆으로 피해!',
        '철거 진행률이 규정 속도를 초과했습니다! 반려! 반려!',
      ],
      cold: [
        '실내 냉방이 규정 온도 26도를 한참 밑돕니다! 총무과 불러!',
        '인주가 꽁꽁 얼어서 도장이 안 찍힙니다!',
        '집게가 시려서 결재란에 서명을 못 하겠소!',
        '이건 냉난방 예산 오남용입니다! 감사 대상이야!',
        '덜덜... 결재판에 성에가 끼어 글씨가 안 보입니다!',
      ],
      heat: [
        '에어컨 고장 신고서 접수합니다! 서류가 다 말려 올라가오!',
        '갑각이 쪄지고 있소! 이건 산업재해 기준 초과야!',
        '인주가 다 말라붙었소! 보급품 재발주해!',
        '뜨거워서 옆으로 걷기도 힘듭니다! 선풍기 품의 올렸소!',
        '고온으로 문서가 자연 발화하기 직전입니다!',
      ],
      dying: [
        '쾅... 최종... 퇴직... 승인...',
        '미결 서류가... 아직... 세 상자 남았는데...',
        '도장은... 관청에... 반납... 합니다...',
        '부재중... 사유: 기상 악화...',
        '오늘 창구 업무... 여기까지...',
      ],
      idle: [
        '쾅. 반려.',
        '그 곡괭이질, 사전 신고했소?',
        '서류 미비. 사유는 비공개입니다.',
        '접수는 옆 창구. 저도 옆으로.',
        '점심시간입니다. 방금 시작.',
      ],
      abducted: [
        '이송 명령서 사본 3부 제출요!',
        '납치는 소관 부서가 다릅니다!',
        '도장은 몸에 붙어 못 놓고 갑니다.',
        '상승 중에도 이의 신청 접수!',
      ],
      deployed: [
        '전입 신고 완료. 급행 창구 개시.',
        '이쪽 소속이니 해석이 달라집니다.',
        '쾅, 쾅, 쾅. 전원 승인입니다.',
        '결재선이 짧아졌군. 저 하나입니다.',
      ],
      working: [
        '쾅. 급행 처리.',
        '경험치 가산 승인. 사유란 공란.',
        '보상 증액 건, 전결 처리 완료.',
        '감액 사유 없음. 안 찾았습니다.',
        '인주? 걱정 마십시오. 자체 생산.',
      ],
      special: [
        '상한 도달. 이 이상은 뇌물입니다.',
        '다섯이면 위원회. 회의는 생략.',
        '쾅. (복셀에 도장. 효력 없음)',
        '퇴근 도장도 제가 찍습니다.',
      ],
    },
  },
] as const;

export const ALIEN_TRAIT_BY_ID: Readonly<Record<AlienTraitId, AlienTraitDef>> = Object.fromEntries(
  ALIEN_TRAITS.map((a) => [a.id, a]),
) as Record<AlienTraitId, AlienTraitDef>;

export function getAlienTrait(id: AlienTraitId): AlienTraitDef {
  return ALIEN_TRAIT_BY_ID[id];
}

// ─────────────────────────────────────────────────────────────────────────────
// 종 이름 생성기
// ─────────────────────────────────────────────────────────────────────────────

const SPECIES_SYLLABLES_A = ['브', '그', '크', '즈', '흐', '블', '프', '트', '쁘', '끄', '므', '느'] as const;
const SPECIES_SYLLABLES_B = ['루', '롱', '락', '르', '리', '룹', '랑', '뤼', '럭', '름', '랍', '룽'] as const;
const SPECIES_SYLLABLES_C = ['그', '크', '투', '파', '모', '누', '비', '조', '타', '코', '푸', '나'] as const;

function pickFrom<T>(arr: readonly T[], rng: () => number): T {
  return arr[Math.min(arr.length - 1, Math.floor(rng() * arr.length))] as T;
}

export interface AlienSpecies {
  /** 예) "브룽코족" */
  nameKo: string;
  /** 예) "브룽코족 (열먹이·분열체)" */
  fullNameKo: string;
  primary: AlienTraitId;
  secondary: AlienTraitId | null;
}

/**
 * 현장의 토착종을 정한다.
 * @param allowed template.allowedAlienTraits
 * @param forceIntelligent inhabited 천체면 true
 */
export function generateAlienSpecies(
  allowed: readonly AlienTraitId[],
  forceIntelligent: boolean,
  rng: () => number = Math.random,
): AlienSpecies {
  const primary: AlienTraitId =
    forceIntelligent || allowed.length === 0 ? 'intelligent' : pickFrom(allowed, rng);
  let secondary: AlienTraitId | null = null;
  const combos = ALIEN_TRAIT_BY_ID[primary].comboWith;
  if (combos.length > 0 && rng() < SECONDARY_TRAIT_CHANCE) {
    secondary = pickFrom(combos, rng);
  }
  const nameKo = `${pickFrom(SPECIES_SYLLABLES_A, rng)}${pickFrom(SPECIES_SYLLABLES_B, rng)}${pickFrom(SPECIES_SYLLABLES_C, rng)}족`;
  const epithets = [ALIEN_TRAIT_BY_ID[primary].epithetKo];
  if (secondary) epithets.push(ALIEN_TRAIT_BY_ID[secondary].epithetKo);
  return { nameKo, fullNameKo: `${nameKo} (${epithets.join('·')})`, primary, secondary };
}

/** 격리 수용소에 보관되는 개체 묶음의 키. 같은 특성 조합끼리 쌓인다. */
export function speciesStackKey(primary: AlienTraitId, secondary: AlienTraitId | null): string {
  return secondary ? `${primary}+${secondary}` : primary;
}

export interface AlienComfortRange {
  acclMinK: number;
  acclMaxK: number;
  surviveSec: number;
  thermalExemptCold: boolean;
  thermalExemptHeat: boolean;
}

export function resolveAlienComfortTemp(
  traits: readonly (AlienTraitId | AlienTraitDef)[], homeInitialTempK: number, origin: 'native' | 'deployed', minTemperatureK: number,
): AlienComfortRange {
  const definitions = traits.map(t => typeof t === 'string' ? getAlienTrait(t) : t);
  const ranges = definitions.map(t => t.comfortTempK);
  const ids = definitions.map(t => t.id);
  const min = Math.min(...ranges.map(r => r.minK));
  const max = Math.max(...ranges.map(r => r.maxK));
  const deployed = origin === 'deployed';
  return {
    acclMinK: deployed ? min * 0.15 : homeInitialTempK < min ? Math.max(minTemperatureK, homeInitialTempK * 0.45) : min,
    acclMaxK: deployed ? max * 3 : homeInitialTempK > max ? homeInitialTempK * 1.35 : max,
    surviveSec: Math.max(...ranges.map(r => r.surviveSec)),
    thermalExemptCold: deployed && (ids.includes('entropy_eater') || ids.includes('frost_mite')),
    thermalExemptHeat: deployed && (ids.includes('entropy_eater') || ids.includes('thermovore')),
  };
}

export const BIO_REF_HP: Readonly<Record<number, number>> = {
  6: 1.85e16, 7: 5.7e17, 8: 1.8e19, 9: 5.6e20, 10: 1.8e22,
};
export const EVOLVED = {
  intelligent: { nameKo: "항성계 철거 하도급 문명", tag: 'pickaxe',
    evolvedUtilityKo: "노드에 정착해 1.2초마다 반경 2칸을 채굴하며 30초마다 정착지가 늘어납니다 (최대 4곳)." },
  entropy_eater: { nameKo: "배경복사 탐식체", tag: 'cooling',
    evolvedUtilityKo: "현장 전역 온도를 초당 60 K씩 낮추며 8 mK까지 냉각합니다." },
  predator: { nameKo: "은하 최상위 포식자", tag: 'bio',
    evolvedUtilityKo: "야생 광역종을 사냥해 3마리마다 고가 결정을 남기고, 거대존재의 동의율을 초당 +2 올립니다." },
  lithovore: { nameKo: "성간 암반 탐식체", tag: 'drill',
    evolvedUtilityKo: "관통 30%로 반경 1.5칸을 파먹으며 부순 블록 매각가를 +25% 정련합니다 (배설물 없음)." },
  breeder: { nameKo: "은하간 증식 군락", tag: 'pickaxe',
    evolvedUtilityKo: "14초마다 분열해 최대 12체까지 불어나며, 동반 형질의 현장 효율을 머릿수로 증폭합니다." },
  boomer: { nameKo: "초신성 전구체", tag: 'bomb',
    evolvedUtilityKo: "18초마다 반경 6칸을 강타 폭발하며 자폭으로 소멸하지 않습니다." },
  thermovore: { nameKo: "항성 외피 용해자", tag: 'cooling',
    evolvedUtilityKo: "얼지 않은 플라스마의 미동결 감쇠를 무시하고 수입 배율 80%로 직접 회수합니다." },
  metallic_gleaner: { nameKo: "중원소 감정 군체", tag: 'pickaxe',
    evolvedUtilityKo: "반경 10칸 이내 파괴 블록의 매각가를 체당 +15% (합계 최대 +60%) 인상합니다." },
  frost_mite: { nameKo: "보이드 서리 군체", tag: 'cooling',
    evolvedUtilityKo: "반경 7칸에 국소 동결 지대를 형성하고 취성 피해를 +10%p 높입니다." },
  sonic_burrower: { nameKo: "중력파 천공충", tag: 'drill',
    evolvedUtilityKo: "4초마다 반경 5칸에 중력파 충격을 가해 거대존재를 0.6초간 기절시킵니다." },
  void_leech: { nameKo: "진공 에너지 거머리", tag: 'drill',
    evolvedUtilityKo: "암흑 물질·특이 재질을 관통 45%로 집중 공략하며 특수 자원 회수량을 +12% 늘립니다." },
  quantum_slime: { nameKo: "중첩 상태 군체", tag: 'bomb',
    evolvedUtilityKo: "주변에서 파괴된 블록의 8%를 중복 정산하며 두 좌표에 동시에 존재합니다." },
  chrono_turtle: { nameKo: "세계선 거북", tag: 'pickaxe',
    evolvedUtilityKo: "반경 10칸 내 설치 장비 속도를 ×1.3 가속하고 목표 시간을 초당 +0.05초 연장합니다." },
  bureaucrat_crab: { nameKo: "은하 연방 감리관", tag: 'bio',
    evolvedUtilityKo: "면허 경험치 +4%, 계약 보상 +3% 가산 및 불리한 현장 특약 벌칙을 25% 경감합니다." },
} as const satisfies Record<AlienTraitId, { nameKo: string; tag: string; evolvedUtilityKo: string }>;

export const EVOLVED_PAIRS = [
  { a: 'lithovore', b: 'boomer', nameKo: "행성핵 파쇄 포식 결합", effectKo: "암반을 씹은 횟수에 비례해 폭발 반경이 최대 +3칸 확장됩니다." },
  { a: 'predator', b: 'breeder', nameKo: "포식 분열 연쇄 결합", effectKo: "사냥에 성공하는 즉시 체세포 분열을 1회 추가 실행합니다." },
  { a: 'entropy_eater', b: 'frost_mite', nameKo: "절대영도 국소 압류 결합", effectKo: "국소 동결 오라가 암흑 물질·사건의 지평선 등 동결 필수 재질에도 적용됩니다." },
  { a: 'chrono_turtle', b: 'intelligent', nameKo: "시간축 하도급 단축 결합", effectKo: "하도급 문명의 신규 정착 주기가 30초에서 18초로 단축됩니다." },
  { a: 'quantum_slime', b: 'metallic_gleaner', nameKo: "이중 장부 감정 결합", effectKo: "중첩 정산으로 추가 지급되는 블록에도 중원소 매각가 보너스가 그대로 적용됩니다." },
  { a: 'void_leech', b: 'sonic_burrower', nameKo: "공명 진공 착취 결합", effectKo: "중력파 충격 범위 안의 특이 재질에 장갑 관통 +15%p가 가산됩니다." },
 ] as const;
export function evolvedPair(a: AlienTraitId, b: AlienTraitId | null) {
  return EVOLVED_PAIRS.find(p => p.a === a && p.b === b || p.b === a && p.a === b);
}
export function evolvedName(a: AlienTraitId, b: AlienTraitId | null) {
  return evolvedPair(a, b)?.nameKo ?? EVOLVED[a].nameKo + (b ? ' · ' + EVOLVED[b].nameKo : '');
}
export const BIO_TOO_SMALL = '체급 미달 · 은하급 현장에서는 육안 식별이 불가능합니다. 광역 적응 허가를 먼저 신청하십시오.';
export const BIO_TOO_BIG = '체급 초과 · 행성급 현장 면적보다 개체가 큽니다.';
