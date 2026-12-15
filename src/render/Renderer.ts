import { acceptsGas } from '../world/damage.ts';
import { isCoolingDevice } from '../entities/Device.ts';
import { relocatable } from '../tools/ToolSystem.ts';
import * as THREE from 'three';
import { mulberry32 } from '../core/rng.ts';
import type { Vec3 } from '../core/rng.ts';
import type { Site } from '../world/Site.ts';
import type { AssetLoader } from './AssetLoader.ts';
import { CameraRig } from './CameraRig.ts';
import { Effects } from './Effects.ts';
import { pickVoxel } from './Picking.ts';
import type { PickResult } from './Picking.ts';
import { VoxelMesh } from './VoxelMesh.ts';
import { createStudioEnvMap } from './VoxelTextures.ts';

import { EntityRenderer } from './EntityRenderer.ts';
import type { RenderEntity } from './EntityRenderer.ts';
export type { RenderEntity } from './EntityRenderer.ts';

export class Renderer {
  readonly rig: CameraRig;
  readonly effects: Effects;
  readonly voxels = new VoxelMesh();
  private canvas: HTMLCanvasElement;

  private scene = new THREE.Scene();
  private gpu: THREE.WebGLRenderer;
  private envMap: THREE.Texture;
  private stars: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private backdrop: THREE.Texture | null;
  private site: Site | null = null;
  private observer: ResizeObserver;
  private screenRect: DOMRect;
  private ray = new THREE.Raycaster();
  private ndc = new THREE.Vector2();
  private vec = new THREE.Vector3();
  private entities: EntityRenderer;
  reducedMotion = false;
  private offBeep?: () => void;
  private fps = 60;

  constructor(canvas: HTMLCanvasElement, assets: AssetLoader) {
    this.canvas = canvas;
    this.screenRect = canvas.getBoundingClientRect();
    this.entities = new EntityRenderer(assets);
    this.scene.add(this.entities.group);
    this.gpu = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: false,
      preserveDrawingBuffer: true,
      powerPreference: 'high-performance',
    });
    this.gpu.setClearColor(0x111329);
    this.gpu.outputColorSpace = THREE.SRGBColorSpace;
    this.envMap = createStudioEnvMap(this.gpu);
    this.scene.environment = this.envMap;
    this.scene.environmentIntensity = 0.72;
    this.rig = new CameraRig(canvas, (x, y) => this.pick(x, y));
    this.effects = new Effects(assets, canvas.parentElement ?? document.body, (p) => this.worldToScreen(p));
    this.scene.add(this.effects.group, this.voxels.group);
    this.backdrop = assets.backdrop;
    this.scene.background = this.backdrop;
    const key = new THREE.DirectionalLight(0xffddac, 2.15),
      rim = new THREE.DirectionalLight(0x8ccfff, 2.05);
    key.position.set(-4, 7, 5);
    rim.position.set(3, 2, -5);
    this.scene.add(key, rim, new THREE.HemisphereLight(0xf0e7ff, 0x797598, 1.12));

    const rng = mulberry32(0x51a7),
      points = [],
      phase = [];
    for (let i = 0; i < 420; i++) {
      const y = 2 * rng() - 1,
        angle = rng() * 2 * Math.PI,
        r = 150 + 50 * rng(),
        h = Math.sqrt(1 - y * y);
      points.push(r * h * Math.cos(angle), r * y, r * h * Math.sin(angle));
      phase.push(rng() * 6.28);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
    geo.setAttribute('phase', new THREE.Float32BufferAttribute(phase, 1));
    const mat = new THREE.ShaderMaterial({
      uniforms: { time: { value: 0 }, pixelRatio: { value: 1 } },
      transparent: true,
      depthWrite: false,
      vertexShader: `attribute float phase; uniform float time; uniform float pixelRatio; varying float light;
        void main(){light=.60+.22*sin(time*.63+phase);gl_PointSize=(.8+.18*phase)*pixelRatio;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader: `varying float light; void main(){float a=1.-smoothstep(.06,.5,length(gl_PointCoord-.5));
        gl_FragColor=vec4(.80,.89,1.,a*light);}`,
    });
    this.stars = new THREE.Points(geo, mat);
    this.stars.renderOrder = -2;
    this.scene.add(this.stars);
    this.observer = new ResizeObserver(() => this.resize());
    this.observer.observe(canvas);
    this.resize();
  }

  setSite(site: Site | null) {
    this.rig.cancel();
    this.offBeep?.();
    this.offBeep = site?.bus.on('charge:beep', ({ id }) => this.entities.beep(id, site.elapsedSec));
    this.site = site;
    this.effects.setSite(site);
    this.voxels.setSite(site);
    this.setEntities([]);
    this.scene.backgroundIntensity = !site || site.template.tier < 5 ? 1 : [0.6, 0.42, 0.34, 0.26, 0.26, 0.2][site.template.tier - 5];
    if (site) this.rig.reset(site.grid.size, site.template.tier, site.template.structure.kind === 'star_system');
  }

  /** The entity system supplies read-only poses and model keys after each simulation step. */
  setEntities(entities: readonly RenderEntity[]) {
    this.effects.steam(entities);
    this.entities.sync(entities, this.rig.camera, this.site?.detailRadius ?? 1, this.site?.elapsedSec ?? 0);
  }
  pick(clientX: number, clientY: number): PickResult | null {
    if (!this.site) return null;
    const rect = this.canvas.getBoundingClientRect();
    const x = (clientX - rect.left) / rect.width,
      y = (clientY - rect.top) / rect.height;
    if (x < 0 || y < 0 || x > 1 || y > 1) return null;
    this.ray.setFromCamera(this.ndc.set(2 * x - 1, 1 - 2 * y), this.rig.camera);
    const tool = this.effects.selectedTool;
    const cooling = isCoolingDevice(tool) || tool === 'cryo_bomb';
    const voxel = pickVoxel(this.site.grid, this.ray.ray.origin, this.ray.ray.direction, { includeUnfrozenGas: cooling || acceptsGas(this.site, tool) });
    const voxelDist = voxel ? this.ray.ray.origin.distanceTo(this.vec.copy(voxel.point)) : Infinity;
    let limit = voxelDist + 0.35;
    if (voxel?.isUnfrozenGas && relocatable(tool)) {
      const { origin, direction } = this.ray.ray;
      const solid = pickVoxel(this.site.grid, origin, direction, { includeUnfrozenGas: false });
      // DDA can return the first gas voxel as a fallback on a gas-only ray.
      limit = solid && !solid.isUnfrozenGas ? origin.distanceTo(this.vec.copy(solid.point)) + 0.35 : Infinity;
    }
    const device = relocatable(tool) ? this.entities.pickDevice(this.ray.ray, limit, [tool]) : null;
    const alien = device || cooling || relocatable(tool) ? null : this.entities.pickAlien(this.ray.ray, limit);
    const hitDist = device?.dist ?? alien?.dist ?? voxelDist;
    if (!Number.isFinite(hitDist)) return null;
    this.ray.far = hitDist;
    const blocked = this.effects.blocksPick(this.ray);
    this.ray.far = Infinity;
    if (blocked) return null;
    if (device) {
      const index = device.supportIndex;
      const coords = index < 0 ? { i: 0, j: 0, k: 0 } : this.site.grid.coords(index);
      return { ...coords, index, normal: device.up, point: device.pos, hitPoint: device.hitPoint,
        adjacentIndex: -1, adjacentCoords: coords, deviceId: device.id, deviceKind: device.kind };
    }
    if (alien) {
      const idx =
        alien.supportIndex >= 0 && !this.site.grid.isEmpty(alien.supportIndex)
          ? alien.supportIndex
          : (voxel?.index ?? -1);
      const coords = idx >= 0 ? this.site.grid.coords(idx) : { i: 0, j: 0, k: 0 };
      return {
        ...coords,
        index: idx,
        normal: alien.up,
        point: alien.pos,
        hitPoint: alien.hitPoint,
        adjacentIndex: voxel?.adjacentIndex ?? -1,
        adjacentCoords: voxel?.adjacentCoords ?? { i: 0, j: 0, k: 0 },
        entityId: alien.id,
      };
    }
    return voxel;
  }
  cameraData() {
    const c = this.rig.camera,
      p = c.position,
      f = c.getWorldDirection(this.vec);
    return { origin: { x: p.x, y: p.y, z: p.z }, forward: { x: f.x, y: f.y, z: f.z } };
  }
  worldToScreen(p: Vec3) {
    const rect = this.screenRect,
      v = this.vec.copy(p).project(this.rig.camera);
    return {
      x: rect.left + (v.x + 1) * 0.5 * rect.width,
      y: rect.top + (1 - v.y) * 0.5 * rect.height,
      visible: Math.abs(v.x) <= 1 && Math.abs(v.y) <= 1 && Math.abs(v.z) <= 1,
    };
  }
  resize() {
    const w = Math.max(1, this.canvas.clientWidth),
      h = Math.max(1, this.canvas.clientHeight);
    const ratio = Math.min(devicePixelRatio, 2);
    this.gpu.setPixelRatio(ratio);
    this.gpu.setSize(w, h, false);
    this.stars.material.uniforms.pixelRatio.value = ratio;
    this.screenRect = this.canvas.getBoundingClientRect();
    this.rig.reframe(w / h);
    if (this.site || this.backdrop?.image) this.gpu.render(this.scene, this.rig.camera);
  }
  frame(dtReal: number, hit: PickResult | null) {
    if (dtReal > 0) this.fps += (1 / dtReal - this.fps) * 0.08;
    const dt = Math.min(0.1, dtReal);
    this.voxels.update(dt, this.reducedMotion);
    this.effects.hover(hit, this.rig.camera);
    this.stars.position.copy(this.rig.camera.position);
    this.effects.update(dt, this.rig.camera, this.reducedMotion, this.rig.target);
    if (!this.reducedMotion) this.stars.material.uniforms.time.value += dt;
    const camera = this.rig.camera,
      roll = this.effects.shakeAngle;
    camera.rotateZ(roll);
    this.gpu.render(this.scene, camera);
    camera.rotateZ(-roll);
    camera.updateMatrixWorld();
  }
  screenshot() {
    this.gpu.render(this.scene, this.rig.camera);
    return this.canvas.toDataURL('image/png');
  }
  perf() {
    return {
      fps: this.fps,
      drawCalls: this.gpu.info.render.calls,
      voxelInstances: this.voxels.count,
      entities: this.entities.size,
    };
  }
  dispose() {
    this.offBeep?.();
    this.observer.disconnect();
    this.rig.dispose();
    this.effects.dispose();
    this.voxels.dispose();
    this.setEntities([]);
    this.scene.background = null;
    this.scene.environment = null;
    this.envMap.dispose();
    this.entities.dispose();
    this.stars.geometry.dispose();
    this.stars.material.dispose();
    this.scene.clear();
    this.gpu.dispose();
  }
}
