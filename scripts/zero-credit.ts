import { Game } from '../src/core/Game.ts';
import { CELESTIAL_BODIES, GATE_TOOLS, isCosmicDevice } from '../src/data/index.ts';
import { FLAG_EXPOSED } from '../src/world/VoxelGrid.ts';
import { direction, offset } from '../src/world/Surface.ts';
import type { PickResult } from '../src/world/Picking.ts';

export function verifyZeroCredit() {
  let cases = 0;
  const byBody = new Map<string,number[]>();
  for (const id of GATE_TOOLS) {
    const times = [];
    for (const body of CELESTIAL_BODIES.filter(t => t.tier === 6)) {
      const game = new Game();
      game.setLicenseLevel(11);
      game.state.cosmicTools = [id];
      game.state.credits = 0;
      if (!game.startContract(body.id, 42, []) || game.tools.selected !== id) throw Error('access ' + id);
      const ctx = game.getToolContext()!, { site, entities } = ctx, g = site.grid;
      const dt = .1;
      let pick: PickResult | null = null, cursor = 0, stalled = 0, last = g.activeCount;
      for (let tick = 0; !site.isComplete(); tick++) {
        if (tick > 500000 || stalled > 3000) throw Error([body.id, id, g.activeCount, site.progress(), site.eventHorizonRemaining()].join(' '));
        if (!pick || g.isEmpty(pick.index)) {
          let i = -1;
          for (let j = 0; j < g.activeCount; j++) {
            cursor %= g.activeCount;
            i = g.active[cursor];
            if (g.flags[i] & FLAG_EXPOSED) break;
            cursor++;
          }
          if (i < 0 || !(g.flags[i] & FLAG_EXPOSED)) throw Error('no surface');
          const point = g.worldOf(i), normal = direction(site.gravityCenterAt(point), point);
          if (!Math.hypot(normal.x, normal.y, normal.z)) normal.y = 1;
          ctx.camera.origin = offset(point, normal, 100);
          pick = { index: i, ...g.coords(i), normal, point, hitPoint: point,
            adjacentIndex: -1, adjacentCoords: g.coords(i), isUnfrozenGas: g.isUnfrozenGas(i) };
        }
        if (!tick || isCosmicDevice(id) && tick % 60 === 0) {
          if (!game.tools.pointerDown(pick)) throw Error('failed deployment ' + id);
        }
        site.elapsedSec += dt;
        game.tools.update(ctx, dt, pick);
        entities.update(ctx, dt);
        stalled = g.activeCount === last ? stalled + 1 : 0;
        last = g.activeCount;
      }
      if (site.tally.consumableSpend || Object.keys(game.state.upgradeLevels).length || site.eventHorizonRemaining())
        throw Error('zero-credit violation ' + id);
      game.completeContract();
      if (!game.receipt || game.receipt.net <= 0) throw Error('settlement ' + id);
      times.push(Math.round(site.elapsedSec));
      const results = byBody.get(body.id) ?? [];
      results.push(site.elapsedSec);
      byBody.set(body.id,results);
      cases++;
    }
    console.log('0 Cr', id, times.join(' / '), 's');
  }
  if (cases !== 24) throw Error('expected 24 runs');
  for (const [body,times] of byBody) {
    const spread = Math.max(...times) / Math.min(...times);
    if (times.length !== 6 || spread > 1.35) throw Error(body+' starter spread '+spread);
    console.log(body,'slowest / fastest',spread.toFixed(3));
  }
  console.log('PASS 24/24 zero-credit sites');
}

if ((import.meta as ImportMeta & { main?: boolean }).main) verifyZeroCredit();
