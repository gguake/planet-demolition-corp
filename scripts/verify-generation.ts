import { CELESTIAL_BODIES, estimateBody, createExpansionSampler, getBodyHpScale, getVoxelMaxHp } from '../src/data/index.ts';
import { generateBody } from '../src/world/BodyGenerator.ts';

const args = (globalThis as { process?: { argv: string[] } }).process?.argv ?? [];
const seeds = args.slice(2).map(Number);
if (!seeds.length) seeds.push(42, 0, 1, 2);
if (CELESTIAL_BODIES.length !== 41) throw new Error('Expected 41 celestial templates');
let failures = 0;
for (const seed of seeds) {
  for (const template of CELESTIAL_BODIES) {
    const { grid, meta } = generateBody(template, seed);
    const estimate = estimateBody(template);
    const structure = template.structure;
    if (structure.kind === 'cluster' || structure.kind === 'filament' || structure.kind === 'shell_anomaly') {
      const sample = createExpansionSampler(structure, template.gridSize);
      let frozenHp = 0;
      for (let i = 0; i < grid.material.length; i++) {
        const { x, y, z } = grid.worldOf(i), cell = sample(x, y, z), m = grid.materialDef(i);
        if ((!m && cell?.coverage === 1) || (m && !cell?.materials.some(entry => entry.material === m.id)))
          throw new Error(template.id + ': invalid placement at ' + [x, y, z]);
        if (m) frozenHp += getVoxelMaxHp(m, true, getBodyHpScale(template));
      }
      if (Math.abs(frozenHp / estimate.totalHp - 1) > 0.15) throw new Error(template.id + ': frozen HP');
      if (structure.kind === 'cluster') {
        if (meta.bodies.length !== structure.nodeCount || meta.bodies.some((node, i) =>
          node.id !== 'node_' + i || node.role !== 'planet' ||
          grid.isEmpty(grid.voxelAtWorld(node.center.x, node.center.y, node.center.z))))
          throw new Error(template.id + ': missing cluster core');
      } else if (meta.bodies.length !== 1 || meta.bodies[0].id !== template.id || meta.bodies[0].radius !== grid.center * 0.78)
        throw new Error(template.id + ': main body');
      const signature = template.tier === 7 ? 'icm_plasma' : template.tier === 8 ? 'axion_mist' :
        template.tier === 9 ? 'higgs_condensate' : 'primordial_singularity';
      if (!grid.countMaterial(signature)) throw new Error(template.id + ': missing ' + signature);
    }
    const actual = grid.material.reduce((n, code) => n + Number(code !== 0), 0);
    const error = (actual - estimate.voxelCount) / estimate.voxelCount;
    console.log([seed, template.id, estimate.voxelCount, actual, (error * 100).toFixed(2) + '%'].join('\t'));
    if (Math.abs(error) > 0.15 || actual !== meta.initialVoxelCount) failures++;
    for (const [material, expected] of Object.entries(estimate.byMaterial)) {
      const count = meta.compositionByMaterial[material as keyof typeof estimate.byMaterial] ?? 0;
      if (expected > 50 && Math.abs(count - expected) > 0.3 * expected) {
        console.error(template.id, seed, material, 'expected', expected, 'generated', count);
        failures++;
      }
    }
  }
}
if (failures) throw new Error(failures + ' generation checks failed');
console.log('PASS ' + CELESTIAL_BODIES.length + ' templates × ' + seeds.length + ' seeds');
