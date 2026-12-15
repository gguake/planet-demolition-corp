import { INHERITED_BIO_UPGRADES } from '../core/progression.ts';
import { development } from './Development.ts';
import { setTooltip } from './Tooltip.ts';
import {
  ALL_UPGRADES,
  CATEGORY_INFO,
  GLOBAL_UPGRADES,
  GLOBAL_UPGRADE_BY_ID,
  MATERIAL_CATEGORIES, RESOURCE_RESALE_MULT,
  MATERIALS,

  UI_TEXT,
  formatHp,
  formatScientific,
  formatTemp,
  getGlobalStat,
  getTool,
  getToolSynergiesFor,
  previewToolUpgrade,
} from '../data/index.ts';
import type { ToolId } from '../data/index.ts';
import { icon } from './icons.ts';
import { hqIcon, moleculeThumb, resourceIcon, upgradeIcon } from './media.ts';
import type { Game } from '../core/Game.ts';
import type { UiState } from './UiStore.ts';
import { meter, el, button, chip, hook, put, readout, priceLabel, stateButton } from './dom.ts';
import { statNames } from './Toolbar.ts';

export type ShopOwner = ToolId | 'global';

const statValue = (key: string, value: number) => {
  if (key === 'floorTempK') return formatTemp(value);
  if (key === 'power') return formatHp(value);
  return Math.abs(value) >= 1e5 ? formatHp(value) : String(Number(value.toPrecision(3)));
};
export function makeShop(
  game: Game,
  s: UiState,
  selected: ShopOwner,
  browse: (id: ShopOwner) => void,
  refresh: () => void,
) {
  const root = hook(el('section', 'drawer-body'), 'shop');
  const tabs = el('nav', 'shop-tools');
  tabs.setAttribute('aria-label', '개조 장비 및 본사 지원 선택');
  const cosmicEra = s.license.level >= 11;
  const hasArk = s.cosmicTools.includes('cosmic_menagerie');
  const owners: ToolId[] = cosmicEra
    ? [...s.cosmicTools, ...(hasArk ? [] : ['abduction_beam' as const])]
    : s.tools.filter((t) => t.unlocked).map((t) => t.id);
  if (selected !== 'global' && !owners.includes(selected)) selected = owners[0] ?? 'global';
  for (const id of owners) {
    const tool = getTool(id);
    const tab = button('', () => browse(tool.id));
    const def = getTool(tool.id);
    const isInheritedBioTab = cosmicEra && id === 'abduction_beam';
    const visibleUpgrades = isInheritedBioTab
      ? def.upgrades.filter((u) => INHERITED_BIO_UPGRADES.has(u.id))
      : id === 'cosmic_menagerie'
        ? [...def.upgrades, ...getTool('abduction_beam').upgrades.filter((u) => INHERITED_BIO_UPGRADES.has(u.id))]
        : def.upgrades;
    const bought = visibleUpgrades.reduce((n, u) => n + (s.upgradeLevels[u.id] ?? 0), 0);
    const total = visibleUpgrades.some((u) => !Number.isFinite(u.maxLevel))
      ? '∞'
      : visibleUpgrades.reduce((n, u) => n + u.maxLevel, 0);
    const label = isInheritedBioTab ? '생체 역량 개조' : def.nameKo;
    const tipBody = isInheritedBioTab
      ? '광역 생태 검역 방주 도입 전에도 생체 잠재력 무기한 재평가와 직무 적응 교육을 계속 진행할 수 있습니다.\n개조 진척도: ' + bought + ' / ' + total + '단계'
      : def.taglineKo + '\n개조 진척도: ' + bought + ' / ' + total + '단계';
    setTooltip(tab, tipBody, isInheritedBioTab ? label + ' (검역 방주 승계)' : label + ' [단축키 ' + def.hotkey + ']');
    tab.setAttribute('aria-label', label);
    tab.append(icon(isInheritedBioTab ? 'cosmic_menagerie' : tool.id));
    stateButton(tab, selected === tool.id);
    tabs.append(tab);
  }
  const hqTab = button('', () => browse('global'), 'shop-tab-hq');
  const hqBought = GLOBAL_UPGRADES.reduce((n, u) => n + (s.upgradeLevels[u.id] ?? 0), 0);
  const hqTotal = GLOBAL_UPGRADES.reduce((n, u) => n + u.maxLevel, 0);
  setTooltip(
    hqTab,
    '화물 자석·광석 순도·격리 수용소·시장 협상술 등 본사 전역 지원 설비를 개조합니다.\n개조 진척도: ' +
      hqBought +
      ' / ' +
      hqTotal +
      '단계',
    UI_TEXT.shopGlobal + ' (전역 개조)',
  );
  hqTab.setAttribute('aria-label', UI_TEXT.shopGlobal);
  hqTab.dataset.owner = 'global';
  hqTab.append(hqIcon('hq-tab-icon'));
  stateButton(hqTab, selected === 'global');
  tabs.append(hqTab);
  root.append(tabs);

  const updates: Array<(s: UiState) => void> = [];
  if (s.license.level === 9) {
    const teaser = el('section', 'inventory-card');
    teaser.append(
      el('b', '', '특1종 중장비 형식승인 사업 (면허 10급 개시)'),
      el('p', 'muted', '면허 10급 도달 시 특1종 형식승인 사업이 개시됩니다. 원하는 두 계열의 구형 장비 개조를 미리 완수해 두십시오.'),
    );
    root.prepend(teaser);
  } else if (s.license.level >= 10) root.prepend(development(game, s, refresh, updates));
  const owner = selected;
  const isInheritedBioOwner = cosmicEra && owner === 'abduction_beam';
  const heading = el('h3', 'section-title shop-heading');
  if (owner === 'global') {
    heading.append(hqIcon('hq-heading-icon'), UI_TEXT.shopGlobal + ' 개조');
  } else if (isInheritedBioOwner) {
    heading.append(icon('cosmic_menagerie'), '생체 역량 개조 (검역 방주 승계)');
  } else {
    heading.append(icon(owner), getTool(owner).nameKo + ' 개조');
  }
  root.append(heading);
  if (owner === 'cosmic_menagerie') {
    const legacy = getTool('abduction_beam').upgrades.filter(
      (u) => !INHERITED_BIO_UPGRADES.has(u.id) && (s.upgradeLevels[u.id] ?? 0) > 0,
    );
    for (const u of legacy) root.append(chip(u.nameKo + ' · ' + (s.upgradeLevels[u.id] ?? 0) + '단계 승계'));
  }

  if (owner !== 'global') {
    const incoming = getToolSynergiesFor(owner, s.upgradeLevels);
    if (incoming.length) {
      const bySource = new Map<ToolId, typeof incoming>();
      for (const syn of incoming) {
        const list = bySource.get(syn.def.sourceTool);
        if (list) list.push(syn);
        else bySource.set(syn.def.sourceTool, [syn]);
      }
      for (const list of bySource.values()) {
        const sourceName = list[0].sourceNameKo;
        const activeItems = list.filter((x) => x.active);
        const idleCount = list.length - activeItems.length;
        const box = el('div', 'synergy-box');
        const head = el('div', 'synergy-head');
        head.append(el('span', 'synergy-title', '🔗 ' + sourceName + ' · 공용 규격 부품 연동'), el('small', 'synergy-hint', '상세 ⓘ'));
        const pills = el('div', 'synergy-chips');
        if (activeItems.length) {
          for (const syn of activeItems) pills.append(el('span', 'synergy-pill', syn.shortTextKo));
          if (idleCount > 0) pills.append(el('span', 'synergy-pill synergy-pill-idle', '미적용 효과 ' + idleCount + '개'));
        } else {
          pills.append(el('span', 'synergy-pill synergy-pill-idle', '미적용 효과 ' + list.length + '개'));
        }
        box.append(head, pills);
        setTooltip(
          box,
          list.map((x) => '• ' + x.detailTextKo).join('\n'),
          sourceName + ' · 공용 규격 부품 연동 상세',
        );
        root.append(box);
      }
    }
  }

  const upgradeList = isInheritedBioOwner
    ? ALL_UPGRADES.filter((u) => u.owner === 'abduction_beam' && INHERITED_BIO_UPGRADES.has(u.id))
    : owner === 'cosmic_menagerie'
      ? [
          ...ALL_UPGRADES.filter((u) => u.owner === 'cosmic_menagerie'),
          ...ALL_UPGRADES.filter((u) => u.owner === 'abduction_beam' && INHERITED_BIO_UPGRADES.has(u.id)),
        ]
      : ALL_UPGRADES.filter((u) => u.owner === owner);

  for (const u of upgradeList) {
    const uOwner = u.owner;
    const level = s.upgradeLevels[u.id] ?? 0,
      cost = game.upgradePrice(u.id);
    const row = hook(el('article', 'inventory-card upgrade-card'), 'upgrade');
    row.dataset.id = u.id;
    const head = el('div', 'spread upgrade-head');
    const titleWrap = el('div', 'upgrade-title-wrap');
    titleWrap.append(upgradeIcon(uOwner, u.id, 'upgrade-icon'), el('b', '', u.nameKo));
    head.append(titleWrap, chip(level + ' / ' + (Number.isFinite(u.maxLevel) ? u.maxLevel : '∞')));
    row.append(head);
    if (cost?.voucher) row.append(chip('특1종 개조 비용 10% 할인권 적용'));
    if (!Number.isFinite(u.maxLevel)) row.append(chip('상한 없음'));
    else if (u.maxLevel > 20) {
      const progress = meter('upgrade-progress');
      progress.set(level / u.maxLevel);
      row.append(progress.track);
    } else {
      const pips = el('div', 'pips');
      for (let i = 0; i < u.maxLevel; i++) pips.append(el('i', i < level ? 'on' : ''));
      row.append(pips);
    }
    row.append(el('p', 'muted', u.descKo));
    const preview =
      uOwner === 'global'
        ? GLOBAL_UPGRADE_BY_ID[u.id].effects.map((e) => ({
            key: e.stat, label: statNames[e.stat],
            current: getGlobalStat(e.stat, s.upgradeLevels),
            next: cost ? getGlobalStat(e.stat, { ...s.upgradeLevels, [u.id]: level + 1 }) : null,
          }))
        : getTool(uOwner)
            .upgrades.filter((v) => v.id === u.id)
            .map((v) => ({ key: v.stat, label: statNames[v.stat], ...previewToolUpgrade(uOwner, v, s.upgradeLevels) }));
    for (const v of preview) {
      const statEl = el(
        'small',
        'cyan',
        v.label + ' ' + statValue(v.key, v.current) + (v.next == null ? '' : ' → ' + statValue(v.key, v.next)),
      );
      if (v.key === 'power' && v.current >= 1e12) {
        const curSci = formatScientific(v.current);
        const nextSci = v.next == null ? '' : ' → ' + formatScientific(v.next);
        setTooltip(statEl, '과학 표기: ' + curSci + nextSci, v.label);
      }
      row.append(statEl);
    }
    if (cost) {
      const res = cost.resource,
        charges = el('div', 'chips');
      charges.append(chip(priceLabel(cost.credits) + ' Cr', '#f5b700'));
      if (res) {
        const resChip = chip(CATEGORY_INFO[res.category].nameKo + ' ' + res.amount, CATEGORY_INFO[res.category].colorHex);
        resChip.classList.add('res-chip');
        resChip.prepend(resourceIcon(res.category, 'res-chip-icon'));
        charges.append(resChip);
      }
      const buy = button(UI_TEXT.buy, () => game.buyUpgrade(u.id), 'minor', 'upgrade-buy');
      buy.dataset.id = u.id;
      const missing = button(
        '',
        () => {
          if (res && game.buyResource(res.category, Math.ceil(res.amount - game.state.resources[res.category])))
            refresh();
        },
        'minor',
      );
      charges.append(buy);
      row.append(charges, missing);
      updates.push((st) => {
        const short = res ? Math.max(0, Math.ceil(res.amount - st.resources[res.category])) : 0;
        const required = Math.max(
          u.unlockLicenseLevel, u.cost.cosmic && level >= u.cost.cosmic.fromLevel ? u.cost.cosmic.unlockLicenseLevel : 0,
          uOwner === 'global' ? 0 : getTool(uOwner).unlockLicenseLevel,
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
  return { root, update: (st: UiState) => updates.forEach((fn) => fn(st)) };
}
type MarketQtyMode = 1 | 10 | 100 | 'half' | 'all';
const MARKET_QTY_MODES: ReadonlyArray<{ mode: MarketQtyMode; label: string }> = [
  { mode: 1, label: '×1' },
  { mode: 10, label: '×10' },
  { mode: 100, label: '×100' },
  { mode: 'half', label: '50%' },
  { mode: 'all', label: '전량' },
];
function resolveSellCount(ownedFloor: number, mode: MarketQtyMode): number {
  if (ownedFloor < 1) return 0;
  if (mode === 'all') return ownedFloor;
  if (mode === 'half') return Math.max(1, Math.floor(ownedFloor / 2));
  return Math.min(mode, ownedFloor);
}
export function makeMarket(game: Game, refresh: () => void) {
  const root = hook(el('section', 'drawer-body'), 'market'),
    banner = el('p', 'market-status');
  const auto = button(
    UI_TEXT.autoSell,
    () => {
      game.setAutoSell(!game.state.settings.autoSell);
      refresh();
    },
    'minor',
  );
  let qtyMode: MarketQtyMode = 1;
  let lastState: UiState | null = null;
  const qtyBar = el('nav', 'market-qty chips');
  qtyBar.setAttribute('aria-label', '거래 수량 선택');
  const qtyButtons = MARKET_QTY_MODES.map(({ mode, label }) => {
    const b = button(
      label,
      () => {
        qtyMode = mode;
        if (lastState) update(lastState);
      },
      'filter',
    );
    b.dataset.qty = String(mode);
    stateButton(b, qtyMode === mode);
    qtyBar.append(b);
    return { mode, b };
  });
  root.append(
    banner,
    el(
      'p',
      'muted',
      '단가는 면허 등급에 따라 변동됩니다. 매입가는 판매가의 ' + RESOURCE_RESALE_MULT * 100 + '%입니다.',
    ),
    auto,
    qtyBar,
  );
  const rows = MATERIAL_CATEGORIES.map((c) => {
    const row = el('article', 'inventory-card'),
      head = el('div', 'spread'),
      tagWrap = el('div', 'chips'),
      surgeTag = el('span', 'chip market-surge-chip', '시세 ×1.5'),
      balance = hook(el('b'), 'resource');
    balance.dataset.category = c;
    surgeTag.hidden = true;
    const catChip = chip(CATEGORY_INFO[c].nameKo, CATEGORY_INFO[c].colorHex);
    catChip.classList.add('res-chip');
    catChip.prepend(resourceIcon(c, 'res-chip-icon'));
    tagWrap.append(catChip, surgeTag);
    head.append(tagWrap, balance);
    const buy = button(
      '',
      () => {
        const n = typeof qtyMode === 'number' ? qtyMode : 1;
        const price = game.exchangePrice(c);
        if (price * n <= game.state.credits && game.buyResource(c, n)) refresh();
      },
      'minor',
      'exchange-buy',
    );
    buy.dataset.category = c;
    const sell = button(
        '',
        () => {
          const liveOwned = Math.floor(game.state.resources[c]);
          const n = resolveSellCount(liveOwned, qtyMode);
          if (n > 0 && game.sellResource(c, n)) refresh();
        },
        'minor',
        'exchange-sell',
      ),
      actions = el('div', 'chips');
    sell.dataset.category = c;
    actions.append(buy, sell);
    const molStrip = el('div', 'market-mols');
    for (const m of MATERIALS.filter((mat) => mat.category === c)) {
      const tile = el('span', 'mol-mini-tile');
      tile.append(moleculeThumb(m.id, 'mol-mini-img'));
      setTooltip(tile, m.nameKo + ' (' + m.nameEn + ')\n분자·조성 표기: ' + m.formula, m.nameKo);
      molStrip.append(tile);
    }
    row.append(head, molStrip, actions);
    root.append(row);
    return { c, row, surgeTag, balance, buy, sell };
  });
  function update(s: UiState) {
    lastState = s;
    put(
      banner,
      s.market.category
        ? CATEGORY_INFO[s.market.category].nameKo + ' 시세 ×1.5 · ' + Math.ceil(s.market.remainingSec) + '초'
        : '거래소 개장 · 기준 시세',
    );
    stateButton(auto, s.settings.autoSell);
    for (const q of qtyButtons) stateButton(q.b, qtyMode === q.mode);
    const buyQty = typeof qtyMode === 'number' ? qtyMode : 1;
    for (const r of rows) {
      const price = game.exchangePrice(r.c);
      const owned = Math.floor(s.resources[r.c]);
      const surging = s.market.category === r.c;
      r.row.dataset.surge = String(surging);
      r.surgeTag.hidden = !surging;
      readout(r.balance, owned, owned.toLocaleString('ko-KR') + '개');
      const buyTotal = price * buyQty;
      put(r.buy, buyQty + '개 구매 · ' + priceLabel(buyTotal) + ' Cr');
      r.buy.disabled = s.credits < buyTotal;
      const sellQty = resolveSellCount(owned, qtyMode);
      const displayQty = sellQty || (typeof qtyMode === 'number' ? qtyMode : 0);
      const sellPayout = game.resaleValue(r.c, displayQty);
      const sellLabel =
        qtyMode === 'all'
          ? owned >= 1
            ? '전량(' + owned.toLocaleString('ko-KR') + ') 매각 · ' + priceLabel(sellPayout) + ' Cr'
            : '전량 매각 · 0 Cr'
          : qtyMode === 'half'
            ? sellQty >= 1
              ? sellQty.toLocaleString('ko-KR') + '개(50%) 매각 · ' + priceLabel(sellPayout) + ' Cr'
              : '50% 매각 · 0 Cr'
            : displayQty.toLocaleString('ko-KR') + '개 매각 · ' + priceLabel(sellPayout) + ' Cr';
      put(r.sell, sellLabel);
      r.sell.disabled = sellQty < 1;
    }
  }
  return { root, update };
}
