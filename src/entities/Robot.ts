import { requireToolStat, ROBOT_SPEECH } from '../data/index.ts';
import { swing } from '../tools/actions/mining.ts';
import { minable, walk } from '../world/Surface.ts';
import type { EntityBase, EntitySystem } from './EntitySystem.ts';
import { FLAG_EXPOSED } from '../world/VoxelGrid.ts';
export interface Robot extends EntityBase {
  kind: 'robot';
  target: number;
  nextSwing: number;
  stunnedUntil: number;
}
export function updateRobot(sys: EntitySystem, e: Robot, dt: number) {
  const { site, levels } = sys,
    t = site.elapsedSec,
    g = site.grid;
  if (e.stunnedUntil > t || sys.robotsDisabled) {
    sys.say(e, sys.robotsDisabled ? ROBOT_SPEECH.strike : ROBOT_SPEECH.stunned);
    return;
  }
  if (!minable(site, e.target) || !(g.flags[e.target] & FLAG_EXPOSED)) {
    e.target = minable(site, e.supportIndex)
      ? e.supportIndex
      : g.nearestExposed(e.pos, (i) => minable(site, i), g.size * 2);
  }
  const speed = sys.chronoSpeed(e.pos);
  const ready = walk(site, e, e.target, requireToolStat('slave_robot', 'moveSpeed', levels), dt * speed, sys.rng);
  if (ready && t >= e.nextSwing) {
    swing(site, e.target, requireToolStat('slave_robot', 'powerMult', levels), 'slave_robot');
    e.nextSwing = t + requireToolStat('slave_robot', 'swingIntervalSec', levels) / (sys.robotSpeed * speed * site.buffs.policyStats.robotSpeedMult);
    e.lastSwing = t;
  }
  sys.say(e, ready ? ROBOT_SPEECH.working : ROBOT_SPEECH.idle);
}
