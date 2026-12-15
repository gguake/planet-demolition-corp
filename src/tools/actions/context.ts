import { canHarm } from '../../entities/harm.ts';
import type { AbductionMode, ToolId, ToolStatKey, UpgradeLevels } from '../../data/index.ts';
import { requireToolStat, toAlienCombatPower } from '../../data/index.ts';
import type { EntitySystem } from '../../entities/EntitySystem.ts';
import type { Vec3 } from '../../core/rng.ts';
import type { Site } from '../../world/Site.ts';
import type { PickResult } from '../../world/Picking.ts';
import { direction } from '../../world/Surface.ts';
import type { GameState } from '../../core/GameState.ts';
import type { EventBus } from '../../core/EventBus.ts';
export interface ToolContext {
  site: Site;
  state: GameState;
  bus: EventBus;
  levels: UpgradeLevels;
  licenseLevel: number;
  siteTime: number;
  entities: EntitySystem;
  camera: { origin: Vec3; forward: Vec3 };
  abductionMode: AbductionMode;
  selectedBayKey: string | null;
  later: (delay: number, action: () => void) => void;
}
export type DeviceAction = (ctx: ToolContext, pick: PickResult, relocateId?: number) => boolean;
export type Action = (ctx: ToolContext, pick: PickResult) => boolean;
export function stats(ctx: ToolContext, id: ToolId) {
  return (key: ToolStatKey) => requireToolStat(id, key, ctx.site.account.upgradeLevels);
}
export function ray(ctx: ToolContext, p: PickResult) {
  return direction(ctx.camera.origin, p.point);
}
export interface HitCellsOptions {
  toolId: ToolId;
  laser?: boolean;
  bypass?: boolean;
  pick?: PickResult;
  proximityRadius?: number;
  minAlienFrac?: number;
  corridorDir?: Vec3;
  corridorHalfWidth?: number;
}
function pointRayDistance(point: Vec3, origin: Vec3, dir: Vec3) {
  const vx = point.x - origin.x,
    vy = point.y - origin.y,
    vz = point.z - origin.z;
  const cx = vy * dir.z - vz * dir.y,
    cy = vz * dir.x - vx * dir.z,
    cz = vx * dir.y - vy * dir.x;
  return Math.hypot(cx, cy, cz);
}
export function hitCells(ctx: ToolContext, cells: Set<number>, power: number, opts: HitCellsOptions) {
  const { grid } = ctx.site;
  const {
    laser = false,
    bypass = false,
    pick,
    proximityRadius = 0,
    minAlienFrac = 0,
    corridorDir,
    corridorHalfWidth = 0,
  } = opts;
  for (const e of ctx.entities.all()) {
    const cell = grid.voxelAtWorld(e.pos.x, e.pos.y, e.pos.z);
    let hit = cells.has(cell) || cells.has(e.supportIndex);
    if (!hit && e.kind === 'alien') {
      if (pick?.entityId === e.id) hit = true;
      else if (
        pick &&
        proximityRadius > 0 &&
        Math.hypot(e.pos.x - pick.point.x, e.pos.y - pick.point.y, e.pos.z - pick.point.z) <= proximityRadius
      )
        hit = true;
      else if (corridorDir && pick && pointRayDistance(e.pos, pick.point, corridorDir) <= corridorHalfWidth + 0.85)
        hit = true;
    }
    const cause = { by: 'player' as const, toolId: opts.toolId };
    if (!hit || !canHarm(e, cause)) continue;
    if (bypass && e.kind === 'alien') ctx.entities.remove(e, 'bypassed');
    else ctx.entities.hit(e, toAlienCombatPower(power), 0, laser || bypass, minAlienFrac, cause);
  }
}
