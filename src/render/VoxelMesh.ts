import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { hashInt } from '../core/rng.ts';
import { getVoxelMaxHp, paintGlow, paintRgb, paintScale, phaseColorHex } from '../data/index.ts';
import type { MaterialDef, MaterialState } from '../data/index.ts';
import type { Site } from '../world/Site.ts';
import { FLAG_EXPOSED, FLAG_FLASH } from '../world/VoxelGrid.ts';
import { createVoxelTextures } from './VoxelTextures.ts';

const batchIndex = {
  rock: 0,
  sand: 1,
  metal: 2,
  crystal: 3,
  city: 4,
  molten: 5,
  plasma: 6,
  denseGas: 7,
  fluid: 8,
  air: 9,
  exotic: 10,
  exoticFluid: 11,
  paper: 12,
  filament: 13,
  higgs: 14,
  clockwork: 15,
  filamentFluid: 16,
  luminous: 17,
  mist: 18,
} as const;

const CRACK_STAGES = 5;
const UPLOAD_PAGE = 64;
const TREMBLE_SEC = 0.13;

function batchScale(batch: number) {
  return batch === batchIndex.air ? 0.86 : batch === batchIndex.denseGas ? 0.92 : 1;
}

function batchFor(m: MaterialDef, phase: MaterialState): number {
  const frozen = phase === 'solid';
  switch (m.id) {
    case 'bureaucratic_paperwork': return batchIndex.paper;
    case 'cosmic_web_strand': return frozen ? batchIndex.filament : batchIndex.filamentFluid;
    case 'axion_mist': return frozen ? batchIndex.filament : batchIndex.fluid;
    case 'topological_defect': return batchIndex.filament;
    case 'higgs_condensate': return frozen ? batchIndex.higgs : batchIndex.fluid;
    case 'primordial_singularity': return frozen ? batchIndex.higgs : batchIndex.plasma;
    case 'chronon_lattice': return frozen ? batchIndex.clockwork : batchIndex.fluid;
    case 'dyson_panel': return batchIndex.clockwork;
    case 'carbon_diamond_core': return batchIndex.crystal;
    case 'cmb_fossil_crust': return batchIndex.sand;
    case 'exotic_negative_matter': return batchIndex.exotic;
  }
  if (m.id === 'city_block' || m.id === 'ancient_monolith') return batchIndex.city;
  if (frozen && m.state !== 'solid') {
    return m.id === 'metallic_hydrogen' ? batchIndex.metal : batchIndex.crystal;
  }
  if (m.state === 'solid') {
    if (m.id === 'quartz' || m.id === 'iron_oxide_sand' || m.id === 'biosphere') return batchIndex.sand;
    if (m.id === 'diamond' || m.id === 'silicon_carbide' || m.id === 'obsidian_glass' || m.id === 'ice_crystal' || m.id === 'bismuth_crystal')
      return batchIndex.crystal;
    if (m.category === 'metal' || m.id === 'tech_core' || m.id === 'neutronium' || m.id === 'neutron_crust')
      return batchIndex.metal;
    return batchIndex.rock;
  }
  if (m.id === 'event_horizon') return batchIndex.exotic;
  if (m.id === 'dark_matter') return batchIndex.exoticFluid;
  if (phase === 'gas') return m.id === 'air' || m.state === 'liquid' ? batchIndex.air : batchIndex.denseGas;
  if (phase === 'plasma') return batchIndex.plasma;
  return m.id === 'magma' || m.id === 'liquid_sulfur' ? batchIndex.molten : batchIndex.fluid;
}

function crackTint(m: MaterialDef, phase: MaterialState): number {
  if (
    (phase === 'solid' && m.state !== 'solid') ||
    m.id === 'diamond' ||
    m.id === 'silicon_carbide' ||
    m.id === 'ice_crystal' ||
    m.id === 'bismuth_crystal'
  )
    return 0xe8fcff;
  if (m.id === 'magma' || m.id === 'dense_iron_core' || m.id === 'liquid_sulfur') return 0xffe88c;
  if (m.id === 'stellar_plasma' || m.id === 'fusion_core_plasma' || m.id === 'star_cluster') return 0xfff5bd;
  if (m.id === 'event_horizon' || m.id === 'dark_matter' || m.id === 'neutronium' || m.id === 'neutron_crust' || m.id === 'ancient_monolith')
    return 0xc7a8ff;
  if (m.id === 'tech_core') return 0x8ef5ff;
  return 0x171522;
}

export class VoxelMesh {
  readonly group = new THREE.Group();
  private box = new THREE.BoxGeometry(1, 1, 1);
  private crackBox = new THREE.BoxGeometry(1.018, 1.018, 1.018);
  private geometry = new RoundedBoxGeometry(1, 1, 1, 1, 0.055);
  private crackGeometry = new RoundedBoxGeometry(1.018, 1.018, 1.018, 1, 0.056);
  private textures = createVoxelTextures();

  private materials: THREE.Material[];
  private crackMaterials: THREE.MeshBasicMaterial[];
  private fluidMat: THREE.MeshStandardMaterial;
  private glowMat: THREE.MeshBasicMaterial;
  private moltenMat: THREE.MeshStandardMaterial;
  private denseGasMat: THREE.MeshStandardMaterial;

  private lastFlashes = new Set<number>();
  private flashes = new Set<number>();
  private trembles = new Map<number, number>();
  private batches: THREE.InstancedMesh[] = [];
  private uploads: Set<number>[] = [];
  private owners: number[][] = [];
  private slot = new Int32Array();
  private batch = new Int8Array();

  private crackMeshes: THREE.InstancedMesh[] = [];
  private crackUploads: Set<number>[] = [];
  private crackOwners: number[][] = [];
  private crackSlot = new Int32Array();
  private crackStage = new Int8Array();

  private dirty = new Set<number>();
  private site: Site | null = null;
  private unsubscribe?: () => void;
  private matrix = new THREE.Matrix4();
  private quat = new THREE.Quaternion();
  private euler = new THREE.Euler();
  private posVec = new THREE.Vector3();
  private scaleVec = new THREE.Vector3();
  private color = new THREE.Color();
  private accent = new THREE.Color();
  private elapsed = 0;
  private glow: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial> | null = null;
  private glowSlot = new Int32Array();

  constructor() {
    for (const geometry of [this.geometry, this.box]) {
    const normals = geometry.getAttribute('normal');
    const colors: number[] = [];
    for (let i = 0; i < normals.count; i++) {
      const shade = 0.86 + 0.10 * normals.getY(i) + 0.04 * normals.getZ(i);
      colors.push(shade, shade, shade);
    }
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    }

    const b = this.textures.bundles;
    const rockMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      map: b.rock.map,
      bumpMap: b.rock.bumpMap,
      bumpScale: 0.055,
      roughness: 0.82,
      metalness: 0.04,
    });
    const sandMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      map: b.sand.map,
      bumpMap: b.sand.bumpMap,
      bumpScale: 0.045,
      roughness: 0.90,
      metalness: 0.02,
    });
    const metalMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      map: b.metal.map,
      bumpMap: b.metal.bumpMap,
      bumpScale: 0.05,
      roughness: 0.30,
      metalness: 0.45,
    });
    const crystalMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      map: b.crystal.map,
      bumpMap: b.crystal.bumpMap,
      bumpScale: 0.055,
      roughness: 0.22,
      metalness: 0.14,
    });
    const cityMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      map: b.city.map,
      bumpMap: b.city.bumpMap,
      bumpScale: 0.045,
      emissive: 0xffc478,
      emissiveMap: b.city.emissiveMap,
      emissiveIntensity: 0.95,
      roughness: 0.68,
    });
    this.moltenMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      map: b.molten.map,
      emissive: 0xff5b1f,
      emissiveMap: b.molten.map,
      emissiveIntensity: 0.55,
      roughness: 0.55,
      transparent: true,
      opacity: 0.96,
      depthWrite: true,
    });
    this.glowMat = new THREE.MeshBasicMaterial({
      vertexColors: true,
      map: b.plasma.map,
      transparent: true,
      opacity: 0.95,
      depthWrite: true,
      toneMapped: false,
    });
    this.denseGasMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      map: b.denseGas.map,
      bumpMap: b.denseGas.bumpMap,
      bumpScale: 0.03,
      roughness: 0.46,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
    });
    this.fluidMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      map: b.fluid.map,
      bumpMap: b.fluid.bumpMap,
      bumpScale: 0.03,
      roughness: 0.16,
      metalness: 0.08,
      transparent: true,
      opacity: 0.64,
      depthWrite: false,
    });
    const airMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      map: b.air.map,
      transparent: true,
      roughness: 0.72,
      opacity: 0.28,
      depthWrite: false,
    });
    const exoticMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      map: b.exotic.map,
      bumpMap: b.exotic.bumpMap,
      bumpScale: 0.05,
      roughness: 0.42,
      metalness: 0.25,
    });
    const exoticFluidMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      map: b.exotic.map,
      transparent: true,
      opacity: 0.4,
      depthWrite: false,
      roughness: 0.35,
    });

    this.materials = [
      rockMat,
      sandMat,
      metalMat,
      crystalMat,
      cityMat,
      this.moltenMat,
      this.glowMat,
      this.denseGasMat,
      this.fluidMat,
      airMat,
      exoticMat,
      exoticFluidMat,
      ...(['paper', 'filament', 'higgs', 'clockwork'] as const).map(key => new THREE.MeshStandardMaterial({
        vertexColors: true, ...b[key], ...(key === 'filament' ? { emissive: 0xc8beff, emissiveIntensity: 0.65 } : {}), bumpScale: key === 'paper' ? 0.045 : 0.08,
        roughness: key === 'paper' ? 0.9 : 0.42, metalness: key === 'clockwork' ? 0.42 : 0.06,
      })),
    ];
    const filamentFluid = this.materials[batchIndex.filament].clone();
    filamentFluid.transparent = true;
    filamentFluid.opacity = 0.62;
    filamentFluid.depthWrite = false;
    this.materials.push(filamentFluid);
    this.materials.push(
      new THREE.MeshBasicMaterial({ vertexColors: true, map: b.plasma.map, toneMapped: false }),
      new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.3, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }),
    );
    this.uploads = this.materials.map(() => new Set<number>());

    this.crackMaterials = this.textures.cracks.map(
      (tex) =>
        new THREE.MeshBasicMaterial({
          map: tex,
          transparent: true,
          opacity: 0.94,
          depthWrite: false,
          polygonOffset: true,
          polygonOffsetFactor: -3,
          polygonOffsetUnits: -3,
        }),
    );
    this.crackUploads = this.crackMaterials.map(() => new Set<number>());
  }

  setSite(site: Site | null) {
    this.unsubscribe?.();
    this.site = site;
    this.group.clear();
    this.glow?.geometry.dispose();
    this.glow?.material.dispose();
    this.glow = null;
    this.batches.forEach((mesh) => mesh.dispose());
    this.crackMeshes.forEach((mesh) => mesh.dispose());
    this.batches = [];
    this.crackMeshes = [];
    this.owners = this.materials.map(() => []);
    this.crackOwners = this.crackMaterials.map(() => []);
    this.uploads.forEach(pages => pages.clear());
    this.crackUploads.forEach(pages => pages.clear());
    this.flashes.clear();
    this.lastFlashes.clear();
    this.trembles.clear();
    this.dirty.clear();
    if (!site) return;

    const capacity = site.grid.material.length;
    this.slot = new Int32Array(capacity);
    this.batch = new Int8Array(capacity).fill(-1);
    this.crackSlot = new Int32Array(capacity);
    this.crackStage = new Int8Array(capacity).fill(-1);

    for (const material of this.materials) {
      const mesh = this.makeBatch(site.template.tier >= 6 ? this.box : this.geometry, material, 128);
      mesh.renderOrder = material.depthWrite ? -3 : -1;
      this.batches.push(mesh);
    }
    for (const material of this.crackMaterials) {
      const mesh = this.makeBatch(site.template.tier >= 6 ? this.crackBox : this.crackGeometry, material, 32);
      mesh.visible = false;
      mesh.renderOrder = -2;
      this.crackMeshes.push(mesh);
    }

    const gridOff = site.grid.onChange((i) => {
      this.dirty.add(i);
    });
    const hitOff = site.bus.on('voxel:damaged', ({ index }) => {
      this.flashes.add(index);
      this.dirty.add(index);
      if (this.trembles.size < 96 || this.trembles.has(index)) this.trembles.set(index, TREMBLE_SEC);
    });
    this.unsubscribe = () => {
      gridOff();
      hitOff();
    };
    this.buildGlow(site);
    for (const i of site.grid.sortedActive()) this.write(i);
    this.upload();
  }

  /** One additive point per luminous voxel: reads as bloom, costs one draw call. */
  private buildGlow(site: Site) {
    const { grid } = site, cells: number[] = [];
    for (const i of grid.active.subarray(0, grid.activeCount)) if (paintGlow(grid.colorOverride[i]) >= 0.25) cells.push(i);
    this.glowSlot = new Int32Array(grid.material.length).fill(-1);
    if (!cells.length) return;
    const pos = new Float32Array(cells.length * 3), size = new Float32Array(cells.length);
    cells.forEach((i, n) => { const p = grid.worldOf(i), g = paintGlow(grid.colorOverride[i]); pos.set([p.x, p.y, p.z], n * 3); size[n] = 2.6 + 3.4 * g * g; this.glowSlot[i] = n; });
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('size', new THREE.BufferAttribute(size, 1));
    geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(cells.length * 3), 3).setUsage(THREE.DynamicDrawUsage));
    const mat = new THREE.ShaderMaterial({ uniforms: { strength: { value: 0.16 }, scale: { value: 1 } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
      vertexShader: `attribute float size; attribute vec3 color; uniform float scale; varying vec3 c; void main(){ c=color; vec4 m=modelViewMatrix*vec4(position,1.); gl_Position=projectionMatrix*m; gl_PointSize=min(220.,size*scale/-m.z); }`,
      fragmentShader: `uniform float strength; varying vec3 c; void main(){ float d=2.*length(gl_PointCoord-.5); float a=max(0.,1.-d); gl_FragColor=vec4(c*a*a*strength,1.); }` });
    this.glow = new THREE.Points(geo, mat);
    this.glow.frustumCulled = false; this.glow.renderOrder = 1;
    this.glow.onBeforeRender = (gpu, _s, cam) => { mat.uniforms.scale.value = gpu.domElement.height * 0.5 * (cam as THREE.PerspectiveCamera).projectionMatrix.elements[5]; };
    this.group.add(this.glow);
  }
  private writeGlow(i: number, color: THREE.Color | null, k = 1) {
    const n = this.glowSlot[i];
    if (n === undefined || n < 0 || !this.glow) return;
    const a = this.glow.geometry.getAttribute('color') as THREE.BufferAttribute;
    a.setXYZ(n, (color?.r ?? 0) * k, (color?.g ?? 0) * k, (color?.b ?? 0) * k);
    a.needsUpdate = true;
  }
  private makeBatch(geometry: THREE.BufferGeometry, material: THREE.Material | THREE.Material[], capacity: number) {
    const mesh = new THREE.InstancedMesh(geometry, material, capacity);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 3), 3).setUsage(THREE.DynamicDrawUsage);
    mesh.count = 0;
    mesh.frustumCulled = false;
    this.group.add(mesh);
    return mesh;
  }
  private ensureSlot(pool: THREE.InstancedMesh[], index: number) {
    const mesh = pool[index];
    if (mesh.count < mesh.instanceMatrix.count) return mesh;
    const next = this.makeBatch(mesh.geometry, mesh.material, mesh.count * 2);
    next.count = mesh.count;
    next.instanceMatrix.array.set(mesh.instanceMatrix.array);
    next.instanceColor!.array.set(mesh.instanceColor!.array);
    next.visible = mesh.visible;
    next.renderOrder = mesh.renderOrder;
    this.group.remove(mesh);
    mesh.dispose();
    pool[index] = next;
    return next;
  }

  private remove(i: number, b: number) {
    const mesh = this.batches[b],
      owners = this.owners[b],
      slot = this.slot[i],
      last = --mesh.count;
    if (slot !== last) {
      const moved = owners[last];
      owners[slot] = moved;
      this.slot[moved] = slot;
      mesh.getMatrixAt(last, this.matrix);
      mesh.setMatrixAt(slot, this.matrix);
      mesh.getColorAt(last, this.color);
      mesh.setColorAt(slot, this.color);
      this.touch(b, slot);
    }
    owners.pop();
    this.batch[i] = -1;
  }

  private removeCrack(i: number) {
    const st = this.crackStage[i];
    if (st < 0) return;
    const mesh = this.crackMeshes[st],
      owners = this.crackOwners[st],
      slot = this.crackSlot[i],
      last = --mesh.count;
    if (slot !== last) {
      const moved = owners[last];
      owners[slot] = moved;
      this.crackSlot[moved] = slot;
      mesh.getMatrixAt(last, this.matrix);
      mesh.setMatrixAt(slot, this.matrix);
      mesh.getColorAt(last, this.color);
      mesh.setColorAt(slot, this.color);
      this.touchCrack(st, slot);
    }
    owners.pop();
    this.crackStage[i] = -1;
    mesh.visible = mesh.count > 0;
  }

  private composeMatrix(i: number, scale: number, withSpin: boolean) {
    const p = this.site!.grid.worldOf(i);
    const t = this.trembles.get(i) ?? 0;
    const norm = t > 0 ? t / TREMBLE_SEC : 0;
    const s = scale * (norm > 0 ? 1 - 0.05 * Math.sin(norm * Math.PI) : 1);
    let ox = 0;
    let oy = 0;
    if (norm > 0) {
      const h = hashInt(i ^ Math.round(t * 250));
      ox = ((h & 255) / 255 - 0.5) * 0.055 * norm;
      oy = (((h >>> 8) & 255) / 255 - 0.5) * 0.055 * norm;
    }
    this.posVec.set(p.x + ox, p.y + oy, p.z);
    if (withSpin) {
      const h = hashInt(i ^ this.site!.seed);
      this.euler.set(
        ((h & 3) * Math.PI) / 2,
        (((h >>> 2) & 3) * Math.PI) / 2,
        (((h >>> 4) & 3) * Math.PI) / 2,
      );
      this.quat.setFromEuler(this.euler);
    } else {
      this.quat.identity();
    }
    this.scaleVec.set(s, s, s);
    this.matrix.compose(this.posVec, this.quat, this.scaleVec);
  }

  private placeCrack(i: number, stage: number, m: MaterialDef, phase: MaterialState) {
    const oldStage = this.crackStage[i];
    if (oldStage !== stage && oldStage >= 0) this.removeCrack(i);
    if (this.crackStage[i] < 0) {
      if (this.site!.template.tier >= 6 && this.crackMeshes.reduce((n, m) => n + m.count, 0) >= 4000) return;
      const mesh = this.ensureSlot(this.crackMeshes, stage);
      this.crackStage[i] = stage;
      this.crackSlot[i] = mesh.count++;
      this.crackOwners[stage].push(i);
      this.composeMatrix(i, 1, true);
      mesh.setMatrixAt(this.crackSlot[i], this.matrix);
      mesh.visible = true;
    }
    const slot = this.crackSlot[i];
    const mesh = this.crackMeshes[stage];
    this.color.setHex(crackTint(m, phase));
    mesh.setColorAt(slot, this.color);
    this.touchCrack(stage, slot);
  }

  private write(i: number) {
    const s = this.site!,
      grid = s.grid,
      m = grid.materialDef(i),
      flags = grid.flags[i];
    const phase = grid.phaseOf(i);
    let next = -1;
    const paint = grid.colorOverride[i], painted = paint && paint !== 0xf4fbff + 1, glowK = paintGlow(paint), frozenFluid = phase === 'solid' && m?.state !== 'solid';
    if (m && phase && flags & FLAG_EXPOSED) {
      next = batchFor(m, phase);
      if (painted && !frozenFluid && m.id !== 'event_horizon') {
        if (glowK >= 0.45) next = batchIndex.luminous;
        else if (phase !== 'solid' && glowK > 0) next = batchIndex.mist;
      }
    }

    const old = this.batch[i];
    if (old !== next && old >= 0) this.remove(i, old);
    if (next < 0 || !m || !phase) {
      this.removeCrack(i);
      this.trembles.delete(i);
      this.writeGlow(i, null);
      return;
    }
    const mesh = old === next ? this.batches[next] : this.ensureSlot(this.batches, next);
    if (old !== next) {
      this.batch[i] = next;
      this.slot[i] = mesh.count++;
      this.owners[next].push(i);
      this.composeMatrix(i, batchScale(next) * paintScale(grid.colorOverride[i]), false);
      mesh.setMatrixAt(this.slot[i], this.matrix);
    }

    const palette = s.template.paletteOverrides?.[m.id];
    const ice = phase === 'solid' && m.state !== 'solid';
    if (ice) {
      this.color.set(palette?.frozenColorHex ?? m.frozenColorHex ?? '#a8d8ef');
      if (painted || m.state === 'plasma' || (m.freezingPointK ?? 1) < 1)
        this.color.lerp(painted ? this.accent.setHex(paintRgb(paint)) : this.accent.set(palette?.colorHex ?? m.colorHex), painted ? 0.62 : 0.36);
      if (flags & FLAG_FLASH) this.color.lerp(this.accent.set(0xc9f9ff), 0.12);
    } else if (phase !== m.state && !(painted && glowK)) this.color.set(phaseColorHex(m, phase, palette));
    else if (painted) this.color.setHex(paintRgb(paint));
    else this.color.set(palette?.colorHex ?? m.colorHex);

    if (painted && glowK && !frozenFluid) this.writeGlow(i, this.color, glowK); else this.writeGlow(i, this.color, frozenFluid ? 0.25 * glowK : 0);
    if (next === batchIndex.luminous) this.color.multiplyScalar(0.62 + 0.5 * glowK);
    if (next === batchIndex.plasma && !grid.colorOverride[i])
      this.color.lerp(
        this.accent.set(palette?.emissiveHex ?? m.emissiveHex ?? m.colorHex),
        m.requiresFreeze ? 0.09 : 0.14,
      );

    let neighbors = 0;
    grid.forEachNeighbor(i, (n) => {
      if (!grid.isEmpty(n)) neighbors++;
    });
    const hp = grid.hp[i] / getVoxelMaxHp(m, phase, s.hpScale);
    const grain = ice ? 0.16 : 0.06;
    const jitter = 1 + grain * ((2 * hashInt(i ^ s.seed)) / 4294967296 - 1);
    // Keep textures vibrant while cracks convey structural damage cleanly.
    this.color.multiplyScalar(jitter * (1 - 0.032 * neighbors) * (0.90 + 0.10 * hp));
    if (this.flashes.has(i)) this.color.lerp(this.accent.set(0xffffff), 0.52);
    mesh.setColorAt(this.slot[i], this.color);
    this.touch(next, this.slot[i]);

    if (hp < 0.995 && phase !== 'gas') {
      const stage = Math.min(CRACK_STAGES - 1, Math.floor((1 - hp) * CRACK_STAGES));
      this.placeCrack(i, stage, m, phase);
    } else {
      this.removeCrack(i);
    }
  }

  private touch(batch: number, slot: number) {
    this.uploads[batch].add(Math.floor(slot / UPLOAD_PAGE));
  }
  private touchCrack(stage: number, slot: number) {
    this.crackUploads[stage].add(Math.floor(slot / UPLOAD_PAGE));
  }
  private uploadPool(meshes: THREE.InstancedMesh[], updates: Set<number>[]) {
    for (const [index, mesh] of meshes.entries()) {
      const pages = updates[index];
      if (!pages.size) continue;
      for (const page of pages) {
        const start = page * UPLOAD_PAGE;
        const count = Math.min(UPLOAD_PAGE, mesh.count - start);
        if (count <= 0) continue;
        mesh.instanceMatrix.addUpdateRange(start * 16, count * 16);
        mesh.instanceColor!.addUpdateRange(start * 3, count * 3);
      }
      mesh.instanceMatrix.needsUpdate = mesh.instanceColor!.needsUpdate = true;
      pages.clear();
    }
  }
  private upload() {
    this.uploadPool(this.batches, this.uploads);
    this.uploadPool(this.crackMeshes, this.crackUploads);
  }

  private applyTrembleTransform(i: number) {
    const b = this.batch[i];
    if (b >= 0) {
      this.composeMatrix(i, batchScale(b) * paintScale(this.site!.grid.colorOverride[i]), false);
      this.batches[b].setMatrixAt(this.slot[i], this.matrix);
      this.touch(b, this.slot[i]);
    }
    const st = this.crackStage[i];
    if (st >= 0) {
      this.composeMatrix(i, 1, true);
      this.crackMeshes[st].setMatrixAt(this.crackSlot[i], this.matrix);
      this.touchCrack(st, this.crackSlot[i]);
    }
  }

  update(dt: number, reducedMotion: boolean) {
    if (reducedMotion) {
      this.flashes.clear();
      for (const i of this.trembles.keys()) {
        this.trembles.delete(i);
        this.applyTrembleTransform(i);
      }
    }
    this.elapsed += dt;
    this.fluidMat.opacity = 0.64 + 0.03 * Math.sin(2 * this.elapsed);
    this.glowMat.opacity = 0.94 + 0.015 * Math.sin(2.7 * this.elapsed);

    if (!reducedMotion && dt > 0) {
      const { bundles } = this.textures;
      bundles.plasma.map.offset.set((this.elapsed * 0.035) % 1, (this.elapsed * 0.025) % 1);
      bundles.molten.map.offset.set((this.elapsed * 0.018) % 1, (this.elapsed * -0.015) % 1);
      bundles.air.map.offset.set((this.elapsed * 0.018) % 1, (-this.elapsed * 0.028) % 1);
      bundles.denseGas.map.offset.x = (this.elapsed * 0.04) % 1;
      bundles.fluid.map.offset.set((this.elapsed * 0.045) % 1, (this.elapsed * 0.025) % 1);
      if (bundles.fluid.bumpMap) bundles.fluid.bumpMap.offset.copy(bundles.fluid.map.offset);
      if (bundles.denseGas.bumpMap) bundles.denseGas.bumpMap.offset.copy(bundles.denseGas.map.offset);
    }

    if (this.trembles.size && this.site) {
      for (const [i, left] of this.trembles) {
        const nextLeft = left - dt;
        if (nextLeft <= 0) this.trembles.delete(i);
        else this.trembles.set(i, nextLeft);
        if (this.batch[i] >= 0) this.applyTrembleTransform(i);
      }
    }

    for (const i of this.lastFlashes) this.dirty.add(i);
    this.lastFlashes.clear();
    const deadline = dt === 0 ? Infinity : performance.now() + 3.5;
    let n = 0;
    for (const i of this.dirty) {
      this.write(i);
      this.dirty.delete(i);
      if (this.flashes.delete(i)) this.lastFlashes.add(i);
      if (++n % 16 === 0 && performance.now() >= deadline) break;
    }
    this.upload();
  }

  get count() {
    return this.batches.reduce((sum, b) => sum + b.count, 0);
  }

  dispose() {
    this.setSite(null);
    this.box.dispose();
    this.crackBox.dispose();
    this.geometry.dispose();
    this.crackGeometry.dispose();
    this.textures.dispose();
    for (const m of this.materials) m.dispose();
    for (const m of this.crackMaterials) m.dispose();
  }
}
