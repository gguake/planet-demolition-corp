import type { Game } from '../core/Game.ts';
import type { Renderer } from '../render/Renderer.ts';
import { MAX_SPEECH_BUBBLES, SPEECH_BUBBLE_DURATION_SEC } from '../data/index.ts';
import { el } from './dom.ts';
export function speechBubbles(game: Game, renderer: Renderer) {
  const root = el('div', 'world-labels'),
    bubbles = new Map<number, { node: HTMLElement; end: number }>();
  const remove = (id: number) => {
    bubbles.get(id)?.node.remove();
    bubbles.delete(id);
  };
  const clear = () => {
    root.replaceChildren();
    bubbles.clear();
  };
  const off = [
    game.bus.on('phase:changed', clear),
    game.bus.on('speech', ({ entityId, textKo }) => {
      if (!game.site) return;
      remove(entityId);
      if (bubbles.size >= MAX_SPEECH_BUBBLES) remove(bubbles.keys().next().value!);
      const node = el('span', 'bubble', textKo);
      root.append(node);
      bubbles.set(entityId, { node, end: game.site.elapsedSec + SPEECH_BUBBLE_DURATION_SEC });
    }),
  ];
  return {
    root,
    dispose: () => off.forEach((f) => f()),
    update() {
      if (!bubbles.size) return;
      const hud = document.querySelector('.hud')?.getBoundingClientRect();
      const drawer = document.querySelector('.drawer[data-open="true"]')?.getBoundingClientRect();
      const toolbar = document.querySelector('.toolbar')?.getBoundingClientRect();
      const left = 8,
        right = (drawer?.left ?? innerWidth) - 8;
      const top = (hud?.bottom ?? 0) + 8,
        bottom = (toolbar?.top ?? innerHeight) - 8;
      const placed: Array<{ x: number; y: number; w: number; h: number }> = [];
      const cam = renderer.rig.camera.position, wide = !!game.site?.grid.sparse;
      for (const [id, b] of bubbles) {
        const e = game.entities?.get(id);
        if (!e || !game.site || b.end <= game.site.elapsedSec) {
          remove(id);
          continue;
        }
        const p = renderer.worldToScreen({ x: e.pos.x + e.up.x, y: e.pos.y + e.up.y, z: e.pos.z + e.up.z });
        const c = game.site.gravityCenterAt(e.pos);
        const facing =
          (e.pos.x - c.x) * (cam.x - e.pos.x) +
          (e.pos.y - c.y) * (cam.y - e.pos.y) +
          (e.pos.z - c.z) * (cam.z - e.pos.z);
        // From the system view a bubble is larger than the planet under it.
        const tooFar = wide && Math.hypot(cam.x - e.pos.x, cam.y - e.pos.y, cam.z - e.pos.z) > 90;
        b.node.hidden = !p.visible || facing < 0 || right <= left || tooFar;
        if (b.node.hidden) continue;
        b.node.style.maxWidth = Math.min(205, right - left) + 'px';
        const w = b.node.offsetWidth,
          h = b.node.offsetHeight;
        const x = Math.max(left, Math.min(right - w, p.x - w / 2));
        const preferred = Math.max(top, Math.min(bottom - h, p.y - h - 9));
        const candidates = [preferred, ...placed.flatMap((r) => [r.y - h - 12, r.y + r.h + 12])];
        const y = candidates
          .sort((a, b) => Math.abs(a - preferred) - Math.abs(b - preferred))
          .find(
            (y) =>
              y >= top &&
              y + h <= bottom &&
              placed.every(
                (r) => x + w + 6 <= r.x || r.x + r.w + 6 <= x || y + h + 12 <= r.y || r.y + r.h + 12 <= y,
              ),
          );
        if (y === undefined) {
          b.node.hidden = true;
          continue;
        }
        placed.push({ x, y, w, h });
        b.node.dataset.below = String(y > p.y);
        b.node.style.left = x + 'px';
        b.node.style.top = y + 'px';
        b.node.style.setProperty('--tail', Math.max(6, Math.min(w - 10, p.x - x)) + 'px');
      }
    },
  };
}
