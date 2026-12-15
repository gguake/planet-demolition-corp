import { EventBus } from '../core/EventBus.ts';
import { hashInt, mulberry32 } from '../core/rng.ts';
import type { Vec3 } from '../core/rng.ts';
import {
  COMPLETION_THRESHOLD,
  GENERIC_REASON_CHANCE,
  pickDemolitionReason, rollContractModifiers, combineModifierEffects,
  getPolicyStats, getPrestigeStats, getAchievementBuffs, MIN_TEMPERATURE_K,
  GALAXY_REQUIRES_BLACK_HOLE,
  MATERIAL_CATEGORIES,
  MATERIALS,
  generateNoticeNumber,
  generateTargetName,
  getLicenseLevelDef,
  getLicenseLevelForXp,
  instantiateTemplate, getMaterial,
  getVoxelMaxHp,
} from '../data/index.ts';
import type { ContractModifierId, PolicyStats, PrestigeStats, AchievementBuffs, CelestialBodyTemplate, MaterialCategory, MaterialId, UpgradeLevels } from '../data/index.ts';
import { generateBody } from './BodyGenerator.ts';
import type { SiteMeta } from './BodyGenerator.ts';
import { Thermal } from './Thermal.ts';
import { FLAG_FROZEN } from './VoxelGrid.ts';
import type { VoxelGrid } from './VoxelGrid.ts';

const protectedMaterials = MATERIALS.filter(m => m.requiresFreeze);

export interface SiteAccount {
  credits: number;
  resources: Record<MaterialCategory, number>;
  licenseXp: number;
  upgradeLevels: UpgradeLevels;
}
export interface SiteTally {
  voxelIncome: number;
  consumableSpend: number;
  consumablesUsed: number;
  maxChainDepth: number;
  abducted: number;
  fluidDestroyed: number;
  unfrozenDestroyed: number;
  civilizationDestroyed: number;
}

export function createOffer(template: CelestialBodyTemplate, seed: number) {
  const rng = mulberry32(hashInt(seed));
  const targetName = generateTargetName(template, rng);
  const noticeNumber = generateNoticeNumber(rng);
  const reasonKo = rng() < GENERIC_REASON_CHANCE ? pickDemolitionReason(template.tier, rng) : template.demolitionOrderReasonKo;
  const modifiers = template.id === 'asteroid_c' ? [] : rollContractModifiers(template.tier, rng);
  return { templateId: template.id, seed, targetName, noticeNumber, reasonKo, modifiers };
}

export interface SiteBuffs {
  policyStats: PolicyStats;
  prestigeStats: PrestigeStats;
  achievementBuffs: AchievementBuffs;
}

export class Site {
  readonly modifiers: ContractModifierId[];
  readonly modEffects;
  readonly rng;
  buffs: SiteBuffs;
  bonusTargetSec = 0;
  hasDeployedCrab = false;
  localYield: (index: number) => { credits: number; units: number } = () => ({ credits: 1, units: 1 });
  disturb: (pos: Vec3) => void = () => {};
  auditDamage: (index: number) => number = () => 1;
  get hpScale() { return this.template.hpScale * this.modEffects.hpMult; }
  get ambientTempK() { return Math.max(0.01, this.template.ambientTempK + this.modEffects.tempOffsetK); }
  get reheatRate() { return this.template.reheatRate * this.modEffects.reheatMult; }
  get effectiveCostMult() {
    return this.template.siteCostMult * this.modEffects.costMult * this.buffs.policyStats.consumableCostMult;
  }
  /** Particle, ring and device scale. A system is wide, but its worlds are T3-sized. */
  get detailSize() { return this.template.structure.kind === 'star_system' ? 47 : this.grid.size; }
  get detailRadius() { return this.template.structure.kind === 'star_system' ? 22 : this.radius; }
  get targetSec() { return this.template.targetClearSec + this.bonusTargetSec; }
  readonly template: CelestialBodyTemplate;
  readonly seed: number;
  readonly targetName: string;
  readonly noticeNumber: string;
  readonly reasonKo: string;
  readonly grid: VoxelGrid;
  readonly meta: SiteMeta;
  readonly thermal: Thermal;
  readonly freezeStagesK: number[];
  readonly phaseThresholds: ReadonlyArray<{ tempK: number; kind: 'condense' | 'freeze' }>;
  readonly radius: number;
  readonly bus: EventBus;
  readonly account: SiteAccount;
  readonly initialActive: Uint32Array;
  readonly initialMaterial: Uint8Array;
  readonly initialCivVoxels: number;
  readonly damagedLiquids = new Set<number>();
  readonly tally: SiteTally = {
    voxelIncome: 0,
    consumableSpend: 0,
    consumablesUsed: 0,
    maxChainDepth: 0,
    abducted: 0,
    fluidDestroyed: 0,
    unfrozenDestroyed: 0,
    civilizationDestroyed: 0,
  };
  readonly initialTempK: number;
  tempK: number;
  elapsedSec = 0;
  destroyedVoxels = 0;
  addedVoxels = 0;
  eventDamageMult = 1;
  eventVoxelCreditMult = 1;
  alienCreditMult = 1;

  constructor(template: CelestialBodyTemplate, seed: number, bus = new EventBus(), account?: SiteAccount,
    modifiers: ContractModifierId[] | undefined = undefined, buffs: SiteBuffs = {
      policyStats: getPolicyStats([]), prestigeStats: getPrestigeStats({}, 0), achievementBuffs: getAchievementBuffs([]),
    }) {
    template = instantiateTemplate(template, seed);
    const offer = createOffer(template, seed);
    this.modifiers = [...(modifiers ?? offer.modifiers)];
    this.modEffects = combineModifierEffects(this.modifiers);
    this.buffs = buffs;
    this.rng = mulberry32(seed ^ 0xC417);
    this.template = template;
    this.seed = seed;
    this.targetName = offer.targetName;
    this.noticeNumber = offer.noticeNumber;
    this.reasonKo = offer.reasonKo;
    this.bus = bus;
    this.account = account ?? {
      credits: 0,
      resources: Object.fromEntries(MATERIAL_CATEGORIES.map((c) => [c, 0])) as Record<MaterialCategory, number>,
      licenseXp: 0,
      upgradeLevels: {},
    };
    this.initialTempK = Math.max(MIN_TEMPERATURE_K, template.initialTempK + this.modEffects.tempOffsetK);
    this.tempK = this.initialTempK;
    const { grid, meta } = generateBody({
      ...template, hpScale: this.hpScale, initialTempK: this.tempK,
    }, seed, this.modEffects.nativeSpawnMult);
    this.grid = grid;
    this.meta = meta;
    this.zoneLeft = new Uint32Array(meta.zoneInitial.length);
    this.initialCivVoxels = MATERIALS.reduce((n, m) =>
      n + (m.category === 'civilization' ? meta.compositionByMaterial[m.id] ?? 0 : 0), 0);
    this.initialActive = grid.sortedActive();
    this.initialMaterial = new Uint8Array(grid.material);
    this.freezeStagesK = [
      ...new Set(
        MATERIALS.filter((m) => meta.compositionByMaterial[m.id]).flatMap((m) =>
          m.freezingPointK === null || m.freezingPointK >= this.tempK ? [] : [m.freezingPointK],
        ),
      ),
    ].sort((a, b) => b - a);
    const top = Math.max(this.initialTempK, this.ambientTempK);
    const condensation = new Set(MATERIALS.flatMap(m =>
      meta.compositionByMaterial[m.id] && m.boilingPointK != null && m.boilingPointK < top ? [m.boilingPointK] : [],
    ));
    this.phaseThresholds = [
      ...this.freezeStagesK.map(tempK => ({ tempK, kind: 'freeze' as const })),
      ...Array.from(condensation, tempK => ({ tempK, kind: 'condense' as const })),
    ].sort((a, b) => b.tempK - a.tempK);
    let extent = 0;
    for (const i of this.initialActive) {
      const p = grid.worldOf(i);
      extent = Math.max(extent, Math.hypot(Math.abs(p.x) + 0.5, Math.abs(p.y) + 0.5, Math.abs(p.z) + 0.5));
    }
    this.radius = extent;
    this.thermal = new Thermal(this);
  }
  private get licenseDamageMult() {
    return getLicenseLevelDef(getLicenseLevelForXp(this.account.licenseXp)).globalDamageMult;
  }
  private get baseDamageMult() {
    return this.licenseDamageMult * this.buffs.policyStats.damageMult * this.buffs.prestigeStats.damageMult * this.buffs.achievementBuffs.damageMult;
  }
  get damageMult() {
    return this.baseDamageMult * this.eventDamageMult;
  }
  set damageMult(multiplier: number) {
    this.eventDamageMult = multiplier / this.baseDamageMult;
  }
  get initialVoxelCount() {
    return this.meta.initialVoxelCount;
  }
  get species() {
    return this.meta.nativeSpecies;
  }
  get subBodies() {
    return this.meta.bodies;
  }
  get completed() {
    return this.isComplete();
  }
  disasterStage(): 0 | 1 | 2 {
    if (this.progress() >= 0.70) return 2;
    return this.progress() >= 0.35 ||
      (this.initialCivVoxels > 0 && this.tally.civilizationDestroyed >= this.initialCivVoxels * 0.5) ? 1 : 0;
  }
  progress() {
    return Math.max(0, this.destroyedVoxels / (this.initialVoxelCount + this.addedVoxels));
  }
  private clearanceAt = -1;
  private readonly zoneLeft: Uint32Array;
  /** Share of each landmark already removed. Recounted only after the topology changed. */
  zoneClearance(zone: number) {
    const { grid, meta } = this;
    if (this.clearanceAt !== grid.topologyRevision) {
      this.clearanceAt = grid.topologyRevision;
      this.zoneLeft.fill(0);
      for (let n = 0; n < grid.activeCount; n++) this.zoneLeft[meta.zoneOf[grid.active[n]]]++;
    }
    return 1 - this.zoneLeft[zone + 1] / Math.max(1, meta.zoneInitial[zone + 1]);
  }
  /** Camera target: the body itself, or the densest remaining stretch of a belt, jet or disk. */
  zoneFocus(zone: number): { center: Vec3; radius: number } {
    const { grid, meta } = this, z = meta.zones[zone];
    if (z.radius <= 32) return { center: z.center, radius: z.radius };
    const bricks = new Map<number, number>();
    let top = -1, most = 0;
    for (const i of grid.active.subarray(0, grid.activeCount)) {
      if (meta.zoneOf[i] !== zone + 1) continue;
      const b = grid.brickOf(i), n = (bricks.get(b) ?? 0) + 1;
      bricks.set(b, n);
      if (n > most || (n === most && b < top)) { most = n; top = b; }
    }
    if (top < 0) return { center: z.center, radius: 32 };
    return { center: grid.brickCenter(top), radius: 13 };
  }
  placeDynamicVoxel(index: number, id: MaterialId, deferFreeze = false) {
    if (!Number.isInteger(index) || this.grid.latticeKey(index) < 0 || !this.grid.isEmpty(index)) return false;
    const mat = getMaterial(id);
    this.grid.set(index, id, getVoxelMaxHp(mat, mat.state === 'solid', this.hpScale));
    if (this.meta.zoneOf.length) this.meta.zoneOf[index] = 0; // slag never counts against a landmark
    this.addedVoxels++;
    this.bus.emit('voxel:placed', { index, material: id });
    if (!deferFreeze) this.thermal.freezePass();
    return true;
  }
  freezeGuidance() {
    const galaxy = this.template.structure.kind === 'galaxy';
    if (!galaxy && this.template.tier < 7) return null;
    const atInspection = this.progress() >= COMPLETION_THRESHOLD;
    const possible = protectedMaterials.reduce((n, m) =>
      this.tempK > m.freezingPointK! ? n + this.grid.countMaterial(m.id) : n, 0);
    if (!possible || (!atInspection && possible < this.grid.countNonEmpty())) return null;
    if (galaxy && atInspection && !this.eventHorizonRemaining() && possible < this.grid.countNonEmpty()) return null;
    let blocked = 0, ultra = false;
    for (const i of this.grid.fluid.subarray(0, this.grid.fluidCount)) {
      const m = this.grid.materialDef(i);
      if (m?.requiresFreeze && !(this.grid.flags[i] & FLAG_FROZEN) && this.tempK > m.freezingPointK!) {
        blocked++;
        ultra ||= m.id !== 'event_horizon' && m.id !== 'dark_matter';
      }
    }
    if (!blocked || (!atInspection && blocked < this.grid.countNonEmpty())) return null;
    return ultra ? 'ultraCryoGuidance' : 'horizonGuidance';
  }
  isComplete() {
    return (
      this.progress() >= COMPLETION_THRESHOLD &&
      !(this.template.tier >= 7 && this.freezeGuidance()) &&
      (!GALAXY_REQUIRES_BLACK_HOLE || this.template.structure.kind !== 'galaxy' || !this.eventHorizonRemaining())
    );
  }
  eventHorizonRemaining() {
    return this.grid.countMaterial('event_horizon');
  }
  applySavedVoxels(
    cleared: readonly number[],
    damaged: readonly [number, number][],
    added: ReadonlyArray<[number, MaterialId, number]> = [],
  ) {
    for (const index of cleared) {
      if (index < 0 || index >= this.grid.material.length || this.grid.isEmpty(index)) continue;
      this.grid.clear(index);
      this.destroyedVoxels++;
    }
    const restored: [number, number][] = [];
    for (const [index, id, hp] of added)
      if (this.placeDynamicVoxel(index, id, true)) restored.push([index, hp]);
    this.thermal.freezePass();
    this.restoreDamage([...restored, ...damaged]);
  }
  restoreDamage(damaged: readonly [number, number][]) {
    for (const [index, hp] of damaged) {
      if (index < 0 || index >= this.grid.material.length || this.grid.isEmpty(index)) continue;
      const mat = this.grid.materialDef(index);
      if (!mat || !Number.isFinite(hp) || hp <= 0) continue;
      const maxHp = getVoxelMaxHp(mat, !!(this.grid.flags[index] & FLAG_FROZEN), this.hpScale);
      this.grid.hp[index] = Math.min(maxHp, hp);
      if (this.grid.isLiquid(index) && !mat.requiresFreeze && hp < maxHp)
        this.thermal.trackLiquid(index);
      this.grid.markChanged(index);
    }
  }
  gravityCenterAt(p: Vec3, out: Vec3 = { x: 0, y: 0, z: 0 }): Vec3 {
    const s = this.template.structure;
    if (s.kind === 'cluster' && this.meta.bodies.length > 0) {
      let closest = this.meta.bodies[0], best = Infinity;
      for (const node of this.meta.bodies) {
        const d = Math.hypot(p.x - node.center.x, p.y - node.center.y, p.z - node.center.z) - node.radius;
        if (d < best) { best = d; closest = node; }
      }
      return Object.assign(out, closest.center);
    }
    if (s.kind !== 'star_system') {
      out.x = out.y = out.z = 0;
      return out;
    }
    const owner = this.grid.voxelAtWorld(p.x, p.y, p.z);
    const zone = owner < 0 ? 0 : this.meta.zoneOf[owner];
    if (zone) return Object.assign(out, this.meta.zones[zone - 1].gravity);
    // Slag and fliers above a landmark inherit it while they remain inside its reach.
    for (const z of this.meta.zones) {
      if (z.kind !== 'mega' && z.kind !== 'natural') continue;
      if (z.gravity !== this.meta.bodies[0].center &&
        Math.hypot(p.x - z.center.x, p.y - z.center.y, p.z - z.center.z) <= z.radius + 1)
        return Object.assign(out, z.gravity);
    }
    // The belt is itself a gravity region anchored at the origin.
    const tilt = this.meta.beltPlaneTiltRad!,
      sin = Math.sin(tilt),
      cos = Math.cos(tilt);
    const height = Math.abs(p.y * cos + p.z * sin),
      r = Math.hypot(p.x, p.z * cos - p.y * sin);
    let closest = Math.hypot(
      Math.max(0, height - s.belt.thicknessVoxels / 2),
      Math.max(0, s.belt.innerRadiusVoxels - r, r - s.belt.outerRadiusVoxels),
    );
    let center = this.meta.bodies[0].center;
    for (const b of this.subBodies) {
      const gap = Math.abs(Math.hypot(p.x - b.center.x, p.y - b.center.y, p.z - b.center.z) - b.radius);
      if (gap < closest) {
        closest = gap;
        center = b.center;
      }
    }
    return Object.assign(out, center);
  }
}
