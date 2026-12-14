import {
  ALL_UPGRADES,
  CATEGORY_INFO,
  GLOBAL_UPGRADE_BY_ID,
  MATERIAL_CATEGORIES,
  MATERIALS,
  RESOURCE_RESALE_MULT,
  UI_TEXT,
  getGlobalStat,
  getTool,
  formatTemp,
  getUpgradeCost,
  previewToolUpgrade,
} from '../data/index.ts';
import type { ToolId } from '../data/index.ts';
import { icon } from './icons.ts';
import type { Game } from '../core/Game.ts';
import type { UiState } from './UiStore.ts';
import { el, button, chip, hook, put, readout, priceLabel, stateButton } from './dom.ts';
import { statNames } from './Toolbar.ts';

const statValue = (key: string, value: number) => key === 'floorTempK' ? formatTemp(value) : Number(value.toPrecision(3));
export function makeShop(game: Game, s: UiState, selected: ToolId, browse: (id: ToolId) => void) {
  const root = hook(el('section', 'drawer-body'), 'shop');
  const tabs = el('nav', 'shop-tools');
  tabs.setAttribute('aria-label', '개조 장비 선택');
  for (const tool of s.tools.filter((t) => t.unlocked)) {
    const tab = button('', () => browse(tool.id));
    tab.title = getTool(tool.id).nameKo;
    tab.setAttribute('aria-label', tab.title);
    tab.append(icon(tool.id));
    stateButton(tab, selected === tool.id);
    tabs.append(tab);
  }
  root.append(tabs);
  const updates: Array<(s: UiState) => void> = [];
  for (const owner of [selected, 'global'] as const) {
    root.append(
      el('h3', 'section-title', owner === 'global' ? UI_TEXT.shopGlobal : getTool(owner).nameKo + ' 개조'),
    );
    for (const u of ALL_UPGRADES.filter((u) => u.owner === owner)) {
      const level = s.upgradeLevels[u.id] ?? 0,
        cost = getUpgradeCost(u.id, level);
      const row = hook(el('article', 'inventory-card'), 'upgrade');
      row.dataset.id = u.id;
      const head = el('div', 'spread');
      head.append(el('b', '', u.nameKo), chip(level + ' / ' + u.maxLevel));
      const pips = el('div', 'pips');
      for (let i = 0; i < u.maxLevel; i++) pips.append(el('i', i < level ? 'on' : ''));
      row.append(head, pips, el('p', 'muted', u.descKo));
      const preview =
        owner === 'global'
          ? GLOBAL_UPGRADE_BY_ID[u.id].effects.map((e) => ({
              key: e.stat, label: statNames[e.stat],
              current: getGlobalStat(e.stat, s.upgradeLevels),
              next: cost ? getGlobalStat(e.stat, { ...s.upgradeLevels, [u.id]: level + 1 }) : null,
            }))
          : getTool(owner)
              .upgrades.filter((v) => v.id === u.id)
              .map((v) => ({ key: v.stat, label: statNames[v.stat], ...previewToolUpgrade(owner, v, s.upgradeLevels) }));
      for (const v of preview)
        row.append(
          el(
            'small',
            'cyan',
            v.label + ' ' + statValue(v.key, v.current) + (v.next == null ? '' : ' → ' + statValue(v.key, v.next)),
          ),
        );
      if (cost) {
        const res = cost.resource,
          charges = el('div', 'chips');
        charges.append(chip(priceLabel(cost.credits) + ' Cr', '#f5b700'));
        if (res)
          charges.append(
            chip(CATEGORY_INFO[res.category].nameKo + ' ' + res.amount, CATEGORY_INFO[res.category].colorHex),
          );
        const buy = button(UI_TEXT.buy, () => game.buyUpgrade(u.id), 'minor', 'upgrade-buy');
        buy.dataset.id = u.id;
        const missing = button(
          '',
          () => {
            if (res)
              game.buyResource(res.category, Math.ceil(res.amount - game.state.resources[res.category]));
          },
          'minor',
        );
        charges.append(buy);
        row.append(charges, missing);
        updates.push((st) => {
          const short = res ? Math.max(0, Math.ceil(res.amount - st.resources[res.category])) : 0;
          const required = Math.max(
            u.unlockLicenseLevel,
            owner === 'global' ? 0 : getTool(owner).unlockLicenseLevel,
          );
          const locked = required > st.license.level;
          buy.disabled = locked || short > 0 || st.credits < cost.credits;
          put(buy, locked ? '면허 ' + required + '급' : UI_TEXT.buy);
          missing.hidden = !short || locked;
          if (short && res) {
            const price = game.exchangePrice(res.category) * short;
            put(missing, '부족 자원 즉시 구매 · ' + short + '개 / ' + priceLabel(price) + ' Cr');
            missing.disabled = price > st.credits;
          }
        });
      } else row.append(chip(UI_TEXT.maxLevel));
      root.append(row);
    }
  }
  return { root, update: (st: UiState) => updates.forEach((fn) => fn(st)) };
}
export function makeMarket(game: Game) {
  const root = hook(el('section', 'drawer-body'), 'market'),
    banner = el('p', 'market-status');
  const auto = button(UI_TEXT.autoSell, () => game.setAutoSell(!game.state.settings.autoSell), 'minor');
  root.append(
    banner,
    el(
      'p',
      'muted',
      '단가는 면허 등급에 따라 변동됩니다. 매입가는 판매가의 ' + RESOURCE_RESALE_MULT * 100 + '%입니다.',
    ),
    auto,
  );
  const rows = MATERIAL_CATEGORIES.map((c) => {
    const row = el('article', 'inventory-card'),
      head = el('div', 'spread'),
      balance = hook(el('b'), 'resource');
    balance.dataset.category = c;
    head.append(chip(CATEGORY_INFO[c].nameKo, CATEGORY_INFO[c].colorHex), balance);
    const buy = button('', () => game.buyResource(c, 1), 'minor', 'exchange-buy');
    buy.dataset.category = c;
    const sell = button('', () => game.sellResource(c, 1), 'minor'),
      actions = el('div', 'chips');
    actions.append(buy, sell);
    row.append(
      head,
      el(
        'small',
        'muted',
        MATERIALS.filter((m) => m.category === c)
          .map((m) => m.formula)
          .join(' · '),
      ),
      actions,
    );
    root.append(row);
    return { c, balance, buy, sell };
  });
  return {
    root,
    update(s: UiState) {
      put(
        banner,
        s.market.category
          ? CATEGORY_INFO[s.market.category].nameKo + ' 시세 ×1.5 · ' + Math.ceil(s.market.remainingSec) + '초'
          : '거래소 개장 · 기준 시세',
      );
      stateButton(auto, s.settings.autoSell);
      for (const r of rows) {
        const price = game.exchangePrice(r.c);
        readout(r.balance, s.resources[r.c], Math.floor(s.resources[r.c]).toLocaleString('ko-KR') + '개');
        put(r.buy, '1개 구매 · ' + priceLabel(price) + ' Cr');
        r.buy.disabled = s.credits < price;
        put(r.sell, '1개 매각 · ' + priceLabel(price * RESOURCE_RESALE_MULT) + ' Cr');
        r.sell.disabled = s.resources[r.c] < 1;
      }
    },
  };
}
