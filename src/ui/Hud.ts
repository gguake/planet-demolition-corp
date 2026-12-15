import { COSMIC_ENTITIES } from '../data/cosmicEntities.ts';
import type { Game } from '../core/Game.ts';
import type { Renderer } from '../render/Renderer.ts';

import { setTooltip } from './Tooltip.ts';
import {
  COSMIC_TIERS, LICENSE_LEVELS, CELESTIAL_BODY_BY_ID,
  CATEGORY_INFO,
  MATERIAL_CATEGORIES,
  RANK_BY_ID,
  MATERIALS,
  RESOURCE_RESALE_MULT,
  UI_TEXT,
  formatCredits,
  formatTemp,
  getPriceIndexForLicense,
  getResourceExchangePrice,
  MIN_TEMPERATURE_K,
  THAW_HYSTERESIS,
} from '../data/index.ts';
import { siteKey, type UiState } from './UiStore.ts';
import { el, hook, button, put, readout, modifierChip, picture, meter, priceLabel, seconds } from './dom.ts';
import { icon } from './icons.ts';
import { resourceIcon } from './media.ts';

export function makeHud(logo: string, open: (name: string) => void) {
  const root = el('header', 'hud glass'),
    brand = el('div', 'brand'),
    target = el('b', 'target'),
    code = el('small', 'code'),
    native = el('small', 'native', '토착종');
  const identity = el('div'),
    line = el('div', 'row');
  line.append(target, code, native);
  const modifiers = el('div', 'chips modifier-chips');
  identity.append(el('h2', '', UI_TEXT.gameTitle), line, modifiers);
  brand.append(picture(logo, 'badge'), identity);
  const progress = hook(el('b'), 'hud-progress'),
    temp = hook(el('b'), 'hud-temp'),
    timer = hook(el('small'), 'hud-timer');
  const completion = meter('completion'),
    heat = meter('heat'),
    ticks = el('div', 'ticks');
  const lock = button('', () => open('dyson'), 'horizon');
  lock.append(icon('lock'), ' 블랙홀');
  const warning = el('small', 'cmb', UI_TEXT.belowCmbWarning);
  const progressBox = el('div', 'instrument'),
    heatBox = el('div', 'instrument');
  const pLine = el('div', 'row'),
    tLine = el('div', 'row');
  pLine.append(el('span', '', UI_TEXT.progress), progress, lock, timer);
  const thresholds = el('details', 'thermal-legend'),
    summary = el('summary', '', UI_TEXT.thermalLegendSummary),
    list = el('div', 'legend-list');
  thresholds.append(summary, list);
  tLine.append(el('span', '', UI_TEXT.temperature), temp, thresholds);
  heat.track.append(ticks);
  const guidance = el('p', 'freeze-guidance');
  heatBox.append(tLine, heat.track, warning);
  setTooltip(warning, '현재 현장 온도가 우주 평균 배경 온도보다 낮습니다.\n열역학 제2법칙 위반 과태료 고지 대상이나 단속반 인력 부족으로 작업은 정상 진행됩니다.',
    '우주배경복사(2.725 K) 미만');
  warning.textContent = 'CMB 미만';
  progressBox.append(pLine, completion.track);
  const account = el('div', 'account'),
    credits = hook(el('b', 'money'), 'hud-credits'),
    license = hook(el('small'), 'hud-license'),
    xp = meter('xp'),
    surge = el('small', 'surge');
  account.append(credits, license, xp.track, surge);
  const nav = el('nav', 'hud-nav');
  const badge = el('span', 'medal-count');
  const prestige = button('법인 분사', () => open('prestige'));
  prestige.prepend(icon('prestige'));
  for (const [key, label] of [
    ['board', '계약'],
    ['guide', '은하 도감'],
    ['settings', '설정'],
    ['exit', '포기'],
  ] as const) {
    const b = button(label, () => open(key));
    b.prepend(icon(key));
    if (key === 'guide') b.append(badge);
    if (key === 'exit') hook(b, 'abandon');
    nav.append(b);
  }
  const mute = button('', () => open('mute'), 'mute');
  mute.append(icon('sound'), icon('mute'));
  nav.append(prestige, mute);
  root.append(brand, progressBox, heatBox, account, nav);
  const resourceBar = hook(el('aside', 'resource-bar glass'), 'hud-resources');
  resourceBar.setAttribute('aria-label', '보유 특수 자원 현황');
  const resourceItems = MATERIAL_CATEGORIES.map((category) => {
    const info = CATEGORY_INFO[category];
    const pill = button('', () => open('market'), 'res-pill');
    pill.dataset.category = category;
    pill.style.setProperty('--res-color', info.colorHex);
    const amount = el('b', 'res-qty', '0');
    const surgeMark = el('i', 'res-surge-dot', '×1.5');
    surgeMark.hidden = true;
    pill.append(resourceIcon(category, 'res-icon'), el('span', 'res-name', info.nameKo.split(' ')[0]), amount, surgeMark);
    resourceBar.append(pill);
    return { category, info, pill, amount, surgeMark };
  });
  let lastId = '';
  let tickPassed: boolean[] = [];
  return {
    root,
    resourceBar,
    guidance,
    update(s: UiState) {
      const priceIndex = getPriceIndexForLicense(s.license.level);
      for (const item of resourceItems) {
        const owned = Math.floor(s.resources[item.category]);
        const surging = s.market.category === item.category;
        const buyPrice = Math.round(getResourceExchangePrice(item.category, priceIndex) * (surging ? 1.5 : 1));
        const sellPrice = buyPrice * RESOURCE_RESALE_MULT;
        item.pill.dataset.empty = String(owned === 0);
        item.pill.dataset.surge = String(surging);
        item.surgeMark.hidden = !surging;
        readout(item.amount, owned, formatCredits(owned));
        setTooltip(
          item.pill,
          item.info.descKo +
            '\n보유량: ' +
            owned.toLocaleString('ko-KR') +
            '개' +
            '\n거래소 시세: 구매 ' +
            priceLabel(buyPrice) +
            ' Cr / 매각 ' +
            priceLabel(sellPrice) +
            ' Cr' +
            (surging ? '\n※ 현재 시세 ×1.5 급등 중! (' + Math.ceil(s.market.remainingSec) + '초 남음)' : '') +
            '\n클릭하면 자원 시장을 엽니다.',
          item.info.nameKo,
        );
      }
      const site = s.site;
      root.hidden = !site;
      if (!site) {
        guidance.hidden = true;
        return;
      }
      prestige.hidden = s.license.level < 10 && s.prestige === 0;
      badge.hidden = !s.unclaimedAchievementsCount;
      put(badge, String(s.unclaimedAchievementsCount));
      setTooltip(badge, '달성한 공로 훈장의 포상 크레딧과 영구 버프가 결재 대기 중입니다.\n은하 도감 버튼을 눌러 일괄 수령하십시오.',
        '수령 대기 공로 훈장 ' + s.unclaimedAchievementsCount + '건');
      guidance.hidden = !site.freezeGuidance;
      put(guidance, UI_TEXT.horizonGuidanceCosmic);
      mute.setAttribute('aria-pressed', String(s.settings.sfxVolume === 0));
      const muteLabel = s.settings.sfxVolume ? '사내 음향 전체 음소거' : '사내 음향 다시 켜기';
      setTooltip(mute, s.settings.sfxVolume ? '효과음과 사내 방송 음량을 0으로 전환합니다. 현장 소음 민원 회피에 유용합니다.'
        : '이전 설정 음량으로 효과음과 사내 방송을 복구합니다.', muteLabel);
      mute.setAttribute('aria-label', muteLabel);
      const template = CELESTIAL_BODY_BY_ID[site.templateId];
      put(target, site.targetName);
      const tier = COSMIC_TIERS[site.tier - 1];
      setTooltip(target, '분류 ' + template.spectralCode + ' · T' + site.tier + ' (' + tier.nameKo +
        ')\n모형 축척: ' + tier.voxelScaleKo + '\n고시 번호: ' + site.noticeNumber, site.targetName);
      put(code, site.tier >= 6 ? 'T' + site.tier + ' · ' + tier.voxelScaleShortKo : 'T' + site.tier + ' · ' + template.spectralCode);
      native.hidden = !site.nativeCount;
      if (site.native) setTooltip(native, '잔존 토착 개체: ' + site.nativeCount + '마리\n적정 온도: ' +
        formatTemp(site.native.acclMinK) + ' ~ ' + formatTemp(site.native.acclMaxK) +
        ' (이탈 시 열 스트레스)\n현재 상태: ' + site.native.thermalSummaryKo +
        (site.tier >= 6
          ? '\n※ 광역 생태 검역 방주(8)로 견인해 다른 은하 현장에 파견할 수 있습니다.'
          : '\n※ 납치 광선(6)으로 회수해 다른 현장에 파견할 수 있습니다.'), site.native.name);
      readout(progress, site.progress, (site.progress * 100).toFixed(1) + '%');
      completion.set(site.progress);
      completion.track.style.setProperty('--threshold', site.threshold * 100 + '%');
      lock.hidden = !site.eventHorizonRemaining;
      setTooltip(lock, '잔여 사건의 지평선: ' + site.eventHorizonRemaining +
        '칸 · ' + UI_TEXT.horizonGuidanceCosmic,
        '중앙 블랙홀 미철거 (준공 반려)');
      readout(timer, site.elapsedSec, seconds(site.elapsedSec));
      setTooltip(timer, '준공 목표 시간: ' + seconds(site.targetSec) +
        (site.bonusTargetSec ? '\n시계 거북이 연장분: +' + seconds(site.bonusTargetSec) : '') +
        '\n목표 시간 내 준공 시 완료 보상 +20% (공기 단축 장려금)가 가산됩니다.', '공사 기한 계측기');
      readout(temp, site.tempK, formatTemp(site.tempK));
      warning.hidden = !site.belowCmb;
      const points = site.phaseThresholds.map(t => t.tempK);
      const top = Math.max(site.initialTempK, site.ambientTempK, ...points, 1);
      const floor = points.length ? Math.max(MIN_TEMPERATURE_K * 0.5, Math.min(...points) * 0.25) : MIN_TEMPERATURE_K;
      heat.track.hidden = !points.length;
      const ratio = (k: number) =>
        Math.max(0, Math.min(1, Math.log(k / floor) / Math.log(Math.max(floor + 1, top) / floor)));
      if (!heat.track.hidden) heat.track.style.setProperty('--hot', ratio(site.tempK) * 100 + '%');
      const key = siteKey(site);
      if (lastId !== key) {
        lastId = key;
        tickPassed = [];
        modifiers.replaceChildren(...site.modifiers.map(modifierChip));
        ticks.replaceChildren();
        list.replaceChildren();
        thresholds.open = false;
        thresholds.hidden = !points.length;

        for (const { tempK: k, kind } of site.phaseThresholds) {
          const condense = kind === 'condense';
          const names = MATERIALS.filter(m => site.initialComposition[m.id] &&
            (condense ? m.boilingPointK : m.freezingPointK) === k).map(m => m.nameKo).join(', ');
          const badge = condense ? UI_TEXT.thermalKindCondense : UI_TEXT.thermalKindFreeze;
          const label = '[' + badge + '] ' + names + ' · ' + formatTemp(k);
          const tick = el('button', 'tick ' + kind);
          tick.dataset.names = names;
          tick.type = 'button';
          tick.setAttribute('aria-label', label);
          tick.style.left = ratio(k) * 100 + '%';
          tick.onclick = () => {
            thresholds.open = !thresholds.open;
          };
          list.append(el('span', kind, label));
          ticks.append(tick);
        }
      }
      Array.from(ticks.children).forEach((tick, i) => {
        const { tempK: k, kind } = site.phaseThresholds[i];
        const passed = tickPassed[i] ? site.tempK <= k * THAW_HYSTERESIS : site.tempK <= k;
        tickPassed[i] = passed;
        tick.classList.toggle('passed', passed);
        const condense = kind === 'condense';
        const status = condense
          ? (passed ? UI_TEXT.thermalTickCondenseDone : UI_TEXT.thermalTickCondensePending)
          : (passed ? UI_TEXT.thermalTickFreezeDone : UI_TEXT.thermalTickFreezePending);
        const node = tick as HTMLElement;
        setTooltip(node, status + '\n클릭하면 이 현장의 전체 상변화 단계 목록을 펼칩니다.',
          node.dataset.names + (condense ? ' 액화·끓는점 (' : ' 동결점 (') + formatTemp(k) + ')');
      });
      readout(credits, s.credits, formatCredits(s.credits) + ' Cr');
      const gateHeld = s.license.level === 10 && s.license.progress >= 1;
      readout(
        license,
        s.license.level * 2 + (gateHeld ? 1 : 0),
        '면허 ' + s.license.level + '급 · ' + RANK_BY_ID[s.license.rank].titleKo + (gateHeld ? ' (승급 보류)' : ''),
      );
      xp.set(s.license.progress);
      const nextUnlock = LICENSE_LEVELS[s.license.level]?.perkKo;
      setTooltip(xp.track, '누적 진행: ' + s.license.current + ' / ' + s.license.needed + ' XP' +
        (gateHeld ? '\n승급 심사 보류 · 자재과에서 특1종 중장비 1종 형식승인을 완료하십시오.' : '') +
        (nextUnlock ? '\n다음 등급 특전: ' + nextUnlock : '\n최고 면허 등급에 도달했습니다.'),
        '철거 면허 ' + s.license.level + '급 · ' + RANK_BY_ID[s.license.rank].titleKo);
      surge.hidden = !s.market.category;
      if (s.market.category) put(surge, CATEGORY_INFO[s.market.category].nameKo + ' ×1.5');
    },
  };
}

export function cosmicHud(game: Game, renderer: Renderer) {
  const panel = el('aside','cosmic-status glass'), name = el('b'), numbers = el('span'),
    alert = el('small'), arrow = el('span','cosmic-arrow','➤'), speech = el('small','cosmic-speech glass');
  panel.append(name,numbers,alert);
  const intro = el('div','cosmic-intro'), caption = el('b','',UI_TEXT.cosmicIntroCaption);
  const skip = button(UI_TEXT.cosmicIntroSkip,finish,'minor');
  intro.append(caption,skip);
  intro.hidden = true;
  let duration = 0, remaining = 0, end = 0;
  const aim = renderer.rig;
  function finish() {
    if (remaining && game.site) aim.setView(24,68,end);
    remaining = 0;
    intro.hidden = true;
  }
  function begin() {
    remaining = 0;
    intro.hidden = true;
    const site = game.site;
    if (!site || site.template.tier < 6 || site.elapsedSec > 0) return;
    const first = !game.state.zoomSeen;
    game.state.zoomSeen = true;
    if (game.state.settings.reducedMotion) return;
    remaining = duration = first ? 2.2 : .8;
    end = aim.camera.position.distanceTo(aim.target);
    caption.textContent = site.template.tier === 6 ? UI_TEXT.cosmicIntroCaption :
      '축척 변경 승인 · ' + COSMIC_TIERS[site.template.tier-1].voxelScaleShortKo;
    intro.hidden = false;
  }
  function update(dt: number) {
    if (remaining) {
      if (game.state.settings.reducedMotion || remaining <= dt || !game.site) finish();
      else {
        remaining -= dt;
        const u = 1 - remaining/duration, ease = u*u*(3-2*u);
        const p = game.site.meta.navAnchors[0] ?? { x:0,y:0,z:0 };
        aim.setView(24+12*(1-ease),68,end*(.13+.87*ease),
          { x:p.x*(1-ease),y:p.y*(1-ease),z:p.z*(1-ease) });
      }
    }
    const eco = game.entities?.ecology, a = eco?.wild;
    panel.hidden = !a;
    arrow.hidden = speech.hidden = true;
    if (!eco) return;
    if (a) {
      const d = COSMIC_ENTITIES[a.species];
      put(name,d.nameKo + (a.phase === 'exhausted' ? ' · 탈진' : a.stunnedUntil > eco.now ? ' · 기절' : ''));
      put(numbers,'안정도 '+Math.ceil(a.stability)+' · 임의동행 동의율 '+Math.floor(a.consent)+'% · 기력 '+ '◆'.repeat(a.stamina)+'◇'.repeat(3-a.stamina));
      alert.hidden = !(a.warningUntil || a.activeUntil || eco.halted && eco.halted.until > eco.now || a.consent >= 100);
      if (!alert.hidden) put(alert,a.consent >= 100 ? '격리 구획 부족' :
        (a.warningUntil ? '예고 '+(a.warningUntil-eco.now).toFixed(1)+'초 · ' : '방해 진행 중 · ')+d.wildDescKo);
      const p = renderer.worldToScreen(a.pos);
      if (!p.visible && eco.now < a.trailUntil) {
        const x = p.x-innerWidth/2, y = p.y-innerHeight/2;
        const f = Math.min(innerWidth*.42/Math.max(.01,Math.abs(x)),innerHeight*.28/Math.max(.01,Math.abs(y)));
        arrow.style.transform = 'translate('+x*f+'px,'+y*f+'px) rotate('+Math.atan2(y,x)+'rad)';
        arrow.hidden = false;
      }
    }
    const actor = [a,...eco.allies].find(b => b && b.speakUntil > eco.now);
    if (actor) {
      const p = renderer.worldToScreen(actor.pos);
      if (p.visible) {
        speech.hidden = false;
        speech.style.left = Math.min(innerWidth-140,Math.max(140,p.x))+'px';
        speech.style.top = Math.max(110,p.y-36)+'px';
        put(speech,COSMIC_ENTITIES[actor.species].speech[actor.line]);
      }
    }
  }
  return { panel,arrow,speech,intro,begin,update,get animating() { return remaining>0; } };
}
