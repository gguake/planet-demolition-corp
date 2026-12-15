import { setTooltip } from './Tooltip.ts';
import { icon } from './icons.ts';
import {
  CELESTIAL_BODY_BY_ID, FEATURE_BY_ID, instantiateTemplate,
  COSMIC_TIERS,
  RANK_BY_ID,
  SPEED_BONUS_MULT,
  formatCredits,
  formatHp,
  formatScientific,
  formatTemp,
  getGlobalStat,
  combineModifierEffects,
  getMaterial,
  getContractReward,
} from '../data/index.ts';
import type { CelestialBodyTemplate, MaterialId } from '../data/index.ts';
import type { Game } from '../core/Game.ts';
import { bodyEstimate, type UiState } from './UiStore.ts';
import { button, chip, el, hook, picture, modifierChip, seconds, sheet, stateButton } from './dom.ts';

// Artwork uses only local catalogue colors and geometry. Notice text is added as a DOM text node.
function surveyPreview(t: CelestialBodyTemplate, seed: number) {
  const s = t.structure;
  const color = (id: MaterialId) => t.paletteOverrides?.[id]?.colorHex ?? getMaterial(id).colorHex;
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '-66 -36 132 72');
  svg.setAttribute('aria-hidden', 'true');
  const circle = (x: number, y: number, r: number, fill: string) =>
    `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}"/>`;
  const orbit = (rx: number, ry: number, stroke: string, width = 1) =>
    `<ellipse rx="${rx}" ry="${ry}" fill="none" stroke="${stroke}" stroke-width="${width}"/>`;
  const path = (d: string, fill: string, stroke = 'none', width = 1) =>
    `<path d="${d}" fill="${fill}" stroke="${stroke}" stroke-width="${width}" stroke-linecap="round"/>`;
  let art: string;
  if (s.kind === 'star_system') {
    const tint = (rgb: number) => '#' + rgb.toString(16).padStart(6,'0');
    const half = (t.gridSize - 1) / 2, kx = 62 / half, ky = 27 / half, kr = 44 / half;
    art = s.planets.map(p => orbit(p.orbitRadiusVoxels * kx, p.orbitRadiusVoxels * ky, '#8b9fbd')).join('');
    for (const f of s.features ?? []) {
      const def = FEATURE_BY_ID[f.id];
      if (f.id === 'relativistic_jets') art += path('M-9-28L-2-6 M2 6L9 28', 'none', '#96eaff', 3);
      else if (f.id === 'mass_transfer') {
        const companion = s.planets[0];
        const angle = companion.angle ?? 0;
        const x = companion.orbitRadiusVoxels * kx * Math.cos(angle);
        const y = companion.orbitRadiusVoxels * ky * Math.sin(angle);
        art += path(`M0 0Q${x / 2 - y / 3} ${y / 2 + x / 3} ${x} ${y}`, 'none', '#ffb46a', 2);
      } else if (def.slot === 'stellar') art += orbit(19, 9, '#ffc558', 2);
      else if (def.kind === 'mega') art += circle(f.x * kx, f.z * ky, 2.5, '#83edff');
    }
    // Draw the stars last so orbit guides and landmarks never obscure a photosphere.
    for (const p of [...s.planets.filter(p => p.role === 'planet'), s.star, ...s.planets.filter(p => p.role === 'star')]) {
      const a = p.angle ?? 0;
      const fill = p.photosphere ? tint(p.photosphere[1]) : color(p.ocean?.material ?? p.layers[0].materials[0].material);
      art += circle(kx * p.orbitRadiusVoxels * Math.cos(a), ky * p.orbitRadiusVoxels * Math.sin(a), p.radiusVoxels * kr, fill);
    }
  } else if (s.kind === 'galaxy') {
    const dust = color('nebula_gas'),
      stars = color('star_cluster');
    art =
      s.morphology === 'ring'
        ? orbit(42, 17, stars, 6)
        : s.morphology === 'spiral'
          ? path('M-48 9C-30-17 23-19 24-7S-4 9 0 0C3-8 39-7 41 5S15 23-23 16', 'none', stars, 4)
          : '<ellipse rx="41" ry="18" fill="#c98993"/>' + orbit(31, 12, dust, 3);
    if (t.id === 'quasar_galaxy') art += path('M-16-28L16 28', 'none', '#7ce7ff', 3);
    art += orbit(8, 4, '#ffb065', 3) + circle(0, 0, 3, '#130e22');
  } else if (s.kind === 'cluster') {
    art = '';
    for (let i = 0; i < s.nodeCount; i++) {
      const x = 35 * Math.cos(i * 2.4), y = 17 * Math.sin(i * 2.4);
      art += `<g transform="translate(${x} ${y}) rotate(${i * 23})">` +
        orbit(11, 4, color('icm_plasma'), 2) + circle(0, 0, 3, color('star_cluster')) + '</g>';
    }
  } else if (s.kind === 'filament') {
    art = Array.from({ length: s.strands }, (_, i) => {
      const y = (i - (s.strands - 1) / 2) * 13;
      return path(`M-55 ${y} Q-26 ${-y} 0 0 T55 ${-y}`, 'none', color('cosmic_web_strand'), 2)
        + circle(-55, y, 2.5, color('axion_mist'));
    }).join('') + circle(0, 0, 5, color('higgs_condensate'));
  } else if (s.kind === 'shell_anomaly') {
    const shell = color(s.coreLayers[0].materials[0].material);
    switch (s.style) {
      case 'archive_cube':
        art = path('M-34-17h20l5 5h39v32h-64z', '#aa7845') +
          path('M-26-19h41l8 8v22h-49z', '#f8e8be') +
          path('M-20-9h31m-31 6h25', 'none', '#967c71', 2) +
          path('M-35 1h25l5-5h39l-7 26h-58z', '#dca75e') + circle(15, 7, 4, '#a54e48');
        break;
      case 'brane_pair':
        art = path('M-42-13l52-8 28 13-53 8z M-41 10l52-8 28 13-53 8z', shell, '#ffdda4', 2);
        break;
      case 'wormhole':
        art = orbit(33, 18, shell, 5) + orbit(25, 12, '#cab5ff', 2) + orbit(13, 6, '#749cbe', 2);
        break;
      case 'string_knot':
        art = path('M0-8C-46-41-48 24-8 14S37-32 41-6-2 29-15 5 17-27 20-4-22 26 0-8Z', 'none', shell, 4);
        break;
      case 'vacuum_bubble':
        art = orbit(26, 24, shell, 3) + orbit(22, 20, '#95cce2') + circle(0, 0, 4, shell);
        if (t.id === 'baby_universe') art += orbit(17, 8, '#ffb782', 2) + circle(12, 5, 3, '#ffddb4') + circle(-15, -4, 2, '#fff6dc');
        break;
    }
  } else if (s.shape === 'potato') {
    const rock = s.layers.at(-1)!.materials[0].material;
    art =
      path('M-34-6l8-13 18-5 22 4 16 9 4 15-13 13-24 5-22-9z', color(rock), '#d6c4ae', 1.5) +
      '<g fill="#282841" opacity=".46"><ellipse cx="-16" cy="-6" rx="7" ry="4"/><ellipse cx="6" cy="9" rx="5" ry="3"/><circle cx="18" cy="-4" r="3"/></g>';
  } else if (s.shape === 'bilobed') {
    art =
      path('M-50-19Q-22-15 7-4L1 11Q-29-1-55-6L-20-7Z', '#90c9d5') +
      circle(0, 3, 13, '#a7a2a1') +
      circle(16, -2, 10, '#c9c6bd') +
      circle(-4, 3, 4, '#747182');
  } else if (s.bands || t.archetype === 'gas_giant' || t.archetype === 'ice_giant') {
    const bands = s.bands?.tintHexes ?? [color(s.layers.at(-1)!.materials[0].material), '#efc996'];
    art =
      `<ellipse rx="26" ry="22" fill="${bands[0]}"/>` +
      path('M-22-10Q0-3 22-10 M-24 5Q0 12 24 5 M-17 15Q0 20 17 15', 'none', bands[1], 4) +
      (t.hasRingsChance > 0 ? orbit(40, 7, '#e5cea5', 3) : '');
  } else {
    const base = s.ocean ? color(s.ocean.material) : color(s.layers[0].materials[0].material);
    art = circle(0, 0, 23, base);
    if (t.archetype === 'lava_planet')
      art += path('M-20-10l10 4 4-6 7 11-7 5 7 14 M3-1l12-5 5 3', 'none', '#ffcc61', 3);
    else
      art += path(
        'M-19-8l8-10 10 2 3 8-10 5-4 9-6-4z M6 2l10-6 6 6-7 12-7-2z',
        t.archetype === 'ocean_world' ? color('biosphere') : color(s.layers[0].materials.at(-1)!.material),
      );
    if (s.cities) art += circle(-8, -7, 2, '#ffe2a2') + circle(-12, -5, 1.2, '#ffc464');
  }
  svg.innerHTML = `<g transform="rotate(${-12 + Math.abs(seed % 10)})">${art}</g>`;
  return svg;
}

export function makeBoard(game: Game, s: UiState, logo: string, initialTier = 0, onTierChange?: (tier: number) => void) {
  const root = hook(sheet('철거 계약 게시판', '은하 건설교통부  /  조달과', 'board-sheet'), 'board');
  const head = root.firstElementChild!;
  head.prepend(picture(logo, 'badge'));
  root.append(chip('면허 ' + s.license.level + '급 · ' + RANK_BY_ID[s.license.rank].titleKo));
  if (s.license.level === 9) root.append(el('p', '', '면허 10급 도달 시 특1종 형식승인 사업이 개시됩니다. 원하는 두 계열의 구형 장비 개조를 미리 완수해 두십시오.'));
  if (s.license.level === 10) root.append(button('승급 심사 보류 · 특1종 중장비 1종 형식승인 필요', () => game.openModal('shop')));
  let tier = initialTier;
  const filters = el('nav', 'chips'),
    cards = el('div', 'offer-grid'),
    refreshBtn = button(
      '새 공고 요청 · ' + formatCredits(s.rerollCost) + ' Cr',
      () => game.rerollContractBoard(),
      'minor',
    );
  refreshBtn.prepend(icon('reroll'));
  refreshBtn.disabled = s.credits < s.rerollCost;
  function show() {
    filters.replaceChildren();
    cards.replaceChildren();
    for (const n of [0, ...COSMIC_TIERS.filter(t => t.unlockLicenseLevel <= s.license.level && (t.tier >= 6) === (s.license.level >= 11)).map((t) => t.tier)]) {
      const def = COSMIC_TIERS[n - 1];
      const b = button(
        n ? 'T' + n + ' ' + def.nameKo : '전체',
        () => {
          tier = n;
          onTierChange?.(n);
          show();
        },
        'filter',
      );
      stateButton(b, tier === n);
      filters.append(b);
    }
    const mult = getGlobalStat('contractRewardMult', s.upgradeLevels);
    s.board.forEach((o, index) => {
      const t = instantiateTemplate(CELESTIAL_BODY_BY_ID[o.templateId], o.seed);
      if (!game.canAccept(t.id) || tier && tier !== t.tier) return;
      const card = hook(el('article', 'offer'), 'offer');
      card.dataset.index = String(index);
      card.dataset.template = t.id;
      card.style.setProperty('--planet', COSMIC_TIERS[t.tier - 1].accentHex);
      const art = el('div', 'survey-art variant-' + (o.seed % 3));
      art.append(surveyPreview(t, o.seed), el('small', '', o.noticeNumber));
      const body = el('div', 'offer-body'),
        chips = el('div', 'chips'),
        est = bodyEstimate(t);
      chips.append(chip('T' + t.tier + ' · ' + t.spectralCode), chip(t.nameKo));
      if (t.structure.kind === 'star_system') {
        for (const id of new Set(t.structure.features?.map(f => f.id))) chips.append(chip(FEATURE_BY_ID[id].nameKo));
      }
      const risks = el('div', 'chips');
      risks.append(
        chip(formatTemp(t.initialTempK)),
        chip(est.freezeStagesK.length ? '유체 ' + est.freezeStagesK.length + '단계' : '고체 지형'),
      );
      if (t.tier >= 6) risks.append(chip(COSMIC_TIERS[t.tier-1].voxelScaleShortKo),
        chip('약 '+est.voxelCount.toLocaleString('ko-KR')+'칸'),chip('신고대상 거대존재 1체'));
      else if (t.alienChance) risks.append(chip('생물 흔적 ' + Math.round(100 * t.alienChance) + '%'));
      const modifiers = o.modifiers ?? [];
      const effects = combineModifierEffects(modifiers);
      const hpChip = chip('규모 ' + formatHp(est.totalHp * effects.hpMult));
      if (est.totalHp * effects.hpMult >= 1e12) {
        setTooltip(
          hpChip,
          '예상 총 내구도: ' + formatScientific(est.totalHp * effects.hpMult) +
            '\n실제 질량: ' + formatScientific(t.realMassKg) + ' kg\n' + COSMIC_TIERS[t.tier - 1].voxelScaleKo,
          '천체 철거 규모',
        );
      }
      risks.append(hpChip, ...modifiers.map(modifierChip));
      const { policyStats: p, prestigeStats: h, achievementBuffs: a } = s.buffs;
      const reward = mult * effects.rewardMult * p.contractRewardMult * h.creditMult * a.creditMult;
      const accept = button(
        s.site ? '현장 진행 중' : '수주 및 철거 착수',
        () => game.acceptOffer(index),
        'primary',
        'offer-accept',
      );
      accept.disabled = game.phase !== 'board';
      body.append(
        chips,
        el('h2', '', o.targetName),
        risks,
        el('p', 'order-reason', o.reasonKo),
        el('b', 'reward', formatCredits(getContractReward(t, reward, Infinity).credits) + ' Cr'),
        el(
          'small',
          '',
          Math.round(t.licenseXp * effects.xpMult * h.xpMult * a.xpMult * p.xpMult) +
            ' XP · ' +
            seconds(t.targetClearSec) +
            ' 이내 +' +
            Math.round((SPEED_BONUS_MULT - 1) * 100) +
            '%',
        ),
        accept,
      );
      card.append(art, body);
      cards.append(card);
    });
    if (!cards.childElementCount)
      cards.append(el('p', 'empty', '이 등급의 공고가 없습니다. 새 공고를 요청하십시오.'));
  }
  show();
  const foot = el('footer', 'actions');
  foot.append(refreshBtn);
  if (s.site) foot.append(button('현장으로 돌아가기', () => game.openModal(null), 'primary'));
  else {
    const pendingGuide = s.unclaimedAchievementsCount + s.unclaimedStipends.total;
    foot.append(
      button('현장 단말기', () => game.openModal('shop'), 'minor'),
      button(
        '은하 도감' + (pendingGuide ? ' · ' + pendingGuide : ''),
        () => game.openModal(s.unclaimedAchievementsCount ? 'medals' : 'compendium'),
        'minor',
      ),
      button('설정', () => game.openModal('settings'), 'minor'),
    );
  }
  if (!s.site && (s.license.level >= 10 || s.prestige > 0))
    foot.append(button('법인 분사', () => game.openModal('prestige'), 'minor'));
  root.append(filters, cards, foot);
  return root;
}
