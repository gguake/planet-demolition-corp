import { COSMIC_ENTITIES, isEntityId } from '../data/cosmicEntities.ts';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import logo from '../assets/images/logo_emblem.png?url';
import seal from '../assets/images/bureaucracy_seal.png?url';
import backdrop from '../assets/images/space_backdrop.jpg?url';

const urls = import.meta.glob<string>([
  '../assets/models/alien_*.glb', '../assets/models/{bomb,cryo_bomb,cryo_tower,demolition_barge,dyson_cooler,nanite_hive,seismic_thumper,slave_robot,warning_buoy}.glb',
  // Toy-voxel cosmic entities (scripts/blender/generate_cosmic_entities.py); a missing id falls back to cosmicModel().
  '../assets/models/{stellar_grazer,accretion_moth,echo_mimic,silent_sniper,web_nerve,void_angler,vacuum_gardener,causality_clerk,boltzmann_auditor,universe_shepherd}.glb',
], { eager: true, query: '?url', import: 'default' });
const images = { logo_emblem: logo, bureaucracy_seal: seal, space_backdrop: backdrop };
type Box = [number, number, number, number, number, number, number];
const eye: Box = [0, 0.82, 0.29, 0.53, 0.12, 0.08, 0xaaffec];
const models = {
  slave_robot: [[0, 0.4, 0, 0.85, 0.75, 0.6, 0xd9a863], [0, 0.93, 0, 0.76, 0.45, 0.55, 0x607d89], eye],
  bomb: [
    [0, 0.4, 0, 0.8, 0.8, 0.8, 0xc84a50],
    [0, 0.88, 0, 0.16, 0.25, 0.16, 0xeec675],
  ],
  cryo_bomb: [
    [0, 0.4, 0, 0.85, 0.8, 0.7, 0x75caed],
    [0, 0.86, 0, 0.28, 0.22, 0.28, 0xe1fbff],
  ],
  cryo_tower: [
    [0, 0.14, 0, 1, 0.28, 0.8, 0x4c697e],
    [0, 0.72, 0, 0.42, 1, 0.42, 0x9bdeec],
    [0, 1.28, 0, 0.7, 0.24, 0.7, 0xe1fcff],
  ],
  dyson_cooler: [
    [0, 0, 0, 1.9, 0.18, 0.4, 0xb19eeb],
    [0, 0, 0, 0.4, 0.18, 1.9, 0xdeb676],
    [0, 0.12, 0, 0.45, 0.3, 0.45, 0x91f1f3],
  ],
  demolition_barge: [
    [0, 0, 0, 2.4, 0.55, 1, 0xd6a868],
    [-0.25, 0.5, 0, 0.72, 0.46, 0.72, 0xb4d9dd],
    [0.8, -0.26, 0, 0.62, 0.44, 1.2, 0x67798a],
  ],
  alien_intelligent: [[0, 0.32, 0, 0.52, 0.64, 0.5, 0x76b594], [0, 0.83, 0, 0.83, 0.55, 0.55, 0x99dfb7], eye],
  alien_entropy: [[0, 0.46, 0, 0.75, 0.92, 0.58, 0x879ce2], [0, 1.04, 0, 0.46, 0.25, 0.4, 0xa1f9ff], eye],
  alien_predator: [
    [0, 0.44, 0, 0.7, 0.68, 1.2, 0xaf6976],
    [0, 0.86, 0.38, 0.68, 0.38, 0.56, 0xe88b75],
  ],
  alien_lithovore: [
    [0, 0.4, 0, 1.34, 0.8, 0.84, 0x89756d],
    [0, 0.9, 0, 0.75, 0.35, 0.66, 0xcfb598],
  ],
  alien_breeder: [[0, 0.42, 0, 1, 0.84, 0.88, 0xb08ace], [0.47, 0.82, 0, 0.32, 0.44, 0.36, 0xe3aedc], eye],
  alien_boomer: [[0, 0.53, 0, 1, 1, 0.83, 0xe18265], [0, 1.13, 0, 0.42, 0.27, 0.38, 0xffc886], eye],
  alien_thermovore: [[0, 0.42, 0, 0.9, 0.65, 0.88, 0xdf494b], [0, 0.86, 0, 0.48, 0.2, 0.36, 0xff7050], eye],
  alien_hoarder: [[0, 0.38, 0, 0.7, 0.55, 0.8, 0x38a995], [0, 0.82, -0.1, 0.42, 0.35, 0.42, 0xf5b700], eye],
  alien_frost_mite: [[0, 0.35, 0, 0.72, 0.45, 0.72, 0x81c9f8], [0, 0.72, 0, 0.32, 0.34, 0.32, 0xb5ffff], eye],
  alien_sonic_mole: [[0, 0.45, 0, 0.82, 0.68, 0.78, 0xa29ae8], [0, 0.5, 0.44, 0.3, 0.2, 0.16, 0xffcb57], eye],
  warning_buoy: [
    [0, 0, 0, 0.65, 0.65, 0.65, 0xffbf60],
    [0, 0.49, 0, 0.16, 0.5, 0.16, 0xeef5ff],
  ],
  seismic_thumper: [
    [0, 0.25, 0, 1.0, 0.5, 1.0, 0x2a3b55],
    [0, 0.9, 0, 0.48, 0.9, 0.48, 0xf5b700],
    [0, 1.48, 0, 0.28, 0.22, 0.28, 0xff7050],
  ],
  nanite_hive: [
    [0, 0.44, 0, 1.05, 0.88, 0.95, 0x38a995],
    [0, 0.96, 0, 0.72, 0.18, 0.72, 0xbb773a],
  ],
  heat_death_executor: [], stellar_excavator: [], nova_lance: [], crunch_hammer: [],
  von_neumann_union: [], quasar_rig: [], vacuum_collapse_post: [],
  alien_void_leech: [[0, 0.38, 0, 0.85, 0.68, 1.1, 0x803e74], [0, 0.52, 0.48, 0.4, 0.4, 0.24, 0xfff2d2], eye],
  alien_quantum_slime: [
    [0, 0.36, 0, 0.88, 0.72, 0.74, 0x79d7c0],
    [0.52, 0.78, 0, 0.2, 0.2, 0.2, 0xd4c4ff],
    eye,
  ],
  alien_chrono_turtle: [[0, 0.44, 0, 0.92, 0.72, 1.02, 0xbb773a], [0, 0.35, 0.62, 0.42, 0.36, 0.4, 0x38a995], eye],
  alien_bureaucrat_crab: [
    [0, 0.38, 0, 1.1, 0.54, 0.76, 0xdf494b],
    [-0.56, 0.68, 0.24, 0.24, 0.32, 0.24, 0xff826b],
    [0.56, 0.64, 0.24, 0.32, 0.4, 0.12, 0xfff2d2],
    eye,
  ],
} satisfies Record<string, Box[]>;
export type ModelKey = keyof typeof models;
type AssetStatus = 'glb' | 'procedural' | 'failed';

function normalized(model: THREE.Object3D, key: string) {
  const bounds = new THREE.Box3().setFromObject(model, true);
  const pivot = bounds.getCenter(new THREE.Vector3());
  if (!isEntityId(key) && !['cosmic_menagerie','dyson_cooler', 'demolition_barge', 'warning_buoy', 'stellar_excavator', 'nova_lance', 'crunch_hammer'].includes(key)) pivot.y = bounds.min.y;
  model.position.sub(pivot);
  return new THREE.Group().add(model);
}

function cosmicModel(key: string) {
  const model = new THREE.Group();
  const add = (geometry: THREE.BufferGeometry, color: number, y = 0, opacity = 1) => {
    const material = new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: .38,
      roughness: .35, metalness: .48, transparent: opacity < 1, opacity, depthWrite: opacity === 1, side: THREE.DoubleSide });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.y = y;
    model.add(mesh);
    return mesh;
  };
  const ring = (r: number, y: number, color: number) => {
    const m = add(new THREE.TorusGeometry(r, .045, 6, 32), color, y);
    m.rotation.x = Math.PI / 2;
    return m;
  };
  const around = (n: number, radius: number, y: number, geo: THREE.BufferGeometry, color: number) => {
    const part = add(geo, color), inst = new THREE.InstancedMesh(geo, part.material, n);
    model.remove(part);
    for (let i = 0; i < n; i++) {
      const a = i * 2 * Math.PI / n;
      inst.setMatrixAt(i, new THREE.Matrix4().makeRotationY(-a).setPosition(radius * Math.cos(a), y, radius * Math.sin(a)));
    }
    model.add(inst);
  };
  const ice = 0x70eaff, amber = 0xffae3e, violet = 0xca72ff;
  switch (key) {
    case 'cosmic_menagerie':
      add(new THREE.OctahedronGeometry(.32),ice);
      for (let i=0; i<3; i++) ring(.84-.12*i,.34*(i-1),i === 1 ? ice : 0x85f5a5);
      around(6,.86,0,new THREE.BoxGeometry(.16,.46,.18),0x305c84);
      break;
    case 'stellar_excavator':
      for (const y of [-.12, .12]) {
        ring(.9, y, y < 0 ? amber : ice);
        around(24, .94, y, new THREE.BoxGeometry(.23, .14, .12), y < 0 ? ice : amber);
      }
      model.rotation.x = Math.PI / 2;
      break;
    case 'nova_lance':
      add(new THREE.OctahedronGeometry(.42), 0xfffaf1).scale.z = 3;
      for (let i = -1; i <= 1; i++) { const hoop = ring(.55, 0, violet); hoop.rotation.x = 0; hoop.position.z = i * .4; }
      break;
    case 'crunch_hammer':
      add(new THREE.CylinderGeometry(.7, .95, .85, 8), 0x422575);
      ring(.95, -.42, amber);
      add(new THREE.CylinderGeometry(.17, .24, 1.35, 8), 0x7191a4, 1);
      break;
    case 'von_neumann_union':
      add(new THREE.IcosahedronGeometry(.62), 0x158d98, .9);
      ring(.8, .9, amber);
      around(10, 1.1, .8, new THREE.TetrahedronGeometry(.2), ice);
      break;
    case 'quasar_rig':
      add(new THREE.SphereGeometry(.44, 16, 12), 0x080519, 1.15);
      for (const sign of [-1, 1]) { const jet = add(new THREE.ConeGeometry(.19, 1, 8), ice, 1.15 + sign * .65); jet.rotation.z = sign < 0 ? Math.PI : 0; }
      ring(.68, 1.15, amber);
      around(18, .95, 1.15, new THREE.BoxGeometry(.38, .07, .18), 0xfe5931);
      break;
    case 'vacuum_collapse_post':
      add(new THREE.SphereGeometry(.88, 24, 16), violet, 1, .34);
      add(new THREE.OctahedronGeometry(.38), amber, 1);
      ring(.95, 1, ice).rotation.x = .63;
      ring(.95, 1, violet).rotation.x = -.63;
      break;
    case 'heat_death_executor':
      add(new THREE.CylinderGeometry(.54, .76, .42, 8), 0x263e5d, .21);
      add(new THREE.OctahedronGeometry(.58), ice, 1.28).scale.y = 1.58;
      for (let i = 0; i < 3; i++) ring(.82 - .14 * i, .7 + .48 * i, i === 1 ? violet : ice).rotation.z = .25;
      break;
    default: {
      if (!isEntityId(key)) return null;
      const color = COSMIC_ENTITIES[key].color, dark = 0x172142;
      const orb = (x: number, y: number, z: number, r: number, c: number = color) => {
        const m = add(new THREE.IcosahedronGeometry(r,1),c,y);
        m.position.set(x,y,z);
        return m;
      };
      const branch = (end: THREE.Vector3, c: number = color) => {
        const m = add(new THREE.CylinderGeometry(.018,.044,end.length(),5),c);
        m.position.copy(end).multiplyScalar(.5);
        m.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),end.clone().normalize());
      };
      switch (key) {
        case 'stellar_grazer':
          orb(0,0,0,.52,0x76402b).scale.x = 1.36;
          orb(0,.1,.42,.36);
          for (const k of [-1,1]) {
            add(new THREE.ConeGeometry(.14,.58,6),amber,.43).position.x = .41*k;
            orb(k*.17,.16,.74,.07,dark);
            for (const z of [-.26,.26]) orb(.34*k,-.42,z,.16).scale.y = 1.5;
          }
          ring(.76,0,color).rotation.z = .24;
          break;
        case 'accretion_moth':
          orb(0,0,0,.2,dark).scale.y = 2;
          for (const k of [-1,1]) {
            for (const j of [-1,1]) {
              const wing = orb(k*.41,j*.19,0,j>0 ? .4 : .28);
              wing.scale.set(1.18,.64,.12); wing.rotation.z = k*j*.48;
              orb(k*.51,j*.24,.04,.095,j>0 ? violet : amber);
            }
            branch(new THREE.Vector3(.32*k,.62,0),ice);
          }
          ring(.46,0,amber).rotation.x = 1.25;
          break;
        case 'echo_mimic':
          for (let i=-2; i<=2; i++) {
            const arc = ring(.58-.12*Math.abs(i),0,i%2 ? ice : 0x3182c3);
            arc.rotation.x = 0; arc.position.z = i*.32;
          }
          add(new THREE.OctahedronGeometry(.27),color);
          break;
        case 'silent_sniper':
          add(new THREE.OctahedronGeometry(.45),dark).scale.set(.75,1.8,.75);
          ring(.34,0,color).rotation.x = 0;
          orb(0,0,.34,.15,0xff728a);
          for (const k of [-1,1]) orb(.5*k,0,0,.2).scale.y = 2.4;
          break;
        case 'web_nerve':
          orb(0,0,0,.28);
          for (let i=0; i<12; i++) {
            const v = new THREE.Vector3(Math.cos(i*2.4), i/6-1, Math.sin(i*2.4)).normalize().multiplyScalar(.78);
            branch(v); orb(v.x,v.y,v.z,.1,i%2 ? ice : color);
          }
          break;
        case 'void_angler':
          orb(0,0,0,.54,0x172136);
          ring(.36,0,color).rotation.x = 0;
          model.children.at(-1)!.position.z = .43;
          branch(new THREE.Vector3(0,.8,.54));
          orb(0,.8,.54,.14,amber);
          for (let i=-2; i<=2; i++) add(new THREE.ConeGeometry(.064,.21,4),ice).position.set(i*.12,-.24,.48);
          break;
        case 'vacuum_gardener':
          around(8,.5,0,new THREE.OctahedronGeometry(.31).scale(1.25,.6,.6),color);
          orb(0,.16,0,.28,amber);
          ring(.67,.2,ice);
          add(new THREE.ConeGeometry(.37,.79,7),0x45656b,-.4).rotation.x = Math.PI;
          break;
        case 'causality_clerk':
          ring(.64,0,amber).rotation.x = 0;
          for (let i=0;i<12;i++) orb(.54*Math.sin(i*Math.PI/6),.54*Math.cos(i*Math.PI/6),0,.048);
          branch(new THREE.Vector3(.4,.31,0),ice); branch(new THREE.Vector3(-.2,.21,0));
          orb(0,0,0,.12,ice); ring(.44,0,violet).rotation.x = .3;
          break;
        case 'boltzmann_auditor':
          add(new THREE.BoxGeometry(.72,.72,.72),dark).rotation.z = Math.PI/4;
          around(16,.69,0,new THREE.BoxGeometry(.15,.15,.15),color);
          for (const k of [-1,1]) orb(.18*k,.05,.38,.1).scale.x = 1.5;
          ring(.55,0,color).rotation.z = 1;
          break;
        case 'universe_shepherd':
          add(new THREE.ConeGeometry(.49,.94,8),0x5669ae,-.19);
          orb(0,.35,0,.25);
          ring(.45,.67,amber);
          for (const k of [-1,1]) {
            const horn = ring(.23,.39,amber); horn.position.x = k*.35; horn.rotation.x = 0;
          }
          around(6,.76,-.32,new THREE.IcosahedronGeometry(.12,1),ice);
          break;
      }
    }

  }
  return model;
}

export class AssetLoader {
  backdrop: THREE.Texture | null = null;
  private cache = new Map<string, THREE.Object3D>();
  private states: Record<string, AssetStatus> = Object.fromEntries(
    Object.keys(models).map((k) => [k, 'procedural']),
  );
  private loading?: Promise<void>;

  preloadAll(onProgress?: (loaded: number, total: number) => void): Promise<void> {
    if (this.loading) return this.loading;
    const entries = Object.entries(urls),
      loader = new GLTFLoader();
    let loaded = 0;
    this.loading = Promise.all([
      new THREE.TextureLoader().loadAsync(backdrop).then((texture) => {
        texture.colorSpace = THREE.SRGBColorSpace;
        this.backdrop = texture;
      }).catch(() => { this.backdrop = null; }).finally(() => onProgress?.(++loaded, entries.length + 1)),
      ...entries.map(async ([path, url]) => {
        const key = path.slice(path.lastIndexOf('/') + 1, -4);
        try {
          const { scene } = await loader.loadAsync(url);
          scene.traverse((child) => {
            if (!(child instanceof THREE.Mesh)) return;
            if (!child.geometry.getAttribute('normal')) child.geometry.computeVertexNormals();
            for (const mat of Array.isArray(child.material) ? child.material : [child.material]) {
              if ('flatShading' in mat) {
                mat.flatShading = true;
                mat.needsUpdate = true;
              }
            }
          });
          this.cache.set(key, normalized(scene, key));
          this.states[key] = 'glb';
        } catch (error) {
          this.states[key] = 'failed';
          console.warn('GLB fallback', key, error);
        }
        onProgress?.(++loaded, entries.length + 1);
      }),
    ]).then(() => undefined);
    return this.loading;
  }

  instantiate(key: ModelKey | string): THREE.Object3D {
    let object = this.cache.get(key);
    if (!object) {
      object = cosmicModel(key) ?? new THREE.Group();
      const boxes: Box[] | undefined = Object.hasOwn(models, key) ? models[key as ModelKey] : undefined;
      if (!boxes && !object.children.length) console.warn('Unknown model', key);
      for (const [x, y, z, w, h, d, color] of boxes ?? (object.children.length ? [] : [[0, 0.5, 0, 1, 1, 1, 0xff00ff] as Box])) {
        const mesh = new THREE.Mesh(
          new THREE.BoxGeometry(w, h, d),
          new THREE.MeshStandardMaterial({ color, flatShading: true }),
        );
        mesh.position.set(x, y, z);
        object.add(mesh);
      }
      object = normalized(object, key);
      this.cache.set(key, object);
      this.states[key] ??= 'procedural';
    }
    return object.clone(true);
  }
  has(key: string) {
    return this.states[key] === 'glb';
  }
  status() {
    return { ...this.states, models: { ...this.states } };
  }
  imageUrl(name: keyof typeof images) {
    return images[name];
  }
  dispose() {
    const geometries = new Set<THREE.BufferGeometry>(),
      materials = new Set<THREE.Material>();
    for (const obj of this.cache.values())
      obj.traverse((node) => {
        if (node instanceof THREE.Mesh) {
          geometries.add(node.geometry);
          for (const m of Array.isArray(node.material) ? node.material : [node.material]) materials.add(m);
        }
      });
    for (const g of geometries) g.dispose();
    for (const m of materials) m.dispose();
    this.cache.clear();
    this.backdrop?.dispose();
  }
}
