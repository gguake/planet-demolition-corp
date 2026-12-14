import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import logo from '../assets/images/logo_emblem.png?url';
import seal from '../assets/images/bureaucracy_seal.png?url';
import backdrop from '../assets/images/space_backdrop.jpg?url';

const urls = import.meta.glob<string>('../assets/models/*.glb', { eager: true, query: '?url', import: 'default' });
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
  entropy_inverter: [
    [0, 0.16, 0, 0.9, 0.32, 0.9, 0x172439],
    [0, 0.92, 0, 0.42, 1.28, 0.42, 0x803e74],
    [0, 1.78, 0, 0.28, 0.34, 0.28, 0x52e4f1],
  ],
  reality_shredder: [
    [0, 0, 0, 2.0, 0.44, 1.2, 0x803e74],
    [-0.65, 0.08, 0, 0.34, 0.56, 1.15, 0xf5b700],
    [0.65, 0.08, 0, 0.34, 0.56, 1.15, 0xf5b700],
  ],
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
  if (!['dyson_cooler', 'demolition_barge', 'warning_buoy', 'reality_shredder'].includes(key)) pivot.y = bounds.min.y;
  model.position.sub(pivot);
  return new THREE.Group().add(model);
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
      object = new THREE.Group();
      const boxes: Box[] | undefined = Object.hasOwn(models, key) ? models[key as ModelKey] : undefined;
      if (!boxes) console.warn('Unknown model', key);
      for (const [x, y, z, w, h, d, color] of boxes ?? [[0, 0.5, 0, 1, 1, 1, 0xff00ff] as Box]) {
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
