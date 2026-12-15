import { verifyEcology } from './verify-ecology.ts';
import { branchUpgrades } from '../src/core/progression.ts';
import { REV5_UPGRADES } from '../src/data/rev5Snapshot.ts';
import { curveCost } from '../src/data/upgrades.ts';
import { bioSoft } from '../src/data/bio.ts';
import { verifyZeroCredit } from './zero-credit.ts';
import {
  MATERIALS, BOIL_HYSTERESIS, THAW_HYSTERESIS, resolvePhase,
  MIN_TEMPERATURE_K, resolveAlienComfortTemp, TOOLS, UPGRADE_COSTS, getLiquidRegenPerSec, getGasOverheadDamageMult, getLocalAuraTemp,
  ALIEN_TRAITS, CELESTIAL_BODIES, CONTRACT_BOARD_SIZE, POLICY_BY_ID, getPriceIndexForLicense,
  calculateSpinOffShares, START_CREDITS, speciesStackKey, ACHIEVEMENT_BY_ID,
  BUREAUCRATIC_EVENTS,
  BYPASS_PREVIEW_SEC,
  CHAIN_DETONATION_DELAY_SEC,
  COMPLETION_THRESHOLD,
  EVENT_AUTO_DISMISS_SEC,
  formatHp,
  getAlienTrait,
  getLicenseLevelDef,
  getMaterial,
  getToolUsageCost,
  getUpgradeCost,
  getVoxelMaxHp,
  LEGACY_SAVE_KEY,
  MARKET_SURGE_MULT,
  MATERIAL_CATEGORIES,
  RESEARCH_STIPEND,
  requireToolStat,
  SAVE_KEY,
  SIM_STEP_SEC,
  UI_TEXT,
} from '../src/data/index.ts';
import type { AlienBehavior, AlienTraitId, ContractModifierId, MaterialId } from '../src/data/index.ts';
import { applyDamage } from '../src/world/damage.ts';
import { swing, drillCylinder, source } from '../src/tools/actions/mining.ts';
import { blink, disasterResponse, workFactor } from '../src/entities/Alien.ts';
import { detonate } from '../src/entities/Charge.ts';
import { uiSnapshot, UiStore } from '../src/ui/UiStore.ts';
import { Game } from '../src/core/Game.ts';
import { GameState } from '../src/core/GameState.ts';
import { SaveSystem } from '../src/core/SaveSystem.ts';
import { mulberry32 } from '../src/core/rng.ts';
import { previewVoxel } from '../src/render/Effects.ts';
import { tooltipPosition } from '../src/ui/Tooltip.ts';
import { nextFocusSlot } from '../src/ui/FocusBar.ts';
import { pickVoxel } from '../src/world/Picking.ts';
import { cubeSupport, direction, offset, distance, isExposed, headroomBlocked, minable, settle, stepTo } from '../src/world/Surface.ts';
import { FLAG_EXPOSED, FLAG_FLASH, FLAG_FROZEN } from '../src/world/VoxelGrid.ts';
import type { PickResult } from '../src/world/Picking.ts';

function ok(value: unknown, message = 'assertion failed'): asserts value {
  if (!value) throw new Error(message);
}
function equal(actual: unknown, expected: unknown) {
  ok(Object.is(actual, expected), String(actual) + ' != ' + String(expected));
}
function deepEqual(actual: unknown, expected: unknown) {
  equal(JSON.stringify(actual), JSON.stringify(expected));
}
function notEqual(actual: unknown, other: unknown) {
  ok(!Object.is(actual, other));
}
const failures: string[] = [];
function test(name: string, fn: () => void) {
  try { fn(); } catch (err) {
    failures.push(name + ' ' + (err instanceof Error ? err.stack?.split('\n').filter(l => !l.includes('at ok') && !l.includes('at equal')).slice(0, 2).join(' ') : String(err)));
    console.error('FAIL ' + failures.at(-1));
    return;
  }
  console.log('PASS ' + name);
}
function near(a: number, b: number, eps = 1e-7) {
  ok(Math.abs(a - b) <= eps * Math.max(1, Math.abs(b)), a + ' != ' + b);
}
function fixture(template = 'asteroid_c') {
  const game = new Game(new GameState(), undefined, mulberry32(7));
  game.setLicenseLevel(CELESTIAL_BODIES.find(b => b.id === template)!.tier >= 6 ? 20 : 10);
  ok(game.startContract(template, 42));
  game.entities!.recallAll();
  const site = game.site!,
    g = site.grid;
  for (let i = 0; i < g.material.length; i++) g.clear(i);
  const at = (x: number, y = 0, z = 0) => g.voxelAtWorld(x, y, z);
  function put(x: number, y = 0, z = 0, hp = 100, id: MaterialId = 'regolith') {
    const i = at(x, y, z);
    ok(i >= 0, `fixture voxel outside ${g.size}³ grid at ${x},${y},${z}`);
    g.set(i, id, hp);
    return i;
  }
  function pick(x: number, y = 0, z = 0): PickResult {
    const i = at(x, y, z),
      a = at(x, y + 1, z),
      point = { x, y: y + 0.5, z };
    return {
      index: i,
      ...g.coords(i),
      point,
      hitPoint: point,
      normal: { x: 0, y: 1, z: 0 },
      adjacentIndex: a,
      adjacentCoords: g.coords(a),
    };
  }
  const spawn = (id: AlienTraitId, x: number, secondary: AlienTraitId | null = null) =>
    game.entities!.spawnAlien(game.makeSpecies(id, secondary), 'deployed', { x, y: 0, z: 0 });
  return { game, site, g, at, put, pick, spawn, entities: game.entities! };
}
function trait<K extends AlienBehavior['kind']>(id: AlienTraitId, k: K) {
  const b = getAlienTrait(id).behavior;
  equal(b.kind, k);
  return b as Extract<AlienBehavior, { kind: K }>;
}
test('pickaxe carry stops at the configured depth; robot inherits live pickaxe upgrades and obeys cap', () => {
  const { game, site, g, put, pick, entities } = fixture();
  game.setUpgradeLevel('pickaxe_power', 12);
  for (let x = 0; x <= 5; x++) put(x, 0, 0, 1);
  ok(game.tools.use(pick(5)));
  equal(site.destroyedVoxels, 1 + requireToolStat('pickaxe', 'carryVoxels', game.state.upgradeLevels));
  ok(!game.tools.use(pick(2)));
  game.step(1);
  const i = put(5, 0, 0, 1e7),
    before = g.hp[i];
  const limit = requireToolStat('slave_robot', 'maxUnits', {});
  for (let n = 0; n < limit; n++) notEqual(entities.spawnRobot(pick(5)), null);
  equal(entities.spawnRobot(pick(5)), null);
  game.setUpgradeLevel('pickaxe_power', 13);
  game.step(1.05);
  near(
    before - g.hp[i],
    limit *
      requireToolStat('pickaxe', 'power', game.state.upgradeLevels) *
      requireToolStat('slave_robot', 'powerMult', {}) *
      site.damageMult,
  );
});
test('a stranded robot crosses the sparse system to another body after its planet clears', () => {
  const game = new Game(new GameState(), undefined, mulberry32(2));
  game.setLicenseLevel(10);
  game.startContract('star_system', 2, []);
  const site = game.site!, sys = game.entities!, { grid, meta } = site;
  sys.recallAll();
  // Leave the generated planets intact, with no nearby belt or structure to intercept the hop.
  site.applySavedVoxels([...site.initialActive].filter(i => meta.zones[meta.zoneOf[i] - 1].kind !== 'planet'), []);
  const planet = meta.zones.findIndex(z => z.kind === 'planet');
  const cells = site.initialActive.filter(i => meta.zoneOf[i] === planet + 1);
  const index = cells.find(i => isExposed(site, i) && minable(site, i));
  ok(index !== undefined, 'no starting surface');
  const point = grid.worldOf(index);
  const id = sys.spawnRobot({
    index, ...grid.coords(index), point, hitPoint: point, normal: { x: 0, y: 1, z: 0 },
    adjacentIndex: -1, adjacentCoords: grid.coords(index),
  });
  ok(id !== null);
  const robot = sys.get(id)!;
  equal(robot.supportIndex, index);
  site.applySavedVoxels([...cells], []);
  equal(site.zoneClearance(planet), 1);
  for (let tick = 0; tick < 3 / SIM_STEP_SEC; tick++) {
    game.step(SIM_STEP_SEC);
    if (grid.isSolidSupport(robot.supportIndex)) break;
  }
  const destination = meta.zoneOf[robot.supportIndex] - 1;
  ok(destination >= 0 && destination !== planet, 'robot never landed on a different zone');
  ok(['star', 'planet'].includes(meta.zones[destination].kind), 'expected a different body');
  ok(distance(point, robot.pos) > 10 && distance(grid.worldOf(robot.supportIndex), robot.pos) < 2, 'hop incomplete');
});

test('slag leaves zone clearance intact and FocusBar skips cleared zones in both directions', () => {
  const game = new Game(new GameState(), undefined, mulberry32(23));
  game.setLicenseLevel(10);
  game.startContract('star_system', 23, []);
  const site = game.site!, { meta } = site;
  const order = meta.zones.map((_, i) => i);
  const planet = meta.zones.findIndex(z => z.kind === 'planet');
  ok(planet > 0 && planet + 1 < order.length);
  equal(nextFocusSlot(site, order, planet - 1, 1), planet);
  const cells = site.initialActive.filter(i => meta.zoneOf[i] === planet + 1);
  site.applySavedVoxels([...cells], []);
  const shares = order.map(i => site.zoneClearance(i));
  equal(shares[planet], 1);
  ok(!site.placeDynamicVoxel(-1, 'coprolite_slag'));
  ok(site.placeDynamicVoxel(cells[0], 'coprolite_slag'));
  equal(meta.zoneOf[cells[0]], 0);
  deepEqual(order.map(i => site.zoneClearance(i)), shares);
  equal(nextFocusSlot(site, order, planet - 1, 1), planet + 1);
  equal(nextFocusSlot(site, order, planet + 1, -1), planet - 1);
  equal(nextFocusSlot(site, order, order.length - 1, 1), -1);
  equal(nextFocusSlot(site, order, -1, -1), order.length - 1);
  equal(nextFocusSlot(site, [planet], -1, 1), -1);
});

test('drill cuts only its cylinder and uses camera forward on a star system', () => {
  for (const template of ['asteroid_c', 'star_system']) {
    const { game, put, pick, g, at } = fixture(template);
    for (let x = 0; x <= 5; x++) for (let z = -3; z <= 3; z++) put(x, 0, z, 20);
    game.camera.forward = { x: 0, y: 0, z: 1 };
    game.state.credits = 0;
    game.selectTool('drill');
    ok(game.tools.use(pick(4)));
    ok(g.hp[at(4)] < 20);
    equal(g.hp[at(0)], 20);
    if (template === 'star_system') {
      ok(g.hp[at(4, 0, 2)] < 20);
      equal(g.hp[at(2)], 20);
    } else {
      ok(g.hp[at(2)] < 20);
      equal(g.hp[at(4, 0, 2)], 20);
    }
  }
});
test('mixed bomb chain staggers twice, applies depth-scaled falloff, freezes fluid before damage and later thaws', () => {
  const { game, site, g, put, pick, entities } = fixture();
  game.setLicenseLevel(1);
  const log: { t: number; depth: number; kind: string }[] = [];
  game.bus.on('explosion', (e) => log.push({ t: site.elapsedSec, depth: e.chainDepth, kind: e.kind }));
  // Bomb A detonates on support loss. The later fuses are still armed when its wave arrives.
  const first = put(-2);
  put(0);
  put(3);
  entities.armCharge('bomb', pick(-2));
  entities.armCharge('cryo_bomb', pick(0));
  entities.armCharge('bomb', pick(3));
  game.setTemperature(400);
  const mat = getMaterial('water'),
    water = put(0, 2, 0, getVoxelMaxHp(mat, false, site.template.hpScale), 'water');
  const before = g.hp[water],
    target = put(4, 1, 0, 1000);
  g.clear(first);
  game.step(0.5);
  deepEqual(
    log.map((e) => e.depth),
    [0, 1, 2],
  );
  deepEqual(
    log.map((e) => e.kind),
    ['bomb', 'cryo', 'bomb'],
  );
  for (let i = 1; i < log.length; i++)
    ok(
      log[i].t - log[i - 1].t >= CHAIN_DETONATION_DELAY_SEC &&
        log[i].t - log[i - 1].t <= CHAIN_DETONATION_DELAY_SEC + SIM_STEP_SEC,
    );
  const stat = (k: 'power' | 'chainBonusPct' | 'edgeFalloff' | 'aoeRadius') => requireToolStat('bomb', k, {});
  near(
    1000 - g.hp[target],
    stat('power') * (1 + 2 * stat('chainBonusPct')) * (1 + (stat('edgeFalloff') - 1) / stat('aoeRadius')),
  );
  ok(g.flags[water] & FLAG_FLASH);
  near(
    g.hp[water] / getVoxelMaxHp(mat, true, site.template.hpScale),
    before / getVoxelMaxHp(mat, false, site.template.hpScale),
  );
  game.step(requireToolStat('cryo_bomb', 'freezeDurationSec', {}) + 0.5);
  equal(g.flags[water] & FLAG_FLASH, 0);
});
test('cooling sources add, local freezing preserves HP ratio, moving/removing the tower rebuilds its aura', () => {
  const { game, site, put, pick, g, entities, spawn } = fixture();
  game.setTemperature(400);
  const mat = getMaterial('water'),
    hp = getVoxelMaxHp(mat, false, site.template.hpScale);
  const fluid = put(3, 0, 0, hp * 0.45, 'water'),
    support = put(2);
  put(1);
  const device = entities.spawnDevice('cryo_tower', pick(2))!;
  ok(g.flags[fluid] & FLAG_FROZEN);
  near(g.hp[fluid] / getVoxelMaxHp(mat, true, site.template.hpScale), 0.45);
  game.setUpgradeLevel('beam_reeducation', 2);
  spawn('entropy_eater', 1);
  const b = trait('entropy_eater', 'cooler');
  near(
    entities.coolingSources().reduce((n, s) => n + s.coolingKps, 0),
    requireToolStat('cryo_tower', 'coolingKps', {}) +
      (b.coolingKps + site.template.ambientTempK * b.coolingPctOfAmbient) *
        requireToolStat('abduction_beam', 'efficiencyMult', game.state.upgradeLevels),
  );
  g.clear(support);
  game.step(SIM_STEP_SEC);
  equal(entities.get(device)!.supportIndex, site.grid.voxelAtWorld(1, 0, 0));
  const before = site.tempK;
  game.step(1);
  ok(site.tempK < before);
  entities.remove(entities.get(device)!, 'recalled');
  game.setTemperature(400);
  equal(g.flags[fluid] & FLAG_FROZEN, 0);
  near(g.hp[fluid] / hp, 0.45);
});
test('predator grows, mines in frenzy, earns crystals and ignites an eaten boomer and nearby charge', () => {
  const { game, site, put, pick, spawn, entities } = fixture();
  put(2, 0, 0, 100000);
  const pred = spawn('predator', 2)!;
  const b = trait('predator', 'hunter');
  for (let n = 0; n < b.mealsPerCrystal; n++) spawn('entropy_eater', 2);
  let bounty = 0;
  const blasts: string[] = [];
  game.bus.on('credits:changed', (e) => {
    if (e.reason === 'bounty') bounty += e.delta;
  });
  game.bus.on('explosion', (e) => blasts.push(e.kind));
  for (let i = 0; i < b.mealsPerCrystal; i++) game.step(b.eatDurationSec + 0.1);
  const e = entities.get(pred);
  ok(e?.kind === 'alien');
  equal(e.meals, b.mealsPerCrystal);
  ok(e.scale > e.baseSize);
  near(bounty, b.crystalValue * site.template.siteCostMult);
  ok(site.grid.hp[pick(2).index] < 100000);
  spawn('boomer', 2);
  game.step(b.eatDurationSec + 0.1);
  entities.armCharge('bomb', pick(2));
  game.step(trait('boomer', 'exploder').swellSec + CHAIN_DETONATION_DELAY_SEC + 0.1);
  deepEqual(blasts, ['boomer', 'bomb']);
});
test('secondary breeder divides, offspring inherit cooling, intelligent miners use current pickaxe and cost no credits', () => {
  const { game, site, put, spawn, entities } = fixture();
  const i = put(2, 0, 0, 100000);
  game.setUpgradeLevel('pickaxe_power', 4);
  spawn('intelligent', 2);
  const before = game.state.credits;
  game.step(SIM_STEP_SEC);
  near(
    100000 - site.grid.hp[i],
    requireToolStat('pickaxe', 'power', game.state.upgradeLevels) *
      trait('intelligent', 'miner').powerMult *
      site.damageMult,
  );
  equal(game.state.credits, before);
  spawn('entropy_eater', 2, 'breeder');
  const first = entities.coolingSources()[0].coolingKps;
  game.step(trait('breeder', 'divider').mitosisIntervalSec + 0.1);
  equal(entities.coolingSources().length, 2);
  equal(entities.coolingSources()[1].coolingKps, first);
});
test('lithovore seeks stronger metal, pierces its armor and pays the enriched yield', () => {
  const { game, site, g, put, spawn } = fixture();
  const soft = put(2, 0, 0, 10000),
    id = put(3, 0, 0, 10000, 'dense_iron_core');
  spawn('lithovore', 2);
  const b = trait('lithovore', 'rock_eater'),
    m = getMaterial('dense_iron_core');
  game.step(1);
  near(g.hp[soft], 10000);
  near(
    10000 - g.hp[id],
    requireToolStat('pickaxe', 'power', {}) * b.powerMult * site.damageMult +
      b.armorPiercePct * getVoxelMaxHp(m, true, site.template.hpScale),
  );
  g.hp[id] = 1;
  game.step(b.biteIntervalSec + 0.1);
  near(game.state.resources.metal, site.template.resourceScale * b.yieldMult);
});
test('abduction charges bay slots, deployment selects a stack, deployed survivor is recalled', () => {
  const { game, put, pick, entities } = fixture();
  put(2);
  const species = game.makeSpecies('lithovore', 'breeder');
  for (let i = 0; i < 3; i++) entities.spawnAlien(species, 'native', { x: 2, y: 0, z: 0 });
  ok(game.selectTool('abduction_beam'));
  ok(game.tools.use(pick(2)));
  equal(game.state.bayUsed, game.state.bayCapacity);
  equal(entities.count('alien'), 1);
  game.setAbductionMode('deploy');
  game.selectBayStack('lithovore+breeder');
  game.step(requireToolStat('abduction_beam', 'cooldownSec', {}));
  ok(game.tools.use(pick(2)));
  equal(entities.aliens().filter((e) => e.origin === 'deployed').length, 1);
  equal(game.saveState().bayUsed, game.state.bayCapacity);
  game.setAbductionMode('abduct');
  game.step(requireToolStat('abduction_beam', 'cooldownSec', {}));
  // The deployed individual has a reserved berth even if another native could otherwise fill it.
  ok(game.tools.use(pick(2)));
  equal(entities.aliens().filter((a) => a.origin === 'native').length, 1);
  game.setAbductionMode('deploy');
  game.step(requireToolStat('abduction_beam', 'cooldownSec', {}));
  ok(game.tools.use(pick(2)));
  game.abandonSite();
  equal(game.state.bayUsed, game.state.bayCapacity);
});
test('galaxy horizon blocks completion but allows unfrozen demolition and discounted salvage', () => {
  const { game, site, put, pick } = fixture('spiral_galaxy');
  put(0, 0, 0, 1, 'event_horizon');
  game.setTemperature(1);
  site.destroyedVoxels = Math.ceil(site.initialVoxelCount * COMPLETION_THRESHOLD);
  equal(site.isComplete(), false);
  equal(site.freezeGuidance(), 'horizonGuidanceCosmic');
  ok(!game.selectTool('hyperspace_bypass'));
  ok(game.selectTool('stellar_excavator') && game.tools.use(pick(0)));
  ok(site.isComplete() && site.tally.unfrozenDestroyed === 1);
  game.step(SIM_STEP_SEC);
  equal(game.phase, 'receipt');
  equal(game.receipt!.templateId, 'spiral_galaxy');
});
test('paid tools refuse without charging; drill remains free; exchange unblocks upgrades and stipend is claimable once', () => {
  const { game, site, put, pick } = fixture();
  put(2, 0, 0, 1);
  game.state.credits = 0;
  game.selectTool('bomb');
  equal(game.tools.use(pick(2)), false);
  equal(game.state.credits, 0);
  game.selectTool('drill');
  ok(game.tools.use(pick(2)));
  ok(game.claimStipend('regolith'));
  equal(game.claimStipend('regolith'), false);
  game.setUpgradeLevel('pickaxe_power', 3);
  const cost = getUpgradeCost('pickaxe_power', 3)!,
    r = cost.resource!;
  game.state.resources[r.category] = 0;
  game.state.credits = cost.credits + r.amount * game.exchangePrice(r.category);
  equal(game.upgrade('pickaxe_power'), false);
  ok(game.buyResource(r.category, r.amount));
  ok(game.upgrade('pickaxe_power'));
  near(game.state.credits, 0);
  const base = game.exchangePrice('metal');
  game.state.market = { category: 'metal', remainingSec: 1 };
  near(game.exchangePrice('metal'), base * MARKET_SURGE_MULT);
  game.step(1.1);
  near(game.exchangePrice('metal'), base);
  game.setAutoSell(true);
  game.step(1);
  put(2, 0, 0, 1);
  game.tools.use(pick(2));
  equal(game.state.resources.silicate, 0);
  ok(site.tally.voxelIncome > 0);
});
test('orbital laser bills each tick, crusher implodes after its preview, deployed boomer ignores direct tool contact', () => {
  const { game, g, put, pick, spawn, site } = fixture();
  const i = put(2, 0, 0, 1e11);
  game.state.credits = 10000;
  game.selectTool('orbital_laser');
  const p = pick(2);
  game.pick = p;
  game.tools.pointerDown(p);
  game.step(0.21);
  game.tools.pointerUp();
  near(site.tally.consumableSpend, 3 * getToolUsageCost('orbital_laser', {}, site.template.siteCostMult));
  ok(g.hp[i] < 1e11);
  game.selectTool('singularity_crusher');
  const before = g.hp[i];
  ok(game.tools.use(p));
  near(g.hp[i], before);
  game.step(0.45);
  ok(g.hp[i] < before);
  let boom = false;
  game.bus.on('explosion', (e) => {
    if (e.kind === 'boomer') boom = true;
  });
  spawn('boomer', 2);
  game.selectTool('pickaxe');
  game.tools.use(p);
  game.step(0.5);
  ok(!boom);
});
test('weighted popup times out while site clock runs; all 16 choice pairs resolve through the event system', () => {
  const { game, site } = fixture();
  game.step(25.1);
  ok(game.popup);
  const elapsed = site.elapsedSec;
  game.step(EVENT_AUTO_DISMISS_SEC + 0.1);
  equal(game.popup, null);
  ok(site.elapsedSec > elapsed);
  for (const ev of BUREAUCRATIC_EVENTS)
    for (const c of [0, 1] as const) {
      ok(game.triggerEvent(ev.id));
      game.resolveEvent(c);
      ok(game.state.credits >= 0);
    }
});
test('real frames and explicit steps share the fixed clock; paused time and site replacement cancel queued actions', () => {
  const a = fixture(),
    b = fixture();
  for (const f of [a, b]) {
    f.put(2, 0, 0, 10000);
    f.spawn('intelligent', 2);
  }
  a.game.step(2);
  for (let n = 0; n < 120; n++) b.game.update(1 / 60);
  near(a.site.elapsedSec, b.site.elapsedSec);
  near(a.g.hp[a.at(2)], b.g.hp[b.at(2)]);
  const t = b.site.elapsedSec;
  b.game.timeScale = 0;
  b.game.update(1);
  near(b.site.elapsedSec, t);
  a.game.state.credits = 1e6;
  a.game.selectTool('hyperspace_bypass');
  ok(a.game.tools.use(a.pick(2)));
  a.game.abandonContract();
  a.game.startContract('asteroid_c', 17);
  const remaining = a.game.site!.grid.countNonEmpty();
  a.game.step(1);
  equal(a.game.site!.grid.countNonEmpty(), remaining);
});
test('first contract, board diversity, promotion bonuses, ending and prestige', () => {
  const game = new Game(new GameState(), undefined, mulberry32(17));
  equal(game.phase, 'intro');
  game.confirmModal();
  equal(game.site!.template.id, 'asteroid_c');
  game.setLicenseLevel(11);
  game.state.licenseXp = getLicenseLevelDef(12).xpRequired - 1;
  let count = 0;
  game.bus.on('license:levelup', () => count++);
  game.completeContract();
  equal(count, 1);
  equal(game.modal?.kind, 'promotion');
  game.confirmModal();
  equal(game.modal?.kind, 'receipt');
  game.confirmModal();
  equal(game.phase, 'ending');
  game.confirmModal();
  equal(game.phase, 'board');
  equal(new Set(game.state.board.map((o) => o.templateId)).size, 3);
  game.acceptOffer(0);
  equal(game.site!.targetName, game.state.board[0].targetName);
  game.startNewGame();
  equal(game.state.prestige, 1);
  equal(game.phase, 'intro');
});
test('save round-trip, legacy migration, malformed backup, field validation and unavailable storage', () => {
  const state = new GameState(),
    data = new Map<string, string>();
  const store = {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => {
      data.set(k, v);
    },
    removeItem: (k: string) => {
      data.delete(k);
    },
  };
  state.licenseXp = 145;
  state.credits = 123.45;
  state.resources.metal = 42;
  state.settings.autoSell = true;
  state.market = { category: 'ice', remainingSec: 8 };
  state.discoveredMaterials = ['regolith'];
  state.claimedStipends = ['regolith'];
  state.seenAlienTraits = ALIEN_TRAITS.map((t) => t.id);
  state.addToBay({ primary: 'breeder', secondary: 'entropy_eater', nameKo: '테스트' }, 2);
  ok(SaveSystem.save(state, store));
  deepEqual(SaveSystem.load(store), state);
  const raw = JSON.parse(data.get(SAVE_KEY)!);
  raw.upgradeLevels = { pickaxe_power: 256, unknown: 1 };
  delete raw.resources;
  store.removeItem(SAVE_KEY);
  store.setItem(LEGACY_SAVE_KEY, JSON.stringify(raw));
  const loaded = SaveSystem.load(store);
  equal(loaded.upgradeLevels.pickaxe_power, 30);
  ok(!Object.hasOwn(loaded.upgradeLevels, 'unknown'));
  ok(MATERIAL_CATEGORIES.every((c) => loaded.resources[c] === 0));
  ok(data.has(SAVE_KEY));
  store.setItem(SAVE_KEY, '{');
  deepEqual(SaveSystem.load(store), new GameState());
  equal(store.getItem(SAVE_KEY + '.bak'), '{');
  SaveSystem.reset(store);
  equal(data.size, 0);
  equal(SaveSystem.save(state, null), false);
  const game = new Game(state, undefined, mulberry32(8), true, store);
  ok(game.save());
  near(SaveSystem.load(store).credits, state.credits);
  game.resetSave();
  ok(!data.has(SAVE_KEY));
  deepEqual(
    SaveSystem.load({
      ...store,
      getItem() {
        throw Error('unavailable');
      },
    }),
    new GameState(),
  );
});
test('mid-site save restores voxels, temperature, entities and deployed bay slots without duplication', () => {
  const data = new Map<string, string>();
  const store = {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => {
      data.set(k, v);
    },
    removeItem: (k: string) => {
      data.delete(k);
    },
  };
  const game = new Game(new GameState(), undefined, mulberry32(19));
  game.confirmIntro();
  equal(game.phase, 'site');
  const site = game.site!,
    g = site.grid;
  const seed = site.seed;
  game.setLicenseLevel(6);
  game.state.credits = 50000;
  game.buyUpgrade('pickaxe_power');
  game.state.addToBay({ primary: 'intelligent', secondary: null, nameKo: '저장족' }, 1);
  let targetIdx = -1,
    damagedIdx = -1;
  for (let i = 0; i < g.material.length; i++) {
    if (!g.isEmpty(i)) {
      if (targetIdx < 0) targetIdx = i;
      else if (damagedIdx < 0) {
        damagedIdx = i;
        break;
      }
    }
  }
  const pTarget = g.worldOf(targetIdx);
  g.clear(targetIdx);
  site.destroyedVoxels++;
  g.hp[damagedIdx] = 0.25;
  g.markChanged(damagedIdx);
  site.tempK = 142.5;
  const pTower = g.worldOf(damagedIdx);
  game.entities!.spawnDevice('cryo_tower', {
    index: damagedIdx,
    ...g.coords(damagedIdx),
    point: pTower,
    hitPoint: pTower,
    normal: { x: 0, y: 1, z: 0 },
    adjacentIndex: damagedIdx,
    adjacentCoords: g.coords(damagedIdx),
  });
  const initialAliens = game.entities!.aliens().length;
  game.entities!.spawnAlien(game.makeSpecies('entropy_eater'), 'native', pTarget);
  ok(game.entities!.deploy('intelligent', g.worldOf(damagedIdx)));
  equal(game.entities!.aliens().length, initialAliens + 2);
  equal(game.state.bayUsed, 0);
  ok(SaveSystem.save(game.saveState(), store));
  equal(game.saveState().bayUsed, 1);
  const reloaded = new Game(SaveSystem.load(store), undefined, mulberry32(19));
  equal(reloaded.phase, 'site');
  equal(reloaded.site!.seed, seed);
  equal(reloaded.site!.destroyedVoxels, site.destroyedVoxels);
  equal(reloaded.site!.grid.countNonEmpty(), g.countNonEmpty());
  ok(reloaded.site!.grid.isEmpty(targetIdx));
  near(reloaded.site!.grid.hp[damagedIdx], 0.25, 1e-3);
  near(reloaded.site!.tempK, 142.5, 1e-3);
  equal(reloaded.entities!.count('cryo_tower'), 1);
  equal(reloaded.entities!.aliens().length, initialAliens + 2);
  equal(reloaded.state.bayUsed, 0);
  equal(reloaded.saveState().bayUsed, 1);
  reloaded.abandonSite();
  equal(reloaded.state.bayUsed, 1);
  equal(reloaded.state.activeSite, null);
});
test('alien movement interpolates smoothly per step without single-tick teleport jumps', () => {
  const { game, put, entities, g } = fixture();
  for (let x = -2; x <= 2; x++) put(x, 4, 0, 1000, 'regolith');
  const p0 = g.worldOf(put(-2, 4, 0, 1000, 'regolith'));
  const preyId = entities.spawnAlien(
    game.makeSpecies('entropy_eater'),
    'deployed',
    g.worldOf(put(2, 4, 0, 1000, 'regolith')),
  )!;
  const predId = entities.spawnAlien(game.makeSpecies('predator'), 'deployed', p0)!;
  const pred = entities.get(predId)!;
  const prey = entities.get(preyId)!;
  let prev = { ...pred.pos },
    maxStepJump = 0,
    sawMidStep = false;
  for (let n = 0; n < 30 && entities.get(preyId); n++) {
    game.step(0.05);
    const cur = pred.pos;
    const stepDist = Math.hypot(cur.x - prev.x, cur.y - prev.y, cur.z - prev.z);
    if (stepDist > maxStepJump) maxStepJump = stepDist;
    if (pred.stepTarget >= 0 && pred.stepProgress > 0 && pred.stepProgress < 1) sawMidStep = true;
    prev = { ...cur };
    if (Math.hypot(cur.x - prey.pos.x, cur.y - prey.pos.y, cur.z - prey.pos.z) <= 1.6) break;
  }
  ok(sawMidStep, 'expected intermediate step interpolation');
  ok(maxStepJump > 0.05 && maxStepJump < 0.5, 'unexpected jump size: ' + maxStepJump);
  ok(Math.hypot(pred.pos.x - prey.pos.x, pred.pos.y - prey.pos.y, pred.pos.z - prey.pos.z) <= 1.6);
});
test('direct tool clicks (including silhouette picks) and bomb shockwaves eliminate natives', () => {
  const { game, g, put, pick, entities } = fixture();
  const spawn = (id: AlienTraitId, x: number) => entities.spawnAlien(game.makeSpecies(id), 'native', { x, y: 0, z: 0 });
  const v0 = put(0, 0, 0, 100);
  const a1Id = spawn('intelligent', 0)!;
  const a1 = entities.get(a1Id)!;
  if (a1.kind !== 'alien') throw new Error('expected alien');
  let damagedEvents = 0;
  game.bus.on('entity:damaged', (e) => {
    if (e.id === a1Id) damagedEvents++;
  });
  game.selectTool('pickaxe');
  const directPick: PickResult = { ...pick(0), point: { ...a1.pos }, entityId: a1Id };
  for (let hit = 0; hit < 4; hit++) {
    if (hit > 0) game.step(1 / requireToolStat('pickaxe', 'swingsPerSec', game.state.upgradeLevels) + 0.02);
    ok(game.tools.use(directPick));
    if (hit === 0) {
      equal(damagedEvents, 1);
      equal(g.hp[v0], 100);
      ok(a1.hp <= a1.maxHp * 0.75 + 1e-6);
    }
  }
  equal(entities.get(a1Id), undefined);

  // Silhouette pick (index = -1) still strikes alien
  put(1, 0, 0, 100);
  const a2Id = spawn('lithovore', 1)!;
  const a2 = entities.get(a2Id)!;
  if (a2.kind !== 'alien') throw new Error('expected alien');
  game.step(1 / requireToolStat('pickaxe', 'swingsPerSec', game.state.upgradeLevels) + 0.02);
  const rimPick: PickResult = {
    i: 0,
    j: 0,
    k: 0,
    index: -1,
    normal: { ...a2.up },
    point: { ...a2.pos },
    hitPoint: { ...a2.pos },
    adjacentIndex: -1,
    adjacentCoords: { i: 0, j: 0, k: 0 },
    entityId: a2Id,
  };
  ok(game.tools.use(rimPick));
  ok(a2.hp <= a2.maxHp * 0.75 + 1e-6);

  // Bomb shockwave destroys even high-HP alien within blast radius
  put(3, 0, 0, 5000);
  const toughId = spawn('lithovore', 3)!;
  game.state.credits = 1e6;
  game.selectTool('bomb');
  ok(game.tools.use(pick(3)));
  game.step(requireToolStat('bomb', 'fuseSec', game.state.upgradeLevels) + 0.1);
  equal(entities.get(toughId), undefined);
});
test('bombs and cryo bombs can arm up to maxArmed simultaneously before the first fuse detonates', () => {
  {
    const { game, put, pick, entities } = fixture();
    for (let x = -4; x <= 2; x++) put(x, 0, 0, 10000);
    game.state.credits = 1e6;
    game.selectTool('bomb');
    const cd = requireToolStat('bomb', 'cooldownSec', game.state.upgradeLevels);
    for (let i = 0; i < 3; i++) {
      if (i > 0) game.step(cd + SIM_STEP_SEC);
      ok(game.tools.use(pick(-4 + i * 2)));
    }
    equal(entities.count('bomb'), 3);
    game.step(cd + SIM_STEP_SEC);
    equal(game.tools.use(pick(2)), false);
  }
  {
    const { game, put, pick, entities } = fixture();
    for (let x = -4; x <= 2; x++) put(x, 0, 0, 100000);
    game.state.credits = 1e6;
    game.setUpgradeLevel('bomb_max_armed', 4);
    game.selectTool('bomb');
    const cd = requireToolStat('bomb', 'cooldownSec', game.state.upgradeLevels);
    const maxArmed = requireToolStat('bomb', 'maxArmed', game.state.upgradeLevels);
    equal(maxArmed, 7);
    let blasts = 0;
    game.bus.on('explosion', () => blasts++);
    for (let i = 0; i < maxArmed; i++) {
      if (i > 0) game.step(cd + SIM_STEP_SEC);
      ok(game.tools.use(pick(-4 + i)));
    }
    equal(entities.count('bomb'), 7);
    game.step(requireToolStat('bomb', 'fuseSec', game.state.upgradeLevels) + 0.6);
    equal(entities.count('bomb'), 0);
    equal(blasts, 7);
  }
  {
    const { game, put, pick, entities } = fixture();
    for (let x = -2; x <= 2; x++) put(x, 0, 0, 10000);
    game.state.credits = 1e6;
    game.selectTool('cryo_bomb');
    const cd = requireToolStat('cryo_bomb', 'cooldownSec', game.state.upgradeLevels);
    ok(game.tools.use(pick(-2)));
    game.step(cd + SIM_STEP_SEC);
    ok(game.tools.use(pick(0)));
    equal(entities.count('cryo_bomb'), 2);
    game.step(cd + SIM_STEP_SEC);
    equal(game.tools.use(pick(2)), false);
  }
});
test('native aliens do not pay credits or resources when consuming/damaging blocks, while deployed ones do', () => {
  const { game, site, g, put, entities } = fixture();
  let creditEvents = 0;
  game.bus.on('credits:changed', () => creditEvents++);
  game.setAutoSell(true);

  // Native lithovore consumes rock/metal with 0 credits and 0 resources
  const ore = put(2, 0, 0, 1, 'dense_iron_core');
  entities.spawnAlien(game.makeSpecies('lithovore'), 'native', { x: 2, y: 0, z: 0 });
  const beforeCredits = game.state.credits;
  game.step(trait('lithovore', 'rock_eater').biteIntervalSec + 0.1);
  ok(g.isEmpty(ore));
  equal(game.state.credits, beforeCredits);
  equal(game.state.resources.metal, 0);
  equal(site.tally.voxelIncome, 0);
  equal(creditEvents, 0);

  // Native intelligent does not mine blocks or earn credits
  const rock = put(-2, 0, 0, 1);
  entities.spawnAlien(game.makeSpecies('intelligent'), 'native', { x: -2, y: 0, z: 0 });
  game.step(trait('intelligent', 'miner').swingIntervalSec + 0.1);
  ok(!g.isEmpty(rock));
  equal(game.state.credits, beforeCredits);

  // Native predator eating wild prey and frenzying yields 0 crystal bounty and 0 voxel income
  const fragile = put(0, 4, 0, 1);
  entities.spawnAlien(game.makeSpecies('predator'), 'native', { x: 0, y: 4, z: 0 });
  const hunter = trait('predator', 'hunter');
  for (let i = 0; i < hunter.mealsPerCrystal; i++)
    entities.spawnAlien(game.makeSpecies('entropy_eater'), 'native', { x: 0, y: 4, z: 0 });
  for (let i = 0; i < hunter.mealsPerCrystal; i++) game.step(hunter.eatDurationSec + 0.1);
  game.step(hunter.frenzyIntervalSec + 0.1);
  ok(g.isEmpty(fragile));
  equal(game.state.credits, beforeCredits);
  equal(game.state.resources.silicate, 0);
  equal(creditEvents, 0);
});
test('attacked alien enters flee state, sprints away from hit point and startles nearby natives', () => {
  const { game, site, put, pick, entities } = fixture();
  for (let x = -4; x <= 4; x++) put(x, 4, 0, 5000);
  const a1Id = entities.spawnAlien(game.makeSpecies('lithovore'), 'native', { x: -4, y: 4, z: 0 })!;
  const a2Id = entities.spawnAlien(game.makeSpecies('entropy_eater'), 'native', { x: -4, y: 4, z: 0 })!;
  const a1 = entities.get(a1Id)!;
  const a2 = entities.get(a2Id)!;
  ok(a1.kind === 'alien' && a2.kind === 'alien');
  const startPos = { ...a1.pos };
  game.selectTool('pickaxe');
  ok(game.tools.use({ ...pick(-4, 4, 0), entityId: a1Id, point: { ...a1.pos } }));
  ok(a1.fleeUntil > site.elapsedSec);
  ok(a2.fleeUntil > site.elapsedSec);
  game.step(1.5);
  const moved = Math.hypot(a1.pos.x - startPos.x, a1.pos.y - startPos.y, a1.pos.z - startPos.z);
  ok(moved > 1.5, 'expected fleeing alien to run > 1.5 voxels, moved=' + moved);
});
test('native lithovore poops zero-value coprolite_slag and persists while deployed lithovore does not', () => {
  const data = new Map<string, string>();
  const store = {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => {
      data.set(k, v);
    },
    removeItem: (k: string) => {
      data.delete(k);
    },
  };
  const { game, site, g, put, pick, entities, spawn } = fixture();
  for (let x = -2; x <= 2; x++) put(x, 0, 0, 1, 'dense_iron_core');
  entities.spawnAlien(game.makeSpecies('lithovore'), 'native', { x: 0, y: 0, z: 0 });
  const b = trait('lithovore', 'rock_eater');
  game.step(b.biteIntervalSec * 3 + 0.5);
  ok(g.countMaterial('coprolite_slag') >= 1, 'expected wild lithovore to poop coprolite_slag');
  ok(site.addedVoxels >= 1);
  let slagIdx = -1;
  for (let i = 0; i < g.material.length; i++) if (g.materialDef(i)?.id === 'coprolite_slag') slagIdx = i;
  ok(slagIdx >= 0);
  ok(getMaterial('coprolite_slag').noYield === true);
  equal(getMaterial('coprolite_slag').basePrice, 0);
  // Save & reload must retain coprolite_slag and addedVoxels
  ok(SaveSystem.save(game.saveState(), store));
  const reloaded = new Game(SaveSystem.load(store), undefined, mulberry32(7));
  equal(reloaded.site!.grid.materialDef(slagIdx)?.id, 'coprolite_slag');
  ok(reloaded.site!.addedVoxels >= 1);
  // Breaking slag yields 0 credits & 0 resources
  const creditsBefore = reloaded.state.credits;
  const silBefore = reloaded.state.resources.silicate;
  reloaded.setLicenseLevel(12);
  reloaded.setUpgradeLevel('pickaxe_power', 40);
  reloaded.selectTool('pickaxe');
  const sw = reloaded.site!.grid.worldOf(slagIdx);
  reloaded.tools.use({
    index: slagIdx,
    ...reloaded.site!.grid.coords(slagIdx),
    point: sw,
    hitPoint: sw,
    normal: { x: 0, y: 1, z: 0 },
    adjacentIndex: slagIdx,
    adjacentCoords: reloaded.site!.grid.coords(slagIdx),
  });
  ok(reloaded.site!.grid.isEmpty(slagIdx));
  equal(reloaded.state.credits, creditsBefore);
  equal(reloaded.state.resources.silicate, silBefore);

  // Deployed lithovore never poops slag
  const dep = fixture();
  for (let x = -2; x <= 2; x++) dep.put(x, 0, 0, 1, 'dense_iron_core');
  dep.spawn('lithovore', 0);
  dep.game.step(b.biteIntervalSec * 3 + 0.5);
  equal(dep.g.countMaterial('coprolite_slag'), 0);
  void pick;
});
test('tighter completion threshold requires 97% clearance', () => {
  equal(COMPLETION_THRESHOLD, 0.97);
  const game = new Game(new GameState(), undefined, mulberry32(13));
  game.startContract('asteroid_c', 13);
  const site = game.site!,
    g = site.grid;
  const target95 = Math.floor(site.initialVoxelCount * 0.95);
  const target97 = Math.ceil(site.initialVoxelCount * 0.97);
  for (let i = 0; i < g.material.length && site.destroyedVoxels < target95; i++) {
    if (!g.isEmpty(i)) {
      g.clear(i);
      site.destroyedVoxels++;
    }
  }
  equal(site.isComplete(), false);
  for (let i = 0; i < g.material.length && site.destroyedVoxels < target97; i++) {
    if (!g.isEmpty(i)) {
      g.clear(i);
      site.destroyedVoxels++;
    }
  }
  equal(site.isComplete(), true);
});
test('new alien traits: thermovore, metallic_gleaner, frost_mite and sonic_burrower', () => {
  // Thermovore heats when native, melts slag 3x when deployed
  {
    const { game, site, g, put, entities, spawn } = fixture();
    site.tempK = 100;
    put(0, 0, 0, 10000);
    entities.spawnAlien(game.makeSpecies('thermovore'), 'native', { x: 0, y: 0, z: 0 });
    game.step(2);
    ok(site.tempK > 100, 'native thermovore should warm planet: tempK=' + site.tempK);

    entities.recallAll();
    const slag = put(2, 0, 0, 10000, 'coprolite_slag');
    spawn('thermovore', 2);
    const melter = trait('thermovore', 'melter');
    game.step(melter.meltIntervalSec + 0.1);
    ok(10000 - g.hp[slag] > 20, 'deployed thermovore should melt slag strongly');
  }
  // Metallic gleaner grants kill bounty when native & boosts voxel credits when deployed
  {
    const { game, site, put, pick, entities, spawn } = fixture();
    put(0, 0, 0, 100);
    const id = entities.spawnAlien(game.makeSpecies('metallic_gleaner'), 'native', { x: 0, y: 0, z: 0 })!;
    const h = trait('metallic_gleaner', 'hoarder');
    const cBefore = game.state.credits;
    entities.hit(entities.get(id)!, 999);
    near(game.state.credits - cBefore, h.killBounty * site.template.siteCostMult);

    spawn('metallic_gleaner', 0);
    game.step(SIM_STEP_SEC);
    near(site.alienCreditMult, 1 + h.creditBonusPerUnit);
    void pick;
  }
  // Frost mite radiates mobile freeze aura
  {
    const { game, site, g, put, entities } = fixture('lava_planet');
    game.setTemperature(400);
    const w = put(1, 0, 0, 100, 'water');
    equal(g.flags[w] & FLAG_FROZEN, 0);
    entities.spawnAlien(game.makeSpecies('frost_mite'), 'native', { x: 0, y: 0, z: 0 });
    game.step(SIM_STEP_SEC);
    ok(g.flags[w] & FLAG_FROZEN, 'frost_mite aura should freeze nearby water');
  }
  // Sonic burrower stuns robots when native & mines AoE when deployed
  {
    const { game, g, put, pick, entities, spawn } = fixture();
    const a = put(-1, 0, 0, 1000);
    const c = put(1, 0, 0, 1000);
    const b = put(0, 0, 0, 1000);
    const robId = entities.spawnRobot(pick(0))!;
    entities.spawnAlien(game.makeSpecies('sonic_burrower'), 'native', { x: 0, y: 0, z: 0 });
    const th = trait('sonic_burrower', 'thumper');
    game.step(th.thumpIntervalSec + 0.1);
    const rob = entities.get(robId)!;
    ok(rob.kind === 'robot' && rob.stunnedUntil > game.site!.elapsedSec);

    entities.recallAll();
    const before = [g.hp[a], g.hp[b], g.hp[c]];
    spawn('sonic_burrower', 0);
    game.step(th.thumpIntervalSec + 0.1);
    const hits = [a, b, c].filter((idx, k) => g.hp[idx] < before[k]).length;
    ok(hits >= 2, 'deployed sonic_burrower should damage surrounding voxels: hits=' + hits);
  }
});
test('expanded catalogs meet minimum counts', () => {
  ok(BUREAUCRATIC_EVENTS.length >= 30, 'events=' + BUREAUCRATIC_EVENTS.length);
  ok(ALIEN_TRAITS.length >= 10, 'traits=' + ALIEN_TRAITS.length);
});

function fund(game: Game) {
  game.state.credits = 1e12;
  for (const cat of MATERIAL_CATEGORIES) game.state.resources[cat] = 1e5;
}
function reload(game: Game) {
  const state = SaveSystem.parse(SaveSystem.export(game.saveState()));
  ok(state);
  return new Game(state, undefined, mulberry32(8));
}

test('all expansion structures start from the board and regenerate their geometry on load', () => {
  const game = new Game(new GameState(), undefined, mulberry32(2));
  game.setLicenseLevel(20);
  for (const id of ['local_group', 'laniakea_filament', 'bootes_void_shell', 'wormhole_throat', 'brane_collision']) {
    ok(game.startContract(id, 42));
    const s = game.site!, restored = reload(game).site!;
    equal(restored.grid.countNonEmpty(), s.initialVoxelCount);
    deepEqual(restored.meta.bodies, s.meta.bodies);
    deepEqual(restored.modifiers, s.modifiers);
    near(restored.hpScale, s.hpScale);
  }
});

test('thumper and hive pulse on schedule, bill once, and restore placement limits and timers', () => {
  for (const tool of ['seismic_thumper', 'nanite_swarm'] as const) {
    const { game, put, pick, site, g, entities } = fixture();
    const anchor = put(0, 0, 0, 1e10);
    const ore = put(1, 0, 0, 1);
    game.state.credits = 1e5;
    const alienId = entities.spawnAlien(game.makeSpecies('bureaucrat_crab'), 'native', pick(0).point)!;
    ok(game.selectTool(tool));
    const cost = getToolUsageCost(tool, {}, site.effectiveCostMult);
    ok(game.tools.use(pick(0)));
    equal(game.tools.placedCount(tool), 1);
    equal(game.tools.use(pick(0)), tool === 'seismic_thumper');
    equal(site.tally.consumableSpend, cost);
    const interval = requireToolStat(tool, 'pulseIntervalSec', {});
    game.step(interval - SIM_STEP_SEC);
    equal(g.hp[ore], 1);
    const restored = reload(game);
    equal(restored.tools.placedCount(tool), 1);
    game.step(SIM_STEP_SEC);
    ok(g.isEmpty(ore) && g.hp[anchor] < 1e10);
    near(game.state.resources.silicate, site.template.resourceScale);
    const share = tool === 'nanite_swarm' ? 1 + requireToolStat(tool, 'creditSharePct', {}) : 1;
    near(site.tally.voxelIncome, getMaterial('regolith').basePrice * site.template.valueScale * share);
    const alien = entities.get(alienId);
    if (tool === 'seismic_thumper') ok(alien?.kind === 'alien' && alien.stunnedUntil > site.elapsedSec);
  }
});

test('heat death executor cools globally, provides a local aura, and stacks cooling perks and cryo heat recovery', () => {
  const { game, site, entities, put, pick } = fixture('spiral_galaxy');
  game.state.cosmicTools.push('heat_death_executor');
  game.setLicenseLevel(20);
  fund(game);
  ok(game.buyPolicy('cryogenic_subsidy') && game.buyPolicy('orbital_mirror_tax') && game.buyPolicy('cryo_heat_recovery'));
  game.state.prestigeShares = 3;
  ok(game.buyPrestigePerk('share_cooling'));
  put(0);
  ok(game.selectTool('heat_death_executor') && game.tools.use(pick(0)));
  equal(game.tools.placedCount('heat_death_executor'), 1);
  const src = entities.coolingSources()[0], policy = site.buffs.policyStats;
  near(src.coolingKps, requireToolStat('heat_death_executor', 'coolingKps', {}) * policy.coolingMult * site.buffs.prestigeStats.coolingMult);
  near(src.floorTempK, requireToolStat('heat_death_executor', 'floorTempK', {}) * policy.freezeFloorMult);
  near(entities.auraEmitters()[0].factor, requireToolStat('heat_death_executor', 'auraTempFactor', {}));
  game.state.credits = 0;
  const t = site.tempK, earned = game.state.stats.totalCreditsEarned;
  game.step(SIM_STEP_SEC);
  near(game.state.credits, (t - site.tempK) * site.template.siteCostMult * policy.cryoHeatToCreditsPct);
  near(game.state.credits, game.state.stats.totalCreditsEarned - earned);
  game.setUpgradeLevel('cryo_helium', 1);
  entities.spawnDevice('cryo_tower', pick(0));
  near(entities.coolingSources()[1].floorTempK, 2 * policy.freezeFloorMult);
  equal(reload(game).entities!.count('heat_death_executor'), 1);
});

test('every protected thermal boundary freezes and thaws within one step; late inspection no longer requires freezing', () => {
  for (const id of ['dark_matter', 'event_horizon', 'axion_mist', 'higgs_condensate', 'chronon_lattice', 'primordial_singularity'] as const) {
    const body = id === 'dark_matter' || id === 'event_horizon' ? 'spiral_galaxy' : id === 'axion_mist' ? 'laniakea_filament' :
      id === 'higgs_condensate' ? 'wormhole_throat' : 'baby_universe';
    const { site, game, g } = fixture(body);
    const i = site.initialActive[0], fp = getMaterial(id).freezingPointK!;
    g.set(i, id, 1);
    game.setTemperature(fp * 2);
    site.thermal.update(0.001, [{ coolingKps: 1e6, floorTempK: fp }]);
    ok(g.flags[i] & FLAG_FROZEN, id + ' freeze');
    site.thermal.update(0.04);
    ok(!(g.flags[i] & FLAG_FROZEN), id + ' thaw');
    if (site.template.tier >= 8) {
      site.destroyedVoxels = Math.ceil(site.initialVoxelCount * COMPLETION_THRESHOLD);
      ok(site.isComplete());
    }
  }
});

test('wild leeches drain once per interval and deployed leeches enrich only nearby mining', () => {
  const { game, site, entities, put, pick, spawn } = fixture('desert_planet');
  put(0, 0, 0, 1e5);
  const b = trait('void_leech', 'leech');
  game.state.credits = 100;
  entities.spawnAlien(game.makeSpecies('void_leech'), 'native', pick(0).point);
  game.step(b.drainIntervalSec - SIM_STEP_SEC);
  equal(game.state.credits, 100);
  game.step(SIM_STEP_SEC);
  near(game.state.credits, 100 - b.drainIntervalSec * (b.drainCreditsPerSec + b.drainPctOfCostMult * site.template.siteCostMult));
  game.state.credits = 1;
  game.step(b.drainIntervalSec);
  near(game.state.credits, 0);
  entities.recallAll();
  spawn('void_leech', 0);
  const nearby = put(1, 0, 0, 1), far = put(7, 0, 0, 1);
  applyDamage(site, nearby, 100, source(site, 'pickaxe'));
  const first = game.state.credits;
  applyDamage(site, far, 100, source(site, 'pickaxe'));
  near(first, (game.state.credits - first) * (1 + b.bonusExoticChance));
});

test('quantum slime blinks on damage and schedule; deployed slimes duplicate ore and split within cap', () => {
  const { game, site, entities, g, put, pick, spawn } = fixture();
  for (let x = -4; x <= 4; x++) put(x, 0, 0, 1e6);
  const id = entities.spawnAlien(game.makeSpecies('quantum_slime'), 'native', pick(0).point)!;
  const a = entities.get(id)!;
  ok(a.kind === 'alien');
  const first = a.supportIndex;
  entities.hit(a, 1);
  notEqual(a.supportIndex, first);
  a.fleeUntil = 0;
  a.speed = 0;
  const afterHit = a.supportIndex;
  game.step(trait('quantum_slime', 'quantum').blinkIntervalSec + SIM_STEP_SEC);
  notEqual(a.supportIndex, afterHit);
  entities.recallAll();
  spawn('quantum_slime', 0);
  game.step(trait('quantum_slime', 'quantum').mitosisIntervalSec + 0.1);
  equal(entities.aliens().length, 2);
  let doubled = 0;
  game.bus.on('voxel:destroyed', e => { if (e.units === 2 * site.template.resourceScale) doubled++; });
  const anchor = entities.aliens()[0].supportIndex;
  for (let i = 0; i < 150; i++) {
    g.set(anchor, 'regolith', 1);
    applyDamage(site, anchor, 20, source(site, 'pickaxe'));
  }
  ok(doubled > 0 && doubled < 150);
});

test('chrono auras slow and accelerate robot swings and deployed turtles extend the saved target time', () => {
  for (const origin of ['native', 'deployed'] as const) {
    const { game, site, entities, put, pick } = fixture();
    put(0, 0, 0, 1e6);
    entities.spawnAlien(game.makeSpecies('chrono_turtle'), origin, pick(0).point);
    const id = entities.spawnRobot(pick(0))!;
    const robot = entities.get(id)!;
    ok(robot.kind === 'robot');
    robot.nextSwing = 0;
    game.step(SIM_STEP_SEC);
    const b = trait('chrono_turtle', 'chrono');
    near(robot.nextSwing - site.elapsedSec, requireToolStat('slave_robot', 'swingIntervalSec', {}) /
      (origin === 'native' ? b.nativeSlowFactor : b.deployedSpeedBoost));
    near(site.bonusTargetSec, origin === 'native' ? 0 : b.timerExtensionPerSec * SIM_STEP_SEC);
    near(reload(game).site!.targetSec, site.targetSec);
  }
});

test('crab audits manual strikes and signs the modified deep-space receipt with XP and reward bonuses', () => {
  const { game, entities, site, g, put, pick } = fixture();
  const idx = put(0, 0, 0, 1e6);
  entities.spawnAlien(game.makeSpecies('bureaucrat_crab'), 'native', pick(0).point);
  const b = trait('bureaucrat_crab', 'clerk');
  applyDamage(site, idx, 10, source(site, 'pickaxe'));
  near(1e6 - g.hp[idx], 10 * site.damageMult * b.nativeAuditTaxMult);
  game.setLicenseLevel(20);
  game.startContract('local_group', 42, ['rush_order']);
  const s = game.site!;
  game.entities!.recallAll();
  const index = s.grid.material.findIndex(Boolean);
  game.entities!.spawnAlien(game.makeSpecies('bureaucrat_crab'), 'deployed', s.grid.worldOf(index));
  game.completeContract();
  const receipt = game.receipt!;
  equal(receipt.xpGained, Math.round(s.template.licenseXp * s.modEffects.xpMult * (1 + b.xpBonusPerUnit)));
  near(receipt.baseContractReward, Math.round(s.template.baseRewardCredits * s.modEffects.rewardMult * (1 + b.rewardBonusPerUnit)));
  for (const condition of ['crab_stamped', 'deep_space', 'modifiers_active']) ok(receipt.stamps.some(st => st.condition === condition));
});

test('contract modifiers scale initial HP, freeze/thaw HP, native count, temperature, reheat and equipment bills', () => {
  const game = new Game(new GameState());
  game.setLicenseLevel(10);
  fund(game);
  const body = CELESTIAL_BODIES.find(t => t.id === 'ocean_world')!;
  game.startContract(body.id, 42, []);
  const base = game.site!;
  game.startContract(body.id, 42, ['dense_crust', 'thermal_surge', 'alien_sanctuary', 'union_audit']);
  const s = game.site!, g = s.grid;
  near(s.tempK, base.tempK + 80);
  near(s.ambientTempK, base.ambientTempK + 80);
  near(s.reheatRate, base.reheatRate * 1.4);
  ok(base.meta.nativeSpawns.length > 0);
  equal(s.meta.nativeSpawns.length, base.meta.nativeSpawns.length * 2);
  const i = g.material.findIndex((_, i) => g.materialDef(i)?.id === 'water');
  ok(i >= 0);
  const water = getMaterial('water');
  game.setTemperature(400);
  near(g.hp[i], getVoxelMaxHp(water, false, body.hpScale) * 1.35);
  g.hp[i] /= 2;
  game.setTemperature(100);
  near(g.hp[i], getVoxelMaxHp(water, true, body.hpScale) * 1.35 / 2);
  const loaded = reload(game).site!;
  near(loaded.grid.hp[i], g.hp[i], 1e-5);
  deepEqual(loaded.modifiers, s.modifiers);
  game.setLicenseLevel(20);
  ok(game.buyPolicy('hazard_pay_waiver'));
  game.setUpgradeLevel('seismic_cost_mult', 2);
  game.setUpgradeLevel('market_negotiation', 2);
  const p = { index: i, ...g.coords(i), normal: { x: 0, y: 1, z: 0 }, point: g.worldOf(i),
    hitPoint: g.worldOf(i), adjacentIndex: i, adjacentCoords: g.coords(i) };
  ok(game.selectTool('seismic_thumper') && game.tools.use(p));
  equal(s.tally.consumableSpend, getToolUsageCost('seismic_thumper', game.state.upgradeLevels, body.siteCostMult * 1.35 * 0.8));
});

test('policy purchase is atomic; bulk permit increases board size and discounts a top-tier reroll', () => {
  const game = new Game(new GameState(), undefined, mulberry32(5));
  equal(game.buyPolicy('bulk_permit'), false);
  game.setLicenseLevel(8);
  game.state.credits = 1e7;
  const before = game.state.credits;
  equal(game.buyPolicy('bulk_permit'), false);
  equal(game.state.credits, before);
  game.state.resources.civilization = 60;
  ok(game.buyPolicy('bulk_permit'));
  equal(game.state.resources.civilization, 0);
  equal(game.state.credits, before - POLICY_BY_ID.bulk_permit.creditCost);
  equal(game.buyPolicy('bulk_permit'), false);
  equal(game.state.stats.maxPoliciesOwned, 1);
  const boardSize = CONTRACT_BOARD_SIZE + 1;
  equal(game.state.board.length, boardSize);
  const seeds = game.state.board.map(o => o.seed);
  const balance = game.state.credits;
  let changes = 0;
  game.bus.on('board:changed', () => changes++);
  ok(game.rerollContractBoard());
  equal(changes, 1);
  equal(balance - game.state.credits, Math.round(50 * getPriceIndexForLicense(8) * 0.75));
  ok(game.state.board.some(o => !seeds.includes(o.seed)));
  const highest = Math.max(...CELESTIAL_BODIES.filter(t => t.unlockLicenseLevel <= 8).map(t => t.tier));
  ok(game.state.board.some(o => CELESTIAL_BODIES.some(t => t.id === o.templateId && t.tier === highest)));
  deepEqual(reload(game).state.board, game.state.board);
});

test('critical hits, recycled slag and depth-scaled bomb chains update payouts and lifetime counters', () => {
  const { game, site, entities, g, put, pick } = fixture();
  fund(game);
  for (const policy of ['ergonomic_pickaxes', 'slag_recycling', 'chain_detonation_manual'] as const) ok(game.buyPolicy(policy));
  const idx = put(0, 0, 0, 1e6);
  let crits = 0;
  game.bus.on('crit:hit', () => crits++);
  for (let i = 0; i < 300; i++) applyDamage(site, idx, 1, source(site, 'pickaxe'));
  ok(crits > 0 && crits < 300);
  equal(crits, game.state.stats.criticalHits);
  near(1e6 - g.hp[idx], site.damageMult * (300 + crits * (site.buffs.policyStats.critMult - 1)));
  const old = site.tally.voxelIncome, units = game.state.resources.silicate;
  applyDamage(site, put(2, 0, 0, 1, 'coprolite_slag'), 10, source(site, 'pickaxe'));
  near(site.tally.voxelIncome - old, site.buffs.policyStats.slagCreditValue * site.template.valueScale);
  equal(game.state.resources.silicate, units);
  equal(game.state.stats.slagDestroyed, 1);
  const bomb = entities.get(entities.armCharge('bomb', pick(0))!)!;
  ok(bomb.kind === 'bomb');
  bomb.pos = g.worldOf(idx);
  bomb.chainDepth = 2;
  const hp = g.hp[idx];
  detonate(entities, bomb);
  near(hp - g.hp[idx], site.damageMult * requireToolStat('bomb', 'power', {}) *
    (1 + 2 * (requireToolStat('bomb', 'chainBonusPct', {}) + site.buffs.policyStats.chainBonusAdd)));
  equal(game.state.stats.maxChainDepth, 2);
});

test('achievement unlocks once, claims a flat reward, promotes, persists, and buffs subsequent damage', () => {
  const game = new Game(new GameState(), undefined, mulberry32(99));
  let notices = 0;
  game.bus.on('achievement:unlocked', e => { if (e.id === 'first_day') notices++; });
  equal(game.claimAchievement('first_day'), false);
  game.confirmIntro();
  game.completeContract();
  equal(notices, 1);
  ok(game.unlockedAchievements().some(a => a.id === 'first_day'));
  const medal = ACHIEVEMENT_BY_ID.first_day;
  game.state.licenseXp = getLicenseLevelDef(2).xpRequired - medal.rewardXp;
  const xp = game.state.licenseXp, credits = game.state.credits, earned = game.state.stats.totalCreditsEarned;
  ok(game.claimAchievement(medal.id));
  equal(game.state.licenseXp, xp + medal.rewardXp);
  equal(game.licenseLevel, 2);
  const income = medal.rewardCredits + getLicenseLevelDef(2).promotionBonusCredits;
  equal(game.state.credits, credits + income);
  equal(game.state.stats.totalCreditsEarned, earned + getLicenseLevelDef(2).promotionBonusCredits);
  equal(notices, 1);
  equal(game.claimAchievement(medal.id), false);
  const loaded = reload(game);
  equal(loaded.claimAchievement(medal.id), false);
  loaded.startContract('asteroid_c', 42);
  near(loaded.site!.damageMult, getLicenseLevelDef(2).globalDamageMult * (1 + medal.buff.value));
});

test('fusion rejects invalid pairs or insufficient funds and creates a two-trait deployable stack', () => {
  const { game, entities, put, pick } = fixture();
  const s = game.state;
  s.addToBay(game.makeSpecies('chrono_turtle'));
  s.addToBay(game.makeSpecies('bureaucrat_crab'));
  const bay = JSON.stringify(s.bay);
  equal(game.fuseAliens('chrono_turtle', 'chrono_turtle'), false);
  equal(game.fuseAliens('chrono_turtle', 'missing'), false);
  s.credits = 0;
  equal(game.fuseAliens('chrono_turtle', 'bureaucrat_crab'), false);
  equal(JSON.stringify(s.bay), bay);
  s.credits = 250 * getPriceIndexForLicense(game.licenseLevel);
  ok(game.fuseAliens('chrono_turtle', 'bureaucrat_crab'));
  equal(s.credits, 0);
  const key = speciesStackKey('chrono_turtle', 'bureaucrat_crab');
  equal(Object.keys(s.bay).length, 1);
  equal(s.bay[key].count, 1);
  put(0);
  ok(entities.deploy(key, pick(0).point));
  ok(game.site!.hasDeployedCrab);
  game.step(1);
  ok(game.site!.bonusTargetSec > 0);
});

test('internship policy permits two more deployed workers while reserving bay space for recall', () => {
  const { game, entities, put, pick } = fixture();
  fund(game);
  game.setUpgradeLevel('containment_bay', 5);
  const baseCap = new GameState().bayCapacity;
  const species = game.makeSpecies('intelligent');
  put(0);
  ok(game.state.addToBay(species, baseCap + 2) === baseCap + 2);
  for (let i = 0; i < baseCap; i++) ok(entities.deploy('intelligent', pick(0).point));
  equal(entities.deploy('intelligent', pick(0).point), false);
  ok(game.buyPolicy('alien_internship'));
  ok(entities.deploy('intelligent', pick(0).point));
  ok(entities.deploy('intelligent', pick(0).point));
  entities.recallAll();
  equal(game.state.bay.intelligent.count, baseCap + 2);
});

test('spin-off preserves lifetime progress and settings, clears run state and prices permanent perks', () => {
  const { game } = fixture();
  const s = game.state;
  game.setLicenseLevel(9);
  equal(game.spinOff(), false);
  game.setLicenseLevel(12);
  fund(game);
  ok(game.buyPolicy('ergonomic_pickaxes'));
  game.setUpgradeLevel('pickaxe_power', 4);
  s.addToBay(game.makeSpecies('intelligent'));
  s.stats.contractsCompleted = 5;
  ok(game.claimAchievement('first_day'));
  s.discoveredMaterials.push('basalt');
  s.completedTemplates.push('asteroid_c');
  s.claimedStipends.push('basalt');
  s.settings.reducedMotion = true;
  s.prestigeShares = 3;
  ok(game.buyPrestigePerk('share_power'));
  ok(game.buyPrestigePerk('share_start'));
  equal(s.prestigeShares, 0);
  equal(game.buyPrestigePerk('share_power'), false);
  const shares = calculateSpinOffShares(s.stats, game.licenseLevel, s.policies.length);
  const stats = structuredClone(s.stats);
  ok(game.spinOff());
  equal(game.phase, 'board');
  equal(s.prestige, 1);
  equal(s.prestigeShares, shares);
  equal(game.site, null);
  equal(s.activeSite, null);
  equal(game.licenseLevel, 1);
  equal(s.credits, START_CREDITS + 2500);
  equal(s.bayUsed, 0);
  deepEqual(s.policies, []);
  deepEqual(s.upgradeLevels, {});
  deepEqual(s.claimedStipends, []);
  ok(Object.values(s.resources).every(v => v === 0));
  equal(s.board.length, CONTRACT_BOARD_SIZE);
  deepEqual(s.stats, stats);
  deepEqual(s.claimedAchievements, ['first_day']);
  ok(s.discoveredMaterials.includes('basalt') && s.seenAlienTraits.includes('intelligent') && s.completedTemplates.includes('asteroid_c'));
  ok(s.settings.reducedMotion && s.stats.introSeen);
  const restored = reload(game);
  equal(restored.state.prestigePerks.share_power, 1);
  restored.startContract('asteroid_c', 42);
  near(restored.site!.damageMult, 1.08 * 1.05 * 1.02);
});

test('pre-expansion v1 offer and active-site saves retain XP and default every new field', () => {
  const game = new Game(new GameState());
  game.setLicenseLevel(10);
  game.startContract('ocean_world', 42, []);
  const site = game.site!;
  const raw = {
    version: 1, credits: 12345, licenseXp: 1e8,
    stats: { introSeen: true, endingSeen: true, contractsCompleted: 17 },
    board: game.state.board.map(({ templateId, seed, targetName, noticeNumber, reasonKo }) =>
      ({ templateId, seed, targetName, noticeNumber, reasonKo })),
    activeSite: { templateId: site.template.id, seed: site.seed, tempK: 111, elapsedSec: 7, cleared: [], damaged: [], entities: [] }
  };
  const parsed = SaveSystem.parse(JSON.stringify(raw));
  ok(parsed);
  const restored = new Game(parsed);
  equal(restored.licenseLevel, 12);
  equal(restored.state.stats.maxLicenseLevel, 12);
  equal(restored.site!.elapsedSec, 7);
  equal(restored.site!.tempK, 111);
  deepEqual(restored.site!.modifiers, []);
  equal(restored.site!.bonusTargetSec, 0);
  ok(parsed.pendingGrandfatherChoice && restored.state.board.every(o => game.canAccept(o.templateId) === false));
  for (const key of ['maxChainDepth', 'criticalHits', 'aliensAbducted', 'slagDestroyed', 'maxPoliciesOwned'] as const)
    equal(parsed.stats[key], 0);
  deepEqual(parsed.policies, []);
  deepEqual(parsed.claimedAchievements, []);
  deepEqual(parsed.prestigePerks, {});
  equal(parsed.prestigeShares, 0);
});

test('license curves 1 and 2 retain level and progress on curve 3 without remapping on reload', () => {
  const raw = JSON.parse(SaveSystem.export(new GameState()));
  equal(raw.licenseCurve, 3);
  for (const [licenseCurve, level, licenseXp, expected] of [
    [1, 6, 3070, 5320],     // Halfway from 2440 to 3700
    [2, 6, 6320, 5320],     // Halfway from 2440 to 10200
    [2, 6, 10199, 8199],
    [2, 7, 10200, 8200],
    [2, 8, 17400, 15400],
    [2, 9, 23650, 21650],
    [2, 10, 31600, 30600],
    [2, 11, 36300, 36300],
    [2, 15, 107123, 107123],
    [2, 20, 325123, 325123],
  ]) {
    const cosmicTools = level >= 11 ? ['stellar_excavator'] : [];
    const parsed = SaveSystem.parse(JSON.stringify({ ...raw, licenseCurve, licenseXp, cosmicTools }));
    ok(parsed);
    equal(new Game(parsed).licenseLevel, level);
    equal(parsed.licenseXp, expected);
    equal(SaveSystem.parse(SaveSystem.export(parsed))?.licenseXp, expected);
  }
});

test('license 20 triggers a distinct multiverse ending after the level 12 ending and survives reload', () => {
  const { game } = fixture();
  game.setLicenseLevel(19);
  game.state.stats.endingSeen = true;
  game.state.licenseXp = getLicenseLevelDef(20).xpRequired - 1;
  game.completeContract();
  while (game.phase === 'receipt') game.confirmModal();
  equal(game.phase, 'ending');
  equal(game.state.endingTier, 20);
  const restored = reload(game);
  equal(restored.phase, 'ending');
  restored.confirmEnding();
  ok(restored.state.stats.multiverseEndingSeen);
  equal(reload(restored).phase, 'board');
});

test('bulk medal claims preserve the current site, board, and queued promotion across reload', () => {
  const game = new Game(new GameState());
  game.confirmIntro();
  const state = game.state, seeds = state.board.map(o => o.seed);
  state.licenseXp = getLicenseLevelDef(2).xpRequired - 1;
  state.stats.contractsCompleted = 1;
  state.stats.voxelsDestroyed = 1000;
  const earned = state.stats.totalCreditsEarned;
  game.credits(10000, 'debug');
  equal(state.stats.totalCreditsEarned, earned);
  game.openModal('medals');
  let claimEvents = 0;
  game.bus.on('achievement:claimed', e => { claimEvents++; equal(e.ids.length, 2); });
  ok(game.claimAllAchievements());
  equal(game.claimAllAchievements(), false);
  equal(claimEvents, 1);
  equal(state.stats.totalCreditsEarned, earned + getLicenseLevelDef(2).promotionBonusCredits);
  deepEqual(state.board.map(o => o.seed), seeds);
  game.openModal(null);
  equal(game.modal?.kind, 'promotion');
  const loaded = reload(game);
  equal(loaded.modal?.kind, 'promotion');
  loaded.confirmModal();
  equal(loaded.modal, null);
  equal(loaded.phase, 'site');
  deepEqual(loaded.state.board.map(o => o.seed), seeds);
});

test('a second spin-off awards only current-run shares after a save round trip', () => {
  const game = new Game(new GameState());
  game.setLicenseLevel(12);
  game.state.stats.contractsCompleted = 100;
  game.credits(1e12, 'contract');
  ok(game.spinOff());
  const loaded = reload(game), previousShares = loaded.state.prestigeShares;
  loaded.setLicenseLevel(10);
  ok(loaded.spinOff());
  equal(loaded.state.prestigeShares - previousShares, 4);
  equal(loaded.state.stats.contractsCompleted, 100);
});

test('dynamic slag placement and removal keep live telemetry totals in sync', () => {
  const game = new Game(new GameState());
  game.startContract('asteroid_c', 73);
  const store = new UiStore(game), site = game.site!;
  const checkCounts = () => {
    store.refresh();
    const snapshot = store.getState().site!;
    equal(Object.values(snapshot.composition).reduce((a, b) => a + b, 0), snapshot.remainingVoxels);
    return snapshot.composition.coprolite_slag ?? 0;
  };
  const before = checkCounts(), empty = site.grid.material.findIndex(code => code === 0);
  ok(site.placeDynamicVoxel(empty, 'coprolite_slag'));
  equal(checkCounts(), before + 1);
  ok(applyDamage(site, empty, 1e10, source(site, 'pickaxe')).destroyed);
  equal(checkCounts(), before);
  store.dispose();
});

test('robot ignores unreachable floating block while reachable surface blocks exist, then boost-hops smoothly to clear it', () => {
  const { game, g, put, pick, entities } = fixture('desert_planet');
  game.setTemperature(350);
  // Connected surface: unfrozen water bridge from x=-2..2 leading to a reachable solid regolith block at x=2 (dist 4)
  for (let x = -2; x <= 1; x++) put(x, 4, 0, 100, 'water');
  const reachable = put(2, 4, 0, 10, 'regolith');
  // Floating minable block hovering closer in Euclidean distance (dist 3) at (-2, 7, 0), disconnected by 2 empty cells
  const floating = put(-2, 7, 0, 10, 'regolith');

  const robId = entities.spawnRobot(pick(-2, 4, 0))!;
  const rob = entities.get(robId)!;
  ok(rob.kind === 'robot');

  // Step until the reachable block is destroyed; the floating block must remain untouched until then
  let prev = { ...rob.pos };
  let maxJump = 0;
  for (let n = 0; n < 120 && !g.isEmpty(reachable); n++) {
    game.step(SIM_STEP_SEC);
    const jump = Math.hypot(rob.pos.x - prev.x, rob.pos.y - prev.y, rob.pos.z - prev.z);
    if (jump > maxJump) maxJump = jump;
    prev = { ...rob.pos };
  }
  ok(g.isEmpty(reachable), 'robot should walk to and destroy reachable surface block first');
  ok(!g.isEmpty(floating), 'floating block should not be mined before reachable block');

  // Now only the floating minable block remains across empty space; robot should boost-hop smoothly and destroy it
  for (let n = 0; n < 200 && !g.isEmpty(floating); n++) {
    game.step(SIM_STEP_SEC);
    const jump = Math.hypot(rob.pos.x - prev.x, rob.pos.y - prev.y, rob.pos.z - prev.z);
    if (jump > maxJump) maxJump = jump;
    prev = { ...rob.pos };
  }
  ok(g.isEmpty(floating), 'robot should boost-hop across gap to destroy remaining floating block');
  ok(maxJump < 0.6, 'robot movement should stay smooth without teleport jumps, maxJump=' + maxJump);
});

test('robot navigates around concave U-shaped craters and replans if its bridge is destroyed mid-walk', () => {
  const { game, g, put, pick, entities } = fixture();
  game.setTemperature(350);
  // U-shaped unfrozen bridge around a gap at x=0, z=0:
  // Start at (-2, 4, 0) -> (-1, 4, 0) -> (-1, 4, 1) -> (-1, 4, 2) -> (0, 4, 2) -> (1, 4, 2) -> (1, 4, 1) -> (1, 4, 0) -> (2, 4, 0)
  const bridgeCoords: [number, number, number][] = [
    [-2, 4, 0], [-1, 4, 0], [-1, 4, 1], [-1, 4, 2],
    [0, 4, 2], [1, 4, 2], [1, 4, 1], [1, 4, 0],
  ];
  for (const [x, y, z] of bridgeCoords) put(x, y, z, 100, 'water');
  const goal = put(2, 4, 0, 10, 'regolith');
  const robId = entities.spawnRobot(pick(-2, 4, 0))!;
  const rob = entities.get(robId)!;
  ok(rob.kind === 'robot');

  game.step(8);
  ok(g.isEmpty(goal), 'robot should follow shortest path around U-shaped gap instead of oscillating');

  // Rebuild a broken-bridge scenario: robot starts walking along bridge toward targetA, bridge gets cut mid-walk -> pivots to targetB
  const { game: g2, g: grid2, put: put2, pick: pick2, entities: ent2 } = fixture();
  g2.setTemperature(350);
  for (let x = 0; x <= 4; x++) put2(x, 4, 0, 100, 'water');
  const cutCell = grid2.voxelAtWorld(2, 4, 0);
  const targetA = put2(5, 4, 0, 10, 'regolith');
  // Alternate longer reachable branch on the robot's side of the cut
  for (let z = 1; z <= 3; z++) put2(0, 4, z, 100, 'water');
  const targetB = put2(0, 4, 4, 10, 'regolith');

  const r2Id = ent2.spawnRobot(pick2(0, 4, 0))!;
  const r2 = ent2.get(r2Id)!;
  ok(r2.kind === 'robot');
  g2.step(0.2);
  // Sever the bridge before robot crosses x=2
  grid2.clear(cutCell);
  for (let n = 0; n < 160 && !grid2.isEmpty(targetB); n++) g2.step(SIM_STEP_SEC);
  ok(grid2.isEmpty(targetB), 'robot should immediately replan to reachable targetB after bridge is severed');
  // And after clearing its own island, it still crosses the gap to destroy targetA
  for (let n = 0; n < 200 && !grid2.isEmpty(targetA); n++) g2.step(SIM_STEP_SEC);
  ok(grid2.isEmpty(targetA), 'robot should boost-hop across severed gap once its island has no minable blocks');
});

test('robot recovers when stranded over a hollow core, when waiting for cooling, and when a flight target thaws mid-air', () => {
  // 1. Hollow core stranding recovery
  {
    const { game, g, put, pick, entities } = fixture();
    const islandA = put(0, 5, 0, 1, 'regolith');
    const islandB = put(0, -5, 0, 10, 'regolith');
    const robId = entities.spawnRobot(pick(0, 5, 0))!;
    const rob = entities.get(robId)!;
    ok(rob.kind === 'robot');

    // Robot destroys islandA; center is empty, so settle leaves it stranded; must boost-hop across void to islandB
    let prev = { ...rob.pos };
    let maxJump = 0;
    for (let n = 0; n < 220 && !g.isEmpty(islandB); n++) {
      game.step(SIM_STEP_SEC);
      const jump = Math.hypot(rob.pos.x - prev.x, rob.pos.y - prev.y, rob.pos.z - prev.z);
      if (jump > maxJump) maxJump = jump;
      prev = { ...rob.pos };
    }
    ok(g.isEmpty(islandA), 'islandA should be destroyed');
    ok(g.isEmpty(islandB), 'stranded robot over hollow core should fly to and destroy islandB');
    ok(maxJump < 0.6, 'cross-core flight should interpolate smoothly, maxJump=' + maxJump);
  }

  // 2. Stranded over unfrozen-only site perches cleanly and wakes up on freeze
  {
    const { game, g, put, pick, entities } = fixture();
    game.setTemperature(350);
    const startBlock = put(0, 5, 0, 1, 'regolith');
    const waterBlock = put(3, 5, 0, 1, 'water');
    const robId = entities.spawnRobot(pick(0, 5, 0))!;
    const rob = entities.get(robId)!;
    ok(rob.kind === 'robot');

    // Destroy startBlock; only unfrozen waterBlock remains; robot should perch on waterBlock without error
    game.step(3);
    ok(g.isEmpty(startBlock));
    equal(rob.supportIndex, waterBlock);
    ok(!g.isEmpty(waterBlock));
    equal(g.hp[waterBlock], 1);

    // Once cooled, robot immediately wakes up and destroys the newly frozen block
    game.setTemperature(100);
    game.step(2);
    ok(g.isEmpty(waterBlock), 'perched robot should wake up and mine as soon as block freezes');
  }

  // 3. Airborne boost-hop redirects smoothly if its target thaws mid-flight
  {
    const { game, site, g, put, pick, entities } = fixture();
    game.setTemperature(350);
    const origin = put(-5, 4, 0, 100, 'water');
    const flashWater = put(1, 4, 0, 10, 'water');
    const backup = put(5, 4, 0, 10, 'regolith');
    site.thermal.flashFreeze(g.worldOf(flashWater), 0.5, 0.4);
    const robId = entities.spawnRobot(pick(-5, 4, 0))!;
    const rob = entities.get(robId)!;
    ok(rob.kind === 'robot');

    game.step(0.2);
    equal(rob.target, flashWater);
    // Let flash-freeze expire mid-flight; robot should redirect to backup regolith without getting stuck
    for (let n = 0; n < 200 && !g.isEmpty(backup); n++) game.step(SIM_STEP_SEC);
    ok(g.isEmpty(backup), 'robot should redirect mid-air to backup block when flight target thaws');
    void origin;
  }
});

test('mining aliens ignore unreachable floating blocks first, navigate craters, and boost-hop when isolated or stranded', () => {
  // 1. Deployed intelligent miner prefers reachable surface block over closer floating block, then boost-hops to floating block
  {
    const { game, g, put, entities } = fixture('desert_planet');
    game.setTemperature(350);
    for (let x = -2; x <= 1; x++) put(x, 4, 0, 100, 'water');
    const reachable = put(2, 4, 0, 10, 'regolith');
    const floating = put(-2, 7, 0, 10, 'regolith');
    entities.spawnAlien(game.makeSpecies('intelligent'), 'deployed', g.worldOf(g.voxelAtWorld(-2, 4, 0)));

    for (let n = 0; n < 140 && !g.isEmpty(reachable); n++) game.step(SIM_STEP_SEC);
    ok(g.isEmpty(reachable), 'intelligent miner should mine reachable block first');
    ok(!g.isEmpty(floating), 'floating block should wait until reachable surface is cleared');
    for (let n = 0; n < 200 && !g.isEmpty(floating); n++) game.step(SIM_STEP_SEC);
    ok(g.isEmpty(floating), 'intelligent miner should boost-hop to remaining floating block');
  }

  // 2. Lithovore prefers reachable ore around a U-shaped gap over a closer floating higher-HP metal block, then crosses gap
  {
    const { game, g, put, entities } = fixture('desert_planet');
    game.setTemperature(350);
    const bridge: [number, number, number][] = [
      [-2, 4, 0], [-1, 4, 0], [-1, 4, 1], [-1, 4, 2],
      [0, 4, 2], [1, 4, 2], [1, 4, 1], [1, 4, 0],
    ];
    for (const [x, y, z] of bridge) put(x, y, z, 100, 'water');
    const reachableRock = put(2, 4, 0, 1, 'regolith');
    const floatingMetal = put(-2, 7, 0, 1, 'dense_iron_core');
    entities.spawnAlien(game.makeSpecies('lithovore'), 'deployed', g.worldOf(g.voxelAtWorld(-2, 4, 0)));

    for (let n = 0; n < 200 && !g.isEmpty(reachableRock); n++) game.step(SIM_STEP_SEC);
    ok(g.isEmpty(reachableRock), 'lithovore should navigate around gap to reachable rock instead of stalling on floating metal');
    ok(!g.isEmpty(floatingMetal), 'floating metal should not block lithovore from eating reachable rock first');
    for (let n = 0; n < 220 && !g.isEmpty(floatingMetal); n++) game.step(SIM_STEP_SEC);
    ok(g.isEmpty(floatingMetal), 'lithovore should boost-hop across empty space to eat remaining floating metal');
  }

  // 3. Deployed thermovore recovers from hollow-core stranding and crosses void to melt distant slag
  {
    const { game, g, put, entities } = fixture('desert_planet');
    const islandA = put(0, 5, 0, 1, 'regolith');
    const islandB = put(0, -5, 0, 1, 'coprolite_slag');
    entities.spawnAlien(game.makeSpecies('thermovore'), 'deployed', g.worldOf(islandA));

    for (let n = 0; n < 260 && !g.isEmpty(islandB); n++) game.step(SIM_STEP_SEC);
    ok(g.isEmpty(islandA), 'thermovore should destroy islandA');
    ok(g.isEmpty(islandB), 'stranded thermovore over hollow core should fly to and destroy islandB');
  }
});

test('predator hunts around craters and across gaps; stranded passive alien perches back onto surface', () => {
  // 1. Predator catches prey around a U-shaped gap, then crosses empty space to catch a second prey on a floating island
  {
    const { game, g, put, entities } = fixture('desert_planet');
    const bridge: [number, number, number][] = [
      [-2, 4, 0], [-1, 4, 0], [-1, 4, 1], [-1, 4, 2],
      [0, 4, 2], [1, 4, 2], [1, 4, 1], [1, 4, 0], [2, 4, 0],
    ];
    for (const [x, y, z] of bridge) put(x, y, z, 10000, 'regolith');
    const farIsland = put(-2, 7, 0, 10000, 'regolith');
    const prey1 = entities.spawnAlien(game.makeSpecies('entropy_eater'), 'deployed', g.worldOf(g.voxelAtWorld(2, 4, 0)))!;
    const prey2 = entities.spawnAlien(game.makeSpecies('entropy_eater'), 'deployed', g.worldOf(farIsland))!;
    // Pin prey speeds so they stay on their respective islands
    const p1 = entities.get(prey1)!, p2 = entities.get(prey2)!;
    ok(p1.kind === 'alien' && p2.kind === 'alien');
    p1.speed = 0;
    p2.speed = 0;
    const predId = entities.spawnAlien(game.makeSpecies('predator'), 'deployed', g.worldOf(g.voxelAtWorld(-2, 4, 0)))!;

    for (let n = 0; n < 240 && entities.get(prey1); n++) game.step(SIM_STEP_SEC);
    equal(entities.get(prey1), undefined);
    for (let n = 0; n < 260 && entities.get(prey2); n++) game.step(SIM_STEP_SEC);
    equal(entities.get(prey2), undefined);
    const pred = entities.get(predId)!;
    ok(pred.kind === 'alien' && pred.meals === 2);
  }

  // 2. Stranded passive alien perches smoothly onto the nearest remaining exposed voxel
  {
    const { game, g, put, entities } = fixture();
    const start = put(0, 5, 0, 100, 'regolith');
    const perch = put(3, 5, 0, 100, 'regolith');
    const id = entities.spawnAlien(game.makeSpecies('entropy_eater'), 'deployed', g.worldOf(start))!;
    const a = entities.get(id)!;
    ok(a.kind === 'alien');
    g.clear(start);
    game.step(5);
    equal(a.supportIndex, perch);
  }
});

test('claimAllStipends batches scoped and full codex stipends cleanly with single payout and UiStore sync', () => {
  const { game } = fixture();
  const s = game.state;
  s.discoveredMaterials.push('regolith', 'basalt');
  s.completedTemplates.push('asteroid_c');
  s.seenAlienTraits.push('boomer', 'lithovore');
  const store = new UiStore(game);
  store.refresh();
  deepEqual(store.getState().unclaimedStipends, { materials: 2, bodies: 1, traits: 2, total: 5 });

  let events = 0;
  game.bus.on('stipend:claimed', () => events++);
  const each = RESEARCH_STIPEND * getPriceIndexForLicense(game.licenseLevel);
  const cr0 = s.credits;
  ok(game.claimAllStipends('materials'));
  equal(events, 1);
  equal(s.credits, cr0 + each * 2);
  deepEqual(store.getState().unclaimedStipends, { materials: 0, bodies: 1, traits: 2, total: 3 });

  ok(game.claimAllStipends('all'));
  equal(events, 2);
  equal(s.credits, cr0 + each * 5);
  deepEqual(store.getState().unclaimedStipends, { materials: 0, bodies: 0, traits: 0, total: 0 });
  ok(!game.claimAllStipends('all'));
  store.dispose();
});

test('hover-to-mine allowlists only pickaxe/drill, persists hoverMine with legacy default true, and formatHp/drillCylinder stay accurate', () => {
  const { game, site, g, put, pick } = fixture();
  game.state.licenseXp = 1e6;
  game.state.credits = 1e6;
  const v = put(0, 5, 0, 50, 'regolith');
  game.pick = pick(0, 5, 0);

  // Pickaxe mines while tools.hovering is true
  ok(game.selectTool('pickaxe'));
  game.tools.hovering = true;
  game.step(0.5);
  ok(g.hp[v] < 50, 'pickaxe should mine when hovering is true');

  // Drill mines while tools.hovering is true and matches drillCylinder cells
  const hpAfterPick = g.hp[v];
  ok(game.selectTool('drill'));
  const area = drillCylinder(site, game.pick, game.camera.forward);
  const previewCells = new Set<number>();
  g.forEachInCylinder(area.origin, area.axis, area.radius, area.depth, (i) => previewCells.add(i));
  ok(previewCells.has(v));
  game.tools.hovering = true;
  game.step(0.5);
  ok(g.hp[v] < hpAfterPick, 'drill should mine when hovering is true');

  // Non-allowlisted tools (abduction_beam, orbital_laser, bomb) MUST NOT fire on hover
  const hpBeforeBlocked = g.hp[v];
  const crBeforeBlocked = game.state.credits;
  for (const id of ['abduction_beam', 'orbital_laser', 'bomb'] as const) {
    ok(game.selectTool(id));
    game.tools.hovering = true;
    game.step(0.5);
  }
  equal(g.hp[v], hpBeforeBlocked);
  equal(game.state.credits, crBeforeBlocked);

  // SaveSystem hoverMine round-trip + legacy default true
  const mem = new Map<string, string>();
  const storage = {
    getItem: (k: string) => mem.get(k) ?? null,
    setItem: (k: string, v: string) => void mem.set(k, v),
    removeItem: (k: string) => void mem.delete(k),
  };
  ok(SaveSystem.save(game.state, storage));
  const rawLegacy = JSON.parse(mem.get(SAVE_KEY)!);
  delete rawLegacy.settings.hoverMine;
  mem.set(SAVE_KEY, JSON.stringify(rawLegacy));
  equal(SaveSystem.load(storage).settings.hoverMine, true);
  game.setHoverMine(false);
  ok(SaveSystem.save(game.state, storage));
  equal(SaveSystem.load(storage).settings.hoverMine, false);

  // formatHp never floors a living sub-1 HP block to "0"
  equal(formatHp(0), '0');
  equal(formatHp(0.04), '0.1');
  equal(formatHp(0.85), '0.9');
  equal(formatHp(4e10), '400억');
});

test('a base tower freezes double-heated hot Jupiter gas but leaves stellar thresholds intact', () => {
  const game = new Game(new GameState(), undefined, mulberry32(5));
  const factor = requireToolStat('cryo_tower', 'auraTempFactor', {});
  const floor = requireToolStat('cryo_tower', 'floorTempK', {});
  for (const [id, material, expected] of [
    ['hot_jupiter', 'hydrogen_helium', 13.908],
    ['red_dwarf', 'fusion_core_plasma', 24.32],
    ['blue_supergiant', 'stellar_plasma', 87.4],
  ] as const) {
    game.setLicenseLevel(10);
    game.startContract(id, 42, id === 'hot_jupiter' ? ['thermal_surge', 'superheated_core'] : []);
    const site = game.site!, temp = getLocalAuraTemp(site.initialTempK, factor, floor);
    near(temp, expected);
    const fp = getMaterial(material).freezingPointK!;
    if (id === 'hot_jupiter') {
      near(site.initialTempK, 1830);
      ok(temp < fp);
      const i = site.grid.material.findIndex((_, index) => site.grid.isUnfrozenGas(index));
      ok(i >= 0);
      site.thermal.setEmitters([{ pos: site.grid.worldOf(i), radius: 4, factor, floorTempK: floor }]);
      ok(site.grid.flags[i] & FLAG_FROZEN);
      site.thermal.update(1, [{ coolingKps: -trait('thermovore', 'melter').heatingKps, floorTempK: 0 }]);
      ok(site.tempK > 1830 && site.thermal.effectiveTemp(i) < fp);
    } else ok(temp > fp);
  }
});

test('native frost mites keep their own cooling floor under player policies', () => {
  const { game, entities, put, pick } = fixture();
  game.setLicenseLevel(20);
  fund(game);
  ok(game.buyPolicy('orbital_mirror_tax'));
  put(0);
  ok(entities.spawnDevice('cryo_tower', pick(0)));
  for (const origin of ['native', 'deployed'] as const)
    ok(entities.spawnAlien(game.makeSpecies('frost_mite'), origin, { x: 0, y: 0, z: 0 }));
  for (const sources of [entities.auraEmitters(), entities.coolingSources()]) {
    near(sources[0].floorTempK, 8 * 0.7);
    near(sources[1].floorTempK, 10);
    near(sources[2].floorTempK, 10 * 0.7);
  }
});

test('overlapping local domes honor floors, track temperature, and cannot bypass helium or protected fluid', () => {
  const { game, site, g, put, pick, entities } = fixture();
  const anchor = put(0), helium = put(1, 0, 0, 4, 'superfluid_helium');
  const nearGas = put(2, 0, 0, 5, 'hydrogen_helium'), farGas = put(-5, 0, 0, 5, 'hydrogen_helium');
  const dark = put(-1, 0, 0, 3, 'dark_matter');
  game.setTemperature(1350);
  ok(entities.spawnDevice('cryo_tower', pick(0)));
  near(site.thermal.effectiveTemp(nearGas), 10.26);
  near(site.thermal.effectiveTemp(dark), 1350);
  near(entities.coolingSources()[0].coolingKps, 1.2);
  ok(g.flags[nearGas] & FLAG_FROZEN);
  ok(g.isUnfrozenGas(farGas));
  game.setTemperature(55);
  near(site.thermal.effectiveTemp(helium), 8);
  ok(!(g.flags[helium] & FLAG_FROZEN));
  game.setUpgradeLevel('cryo_helium', 1);
  near(site.thermal.effectiveTemp(helium), 2);
  ok(g.flags[helium] & FLAG_FROZEN);
  const pos = g.worldOf(anchor);
  const a = { pos, radius: 4, factor: 0.001, floorTempK: 8 };
  const b = { ...a, factor: 0.05, floorTempK: 1 };
  site.thermal.setEmitters([a, b]);
  near(site.thermal.effectiveTempAtPos(pos), 2.75);
  game.setTemperature(300);
  near(site.thermal.effectiveTemp(helium), 8);
  site.thermal.setEmitters([{ ...a, floorTempK: 2 }, b]);
  ok(g.flags[helium] & FLAG_FROZEN);
  near(getLocalAuraTemp(1, 0.04, 8), 1);
});

test('liquids regenerate with sparse redraws, pause when frozen, resume on thaw and stop at full HP', () => {
  const { game, site, g, put, pick } = fixture();
  const m = getMaterial('water'), max = getVoxelMaxHp(m, false, site.hpScale);
  const i = put(0, 0, 0, max, 'water');
  game.setTemperature(350);
  const src = source(site, 'pickaxe');
  applyDamage(site, i, max, src, 1);
  ok(site.damagedLiquids.has(i));
  game.pick = pick(0);
  equal(uiSnapshot(game).site!.hover!.warningKo, UI_TEXT.unfrozenLiquidWarning);
  const hp = g.hp[i], rev = g.revision;
  site.thermal.update(0.01);
  near(g.hp[i], hp + 0.01 * getLiquidRegenPerSec(max, site.tempK, m.freezingPointK!));
  equal(g.revision, rev);
  site.thermal.update(0.18);
  ok(g.revision > rev);
  game.setTemperature(1);
  ok(!site.damagedLiquids.has(i));
  const frozen = g.hp[i];
  site.thermal.update(0.1);
  near(g.hp[i], frozen);
  game.setTemperature(350);
  ok(site.damagedLiquids.has(i));
  site.thermal.update(2);
  near(g.hp[i], max);
  ok(!site.damagedLiquids.has(i));
  applyDamage(site, i, max, src, 1);
  ok(applyDamage(site, i, max * 100, src, 1).destroyed && !site.damagedLiquids.has(i));
  near(getLiquidRegenPerSec(100, 1000, 10), 35);
});

test('gas transitions update each neighboring voxel once and HP changes keep the preview cache valid', () => {
  const { game, site, g, put } = fixture();
  game.setTemperature(300);
  const rock = put(0), a = put(1, 0, 0, 4, 'air'), b = put(2, 0, 0, 4, 'air');
  equal(g.unfrozenGasCount, 2);
  const topology = g.topologyRevision;
  applyDamage(site, rock, 1, source(site, 'pickaxe'));
  equal(g.topologyRevision, topology);
  const notifications: number[] = [];
  const off = g.onChange(i => notifications.push(i));
  game.setTemperature(1);
  ok(g.topologyRevision > topology);
  equal(g.unfrozenGasCount, 0);
  deepEqual(notifications.sort(), [rock, a, b].sort());
  notifications.length = 0;
  game.setTemperature(300);
  deepEqual(notifications.sort(), [rock, a, b].sort());
  off();
  equal(g.unfrozenGasCount, 2);
  g.set(a, 'regolith', 100);
  equal(g.unfrozenGasCount, 1);
  g.clear(b);
  equal(g.unfrozenGasCount, 0);
  const protectedGas = put(3, 0, 0, 1, 'dark_matter');
  ok(applyDamage(site, protectedGas, 1e12, { ...source(site, 'pickaxe'), settlement: true }).immune);
  equal(g.hp[protectedGas], 1);
});

test('an area hit disturbs once and an immune blast never disturbs', () => {
  const { game, site, put, pick, entities } = fixture();
  site.destroyedVoxels = Math.ceil(0.4 * site.initialVoxelCount);
  let calls = 0;
  site.disturb = () => { calls++; };
  for (let x = 0; x <= 4; x++) put(x, 0, 0, 1e6);
  game.selectTool('drill');
  ok(game.tools.use(pick(4)));
  equal(calls, 1);
  for (const kind of ['bomb', 'cryo_bomb'] as const) {
    const e = entities.get(entities.armCharge(kind, pick(2))!);
    ok(e?.kind === kind);
    detonate(entities, e);
  }
  equal(calls, 3);
  game.setTemperature(300);
  put(-5, 0, 0, 5, 'air');
  const charge = entities.get(entities.armCharge('cryo_bomb', pick(-5))!);
  ok(charge?.kind === 'cryo_bomb');
  detonate(entities, charge);
  equal(calls, 3);
});

test('gas is transparent to DDA, carry and gravity, attenuates damage, and refreshes exposure when frozen', () => {
  const { game, site, g, put, pick, entities } = fixture();
  game.setTemperature(300);
  const rock = put(0), gas = put(0, 1, 0, 4, 'air'), outer = put(0, 2, 0, 4, 'air');
  const origin = { x: 0, y: 10, z: 0 }, ray = { x: 0, y: -1, z: 0 };
  equal(pickVoxel(g, origin, ray)?.index, rock);
  const first = pickVoxel(g, origin, ray, { includeUnfrozenGas: true })!;
  ok(first.isUnfrozenGas && first.index === outer);
  equal(g.countUnfrozenGasAbove(rock, g.worldOf(rock)), 2);
  near(getGasOverheadDamageMult(8), 0.25);
  const src = source(site, 'pickaxe');
  for (const t of TOOLS) ok(applyDamage(site, gas, 1e12, source(site, t.id)).immune);
  near(applyDamage(site, rock, 10, src, 1).dealt, 6.4);
  game.pick = pick(0);
  ok(uiSnapshot(game).site!.hover!.warningKo?.includes('64%'));
  const robot = entities.get(entities.spawnRobot(pick(0))!)!;
  robot.supportIndex = -1;
  robot.pos = { ...origin };
  equal(settle(site, robot, Infinity), 'grounded');
  equal(robot.supportIndex, rock);
  equal(stepTo(site, robot, gas, 1, 1), false);
  for (const [x,y,z] of [[1,0,0],[-1,0,0],[0,0,1],[0,0,-1],[0,-1,0]]) put(x,y,z);
  ok(g.flags[rock] & FLAG_EXPOSED);
  game.setTemperature(1);
  ok(!(g.flags[rock] & FLAG_EXPOSED));
  near(applyDamage(site, rock, 10, src, 1).dealt, 10);
  settle(site, robot, 0);
  ok(g.flags[robot.supportIndex] & FLAG_EXPOSED);
  game.setTemperature(300);
  ok(g.flags[rock] & FLAG_EXPOSED);
  for (let i = 0; i < g.material.length; i++) if (!g.isUnfrozenGas(i)) g.clear(i);
  const fallback = pickVoxel(g, origin, ray)!;
  ok(fallback.index === outer && fallback.isUnfrozenGas);
  game.state.credits = 10000;
  game.selectTool('orbital_laser');
  ok(!game.tools.use(fallback));
  equal(game.state.credits, 10000);
  const start = put(0, 4, 0, 1), middle = put(0, 3, 0, 1);
  put(0, 0, 0, 1);
  swing(site, start, 10000);
  ok(g.isEmpty(start) && g.isEmpty(middle) && g.isEmpty(rock) && g.isUnfrozenGas(gas));
  ok(applyDamage(site, gas, 1e10, { ...src, settlement: true }).destroyed);
});

test('cooling can anchor directly in gas, while a floating cryo charge waits for its fuse', () => {
  for (const kind of ['cryo_tower', 'dyson_cooler', 'cryo_bomb'] as const) {
    const { game, site, g, put, pick, entities } = fixture();
    game.setLicenseLevel(20);
    game.setTemperature(300);
    game.state.credits = 1e9;
    const gas = put(2, 0, 0, 1, 'carbon_dioxide');
    const p = { ...pick(2), isUnfrozenGas: true };
    game.selectTool(kind);
    game.pick = p;
    equal(uiSnapshot(game).site!.hover!.warningKo, UI_TEXT.unfrozenGasCryoReady);
    ok(game.tools.use(p));
    game.step(0.1);
    const device = entities.all().find(e => e.kind === kind)!;
    equal(device.supportIndex, -1);
    deepEqual(device.pos, p.point);
    if (kind === 'cryo_bomb') {
      ok(g.isUnfrozenGas(gas));
      game.step(requireToolStat(kind, 'fuseSec', {}));
      equal(entities.count(kind), 0);
    }
    ok(g.flags[gas] & FLAG_FROZEN);
    ok(site.tempK > 194.7);
  }
});

test('reload lands mobile actors on dome-frozen gas even when the tower is saved last', () => {
  const { game, entities, g, put, pick } = fixture();
  game.setTemperature(300);
  const support = put(2, 0, 0, 1, 'hydrogen_helium');
  ok(entities.spawnDevice('cryo_tower', pick(2)));
  ok(g.flags[support] & FLAG_FROZEN);
  ok(entities.spawnRobot(pick(2)));
  ok(entities.spawnAlien(game.makeSpecies('intelligent'), 'native', g.worldOf(support)));
  const snapshot = game.saveState();
  snapshot.activeSite!.entities.reverse();
  const restored = new Game(SaveSystem.parse(SaveSystem.export(snapshot))!);
  ok(restored.site!.grid.flags[support] & FLAG_FROZEN);
  for (const kind of ['robot', 'alien'] as const) {
    const before = entities.all().find(e => e.kind === kind)!;
    const after = restored.entities!.all().find(e => e.kind === kind)!;
    equal(after.supportIndex, support);
    deepEqual(after.pos, before.pos);
    equal(settle(restored.site!, after, SIM_STEP_SEC), 'grounded');
    equal(after.supportIndex, support);
  }
});

test('removing a selected device cancels relocation immediately and restores its cost', () => {
  const { game, entities, put, pick } = fixture();
  put(0);
  game.selectTool('cryo_tower');
  const deviceId = entities.spawnDevice('cryo_tower', pick(0))!;
  ok(game.tools.use({ ...pick(0), deviceId, deviceKind: 'cryo_tower' }));
  equal(game.tools.relocatingEntityId, deviceId);
  entities.remove(entities.get(deviceId)!, 'recalled');
  equal(game.tools.relocatingEntityId, null);
  ok(!game.tools.isFreeRelocate('cryo_tower', pick(0)));
});

test('manual and oldest-first relocation at zero credits preserve bills, aura, cooldown, pulse and save order', () => {
  for (const kind of ['cryo_tower', 'seismic_thumper'] as const) {
    const { game, site, g, put, pick, entities } = fixture();
    game.setTemperature(350);
    for (const x of [-4, 0, 4]) put(x, 0, 0, 1e6);
    const ice = put(-4, 1, 0, 10, 'water');
    game.state.credits = 1e6;
    game.setUpgradeLevel('seismic_max_units', 1);
    game.selectTool(kind);
    ok(game.tools.use(pick(-4)));
    const first = entities.oldestDevice(kind)!;
    const devicePick = { ...pick(-4), deviceId: first.id, deviceKind: kind };
    game.pick = devicePick;
    equal(uiSnapshot(game).site!.hover?.kind, 'device');
    const balance = game.state.credits;
    game.state.credits = 0;
    ok(game.tools.use(devicePick));
    equal(game.tools.relocatingEntityId, first.id);
    if (kind === 'seismic_thumper') equal(uiSnapshot(game).site!.hover?.warningKo, UI_TEXT.seismicHoverSelectedHint);
    ok(uiSnapshot(game).tools.find(t => t.id === kind)?.moving);
    ok(game.tools.use(devicePick));
    equal(game.tools.relocatingEntityId, null);
    ok(game.tools.use(devicePick));
    game.openModal('shop');
    equal(game.tools.relocatingEntityId, null);
    game.openModal(null);
    game.step(0.1);
    const deadline = first.nextPulse;
    ok(game.tools.use(devicePick) && game.tools.use(pick(4)));
    equal(first.nextPulse, deadline);
    equal(first.supportIndex, pick(4).index);
    equal(site.tally.consumablesUsed, 1);
    if (kind === 'cryo_tower') ok(!(g.flags[ice] & FLAG_FROZEN));
    game.step(0.55);
    game.state.credits = balance;
    ok(game.tools.use(pick(0)));
    game.state.credits = 0;
    const spend = site.tally.consumableSpend;
    game.step(0.1);
    if (kind === 'seismic_thumper') first.nextPulse = site.elapsedSec + 0.01;
    ok(game.tools.use(pick(-4)));
    equal(first.supportIndex, pick(-4).index);
    if (kind === 'seismic_thumper') near(first.nextPulse!, site.elapsedSec + 0.6);
    else ok(g.flags[ice] & FLAG_FROZEN);
    ok(!game.tools.use(pick(4)));
    equal(site.tally.consumablesUsed, 2);
    equal(site.tally.consumableSpend, spend);
    equal(game.state.credits, 0);
    const loaded = reload(game);
    near(loaded.entities!.oldestDevice(kind)!.lastPlacedAt, Math.floor(0.65 / SIM_STEP_SEC) * SIM_STEP_SEC);
    const moved = loaded.entities!.all().find(e => e.kind === kind && e.supportIndex === first.supportIndex);
    ok(moved && moved.kind === kind);
    near(moved.lastPlacedAt, first.lastPlacedAt);
    equal(moved.nextPulse, first.nextPulse);
    game.step(0.55);
    ok(game.tools.use(pick(4)));
    equal(entities.oldestDevice(kind)?.id, first.id);
  }
});

test('native comfort covers every planetary template and trait with either or both heat modifiers', () => {
  const variants: ContractModifierId[][] = [
    [], ['thermal_surge'], ['superheated_core'], ['thermal_surge', 'superheated_core'],
  ];
  equal(CELESTIAL_BODIES.length, 42);
  for (const body of CELESTIAL_BODIES.filter(b => b.tier < 6)) for (const mods of variants) {
    const game = new Game(new GameState(), undefined, mulberry32(5));
    game.setLicenseLevel(10);
    ok(game.startContract(body.id, 17, mods));
    const site = game.site!, entities = game.entities!;
    near(site.initialTempK, Math.max(MIN_TEMPERATURE_K, body.initialTempK + site.modEffects.tempOffsetK));
    near(site.tempK, site.initialTempK);
    for (const id of body.allowedAlienTraits) {
      const spawned = entities.spawnAlien(game.makeSpecies(id), 'native', { x: 0, y: 0, z: 0 });
      ok(spawned !== null, body.id + ' failed to spawn ' + id);
    }
    for (const a of entities.aliens()) {
      equal(a.thermalStressSec, 0);
      equal(a.thermalState, 'ok');
      for (const temp of [site.initialTempK, site.ambientTempK])
        ok(a.acclMinK <= temp && temp <= a.acclMaxK, [body.id, ...mods, a.species.primary, temp].join(' '));
    }
  }
});

test('composite traits and suit exemptions use their union', () => {
  const native = resolveAlienComfortTemp(['intelligent', 'chrono_turtle'], 5800, 'native', MIN_TEMPERATURE_K);
  near(native.acclMinK, 3);
  near(native.acclMaxK, 7830);
  near(native.surviveSec, 30);
  near(resolveAlienComfortTemp(['bureaucrat_crab'], 4, 'native', MIN_TEMPERATURE_K).acclMinK, 1.8);
  for (const a of ALIEN_TRAITS) {
    const suit = resolveAlienComfortTemp([a.id], 4, 'deployed', MIN_TEMPERATURE_K);
    near(suit.acclMinK, a.comfortTempK.minK * 0.15);
    near(suit.acclMaxK, a.comfortTempK.maxK * 3);
    equal(suit.thermalExemptCold, ['entropy_eater', 'frost_mite'].includes(a.id));
    equal(suit.thermalExemptHeat, ['entropy_eater', 'thermovore'].includes(a.id));
    for (const lines of Object.values(a.speech)) ok(lines.length >= 4);
  }
});

test('disaster escalates on city loss or progress, changes all five groups, and triggers civilian flight', () => {
  const { game, site, put, pick, entities } = fixture('ocean_world');
  ok(site.initialCivVoxels);
  equal(site.disasterStage(), 0);
  site.tally.civilizationDestroyed = Math.ceil(site.initialCivVoxels / 2);
  equal(site.disasterStage(), 1);
  site.tally.civilizationDestroyed = 0;
  site.destroyedVoxels = Math.ceil(0.35 * site.initialVoxelCount);
  equal(site.disasterStage(), 1);
  const i = put(0, 0, 0, 1e6);
  const spawnNative = (id: AlienTraitId) => {
    const e = entities.get(entities.spawnAlien(game.makeSpecies(id), 'native', pick(0).point)!);
    ok(e?.kind === 'alien');
    return e;
  };
  const civilian = spawnNative('intelligent'), guard = spawnNative('sonic_burrower');
  const slime = spawnNative('quantum_slime'), predator = spawnNative('predator');
  const frost = spawnNative('frost_mite'), turtle = spawnNative('chrono_turtle');
  applyDamage(site, i, 1, source(site, 'pickaxe'));
  near(civilian.fleeUntil, 3.5);
  equal(guard.fleeUntil, 0);
  near(disasterResponse(civilian, 1).speed, 1.25);
  near(disasterResponse(guard, 1).interval, 0.85);
  near(disasterResponse(slime, 1).interval, 0.8);
  near(disasterResponse(predator, 1).sense, 1.25);
  site.destroyedVoxels = Math.ceil(0.7 * site.initialVoxelCount);
  equal(site.disasterStage(), 2);
  near(disasterResponse(civilian, 2).speech, 0.65);
  near(disasterResponse(spawnNative('boomer'), 2).speed, 1.2);
  near(disasterResponse(guard, 2).interval, 0.75);
  near(disasterResponse(slime, 2).interval, 0.6);
  near(disasterResponse(predator, 2).speed, 1.25);
  near(disasterResponse(frost, 2).speed, 0.7);
  deepEqual(disasterResponse(turtle, 2), disasterResponse(turtle, 0));
});

test('native quantum blink deadlines advance at the current disaster rate from the first tick', () => {
  for (const [progress, factor] of [[0.4, 0.8], [0.75, 0.6]]) {
    const { game, site, put, pick, entities } = fixture();
    put(0);
    game.setTemperature(200);
    site.destroyedVoxels = Math.ceil(progress * site.initialVoxelCount);
    const e = entities.get(entities.spawnAlien(game.makeSpecies('quantum_slime'), 'native', pick(0).point)!);
    ok(e?.kind === 'alien');
    const interval = trait('quantum_slime', 'quantum').blinkIntervalSec;
    game.step(interval * factor - SIM_STEP_SEC);
    ok(e.next.quantum! > site.elapsedSec && e.next.quantum! < site.elapsedSec + 2 * SIM_STEP_SEC);
    game.step(SIM_STEP_SEC);
    near(e.next.quantum!, site.elapsedSec + interval);
  }
});

test('native breeders pause mitosis in cold and heat, resume on recovery and leave no survivors under sustained stress', () => {
  for (const state of ['cold', 'heat'] as const) {
    const { game, site, put, pick, entities } = fixture('ocean_world');
    put(0);
    const id = entities.spawnAlien(game.makeSpecies('intelligent', 'breeder'), 'native', pick(0).point)!;
    const parent = entities.get(id);
    ok(parent?.kind === 'alien');
    const extreme = state === 'cold' ? parent.acclMinK / 2 : parent.acclMaxK * 2;
    game.step(trait('breeder', 'divider').mitosisIntervalSec - 1);
    game.setTemperature(extreme);
    game.step(3);
    equal(parent.thermalState, state);
    equal(entities.aliens().length, 1);
    near(parent.next.divider! - site.elapsedSec, 1);

    game.setTemperature(site.initialTempK);
    game.step(1 - SIM_STEP_SEC);
    equal(parent.thermalState, 'ok');
    equal(entities.aliens().length, 1);
    game.step(2 * SIM_STEP_SEC);
    equal(entities.aliens().length, 2);

    // Start both generations at zero stress before testing the full survival window.
    game.step(5);
    near(parent.thermalStressSec, 0);
    game.setTemperature(extreme);
    game.step(parent.surviveSec - SIM_STEP_SEC);
    equal(parent.thermalState, state);
    equal(entities.aliens().length, 2);
    game.step(SIM_STEP_SEC);
    equal(entities.aliens().length, 0);
  }
});

test('local cold prompts flight, stress recovers gradually, dying speech wins and thermal death pays no bounty', () => {
  const { game, site, put, pick, entities } = fixture();
  put(0);
  game.setTemperature(300);
  const e = entities.get(entities.spawnAlien(game.makeSpecies('metallic_gleaner'), 'native', pick(0).point)!);
  ok(e?.kind === 'alien');
  const tower = entities.get(entities.spawnDevice('cryo_tower', pick(0))!)!;
  const lines: string[] = [];
  let cause = '';
  site.bus.on('speech', event => lines.push(event.textKo));
  site.bus.on('entity:removed', event => { if (event.reason === 'thermal') cause = event.thermalCause!; });
  game.step(1);
  equal(e.thermalState, 'cold');
  deepEqual(e.fleeFrom, tower.pos);
  ok(e.fleeUntil > site.elapsedSec);
  near(e.thermalStressSec, 1);
  const restored = reload(game).entities!.aliens()[0];
  near(restored.thermalStressSec, 1);
  near(restored.acclMinK, e.acclMinK);
  equal(restored.thermalState, 'cold');
  near(restored.next.thermalSay!, e.next.thermalSay!);
  const raw = JSON.parse(SaveSystem.export(game.saveState()));
  for (const actor of raw.activeSite.entities)
    for (const key of ['thermalStressSec', 'thermalState', 'acclMinK', 'acclMaxK', 'lastPlacedAt']) delete actor[key];
  const legacy = new Game(SaveSystem.parse(JSON.stringify(raw))!).entities!;
  equal(legacy.aliens()[0].thermalStressSec, 0);
  equal(legacy.aliens()[0].thermalState, 'ok');
  near(legacy.aliens()[0].acclMinK, e.acclMinK);
  equal(legacy.oldestDevice('cryo_tower')!.lastPlacedAt, 0);
  entities.remove(tower, 'recalled');
  game.step(1);
  near(e.thermalStressSec, 0.5);
  const balance = game.state.credits;
  const previousSpeech = e.speakAt;
  game.setTemperature(1);
  game.step(SIM_STEP_SEC);
  equal(e.speakAt, previousSpeech);
  e.thermalStressSec = 0.75 * e.surviveSec - 0.01;
  game.step(SIM_STEP_SEC);
  ok(e.traits[0].speech.dying.includes(lines.at(-1)!));
  e.thermalStressSec = e.surviveSec - 0.01;
  game.step(SIM_STEP_SEC);
  equal(cause, 'cold');
  equal(entities.get(e.id), undefined);
  equal(game.state.credits, balance);
});

test('overheat kills natives, accelerates collapsing boomer ignition and only impairs deployed workers', () => {
  for (const id of ['intelligent', 'boomer'] as const) {
    const { game, site, entities, put, pick } = fixture();
    put(0, 0, 0, 1e6);
    const e = entities.get(entities.spawnAlien(game.makeSpecies(id), 'native', pick(0).point)!);
    ok(e?.kind === 'alien');
    site.destroyedVoxels = Math.ceil(0.7 * site.initialVoxelCount);
    game.setTemperature(5000);
    e.thermalStressSec = e.surviveSec - 0.01;
    let cause = '', exploded = false;
    site.bus.on('entity:removed', event => { cause = event.thermalCause ?? ''; });
    site.bus.on('explosion', event => { exploded = event.kind === 'boomer'; });
    game.step(SIM_STEP_SEC);
    if (id === 'boomer') {
      near(e.swellUntil - site.elapsedSec, trait('boomer', 'exploder').swellSec * 0.75);
      game.step(2);
      ok(exploded);
    }
    equal(cause, 'heat');
    equal(entities.get(e.id), undefined);
  }
  const { game, site, spawn, entities, put, g } = fixture();
  const rock = put(0, 0, 0, 1e8);
  const worker = entities.get(spawn('intelligent', 0)!);
  ok(worker?.kind === 'alien');
  game.setTemperature(5000);
  worker.thermalStressSec = worker.surviveSec;
  game.step(SIM_STEP_SEC);
  equal(worker.thermalState, 'heat');
  near(workFactor(worker), 0.55);
  near(1e8 - g.hp[rock], trait('intelligent', 'miner').powerMult * 0.55 *
    requireToolStat('abduction_beam', 'efficiencyMult', {}) * site.damageMult);
  ok(entities.get(worker.id));
});

test('expanded upgrade prices and capped stats stay finite, positive and bounded', () => {
  const upgrades = TOOLS.flatMap(t => t.upgrades);
  equal(upgrades.length, Object.keys(UPGRADE_COSTS).length);
  const max = Object.fromEntries(upgrades.map(u => [u.id, Math.min(200, u.maxLevel)]));
  equal(max.pickaxe_power, 30);
  equal(max.drill_power, 26);
  near(requireToolStat('slave_robot', 'maxUnits', max), 14);
  near(requireToolStat('cryo_tower', 'auraRadius', max), 16);
  near(requireToolStat('cryo_tower', 'maxUnits', max), 7);
  near(requireToolStat('singularity_crusher', 'armorPiercePct', max), 0.444);
  for (const t of TOOLS) for (const u of t.upgrades) {
    const value = requireToolStat(t.id, u.stat, max);
    ok(value > 0 && Number.isFinite(value));
    if (u.stat === 'yieldMult') ok(value <= 1);
    if (u.stat === 'armorPiercePct') ok(value < 1);
    if (u.stat === 'pulseIntervalSec') ok(value > .1);
    let previous = 0;
    for (let n = 0; n < Math.min(200, u.maxLevel); n++) {
      const cost = getUpgradeCost(u.id, n)!;
      ok(cost.credits > previous && Number.isFinite(cost.credits) && Number.isSafeInteger(cost.resource?.amount ?? 0));
      previous = cost.credits;
    }
    equal(getUpgradeCost(u.id, u.maxLevel), null);
  }
});

test('range previews distinguish ice, damage, protected matter and buried carry targets', () => {
  const { game, g, put } = fixture();
  game.setTemperature(350);
  const solid = put(0), gas = put(1, 0, 0, 3, 'air'), liquid = put(-1, 0, 0, 3, 'water');
  const dark = put(0, 1, 0, 3, 'dark_matter');
  for (const { id } of TOOLS.filter(t => t.era === 'planetary')) {
    const cooling = ['cryo_tower', 'dyson_cooler', 'heat_death_executor'].includes(id);
    const utility = id === 'slave_robot' || id === 'abduction_beam';
    equal(previewVoxel(g, dark, id), null);
    equal(previewVoxel(g, gas, id), cooling || id === 'cryo_bomb' ? 'freeze' : null);
    equal(previewVoxel(g, liquid, id), cooling || id === 'cryo_bomb' ? 'freeze' : utility ? null : 'damage');
    equal(previewVoxel(g, solid, id), cooling || utility ? null : 'damage');
  }
  game.setTemperature(1);
  equal(previewVoxel(g, gas, 'cryo_bomb'), 'damage');
  put(0, -1); put(0, 0, 1); put(0, 0, -1); put(0, 1);
  equal(previewVoxel(g, solid, 'pickaxe'), 'damage');
  equal(previewVoxel(g, solid, 'bomb'), null);
});

test('tooltip placements flip above, below and sideways and stay inside narrow viewports', () => {
  for (const left of [0, 120, 280]) for (const top of [0, 100, 210]) {
    const a = { left, right: left + 20, top, bottom: top + 20 };
    const p = tooltipPosition(a, 110, 120, 300, 230);
    ok(p.left >= 10 && p.left <= 180 && p.top >= 10 && p.top <= 100);
    if (!top) equal(p.top, 30);
    if (top === 210) equal(p.top, 80);
    if (top === 100 && !left) equal(p.left, 30);
    if (top === 100 && left === 280) equal(p.left, 160);
  }
});

test('robots and mining creatures spread onto distinct voxels when space is available and balance when crowded', () => {
  // 1. Multiple robots deployed on the same voxel fan out to well-spaced distinct voxels on a connected surface
  {
    const { game, g, put, pick, entities } = fixture();
    game.setUpgradeLevel('robot_capacity', 4);
    for (let x = -3; x <= 3; x++) for (let z = -3; z <= 3; z++) put(x, 4, z, 1e6);
    const ids: number[] = [];
    for (let n = 0; n < 5; n++) ids.push(entities.spawnRobot(pick(0, 4, 0))!);
    game.step(2);
    const robots = ids.map((id) => entities.get(id)!);
    const supports = new Set(robots.map((r) => r.supportIndex));
    equal(supports.size, 5);
    for (let a = 0; a < robots.length; a++) {
      for (let b = a + 1; b < robots.length; b++) {
        const ca = g.coords(robots[a].supportIndex);
        const cb = g.coords(robots[b].supportIndex);
        const d2 = (ca.i - cb.i) ** 2 + (ca.j - cb.j) ** 2 + (ca.k - cb.k) ** 2;
        ok(d2 >= 4, 'robots should keep >= 2 voxel spacing on open surface, got d2=' + d2);
      }
    }
  }

  // 2. Mixed robots, deployed intelligent miners, quantum slimes, and breeder mitosis offspring do not overlap
  {
    const { game, put, pick, entities, spawn } = fixture();
    for (let x = -4; x <= 4; x++) for (let z = -4; z <= 4; z++) put(x, 0, z, 1e6);
    entities.spawnRobot(pick(0, 0, 0));
    entities.spawnRobot(pick(0, 0, 0));
    spawn('intelligent', 0);
    spawn('intelligent', 0);
    spawn('quantum_slime', 0);
    spawn('breeder', 0);
    // Let initial miners spread, then wait for breeder mitosis so newborn also spreads away from parent
    game.step(trait('breeder', 'divider').mitosisIntervalSec + 2.5);
    const workers = entities.all().filter((e) => e.kind === 'robot' || e.kind === 'alien');
    ok(workers.length >= 7, 'expected mitosis offspring to spawn, count=' + workers.length);
    const supports = new Set(workers.map((w) => w.supportIndex));
    equal(supports.size, workers.length);
  }

  // 3. Multiple lithovores and deployed thermovores spread across distinct targets instead of stacking on one block
  {
    const { game, put, entities, spawn } = fixture();
    for (let x = -2; x <= 2; x++) put(x, 0, 0, 1e6, 'dense_iron_core');
    const l1 = spawn('lithovore', 0)!;
    const l2 = spawn('lithovore', 0)!;
    const l3 = spawn('lithovore', 0)!;
    game.step(3);
    const lithoSupports = new Set([l1, l2, l3].map((id) => entities.get(id)!.supportIndex));
    equal(lithoSupports.size, 3);

    entities.recallAll();
    const { game: g2, put: put2, entities: e2, spawn: spawn2 } = fixture();
    for (let x = -2; x <= 2; x++) put2(x, 0, 0, 1e6, 'coprolite_slag');
    const t1 = spawn2('thermovore', 0)!;
    const t2 = spawn2('thermovore', 0)!;
    const t3 = spawn2('thermovore', 0)!;
    g2.step(3);
    const thermoSupports = new Set([t1, t2, t3].map((id) => e2.get(id)!.supportIndex));
    equal(thermoSupports.size, 3);
  }

  // 4. Crowded load balancing: 5 robots on 2 connected voxels balance 3/2 and stay stable without oscillating
  {
    const { game, put, pick, entities } = fixture();
    game.setUpgradeLevel('robot_capacity', 4);
    const a = put(0, 4, 0, 1e6);
    const b = put(1, 4, 0, 1e6);
    const ids: number[] = [];
    for (let n = 0; n < 5; n++) ids.push(entities.spawnRobot(pick(0, 4, 0))!);
    game.step(1.5);
    const counts = new Map<number, number>();
    for (const id of ids) {
      const s = entities.get(id)!.supportIndex;
      counts.set(s, (counts.get(s) ?? 0) + 1);
    }
    const dist = [counts.get(a) ?? 0, counts.get(b) ?? 0].sort((x, y) => x - y);
    deepEqual(dist, [2, 3]);
    // Step further and verify no robot oscillates off its balanced voxel
    const snapshot = ids.map((id) => entities.get(id)!.supportIndex);
    game.step(1.5);
    deepEqual(ids.map((id) => entities.get(id)!.supportIndex), snapshot);
  }

  // 5. Stranded robots boost-hop to distinct floating blocks when multiple floating blocks exist
  {
    const { game, put, pick, entities } = fixture();
    const origin = put(0, 5, 0, 1);
    const f1 = put(-3, -4, 0, 1e6);
    const f2 = put(3, -4, 0, 1e6);
    const r1 = entities.spawnRobot(pick(0, 5, 0))!;
    const r2 = entities.spawnRobot(pick(0, 5, 0))!;
    game.site!.grid.clear(origin);
    game.step(5);
    const targets = new Set([entities.get(r1)!.supportIndex, entities.get(r2)!.supportIndex]);
    ok(targets.has(f1) && targets.has(f2), 'stranded robots should split across separate floating blocks');
  }

  // 6. Real asteroid contract: 6 robots + 4 deployed intelligent miners dropped on one spot all mine distinct voxels
  {
    const game = new Game(new GameState(), undefined, mulberry32(31));
    game.setLicenseLevel(10);
    game.setUpgradeLevel('robot_capacity', 4);
    game.startContract('asteroid_c', 31);
    game.entities!.recallAll();
    const site = game.site!;
    const g = site.grid;
    // Pick an exposed top voxel on the generated asteroid and buff HP so voxels survive during dispersion check
    let topIdx = -1;
    let bestY = -Infinity;
    for (let i = 0; i < g.material.length; i++) {
      if (g.isSolidSupport(i) && (g.flags[i] & FLAG_EXPOSED)) {
        g.hp[i] = 1e6;
        const w = g.worldOf(i);
        if (w.y > bestY) {
          bestY = w.y;
          topIdx = i;
        }
      }
    }
    ok(topIdx >= 0);
    const p = g.worldOf(topIdx);
    const spot: PickResult = {
      index: topIdx,
      ...g.coords(topIdx),
      point: p,
      hitPoint: p,
      normal: { x: 0, y: 1, z: 0 },
      adjacentIndex: topIdx,
      adjacentCoords: g.coords(topIdx),
    };
    for (let n = 0; n < 6; n++) notEqual(game.entities!.spawnRobot(spot), null);
    for (let n = 0; n < 4; n++) notEqual(game.entities!.spawnAlien(game.makeSpecies('intelligent'), 'deployed', p), null);
    game.step(3);
    const workers = game.entities!.all().filter((e) => e.kind === 'robot' || e.kind === 'alien');
    equal(workers.length, 10);
    const supports = new Set(workers.map((w) => w.supportIndex));
    equal(supports.size, 10);
  }
});

test('three-phase equilibrium, exact heating boundaries, direct jumps and flash expiry use the previous phase', () => {
  const threePhase = MATERIALS.filter(m => m.boilingPointK != null);
  equal(threePhase.length, 8);
  for (const m of threePhase) {
    const fp = m.freezingPointK!, bp = m.boilingPointK!;
    equal(resolvePhase(m, null, fp, false), 'solid');
    equal(resolvePhase(m, null, bp, false), 'liquid');
    equal(resolvePhase(m, null, bp + 0.001, false), 'gas');
    equal(resolvePhase(m, 'solid', fp * THAW_HYSTERESIS, false), 'solid');
    equal(resolvePhase(m, 'solid', fp * THAW_HYSTERESIS + 0.001, false), 'liquid');
    equal(resolvePhase(m, 'liquid', bp * BOIL_HYSTERESIS, false), 'liquid');
    equal(resolvePhase(m, 'liquid', bp * BOIL_HYSTERESIS + 0.001, false), 'gas');
    equal(resolvePhase(m, 'solid', bp * 2, false), 'gas');
    equal(resolvePhase(m, 'gas', fp, false), 'solid');
    equal(resolvePhase(m, 'gas', bp, false), 'liquid');
    equal(resolvePhase(m, 'gas', bp * 2, true), 'solid');
    near(getVoxelMaxHp(m, 'liquid', 2), getVoxelMaxHp(m, 'gas', 2));
  }
  equal(resolvePhase(getMaterial('dark_matter'), 'gas', 300, true), 'gas');
  const { game, site, g, put } = fixture();
  const i = put(0, 1, 0, 1, 'water');
  for (const [temp, expected] of [[288, 'liquid'], [380, 'gas']] as const) {
    game.setTemperature(temp);
    site.thermal.flashFreeze(g.worldOf(i), 0.2, 1);
    equal(g.phaseOf(i), 'solid');
    ok(g.flags[i] & FLAG_FLASH);
    site.elapsedSec += 1;
    site.thermal.freezePass();
    equal(g.phaseOf(i), expected);
    equal(g.unfrozenGasCount, Number(expected === 'gas'));
    equal(g.flags[i] & FLAG_FLASH, 0);
  }
});

test('air, hydrogen-helium and helium gas condense, regenerate, accept full crusher power and freeze', () => {
  for (const [id, hot, cool, cold] of [
    ['air', 288, 75, 60], ['hydrogen_helium', 165, 18, 12], ['superfluid_helium', 55, 3.5, 1.5],
  ] as const) {
    const { game, site, g, put, pick } = fixture();
    const m = getMaterial(id), max = getVoxelMaxHp(m, 'liquid', site.hpScale);
    const rock = put(0), i = put(0, 1, 0, max, id);
    const center = g.worldOf(rock);
    game.setTemperature(hot);
    equal(g.phaseOf(i), 'gas');
    equal(g.countUnfrozenGasAbove(rock, center), 1);
    let condensed = 0;
    game.bus.on('voxel:frozen', e => condensed += e.condensed ?? 0);
    game.setTemperature(cool);
    equal(condensed, 1);
    equal(g.phaseOf(i), 'liquid');
    equal(g.countUnfrozenGasAbove(rock, center), 0);
    equal(g.unfrozenGasCount, 0);
    ok(g.isSolidSupport(i));
    near(applyDamage(site, rock, 10, source(site, 'pickaxe'), 1).dealt, 10);
    const crusher = source(site, 'singularity_crusher');
    near(applyDamage(site, i, max * 0.25, crusher, 1).dealt, max * (0.25 + crusher.armorPiercePct));
    ok(site.damagedLiquids.has(i));
    game.pick = pick(0, 1);
    const hover = uiSnapshot(game).site!.hover!;
    ok(hover.kind === 'voxel');
    equal(hover.phase, 'liquid');
    equal(hover.state, m.state);
    if (m.state === 'gas') {
      equal(hover.nameKo, m.liquidNameKo);
      equal(hover.colorHex, m.liquidColorHex);
      equal(hover.warningKo, UI_TEXT.liquefiedGasWarning);
    }
    const before = g.hp[i];
    site.thermal.update(0.05);
    ok(g.hp[i] > before);
    const ratio = g.hp[i] / max;
    game.setTemperature(cold);
    equal(g.phaseOf(i), 'solid');
    ok(!site.damagedLiquids.has(i));
    near(g.hp[i] / getVoxelMaxHp(m, 'solid', site.hpScale), ratio);
    game.setTemperature(cool);
    ok(site.damagedLiquids.has(i));
    near(g.hp[i], ratio * max);
  }
});

test('boiling ocean exposes the seabed, blocks hits, attenuates mining and accepts a cooling tower in steam', () => {
  const { game, site, g, put, pick, entities } = fixture();
  const rock = put(0), i = put(0, 1, 0, getVoxelMaxHp(getMaterial('water'), 'liquid', site.hpScale), 'water');
  for (const [x, y, z] of [[1,0,0],[-1,0,0],[0,0,1],[0,0,-1],[0,-1,0]]) put(x,y,z);
  const origin = { x: 0, y: 10, z: 0 }, ray = { x: 0, y: -1, z: 0 };
  game.setTemperature(288);
  const src = source(site, 'pickaxe');
  applyDamage(site, i, 1, src, 1);
  const hp = g.hp[i];
  ok(site.damagedLiquids.has(i) && !(g.flags[rock] & FLAG_EXPOSED));
  let boiled = 0;
  game.bus.on('voxel:frozen', e => boiled += e.boiled ?? 0);
  const changes: number[] = [];
  const off = g.onChange(index => changes.push(index));
  game.setTemperature(400);
  off();
  equal(boiled, 1);
  deepEqual(changes.sort(), [i, rock].sort());
  ok(g.flags[rock] & FLAG_EXPOSED);
  ok(g.isUnfrozenGas(i) && !site.damagedLiquids.has(i));
  site.thermal.update(0.25);
  equal(g.hp[i], hp);
  ok(applyDamage(site, i, 1e8, src).immune);
  equal(previewVoxel(g, i, 'pickaxe'), null);
  equal(pickVoxel(g, origin, ray)?.index, rock);
  const steam = pickVoxel(g, origin, ray, { includeUnfrozenGas: true })!;
  equal(steam.index, i);
  equal(g.countUnfrozenGasAbove(rock, g.worldOf(rock)), 1);
  near(applyDamage(site, rock, 10, src, 1).dealt, 8);
  game.pick = pick(0, 1);
  const sample = uiSnapshot(game).site!.hover!;
  equal(sample.nameKo, '과열 수증기');
  equal(sample.colorHex, '#d4f0ff');
  equal(sample.warningKo, UI_TEXT.vaporizedLiquidWarning);
  game.setTemperature(373.15);
  ok(g.isLiquid(i) && site.damagedLiquids.has(i));
  equal(g.hp[i], hp);
  ok(!(g.flags[rock] & FLAG_EXPOSED));
  game.setTemperature(400);
  fund(game);
  game.selectTool('cryo_tower');
  game.pick = steam;
  equal(uiSnapshot(game).site!.hover!.warningKo, UI_TEXT.vaporizedLiquidCryoReady);
  ok(game.tools.use(steam));
  equal(entities.oldestDevice('cryo_tower')!.supportIndex, -1);
  equal(g.phaseOf(i), 'solid');
  equal(g.unfrozenGasCount, 0);
});

test('boiling support detonates a resting bomb and drops both mobile actor kinds through steam', () => {
  const { game, site, g, put, pick, entities } = fixture();
  const floor = put(0, 1, 0, 1e6), sea = put(0, 2, 0, 1, 'water');
  put(5, 2, 0, 1, 'water');
  game.setTemperature(288);
  const robot = entities.get(entities.spawnRobot(pick(0, 2))!)!;
  const alien = entities.get(entities.spawnAlien(game.makeSpecies('intelligent'), 'deployed', g.worldOf(sea))!)!;
  ok(entities.armCharge('bomb', pick(5, 2)));
  equal(entities.count('bomb'), 1);
  game.setTemperature(400);
  game.step(SIM_STEP_SEC);
  equal(entities.count('bomb'), 0);
  for (const actor of [robot, alien]) {
    equal(actor.supportIndex, -1);
    equal(settle(site, actor, Infinity), 'grounded');
    equal(actor.supportIndex, floor);
  }
});

test('a heated ice giant starts with equilibrium steam and settlement pays nothing for vapor', () => {
  const game = new Game(new GameState(), undefined, mulberry32(7));
  game.setLicenseLevel(10);
  game.startContract('ice_giant', 42, ['thermal_surge']);
  const site = game.site!, g = site.grid;
  near(site.initialTempK, 380);
  const i = g.material.findIndex((_, index) => g.materialDef(index)?.id === 'water');
  ok(i >= 0 && g.isUnfrozenGas(i));
  ok(site.phaseThresholds.some(t => t.kind === 'condense' && t.tempK === 373.15));
  const before = g.unfrozenGasCount, credits = site.account.credits, units = site.account.resources.ice;
  let destroyedPhase = '';
  game.bus.on('voxel:destroyed', e => destroyedPhase = e.phase);
  ok(applyDamage(site, i, Number.MAX_VALUE, { ...source(site, 'singularity_crusher'), settlement: true }).destroyed);
  equal(destroyedPhase, 'gas');
  equal(g.unfrozenGasCount, before - 1);
  equal(g.phaseOf(i), null);
  equal(site.account.credits, credits);
  equal(site.account.resources.ice, units);
});

test('save round trips preserve damaged condensate, steam, heating history and flash expiry', () => {
  const game = new Game(new GameState(), undefined, mulberry32(7));
  game.setLicenseLevel(10);
  game.startContract('ocean_world', 42, []);
  const s = game.site!, g = s.grid;
  const find = (id: MaterialId) => g.material.findIndex((_, i) => g.materialDef(i)?.id === id);
  const air = find('air'), water = find('water');
  ok(air >= 0 && water >= 0);
  ok(!s.phaseThresholds.some(t => t.tempK === 373.15));
  game.setTemperature(75);
  applyDamage(s, air, 1, source(s, 'pickaxe'), 1);
  game.setTemperature(80);
  const cold = reload(game).site!;
  equal(cold.grid.phaseOf(air), 'liquid');
  ok(cold.damagedLiquids.has(air));
  near(cold.grid.hp[air], g.hp[air], 0.001);
  equal(cold.grid.unfrozenGasCount, g.unfrozenGasCount);
  game.setTemperature(288);
  equal(reload(game).site!.grid.phaseOf(water), 'solid');
  game.setTemperature(350);
  applyDamage(s, water, 1, source(s, 'pickaxe'), 1);
  game.setTemperature(380);
  const liquid = reload(game).site!;
  equal(liquid.grid.phaseOf(water), 'liquid');
  ok(liquid.damagedLiquids.has(water));
  game.setTemperature(400);
  game.setTemperature(380);
  const steam = reload(game).site!;
  equal(steam.grid.phaseOf(water), 'gas');
  equal(steam.grid.unfrozenGasCount, g.unfrozenGasCount);
  ok(!steam.damagedLiquids.has(water));
  s.thermal.flashFreeze(g.worldOf(water), 0.2, 1);
  const flashed = reload(game).site!;
  equal(flashed.grid.phaseOf(water), 'solid');
  flashed.elapsedSec += 1;
  flashed.thermal.freezePass();
  equal(flashed.grid.phaseOf(water), 'gas');
});

test('headroom tracks local freezing and global heat while unchanged phases preserve topology', () => {
  const { game, site, g, put } = fixture();
  const base = put(0, 2), roof = put(0, 3, 0, 1, 'water');
  game.setTemperature(350);
  ok(headroomBlocked(site, base));
  ok(!headroomBlocked(site, base, 1));
  site.thermal.setEmitters([{ pos: g.worldOf(roof), radius: 1, factor: 0.5, floorTempK: 10 }]);
  equal(g.phaseOf(roof), 'solid');
  ok(!headroomBlocked(site, base));
  const topology = g.topologyRevision;
  site.thermal.freezePass(new Map());
  equal(g.topologyRevision, topology);
  game.setTemperature(400);
  equal(g.topologyRevision, topology);
  ok(headroomBlocked(site, base));
  site.thermal.setEmitters([]);
  equal(g.phaseOf(roof), 'gas');
  ok(!headroomBlocked(site, base));
});

test('a dome lip blocks resting, falling and spawn positions without evicting mid-hop or blocking stone overhangs', () => {
  const { game, site, g, put, pick, entities } = fixture();
  const base = put(0, 2), roof = put(0, 3, 0, 1, 'water');
  const side = put(1, 2);
  game.setTemperature(400);
  const actor = entities.get(entities.spawnRobot(pick(0, 2))!)!;
  equal(actor.supportIndex, base);
  stepTo(site, actor, side, 1, 0.2);
  game.setTemperature(350);
  ok(headroomBlocked(site, base) && !isExposed(site, base));
  equal(settle(site, actor, 0), 'grounded');
  equal(actor.stepTarget, side);
  actor.stepTarget = -1;
  equal(settle(site, actor, 0), 'evicted');
  ok(isExposed(site, actor.supportIndex));
  const alien = entities.get(entities.spawnAlien(game.makeSpecies('intelligent'), 'native', g.worldOf(base))!)!;
  ok(isExposed(site, alien.supportIndex));
  actor.supportIndex = -1;
  actor.pos = g.worldOf(base);
  equal(settle(site, actor, Infinity), 'evicted');
  ok(isExposed(site, actor.supportIndex));
  g.set(roof, 'regolith', 1);
  ok(isExposed(site, base));
});

// Find a gas-covered shelf with enough depth to bury the actors when the dome forms.
function domeColumn(game: Game) {
  const s = game.site!, g = s.grid, ray = { x: 0, y: -1, z: 0 };
  const radius = requireToolStat('cryo_tower', 'auraRadius', game.state.upgradeLevels);
  for (let r = 0; r <= g.center; r++) for (let x = -r; x <= r; x++) for (let z = -r; z <= r; z++) {
    if (Math.max(Math.abs(x), Math.abs(z)) !== r) continue;
    const origin = { x, y: g.size, z };
    const top = pickVoxel(g, origin, ray, { includeUnfrozenGas: true });
    const base = pickVoxel(g, origin, ray);
    if (!top?.isUnfrozenGas || !base || !isExposed(s,base.index)) continue;
    const gap = top.j-base.j;
    const p = g.worldOf(base.index), up = direction(s.gravityCenterAt(p),p);
    const above = offset(p,up,cubeSupport(up)+0.15);
    if (gap >= 1 && distance(top.point, p) <= radius && g.isUnfrozenGas(g.voxelAtWorld(above.x,above.y,above.z))) return { top, base };
  }
  throw new Error('Missing exposed shelf under gas');
}

for (const [id, seed] of [
  ['hot_jupiter', 42], ['ice_giant', 42], ['gas_giant', 1], ['gas_giant', 42], ['gas_giant', 101],
] as const) {
  test(id + ' seed ' + seed + ' dome clears buried actors once, miners work on the shell and natives escape without jitter for 20s', () => {
    const game = new Game(new GameState(), undefined, mulberry32(7));
    game.setLicenseLevel(10);
    game.startContract(id, seed, []);
    game.setUpgradeLevel('robot_capacity', 4);
    const site = game.site!, g = site.grid, sys = game.entities!;
    // Isolate the escape from randomly spawned predators that can eat the test actors.
    if (id === 'gas_giant') sys.recallAll();
    // Reach the liquid shelf below the thicker hydrogen envelopes.
    if (id === 'hot_jupiter') game.setUpgradeLevel('cryo_range', 3);
    if (id === 'ice_giant') game.setUpgradeLevel('cryo_range', 2);
    const { top, base } = domeColumn(game);
    ok(top.isUnfrozenGas && isExposed(site, base.index));
    const gas = new Set<number>();
    g.material.forEach((_, i) => { if (g.isUnfrozenGas(i)) gas.add(i); });
    const actors = [
      sys.spawnRobot(base), sys.spawnRobot(base),
      sys.spawnAlien(game.makeSpecies('intelligent'), 'deployed', g.worldOf(base.index)),
      sys.spawnAlien(game.makeSpecies('intelligent'), 'native', g.worldOf(base.index)),
    ].map(actorId => {
      ok(actorId !== null);
      const actor = sys.get(actorId);
      ok(actor?.kind === 'robot' || actor?.kind === 'alien');
      return actor;
    });
    ok(sys.spawnDevice('cryo_tower', top));
    ok(headroomBlocked(site, base.index));
    if (id === 'ice_giant') {
      equal(site.initialTempK, 300);
      deepEqual(site.phaseThresholds.map(t => t.tempK), [273.15, 239.8, 195.4, 111.7, 90.7, 20.3, 14]);
      for (const m of ['methane', 'ammonia'])
        ok([...gas].some(i => g.materialDef(i)?.id === m && g.phaseOf(i) === 'solid'));
    }
    const previous = actors.map(a => ({ ...a.pos }));
    const visits = actors.map(() => [] as number[]);
    const strikes = actors.map(() => 0);
    const minedSupports = new Set<number>();
    for (let n = 0; n < Math.round(20 / SIM_STEP_SEC); n++) {
      game.step(SIM_STEP_SEC);
      actors.forEach((actor, j) => {
        ok(sys.get(actor.id), 'actor lost during escape');
        // The initial burial requires one relocation. All subsequent motion must interpolate.
        if (n > 0) ok(distance(previous[j], actor.pos) < 0.6, 'teleport at frame ' + n);
        previous[j] = { ...actor.pos };
        const i = actor.supportIndex;
        if (i < 0) return;
        ok(isExposed(site, i));
        const history = visits[j];
        if (history.at(-1) !== i) history.push(i);
        if (history.length >= 6) ok(new Set(history.slice(-6)).size > 2, 'alternating supports ' + history.slice(-6));
        // Ammonia on gas_giant is already solid at 165 K before the dome forms.
        if (j < 3 && actor.lastSwing === site.elapsedSec && minable(site, i) && (id === 'gas_giant' || gas.has(i))) {
          strikes[j]++;
          minedSupports.add(i);
        }
      });
    }
    near(site.elapsedSec, 20);
    for (const count of strikes.slice(0, 3)) ok(count > 5, 'miner failed to work on the frozen dome');
    ok(minedSupports.size >= 3);
    equal(new Set(actors.slice(0, 3).map(a => a.supportIndex)).size, 3);
    const native = actors[3];
    ok(native.kind === 'alien' && native.thermalState === 'ok' && visits[3].length > 1);
  });
}

function checkDomeMotion(game: Game, stayWarmId?: number) {
  const sys = game.entities!;
  const previous = new Map<number, { x: number; y: number; z: number }>();
  const visits = new Map<number, number[]>();
  for (let n = 0; n < Math.round(20 / SIM_STEP_SEC); n++) {
    game.step(SIM_STEP_SEC);
    // Natural predators can eat other actors. Check every actor for as long as it survives.
    for (const actor of sys.all()) {
      if (actor.kind !== 'alien' && actor.kind !== 'robot') continue;
      const last = previous.get(actor.id);
      const context = 'actor ' + actor.id + ' at frame ' + n;
      if (last) ok(distance(last, actor.pos) < 0.6, 'teleport by ' + context);
      previous.set(actor.id, { ...actor.pos });
      if (actor.id === stayWarmId) ok(actor.kind === 'alien' && actor.thermalState === 'ok', 'cold ' + context);
      const i = actor.supportIndex;
      if (i < 0) continue;
      const history = visits.get(actor.id) ?? [];
      if (history.at(-1) === i) continue;
      history.push(i);
      visits.set(actor.id, history);
      if (history.length >= 6) ok(new Set(history.slice(-6)).size > 2, context + ' alternating ' + history.slice(-6));
    }
  }
  near(game.site!.elapsedSec, 20);
  if (stayWarmId !== undefined) ok(sys.get(stayWarmId), 'native lost at dome rim');
  return visits;
}

// Keep the historical seeds alongside known inhabited sites, including ringless giants.
const inhabitedGiants = [3, 4, 6, 8, 9, 10, 15, 16, 20, 21, 22, 24, 30, 32, 34, 35, 38, 39, 77, 314];
for (const seed of [...Array.from({ length: 40 }, (_, i) => i + 1), 54, 77, 314, 101]) {
  const upgraded = seed === 101;
  test('gas_giant seed ' + seed + (upgraded ? ' radius-16 dome' : ' with all natural natives') + ' avoids rim loops and jumps for 20s', () => {
    const game = new Game(new GameState(), undefined, mulberry32(7));
    game.setLicenseLevel(10);
    game.startContract('gas_giant', seed, []);
    game.setUpgradeLevel('robot_capacity', 4);
    const site = game.site!, g = site.grid, sys = game.entities!;
    if (upgraded) {
      game.setUpgradeLevel('cryo_range', 8);
      equal(requireToolStat('cryo_tower', 'auraRadius', game.state.upgradeLevels), 16);
    } else {
      if (inhabitedGiants.includes(seed)) ok(sys.aliens().length > 0);
      equal(sys.aliens().length, site.meta.nativeSpawns.length);
    }
    const { top, base } = domeColumn(game);
    ok(top.isUnfrozenGas && isExposed(site, base.index));
    ok(sys.spawnRobot(base) && sys.spawnRobot(base));
    const worker = sys.spawnAlien(game.makeSpecies('intelligent'), 'deployed', g.worldOf(base.index));
    const native = sys.spawnAlien(game.makeSpecies('intelligent'), 'native', g.worldOf(base.index));
    ok(worker && native && sys.spawnDevice('cryo_tower', top));
    ok(headroomBlocked(site, base.index) && minable(site, top.index));
    const visits = checkDomeMotion(game);
    ok(visits.get(worker)?.length);
    if (upgraded) {
      const survivor = sys.get(native);
      ok(survivor?.kind === 'alien' && survivor.thermalState === 'ok');
      ok(visits.get(native)!.length > 1);
    }
  });
}

for (const species of ['predator', 'lithovore'] as const) {
  test('native ' + species + ' stays warm for 20s with ' +
    (species === 'predator' ? 'a deployed worker on frozen gas' : 'dense iron inside the dome'), () => {
    const { game, site, g, put, pick, entities } = fixture('gas_giant');
    put(0, 4, 0, 1e6, 'ammonia');
    const lure = put(1, 4, 0, 1e6, species === 'predator' ? 'hydrogen_helium' : 'dense_iron_core');
    for (let x = 2; x <= 7; x++) put(x, 4, 0, 1e6, 'ammonia');
    ok(entities.spawnDevice('cryo_tower', pick(0, 4)));
    ok(minable(site, lure) && isExposed(site, lure));
    const native = entities.get(entities.spawnAlien(game.makeSpecies(species), 'native', { x: 4, y: 4, z: 0 })!);
    ok(native?.kind === 'alien' && site.thermal.effectiveTempAtPos(native.pos) >= native.acclMinK);
    ok(site.thermal.effectiveTemp(lure) < native.acclMinK);
    if (species === 'predator') {
      const worker = entities.get(entities.spawnAlien(game.makeSpecies('intelligent'), 'deployed', g.worldOf(lure))!);
      ok(worker?.supportIndex === lure && site.thermal.effectiveTempAtPos(worker.pos) < native.acclMinK);
      const d = distance(native.pos, worker.pos);
      ok(d > 1.6 && d < trait('predator', 'hunter').senseRadius);
    }
    const hp = g.hp[lure];
    checkDomeMotion(game, native.id);
    if (species === 'lithovore') equal(g.hp[lure], hp);
    else ok(g.hp[lure] < hp && native.meals === 0);
  });
}

test('an unchanged solid path chilled mid-route blocks wander, hunting and rock eating across the dome', () => {
  for (const species of ['intelligent', 'predator', 'lithovore'] as const) {
    const { game, site, g, put, entities } = fixture();
    const start = put(-1, 4, 0, 1e6, 'ammonia'), bridge = put(0, 4);
    const goal = put(1, 4, 0, 1e6, 'dense_iron_core');
    site.thermal.freezePass();
    const native = entities.get(entities.spawnAlien(game.makeSpecies(species), 'native', g.worldOf(start))!);
    ok(native?.kind === 'alien');
    if (species === 'predator') ok(entities.spawnAlien(game.makeSpecies('intelligent'), 'deployed', g.worldOf(goal)));
    native.target = goal;
    native.path = [bridge, goal];
    native.pathRev = g.revision;
    native.next.wander = native.next.rock_eater = 10;
    site.thermal.setEmitters([{ pos: g.worldOf(bridge), radius: 0.9, factor: 0.01, floorTempK: 8 }]);
    equal(g.revision, native.pathRev);
    game.step(SIM_STEP_SEC);
    equal(native.stepTarget, -1);
    equal(native.target, -1);
    equal(native.supportIndex, start);
  }
});

test('native blinks and stranded landings prefer warm supports over nearby cold ones', () => {
  const { game, site, g, put, entities } = fixture();
  const left = put(-2, 4), cold = put(0, 4), right = put(2, 4);
  const slime = entities.get(entities.spawnAlien(game.makeSpecies('quantum_slime'), 'native', g.worldOf(left))!);
  ok(slime?.kind === 'alien');
  site.thermal.setEmitters([{ pos: g.worldOf(cold), radius: 0.9, factor: 0.001, floorTempK: 0.1 }]);
  ok(site.thermal.effectiveTemp(cold) < slime.acclMinK);
  for (let n = 0; n < 10; n++) {
    blink(entities, slime);
    equal(slime.supportIndex, n % 2 ? left : right);
  }
  slime.supportIndex = -1;
  slime.pos = { x: 0, y: 5, z: 2 };
  game.step(SIM_STEP_SEC);
  ok(slime.stepTarget === left || slime.stepTarget === right);
});

test('save/load preserves voxel durability across pending thermal transitions between passes', () => {
  for (const startTempK of [100, 70]) {
    const { game, site, g, put } = fixture();
    const air = getMaterial('air');
    const unfrozenMax = getVoxelMaxHp(air, false, site.hpScale);
    const idx = put(0, 0, 0, unfrozenMax * 0.5, 'air');
    game.setTemperature(startTempK);
    const beforePhase = g.phaseOf(idx);
    equal(beforePhase, startTempK === 100 ? 'gas' : 'liquid');
    // Cool below freezing (63 K) in one 0.05s step so tempK drops before the 0.2s freezePass fires.
    site.thermal.update(SIM_STEP_SEC, [{ coolingKps: 5000, floorTempK: 1 }]);
    ok(site.tempK < air.freezingPointK!, 'tempK=' + site.tempK);
    equal(g.phaseOf(idx), beforePhase);
    const loaded = reload(game);
    // Advance live simulation past the pending 0.2s thermal pass and compare HP with reloaded state.
    site.thermal.update(0.25);
    equal(g.phaseOf(idx), 'solid');
    equal(loaded.site!.grid.phaseOf(idx), 'solid');
    near(loaded.site!.grid.hp[idx], g.hp[idx], 1e-3);
  }
});

test('crowded passive miners do not oscillate and natives do not wander back into cold zones on small islands', () => {
  // 1. Deployed void_leech sharing 2 voxels with 2 robots does not ping-pong every spread recheck
  {
    const { game, put, pick, entities, spawn } = fixture();
    put(0, 4, 0, 1e6);
    put(1, 4, 0, 1e6);
    entities.spawnRobot(pick(0, 4, 0));
    entities.spawnRobot(pick(1, 4, 0));
    const leechId = spawn('void_leech', 0)!;
    const leech = entities.get(leechId)!;
    let prevSupport = leech.supportIndex;
    let switches = 0;
    for (let n = 0; n < Math.round(10 / SIM_STEP_SEC); n++) {
      game.step(SIM_STEP_SEC);
      if (leech.supportIndex >= 0 && leech.supportIndex !== prevSupport) {
        switches++;
        prevSupport = leech.supportIndex;
      }
    }
    ok(switches <= 5, 'crowded passive miner should not oscillate rapidly, switches=' + switches);
  }

  // 2. Native alien on a 2-voxel island with 1 sheltered warm voxel and 1 cold-dome voxel stays warm
  {
    const { game, site, put, pick, entities } = fixture();
    game.setTemperature(300);
    const warmCell = put(-2, 4, 0, 1e6);
    const coldCell = put(-1, 4, 0, 1e6);
    put(2, 4, 0, 1e6);
    ok(entities.spawnDevice('cryo_tower', pick(2, 4, 0)));
    const id = entities.spawnAlien(game.makeSpecies('intelligent'), 'native', site.grid.worldOf(warmCell))!;
    const a = entities.get(id)!;
    ok(a.kind === 'alien');
    // Verify warmCell is safe while coldCell is inside the cryo dome
    ok(site.thermal.effectiveTempAtPos(a.pos) >= a.acclMinK);
    ok(site.thermal.effectiveTempAtPos(site.grid.worldOf(coldCell)) < a.acclMinK);
    for (let n = 0; n < Math.round(10 / SIM_STEP_SEC); n++) {
      game.step(SIM_STEP_SEC);
      equal(a.supportIndex, warmCell);
      equal(a.thermalState, 'ok');
    }
  }
});

test('rev5 refunds before clamping, closes a half-dug galaxy and backs up once without double recall', () => {
  const { game, spawn, put } = fixture();
  put(0);
  spawn('intelligent', 0);
  const raw = JSON.parse(SaveSystem.export(game.saveState()));
  raw.licenseXp = getLicenseLevelDef(15).xpRequired;
  raw.cosmicScaleRev = 5;
  raw.activeSite.templateId = 'spiral_galaxy';
  raw.activeSite.selectedTool = 'dimensional_slicer';
  raw.activeSite.cleared = { n: 8, bits: 'Dw==' };
  raw.activeSite.added = [];
  raw.activeSite.addedVoxelCount = 0;
  raw.upgradeLevels = { pickaxe_power: 31, entropy_cooling_kps: 1, dimensional_power: 2, reality_power: 1 };
  const json = JSON.stringify(raw);
  const first = SaveSystem.parse(json)!;
  ok(first && first.pendingGrandfatherChoice && !first.activeSite);
  equal(first.bayUsed, game.saveState().bayUsed);
  equal(first.upgradeLevels.pickaxe_power, 30);
  ok(!Object.hasOwn(first.upgradeLevels, 'dimensional_power'));
  const refund = 12e6 + 85e6 + 150e6 + 320e6 + curveCost(REV5_UPGRADES.pickaxe_power.cost, 30).credits;
  equal(first.migrationRefund, refund);
  equal(first.credits, raw.credits + refund + 10e6);
  equal(first.resources.exotic, raw.resources.exotic + 12);
  const again = SaveSystem.parse(SaveSystem.export(first))!;
  equal(again.credits, first.credits);
  deepEqual(again.resources, first.resources);
  const data = new Map([[SAVE_KEY, json]]);
  const store = { getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => { data.set(k, v); }, removeItem: (k: string) => { data.delete(k); } };
  const migrated = new Game(SaveSystem.load(store));
  SaveSystem.load(store);
  equal(data.get(SAVE_KEY + '.pre6'), json);
  ok(!migrated.startContract('spiral_galaxy'));
  ok(migrated.chooseGrandfatherTool('stellar_excavator'));
  equal(migrated.state.upgradeLevels.excavator_power, 8);
  ok(!migrated.chooseGrandfatherTool('nova_lance') && !reload(migrated).state.pendingGrandfatherChoice);
});

test('deployed workers resist direct hits, bypass and both bomb types, deployed boomer pulses every 18s', () => {
  const { game, spawn, put, pick, entities } = fixture();
  put(1,0,0,1e25);
  const id = spawn('boomer',1)!, unit = entities.get(id)!;
  ok(unit.kind === 'alien');
  const hp = unit.hp;
  entities.hit(unit, 1e9);
  for (const kind of ['bomb','cryo_bomb'] as const) {
    const charge = entities.get(entities.armCharge(kind, pick(1))!)!;
    ok(charge.kind === kind);
    detonate(entities, charge);
  }
  game.state.credits = 1e8;
  ok(game.selectTool('hyperspace_bypass') && game.tools.use(pick(1)));
  let count = 0;
  game.bus.on('explosion', e => { if (e.kind === 'boomer') count++; });
  game.step(17.9);
  equal(count, 0);
  game.step(.2);
  equal(count, 1);
  equal(unit.hp, hp);
  ok(entities.get(id) && !unit.swellUntil);
  game.step(18.1);
  equal(count, 2);
});

test('genome level 200 stays finite and restores, offspring cannot enter the bay or earn a bounty', () => {
  const { game, entities, put } = fixture();
  put(1,0,0,1e24);
  game.setUpgradeLevel('beam_genome', 200);
  const eff = requireToolStat('abduction_beam','efficiencyMult', game.state.upgradeLevels);
  near(eff, 13);
  ok(bioSoft(eff,.6) < 1.6 && bioSoft(eff,.5) < 1.5);
  ok(Number.isFinite(getUpgradeCost('beam_genome',200)!.credits));
  equal(reload(game).state.upgradeLevels.beam_genome, 200);
  equal(uiSnapshot(game).tools.find(t => t.id === 'abduction_beam')!.upgrades.find(u => u.id === 'beam_genome')!.maxLevel, null);
  const id = entities.spawnAlien(game.makeSpecies('breeder'), 'native', {x:1,y:0,z:0}, true)!;
  const re = reload(game);
  ok(re.entities!.aliens().some(a => a.bred));
  const before = game.state.credits;
  entities.abduct(entities.get(id)!.pos, 2);
  ok(!entities.get(id) && !game.state.bayUsed);
  equal(game.state.credits, before);
  game.setUpgradeLevel('beam_genome', 20000);
  equal(reload(game).state.upgradeLevels.beam_genome, 9999);
});

test('consignment checks locks, integer counts, expiry, funds and berths on undo', () => {
  const game = new Game(), s = game.state;
  const species = game.makeSpecies('intelligent'), key = speciesStackKey('intelligent', null);
  s.addToBay(species);
  ok(game.setStackLock(key,true) && !game.sellAlien(key));
  ok(game.setStackLock(key,false) && !game.sellAlien(key,.5) && game.sellAlien(key));
  const balance = s.credits, sale = s.lastSale!;
  const restored = reload(game);
  ok(restored.undoSale() && !restored.undoSale());
  equal(restored.state.credits, balance - sale.amount);
  s.credits = 0;
  ok(!game.undoSale());
  s.credits = balance;
  s.addToBay(species, s.bayCapacity);
  ok(!game.undoSale());
  s.bay = {};
  ok(game.undoSale() && !game.undoSale());
  equal(s.credits, balance - sale.amount);
  ok(game.sellAlien(key));
  s.lastSale!.expires = Date.now() - 1;
  ok(!game.undoSale());
});

test('XP escrow, four payments, retargeting, transfer, era checks and resale protection', () => {
  for (const bank of [false, true]) {
    const game = new Game();
    game.setLicenseLevel(10);
    if (bank) {
      game.state.licenseXp = 44798;
      ok(game.startContract('star_system', 3, []));
      game.completeContract();
      equal(game.state.licenseXp,44799);
      equal(game.licenseLevel,10);
      ok(!reload(game).state.pendingGrandfatherChoice);
      game.confirmReceipt();
    }
    const s = game.state;
    s.credits = 1e12;
    for (const c of MATERIAL_CATEGORIES) s.resources[c] = 1e6;
    s.resources.carbon = 0;
    const old = game.exchangePrice('carbon');
    ok(game.buyResource('carbon',100));
    ok(!game.startContract('spiral_galaxy'));
    const before = s.credits;
    ok(game.startCosmicProject('stellar_excavator') && game.advanceCosmicProject());
    ok(!game.advanceCosmicProject());
    for (const b of ['pickaxe','drill'] as const) for (const u of branchUpgrades(b)) game.setUpgradeLevel(u.id,u.maxLevel);
    ok(game.advanceCosmicProject() && game.advanceCosmicProject());
    ok(game.retargetCosmicProject('nova_lance') && !game.advanceCosmicProject());
    equal(reload(game).state.cosmicProject?.paidCredits,300e6);
    ok(game.retargetCosmicProject('stellar_excavator') && game.advanceCosmicProject());
    equal(game.licenseLevel,11);
    equal(s.licenseXp,bank ? 44799 : 36300);
    equal(s.credits, before - 600e6 + getLicenseLevelDef(11).promotionBonusCredits);
    ok(!game.startContract('star_system') && !game.selectTool('pickaxe'));
    ok(reload(game).resaleValue('carbon',100) <= old * 100);
    game.setLicenseLevel(12);
    game.setUpgradeLevel('excavator_power',9);
    ok(game.developCosmicTool('von_neumann_union'));
    equal(s.upgradeLevels.union_power,8);
    game.setUpgradeLevel('excavator_power',12);
    equal(s.upgradeLevels.union_power,8);
    ok(!game.developCosmicTool('von_neumann_union'));
  }
});

test('a free rig floats on gas, restores focus and moves off an exhausted shaft during focus', () => {
  const game = new Game();
  game.setLicenseLevel(11);
  game.state.cosmicTools = ['quasar_rig'];
  game.state.credits = 0;
  ok(game.startContract('spiral_galaxy', 42, []));
  const g = game.site!.grid, i = g.active.subarray(0, g.activeCount).find(j => g.isUnfrozenGas(j))!;
  ok(i >= 0);
  const point = g.worldOf(i), normal = { x: 0, y: 1, z: 0 };
  const pick = { index: i, ...g.coords(i), point, hitPoint: point, normal, isUnfrozenGas: true,
    adjacentIndex: -1, adjacentCoords: g.coords(i) };
  ok(game.tools.use(pick) && game.tools.use(pick));
  const loaded = reload(game), ctx = loaded.getToolContext()!, rig = ctx.entities.oldestDevice('quasar_rig')!;
  equal(ctx.entities.count('quasar_rig'), 1);
  ok(rig.progress?.free);
  equal(rig.progress.focusUntil, 4);
  equal(rig.progress.readyAt, 6);
  equal(ctx.site.tally.consumableSpend, 0);
  const grid = ctx.site.grid, target = grid.active.subarray(0, grid.activeCount)
    .find(j => Math.abs(grid.worldOf(j).x - rig.pos.x) > 10)!;
  ok(target >= 0);
  for (const j of grid.active.slice(0, grid.activeCount)) if (j !== target) grid.clear(j);
  for (let n = 0; n < 32; n++) {
    ctx.site.elapsedSec += .05;
    ctx.entities.update(ctx, .05);
  }
  equal(rig.supportIndex, target);
  equal(loaded.state.credits, 0);
});

verifyEcology(test);
if (failures.length) throw Error(failures.join('\n'));

verifyZeroCredit();
console.log('ALL GAMEPLAY TESTS PASSED');
