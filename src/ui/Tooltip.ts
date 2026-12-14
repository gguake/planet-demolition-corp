const tips = new WeakMap<HTMLElement, { body: string; title?: string }>();

export function setTooltip(el: HTMLElement, body: string, title?: string) {
  el.removeAttribute('title');
  if (!body) {
    tips.delete(el);
    return;
  }
  if (!el.matches('.tick, .seg, .bar, .meter, .tool-cost, .tool-count, .tool-lock') &&
      !el.closest('button, input, select, a, [tabindex="0"]') && el.tabIndex < 0) el.tabIndex = 0;
  tips.set(el, { body, title });
}

export function tooltipPosition(
  a: Pick<DOMRect, 'top' | 'bottom' | 'left' | 'right'>, w: number, h: number, width: number, height: number,
) {
  const gap = 10, maxX = width - w - gap, maxY = height - h - gap;
  const cx = (a.left + a.right - w) / 2, cy = (a.top + a.bottom - h) / 2;
  const candidates = [
    [cx, a.top - h - gap], [cx, a.bottom + gap], [a.right + gap, cy], [a.left - w - gap, cy],
  ];
  const [x, y] = candidates.find(([x, y], i) =>
    i < 2 ? y >= gap && y <= maxY : x >= gap && x <= maxX) ?? candidates[0];
  return { left: Math.max(gap, Math.min(x, maxX)), top: Math.max(gap, Math.min(y, maxY)) };
}

export function mountTooltip(root: HTMLElement) {
  const tip = document.createElement('aside');
  tip.className = 'ui-tooltip glass';
  tip.id = 'ui-tooltip';
  tip.setAttribute('role', 'tooltip');
  tip.hidden = true;
  const heading = document.createElement('strong'), text = document.createElement('div');
  tip.append(heading, text);
  root.append(tip);
  const controller = new AbortController();
  const options = { capture: true, signal: controller.signal };
  let active: HTMLElement | null = null;
  function hide() {
    active?.removeAttribute('aria-describedby');
    active = null;
    tip.hidden = true;
  }
  function refresh() {
    if (!active) return;
    const content = tips.get(active);
    if (!content || !root.contains(active) || active.closest('[inert]') || !active.getClientRects().length) return hide();
    heading.hidden = !content.title;
    if (heading.textContent !== (content.title ?? '')) heading.textContent = content.title ?? '';
    if (text.textContent !== content.body) text.textContent = content.body;
    tip.hidden = false;
    const a = active.getBoundingClientRect(), w = tip.offsetWidth, h = tip.offsetHeight;
    let { left, top } = tooltipPosition(a, w, h, innerWidth, innerHeight);
    if (active.closest('.toolbar')) {
      const beam = root.querySelector('.beam-mode:not([hidden])')?.getBoundingClientRect();
      if (beam && left < beam.right && left + w > beam.left && top < beam.bottom && top + h > beam.top)
        top = Math.max(10, beam.top - h - 10);
    }
    tip.style.left = left + 'px';
    tip.style.top = top + 'px';
  }
  function target(node: EventTarget | null) {
    for (let n = node instanceof Element ? node : null; n && n !== root; n = n.parentElement)
      if (n instanceof HTMLElement && tips.has(n)) return n;
    return null;
  }
  function show(e: Event) {
    const next = target(e.target);
    if (active === next) return;
    hide();
    active = next;
    active?.setAttribute('aria-describedby', tip.id);
    refresh();
  }
  root.addEventListener('pointerover', e => { if (e.pointerType !== 'touch') show(e); }, options);
  root.addEventListener('pointerout', e => { if (e.pointerType !== 'touch' && active !== target(e.relatedTarget)) hide(); }, options);
  root.addEventListener('focusin', e => {
    if (e.target instanceof HTMLElement && e.target.matches(':focus-visible')) show(e);
  }, options);
  root.addEventListener('focusout', e => { if (active === target(e.target)) hide(); }, options);
  document.addEventListener('pointerdown', e => {
    if (e.pointerType === 'touch' && root.contains(e.target as Node) && target(e.target) !== active) show(e);
    else hide();
  }, options);
  window.addEventListener('blur', hide, options);
  document.addEventListener('scroll', hide, options);
  document.addEventListener('keydown', hide, options);
  window.addEventListener('resize', refresh, options);
  return { refresh, dispose() { controller.abort(); hide(); tip.remove(); } };
}
