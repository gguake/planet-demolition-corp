import { CELESTIAL_BODY_BY_ID, MATERIALS, formatTemp, phaseColorHex, resolvePhase } from '../data/index.ts';
import type { MaterialId, MaterialState } from '../data/index.ts';
import { button, el, hook, readout } from './dom.ts';
import { setTooltip } from './Tooltip.ts';
import { siteKey, type UiState } from './UiStore.ts';

const phaseKo = { solid: '고체', liquid: '액체', gas: '기체', plasma: '플라스마' };

export function makeRemainingLegend() {
  const root = hook(el('aside', 'remaining-legend glass'), 'remaining-legend');
  root.setAttribute('aria-label', '잔존 블럭 범례');
  const total = hook(el('strong'), 'remaining-total');
  const list = el('ul');
  list.id = 'remaining-materials';
  const toggle = button('잔존 블럭', () => {
    list.hidden = !list.hidden;
    toggle.setAttribute('aria-expanded', String(!list.hidden));
  }, 'remaining-summary');
  toggle.setAttribute('aria-controls', list.id);
  toggle.setAttribute('aria-expanded', 'true');
  toggle.append(total);
  root.append(toggle, list);

  const phases = new Map<MaterialId, MaterialState>();
  const rows = new Map<MaterialId, HTMLLIElement>();
  let key = '', signature = '';
  return {
    root,
    update({ site }: UiState) {
      const nextKey = siteKey(site);
      if (nextKey !== key) {
        key = nextKey;
        phases.clear();
        signature = '';
        list.hidden = false;
        toggle.setAttribute('aria-expanded', 'true');
      }
      root.hidden = !site || site.progress < 0.5 || !site.remainingVoxels;
      if (!site) return;
      // Track site-wide phase hysteresis even before the legend becomes visible.
      const materials = MATERIALS.filter(m => site.composition[m.id]);
      for (const m of materials)
        phases.set(m.id, resolvePhase(m, phases.get(m.id) ?? null, site.tempK, false));
      if (root.hidden) return;
      const next = materials.map(m => m.id + ':' + site.composition[m.id] + ':' + phases.get(m.id)).join('|');
      if (signature === next) return;
      signature = next;
      const remaining = site.remainingVoxels;
      readout(total, remaining, remaining.toLocaleString('ko-KR') + '칸');
      const palette = CELESTIAL_BODY_BY_ID[site.templateId].paletteOverrides;
      for (const [id, row] of rows) {
        if (site.composition[id]) continue;
        row.remove();
        rows.delete(id);
      }
      // Stable sort keeps equal counts in catalog order.
      materials.sort((a, b) => site.composition[b.id]! - site.composition[a.id]!);
      materials.forEach((m, index) => {
        let row = rows.get(m.id);
        if (!row) {
          row = el('li');
          row.dataset.material = m.id;
          row.append(el('i', 'voxel-swatch'), el('span', '', m.nameKo), el('b'));
          rows.set(m.id, row);
        }
        if (list.children[index] !== row) list.insertBefore(row, list.children[index] ?? null);
        const count = site.composition[m.id]!, phase = phases.get(m.id)!;
        (row.firstElementChild as HTMLElement).style.backgroundColor = phaseColorHex(m, phase, palette?.[m.id]);
        readout(row.lastElementChild as HTMLElement, count, count.toLocaleString('ko-KR') + '칸');
        const freeze = m.requiresFreeze && phase !== 'solid' && m.freezingPointK !== null
          ? '\n채굴 전 동결 필요 · ' + formatTemp(m.freezingPointK) : '';
        setTooltip(row, '잔존 비중 ' + (100 * count / remaining).toFixed(1) + '% · 현장 온도 기준 ' +
          phaseKo[phase] + freeze, m.nameKo + ' (' + m.formula + ')');
      });
    },
  };
}
