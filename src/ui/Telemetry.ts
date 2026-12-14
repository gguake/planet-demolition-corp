import { setTooltip } from './Tooltip.ts';
import { CELESTIAL_BODY_BY_ID, COSMIC_TIERS, MATERIALS, formatTemp, getAlienTrait } from '../data/index.ts';
import type { UiState } from './UiStore.ts';
import { el, hook, metric, put } from './dom.ts';

function scientific(value: number) {
  const [mantissa, exponent] = value.toExponential(2).split('e');
  const power = String(Number(exponent)).replace(/[-0-9]/g, ch => ch === '-' ? '⁻' : '⁰¹²³⁴⁵⁶⁷⁸⁹'[Number(ch)]);
  return mantissa + ' ×10' + power;
}

export function makeTelemetry(s: UiState) {
  const root = hook(el('section', 'drawer-body'), 'telemetry'),
    site = s.site;
  if (!site) {
    root.append(el('p', 'empty', '수주한 현장에서 표본을 분석합니다.'));
    return { root, update: () => {} };
  }
  const t = CELESTIAL_BODY_BY_ID[site.templateId],
    tier = COSMIC_TIERS[t.tier - 1];
  const temperature = metric('현장 온도', formatTemp(site.tempK));
  const mass = metric('잔존 질량 추정', ''),
    density = metric(t.tier >= 5 ? '평균 밀도 (성간 포함)' : '평균 밀도', ''),
    report = el('p', '');
  const composition = el('div', 'composition'),
    table = el('div');
  root.append(
    el('h3', '', t.nameKo),
    metric('분광 분류', t.spectralCode),
    metric('모형 축척', tier.voxelScaleKo),
    metric('천체 반경', scientific(t.realRadiusKm) + ' km'),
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
    const line = metric(m.nameKo + ' · ' + m.formula, '');
    table.append(line);
    return { m, segment, line };
  });
  root.append(el('h3', 'section-title', '전역 동결 단계'));
  const ladder = rows
    .filter(({ m }) => m.freezingPointK !== null && m.id in site.initialComposition)
    .sort((a, b) => b.m.freezingPointK! - a.m.freezingPointK!)
    .map(({ m }) => {
      const line = metric(m.nameKo + ' · ' + formatTemp(m.freezingPointK!), '');
      root.append(line);
      return { m, line };
    });
  if (!ladder.length) root.append(el('p', 'muted', '전 성분 고체 · 냉각 불필요'));
  root.append(el('h3', 'section-title', '토착 생물 조사'), report);
  const initialDensitySum = MATERIALS.reduce((sum, m) => sum + (site.initialComposition[m.id] ?? 0) * m.densityGcm3, 0);
  let lastComposition = '';
  return {
    root,
    update(st: UiState) {
      const a = st.site;
      if (!a) return;
      put(temperature.lastElementChild as HTMLElement, formatTemp(a.tempK));
      const signature = JSON.stringify(a.composition);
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
          const stateKo = { solid: '고체', liquid: '액체', gas: '기체', plasma: '플라스마' }[m.state];
          setTooltip(segment, '잔존 비중: ' + pct.toFixed(1) + '% (' + n.toLocaleString('ko-KR') + '칸)\n상태: ' +
            stateKo + (m.freezingPointK === null ? ' · 상시 고체' : ' · 동결점 ' + formatTemp(m.freezingPointK)),
            m.nameKo + ' (' + m.formula + ')');
          put(line.lastElementChild as HTMLElement, display.toFixed(1) + '%');
        }
        const massKg = t.realMassKg * densitySum / Math.max(Number.MIN_VALUE, initialDensitySum);
        put(mass.lastElementChild as HTMLElement, scientific(massKg) + ' kg');
        put(
          density.lastElementChild as HTMLElement,
          scientific((massKg / (((4 * Math.PI) / 3) * (t.realRadiusKm * 1e5) ** 3)) * 1000) + ' g/cm³',
        );
      }
      for (const { m, line } of ladder) {
        const frozen = a.tempK <= m.freezingPointK!;
        line.dataset.frozen = String(frozen);
        put(line.lastElementChild as HTMLElement, frozen ? '✓ 동결' : '△ 유체');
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
