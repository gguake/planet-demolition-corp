import { canUpgrade, toolAccess } from '../core/progression.ts';
import { GATE_TOOLS } from '../data/cosmicTools.ts';
import {
  ALL_UPGRADES,
  CELESTIAL_BODY_BY_ID,
  CATEGORY_INFO,
  MATERIAL_CATEGORIES,
  getUpgradeCost,
  getAlienTrait,
  getMaterial,
  getLicenseLevelDef,
  speciesStackKey,
  RANK_BY_ID,
  ENDING_NOTICE,
  formatCredits,
  formatTemp,
  getTool,
  INTRO_NOTICE,
  TOOLS,
  UI_TEXT,
} from '../data/index.ts';
import type { Game } from '../core/Game.ts';

// Temporary controls for exercising the simulation before the full UI shell lands.
export function mountHarness(ui: HTMLElement, game: Game) {
  const title = document.createElement('strong'),
    hud = document.createElement('div'),
    controls = document.createElement('div'),
    notice = document.createElement('div');
  ui.style.cssText =
    'position:absolute;top:12px;left:12px;max-width:min(560px,94vw);padding:12px;border-radius:8px;background:#171a2be8;line-height:1.5';
  ui.replaceChildren(title, hud, controls, notice);
  function button(label: string, fn: () => void) {
    const b = document.createElement('button');
    b.textContent = label;
    b.onclick = () => {
      fn();
      render();
    };
    return b;
  }
  function render() {
    document.body.dataset.phase = game.phase;
    controls.replaceChildren();
    const modal = game.modal;
    title.textContent = game.site?.targetName ?? UI_TEXT.gameTitle;
    if (game.state.pendingGrandfatherChoice) {
      for (const id of GATE_TOOLS) controls.append(button(getTool(id).nameKo, () => game.chooseGrandfatherTool(id)));
    } else if (modal) {
      const intro = modal.kind === 'intro',
        ending = modal.kind === 'ending';
      title.textContent = intro
        ? INTRO_NOTICE.titleKo
        : ending
          ? ENDING_NOTICE.titleKo
          : modal.kind === 'promotion'
            ? UI_TEXT.promotionTitle
            : UI_TEXT.receiptTitle;
      const b = button(
        intro ? INTRO_NOTICE.confirmLabelKo : ending ? ENDING_NOTICE.confirmLabelKo : UI_TEXT.receiptNext,
        () => game.confirmModal(),
      );
      b.dataset.ui = 'modal-confirm';
      controls.dataset.ui = 'modal';
      controls.dataset.kind = modal.kind;
      controls.append(b);
    } else if (game.phase === 'board') {
      controls.dataset.ui = 'board';
      game.state.board.forEach((o, i) => {
        const b = button(o.targetName + ' · ' + CELESTIAL_BODY_BY_ID[o.templateId].nameKo, () => game.acceptOffer(i));
        b.dataset.ui = 'offer';
        b.dataset.index = String(i);
        b.dataset.template = o.templateId;
        controls.append(b);
      });
    } else if (game.site) {
      controls.dataset.ui = 'toolbar';
      const list = document.createElement('select');
      list.setAttribute('aria-label', UI_TEXT.shopTools);
      for (const t of TOOLS) {
        if (toolAccess(t.id, game.state, game.site?.template.tier ?? null) !== 'usable') continue;
        const opt = new Option(t.hotkey + ' ' + t.nameKo, t.id);
        opt.disabled = t.unlockLicenseLevel > game.licenseLevel;
        opt.selected = t.id === game.tools.selected;
        list.add(opt);
      }
      list.onchange = () => {
        const t = TOOLS.find((t) => t.id === list.value);
        if (t) game.selectTool(t.id);
      };
      controls.append(list);
      if (game.tools.selected === 'abduction_beam')
        controls.append(
          button(game.tools.abductionMode === 'abduct' ? UI_TEXT.modeAbduct : UI_TEXT.modeDeploy, () =>
            game.tools.toggleAbductionMode(),
          ),
        );
      controls.append(button(UI_TEXT.abandon, () => game.abandonContract()));
      const music = button(UI_TEXT.music, () => {
        game.state.settings.music = !game.state.settings.music;
        game.save();
      });
      music.setAttribute('aria-pressed', String(game.state.settings.music));
      controls.append(music);
    }
    if (game.popup) {
      const box = document.createElement('div');
      box.dataset.ui = 'popup';
      box.dataset.event = game.popup.event.id;
      box.append(
        game.popup.event.titleKo,
        ...game.popup.event.choices.map((c, i) => button(c.labelKo, () => game.chooseEvent(i as 0 | 1))),
      );
      controls.append(box);
    }
    if (game.phase === 'site' || game.phase === 'board') {
      for (const [name, label] of [
        ['shop', UI_TEXT.shop],
        ['bay', UI_TEXT.containmentBay],
        ['compendium', UI_TEXT.guideTitle],
      ]) {
        controls.append(button(label, () => game.openModal(game.overlay === name ? null : name)));
      }
    }
    if (game.overlay) {
      const panel = document.createElement('div');
      panel.dataset.ui = game.overlay;
      panel.style.cssText = 'overflow:auto;max-height:45vh;padding-top:8px';
      if (game.overlay === 'shop') {
        for (const u of ALL_UPGRADES.filter(u => canUpgrade(u, game.state, game.state.upgradeLevels[u.id] ?? 0))) {
          const cost = getUpgradeCost(u.id, game.state.upgradeLevels[u.id] ?? 0);
          if (!cost) continue;
          const row = button(
            u.nameKo +
              ' · ' +
              formatCredits(cost.credits) +
              (cost.resource ? ' + ' + CATEGORY_INFO[cost.resource.category].nameKo + ' ' + cost.resource.amount : ''),
            () => game.buyUpgrade(u.id),
          );
          row.dataset.ui = 'upgrade-buy';
          row.dataset.id = u.id;
          panel.append(row);
        }
        panel.append(document.createElement('hr'), UI_TEXT.shopExchange);
        for (const c of MATERIAL_CATEGORIES)
          panel.append(
            button(CATEGORY_INFO[c].nameKo + ' +1 · ' + formatCredits(game.exchangePrice(c)), () =>
              game.buyResource(c, 1),
            ),
          );
        const sell = button(UI_TEXT.autoSell, () => game.setAutoSell(!game.state.settings.autoSell));
        sell.setAttribute('aria-pressed', String(game.state.settings.autoSell));
        panel.append(sell);
      } else if (game.overlay === 'bay') {
        panel.append(game.state.bayUsed + ' / ' + game.state.bayCapacity + ' ');
        for (const s of Object.values(game.state.bay))
          panel.append(
            button(s.nameKo + ' ×' + s.count, () => {
              game.selectBayStack(speciesStackKey(s.primary, s.secondary));
              game.selectTool('abduction_beam');
              game.setAbductionMode('deploy');
              game.openModal(null);
            }),
          );
      } else if (game.overlay === 'compendium') {
        const discovered = [
          ...game.state.discoveredMaterials.map((id) => ({ id, label: getMaterial(id).nameKo })),
          ...game.state.seenAlienTraits.map((id) => ({ id, label: getAlienTrait(id).nameKo })),
          ...game.state.completedTemplates.map((id) => ({ id, label: CELESTIAL_BODY_BY_ID[id].nameKo })),
        ];
        for (const { id, label } of discovered) {
          const b = button(label + ' · ' + UI_TEXT.stipend, () => game.claimStipend(id));
          b.disabled = game.state.claimedStipends.includes(id);
          panel.append(b);
        }
      }
      panel.append(button('×', () => game.openModal(null)));
      controls.append(panel);
    }
    updateHud();
  }
  function updateHud() {
    const s = game.site;
    hud.textContent = s
      ? [
          formatCredits(game.state.credits),
          formatTemp(s.tempK),
          (100 * s.progress()).toFixed(1) + '%',
          getTool(game.tools.selected).glyph,
        ].join(' · ')
      : game.promotions[0]
        ? game.promotions[0].perkKo +
          (getLicenseLevelDef(game.promotions[0].level - 1).rank === game.promotions[0].rank
            ? ''
            : ' ' + RANK_BY_ID[game.promotions[0].rank].promotionNoticeKo)
        : game.phase === 'receipt' && game.receipt
          ? UI_TEXT.receiptNet + ' ' + formatCredits(game.receipt.net)
          : '';
  }
  const offs = [
    game.bus.on('ui:changed', render),
    game.bus.on('market:changed', render),
    game.bus.on('phase:changed', render),
    game.bus.on('tool:selected', render),
    game.bus.on('beam:mode', render),
    game.bus.on('event:shown', render),
    game.bus.on('event:resolved', render),
    game.bus.on('toast', (e) => {
      notice.textContent = e.textKo;
    }),
  ];
  render();
  return { render, updateHud, dispose: () => offs.forEach((off) => off()) };
}
