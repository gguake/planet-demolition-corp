/**
 * verify-cosmic-scale.ts — 업그레이드 주도형 우주 규모 리밸런스 무결성 및 행동 회귀 검증
 *
 * 실행: node scripts/verify-cosmic-scale.ts
 */

import {
  CELESTIAL_BODIES,
  CELESTIAL_BODY_BY_ID,
  COSMIC_OUTPUT_SPEC_ID,
  COSMIC_SPEC_STEPS,
  COSMIC_TIERS,
  UNDER_SPEC_PIERCE_MULT,
  estimateBody,
  formatCosmicMult,
  formatHp,
  formatScientific,
  getBodyHpScale,
  getCosmicSpecLevelForLicense,
  getEffectiveDamageMult,
  getLicenseCosmicScale,
  getLicenseLevelDef,
  getMaterial,
  getOwnedCosmicScale,
  getSiteCosmicScale,
  getTierCosmicScale,
  getToolEffectivePower,
  getToolSynergiesFor,
  getUpgradeCost,
  getUpgradeRequiredLicense,
  getVoxelMaxHp,
  isUnderSpecForTier,
  requireToolStat,
} from '../src/data/index.ts';
import { Game } from '../src/core/Game.ts';
import { GameState } from '../src/core/GameState.ts';
import { SaveSystem } from '../src/core/SaveSystem.ts';
import { mulberry32 } from '../src/core/rng.ts';
import { applyDamage } from '../src/world/damage.ts';
import { source } from '../src/tools/actions/mining.ts';

function ok(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

function test(name: string, fn: () => void): void {
  fn();
  console.log('PASS ' + name);
}

test('tier cosmicScale matches realistic astrophysics mass ratios', () => {
  let prev = 0;
  for (const t of COSMIC_TIERS) {
    ok(Number.isFinite(t.cosmicScale) && t.cosmicScale >= prev && t.cosmicScale >= 1, `T${t.tier} invalid cosmicScale`);
    prev = t.cosmicScale;
  }
  const hp = (id: string) => estimateBody(CELESTIAL_BODY_BY_ID[id]).totalHp;
  const earthToAsteroid = hp('ocean_world') / hp('asteroid_c');
  const jupiterToEarth = hp('gas_giant') / hp('ocean_world');
  const sunToJupiter = hp('yellow_star') / hp('gas_giant');
  const galaxyToSun = hp('spiral_galaxy') / hp('yellow_star');
  const multiverseToAsteroid = hp('baby_universe') / hp('asteroid_c');

  // Reality: Earth/Asteroid_C ~ 8.18e13, Jupiter/Earth ~ 318, Sun/Jupiter ~ 1047, MilkyWay/Sun ~ 7.5e11
  ok(earthToAsteroid > 1e13 && earthToAsteroid < 5e14, `Earth/Asteroid ratio out of range: ${earthToAsteroid}`);
  ok(jupiterToEarth > 150 && jupiterToEarth < 600, `Jupiter/Earth ratio out of range: ${jupiterToEarth}`);
  ok(sunToJupiter > 500 && sunToJupiter < 2500, `Sun/Jupiter ratio out of range: ${sunToJupiter}`);
  ok(galaxyToSun > 1e11 && galaxyToSun < 5e12, `Galaxy/Sun ratio out of range: ${galaxyToSun}`);
  ok(multiverseToAsteroid > 1e40 && Number.isFinite(hp('baby_universe')), `Multiverse/Asteroid ratio out of range: ${multiverseToAsteroid}`);
});

test('all 41 celestial bodies have finite Float64 totalHp and clean Korean formatting', () => {
  for (const b of CELESTIAL_BODIES) {
    const e = estimateBody(b);
    ok(Number.isFinite(e.totalHp) && e.totalHp > 0 && e.totalHp < 1e50, `${b.id} totalHp invalid`);
    ok(Number.isFinite(e.maxVoxelHp) && e.maxVoxelHp > 0, `${b.id} maxVoxelHp invalid`);
    const s = formatHp(e.totalHp);
    ok(!s.includes('e+') && !s.includes('NaN') && !s.includes('Infinity'), `${b.id} bad formatHp: ${s}`);
  }
});

test('formatHp, formatCosmicMult, formatScientific cover 만..극 cleanly with zero raw e+ strings', () => {
  const cases: Array<[number, string]> = [
    [0.01, '0.1'],
    [1537, '1,537'],
    [99081, '99,081'],
    [1.26e17, '12.6경'],
    [4.52e19, '4,520경'],
    [5.88e22, '588해'],
    [3e24, '3자'],
    [4.68e34, '468구'],
    [1.95e37, '19.5간'],
    [2.15e41, '21.5정'],
    [1.27e45, '12.7재'],
    [1e48, '1극'],
  ];
  for (const [n, expected] of cases) {
    const got = formatHp(n);
    ok(got === expected, `formatHp(${n}) = "${got}", expected "${expected}"`);
    ok(!got.includes('e+'), `formatHp(${n}) leaked raw e+: ${got}`);
  }
  const beyondGeuk = formatHp(1e54);
  ok(beyondGeuk.includes('×10⁵⁴') && !beyondGeuk.includes('e+'), `formatHp(1e54) = ${beyondGeuk}`);
  ok(formatCosmicMult(1) === '×1', 'mult 1');
  ok(formatCosmicMult(1e11) === '×1,000억', `mult 1e11: ${formatCosmicMult(1e11)}`);
  ok(formatCosmicMult(1e24) === '×1자', `mult 1e24: ${formatCosmicMult(1e24)}`);
  ok(formatCosmicMult(1e31) === '×1,000양', `mult 1e31: ${formatCosmicMult(1e31)}`);
  ok(formatScientific(4.68e34) === '4.68 ×10³⁴', `sci: ${formatScientific(4.68e34)}`);
});

test('cosmic_output_spec upgrade is manually purchased, enforces per-level license gates, and jumps mid-contract damage immediately', () => {
  const game = new Game(new GameState(), undefined, mulberry32(11));
  game.state.credits = 1e12;

  // License 2 cannot buy Lv1 (requires L3)
  game.setLicenseLevel(2);
  ok(getUpgradeRequiredLicense(COSMIC_OUTPUT_SPEC_ID, 0) === 3, 'Lv1 requires L3');
  ok(!game.buyUpgrade(COSMIC_OUTPUT_SPEC_ID), 'cannot buy Lv1 at L2');
  ok(getOwnedCosmicScale(game.state.upgradeLevels) === 1, 'scale stays 1 before purchase');

  // License 3 enters T2 desert_planet WITHOUT buying spec -> under-spec wall + 0.1x pierce + one-time toast!
  game.setLicenseLevel(3);
  game.startContract('desert_planet', 42, []);
  const site = game.site!;
  ok(site.isUnderSpec, 'site is under-spec before purchase');
  const mat = getMaterial('basalt');
  const idx = site.grid.voxelAtWorld(0, 0, 0);
  const maxHp = getVoxelMaxHp(mat, true, site.hpScale);
  site.grid.set(idx, 'basalt', maxHp);

  let toasts = 0;
  game.bus.on('toast', (e) => { if (e.textKo.includes('출력 규격 미달')) toasts++; });

  const underHit = applyDamage(site, idx, requireToolStat('drill', 'power', {}), source(site, 'drill'));
  const expectedUnder =
    requireToolStat('drill', 'power', {}) * getLicenseLevelDef(3).globalDamageMult * 1 +
    requireToolStat('drill', 'armorPiercePct', {}) * UNDER_SPEC_PIERCE_MULT * maxHp;
  ok(Math.abs(underHit.dealt - expectedUnder) / expectedUnder < 1e-6, `under-spec pierce penalty mismatch: ${underHit.dealt} vs ${expectedUnder}`);
  ok(toasts === 1, 'under-spec warning toast fires on first hit');

  // Second hit does NOT spam toast
  applyDamage(site, idx, requireToolStat('drill', 'power', {}), source(site, 'drill'));
  ok(toasts === 1, 'under-spec warning toast fires only once per site');

  // Now buy Lv1 (행성급 출력 규격, 300 Cr) MID-CONTRACT!
  ok(getUpgradeCost(COSMIC_OUTPUT_SPEC_ID, 0)?.credits === 300, 'Lv1 costs 300 Cr');
  ok(game.buyUpgrade(COSMIC_OUTPUT_SPEC_ID), 'buy Lv1 at L3');
  ok(!game.buyUpgrade(COSMIC_OUTPUT_SPEC_ID), 'cannot buy Lv2 (requires L5) at L3');
  ok(!site.isUnderSpec && site.siteCosmicScale === 1e11, 'mid-contract site immediately upgrades to 1e11');
  ok(getToolEffectivePower('pickaxe', game.state.upgradeLevels) === 1e11, 'tool effective power reflects purchase');

  // Very next hit lands at full planetary scale + full armor pierce!
  site.grid.set(idx, 'basalt', maxHp);
  const fullHit = applyDamage(site, idx, requireToolStat('drill', 'power', {}), source(site, 'drill'));
  const expectedFull =
    requireToolStat('drill', 'power', {}) * getEffectiveDamageMult(3, game.state.upgradeLevels, 2) +
    requireToolStat('drill', 'armorPiercePct', {}) * maxHp;
  ok(Math.abs(fullHit.dealt - expectedFull) / expectedFull < 1e-6, 'next hit after purchase lands at full scale');
  ok(fullHit.dealt > underHit.dealt * 9, 'buying spec dramatically increases damage');
});

test('lower-tier sites cap output to site tier scale (과잉 철거 방지 조례), preserving exact hits-to-kill', () => {
  const game = new Game(new GameState(), undefined, mulberry32(11));
  game.state.credits = 1e12;
  game.setLicenseLevel(19);
  for (let i = 0; i < COSMIC_SPEC_STEPS.length; i++) ok(game.buyUpgrade(COSMIC_OUTPUT_SPEC_ID), `buy spec ${i + 1}`);
  ok(getOwnedCosmicScale(game.state.upgradeLevels) === 1e31, 'owns max T10 spec');

  game.startContract('asteroid_c', 42, []);
  const s1 = game.site!;
  ok(s1.isOutputCapped && s1.siteCosmicScale === 1, 'T1 asteroid caps output to 1');
  ok(getSiteCosmicScale(game.state.upgradeLevels, 1) === 1, 'getSiteCosmicScale(T1) === 1');
  ok(getSiteCosmicScale(game.state.upgradeLevels, 3) === 1e12, 'getSiteCosmicScale(T3) === 1e12');

  const idx = s1.grid.voxelAtWorld(0, 0, 0);
  s1.grid.set(idx, 'iron_nickel', 1000);
  const hit = applyDamage(s1, idx, 1, source(s1, 'pickaxe'));
  const expected = getLicenseLevelDef(19).globalDamageMult;
  ok(Math.abs(hit.dealt - expected) < 1e-6, `lower-tier hit should equal ordinary globalDamageMult (${expected}), got ${hit.dealt}`);
});

test('board guarantees at least one clearable offer when player is under-spec with 0 credits', () => {
  for (const step of COSMIC_SPEC_STEPS) {
    const game = new Game(new GameState(), undefined, mulberry32(step.level * 97));
    game.setLicenseLevel(step.unlockLicenseLevel);
    game.state.credits = 0;
    // Own only the previous spec level (under-spec for the newly unlocked tier)
    if (step.level > 1) game.setUpgradeLevel(COSMIC_OUTPUT_SPEC_ID, step.level - 1);
    game.refreshBoard();
    const owned = getOwnedCosmicScale(game.state.upgradeLevels);
    const hasClearable = game.state.board.some((o) => getTierCosmicScale(CELESTIAL_BODY_BY_ID[o.templateId].tier) <= owned);
    ok(hasClearable, `L${step.unlockLicenseLevel} under-spec board must guarantee a clearable offer`);
  }
});

test('robot synergy display formats purchased cosmic power cleanly without raw e+', () => {
  const levels = { pickaxe_power: 15, [COSMIC_OUTPUT_SPEC_ID]: 4 };
  const syns = getToolSynergiesFor('slave_robot', levels);
  ok(syns.length > 0 && !syns[0].shortTextKo.includes('e+') && !syns[0].detailTextKo.includes('e+'), `synergy leaked e+: ${syns[0]?.detailTextKo}`);
  ok(syns[0].shortTextKo.includes('자') || syns[0].shortTextKo.includes('양'), `shortTextKo missing cosmic unit: ${syns[0].shortTextKo}`);
  ok(syns[0].detailTextKo.includes('자') || syns[0].detailTextKo.includes('양'), `detailTextKo missing cosmic unit: ${syns[0].detailTextKo}`);
});

test('behavioral alien combat (reality_shredder) and thermovore slag targeting at T10', () => {
  const game = new Game(new GameState(), undefined, mulberry32(9));
  game.state.credits = 1e12;
  game.setLicenseLevel(19);
  for (let i = 0; i < COSMIC_SPEC_STEPS.length; i++) game.buyUpgrade(COSMIC_OUTPUT_SPEC_ID);
  game.startContract('baby_universe', 42, []);
  const site = game.site!, g = site.grid, entities = game.entities!;
  entities.recallAll();
  for (let i = 0; i < g.material.length; i++) g.clear(i);

  // Place a native predator & verify pickaxe hit deals fixed raw power (1), NOT 1e31
  const pad = g.voxelAtWorld(0, 0, 0);
  g.set(pad, 'primordial_singularity', getVoxelMaxHp(getMaterial('primordial_singularity'), true, site.hpScale));
  const predId = entities.spawnAlien(game.makeSpecies('predator'), 'native', g.worldOf(pad))!;
  const pred = entities.get(predId)!;
  ok(pred.kind === 'alien' && pred.maxHp < 500, 'alien maxHp remains fixed');
  entities.hit(pred, requireToolStat('pickaxe', 'power', {}));
  ok(pred.hp === pred.maxHp - 1, `alien hit took wrong damage: ${pred.maxHp - pred.hp}`);

  // Behavioral thermovore test: place slag next to primordial_singularity at T10 -> thermovore must target slag!
  const slagCell = g.voxelAtWorld(1, 0, 0);
  const hardCell = g.voxelAtWorld(-1, 0, 0);
  g.set(slagCell, 'coprolite_slag', getVoxelMaxHp(getMaterial('coprolite_slag'), true, site.hpScale));
  g.set(hardCell, 'primordial_singularity', getVoxelMaxHp(getMaterial('primordial_singularity'), true, site.hpScale));
  const thermoId = entities.spawnAlien(game.makeSpecies('thermovore'), 'deployed', g.worldOf(pad))!;
  game.step(0.5);
  const thermo = entities.get(thermoId);
  ok(thermo?.kind === 'alien' && thermo.target === slagCell, `thermovore at T10 targeted ${thermo?.kind === 'alien' ? thermo.target : -1} instead of slag ${slagCell}`);
});

test('save migration covers rev 0, rev 1, rev 2, legacy added voxels, and tiny-damage T10 precision', () => {
  // 1. Rev 0 legacy save (no cosmicScaleRev): scales damaged AND added HP, grandfathers cosmic_output_spec to license
  const g2 = new Game(new GameState(), undefined, mulberry32(5));
  g2.setLicenseLevel(4);
  g2.startContract('ocean_world', 42, []);
  const s2 = g2.site!, grid2 = s2.grid;
  let solidIdx = -1, emptyIdx = -1;
  for (let i = 0; i < grid2.material.length; i++) {
    if (solidIdx < 0 && grid2.materialDef(i)?.state === 'solid') solidIdx = i;
    if (emptyIdx < 0 && grid2.isEmpty(i)) emptyIdx = i;
  }
  ok(solidIdx >= 0 && emptyIdx >= 0, 'found solid and empty voxels on ocean_world');
  const fullHp = getVoxelMaxHp(grid2.materialDef(solidIdx)!, true, s2.hpScale);
  const slagFullHp = getVoxelMaxHp(getMaterial('coprolite_slag'), true, s2.hpScale);
  const rev0 = JSON.parse(SaveSystem.export(Object.assign(new GameState(), g2.state, {
    activeSite: {
      templateId: 'ocean_world',
      seed: 42,
      modifiers: [],
      bonusTargetSec: 0,
      elapsedSec: 10,
      tempK: s2.tempK,
      belowCmb: false,
      horizonNoticeShown: false,
      tally: s2.tally,
      selectedTool: 'pickaxe',
      abductionMode: 'abduct',
      selectedBayKey: null,
      cleared: [],
      damaged: [[solidIdx, (fullHp / getTierCosmicScale(2)) * 0.5]],
      added: [[emptyIdx, 'coprolite_slag', (slagFullHp / getTierCosmicScale(2)) * 0.4]],
      entities: [],
    },
  })));
  delete rev0.cosmicScaleRev;
  delete rev0.upgradeLevels[COSMIC_OUTPUT_SPEC_ID];
  const parsed0 = SaveSystem.parse(JSON.stringify(rev0))!;
  ok(parsed0.upgradeLevels[COSMIC_OUTPUT_SPEC_ID] === getCosmicSpecLevelForLicense(4), 'rev 0 grandfathers spec Lv1 for L4');
  ok(Math.abs(parsed0.activeSite!.damaged[0][1] / fullHp - 0.5) < 1e-6, 'rev 0 scales damaged HP');
  ok(Math.abs(parsed0.activeSite!.added![0][2] / slagFullHp - 0.4) < 1e-6, 'rev 0 scales added HP');

  // 2. Rev 1 save: does NOT double-scale HP, DOES grandfather cosmic_output_spec
  const rev1 = JSON.parse(SaveSystem.export(parsed0));
  rev1.cosmicScaleRev = 1;
  delete rev1.upgradeLevels[COSMIC_OUTPUT_SPEC_ID];
  const parsed1 = SaveSystem.parse(JSON.stringify(rev1))!;
  ok(parsed1.upgradeLevels[COSMIC_OUTPUT_SPEC_ID] === getCosmicSpecLevelForLicense(4), 'rev 1 grandfathers spec');
  ok(Math.abs(parsed1.activeSite!.damaged[0][1] / fullHp - 0.5) < 1e-6, 'rev 1 does not double-scale damaged HP');

  // 3. Rev 2 save: unpurchased spec stays 0 (never auto-granted) and re-exporting is idempotent
  const rev2 = JSON.parse(SaveSystem.export(parsed1));
  delete rev2.upgradeLevels[COSMIC_OUTPUT_SPEC_ID];
  const parsed2 = SaveSystem.parse(JSON.stringify(rev2))!;
  ok((parsed2.upgradeLevels[COSMIC_OUTPUT_SPEC_ID] ?? 0) === 0, 'rev 2 respects unpurchased spec = 0');
  const parsed2Again = SaveSystem.parse(SaveSystem.export(parsed2))!;
  ok(Math.abs(parsed2Again.activeSite!.damaged[0][1] / fullHp - 0.5) < 1e-6, 'rev 2 export/parse is idempotent');

  // 4. Tiny single-hit damage at T10 (~1e-10 relative HP change!) is preserved across save/load (Astra P1 #2)
  const storage = new Map<string, string>();
  const store = {
    getItem: (k: string) => storage.get(k) ?? null,
    setItem: (k: string, v: string) => { storage.set(k, v); },
    removeItem: (k: string) => { storage.delete(k); },
  };
  const g10 = new Game(new GameState(), undefined, mulberry32(5), false, store);
  g10.state.credits = 1e12;
  g10.setLicenseLevel(19);
  for (let i = 0; i < COSMIC_SPEC_STEPS.length; i++) g10.buyUpgrade(COSMIC_OUTPUT_SPEC_ID);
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
  const hit10 = applyDamage(s10, idx10, requireToolStat('pickaxe', 'power', {}), source(s10, 'pickaxe'));
  ok(!hit10.destroyed && grid10.hp[idx10] < before10, 'single L19 Lv0 pickaxe hit chips T10 voxel');
  const afterHit10 = grid10.hp[idx10];
  g10.save();
  const reloaded10 = new Game(SaveSystem.load(store), undefined, mulberry32(5), false, store);
  ok(reloaded10.site!.grid.hp[idx10] < before10, 'tiny T10 pickaxe damage was NOT discarded on save/load');
  ok(Math.abs(reloaded10.site!.grid.hp[idx10] - afterHit10) / before10 < 1e-12, 'T10 damaged HP round-trips accurately');
});

console.log('ALL COSMIC SCALE TESTS PASSED');
