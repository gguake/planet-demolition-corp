import { setTooltip } from './Tooltip.ts';
import {
  CELESTIAL_BODY_BY_ID,
  COSMIC_TIERS,
  MATERIALS,
  UI_TEXT,
  combineModifierEffects,
  estimateBody,
  formatHp,
  formatScientific,
  formatTemp,
  getAlienTrait,
  phaseColorHex,
  resolvePhase,
} from '../data/index.ts';
import type { MaterialId, MaterialState } from '../data/index.ts';
import type { UiState } from './UiStore.ts';
import { el, hook, metric, put } from './dom.ts';
import { moleculeThumb } from './media.ts';

export function makeTelemetry(s: UiState) {
  const root = hook(el('section', 'drawer-body'), 'telemetry'),
    site = s.site;
  if (!site) {
    root.append(el('p', 'empty', '수주한 현장에서 표본을 분석합니다.'));
    return { root, update: () => {} };
  }
  const t = CELESTIAL_BODY_BY_ID[site.templateId],
    tier = COSMIC_TIERS[t.tier - 1],
    est = estimateBody(t, site.seed),
    estTotalHp = est.totalHp * combineModifierEffects(site.modifiers).hpMult;
  const temperature = metric('현장 온도', formatTemp(site.tempK));
  const totalHpRow = metric('예상 총 내구도 (동결 기준)', formatHp(estTotalHp));
  if (estTotalHp >= 1e12) setTooltip(totalHpRow, '과학 표기: ' + formatScientific(estTotalHp), '천체 예상 총 내구도');
  const mass = metric('잔존 질량 추정', ''),
    density = metric(t.tier >= 4 ? '평균 밀도 (성간 포함)' : '평균 밀도', ''),
    report = el('p', '');
  const composition = el('div', 'composition'),
    table = el('div');
  root.append(
    el('h3', '', t.nameKo),
    metric('분광 분류', t.spectralCode),
    metric('모형 축척', tier.voxelScaleKo),
    metric('천체 반경', formatScientific(t.realRadiusKm) + ' km'),
    totalHpRow,
    mass,
    density,
    temperature,
    el('h3', 'section-title', '철거 사유'),
    el('p', '', site.reasonKo),
    el('h3', 'section-title', '잔존 성분 분석'),
    composition,
    table,
  );
  const rows = MATERIALS.map((m) => {
    const segment = el('i', 'seg');
    segment.style.background = m.colorHex;
    composition.append(segment);
    const line = el('div', 'metric telemetry-mat');
    const label = el('span', 'telemetry-mat-label');
    const thumb = moleculeThumb(m.id, 'mol-mini-img');
    label.append(thumb, m.nameKo);
    setTooltip(label, m.nameKo + ' (' + m.nameEn + ')\n조성: ' + m.formula, m.nameKo);
    line.append(label, el('strong', '', ''));
    table.append(line);
    return { m, segment, line };
  });
  if (site.tier >= 6) root.append(el('p', 'cyan', '동결 정산 · 특이 재질과 기체 ×4 · 액체와 플라스마 약 ×2.22 · 열죽음 집행기 관할 구역 취성 추가 피해'));
  root.append(el('h3', 'section-title', UI_TEXT.telemetryPhaseHeader));
  const ladder = rows
    .filter(({ m }) => m.freezingPointK !== null && m.id in site.initialComposition)
    .sort((a, b) => b.m.freezingPointK! - a.m.freezingPointK!)
    .map(({ m }) => {
      const condense = m.boilingPointK == null ? '' : '액화 ' + formatTemp(m.boilingPointK) + ' / ';
      const line = metric(m.nameKo + ' · ' + condense + '동결 ' + formatTemp(m.freezingPointK!), '');
      root.append(line);
      return { m, line };
    });
  if (!ladder.length) root.append(el('p', 'muted', '전 성분 고체 · 냉각 불필요'));
  root.append(el('h3', 'section-title', '토착 생물 조사'), report);
  const initialDensitySum = MATERIALS.reduce((sum, m) => sum + (site.initialComposition[m.id] ?? 0) * m.densityGcm3, 0);
  let lastComposition = '';
  const prevPhases = new Map<MaterialId, MaterialState>();
  return {
    root,
    update(st: UiState) {
      const a = st.site;
      if (!a) return;
      put(temperature.lastElementChild as HTMLElement, formatTemp(a.tempK));
      const phases = new Map(ladder.map(({ m }) => {
        const phase = resolvePhase(m, prevPhases.get(m.id) ?? null, a.tempK, false);
        prevPhases.set(m.id, phase);
        return [m.id, phase] as const;
      }));
      const signature = JSON.stringify(a.composition) + Array.from(phases.values()).join(',');
      if (signature !== lastComposition) {
        lastComposition = signature;
        const total = Math.max(1, Object.values(a.composition).reduce((sum, n) => sum + n, 0));
        let count = 0, tenths = 0, densitySum = 0;
        rows.sort((x, y) => (a.composition[y.m.id] ?? 0) - (a.composition[x.m.id] ?? 0));
        for (const { m, segment, line } of rows) {
          const n = a.composition[m.id] ?? 0,
            pct = (100 * n) / total;
          count += n;
          densitySum += n * m.densityGcm3;
          const cumulative = Math.round(1000 * count / total);
          const display = (cumulative - tenths) / 10;
          tenths = cumulative;
          segment.hidden = line.hidden = !n;
          composition.append(segment);
          table.append(line);
          segment.style.width = pct + '%';
          const phase = phases.get(m.id) ?? 'solid';
          const phaseKo = { solid: '고체 (동결)', liquid: '액체', gas: '기체', plasma: '플라스마' }[phase];
          const state = m.freezingPointK === null ? '상태: 고체 · 상시 고체' : '현재 상태: ' + phaseKo +
            (m.boilingPointK == null ? '' : ' · 액화점 ' + formatTemp(m.boilingPointK)) +
            ' · 동결점 ' + formatTemp(m.freezingPointK);
          segment.style.background = phaseColorHex(m, phase, t.paletteOverrides?.[m.id]);
          setTooltip(segment, '잔존 비중: ' + pct.toFixed(1) + '% (' + n.toLocaleString('ko-KR') + '칸)\n' + state,
            m.nameKo + ' (' + m.formula + ')');
          put(line.lastElementChild as HTMLElement, display.toFixed(1) + '%');
        }
        const massKg = t.realMassKg * densitySum / Math.max(Number.MIN_VALUE, initialDensitySum);
        put(mass.lastElementChild as HTMLElement, formatScientific(massKg) + ' kg');
        put(
          density.lastElementChild as HTMLElement,
          formatScientific((massKg / (((4 * Math.PI) / 3) * (t.realRadiusKm * 1e5) ** 3)) * 1000) + ' g/cm³',
        );
      }
      for (const { m, line } of ladder) {
        const phase = phases.get(m.id);
        line.dataset.frozen = String(phase === 'solid');
        line.dataset.phase = phase ?? 'solid';
        const badge = phase === 'solid' ? UI_TEXT.telemetryPhaseSolid
          : m.boilingPointK == null ? UI_TEXT.telemetryPhaseFluid
          : phase === 'liquid' ? UI_TEXT.telemetryPhaseLiquid : UI_TEXT.telemetryPhaseGas;
        put(line.lastElementChild as HTMLElement, badge);
      }
      put(
        report,
        a.native
          ? a.native.name + ' · ' + a.nativeCount + '개체 · ' + getAlienTrait(a.native.primary).utilityKo
          : '토착 개체 미검출',
      );
    },
  };
}
