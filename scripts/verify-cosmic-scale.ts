import dwarfSave from './fixtures/rev4/red_dwarf_0.37.json' with { type: 'json' };
import systemSave from './fixtures/rev4/star_system_0.8.json' with { type: 'json' };
import denseSave from './fixtures/rev4/asteroid_c_0.37.json' with { type: 'json' };
import { PerspectiveCamera, Vector3 } from 'three';
import { panTarget } from '../src/render/CameraRig.ts';
import { generateBody } from '../src/world/BodyGenerator.ts';
import { VoxelGrid } from '../src/world/VoxelGrid.ts';
import { freezeGrid } from '../src/world/Thermal.ts';
/**
 * verify-cosmic-scale.ts — 순수 도구 업그레이드 기반 우주 규모 리밸런스(α = 2.5) 검증
 *
 * 실행: node scripts/verify-cosmic-scale.ts
 */

import {
  CELESTIAL_BODIES,
  CELESTIAL_BODY_BY_ID,
  POWER_SCALE_EXPONENT, SYSTEM_FEATURES, rollSystem, instantiateTemplate, packPaint, paintRgb, paintScale, paintGlow,
  TOOLS,
  estimateBody,
  formatHp,
  formatScientific,
  getMaterial,
  getToolStat,
  getToolSynergiesFor,
  getVoxelMaxHp,
  requireToolStat,
  toAlienCombatPower,
} from '../src/data/index.ts';
import { Game } from '../src/core/Game.ts';
import { GameState } from '../src/core/GameState.ts';
import { SaveSystem } from '../src/core/SaveSystem.ts';
import { mulberry32 } from '../src/core/rng.ts';
import { applyDamage } from '../src/world/damage.ts';
import { source } from '../src/tools/actions/mining.ts';
import { detonate } from '../src/entities/Charge.ts';

function ok(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

function test(name: string, fn: () => void): void {
  fn();
  console.log('PASS ' + name);
}

test('cosmic scale grows monotonically across Asteroid -> Earth -> Jupiter -> Sun -> Galaxy -> Multiverse', () => {
  const hp = (id: string) => estimateBody(CELESTIAL_BODY_BY_ID[id]).totalHp;
  const astC = hp('asteroid_c');
  const comet = hp('comet_nucleus');
  const desert = hp('desert_planet');
  const earth = hp('ocean_world');
  const jupiter = hp('gas_giant');
  const sun = hp('yellow_star');
  const galaxy = hp('spiral_galaxy');
  const univ = hp('baby_universe');

  ok(astC === 1537, `asteroid_c should stay pinned at 1537, got ${astC}`);
  ok(desert > comet * 4, `desert (${desert}) should be >4x comet (${comet})`);
  ok(earth / astC > 4e5, `Earth/Asteroid ratio too small: ${earth / astC}`);
  ok(jupiter / earth > 1000, `Jupiter/Earth ratio too small: ${jupiter / earth}`);
  ok(sun / jupiter > 300, `Sun/Jupiter ratio too small: ${sun / jupiter}`);
  ok(galaxy / sun > 1e4, `Galaxy/Sun ratio too small: ${galaxy / sun}`);
  ok(univ / astC > 1e22 && Number.isFinite(univ), `Multiverse/Asteroid ratio out of range: ${univ / astC}`);
});

test('all 15 damaging tools have dramatic per-level power upgrades (>= x2.0/lv) and matching descKo', () => {
  let checked = 0;
  for (const t of TOOLS) {
    const pu = t.upgrades.find((u) => u.stat === 'power');
    if (!pu) continue;
    ok(pu.perLevel >= 2.0, `${t.id} power perLevel (${pu.perLevel}) should be >= 2.0`);
    const tag = '×' + (Number.isInteger(pu.perLevel) ? pu.perLevel.toFixed(1) : String(pu.perLevel));
    ok(pu.descKo.includes(tag) || pu.descKo.includes('×' + pu.perLevel), `${pu.id} descKo (${pu.descKo}) should match perLevel ${pu.perLevel}`);
    checked++;
  }
  ok(checked === 15, `expected 15 power tools, checked ${checked}`);
});

test('all 42 celestial bodies have finite Float64 HP and clean Korean formatting without raw e+', () => {
  for (const b of CELESTIAL_BODIES) {
    const e = estimateBody(b);
    ok(Number.isFinite(e.totalHp) && e.totalHp > 0 && e.totalHp < 1e40, `${b.id} totalHp invalid`);
    const s = formatHp(e.totalHp);
    ok(!s.includes('e+') && !s.includes('NaN') && !s.includes('Infinity'), `${b.id} bad formatHp: ${s}`);
  }
  const cases: Array<[number, string]> = [
    [0.01, '0.1'],
    [1537, '1,537'],
    [8e8, '8억'],
    [1.2e12, '1.2조'],
    [5.07e18, '507경'],
    [3.85e25, '38.5자'],
    [1e48, '1극'],
  ];
  for (const [n, expected] of cases) {
    const got = formatHp(n);
    ok(got === expected, `formatHp(${n}) = "${got}", expected "${expected}"`);
  }
  ok(formatHp(1e54).includes('×10⁵⁴') && !formatHp(1e54).includes('e+'), 'scientific fallback beyond 극');
  ok(formatScientific(3.85e25) === '3.85 ×10²⁵', 'formatScientific');
});

test('upgrading tool power drives cosmic progression directly without hidden global scale multipliers', () => {
  const lv0 = requireToolStat('pickaxe', 'power', {});
  const lv10 = requireToolStat('pickaxe', 'power', { pickaxe_power: 10 });
  const lv30 = requireToolStat('pickaxe', 'power', { pickaxe_power: 30 });
  ok(lv0 === 1 && lv10 === 1024 && lv30 === 2 ** 17 * 3.6 ** 13, 'pickaxe uses late multiplier from level 18');

  // Robot synergy formats large cosmic pickaxe power cleanly in Korean units
  const syns = getToolSynergiesFor('slave_robot', { pickaxe_power: 30 });
  const powerSyn = syns.find((s) => s.def.mode === 'inherit_power');
  ok(powerSyn && !powerSyn.detailTextKo.includes('e+') && !powerSyn.shortTextKo.includes('e+'), `robot synergy: ${powerSyn?.detailTextKo}`);

  // No site cap: an upgraded T2+ pickaxe genuinely vaporizes a T1 asteroid voxel in one swing
  const game = new Game(new GameState(), undefined, mulberry32(7));
  game.setUpgradeLevel('pickaxe_power', 15);
  game.startContract('asteroid_c', 42, []);
  const site = game.site!;
  const idx = site.grid.voxelAtWorld(0, 0, 0);
  site.grid.set(idx, 'iron_nickel', getVoxelMaxHp(getMaterial('iron_nickel'), true, site.hpScale));
  const res = applyDamage(site, idx, requireToolStat('pickaxe', 'power', game.state.upgradeLevels), source(site, 'pickaxe'));
  ok(res.destroyed, 'upgraded pickaxe vaporizes T1 asteroid without artificial site cap');
});

test('alien biological combat preserves original power curve via toAlienCombatPower and thermovore targets slag among cosmic materials', () => {
  // Pickaxe Lv10: old 1.32^10 = 16.06 -> new 2^10 = 1024 -> 1024^(1/2.5) = 16.0
  const pick10 = toAlienCombatPower(getToolStat('pickaxe', 'power', { pickaxe_power: 10 })!);
  ok(Math.abs(pick10 - 16.0) < 0.2, `pickaxe Lv10 alien combat power drifted: ${pick10}`);
  // Drill Lv0: old 2.2 -> new 7.2 -> 7.2^(1/2.5) = 2.20
  const drill0 = toAlienCombatPower(getToolStat('drill', 'power', {})!);
  ok(Math.abs(drill0 - 2.2) < 0.05, `drill Lv0 alien combat power drifted: ${drill0}`);
  ok(POWER_SCALE_EXPONENT === 2.5, 'POWER_SCALE_EXPONENT is 2.5');

  // Behavioral check 1: Lv15 pickaxe (32,768 demolition power -> 64 alien combat power > 30 minAlienFrac floor)
  // hitting a 120-HP chrono_turtle through tools.use deals 64 (not 32,768 one-shot)
  const game = new Game(new GameState(), undefined, mulberry32(9));
  game.setLicenseLevel(10);
  game.setUpgradeLevel('pickaxe_power', 15);
  game.startContract('star_system', 42, []);
  const site = game.site!, g = site.grid, entities = game.entities!;
  entities.recallAll();
  for (let i = 0; i < g.material.length; i++) g.clear(i);

  const pad = g.voxelAtWorld(0, 0, 0);
  const slagCell = g.voxelAtWorld(1, 0, 0);
  const hardCell = g.voxelAtWorld(-1, 0, 0);
  g.set(pad, 'primordial_singularity', getVoxelMaxHp(getMaterial('primordial_singularity'), true, site.hpScale));
  g.set(slagCell, 'coprolite_slag', getVoxelMaxHp(getMaterial('coprolite_slag'), true, site.hpScale));
  g.set(hardCell, 'primordial_singularity', getVoxelMaxHp(getMaterial('primordial_singularity'), true, site.hpScale));

  const padWorld = g.worldOf(pad);
  const abovePad = g.voxelAtWorld(0, 1, 0);
  const padPoint = { x: padWorld.x, y: padWorld.y + 0.5, z: padWorld.z };
  const padPick = {
    index: pad,
    ...g.coords(pad),
    point: padPoint,
    hitPoint: padPoint,
    normal: { x: 0, y: 1, z: 0 },
    adjacentIndex: abovePad,
    adjacentCoords: g.coords(abovePad),
  };
  const turtleId = entities.spawnAlien(game.makeSpecies('chrono_turtle'), 'native', padWorld)!;
  const turtleBefore = entities.get(turtleId)!;
  ok(turtleBefore.kind === 'alien' && turtleBefore.hp === 120, 'chrono_turtle spawned with 120 HP');
  game.selectTool('pickaxe');
  ok(game.tools.use(padPick), 'pickaxe hits turtle');
  const turtleAfter = entities.get(turtleId);
  ok(turtleAfter?.kind === 'alien', 'Lv15 pickaxe does not one-shot 120-HP chrono_turtle');
  const lost = 120 - turtleAfter.hp;
  ok(Math.abs(lost - 64) < 0.2, `Lv15 pickaxe dealt ${lost} to chrono_turtle instead of ~64`);

  // Behavioral check 2: depth-3 chained cryo_bomb applies chain bonus AFTER toAlienCombatPower (kills 120-HP turtle)
  const turtle2Id = entities.spawnAlien(game.makeSpecies('chrono_turtle'), 'native', padWorld)!;
  const chargeId = entities.armCharge('cryo_bomb', padPick)!;
  const charge = entities.get(chargeId)!;
  ok(charge.kind === 'cryo_bomb', 'cryo_bomb armed');
  charge.chainDepth = 3;
  detonate(entities, charge);
  ok(!entities.get(turtle2Id), 'depth-3 chained cryo_bomb retains full biological chain bonus and kills 120-HP turtle');

  // Behavioral check 3: thermovore still prefers coprolite_slag at high hpScale
  const thermoId = entities.spawnAlien(game.makeSpecies('thermovore'), 'deployed', padWorld)!;
  game.step(0.5);
  const thermo = entities.get(thermoId);
  ok(thermo?.kind === 'alien' && thermo.target === slagCell, `thermovore targeted ${thermo?.kind === 'alien' ? thermo.target : -1} instead of slag ${slagCell}`);
});

test('camera pans by the grabbed screen distance and clamps the target in world space', () => {
  const camera = new PerspectiveCamera(45, 16 / 9, 0.1, 500);
  for (const d of [11, 32, 94, 213]) {
    camera.position.set(3, 4, 12).setLength(d);
    camera.lookAt(0,0,0);
    camera.updateMatrixWorld();
    const k = 2*d*Math.tan(Math.PI/8)/1080;
    const target = new Vector3();
    panTarget(target,camera,61,-120*k,48*k);
    camera.position.add(target);
    camera.updateMatrixWorld();
    const p = new Vector3().project(camera);
    ok(Math.abs(p.x*960-120) < 1e-7 && Math.abs(-p.y*540-48) < 1e-7,'screen delta at '+d);
    panTarget(target,camera,61,1000,1000);
    ok(Math.abs(target.length()-61*0.55) < 1e-7,'pan limit');
  }
});

test('active and fluid lists survive replacements, freeze, callback removals and clear', () => {
  const g = new VoxelGrid(13);
  for (let i = 0; i < 50; i++) g.set(i,i%2 ? 'water' : 'basalt',100);
  g.set(0,'water',50);
  g.set(3,'regolith',100);
  g.clear(7);
  g.clear(7);
  let edited = false;
  g.onChange(() => {
    if (edited) return;
    edited = true;
    g.clear(11);
    g.set(80,'water',10);
  });
  freezeGrid(g,1,5,0);
  ok(edited && g.activeCount === 49 && g.fluidCount === 24,'packed counts');
  for (let i = 0; i < g.material.length; i++) {
    ok(g.isEmpty(i) ? g.activePos[i] === -1 : g.active[g.activePos[i]] === i,'active inverse');
    ok(g.isEmpty(i) || g.materialDef(i)?.state === 'solid' ? g.fluidPos[i] === -1 : g.fluid[g.fluidPos[i]] === i,'fluid inverse');
  }
  const picked: number[] = [];
  g.forEachInCorridor({x:0,y:0,z:0},{x:0,y:1,z:0},20,i => { picked.push(i); g.clear(i); });
  ok(picked.length === 49 && g.countNonEmpty() === 0 && !g.fluidCount,'stable corridor snapshot');
});

test('system rolls preserve budgets, companions, cities and paint across regeneration', () => {
  const word = packPaint(0xffffff,7,15);
  ok(paintRgb(word) === 0xffffff && paintScale(word) === 0.475 && paintGlow(word) === 1, 'paint fields overlap');
  ok(SYSTEM_FEATURES.length === 20,'feature count');
  for (const base of CELESTIAL_BODIES.filter(b => b.structure.kind === 'star_system')) {
    for (const seed of [0,4,11,42]) {
      const a = instantiateTemplate(base,seed), b = instantiateTemplate(base,seed);
      const s = a.structure;
      ok(s.kind === 'star_system' && s.resolved && instantiateTemplate(a,seed) === a,'idempotence');
      ok(JSON.stringify(s) === JSON.stringify(b.structure),'layout changed');
      const est = estimateBody(a,seed);
      ok(Math.abs(est.totalHp/(base.hpScale*base.budget!.durability)-1) < 1e-9,'seed HP');
      ok(Math.abs(est.totalVoxelCredits - base.valueScale*base.budget!.price) < 1,'seed credits');
      const {grid, meta} = generateBody(a,seed), other = generateBody(b,seed).grid;
      ok(meta.initialVoxelCount === est.voxelCount && meta.hasCities === (base.tier === 5),'city/voxel count');
      ok(grid.sortedActive().every(i => grid.material[i] === other.material[i] && grid.colorOverride[i] === other.colorOverride[i]),'paint drift');
      if (base.id === 'binary_system') ok(meta.bodies.filter(b => b.role === 'star').length === 2,'companion lost');
    }
  }
});

test('trinary rolls retain three distinct stars, the plasma stream and an inhabited ocean world', () => {
  const base = CELESTIAL_BODY_BY_ID.trinary_system;
  const s = base.structure;
  ok(s.kind === 'star_system' && base.tier === 5 && base.unlockLicenseLevel === 10, 'trinary contract');
  const colors = [0xffc247, 0xb8dcff, 0xf0552a];
  for (let seed = 0; seed < 256; seed++) {
    const { planets, features } = rollSystem(base, seed);
    const stars = [s.star, ...planets.filter(p => p.role === 'star')];
    ok(stars.map(p => p.id).join() === 'primary_star,companion_blue,outer_dwarf', 'lost star ' + seed);
    ok(stars.every((p, i) => p.role === 'star' && p.photosphere?.[1] === colors[i]), 'stellar spectrum ' + seed);
    ok(planets.some(p => p.id === 'trinary_habitat' && p.inhabited && p.cities && p.ocean), 'lost habitat ' + seed);
    ok(features.some(f => f.id === 'mass_transfer'), 'lost stream ' + seed);
  }
  const { grid, meta } = generateBody(base, 34);
  const stars = meta.zones.filter(z => z.kind === 'star');
  ok(stars.length === 3 && meta.citySites.length > 0, 'missing star or cities');
  stars.forEach((z, n) => {
    const zone = meta.zones.indexOf(z) + 1;
    const paint = new Set<number>();
    for (const i of grid.active.subarray(0, grid.activeCount)) {
      if (meta.zoneOf[i] === zone) paint.add(paintRgb(grid.colorOverride[i]));
    }
    ok(paint.has(colors[n]) && paint.size > 10, 'missing granulation on ' + z.id);
  });
  const hp = estimateBody(base, 34).totalHp;
  ok(hp >= 1.5e18 && hp <= 2e18, 'trinary HP budget');
});

test('modifiers cannot mutate a cached system or its nested catalog data', () => {
  const base = CELESTIAL_BODY_BY_ID.star_system;
  const offer = instantiateTemplate(base, 23), hp = offer.hpScale;
  offer.hpScale *= 2;
  const next = instantiateTemplate(base, 23);
  ok(next.hpScale === hp && next.structure === offer.structure, 'cache leaked a contract override');
  ok(next.structure.kind === 'star_system' && Object.isFrozen(next.structure.planets[0]), 'mutable planet');
  ok(next.budget !== base.budget && Object.isFrozen(next.budget), 'shared mutable budget');
});

test('auto-selling a burst of voxels coalesces storage writes', () => {
  let writes = 0;
  const storage = { getItem: () => null, setItem: () => { writes++; }, removeItem: () => {} };
  const game = new Game(new GameState(), undefined, mulberry32(5), false, storage);
  game.startContract('asteroid_c', 42, []);
  game.setAutoSell(true);
  writes = 0;
  const site = game.site!, before = game.state.credits;
  for (const i of site.initialActive.slice(0, 20)) applyDamage(site, i, 1e6, source(site, 'pickaxe'));
  ok(game.state.credits > before && Object.values(game.state.resources).every(v => v === 0), 'auto-sell failed');
  ok(writes === 0, 'synchronous per-voxel write');
  game.step(1.6);
  ok(Number(writes) === 1, 'dirty save not flushed');
});

test('rev 4 systems erode each zone proportionally and rev 6 restores the exact layout', () => {
  // Actual pre-migration saves, including a dense control whose cleared cells must stay in place.
  for (const [original, fraction] of [[dwarfSave, 0.37], [systemSave, 0.8], [denseSave, 0.37]] as const) {
    const id = original.activeSite.templateId;
    const state = SaveSystem.parse(JSON.stringify(original));
    ok(original.cosmicScaleRev === 4 && state?.activeSite, id + ' invalid fixture');
    const system = id !== 'asteroid_c';
    ok(state.activeSite.legacyLayout === (system ? 4 : undefined), id + ' migration marker');
    const game = new Game(state, undefined, mulberry32(5));
    const site = game.site!;
    ok(Math.abs(site.progress() - fraction) < 0.01 && site.elapsedSec === 77, id + ' progress/time');
    if (system) {
      ok(site.meta.zones.length > 1, id + ' missing zones');
      site.meta.zones.forEach((zone, i) => {
        const share = site.zoneClearance(i);
        ok(Math.abs(share - fraction) < 0.03, `${id}/${zone.id} migrated share ${share}`);
      });
    }
    const text = SaveSystem.export(game.saveState()), saved = JSON.parse(text);
    ok(saved.cosmicScaleRev === 6 && !saved.activeSite.legacyLayout, id + ' revision');
    if (!system) ok(saved.activeSite.cleared.bits === original.activeSite.cleared.bits, 'dense mask changed');
    const parsed = SaveSystem.parse(text);
    ok(parsed?.activeSite && !parsed.activeSite.legacyLayout, id + ' re-migration');
    const again = new Game(parsed, undefined, mulberry32(5)).site!;
    ok(again.grid.capacity === site.grid.capacity &&
      again.grid.material.every((m, i) => m === site.grid.material[i] && again.grid.hp[i] === site.grid.hp[i]),
      id + ' rev 5 slot or HP drift');
    ok(again.progress() === site.progress(), id + ' rev 5 progress drift');
  }
});

test('widened sparse masks migrate even with matching counts and new trinary masks restore exactly', () => {
  for (const id of ['red_dwarf', 'star_system', 'trinary_system']) {
    const game = new Game();
    game.setLicenseLevel(10);
    game.startContract(id, 34, []);
    const site = game.site!;
    site.applySavedVoxels(Array.from(site.initialActive.slice(0, Math.floor(site.initialActive.length / 3))), []);
    const snapshot = game.saveState(), mask = snapshot.activeSite!.cleared;
    ok(!Array.isArray(mask) && mask.size === site.grid.size, 'sparse size tag');
    const load = () => new Game(SaveSystem.parse(SaveSystem.export(snapshot))!).site!;
    const restored = load();
    ok(site.grid.material.every((m, i) => restored.grid.material[i] === m), id + ' slot drift');
    if (id === 'trinary_system') continue;
    delete mask.size; // first sparse layouts predate the wider orbits
    const migrated = load();
    migrated.meta.zones.forEach((z, i) => ok(Math.abs(migrated.zoneClearance(i) - 1 / 3) < 0.02, z.id + ' share'));
  }
});

test('rev 6 cleared bitsets and index arrays round trip and malformed payloads fail safely', () => {
  const game = new Game();
  game.setLicenseLevel(20);
  game.startContract('baby_universe',42,[]);
  const site = game.site!, removed = Array.from(site.initialActive).filter((_,k) => k%3 !== 1);
  site.applySavedVoxels(removed,[]);
  const snapshot = game.saveState(), packed = snapshot.activeSite!.cleared;
  ok(!Array.isArray(packed) && packed.n === site.initialActive.length && packed.bits.length < 12500,'packed length');
  for (const cleared of [packed,removed]) {
    snapshot.activeSite!.cleared = cleared;
    if (Array.isArray(cleared)) delete snapshot.activeSite!.hpRatios;
    const restored = new Game(SaveSystem.parse(SaveSystem.export(snapshot))!);
    ok(restored.site!.grid.material.every((m,i) => m === site.grid.material[i]),'grid mismatch');
  }
  for (const cleared of [{n:-1,bits:''},{n:1.5,bits:'AA=='},{n:2,bits:'////'},{n:1,bits:'AA!!'},{n:1,bits:'Ag=='}]) {
    snapshot.activeSite!.cleared = cleared;
    ok(!SaveSystem.parse(SaveSystem.export(snapshot)),'malformed bitset accepted');
  }
  snapshot.activeSite!.cleared = {n:8,bits:'Dw=='};
  const fallback = new Game(SaveSystem.parse(SaveSystem.export(snapshot))!);
  ok(Math.abs(fallback.site!.progress()-0.5) < 0.001,'layout fallback');
});

test('rev 0–3 migration preserves progress, wallet, bay and elapsed time without an instant completion', () => {
  const game = new Game();
  game.setLicenseLevel(10);
  game.startContract('ocean_world',42,['rush_order']);
  const s = game.site!;
  game.entities!.recallAll();
  const where = s.grid.worldOf(s.initialActive[0]);
  ok(game.entities!.spawnAlien(game.makeSpecies('intelligent'), 'deployed', where),'deploy');
  s.elapsedSec = 100;
  s.bonusTargetSec = 11;
  s.tally.abducted = 3;
  const snapshot = game.saveState();
  snapshot.activeSite!.entities.push({kind:'robot',supportIndex:999,pos:where,stunnedUntil:0},
    {kind:'cryo_tower',supportIndex:999,pos:where},{kind:'bomb',supportIndex:999,pos:where,detonateAt:101,chainDepth:0});
  snapshot.activeSite!.added = [[0,'coprolite_slag',30]];
  snapshot.activeSite!.damaged = [[0,1]];
  const raw = JSON.parse(SaveSystem.export(snapshot));
  ok(raw.cosmicScaleRev === 6 && snapshot.bayUsed > 0,'new revision and bay');
  for (const rev of [undefined,0,1,2,3]) for (const fraction of [0,0.37,0.999]) {
    raw.cosmicScaleRev = rev;
    raw.activeSite.cleared = Array.from({length:Math.floor(2826*fraction)},(_,i) => i);
    raw.upgradeLevels.cosmic_output_spec = 1;
    const parsed = SaveSystem.parse(JSON.stringify(raw))!;
    ok(parsed.activeSite?.legacyLayout && !('cosmic_output_spec' in parsed.upgradeLevels),'legacy marker');
    const loaded = new Game(parsed,undefined,mulberry32(5),true);
    let notices = 0;
    loaded.bus.on('toast', e => { if (e.textKo.includes('재측량')) notices++; });
    loaded.start();
    const site = loaded.site!;
    ok(Math.abs(site.progress()-Math.min(0.95,fraction)) < 0.01 && !site.isComplete(),'erosion progress');
    ok(loaded.state.credits === snapshot.credits && loaded.state.licenseXp === snapshot.licenseXp && loaded.state.stats.voxelsDestroyed === snapshot.stats.voxelsDestroyed,'wallet or stats');
    ok(loaded.state.bayUsed === snapshot.bayUsed && !loaded.entities!.aliens().length,'alien duplication');
    ok(loaded.entities!.count('robot') === 1 && loaded.entities!.count('cryo_tower') === 1 && !loaded.entities!.count('bomb'),'deployments');
    ok(site.elapsedSec === 100 && site.bonusTargetSec === 11 && site.tempK === s.tempK && site.tally.abducted === 3 && site.modifiers[0] === 'rush_order','contract data');
    ok(notices === 1 && site.addedVoxels === 0 && !loaded.saveState().activeSite?.legacyLayout,'migration persisted');
  }
  for (const rev of [-1,1.2,7,8,"5",null]) {
    raw.cosmicScaleRev = rev;
    ok(SaveSystem.parse(JSON.stringify(raw)) === null,'invalid revision accepted');
  }
});

test('rev 6 saves preserve tiny positive HP and T10 chip damage', () => {
  // Tiny positive HP (< 0.01) preserved without inflating to 0.01 on reload
  const tinyStore = new Map<string, string>();
  const tStore = {
    getItem: (k: string) => tinyStore.get(k) ?? null,
    setItem: (k: string, v: string) => { tinyStore.set(k, v); },
    removeItem: (k: string) => { tinyStore.delete(k); },
  };
  const gTiny = new Game(new GameState(), undefined, mulberry32(5), false, tStore);
  gTiny.startContract('asteroid_c', 42, []);
  const sTiny = gTiny.site!, gridTiny = sTiny.grid;
  let tinyIdx = -1;
  for (let i = 0; i < gridTiny.material.length; i++) {
    if (!gridTiny.isEmpty(i)) { tinyIdx = i; break; }
  }
  gridTiny.hp[tinyIdx] = 0.0002;
  gTiny.save();
  const reloadedTiny = new Game(SaveSystem.load(tStore), undefined, mulberry32(5), false, tStore);
  ok(Math.abs(reloadedTiny.site!.grid.hp[tinyIdx] - 0.0002) < 1e-9, `tiny positive HP inflated to ${reloadedTiny.site!.grid.hp[tinyIdx]}`);

  // T10 small-damage save round-trip precision (including low Lv.23 pickaxe on baby_universe)
  const storage = new Map<string, string>();
  const store = {
    getItem: (k: string) => storage.get(k) ?? null,
    setItem: (k: string, v: string) => { storage.set(k, v); },
    removeItem: (k: string) => { storage.delete(k); },
  };
  const g10 = new Game(new GameState(), undefined, mulberry32(5), false, store);
  g10.setLicenseLevel(19);
  g10.setUpgradeLevel('excavator_power', 23);
  g10.startContract('baby_universe', 42, []);
  const s10 = g10.site!, grid10 = s10.grid;
  let idx10 = -1;
  for (let i = 0; i < grid10.material.length; i++) {
    if (grid10.materialDef(i)?.state === 'solid') {
      idx10 = i;
      break;
    }
  }
  ok(idx10 >= 0, 'found solid voxel on baby_universe');
  const before10 = grid10.hp[idx10];
  applyDamage(s10, idx10, requireToolStat('stellar_excavator', 'power', g10.state.upgradeLevels), source(s10, 'stellar_excavator'));
  const after10 = grid10.hp[idx10];
  ok(after10 < before10, 'T10 voxel damaged by Lv23 excavator');
  g10.save();
  const reloaded10 = new Game(SaveSystem.load(store), undefined, mulberry32(5), false, store);
  ok(reloaded10.site!.grid.hp[idx10] < before10, 'T10 Lv23 small damage preserved across save/load');
  const restored = reloaded10.site!.grid.hp[idx10];
  ok(restored >= after10 && restored - after10 <= before10 / 255 + 1, 'T10 HP ceil quantization bound');
});

console.log('ALL COSMIC SCALE TESTS PASSED');
