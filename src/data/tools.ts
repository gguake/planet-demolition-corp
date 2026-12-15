/**
 * tools.ts — 철거 장비 16종 (은하 건설기계관리법 시행령 별표 3)
 *
 * 수치 해석 규약
 * - 모든 장비 수치는 `baseStats` 에서 시작해 `upgrades` 의 레벨만큼 변한다.
 *     mode 'add' : 값 = base + perLevel × level
 *     mode 'mul' : 값 = base × perLevel ^ level
 *   계산은 upgrades.ts 의 `getToolStat()` 을 쓴다. 직접 계산하지 말 것.
 * - 사용료 = usageCostCredits × 현장 물가 지수(template.siteCostMult) × costMult 스탯 × 시장 협상 할인.
 *   계산은 upgrades.ts 의 `getToolUsageCost()` 를 쓴다.
 * - 업그레이드 가격표(크레딧·자원)는 upgrades.ts 에 있다. 여기에는 "무엇이 얼마나 오르는가"만 있다.
 * - `fluid` 는 얼지 않은 유체 복셀(액체·기체·플라스마)에 대한 규칙이다.
 *   requiresFreeze 재질(암흑 물질, 사건의 지평선)은 이 규칙과 무관하게 동결 전 무적이다.
 */

import type { CosmicTier } from './celestialBodies.ts';

export const TOOL_IDS = [
  'pickaxe',
  'drill',
  'bomb',
  'slave_robot',
  'cryo_tower',
  'abduction_beam',
  'cryo_bomb',
  'orbital_laser',
  'singularity_crusher',
  'dyson_cooler',
  'hyperspace_bypass',
  'seismic_thumper',
  'nanite_swarm',
  'entropy_inverter',
  'dimensional_slicer',
  'reality_shredder',
] as const;

export type CoolingDeviceKind = 'cryo_tower' | 'dyson_cooler' | 'entropy_inverter';
export type DeviceKind = CoolingDeviceKind | 'seismic_thumper' | 'nanite_hive';
export type ToolId = (typeof TOOL_IDS)[number];

export type ToolStatKey =
  /** 복셀 1칸에 들어가는 1회 피해량 (HP) */
  | 'power'
  /** 누르고 있을 때 초당 타격 횟수 */
  | 'swingsPerSec'
  /** 초과 피해가 뒤쪽(천체 중심 방향) 복셀로 넘어가는 최대 칸 수 */
  | 'carryVoxels'
  /** 재사용 대기 시간(초) */
  | 'cooldownSec'
  /** 효과 반지름(복셀) */
  | 'aoeRadius'
  /** 표면에서 파고드는 깊이(복셀) */
  | 'depth'
  /** 설치 후 폭발까지 걸리는 시간(초) */
  | 'fuseSec'
  /** 동시에 설치해 둘 수 있는 개수 */
  | 'maxArmed'
  /** 연쇄 폭발 1단계당 피해 증가율 (0.25 = +25%) */
  | 'chainBonusPct'
  /** 폭심 대비 가장자리 피해 비율 */
  | 'edgeFalloff'
  /** 한 현장에 동시에 배치할 수 있는 대수 */
  | 'maxUnits'
  /** 로봇 1회 타격 간격(초) */
  | 'swingIntervalSec'
  /** 이동 속도(복셀/초) */
  | 'moveSpeed'
  /** 곡괭이 위력 대비 배율 */
  | 'powerMult'
  /** 사용료 배율 (할인 업그레이드가 줄인다) */
  | 'costMult'
  /** 전역 온도 냉각량 (K/s, 1대 기준) */
  | 'coolingKps'
  /** 국소 냉기 반지름(복셀) */
  | 'auraRadius'
  /** 국소 냉기 안의 유효 온도 = 전역 온도 × 이 값 */
  | 'auraTempFactor'
  /** 이 장비로 내릴 수 있는 최저 전역 온도(K) */
  | 'floorTempK'
  /** 광선 반지름(복셀) */
  | 'beamRadius'
  /** 재배치한 외계인의 작업 효율 배율 */
  | 'efficiencyMult'
  /** 급속 동결 지속 시간(초) */
  | 'freezeDurationSec'
  /** 초당 판정 횟수 */
  | 'ticksPerSec'
  /** 광선이 뚫고 들어가는 복셀 수 */
  | 'pierceDepth'
  /** 판정 1회당 크레딧 (현장 물가 지수 적용 전) */
  | 'costPerTick'
  /** 복셀 최대 체력의 이 비율만큼 추가 피해 (방어 관통) */
  | 'armorPiercePct'
  /** 우회도로 단면 반폭(복셀). 단면은 (2w+1)×(2w+1) */
  | 'corridorHalfWidth'
  /** 이 장비로 파괴한 복셀의 보상 배율 */
  | 'yieldMult'
  | 'pulseIntervalSec'
  | 'stunSec'
  | 'creditSharePct'
  | 'sliceThickness';

export type ToolInputMode =
  /** 클릭 1회 = 1회 사용. 누르고 있으면 대기 시간마다 반복 */
  | 'click'
  /** 누르고 있는 동안 연속 작동 */
  | 'hold'
  /** 클릭한 표면에 설치물을 놓는다 */
  | 'place';

export type ToolCostKind = 'free' | 'per_use' | 'per_unit' | 'per_tick';

export interface ToolFluidRule {
  /** 얼지 않은 유체에 대한 피해 배율 */
  damageMult: number;
  /** 얼지 않은 유체를 파괴했을 때의 보상 배율 */
  yieldMult: number;
  /** true 면 범위 안의 유체를 국소 동결시킨다 */
  flashFreezes?: boolean;
}

export interface ToolUpgradeDef {
  /** 전역 고유 ID. upgrades.ts 의 가격표 키와 일치해야 한다. */
  id: string;
  stat: ToolStatKey;
  nameKo: string;
  descKo: string;
  maxLevel: number;
  mode: 'add' | 'mul';
  perLevel: number;
  /** 장비 해금보다 늦게 열리는 업그레이드만 지정 */
  unlockLicenseLevel?: number;
}

export interface ToolDef {
  id: ToolId;
  /** 툴바 순서 (1부터) */
  order: number;
  hotkey: string;
  /** KeyboardEvent.code 값 */
  hotkeyCode: string;
  glyph: string;
  nameKo: string;
  nameEn: string;
  /** 툴바 툴팁용 한 줄 */
  taglineKo: string;
  /** 상점·도감용 설명 */
  descKo: string;
  unlockLicenseLevel: number;
  /** 이 장비가 열리는 우주 등급 (표시용) */
  unlockTier: CosmicTier;
  inputMode: ToolInputMode;
  costKind: ToolCostKind;
  /** 사용료 기준값. costKind 가 'free' 면 0, 'per_tick' 이면 costPerTick 스탯을 쓴다. */
  usageCostCredits: number;
  fluid: ToolFluidRule;
  baseStats: Partial<Record<ToolStatKey, number>>;
  /** 구현자가 그대로 따라야 하는 동작 규칙 */
  mechanicsKo: string[];
  upgrades: ToolUpgradeDef[];
  /** 강조색 (툴바 버튼·이펙트) */
  accentHex: string;
}

export const TOOLS: readonly ToolDef[] = [
  // ── 1. 곡괭이 ───────────────────────────────────────────────────────────
  {
    id: 'pickaxe',
    order: 1,
    hotkey: '1',
    hotkeyCode: 'Digit1',
    glyph: '⛏️',
    nameKo: '곡괭이',
    nameEn: 'Pickaxe',
    taglineKo: '무료. 누르고 있으면 계속 판다.',
    descKo:
      '입사 첫날 지급되는 표준 곡괭이. 자루에 "분실 시 급여에서 공제"라고 적혀 있다. 이 연장의 위력이 곧 노예 로봇과 지능형 외계인의 작업 위력이므로, 결국 모든 것은 곡괭이로 돌아온다.',
    unlockLicenseLevel: 1,
    unlockTier: 1,
    inputMode: 'click',
    costKind: 'free',
    usageCostCredits: 0,
    fluid: { damageMult: 0.15, yieldMult: 0 },
    baseStats: { power: 1, swingsPerSec: 5, carryVoxels: 2 },
    mechanicsKo: [
      '조준한 복셀 1칸을 타격한다. 버튼을 누르고 있으면 자동으로 연속 채굴한다.',
      '복셀이 부서지고 남은 초과 피해는 천체 중심 방향의 다음 칸으로 이어진다.',
      '노예 로봇과 파견된 지능형 외계인의 위력도 현재 곡괭이 위력을 기준으로 계산된다.',
    ],
    upgrades: [
      {
        id: 'pickaxe_power',
        stat: 'power',
        nameKo: '곡괭이 날 재연마',
        descKo: '타격 위력 ×1.32. 로봇과 지능형 외계인에게도 그대로 적용된다.',
        maxLevel: 65,
        mode: 'mul',
        perLevel: 1.32,
      },
      {
        id: 'pickaxe_speed',
        stat: 'swingsPerSec',
        nameKo: '손목 보호대',
        descKo: '초당 타격 +0.5회. 노예 로봇의 타격 간격(단계당 ×0.997)과 이동 속도(+0.04칸/초)도 함께 개선된다.',
        maxLevel: 16,
        mode: 'add',
        perLevel: 0.5,
      },
      {
        id: 'pickaxe_carry',
        stat: 'carryVoxels',
        nameKo: '관성 전달 자루',
        descKo: '초과 피해가 넘어가는 칸 수 +1. 로봇과 지능형 외계인에게도 그대로 적용된다.',
        maxLevel: 10,
        mode: 'add',
        perLevel: 1,
      },
    ],
    accentHex: '#f0dcae',
  },

  // ── 2. 드릴 ─────────────────────────────────────────────────────────────
  {
    id: 'drill',
    order: 2,
    hotkey: '2',
    hotkeyCode: 'Digit2',
    glyph: '🌀',
    nameKo: '드릴',
    nameEn: 'Bore Drill',
    taglineKo: '무료. 원통 모양으로 파고든다.',
    descKo:
      '표면에서 수직으로 원통을 뚫는 착암기. 곡괭이보다 넓고 깊게 판다. 소음 기준치를 초과하지만 진공에서는 소리가 전달되지 않으므로 민원이 성립하지 않는다.',
    unlockLicenseLevel: 2,
    unlockTier: 1,
    inputMode: 'click',
    costKind: 'free',
    usageCostCredits: 0,
    fluid: { damageMult: 0.15, yieldMult: 0 },
    baseStats: { armorPiercePct: 0.012, power: 2.2, cooldownSec: 0.37, aoeRadius: 1, depth: 2 },
    mechanicsKo: [
      '조준 지점에서 안쪽으로 원통 범위의 복셀에 기본 위력과 최대 체력의 1.2% 피해를 준다.',
      '누르고 있으면 재사용 대기마다 반복 작동한다. 사용료 없음.',
      '드릴 개조(위력·반지름·깊이·쿨다운)는 지진파 타격기와 차원 절단기의 위력·반경·기절·절단 두께·회수·주기에 부분 승계된다.',
      '단일 천체에서는 중심 방향, 항성계·은하에서는 카메라 시선 방향으로 파고든다.',
    ],
    upgrades: [
      {
        id: 'drill_power',
        stat: 'power',
        nameKo: '초경 비트',
        descKo: '드릴 위력 ×1.32. 지진파 타격기·차원 절단기 위력도 단계당 +0.25% 함께 오른다.',
        maxLevel: 55,
        mode: 'mul',
        perLevel: 1.32,
      },
      {
        id: 'drill_radius',
        stat: 'aoeRadius',
        nameKo: '광폭 헤드',
        descKo: '굴착 반지름 +0.5칸. 지진파 타격기 진동 반경도 단계당 +0.01칸 넓어진다.',
        maxLevel: 7,
        mode: 'add',
        perLevel: 0.5,
      },
      {
        id: 'drill_depth',
        stat: 'depth',
        nameKo: '연장 로드',
        descKo: '굴착 깊이 +1칸. 지진파 타격기 기절(+0.05초)과 차원 절단기 두께(+0.03칸)·회수(+0.15%p)도 함께 오른다.',
        maxLevel: 12,
        mode: 'add',
        perLevel: 1,
      },
      {
        id: 'drill_cooldown',
        stat: 'cooldownSec',
        nameKo: '고회전 모터',
        descKo: '재사용 대기 ×0.92. 지진파 타격기 주기(×0.999)와 차원 절단기 대기(×0.997)도 단축된다.',
        maxLevel: 12,
        mode: 'mul',
        perLevel: 0.92,
      },
    ],
    accentHex: '#aebccb',
  },

  // ── 3. 산업용 폭탄 ──────────────────────────────────────────────────────
  {
    id: 'bomb',
    order: 3,
    hotkey: '3',
    hotkeyCode: 'Digit3',
    glyph: '💣',
    nameKo: '산업용 폭탄',
    nameEn: 'Industrial Bomb',
    taglineKo: '유료. 지연 신관, 연쇄 폭발.',
    descKo:
      '설치하면 잠시 뒤 터진다. 다른 폭발에 휘말리면 즉시 따라 터지며 위력이 불어난다. 포장지에는 "취급자는 3 광초 이상 떨어질 것"이라고 적혀 있으나 케이블 길이가 2 m다.',
    unlockLicenseLevel: 1,
    unlockTier: 1,
    inputMode: 'place',
    costKind: 'per_use',
    usageCostCredits: 8,
    fluid: { damageMult: 0.15, yieldMult: 0 },
    baseStats: {
      power: 3.2,
      aoeRadius: 2.2,
      fuseSec: 2.5,
      cooldownSec: 0.25,
      maxArmed: 3,
      chainBonusPct: 0.15,
      edgeFalloff: 0.42,
      costMult: 1,
    },
    mechanicsKo: [
      '표면 위에 설치하면 2.5초 뒤 폭발해 반경 내 복셀에 광역 피해를 준다 (외곽 감쇠 완화).',
      '다른 폭발이나 불안정 발광체, 궤도 레이저에 닿으면 즉시 연쇄 기폭하며 단계마다 피해가 누적 증가한다 (최대 4단계).',
      '폭탄 개조(위력·반지름·설치 한도·유폭·할인)는 극저온 폭탄·중력 파쇄기·초공간 우회도로에도 부분 승계된다.',
      '받침 복셀이 먼저 사라지면 그 자리에서 바로 터진다 (환불 없음).',
    ],
    upgrades: [
      {
        id: 'bomb_power',
        stat: 'power',
        nameKo: '고성능 장약',
        descKo: '폭발 위력 ×1.35. 극저온 폭탄·중력 파쇄기·초공간 우회도로 위력도 단계당 +0.25% 함께 오른다.',
        maxLevel: 50,
        mode: 'mul',
        perLevel: 1.35,
      },
      {
        id: 'bomb_radius',
        stat: 'aoeRadius',
        nameKo: '성형 작약',
        descKo: '폭발 반지름 +0.35칸. 극저온 폭탄·중력 파쇄기 반경도 단계당 +0.015칸 넓어진다.',
        maxLevel: 12,
        mode: 'add',
        perLevel: 0.35,
      },
      {
        id: 'bomb_max_armed',
        stat: 'maxArmed',
        nameKo: '다연발 기폭기',
        descKo: '동시 설치 수 +1. 극저온 폭탄의 급속 동결 지속 시간도 단계당 +1초 늘어난다.',
        maxLevel: 10,
        mode: 'add',
        perLevel: 1,
      },
      {
        id: 'bomb_chain',
        stat: 'chainBonusPct',
        nameKo: '유폭 유도 배선',
        descKo: '연쇄 단계당 피해 +10%p. 극저온 폭탄의 연쇄 가산도 단계당 +1%p 오른다.',
        maxLevel: 12,
        mode: 'add',
        perLevel: 0.1,
      },
      {
        id: 'bomb_discount',
        stat: 'costMult',
        nameKo: '화약류 대량 구매 계약',
        descKo: '설치비 ×0.87. 극저온 폭탄·중력 파쇄기·우회도로 사용료도 단계당 ×0.985 절감된다.',
        maxLevel: 10,
        mode: 'mul',
        perLevel: 0.87,
      },
    ],
    accentHex: '#ff8a3d',
  },

  // ── 4. 외계인 노예 로봇 ─────────────────────────────────────────────────
  {
    id: 'slave_robot',
    order: 4,
    hotkey: '4',
    hotkeyCode: 'Digit4',
    glyph: '🤖',
    nameKo: '외계인 노예 로봇',
    nameEn: 'Alien Slave Robot',
    taglineKo: '대당 유료. 알아서 걸어가서 판다.',
    descKo:
      '멸종한 어느 문명이 남긴 자동 인형을 헐값에 인수했다. 가장 가까운 복셀로 걸어가 유압 팔로 곡괭이질을 반복한다(곡괭이 위력의 8배). 노동청 서류상 "자발적 무급 인턴"이며, 우울하다는 말을 자주 하지만 작업 속도에는 영향이 없다.',
    unlockLicenseLevel: 3,
    unlockTier: 2,
    inputMode: 'place',
    costKind: 'per_unit',
    usageCostCredits: 30,
    fluid: { damageMult: 0.15, yieldMult: 0 },
    baseStats: { maxUnits: 3, swingIntervalSec: 1, moveSpeed: 3, powerMult: 8, costMult: 1 },
    mechanicsKo: [
      '표면에 투하하면 채굴 가능한 가장 가까운 복셀로 걸어가 곡괭이 위력·관통과 손목 속도 일부를 물려받아 자동 채굴한다.',
      '로봇 개조(동기 부여·관절 윤활·무한궤도·파견 수수료)는 나노봇 군집의 위력·작동 주기·선별 수당·설치비에도 부분 승계된다.',
      '발밑 복셀이 사라지면 중심 방향으로 내려앉아 작업을 이어 간다 (낙하 피해 없음).',
      '폭발에 휘말리면 3초간 멈춘 뒤 복귀하며 파괴되지 않는다.',
      '계약이 끝나면 전원 회수되며 투하 비용은 환급되지 않는다.',
    ],
    upgrades: [
      {
        id: 'robot_swing',
        stat: 'swingIntervalSec',
        nameKo: '관절 윤활유',
        descKo: '타격 간격 ×0.90. 나노봇 군집 작동 주기도 단계당 ×0.996 빨라진다.',
        maxLevel: 15,
        mode: 'mul',
        perLevel: 0.9,
      },
      {
        id: 'robot_move',
        stat: 'moveSpeed',
        nameKo: '무한궤도 교체',
        descKo: '이동 속도 +0.6칸/초. 나노봇 군집 매각 선별 수당도 단계당 +0.5%p 오른다.',
        maxLevel: 12,
        mode: 'add',
        perLevel: 0.6,
      },
      {
        id: 'robot_capacity',
        stat: 'maxUnits',
        nameKo: '파견 인력 증원 승인',
        descKo: '동시 배치 대수 +1.',
        maxLevel: 18,
        mode: 'add',
        perLevel: 1,
      },
      {
        id: 'robot_overclock',
        stat: 'powerMult',
        nameKo: '동기 부여 회로',
        descKo: '곡괭이 위력 대비 배율 +2. 나노봇 군집의 분해 위력도 단계당 +0.6% 함께 오른다.',
        maxLevel: 18,
        mode: 'add',
        perLevel: 2,
      },
      {
        id: 'robot_discount',
        stat: 'costMult',
        nameKo: '인력 파견 수수료 인하',
        descKo: '투하 비용 ×0.92. 나노봇 군집 설치비도 단계당 ×0.985 절감된다.',
        maxLevel: 10,
        mode: 'mul',
        perLevel: 0.92,
      },
    ],
    accentHex: '#8fe3ff',
  },

  // ── 5. 쓸데없이 고등한 냉각기 ───────────────────────────────────────────
  {
    id: 'cryo_tower',
    order: 5,
    hotkey: '5',
    hotkeyCode: 'Digit5',
    glyph: '❄️',
    nameKo: '쓸데없이 고등한 냉각기',
    nameEn: 'Needlessly Advanced Cryo Tower',
    taglineKo: '설치 유료. 주변을 극저온 돔으로 급랭. 무료 재배치.',
    descKo: '6차원 열펌프와 맥스웰의 도깨비 정규직 1명이 들어 있다. 행성 전체를 얼릴 출력은 예산 심의에서 깎였지만, 설치 지점 주변만큼은 즉각 극저온 돔으로 굳혀 버린다. 한 구역을 다 팠다면 클릭 한 번으로 무료 이동할 수 있다.',
    unlockLicenseLevel: 2,
    unlockTier: 1,
    inputMode: 'place',
    costKind: 'per_unit',
    usageCostCredits: 40,
    fluid: { damageMult: 0, yieldMult: 0 },
    baseStats: { coolingKps: 1.2, auraRadius: 4, auraTempFactor: 0.0076, floorTempK: 8, maxUnits: 2, costMult: 1 },
    mechanicsKo: [
      '설치 반경 안을 극저온 돔으로 급랭시켜 액체와 기체를 즉시 동결시킨다 (전역 냉각은 소폭 보조).',
      '동결 필수 재질(암흑 물질, 사건의 지평선 등)은 국소 돔으로 얼지 않으며 전역 냉각이 필요하다.',
      '미동결 기체 구름 위에도 바로 설치해 고정 부유시킬 수 있으며, 배치된 냉각기를 클릭하거나 한도 도달 시 무료로 재배치한다.',
      '직접 피해를 주지 않으며, 계약 종료 시 회수된다 (설치비 환급 없음).',
    ],
    upgrades: [
      {
        id: 'cryo_rate',
        stat: 'coolingKps',
        nameKo: '도깨비 초과 근무',
        descKo: '전역 보조 냉각 속도 ×1.25.',
        maxLevel: 12,
        mode: 'mul',
        perLevel: 1.25,
      },
      {
        id: 'cryo_helium',
        stat: 'floorTempK',
        nameKo: '헬륨 순환 냉동단', descKo: '국소·전역 도달 최저 온도를 8 K에서 2 K로 낮춘다.',
        maxLevel: 1, mode: 'mul', perLevel: 0.25, unlockLicenseLevel: 6,
      },
      {
        id: 'cryo_range',
        stat: 'auraRadius',
        nameKo: '극저온 돔 확장 팬',
        descKo: '국소 냉기 돔 반지름 +0.75칸.',
        maxLevel: 8,
        mode: 'add',
        perLevel: 0.75,
      },
      {
        id: 'cryo_capacity',
        stat: 'maxUnits',
        nameKo: '냉각 설비 증설 인가',
        descKo: '동시 설치 수 +1.',
        maxLevel: 5,
        mode: 'add',
        perLevel: 1,
      },
      {
        id: 'cryo_discount',
        stat: 'costMult',
        nameKo: '냉매 공동 구매',
        descKo: '설치비 ×0.90.',
        maxLevel: 8,
        mode: 'mul',
        perLevel: 0.9,
      },
    ],
    accentHex: '#bfe9ff',
  },

  // ── 6. 납치 광선 / 생물 투하기 ──────────────────────────────────────────
  {
    id: 'abduction_beam',
    order: 6,
    hotkey: '6',
    hotkeyCode: 'Digit6',
    glyph: '🛸',
    nameKo: '납치 광선 / 생물 투하기',
    nameEn: 'Abduction Beam / Bio-Dropper',
    taglineKo: '무료. 6번을 다시 누르면 납치 ↔ 투하 전환.',
    descKo:
      '현장의 살아 있는 외계 생명체를 격리 수용소로 "임시 보호"하거나, 보호 중인 개체를 다른 현장에 "자연 방사"한다. 두 절차 모두 당사자 동의란은 인쇄 과정에서 누락되었다.',
    unlockLicenseLevel: 3,
    unlockTier: 2,
    inputMode: 'click',
    costKind: 'free',
    usageCostCredits: 0,
    fluid: { damageMult: 0, yieldMult: 0 },
    baseStats: { cooldownSec: 1.5, beamRadius: 1.5, efficiencyMult: 1 },
    mechanicsKo: [
      '납치 / 투하 두 가지 모드로 동작한다. 선택한 상태에서 6번을 다시 누르면 전환된다.',
      '납치: 광선 반경 안의 외계인을 생물 보관함으로 회수한다 (정원 초과분은 현장에 잔류).',
      '투하: 보관함에서 고른 종 1마리를 표면에 내려놓아 현장 인력으로 투입한다 (Q로 종 전환).',
      '살아남은 파견 개체는 계약 종료 시 보관함으로 자동 복귀한다.',
    ],
    upgrades: [
      {
        id: 'beam_radius',
        stat: 'beamRadius',
        nameKo: '광각 견인 렌즈',
        descKo: '납치 반지름 +0.5칸.',
        maxLevel: 4,
        mode: 'add',
        perLevel: 0.5,
      },
      {
        id: 'beam_cooldown',
        stat: 'cooldownSec',
        nameKo: '신속 수속 창구',
        descKo: '재사용 대기 ×0.85.',
        maxLevel: 5,
        mode: 'mul',
        perLevel: 0.85,
      },
      {
        id: 'beam_reeducation',
        stat: 'efficiencyMult',
        nameKo: '직무 적응 교육',
        descKo: '투하한 외계인의 작업 효율 +15%p.',
        maxLevel: 8,
        mode: 'add',
        perLevel: 0.15,
      },
    ],
    accentHex: '#7ccf8a',
  },

  // ── 7. 극저온 폭탄 ──────────────────────────────────────────────────────
  {
    id: 'cryo_bomb',
    order: 7,
    hotkey: '7',
    hotkeyCode: 'Digit7',
    glyph: '🧊',
    nameKo: '극저온 폭탄',
    nameEn: 'Cryo Bomb',
    taglineKo: '유료. 얼리고 부순다. 일반 폭탄과 연쇄.',
    descKo:
      '터지는 순간 주변의 액체와 기체를 얼려 버리고, 이미 굳어 있던 것은 깨뜨린다. 일반 폭탄과 서로 유폭한다. 원래는 구내식당 냉동고 성에 제거용으로 개발되었다.',
    unlockLicenseLevel: 4,
    unlockTier: 2,
    inputMode: 'place',
    costKind: 'per_use',
    usageCostCredits: 11,
    fluid: { damageMult: 0, yieldMult: 0, flashFreezes: true },
    baseStats: {
      power: 85,
      aoeRadius: 3,
      fuseSec: 2.5,
      cooldownSec: 0.35,
      maxArmed: 2,
      freezeDurationSec: 25,
      chainBonusPct: 0.15,
      edgeFalloff: 0.5,
      costMult: 1,
    },
    mechanicsKo: [
      '폭발 시 먼저 반경 안의 유체를 급속 동결하고, 기존에 고체였던 복셀에만 피해를 준다.',
      '동결 필수 재질(암흑 물질, 사건의 지평선)은 급속 동결되지 않으며 전역 냉각이 필요하다.',
      '산업용 폭탄과 서로 연쇄 기폭하며 산업용 폭탄 개조에서 위력·반경·동결·연쇄·할인 연동 보너스를 받는다.',
      '급속 동결이 풀릴 때 전역 온도가 어는점보다 높으면 다시 유체로 돌아간다.',
    ],
    upgrades: [
      {
        id: 'cryobomb_power',
        stat: 'power',
        nameKo: '취성 파쇄 탄두',
        descKo: '고체 피해 ×1.35.',
        maxLevel: 40,
        mode: 'mul',
        perLevel: 1.35,
      },
      {
        id: 'cryobomb_radius',
        stat: 'aoeRadius',
        nameKo: '광역 냉매 분사',
        descKo: '폭발·동결 반지름 +0.4칸.',
        maxLevel: 10,
        mode: 'add',
        perLevel: 0.4,
      },
      {
        id: 'cryobomb_duration',
        stat: 'freezeDurationSec',
        nameKo: '서냉 방지 코팅',
        descKo: '급속 동결 지속 +8초.',
        maxLevel: 10,
        mode: 'add',
        perLevel: 8,
      },
    ],
    accentHex: '#9fd8ff',
  },

  // ── 8. 궤도 채굴 레이저 ─────────────────────────────────────────────────
  {
    id: 'orbital_laser',
    order: 8,
    hotkey: '8',
    hotkeyCode: 'Digit8',
    glyph: '🔦',
    nameKo: '궤도 채굴 레이저',
    nameEn: 'Orbital Mining Laser',
    taglineKo: '누르는 동안 유료. 지속 절삭.',
    descKo:
      '궤도 위성에서 내리꽂는 지속 플라스마 빔. 누르고 있는 동안 조준선을 따라 깎아 내며 미터기가 돌아간다. 요금은 초 단위로 청구되고 청구서는 광속으로 도착한다.',
    unlockLicenseLevel: 5,
    unlockTier: 3,
    inputMode: 'hold',
    costKind: 'per_tick',
    usageCostCredits: 0,
    fluid: { damageMult: 0.5, yieldMult: 0 },
    baseStats: { power: 80, armorPiercePct: 0.0025, ticksPerSec: 10, pierceDepth: 4, beamRadius: 1, costPerTick: 0.25, costMult: 1 },
    mechanicsKo: [
      '누르고 있는 동안 초당 여러 차례 광선을 조사하며 매 판정마다 요금이 차감된다.',
      '조준한 표면부터 관통 깊이만큼 광선 반경 안의 복셀에 기본 위력과 장갑 관통 피해를 준다.',
      '얼지 않은 유체에는 50% 피해(보상 0)를 주며, 폭탄에 닿으면 즉시 기폭시킨다.',
      '잔액이 부족해지면 빔이 자동으로 꺼진다. 재사용 대기 없음.',
    ],
    upgrades: [
      {
        id: 'laser_power',
        stat: 'power',
        nameKo: '증폭 결정 교체',
        descKo: '판정당 피해 ×1.32.',
        maxLevel: 40,
        mode: 'mul',
        perLevel: 1.32,
      },
      {
        id: 'laser_pierce',
        stat: 'pierceDepth',
        nameKo: '초점 심도 연장',
        descKo: '관통 깊이 +1칸.',
        maxLevel: 12,
        mode: 'add',
        perLevel: 1,
      },
      {
        id: 'laser_width',
        stat: 'beamRadius',
        nameKo: '빔 확산기',
        descKo: '광선 반지름 +0.5칸.',
        maxLevel: 7,
        mode: 'add',
        perLevel: 0.5,
      },
      {
        id: 'laser_efficiency',
        stat: 'costMult',
        nameKo: '심야 전기 요금제',
        descKo: '판정당 요금 ×0.88.',
        maxLevel: 12,
        mode: 'mul',
        perLevel: 0.88,
      },
    ],
    accentHex: '#ff6fa3',
  },

  // ── 9. 중력 파쇄기 ──────────────────────────────────────────────────────
  {
    id: 'singularity_crusher',
    order: 9,
    hotkey: '9',
    hotkeyCode: 'Digit9',
    glyph: '🕳️',
    nameKo: '중력 파쇄기',
    nameEn: 'Singularity Crusher',
    taglineKo: '유료. 방어 관통 내파.',
    descKo:
      '조준 지점에 0.3초짜리 인공 특이점을 열어 주변을 안쪽으로 구겨 넣는다. 단단한 것일수록 더 아프게 부서진다. 중력은 액체와 고체를 가리지 않는다. 사용 후 반경 내 시계는 전부 다시 맞춰야 한다.',
    unlockLicenseLevel: 8,
    unlockTier: 4,
    inputMode: 'click',
    costKind: 'per_use',
    usageCostCredits: 22,
    fluid: { damageMult: 1, yieldMult: 0.5 },
    baseStats: { power: 5000, aoeRadius: 3.5, cooldownSec: 9, armorPiercePct: 0.2, costMult: 1 },
    mechanicsKo: [
      '조준 지점 안쪽을 중심으로 구형 내파를 일으켜 범위 내 모든 복셀에 균일한 피해를 준다.',
      '기본 위력에 더해 복셀 최대 체력에 비례하는 장갑 관통 피해를 입힌다 (거리 감쇠 없음).',
      '얼지 않은 액체·플라스마에도 100% 피해가 들어가며 보상은 50% 회수된다 (미동결 기체는 동결 후 적용).',
      '동결 필수 재질은 얼었을 때만 영향을 받는다.',
    ],
    upgrades: [
      {
        id: 'crusher_power',
        stat: 'power',
        nameKo: '특이점 질량 증설',
        descKo: '기본 피해 ×1.35.',
        maxLevel: 34,
        mode: 'mul',
        perLevel: 1.35,
      },
      {
        id: 'crusher_radius',
        stat: 'aoeRadius',
        nameKo: '조석력 확장',
        descKo: '내파 반지름 +0.4칸.',
        maxLevel: 10,
        mode: 'add',
        perLevel: 0.4,
      },
      {
        id: 'crusher_cooldown',
        stat: 'cooldownSec',
        nameKo: '특이점 재충전 가속',
        descKo: '재사용 대기 ×0.9.',
        maxLevel: 12,
        mode: 'mul',
        perLevel: 0.9,
      },
      {
        id: 'crusher_pierce',
        stat: 'armorPiercePct',
        nameKo: '로슈 한계 조율',
        descKo: '최대 체력 비례 피해 +4%p.',
        maxLevel: 12,
        mode: 'add',
        perLevel: 0.04,
      },
    ],
    accentHex: '#9d8cff',
  },

  // ── 10. 다이슨 냉각 사이펀 ──────────────────────────────────────────────
  {
    id: 'dyson_cooler',
    order: 10,
    hotkey: '0',
    hotkeyCode: 'Digit0',
    glyph: '🌡️',
    nameKo: '다이슨 냉각 사이펀',
    nameEn: 'Dyson Cooling Siphon',
    taglineKo: '설치 유료. 별 하나를 통째로 식힌다.',
    descKo:
      '별을 감싸 에너지를 뽑아 쓰려던 다이슨 구의 설계도를 거꾸로 읽어 만들었다. 뽑아낸 열은 초공간 배수로를 통해 "다른 부서 소관"으로 흘려보낸다. 항성 규모 열량을 초 단위로 빼낸다.',
    unlockLicenseLevel: 7,
    unlockTier: 4,
    inputMode: 'place',
    costKind: 'per_unit',
    usageCostCredits: 150,
    fluid: { damageMult: 0, yieldMult: 0 },
    baseStats: { coolingKps: 200, auraRadius: 5, auraTempFactor: 0.004, floorTempK: 1, maxUnits: 1, costMult: 1 },
    mechanicsKo: [
      '표면 상공에 설치해 천체 전역 온도를 빠른 속도로 냉각 하한까지 떨어뜨린다.',
      '강력한 국소 냉기 반경 덕분에 별 전체가 식기 전에도 주변 플라스마부터 바로 캘 수 있다.',
      '"호킹 동결 인가" 개조를 마치면 0.005 K까지 내려가 암흑 물질과 사건의 지평선도 얼린다.',
    ],
    upgrades: [
      {
        id: 'dyson_rate',
        stat: 'coolingKps',
        nameKo: '초공간 배수로 확장',
        descKo: '냉각 속도 ×1.3.',
        maxLevel: 14,
        mode: 'mul',
        perLevel: 1.3,
      },
      {
        id: 'dyson_capacity',
        stat: 'maxUnits',
        nameKo: '사이펀 추가 설치 인가',
        descKo: '동시 설치 수 +1.',
        maxLevel: 4,
        mode: 'add',
        perLevel: 1,
      },
      {
        id: 'dyson_hawking',
        stat: 'floorTempK',
        nameKo: '호킹 동결 인가',
        descKo: '도달 가능 최저 온도 1 K → 0.005 K. 암흑 물질과 사건의 지평선을 얼릴 수 있게 된다.',
        maxLevel: 1,
        mode: 'mul',
        perLevel: 0.005,
        unlockLicenseLevel: 11,
      },
    ],
    accentHex: '#6fd6c8',
  },

  // ── 11. 초공간 우회도로 건설기 ──────────────────────────────────────────
  {
    id: 'hyperspace_bypass',
    order: 11,
    hotkey: '-',
    hotkeyCode: 'Minus',
    glyph: '🛣️',
    nameKo: '초공간 우회도로 건설기',
    nameEn: 'Hyperspace Bypass Constructor',
    taglineKo: '유료. 현장을 한 줄로 관통한다.',
    descKo:
      '보곤 건설 함대의 주력 장비를 장기 임차했다. 시선 방향으로 격자 끝에서 끝까지 정사각 단면의 도로를 뚫으며 그 안에 있던 것은 없던 일이 된다. 급행 처리 수수료로 회수 보상의 일부가 공제된다.',
    unlockLicenseLevel: 9,
    unlockTier: 5,
    inputMode: 'click',
    costKind: 'per_use',
    usageCostCredits: 75,
    fluid: { damageMult: 1, yieldMult: 1 },
    baseStats: {
      power: 30000,
      corridorHalfWidth: 2,
      cooldownSec: 25,
      armorPiercePct: 0.35,
      yieldMult: 0.7,
      costMult: 1,
    },
    mechanicsKo: [
      '시선 방향을 따라 현장 끝에서 끝까지 정사각 단면의 초공간 도로를 한 번에 관통한다.',
      '통로 안의 고체·액체·플라스마 복셀에 기본 위력과 장갑 관통 피해를 주며 회수 배율이 적용된다 (미동결 기체는 통과).',
      '동결 필수 재질(암흑 물질, 사건의 지평선)은 동결 전에는 그대로 통과한다.',
      '통로 안의 폭탄은 즉시 기폭되고, 외계인은 도로 편입 처리되어 사라진다 (수용소 복귀 없음).',
    ],
    upgrades: [
      {
        id: 'bypass_power',
        stat: 'power',
        nameKo: '차로 증설 예산',
        descKo: '기본 피해 ×1.35.',
        maxLevel: 28,
        mode: 'mul',
        perLevel: 1.35,
      },
      {
        id: 'bypass_width',
        stat: 'corridorHalfWidth',
        nameKo: '갓길 확보',
        descKo: '통로 반폭 +1칸 (최대 17×17 단면).',
        maxLevel: 6,
        mode: 'add',
        perLevel: 1,
      },
      {
        id: 'bypass_cooldown',
        stat: 'cooldownSec',
        nameKo: '인허가 패스트트랙',
        descKo: '재사용 대기 ×0.9.',
        maxLevel: 12,
        mode: 'mul',
        perLevel: 0.9,
      },
      {
        id: 'bypass_yield',
        stat: 'yieldMult',
        nameKo: '급행 수수료 감면',
        descKo: '회수 보상 배율 +6%p (최대 100%).',
        maxLevel: 5,
        mode: 'add',
        perLevel: 0.06,
      },
    ],
    accentHex: '#ffd76a',
  },
  {
    id: 'seismic_thumper', order: 12, hotkey: '=', hotkeyCode: 'Equal', glyph: '〰',
    nameKo: '지진파 타격기', nameEn: 'Seismic Thumper', taglineKo: '설치 유료. 주기적 암반 진동 + 외계인 기절. 무료 재배치.',
    descKo: '표면에 앵커를 박아 일정 주기로 지각을 두드린다. 충격파가 번질 때마다 주변 암반에 균열이 가고 근처 외계인들은 정신을 못 차린다. 소음 민원 서류는 진동으로 바닥에 떨어졌다.', unlockLicenseLevel: 4, unlockTier: 2,
    inputMode: 'place', costKind: 'per_unit', usageCostCredits: 42,
    fluid: { damageMult: 0.15, yieldMult: 0 }, accentHex: '#e5a066',
    baseStats: { power: 28, armorPiercePct: 0.075, aoeRadius: 2, pulseIntervalSec: 3, stunSec: 0.8, maxUnits: 1, costMult: 1 },
    mechanicsKo: [
      '표면에 고정 설치하면 주기마다 반경 내 복셀에 기본 위력과 최대 체력의 7.5% 피해를 준다.',
      '진동 범위 안의 토착 외계인을 일시 기절시켜 방해 행동을 멈춘다.',
      '설치된 타격기를 클릭하거나 배치 한도 도달 시 새 표면을 클릭하면 무료(0 Cr)로 재배치할 수 있다.',
      '계약 종료 시 회수되며 초기 설치비는 환급되지 않는다.',
    ],
    upgrades: [
      { id: 'seismic_power', stat: 'power', nameKo: '피스톤 압력 증대', descKo: '충격파 위력 ×1.45.',
        maxLevel: 26, mode: 'mul', perLevel: 1.45 },
      { id: 'seismic_aoe_radius', stat: 'aoeRadius', nameKo: '진동판 확장', descKo: '진동 반경 +0.3칸.',
        maxLevel: 10, mode: 'add', perLevel: 0.3 },
      { id: 'seismic_pulse_interval_sec', stat: 'pulseIntervalSec', nameKo: '회전축 윤활', descKo: '진동 주기 ×0.88.',
        maxLevel: 12, mode: 'mul', perLevel: 0.88 },
      { id: 'seismic_stun_sec', stat: 'stunSec', nameKo: '공명 주파수 동조', descKo: '외계인 기절 시간 +0.25초.',
        maxLevel: 8, mode: 'add', perLevel: 0.25 },
      { id: 'seismic_max_units', stat: 'maxUnits', nameKo: '타격반 증설 인가', descKo: '동시 설치 수 +1.',
        maxLevel: 6, mode: 'add', perLevel: 1 },
      { id: 'seismic_cost_mult', stat: 'costMult', nameKo: '앵커 재활용 규격', descKo: '설치비 ×0.88.',
        maxLevel: 10, mode: 'mul', perLevel: 0.88 },
    ],
  },
  {
    id: 'nanite_swarm', order: 13, hotkey: 'Z', hotkeyCode: 'KeyZ', glyph: '⬡',
    nameKo: '나노봇 군집', nameEn: 'Nanite Swarm', taglineKo: '설치 유료. 주변 분해 + 매각 선별 수당.',
    descKo: '외주 재활용 업체가 파견한 현미경 크기의 분해 군집. 알아서 주변 광물을 갉아먹고 그 자리에서 등급을 분류해 매각 크레딧에 선별 수당을 얹어 준다. 인원 파악은 포기했다.', unlockLicenseLevel: 8, unlockTier: 4,
    inputMode: 'place', costKind: 'per_unit', usageCostCredits: 60,
    fluid: { damageMult: 0.15, yieldMult: 0 }, accentHex: '#9fdb9b',
    baseStats: { power: 850, aoeRadius: 2.5, pulseIntervalSec: 2.8, creditSharePct: 0.1, maxUnits: 1, costMult: 1 },
    mechanicsKo: [
      '주기마다 반경 내 복셀에 분해 피해를 준다.',
      '외계인 노예 로봇의 동기 부여·관절 윤활·무한궤도·파견 수수료 개조에서 위력·주기·선별 수당·설치비 연동 보너스를 받는다.',
      '군집이 직접 부순 복셀의 매각 크레딧에 선별 수당 배율이 가산된다.',
      '계약 종료 시 회수되며 설치비는 환급되지 않는다.',
    ],
    upgrades: [
      { id: 'nanite_power', stat: 'power', nameKo: '절삭 분자 개량', descKo: '분해 위력 ×1.6.',
        maxLevel: 26, mode: 'mul', perLevel: 1.6 },
      { id: 'nanite_aoe_radius', stat: 'aoeRadius', nameKo: '군집 전개 확장', descKo: '작동 반경 +0.3칸.',
        maxLevel: 10, mode: 'add', perLevel: 0.3 },
      { id: 'nanite_pulse_interval_sec', stat: 'pulseIntervalSec', nameKo: '군집 신호 동기화', descKo: '작동 주기 ×0.9.',
        maxLevel: 12, mode: 'mul', perLevel: 0.9 },
      { id: 'nanite_credit_share_pct', stat: 'creditSharePct', nameKo: '고순도 잔재 선별', descKo: '매각 선별 수당 +4%p.',
        maxLevel: 10, mode: 'add', perLevel: 0.04 },
      { id: 'nanite_max_units', stat: 'maxUnits', nameKo: '여왕봇 추가 배치', descKo: '동시 설치 수 +1.',
        maxLevel: 6, mode: 'add', perLevel: 1 },
      { id: 'nanite_cost_mult', stat: 'costMult', nameKo: '군집 회수 망 정비', descKo: '설치비 ×0.88.',
        maxLevel: 10, mode: 'mul', perLevel: 0.88 },
    ],
  },
  {
    id: 'entropy_inverter', order: 14, hotkey: 'X', hotkeyCode: 'KeyX', glyph: '❄',
    nameKo: '엔트로피 역전기', nameEn: 'Entropy Inverter', taglineKo: '설치 유료. 마이크로켈빈대 극저온 냉각.',
    descKo: '현장의 열기를 다른 시공간의 다음 회계연도로 이월시키는 설비. 열을 떠안는 미래 부서의 사전 동의를 생략하는 극저온 특례 조항이 적용된다.', unlockLicenseLevel: 13, unlockTier: 7,
    inputMode: 'place', costKind: 'per_unit', usageCostCredits: 85,
    fluid: { damageMult: 0.15, yieldMult: 0 }, accentHex: '#96dbff',
    baseStats: { coolingKps: 460, auraRadius: 4, auraTempFactor: 0.5, floorTempK: 0.00001, maxUnits: 1, costMult: 1 },
    mechanicsKo: [
      '전역 온도를 마이크로켈빈 영역의 냉각 하한까지 낮춰 이종 재질의 동결 경계를 넘긴다.',
      '냉기 반경 안에서는 국소 냉각 배율이 적용되어 주변부터 먼저 언다.',
      '계약 종료 시 회수되며 설치비는 환급되지 않는다.',
    ],
    upgrades: [
      { id: 'entropy_cooling_kps', stat: 'coolingKps', nameKo: '열 역수송 증폭', descKo: '냉각 속도 ×1.3.',
        maxLevel: 14, mode: 'mul', perLevel: 1.3 },
      { id: 'entropy_aura_radius', stat: 'auraRadius', nameKo: '극저온 차폐 확장', descKo: '냉기 반경 +0.5칸.',
        maxLevel: 8, mode: 'add', perLevel: 0.5 },
      { id: 'entropy_aura_temp_factor', stat: 'auraTempFactor', nameKo: '다중 열차단막', descKo: '국소 온도 배율 ×0.85.',
        maxLevel: 5, mode: 'mul', perLevel: 0.85 },
      { id: 'entropy_floor_temp_k', stat: 'floorTempK', nameKo: '미세 온도 인가', descKo: '도달 최저 온도를 10 µK에서 1 µK로 낮춘다.',
        maxLevel: 1, mode: 'mul', perLevel: 1e-6 / 1e-5 },
      { id: 'entropy_max_units', stat: 'maxUnits', nameKo: '역전 회로 증설', descKo: '동시 설치 수 +1.',
        maxLevel: 4, mode: 'add', perLevel: 1 },
      { id: 'entropy_cost_mult', stat: 'costMult', nameKo: '단열재 재사용', descKo: '설치비 ×0.88.',
        maxLevel: 5, mode: 'mul', perLevel: 0.88 },
    ],
  },
  {
    id: 'dimensional_slicer', order: 15, hotkey: 'C', hotkeyCode: 'KeyC', glyph: '◫',
    nameKo: '차원 절단기', nameEn: 'Dimensional Slicer', taglineKo: '유료. 시선 평면으로 단면을 통째로 절단.',
    descKo: '공간 좌표 한 장을 설계 도면째로 오려 낸다. 절단면 위에 은하 여러 개가 겹쳐 있어도 절단 수수료는 한 건으로 정산된다.', unlockLicenseLevel: 15, unlockTier: 8,
    inputMode: 'click', costKind: 'per_use', usageCostCredits: 72,
    fluid: { damageMult: 0.15, yieldMult: 0 }, accentHex: '#d3adf2',
    baseStats: { power: 25000000, sliceThickness: 1, armorPiercePct: 0.012, cooldownSec: 9, yieldMult: 0.78 },
    mechanicsKo: [
      '조준점을 지나는 시선 수직 평면의 절단 두께 안 복셀에 기본 위력과 장갑 관통 피해를 준다.',
      '동결 필수 재질은 얼었을 때만 피해를 받으며, 파괴 보상에 회수 배율이 적용된다.',
      '사용 후 재사용 대기 시간이 지나면 다시 절단할 수 있다.',
    ],
    upgrades: [
      { id: 'dimensional_power', stat: 'power', nameKo: '절단선 장력 강화', descKo: '절단 위력 ×1.4.',
        maxLevel: 24, mode: 'mul', perLevel: 1.4 },
      { id: 'dimensional_slice_thickness', stat: 'sliceThickness', nameKo: '절단 단면 확장', descKo: '절단 두께 +1칸.',
        maxLevel: 6, mode: 'add', perLevel: 1 },
      { id: 'dimensional_armor_pierce_pct', stat: 'armorPiercePct', nameKo: '위상 좌표 정렬', descKo: '장갑 관통률 +0.4%p.',
        maxLevel: 12, mode: 'add', perLevel: 0.004 },
      { id: 'dimensional_cooldown_sec', stat: 'cooldownSec', nameKo: '재투영 회로 가속', descKo: '재사용 대기 ×0.92.',
        maxLevel: 12, mode: 'mul', perLevel: 0.92 },
      { id: 'dimensional_yield_mult', stat: 'yieldMult', nameKo: '절삭편 회수 장치', descKo: '회수 보상 배율 +4%p.',
        maxLevel: 5, mode: 'add', perLevel: 0.04 },
    ],
  },
  {
    id: 'reality_shredder', order: 16, hotkey: 'V', hotkeyCode: 'KeyV', glyph: '✦',
    nameKo: '현실 분쇄기', nameEn: 'Reality Shredder', taglineKo: '누르는 동안 유료. 구형 범위 연속 분쇄.',
    descKo: '시공간과 존재 증명 서류를 아주 얇게 여러 번 갈아 낸다. 방아쇠에서 손을 떼는 순간 계량기도 깔끔하게 멈추므로 과다 청구 시비는 받지 않는다.', unlockLicenseLevel: 19, unlockTier: 10,
    inputMode: 'hold', costKind: 'per_tick', usageCostCredits: 0,
    fluid: { damageMult: 0.15, yieldMult: 0 }, accentHex: '#f0ab97',
    baseStats: { power: 40000000, aoeRadius: 2.4, ticksPerSec: 4, armorPiercePct: 0.008, costPerTick: 3, yieldMult: 0.72 },
    mechanicsKo: [
      '누르고 있는 동안 초당 여러 차례 구형 범위의 복셀에 기본 위력과 장갑 관통 피해를 준다.',
      '매 판정 직전 요금을 확인하며, 잔액이 부족하면 자동으로 멈춘다.',
      '동결 필수 재질은 얼었을 때만 피해를 받으며, 파괴 보상에 회수 배율이 적용된다.',
    ],
    upgrades: [
      { id: 'reality_power', stat: 'power', nameKo: '현실 압착 출력', descKo: '분쇄 위력 ×1.42.',
        maxLevel: 24, mode: 'mul', perLevel: 1.42 },
      { id: 'reality_aoe_radius', stat: 'aoeRadius', nameKo: '분쇄구 확장', descKo: '분쇄 반경 +0.25칸.',
        maxLevel: 10, mode: 'add', perLevel: 0.25 },
      { id: 'reality_ticks_per_sec', stat: 'ticksPerSec', nameKo: '분쇄 펄스 가속', descKo: '초당 판정 +0.5회.',
        maxLevel: 10, mode: 'add', perLevel: 0.5 },
      { id: 'reality_armor_pierce_pct', stat: 'armorPiercePct', nameKo: '위상 장갑 관통', descKo: '장갑 관통률 +0.3%p.',
        maxLevel: 12, mode: 'add', perLevel: 0.003 },
      { id: 'reality_cost_per_tick', stat: 'costPerTick', nameKo: '분쇄 전력 회생', descKo: '판정당 요금 ×0.88.',
        maxLevel: 10, mode: 'mul', perLevel: 0.88 },
      { id: 'reality_yield_mult', stat: 'yieldMult', nameKo: '잔여 현실 수집기', descKo: '회수 보상 배율 +5%p.',
        maxLevel: 5, mode: 'add', perLevel: 0.05 },
    ],
  },
] as const;

export const TOOL_BY_ID: Readonly<Record<ToolId, ToolDef>> = Object.fromEntries(
  TOOLS.map((t) => [t.id, t]),
) as Record<ToolId, ToolDef>;

export function getTool(id: ToolId): ToolDef {
  return TOOL_BY_ID[id];
}

export function getToolByHotkeyCode(code: string): ToolDef | undefined {
  return TOOLS.find((t) => t.hotkeyCode === code);
}

export function getUnlockedTools(licenseLevel: number): ToolDef[] {
  return TOOLS.filter((t) => t.unlockLicenseLevel <= licenseLevel);
}

/** 납치 광선의 두 가지 모드 */
export type AbductionMode = 'abduct' | 'deploy';

/** 폭발 연쇄 보너스가 누적되는 최대 단계 */
export const MAX_CHAIN_DEPTH = 4;
/** 연쇄 기폭 지연(초) */
export const CHAIN_DETONATION_DELAY_SEC = 0.12;
