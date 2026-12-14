import { getAlienTrait, getVoxelMaxHp, requireToolStat, speciesStackKey } from '../data/index.ts';
import type { AlienBehavior, AlienSpecies, AlienTraitDef } from '../data/index.ts';
import { baySlots } from '../core/GameState.ts';
import { source, swing } from '../tools/actions/mining.ts';
import { distance, land, minable, walk } from '../world/Surface.ts';
import { applyDamage } from '../world/damage.ts';
import { FLAG_EXPOSED } from '../world/VoxelGrid.ts';
import type { EntityBase, EntitySystem } from './EntitySystem.ts';

export interface Alien extends EntityBase {
  kind: 'alien';
  species: AlienSpecies;
  origin: 'native' | 'deployed';
  traits: AlienTraitDef[];
  hp: number;
  maxHp: number;
  stunnedUntil: number;
  hurtAt: number;
  meals: number;
  baseSize: number;
  speed: number;
  prey: number;
  eatSince: number;
  frenzyUntil: number;
  swellUntil: number;
  fleeUntil: number;
  fleeFrom: { x: number; y: number; z: number };
  fleeTarget: number;
  bites: number;
  chainDepth: number;
  target: number;
  home: { x: number; y: number; z: number };
  next: Partial<Record<AlienBehavior['kind'] | 'frenzy' | 'nibble' | 'wander' | 'flee' | 'poop', number>>;
}
export function traitsOf(s: AlienSpecies) {
  return [getAlienTrait(s.primary), ...(s.secondary ? [getAlienTrait(s.secondary)] : [])];
}
export function behavior<K extends AlienBehavior['kind']>(e: Alien, kind: K) {
  return e.traits.find((t) => t.behavior.kind === kind)?.behavior as Extract<AlienBehavior, { kind: K }> | undefined;
}
export function ignite(sys: EntitySystem, e: Alien, depth: number) {
  const b = behavior(e, 'exploder');
  if (!b) return false;
  if (!e.swellUntil) {
    e.swellUntil = sys.site.elapsedSec + b.swellSec;
    e.chainDepth = depth;
    sys.say(e, getAlienTrait('boomer').speech.special);
  }
  return true;
}
function hunt(sys: EntitySystem, e: Alien, b: Extract<AlienBehavior, { kind: 'hunter' }>, dt: number, eff: number) {
  const { site } = sys,
    t = site.elapsedSec;
  const prey = sys
    .aliensInSphere(e.pos, b.senseRadius)
    .filter((a) => !behavior(a, 'hunter') && !a.swellUntil)
    .sort((a, c) => distance(e.pos, a.pos) - distance(e.pos, c.pos))[0];
  if (prey && distance(e.pos, prey.pos) <= 1.6) {
    if (e.prey !== prey.id) {
      e.prey = prey.id;
      e.eatSince = t;
    }
    if (t - e.eatSince >= b.eatDurationSec / eff) {
      if (!ignite(sys, prey, 0)) sys.remove(prey, 'killed');
      e.prey = -1;
      e.meals++;
      e.scale = e.baseSize * (1 + Math.min(e.meals, b.maxMeals) * b.growthPerMeal);
      e.frenzyUntil = t + b.frenzyDurationSec;
      if (e.origin === 'deployed' && e.meals % b.mealsPerCrystal === 0) sys.bounty(b.crystalValue);
      sys.say(e, getAlienTrait('predator').speech.special);
    }
  } else {
    e.prey = -1;
    if (prey)
      walk(site, e, prey.supportIndex, e.speed * (1 + Math.min(e.meals, b.maxMeals) * b.speedPerMeal), dt, sys.rng);
  }
  if (t < e.frenzyUntil && t >= (e.next.frenzy ?? 0)) {
    const power = requireToolStat('pickaxe', 'power', sys.levels) * b.frenzyPowerMult * eff * (e.scale / e.baseSize);
    const src = { ...source(site, 'pickaxe'), toolId: null, yieldMult: e.origin === 'deployed' ? 1 : 0 };
    site.grid.forEachInSphere(e.pos.x, e.pos.y, e.pos.z, b.frenzyRadius, (i) => applyDamage(site, i, power, src));
    e.next.frenzy = t + b.frenzyIntervalSec;
    e.lastSwing = t;
  }
  return !!prey;
}
export function blink(sys: EntitySystem, e: Alien) {
  const b = behavior(e, 'quantum');
  if (!b) return;
  const g = sys.site.grid, choices: number[] = [];
  g.forEachInSphere(e.pos.x, e.pos.y, e.pos.z, b.blinkRadius, (i, d) => {
    if (d > 1 && i !== e.supportIndex && (g.flags[i] & FLAG_EXPOSED)) choices.push(i);
  });
  if (choices.length) land(sys.site, e, choices[Math.floor(sys.rng() * choices.length)]);
  e.next.quantum = sys.site.elapsedSec + b.blinkIntervalSec;
}
export function updateAlien(sys: EntitySystem, e: Alien, dt: number) {
  const { site } = sys,
    t = site.elapsedSec,
    g = site.grid;
  if (e.swellUntil) {
    if (t >= e.swellUntil) {
      const b = behavior(e, 'exploder')!;
      const power = requireToolStat('bomb', 'power', sys.levels) * b.bombPowerMult;
      sys.remove(e, 'killed');
      sys.shockwave(e.pos, b.blastRadius, power, e.chainDepth, 'boomer');
      const src = { ...source(site, 'bomb'), toolId: null };
      g.forEachInSphere(e.pos.x, e.pos.y, e.pos.z, b.blastRadius, (i) => applyDamage(site, i, power, src));
    }
    return;
  }
  if (e.stunnedUntil > t) return;
  const deployed = e.origin === 'deployed';
  const speed = deployed ? sys.chronoSpeed(e.pos) : 1;
  const eff = deployed ? requireToolStat('abduction_beam', 'efficiencyMult', sys.levels) * site.buffs.policyStats.alienEffMult : 1;
  const chrono = behavior(e, 'chrono');
  if (chrono && deployed) site.bonusTargetSec += chrono.timerExtensionPerSec * dt;
  const quantum = behavior(e, 'quantum');
  if (quantum && !deployed) {
    e.next.quantum ??= t - dt + quantum.blinkIntervalSec;
    if (t + 1e-8 >= e.next.quantum) blink(sys, e);
  }
  dt *= speed;
  if (t < e.fleeUntil) {
    if (e.fleeTarget < 0 || e.supportIndex === e.fleeTarget || g.isEmpty(e.fleeTarget) || t >= (e.next.flee ?? 0)) {
      let best = -1,
        bestDist = -1;
      g.forEachInSphere(e.pos.x, e.pos.y, e.pos.z, 6.5, (i) => {
        if (!(g.flags[i] & FLAG_EXPOSED) || i === e.supportIndex || i === e.lastSupport) return;
        const d = distance(g.worldOf(i), e.fleeFrom) + sys.rng() * 0.45;
        if (d > bestDist) {
          bestDist = d;
          best = i;
        }
      });
      if (best >= 0) e.fleeTarget = best;
      e.next.flee = t + 0.7;
    }
    walk(site, e, e.fleeTarget, e.speed * 1.65, dt, sys.rng);
    sys.say(e, ['으아악! 도망쳐!', '오지 마세요! 공고 못 봤어요!', '살려 줘!', '비켜! 난 그냥 토착민이라고!']);
    return;
  }
  const hunter = behavior(e, 'hunter');
  const hunting = hunter && hunt(sys, e, hunter, dt, eff);
  let working = false;
  for (const trait of e.traits) {
    const b = trait.behavior;
    if (b.kind === 'leech') {
      const interval = deployed ? b.attackIntervalSec / speed : b.drainIntervalSec;
      e.next.leech ??= t - dt + interval;
      if (t + 1e-8 >= e.next.leech) {
        e.next.leech = t + interval;
        if (deployed && minable(site, e.supportIndex)) {
          const result = applyDamage(site, e.supportIndex, requireToolStat('pickaxe', 'power', sys.levels) * b.powerMult * eff,
            { ...source(site, 'pickaxe'), toolId: null, armorPiercePct: b.armorPiercePct });
          if (result.destroyed && sys.rng() < b.bonusExoticChance) {
            sys.state.resources.exotic++;
            site.bus.emit('resources:changed', { category: 'exotic', amount: sys.state.resources.exotic });
          }
        } else if (!deployed) {
          const drain = Math.min(sys.state.credits, interval * (b.drainCreditsPerSec + site.template.siteCostMult * b.drainPctOfCostMult));
          sys.state.credits -= drain;
          site.bus.emit('credits:changed', { credits: sys.state.credits, delta: -drain, reason: 'leech' });
          sys.say(e, trait.speech.special);
        }
      }
    }
    if (b.kind === 'quantum' && deployed) {
      const interval = b.mitosisIntervalSec;
      e.next.quantum ??= t - dt + interval;
      if (t + 1e-8 >= e.next.quantum) {
        e.next.quantum = t + interval;
        if (sys.freeBerths >= baySlots(e.species) &&
          sys.aliens().filter(a => a.origin === 'deployed' && behavior(a, 'quantum')).length < b.planetCap)
          sys.spawnAlien(e.species, 'deployed', e.pos);
      }
    }
    if (b.kind === 'divider' && t >= (e.next.divider ?? Infinity)) {
      const key = speciesStackKey(e.species.primary, e.species.secondary);
      if (
        sys.aliens().filter((a) => speciesStackKey(a.species.primary, a.species.secondary) === key).length < b.planetCap
      ) {
        const origin = e.origin === 'deployed' && sys.freeBerths >= baySlots(e.species) ? 'deployed' : 'native';
        const id = sys.spawnAlien(e.species, origin, e.pos);
        const child = id === null ? undefined : sys.get(id);
        if (child?.kind === 'alien') child.next.divider = t + b.newbornDelaySec;
      }
      e.next.divider = t + b.mitosisIntervalSec / eff;
    }
    if (hunting) continue;
    if ((b.kind === 'miner' || b.kind === 'quantum' || (b.kind === 'divider' && e.traits.length === 1)) && deployed) {
      const target = minable(site, e.supportIndex)
        ? e.supportIndex
        : g.nearestExposed(e.pos, (i) => minable(site, i), g.size);
      const timer = b.kind === 'miner' ? 'miner' : 'nibble';
      if (walk(site, e, target, e.speed, dt, sys.rng) && t >= (e.next[timer] ?? 0)) {
        swing(site, target, (b.kind === 'divider' ? b.nibblePowerMult : b.powerMult) * eff, null);
        e.next[timer] = t + (b.kind === 'divider' ? b.nibbleIntervalSec : b.kind === 'miner' ? b.swingIntervalSec : 1) / speed;
        e.lastSwing = t;
        working = true;
      }
    }
    if (b.kind === 'rock_eater') {
      if (t >= (e.next.rock_eater ?? 0) || !minable(site, e.target)) {
        let best = 0;
        e.target = -1;
        g.forEachInSphere(e.pos.x, e.pos.y, e.pos.z, b.seekRadius, (i) => {
          const mat = g.materialDef(i);
          if (
            !mat ||
            mat.id === 'coprolite_slag' ||
            !['silicate', 'metal', 'carbon'].includes(mat.category) ||
            !(g.flags[i] & FLAG_EXPOSED) ||
            !minable(site, i)
          )
            return;
          const hp = getVoxelMaxHp(mat, true, site.hpScale);
          if (hp > best || (hp === best && distance(e.pos, g.worldOf(i)) < distance(e.pos, g.worldOf(e.target)))) {
            e.target = i;
            best = hp;
          }
        });
        e.next.rock_eater = t + b.biteIntervalSec / speed;
      }
      if (walk(site, e, e.target, e.speed, dt, sys.rng) && t >= (e.next.nibble ?? 0)) {
        const targetIndex = e.target;
        const res = applyDamage(site, targetIndex, requireToolStat('pickaxe', 'power', sys.levels) * b.powerMult * eff, {
          ...source(site, 'pickaxe'),
          toolId: null,
          yieldMult: e.origin === 'deployed' ? b.yieldMult : 0,
          armorPiercePct: b.armorPiercePct * eff,
        });
        if (e.origin === 'native') {
          e.bites += 1;
          const dueByTime = e.bites > 0 && t >= (e.next.poop ?? (b.poopIntervalSec / site.modEffects.slagRateMult));
          if (e.bites >= Math.ceil(b.poopEveryBites / site.modEffects.slagRateMult) || dueByTime) {
            const anchor = e.supportIndex >= 0 ? g.worldOf(e.supportIndex) : e.pos;
            const above = g.voxelAtWorld(
              Math.round(anchor.x + e.up.x),
              Math.round(anchor.y + e.up.y),
              Math.round(anchor.z + e.up.z),
            );
            let dropCell = res.destroyed && g.isEmpty(targetIndex) ? targetIndex : -1;
            if (dropCell < 0 && e.supportIndex >= 0) {
              g.forEachNeighbor(e.supportIndex, (n) => {
                if (dropCell < 0 && n !== above && g.isEmpty(n)) dropCell = n;
              });
            }
            if (dropCell < 0 && above >= 0 && g.isEmpty(above)) dropCell = above;
            if (dropCell >= 0 && site.placeDynamicVoxel(dropCell, 'coprolite_slag')) {
              if (dropCell === above) land(site, e, dropCell);
              e.bites = 0;
              e.next.poop = t + (b.poopIntervalSec / site.modEffects.slagRateMult);
              sys.say(e, ['꾸르륵... 뚝.', '무가치 광재 압축 완료.', '소화 끝! 고철값 0원짜리.']);
            }
          }
        }
        e.next.nibble = t + b.biteIntervalSec / speed;
        e.lastSwing = t;
        working = true;
      }
    }
    if (b.kind === 'melter' && e.origin === 'deployed') {
      if (t >= (e.next.melter ?? 0) || !minable(site, e.target)) {
        let bestScore = -1;
        e.target = -1;
        g.forEachInSphere(e.pos.x, e.pos.y, e.pos.z, 6, (i) => {
          const mat = g.materialDef(i);
          if (!mat || !(g.flags[i] & FLAG_EXPOSED) || !minable(site, i)) return;
          const hp = getVoxelMaxHp(mat, true, site.hpScale);
          const score = (mat.id === 'coprolite_slag' ? 1e6 : 0) + hp;
          if (score > bestScore) {
            bestScore = score;
            e.target = i;
          }
        });
      }
      if (walk(site, e, e.target, e.speed, dt, sys.rng) && t >= (e.next.melter ?? 0)) {
        const mat = g.materialDef(e.target);
        const mult = mat?.id === 'coprolite_slag' ? b.slagBonusMult : 1;
        applyDamage(site, e.target, requireToolStat('pickaxe', 'power', sys.levels) * b.powerMult * eff * mult, {
          ...source(site, 'pickaxe'),
          toolId: null,
          armorPiercePct: b.armorPiercePct * eff,
        });
        e.next.melter = t + b.meltIntervalSec / speed;
        e.lastSwing = t;
        working = true;
      }
    }
    if (b.kind === 'thumper' && t >= (e.next.thumper ?? 0)) {
      if (e.origin === 'native') {
        for (const unit of sys.all()) {
          if (unit.kind === 'robot' && distance(e.pos, unit.pos) <= b.thumpRadius)
            unit.stunnedUntil = Math.max(unit.stunnedUntil, t + b.stunSec);
        }
        sys.say(e, trait.speech.special);
      } else {
        const power = requireToolStat('pickaxe', 'power', sys.levels) * b.powerMult * eff;
        const src = { ...source(site, 'pickaxe'), toolId: null };
        g.forEachInSphere(e.pos.x, e.pos.y, e.pos.z, b.thumpRadius, (i) => {
          if (minable(site, i)) applyDamage(site, i, power, src);
        });
        e.lastSwing = t;
        working = true;
      }
      e.next.thumper = t + b.thumpIntervalSec / speed;
    }
  }
  const activelyMining =
    (!!behavior(e, 'miner') && e.origin === 'deployed') ||
    !!behavior(e, 'rock_eater') ||
    (!!behavior(e, 'melter') && e.origin === 'deployed');
  if (!hunting && !activelyMining) {
    if ((e.stepTarget < 0 && t >= (e.next.wander ?? 0)) || g.isEmpty(e.target)) {
      const miner = behavior(e, 'miner');
      const candidates: number[] = [];
      g.forEachInSphere(e.pos.x, e.pos.y, e.pos.z, 3.2, (i) => {
        if (
          g.flags[i] & FLAG_EXPOSED &&
          i !== e.supportIndex &&
          i !== e.lastSupport &&
          (!miner || !site.meta.hasCities || distance(e.home, g.worldOf(i)) <= miner.homeWanderRadius)
        )
          candidates.push(i);
      });
      if (!candidates.length) {
        g.forEachInSphere(e.pos.x, e.pos.y, e.pos.z, 2, (i) => {
          if (g.flags[i] & FLAG_EXPOSED) candidates.push(i);
        });
      }
      e.target = candidates[Math.floor(sys.rng() * candidates.length)] ?? -1;
      e.next.wander = t + 2 + sys.rng() * 3;
    }
    walk(site, e, e.target, e.speed, dt, sys.rng);
  }
  const speech = e.traits[0].speech;
  sys.say(e, working || e.origin === 'deployed' ? speech.working : speech.idle);
}
