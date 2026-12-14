import type { Game } from '../core/Game.ts';
import type { AudioManager } from '../audio/AudioManager.ts';
import type { AssetLoader } from '../render/AssetLoader.ts';
import type { Renderer } from '../render/Renderer.ts';
import type { ToolId } from '../data/index.ts';
import { ACHIEVEMENT_BY_ID, getToolByHotkeyCode } from '../data/index.ts';
import { UiStore, siteKey, type UiState } from './UiStore.ts';
import { makeHud } from './Hud.ts';
import { makeToolbar } from './Toolbar.ts';
import { makeMarket, makeShop } from './Shop.ts';
import { makePolicies } from './Policies.ts';
import { prestige } from './Prestige.ts';
import { makeBay } from './Bay.ts';
import { makeTelemetry } from './Telemetry.ts';
import { guide } from './Guide.ts';
import { makeBoard } from './ContractBoard.ts';
import { receipt } from './Receipt.ts';
import { notice, promotion } from './Notice.ts';
import { settings } from './Settings.ts';
import { makeEventPopup } from './EventPopup.ts';
import { speechBubbles } from './SpeechBubbles.ts';
import { makeToasts } from './Toast.ts';
import { button, el, hook, put, sheet, stateButton } from './dom.ts';
import { icon } from './icons.ts';

const tabs = { shop: '업그레이드', bay: '생물 보관함', market: '자원 시장', telemetry: '천문 분석', policies: '사내 규정' } as const;
type Tab = keyof typeof tabs;
function isTab(name: string | null): name is Tab {
  return !!name && Object.hasOwn(tabs, name);
}
export function mountUi(
  root: HTMLElement,
  game: Game,
  store: UiStore,
  assets: AssetLoader,
  renderer: Renderer,
  audio: AudioManager,
) {
  const logo = assets.imageUrl('logo_emblem'),
    seal = assets.imageUrl('bureaucracy_seal');
  let previousVolume = game.state.settings.sfxVolume || 0.5;
  let shopTool: ToolId | null = null;
  const hud = makeHud(logo, (name) => {
    if (name === 'dyson') {
      shopTool = 'dyson_cooler';
      game.openModal('shop');
      return;
    }
    if (name === 'mute') {
      const volume = game.state.settings.sfxVolume;
      if (volume) previousVolume = volume;
      audio.setSfxVolume(volume ? 0 : previousVolume);
      game.save();
      store.refresh();
      return;
    }
    game.openModal(name === 'guide' ? (store.getState().unclaimedAchievementsCount ? 'medals' : 'compendium') : name === 'exit' ? 'abandon' : name);
  });
  const toolbar = makeToolbar(game),
    popup = makeEventPopup(game),
    speech = speechBubbles(game, renderer),
    toasts = makeToasts(game);
  const drawer = el('aside', 'drawer glass'),
    nav = el('nav', 'drawer-tabs'),
    pane = el('div', 'drawer-pane');
  let lastTab: Tab = 'shop';
  const toggle = () => game.openModal(isTab(game.overlay) ? null : lastTab);
  const handle = button('현장 단말기', toggle, 'drawer-handle', 'shop-open');
  handle.prepend(icon('terminal'));
  handle.append(el('kbd', '', 'Tab'));
  const tabRefs = Object.entries(tabs).map(([key, label]) => {
    const b = button(label, () => game.openModal(key), 'drawer-tab');
    b.dataset.tab = key;
    nav.append(b);
    return b;
  });
  drawer.append(handle, nav, pane);
  const hover = el('div', 'hover-readout glass'),
    hint = el('aside', 'field-hint', '좌클릭 채굴 · 우클릭 회전 · 휠 확대');
  const overlay = hook(el('div', 'modal-back'), 'modal');
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  overlay.tabIndex = -1;
  const field = el('div', 'field');
  field.append(hud.root, toolbar.root, drawer, popup.root, hover, hint);
  root.replaceChildren(speech.root, field, toasts.chain, overlay, toasts.root);
  let panel: { root: HTMLElement; update: (s: UiState) => void } | null = null,
    drawerKey = '',
    modalKey = '';
  let lastFocus: HTMLElement | null = null;
  function refreshModal() {
    store.refresh();
  }
  let receiptModifiers: NonNullable<UiState['site']>['modifiers'] = [];
  function update(s: UiState) {
    if (s.site) receiptModifiers = s.site.modifiers;
    document.body.dataset.phase = s.phase;
    document.body.dataset.reducedMotion = String(s.settings.reducedMotion);
    hud.update(s);
    toolbar.update(s);
    popup.update(s);
    const tab = isTab(s.overlay) ? s.overlay : null;
    if (s.phase !== 'board' || !tab) {
      if (drawer.parentElement !== field) field.append(drawer);
    }
    drawer.hidden = !s.site && !(s.phase === 'board' && tab);
    drawer.dataset.open = String(!!tab);
    handle.setAttribute('aria-expanded', String(!!tab));
    nav.hidden = pane.hidden = !tab;
    renderer.effects.drawerInset = tab && s.site ? drawer.offsetWidth + 12 : 0;
    if (tab) lastTab = tab;
    const inspectingHorizon = shopTool === 'dyson_cooler' && !!s.site?.eventHorizonRemaining;
    if (tab !== 'shop' || (!inspectingHorizon && !s.tools.some((t) => t.id === shopTool && t.unlocked)))
      shopTool = null;
    const selected = shopTool ?? s.tools.find((t) => t.selected)!.id;
    const key =
      tab +
      '|' +
      siteKey(s.site) +
      '|' +
      (tab === 'shop'
        ? [selected, s.upgradeVersion, s.license.level].join('/')
        : tab === 'bay'
          ? JSON.stringify([s.bay, s.license.level])
          : '');
    if (key !== drawerKey) {
      const y = tab === pane.dataset.tab ? pane.scrollTop : 0;
      drawerKey = key;
      pane.dataset.tab = tab ?? '';
      panel =
        tab === 'shop'
          ? makeShop(game, s, selected, (id) => {
              shopTool = id;
              pane.scrollTop = 0;
              store.refresh();
            })
          : tab === 'market'
            ? makeMarket(game)
            : tab === 'policies' ? makePolicies(game)
            : tab === 'bay'
              ? makeBay(game, s, toolbar.cycle)
              : tab === 'telemetry'
                ? makeTelemetry(s)
                : null;
      pane.replaceChildren(...(panel ? [panel.root] : []));
      pane.scrollTop = y;
      tabRefs.forEach((b, i) => stateButton(b, Object.keys(tabs)[i] === tab));
    }
    panel?.update(s);
    // Both panels share the same edge and scroll budget when a dispatch arrives.
    if (tab && s.site && s.popup) {
      if (popup.root.parentElement !== pane) {
        pane.prepend(popup.root);
        pane.scrollTop = 0;
      }
    } else if (popup.root.parentElement !== field) field.append(popup.root);
    const sample = s.site?.hover;
    hover.hidden = !sample;
    if (sample)
      put(
        hover,
        sample.nameKo +
          ' · ' +
          sample.formula +
          '  /  HP ' +
          Math.round(100 * sample.hpRatio) +
          '%' +
          (sample.warningKo ? ' · ' + sample.warningKo : ''),
      );
    hint.hidden = !s.site || !!sample;
    const kind =
      (tab && s.phase === 'board' ? 'terminal' : tab ? null : s.overlay) ??
      s.modal?.kind ??
      (s.phase === 'board' ? 'board' : '');
    let details = '';
    switch (kind) {
      case 'board':
        details = [s.board.map(o => o.seed), s.license.level, s.credits >= s.rerollCost, s.unclaimedAchievementsCount].join('|');
        break;
      case 'promotion': details = String(s.promotion?.level); break;
      case 'ending': details = String(s.endingTier); break;
      case 'medals': details = [s.claimedAchievements, s.unlockedAchievements].join('|'); break;
      case 'prestige': details = [s.prestigeShares, s.prestige, s.license.level].join('|'); break;
    }
    const mk = [kind, s.phase, details].join('|');
    if (mk === modalKey) return;
    modalKey = mk;
    if (kind && overlay.hidden) lastFocus = document.activeElement as HTMLElement;
    let content: HTMLElement | null = null;
    switch (kind) {
      case 'intro':
      case 'ending':
        content = notice(game, s, logo, seal);
        break;
      case 'terminal':
        content = sheet('현장 단말기', '행성철거공사  /  자재과', 'board-terminal');
        content.append(drawer);
        drawer.hidden = false;
        content.append(button('계약 게시판으로', () => game.openModal(null), 'primary'));
        break;
      case 'board':
        content = makeBoard(game, s, logo);
        break;
      case 'compendium':
      case 'medals':
      case 'guide':
        content = guide(game, s, refreshModal);
        break;
      case 'prestige':
        content = prestige(game, s);
        break;
      case 'promotion':
        content = promotion(game, s);
        break;
      case 'receipt':
      case 'receipt-demo':
        content = receipt(
          kind === 'receipt' ? s.receipt : null,
          seal,
          () => kind === 'receipt' ? game.confirmReceipt() : game.openModal(null),
          kind === 'receipt' ? receiptModifiers : [],
        );
        break;
      case 'settings':
      case 'sound':
        content = settings(game, audio, kind === 'sound');
        break;
      case 'abandon':
        content = sheet('계약을 포기하시겠습니까?', '행성철거공사  /  계약 관리과');
        content.append(
          el('p', '', '채굴 수입은 보존됩니다. 완료 보상과 면허 경험치는 지급되지 않습니다.'),
          button('현장으로 돌아가기', () => game.openModal(null), 'primary'),
          button('계약 포기 확정', () => game.abandonContract(), 'danger'),
        );
        break;
    }
    overlay.hidden = !content;
    field.inert = !!content;
    overlay.dataset.kind = kind;
    overlay.replaceChildren(...(content ? [content] : []));
    overlay.scrollTop = 0;
    if (content) {
      overlay.setAttribute('aria-label', content.querySelector('h1')?.textContent ?? '현장 서류');
      renderer.rig.cancel();
      overlay.focus({ preventScroll: true });
    } else if (lastFocus?.isConnected) {
      lastFocus.focus({ preventScroll: true });
      lastFocus = null;
    }
  }
  const offMedal = game.bus.on('achievement:unlocked', ({ id }) => {
    game.bus.emit('toast', { textKo: '공로 훈장 수령 가능 · ' + ACHIEVEMENT_BY_ID[id].nameKo, tone: 'good', medalId: id });
  });
  const off = store.subscribe(update);
  update(store.getState());
  const keys = (e: KeyboardEvent) => {
    if (e.altKey || e.ctrlKey || e.metaKey || e.isComposing) return;
    if (e.code === 'Escape' && game.overlay) {
      game.openModal(null);
      return;
    }
    const editing = e.target instanceof HTMLElement && !!e.target.closest('input,textarea,select,[contenteditable=true]');
    if (!editing && e.code === 'KeyQ' && game.overlay === 'bay') {
      e.preventDefault();
      if (!e.repeat) toolbar.cycle(e.shiftKey ? -1 : 1);
      return;
    }
    if (!overlay.hidden) {
      if (e.code === 'Tab') {
        const nodes = Array.from(
          overlay.querySelectorAll<HTMLElement>('button:not(:disabled),input:not(:disabled),select:not(:disabled)'),
        ).filter((n) => n.getClientRects().length);
        const first = nodes[0],
          last = nodes.at(-1);
        if (e.shiftKey && (document.activeElement === first || document.activeElement === overlay)) {
          e.preventDefault();
          last?.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first?.focus();
        }
      }
      return;
    }
    if (
      game.phase !== 'site' ||
      (e.target instanceof HTMLElement && e.target.closest('input,textarea,select,[contenteditable=true]'))
    )
      return;
    if (
      e.code === 'Tab' &&
      !e.shiftKey &&
      !(e.target instanceof HTMLElement && e.target.closest('button:not(.drawer-handle)'))
    ) {
      e.preventDefault();
      if (!e.repeat) toggle();
      return;
    }
    if (e.repeat) return;
    if (e.code === 'KeyB') {
      game.openModal(game.overlay === 'shop' ? null : 'shop');
      return;
    }
    const tool = getToolByHotkeyCode(e.code);
    if (e.code === 'KeyQ' && game.tools.selected === 'abduction_beam') toolbar.cycle(e.shiftKey ? -1 : 1);
    else if (tool?.id === 'abduction_beam' && game.tools.selected === tool.id && game.state.bayUsed)
      game.tools.toggleAbductionMode();
    else if (tool) game.selectTool(tool.id);
  };
  document.addEventListener('keydown', keys);
  return {
    frame(dt: number) {
      store.tick(dt);
      speech.update();
    },
    dispose() {
      document.removeEventListener('keydown', keys);
      offMedal();
      off();
      store.dispose();
      speech.dispose();
      toasts.dispose();
    },
  };
}
