import { ALL_UPGRADES, getLicenseLevelDef, getLicenseLevelForXp, getTool, isGateTool } from '../data/index.ts';
import type { Branch, CosmicToolId, GateToolId, ToolId, UpgradeEntry, UpgradeLevels } from '../data/index.ts';

export interface Progression {
  licenseXp: number;
  cosmicTools?: readonly CosmicToolId[];
  pendingGrandfatherChoice?: boolean;
}
export interface CosmicProject {
  target: GateToolId;
  stage: 0 | 1 | 2 | 3;
  paidCredits: number;
}
export function effectiveLicenseLevel(s: Progression) {
  const raw = getLicenseLevelForXp(s.licenseXp);
  return s.pendingGrandfatherChoice || s.cosmicTools?.some(isGateTool) ? raw : Math.min(10, raw);
}
export function bankXp(s: Progression, amount: number) {
  const max = s.pendingGrandfatherChoice || s.cosmicTools?.some(isGateTool) ? Infinity : getLicenseLevelDef(12).xpRequired - 1;
  return Math.min(max, s.licenseXp + amount);
}
export type ToolAccess = 'usable' | 'retired' | 'locked' | 'undeveloped';
export function toolAccess(id: ToolId, state: Progression, siteTier: number | null): ToolAccess {
  const t = getTool(id), level = effectiveLicenseLevel(state);
  const cosmic = siteTier == null ? level >= 11 : siteTier >= 6;
  if (t.era === 'planetary') return cosmic ? 'retired' : level >= t.unlockLicenseLevel ? 'usable' : 'locked';
  if (!cosmic && siteTier !== 5 || level < 11) return 'locked';
  return state.cosmicTools?.some(tool => tool === id) ? 'usable' : 'undeveloped';
}
export function defaultTool(state: Progression, siteTier: number | null): ToolId {
  return (siteTier == null ? effectiveLicenseLevel(state) >= 11 : siteTier >= 6)
    ? state.cosmicTools?.find(isGateTool) ?? 'pickaxe' : 'pickaxe';
}
export function branchUpgrades(branch: Branch) {
  return ALL_UPGRADES.filter(u => u.owner !== 'global' && getTool(u.owner).branch === branch);
}
export function branchComplete(branch: Branch, levels: UpgradeLevels) {
  return branchUpgrades(branch).every(u => (levels[u.id] ?? 0) >= u.maxLevel);
}
export const INHERITED_BIO_UPGRADES = new Set(['beam_genome', 'beam_reeducation']);
export function canUpgrade(u: UpgradeEntry, state: Progression, level: number) {
  const license = effectiveLicenseLevel(state);
  if (license < u.unlockLicenseLevel || level >= u.maxLevel) return false;
  const limit = u.cost.cosmic;
  if (limit && level >= limit.fromLevel && license < limit.unlockLicenseLevel) return false;
  if (u.owner === 'abduction_beam' && license >= 11) return INHERITED_BIO_UPGRADES.has(u.id);
  return u.owner === 'global' || u.owner === 'abduction_beam' || toolAccess(u.owner, state, null) === 'usable';
}
