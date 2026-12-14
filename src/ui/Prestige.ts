import type { Game } from '../core/Game.ts';
import { calculateSpinOffShares, getPrestigePerkCost, PRESTIGE_PERKS, PRESTIGE_MIN_LICENSE_LEVEL, SPIN_OFF_NOTICE } from '../data/index.ts';
import { button, chip, el, metric, sheet } from './dom.ts';
import type { UiState } from './UiStore.ts';

export function prestige(game: Game, s: UiState) {
  const root = sheet('법인 분사', SPIN_OFF_NOTICE.senderKo, 'prestige-sheet');
  const shares = calculateSpinOffShares(s.runStats, s.license.level, s.policies.length);
  root.append(metric('분사 이력', s.prestige + '회'), metric('보유 주식', s.prestigeShares + '주'),
    metric('분사 시 배정 예정', shares + '주'),
    el('p', 'carryover', '승계 · 주식, 분사 특전, 도감 기록, 공로 훈장, 누적 실적'),
    el('p', 'reregister', '재등록 · 면허, 잔액, 자원, 장비 개조, 생물 보관함, 사내 규정, 조사 수당'));
  const perks = el('div', 'catalog');
  for (const p of PRESTIGE_PERKS) {
    const level = s.prestigePerks[p.id] ?? 0, cost = getPrestigePerkCost(p.id, level);
    const card = el('article', 'entry');
    const buy = button(cost === null ? '전량 인수' : '인수 · ' + cost + '주', () => game.buyPrestigePerk(p.id), 'minor');
    buy.disabled = cost === null || s.prestigeShares < cost;
    card.append(el('h3', '', p.glyph + ' ' + p.nameKo), chip(level + ' / ' + p.maxLevel), el('p', '', p.descKo), buy);
    perks.append(card);
  }
  const actions = el('footer', 'actions');
  function review() {
    perks.hidden = true;
    const file = el('section', 'inventory-card');
    file.append(el('h3', '', SPIN_OFF_NOTICE.titleKo),
      ...SPIN_OFF_NOTICE.bodyKo.map(line => el('p', '', line.replace('{n}', String(s.prestige + 2)))),
      button(SPIN_OFF_NOTICE.confirmLabelKo, () => game.spinOff(), 'danger', 'spinoff-confirm'),
      button(SPIN_OFF_NOTICE.cancelLabelKo, initial, 'minor'));
    actions.replaceChildren(file);
  }
  function initial() {
    perks.hidden = false;
    const eligible = s.license.level >= PRESTIGE_MIN_LICENSE_LEVEL;
    const start = button(eligible ? '분사 결의서 검토' : '면허 10급부터 분사 가능', review, 'primary', 'spinoff-review');
    start.disabled = !eligible;
    actions.replaceChildren(start, button('서류 닫기', () => game.openModal(null), 'minor'));
  }
  initial();
  root.append(perks, actions);
  return root;
}
