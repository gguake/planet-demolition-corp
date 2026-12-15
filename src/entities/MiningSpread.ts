import type { Vec3 } from '../core/rng.ts';
import type { Site } from '../world/Site.ts';
import { findBestReachableTarget, findReachableTarget, isExposed, nearestStandable, minable } from '../world/Surface.ts';
import type { SurfacePath } from '../world/Surface.ts';
import type { GridCoords } from '../world/VoxelGrid.ts';
import type { Alien } from './Alien.ts';
import type { EntitySystem } from './EntitySystem.ts';
import type { Robot } from './Robot.ts';

/** Minimum squared voxel distance between two mining targets to count as well-spaced (dist >= 2). */
const MIN_SPACING_DIST2 = 4;
/** Local BFS radius for preferring well-spaced unclaimed targets before falling back to closer unclaimed ones. */
const SPACING_SEARCH_RADIUS = 5;
/** Backoff before re-running a spread search when all reachable targets are already crowded. */
export const SPREAD_RECHECK_SEC = 0.35;

export interface MiningClaims {
  readonly size: number;
  count(index: number): number;
  isWellSpaced(index: number): boolean;
}

function hasTraitKind(e: Alien, kind: string): boolean {
  return e.traits.some((tr) => tr.behavior.kind === kind);
}

export function isActiveMiningAlien(e: Alien): boolean {
  const deployed = e.origin === 'deployed';
  return (
    (deployed && (hasTraitKind(e, 'miner') || hasTraitKind(e, 'quantum') || hasTraitKind(e, 'melter'))) ||
    (deployed && hasTraitKind(e, 'divider') && e.traits.length === 1) ||
    hasTraitKind(e, 'rock_eater')
  );
}

export function isPassiveMiningAlien(e: Alien): boolean {
  return e.origin === 'deployed' && (hasTraitKind(e, 'leech') || hasTraitKind(e, 'thumper'));
}

export function collectMiningClaims(sys: EntitySystem, self: Robot | Alien): MiningClaims {
  const { site } = sys;
  const g = site.grid;
  const t = site.elapsedSec;
  const counts = new Map<number, number>();
  const coords: GridCoords[] = [];

  const record = (idx: number) => {
    const prev = counts.get(idx) ?? 0;
    counts.set(idx, prev + 1);
    if (prev === 0) coords.push(g.coords(idx));
  };

  for (const other of sys.all()) {
    if (other.id === self.id) continue;
    if (other.kind === 'robot') {
      if (other.target >= 0 && minable(site, other.target) && (other.target === other.supportIndex || isExposed(site, other.target))) {
        record(other.target);
      } else if (other.stepTarget >= 0 && minable(site, other.stepTarget) && isExposed(site, other.stepTarget)) {
        record(other.stepTarget);
      } else if (
        other.supportIndex >= 0 &&
        minable(site, other.supportIndex) &&
        (other.id < self.id || other.stunnedUntil > t || sys.robotsDisabled)
      ) {
        record(other.supportIndex);
      }
    } else if (other.kind === 'alien') {
      if (other.swellUntil || t < other.fleeUntil) continue;
      if (isActiveMiningAlien(other)) {
        if (other.target >= 0 && minable(site, other.target) && (other.target === other.supportIndex || isExposed(site, other.target))) {
          record(other.target);
        } else if (other.stepTarget >= 0 && minable(site, other.stepTarget) && isExposed(site, other.stepTarget)) {
          record(other.stepTarget);
        } else if (
          other.supportIndex >= 0 &&
          minable(site, other.supportIndex) &&
          (other.id < self.id || other.stunnedUntil > t)
        ) {
          record(other.supportIndex);
        }
      } else if (isPassiveMiningAlien(other)) {
        if (other.target >= 0 && isExposed(site, other.target)) {
          record(other.target);
        } else if (other.supportIndex >= 0 && g.isSolidSupport(other.supportIndex)) {
          record(other.supportIndex);
        }
      }
    }
  }

  return {
    get size() {
      return counts.size;
    },
    count(index: number) {
      return counts.get(index) ?? 0;
    },
    isWellSpaced(index: number) {
      if (coords.length === 0) return true;
      const c = g.coords(index);
      for (let i = 0; i < coords.length; i++) {
        const o = coords[i];
        const di = c.i - o.i;
        const dj = c.j - o.j;
        const dk = c.k - o.k;
        if (di * di + dj * dj + dk * dk < MIN_SPACING_DIST2) return false;
      }
      return true;
    },
  };
}

export function pickMiningTarget(
  site: Site,
  start: number,
  eligible: (index: number) => boolean,
  claims: MiningClaims,
): SurfacePath | null {
  if (claims.size === 0) return findReachableTarget(site, start, eligible);
  return (
    findReachableTarget(
      site,
      start,
      (i) => eligible(i) && claims.count(i) === 0 && claims.isWellSpaced(i),
      SPACING_SEARCH_RADIUS,
    ) ??
    findReachableTarget(site, start, (i) => eligible(i) && claims.count(i) === 0) ??
    findBestReachableTarget(site, start, (i) => (eligible(i) ? -claims.count(i) : -Infinity))
  );
}

export function pickScoredMiningTarget(
  site: Site,
  start: number,
  eligible: (index: number) => boolean,
  baseScore: (index: number) => number,
  seekRadius: number,
  claims: MiningClaims,
  stayTarget: number,
  passable?: (index: number) => boolean,
): SurfacePath | null {
  if (claims.size === 0) {
    return (
      findBestReachableTarget(site, start, (i) => (eligible(i) ? baseScore(i) : -Infinity), seekRadius, passable) ??
      findReachableTarget(site, start, eligible, Infinity, passable)
    );
  }
  const unclaimedLocal = findBestReachableTarget(
    site,
    start,
    (i) => {
      if (!eligible(i) || claims.count(i) > 0) return -Infinity;
      const base = baseScore(i);
      if (i === start && i === stayTarget) return base * (1 + 2e-6);
      return claims.isWellSpaced(i) ? base * (1 + 1e-6) : base;
    },
    seekRadius,
    passable,
  );
  if (unclaimedLocal) return unclaimedLocal;

  const unclaimedAny = findReachableTarget(site, start, (i) => eligible(i) && claims.count(i) === 0, Infinity, passable);
  if (unclaimedAny) return unclaimedAny;

  const crowdedLocal = findBestReachableTarget(
    site,
    start,
    (i) => (eligible(i) ? -claims.count(i) * 1000 + Math.log1p(Math.max(0, baseScore(i))) : -Infinity),
    seekRadius,
    passable,
  );
  if (crowdedLocal) return crowdedLocal;

  return findBestReachableTarget(site, start, (i) => (eligible(i) ? -claims.count(i) : -Infinity), Infinity, passable);
}

export function pickRemoteMiningTarget(
  site: Site,
  from: Vec3,
  eligible: (index: number) => boolean,
  claims: MiningClaims,
): number {
  const g = site.grid;
  if (claims.size === 0) return nearestStandable(site, from, eligible, g.size * 2);
  if (g.sparse) {
    // Same ranking as below (an unclaimed but crowded cell costs 2.5), answered nearest-first by brick.
    const open = (i: number) => claims.count(i) === 0 && eligible(i);
    const near = nearestStandable(site, from, open, g.size * 2);
    if (near >= 0) {
      const gap = (i: number) => { const p = g.worldOf(i); return Math.hypot(p.x - from.x, p.y - from.y, p.z - from.z); };
      if (claims.isWellSpaced(near)) return near;
      const spaced = nearestStandable(site, from, (i) => open(i) && claims.isWellSpaced(i), gap(near) + 2.5);
      return spaced >= 0 ? spaced : near;
    }
  }
  let best = -1;
  let bestCount = Infinity;
  let bestRank = Infinity;
  for (const index of g.active.subarray(0, g.activeCount)) {
    if (!isExposed(site, index) || !eligible(index)) continue;
    const c = claims.count(index);
    if (c > bestCount) continue;
    const p = g.worldOf(index), dist = Math.hypot(p.x - from.x, p.y - from.y, p.z - from.z);
    const rank = c === 0 && !claims.isWellSpaced(index) ? dist + 2.5 : dist;
    if (c < bestCount || rank < bestRank) {
      best = index;
      bestCount = c;
      bestRank = rank;
    }
  }
  return best;
}
