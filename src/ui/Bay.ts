import { formatTemp, resolveAlienComfortTemp, MIN_TEMPERATURE_K, getAlienTrait, getTool, formatCredits, speciesStackKey, UI_TEXT } from '../data/index.ts';
import { baySlots, fusionCost } from '../core/GameState.ts';
import type { Game } from '../core/Game.ts';
import type { UiState } from './UiStore.ts';
import { el, chip, button, hook, meter, metric } from './dom.ts';
export function makeBay(game: Game, s: UiState, cycle: (step: number) => void) {
  const root = hook(el('section', 'drawer-body'), 'bay'),
    capacity = meter('bay-capacity');
  capacity.set(s.bay.used / s.bay.capacity);
  root.append(metric('격리 구획', s.bay.used + ' / ' + s.bay.capacity), capacity.track);
  const fusion = el('section', 'inventory-card fusion');
  const canFuse = s.license.level >= getTool('abduction_beam').unlockLicenseLevel;
  if (canFuse) root.append(fusion);
  if (!s.bay.stacks.length)
    root.append(el('p', 'empty', UI_TEXT.bayEmpty + ' · 납치 광선으로 토착 생물을 수용하십시오.'));
  if (s.bay.stacks.length > 1) {
    const nav = el('nav', 'chips');
    nav.append(button('이전 종 · Shift+Q', () => cycle(-1), 'minor'),
      button('다음 종 · Q', () => cycle(1), 'minor'));
    root.append(nav);
  }
  for (const stack of s.bay.stacks) {
    const key = speciesStackKey(stack.primary, stack.secondary),
      trait = getAlienTrait(stack.primary);
    const comfort = resolveAlienComfortTemp(stack.secondary ? [stack.primary, stack.secondary] : [stack.primary],
      0, 'deployed', MIN_TEMPERATURE_K);
    const row = hook(el('article', 'inventory-card'), 'bay-stack');
    row.dataset.key = key;
    row.dataset.selected = String(key === s.bay.selectedKey);
    const badges = el('div', 'chips');
    badges.append(chip(trait.nameKo, trait.colorHex));
    if (stack.secondary) {
      const t = getAlienTrait(stack.secondary);
      badges.append(chip(t.nameKo, t.colorHex));
    }
    const deploy = button(
      '행성에 투하',
      () => {
        if (!game.selectTool('abduction_beam')) return;
        game.selectBayStack(key);
        game.setAbductionMode('deploy');
        game.openModal(null);
      },
      'minor',
    );
    deploy.disabled = !s.site || s.license.level < getTool('abduction_beam').unlockLicenseLevel;
    row.append(
      metric(stack.nameKo, '×' + stack.count),
      badges,
      el('p', '', trait.utilityKo),
      el('small', 'cyan', '작업복 적정 온도 ' + formatTemp(comfort.acclMinK) + ' ~ ' + formatTemp(comfort.acclMaxK)
        + (comfort.thermalExemptCold ? ' · 저온 면제' : '') + (comfort.thermalExemptHeat ? ' · 고온 면제' : '')),
      el('small', 'muted', '추천 조합 · ' + trait.comboWith.map((t) => getAlienTrait(t).nameKo).join(' / ')),
      deploy,
    );
    root.append(row);
  }
  const singles = s.bay.stacks.filter(stack => !stack.secondary && stack.count > 0);
  if (!canFuse) return { root, update: () => {} };
  fusion.append(el('h3', '', '유전자 병합'));

  if (singles.length < 2) {
    fusion.append(el('p', 'muted', '서로 다른 단일 특성 종이 두 종류 이상 필요합니다.'));
    return { root, update: () => {} };
  }
  const select = (label: string) => {
    const input = el('select');
    input.setAttribute('aria-label', label);
    singles.forEach(stack => input.add(new Option(stack.nameKo, speciesStackKey(stack.primary, null))));
    return input;
  };
  const a = select('첫 번째 종'), b = select('두 번째 종');
  const preview = el('p');
  let latest = s;
  const merge = button('병합', () => game.fuseAliens(a.value, b.value), 'minor', 'fuse');
  function update(st: UiState) {
    latest = st;
    const cost = fusionCost(st.license.level);
    const left = singles[a.selectedIndex], right = singles[b.selectedIndex];
    const slots = st.bay.used - baySlots(left) - baySlots(right) + baySlots({ primary: left.primary, secondary: right.primary });
    const reason = left.primary === right.primary ? '같은 특성' : slots > st.bay.capacity ? '구획 부족' :
      cost > st.credits ? '잔액 부족' : '';
    merge.disabled = !!reason;
    preview.textContent = left.nameKo + '·' + right.nameKo + ' · ' + getAlienTrait(left.primary).nameKo + ' / '
      + getAlienTrait(right.primary).nameKo + ' · ' + formatCredits(cost) + ' Cr · 구획 ' + st.bay.used + ' → ' + slots + '/' + st.bay.capacity + (reason ? ' · ' + reason : '');
  }
  function compatible() {
    for (const opt of b.options) opt.disabled = opt.value === a.value;
    if (a.value === b.value) b.selectedIndex = a.selectedIndex === 0 ? 1 : 0;
    update(latest);
  }
  a.onchange = compatible;
  b.onchange = () => update(latest);
  compatible();
  fusion.append(a, b, preview, merge);
  return { root, update };
}
