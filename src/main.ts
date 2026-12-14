import './ui/styles.css';
import { Game } from './core/Game.ts';
import { EventBus } from './core/EventBus.ts';
import { SaveSystem } from './core/SaveSystem.ts';
import { AudioManager } from './audio/AudioManager.ts';
import { LOADING_TIPS, UI_TEXT } from './data/index.ts';
import { installGameDebug } from './debug/GameDebug.ts';
import { AssetLoader } from './render/AssetLoader.ts';
import { entityPose } from './render/EntityRenderer.ts';
import { Renderer } from './render/Renderer.ts';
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
  const state = SaveSystem.load(),
    renderer = new Renderer(canvas, assets),
    bus = new EventBus();
  const game = new Game(state, bus, Math.random, true);
  const audio = new AudioManager(
    bus,
    () => state.settings,
    (i) => game.site?.grid.materialDef(i)?.id,
  );
  const store = new UiStore(game);
  const view = mountUi(ui, game, store, assets, renderer, audio);
  const off = bus.on('phase:changed', () => {
    renderer.setSite(game.site);
    if (game.site) bus.emit('tool:selected', { toolId: game.tools.selected });
    renderNow();
  });
  const offUi = bus.on('ui:changed', () => renderNow());
  const debug = installGameDebug(game, renderer, assets, errors, () => store.getState(), renderNow);
  renderer.rig.onToolDown = (p) => {
    if (game.blockingOverlay) return;
    game.camera = renderer.cameraData();
    game.pick = p;
    game.tools.pointerDown(p);
  };
  renderer.rig.onToolUp = () => game.tools.pointerUp();
  renderer.rig.onInput = () => {
    if (document.hidden) renderNow();
  };
  function renderNow(dt = 0) {
    renderer.rig.update(Math.min(dt, 0.1));
    game.camera = renderer.cameraData();
    const pointer = renderer.rig.pointer;
    game.pick = pointer && !game.blockingOverlay ? renderer.pick(pointer.x, pointer.y) : null;
    if (dt > 0) game.update(dt);
    renderer.reducedMotion = state.settings.reducedMotion;
    renderer.setEntities(
      game.entities?.all().map((e) => entityPose(e, game.site!, state.settings.reducedMotion)) ?? [],
    );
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
    last = performance.now();
    if (document.hidden) {
      game.save();
      renderNow();
    } else frame = requestAnimationFrame(draw);
  }
  const events = new AbortController(),
    options = { signal: events.signal };
  const hiddenInput = () => { if (document.hidden) renderNow(); };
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
