import type { ToolDef, ToolId, ToolStatKey } from './tools.ts';
import type { UpgradeCostCurve, ToolSynergyDef } from './upgrades.ts';
import type { MaterialCategory } from './materials.ts';

export const GATE_TOOLS = ["stellar_excavator", "nova_lance", "crunch_hammer", "von_neumann_union", "quasar_rig", "vacuum_collapse_post"] as const;
export const COSMIC_IDS = [...GATE_TOOLS, 'heat_death_executor', 'cosmic_menagerie'] as const;
export type GateToolId = typeof GATE_TOOLS[number];
export type CosmicToolId = typeof COSMIC_IDS[number];
export type CosmicDeviceKind = 'von_neumann_union' | 'quasar_rig' | 'vacuum_collapse_post' | 'heat_death_executor';
export type Branch = 'pickaxe' | 'drill' | 'bomb';
export type CosmicTag = Branch | 'cooling' | 'bio';
export const SPEC_NAMES = { pickaxe: '타격 규격', drill: '천공 규격', bomb: '발파 규격', cooling: '열역학 규격', bio: '검역 규격', side: '번외' };
export function isGateTool(id: string): id is GateToolId {
  return GATE_TOOLS.some(t => t === id);
}
export function isCosmicTool(id: string): id is CosmicToolId {
  return COSMIC_IDS.some(t => t === id);
}
export function isCosmicDevice(id: string): id is CosmicDeviceKind {
  return id === 'von_neumann_union' || id === 'quasar_rig' || id === 'vacuum_collapse_post' || id === 'heat_death_executor';
}
export const COSMIC_TOOLS: readonly ToolDef[] = [
  {
    id: 'stellar_excavator', era: 'cosmic', tags: ["pickaxe", "drill"], gateEligible: true, freeUnits: 0,
    order: 1, hotkey: '1', hotkeyCode: 'Digit1', glyph: '⚙', accentHex: '#fcb052',
    nameKo: "성계 필지 통합 굴착기", nameEn: "Stellar Parcel Excavator", shortKo: "필지 굴착기",
    taglineKo: "무료 · 누르는 동안 평면 절삭. 같은 구역을 파면 가속.",
    descKo: "노천광 버킷휠 굴착기의 도면을 광년 축척으로 그대로 확대 복사해 제작했다. 조준면에 평행한 원판 형태로 항성계 수백 개를 한 겹씩 대패질한다. 평면 일괄 절삭 특허를 정식으로 탑재했다.",
    mechanicsKo: ["버튼을 누르고 있으면 조준면에 평행한 원판 범위의 블록을 연속 절삭한다. 사용료 없음.", "같은 구역(반경 8칸 이내)을 계속 깎으면 천공 가속이 누적되어 타격 속도가 최대 +80%까지 빨라진다.", "특1종 중장비 특례로 얼지 않은 유체와 동결 필수 재질에도 감쇠된 피해와 보상이 적용된다."],
    unlockLicenseLevel: 11, unlockTier: 6, inputMode: 'hold', costKind: 'free', usageCostCredits: 0,
    fluid: { damageMult: .4, yieldMult: .45 },
    baseStats: { power: 2.5e15, armorPiercePct: .06, unfrozenBonus: 0, brittlePct: .2, aoeRadius: 5.5, sliceThickness: 3, swingsPerSec: 2, spinupMaxPct: .8 },
    upgrades: [
      { id: 'excavator_power', nameKo: "표준 절삭날 규격 확대", descKo: "절삭 위력 ×2.6.", stat: 'power', mode: 'mul', perLevel: 2.6, maxLevel: 40 },
      { id: 'excavator_reach', nameKo: "회전 원판 직경 증설", descKo: "절삭 반경 +0.28칸.", stat: 'aoeRadius', mode: 'add', perLevel: 0.28, maxLevel: 8 },
      { id: 'excavator_tempo', nameKo: "고속 유압 변속기", descKo: "타격 주기 ×0.96. 타격 규격 장비와 연동.", stat: 'swingsPerSec', mode: 'mul', perLevel: 1 / .96, maxLevel: 10 },
      { id: 'excavator_bore', nameKo: "경질 암반 초경 팁", descKo: "장갑 관통 +0.5%p. 천공 규격 장비와 연동.", stat: 'armorPiercePct', mode: 'add', perLevel: 0.005, maxLevel: 8 },
      { id: 'excavator_layer', nameKo: "복층 대패날 증설", descKo: "절삭 두께 +0.5칸.", stat: 'sliceThickness', mode: 'add', perLevel: 0.5, maxLevel: 6 },
      { id: 'excavator_flywheel', nameKo: "관성 플라이휠 증축", descKo: "천공 가속 최대치 +10%p.", stat: 'spinupMaxPct', mode: 'add', perLevel: 0.1, maxLevel: 5 },
    ],
  },
  {
    id: 'nova_lance', era: 'cosmic', tags: ["drill", "bomb"], gateEligible: true, freeUnits: 0,
    order: 2, hotkey: '2', hotkeyCode: 'Digit2', glyph: '✦', accentHex: '#a58aff',
    nameKo: "초신성 탄두 관통 착정기", nameEn: "Supernova Core Lance", shortKo: "초신성 착정기",
    taglineKo: "무료 · 장거리 관통 후 연쇄 초신성 발파.",
    descKo: "철 노심 붕괴 직전의 거성을 1회용 탄두로 압축해 시선 방향으로 쏘아 보낸다. 탄도가 지나간 자리에 남은 항성계들이 도미노처럼 잇따라 터진다. 소음 민원은 빛보다 느리게 도착하므로 접수 기한이 자동으로 만료된다.",
    mechanicsKo: ["시선 방향으로 장거리 관통 갱을 뚫고, 관통한 물질을 따라 최대 3개 지점에서 연쇄 폭발한다. 사용료 없음.", "서로 다른 구조 노드를 관통할 때마다 마지막 폭발의 위력이 +35%씩 증폭된다.", "폭발 0.4초 뒤 같은 범위에 잔류 폭압 피해가 한 차례 더 들어간다."],
    unlockLicenseLevel: 11, unlockTier: 6, inputMode: 'click', costKind: 'free', usageCostCredits: 0,
    fluid: { damageMult: .4, yieldMult: .45 },
    baseStats: { power: 2.5e15, armorPiercePct: .06, unfrozenBonus: 0, brittlePct: .2, aftershockPct: .2, cooldownSec: 2.2, beamRadius: 2, depth: 48, detonations: 3, yieldMult: .8 },
    upgrades: [
      { id: 'lance_power', nameKo: "철 노심 임계 질량 증대", descKo: "관통·폭발 위력 ×2.6.", stat: 'power', mode: 'mul', perLevel: 2.6, maxLevel: 40 },
      { id: 'lance_reach', nameKo: "가속 총열 연장", descKo: "관통 반경 +0.12칸, 사거리 +4칸.", stat: 'beamRadius', mode: 'add', perLevel: 0.12, maxLevel: 8 },
      { id: 'lance_bore', nameKo: "상대론적 관통자 코팅", descKo: "장갑 관통 +0.5%p. 천공 규격 장비와 연동.", stat: 'armorPiercePct', mode: 'add', perLevel: 0.005, maxLevel: 8 },
      { id: 'lance_aftershock', nameKo: "2차 중성미자 충격파", descKo: "잔류 폭압 +6%p. 발파 규격 장비와 연동.", stat: 'aftershockPct', mode: 'add', perLevel: 0.06, maxLevel: 10 },
      { id: 'lance_stages', nameKo: "다단 기폭 탄창 증설", descKo: "관통 경로 내 연쇄 폭발 지점 +1곳.", stat: 'detonations', mode: 'add', perLevel: 1, maxLevel: 4 },
      { id: 'lance_yield', nameKo: "초신성 잔해 집진망", descKo: "회수 보상 배율 +4%p (최대 100%).", stat: 'yieldMult', mode: 'add', perLevel: 0.04, maxLevel: 5 },
    ],
  },
  {
    id: 'crunch_hammer', era: 'cosmic', tags: ["pickaxe", "bomb"], gateEligible: true, freeUnits: 0,
    order: 3, hotkey: '3', hotkeyCode: 'Digit3', glyph: '♜', accentHex: '#ff707e',
    nameKo: "대수축 공간 압착 해머", nameEn: "Big Crunch Compactor", shortKo: "대수축 해머",
    taglineKo: "무료 · 충전 후 타격. 정박자 해방 시 강타·기절.",
    descKo: "우주 종말 시나리오 중 하나인 대수축을 반경 수 광년 구획에 국소 시연하는 압착 망치다. 비가역 시공간 파쇄 공정을 타격 장비로 재설계했다. 충전 완료 시점에 딱 맞춰 내려치면 신고대상 거대존재도 잠시 정신을 잃는다.",
    mechanicsKo: ["버튼을 누르고 있으면 공간이 안쪽으로 구겨지며 충전되고, 손을 떼거나 최대 충전에 도달하면 광역 강타한다. 사용료 없음.", "충전 완료 시점 ±0.18초 이내에 손을 떼면 정박자 강타가 발동해 피해 +40%, 거대존재 기절 +2초가 적용된다.", "부수고 남은 초과 피해는 바깥 2칸 껍질로 관성 전달되며, 0.4초 뒤 잔류 폭압이 뒤따른다."],
    unlockLicenseLevel: 11, unlockTier: 6, inputMode: 'hold', costKind: 'free', usageCostCredits: 0,
    fluid: { damageMult: .4, yieldMult: .45 },
    baseStats: { power: 2.5e15, armorPiercePct: .06, unfrozenBonus: 0, brittlePct: .2, aftershockPct: .2, chargeSec: 1.6, aoeRadius: 6, perfectBonusPct: .4, carryShell: 2 },
    upgrades: [
      { id: 'hammer_power', nameKo: "국소 중력 상수 인상", descKo: "압착 위력 ×2.6.", stat: 'power', mode: 'mul', perLevel: 2.6, maxLevel: 40 },
      { id: 'hammer_reach', nameKo: "수축 반경 확장 인가", descKo: "타격 반경 +0.3칸.", stat: 'aoeRadius', mode: 'add', perLevel: 0.3, maxLevel: 8 },
      { id: 'hammer_tempo', nameKo: "유압 복귀 스프링", descKo: "충전 시간 ×0.96. 타격 규격 장비와 연동.", stat: 'chargeSec', mode: 'mul', perLevel: 0.96, maxLevel: 10 },
      { id: 'hammer_aftershock', nameKo: "시공간 반동 여진", descKo: "잔류 폭압 +6%p. 발파 규격 장비와 연동.", stat: 'aftershockPct', mode: 'add', perLevel: 0.06, maxLevel: 10 },
      { id: 'hammer_rhythm', nameKo: "정밀 타격 메트로놈", descKo: "정박자 추가 피해 +8%p.", stat: 'perfectBonusPct', mode: 'add', perLevel: 0.08, maxLevel: 6 },
      { id: 'hammer_inertia', nameKo: "외곽 관성 전달 보강", descKo: "초과 피해 전달 껍질 +0.5칸.", stat: 'carryShell', mode: 'add', perLevel: 0.5, maxLevel: 4 },
    ],
  },
  {
    id: 'von_neumann_union', era: 'cosmic', tags: ["pickaxe", "drill"], gateEligible: true, freeUnits: 1,
    order: 4, hotkey: '4', hotkeyCode: 'Digit4', glyph: '⬡', accentHex: '#58e8ff',
    nameKo: "제17차 자가증식 채굴 조합", nameEn: "Self-Replicating Local 17", shortKo: "자가증식 조합",
    taglineKo: "첫 1대 무료 · 자가복제 드론 자동 채굴 + 집중 지시.",
    descKo: "자기 복제 탐사기 군단에 단체협약을 도입해 무분별한 회색 점액 사태를 막았다. 본부 1기가 드론 10기를 파견해 스스로 주변 항성계를 해체하며, 일정 물량을 철거할 때마다 임시 조합원을 합법적으로 증원한다. 복제 상한은 노사 합의서 제17조에 못 박혀 있다.",
    mechanicsKo: ["첫 1대는 설치와 재배치가 영구 무료이며 파괴되지 않는다. 2대째부터 추가 설치비가 든다.", "본부에서 파견된 드론이 0.5초마다 가까운 표면을 자동 채굴하며, 구역이 비면 다음 노드로 알아서 이동한다.", "블록 400칸을 부술 때마다 임시 드론 1기가 증원된다 (현장당 최대 +10기). 배치 한도에서 클릭하면 지정 구역에 4초간 2배속 집중 지시를 내린다."],
    unlockLicenseLevel: 11, unlockTier: 6, inputMode: 'place', costKind: 'per_unit', usageCostCredits: 900,
    fluid: { damageMult: .4, yieldMult: .45 },
    baseStats: { power: 2.5e15, armorPiercePct: .06, unfrozenBonus: 0, brittlePct: .2, droneCount: 10, pulseIntervalSec: .5, aoeRadius: 1.75, maxUnits: 1 },
    upgrades: [
      { id: 'union_power', nameKo: "표준 조합 곡괭이 지급", descKo: "드론 위력 ×2.6.", stat: 'power', mode: 'mul', perLevel: 2.6, maxLevel: 40 },
      { id: 'union_reach', nameKo: "작업 반경 확장 협약", descKo: "드론 절삭 반경 +0.15칸.", stat: 'aoeRadius', mode: 'add', perLevel: 0.15, maxLevel: 8 },
      { id: 'union_tempo', nameKo: "교대 근무표 최적화", descKo: "작동 주기 ×0.96. 타격 규격 장비와 연동.", stat: 'pulseIntervalSec', mode: 'mul', perLevel: 0.96, maxLevel: 10 },
      { id: 'union_bore', nameKo: "조합원용 초경 비트", descKo: "장갑 관통 +0.5%p. 천공 규격 장비와 연동.", stat: 'armorPiercePct', mode: 'add', perLevel: 0.005, maxLevel: 8 },
      { id: 'union_quota', nameKo: "정규직 드론 정원 증원", descKo: "기본 파견 드론 +1기.", stat: 'droneCount', mode: 'add', perLevel: 1, maxLevel: 6 },
      { id: 'union_branch', nameKo: "지역 지부 추가 개설", descKo: "동시 설치 본부 +1기.", stat: 'maxUnits', mode: 'add', perLevel: 1, maxLevel: 4 },
    ],
  },
  {
    id: 'quasar_rig', era: 'cosmic', tags: ["drill", "bomb"], gateEligible: true, freeUnits: 1,
    order: 5, hotkey: '5', hotkeyCode: 'Digit5', glyph: '◈', accentHex: '#d68cff',
    nameKo: "활동은하 제트 시추 플랫폼", nameEn: "AGN Jet Drilling Rig", shortKo: "제트 시추선",
    taglineKo: "첫 1대 무료 · 제트 수직 시추 + 4회마다 유정 발파.",
    descKo: "활동은하핵의 상대론적 제트를 고정식 수직 시추 비트로 개조한 플랫폼이다. 설치면 안쪽으로 깊은 갱도를 파내려가며 4번째 파동마다 갱 끝에서 누적 압력을 터뜨린다. 반대편 우주까지 뚫고 나오면 알아서 가장 두꺼운 필지로 자리를 옮긴다.",
    mechanicsKo: ["첫 1대는 설치와 재배치가 영구 무료이며 파괴되지 않는다. 2대째부터 추가 설치비가 든다.", "1.5초마다 수직갱을 파고들며, 4번째 파동마다 갱 끝에서 반경 6 광역 폭발을 일으킨다.", "같은 갱에서 파동이 누적될수록 유정 압력이 쌓여 폭발 피해가 최대 +100%까지 증가한다. 한도에서 클릭하면 누적 압력을 즉시 기폭하고 재배치한다."],
    unlockLicenseLevel: 11, unlockTier: 6, inputMode: 'place', costKind: 'per_unit', usageCostCredits: 900,
    fluid: { damageMult: .4, yieldMult: .45 },
    baseStats: { power: 2.5e15, armorPiercePct: .06, unfrozenBonus: 0, brittlePct: .2, aftershockPct: .2, pulseIntervalSec: 1.5, shaftRadius: 3.5, advance: 10, pressureMaxPct: 1, maxUnits: 1 },
    upgrades: [
      { id: 'rig_power', nameKo: "강착원반 가압 펌프", descKo: "시추·폭발 위력 ×2.6.", stat: 'power', mode: 'mul', perLevel: 2.6, maxLevel: 40 },
      { id: 'rig_reach', nameKo: "광폭 제트 노즐", descKo: "갱 반경 +0.25칸, 전진 거리 +1칸.", stat: 'shaftRadius', mode: 'add', perLevel: 0.25, maxLevel: 8 },
      { id: 'rig_bore', nameKo: "상대론적 절삭 빔", descKo: "장갑 관통 +0.5%p. 천공 규격 장비와 연동.", stat: 'armorPiercePct', mode: 'add', perLevel: 0.005, maxLevel: 8 },
      { id: 'rig_aftershock', nameKo: "갱내 2차 압력파", descKo: "잔류 폭압 +6%p. 발파 규격 장비와 연동.", stat: 'aftershockPct', mode: 'add', perLevel: 0.06, maxLevel: 10 },
      { id: 'rig_pressure', nameKo: "고압 유정 밸브 보강", descKo: "최대 유정 압력 보너스 +15%p.", stat: 'pressureMaxPct', mode: 'add', perLevel: 0.15, maxLevel: 6 },
      { id: 'rig_fleet', nameKo: "시추선 선단 증편", descKo: "동시 설치 플랫폼 +1기.", stat: 'maxUnits', mode: 'add', perLevel: 1, maxLevel: 4 },
    ],
  },
  {
    id: 'vacuum_collapse_post', era: 'cosmic', tags: ["pickaxe", "bomb"], gateEligible: true, freeUnits: 1,
    order: 6, hotkey: '6', hotkeyCode: 'Digit6', glyph: '◎', accentHex: '#a1ffe9',
    nameKo: "인가제 진공 붕괴 관리소", nameEn: "Licensed Vacuum Decay Post", shortKo: "진공 관리소",
    taglineKo: "첫 1대 무료 · 구면 상전이 파동 + 거대존재 기절.",
    descKo: "원래 우주 전체를 광속으로 집어삼켜야 할 거짓 진공 붕괴에 \"반경 9칸 이내 한정\"이라는 행정 허가증을 붙여 통제했다. 구면 파동이 퍼질 때마다 안쪽의 항성계들이 상전이로 무너지고 신고대상 거대존재가 잠시 경직된다. 허가증 외의 안전장치는 없다.",
    mechanicsKo: ["첫 1대는 설치와 재배치가 영구 무료이며 파괴되지 않는다. 2대째부터 추가 설치비가 든다.", "5초마다 반경 9 구면 파동이 퍼지며 범위 내 블록에 피해를 주고 거대존재를 0.8초 기절시킨다.", "두 관리소의 파동이 같은 블록에 1초 이내로 겹치면 두 번째 파동 피해가 +50% 증폭된다. 한도에서 클릭하면 4초간 2배속 집중 지시를 내린다."],
    unlockLicenseLevel: 11, unlockTier: 6, inputMode: 'place', costKind: 'per_unit', usageCostCredits: 900,
    fluid: { damageMult: .4, yieldMult: .45 },
    baseStats: { power: 2.5e15, armorPiercePct: .06, unfrozenBonus: 0, brittlePct: .2, aftershockPct: .2, pulseIntervalSec: 5, aoeRadius: 9, stunSec: .8, maxUnits: 1 },
    upgrades: [
      { id: 'post_power', nameKo: "진공 전위차 증폭기", descKo: "파동 위력 ×2.6.", stat: 'power', mode: 'mul', perLevel: 2.6, maxLevel: 40 },
      { id: 'post_reach', nameKo: "허가 반경 변경 고시", descKo: "파동 반경 +0.35칸.", stat: 'aoeRadius', mode: 'add', perLevel: 0.35, maxLevel: 8 },
      { id: 'post_tempo', nameKo: "상전이 주기 단축령", descKo: "파동 주기 ×0.96. 타격 규격 장비와 연동.", stat: 'pulseIntervalSec', mode: 'mul', perLevel: 0.96, maxLevel: 10 },
      { id: 'post_aftershock', nameKo: "잔여 상전이 여파", descKo: "잔류 폭압 +6%p. 발파 규격 장비와 연동.", stat: 'aftershockPct', mode: 'add', perLevel: 0.06, maxLevel: 10 },
      { id: 'post_detention', nameKo: "현장 행정 유치 연장", descKo: "거대존재 기절 시간 +0.2초.", stat: 'stunSec', mode: 'add', perLevel: 0.2, maxLevel: 5 },
      { id: 'post_jurisdiction', nameKo: "관할 파출소 증설", descKo: "동시 설치 관리소 +1기.", stat: 'maxUnits', mode: 'add', perLevel: 1, maxLevel: 4 },
    ],
  },
  {
    id: 'heat_death_executor', era: 'cosmic', tags: ["cooling"], gateEligible: false, freeUnits: 1,
    order: 7, hotkey: '7', hotkeyCode: 'Digit7', glyph: '❄', accentHex: '#70b5ff',
    nameKo: "열적 죽음 선집행 사무소", nameEn: "Heat Death Early Executor", shortKo: "열죽음 집행기",
    taglineKo: "첫 1대 무료 · 은하급 초저온 전역 냉각 + 취성 피해 증폭.",
    descKo: "10¹⁰⁰년 뒤에나 예정된 우주의 열적 죽음을 해당 필지에 한해 선집행한다. 현장 열량을 다음 회계연도로 이월하는 초저온 공법을 적용해 마이크로켈빈대까지 단숨에 식힌다. 동결된 재질은 피해·수입 감쇠가 완전히 사라지고 취성 지대 추가 피해까지 받는다.",
    mechanicsKo: ["11급 승급 이후 별도 도입한다 (형식승인 관문 장비로는 개발 불가). 첫 1대와 재배치는 무료다.", "현장 전역 온도를 급속 냉각해 유체와 동결 필수 재질의 피해·수입 배율을 100%로 끌어올린다.", "국소 오라 안의 동결 블록은 특1종 중장비로부터 추가 취성 피해를 받는다."],
    unlockLicenseLevel: 11, unlockTier: 6, inputMode: 'place', costKind: 'per_unit', usageCostCredits: 900,
    fluid: { damageMult: .4, yieldMult: .45 },
    baseStats: { coolingKps: 460, floorTempK: .008, auraRadius: 10, auraTempFactor: 1, brittlePct: .2, maxUnits: 1 },
    upgrades: [
      { id: 'heat_rate', nameKo: "열역학 미납분 강제 징수", descKo: "냉각 속도 ×1.35. 특1종 장비 미동결 피해 배율 +1%p 연동.", stat: 'coolingKps', mode: 'mul', perLevel: 1.35, maxLevel: 12 },
      { id: 'heat_floor', nameKo: "극저온 선집행 특례 확장", descKo: "도달 최저 온도 ×0.12 (8 mK → 960 µK → 115 µK → 14 µK).", stat: 'floorTempK', mode: 'mul', perLevel: 0.12, maxLevel: 3 },
      { id: 'heat_aura', nameKo: "열죽음 관할 구역 확장", descKo: "취성 오라 반경 +1칸.", stat: 'auraRadius', mode: 'add', perLevel: 1, maxLevel: 8 },
      { id: 'heat_brittle', nameKo: "극저온 취성 파단 촉진", descKo: "오라 안 동결 블록 추가 피해 +5%p.", stat: 'brittlePct', mode: 'add', perLevel: 0.05, maxLevel: 8 },
      { id: 'heat_bailiff', nameKo: "집행관 추가 파견", descKo: "동시 설치 사무소 +1기.", stat: 'maxUnits', mode: 'add', perLevel: 1, maxLevel: 3 },
    ],
  },
  {
    id: 'cosmic_menagerie', era: 'cosmic', tags: ["bio"], gateEligible: false, freeUnits: 0,
    order: 8, hotkey: '8', hotkeyCode: 'Digit8', glyph: '♧', accentHex: '#85f5a5',
    nameKo: "광역 생태 검역 방주", nameEn: "Interstellar Quarantine Ark", shortKo: "검역 방주",
    taglineKo: "무료 · 거대존재 임의동행 견인 및 광역종·거대존재 방출.",
    descKo: "구형 납치 광선의 검역 규격을 은하급으로 확장한 궤도 방주다. 항성 단위 거대존재에게 6각형 검역 통로를 조사해 임의동행 동의서를 징구하거나, 격리 수용소의 광역종·거대존재를 현장에 투입한다. 구형 생물 개조 내역이 100% 승계된다.",
    mechanicsKo: ["11급 승급 이후 별도 도입한다 (형식승인 관문 장비로는 개발 불가). 사용료 없음.", "견인 모드: 버튼을 누르고 있는 동안 거대존재의 임의동행 동의율을 높인다. 100%가 되면 격리 수용소로 인수한다.", "방출 모드: 광역종 또는 신고대상 거대존재를 현장에 투입한다 (재래종은 체급 미달로 방출 불가).", "납치 광선에서 투자한 \"생체 잠재력 무기한 재평가\"와 직무 교육 개조가 그대로 계승된다."],
    unlockLicenseLevel: 11, unlockTier: 6, inputMode: 'hold', costKind: 'free', usageCostCredits: 0,
    fluid: { damageMult: .4, yieldMult: .45 },
    baseStats: { tetherPower: 1, tetherRange: 14, deployCapAdd: 0, autoTethers: 0, efficiencyMult: 1 },
    upgrades: [
      { id: 'menagerie_tether', nameKo: "임의동행 설득 증폭기", descKo: "동의율 획득 속도 +15%p.", stat: 'tetherPower', mode: 'add', perLevel: 0.15, maxLevel: 12 },
      { id: 'menagerie_range', nameKo: "광역 검역 통로 연장", descKo: "견인 사거리 +1.5칸.", stat: 'tetherRange', mode: 'add', perLevel: 1.5, maxLevel: 8 },
      { id: 'menagerie_roster', nameKo: "파견 인력 정원 증설", descKo: "현장 동시 방출 상한 +1체.", stat: 'deployCapAdd', mode: 'add', perLevel: 1, maxLevel: 4 },
      { id: 'menagerie_drone', nameKo: "무인 검역 보조정", descKo: "가까운 거대존재를 35% 출력으로 자동 견인하는 보조 광선 +1기.", stat: 'autoTethers', mode: 'add', perLevel: 1, maxLevel: 3 },
    ],
  },
];

export const COSMIC_BY_ID = Object.fromEntries(COSMIC_TOOLS.map(t => [t.id,t])) as Record<CosmicToolId,ToolDef>;
export const PROJECT_PAYMENTS = [45e6, 180e6, 225e6, 450e6] as const;
export type Requirements = Partial<Record<MaterialCategory, number>>;
const BRANCH_COSTS: Record<Branch, Requirements> = {
  pickaxe: { metal: 4000, civilization: 900 },
  drill: { silicate: 12000, plasma: 12000 },
  bomb: { volatile: 24000, exotic: 500 },
};
export function gateBranches(id: GateToolId) {
  return COSMIC_BY_ID[id].tags as readonly Branch[];
}
export function gateResources(id: GateToolId, multiplier = 1): Requirements {
  const amounts: Requirements = {};
  for (const branch of gateBranches(id)) {
    for (const [key, n] of Object.entries(BRANCH_COSTS[branch])) amounts[key as MaterialCategory] = n * multiplier;
  }
  return amounts;
}
export function developCost(id: CosmicToolId, owned: readonly CosmicToolId[]) {
  if (owned.includes(id) || !owned.some(isGateTool)) return null;
  if (id === 'heat_death_executor') return { license: 11, credits: 20e9, resources: { plasma: 6000, exotic: 800 } as Requirements };
  if (id === 'cosmic_menagerie') return { license: 11, credits: 35e9, resources: { civilization: 1500, carbon: 6000 } as Requirements };
  const i = owned.filter(isGateTool).length - 1;
  return { license: [12,14,16,18,19][i], credits: [150e9,2.5e12,20e12,150e12,400e12][i],
    resources: gateResources(id, [1,2,4,8,12][i]) };
}
export const powerId = (id: GateToolId) => COSMIC_BY_ID[id].upgrades[0].id;
const shared = (a: GateToolId, b: GateToolId) => gateBranches(a).filter(t => gateBranches(b).includes(t)).length;
export function transferLevel(id: GateToolId, owned: readonly CosmicToolId[], levels: Readonly<Record<string, number>>) {
  return Math.max(0, ...owned.filter(isGateTool).map(t => (levels[powerId(t)] ?? 0) - (3 - shared(t,id))));
}
export const COSMIC_COSTS: Record<string, UpgradeCostCurve> = {};
for (const t of COSMIC_TOOLS) for (const u of t.upgrades) {
  const kind = u.id.split('_')[1];
  const [baseCredits, creditGrowth] = kind === 'power' ? [5e9,1.75] : kind === 'reach' ? [10e9,3.2]
    : kind === 'tempo' ? [8e9,2.8] : kind === 'bore' ? [12e9,3] : kind === 'aftershock' ? [9e9,2.8]
    : u.stat === 'maxUnits' ? [20e9,6] : [6e9,2.6];
  const category = kind === 'tempo' ? 'civilization' : kind === 'bore' ? 'plasma' : kind === 'aftershock' ? 'exotic' : 'metal';
  COSMIC_COSTS[u.id] = { baseCredits, creditGrowth, resource: { category, fromLevel: 2, base: 40, growth: 1.32 } };
}

export function buildTagSynergies(): ToolSynergyDef[] {
  const rows: ToolSynergyDef[] = [];
  for (const targetTool of GATE_TOOLS) {
    const link = (sourceTool: ToolId, sourceUpgradeId: string, stat: ToolStatKey,
      mode: ToolSynergyDef['mode'], perLevel: number, cap?: number) =>
      rows.push({ sourceTool, sourceUpgradeId, targetTool, stat, mode, perLevel, cap, labelKo: '공용 규격 부품 연동' });
    for (const source of GATE_TOOLS) {
      if (source === targetTool) continue;
      link(source, powerId(source), 'power', 'mul_pct', .05 * shared(source, targetTool));
      for (const tag of gateBranches(source)) {
        if (!gateBranches(targetTool).includes(tag)) continue;
        const suffix = tag === 'pickaxe' ? 'tempo' : tag === 'drill' ? 'bore' : 'aftershock';
        const id = COSMIC_BY_ID[source].upgrades.find(u => u.id.endsWith('_' + suffix))!.id;
        if (tag === 'pickaxe') {
          const stat = COSMIC_BY_ID[targetTool].upgrades.find(u => u.id.endsWith('_tempo'))!.stat;
          link(source, id, stat, 'mul_factor', stat === 'swingsPerSec' ? 1 / .994 : .994);
        } else if (tag === 'drill') link(source, id, 'armorPiercePct', 'add', .0008);
        else link(source, id, 'aftershockPct', 'add', .01);
      }
    }
    link('heat_death_executor', 'heat_rate', 'unfrozenBonus', 'add', .01);
    link('heat_death_executor', 'heat_brittle', 'brittlePct', 'add', .05);
    link('abduction_beam', 'beam_genome', 'power', 'mul_pct', .005, 60);
    const tempo = COSMIC_BY_ID[targetTool].upgrades.find(u => u.id.endsWith('_tempo'));
    if (tempo) rows.push({ sourceTool: targetTool, sourceUpgradeId: tempo.id, targetTool: 'cosmic_menagerie',
      stat: 'tetherPower', mode: 'mul_pct', perLevel: .005, labelKo: '공용 규격 부품 연동' });
  }
  return rows;
}
