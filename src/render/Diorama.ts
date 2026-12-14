import * as THREE from 'three';

/** Radial alpha falloff, shared by the star corona and contact decals. */
export function radialTexture(stops: readonly [number, number][]) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  const gradient = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  for (const [radius, alpha] of stops) gradient.addColorStop(radius, 'rgba(255,255,255,' + alpha + ')');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(canvas);
}

export function orbitGeometry(radius: number) {
  const points = Array.from({ length: 96 }, (_, i) => {
    const angle = (2 * Math.PI * i) / 96;
    return new THREE.Vector3(radius * Math.cos(angle), radius * Math.sin(angle), 0);
  });
  return new THREE.BufferGeometry().setFromPoints(points);
}
