import type { Game } from '../core/Game.ts';
import type { Renderer } from '../render/Renderer.ts';
import type { Site } from '../world/Site.ts';
import { button, el, hook, put, stateButton } from './dom.ts';

const RANK = { star: 0, planet: 1, mega: 2, natural: 3, belt: 4 } as const;
/** The overview occupies slot -1, so even a fully cleared system has a destination. */
export function nextFocusSlot(site: Site, order: readonly number[], at: number, step: 1 | -1) {
  const n = order.length + 1;
  let slot = at;
  do {
    slot = (slot + 1 + step + n) % n - 1;
  } while (slot >= 0 && site.zoneClearance(order[slot]) >= 1);
  return slot;
}

export function makeFocusBar(game: Game, renderer: Renderer) {
  const root = hook(el('nav', 'focus-bar glass'), 'focus-bar');
  root.setAttribute('aria-label', '천체 바로 가기');
  root.hidden = true;
  let site: Site | null = null, order: number[] = [], at = -1;
  let pills: { node: HTMLButtonElement; pct: HTMLElement; zone: number }[] = [];
  function mark(slot: number) {
    at = slot;
    pills.forEach((p, i) => stateButton(p.node, i === slot + 1));
  }
  function go(slot: number) {
    if (!site) return;
    if (slot < 0) renderer.rig.overview();
    else {
      const { center, radius } = site.zoneFocus(order[slot]);
      renderer.rig.focus(center, radius);
    }
    mark(slot);
    pills[slot + 1]?.node.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }
  function build(next: Site | null) {
    site = next;
    at = -1;
    const zones = next?.meta.zones ?? [];
    order = zones.map((_, i) => i).sort((a, b) => RANK[zones[a].kind] - RANK[zones[b].kind] || a - b);
    pills = [-1, ...order].map((zone, i) => {
      const node = button(zone < 0 ? '전체' : zones[zone].nameKo, () => go(i - 1), 'focus-pill');
      const pct = el('small', 'focus-pct');
      if (zone >= 0) node.dataset.kind = zones[zone].kind;
      node.append(pct);
      return { node, pct, zone };
    });
    root.replaceChildren(...pills.map((p) => p.node));
    mark(-1);
  }
  return {
    root,
    update() {
      if (game.site !== site) build(game.site);
      root.hidden = order.length < 2;
      if (!site || root.hidden) return;
      if (renderer.rig.overviewing && at >= 0) mark(-1); // R reset
      for (const p of pills) {
        const done = p.zone < 0 ? site.progress() : site.zoneClearance(p.zone);
        put(p.pct, Math.floor(100 * done) + '%');
        p.node.dataset.done = String(p.zone >= 0 && done >= 1);
      }
    },
    /** Cleared landmarks are skipped; the overview stays in the cycle. */
    cycle(step: 1 | -1) {
      if (!site || root.hidden) return false;
      go(nextFocusSlot(site, order, at, step));
      return true;
    },
  };
}
