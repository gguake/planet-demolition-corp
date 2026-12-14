import { requireToolStat, ROBOT_SPEECH } from '../data/index.ts';
import { swing } from '../tools/actions/mining.ts';
import {
  continueStep,
  findReachableTarget,
  isAdjacent26,
  isExposed,
  minable,
  stepTo,
} from '../world/Surface.ts';
import type { SettleState } from '../world/Surface.ts';
import type { EntityBase, EntitySystem } from './EntitySystem.ts';

export interface Robot extends EntityBase {
  kind: 'robot';
  target: number;
  path: number[];
  pathRev: number;
  noTargetRev: number;
  nextSwing: number;
  stunnedUntil: number;
}

export function updateRobot(
  sys: EntitySystem,
  e: Robot,
  dt: number,
  settled: SettleState = e.supportIndex >= 0 ? 'grounded' : 'stranded',
) {
  const { site, levels } = sys,
    t = site.elapsedSec,
    g = site.grid;
  if (e.stunnedUntil > t || sys.robotsDisabled) {
    sys.say(e, sys.robotsDisabled ? ROBOT_SPEECH.strike : ROBOT_SPEECH.stunned);
    return;
  }
  if (settled === 'falling') {
    e.path.length = 0;
    e.movement = 0;
    sys.say(e, ROBOT_SPEECH.idle);
    return;
  }

  const moveSpeed = requireToolStat('slave_robot', 'moveSpeed', levels);
  const speed = sys.chronoSpeed(e.pos);
  const stepDt = dt * speed;

  // Cancel an airborne boost-hop immediately if its target thawed or vanished, so we redirect smoothly.
  if (e.stepTarget >= 0 && e.supportIndex < 0 && e.stepTarget === e.target && !minable(site, e.target)) {
    e.stepTarget = -1;
    e.stepProgress = 0;
    e.movement = 0;
    e.target = -1;
    e.path.length = 0;
  }

  const stepState = continueStep(site, e, moveSpeed, stepDt);
  if (stepState === 'stepping') {
    sys.say(e, ROBOT_SPEECH.idle);
    return;
  }

  let ready = false;
  if (e.supportIndex >= 0 && minable(site, e.supportIndex)) {
    e.target = e.supportIndex;
    e.path.length = 0;
    e.noTargetRev = -1;
    e.movement = 0;
    ready = true;
  } else if (stepState === 'idle') {
    const targetValid = e.target >= 0 && minable(site, e.target) && isExposed(site, e.target);
    if (e.supportIndex >= 0) {
      const pathValid =
        targetValid &&
        e.path.length > 0 &&
        isAdjacent26(g, e.supportIndex, e.path[0]) &&
        (e.pathRev === g.revision || e.path.every((idx) => isExposed(site, idx)));
      if (pathValid) {
        e.pathRev = g.revision;
      } else {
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
          const perch = g.nearestExposed(e.pos, () => true, g.size * 2);
          if (perch >= 0) stepTo(site, e, perch, moveSpeed, stepDt, true);
        }
      }
    }

    if (e.target >= 0) {
      if (e.supportIndex === e.target) {
        e.movement = 0;
        ready = true;
      } else if (e.path.length > 0) {
        const next = e.path.shift()!;
        ready = stepTo(site, e, next, moveSpeed, stepDt, false) && e.supportIndex === e.target;
      } else {
        ready = stepTo(site, e, e.target, moveSpeed, stepDt, true) && e.supportIndex === e.target;
      }
    } else if (e.stepTarget < 0) {
      e.movement = 0;
    }
  }

  if (ready && t >= e.nextSwing) {
    swing(site, e.target, requireToolStat('slave_robot', 'powerMult', levels), 'slave_robot');
    e.nextSwing =
      t +
      requireToolStat('slave_robot', 'swingIntervalSec', levels) /
        (sys.robotSpeed * speed * site.buffs.policyStats.robotSpeedMult);
    e.lastSwing = t;
  }
  sys.say(e, ready ? ROBOT_SPEECH.working : ROBOT_SPEECH.idle);
}
