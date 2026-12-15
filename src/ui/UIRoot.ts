import { setTooltip, mountTooltip } from './Tooltip.ts';
import type { Game } from '../core/Game.ts';
import type { AudioManager } from '../audio/AudioManager.ts';
import type { AssetLoader } from '../render/AssetLoader.ts';
import type { Renderer } from '../render/Renderer.ts';
import type { ToolId } from '../data/index.ts';
import { UI_TEXT, ACHIEVEMENT_BY_ID, formatCredits, formatHp, formatScientific, getToolByHotkeyCode } from '../data/index.ts';
import { HOVER_MINE_TOOLS } from '../tools/ToolSystem.ts';
import { UiStore, siteKey, type UiState } from './UiStore.ts';
import { cosmicHud, makeHud } from './Hud.ts';
import { makeFocusBar } from './FocusBar.ts';
import { makeRemainingLegend } from './RemainingLegend.ts';
import { makeToolbar } from './Toolbar.ts';
import { makeMarket, makeShop, type ShopOwner } from './Shop.ts';
import { moleculeThumb } from './media.ts';
import { makePolicies } from './Policies.ts';
import { prestige } from './Prestige.ts';
import { makeBay } from './Bay.ts';
import { makeTelemetry } from './Telemetry.ts';
import { guide } from './Guide.ts';
import { makeBoard } from './ContractBoard.ts';
import { receipt } from './Receipt.ts';
import { cosmicNotice, notice, promotion } from './Notice.ts';
import { settings } from './Settings.ts';
import { makeEventPopup } from './EventPopup.ts';
import { speechBubbles } from './SpeechBubbles.ts';
import { makeToasts } from './Toast.ts';
import { button, el, hook, meter, put, readout, sheet, stateButton } from './dom.ts';
import { icon } from './icons.ts';

const tabs = { shop: '업그레이드', bay: '격리 수용소', market: '자원 시장', telemetry: '천문 분석', policies: '사내 규정' } as const;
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
  let shopTool: ShopOwner | null = null;
  const hud = makeHud(logo, (name) => {
    if (name === 'dyson') {
      shopTool = 'heat_death_executor';
      game.openModal('shop');
      return;
    }
    if (name === 'market') {
      game.openModal(game.overlay === 'market' ? null : 'market');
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
    legend = makeRemainingLegend(),
    popup = makeEventPopup(game),
    speech = speechBubbles(game, renderer),
    toasts = makeToasts(game),
    focusBar = makeFocusBar(game, renderer);
  const drawer = el('aside', 'drawer glass'),
    nav = el('nav', 'drawer-tabs'),
    pane = el('div', 'drawer-pane');
  const terminalAccount = hook(el('div', 'terminal-account'), 'terminal-account'),
    terminalCredits = hook(el('b', 'money'), 'terminal-credits');
  terminalAccount.append(el('span', '', '보유 크레딧'), terminalCredits);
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
  const hudStack = el('div', 'hud-stack'),
    topStack = el('div', 'top-stack');
  const targetPlate = hook(el('aside', 'target-plate glass'), 'target-hp'),
    targetHead = el('div', 'target-head'),
    targetSwatch = el('i', 'voxel-swatch'),
    targetMol = el('span', 'target-mol'),
    targetName = el('b', 'target-name'),
    targetFormula = el('small', 'target-formula'),
    targetHpText = el('span', 'target-hp-text'),
    targetBar = meter('target-hp-bar'),
    targetWarn = el('small', 'target-warn');
  targetHead.append(targetSwatch, targetMol, targetName, targetFormula, targetHpText);
  targetPlate.append(targetHead, targetBar.track, targetWarn);
  targetPlate.hidden = true;
  const banner = el('aside', 'relocate-banner glass');
  banner.setAttribute('role', 'status');
  const cosmic = cosmicHud(game,renderer);
  topStack.append(cosmic.panel,focusBar.root, banner, targetPlate, hud.guidance, toasts.chain);
  hudStack.append(hud.root, hud.resourceBar, topStack);
  const fieldDock = el('div', 'field-dock'),
    hoverToggle = button(
      '',
      () => game.setHoverMine(!game.state.settings.hoverMine),
      'hover-toggle glass',
      'hover-mine-toggle',
    ),
    hint = el('aside', 'field-hint', '좌클릭 채굴 · 우클릭 회전 · 휠클릭/WASD 이동 · 휠 확대 · R 초기화');
  fieldDock.append(hoverToggle, hint);
  const overlay = hook(el('div', 'modal-back'), 'modal');
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  overlay.tabIndex = -1;
  const field = el('div', 'field');
  const leftStack = el('div', 'field-left');
  leftStack.append(popup.root, legend.root);
  hudStack.append(leftStack, fieldDock);
  field.append(hudStack, toolbar.root, drawer, cosmic.arrow, cosmic.speech, cosmic.intro);
  root.replaceChildren(speech.root, field, overlay, toasts.root);
  const tooltip = mountTooltip(root);
  let panel: { root: HTMLElement; update: (s: UiState) => void } | null = null,
    drawerKey = '',
    modalKey = '',
    prevModalKind = '',
    guideTab = 0,
    prevGuideTab = 0,
    boardTier = 0,
    lastTargetKey = '';
  let lastFocus: HTMLElement | null = null;
  function refreshModal() {
    store.refresh();
  }
  const isGuideKind = (k: string) => k === 'compendium' || k === 'medals' || k === 'guide';
  function placeFieldPanels(s: UiState, tab: Tab | null) {
    const target = window.innerWidth <= 780 && tab && s.site ? drawer : leftStack;
    if (popup.root.parentElement !== target) {
      target.insertBefore(popup.root, target === drawer ? pane : null);
      target.insertBefore(legend.root, target === drawer ? pane : null);
    }
  }
  const onResize = () => {
    const s = store.getState();
    placeFieldPanels(s, isTab(s.overlay) ? s.overlay : null);
  };
  window.addEventListener('resize', onResize);
  let receiptModifiers: NonNullable<UiState['site']>['modifiers'] = [];
  function update(s: UiState) {
    if (s.site) receiptModifiers = s.site.modifiers;
    document.body.dataset.phase = s.phase;
    document.body.dataset.reducedMotion = String(s.settings.reducedMotion);
    hud.update(s);
    readout(terminalCredits, s.credits, formatCredits(s.credits) + ' Cr');
    toolbar.update(s);
    popup.update(s);
    legend.update(s);
    focusBar.update();
    const tab = isTab(s.overlay) ? s.overlay : null;
    if (s.phase !== 'board' || !tab) {
      if (drawer.parentElement !== field) field.append(drawer);
      if (hud.resourceBar.parentElement !== hudStack) hudStack.insertBefore(hud.resourceBar, topStack);
    }
    hud.resourceBar.hidden = !s.site && !(s.phase === 'board' && tab);
    drawer.hidden = !s.site && !(s.phase === 'board' && tab);
    drawer.dataset.open = String(!!tab);
    handle.setAttribute('aria-expanded', String(!!tab));
    nav.hidden = pane.hidden = !tab;
    renderer.effects.drawerInset = tab && s.site ? drawer.offsetWidth + 12 : 0;
    if (tab) lastTab = tab;
    const inspectingHorizon = shopTool === 'abduction_beam' && s.license.level >= 11;
    if (
      tab !== 'shop' ||
      (shopTool !== 'global' && !inspectingHorizon && !s.tools.some((t) => t.id === shopTool && t.unlocked))
    )
      shopTool = null;
    const selected: ShopOwner = shopTool ?? s.tools.find((t) => t.selected)?.id ?? s.cosmicTools[0] ?? 'global';
    const key =
      tab +
      '|' +
      siteKey(s.site) +
      '|' +
      (tab === 'shop'
        ? [selected, game.state.cosmicVouchers, s.upgradeVersion, s.license.level, JSON.stringify(s.project), s.cosmicTools.join(',')].join('/')
        : tab === 'bay'
          ? JSON.stringify([s.bay, s.license.level, s.lastSale?.expires])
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
            }, refreshModal)
          : tab === 'market'
            ? makeMarket(game, refreshModal)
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
    placeFieldPanels(s, tab);
    banner.hidden = s.relocatingEntityId === null;
    if (!banner.hidden) put(banner, s.relocatingKind === 'cryo_tower' ? UI_TEXT.cryoRelocatePrompt : UI_TEXT.seismicRelocatePrompt);
    const sample = s.site?.hover;
    targetPlate.hidden = !sample;
    if (sample) {
      targetPlate.dataset.kind = sample.kind;
      targetPlate.dataset.state = sample.kind === 'alien' ? sample.thermalState : sample.phase;
      targetBar.track.hidden = targetHpText.hidden = sample.kind === 'device' || sample.kind === 'specimen';
      const changed = sample.targetKey !== lastTargetKey;
      lastTargetKey = sample.targetKey;
      targetSwatch.style.backgroundColor = sample.colorHex;
      put(targetName, sample.nameKo);
      if (sample.kind === 'voxel') {
        targetMol.hidden = false;
        targetFormula.hidden = true;
        if (targetMol.dataset.material !== sample.materialId) {
          targetMol.dataset.material = sample.materialId;
          targetMol.replaceChildren(moleculeThumb(sample.materialId, 'target-mol-img'));
        }
      } else {
        targetMol.hidden = true;
        targetFormula.hidden = false;
        put(targetFormula, sample.formula);
      }
      const pct = sample.hp > 0 ? Math.max(1, Math.min(100, Math.round(100 * sample.hpRatio))) : 0;
      const sciSuffix = sample.maxHp >= 1e12 ? ' · ' + formatScientific(sample.maxHp) : '';
      put(targetHpText, formatHp(sample.hp) + ' / ' + formatHp(sample.maxHp) + ' (' + pct + '%)' + sciSuffix);
      const tone =
        sample.kind === 'alien'
          ? 'alien'
          : !sample.frozen
            ? 'warn'
            : sample.state !== 'solid'
              ? 'frozen'
              : 'normal';
      targetBar.track.dataset.tone = tone;
      targetBar.fill.style.transition = changed ? 'none' : 'transform 0.06s linear';
      targetBar.set(sample.hpRatio);
      targetWarn.hidden = !sample.warningKo;
      if (sample.warningKo) put(targetWarn, sample.warningKo);
    } else {
      lastTargetKey = '';
    }
    const activeTool = s.tools.find((t) => t.selected)?.id ?? 'pickaxe';
    const hoverSupported = HOVER_MINE_TOOLS.has(activeTool);
    const hoverState = !s.settings.hoverMine ? 'off' : hoverSupported ? 'active' : 'standby';
    fieldDock.hidden = !s.site;
    hoverToggle.hidden = s.license.level >= 11;
    hoverToggle.dataset.state = hoverState;
    stateButton(hoverToggle, s.settings.hoverMine);
    put(
      hoverToggle,
      hoverState === 'active'
        ? '호버 채굴 ON [H]'
        : hoverState === 'standby'
          ? '호버 대기 [H]'
          : '호버 채굴 OFF [H]',
    );
    if (hoverState === 'active') setTooltip(hoverToggle,
      '클릭 없이 마우스 커서를 올리기만 해도 곡괭이·드릴로 자동 채굴합니다.\nShift 키를 누르고 있는 동안에는 일시 정지됩니다.',
      '호버 채굴 작동 중 [H]');
    else if (hoverState === 'standby') setTooltip(hoverToggle,
      '호버 채굴이 켜져 있으나 현재 선택한 장비는 수동 조작 전용입니다.\n곡괭이(1)나 드릴(2)로 전환하면 즉시 자동 채굴이 재개됩니다.',
      '호버 채굴 대기 상태 [H]');
    else setTooltip(hoverToggle, '좌클릭으로만 채굴합니다.\n켜면 곡괭이·드릴 사용 시 마우스를 올리는 것만으로 연속 채굴할 수 있습니다.',
      '호버 채굴 꺼짐 [H]');
    put(
      hint,
      matchMedia('(pointer: coarse)').matches ? '빈 공간 한 손가락 회전 · 두 손가락 이동·확대' : hoverState === 'active'
        ? '마우스 올리기 채굴 · Shift 일시정지 · 우클릭 회전 · 휠클릭/WASD 이동 · 휠 확대 · R 초기화'
        : hoverState === 'standby'
          ? '좌클릭 사용 (호버는 곡괭이·드릴 전용) · 우클릭 회전 · 휠클릭/WASD 이동 · 휠 확대 · R 초기화'
          : '좌클릭 채굴 · 우클릭 회전 · 휠클릭/WASD 이동 · 휠 확대 · R 초기화',
    );
    const kind = s.pendingChoice ? 'choice' : s.phase === 'board' && !s.modal && !s.transitionSeen && s.license.level >= 11 ? 'transition' :
      (tab && s.phase === 'board' ? 'terminal' : tab ? null : s.overlay) ??
      s.modal?.kind ??
      (s.phase === 'board' ? 'board' : '');
    let details = '';
    switch (kind) {
      case 'board':
        details = [
          s.board.map((o) => o.seed),
          s.license.level,
          s.credits >= s.rerollCost,
          s.unclaimedAchievementsCount,
          s.unclaimedStipends.total,
        ].join('|');
        break;
      case 'promotion': details = String(s.promotion?.level); break;
      case 'ending': details = String(s.endingTier); break;
      case 'compendium':
      case 'guide':
      case 'medals':
        details = [
          s.claimedAchievements,
          s.unlockedAchievements,
          s.discovered.claimed.length,
          s.unclaimedStipends.total,
        ].join('|');
        break;
      case 'prestige': details = [s.prestigeShares, s.prestige, s.license.level].join('|'); break;
    }
    const mk = [kind, s.phase, details].join('|');
    if (mk === modalKey) return;
    const sameModal = !!kind && (kind === prevModalKind || (isGuideKind(kind) && isGuideKind(prevModalKind)));
    if (kind === 'medals' && prevModalKind !== 'medals') {
      guideTab = 3;
    } else if (isGuideKind(kind) && !isGuideKind(prevModalKind)) {
      guideTab =
        s.unclaimedStipends.materials > 0
          ? 0
          : s.unclaimedStipends.bodies > 0
            ? 1
            : s.unclaimedStipends.traits > 0
              ? 2
              : 0;
    }
    if (kind !== 'board') boardTier = 0;
    const sameCatalog = sameModal && (!isGuideKind(kind) || guideTab === prevGuideTab);
    const savedOverlayScroll = sameModal ? overlay.scrollTop : 0;
    const savedSheetScroll = sameModal ? (overlay.querySelector<HTMLElement>('.sheet')?.scrollTop ?? 0) : 0;
    const savedCatalogScroll = sameCatalog ? (overlay.querySelector<HTMLElement>('.catalog')?.scrollTop ?? 0) : 0;
    modalKey = mk;
    prevModalKind = kind;
    prevGuideTab = guideTab;
    if (kind && overlay.hidden) lastFocus = document.activeElement as HTMLElement;
    let content: HTMLElement | null = null;
    switch (kind) {
      case 'choice':
      case 'transition':
        content = cosmicNotice(game, refreshModal);
        break;
      case 'intro':
      case 'ending':
        content = notice(game, s, logo, seal);
        break;
      case 'terminal':
        content = sheet('현장 단말기', '행성철거공사  /  자재과', 'board-terminal');
        content.append(terminalAccount, hud.resourceBar, drawer);
        hud.resourceBar.hidden = false;
        drawer.hidden = false;
        content.append(button('계약 게시판으로', () => game.openModal(null), 'primary'));
        break;
      case 'board':
        content = makeBoard(game, s, logo, boardTier, (t) => {
          boardTier = t;
        });
        break;
      case 'compendium':
      case 'medals':
      case 'guide':
        content = guide(game, s, guideTab, (t, switchingModal) => {
          guideTab = t;
          if (!switchingModal) prevGuideTab = t;
        });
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
    overlay.scrollTop = savedOverlayScroll;
    if (sameModal) {
      const sheetEl = overlay.querySelector<HTMLElement>('.sheet');
      if (sheetEl) sheetEl.scrollTop = savedSheetScroll;
      const catalogEl = overlay.querySelector<HTMLElement>('.catalog');
      if (catalogEl) catalogEl.scrollTop = savedCatalogScroll;
    }
    if (content) {
      overlay.setAttribute('aria-label', content.querySelector('h1')?.textContent ?? '현장 서류');
      renderer.rig.cancel();
      if (!sameModal || !overlay.contains(document.activeElement)) overlay.focus({ preventScroll: true });
    } else if (lastFocus?.isConnected) {
      lastFocus.focus({ preventScroll: true });
      lastFocus = null;
    }
  }
  const offMedal = game.bus.on('achievement:unlocked', ({ id }) => {
    game.bus.emit('toast', { textKo: '공로 훈장 수령 가능 · ' + ACHIEVEMENT_BY_ID[id].nameKo, tone: 'good', medalId: id });
  });
  const off = store.subscribe(s => { update(s); tooltip.refresh(); });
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
          overlay.querySelectorAll<HTMLElement>('button:not(:disabled),input:not(:disabled),select:not(:disabled),[tabindex="0"]'),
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
      !(e.target instanceof HTMLElement && e.target.closest('button:not(.drawer-handle), [tabindex="0"]'))
    ) {
      e.preventDefault();
      if (!e.repeat) toggle();
      return;
    }
    if (e.repeat) return;
    if (e.code === 'KeyF' && focusBar.cycle(e.shiftKey ? -1 : 1)) {
      e.preventDefault();
      return;
    }
    if (e.code === 'KeyB') {
      game.openModal(game.overlay === 'shop' ? null : 'shop');
      return;
    }
    const tool = getToolByHotkeyCode(e.code, game.licenseLevel >= 11 ? 'cosmic' : 'planetary');
    if (e.code === 'KeyQ' && ['abduction_beam','cosmic_menagerie'].includes(game.tools.selected)) toolbar.cycle(e.shiftKey ? -1 : 1);
    else if (tool && ['abduction_beam','cosmic_menagerie'].includes(tool.id) && game.tools.selected === tool.id && game.state.bayUsed)
      game.tools.toggleAbductionMode();
    else if (tool) game.selectTool(tool.id);
  };
  document.addEventListener('keydown', keys);
  return {
    cosmic,
    frame(dt: number) {
      store.tick(dt);
      speech.update();
    },
    dispose() {
      window.removeEventListener('resize', onResize);
      document.removeEventListener('keydown', keys);
      tooltip.dispose();
      offMedal();
      off();
      store.dispose();
      speech.dispose();
      toasts.dispose();
    },
  };
}
