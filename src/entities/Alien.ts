import { getAlienTrait, getVoxelMaxHp, requireToolStat, speciesStackKey } from '../data/index.ts';
import type { AlienBehavior, AlienSpecies, AlienTraitDef } from '../data/index.ts';
import { baySlots } from '../core/GameState.ts';
import { source, swing } from '../tools/actions/mining.ts';
import {
  continueStep,
  distance,
  findBestReachableTarget,
  findReachableTarget,
  isAdjacent26,
  isExposed,
  land,
  minable,
  stepTo,
} from '../world/Surface.ts';
import type { SettleState } from '../world/Surface.ts';
import type { Site } from '../world/Site.ts';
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
  path: number[];
  pathRev: number;
  noTargetRev: number;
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
function pathValid(site: Site, e: Alien) {
  const g = site.grid;
  if (e.supportIndex < 0 || e.path.length === 0 || !isAdjacent26(g, e.supportIndex, e.path[0])) return false;
  if (e.pathRev !== g.revision && !e.path.every((idx) => isExposed(site, idx))) return false;
  e.pathRev = g.revision;
  return true;
}
function stepAlong(
  site: Site,
  e: Alien,
  moveSpeed: number,
  dt: number,
  stepState: 'idle' | 'arrived',
  allowBoost: boolean,
) {
  if (e.target < 0) {
    if (stepState === 'idle') e.movement = 0;
    return false;
  }
  if (e.supportIndex === e.target) {
    e.movement = 0;
    return true;
  }
  if (stepState === 'arrived') return false;
  if (e.path.length > 0) {
    const next = e.path.shift()!;
    return stepTo(site, e, next, moveSpeed, dt, false) && e.supportIndex === e.target;
  }
  if (allowBoost) {
    return stepTo(site, e, e.target, moveSpeed, dt, true) && e.supportIndex === e.target;
  }
  e.movement = 0;
  return false;
}
function perchIfStranded(site: Site, e: Alien, moveSpeed: number, dt: number) {
  if (e.supportIndex >= 0 || e.stepTarget >= 0) return;
  const perch = site.grid.nearestExposed(e.pos, () => true, site.grid.size * 2);
  if (perch >= 0) stepTo(site, e, perch, moveSpeed, dt, true);
}
function preyCandidates(sys: EntitySystem, e: Alien, b: Extract<AlienBehavior, { kind: 'hunter' }>) {
  return sys
    .aliensInSphere(e.pos, b.senseRadius)
    .filter((a) => !behavior(a, 'hunter') && !a.swellUntil)
    .sort((a, c) => distance(e.pos, a.pos) - distance(e.pos, c.pos));
}
function hunt(
  sys: EntitySystem,
  e: Alien,
  b: Extract<AlienBehavior, { kind: 'hunter' }>,
  candidates: Alien[],
  moveSpeed: number,
  dt: number,
  eff: number,
  canMove: boolean,
  stepState: 'stepping' | 'arrived' | 'idle',
) {
  const { site } = sys,
    g = site.grid,
    t = site.elapsedSec;
  const prey = candidates[0];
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
    if (prey && canMove && stepState !== 'stepping') {
      const destOf = (a: Alien) =>
        a.supportIndex >= 0 && !g.isEmpty(a.supportIndex)
          ? a.supportIndex
          : g.nearestExposed(a.pos, () => true, g.size * 2);
      if (stepState === 'idle') {
        const preyDests = new Set<number>();
        for (const a of candidates) {
          const d = destOf(a);
          if (d >= 0) preyDests.add(d);
        }
        if (e.supportIndex >= 0) {
          if (!(e.target >= 0 && preyDests.has(e.target) && (e.supportIndex === e.target || pathValid(site, e)))) {
            e.path.length = 0;
            const reachable = findReachableTarget(site, e.supportIndex, (i) => preyDests.has(i));
            if (reachable) {
              e.target = reachable.target;
              e.path = reachable.steps;
              e.pathRev = g.revision;
            } else {
              e.target = destOf(prey);
            }
          }
        } else {
          e.path.length = 0;
          e.target = destOf(prey);
        }
      }
      stepAlong(site, e, moveSpeed, dt, stepState, true);
    }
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
  const g = sys.site.grid,
    choices: number[] = [];
  g.forEachInSphere(e.pos.x, e.pos.y, e.pos.z, b.blinkRadius, (i, d) => {
    if (d > 1 && i !== e.supportIndex && (g.flags[i] & FLAG_EXPOSED)) choices.push(i);
  });
  if (choices.length) {
    land(sys.site, e, choices[Math.floor(sys.rng() * choices.length)]);
    e.path.length = 0;
  }
  e.next.quantum = sys.site.elapsedSec + b.blinkIntervalSec;
}
export function updateAlien(
  sys: EntitySystem,
  e: Alien,
  dt: number,
  settled: SettleState = e.supportIndex >= 0 ? 'grounded' : 'stranded',
) {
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
  const canMove = settled !== 'falling';
  if (!canMove) {
    e.path.length = 0;
    e.movement = 0;
  }
  if (t < e.fleeUntil) {
    if (canMove) {
      const fleeSpeed = e.speed * 1.65;
      const stepState = continueStep(site, e, fleeSpeed, dt);
      if (stepState === 'idle') {
        const pickRemoteFlee = () => {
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
          return best >= 0 ? best : g.nearestExposed(e.pos, () => true, g.size * 2);
        };
        if (e.supportIndex < 0) {
          e.path.length = 0;
          e.fleeTarget = e.target = pickRemoteFlee();
          e.next.flee = t + 0.7;
        } else if (
          e.fleeTarget < 0 ||
          e.supportIndex === e.fleeTarget ||
          !isExposed(site, e.fleeTarget) ||
          t >= (e.next.flee ?? 0) ||
          !pathValid(site, e)
        ) {
          e.path.length = 0;
          const reachable = findBestReachableTarget(
            site,
            e.supportIndex,
            (i) => (i !== e.supportIndex && i !== e.lastSupport ? distance(g.worldOf(i), e.fleeFrom) + sys.rng() * 0.45 : -Infinity),
            6.5,
          );
          if (reachable) {
            e.fleeTarget = e.target = reachable.target;
            e.path = reachable.steps;
            e.pathRev = g.revision;
          } else {
            e.fleeTarget = e.target = pickRemoteFlee();
          }
          e.next.flee = t + 0.7;
        }
      }
      if (stepState !== 'stepping') stepAlong(site, e, fleeSpeed, dt, stepState, true);
    }
    sys.say(e, ['으아악! 도망쳐!', '오지 마세요! 공고 못 봤어요!', '살려 줘!', '비켜! 난 그냥 토착민이라고!']);
    return;
  }

  const hunter = behavior(e, 'hunter');
  const candidates = hunter ? preyCandidates(sys, e, hunter) : [];
  const huntSpeed = hunter ? e.speed * (1 + Math.min(e.meals, hunter.maxMeals) * hunter.speedPerMeal) : e.speed;
  const activelyMining =
    (!!behavior(e, 'miner') && deployed) ||
    (!!behavior(e, 'quantum') && deployed) ||
    (!!behavior(e, 'divider') && e.traits.length === 1 && deployed) ||
    !!behavior(e, 'rock_eater') ||
    (!!behavior(e, 'melter') && deployed);

  let stepState: 'stepping' | 'arrived' | 'idle' = 'idle';
  if (canMove) {
    if (
      activelyMining &&
      !candidates.length &&
      e.stepTarget >= 0 &&
      e.supportIndex < 0 &&
      e.stepTarget === e.target &&
      !minable(site, e.target)
    ) {
      e.stepTarget = -1;
      e.stepProgress = 0;
      e.movement = 0;
      e.target = -1;
      e.path.length = 0;
    }
    stepState = continueStep(site, e, candidates.length ? huntSpeed : e.speed, dt);
  }

  const hunting = !!hunter && hunt(sys, e, hunter, candidates, huntSpeed, dt, eff, canMove, stepState);
  const stepping = !canMove || stepState === 'stepping';
  let moved = stepping || hunting;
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
      let ready = false;
      let strikeIdx = -1;
      if (!moved) {
        moved = true;
        if (e.supportIndex >= 0 && minable(site, e.supportIndex)) {
          e.target = e.supportIndex;
          e.path.length = 0;
          e.noTargetRev = -1;
          e.movement = 0;
          ready = true;
        } else if (stepState === 'idle') {
          const targetValid = e.target >= 0 && minable(site, e.target) && isExposed(site, e.target);
          if (e.supportIndex >= 0) {
            if (!targetValid || !pathValid(site, e)) {
              e.path.length = 0;
              e.target = -1;
              if (e.noTargetRev !== g.revision) {
                const reachable = findReachableTarget(site, e.supportIndex, (i) => minable(site, i));
                if (reachable) {
                  e.target = reachable.target;
                  e.path = reachable.steps;
                  e.pathRev = g.revision;
                  e.noTargetRev = -1;
                } else {
                  const remote = g.nearestExposed(e.pos, (i) => minable(site, i), g.size * 2);
                  if (remote >= 0) {
                    e.target = remote;
                    e.noTargetRev = -1;
                  } else {
                    e.noTargetRev = g.revision;
                  }
                }
              }
            }
          } else if (!targetValid) {
            e.path.length = 0;
            e.target = -1;
            if (e.noTargetRev !== g.revision) {
              const remote = g.nearestExposed(e.pos, (i) => minable(site, i), g.size * 2);
              if (remote >= 0) {
                e.target = remote;
                e.noTargetRev = -1;
              } else {
                e.noTargetRev = g.revision;
                perchIfStranded(site, e, e.speed, dt);
              }
            }
          }
          ready = stepAlong(site, e, e.speed, dt, stepState, true);
        }
        strikeIdx = e.target;
      } else if (!stepping && e.stepTarget < 0 && e.supportIndex >= 0 && minable(site, e.supportIndex)) {
        ready = true;
        strikeIdx = e.supportIndex;
      }
      const timer = b.kind === 'miner' ? 'miner' : 'nibble';
      if (ready && strikeIdx >= 0 && t >= (e.next[timer] ?? 0)) {
        swing(site, strikeIdx, (b.kind === 'divider' ? b.nibblePowerMult : b.powerMult) * eff, null);
        e.next[timer] = t + (b.kind === 'divider' ? b.nibbleIntervalSec : b.kind === 'miner' ? b.swingIntervalSec : 1) / speed;
        e.lastSwing = t;
        working = true;
      }
    }
    if (b.kind === 'rock_eater') {
      const isRockFood = (i: number) => {
        const mat = g.materialDef(i);
        return (
          !!mat &&
          mat.id !== 'coprolite_slag' &&
          ['silicate', 'metal', 'carbon'].includes(mat.category) &&
          (i === e.supportIndex || isExposed(site, i)) &&
          minable(site, i)
        );
      };
      let ready = false;
      let targetIndex = -1;
      if (!moved) {
        moved = true;
        if (stepState === 'idle') {
          const targetOk = e.target >= 0 && isRockFood(e.target);
          const needReplan =
            t >= (e.next.rock_eater ?? 0) ||
            !targetOk ||
            (e.supportIndex >= 0 && e.supportIndex !== e.target && !pathValid(site, e));
          if (needReplan) {
            e.path.length = 0;
            e.target = -1;
            if (e.noTargetRev !== g.revision) {
              const reachable =
                e.supportIndex >= 0
                  ? (findBestReachableTarget(
                      site,
                      e.supportIndex,
                      (i) => (isRockFood(i) ? getVoxelMaxHp(g.materialDef(i)!, true, site.hpScale) : -Infinity),
                      b.seekRadius,
                    ) ?? findReachableTarget(site, e.supportIndex, isRockFood))
                  : null;
              if (reachable) {
                e.target = reachable.target;
                e.path = reachable.steps;
                e.pathRev = g.revision;
                e.noTargetRev = -1;
              } else {
                const remote = g.nearestExposed(e.pos, isRockFood, g.size * 2);
                if (remote >= 0) {
                  e.target = remote;
                  e.noTargetRev = -1;
                } else {
                  e.noTargetRev = g.revision;
                  perchIfStranded(site, e, e.speed, dt);
                }
              }
            }
            e.next.rock_eater = t + b.biteIntervalSec / speed;
          }
        }
        ready = stepAlong(site, e, e.speed, dt, stepState === 'arrived' ? 'arrived' : 'idle', true);
        targetIndex = e.target;
      } else if (!stepping && e.stepTarget < 0 && e.supportIndex >= 0 && isRockFood(e.supportIndex)) {
        ready = true;
        targetIndex = e.supportIndex;
      }
      if (ready && targetIndex >= 0 && isRockFood(targetIndex) && t >= (e.next.nibble ?? 0)) {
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
              if (dropCell === above) {
                land(site, e, dropCell);
                e.path.length = 0;
              }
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
    if (b.kind === 'melter' && deployed) {
      const isMeltFood = (i: number) => minable(site, i) && (i === e.supportIndex || isExposed(site, i));
      let ready = false;
      let strikeIdx = -1;
      if (!moved) {
        moved = true;
        if (stepState === 'idle') {
          const targetOk = e.target >= 0 && isMeltFood(e.target);
          const needReplan =
            t >= (e.next.melter ?? 0) ||
            !targetOk ||
            (e.supportIndex >= 0 && e.supportIndex !== e.target && !pathValid(site, e));
          if (needReplan) {
            e.path.length = 0;
            e.target = -1;
            if (e.noTargetRev !== g.revision) {
              const reachable =
                e.supportIndex >= 0
                  ? (findBestReachableTarget(
                      site,
                      e.supportIndex,
                      (i) => {
                        const mat = g.materialDef(i);
                        if (!mat || !isMeltFood(i)) return -Infinity;
                        return (mat.id === 'coprolite_slag' ? 1e6 : 0) + getVoxelMaxHp(mat, true, site.hpScale);
                      },
                      6,
                    ) ?? findReachableTarget(site, e.supportIndex, isMeltFood))
                  : null;
              if (reachable) {
                e.target = reachable.target;
                e.path = reachable.steps;
                e.pathRev = g.revision;
                e.noTargetRev = -1;
              } else {
                const remote = g.nearestExposed(e.pos, isMeltFood, g.size * 2);
                if (remote >= 0) {
                  e.target = remote;
                  e.noTargetRev = -1;
                } else {
                  e.noTargetRev = g.revision;
                  perchIfStranded(site, e, e.speed, dt);
                }
              }
            }
          }
        }
        ready = stepAlong(site, e, e.speed, dt, stepState === 'arrived' ? 'arrived' : 'idle', true);
        strikeIdx = e.target;
      } else if (!stepping && e.stepTarget < 0 && e.supportIndex >= 0 && isMeltFood(e.supportIndex)) {
        ready = true;
        strikeIdx = e.supportIndex;
      }
      if (ready && strikeIdx >= 0 && isMeltFood(strikeIdx) && t >= (e.next.melter ?? 0)) {
        const mat = g.materialDef(strikeIdx);
        const mult = mat?.id === 'coprolite_slag' ? b.slagBonusMult : 1;
        applyDamage(site, strikeIdx, requireToolStat('pickaxe', 'power', sys.levels) * b.powerMult * eff * mult, {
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
  if (!hunting && !activelyMining && !moved) {
    if (stepState === 'idle') {
      if (e.supportIndex < 0) {
        e.path.length = 0;
        e.target = -1;
        perchIfStranded(site, e, e.speed, dt);
      } else {
        if (
          t >= (e.next.wander ?? 0) ||
          !isExposed(site, e.target) ||
          (e.supportIndex !== e.target && !pathValid(site, e))
        ) {
          const miner = behavior(e, 'miner');
          const homeOk = (i: number) =>
            !miner || !site.meta.hasCities || distance(e.home, g.worldOf(i)) <= miner.homeWanderRadius;
          const picked =
            findBestReachableTarget(
              site,
              e.supportIndex,
              (i) => (i !== e.supportIndex && i !== e.lastSupport && homeOk(i) ? sys.rng() : -Infinity),
              3.2,
            ) ??
            findBestReachableTarget(
              site,
              e.supportIndex,
              (i) => (i !== e.supportIndex && homeOk(i) ? sys.rng() : -Infinity),
              2,
            );
          if (picked) {
            e.target = picked.target;
            e.path = picked.steps;
            e.pathRev = g.revision;
          } else {
            e.target = -1;
            e.path.length = 0;
          }
          e.next.wander = t + 2 + sys.rng() * 3;
        }
        stepAlong(site, e, e.speed, dt, stepState, false);
      }
    }
  }
  const speech = e.traits[0].speech;
  sys.say(e, working || e.origin === 'deployed' ? speech.working : speech.idle);
}
