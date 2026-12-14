import { setTooltip } from './Tooltip.ts';
import type { ContractModifierId } from '../data/index.ts';
import { CONTRACT_MODIFIER_BY_ID, formatCredits } from '../data/index.ts';

export function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = '') {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text) n.textContent = text;
  return n;
}
export function hook<T extends HTMLElement>(n: T, name: string) {
  n.dataset.ui = name;
  return n;
}
export function button(label: string, action: () => void, cls = '', ui?: string) {
  const b = el('button', cls, label);
  b.type = 'button';
  b.onclick = action;
  if (ui) hook(b, ui);
  return b;
}
export function put(n: HTMLElement, value: string) {
  if (n.textContent !== value) n.textContent = value;
}
export function readout(n: HTMLElement, number: number, label: string) {
  if (n.dataset.value !== String(number)) n.dataset.value = String(number);
  put(n, label);
}
export function picture(src: string, cls: string, alt = '') {
  const img = el('img', cls);
  img.src = src;
  img.alt = alt;
  return img;
}
export function seconds(s: number) {
  const n = Math.max(0, Math.floor(s));
  return Math.floor(n / 60) + '분 ' + (n % 60) + '초';
}
export function chip(label: string, color?: string) {
  const n = el('span', 'chip', label);
  if (color) n.style.color = color;
  return n;
}
export function modifierChip(id: ContractModifierId) {
  const m = CONTRACT_MODIFIER_BY_ID[id];
  const badge = chip(m.glyph + ' ' + m.nameKo, m.positive ? '#9ce2cc' : '#ffc48c');
  setTooltip(badge, m.descKo + '\n※ 계약 수주 시 자동 적용되며 철거 완료 정산서에 반영됩니다.',
    m.glyph + ' ' + m.nameKo + (m.positive ? ' (유리 특약)' : ' (가중 특약)'));
  badge.tabIndex = 0;
  return badge;
}
export function metric(label: string, value: string) {
  const row = el('div', 'metric');
  row.append(el('span', '', label), el('strong', '', value));
  return row;
}
export function meter(cls = '') {
  const track = el('div', 'meter ' + cls),
    fill = el('i');
  track.append(fill);
  return {
    track,
    fill,
    set(ratio: number) {
      fill.style.transform = 'scaleX(' + Math.max(0, Math.min(1, ratio)) + ')';
    },
  };
}
export function sheet(title: string, subtitle: string, cls = '') {
  const article = el('article', 'sheet ' + cls),
    head = el('header', 'sheet-head'),
    titleNode = el('h1', '', title);
  head.append(el('small', 'eyebrow', subtitle), titleNode);
  article.append(head);
  return article;
}
export function stateButton(n: HTMLButtonElement, active: boolean) {
  n.setAttribute('aria-pressed', String(active));
}
/** Per-tick lasers and surge trades can cost fractional credits. */
export function priceLabel(n: number) {
  if (n >= 100) return formatCredits(Math.round(n));
  return Number.isInteger(n) ? formatCredits(n) : n.toLocaleString('ko-KR', { maximumFractionDigits: 2 });
}
