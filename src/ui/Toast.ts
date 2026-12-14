import type { Game } from '../core/Game.ts';
import { el, hook } from './dom.ts';
export function makeToasts(game: Game) {
  const root = el('div', 'toasts'),
    chain = el('strong', 'chain-banner'),
    timers = new Set<number>();
  chain.hidden = true;
  root.setAttribute('aria-live', 'polite');
  function later(fn: () => void, ms: number) {
    const id = window.setTimeout(() => {
      timers.delete(id);
      fn();
    }, ms);
    timers.add(id);
    return id;
  }
  let chainTimer = 0;
  const off = [
    game.bus.on('toast', ({ textKo, tone, medalId }) => {
      if (root.lastElementChild?.textContent === textKo) return;
      const n = hook(el('div', 'toast ' + tone, textKo), 'toast');
      if (medalId) n.dataset.medal = medalId;
      root.append(n);
      if (root.childElementCount > 3) root.firstElementChild?.remove();
      later(() => n.remove(), 3200);
    }),
    game.bus.on('explosion', ({ chainDepth }) => {
      if (chainDepth < 1) return;
      chain.hidden = false;
      chain.textContent = chainDepth + '연쇄 폭발!';
      clearTimeout(chainTimer);
      timers.delete(chainTimer);
      chainTimer = later(() => (chain.hidden = true), 1600);
    }),
    game.bus.on('phase:changed', () => {
      chain.hidden = true;
      for (const node of root.querySelectorAll(':scope > :not([data-medal])')) node.remove();
    }),
  ];
  return {
    root,
    chain,
    dispose() {
      off.forEach((f) => f());
      timers.forEach(clearTimeout);
    },
  };
}
