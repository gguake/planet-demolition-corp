import { icon } from './icons.ts';
import {
  ACHIEVEMENTS,
  MATERIALS,
  CELESTIAL_BODIES,
  ALIEN_TRAITS,
  RESEARCH_STIPEND,
  getPriceIndexForLicense,
  formatCredits,
  formatTemp,
} from '../data/index.ts';
import type { MaterialDef } from '../data/index.ts';
import type { Game } from '../core/Game.ts';
import type { UiState } from './UiStore.ts';
import { el, button, chip, meter, sheet, stateButton } from './dom.ts';
function materialStat(m: MaterialDef): string {
  if (m.freezingPointK === null) return '고체 · ' + m.densityGcm3 + ' g/cm³';
  const freeze = '동결 ' + formatTemp(m.freezingPointK) + ' (' + m.frozenNameKo + ')';
  if (m.boilingPointK != null) {
    const bp = formatTemp(m.boilingPointK);
    return m.state === 'gas'
      ? '액화 ' + bp + ' (' + m.liquidNameKo + ') · ' + freeze
      : freeze + ' · 끓는점 ' + bp + ' (' + m.gasNameKo + ')';
  }
  return m.id === 'carbon_dioxide' || m.id === 'nebula_gas' ? freeze + ' · 직접 승화' : freeze;
}

export function guide(
  game: Game,
  s: UiState,
  initialTab = game.overlay === 'medals' ? 3 : 0,
  onTabChange?: (tab: number, switchingModal: boolean) => void,
) {
  const root = sheet('은하 도감', '은하 건설교통부  /  표본 기록실', 'guide-sheet'),
    nav = el('nav', 'chips'),
    list = el('div', 'catalog');
  const groups = [
    {
      scope: 'materials' as const,
      label: '재질/원소',
      seen: s.discovered.materials as readonly string[],
      unclaimed: s.unclaimedStipends.materials,
      items: MATERIALS.map((m, idx) => ({
        specimenNo: idx + 1,
        id: m.id,
        name: m.nameKo,
        tag: m.formula,
        detail: m.triviaKo,
        stat: materialStat(m),
        color: m.colorHex,
        hint: m.freezingPointK === null ? '첫 표본 한 삽 채취 시 열람 허가.' : formatTemp(m.freezingPointK) + ' 이하로 냉각해 제출하십시오.',
      })),
    },
    {
      scope: 'bodies' as const,
      label: '천체 유형',
      seen: s.discovered.bodies,
      unclaimed: s.unclaimedStipends.bodies,
      items: CELESTIAL_BODIES.map((t, idx) => ({
        specimenNo: idx + 1,
        id: t.id,
        name: t.nameKo,
        tag: t.spectralCode,
        detail: t.blurbKo,
        stat: 'T' + t.tier + ' · ' + t.compositionSummaryKo,
        color: '#f5b700',
        hint: 'T' + t.tier + ' 준공 도장을 받으면 봉인이 해제됩니다.',
      })),
    },
    {
      scope: 'traits' as const,
      label: '외계 생물 특성',
      seen: s.discovered.traits as readonly string[],
      unclaimed: s.unclaimedStipends.traits,
      items: ALIEN_TRAITS.map((t, idx) => ({
        specimenNo: idx + 1,
        id: t.id,
        name: t.nameKo,
        tag: t.epithetKo,
        detail: t.triviaKo,
        stat: t.utilityKo + ' · 적정 온도 ' + formatTemp(t.comfortTempK.minK) + ' ~ ' + formatTemp(t.comfortTempK.maxK),
        color: t.colorHex,
        hint: '현장 조우 기록 대기 중 · 생물 면담 후 열람.',
      })),
    },
  ];
  const paid = new Set(s.discovered.claimed);
  const stipendEach = RESEARCH_STIPEND * getPriceIndexForLicense(s.license.level);
  function show(i: number, notify = false) {
    if (notify) {
      onTabChange?.(i, false);
      list.scrollTop = 0;
    }
    nav.replaceChildren();
    list.replaceChildren();
    const group = groups[i];
    groups.forEach((g, j) => {
      const text =
        g.label +
        '  ' +
        g.seen.length +
        '/' +
        g.items.length +
        (g.unclaimed > 0 ? ' · 대기 ' + g.unclaimed : '');
      const b = button(
        text,
        () => {
          if (game.overlay === 'medals') {
            onTabChange?.(j, true);
            game.openModal('compendium');
          } else show(j, true);
        },
        'filter',
      );
      stateButton(b, i === j);
      nav.append(b);
    });
    const medals = button(
      '공로 훈장 · 대기 ' + s.unclaimedAchievementsCount + ' · ' + s.claimedAchievements.length + '/' + ACHIEVEMENTS.length,
      () => {
        if (game.overlay === 'medals') show(3, true);
        else {
          onTabChange?.(3, true);
          game.openModal('medals');
        }
      },
      'filter',
    );
    medals.prepend(icon('medals'));
    medals.dataset.tab = 'medals';
    stateButton(medals, i === 3);
    nav.append(medals);
    if (i === 3) {
      const all = button('모두 수령', () => game.claimAllAchievements(), 'primary');
      all.disabled = !s.unclaimedAchievementsCount;
      const actions = el('div', 'medal-actions');
      actions.append(all);
      list.append(actions);
      const buffs = { damageMult: '위력', creditMult: '수입', xpMult: '면허 경험' };
      const metrics = game.state.metrics;
      const ready = new Set(s.unlockedAchievements);
      const ordered = [...ACHIEVEMENTS].sort((a, b) => Number(ready.has(b.id)) - Number(ready.has(a.id)));
      for (const a of ordered) {
        const claimed = s.claimedAchievements.includes(a.id);
        const progress = claimed ? a.target : Math.min(a.target, metrics[a.metric]);
        const bar = meter('medal-progress');
        bar.set(progress / a.target);
        const card = el('article', 'entry');
        const claimable = ready.has(a.id);
        card.dataset.claimable = String(claimable);
        const claim = button(claimed ? '수령 완료' : claimable ? '수령' : '진행 중',
          () => game.claimAchievement(a.id), claimable ? 'primary' : 'minor');
        claim.disabled = !claimable;
        card.append(el('h3', '', a.glyph + ' ' + a.nameKo), el('p', '', a.descKo), bar.track,
          el('small', '', progress.toLocaleString('ko-KR') + ' / ' + a.target.toLocaleString('ko-KR')),
          chip(buffs[a.buff.stat] + ' +' + Math.round(100 * a.buff.value) + '%'),
          el('small', '', formatCredits(a.rewardCredits) + ' Cr · ' + a.rewardXp + ' XP'), claim);
        list.append(card);
      }
      return;
    }
    const totalUnclaimed = s.unclaimedStipends.total;
    const tabUnclaimed = group.unclaimed;
    const actions = el('div', 'medal-actions chips');
    const claimAll = button(
      totalUnclaimed > 0
        ? '전체 도감 수당 수령 · ' + totalUnclaimed + '건 (+' + formatCredits(stipendEach * totalUnclaimed) + ' Cr)'
        : '모두 수령',
      () => game.claimAllStipends('all'),
      'primary',
      'stipend-claim-all',
    );
    claimAll.disabled = !totalUnclaimed;
    actions.append(claimAll);
    if (tabUnclaimed > 0 && tabUnclaimed < totalUnclaimed) {
      const claimTab = button(
        '이 탭만 수령 (' + tabUnclaimed + '건 · +' + formatCredits(stipendEach * tabUnclaimed) + ' Cr)',
        () => game.claimAllStipends(group.scope),
        'minor',
        'stipend-claim-tab',
      );
      actions.append(claimTab);
    }
    list.append(actions);
    const seenSet = new Set(group.seen);
    const rankOf = (id: string) => (seenSet.has(id) ? (paid.has(id) ? 1 : 0) : 2);
    const ordered = [...group.items].sort((a, b) => rankOf(a.id) - rankOf(b.id) || a.specimenNo - b.specimenNo);
    for (const item of ordered) {
      const card = el('article', 'entry'),
        seen = seenSet.has(item.id),
        claimed = paid.has(item.id),
        claimable = seen && !claimed;
      card.dataset.discovered = String(seen);
      card.dataset.claimable = String(claimable);
      card.append(
        el('small', 'entry-id', '표본 ' + String(item.specimenNo).padStart(2, '0')),
        el('h3', '', seen ? item.name : '미열람 표본'),
      );
      if (seen) {
        const b = button(
          claimed ? '수당 지급 완료' : '조사 수당 청구 · ' + formatCredits(stipendEach) + ' Cr',
          () => {
            game.claimStipend(item.id);
          },
          claimable ? 'primary' : 'minor',
        );
        b.disabled = claimed;
        const formula = chip(item.tag);
        formula.classList.add('formula');
        const swatch = el('i', 'voxel-swatch');
        swatch.style.backgroundColor = item.color;
        formula.prepend(swatch);
        card.append(formula, el('p', '', item.detail), el('small', 'muted', item.stat), b);
      } else card.append(el('p', 'muted', item.hint));
      list.append(card);
    }
  }
  show(Math.max(0, Math.min(3, initialTab)));
  root.append(
    nav,
    list,
    button('도감 닫기', () => game.openModal(null), 'minor'),
  );
  return root;
}
