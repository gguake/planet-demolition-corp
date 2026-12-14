import type { Game } from '../core/Game.ts';
import type { UiState } from './UiStore.ts';
import { EVENT_AUTO_DISMISS_SEC } from '../data/index.ts';
import { button, el, hook, meter } from './dom.ts';
export function makeEventPopup(game: Game) {
  const root = hook(el('aside', 'popup glass'), 'popup'),
    bar = meter('countdown');
  let last = '';
  return {
    root,
    update(s: UiState) {
      const p = s.popup;
      root.hidden = !p || !s.site;
      if (!p) {
        last = '';
        return;
      }
      if (last !== p.event.id) {
        last = root.dataset.event = p.event.id;
        root.replaceChildren(
          el('small', 'eyebrow', '수신 전보  /  ' + p.event.senderKo),
          el('h3', '', p.event.titleKo),
          el('p', '', p.event.bodyKo),
        );
        p.event.choices.forEach((c, i) => {
          const b = button(c.labelKo, () => game.chooseEvent(i as 0 | 1), 'minor', 'popup-choice');
          b.dataset.choice = String(i);
          root.append(b);
        });
        root.append(bar.track);
      }
      bar.set(p.remainingSec / EVENT_AUTO_DISMISS_SEC);
    },
  };
}
