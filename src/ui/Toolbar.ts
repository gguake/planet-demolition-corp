import { developCost, isCosmicTool } from '../data/cosmicTools.ts';
import { bayKey } from '../core/GameState.ts';
import { setTooltip } from './Tooltip.ts';
import { relocatable } from '../tools/ToolSystem.ts';
import {
  UI_TEXT,
  TOOLS,
  getAlienTrait,
  getToolStat,
} from '../data/index.ts';
import type { GlobalStatKey, ToolId, ToolStatKey } from '../data/index.ts';
import type { Game } from '../core/Game.ts';
import type { UiState } from './UiStore.ts';
import { el, hook, button, put, priceLabel, stateButton } from './dom.ts';
import { icon } from './icons.ts';

export const statNames: Record<string, string> = {
  pulseIntervalSec: '작동 주기(초)',
  stunSec: '기절 시간(초)',
  creditSharePct: '선별 수당률',
  sliceThickness: '절단 두께',
  power: '위력',
  swingsPerSec: '초당 타격',
  carryVoxels: '관통 칸',
  cooldownSec: '재사용(초)',
  aoeRadius: '반경',
  depth: '굴착 깊이',
  fuseSec: '신관(초)',
  maxArmed: '설치 한도',
  chainBonusPct: '연쇄 가산율',
  edgeFalloff: '외곽 위력비',
  maxUnits: '배치 한도',
  swingIntervalSec: '타격 간격(초)',
  moveSpeed: '이동 속도',
  powerMult: '위력 배율',
  costMult: '요금 배율',
  coolingKps: '냉각(K/s)',
  auraRadius: '냉기 반경',
  auraTempFactor: '냉기 온도비',
  floorTempK: '냉각 하한',
  beamRadius: '광선 반경',
  efficiencyMult: '작업 효율',
  freezeDurationSec: '급속 동결(초)',
  ticksPerSec: '초당 판정',
  pierceDepth: '관통 깊이',
  costPerTick: '판정 요금',
  armorPiercePct: '장갑 관통률',
  corridorHalfWidth: '통로 반폭',
  yieldMult: '회수 배율',
  resourceYieldMult: '자원 회수율',
  voxelCreditMult: '잔해 단가',
  spinupMaxPct: '천공 가속 한도',
  detonations: '연쇄 폭발',
  chargeSec: '충전 시간',
  perfectBonusPct: '정박자 보너스',
  carryShell: '관성 전달 거리',
  droneCount: '드론 정원',
  shaftRadius: '갱 반경',
  advance: '전진 거리',
  pressureMaxPct: '유정 압력 한도',
  brittlePct: '취성 추가 피해',
  tetherPower: '동의율 상승',
  tetherRange: '견인 사거리',
  deployCapAdd: '방출 정원 추가',
  autoTethers: '보조 광선',
  aftershockPct: '잔류 폭압',
  unfrozenBonus: '미동결 피해 가산',
  bayCapacity: '보관 칸',
  contractRewardMult: '계약 보상률',
  consumableCostMult: '소모품 요금률',
} satisfies Record<ToolStatKey | GlobalStatKey, string>;
const short: Record<ToolId, string> = {
  pickaxe: '곡괭이', drill: '드릴', bomb: '폭탄', slave_robot: '로봇',
  cryo_tower: '냉각탑', abduction_beam: '납치 광선', cryo_bomb: '냉동탄', orbital_laser: '궤도 레이저',
  singularity_crusher: '압쇄기', dyson_cooler: '다이슨', hyperspace_bypass: '우회도로',
  seismic_thumper: '지진추', nanite_swarm: '나노 군집', heat_death_executor: '열죽음 집행기',
  stellar_excavator: '필지 굴착기', nova_lance: '초신성 착정기', crunch_hammer: '대수축 해머',
  von_neumann_union: '자가증식 조합', quasar_rig: '제트 시추선', vacuum_collapse_post: '진공 관리소', cosmic_menagerie: '검역 방주',
};
export function makeToolbar(game: Game) {
  const root = el('div', 'toolbar'),
    rack = el('div', 'rack glass');
  const mode = hook(el('div', 'beam-mode glass'), 'beam-mode'),
    stackName = el('span');
  const abduct = button('납치 모드', () => game.setAbductionMode('abduct')),
    deploy = button('투하 모드', () => game.setAbductionMode('deploy'));
  const previous = button('◀', () => cycle(-1)),
    next = button('▶', () => cycle(1));
  previous.setAttribute('aria-label', '이전 보관 종 (Shift+Q)');
  next.setAttribute('aria-label', '다음 보관 종 (Q)');
  const dot = el('i', 'species-dot');
  mode.append(abduct, deploy, previous, dot, stackName, next);
  function cycle(step: number) {
    const keys = Object.values(game.state.bay)
      .filter((b) => b.count > 0)
      .map((b) => bayKey(b));
    if (!keys.length) return;
    const i = Math.max(0, keys.indexOf(snapshot.bay.selectedKey ?? ''));
    game.selectBayStack(keys[(i + step + keys.length) % keys.length]);
  }
  root.append(rack, mode);
  let snapshot: UiState;
  const refs = TOOLS.map((t) => {
    const b = button('', () => {
      if (!game.selectTool(t.id) && t.era === 'cosmic') game.openModal('shop');
    }, 'tool', 'tool-btn');
    b.dataset.tool = t.id;
    const price = el('small', 'tool-cost'),
      count = el('span', 'tool-count'),
      lock = el('span', 'tool-lock'),
      wipe = el('i', 'wipe');
    lock.append(icon('lock'));
    b.style.setProperty('--accent', t.accentHex);
    b.append(wipe, el('kbd', '', t.hotkey), icon(t.id), el('b', '', short[t.id]), price, count, lock);
    b.setAttribute('aria-label', t.nameKo + ' (' + t.hotkey + ')');
    setTooltip(lock, '철거 면허 ' + t.unlockLicenseLevel + '급 취득 시 취급 허가가 발급됩니다.', t.nameKo + ' (면허 미달)');
    rack.append(b);
    return { b, price, count, lock, wipe };
  });
  return {
    root, cycle,
    update(s: UiState) {
      snapshot = s;
      root.hidden = !s.site;
      if (!s.site) return;
      for (const { b } of refs) b.hidden = true;
      s.tools.forEach(t => {
        const i = TOOLS.findIndex(d => d.id === t.id);
        const { b, price, count, lock, wipe } = refs[i];
        const tool = TOOLS[i];
        b.hidden = !t.unlocked && tool.era !== 'cosmic';
        const project = isCosmicTool(t.id) ? developCost(t.id,s.cosmicTools) : null;
        const locked = String(!t.unlocked);
        if (b.dataset.locked !== locked) {
          if (!t.unlocked) {
            const msg = project ? '면허 '+project.license+'급 · '+priceLabel(project.credits)+' Cr · 자재과에서 추가 개발을 신청하십시오.' :
              '철거 면허 ' + tool.unlockLicenseLevel + '급 취득 시 취급 허가가 발급됩니다.';
            setTooltip(b,msg,tool.nameKo);
            setTooltip(lock,msg,tool.nameKo);
          } else {
            setTooltip(b, tool.taglineKo + '\n' + tool.descKo, tool.nameKo + ' [' + tool.hotkey + ']');
          }
        }
        b.dataset.selected = String(t.selected);
        b.dataset.locked = locked;
        b.dataset.cooldown = t.cooldownRatio.toFixed(3);
        b.setAttribute('aria-disabled', String(!t.unlocked));
        stateButton(b, t.selected);
        b.dataset.affordable = String(t.affordable);
        b.dataset.disabled = String(t.disabled);
        count.hidden = !t.unlocked || t.limit === null;
        if (!count.hidden && t.limit !== null) {
          put(count, t.placed + '/' + t.limit);
          const full = t.placed >= t.limit, movable = relocatable(t.id);
          count.dataset.full = String(full);
          const body = tool.freeUnits ? '최초 1대 무상 지급 · 재배치 무료 · 가까운 설비에 집중 지시 (4초간 2배속, 재사용 6초)' : movable
            ? full ? '배치 한도 도달. 새 표면을 클릭하면 가장 오래된 설비를 무료(0 Cr)로 자동 재배치합니다.'
              : '배치된 설비를 클릭하면 무료(0 Cr)로 위치를 옮길 수 있습니다.'
            : full ? '최대 배치 한도에 도달했습니다. 자재과에서 증설 인가를 받으십시오.'
              : '추가 배치 가능: ' + (t.limit - t.placed) + '대';
          setTooltip(count, body, '현장 배치 현황 (' + t.placed + ' / ' + t.limit + ')' + (movable ? ' · 무료 이동' : ''));
        }
        lock.hidden = t.unlocked;
        wipe.style.transform = 'scaleY(' + t.cooldownRatio + ')';
        const perTick = TOOLS[i].costKind === 'per_tick';
        const rate = perTick ? t.cost * (getToolStat(t.id, 'ticksPerSec', s.upgradeLevels) ?? 1) : t.cost;
        price.dataset.moving = String(t.moving);
        put(price, t.selected && t.id === 'crunch_hammer' && game.tools.chargeRatio > 0 ? '충전 ' + Math.floor(100 * game.tools.chargeRatio) + '%' : !t.unlocked ? (project ? priceLabel(project.credits)+' Cr' : '면허 ' + tool.unlockLicenseLevel + '급') : t.moving ? UI_TEXT.relocateFreeLabel : rate > 0 ? (rate < 1 ? '<1' : priceLabel(rate)) + (perTick ? ' Cr/s' : ' Cr') : '무료');
        if (perTick && t.unlocked) setTooltip(price, '판정 1회당 ' + priceLabel(t.cost) + ' Cr × 초당 ' +
          getToolStat(t.id, 'ticksPerSec', s.upgradeLevels) + '회 = 초당 ' + priceLabel(rate) +
          ' Cr\n현장 물가 지수 및 시장 협상 할인이 반영된 금액입니다. 버튼을 떼면 즉시 과금이 멈춥니다.', tool.nameKo + ' 계량 요금');
        else if (perTick) setTooltip(price, '');
      });
      const ark = s.tools.some(t => t.id === 'cosmic_menagerie' && t.selected);
      mode.hidden = !ark && !s.tools.some(t => t.id === 'abduction_beam' && t.selected);
      put(abduct,ark ? '견인' : '납치 모드');
      put(deploy,ark ? '방출' : '투하 모드');
      mode.dataset.mode = s.abductionMode;
      stateButton(abduct, s.abductionMode === 'abduct');
      stateButton(deploy, s.abductionMode === 'deploy');
      const stack =
        s.bay.stacks.find((b) => bayKey(b) === s.bay.selectedKey) ?? s.bay.stacks[0];
      deploy.disabled = !stack;
      previous.disabled = next.disabled = s.bay.stacks.length < 2;
      dot.hidden = !stack;
      if (stack) dot.style.background = getAlienTrait(stack.primary).colorHex;
      put(stackName, stack ? stack.nameKo + ' ×' + stack.count : '보관함 비어 있음');
    },
  };
}
