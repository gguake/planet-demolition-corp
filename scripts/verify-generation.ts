import { COSMIC_REFERENCE } from '../src/data/cosmicReference.ts';
import {
  CELESTIAL_BODIES,
  FEATURE_BY_ID,
  type SystemFeatureId,
  instantiateTemplate,
  buildBlueprint,
  estimateBody,
  getVoxelMaxHp,
  referenceBlueprint,
} from '../src/data/index.ts';
import { generateBody } from '../src/world/BodyGenerator.ts';
import { BRICK_CELLS, FLAG_EXPOSED, VoxelGrid } from '../src/world/VoxelGrid.ts';

function assert(value: unknown, message = 'sparse grid invariant failed'): asserts value {
  if (!value) throw new Error(message);
}

// A small dense oracle covers corners, apron cells, brick seams and a partial last brick.
function checkSparseGrid() {
  const dense = new VoxelGrid(35);
  const keys = [dense.index(0, 0, 0), dense.index(7, 8, 7), dense.index(34, 34, 34)];
  const sparse = new VoxelGrid(dense.size, keys);
  const reversed = new VoxelGrid(dense.size, [...keys].reverse());
  assert(sparse.capacity === sparse.brickCount * BRICK_CELLS);
  assert(sparse.index(24, 24, 24) === -1);
  assert(sparse.voxelAtWorld(7, 7, 7) === -1);
  assert(sparse.isEmpty(-1));
  sparse.set(-1, 'regolith', 1);
  assert(sparse.activeCount === 0);
  for (const key of keys) {
    assert(sparse.fromLatticeKey(key) >= 0);
    dense.forEachNeighbor(key, n => assert(sparse.fromLatticeKey(n) >= 0, 'missing apron'));
  }
  for (let key = 0; key < dense.capacity; key++) {
    const slot = sparse.fromLatticeKey(key);
    if (slot < 0) continue;
    assert(reversed.fromLatticeKey(key) === slot);
    assert(sparse.latticeKey(slot) === key);
    const { i, j, k } = sparse.coords(slot);
    assert(dense.index(i, j, k) === key);
    const expected: number[] = [], actual: number[] = [];
    dense.forEachNeighbor(key, n => {
      if (sparse.fromLatticeKey(n) >= 0) expected.push(n);
    });
    sparse.forEachNeighbor(slot, n => actual.push(sparse.latticeKey(n)));
    assert(actual.join() === expected.join(), 'neighbor mismatch at ' + key);
  }
}
checkSparseGrid();

const args = (globalThis as { process?: { argv: string[] } }).process?.argv ?? [];
const seeds = args.slice(2).map(Number);
if (!seeds.length) seeds.push(42, 0, 1, 2);
let failures = 0;
const fail = (...m: unknown[]) => {
  console.error(...m);
  failures++;
};
for (const base of CELESTIAL_BODIES) {
  const s = base.structure;
  let count = 0;
  let worstN = 0,
    worstHp = 0,
    minHorizon = Infinity;
  for (const seed of seeds) {
    const template = instantiateTemplate(base, seed),
      estimate = estimateBody(base, seed);
    count += estimate.voxelCount;
    const { grid, meta } = generateBody(base, seed);
    if (s.kind === 'star_system') {
      const label = base.id + '/' + seed;
      assert(grid.sparse && grid.size === (base.tier === 4 ? 177 : 225), label);
      assert(grid.capacity <= 400_000, label + ' capacity ' + grid.capacity);
      assert(grid.index(0, 0, 0) === -1, label);
      const slotOf = (id: string) => FEATURE_BY_ID[id as SystemFeatureId]?.slot;
      const landmarks = meta.zones.filter(z => z.kind === 'star' || z.kind === 'planet' ||
        ['planet', 'orbit', 'trojan'].includes(slotOf(z.id)));
      const counts = new Uint32Array(meta.zones.length + 1);
      for (const slot of grid.active.subarray(0, grid.activeCount)) {
        const { i, j, k } = grid.coords(slot);
        assert(grid.index(i, j, k) === slot, label);
        assert(grid.fromLatticeKey(grid.latticeKey(slot)) === slot, label);
        const zone = meta.zoneOf[slot];
        assert(zone > 0 && zone <= meta.zones.length, label + ' missing zone at ' + slot);
        const z = meta.zones[zone - 1];
        if (z.kind === 'belt' || slotOf(z.id) === 'outer') {
          const p = grid.worldOf(slot);
          for (const { center, radius, id } of landmarks) {
            const d = Math.hypot(p.x - center.x, p.y - center.y, p.z - center.z);
            assert(d >= radius + 3, label + ' ' + z.id + ' encroaches on ' + id);
          }
        }
        counts[zone]++;
      }
      assert(counts.every((count, z) => count === meta.zoneInitial[z]), label + ' zone totals');
    } else if (base.tier >= 6) {
      assert(grid.sparse && grid.capacity <= 700_000, base.id + ' slots ' + grid.capacity);
      assert(grid.flags.filter(f => f & FLAG_EXPOSED).length <= 56000, base.id + ' exposure');
      assert(meta.navAnchors.length === 24 && new Set(meta.navAnchors).size === 24, base.id + ' anchors');
      const goal = [27000,35000,44000,54000,68000][base.tier - 6];
      assert(grid.activeCount > 24300 && Math.abs(grid.activeCount / goal - 1) <= .1, base.id + ' occupancy ' + grid.activeCount);
      if (seed === 0) assert(JSON.stringify(meta.compositionByMaterial) === JSON.stringify(COSMIC_REFERENCE[base.id]), base.id + ' reference');
    } else assert(!grid.sparse, base.id);
    let n = 0,
      hp = 0,
      horizon = 0;
    for (let i = 0; i < grid.material.length; i++) {
      const m = grid.materialDef(i);
      if (!m) continue;
      n++;
      hp += getVoxelMaxHp(m, true, template.hpScale);
      if (m.id === 'event_horizon' && grid.flags[i] & FLAG_EXPOSED) horizon++;
    }
    worstN = Math.max(worstN, Math.abs(n / estimate.voxelCount - 1));
    worstHp = Math.max(worstHp, Math.abs(hp / estimate.totalHp - 1));
    minHorizon = Math.min(minHorizon, horizon);
    if (n !== meta.initialVoxelCount) fail(template.id, seed, 'count');
    if (base.id === 'asteroid_c' && Math.abs(hp - 1537) > 1e-8) fail(base.id, seed, 'starter HP', hp);
    for (const [id, expected] of Object.entries(estimate.byMaterial)) {
      const got = meta.compositionByMaterial[id as keyof typeof meta.compositionByMaterial] ?? 0;
      if (expected > 50 && Math.abs(got - expected) > 0.3 * expected)
        fail(template.id, seed, id, 'expected', expected, 'generated', got);
    }
    if (s.kind === 'galaxy' && !horizon) fail(template.id, seed, 'buried event horizon');
    if (s.kind !== 'single' && s.kind !== 'star_system') {
      const plan = buildBlueprint(s.shape, s.shapeSize, seed, undefined, template.latticeScale),
        at = new Map(Array.from(plan.cells, (c, k) => [c, k] as const));
      for (let i = 0; i < grid.material.length; i++) {
        const k = at.get(grid.latticeKey(i)),
          m = grid.materialDef(i);
        if (
          (m && (k === undefined || !plan.mixes[plan.mix[k]].some((e) => e.material === m.id))) ||
          (!m && k !== undefined && plan.coverage[k] === 1)
        ) {
          fail(template.id, seed, 'invalid placement', i);
          break;
        }
      }
      for (const b of plan.nodes)
        if (grid.isEmpty(grid.voxelAtWorld(b.center.x, b.center.y, b.center.z)))
          fail(template.id, seed, 'missing node', b.id);
      if (referenceBlueprint(s.shape, s.shapeSize, template.latticeScale) !== referenceBlueprint(s.shape, s.shapeSize, template.latticeScale))
        fail('uncached reference');
    }
  }
  if (worstN >= 0.05 || worstHp >= 0.05) fail(base.id, 'deviation ≥ 5%', { worstN, worstHp });
  console.log(
    base.id.padEnd(30),
    String(Math.round(count / seeds.length)).padStart(6),
    (100 * worstN).toFixed(2) + '%',
    (100 * worstHp).toFixed(2) + '%',
    s.kind === 'galaxy' ? 'horizon≥' + minHorizon : '',
  );
}
if (failures) throw new Error(failures + ' generation checks failed');
console.log('PASS ' + CELESTIAL_BODIES.length + ' × ' + seeds.length);
