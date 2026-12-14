import type { Vec3 } from '../core/rng.ts';
import { SURFACE_FALL_SPEED } from '../data/index.ts';
import type { Site } from './Site.ts';
import { FLAG_EXPOSED, FLAG_FROZEN } from './VoxelGrid.ts';

export const distance = (a: Vec3, b: Vec3) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
export function direction(a: Vec3, b: Vec3): Vec3 {
  const d = distance(a, b);
  return d ? { x: (b.x - a.x) / d, y: (b.y - a.y) / d, z: (b.z - a.z) / d } : { x: 0, y: 1, z: 0 };
}
export function offset(p: Vec3, v: Vec3, n: number): Vec3 {
  return { x: p.x + v.x * n, y: p.y + v.y * n, z: p.z + v.z * n };
}
function normalize3(x: number, y: number, z: number, fallback: Vec3): Vec3 {
  const len = Math.hypot(x, y, z);
  return len > 1e-6 ? { x: x / len, y: y / len, z: z / len } : { ...fallback };
}
function tangentDirection(from: Vec3, to: Vec3, normal: Vec3, fallback: Vec3): Vec3 {
  const dx = to.x - from.x,
    dy = to.y - from.y,
    dz = to.z - from.z;
  const dot = dx * normal.x + dy * normal.y + dz * normal.z;
  return normalize3(dx - dot * normal.x, dy - dot * normal.y, dz - dot * normal.z, fallback);
}
function lerpUnit(a: Vec3, b: Vec3, t: number): Vec3 {
  return normalize3(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, a.z + (b.z - a.z) * t, b);
}
export interface SurfacePose {
  pos: Vec3;
  up: Vec3;
  supportIndex: number;
  movement: number;
  moving: boolean;
  stepTarget: number;
  stepFrom: Vec3;
  stepTo: Vec3;
  stepUpFrom: Vec3;
  stepUpTo: Vec3;
  stepProgress: number;
  lastSupport: number;
  facing: Vec3;
}
export const cubeSupport = (u: Vec3) => 0.5 * (Math.abs(u.x) + Math.abs(u.y) + Math.abs(u.z));
export function land(s: Site, e: SurfacePose, index: number, hover = 0) {
  const p = s.grid.worldOf(index);
  e.supportIndex = index;
  e.up = direction(s.gravityCenterAt(p), p);
  e.pos = offset(p, e.up, cubeSupport(e.up) + hover);
  e.stepTarget = -1;
  e.stepProgress = 0;
  e.stepFrom = { ...e.pos };
  e.stepTo = { ...e.pos };
  e.stepUpFrom = { ...e.up };
  e.stepUpTo = { ...e.up };
}
export function settle(s: Site, e: SurfacePose, dt: number, hover = 0) {
  if (!s.grid.isEmpty(e.supportIndex)) return;
  if (e.stepTarget >= 0 && !s.grid.isEmpty(e.stepTarget)) return;
  e.stepTarget = -1;
  e.stepProgress = 0;
  const g = s.grid,
    center = s.gravityCenterAt(e.pos),
    inward = direction(e.pos, center);
  let i = g.voxelAtWorld(e.pos.x, e.pos.y, e.pos.z);
  // Scan along local gravity. Keep the last position when there is no landing surface.
  const limit = distance(center, e.pos);
  for (let n = 0; n <= Math.ceil(limit * 2); n++) {
    const p = offset(e.pos, inward, Math.min(limit, n / 2));
    i = g.voxelAtWorld(p.x, p.y, p.z);
    if (!g.isEmpty(i)) {
      const support = g.worldOf(i);
      const travel = Math.max(0, distance(e.pos, support) - cubeSupport(direction(center, support)) - hover);
      if (travel <= SURFACE_FALL_SPEED * dt) land(s, e, i, hover);
      else {
        e.pos = offset(e.pos, inward, SURFACE_FALL_SPEED * dt);
        e.supportIndex = -1;
      }
      return;
    }
  }
  e.supportIndex = -1;
}
export function minable(s: Site, i: number) {
  return !!(s.grid.flags[i] & FLAG_FROZEN);
}
function advanceStep(s: Site, e: SurfacePose, speed: number, dt: number) {
  e.stepProgress = Math.min(1, e.stepProgress + speed * dt);
  const k = e.stepProgress;
  const smooth = k * k * (3 - 2 * k);
  e.up = lerpUnit(e.stepUpFrom, e.stepUpTo, smooth);
  const hop = 0.22 * Math.sin(k * Math.PI);
  e.pos = {
    x: e.stepFrom.x + (e.stepTo.x - e.stepFrom.x) * smooth + e.up.x * hop,
    y: e.stepFrom.y + (e.stepTo.y - e.stepFrom.y) * smooth + e.up.y * hop,
    z: e.stepFrom.z + (e.stepTo.z - e.stepFrom.z) * smooth + e.up.z * hop,
  };
  e.moving = true;
  if (e.stepProgress >= 1) {
    e.lastSupport = e.supportIndex;
    land(s, e, e.stepTarget);
    e.movement = 0;
    return true;
  }
  e.movement = e.stepProgress;
  return false;
}
export function walk(s: Site, e: SurfacePose, target: number, speed: number, dt: number, rng: () => number) {
  const g = s.grid;
  if (e.stepTarget >= 0) {
    if (g.isEmpty(e.stepTarget)) {
      e.stepTarget = -1;
      e.stepProgress = 0;
      e.movement = 0;
    } else {
      const done = advanceStep(s, e, speed, dt);
      return done && e.supportIndex === target;
    }
  }
  if (target < 0) {
    e.movement = 0;
    return false;
  }
  if (e.supportIndex === target) {
    e.facing = tangentDirection(e.pos, g.worldOf(target), e.up, e.facing);
    e.movement = 0;
    return true;
  }
  const goal = g.worldOf(target);
  if (e.supportIndex < 0 && distance(e.pos, goal) > 2) return false;
  const from = e.supportIndex < 0 ? e.pos : g.worldOf(e.supportIndex);
  const currentDist = distance(from, goal);
  let best = -1,
    bestScore = currentDist - 1e-4,
    fallback = -1,
    fallbackLast = -1,
    neighbors = 0;
  g.forEachInSphere(from.x, from.y, from.z, Math.sqrt(3) + 1e-8, (i) => {
    if (!(g.flags[i] & FLAG_EXPOSED) || i === e.supportIndex) return;
    const w = g.worldOf(i);
    const d = distance(w, goal);
    if (i === e.lastSupport) {
      if (fallbackLast < 0 || d < distance(g.worldOf(fallbackLast), goal)) fallbackLast = i;
      return;
    }
    if (rng() * ++neighbors < 1 || d < currentDist) fallback = i;
    if (d < bestScore) {
      best = i;
      bestScore = d;
    }
  });
  if (best < 0) best = fallback >= 0 ? fallback : fallbackLast;
  if (best < 0) return false;
  const destCenter = g.worldOf(best);
  const destUp = direction(s.gravityCenterAt(destCenter), destCenter);
  e.stepTarget = best;
  e.stepProgress = 0;
  e.stepFrom = { ...e.pos };
  e.stepUpFrom = { ...e.up };
  e.stepUpTo = destUp;
  e.stepTo = offset(destCenter, destUp, cubeSupport(destUp));
  e.facing = tangentDirection(e.stepFrom, e.stepTo, e.up, e.facing);
  const done = advanceStep(s, e, speed, dt);
  return done && best === target;
}
