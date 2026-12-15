import type { Vec3 } from '../core/rng.ts';
import { SURFACE_FALL_SPEED } from '../data/index.ts';
import type { Site } from './Site.ts';
import { FLAG_EXPOSED, FLAG_FROZEN } from './VoxelGrid.ts';
import type { VoxelGrid } from './VoxelGrid.ts';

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
  const dot = a.x * b.x + a.y * b.y + a.z * b.z;
  if (dot < -0.995) {
    const px = Math.abs(a.x) < 0.9 ? 1 : 0;
    const py = Math.abs(a.x) < 0.9 ? 0 : 1;
    const ortho = normalize3(-a.z * py, a.z * px, a.x * py - a.y * px, { x: 0, y: 1, z: 0 });
    const angle = Math.PI * t;
    const c = Math.cos(angle),
      s = Math.sin(angle);
    return normalize3(a.x * c + ortho.x * s, a.y * c + ortho.y * s, a.z * c + ortho.z * s, b);
  }
  return normalize3(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, a.z + (b.z - a.z) * t, b);
}
export type SettleState = 'grounded' | 'falling' | 'stranded' | 'evicted';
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
export interface SurfacePath {
  target: number;
  steps: number[];
}
export const cubeSupport = (u: Vec3) => 0.5 * (Math.abs(u.x) + Math.abs(u.y) + Math.abs(u.z));
export function land(s: Site, e: SurfacePose, index: number, hover = 0) {
  if (!s.grid.isSolidSupport(index)) {
    e.supportIndex = e.stepTarget = -1;
    return;
  }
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
export function settle(s: Site, e: SurfacePose, dt: number, hover = 0): SettleState {
  const grid = s.grid;
  const evacuate = (index: number) => {
    // During simulation a newly frozen roof can bury a moving actor. Reuse the
    // normal hop interpolation. Instant positioning is reserved for restoration.
    if (dt > 0 && Number.isFinite(dt) && !hover) beginStep(s, e, index, SURFACE_FALL_SPEED, 0, true);
    else land(s, e, index, hover);
  };
  if (grid.isSolidSupport(e.supportIndex)) {
    // Only the resting pose determines burial. A hop can cross a dome lip.
    if (e.stepTarget < 0 && !isExposed(s, e.supportIndex, hover)) {
      const free = (i: number) => {
        if (!grid.isSolidSupport(i)) return false;
        const p = grid.worldOf(i), up = direction(s.gravityCenterAt(p), p);
        const above = offset(p, up, cubeSupport(up) + hover + 0.15);
        return !grid.isSolidSupport(grid.voxelAtWorld(above.x, above.y, above.z));
      };
      let safe = grid.nearestExposed(e.pos, free, 3);
      if (safe < 0) safe = grid.nearestExposed(e.pos, free, grid.size * 2);
      if (safe < 0) safe = grid.nearestExposed(e.pos, i => !headroomBlocked(s, i, hover), grid.size * 2);
      if (safe >= 0) {
        evacuate(safe);
        return 'evicted';
      }
    }
    return 'grounded';
  }
  if (isExposed(s, e.stepTarget, hover)) return 'grounded';
  e.stepTarget = -1;
  e.stepProgress = 0;
  const g = s.grid,
    center = s.gravityCenterAt(e.pos),
    inward = direction(e.pos, center);
  // Scan along local gravity. Keep the last position when there is no landing surface.
  const limit = distance(center, e.pos);
  for (let n = 0; n <= Math.ceil(limit * 2); n++) {
    const p = offset(e.pos, inward, Math.min(limit, n / 2));
    const i = g.voxelAtWorld(p.x, p.y, p.z);
    if (i >= 0 && g.isSolidSupport(i)) {
      const support = g.worldOf(i);
      const travel = Math.max(0, distance(e.pos, support) - cubeSupport(direction(center, support)) - hover);
      if (travel <= SURFACE_FALL_SPEED * dt) {
        if (!isExposed(s, i, hover)) {
          const safe = nearestStandable(s, p, j => !hover || !headroomBlocked(s, j, hover), g.size * 2);
          if (safe < 0) {
            e.supportIndex = -1;
            return 'stranded';
          }
          evacuate(safe);
          return 'evicted';
        }
        land(s, e, i, hover);
        return 'grounded';
      }
      e.pos = offset(e.pos, inward, SURFACE_FALL_SPEED * dt);
      e.supportIndex = -1;
      return 'falling';
    }
  }
  e.supportIndex = -1;
  return 'stranded';
}
export function minable(s: Site, i: number) {
  return i >= 0 && i < s.grid.flags.length && !!(s.grid.flags[i] & FLAG_FROZEN);
}
// Grid edits and emitter-driven phase changes advance topologyRevision, while HP changes do not.
const headroomCache = new WeakMap<VoxelGrid, {
  topologyRevision: number;
  tempK: number;
  blocked: Map<number, boolean>;
}>();

export function headroomBlocked(s: Site, i: number, hover = 0): boolean {
  const ceilingTempK = Math.max(s.initialTempK, s.ambientTempK, s.tempK);
  if (hover !== 0) return checkHeadroom(s, i, hover, ceilingTempK);
  const g = s.grid;
  let cache = headroomCache.get(g);
  if (!cache || cache.topologyRevision !== g.topologyRevision || cache.tempK !== ceilingTempK) {
    cache = { topologyRevision: g.topologyRevision, tempK: ceilingTempK, blocked: new Map() };
    headroomCache.set(g, cache);
  }
  const known = cache.blocked.get(i);
  if (known !== undefined) return known;
  const blocked = checkHeadroom(s, i, hover, ceilingTempK);
  cache.blocked.set(i, blocked);
  return blocked;
}
function checkHeadroom(s: Site, i: number, hover: number, ceilingTempK: number): boolean {
  const g = s.grid;
  if (!g.isSolidSupport(i)) return false;
  const p = g.worldOf(i), up = direction(s.gravityCenterAt(p), p);
  const a = offset(p, up, cubeSupport(up) + hover + 0.15);
  const j = g.voxelAtWorld(a.x, a.y, a.z);
  if (j < 0 || j === i || !g.isSolidSupport(j)) return false;
  const m = g.materialDef(j);
  return !!m && (m.state === 'gas' || (m.boilingPointK != null &&
    (g.isLiquid(j) || ceilingTempK > m.boilingPointK)));
}
export function nearestStandable(s: Site, from: Vec3, pred: (i: number) => boolean, maxRadius: number) {
  return s.grid.nearestExposed(from, (i) => pred(i) && !headroomBlocked(s, i), maxRadius);
}
export function isExposed(s: Site, i: number, hover = 0) {
  return i >= 0 && i < s.grid.flags.length && s.grid.isSolidSupport(i) && !!(s.grid.flags[i] & FLAG_EXPOSED) && !headroomBlocked(s, i, hover);
}
export function isAdjacent26(g: VoxelGrid, a: number, b: number) {
  if (a < 0 || b < 0 || a === b || a >= g.material.length || b >= g.material.length) return false;
  const ca = g.coords(a),
    cb = g.coords(b);
  return Math.abs(ca.i - cb.i) <= 1 && Math.abs(ca.j - cb.j) <= 1 && Math.abs(ca.k - cb.k) <= 1;
}

let bfsVisited = new Uint32Array(0);
let bfsParent = new Int32Array(0);
let bfsQueue = new Int32Array(0);
let bfsStamp = 0;

function ensureBfsBuffers(len: number) {
  if (bfsVisited.length < len) {
    bfsVisited = new Uint32Array(len);
    bfsParent = new Int32Array(len);
    bfsQueue = new Int32Array(len);
    bfsStamp = 0;
  }
  if (++bfsStamp === 0) {
    bfsVisited.fill(0);
    bfsStamp = 1;
  }
}

export function findReachableTarget(
  s: Site,
  start: number,
  predicate: (index: number) => boolean,
  maxRadius = Infinity,
  passable?: (index: number) => boolean,
): SurfacePath | null {
  const g = s.grid;
  if (start < 0 || start >= g.material.length || !g.isSolidSupport(start)) return null;
  if (predicate(start)) return { target: start, steps: [] };
  ensureBfsBuffers(g.material.length);
  const stamp = bfsStamp;
  const n = g.size;
  const flags = g.flags;
  const maxR2 = Number.isFinite(maxRadius) ? maxRadius * maxRadius + 1e-6 : Infinity;
  bfsVisited[start] = stamp;
  bfsParent[start] = -1;
  bfsQueue[0] = start;
  let head = 0,
    tail = 1;
  let bestTarget = -1,
    bestDist2 = Infinity;
  const startCoords = g.coords(start);

  while (head < tail && bestTarget < 0) {
    const waveEnd = tail;
    for (; head < waveEnd; head++) {
      const cur = bfsQueue[head];
      const { i: ci, j: cj, k: ck } = g.coords(cur);
      const iMin = ci > 0 ? ci - 1 : 0,
        iMax = ci + 1 < n ? ci + 1 : n - 1;
      const jMin = cj > 0 ? cj - 1 : 0,
        jMax = cj + 1 < n ? cj + 1 : n - 1;
      const kMin = ck > 0 ? ck - 1 : 0,
        kMax = ck + 1 < n ? ck + 1 : n - 1;
      for (let kk = kMin; kk <= kMax; kk++) {
        for (let jj = jMin; jj <= jMax; jj++) {
          for (let ii = iMin; ii <= iMax; ii++) {
            const next = g.index(ii, jj, kk);
            if (next < 0 || bfsVisited[next] === stamp) continue;
            if (!(flags[next] & FLAG_EXPOSED) || !g.isSolidSupport(next)) continue;
            bfsVisited[next] = stamp;
            const di = ii - startCoords.i,
              dj = jj - startCoords.j,
              dk = kk - startCoords.k;
            const d2 = di * di + dj * dj + dk * dk;
            if (d2 > maxR2) continue;
            if (headroomBlocked(s, next) || (passable && !passable(next))) continue;
            bfsParent[next] = cur;
            if (predicate(next)) {
              if (d2 < bestDist2) {
                bestDist2 = d2;
                bestTarget = next;
              }
            } else if (bestTarget < 0) {
              bfsQueue[tail++] = next;
            }
          }
        }
      }
    }
  }
  if (bestTarget < 0) return null;
  const steps: number[] = [];
  for (let cur = bestTarget; cur !== start && cur >= 0; cur = bfsParent[cur]) steps.push(cur);
  steps.reverse();
  return { target: bestTarget, steps };
}

export function findBestReachableTarget(
  s: Site,
  start: number,
  score: (index: number) => number,
  maxRadius = Infinity,
  passable?: (index: number) => boolean,
): SurfacePath | null {
  const g = s.grid;
  if (start < 0 || start >= g.material.length || !g.isSolidSupport(start)) return null;
  ensureBfsBuffers(g.material.length);
  const stamp = bfsStamp;
  const n = g.size;
  const flags = g.flags;
  const maxR2 = Number.isFinite(maxRadius) ? maxRadius * maxRadius + 1e-6 : Infinity;
  bfsVisited[start] = stamp;
  bfsParent[start] = -1;
  bfsQueue[0] = start;
  let head = 0,
    tail = 1;
  let bestTarget = -1,
    bestScore = -Infinity,
    bestDist2 = Infinity;
  const startScore = score(start);
  if (startScore > -Infinity) {
    bestTarget = start;
    bestScore = startScore;
    bestDist2 = 0;
  }
  const startCoords = g.coords(start);

  while (head < tail) {
    const cur = bfsQueue[head++];
    const { i: ci, j: cj, k: ck } = g.coords(cur);
    const iMin = ci > 0 ? ci - 1 : 0,
      iMax = ci + 1 < n ? ci + 1 : n - 1;
    const jMin = cj > 0 ? cj - 1 : 0,
      jMax = cj + 1 < n ? cj + 1 : n - 1;
    const kMin = ck > 0 ? ck - 1 : 0,
      kMax = ck + 1 < n ? ck + 1 : n - 1;
    for (let kk = kMin; kk <= kMax; kk++) {
      for (let jj = jMin; jj <= jMax; jj++) {
        for (let ii = iMin; ii <= iMax; ii++) {
          const next = g.index(ii, jj, kk);
          if (next < 0 || bfsVisited[next] === stamp) continue;
          if (!(flags[next] & FLAG_EXPOSED) || !g.isSolidSupport(next)) continue;
          bfsVisited[next] = stamp;
          const di = ii - startCoords.i,
            dj = jj - startCoords.j,
            dk = kk - startCoords.k;
          const d2 = di * di + dj * dj + dk * dk;
          if (d2 > maxR2) continue;
          if (headroomBlocked(s, next) || (passable && !passable(next))) continue;
          bfsParent[next] = cur;
          bfsQueue[tail++] = next;
          const sc = score(next);
          // Rejected scores must never win a distance tie when the entire island is ineligible.
          if (sc === -Infinity) continue;
          if (sc > bestScore || (sc === bestScore && d2 < bestDist2)) {
            bestScore = sc;
            bestTarget = next;
            bestDist2 = d2;
          }
        }
      }
    }
  }
  if (bestTarget < 0) return null;
  const steps: number[] = [];
  for (let cur = bestTarget; cur !== start && cur >= 0; cur = bfsParent[cur]) steps.push(cur);
  steps.reverse();
  return { target: bestTarget, steps };
}

function advanceStep(s: Site, e: SurfacePose, speed: number, dt: number) {
  const span = distance(e.stepFrom, e.stepTo);
  const longHop = span > 1.85;
  // Crossing open space between bodies never takes longer than 2.5 s of simulated time.
  const rate = longHop ? Math.max(speed / span, s.grid.sparse ? 0.4 : 0) : speed;
  e.stepProgress = Math.min(1, e.stepProgress + rate * dt);
  const k = e.stepProgress;
  const smooth = k * k * (3 - 2 * k);
  e.up = lerpUnit(e.stepUpFrom, e.stepUpTo, smooth);
  const align = Math.max(
    0,
    e.stepUpFrom.x * e.stepUpTo.x + e.stepUpFrom.y * e.stepUpTo.y + e.stepUpFrom.z * e.stepUpTo.z,
  );
  const hop = (longHop ? Math.min(1.2, 0.18 * span) * align : 0.22) * Math.sin(k * Math.PI);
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
function beginStep(s: Site, e: SurfacePose, dest: number, speed: number, dt: number, airborne = false) {
  const destCenter = s.grid.worldOf(dest);
  const destUp = direction(s.gravityCenterAt(destCenter), destCenter);
  if (airborne) e.supportIndex = -1;
  e.stepTarget = dest;
  e.stepProgress = 0;
  e.stepFrom = { ...e.pos };
  e.stepUpFrom = { ...e.up };
  e.stepUpTo = destUp;
  e.stepTo = offset(destCenter, destUp, cubeSupport(destUp));
  e.facing = tangentDirection(e.stepFrom, e.stepTo, e.up, e.facing);
  return advanceStep(s, e, speed, dt);
}
export function continueStep(s: Site, e: SurfacePose, speed: number, dt: number): 'stepping' | 'arrived' | 'idle' {
  if (e.stepTarget < 0) return 'idle';
  if (!isExposed(s, e.stepTarget)) {
    e.stepTarget = -1;
    e.stepProgress = 0;
    e.movement = 0;
    return 'idle';
  }
  return advanceStep(s, e, speed, dt) ? 'arrived' : 'stepping';
}
export function stepTo(s: Site, e: SurfacePose, dest: number, speed: number, dt: number, airborne = false) {
  if (dest < 0 || dest >= s.grid.material.length || !isExposed(s, dest)) {
    e.movement = 0;
    return false;
  }
  return beginStep(s, e, dest, speed, dt, airborne);
}
export function walk(s: Site, e: SurfacePose, target: number, speed: number, dt: number, rng: () => number) {
  const g = s.grid;
  if (e.stepTarget >= 0) {
    if (!isExposed(s, e.stepTarget)) {
      e.stepTarget = -1;
      e.stepProgress = 0;
      e.movement = 0;
    } else {
      const done = advanceStep(s, e, speed, dt);
      return done && e.supportIndex === target;
    }
  }
  if (!g.isSolidSupport(target)) {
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
    if (!isExposed(s, i) || i === e.supportIndex) return;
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
  const done = beginStep(s, e, best, speed, dt, false);
  return done && best === target;
}
