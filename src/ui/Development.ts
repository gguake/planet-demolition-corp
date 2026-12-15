import { CATEGORY_INFO, getTool, MATERIAL_CATEGORIES } from '../data/index.ts';
import { COSMIC_IDS, developCost, gateBranches, gateResources, GATE_TOOLS, isGateTool,
  PROJECT_PAYMENTS, SPEC_NAMES, transferLevel } from '../data/cosmicTools.ts';
import type { Requirements } from '../data/cosmicTools.ts';
import { branchComplete, branchUpgrades } from '../core/progression.ts';
import type { Game } from '../core/Game.ts';
import type { UiState } from './UiStore.ts';
import { el, button, chip, priceLabel, stateButton } from './dom.ts';
import { setTooltip } from './Tooltip.ts';

const stages = ['1단계 · 타당성 조사 착수 (연구비 5%)', '2단계 · 제1계열 전수 검사 합격 (연구비 20%)',
  '3단계 · 제2계열 전수 검사 합격 (연구비 25%)', '4단계 · 특1종 형식승인 최종 결재 (연구비 50% + 규격 자원 납부)'];

export function development(game: Game, s: UiState, refresh: () => void, updates: ((st: UiState) => void)[]) {
  const root = el('details', 'inventory-card');
  const gate = s.license.level === 10;
  root.open = gate || (!!s.site?.eventHorizonRemaining && !s.cosmicTools.includes('heat_death_executor'));
  root.append(el('summary', 'section-title', gate ? '특1종 중장비 형식승인 사업' : '특1종 중장비 추가 개발'));
  const pay = (label: string, price: number, resources: Requirements, ready: boolean, action: () => boolean) => {
    const card = el('article', 'inventory-card');
    for (const c of MATERIAL_CATEGORIES) {
      const n = resources[c];
      if (!n) continue;
      const buy = button('', () => {
        const short = Math.ceil(n - game.state.resources[c]);
        if (short > 0 && game.buyResource(c, short)) refresh();
      }, 'minor');
      updates.push(st => {
        const short = Math.ceil(n - st.resources[c]);
        buy.textContent = CATEGORY_INFO[c].nameKo + ' ' + n + (short > 0 ? ' · 부족분 구매 ' + priceLabel(game.exchangePrice(c) * short) + ' Cr' : ' ✓');
        buy.disabled = short <= 0 || st.credits < short * game.exchangePrice(c);
      });
      card.append(buy);
    }
    const approve = button(label + ' · ' + priceLabel(price) + ' Cr', () => { if (action()) refresh(); }, 'primary');
    updates.push(st => { approve.disabled = !ready || st.credits < price ||
      MATERIAL_CATEGORIES.some(c => st.resources[c] < (resources[c] ?? 0)); });
    card.append(approve);
    root.append(card);
  };
  if (gate) {
    root.append(el('p', '', '은하권(6등급 이상) 수주 자격 취득을 위한 필수 기종 개발 절차'));
    const p = s.project;
    const targets = el('div', 'chips');
    for (const id of GATE_TOOLS) {
      const t = getTool(id), choice = button(t.nameKo, () => {
        if (p ? game.retargetCosmicProject(id) : game.startCosmicProject(id)) refresh();
      }, 'minor');
      setTooltip(choice, gateBranches(id).map(b => SPEC_NAMES[b]).join(' + ') + '\n' + t.descKo, t.nameKo);
      stateButton(choice, p?.target === id);
      targets.append(choice);
    }
    root.append(targets);
    if (!p) return root;
    const total = PROJECT_PAYMENTS.reduce<number>((a, b) => a + b, 0);
    root.append(el('p', '', getTool(p.target).descKo), chip('납부 연구비 ' + priceLabel(p.paidCredits) + ' / ' + priceLabel(total) + ' Cr'));
    const branches = gateBranches(p.target);
    for (const branch of branches) {
      const list = branchUpgrades(branch), done = list.filter(u => (s.upgradeLevels[u.id] ?? 0) >= u.maxLevel);
      root.append(chip(SPEC_NAMES[branch] + ' · 개조 완료 ' + done.length + '/' + list.length));
    }
    const ready = p.stage === 0 || (p.stage === 3 ? branches : [branches[p.stage - 1]])
      .every(b => branchComplete(b, s.upgradeLevels));
    pay(stages[p.stage], PROJECT_PAYMENTS[p.stage], p.stage === 3 ? gateResources(p.target) : {}, ready, () => game.advanceCosmicProject());
  } else for (const id of COSMIC_IDS) {
    const cost = developCost(id, s.cosmicTools);
    if (!cost) continue;
    const t = getTool(id);
    root.append(el('h4', '', t.nameKo), el('p', 'muted', t.descKo));
    if (isGateTool(id)) root.append(chip('기술 이전 · 위력 ' + transferLevel(id, s.cosmicTools, s.upgradeLevels) + '단계'));
    pay('면허 ' + cost.license + '급 · 개발', cost.credits, cost.resources, s.license.level >= cost.license, () => game.developCosmicTool(id));
  }
  return root;
}
