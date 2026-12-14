import * as THREE from 'three';
import {
  BYPASS_PREVIEW_SEC,
  CRUSHER_IMPLOSION_SEC,
  formatCredits,
  getMaterial,
  requireToolStat,
} from '../data/index.ts';
import type { MaterialId, ToolId } from '../data/index.ts';
import type { GameEvents } from '../core/EventBus.ts';
import type { Vec3 } from '../core/rng.ts';
import { corridorAxes, FLAG_EXPOSED, FLAG_FROZEN } from '../world/VoxelGrid.ts';
import type { Site } from '../world/Site.ts';
import { drillCylinder, laserCylinder } from '../tools/actions/mining.ts';
import type { CylinderArea } from '../tools/actions/mining.ts';
import type { AssetLoader } from './AssetLoader.ts';
import { orbitGeometry, radialTexture } from './Diorama.ts';
import type { PickResult } from './Picking.ts';

type BeamKind = 'orbital_laser' | 'abduction_beam' | 'hyperspace_bypass';
type DebrisKind = 'paper' | 'chunk' | 'shard' | 'spark' | 'puff';
export type Footprint =
  | { kind: 'sphere'; radius: number }
  | { kind: 'cylinder'; radius: number; depth: number; direction: Vec3 };
interface Particle {
  kind: DebrisKind;
  p: THREE.Vector3;
  v: THREE.Vector3;
  rot: THREE.Euler;
  spin: THREE.Vector3;
  life: number;
  maxLife: number;
  size: number;
  gravity: number;
  drag: number;
  grow: number;
  swirl: number;
  color: THREE.Color;
}
interface SpawnOpts {
  kind?: DebrisKind;
  speed?: number;
  life?: number;
  size?: number;
  gravity?: number;
  drag?: number;
  grow?: number;
  swirl?: number;
  jitter?: number;
}
interface FloatingLabel {
  node: HTMLSpanElement;
  x: number;
  y: number;
  samples: number;
  life: number;
  value: number;
  region: string;
}
const up = new THREE.Vector3(0, 1, 0);
const zAxis = new THREE.Vector3(0, 0, 1);
const maxParticles = 640;
const maxRangeOutlines = 256;
const rangeHalf = 1.028 / 2;
const cubeEdgeOffsets = (() => {
  const h = rangeHalf;
  // 12 cube edges = 24 vertices (72 floats)
  return new Float32Array([
    -h, -h, -h,  h, -h, -h,   h, -h, -h,  h,  h, -h,   h,  h, -h, -h,  h, -h,  -h,  h, -h, -h, -h, -h,
    -h, -h,  h,  h, -h,  h,   h, -h,  h,  h,  h,  h,   h,  h,  h, -h,  h,  h,  -h,  h,  h, -h, -h,  h,
    -h, -h, -h, -h, -h,  h,   h, -h, -h,  h, -h,  h,   h,  h, -h,  h,  h,  h,  -h,  h, -h, -h,  h,  h,
  ]);
})();

export class Effects {
  readonly group = new THREE.Group();
  private barge: THREE.Object3D;
  private shredder: THREE.Object3D;
  private shredderTime = 0;
  private shredderMaterials: THREE.Material[] = [];
  private shredderTarget = new THREE.Vector3();
  private lastCritical = -Infinity;
  drawerInset = 0;
  private buoy: THREE.Object3D;
  private lamp = new THREE.Mesh(
    new THREE.SphereGeometry(0.13, 8, 6),
    new THREE.MeshBasicMaterial({ color: 0xff5950 }),
  );
  private face = new THREE.Mesh(new THREE.PlaneGeometry(0.99, 0.99), this.beamMaterial(0xffedaa, 0.14));
  private coronaMap = radialTexture([
    [0, 0.65],
    [0.62, 0.78],
    [0.74, 0.62],
    [0.86, 0.18],
    [1, 0],
  ]);
  private corona = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: this.coronaMap, blending: THREE.AdditiveBlending, depthWrite: false }),
  );
  private guides = new THREE.Group();
  private guideMat = new THREE.LineBasicMaterial({
    color: 0xa5bdde,
    transparent: true,
    opacity: 0.19,
    depthWrite: false,
  });
  private roadTexture = this.roadStripes();
  private singularity = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 12),
    new THREE.MeshBasicMaterial({ color: 0x170c27 }));
  private collapseTime = 0;
  private shake = 0;
  private hotPlasma = 0;
  private initialPlasma = 0;
  private reducedMotion = false;
  private box = new THREE.LineSegments(
    new THREE.EdgesGeometry(new THREE.BoxGeometry(1.035, 1.035, 1.035)),
    new THREE.LineBasicMaterial({ color: 0xffedaa }),
  );
  private rangePositions = new Float32Array(maxRangeOutlines * 24 * 3);
  private rangeMat = new THREE.LineBasicMaterial({
    color: 0x84ece4,
    transparent: true,
    opacity: 0.72,
    depthWrite: false,
  });
  private rangeLines = (() => {
    const geo = new THREE.BufferGeometry();
    const attr = new THREE.BufferAttribute(this.rangePositions, 3);
    attr.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('position', attr);
    geo.setDrawRange(0, 0);
    const lines = new THREE.LineSegments(geo, this.rangeMat);
    lines.frustumCulled = false;
    lines.visible = false;
    return lines;
  })();
  private rangeCacheKey = '';
  private ghost = new THREE.MeshBasicMaterial({
    color: 0x84ece4,
    transparent: true,
    opacity: 0.13,
    depthWrite: false,
  });
  private sphere = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 12), this.ghost);
  private cylinder = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 20), this.ghost);
  private previewRing = new THREE.Mesh(new THREE.TorusGeometry(1, 0.024, 6, 48), this.beamMaterial(0xa3eaf6, 0.85));
  private previewPlane = this.sliceDisc(0xc5a3ff, 0.13);
  private cutPlane = this.sliceDisc(0xffc6f0, 0.55);
  private cutTime = 0;
  private shredderRay = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.3, 1, 8), this.beamMaterial(0xe59bff, 0.72));
  private debrisPools: Record<DebrisKind, THREE.InstancedMesh> = {
    paper: new THREE.InstancedMesh(new THREE.BoxGeometry(0.9, 0.06, 1.3),
      new THREE.MeshBasicMaterial(), maxParticles),
    chunk: new THREE.InstancedMesh(
      new THREE.DodecahedronGeometry(0.56, 0),
      new THREE.MeshStandardMaterial({ roughness: 0.85, flatShading: true }),
      maxParticles,
    ),
    shard: new THREE.InstancedMesh(
      new THREE.OctahedronGeometry(0.55, 0),
      new THREE.MeshStandardMaterial({ roughness: 0.22, metalness: 0.36, flatShading: true }),
      maxParticles,
    ),
    spark: new THREE.InstancedMesh(
      new THREE.BoxGeometry(0.24, 0.24, 1.35),
      new THREE.MeshBasicMaterial({ toneMapped: false }),
      maxParticles,
    ),
    puff: new THREE.InstancedMesh(
      new THREE.IcosahedronGeometry(0.58, 0),
      new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.5, depthWrite: false }),
      maxParticles,
    ),
  };
  private particles: Particle[] = Array.from({ length: maxParticles }, () => ({
    kind: 'chunk',
    p: new THREE.Vector3(),
    v: new THREE.Vector3(),
    rot: new THREE.Euler(),
    spin: new THREE.Vector3(),
    life: 0,
    maxLife: 0.5,
    size: 0,
    gravity: 0,
    drag: 0,
    grow: 0,
    swirl: 0,
    color: new THREE.Color(),
  }));
  private active = 0;
  private burstBudget = 96;
  private transform = new THREE.Object3D();
  private outDir = new THREE.Vector3();
  private gravDir = new THREE.Vector3();
  private tanDir = new THREE.Vector3();
  private rings = Array.from({ length: 12 }, () => ({
    mesh: new THREE.Mesh(
      new THREE.TorusGeometry(1, 0.045, 5, 36),
      new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false }),
    ),
    left: 0,
    radius: 0,
    implosion: false,
  }));
  private beams = {
    orbital_laser: new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 10), this.beamMaterial(0xff9e63, 0.82)),
    abduction_beam: new THREE.Mesh(
      new THREE.CylinderGeometry(0.08, 1, 1, 18),
      this.beamMaterial(0x83ffd5, 0.35),
    ),
    hyperspace_bypass: new THREE.Mesh(
      new THREE.BoxGeometry(1, 1, 1),
      new THREE.MeshBasicMaterial({
        map: this.roadTexture,
        transparent: true,
        opacity: 0.89,
        depthWrite: false,
        color: 0xffeead,
      }),
    ),
  };
  private beamTimes: Record<BeamKind, number> = { orbital_laser: 0, abduction_beam: 0, hyperspace_bypass: 0 };
  private targets: Partial<Record<BeamKind, { point: Vec3; radius: number; direction: Vec3 }>> = {};
  private cleanup: Array<() => void> = [];
  private site: Site | null = null;
  private time = 0;
  private bypassUntil = 0;
  private vec = new THREE.Vector3();
  private axis = new THREE.Vector3();
  private across = new THREE.Vector3();
  private cameraDirection = new THREE.Vector3();
  private cameraOrigin = new THREE.Vector3();
  private selectedTool: ToolId = 'pickaxe';
  private orientation = new THREE.Matrix4();
  private overlay: HTMLDivElement;
  private labels: FloatingLabel[] = [];
  private project: (p: Vec3) => { x: number; y: number; visible: boolean };
  footprint: Footprint | null = null;

  constructor(
    assets: AssetLoader,
    parent: HTMLElement,
    project: (p: Vec3) => { x: number; y: number; visible: boolean },
  ) {
    this.project = project;
    this.overlay = document.createElement('div');
    this.overlay.style.cssText = 'position:fixed;inset:0;pointer-events:none;overflow:hidden;z-index:3';
    parent.appendChild(this.overlay);
    this.barge = assets.instantiate('demolition_barge');
    this.shredder = assets.instantiate('reality_shredder');
    this.shredder.traverse(part => {
      if (!(part instanceof THREE.Mesh)) return;
      const fadeMaterial = (m: THREE.Material) => {
        const copy = m.clone();
        copy.transparent = true;
        this.shredderMaterials.push(copy);
        return copy;
      };
      part.material = Array.isArray(part.material) ? part.material.map(fadeMaterial) : fadeMaterial(part.material);
    });
    this.group.add(this.singularity, this.shredder, this.shredderRay, this.previewRing, this.previewPlane, this.cutPlane);
    this.buoy = assets.instantiate('warning_buoy');
    const buoyBounds = new THREE.Box3().setFromObject(this.buoy);
    const road = this.beams.hyperspace_bypass;
    const rails = new THREE.InstancedMesh(
      new THREE.BoxGeometry(0.018, 1.2, 1),
      new THREE.MeshBasicMaterial({ color: 0xffe892, toneMapped: false }),
      2,
    );
    rails.setMatrixAt(0, new THREE.Matrix4().makeTranslation(-0.485, 0.35, 0));
    rails.setMatrixAt(1, new THREE.Matrix4().makeTranslation(0.485, 0.35, 0));
    road.add(rails);
    this.lamp.position.y = buoyBounds.max.y - 0.06;
    this.buoy.add(this.lamp);
    this.group.add(
      this.corona,
      this.guides,
      this.face,
      this.barge,
      this.box,
      this.rangeLines,
      this.sphere,
      this.cylinder,
      ...Object.values(this.debrisPools),
      ...Object.values(this.beams),
    );
    if (this.buoy) this.group.add(this.buoy);
    for (const pool of Object.values(this.debrisPools)) {
      pool.count = 0;
      pool.frustumCulled = false;
    }
    for (const r of this.rings) this.group.add(r.mesh);
    this.group.visible = false;
  }

  private roadStripes() {
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 64;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#594e52';
    ctx.fillRect(0, 0, 128, 64);
    ctx.fillStyle = '#ffdb72';
    ctx.fillRect(2, 0, 5, 64);
    ctx.fillRect(121, 0, 5, 64);
    ctx.fillStyle = '#ffe599';
    for (const x of [14, 105]) ctx.fillRect(x, 8, 6, 28);
    ctx.fillStyle = '#edbb53';
    for (const x of [9, 113])
      for (const y of [0, 32]) {
        ctx.beginPath();
        ctx.moveTo(x, y + 8);
        ctx.lineTo(x + 6, y);
        ctx.lineTo(x + 6, y + 11);
        ctx.lineTo(x, y + 19);
        ctx.fill();
      }
    ctx.strokeStyle = '#ffd45c';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(39, 16);
    ctx.lineTo(64, 42);
    ctx.lineTo(89, 16);
    ctx.stroke();
    const texture = new THREE.CanvasTexture(canvas);
    texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.y = 5;
    texture.colorSpace = THREE.SRGBColorSpace;
    return texture;
  }
  blocksPick(ray: THREE.Raycaster) {
    return ray.intersectObjects([this.barge, this.buoy], true).length > 0;
  }
  private beamMaterial(color: number, opacity: number) {
    return new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity,
      depthWrite: false,
      toneMapped: false,
    });
  }
  setSite(site: Site | null) {
    for (const off of this.cleanup.splice(0)) off();
    this.site = site;
    this.shake = 0;
    this.lastCritical = -Infinity;
    this.collapseTime = 0;
    this.singularity.visible = false;
    this.shredderTime = this.cutTime = 0;
    this.shredder.visible = this.shredderRay.visible = this.cutPlane.visible = false;
    this.initialPlasma = this.hotPlasma = 0;
    this.corona.visible = false;
    this.rangeLines.visible = false;
    this.rangeCacheKey = '';
    for (const line of this.guides.children) (line as THREE.LineLoop).geometry.dispose();
    this.guides.clear();
    this.group.visible = !!site;
    this.active = 0;
    for (const pool of Object.values(this.debrisPools)) pool.count = 0;
    for (const r of this.rings) {
      r.left = 0;
      r.mesh.visible = false;
    }
    for (const key of Object.keys(this.beams) as BeamKind[]) {
      this.beamTimes[key] = 0;
      this.beams[key].visible = false;
    }
    this.bypassUntil = 0;
    this.footprint = null;
    this.selectedTool = 'pickaxe';
    this.hover(null);
    for (const label of this.labels) label.node.remove();
    this.labels = [];
    if (!site) return;
    const { grid, bus } = site;
    const star = site.subBodies.find(
      (b) => b.role === 'star' || (b.role === 'main' && site.template.archetype === 'star'),
    );
    const plasma = new Map<number, boolean>();
    if (star) {
      this.corona.position.copy(star.center);
      this.corona.scale.setScalar(2.6 * star.radius);
      this.corona.material.color.set(
        site.template.paletteOverrides?.stellar_plasma?.emissiveHex ??
          getMaterial('stellar_plasma').emissiveHex!,
      );
      this.corona.renderOrder = -1;
      grid.forEachInSphere(star.center.x, star.center.y, star.center.z, star.radius + 1, (i) => {
        const id = grid.materialDef(i)?.id;
        if (id !== 'stellar_plasma' && id !== 'fusion_core_plasma') return;
        const hot = !(grid.flags[i] & FLAG_FROZEN);
        plasma.set(i, hot);
        this.hotPlasma += Number(hot);
      });
      this.initialPlasma = plasma.size;
    }
    if (site.template.structure.kind === 'star_system') {
      for (const b of site.subBodies.filter((b) => b.role === 'planet')) {
        const orbit = new THREE.LineLoop(
          orbitGeometry(Math.hypot(b.center.x, b.center.y, b.center.z)),
          this.guideMat,
        );
        orbit.rotation.x = Math.PI / 2 + (site.meta.beltPlaneTiltRad ?? 0);
        this.guides.add(orbit);
      }
    }
    this.cleanup.push(
      bus.on('tool:selected', ({ toolId }) => {
        this.selectedTool = toolId;
        if (toolId !== 'dimensional_slicer') {
          this.cutTime = 0;
          this.cutPlane.visible = this.previewPlane.visible = false;
        }
      }),
      bus.on('voxel:damaged', (e) => {
        if (this.reducedMotion) return;
        const m = grid.materialDef(e.index);
        if (!m) return;
        const p = grid.worldOf(e.index);
        this.burstMaterial(p, m.id, !!(grid.flags[e.index] & FLAG_FROZEN), true);
      }),
      bus.on('voxel:destroyed', (e) => {
        const p = grid.worldOf(e.index);
        this.burstMaterial(p, e.material, !!e.wasFrozen, false);
        if (e.credits) this.credit(p, e.credits);
      }),
      bus.on('seismic:pulse', ({ pos, radius }) => {
        this.pulseRing(pos, radius, 0xffb35e);
        this.burst(pos, 5, '#d0a986', { kind: 'puff', grow: 1.4 });
      }),
      bus.on('nanite:pulse', ({ pos, radius }) => {
        this.pulseRing(pos, radius, 0x9aeaa8, true);
        this.burst(pos, 8, '#bce9a2', { kind: 'spark', swirl: 8 });
      }),
      bus.on('slicer:cut', ({ pos, normal, thickness }) => {
        this.placeSlice(this.cutPlane, pos, normal, thickness);
        this.cutTime = 0.38;
      }),
      bus.on('shredder:tick', ({ pos, radius }) => {
        this.shredderTime = 0.35 + Math.max(0.24, 1.2 / requireToolStat('reality_shredder', 'ticksPerSec', site.account.upgradeLevels));
        this.shredderTarget.copy(pos);
        this.pulseRing(pos, radius, 0xd2a0ff, true);
        this.burst(pos, 8, '#f3dfb3', { kind: 'paper', gravity: 0.35, swirl: 6, life: 0.82 });
      }),
      bus.on('tool:released', ({ toolId }) => {
        if (toolId === 'orbital_laser') this.stopBeam(toolId);
        if (toolId === 'reality_shredder') this.shredderTime = Math.min(this.shredderTime, 0.35);
      }),
      bus.on('crit:hit', ({ index }) => {
        const p = grid.worldOf(index);
        this.burst(p, 3, '#ffcf64', { kind: 'spark', size: 0.24 });
        if (site.elapsedSec - this.lastCritical < 0.45) return;
        this.lastCritical = site.elapsedSec;
        this.pulseRing(p, Math.max(1.5, site.grid.size * 0.085), 0xffd26c);
        const screen = this.project(p);
        if (!screen.visible) return;
        const node = document.createElement('span');
        node.className = 'credit-label critical';
        node.textContent = '치명타!';
        this.overlay.append(node);
        this.labels.push({ node, x: screen.x, y: screen.y - 16, samples: 1, life: 0.65, value: 0, region: 'critical' });
      }),
      bus.on('explosion', (e) => this.explosion(e)),
      bus.on('tool:used', (e) => {
        const p = e.point ?? (e.index >= 0 ? grid.worldOf(e.index) : { x: 0, y: 0, z: 0 }),
          levels = site.account.upgradeLevels;
        if (e.toolId === 'orbital_laser' || e.toolId === 'abduction_beam') {
          const radius = requireToolStat(e.toolId, 'beamRadius', levels);
          this.beam(e.toolId, p, radius, e.toolId === 'abduction_beam' ? 0.65 : 0.16);
        } else if (e.toolId === 'hyperspace_bypass') {
          const axis = e.direction ?? this.vec.copy(p).sub(this.cameraOrigin).normalize();
          this.bypassUntil = site.elapsedSec + BYPASS_PREVIEW_SEC;
          this.beam(
            e.toolId,
            p,
            requireToolStat(e.toolId, 'corridorHalfWidth', levels),
            BYPASS_PREVIEW_SEC,
            axis,
          );
        }
      }),
      bus.on('entity:damaged', (e) => {
        if (this.reducedMotion || e.kind !== 'alien') return;
        const up = this.vec.copy(e.up).normalize();
        for (let i = 0; i < 6; i++) {
          this.spawnParticle(e.pos, up, i % 2 === 0 ? e.colorHex : '#fff3d6', {
            kind: 'spark',
            speed: 2.8 + Math.random() * 2.4,
            life: 0.24 + Math.random() * 0.16,
            size: 0.14 + Math.random() * 0.06,
            gravity: 2.0,
            drag: 1.5,
            jitter: 0.1,
          });
        }
      }),
      bus.on('entity:removed', (e) => {
        if (e.kind !== 'alien' || (e.reason !== 'killed' && e.reason !== 'bypassed') || !e.pos) return;
        const center = site.gravityCenterAt(e.pos);
        const up = this.vec.copy(e.pos).sub(center).normalize();
        if (!Number.isFinite(up.x)) up.set(0, 1, 0);
        const hex = e.colorHex ?? '#ffd9ec';
        for (let i = 0; i < 10; i++) {
          this.spawnParticle(e.pos, up, i % 3 === 0 ? '#fff7eb' : hex, {
            kind: 'puff',
            speed: 1.4 + Math.random() * 2.0,
            life: 0.44 + Math.random() * 0.28,
            size: 0.28 + Math.random() * 0.14,
            gravity: -0.5,
            drag: 2.4,
            grow: 1.9,
            jitter: 0.12,
          });
        }
        if (this.reducedMotion) return;
        for (let i = 0; i < 8; i++) {
          this.spawnParticle(e.pos, up, i % 2 === 0 ? hex : '#ffdf6e', {
            kind: 'chunk',
            speed: 2.6 + Math.random() * 3.0,
            life: 0.36 + Math.random() * 0.22,
            size: 0.14 + Math.random() * 0.08,
            gravity: 2.5,
            drag: 1.0,
            jitter: 0.12,
          });
        }
      }),
    );
    const frozen = grid.flags.slice();
    this.cleanup.push(
      grid.onChange((i) => {
        if (grid.flags[i] & FLAG_FROZEN && !(frozen[i] & FLAG_FROZEN))
          this.burst(grid.worldOf(i), 2, '#ceffff');
        frozen[i] = grid.flags[i];
        const wasHot = plasma.get(i);
        if (wasHot !== undefined) {
          const hot = !grid.isEmpty(i) && !(grid.flags[i] & FLAG_FROZEN);
          this.hotPlasma += Number(hot) - Number(wasHot);
          plasma.set(i, hot);
        }
      }),
    );
  }

  hover(hit: PickResult | null, camera?: THREE.Camera) {
    if (camera) {
      this.cameraOrigin.copy(camera.position);
      camera.getWorldDirection(this.cameraDirection);
    }
    this.face.visible = this.box.visible = !!hit && !!this.site && hit.entityId === undefined && hit.index >= 0;
    this.sphere.visible = this.cylinder.visible = this.previewRing.visible = this.previewPlane.visible = false;
    this.rangeLines.visible = false;
    if (!hit || !this.site) return;
    const p = hit.entityId !== undefined || hit.index < 0 ? hit.point : this.site.grid.worldOf(hit.index);
    if (hit.entityId === undefined && hit.index >= 0) {
      this.box.position.copy(p);
      this.face.position.copy(p).addScaledVector(this.axis.copy(hit.normal), 0.507);
      this.face.quaternion.setFromUnitVectors(this.vec.set(0, 0, 1), this.axis);
    }
    const levels = this.site.account.upgradeLevels;
    if (!this.footprint && this.selectedTool === 'dimensional_slicer') {
      this.placeSlice(this.previewPlane, hit.point, this.vec.copy(hit.point).sub(this.cameraOrigin).normalize(),
        requireToolStat(this.selectedTool, 'sliceThickness', levels));
      this.previewPlane.visible = true;
      return;
    }
    if (!this.footprint && (this.selectedTool === 'entropy_inverter' || this.selectedTool === 'reality_shredder')) {
      const cooling = this.selectedTool === 'entropy_inverter';
      this.previewRing.visible = true;
      this.previewRing.material.color.set(cooling ? 0x89e5ff : 0xe2a6ff);
      this.previewRing.position.copy(hit.point).addScaledVector(this.vec.copy(hit.normal), 0.05);
      this.previewRing.quaternion.setFromUnitVectors(zAxis, cooling ? this.vec.copy(hit.normal) : this.cameraDirection);
      this.previewRing.scale.setScalar(requireToolStat(this.selectedTool, cooling ? 'auraRadius' : 'aoeRadius', levels));
      return;
    }
    this.ghost.opacity = 0.13;
    this.ghost.color.set(
      this.selectedTool === 'seismic_thumper'
        ? 0xffbd89
        : this.selectedTool === 'nanite_swarm'
          ? 0xb5e991
          : this.selectedTool === 'orbital_laser'
            ? 0xff9e63
            : 0x84ece4,
    );
    const cylinderArea =
      !this.footprint && (this.selectedTool === 'drill' || this.selectedTool === 'orbital_laser')
        ? this.selectedTool === 'drill'
          ? drillCylinder(this.site, hit, this.cameraDirection)
          : laserCylinder(this.site, hit, this.cameraOrigin)
        : null;
    const f: Footprint | null = cylinderArea
      ? { kind: 'cylinder', direction: cylinderArea.axis, radius: cylinderArea.radius, depth: cylinderArea.depth }
      : (this.footprint ?? this.toolFootprint());
    if (!f) {
      if (hit.entityId !== undefined) {
        this.sphere.visible = true;
        this.sphere.position.copy(p);
        this.sphere.scale.setScalar(1.05);
      }
      return;
    }
    if (f.kind === 'sphere') {
      this.sphere.visible = true;
      this.sphere.position.copy(p);
      this.sphere.scale.setScalar(f.radius);
    } else {
      const origin = cylinderArea ? cylinderArea.origin : p;
      this.axis.copy(f.direction).normalize();
      this.ghost.opacity = cylinderArea ? 0.065 : 0.13;
      this.cylinder.visible = true;
      this.cylinder.position.copy(origin).addScaledVector(this.axis, f.depth / 2);
      this.cylinder.quaternion.setFromUnitVectors(up, this.axis);
      this.cylinder.scale.set(f.radius, f.depth, f.radius);
      if (cylinderArea) this.updateCylinderOutlines(cylinderArea, this.box.visible ? hit.index : -1);
    }
  }

  private updateCylinderOutlines(area: CylinderArea, skipIndex: number) {
    const site = this.site;
    if (!site) return;
    const grid = site.grid;
    const tool = this.selectedTool;
    this.rangeMat.color.setHex(tool === 'orbital_laser' ? 0xff9e63 : 0x84ece4);
    const key = [
      tool,
      grid.revision,
      skipIndex,
      Math.round(area.origin.x * 20),
      Math.round(area.origin.y * 20),
      Math.round(area.origin.z * 20),
      Math.round(area.axis.x * 200),
      Math.round(area.axis.y * 200),
      Math.round(area.axis.z * 200),
      area.radius,
      area.depth,
    ].join('|');
    if (key === this.rangeCacheKey) {
      this.rangeLines.visible = this.rangeLines.geometry.drawRange.count > 0;
      return;
    }
    this.rangeCacheKey = key;
    const out = this.rangePositions;
    let count = 0;
    grid.forEachInCylinder(area.origin, area.axis, area.radius, area.depth, (i) => {
      if (count >= maxRangeOutlines || i === skipIndex || grid.isEmpty(i)) return;
      let visible = !!(grid.flags[i] & FLAG_EXPOSED);
      if (!visible && grid.materialDef(i)?.id !== 'air') {
        grid.forEachNeighbor(i, (n) => {
          if (grid.materialDef(n)?.id === 'air' && !(grid.flags[n] & FLAG_FROZEN)) visible = true;
        });
      }
      if (!visible) return;
      const wp = grid.worldOf(i);
      const base = count * 72;
      for (let v = 0; v < 72; v += 3) {
        out[base + v] = wp.x + cubeEdgeOffsets[v];
        out[base + v + 1] = wp.y + cubeEdgeOffsets[v + 1];
        out[base + v + 2] = wp.z + cubeEdgeOffsets[v + 2];
      }
      count++;
    });
    const attr = this.rangeLines.geometry.getAttribute('position') as THREE.BufferAttribute;
    this.rangeLines.geometry.setDrawRange(0, count * 24);
    if (count > 0) {
      attr.clearUpdateRanges();
      attr.addUpdateRange(0, count * 72);
      attr.needsUpdate = true;
    }
    this.rangeLines.visible = count > 0;
  }

  private toolFootprint(): Footprint | null {
    const s = this.site!,
      tool = this.selectedTool,
      levels = s.account.upgradeLevels;
    switch (tool) {
      case 'seismic_thumper':
      case 'nanite_swarm':
      case 'bomb':
      case 'cryo_bomb':
      case 'singularity_crusher':
        return { kind: 'sphere', radius: requireToolStat(tool, 'aoeRadius', levels) };
      case 'cryo_tower':
      case 'dyson_cooler':
        return { kind: 'sphere', radius: requireToolStat(tool, 'auraRadius', levels) };
      case 'abduction_beam':
        return { kind: 'sphere', radius: requireToolStat(tool, 'beamRadius', levels) };
      default:
        return null;
    }
  }

  private spawnParticle(p: Vec3, out: THREE.Vector3, color: string, opts: SpawnOpts = {}) {
    if (this.burstBudget <= 0 || this.active >= maxParticles) return null;
    this.burstBudget--;
    const bit = this.particles[this.active++];
    bit.kind = opts.kind ?? 'chunk';
    bit.p.copy(p);
    bit.v.randomDirection().addScaledVector(out, 0.95).normalize().multiplyScalar(opts.speed ?? 2.2 + Math.random() * 3.4);
    bit.rot.set(Math.random() * Math.PI * 2, Math.random() * Math.PI * 2, Math.random() * Math.PI * 2);
    bit.spin.set((Math.random() - 0.5) * 14, (Math.random() - 0.5) * 14, (Math.random() - 0.5) * 14);
    const maxLife = (opts.life ?? 0.38 + Math.random() * 0.32) * 1.25;
    bit.life = maxLife;
    bit.maxLife = maxLife;
    bit.size = (opts.size ?? 0.16 + Math.random() * 0.14) * 1.35 * Math.max(1, (this.site?.grid.size ?? 19) / 25);
    bit.gravity = opts.gravity ?? 2.5;
    bit.drag = opts.drag ?? 0.6;
    bit.grow = opts.grow ?? 0;
    bit.swirl = opts.swirl ?? 0;
    bit.color.set(color);
    const jitter = opts.jitter ?? 0.08;
    if (jitter > 0) bit.color.offsetHSL(0, 0, (Math.random() - 0.5) * jitter * 2);
    return bit;
  }

  private burst(p: Vec3, amount: number, color: string, opts: SpawnOpts = {}) {
    const out = this.outDir.set(0, 1, 0);
    if (this.site) {
      out.copy(p).sub(this.site.gravityCenterAt(p));
      if (out.lengthSq() < 1e-4) out.set(0, 1, 0);
      else out.normalize();
    }
    for (let i = 0; i < amount; i++) this.spawnParticle(p, out, color, opts);
  }

  private burstMaterial(p: Vec3, matId: MaterialId, wasFrozen: boolean, hitOnly: boolean) {
    const site = this.site;
    if (!site || this.burstBudget <= 16 || this.active >= maxParticles - 16) return;
    const mat = getMaterial(matId);
    const frozenFluid = wasFrozen && mat.state !== 'solid';
    const pal = site.template.paletteOverrides?.[matId];
    const baseHex = frozenFluid
      ? (pal?.frozenColorHex ?? mat.frozenColorHex ?? '#d9fbff')
      : (pal?.colorHex ?? mat.colorHex);
    const glowHex = pal?.emissiveHex ?? mat.emissiveHex ?? baseHex;

    const out = this.outDir.copy(p).sub(site.gravityCenterAt(p));
    if (out.lengthSq() < 1e-4) out.set(0, 1, 0);
    else out.normalize();

    if (matId === 'bureaucratic_paperwork') {
      this.burst(p, hitOnly ? 2 : 8, baseHex, { kind: 'paper', gravity: 0.4, swirl: 5, life: 0.85 });
      return;
    }
    if (matId === 'chronon_lattice' || matId === 'dyson_panel') {
      this.burst(p, hitOnly ? 1 : 5, baseHex, { kind: 'shard', swirl: 4 });
      this.burst(p, hitOnly ? 1 : 4, '#edbc72', { kind: 'spark', life: 0.22 });
      return;
    }
    if (hitOnly) {
      if (mat.id === 'air') return;
      const chipKind: DebrisKind =
        frozenFluid || mat.id === 'diamond' || mat.id === 'silicon_carbide'
          ? 'shard'
          : mat.category === 'metal' || mat.id === 'magma' || mat.state === 'plasma' || mat.id === 'tech_core'
            ? 'spark'
            : mat.state === 'liquid' || mat.state === 'gas'
              ? 'puff'
              : 'chunk';
      const color = chipKind === 'spark' ? glowHex : baseHex;
      const n = chipKind === 'spark' ? 2 : 1;
      for (let i = 0; i < n; i++) {
        this.spawnParticle(p, out, color, {
          kind: chipKind,
          speed: chipKind === 'spark' ? 4.2 + Math.random() * 2.5 : 2.1 + Math.random() * 1.8,
          life: 0.20 + Math.random() * 0.14,
          size: chipKind === 'spark' ? 0.11 : 0.11 + Math.random() * 0.06,
          gravity: chipKind === 'puff' ? -1.0 : 3.2,
          drag: 0.8,
        });
      }
      return;
    }

    // Frozen fluid crystals or solid diamond/moissanite: icy splinters + frost mist
    if (frozenFluid) {
      const shards = mat.id === 'stellar_plasma' || mat.id === 'fusion_core_plasma' ? 7 : 6;
      for (let i = 0; i < shards; i++) {
        this.spawnParticle(p, out, i % 3 === 0 ? '#ffffff' : baseHex, {
          kind: 'shard',
          speed: 2.8 + Math.random() * 3.8,
          life: 0.42 + Math.random() * 0.30,
          size: 0.16 + Math.random() * 0.14,
          gravity: 2.8,
          drag: 0.5,
          jitter: 0.1,
        });
      }
      for (let i = 0; i < 3; i++) {
        this.spawnParticle(p, out, mat.state === 'plasma' ? baseHex : '#dffbff', {
          kind: 'puff',
          speed: 1.2 + Math.random() * 1.4,
          life: 0.45 + Math.random() * 0.25,
          size: 0.22 + Math.random() * 0.12,
          gravity: -0.6,
          drag: 2.2,
          grow: 1.8,
        });
      }
      return;
    }

    if (
      mat.id === 'carbon_diamond_core' || mat.id === 'higgs_condensate' ||
      mat.id === 'diamond' ||
      mat.id === 'silicon_carbide' ||
      mat.id === 'obsidian_glass' ||
      mat.id === 'ice_crystal' ||
      mat.id === 'bismuth_crystal'
    ) {
      for (let i = 0; i < 7; i++) {
        this.spawnParticle(p, out, i % 3 === 0 ? '#ffffff' : baseHex, {
          kind: 'shard',
          speed: 3.4 + Math.random() * 3.8,
          life: 0.45 + Math.random() * 0.28,
          size: 0.16 + Math.random() * 0.12,
          gravity: 3.2,
          drag: 0.4,
          jitter: 0.12,
        });
      }
      for (let i = 0; i < 3; i++) {
        this.spawnParticle(p, out, glowHex, {
          kind: 'spark',
          speed: 5.0 + Math.random() * 3.5,
          life: 0.26 + Math.random() * 0.16,
          size: 0.12,
          gravity: 1.0,
          drag: 1.4,
        });
      }
      return;
    }

    if (mat.category === 'metal' || mat.id === 'neutronium' || mat.id === 'neutron_crust') {
      for (let i = 0; i < 5; i++) {
        this.spawnParticle(p, out, baseHex, {
          kind: 'shard',
          speed: 2.4 + Math.random() * 2.8,
          life: 0.45 + Math.random() * 0.28,
          size: 0.16 + Math.random() * 0.11,
          gravity: 4.8,
          drag: 0.35,
          jitter: 0.1,
        });
      }
      for (let i = 0; i < 5; i++) {
        this.spawnParticle(p, out, mat.emissiveHex ? glowHex : '#ffd77a', {
          kind: 'spark',
          speed: 5.2 + Math.random() * 4.0,
          life: 0.24 + Math.random() * 0.18,
          size: 0.13,
          gravity: 4.2,
          drag: 1.2,
          jitter: 0.05,
        });
      }
      return;
    }

    if (mat.id === 'magma') {
      for (let i = 0; i < 6; i++) {
        this.spawnParticle(p, out, i % 2 === 0 ? '#ffb74a' : glowHex, {
          kind: 'spark',
          speed: 3.8 + Math.random() * 3.6,
          life: 0.34 + Math.random() * 0.24,
          size: 0.15 + Math.random() * 0.08,
          gravity: 4.5,
          drag: 0.8,
          jitter: 0.08,
        });
      }
      for (let i = 0; i < 3; i++) {
        this.spawnParticle(p, out, '#4b4154', {
          kind: 'chunk',
          speed: 2.0 + Math.random() * 2.2,
          life: 0.40 + Math.random() * 0.22,
          size: 0.14 + Math.random() * 0.08,
          gravity: 3.8,
          drag: 0.7,
        });
      }
      for (let i = 0; i < 2; i++) {
        this.spawnParticle(p, out, '#ff9f61', {
          kind: 'puff',
          speed: 1.1 + Math.random() * 1.1,
          life: 0.45 + Math.random() * 0.2,
          size: 0.22,
          gravity: -1.4,
          drag: 2.4,
          grow: 1.7,
        });
      }
      return;
    }

    if (mat.category === 'exotic' || mat.id === 'axion_mist' || mat.id === 'cosmic_web_strand') {
      for (let i = 0; i < 6; i++) {
        this.spawnParticle(p, out, baseHex, {
          kind: 'puff',
          speed: 1.6 + Math.random() * 2.0,
          life: 0.50 + Math.random() * 0.28,
          size: 0.22 + Math.random() * 0.14,
          gravity: 0.4,
          drag: 1.5,
          grow: 1.5,
          swirl: 6.5,
        });
      }
      for (let i = 0; i < 4; i++) {
        this.spawnParticle(p, out, glowHex, {
          kind: 'spark',
          speed: 3.8 + Math.random() * 3.2,
          life: 0.32 + Math.random() * 0.22,
          size: 0.13,
          gravity: 0,
          drag: 1.1,
          swirl: 8.5,
        });
      }
      return;
    }

    if (mat.state === 'plasma') {
      for (let i = 0; i < 7; i++) {
        this.spawnParticle(p, out, glowHex, {
          kind: 'spark',
          speed: 4.5 + Math.random() * 4.2,
          life: 0.30 + Math.random() * 0.24,
          size: 0.16 + Math.random() * 0.08,
          gravity: -0.6,
          drag: 1.3,
          jitter: 0.08,
        });
      }
      for (let i = 0; i < 3; i++) {
        this.spawnParticle(p, out, baseHex, {
          kind: 'puff',
          speed: 1.6 + Math.random() * 1.6,
          life: 0.42 + Math.random() * 0.24,
          size: 0.25,
          gravity: -1.2,
          drag: 2.0,
          grow: 2.1,
        });
      }
      return;
    }

    if (mat.id === 'city_block' || mat.id === 'tech_core' || mat.id === 'ancient_monolith') {
      const isTech = mat.id === 'tech_core' || mat.id === 'ancient_monolith';
      const chunks = isTech ? 5 : 6;
      for (let i = 0; i < chunks; i++) {
        this.spawnParticle(p, out, i % 3 === 0 ? '#aebccb' : baseHex, {
          kind: isTech ? 'shard' : 'chunk',
          speed: 2.5 + Math.random() * 3.0,
          life: 0.45 + Math.random() * 0.26,
          size: 0.16 + Math.random() * 0.11,
          gravity: 4.0,
          drag: 0.5,
          jitter: 0.12,
        });
      }
      for (let i = 0; i < (isTech ? 6 : 3); i++) {
        this.spawnParticle(p, out, glowHex, {
          kind: 'spark',
          speed: 4.6 + Math.random() * 3.6,
          life: 0.26 + Math.random() * 0.18,
          size: 0.12,
          gravity: 2.2,
          drag: 1.5,
        });
      }
      if (!isTech) {
        this.spawnParticle(p, out, '#e6dcd4', {
          kind: 'puff',
          speed: 1.2 + Math.random() * 1.0,
          life: 0.45,
          size: 0.26,
          gravity: -0.8,
          drag: 2.4,
          grow: 1.8,
        });
      }
      return;
    }

    if (mat.state === 'liquid' || mat.state === 'gas') {
      const nPuff = mat.id === 'air' ? 3 : 5;
      for (let i = 0; i < nPuff; i++) {
        this.spawnParticle(p, out, baseHex, {
          kind: 'puff',
          speed: 1.5 + Math.random() * 1.8,
          life: 0.42 + Math.random() * 0.25,
          size: 0.20 + Math.random() * 0.12,
          gravity: -1.4,
          drag: 2.5,
          grow: 1.9,
          jitter: 0.08,
        });
      }
      if (mat.state === 'liquid') {
        for (let i = 0; i < 4; i++) {
          this.spawnParticle(p, out, baseHex, {
            kind: 'shard',
            speed: 2.8 + Math.random() * 2.8,
            life: 0.32 + Math.random() * 0.20,
            size: 0.11 + Math.random() * 0.06,
            gravity: 3.4,
            drag: 0.9,
          });
        }
      }
      return;
    }

    if (mat.id === 'biosphere') {
      for (let i = 0; i < 5; i++) {
        this.spawnParticle(p, out, i % 2 === 0 ? baseHex : '#8b6f52', {
          kind: 'chunk',
          speed: 2.2 + Math.random() * 2.5,
          life: 0.42 + Math.random() * 0.24,
          size: 0.15 + Math.random() * 0.10,
          gravity: 3.5,
          drag: 0.7,
        });
      }
      for (let i = 0; i < 4; i++) {
        this.spawnParticle(p, out, '#8be68b', {
          kind: 'shard',
          speed: 2.0 + Math.random() * 2.2,
          life: 0.50 + Math.random() * 0.28,
          size: 0.11,
          gravity: 1.2,
          drag: 2.0,
        });
      }
      return;
    }

    // Default solid silicates, sands, carbon rock, sulfur
    const isSand = mat.id === 'regolith' || mat.id === 'quartz' || mat.id === 'iron_oxide_sand';
    const chunks = isSand ? 5 : 6;
    for (let i = 0; i < chunks; i++) {
      this.spawnParticle(p, out, baseHex, {
        kind: 'chunk',
        speed: 2.2 + Math.random() * 3.0,
        life: 0.36 + Math.random() * 0.26,
        size: isSand ? 0.10 + Math.random() * 0.08 : 0.15 + Math.random() * 0.12,
        gravity: 3.8,
        drag: isSand ? 1.2 : 0.5,
        jitter: 0.12,
      });
    }
    for (let i = 0; i < (isSand ? 3 : 2); i++) {
      this.spawnParticle(p, out, baseHex, {
        kind: 'puff',
        speed: 1.1 + Math.random() * 1.4,
        life: 0.38 + Math.random() * 0.22,
        size: isSand ? 0.24 : 0.20,
        gravity: -0.6,
        drag: 2.5,
        grow: 1.7,
        jitter: 0.06,
      });
    }
  }

  private sliceDisc(color: number, opacity: number) {
    const material = this.beamMaterial(color, opacity);
    material.map = this.coronaMap;
    material.side = THREE.DoubleSide;
    material.blending = THREE.AdditiveBlending;
    const disc = new THREE.Mesh(new THREE.CircleGeometry(1, 72), material);
    const rim = this.beamMaterial(color, Math.min(1, 3 * opacity));
    rim.blending = THREE.AdditiveBlending;
    disc.add(new THREE.Mesh(new THREE.TorusGeometry(1, 0.012, 6, 72), rim));
    return disc;
  }
  private placeSlice(mesh: THREE.Mesh, p: Vec3, normal: Vec3, thickness: number) {
    // Project the site center onto the cut plane to center its circular cross-section.
    this.axis.copy(normal).normalize();
    mesh.position.copy(this.axis).multiplyScalar(this.vec.copy(p).dot(this.axis));
    mesh.quaternion.setFromUnitVectors(zAxis, this.axis);
    const d = mesh.position.length();
    const radius = Math.sqrt(Math.max(4, this.site!.radius ** 2 - d*d)) + 0.6;
    mesh.scale.set(radius, radius, thickness);
  }

  private pulseRing(p: Vec3, radius: number, color: number, implosion = false) {
    const ring = this.rings.find(r => r.left <= 0) ?? this.rings.reduce((a, b) => a.left < b.left ? a : b);
    ring.implosion = implosion;
    ring.left = implosion ? 0.4 : 0.6;
    ring.radius = radius;
    ring.mesh.position.copy(p);
    ring.mesh.material.color.set(color);
    ring.mesh.visible = true;
    return ring;
  }

  private explosion(e: GameEvents['explosion']) {
    if (e.kind === 'bomb' && !this.reducedMotion) this.shake = 0.16;
    const ring = this.pulseRing(e, e.radius, e.kind === 'cryo' ? 0xadfaff : e.kind === 'crusher' ? 0xcaa3ff : 0xffb46b, e.kind === 'crusher');
    const first = this.active;
    const sparkColor = e.kind === 'cryo' ? '#bffcff' : ring.implosion ? '#caa3ff' : '#ffd093';
    this.burst(e, 14, sparkColor, {
      kind: e.kind === 'cryo' ? 'shard' : 'spark',
      speed: 3.8 + Math.random() * 3.8,
      life: 0.38 + Math.random() * 0.25,
      size: 0.18,
      gravity: 1.5,
      drag: 1.0,
    });
    this.burst(e, 6, sparkColor, {
      kind: 'puff',
      speed: 1.8 + Math.random() * 1.6,
      life: 0.48 + Math.random() * 0.24,
      size: 0.34,
      gravity: -0.8,
      drag: 2.2,
      grow: 2.2,
    });
    if (ring.implosion) {
      this.collapseTime = CRUSHER_IMPLOSION_SEC;
      this.singularity.position.set(e.x, e.y, e.z);
      for (let i = first; i < this.active; i++) {
        const bit = this.particles[i];
        bit.v.normalize().multiplyScalar(e.radius * (0.6 + Math.random() * 0.4));
        bit.p.add(bit.v);
        bit.v.multiplyScalar(-1 / CRUSHER_IMPLOSION_SEC);
        bit.life = bit.maxLife = CRUSHER_IMPLOSION_SEC;
        bit.gravity = 0;
        bit.drag = 0;
      }
    }
  }
  /** Refresh each tick to sustain a beam. The bypass preview starts when charging begins. */
  beam(kind: BeamKind, point: Vec3, radius: number, seconds: number, direction: Vec3 = this.cameraDirection) {
    this.targets[kind] = {
      point: { x: point.x, y: point.y, z: point.z },
      radius,
      direction: { x: direction.x, y: direction.y, z: direction.z },
    };
    this.beamTimes[kind] = seconds;
  }
  stopBeam(kind: BeamKind) {
    this.beamTimes[kind] = 0;
  }

  private credit(p: Vec3, value: number) {
    const s = this.project(p);
    if (value <= 0 || !s.visible) return;
    const region = Math.floor(s.x / 110) + ',' + Math.floor(s.y / 80);
    let label = this.labels.find((l) => l.region === region && l.life > 0.55);
    if (!label) {
      if (this.labels.length >= 24) return;
      const node = document.createElement('span');
      node.className = 'credit-label';
      this.overlay.append(node);
      label = { node, x: s.x, y: s.y, samples: 0, life: 0.65, value: 0, region };
      this.labels.push(label);
    }
    label.samples++;
    label.x += (s.x - label.x) / label.samples;
    label.y += (s.y - label.y) / label.samples;
    label.value += value;
  }
  update(dt: number, camera: THREE.PerspectiveCamera, reducedMotion: boolean) {
    if (!this.site) return;
    this.reducedMotion = reducedMotion;
    this.time += reducedMotion ? 0 : dt;
    this.burstBudget = 96;
    const t = this.time;
    camera.getWorldDirection(this.cameraDirection);
    this.cameraOrigin.copy(camera.position);
    this.across.setFromMatrixColumn(camera.matrixWorld, 0);
    this.axis.setFromMatrixColumn(camera.matrixWorld, 1);
    const radius = this.site.radius;
    const depth = camera.position.length();
    const height = Math.max(1, this.overlay.clientHeight);
    const width = this.overlay.clientWidth;
    const unit = 2 * depth * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) / height;
    const scale = unit * Math.min(16, height / 48);
    this.barge.position.copy(this.across).multiplyScalar(unit * (width / 2 - this.drawerInset - 78))
      .addScaledVector(this.axis, unit * (height / 2 - Math.max(154, height * 0.23)) + 0.1 * scale * Math.sin(t));
    this.barge.scale.setScalar(scale);
    this.barge.quaternion.copy(camera.quaternion);
    this.barge.rotateX(0.24);
    this.barge.rotateY(Math.PI - 0.45);
    this.barge.rotateZ(0.035 * Math.sin(t));
    this.buoy.scale.setScalar(scale);
    this.buoy.position
      .copy(this.barge.position)
      .addScaledVector(this.axis, scale * (1.35 + 0.15 * Math.sin(t * 1.5)))
      .addScaledVector(this.across, -0.95 * scale);
    this.buoy.quaternion.copy(camera.quaternion);
    this.lamp.material.color.setRGB(1, 0.07 + 0.24 * (0.5 + 0.5 * Math.sin(t * 4)), 0.09);
    this.lamp.scale.setScalar(1 + 0.12 * Math.sin(t * 4));
    this.shredderTime = Math.max(0, this.shredderTime - dt);
    this.shredder.visible = this.shredderRay.visible = this.shredderTime > 0;
    if (this.shredder.visible) {
      const orbit = t * 1.1;
      this.shredder.position.copy(this.shredderTarget)
        .addScaledVector(this.across, Math.cos(orbit) * radius * 0.55)
        .addScaledVector(this.axis, radius * (0.45 + 0.12 * Math.sin(orbit)))
        .addScaledVector(this.cameraDirection, -radius * 0.48);
      const fade = THREE.MathUtils.smoothstep(this.shredderTime, 0, 0.35);
      this.shredder.scale.setScalar(Math.max(1.8, this.site.grid.size / 11));
      this.shredderRay.material.opacity = 0.72 * fade;
      for (const material of this.shredderMaterials) material.opacity = fade;
      this.shredder.lookAt(this.shredderTarget);
      this.vec.subVectors(this.shredder.position, this.shredderTarget);
      this.shredderRay.position.copy(this.shredderTarget).addScaledVector(this.vec, 0.5);
      this.shredderRay.scale.set(1, this.vec.length(), 1);
      this.shredderRay.quaternion.setFromUnitVectors(up, this.vec.normalize());
    }
    this.cutTime = Math.max(0, this.cutTime - dt);
    this.cutPlane.visible = this.cutTime > 0;
    this.cutPlane.material.opacity = this.cutTime * 1.1;
    const rim = this.cutPlane.children[0] as THREE.Mesh<THREE.TorusGeometry, THREE.MeshBasicMaterial>;
    rim.material.opacity = Math.min(1, this.cutTime * 3);
    this.corona.visible = this.hotPlasma > 0;
    this.corona.material.opacity =
      (this.hotPlasma / Math.max(1, this.initialPlasma)) * (0.75 + 0.04 * Math.sin(t));
    this.roadTexture.offset.y = t * 0.8;
    this.shake = reducedMotion ? 0 : Math.max(0, this.shake - dt);
    const obj = this.transform;
    const counts: Record<DebrisKind, number> = { chunk: 0, shard: 0, spark: 0, puff: 0, paper: 0 };
    for (let i = 0; i < this.active; ) {
      const bit = this.particles[i];
      bit.life -= dt;
      if (bit.life <= 0) {
        this.active--;
        [this.particles[i], this.particles[this.active]] = [this.particles[this.active], bit];
        continue;
      }
      if (bit.gravity !== 0) {
        this.site.gravityCenterAt(bit.p, this.gravDir);
        this.gravDir.sub(bit.p);
        if (this.gravDir.lengthSq() > 1e-4) {
          this.gravDir.normalize();
          bit.v.addScaledVector(this.gravDir, bit.gravity * dt);
        }
      }
      if (bit.swirl !== 0) {
        this.tanDir.crossVectors(bit.p, this.cameraDirection);
        if (this.tanDir.lengthSq() > 1e-4) {
          this.tanDir.normalize();
          bit.v.addScaledVector(this.tanDir, bit.swirl * dt);
        }
      }
      if (bit.drag > 0) bit.v.multiplyScalar(Math.max(0, 1 - bit.drag * dt));
      bit.p.addScaledVector(bit.v, dt);

      const tNorm = 1 - bit.life / bit.maxLife;
      const fade = bit.kind === 'puff' ? Math.sin(tNorm * Math.PI) : Math.min(1, (bit.life / bit.maxLife) * 3.5);
      const scale = Math.max(0.001, bit.size * fade * (1 + bit.grow * tNorm));
      obj.position.copy(bit.p);
      if (bit.kind === 'spark') {
        if (bit.v.lengthSq() > 1e-5) {
          this.vec.copy(bit.v).normalize();
          obj.quaternion.setFromUnitVectors(zAxis, this.vec);
        } else {
          obj.rotation.copy(bit.rot);
        }
        obj.scale.set(scale, scale, scale * (1 + bit.v.length() * 0.25));
      } else if (bit.kind === 'shard') {
        bit.rot.x += bit.spin.x * dt;
        bit.rot.y += bit.spin.y * dt;
        bit.rot.z += bit.spin.z * dt;
        obj.rotation.copy(bit.rot);
        obj.scale.set(scale * 0.58, scale * 1.45, scale * 0.48);
      } else {
        bit.rot.x += bit.spin.x * dt;
        bit.rot.y += bit.spin.y * dt;
        bit.rot.z += bit.spin.z * dt;
        obj.rotation.copy(bit.rot);
        obj.scale.setScalar(scale);
      }
      obj.updateMatrix();
      const pool = this.debrisPools[bit.kind];
      const slot = counts[bit.kind]++;
      pool.setMatrixAt(slot, obj.matrix);
      pool.setColorAt(slot, bit.color);
      i++;
    }
    for (const kind of Object.keys(counts) as DebrisKind[]) {
      const pool = this.debrisPools[kind];
      pool.count = counts[kind];
      pool.visible = counts[kind] > 0;
      if (counts[kind] > 0) {
        pool.instanceMatrix.needsUpdate = true;
        pool.instanceColor!.needsUpdate = true;
      }
    }
    this.collapseTime = Math.max(0, this.collapseTime - dt);
    this.singularity.visible = this.collapseTime > 0;
    this.singularity.scale.setScalar(Math.max(1.1, this.site.grid.size * 0.065) * this.collapseTime / CRUSHER_IMPLOSION_SEC);
    for (const r of this.rings) {
      r.left -= dt;
      r.mesh.visible = r.left > 0;
      if (!r.mesh.visible) continue;
      const ratio = r.implosion ? r.left / 0.4 : 1 - r.left / 0.6;
      r.mesh.scale.setScalar(Math.max(0.01, r.radius * ratio));
      r.mesh.material.opacity = Math.min(0.9, r.left * 4);
      r.mesh.quaternion.copy(camera.quaternion);
    }
    for (const kind of Object.keys(this.beams) as BeamKind[]) {
      const mesh = this.beams[kind],
        target = this.targets[kind];
      mesh.visible =
        !!target &&
        (kind === 'hyperspace_bypass' ? this.site.elapsedSec < this.bypassUntil : this.beamTimes[kind] > 0);
      this.beamTimes[kind] -= dt;
      if (!mesh.visible || !target) continue;
      if (kind === 'hyperspace_bypass') {
        const axes = corridorAxes(target.direction);
        if (!axes) continue;
        this.axis.copy(axes.forward);
        mesh.position
          .copy(target.point)
          .addScaledVector(this.axis, -this.vec.copy(target.point).dot(this.axis));
        mesh.quaternion.setFromRotationMatrix(
          this.orientation.makeBasis(this.across.copy(axes.right), this.vec.copy(axes.up), this.axis),
        );
        const length = 2.2 * radius;
        mesh.scale.set(2 * target.radius + 1, 0.13, length);
      } else {
        this.axis.subVectors(this.barge.position, this.vec.copy(target.point));
        const length = this.axis.length();
        mesh.position.copy(target.point).addScaledVector(this.axis, 0.5);
        mesh.quaternion.setFromUnitVectors(up, this.axis.normalize());
        const r = kind === 'orbital_laser' ? target.radius * 0.23 : target.radius;
        mesh.scale.set(r, length, r);
      }
    }
    for (let i = this.labels.length - 1; i >= 0; i--) {
      const l = this.labels[i];
      l.life -= dt;
      if (l.life <= 0) {
        l.node.remove();
        this.labels.splice(i, 1);
        continue;
      }
      if (l.region !== 'critical') l.node.textContent = '+' + (l.value < 10 ? l.value.toFixed(1) : formatCredits(l.value));
      l.node.style.transform =
        'translate(' + Math.round(l.x) + 'px,' + Math.round(l.y - (0.65 - l.life) * 38) + 'px)';
      l.node.style.opacity = String(Math.min(1, l.life * 4));
    }
  }
  get shakeAngle() {
    return ((0.004 * this.shake) / 0.16) * Math.sin(this.shake * 90);
  }
  dispose() {
    this.setSite(null);
    this.buoy.remove(this.lamp);
    this.lamp.geometry.dispose();
    this.lamp.material.dispose();
    this.coronaMap.dispose();
    this.corona.material.dispose();
    this.guideMat.dispose();
    this.roadTexture.dispose();
    for (const material of this.shredderMaterials) material.dispose();
    this.group.remove(this.barge, this.shredder);
    if (this.buoy) this.group.remove(this.buoy);
    this.group.traverse((obj) => {
      if (obj instanceof THREE.Mesh || obj instanceof THREE.LineSegments) {
        if (obj instanceof THREE.InstancedMesh) obj.dispose();
        obj.geometry.dispose();
        if (!Array.isArray(obj.material)) obj.material.dispose();
      }
    });
    this.overlay.remove();
  }
}
