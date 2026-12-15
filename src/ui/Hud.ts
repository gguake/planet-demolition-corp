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
      put(guidance, site.freezeGuidance === 'ultraCryoGuidance' ? UI_TEXT.ultraCryoGuidance : UI_TEXT.horizonGuidance);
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
      put(code, 'T' + site.tier + ' · ' + template.spectralCode);
      native.hidden = !site.nativeCount;
      if (site.native) setTooltip(native, '잔존 토착 개체: ' + site.nativeCount + '마리\n적정 온도: ' +
        formatTemp(site.native.acclMinK) + ' ~ ' + formatTemp(site.native.acclMaxK) +
        ' (이탈 시 열 스트레스)\n현재 상태: ' + site.native.thermalSummaryKo +
        '\n※ 납치 광선(6)으로 회수해 다른 현장에 파견할 수 있습니다.', site.native.name);
      readout(progress, site.progress, (site.progress * 100).toFixed(1) + '%');
      completion.set(site.progress);
      completion.track.style.setProperty('--threshold', site.threshold * 100 + '%');
      lock.hidden = !site.eventHorizonRemaining;
      setTooltip(lock, '잔여 사건의 지평선: ' + site.eventHorizonRemaining +
        '칸\n면허 11급에서 다이슨 냉각 사이펀의 「호킹 동결 인가」(0.005 K)를 개조해 동결해야 철거할 수 있습니다.\n클릭하면 다이슨 사이펀 개조 서류를 엽니다.',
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
      readout(license, s.license.level, '면허 ' + s.license.level + '급 · ' + RANK_BY_ID[s.license.rank].titleKo);
      xp.set(s.license.progress);
      const nextUnlock = LICENSE_LEVELS[s.license.level]?.perkKo;
      setTooltip(xp.track, '누적 진행: ' + s.license.current + ' / ' + s.license.needed + ' XP' +
        (nextUnlock ? '\n다음 등급 특전: ' + nextUnlock : '\n최고 면허 등급에 도달했습니다.'),
        '철거 면허 ' + s.license.level + '급 · ' + RANK_BY_ID[s.license.rank].titleKo);
      surge.hidden = !s.market.category;
      if (s.market.category) put(surge, CATEGORY_INFO[s.market.category].nameKo + ' ×1.5');
    },
  };
}
