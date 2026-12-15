import { Game } from '../src/core/Game.ts';
import { CELESTIAL_BODIES, GATE_TOOLS, isCosmicDevice } from '../src/data/index.ts';
import { FLAG_EXPOSED } from '../src/world/VoxelGrid.ts';
import { direction, offset } from '../src/world/Surface.ts';
import type { PickResult } from '../src/world/Picking.ts';

const seeds = [42, 7, 99];
const galaxies = CELESTIAL_BODIES.filter(body => body.tier === 6);

function clearTime(body: typeof galaxies[number], id: typeof GATE_TOOLS[number], seed: number) {
  const game = new Game();
  game.setLicenseLevel(11);
  game.state.cosmicTools = [id];
  game.state.credits = 0;
  if (!game.startContract(body.id, seed, []) || game.tools.selected !== id) throw Error('access ' + id);
  const ctx = game.getToolContext()!, { site, entities } = ctx, g = site.grid;
  const dt = .1;
  let pick: PickResult | null = null, cursor = 0, stalled = 0, last = g.activeCount;
  let tick = 0;
  for (; !site.isComplete(); tick++) {
    if (tick > 500000 || stalled > 3000) throw Error([body.id, id, seed, g.activeCount, site.progress(), site.eventHorizonRemaining()].join(' '));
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
  return tick * dt;
}

function mean(times: number[]) {
  return times.reduce((a, b) => a + b, 0) / times.length;
}

export function verifyZeroCredit() {
  if (galaxies.length !== 4 || GATE_TOOLS.length !== 6) throw Error('expected 24 galaxy/starter combinations');
  const failures: string[] = [];
  console.log('0 Cr · seconds by starter:', GATE_TOOLS.join(' / '));
  for (const body of galaxies) {
    const runs = seeds.map(seed => GATE_TOOLS.map(id => clearTime(body, id, seed)));
    // Compare the six starter means, retaining full precision for both limits.
    const means = GATE_TOOLS.map((_, i) => mean(runs.map(times => times[i])));
    function report(label: string, times: number[]) {
      const worst = Math.max(...times), spread = worst / Math.min(...times);
      console.log(body.id, label, times.map(t => t.toFixed(2)).join(' / '),
        'worst', worst.toFixed(2), 's · spread', spread.toFixed(4));
      return { worst, spread };
    }
    runs.forEach((times, i) => report('seed ' + seeds[i], times));
    const { worst, spread } = report('mean', means);
    if (!(spread <= 1.35 && worst <= 600)) failures.push(body.id + ' spread ' + spread + ' worst ' + worst);
  }
  if (failures.length) throw Error(failures.join('\n'));
  console.log('PASS 24/24 zero-credit sites × ' + seeds.length + ' seeds');
}

if ((import.meta as ImportMeta & { main?: boolean }).main) verifyZeroCredit();
