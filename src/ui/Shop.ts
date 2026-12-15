import { setTooltip } from './Tooltip.ts';
import {
  ALL_UPGRADES,
  CATEGORY_INFO,
  COSMIC_OUTPUT_SPEC_ID,
  COSMIC_SPEC_STEPS,
  COSMIC_TIERS,
  GLOBAL_UPGRADES,
  GLOBAL_UPGRADE_BY_ID,
  MATERIAL_CATEGORIES,
  MATERIALS,
  RESOURCE_RESALE_MULT,
  UI_TEXT,
  formatCosmicMult,
  formatHp,
  formatScientific,
  formatTemp,
  getGlobalStat,
  getOwnedCosmicScale,
  getSiteCosmicScale,
  getTierCosmicScale,
  getTool,
  getToolStat,
  getToolSynergiesFor,
  getUpgradeCost,
  getUpgradeRequiredLicense,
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

const statValue = (key: string, value: number, cosmicScale = 1) => {
  if (key === 'floorTempK') return formatTemp(value);
  if (key === 'power') return formatHp(value * cosmicScale);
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
  for (const tool of s.tools.filter((t) => t.unlocked)) {
    const tab = button('', () => browse(tool.id));
    const def = getTool(tool.id);
    const bought = def.upgrades.reduce((n, u) => n + (s.upgradeLevels[u.id] ?? 0), 0);
    const total = def.upgrades.reduce((n, u) => n + u.maxLevel, 0);
    setTooltip(tab, def.taglineKo + '\n개조 진척도: ' + bought + ' / ' + total + '단계',
      def.nameKo + ' [단축키 ' + def.hotkey + ']');
    tab.setAttribute('aria-label', def.nameKo);
    tab.append(icon(tool.id));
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
  const owner = selected;
  const heading = el('h3', 'section-title shop-heading');
  if (owner === 'global') {
    heading.append(hqIcon('hq-heading-icon'), UI_TEXT.shopGlobal + ' 개조');
  } else {
    heading.append(icon(owner), getTool(owner).nameKo + ' 개조');
  }
  root.append(heading);

  const ownedScale = getOwnedCosmicScale(s.upgradeLevels);
  const activeScale = s.site ? getSiteCosmicScale(s.upgradeLevels, s.site.tier) : ownedScale;
  const specLevel = s.upgradeLevels[COSMIC_OUTPUT_SPEC_ID] ?? 0;
  const nextSpec = specLevel < COSMIC_SPEC_STEPS.length ? COSMIC_SPEC_STEPS[specLevel] : null;
  if (owner !== 'global') {
    const capped = !!s.site && ownedScale > getTierCosmicScale(s.site.tier);
    const underSpec = !!s.site && ownedScale < getTierCosmicScale(s.site.tier);
    if (ownedScale > 1 || capped || underSpec) {
      const tier = s.site
        ? COSMIC_TIERS[s.site.tier - 1]
        : COSMIC_TIERS.find((t) => t.cosmicScale === ownedScale) ?? COSMIC_TIERS[0];
      const tagText = capped
        ? '출력 제한 중 ' + formatCosmicMult(activeScale) + ' (보유 ' + formatCosmicMult(ownedScale) + ')'
        : underSpec
          ? '출력 규격 미달 · 보유 ' + formatCosmicMult(ownedScale) + ' / 필요 ' + formatCosmicMult(tier.cosmicScale)
          : '보유 출력 규격 ' + formatCosmicMult(ownedScale) + ' · T' + tier.tier + ' ' + tier.nameKo;
      const scaleTag = chip(tagText, underSpec ? '#f76b15' : tier.accentHex);
      setTooltip(
        scaleTag,
        capped
          ? '과잉 철거 방지 조례에 따라 하위 등급 현장에서는 해당 현장 등급 규격(' +
              formatCosmicMult(activeScale) +
              ')까지만 출력이 적용됩니다.\n보유 규격: ' +
              formatCosmicMult(ownedScale) +
              ' (' +
              formatScientific(ownedScale) +
              ')'
          : underSpec
            ? '현재 현장의 우주 규모에 비해 장비 출력 규격이 낮습니다. 출력 규격 개조를 구매하면 위력과 장갑 관통이 정상화됩니다.'
            : '구매한 출력 규격 개조가 전 장비·로봇·파견 외계인에 적용 중입니다.\n배율: ' +
              formatCosmicMult(ownedScale) +
              ' (' +
              formatScientific(ownedScale) +
              ')',
        capped ? '출력 제한 중 · 과잉 철거 방지 조례' : underSpec ? '출력 규격 미달' : '보유 출력 규격',
      );
      root.append(scaleTag);
    }
    if (nextSpec && nextSpec.unlockLicenseLevel <= s.license.level) {
      const card = hook(el('article', 'inventory-card upgrade-card'), 'upgrade');
      card.dataset.id = COSMIC_OUTPUT_SPEC_ID;
      card.style.borderColor = COSMIC_TIERS[nextSpec.tier - 1].accentHex;
      const head = el('div', 'spread upgrade-head');
      const titleWrap = el('div', 'upgrade-title-wrap');
      titleWrap.append(upgradeIcon('global', COSMIC_OUTPUT_SPEC_ID, 'upgrade-icon'), el('b', '', nextSpec.nameKo + ' 개조'));
      head.append(titleWrap, chip('본사 지원 ' + specLevel + ' / ' + COSMIC_SPEC_STEPS.length, COSMIC_TIERS[nextSpec.tier - 1].accentHex));
      card.append(head);
      const jump = nextSpec.scale / ownedScale;
      card.append(
        el(
          'p',
          'muted',
          '전 장비·로봇·파견 외계인의 복셀 철거 출력 ' + formatCosmicMult(jump) + ' 도약 (' + formatCosmicMult(ownedScale) + ' → ' + formatCosmicMult(nextSpec.scale) + ').',
        ),
      );
      const basePower = getToolStat(owner, 'power', s.upgradeLevels);
      if (basePower !== undefined) {
        const previewEl = el(
          'small',
          'cyan',
          getTool(owner).nameKo + ' 위력 ' + formatHp(basePower * ownedScale) + ' → ' + formatHp(basePower * nextSpec.scale),
        );
        setTooltip(
          previewEl,
          '과학 표기: ' + formatScientific(basePower * ownedScale) + ' → ' + formatScientific(basePower * nextSpec.scale),
          '개조 후 예상 위력',
        );
        card.append(previewEl);
      }
      const charges = el('div', 'chips');
      charges.append(chip(priceLabel(nextSpec.costCredits) + ' Cr', '#f5b700'));
      const buyBtn = button('출력 규격 개조', () => {
        if (game.buyUpgrade(COSMIC_OUTPUT_SPEC_ID)) refresh();
      }, 'primary', 'upgrade-buy');
      buyBtn.dataset.id = COSMIC_OUTPUT_SPEC_ID;
      charges.append(buyBtn);
      card.append(charges);
      updates.push((st) => {
        buyBtn.disabled = st.credits < nextSpec.costCredits;
      });
      root.append(card);
    }
    const incoming = getToolSynergiesFor(owner, s.upgradeLevels, activeScale);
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
        head.append(el('span', 'synergy-title', '🔗 ' + sourceName + ' 시너지'), el('small', 'synergy-hint', '상세 ⓘ'));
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
          sourceName + ' 시너지 상세',
        );
        root.append(box);
      }
    }
  }

  for (const u of ALL_UPGRADES.filter((u) => u.owner === owner)) {
    const level = s.upgradeLevels[u.id] ?? 0,
      cost = getUpgradeCost(u.id, level);
    const row = hook(el('article', 'inventory-card upgrade-card'), 'upgrade');
    row.dataset.id = u.id;
    const head = el('div', 'spread upgrade-head');
    const titleWrap = el('div', 'upgrade-title-wrap');
    titleWrap.append(upgradeIcon(owner, u.id, 'upgrade-icon'), el('b', '', u.nameKo));
    head.append(titleWrap, chip(level + ' / ' + u.maxLevel));
    row.append(head);
    if (u.maxLevel > 20) {
      const progress = meter('upgrade-progress');
      progress.set(level / u.maxLevel);
      row.append(progress.track);
    } else {
      const pips = el('div', 'pips');
      for (let i = 0; i < u.maxLevel; i++) pips.append(el('i', i < level ? 'on' : ''));
      row.append(pips);
    }
    row.append(el('p', 'muted', u.descKo));
    if (u.id === COSMIC_OUTPUT_SPEC_ID) {
      const nextStep = level < COSMIC_SPEC_STEPS.length ? COSMIC_SPEC_STEPS[level] : null;
      const specEl = el(
        'small',
        'cyan',
        '출력 규격 ' +
          formatCosmicMult(ownedScale) +
          (nextStep ? ' → ' + formatCosmicMult(nextStep.scale) + ' (' + nextStep.nameKo + ')' : ' (최고 규격)'),
      );
      setTooltip(
        specEl,
        '과학 표기: ' + formatScientific(ownedScale) + (nextStep ? ' → ' + formatScientific(nextStep.scale) : ''),
        '우주 규모 출력 규격',
      );
      row.append(specEl);
    } else {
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
      for (const v of preview) {
        const scale = owner === 'global' ? 1 : activeScale;
        const statEl = el(
          'small',
          'cyan',
          v.label + ' ' + statValue(v.key, v.current, scale) + (v.next == null ? '' : ' → ' + statValue(v.key, v.next, scale)),
        );
        if (v.key === 'power' && v.current * scale >= 1e12) {
          const curSci = formatScientific(v.current * scale);
          const nextSci = v.next == null ? '' : ' → ' + formatScientific(v.next * scale);
          setTooltip(statEl, '과학 표기: ' + curSci + nextSci, v.label);
        }
        row.append(statEl);
      }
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
          getUpgradeRequiredLicense(u.id, level),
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
      const sellPayout = price * displayQty * RESOURCE_RESALE_MULT;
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
