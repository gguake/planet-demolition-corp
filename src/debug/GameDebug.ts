import type { Vec3 } from '../core/rng.ts';
import {
  ALIEN_TRAIT_IDS, ACHIEVEMENTS, CONTRACT_MODIFIERS, CORPORATE_POLICIES, PRESTIGE_PERKS, TOOLS,
  CELESTIAL_BODIES,
  estimateBody,
  getLicenseLevelDef,
  getVoxelMaxHp,
  MATERIAL_CATEGORIES,
  MATERIAL_IDS,
  SIM_STEP_SEC,
} from '../data/index.ts';
import type { ContractModifierId, CorporatePolicyId, AlienTraitId, MaterialCategory, MaterialId, ToolId } from '../data/index.ts';
import type { Game } from '../core/Game.ts';
import { SaveSystem } from '../core/SaveSystem.ts';
import type { Renderer } from '../render/Renderer.ts';
import type { AssetLoader } from '../render/AssetLoader.ts';
import { direction, offset } from '../world/Surface.ts';
import { FLAG_EXPOSED, FLAG_FROZEN } from '../world/VoxelGrid.ts';
import type { PickResult } from '../world/Picking.ts';
import { applyDamage } from '../world/damage.ts';
import { source } from '../tools/actions/mining.ts';

import { uiSnapshot } from '../ui/UiStore.ts';
export { uiSnapshot };

function tile(game: Game, i: number, j: number, k: number) {
  const g = game.site?.grid;
  if (!g || ![i, j, k].every(Number.isInteger) || !g.inBounds(i, j, k)) return -1;
  return g.index(i, j, k);
}
function aim(game: Game, index: number): PickResult | null {
  const s = game.site;
  if (!s || s.grid.isEmpty(index)) return null;
  const g = s.grid,
    p = g.worldOf(index),
    v = direction(p, game.camera.origin);
  const normals = [
    { x: 1, y: 0, z: 0 },
    { x: -1, y: 0, z: 0 },
    { x: 0, y: 1, z: 0 },
    { x: 0, y: -1, z: 0 },
    { x: 0, y: 0, z: 1 },
    { x: 0, y: 0, z: -1 },
  ];
  normals.sort((a, b) => (b.x - a.x) * v.x + (b.y - a.y) * v.y + (b.z - a.z) * v.z);
  const normal = normals.find((n) => !g.isSolidSupport(g.voxelAtWorld(p.x + n.x, p.y + n.y, p.z + n.z))) ?? normals[0];
  const { i, j, k } = g.coords(index),
    adjacentCoords = { i: i + normal.x, j: j + normal.y, k: k + normal.z };
  const point = offset(p, normal, 0.5);
  return {
    index,
    i,
    j,
    k,
    normal,
    point,
    hitPoint: point,
    adjacentIndex: g.voxelAtWorld(p.x + normal.x, p.y + normal.y, p.z + normal.z),
    adjacentCoords,
    isUnfrozenGas: g.isUnfrozenGas(index),
  };
}
export function installGameDebug(
  game: Game,
  renderer: Renderer,
  assets: AssetLoader,
  errors: string[] = [],
  readUi = () => uiSnapshot(game),
  onRender?: () => void,
) {
  function rendered<T>(result: T): T {
    onRender?.();
    return result;
  }
  const startContract = (id: string, seed?: number, modifiers?: ContractModifierId[]) => rendered(game.startContract(id, seed, modifiers));
  const setTemperature = (k: number) => rendered(game.setTemperature(k));
  const openModal = (name: string) => rendered(game.openModal(name));
  const api = {
    version: 1 as const,
    ready: false,
    buyPolicy: (id: CorporatePolicyId) => rendered(game.buyPolicy(id)),
    claimAchievement: (id: string) => rendered(game.claimAchievement(id)),
    unlockedAchievements: () => structuredClone(game.unlockedAchievements()),
    spinOff: () => rendered(game.spinOff()),
    buyPrestigePerk: (id: string) => rendered(game.buyPrestigePerk(id)),
    fuseAliens: (a: string, b: string) => rendered(game.fuseAliens(a, b)),
    rerollContractBoard: () => rendered(game.rerollContractBoard()),
    errors,
    getState() {
      const { site: s, state, tools, entities, licenseLevel } = game;
      let frozenFluidVoxels = 0,
        unfrozenFluidVoxels = 0;
      if (s)
        for (let i = 0; i < s.grid.material.length; i++) {
          const m = s.grid.materialDef(i);
          if (m && m.state !== 'solid') {
            if (s.grid.flags[i] & FLAG_FROZEN) frozenFluidVoxels++;
            else unfrozenFluidVoxels++;
          }
        }
      const aliens = entities?.aliens() ?? [];
      return structuredClone({
        phase: game.phase,
        credits: state.credits,
        resources: state.resources,
        licenseLevel,
        licenseXp: state.licenseXp,
        cosmicTools: [...state.cosmicTools],
        cosmicProject: state.cosmicProject,
        pendingGrandfatherChoice: state.pendingGrandfatherChoice,
        rank: getLicenseLevelDef(licenseLevel).rank,
        upgradeLevels: state.upgradeLevels,
        selectedTool: tools.selected,
        abductionMode: tools.abductionMode,
        bay: { used: state.bayUsed, capacity: state.bayCapacity, stacks: Object.values(state.bay) },
        site:
          s && entities
            ? {
                templateId: s.template.id,
                seed: s.seed, modifiers: s.modifiers, bonusTargetSec: s.bonusTargetSec,
                targetName: s.targetName,
                tier: s.template.tier,
                gridSize: s.grid.size,
                tempK: s.tempK,
                ambientTempK: s.ambientTempK,
                initialVoxels: s.initialVoxelCount,
                remainingVoxels: s.grid.countNonEmpty(),
                progress: s.progress(),
                complete: s.isComplete(),
                elapsedSec: s.elapsedSec,
                targetSec: s.targetSec,
                frozenFluidVoxels,
                unfrozenFluidVoxels,
                eventHorizonRemaining: s.eventHorizonRemaining(),
                entities: Object.fromEntries(
                  (['robot', 'alien', 'cryo_tower', 'dyson_cooler', 'bomb', 'cryo_bomb', 'seismic_thumper', 'nanite_hive', 'heat_death_executor','von_neumann_union','quasar_rig','vacuum_collapse_post'] as const).map((k) => [
                    k,
                    entities.count(k),
                  ]),
                ),
                aliens: {
                  native: aliens.filter((a) => a.origin === 'native').length,
                  deployed: aliens.filter((a) => a.origin === 'deployed').length,
                  species: s.species?.fullNameKo ?? null,
                },
                activeEffects: game.effects,
                tally: s.tally,
              }
            : null,
        popup: game.popup ? { eventId: game.popup.event.id, remainingSec: game.popup.remainingSec } : null,
        stats: state.stats,
        assets: assets.status(),
        discoveredMaterials: state.discoveredMaterials,
        completedTemplates: state.completedTemplates,
        seenAlienTraits: state.seenAlienTraits,
        claimedStipends: state.claimedStipends,
        market: state.market,
        prestige: state.prestige, prestigeShares: state.prestigeShares, prestigePerks: state.prestigePerks,
        policies: state.policies, claimedAchievements: state.claimedAchievements, buffs: state.buffs,
        board: state.board, endingTier: state.endingTier,
      });
    },
    getUiState: () => structuredClone(readUi()),
    openBoard: () => openModal('board'),
    openGuide: () => openModal('compendium'),
    setDrawerTab: (tab: 'shop' | 'bay' | 'market' | 'telemetry' | 'policies') => openModal(tab),
    triggerReceiptDemo: () => openModal('receipt-demo'),
    listTools: () => TOOLS.map(({ id, unlockLicenseLevel, inputMode }) => ({ id, unlockLicenseLevel, inputMode })),
    listModifiers: () => structuredClone(CONTRACT_MODIFIERS),
    listPolicies: () => CORPORATE_POLICIES.map(p => ({ ...structuredClone(p), owned: game.state.policies.includes(p.id) })),
    listAchievements: () => ACHIEVEMENTS.map(a => ({ ...structuredClone(a), progress: game.state.metrics[a.metric],
      claimed: game.state.claimedAchievements.includes(a.id) })),
    listPrestigePerks: () => PRESTIGE_PERKS.map(p => ({ ...structuredClone(p), level: game.state.prestigePerks[p.id] ?? 0 })),
    listBodies: () =>
      CELESTIAL_BODIES.map(({ id, tier, unlockLicenseLevel, gridSize }) => ({
        id,
        tier,
        unlockLicenseLevel,
        gridSize,
      })),
    getVoxel(i: number, j: number, k: number) {
      const s = game.site,
        n = tile(game, i, j, k),
        m = s?.grid.materialDef(n);
      if (!s || !m) return null;
      const frozen = !!(s.grid.flags[n] & FLAG_FROZEN);
      return {
        material: m.id,
        hp: s.grid.hp[n],
        maxHp: getVoxelMaxHp(m, frozen, s.hpScale),
        frozen,
        exposed: !!(s.grid.flags[n] & FLAG_EXPOSED),
      };
    },
    findVoxel(material?: MaterialId) {
      const g = game.site?.grid;
      if (!g) return null;
      for (let i = 0; i < g.material.length; i++)
        if (g.flags[i] & FLAG_EXPOSED && (!material || material === g.materialDef(i)?.id)) return g.coords(i);
      return null;
    },
    compareEstimate() {
      const s = game.site;
      if (!s) return null;
      const est = estimateBody(s.template, s.seed);
      return {
        templateId: s.template.id,
        expected: est.voxelCount,
        actual: s.initialVoxelCount,
        ratio: s.initialVoxelCount / est.voxelCount,
        byMaterial: Object.fromEntries(
          MATERIAL_IDS.filter((id) => est.byMaterial[id] || s.meta.compositionByMaterial[id]).map((id) => [
            id,
            { expected: est.byMaterial[id] ?? 0, actual: s.meta.compositionByMaterial[id] ?? 0 },
          ]),
        ),
      };
    },
    getPerf: () => ({ ...renderer.perf(), simMsPerStep: game.simMsPerStep }),
    addCredits: (n: number) => rendered(game.credits(n, 'debug')),
    grantCredits: (n: number) => rendered(game.credits(n, 'debug')),
    addResources: (c: MaterialCategory | 'all', n: number) => {
      for (const k of c === 'all' ? MATERIAL_CATEGORIES : [c]) game.resource(k, n);
      onRender?.();
    },
    grantAllResources: (n: number) => {
      for (const c of MATERIAL_CATEGORIES) game.resource(c, n);
      onRender?.();
    },
    setLicenseLevel: (n: number) => rendered(game.setLicenseLevel(n)),
    setUpgradeLevel: (id: string, n: number) => rendered(game.setUpgradeLevel(id, n)),
    maxUpgrades: () => rendered(game.maxUpgrades()),
    startContract,
    jumpToTemplate: startContract,
    completeContract: () => rendered(game.completeContract()),
    abandonContract: () => rendered(game.abandonContract()),
    confirmModal: () => rendered(game.confirmModal()),
    openModal,
    setTemperature,
    coolTo: setTemperature,
    destroyFraction(f: number) {
      const s = game.site;
      if (!s || !Number.isFinite(f)) return;
      let left = Math.floor(s.grid.countNonEmpty() * Math.max(0, Math.min(1, f)));
      const src = source(s, 'pickaxe');
      for (let i = 0; left > 0 && i < s.grid.material.length; i++)
        if (applyDamage(s, i, Number.MAX_VALUE, src).destroyed) left--;
      if (s.isComplete()) game.completeContract();
      onRender?.();
    },
    selectTool: (id: ToolId) => rendered(game.selectTool(id)),
    useToolAt: (i: number, j: number, k: number) => rendered(game.tools.use(aim(game, tile(game, i, j, k)))),
    holdToolAt(i: number, j: number, k: number, seconds: number) {
      const s = game.site;
      let index = tile(game, i, j, k);
      if (!s || index < 0 || !Number.isFinite(seconds) || seconds <= 0) return;
      const before = game.pick,
        center = s.gravityCenterAt(s.grid.worldOf(index));
      game.pick = aim(game, index);
      game.tools.pointerDown(game.pick);
      for (let n = 0; n < Math.floor(seconds / SIM_STEP_SEC + 1e-9) && game.site === s; n++) {
        while (index >= 0 && s.grid.isEmpty(index)) index = s.grid.stepToward(index, center);
        game.pick = aim(game, index);
        game.step(SIM_STEP_SEC);
      }
      game.tools.pointerUp();
      game.pick = game.site === s ? before : null;
      onRender?.();
    },
    spawnAlien: (t: AlienTraitId, n = 1, secondary?: AlienTraitId) => rendered(game.spawnAlien(t, n, secondary)),
    addToBay(t: AlienTraitId, n = 1) {
      if (!ALIEN_TRAIT_IDS.includes(t)) return;
      game.state.addToBay(game.makeSpecies(t), n);
      game.bus.emit('bay:changed', { used: game.state.bayUsed, capacity: game.state.bayCapacity });
      onRender?.();
    },
    triggerEvent: (id: string) => rendered(game.triggerEvent(id)),
    chooseEvent: (c: 0 | 1) => rendered(game.chooseEvent(c)),
    setTimeScale: (n: number) => {
      if (Number.isFinite(n)) game.timeScale = Math.max(0, n);
      onRender?.();
    },
    step: (n: number) => rendered(game.step(n)),
    save: () => game.save(),
    exportSave: () => SaveSystem.export(game.saveState()),
    importSave(json: string) {
      const state = SaveSystem.parse(json);
      if (!state) return false;
      game.replaceState(state);
      game.save();
      return rendered(true);
    },
    resetSave: () => rendered(game.resetSave()),
    zones: () => game.site!.meta.zones.map((z, i) => ({ ...z, voxels: game.site!.meta.zoneInitial[i + 1] })),
    focus: (center: Vec3, radius: number) => rendered(renderer.rig.focus(center, radius)),
    perf: () => renderer.perf(),
    setCamera: (az: number, polar: number, d?: number, target?: Vec3) => rendered(renderer.rig.setView(az, polar, d, target)),
    screenshot: () => renderer.screenshot(),
  };
  window.__GAME_DEBUG__ = api;
  return api;
}
declare global {
  interface Window {
    __GAME_DEBUG__: ReturnType<typeof installGameDebug>;
  }
}
