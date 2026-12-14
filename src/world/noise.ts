import { hashInt } from '../core/rng.ts';

function lattice(seed: number, x: number, y: number, z: number): number {
  return hashInt(seed ^ Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791)) / 4294967296;
}

const smooth = (t: number) => t * t * (3 - 2 * t);
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

/** Continuous seeded value noise, centered on zero. */
export function noise3(seed: number, x: number, y: number, z: number): number {
  const i = Math.floor(x),
    j = Math.floor(y),
    k = Math.floor(z);
  const u = smooth(x - i),
    v = smooth(y - j),
    w = smooth(z - k);
  function row(dy: number, dz: number) {
    return mix(lattice(seed, i, j + dy, k + dz), lattice(seed, i + 1, j + dy, k + dz), u);
  }
  return 2 * mix(mix(row(0, 0), row(1, 0), v), mix(row(0, 1), row(1, 1), v), w) - 1;
}

export function fbm(seed: number, x: number, y: number, z: number, octaves = 3): number {
  let value = 0,
    weight = 1,
    total = 0;
  for (let i = 0; i < octaves; i++) {
    value += weight * noise3(seed + i, x, y, z);
    total += weight;
    weight *= 0.5;
    x *= 2;
    y *= 2;
    z *= 2;
  }
  return value / total;
}
