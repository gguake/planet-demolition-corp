import type { Vec3 } from '../../core/rng.ts';
import type { GateToolId, ToolStatKey } from '../../data/index.ts';
import { getToolStat, requireToolStat } from '../../data/index.ts';
import type { Device } from '../../entities/Device.ts';
import type { PickResult } from '../../world/Picking.ts';
import type { Site } from '../../world/Site.ts';
import { direction, distance, offset } from '../../world/Surface.ts';
import { FLAG_EXPOSED } from '../../world/VoxelGrid.ts';
import { applyDamage } from '../../world/damage.ts';
import { ray } from './context.ts';
import type { ToolContext } from './context.ts';
import { source } from './mining.ts';

const overlap = new WeakMap<Site, Map<number, { time: number; id: number }>>();

// Snapshot stats once per cast, including delayed hits. Scale penetration with power.
function strike(ctx: ToolContext, id: GateToolId, strength = 1) {
  const { site, levels, bus } = ctx, g = site.grid;
  const stat = (key: ToolStatKey) => requireToolStat(id, key, levels);
  const eco = ctx.entities.ecology;
  const wild = eco?.wild;
  const power = stat('power') * strength * (eco?.power(id,eco.aim ?? eco.last ?? site.meta.navAnchors[0]) ?? 1), src = source(site, id);
  src.armorPiercePct *= strength;
  const echo = getToolStat(id, 'aftershockPct', levels) ?? 0;
  const residual = { ...src, armorPiercePct: src.armorPiercePct * echo, carry: true };
  let after: [number, number][] = [];
  let batchTime = -1;
  const queueEcho = (index: number, scale: number) => {
    if (batchTime !== site.elapsedSec) {
      batchTime = site.elapsedSec;
      const batch = after = [] as [number, number][];
      ctx.later(.4, () => {
        for (const [i, mult] of batch) if (!g.isEmpty(i)) applyDamage(site, i, power * echo * mult,
          mult === 1 ? residual : { ...residual, armorPiercePct: residual.armorPiercePct * mult });
      });
    }
    after.push([index, scale]);
  };
  let used = 0;
  const hit = (i: number, scale = 1) => {
    if (g.isEmpty(i)) return 0;
    used += scale;
    const result = applyDamage(site, i, power * scale, scale === 1 ? src :
      { ...src, armorPiercePct: src.armorPiercePct * scale });
    if (echo && !result.destroyed && result.dealt) queueEcho(i, scale);
    return result.overflow;
  };
  let recorded = false, impacted = false;
  const pulse = (pos: Vec3, normal: Vec3, radius: number, depth?: number, stun?: number) =>
  {
    const axis = wild && depth ? Math.max(0,Math.min(depth,(wild.pos.x-pos.x)*normal.x+(wild.pos.y-pos.y)*normal.y+(wild.pos.z-pos.z)*normal.z)) : 0;
    const hit = !!wild && distance(wild.pos,offset(pos,normal,axis)) <= radius+3;
    if (!recorded) eco?.cast(id,pos,radius,power,stun ?? 0,hit);
    else if (hit && !impacted && wild) eco?.impact(wild,power,id,stun);
    recorded = true;
    impacted ||= hit;
    bus.emit('cosmic:pulse', { toolId: id, pos, normal, radius, depth, stun });
  };
  const blast = (pos: Vec3, normal: Vec3, r: number, scale = 1) => {
    g.forEachInSphere(pos.x, pos.y, pos.z, r, i => hit(i, scale));
    pulse(pos, normal, r);
  };
  // In sparse fields most of a sweep crosses empty space. Couple spare energy
  // into nearby fragments, with a finite reach and per-block concentration limit.
  const sweep = (center: Vec3, capacity: number) => {
    if (used >= capacity) return;
    const near: number[] = [];
    g.forEachInSphere(center.x, center.y, center.z, 14, i => {
      if (g.flags[i] & FLAG_EXPOSED) near.push(i);
    });
    if (!near.length) return;
    const scale = Math.min(id === 'vacuum_collapse_post' ? 24 : 12, (capacity - used) / near.length);
    for (const i of near) hit(i, scale);
  };
  return { stat, hit, pulse, blast, g, src, sweep };
}

export function excavate(ctx: ToolContext, p: PickResult) {
  const { stat, g, hit, pulse, sweep } = strike(ctx, 'stellar_excavator');
  const r = stat('aoeRadius'), depth = stat('sliceThickness'), dir = ray(ctx, p);
  const center = (p.entityId !== undefined ? p.point : g.worldOf(p.index));
  g.forEachInCylinder(offset(center, dir, -.49), dir, r, depth, i => hit(i));
  sweep(center, 92);
  pulse(center, dir, r, depth);
  return true;
}

export function lance(ctx: ToolContext, p: PickResult) {
  const { stat, g, hit, blast, pulse, sweep } = strike(ctx, 'nova_lance');
  const dir = ray(ctx, p), origin = offset((p.entityId !== undefined ? p.point : g.worldOf(p.index)), dir, -.5);
  const depth = stat('depth'), r = stat('beamRadius');
  const contacts: Vec3[] = [];
  g.forEachInCylinder(origin, dir, r, depth, i => { if (g.isEmpty(i)) return; contacts.push(g.worldOf(i)); hit(i); });
  if (!contacts.length) {
    if (p.entityId === undefined) return false;
    pulse(origin,dir,r,depth);
    return true;
  }
  contacts.sort((a, b) => distance(origin, a) - distance(origin, b));
  const nodes = ctx.site.meta.bodies.filter(b => b.role === 'planet' && contacts.some(c => distance(c, b.center) <= b.radius));
  pulse(origin, dir, r, depth);
  const n = Math.min(contacts.length, stat('detonations'));
  for (let i = 0; i < n; i++) {
    const center = contacts[Math.floor((contacts.length - 1) * i / Math.max(1, n - 1))];
    blast(center, dir, 5, i === n - 1 ? 1 + nodes.length * .35 : 1);
  }
  sweep(origin, 460);
  return true;
}

export function hammer(ctx: ToolContext, p: PickResult, held = Infinity) {
  const charge = requireToolStat('crunch_hammer', 'chargeSec', ctx.levels);
  const perfect = Math.abs(held - charge) <= .18, ratio = Math.min(1, held / charge);
  const power = (.2 + .8 * ratio) * (perfect ? 1 + requireToolStat('crunch_hammer', 'perfectBonusPct', ctx.levels) : 1);
  const { stat, g, hit, pulse, src, sweep } = strike(ctx, 'crunch_hammer', power);
  const r = stat('aoeRadius') * (.4 + .6 * ratio), center = (p.entityId !== undefined ? p.point : g.worldOf(p.index));
  let overflow = 0;
  const shell: number[] = [];
  g.forEachInSphere(center.x, center.y, center.z, r + stat('carryShell'), (i, d) => {
    if (g.isEmpty(i)) return;
    if (d <= r) overflow += hit(i);
    else shell.push(i);
  });
  if (overflow) {
    const carry = { ...src, carry: true, armorPiercePct: 0 };
    for (const i of shell) applyDamage(ctx.site, i, overflow / shell.length, carry, 1);
  }
  sweep(center, 230 * ratio);
  pulse(center, p.normal, r, undefined, perfect ? 2 : 0);
  return true;
}

export function focusDevice(ctx: ToolContext, e: Device) {
  const p = e.progress!, now = ctx.site.elapsedSec;
  if (p.readyAt <= now) {
    ctx.entities.ecology?.focus();
    p.readyAt = now + 6;
    p.focusUntil = now + 4;
    if (e.kind === 'quasar_rig' && p.pressure) {
      strike(ctx, e.kind, p.free ? 1 : .5).blast(e.pos, e.up, 6, 1 + p.pressure);
      p.pressure = 0;
    }
  }
  p.relocateAt = p.advance = 0;
}

function reanchor(ctx: ToolContext, e: Device) {
  const { site } = ctx, g = site.grid, p = e.progress!;
  let i = g.nearestExposed(e.pos, () => true, g.size * 2, true);
  if (i < 0) return;
  if (e.kind === 'quasar_rig') {
    // Sample surface columns, including disconnected islands.
    let thickest = 0;
    for (let a = 0; a < g.activeCount; a += Math.ceil(g.activeCount / 64)) {
      const j = g.active[a];
      if (!(g.flags[j] & FLAG_EXPOSED)) continue;
      const start = g.worldOf(j), axis = direction(start, site.gravityCenterAt(start));
      let n = 0;
      for (let d = 1; d <= 20; d++) {
        const v = offset(start, axis, d);
        if (!g.isEmpty(g.voxelAtWorld(v.x, v.y, v.z))) n++;
      }
      if (n > thickest) { thickest = n; i = j; }
    }
  }
  e.supportIndex = i;
  e.pos = g.worldOf(i);
  e.up = direction(site.gravityCenterAt(e.pos), e.pos);
  if (!Math.hypot(e.up.x, e.up.y, e.up.z)) e.up.y = 1;
  p.advance = p.pressure = p.relocateAt = 0;
}

export function runCosmicDevice(ctx: ToolContext, e: Device, dt: number) {
  const p = e.progress!, { site, levels } = ctx, now = site.elapsedSec, id = e.kind;
  if (p.relocateAt && now >= p.relocateAt) reanchor(ctx, e);
  if (id === 'heat_death_executor') {
    if (!p.relocateAt && site.grid.isEmpty(e.supportIndex)) p.relocateAt = now + .8;
    return;
  }
  if (id !== 'von_neumann_union' && id !== 'quasar_rig' && id !== 'vacuum_collapse_post') return;
  p.charge += dt * (ctx.entities.ecology?.deviceSpeed(e) ?? 1) * (now < p.focusUntil ? 2 : 1);
  const interval = requireToolStat(id, 'pulseIntervalSec', levels);
  if (p.charge + 1e-8 < interval) return;
  p.charge -= interval;
  p.pulses++;
  const { stat, g, hit, blast, pulse, sweep } = strike(ctx, id, p.free ? 1 : .5);
  const pos = { ...e.pos }, up = { ...e.up };
  if (id === 'von_neumann_union') {
    const count = stat('droneCount') + Math.min(10, Math.floor(p.mined / 400));
    const targets: number[] = [];
    g.forEachInSphere(pos.x, pos.y, pos.z, 12, i => { if (g.flags[i] & FLAG_EXPOSED) targets.push(i); });
    if (!targets.length) { reanchor(ctx, e); return; }
    const before = g.activeCount;
    targets.sort((a,b) => distance(pos, g.worldOf(a)) - distance(pos, g.worldOf(b)));
    const r = stat('aoeRadius');
    for (const i of targets.slice(0, count)) {
      const v = g.worldOf(i);
      g.forEachInSphere(v.x, v.y, v.z, r, j => hit(j));
    }
    sweep(pos, 47);
    p.mined += before - g.activeCount;
    pulse(pos, up, r);
    if (g.isEmpty(e.supportIndex)) reanchor(ctx, e);
  } else if (id === 'quasar_rig') {
    const axis = { x: -up.x, y: -up.y, z: -up.z }, step = stat('advance');
    const start = offset(pos, axis, p.advance - .5);
    let contacts = 0;
    g.forEachInCylinder(start, axis, stat('shaftRadius'), step, i => { if (!g.isEmpty(i)) { contacts++; hit(i); } });
    pulse(start, axis, stat('shaftRadius'), step);
    sweep(start, 173);
    p.advance += step;
    p.pressure = Math.min(stat('pressureMaxPct'), p.pressure + .1);
    if (p.pulses % 4 === 0) blast(offset(pos, axis, p.advance), axis, 6, 1 + p.pressure);
    // A focused rig can pulse every .75s. A second miss must not defer its pending move.
    if (!p.relocateAt && (!contacts || p.advance >= g.size * 2)) p.relocateAt = now + .8;
  } else {
    const r = stat('aoeRadius'), waves: number[][] = Array.from({length: 8}, () => []);
    const times = overlap.get(site) ?? new Map<number, { time: number; id: number }>();
    overlap.set(site, times);
    g.forEachInSphere(pos.x, pos.y, pos.z, r, (i, d) => { if (!g.isEmpty(i)) waves[Math.min(7, Math.floor(8 * d / r))].push(i); });
    pulse(pos, up, r, undefined, stat('stunSec'));
    waves.forEach((wave, n) => ctx.later(.06 * n, () => {
      for (const i of wave) {
        if (g.isEmpty(i)) continue;
        const prev = times.get(i);
        hit(i, prev && prev.id !== e.id && site.elapsedSec - prev.time <= 1 ? 1.5 : 1);
        if (g.isEmpty(i)) times.delete(i);
        else times.set(i, { time: site.elapsedSec, id: e.id });
      }
    }));
    ctx.later(.43, () => sweep(pos, 1200));
    p.relocateAt = now + .8;
  }
}

export function menagerie(ctx: ToolContext, p: PickResult) {
  if (ctx.abductionMode === 'deploy') return ctx.entities.deploy(ctx.selectedBayKey,p.point);
  return ctx.entities.ecology?.tether(p.point,p.entityId) ?? false;
}
