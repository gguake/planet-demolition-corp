import type { CosmicEntity } from '../entities/CosmicEntity.ts';
import { COSMIC_ENTITIES } from '../data/cosmicEntities.ts';
import { isGateTool } from '../data/cosmicTools.ts';
import * as THREE from 'three';
import {
  DYSON_HOVER_HEIGHT, BYPASS_PREVIEW_SEC,
  CRUSHER_IMPLOSION_SEC,
  formatCredits,
  getMaterial, phaseColorHex,
  requireToolStat,
} from '../data/index.ts';
import type { MaterialId, MaterialState, ToolId } from '../data/index.ts';
import type { GameEvents } from '../core/EventBus.ts';
import type { Vec3 } from '../core/rng.ts';
import { corridorAxes, FLAG_EXPOSED, FLAG_FROZEN, FLAG_PHASE_GAS, FLAG_PHASE_LIQUID } from '../world/VoxelGrid.ts';
import type { VoxelGrid } from '../world/VoxelGrid.ts';
import type { Site } from '../world/Site.ts';
import { drillCylinder, laserCylinder } from '../tools/actions/mining.ts';
import { direction, offset } from '../world/Surface.ts';
import { isCoolingDevice } from '../entities/Device.ts';
import type { RenderEntity } from './EntityRenderer.ts';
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
const maxRangeOutlines = 1536;
const rangeVectorKey = (v: Vec3) => [Math.round(v.x * 20), Math.round(v.y * 20), Math.round(v.z * 20)];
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

export function previewVoxel(grid: VoxelGrid, i: number, tool: ToolId): 'damage' | 'freeze' | null {
  if (tool === 'cosmic_menagerie' || tool === 'abduction_beam' || tool === 'slave_robot') return null;
  if (tool !== 'pickaxe' && !(grid.flags[i] & FLAG_EXPOSED)) return null;
  const mat = grid.materialDef(i);
  if (!mat) return null;
  const fluid = mat.state !== 'solid' && !(grid.flags[i] & FLAG_FROZEN);
  if (isGateTool(tool)) return 'damage';
  if (fluid && mat.requiresFreeze) return null;
  if (isCoolingDevice(tool)) return fluid ? 'freeze' : null;
  if (tool === 'cryo_bomb' && fluid) return 'freeze';
  return grid.isUnfrozenGas(i) ? null : 'damage';
}

function rangePool(cold: boolean) {
  const positions = new THREE.BufferAttribute(new Float32Array(maxRangeOutlines * 72), 3);
  positions.setUsage(THREE.DynamicDrawUsage);
  const geometry = new THREE.BufferGeometry().setAttribute('position', positions);
  const rangeLines = new THREE.LineSegments(geometry, new THREE.LineBasicMaterial({
    color: cold ? 0x9ef0ff : 0xff6b4a, opacity: cold ? 0.78 : 0.82,
    transparent: true, depthWrite: false, toneMapped: false,
  }));
  const rangeFill = new THREE.InstancedMesh(new THREE.BoxGeometry(1.018, 1.018, 1.018),
    new THREE.MeshBasicMaterial({ transparent: true, opacity: cold ? 0.18 : 0.22, depthWrite: false,
      toneMapped: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }), maxRangeOutlines);
  const matrix = new THREE.Matrix4(), tint = new THREE.Color(cold ? 0x4cd4ff : 0xff3b30);
  rangeFill.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  rangeFill.frustumCulled = rangeLines.frustumCulled = false;
  rangeFill.count = 0;
  rangeLines.renderOrder = 2;
  return {
    rangeLines, rangeFill,
    show(visible: boolean) {
      rangeLines.visible = rangeFill.visible = visible && rangeFill.count > 0;
    },
    reset(through: boolean) {
      rangeFill.count = 0;
      rangeFill.material.depthTest = rangeLines.material.depthTest = !through;
      rangeFill.material.opacity = through ? 0.16 : cold ? 0.18 : 0.22;
    },
    add(p: Vec3) {
      const n = rangeFill.count++;
      rangeFill.setMatrixAt(n, matrix.makeTranslation(p.x, p.y, p.z));
      rangeFill.setColorAt(n, tint);
      for (let v = 0; v < 72; v += 3)
        positions.setXYZ(n * 24 + v / 3, p.x + cubeEdgeOffsets[v], p.y + cubeEdgeOffsets[v + 1], p.z + cubeEdgeOffsets[v + 2]);
    },
    upload() {
      const n = rangeFill.count;
      geometry.setDrawRange(0, n * 24);
      if (!n) return;
      positions.clearUpdateRanges();
      positions.addUpdateRange(0, n * 72);
      positions.needsUpdate = rangeFill.instanceMatrix.needsUpdate = true;
      if (rangeFill.instanceColor) rangeFill.instanceColor.needsUpdate = true;
    },
  };
}

export class Effects {
  readonly group = new THREE.Group();
  private ark: THREE.Object3D;
  private quarantine = new THREE.Group();
  private tether = new THREE.Mesh(new THREE.CylinderGeometry(1.8,3.6,15,6,1,true),
    new THREE.MeshBasicMaterial({ color:0x62fadb, side:THREE.DoubleSide, transparent:true, opacity:.22, depthWrite:false }));
  private seals = Array.from({length:6}, () => new THREE.Mesh(new THREE.TorusGeometry(3,.07,4,6),
    new THREE.MeshBasicMaterial({ color:0x9cffe3 })));
  private warningRing = new THREE.Mesh(new THREE.RingGeometry(.92,1,48),
    new THREE.MeshBasicMaterial({ side:THREE.DoubleSide, transparent:true, depthWrite:false, depthTest:false }));
  private signal = new THREE.Mesh(new THREE.CylinderGeometry(.09,.09,1,6),
    new THREE.MeshBasicMaterial({ transparent:true, depthTest:false, opacity:.9 }));
  private darkness = new THREE.Mesh(new THREE.SphereGeometry(14,24,12),
    new THREE.MeshBasicMaterial({ color:0x05091c, transparent:true, opacity:.77, depthWrite:false }));
  private lure = new THREE.Mesh(new THREE.OctahedronGeometry(1.8),new THREE.MeshBasicMaterial({color:0xfff0ae}));
  private trails = Array.from({length:12}, () => new THREE.Mesh(new THREE.IcosahedronGeometry(1,0),
    new THREE.MeshBasicMaterial({ transparent:true, depthWrite:false, blending:THREE.AdditiveBlending })));
  ecology(a: CosmicEntity | undefined, t: number, camera: THREE.Camera, reduced: boolean) {
    this.quarantine.visible = !!a?.tether;
    this.warningRing.visible = !!a && !!(a.warningUntil || a.activeUntil);
    this.signal.visible = this.warningRing.visible;
    this.darkness.visible = this.lure.visible = a?.species === 'void_angler' && a.activeUntil > t;
    const phase = reduced ? 0 : t;
    this.trails.forEach((m,i) => {
      m.visible = !!a && !reduced && a.trailUntil > t;
      if (!a || !m.visible) return;
      const u = (i+1)/13;
      m.position.copy(a.from).lerp(new THREE.Vector3().copy(a.pos),u);
      m.position.y += Math.sin(Math.PI*u)*5;
      m.material.color.setHex(COSMIC_ENTITIES[a.species].color);
      m.material.opacity = u*Math.min(.75,(a.trailUntil-t)/1.5);
      m.scale.setScalar(a.species === 'echo_mimic' && i%4 === 3 ? 2.4 : .8*u);
    });
    if (!a) return;
    if (a.tether) {
      this.quarantine.position.copy(a.pos);
      this.quarantine.rotation.y = phase*.7;
      this.seals.forEach((m,i) => {
        m.visible = i < 1+a.consent*.05;
        m.scale.setScalar(1.17-.094*i);
      });
    }
    if (this.warningRing.visible) {
      const def = COSMIC_ENTITIES[a.species], ring = this.warningRing;
      ring.position.copy(a.target);
      ring.quaternion.copy(camera.quaternion);
      ring.rotateZ(a.species === 'causality_clerk' ? -phase*3 : phase);
      ring.scale.setScalar((a.species === 'void_angler' ? 14 : 6) + Math.sin(phase*5)*.5);
      ring.material.opacity = .72 + Math.sin(phase*6)*.22;
      ring.material.color.setHex(def.color);
      if (a.species === 'vacuum_gardener') ring.material.color.setHSL(phase%1,.95,.64);
      this.signal.position.copy(a.pos).lerp(ring.position,.5);
      this.signal.material.color.copy(ring.material.color);
      const axis = this.vec.copy(a.target).sub(a.pos);
      this.signal.scale.y = axis.length();
      this.signal.quaternion.setFromUnitVectors(up,axis.normalize());
      this.darkness.position.copy(a.target);
      this.lure.position.copy(a.target).addScaledVector(this.vec.set(0,1,0),4);
      this.lure.scale.setScalar(1+.36*Math.sin(phase*5));
    }
  }
  private barge: THREE.Object3D;
  private activeHeads = new Map<ToolId, THREE.Object3D>();
  private impactAxis = new THREE.Vector3();
  private headRadius = 1;
  private voxelBudget = 64;
  private impactHead: THREE.Object3D;
  private impactHeadTime = 0;
  private impactHeadMaterials: THREE.Material[] = [];
  private impactHeadTarget = new THREE.Vector3();
  private lastCritical = -Infinity;
  drawerInset = 0;
  private buoy: THREE.Object3D;
  private lamp = new THREE.Mesh(
    new THREE.SphereGeometry(0.13, 8, 6),
    new THREE.MeshBasicMaterial({ color: 0xff5950 }),
  );
  private face = new THREE.Mesh(new THREE.PlaneGeometry(0.99, 0.99), this.beamMaterial(0xff5533, 0.28));
  private coronaMap = radialTexture([
    [0, 0.65],
    [0.62, 0.78],
    [0.74, 0.62],
    [0.86, 0.18],
    [1, 0],
  ]);
  private pools: Array<{ sprite: THREE.Sprite; base: number; lit: number[] }> = [];
  private poolTick = 0;
  private haloMap = radialTexture([[0, 1], [0.12, 0.72], [0.28, 0.34], [0.5, 0.12], [0.75, 0.03], [1, 0]]);
  private coronas = Array.from({ length: 3 * 2 }, (_,i) => {
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
      map: i % 2 ? this.haloMap : this.coronaMap, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false,
    }));
    sprite.renderOrder = -1;
    sprite.visible = false;
    return sprite;
  });
  private guides = new THREE.Group();
  private guideMat = new THREE.LineBasicMaterial({
    color: 0xa5bdde,
    transparent: true,
    opacity: 0.4,
    depthWrite: false,
  });
  private roadTexture = this.roadStripes();
  private singularity = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 12),
    new THREE.MeshBasicMaterial({ color: 0x170c27 }));
  private collapseTime = 0;
  private shake = 0;
  private reducedMotion = false;
  private box = new THREE.LineSegments(
    new THREE.EdgesGeometry(new THREE.BoxGeometry(1.035, 1.035, 1.035)),
    new THREE.LineBasicMaterial({ color: 0xffe6a3, transparent: true, opacity: 0.95, depthWrite: false, toneMapped: false }),
  );
  private ranges = [rangePool(false), rangePool(true)];
  private corridor = new THREE.Mesh(new THREE.BoxGeometry(), this.beamMaterial(0xff453a, 0.1));
  private lastSteam = 0;
  private rangeCacheKey = '';
  private readonly rangeCandidates: number[] = [];
  private ghost = new THREE.MeshBasicMaterial({
    color: 0xff453a, toneMapped: false,
    transparent: true,
    opacity: 0.13,
    depthWrite: false,
  });
  private sphere = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 12), this.ghost);
  private cylinder = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 20), this.ghost);
  private previewRing = new THREE.Mesh(new THREE.TorusGeometry(1, 0.024, 6, 48), this.beamMaterial(0xa3eaf6, 0.85));
  private previewPlane = this.sliceDisc(0xff453a, 0.14);
  private cutPlane = this.sliceDisc(0xffc6f0, 0.55);
  private cutTime = 0;
  private impactHeadRay = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.3, 1, 8), this.beamMaterial(0xe59bff, 0.72));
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
    duration: 0.6,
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
  selectedTool: ToolId = 'pickaxe';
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
    this.ark = assets.instantiate('cosmic_menagerie');
    this.ark.position.y = 15;
    this.ark.scale.setScalar(3);
    this.tether.position.y = 7.5;
    this.quarantine.add(this.tether,this.ark,...this.seals);
    this.seals.forEach((m,i) => { m.rotation.x = Math.PI/2; m.position.y = 1+i*2.5; });
    this.group.add(this.quarantine,this.warningRing,this.signal,this.darkness,this.lure,...this.trails);
    this.ecology(undefined,0,new THREE.Camera(),true);
    this.barge = assets.instantiate('demolition_barge');
    for (const id of ['stellar_excavator','nova_lance','crunch_hammer'] as const) {
      const model = assets.instantiate(id);
      this.activeHeads.set(id, model);
      model.visible = false;
      this.group.add(model);
      model.traverse(part => {
      if (!(part instanceof THREE.Mesh)) return;
      const fadeMaterial = (m: THREE.Material) => {
        const copy = m.clone();
        copy.transparent = true;
        this.impactHeadMaterials.push(copy);
        return copy;
      };
      part.material = Array.isArray(part.material) ? part.material.map(fadeMaterial) : fadeMaterial(part.material);
    });
    }
    this.impactHead = this.activeHeads.get('stellar_excavator')!;
    this.group.add(this.singularity, this.impactHeadRay, this.previewRing, this.previewPlane, this.cutPlane);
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
      ...this.coronas,
      this.guides,
      this.face,
      this.barge,
      this.box,
      this.corridor,
      ...this.ranges.flatMap(r => [r.rangeFill, r.rangeLines]),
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
    this.impactHeadTime = this.cutTime = 0;
    this.impactHead.visible = this.impactHeadRay.visible = this.cutPlane.visible = false;
    for (const sprite of this.coronas) sprite.visible = false;
    this.poolTick = 1;
    for (const r of this.ranges) r.show(false);
    this.lastSteam = 0;
    this.rangeCacheKey = '';
    for (const obj of this.guides.children) {
      if (obj instanceof THREE.LineLoop) obj.geometry.dispose();
      else if (obj instanceof THREE.Sprite) obj.material.dispose();
    }
    this.guides.clear();
    this.pools = [];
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
    const structure = site.template.structure;
    if (structure.kind === 'star_system') {
      const stars = [structure.star, ...structure.planets.filter(p => p.role === 'star')];
      stars.forEach((star,n) => {
        const b = site.subBodies.find(body => body.id === star.id)!;
        const lit: number[] = [];
        grid.forEachInSphere(b.center.x,b.center.y,b.center.z,b.radius,(i,d) => {
          if (d < b.radius && site.initialMaterial[i]) lit.push(i);
        });
        for (const layer of [0,1]) {
          const sprite = this.coronas[2*n+layer];
          sprite.position.copy(b.center);
          sprite.scale.setScalar((layer ? 5.4 : 2.5)*b.radius);
          sprite.material.color.setHex(star.photosphere?.[1] ?? 0xffb648);
          sprite.visible = true;
          this.pools.push({ sprite, base: layer ? 0.4 : 0.72, lit });
        }
      });
    }
    for (const g of site.meta.glows) {
      const pool = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.haloMap, color: g.rgb, opacity: g.strength * 0.55, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false, transparent: true }));
      pool.position.copy(g.at); pool.scale.setScalar(2 * g.radius); pool.renderOrder = 2; this.guides.add(pool);
      // the pool dims as the voxels that justify it are frozen or removed
      const lit: number[] = [];
      grid.forEachInSphere(g.at.x, g.at.y, g.at.z, g.radius * 0.45, i => { if (site.initialMaterial[i] && lit.length < 400) lit.push(i); });
      this.pools.push({ sprite: pool, base: g.strength * 0.55, lit });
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
        if (toolId !== 'stellar_excavator') {
          this.cutTime = 0;
          this.cutPlane.visible = this.previewPlane.visible = false;
        }
      }),
      bus.on('voxel:damaged', (e) => {
        if (site.template.tier >= 6 && --this.voxelBudget < 0) return;
        if (this.reducedMotion) return;
        const m = grid.materialDef(e.index);
        if (!m) return;
        const p = grid.worldOf(e.index);
        this.burstMaterial(p, m.id, grid.phaseOf(e.index)!, true);
      }),
      bus.on('voxel:destroyed', (e) => {
        if (site.template.tier >= 6 && --this.voxelBudget < 0) return;
        const p = grid.worldOf(e.index);
        this.burstMaterial(p, e.material, e.phase, false);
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
      bus.on('cosmic:pulse', ({ toolId, pos, normal, radius, depth }) => {
        const hue = toolId === 'stellar_excavator' ? 0x68efff : toolId === 'nova_lance' || toolId === 'quasar_rig' ? 0xffae3e : 0xc489ff;
        this.pulseRing(pos, radius, hue, !depth);
        this.burst(pos, 10, '#' + hue.toString(16), { kind: 'spark', swirl: 5, life: .48 });
        if (toolId === 'nova_lance' && !depth) return;
        const model = this.activeHeads.get(toolId);
        if (!model) return;
        this.impactHead.visible = false;
        this.impactHead = model;
        this.impactHeadTime = .48;
        this.impactHeadTarget.copy(pos);
        this.impactAxis.copy(normal);
        this.headRadius = radius;
      }),
      bus.on('tool:released', ({ toolId }) => {
        if (toolId === 'orbital_laser') this.stopBeam(toolId);
        if (toolId === 'crunch_hammer') this.impactHeadTime = Math.min(this.impactHeadTime, 0.35);
      }),
      bus.on('crit:hit', ({ index }) => {
        const p = grid.worldOf(index);
        this.burst(p, 3, '#ffcf64', { kind: 'spark', size: 0.24 });
        if (site.elapsedSec - this.lastCritical < 0.45) return;
        this.lastCritical = site.elapsedSec;
        this.pulseRing(p, Math.max(1.5, site.detailSize * 0.085), 0xffd26c);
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
      bus.on('device:relocated', e => {
        const ring = this.pulseRing(e.pos, e.radius, e.kind === 'cryo_tower' ? 0x89e5ff : 0xff6b4a);
        ring.left = ring.duration = 0.8;
      }),
      bus.on('entity:removed', (e) => {
        if (e.reason === 'thermal' && e.pos) {
          const cold = e.thermalCause === 'cold';
          this.burst(e.pos, 8, cold ? '#bfefff' : '#ff7b39', { kind: cold ? 'shard' : 'spark' });
          this.burst(e.pos, cold ? 6 : 8, cold ? '#dffaff' : '#4a3b38', { kind: 'puff', gravity: -1, grow: 1.8 });
          return;
        }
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
    const previous = grid.flags.slice();
    // Sample a bounded number of phase transitions, even when a whole ocean boils.
    const droplets: number[] = [], steam: number[] = [];
    this.cleanup.push(bus.on('voxel:frozen', ({ condensed, boiled }) => {
      if (!this.reducedMotion) {
        if (condensed) for (const i of droplets)
          this.burst(grid.worldOf(i), 2, '#9ae2ff', { kind: 'shard', gravity: 3, life: 0.35, size: 0.09 });
        if (boiled) for (const i of steam)
          this.burst(grid.worldOf(i), 2, '#dcf4ff', { kind: 'puff', gravity: -1.5, grow: 1.8, life: 0.55 });
      }
      droplets.length = steam.length = 0;
    }));
    this.cleanup.push(
      grid.onChange((i) => {
        if (grid.flags[i] & FLAG_FROZEN && !(previous[i] & FLAG_FROZEN))
          this.burst(grid.worldOf(i), 2, '#ceffff');
        if (droplets.length < 8 && previous[i] & FLAG_PHASE_GAS && grid.isLiquid(i)) droplets.push(i);
        if (steam.length < 8 && previous[i] & FLAG_PHASE_LIQUID && grid.isUnfrozenGas(i)) steam.push(i);
        previous[i] = grid.flags[i];
      }),
    );
  }

  steam(entities: readonly RenderEntity[]) {
    if (!this.site || this.reducedMotion || this.site.elapsedSec < this.lastSteam + 0.7) return;
    this.lastSteam = this.site.elapsedSec;
    for (const e of entities)
      if (e.thermalState === 'heat') this.spawnParticle(e.pos, this.vec.copy(e.up), '#ffdec5',
        { kind: 'puff', size: 0.14, speed: 1.6, life: 0.6, gravity: -0.5, grow: 1.8 });
  }

  hover(hit: PickResult | null, camera?: THREE.Camera) {
    if (camera) {
      this.cameraOrigin.copy(camera.position);
      camera.getWorldDirection(this.cameraDirection);
    }
    this.face.visible = this.box.visible = this.corridor.visible = false;
    this.sphere.visible = this.cylinder.visible = this.previewRing.visible = this.previewPlane.visible = false;
    for (const r of this.ranges) r.show(false);
    const site = this.site, tool = this.selectedTool;
    if (!hit || !site || hit.deviceId !== undefined) return;
    const grid = site.grid, levels = site.account.upgradeLevels;
    const cooling = isCoolingDevice(tool), dual = tool === 'cryo_bomb', mint = tool === 'abduction_beam' || tool === 'cosmic_menagerie';
    if (hit.isUnfrozenGas && !isGateTool(tool) && !mint && !cooling && !dual) return;
    const voxel = hit.index >= 0 && hit.entityId === undefined;
    const p = voxel ? grid.worldOf(hit.index) : hit.point;
    if (voxel) {
      const immune = !isGateTool(tool) && grid.materialDef(hit.index)?.requiresFreeze && !(grid.flags[hit.index] & FLAG_FROZEN);
      this.face.visible = this.box.visible = true;
      this.box.material.color.setHex(mint ? 0x7effb8 : cooling ? 0x9ef0ff : 0xffe6a3);
      this.face.material.color.setHex(mint ? 0x5ce89c : cooling || (dual && !(grid.flags[hit.index] & FLAG_FROZEN))
        ? 0x4cd4ff : immune || tool === 'slave_robot' ? 0xffd166 : 0xff5533);
      this.box.position.copy(p);
      this.face.position.copy(p).addScaledVector(this.axis.copy(hit.normal), 0.507);
      this.face.quaternion.setFromUnitVectors(zAxis, this.axis);
    }
    if (tool === 'slave_robot' && !this.footprint) return;
    this.ghost.color.setHex(mint ? 0x5ce89c : cooling || dual ? 0x6be4ff : 0xff453a);
    this.ghost.opacity = mint ? 0.14 : cooling || dual ? 0.12 : 0.1;
    const ray = direction(this.cameraOrigin, hit.point);
    const cylinder = tool === 'drill' ? drillCylinder(site, hit, this.cameraDirection)
      : tool === 'orbital_laser' ? laserCylinder(site, hit, this.cameraOrigin) : null;
    const f = this.footprint ?? (cylinder
      ? { ...cylinder, kind: 'cylinder' as const, direction: cylinder.axis } : this.toolFootprint());
    const carry = tool === 'pickaxe' ? requireToolStat(tool, 'carryVoxels', levels) : 0;
    const width = tool === 'hyperspace_bypass' ? requireToolStat(tool, 'corridorHalfWidth', levels) : 0;
    const thickness = tool === 'stellar_excavator' ? requireToolStat(tool, 'sliceThickness', levels) : 0;
    let center = hit.point;
    if (f?.kind === 'sphere') {
      if (tool === 'singularity_crusher') center = offset(hit.point, direction(hit.point, site.gravityCenterAt(hit.point)), f.radius / 2);
      else if (!hit.isUnfrozenGas && (dual || tool === 'bomb')) center = offset(p, hit.normal, 1);
      else if (!hit.isUnfrozenGas && (cooling || tool === 'seismic_thumper' || tool === 'nanite_swarm'))
        center = offset(p, hit.normal, tool === 'dyson_cooler' ? 0.5 + DYSON_HOVER_HEIGHT : 0.5);
      this.previewRing.visible = this.sphere.visible = true;
      this.previewRing.material.color.setHex(mint ? 0x7effb8 : cooling || dual ? 0x89e5ff : 0xff6b4a);
      this.previewRing.position.copy(center);
      this.previewRing.quaternion.setFromUnitVectors(zAxis, this.cameraDirection);
      this.previewRing.scale.setScalar(f.radius);
      this.sphere.position.copy(center);
      this.sphere.scale.setScalar(f.radius);
      if (mint) return;
    } else if (f?.kind === 'cylinder') {
      center = cylinder?.origin ?? p;
      this.axis.copy(f.direction).normalize();
      this.cylinder.visible = true;
      this.cylinder.position.copy(center).addScaledVector(this.axis, f.depth / 2);
      this.cylinder.quaternion.setFromUnitVectors(up, this.axis);
      this.cylinder.scale.set(f.radius, f.depth, f.radius);
    } else if (thickness) {
      this.placeSlice(this.previewPlane, center, ray, thickness);
      this.previewPlane.visible = true;
    } else if (width) {
      const axes = corridorAxes(ray)!;
      this.corridor.visible = true;
      this.axis.copy(ray);
      this.corridor.position.copy(center).addScaledVector(this.axis, -this.vec.copy(center).dot(this.axis));
      this.corridor.quaternion.setFromRotationMatrix(this.orientation.makeBasis(
        this.across.copy(axes.right), this.vec.copy(axes.up), this.axis));
      this.corridor.scale.set(width * 2 + 1, width * 2 + 1, site.radius * 2.2);
    } else if (hit.entityId !== undefined) {
      this.sphere.visible = true;
      this.sphere.position.copy(p);
      this.sphere.scale.setScalar(1.05);
      return;
    }

    const axis = f?.kind === 'cylinder' ? f.direction : thickness || width ? ray : null;
    const key = JSON.stringify([tool, grid.topologyRevision, hit.index, rangeVectorKey(center),
      f?.kind, f?.radius, f?.kind === 'cylinder' ? f.depth : null, carry, thickness, width, axis && rangeVectorKey(axis)]);
    if (key !== this.rangeCacheKey) {
      this.rangeCacheKey = key;
      for (const r of this.ranges) r.reset(!!carry);
      const candidates = this.rangeCandidates;
      candidates.length = 0;
      const add = (i: number) => {
        if (previewVoxel(grid, i, tool)) candidates.push(i);
      };
      if (f?.kind === 'sphere') grid.forEachInSphere(center.x, center.y, center.z, f.radius, add);
      else if (f?.kind === 'cylinder') grid.forEachInCylinder(center, f.direction, f.radius, f.depth, add);
      else if (width) grid.forEachInCorridor(center, ray, width, add);
      else if (thickness) {
        for (const i of grid.active.subarray(0, grid.activeCount)) {
          if (!(grid.flags[i] & FLAG_EXPOSED)) continue;
          const w = grid.worldOf(i);
          if (Math.abs((w.x - center.x) * ray.x + (w.y - center.y) * ray.y + (w.z - center.z) * ray.z) <= thickness / 2) add(i);
        }
      } else if (carry) {
        const gravity = site.gravityCenterAt(p);
        let i = hit.index;
        for (let n = 0; n <= carry && i >= 0 && !grid.isEmpty(i); n++) {
          if (grid.materialDef(i)?.requiresFreeze && !(grid.flags[i] & FLAG_FROZEN)) break;
          add(i);
          i = grid.nextCarry(i, gravity);
        }
      }
      const count = Math.min(candidates.length, maxRangeOutlines);
      const step = Math.max(1, candidates.length / maxRangeOutlines);
      for (let k = 0; k < count; k++) {
        const i = candidates[Math.floor(k * step)];
        const effect = previewVoxel(grid, i, tool);
        this.ranges[effect === 'freeze' ? 1 : 0].add(grid.worldOf(i));
      }
      for (const r of this.ranges) r.upload();
    }
    for (const r of this.ranges) r.show(true);
  }

  private toolFootprint(): Footprint | null {
    const s = this.site!,
      tool = this.selectedTool,
      levels = s.account.upgradeLevels;
    switch (tool) {
      case 'nova_lance':
      case 'stellar_excavator':
      case 'quasar_rig':
        return { kind: 'cylinder', radius: requireToolStat(tool, tool === 'nova_lance' ? 'beamRadius' : tool === 'quasar_rig' ? 'shaftRadius' : 'aoeRadius', levels),
          depth: requireToolStat(tool, tool === 'nova_lance' ? 'depth' : tool === 'quasar_rig' ? 'advance' : 'sliceThickness', levels),
          direction: this.cameraDirection };
      case 'von_neumann_union':
      case 'vacuum_collapse_post':
      case 'crunch_hammer':
      case 'seismic_thumper':
      case 'nanite_swarm':
      case 'bomb':
      case 'cryo_bomb':
      case 'singularity_crusher':
        return { kind: 'sphere', radius: requireToolStat(tool, 'aoeRadius', levels) };
      case 'heat_death_executor':
      case 'cryo_tower':
      case 'dyson_cooler':
        return { kind: 'sphere', radius: requireToolStat(tool, 'auraRadius', levels) };
      case 'cosmic_menagerie':
        return { kind:'sphere', radius:requireToolStat(tool,'tetherRange',levels) };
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
    bit.size = (opts.size ?? 0.16 + Math.random() * 0.14) * 1.35 * Math.max(1, (this.site?.detailSize ?? 19) / 25);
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

  private burstMaterial(p: Vec3, matId: MaterialId, phase: MaterialState, hitOnly: boolean) {
    const site = this.site;
    if (!site || this.burstBudget <= 16 || this.active >= maxParticles - 16) return;
    const mat = getMaterial(matId);
    const frozenFluid = phase === 'solid' && mat.state !== 'solid';
    const pal = site.template.paletteOverrides?.[matId];
    const baseHex = phaseColorHex(mat, phase, pal);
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
      if (phase === 'gas') return;
      const chipKind: DebrisKind =
        frozenFluid || mat.id === 'diamond' || mat.id === 'silicon_carbide'
          ? 'shard'
          : mat.category === 'metal' || mat.id === 'magma' || phase === 'plasma' || mat.id === 'tech_core'
            ? 'spark'
            : phase === 'liquid'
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

    if (phase === 'liquid' && mat.id === 'magma') {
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

    if (phase === 'plasma') {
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

    if (phase === 'liquid' || phase === 'gas') {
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
      if (phase === 'liquid') {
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
    const rim = color === 0xff453a ? this.beamMaterial(0xff6b4a, 0.85) : this.beamMaterial(color, Math.min(1, 3 * opacity));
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
    ring.left = ring.duration = implosion ? 0.4 : 0.6;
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
  update(dt: number, camera: THREE.PerspectiveCamera, reducedMotion: boolean, target: THREE.Vector3) {
    this.voxelBudget = 64;
    if (!this.site) return;
    this.reducedMotion = reducedMotion;
    this.time += reducedMotion ? 0 : dt;
    this.burstBudget = 96;
    const t = this.time;
    camera.getWorldDirection(this.cameraDirection);
    this.cameraOrigin.copy(camera.position);
    this.across.setFromMatrixColumn(camera.matrixWorld, 0);
    this.axis.setFromMatrixColumn(camera.matrixWorld, 1);
    const radius = this.site.detailRadius;
    const depth = camera.position.distanceTo(target);
    const height = Math.max(1, this.overlay.clientHeight);
    const width = this.overlay.clientWidth;
    const unit = 2 * depth * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) / height;
    const scale = unit * Math.min(16, height / 48);
    this.barge.position.copy(target).addScaledVector(this.across, unit * (width / 2 - this.drawerInset - 78))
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
    this.impactHeadTime = Math.max(0, this.impactHeadTime - dt);
    this.impactHead.visible = this.impactHeadRay.visible = this.impactHeadTime > 0;
    if (this.impactHead.visible) {
      const wheel = this.selectedTool === 'stellar_excavator';
      this.impactHead.position.copy(this.impactHeadTarget).addScaledVector(this.impactAxis,
        wheel ? -.3 : this.selectedTool === 'crunch_hammer' ? 2 + this.impactHeadTime * 6 : -6);
      const fade = THREE.MathUtils.smoothstep(this.impactHeadTime, 0, 0.35);
      this.impactHead.scale.setScalar(wheel ? this.headRadius : 2);
      this.impactHeadRay.material.opacity = 0.72 * fade;
      for (const material of this.impactHeadMaterials) material.opacity = fade;
      if (this.selectedTool === 'crunch_hammer') this.impactHead.quaternion.setFromUnitVectors(up, this.impactAxis);
      else this.impactHead.lookAt(this.impactHeadTarget);
      if (wheel && !reducedMotion) this.impactHead.rotateZ(t * 5);
      this.vec.subVectors(this.impactHead.position, this.impactHeadTarget);
      this.impactHeadRay.position.copy(this.impactHeadTarget).addScaledVector(this.vec, 0.5);
      this.impactHeadRay.scale.set(1, this.vec.length(), 1);
      this.impactHeadRay.quaternion.setFromUnitVectors(up, this.vec.normalize());
    }
    this.cutTime = Math.max(0, this.cutTime - dt);
    this.cutPlane.visible = this.cutTime > 0;
    this.cutPlane.material.opacity = this.cutTime * 1.1;
    const rim = this.cutPlane.children[0] as THREE.Mesh<THREE.TorusGeometry, THREE.MeshBasicMaterial>;
    rim.material.opacity = Math.min(1, this.cutTime * 3);
    if (this.site && this.pools.length && (this.poolTick += dt) > 0.4) {
      this.poolTick = 0;
      const g = this.site.grid;
      for (const p of this.pools) {
        let k = 0;
        for (const i of p.lit) if (!g.isEmpty(i)) k += g.flags[i] & FLAG_FROZEN && g.materialDef(i)!.state !== 'solid' ? 0.3 : 1;
        p.sprite.material.opacity = p.base * k / Math.max(1, p.lit.length);
      }
    }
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
    this.singularity.scale.setScalar(Math.max(1.1, this.site.detailSize * 0.065) * this.collapseTime / CRUSHER_IMPLOSION_SEC);
    for (const r of this.rings) {
      r.left -= dt;
      r.mesh.visible = r.left > 0;
      if (!r.mesh.visible) continue;
      const ratio = r.implosion ? r.left / 0.4 : 1 - r.left / r.duration;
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
        const length = 2.2 * this.site!.radius;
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
    this.haloMap.dispose();
    for (const sprite of this.coronas) sprite.material.dispose();
    this.guideMat.dispose();
    this.roadTexture.dispose();
    for (const material of this.impactHeadMaterials) material.dispose();
    this.quarantine.remove(this.ark);
    this.group.remove(this.barge, ...this.activeHeads.values());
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
