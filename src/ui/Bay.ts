import { EVOLVED, evolvedName, evolvedPair, BIO_TOO_SMALL, BIO_TOO_BIG } from '../data/aliens.ts';
import { COSMIC_ENTITIES, isEntityId } from '../data/cosmicEntities.ts';
import { evolutionPrice } from '../data/bio.ts';
import { getMaxTierForLicense } from '../data/index.ts';
import type { CosmicTier } from '../data/index.ts';
import { stateButton } from './dom.ts';
import { consignment } from '../data/bio.ts';
import { formatTemp, resolveAlienComfortTemp, MIN_TEMPERATURE_K, getAlienTrait, getTool, formatCredits, speciesStackKey, UI_TEXT } from '../data/index.ts';
import { bayKey, baySlots, fusionCost } from '../core/GameState.ts';
import type { Game } from '../core/Game.ts';
import type { UiState } from './UiStore.ts';
import { el, chip, button, hook, meter, metric } from './dom.ts';
export function makeBay(game: Game, s: UiState, cycle: (step: number) => void) {
  const root = hook(el('section', 'drawer-body'), 'bay'),
    capacity = meter('bay-capacity');
  capacity.set(s.bay.used / s.bay.capacity);
  root.append(metric('격리 구획', s.bay.used + ' / ' + s.bay.capacity), capacity.track);
  if (s.bay.deployLimit) root.append(metric('파견 인력',s.bay.deployed+' / '+s.bay.deployLimit+' · 귀환 예약 '+s.bay.reserved+'구획'));
  const undo = button('', () => game.undoSale(), 'minor');
  const updateSale = () => {
    const sale = game.state.lastSale, sec = sale ? Math.max(0, Math.ceil((sale.expires - Date.now()) / 1000)) : 0;
    undo.hidden = !sec;
    undo.disabled = !sale || game.state.credits < sale.amount ||
      sale.stack.count * baySlots(sale.stack) > (game.entities?.freeBerths ?? game.state.bayCapacity - game.state.bayUsed);
    undo.textContent = '방금 분양 취소 (' + sec + '초)';
  };
  const tabNames = ['보관 · 방출','유전자 병합','광역 적응 허가','위탁 분양'];
  const panels = tabNames.map(() => el('section','bay-panel'));
  const [storage,fusion,permits,market] = panels, tabs = el('nav','chips');
  const controls = tabNames.map((label,i) => button(label,() => show(i),'filter'));
  function show(i: number) {
    game.bayTab = i;
    panels.forEach((panel,k) => { panel.hidden = k !== i; stateButton(controls[k],k === i); });
  }
  tabs.append(...controls);
  root.append(tabs,...panels);
  market.append(undo);
  show(game.bayTab);
  const canFuse = s.license.level >= getTool('abduction_beam').unlockLicenseLevel;
  if (!canFuse) fusion.append(el('p','muted','면허 3급부터 유전자 병합 신청이 가능합니다.'));
  if (!s.bay.stacks.length) for (const panel of [storage,market]) panel.append(el('p','empty',UI_TEXT.bayEmpty));
  if (!s.bay.stacks.some(b => b.form === 'base')) permits.append(el('p','muted','허가를 신청할 재래종이 없습니다.'));
  if (s.bay.stacks.length > 1) {
    const nav = el('nav','chips');
    nav.append(button('이전 종 · Shift+Q', () => cycle(-1),'minor'),button('다음 종 · Q', () => cycle(1),'minor'));
    storage.append(nav);
  }
  const updatePermit: (() => void)[] = [];
  const ark = s.cosmicTools.includes('cosmic_menagerie');
  const cosmic = (s.site?.tier ?? getMaxTierForLicense(s.license.level)) >= 6;
  const refresh = () => { updateSale(); updatePermit.forEach(fn => fn()); };
  for (const stack of s.bay.stacks) {
    const key = bayKey(stack),
      trait = getAlienTrait(stack.primary);
    const comfort = resolveAlienComfortTemp(stack.secondary ? [stack.primary, stack.secondary] : [stack.primary],
      0, 'deployed', MIN_TEMPERATURE_K);
    const row = hook(el('article', 'inventory-card'), 'bay-stack');
    row.dataset.key = key;
    row.dataset.selected = String(key === s.bay.selectedKey);
    const badges = el('div', 'chips');
    const form = stack.form, def = isEntityId(stack.entityId) ? COSMIC_ENTITIES[stack.entityId] : null;
    badges.append(chip(form === 'cosmic' ? '신고대상 거대존재' : form === 'evolved' ? '광역종' : '재래종'),
      chip('구획 ' + baySlots(stack)),chip('출신 ' + stack.originTier + '등급'));
    const reason = cosmic && form === 'base' ? BIO_TOO_SMALL : !cosmic && form !== 'base' ? BIO_TOO_BIG :
      cosmic && !ark ? '광역 생태 검역 방주 도입 필요' :
      cosmic && s.site && s.bay.deployed >= s.bay.deployLimit ? '현장 파견 정원을 초과했습니다.' :
      isEntityId(stack.entityId) && (game.entities?.ecology?.effect(stack.entityId) ?? 0) > 1 ? '같은 거대존재는 2체까지 파견할 수 있습니다.' : !s.site ? '수주 후 방출 가능' : !canFuse ? '면허 3급 필요' : '';
    const deploy = button('현장 방출',() => {
      if (!game.selectTool(cosmic ? 'cosmic_menagerie' : 'abduction_beam')) return;
      game.selectBayStack(key);
      game.setAbductionMode('deploy');
      game.openModal(null);
    },'minor');
    deploy.disabled = !!reason;
    const dual = evolvedPair(stack.primary,stack.secondary);
    const utility = [stack.primary,stack.secondary].flatMap(t => t ? [EVOLVED[t].evolvedUtilityKo] : []).join(' ');
    row.append(metric(stack.nameKo,'×'+stack.count),badges,el('p','',def?.deployedDescKo ??
      (form === 'evolved' ? utility : trait.utilityKo)),deploy);
    if (form === 'base') {
      row.append(el('small','cyan','작업복 적정 온도 ' + formatTemp(comfort.acclMinK) + ' ~ ' + formatTemp(comfort.acclMaxK)),
        el('small','muted','추천 조합 · '+trait.comboWith.map(t => getAlienTrait(t).nameKo).join(' / ')));
      const cost = evolutionPrice(Math.max(6, getMaxTierForLicense(s.license.level)) as CosmicTier, !!stack.secondary);
      const permit = el('article','inventory-card');
      const apply = button('허가 신청 · '+formatCredits(cost.credits)+' Cr',() => game.evolveAlien(key),'primary');
      const why = el('small','muted');
      const check = () => {
        const msg = stack.locked ? '잠금 해제 필요' : !ark ? '면허 11급 및 광역 생태 검역 방주 필요' :
          game.state.credits < cost.credits ? '잔액 부족' :
          game.state.resources.carbon < cost.carbon || game.state.resources.exotic < cost.exotic ? '규격 자원 부족' : '';
        apply.disabled = !!msg;
        why.textContent = msg;
      };
      check();
      updatePermit.push(check);
      permit.append(el('b','',stack.nameKo+' → '+evolvedName(stack.primary,stack.secondary)),
        el('p','',utility),el('small','cyan','탄소 '+cost.carbon+' · 특수 '+cost.exotic), apply,why);
      if (dual) permit.append(el('p','cyan',dual.effectKo));
      permits.append(permit);
    } else if (dual) row.append(el('small','cyan',dual.effectKo));
    if (reason) row.append(el('small','muted',reason));
    const lock = () => button(stack.locked ? '잠금 해제' : '잠금', () => game.setStackLock(key,!stack.locked),'minor');
    row.append(lock());
    storage.append(row);
    const sale = consignment(stack);
    const sell = (n: number) => {
      if ((stack.secondary || stack.form === 'cosmic') && !window.confirm(sale.venue + ' · ' + stack.nameKo + ' ×' + n + ' · ' + formatCredits(sale.price * n) + ' Cr')) return;
      game.sellAlien(key, n);
    };
    const single = button('1마리 · ' + formatCredits(sale.price) + ' Cr', () => sell(1), 'minor');
    const all = button('전량 · ' + formatCredits(sale.price * stack.count) + ' Cr', () => sell(stack.count), 'minor');
    single.disabled = all.disabled = stack.locked;
    const offer = el('article','inventory-card');
    offer.append(metric(stack.nameKo,'×'+stack.count),el('h4','',sale.venue),single,all,lock(),el('small','muted',sale.receipt));
    market.append(offer);
  }
  refresh();
  const singles = s.bay.stacks.filter(stack => !stack.locked && stack.form === 'base' && !stack.secondary && stack.count > 0);
  if (!canFuse) return { root, update: refresh };
  fusion.append(el('h3', '', '유전자 병합'));

  if (singles.length < 2) {
    fusion.append(el('p', 'muted', '서로 다른 단일 특성 종이 두 종류 이상 필요합니다.'));
    return { root, update: refresh };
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
    refresh();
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
