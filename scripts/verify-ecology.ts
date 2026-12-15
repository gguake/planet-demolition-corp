import { Game } from '../src/core/Game.ts';
import { SaveSystem } from '../src/core/SaveSystem.ts';
import { bayKey, baySlots } from '../src/core/GameState.ts';
import { COSMIC_ENTITIES, COSMIC_ENTITY_IDS } from '../src/data/cosmicEntities.ts';
import type { CosmicEntityId } from '../src/data/cosmicEntities.ts';
import { ALIEN_TRAIT_IDS, EVOLVED, EVOLVED_PAIRS, getTierPriceIndex, getUpgradeCost, requireToolStat } from '../src/data/index.ts';
import { bioSoft, evolutionPrice } from '../src/data/bio.ts';
import { canHarm } from '../src/entities/harm.ts';
import { evolvedYield } from '../src/entities/Evolved.ts';
import type { Vec3 } from '../src/core/rng.ts';
import { distance } from '../src/world/Surface.ts';

function check(x: unknown, why = 'ecology invariant'): asserts x {
  if (!x) throw Error(why);
}
function eq(a: unknown,b: unknown) {
  if (a !== b) throw Error(String(a)+' != '+String(b));
}
function approx(a: number,b: number) {
  check(Math.abs(a-b) < 1e-6*Math.max(1,b),a+' != '+b);
}
function restore(game: Game) {
  const s = SaveSystem.parse(SaveSystem.export(game.saveState()));
  check(s);
  return new Game(s);
}
function setup(species: CosmicEntityId = 'stellar_grazer') {
  const game = new Game();
  game.setLicenseLevel(20);
  const state = game.state;
  state.cosmicTools = ['stellar_excavator','quasar_rig','cosmic_menagerie'];
  game.setUpgradeLevel('containment_bay',12);
  check(game.startContract('spiral_galaxy',42,[]));
  const ctx = game.getToolContext()!, { site,entities } = ctx, eco = entities.ecology!, grid = site.grid;
  eq(eco.actors.filter(a => a.kind === 'cosmic').length,1);
  check(eco.fauna.length <= 3);
  entities.recallAll();
  const center = grid.worldOf(species === 'vacuum_gardener' ? grid.active.subarray(0,grid.activeCount)
    .find(i => grid.materialDef(i)?.id === 'nebula_gas')! : grid.active[0]);
  const wild = eco.spawn(species,center);
  const pick = (point: Vec3,entityId?: number) => {
    const index = grid.voxelAtWorld(point.x,point.y,point.z);
    return { index,...grid.coords(index), normal:{x:0,y:1,z:0}, point,hitPoint:point,
      adjacentIndex:-1,adjacentCoords:grid.coords(index), entityId };
  };
  const tick = (dt = .1) => { site.elapsedSec += dt; entities.update(ctx,dt); };
  return { game,state,site,entities,eco,grid,center,wild,pick,tick };
}

export function verifyEcology(test: (name:string,fn:()=>void)=>void) {
  for (const id of COSMIC_ENTITY_IDS) test('wild counterplay and field assignment · '+id,() => {
    const { game,state,eco,wild,center,grid,site,entities,pick,tick } = setup(id);
    const d = COSMIC_ENTITIES[id];
    eq(wild.stamina,3);
    eq(wild.stability,100);
    const device = entities.spawnDevice('quasar_rig',pick(center));
    check(device);
    const rig = entities.oldestDevice('quasar_rig')!;
    eco.last = center;
    const far = eco.point(center);
    eco.warn(wild);
    approx(wild.warningUntil,d.warning);
    switch (id) {
      case 'stellar_grazer': eco.impact(wild,1,'stellar_excavator'); break;
      case 'accretion_moth': case 'silent_sniper': eco.focus(); break;
      case 'echo_mimic': eco.cast('stellar_excavator',far,1,1,0,false); break;
      case 'vacuum_gardener': case 'web_nerve': eco.destroyed(grid.voxelAtWorld(center.x,center.y,center.z),'regolith',0); break;
      case 'causality_clerk': eco.stun(wild,1); break;
      case 'boltzmann_auditor':
        eco.cancel(wild);
        state.cosmicTools = ['stellar_excavator','cosmic_menagerie'];
        eco.warn(wild);
        eq(wild.warningUntil,0);
        state.cosmicTools.push('quasar_rig');
        break;
      case 'universe_shepherd':
        eco.evolve('predator',null,center,'deployed');
        eco.disrupt(wild);
        eq(eco.fauna.filter(a => a.guard).length,0);
        eco.remove(eco.workers[0]);
        break;
      case 'void_angler': eco.cancel(wild); break;
    }
    eq(wild.warningUntil,0);
    eco.last = center;
    eco.warn(wild);
    if (id === 'echo_mimic' || id === 'causality_clerk') {
      const cells: number[] = [];
      grid.forEachInSphere(center.x,center.y,center.z,10,i => { if (!grid.isEmpty(i)) cells.push(i); });
      check(cells.length > 20);
      cells.slice(0,20).forEach(i => eco.bite(i));
    }
    const before = grid.activeCount;
    wild.stability = 50;
    const revision = grid.topologyRevision;
    eco.disrupt(wild);
    switch (id) {
      case 'stellar_grazer': check(grid.activeCount < before && wild.stability > 50 && state.stats.voxelsDestroyed === 0); break;
      case 'accretion_moth': eq(eco.slowdown,1.5); eco.focus(); eq(eco.slowdown,1); break;
      case 'echo_mimic': check(eco.restored >= 12 && eco.restored <= 20); break;
      case 'silent_sniper': eq(eco.deviceSpeed(rig),0); eq(eco.halted!.until,3); break;
      case 'web_nerve': {
        const i = grid.active[0], hp = grid.hp[i] *= .5;
        wild.target = far;
        tick();
        check(grid.hp[i] > hp);
        break;
      }
      case 'void_angler': check(wild.activeUntil > 0); tick(8.1); eq(wild.activeUntil,0); break;
      case 'vacuum_gardener': check(grid.topologyRevision > revision); break;
      case 'causality_clerk': eq(eco.restored,8); break;
      case 'boltzmann_auditor':
        approx(eco.power('stellar_excavator',center),.7);
        eco.cast('quasar_rig',far,2,1,0,false);
        eq(wild.audited,null);
        break;
      case 'universe_shepherd': eq(eco.fauna.length,4); eco.disrupt(wild); eq(eco.fauna.length,4); break;
    }
    eco.focus();
    wild.stability = 100;
    for (let n=0;n<13;n++) eco.impact(wild,eco.hp*100,'stellar_excavator');
    eq(wild.phase,'exhausted');
    entities.remove(rig,'recalled');
    const old = state.credits;
    check(game.selectTool('cosmic_menagerie'));
    const p = pick(wild.pos,wild.id);
    check(game.tools.pointerDown(p));
    for (let n=0; n<100 && eco.wild; n++) { game.tools.update(game.getToolContext()!,.1,p); tick(); }
    game.tools.pointerUp();
    check(!eco.wild);
    eq(state.credits-old,600*d.weight*getTierPriceIndex(6));
    eq(state.cosmicVouchers,1);
    check(state.seenCosmicEntities.includes(id));
    const key = 'cos:'+id;
    eq(state.bayUsed,baySlots(state.bay[key]));
    game.setAbductionMode('deploy');
    game.selectBayStack(key);
    const at = id === 'vacuum_gardener' ? center : grid.worldOf(grid.active[0]);
    check(game.tools.pointerDown(pick(at)));
    const ally = eco.allies[0];
    check(ally && !canHarm(ally,{by:'player',toolId:'nova_lance'}));
    eq(state.bayUsed,0);
    eq(eco.reserved,baySlots({primary:'intelligent',secondary:null,form:'cosmic',entityId:id}));
    const loaded = restore(game);
    eq(loaded.entities!.ecology!.allies[0].species,id);
    eq(loaded.state.bayUsed,0);
    eq(loaded.state.cosmicVouchers,1);
    loaded.abandonContract();
    eq(loaded.state.bay[key].count,1);
    ally.next = site.elapsedSec;
    const start = grid.activeCount;
    const oldRev = grid.topologyRevision;
    switch (id) {
      case 'stellar_grazer': tick(); check(grid.activeCount < start || distance(ally.pos,at)>0); break;
      case 'accretion_moth': approx(eco.deviceSpeed(rig),4/3); break;
      case 'echo_mimic':
        eco.cast('stellar_excavator',at,3,eco.hp,0,false);
        eq(eco.repeats.length,1); tick(1.3); eq(eco.repeats.length,0); break;
      case 'silent_sniper': tick(); check(grid.activeCount < start); break;
      case 'web_nerve': eco.cast('stellar_excavator',at,3,eco.hp*100,0,false); check(grid.activeCount < start); break;
      case 'void_angler': approx(eco.power('stellar_excavator',at),1.25); break;
      case 'vacuum_gardener': tick(); check(grid.topologyRevision > oldRev); break;
      case 'causality_clerk': {
        eco.history = [];
        eco.destroyed(grid.active[0],'regolith',1234);
        const credits = state.credits;
        tick(); eq(state.credits-credits,1234); break;
      }
      case 'boltzmann_auditor': eco.cast('stellar_excavator',at,3,1,0,false); approx(eco.power('stellar_excavator',at),1+.08*Object.keys(eco.used).length); break;
      case 'universe_shepherd': eq(eco.cap,6); approx(eco.efficiency,1.2); break;
    }
  });

  test('consent thresholds are spent once, drones and inherited upgrades use exact rates',() => {
    const { eco,game,wild,site,center,pick,entities } = setup();
    game.setUpgradeLevel('beam_genome',200);
    game.setUpgradeLevel('beam_reeducation',3);
    game.setUpgradeLevel('beam_radius',2);
    game.setUpgradeLevel('beam_cooldown',2);
    game.setUpgradeLevel('menagerie_drone',2);
    eq(eco.stat('tetherRange'),16);
    approx(eco.stat('tetherPower'),1.08);
    approx(eco.efficiency,requireToolStat('cosmic_menagerie','efficiencyMult',game.state.upgradeLevels));
    eco.aim = center;
    eco.update(.1);
    const base = 100/8*1.08*bioSoft(eco.efficiency,1.5)*.35;
    approx(wild.consent,.1*base*.7);
    check(game.selectTool('cosmic_menagerie'));
    check(game.tools.pointerDown(pick(center,wild.id)));
    eco.update(.1);
    approx(wild.consent,.1*base*(.7+1.8));
    game.tools.pointerUp();
    eco.aim = null;
    const previous = wild.consent;
    eco.update(.1); approx(wild.consent,previous-.4);
    for (const t of [25,50,75]) {
      wild.consent = t;
      eco.tether(wild.pos); eco.update(.001);
      eq(wild.stamina,3-t/25);
      check(distance(wild.from,wild.to) >= 20);
      approx(wild.consent,(t+.001*base*1.8)*.6);
      site.elapsedSec += .95;
      eco.update(.01);
      wild.consent = t; eco.tether(wild.pos); eco.update(.001);
      eq(wild.stamina,3-t/25);
    }
    eq(wild.thresholds,7);
    const copy = restore(game).entities!.ecology!.wild!;
    eq(copy.thresholds,7);
    eq(copy.consent,wild.consent);
    eq(copy.stamina,0);
    site.destroyedVoxels = site.initialVoxelCount;
    site.elapsedSec += 12;
    eco.update(.1);
    eq(wild.stamina,0);
    wild.stability = 1;
    eco.impact(wild,1,'stellar_excavator');
    eq(wild.phase,'exhausted');
    site.elapsedSec += 12;
    eco.update(.1);
    eq(wild.stability,40);
    check(entities.ecology === eco);
  });

  test('restoration cap and zero-yield provenance survive resume and repeat demolition',() => {
    const { game,grid,eco,site } = setup('causality_clerk');
    const limit = Math.floor(site.initialVoxelCount*.05);
    for (const i of grid.active.slice(0,limit+10)) eco.bite(i);
    eq(eco.restoreBlocks(limit+10),limit);
    eq(eco.restoreBlocks(10),0);
    const loaded = restore(game), copy = loaded.entities!.ecology!, s = loaded.state;
    eq(copy.restored,limit); eq(copy.site.zeroYield.size,limit);
    const credits = s.credits, stats = s.stats.voxelsDestroyed, resources = JSON.stringify(s.resources);
    for (const i of copy.site.zeroYield) copy.bite(i);
    eq(s.stats.voxelsDestroyed,stats); eq(s.credits,credits); eq(JSON.stringify(s.resources),resources);
    eq(copy.restoreBlocks(10),0);
  });

  for (const trait of ALIEN_TRAIT_IDS) test('evolution, field work and return · '+trait,() => {
    const { game,state,eco,site,grid,center,entities,tick } = setup();
    state.credits = 1e15;
    state.resources.carbon = 800; state.resources.exotic = 60;
    state.addToBay(game.makeSpecies(trait));
    const key = Object.keys(state.bay)[0];
    check(!entities.deploy(key,center));
    const before = state.credits;
    check(game.evolveAlien(key));
    eq(before-state.credits,evolutionPrice(10,false).credits);
    eq(state.resources.carbon,0); eq(state.resources.exotic,0);
    const evolved = Object.values(state.bay)[0];
    eq(evolved.nameKo,EVOLVED[trait].nameKo);
    check(entities.deploy(bayKey(evolved),center));
    const a = eco.workers[0], g = site.grid;
    const count = g.activeCount;
    const pos = a.pos;
    a.timers[trait] = 0;
    game.setUpgradeLevel('beam_genome',200);
    if (trait === 'predator') eco.evolve('intelligent',null,center,'native');
    if (trait === 'intelligent') g.hp[g.nearestExposed(center,() => true,g.size*2,true)] = 100;
    if (trait === 'thermovore') g.set(g.active[0],'stellar_plasma',100);
    if (trait === 'void_leech') g.set(g.active[0],'dark_matter',100);
    tick();
    switch (trait) {
      case 'intelligent': case 'boomer': case 'thermovore': case 'lithovore': case 'void_leech':
        check(g.activeCount<count,trait+' broke no cells'); break;
      case 'sonic_burrower': check(eco.wild!.stunnedUntil>eco.now); break;
      case 'breeder': eq(eco.workers.length,2); check(eco.workers[1].bred); break;
      case 'entropy_eater': approx(entities.coolingSources()[0].coolingKps,60*eco.efficiency); break;
      case 'predator': eq(a.meals,1); break;
      case 'metallic_gleaner': approx(evolvedYield(eco,pos,false).credits,1.15); break;
      case 'chrono_turtle': approx(site.bonusTargetSec,.005); break;
      case 'frost_mite': check(entities.auraEmitters().length>0); break;
      case 'quantum_slime': eq(a.colonies.length,2); break;
      case 'bureaucrat_crab': check(entities.clerkBonuses().xp>=.04); break;
    }
    check(state.seenEvolvedTraits.includes(trait));
    check(grid.activeCount>0);
    const loaded = restore(game);
    loaded.abandonContract();
    eq(loaded.state.bay['evo:'+key].count,1);
  });
  for (const pair of EVOLVED_PAIRS) test('dual trait · '+pair.nameKo,() => {
    const { game,eco,center,grid,state,tick } = setup();
    const stack = game.makeSpecies(pair.a,pair.b);
    state.addToBay(stack);
    state.credits = 1e14;
    state.resources.carbon = 1440; state.resources.exotic = 108;
    const old = state.credits;
    check(game.evolveAlien(bayKey(stack)));
    eq(old-state.credits,evolutionPrice(10,true).credits);
    check(game.entities!.deploy('evo:'+bayKey(stack),center));
    const a = eco.workers[0];
    eq(a.primary,pair.a);
    eq(a.secondary,pair.b);
    switch (pair.a) {
      case 'lithovore': {
        a.meals = 20;
        const g = grid, target = g.active.slice(0,g.activeCount).find(i => {
          const d = distance(g.worldOf(i),center);
          return d > 6 && d < 9;
        })!;
        const before = g.hp[target];
        a.timers.boomer = 0; tick(); check(g.hp[target]<before); break;
      }
      case 'predator':
        eco.evolve('intelligent',null,center,'native'); a.timers.predator=0; tick(); eq(eco.workers.length,2); break;
      case 'entropy_eater': {
        const i = grid.active[0]; grid.set(i,'dark_matter',100);
        eco.sys.refreshAuras(); eco.site.thermal.freezePass(); eq(grid.phaseOf(i),'solid'); break;
      }
      case 'chrono_turtle': tick(18); eq(a.colonies.length,2); break;
      case 'quantum_slime': {
        let best = 0;
        for (let i=0;i<500;i++) best=Math.max(best,evolvedYield(eco,center,false).credits);
        approx(best,2*1.09); break;
      }
      case 'void_leech': {
        const i = grid.active[0];
        grid.set(i,'dark_matter',1e20);
        const before = grid.hp[i];
        a.timers.sonic_burrower = 0; tick();
        check(before-grid.hp[i] > eco.hp*.072*.25); break;
      }
    }
  });
  test('era refusal, duplicate efficiency, roster, discount and spin-off retention',() => {
    const { game,eco,wild,center,state } = setup();
    state.credits = 1e14;
    state.resources.exotic = state.resources.plasma = 1e5;
    for (let n=0;n<3;n++) {
      const a = n ? eco.spawn(wild.species,center) : wild;
      a.consent = 100;
      check(eco.capture(a));
    }
    eq(state.cosmicVouchers,1);
    const cost = game.upgradePrice('excavator_power')!;
    approx(cost.credits,Math.ceil(getUpgradeCost('excavator_power',0)!.credits*.9));
    check(game.buyUpgrade('excavator_power')); eq(state.cosmicVouchers,0);
    const k = 'cos:'+wild.species;
    check(eco.sys.deploy(k,center) && eco.sys.deploy(k,center) && !eco.sys.deploy(k,center));
    eq(eco.strength(eco.allies[1]),.5);
    game.setUpgradeLevel('menagerie_roster',4); eq(eco.cap,8);
    for (let i=0;i<6;i++) eco.evolve('intelligent',null,center,'deployed');
    approx(eco.power('stellar_excavator',center),1.2);
    eco.sys.recallAll();
    const planet = new Game();
    planet.setLicenseLevel(10);
    check(planet.startContract('asteroid_c',42,[]));
    for (const stack of Object.values(state.bay)) {
      planet.state.bay = {};
      check(planet.state.addToBay(stack));
      check(!planet.entities!.deploy(bayKey(stack),center));
    }
    check(game.spinOff());
    eq(game.tools.selected,'pickaxe'); eq(state.cosmicTools.length,0); eq(state.cosmicProject,null);
    eq(state.bayUsed,0);
    check(state.seenCosmicEntities.includes(wild.species) && state.seenEvolvedTraits.includes('intelligent'));
  });
}

if ((import.meta as ImportMeta & {main?:boolean}).main) {
  let failures = 0;
  verifyEcology((name,fn) => {
    try { fn(); console.log('PASS',name); }
    catch (error) { failures++; console.error(name, String(error), (error as Error).stack?.split('\n').slice(1,3)); }
  });
  if (failures) throw Error(failures+' ecology checks failed');
}
