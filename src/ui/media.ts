import type { MaterialCategory, MaterialId, ToolStatKey } from '../data/index.ts';
import { CATEGORY_INFO, getMaterial, getTool } from '../data/index.ts';
import { el } from './dom.ts';

const iconModules = import.meta.glob<string>('../assets/icons/*.webp', {
  eager: true,
  query: '?url',
  import: 'default',
});

const moleculeModules = import.meta.glob<string>('../assets/molecules/*.webp', {
  eager: true,
  query: '?url',
  import: 'default',
});

function indexByStem(modules: Record<string, string>): Record<string, string> {
  const map: Record<string, string> = {};
  for (const [path, url] of Object.entries(modules)) {
    const file = path.slice(path.lastIndexOf('/') + 1);
    const stem = file.replace(/\.[^.]+$/, '');
    map[stem] = url;
  }
  return map;
}

const ICONS = indexByStem(iconModules);
const MOLECULES = indexByStem(moleculeModules);

export function iconUrl(name: string): string | undefined {
  return ICONS[name];
}

export function moleculeUrl(id: MaterialId | string): string | undefined {
  return MOLECULES[id];
}

export function mediaImg(url: string, cls: string, alt = ''): HTMLImageElement {
  const img = el('img', cls);
  img.src = url;
  img.alt = alt;
  img.decoding = 'async';
  img.draggable = false;
  return img;
}

export function resourceIcon(category: MaterialCategory, cls = 'res-icon'): HTMLElement {
  const url = ICONS['res_' + category];
  if (url) return mediaImg(url, cls, CATEGORY_INFO[category].nameKo);
  return el('span', cls + ' res-fallback', CATEGORY_INFO[category].glyph);
}

export function hqIcon(cls = 'hq-icon'): HTMLElement {
  const url = ICONS['hq_support'];
  if (url) return mediaImg(url, cls, '본사 지원');
  return el('span', cls, '🏢');
}

const STAT_ICON_MAP: Record<ToolStatKey, string> = {
  spinupMaxPct: 'upg_power',
  detonations: 'upg_power',
  chargeSec: 'upg_power',
  perfectBonusPct: 'upg_power',
  carryShell: 'upg_power',
  droneCount: 'upg_power',
  shaftRadius: 'upg_power',
  advance: 'upg_power',
  pressureMaxPct: 'upg_power',
  brittlePct: 'upg_power',
  tetherPower: 'upg_power',
  tetherRange: 'upg_power',
  deployCapAdd: 'upg_power',
  autoTethers: 'upg_power',
  aftershockPct: 'upg_power',
  unfrozenBonus: 'upg_power',
  power: 'upg_power',
  powerMult: 'upg_power',
  swingsPerSec: 'upg_speed',
  swingIntervalSec: 'upg_speed',
  pulseIntervalSec: 'upg_speed',
  ticksPerSec: 'upg_speed',
  cooldownSec: 'upg_speed',
  aoeRadius: 'upg_radius',
  beamRadius: 'upg_radius',
  corridorHalfWidth: 'upg_radius',
  auraRadius: 'upg_radius',
  carryVoxels: 'upg_pierce',
  depth: 'upg_pierce',
  pierceDepth: 'upg_pierce',
  sliceThickness: 'upg_pierce',
  maxArmed: 'upg_capacity',
  maxUnits: 'upg_capacity',
  chainBonusPct: 'upg_chain',
  costMult: 'upg_discount',
  costPerTick: 'upg_discount',
  coolingKps: 'upg_cryo',
  floorTempK: 'upg_cryo',
  auraTempFactor: 'upg_cryo',
  freezeDurationSec: 'upg_cryo',
  armorPiercePct: 'upg_armor_pierce',
  yieldMult: 'upg_yield',
  creditSharePct: 'upg_yield',
  moveSpeed: 'upg_utility',
  efficiencyMult: 'upg_utility',
  stunSec: 'upg_utility',
  fuseSec: 'upg_chain',
  edgeFalloff: 'upg_radius',
};

export function upgradeIcon(owner: string, upgradeId: string, cls = 'upgrade-icon'): HTMLElement {
  const direct = ICONS['upg_' + upgradeId];
  if (direct) return mediaImg(direct, cls, upgradeId);
  if (owner !== 'global') {
    const tool = getTool(owner as Parameters<typeof getTool>[0]);
    const def = tool?.upgrades.find((u) => u.id === upgradeId);
    if (def) {
      const statUrl = ICONS[STAT_ICON_MAP[def.stat]];
      if (statUrl) return mediaImg(statUrl, cls, def.nameKo);
    }
  }
  const fallback = ICONS['upg_utility'];
  return fallback ? mediaImg(fallback, cls, upgradeId) : el('span', cls, '⚙');
}

export function moleculeThumb(id: MaterialId, cls = 'mol-img'): HTMLElement {
  const mat = getMaterial(id);
  const url = MOLECULES[id];
  if (url) return mediaImg(url, cls, mat.nameKo + ' 3D 분자 구조 (' + mat.formula + ')');
  const fallback = el('span', 'chip formula', mat.formula);
  const swatch = el('i', 'voxel-swatch');
  swatch.style.backgroundColor = mat.colorHex;
  fallback.prepend(swatch);
  return fallback;
}
