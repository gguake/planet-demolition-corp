import {
  CELESTIAL_BODY_BY_ID,
  CATEGORY_INFO,
  RANK_BY_ID,
  MATERIALS,
  UI_TEXT,
  formatCredits,
  formatTemp,
  MIN_TEMPERATURE_K,
} from '../data/index.ts';
import { siteKey, type UiState } from './UiStore.ts';
import { el, hook, button, put, readout, modifierChip, picture, meter, seconds } from './dom.ts';
import { icon } from './icons.ts';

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
  lock.title = '다이슨 사이펀 개조 서류 열기';
  lock.append(icon('lock'), ' 블랙홀');
  const warning = el('small', 'cmb', UI_TEXT.belowCmbWarning);
  const progressBox = el('div', 'instrument'),
    heatBox = el('div', 'instrument');
  const pLine = el('div', 'row'),
    tLine = el('div', 'row');
  pLine.append(el('span', '', UI_TEXT.progress), progress, lock, timer);
  const thresholds = el('details', 'thermal-legend'),
    summary = el('summary', '', '동결점'),
    list = el('div', 'legend-list');
  thresholds.append(summary, list);
  tLine.append(el('span', '', UI_TEXT.temperature), temp, thresholds);
  heat.track.append(ticks);
  const guidance = el('p', 'freeze-guidance');
  heatBox.append(tLine, heat.track, warning);
  warning.title = UI_TEXT.belowCmbWarning;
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
  let lastId = '';
  return {
    root,
    guidance,
    update(s: UiState) {
      const site = s.site;
      root.hidden = !site;
      if (!site) {
        guidance.hidden = true;
        return;
      }
      prestige.hidden = s.license.level < 10 && s.prestige === 0;
      badge.hidden = !s.unclaimedAchievementsCount;
      put(badge, String(s.unclaimedAchievementsCount));
      badge.title = '수령 대기 훈장';
      guidance.hidden = !site.freezeGuidance;
      put(guidance, site.freezeGuidance === 'ultraCryoGuidance' ? UI_TEXT.ultraCryoGuidance : UI_TEXT.horizonGuidance);
      mute.setAttribute('aria-pressed', String(s.settings.sfxVolume === 0));
      mute.title = s.settings.sfxVolume ? '전체 음소거' : '전체 소리 켜기';
      mute.setAttribute('aria-label', mute.title);
      const template = CELESTIAL_BODY_BY_ID[site.templateId];
      put(target, site.targetName);
      target.title = site.targetName;
      put(code, 'T' + site.tier + ' · ' + template.spectralCode);
      native.hidden = !site.nativeCount;
      native.title = site.native?.name ?? '';
      readout(progress, site.progress, (site.progress * 100).toFixed(1) + '%');
      completion.set(site.progress);
      completion.track.style.setProperty('--threshold', site.threshold * 100 + '%');
      lock.hidden = !site.eventHorizonRemaining;
      readout(timer, site.elapsedSec, seconds(site.elapsedSec));
      timer.title = '준공 목표 ' + seconds(site.targetSec) + (site.bonusTargetSec ? ' · 연장 ' + seconds(site.bonusTargetSec) : '');
      readout(temp, site.tempK, formatTemp(site.tempK));
      warning.hidden = !site.belowCmb;
      const top = Math.max(template.initialTempK, template.ambientTempK, ...site.freezeStagesK, 1);
      const floor = site.freezeStagesK.length ? Math.max(MIN_TEMPERATURE_K * 0.5, Math.min(...site.freezeStagesK) * 0.25) : MIN_TEMPERATURE_K;
      heat.track.hidden = !site.freezeStagesK.length;
      const ratio = (k: number) =>
        Math.max(0, Math.min(1, Math.log(k / floor) / Math.log(Math.max(floor + 1, top) / floor)));
      if (!heat.track.hidden) heat.track.style.setProperty('--hot', ratio(site.tempK) * 100 + '%');
      const key = siteKey(site);
      if (lastId !== key) {
        lastId = key;
        modifiers.replaceChildren(...site.modifiers.map(modifierChip));
        ticks.replaceChildren();
        list.replaceChildren();
        thresholds.open = false;
        thresholds.hidden = !site.freezeStagesK.length;

        for (const k of site.freezeStagesK) {
          const label =
            MATERIALS.filter((m) => m.freezingPointK === k && site.composition[m.id])
              .map((m) => m.nameKo)
              .join(', ') +
            ' · ' +
            formatTemp(k) +
            ' 동결';
          const tick = el('button', 'tick');
          tick.type = 'button';
          tick.setAttribute('aria-label', label);
          tick.dataset.tip = label;
          tick.style.left = ratio(k) * 100 + '%';
          tick.onclick = () => {
            thresholds.open = !thresholds.open;
          };
          list.append(el('span', '', label));
          ticks.append(tick);
        }
      }
      Array.from(ticks.children).forEach((tick, i) =>
        tick.classList.toggle('frozen', site.tempK <= site.freezeStagesK[i]),
      );
      readout(credits, s.credits, formatCredits(s.credits) + ' Cr');
      readout(license, s.license.level, '면허 ' + s.license.level + '급 · ' + RANK_BY_ID[s.license.rank].titleKo);
      xp.set(s.license.progress);
      xp.track.title = s.license.current + ' / ' + s.license.needed + ' XP';
      surge.hidden = !s.market.category;
      if (s.market.category) put(surge, CATEGORY_INFO[s.market.category].nameKo + ' ×1.5');
    },
  };
}
