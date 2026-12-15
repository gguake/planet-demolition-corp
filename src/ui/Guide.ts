import { COSMIC_ENTITIES, COSMIC_ENTITY_IDS } from '../data/cosmicEntities.ts';
import { EVOLVED, EVOLVED_PAIRS } from '../data/aliens.ts';
import { icon } from './icons.ts';
import { moleculeThumb, resourceIcon } from './media.ts';
import { setTooltip } from './Tooltip.ts';
import {
  ACHIEVEMENTS,
  CATEGORY_INFO,
  COSMIC_TIERS,
  MATERIALS,
  CELESTIAL_BODIES,
  ALIEN_TRAITS,
  RESEARCH_STIPEND,
  getPriceIndexForLicense,
  formatCredits,
  formatTemp,
} from '../data/index.ts';
import type { MaterialCategory, MaterialDef, MaterialId } from '../data/index.ts';
import type { Game } from '../core/Game.ts';
import type { UiState } from './UiStore.ts';
import { el, button, chip, meter, sheet, stateButton } from './dom.ts';

function formatDensity(d: number): string {
  if (d < 0) return '음의 밀도 (' + d + ' g/cm³)';
  if (d >= 1e5 || (d > 0 && d < 1e-3)) {
    const [m, e] = d.toExponential(1).split('e');
    const sup = String(Number(e)).replace(/[-0-9]/g, (c) => (c === '-' ? '⁻' : '⁰¹²³⁴⁵⁶⁷⁸⁹'[Number(c)]));
    return m + ' × 10' + sup + ' g/cm³';
  }
  return d.toLocaleString('ko-KR', { maximumFractionDigits: 4 }) + ' g/cm³';
}

function materialStat(m: MaterialDef): string {
  if (m.freezingPointK === null) return '상시 고체 · 밀도 ' + formatDensity(m.densityGcm3);
  const freeze = '동결점 ' + formatTemp(m.freezingPointK) + ' (' + m.frozenNameKo + ')';
  if (m.boilingPointK != null) {
    const bp = formatTemp(m.boilingPointK);
    return m.state === 'gas'
      ? '액화점 ' + bp + ' (' + m.liquidNameKo + ') · ' + freeze
      : freeze + ' · 끓는점 ' + bp + ' (' + m.gasNameKo + ')';
  }
  return m.id === 'carbon_dioxide' || m.id === 'nebula_gas' ? freeze + ' · 직접 승화' : freeze;
}

interface CatalogItem {
  specimenNo: number;
  id: string;
  materialId?: MaterialId;
  category?: MaterialCategory;
  name: string;
  tag: string;
  detail: string;
  stat: string;
  color: string;
  hint: string;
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
  const groups: Array<{
    scope: 'materials' | 'bodies' | 'traits';
    label: string;
    seen: readonly string[];
    unclaimed: number;
    items: CatalogItem[];
  }> = [
    {
      scope: 'materials' as const,
      label: '재질 · 원소',
      seen: s.discovered.materials as readonly string[],
      unclaimed: s.unclaimedStipends.materials,
      items: MATERIALS.map((m, idx) => ({
        specimenNo: idx + 1,
        id: m.id,
        materialId: m.id,
        category: m.category,
        name: m.nameKo,
        tag: m.formula,
        detail: m.triviaKo + (s.license.level < 11 || m.state === 'solid' ? '' :
          ' · 특1종 중장비 동결 정산 ' + (m.requiresFreeze || m.state === 'gas' ? '×4' : '약 ×2.22') + ' · 열죽음 집행기 관할 구역 취성 추가 피해'),
        stat: materialStat(m),
        color: m.colorHex,
        hint:
          m.freezingPointK === null
            ? '현장에서 첫 표본을 한 삽이라도 채취하면 열람 인가가 발급됩니다.'
            : '현장 온도를 ' + formatTemp(m.freezingPointK) + ' 이하로 낮춰 동결 시료를 채취해야 열람할 수 있습니다.',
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
        detail: t.tier >= 6 ? COSMIC_TIERS[t.tier-1].voxelScaleKo + ' · ' + t.blurbKo : t.blurbKo,
        stat: '등급 T' + t.tier + ' (' + COSMIC_TIERS[t.tier - 1].nameKo + ') · ' + t.compositionSummaryKo,
        color: COSMIC_TIERS[t.tier - 1].accentHex,
        hint: '등급 T' + t.tier + '에서 해당 천체 철거를 완수해 준공 도장을 받으면 기록실 봉인이 해제됩니다.',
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
        stat: t.utilityKo + ' (적정 온도 ' + formatTemp(t.comfortTempK.minK) + ' ~ ' + formatTemp(t.comfortTempK.maxK) + ')',
        color: t.colorHex,
        hint: '현장 조우 기록 대기 중입니다. 해당 특성의 외계 생명체를 직접 대면하면 열람할 수 있습니다.',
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
        ' ' +
        g.seen.length +
        '/' +
        g.items.length +
        (g.unclaimed > 0 ? ' · 미수령 ' + g.unclaimed : '');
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
      '공로 훈장 ' +
        s.claimedAchievements.length +
        '/' +
        ACHIEVEMENTS.length +
        (s.unclaimedAchievementsCount > 0 ? ' · 미수령 ' + s.unclaimedAchievementsCount : ''),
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
    for (const [k,title] of ['신고대상 거대존재','광역종'].entries()) {
      const seen = k === 0 ? game.state.seenCosmicEntities.length : game.state.seenEvolvedTraits.length;
      const tab = button(title+' '+seen+'/'+(k ? 14 : 10),() => {
        if (game.overlay === 'medals') { onTabChange?.(4+k,true); game.openModal('compendium'); }
        else show(4+k,true);
      },'filter');
      stateButton(tab,i === 4+k);
      nav.append(tab);
    }
    if (i === 4) {
      for (const id of COSMIC_ENTITY_IDS) {
        const d = COSMIC_ENTITIES[id], card = el('article','inventory-card');
        card.append(el('h3','',d.nameKo),chip(d.tier+'등급 · '+d.rarity),chip(game.state.seenCosmicEntities.includes(id) ? '인수 완료' : '미인수'),
          el('p','',d.wildDescKo),el('p','cyan',d.deployedDescKo),el('small','muted',d.triviaKo));
        list.append(card);
      }
      return;
    }
    if (i === 5) {
      for (const trait of ALIEN_TRAITS) {
        const d = EVOLVED[trait.id], card = el('article','inventory-card');
        card.append(el('h3','',d.nameKo),chip(trait.nameKo),chip(game.state.seenEvolvedTraits.includes(trait.id) ? '확인' : '미확인'),
          el('p','',d.evolvedUtilityKo));
        for (const pair of EVOLVED_PAIRS) if (pair.a === trait.id) card.append(el('small','cyan',pair.nameKo+' · '+pair.effectKo));
        list.append(card);
      }
      return;
    }
    if (i === 3) {
      const all = button('모두 수령', () => game.claimAllAchievements(), 'primary');
      all.disabled = !s.unclaimedAchievementsCount;
      const actions = el('div', 'medal-actions');
      actions.append(all);
      list.append(actions);
      const buffs = { damageMult: '전 장비 위력', creditMult: '수입 배율', xpMult: '면허 경험치' };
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
        if (item.materialId) {
          const visual = el('div', 'mol-showcase');
          const stage = el('div', 'mol-stage');
          stage.append(moleculeThumb(item.materialId, 'mol-card-img'));
          setTooltip(stage, '3D 분자·결정 구조 모형\n분류 표기: ' + item.tag, item.name);
          const meta = el('div', 'mol-meta');
          if (item.category) {
            const cat = CATEGORY_INFO[item.category];
            const catChip = chip(cat.nameKo, cat.colorHex);
            catChip.classList.add('res-chip');
            catChip.prepend(resourceIcon(item.category, 'res-chip-icon'));
            meta.append(catChip);
          }
          const swatchRow = el('span', 'mol-swatch-row');
          const swatch = el('i', 'voxel-swatch');
          swatch.style.backgroundColor = item.color;
          swatchRow.append(swatch, el('small', 'muted', '3D 분자 구조'));
          meta.append(swatchRow);
          visual.append(stage, meta);
          card.append(visual, el('p', '', item.detail), el('small', 'muted', item.stat), b);
        } else {
          const tagChip = chip(item.tag);
          tagChip.classList.add('formula');
          const swatch = el('i', 'voxel-swatch');
          swatch.style.backgroundColor = item.color;
          tagChip.prepend(swatch);
          card.append(tagChip, el('p', '', item.detail), el('small', 'muted', item.stat), b);
        }
      } else card.append(el('p', 'muted', item.hint));
      list.append(card);
    }
  }
  show(Math.max(0, Math.min(5, initialTab)));
  root.append(
    nav,
    list,
    button('도감 닫기', () => game.openModal(null), 'minor'),
  );
  return root;
}
