import { ray, stats } from './context.ts';
import type { Action } from './context.ts';
import { source } from './mining.ts';
import { areaDamage } from '../../world/damage.ts';

export const dimensional_slicer: Action = (ctx, pick) => {
  const { site } = ctx;
  const n = ray(ctx, pick), p = pick.point;
  const stat = stats(ctx, 'dimensional_slicer');
  const thickness = stat('sliceThickness'), power = stat('power');
  const damage = areaDamage(site, p, source(site, 'dimensional_slicer'));
  for (let i = 0; i < site.grid.material.length; i++) {
    if (site.grid.isEmpty(i)) continue;
    const w = site.grid.worldOf(i);
    if (Math.abs((w.x - p.x) * n.x + (w.y - p.y) * n.y + (w.z - p.z) * n.z) <= thickness / 2)
      damage(i, power);
  }
  ctx.bus.emit('slicer:cut', { pos: p, normal: n, thickness });
  return true;
};
