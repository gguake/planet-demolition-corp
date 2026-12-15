import './ui/styles.css';
import { Game } from './core/Game.ts';
import { EventBus } from './core/EventBus.ts';
import { SaveSystem } from './core/SaveSystem.ts';
import { AudioManager } from './audio/AudioManager.ts';
import { LOADING_TIPS, UI_TEXT } from './data/index.ts';
import { installGameDebug } from './debug/GameDebug.ts';
import { AssetLoader } from './render/AssetLoader.ts';
import { cosmicPose, entityPose } from './render/EntityRenderer.ts';
import { Renderer } from './render/Renderer.ts';
import { HOVER_MINE_TOOLS } from './tools/ToolSystem.ts';
import { FLAG_FROZEN } from './world/VoxelGrid.ts';
import { UiStore } from './ui/UiStore.ts';
import { mountUi } from './ui/UIRoot.ts';
import { el, hook, picture } from './ui/dom.ts';

const errors: string[] = [];
Object.assign(window, { __GAME_DEBUG__: { ready: false, errors } });
window.addEventListener('error', (e) => errors.push(e.message));
window.addEventListener('unhandledrejection', (e) => errors.push(String(e.reason)));

async function boot(app: HTMLElement) {
  document.body.dataset.phase = 'loading';
  const assets = new AssetLoader(),
    canvas = hook(el('canvas'), 'canvas'),
    ui = el('div');
  ui.id = 'ui';
  canvas.setAttribute('aria-label', '철거 현장 3D 관측창');
  const loading = el('section', 'loading');
  loading.append(
    picture(assets.imageUrl('logo_emblem'), 'dispatch-logo'),
    el('h1', '', UI_TEXT.gameTitle),
    el('p', '', LOADING_TIPS[Math.floor(Math.random() * LOADING_TIPS.length)]),
  );
  ui.append(loading);
  app.replaceChildren(canvas, ui);
  await assets.preloadAll();
  let storage: Storage | null = null;
  try {
    storage = window.localStorage;
  } catch {
    // Storage may be disabled in private browsing.
  }
  const state = SaveSystem.load(storage),
    renderer = new Renderer(canvas, assets),
    bus = new EventBus();
  const game = new Game(state, bus, Math.random, true, storage);
  const audio = new AudioManager(
    bus,
    () => state.settings,
    (i) => game.site?.grid.materialDef(i)?.id,
  );
  const store = new UiStore(game);
  const view = mountUi(ui, game, store, assets, renderer, audio);
  let checkOcclusion = false;
  let shiftPaused = false;
  let hoverDwellSec = 0;
  let lastHoverTool = game.tools.selected;
  const HOVER_DWELL_SEC = 0.13;
  const off = bus.on('phase:changed', () => {
    renderer.setSite(game.site);
    view.cosmic.begin();
    if (game.site) bus.emit('tool:selected', { toolId: game.tools.selected });
    checkOcclusion = true;
    hoverDwellSec = 0;
    renderNow();
  });
  const offUi = bus.on('ui:changed', () => {
    checkOcclusion = true;
    renderNow();
  });
  const offEventShown = bus.on('event:shown', () => {
    renderer.rig.cancel();
    checkOcclusion = true;
  });
  const offEventResolved = bus.on('event:resolved', () => {
    checkOcclusion = true;
  });
  const debug = installGameDebug(game, renderer, assets, errors, () => store.getState(), renderNow);
  renderer.rig.canNavigate = () => !view.cosmic.animating && game.phase === 'site' && !game.modal && !game.overlay && !game.popup;
  renderer.rig.onToolDown = (p) => {
    if (game.blockingOverlay || view.cosmic.animating) return;
    hoverDwellSec = HOVER_DWELL_SEC;
    game.camera = renderer.cameraData();
    game.pick = p;
    game.tools.pointerDown(p);
  };
  renderer.rig.onToolUp = () => game.tools.pointerUp();
  renderer.rig.onInput = () => {
    if (document.hidden) renderNow();
  };
  function renderNow(dt = 0) {
    view.cosmic.update(dt);
    renderer.rig.update(Math.min(dt, 0.1));
    game.camera = renderer.cameraData();
    if (checkOcclusion) {
      checkOcclusion = false;
      if (renderer.rig.pointer) {
        const topEl = document.elementFromPoint(renderer.rig.pointer.x, renderer.rig.pointer.y);
        if (topEl !== null && topEl !== canvas) renderer.rig.pointer = null;
      }
    }
    const pointer = renderer.rig.pointer;
    game.pick = pointer && !game.blockingOverlay ? renderer.pick(pointer.x, pointer.y) : null;
    if (game.tools.selected !== lastHoverTool) {
      lastHoverTool = game.tools.selected;
      hoverDwellSec = 0;
    }
    const hoveredEntity = game.pick?.entityId !== undefined ? game.entities?.get(game.pick.entityId) : undefined;
    const isDeployedAlien = hoveredEntity?.kind === 'alien' && hoveredEntity.origin === 'deployed';
    const hoveredVoxelImmune =
      game.tools.selected === 'pickaxe' &&
      game.pick !== null &&
      game.pick.entityId === undefined &&
      game.pick.index >= 0 &&
      !!game.site &&
      !!game.site.grid.materialDef(game.pick.index)?.requiresFreeze &&
      !(game.site.grid.flags[game.pick.index] & FLAG_FROZEN);
    const canHover =
      state.settings.hoverMine &&
      !shiftPaused &&
      !!pointer &&
      !!game.pick &&
      !game.pick.isUnfrozenGas && game.pick.deviceId === undefined &&
      !isDeployedAlien &&
      !hoveredVoxelImmune &&
      !game.blockingOverlay &&
      !renderer.rig.isNavigating &&
      renderer.rig.pointerType !== 'touch' &&
      HOVER_MINE_TOOLS.has(game.tools.selected);
    if (canHover) {
      hoverDwellSec = Math.min(HOVER_DWELL_SEC, hoverDwellSec + Math.min(dt, 0.1));
      game.tools.hovering = hoverDwellSec >= HOVER_DWELL_SEC;
    } else {
      hoverDwellSec = 0;
      game.tools.hovering = false;
    }
    if (dt > 0 && !view.cosmic.animating) game.update(dt);
    renderer.reducedMotion = renderer.rig.reducedMotion = state.settings.reducedMotion;
    renderer.setEntities(
      [...(game.entities?.all().map(e => entityPose(e, game.site!, state.settings.reducedMotion, game.tools.relocatingEntityId)) ?? []),
        ...(game.entities?.ecology?.actors.map(a => cosmicPose(a,state.settings.reducedMotion ? 0 : game.site!.elapsedSec)) ?? [])],
    );
    renderer.effects.ecology(game.entities?.ecology?.wild,game.site?.elapsedSec ?? 0,renderer.rig.camera,renderer.reducedMotion);
    renderer.frame(dt, game.pick);
    audio.update(dt, game.tools.firingHold && !!game.pick);
    if (dt === 0) store.refresh();
    view.frame(dt);
  }
  let frame = 0,
    last = performance.now();
  function draw(now: number) {
    const dt = (now - last) / 1000;
    last = now;
    renderNow(Math.max(0, dt));
    frame = requestAnimationFrame(draw);
  }
  function visibility() {
    cancelAnimationFrame(frame);
    renderer.rig.cancel();
    shiftPaused = false;
    hoverDwellSec = 0;
    game.tools.hovering = false;
    last = performance.now();
    if (document.hidden) {
      game.save();
      renderNow();
    } else frame = requestAnimationFrame(draw);
  }
  const events = new AbortController(),
    options = { signal: events.signal };
  let rightDown: { x: number; y: number } | null = null;
  const capture = { ...options, capture: true };
  window.addEventListener('pointerdown', e => {
    if (e.button === 2) rightDown = e.shiftKey ? null : { x: e.clientX, y: e.clientY };
  }, capture);
  window.addEventListener('pointerup', e => {
    if (e.button !== 2) return;
    if (rightDown && Math.hypot(e.clientX - rightDown.x, e.clientY - rightDown.y) < 6) game.tools.cancelRelocate();
    rightDown = null;
  }, capture);
  window.addEventListener('pointercancel', () => { rightDown = null; }, capture);
  const hiddenInput = () => { if (document.hidden) renderNow(); };
  window.addEventListener(
    'keydown',
    (e) => {
      if (e.code === 'Escape') game.tools.cancelRelocate();
      shiftPaused = e.shiftKey;
      if (
        e.code === 'KeyH' &&
        !e.repeat &&
        !e.isComposing &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey &&
        game.phase === 'site' &&
        !game.blockingOverlay &&
        !(
          e.target instanceof HTMLElement &&
          (e.target.isContentEditable || e.target.closest('input,textarea,select'))
        )
      ) {
        const next = !state.settings.hoverMine;
        game.setHoverMine(next);
        bus.emit('toast', {
          textKo: next ? '호버 채굴 켜짐 (곡괭이·드릴)' : '호버 채굴 꺼짐 (좌클릭 채굴)',
          tone: 'info',
        });
      }
    },
    options,
  );
  window.addEventListener(
    'keyup',
    (e) => {
      shiftPaused = e.shiftKey;
    },
    options,
  );
  window.addEventListener(
    'blur',
    () => {
      rightDown = null;
      shiftPaused = false;
      hoverDwellSec = 0;
      game.tools.hovering = false;
    },
    options,
  );
  document.addEventListener('keydown', hiddenInput, options);
  document.addEventListener('click', hiddenInput, options);
  document.addEventListener('visibilitychange', visibility, options);
  window.addEventListener('pageshow', visibility, options);
  window.addEventListener('beforeunload', () => game.save(), options);
  window.addEventListener(
    'pagehide',
    (e) => {
      game.save();
      cancelAnimationFrame(frame);
      if (e.persisted) return;
      events.abort();
      off();
      offUi();
      offEventShown();
      offEventResolved();
      view.dispose();
      audio.dispose();
      renderer.dispose();
      assets.dispose();
    },
    options,
  );
  game.start();
  visibility();
  debug.ready = true;
  document.body.dataset.ready = '1';
}
const app = document.querySelector<HTMLElement>('#app')!;
void boot(app).catch((error) => {
  errors.push(String(error));
  console.error(error);
  app.replaceChildren(el('main', 'boot-error', '현장 단말기를 시작할 수 없습니다. ' + String(error)));
});
