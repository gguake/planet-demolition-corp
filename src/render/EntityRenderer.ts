import type { CosmicActor } from '../entities/CosmicEntity.ts';
import { getAlienTrait } from '../data/aliens.ts';
import { isCosmicDevice } from '../data/cosmicTools.ts';
import { bioSoft } from '../data/bio.ts';
import * as THREE from 'three';
import type { EntityKind } from '../core/EventBus.ts';
import type { Vec3 } from '../core/rng.ts';
import { orbitGeometry, radialTexture } from './Diorama.ts';
import { DYSON_HOVER_HEIGHT, requireToolStat } from '../data/index.ts';
import { cubeSupport, offset } from '../world/Surface.ts';
import type { Site } from '../world/Site.ts';
import type { DeviceKind } from '../entities/Device.ts';
import { workFactor } from '../entities/Alien.ts';
import type { Entity } from '../entities/EntitySystem.ts';
import type { AssetLoader } from './AssetLoader.ts';
export function cosmicPose(a: CosmicActor, time: number): RenderEntity {
  const evolved = a.kind === 'evolved';
  return { id:a.id, modelKey:evolved ? getAlienTrait(a.primary).modelKey : a.species, pos:a.pos, up:{ x:0,y:1,z:0 },
    ecology:a.kind, scale:evolved ? (a.bred ? 4 : a.secondary ? 6 : 5) : 5.6,
    grounded:false, time, tintHex:evolved ? '#73d9ff' : undefined,
    yaw:time*(evolved ? .23 : .48)+a.id, bob:.32*Math.sin(time*1.6+a.id),
    pulse:1+.045*Math.sin(time*2.8+a.id) };
}
export interface RenderEntity {
  ecology?: CosmicActor['kind'];
  id: number;
  kind?: EntityKind;
  supportIndex?: number;
  modelKey: string;
  pos: Vec3;
  up: Vec3;
  facing?: Vec3;
  hurt?: number;
  relocating?: boolean;
  thermalState?: 'cold' | 'heat' | 'ok';
  disasterStage?: number;
  scale: number;
  tintHex?: string;
  bob?: number;
  tilt?: number;
  yaw?: number;
  pulse?: number;
  aura?: number;
  stroke?: number;
  time: number;
  grounded: boolean;
  surface?: Vec3;
}
export function entityPose(e: Entity, site: Site, reducedMotion = false, relocatingEntityId: number | null = null): RenderEntity {
  const t = site.elapsedSec,
    size = site.detailSize;
  const pose: RenderEntity = {
    time: reducedMotion ? 0 : t,
    grounded: e.supportIndex >= 0,
    id: e.id,
    relocating: e.id === relocatingEntityId,
    kind: e.kind,
    supportIndex: e.supportIndex,
    pos: e.pos,
    up: e.up,
    facing: e.kind === 'robot' || e.kind === 'alien' ? e.facing : undefined,
    hurt: e.kind === 'alien' ? Math.max(0, 1 - (t - e.hurtAt) / 0.24) : 0,
    modelKey: e.kind,
    scale: e.scale,
  };
  if (e.kind === 'robot' || e.kind === 'alien') {
    const fleeing = e.kind === 'alien' && t < e.fleeUntil;
    pose.modelKey = e.kind === 'robot' ? 'slave_robot' : e.traits[0].modelKey;
    pose.tintHex = e.kind === 'alien' ? e.traits[1]?.accentHex : undefined;
    pose.scale = Math.min(1.35, Math.max(0.95, e.scale * 1.05));
    pose.bob = e.moving || e.movement > 0 ? (fleeing ? 0.14 : 0.08) * Math.abs(Math.sin(t * (fleeing ? 15 : 8) + e.id)) : 0;
    pose.tilt = fleeing ? 0.28 * Math.sin(t * 20 + e.id) : Math.max(0, 1 - (t - e.lastSwing) * 4) * 0.7;
    if (e.kind === 'alien' && e.swellUntil) pose.pulse = 1 + 0.23 * (1 + Math.sin(t * 22));
    if (e.kind === 'alien') {
      pose.thermalState = e.thermalState;
      pose.disasterStage = e.origin === 'native' && e.species.primary !== 'chrono_turtle' ? site.disasterStage() : 0;
      switch (pose.modelKey) {
        case 'alien_quantum_slime': {
          const blink = Math.pow(Math.max(0, Math.cos(t * 3.4 + e.id)), 14);
          pose.pulse = 1 - blink * 0.18;
          pose.bob = (pose.bob ?? 0) + 0.1 * blink;
          break;
        }
        case 'alien_chrono_turtle': pose.bob = 0.06 * (1 + Math.sin(t * 1.3 + e.id)); break;
        case 'alien_bureaucrat_crab': pose.tilt = 0.11 * Math.pow(Math.max(0, Math.sin(t * 3)), 5); break;
        case 'alien_void_leech': pose.pulse = 1 + 0.08 * Math.sin(t * 3 + e.id); break;
      }
      const frost = e.traits.find((tr) => tr.behavior.kind === 'frost_aura');
      if (frost?.behavior.kind === 'frost_aura')
        pose.aura =
          frost.behavior.auraRadius *
          (e.origin === 'deployed' ? bioSoft(workFactor(e) * site.buffs.policyStats.alienEffMult * requireToolStat('abduction_beam', 'efficiencyMult', site.account.upgradeLevels), .6) : 1);
    }
  } else if (e.kind === 'bomb' || e.kind === 'cryo_bomb') {
    pose.scale = Math.min(1.35, Math.max(0.95, e.scale * 1.08));
    if (pose.grounded) pose.pos = offset(site.grid.worldOf(e.supportIndex), e.up, cubeSupport(e.up));
    pose.pulse = 1 + 0.09 * Math.sin(8 * Math.log(0.08 + Math.max(0, e.detonateAt - t)));
  } else if (e.kind === 'dyson_cooler') {
    pose.scale = Math.min(Math.max(3.2, site.detailRadius * 0.36), 7);
    pose.surface = offset(e.pos, e.up, pose.grounded ? -DYSON_HOVER_HEIGHT : 0);
    pose.pos = offset(pose.surface, e.up, Math.max(2.6, site.detailRadius * 0.28));
    pose.yaw = t * 0.65;
    pose.bob = 0.14 * Math.sin(t + e.id);
  } else {
    pose.scale = Math.min(2, Math.max(1.1, size / 24));
    if (e.kind === 'cryo_tower' || e.kind === 'heat_death_executor') {
      pose.aura = requireToolStat(e.kind, 'auraRadius', site.account.upgradeLevels);
      pose.yaw = e.kind === 'cryo_tower' ? t : 0.12 * Math.sin(t * 0.8);
      if (e.kind === 'heat_death_executor') pose.stroke = reducedMotion ? 0 : t * 0.8;
    } else if (isCosmicDevice(e.kind)) {
      const focused = "progress" in e && (e.progress?.focusUntil ?? 0) > t;
      pose.yaw = t * (focused ? 3 : 1);
      pose.bob = .24 + .11 * Math.sin(t * 3);
      pose.pulse = 1 + (focused ? .13 : .04) * Math.sin(t * 6);
    } else if (e.kind === 'seismic_thumper') {
      const interval = requireToolStat(e.kind, 'pulseIntervalSec', site.account.upgradeLevels);
      const phase = 1 - Math.max(0, (e.nextPulse ?? t + interval) - t) / interval;
      pose.stroke = reducedMotion ? 0 : Math.sin(Math.PI * phase) * 0.12 - Math.pow(1 - phase, 8) * 0.14;
    } else if (e.kind === 'nanite_hive') {
      pose.bob = 0.07 * (1 + Math.sin(t * 2.2 + e.id));
    }
  }
  if (reducedMotion) {
    pose.bob = pose.yaw = pose.tilt = 0;
    pose.pulse = 1;
  }
  return pose;
}
interface Instance {
  object: THREE.Object3D;
  key: string;
  parts: THREE.Object3D[];
  tints: THREE.Material[];
  blink: THREE.MeshStandardMaterial[];
  flash: THREE.MeshStandardMaterial[];
  facing?: THREE.Vector3;
  lastTime?: number;
  shadow?: THREE.Mesh;
  aura?: THREE.Mesh;
  snow?: THREE.Points;
  beam?: THREE.Line;
  ornament?: THREE.Group;
  motion?: { value: number };
}
const up = new THREE.Vector3(0, 1, 0);
export class EntityRenderer {
  readonly group = new THREE.Group();
  private shadowMap = radialTexture([
    [0, 0.8],
    [0.45, 0.58],
    [1, 0],
  ]);
  private shadowMat = new THREE.MeshBasicMaterial({
    map: this.shadowMap,
    color: 0x24273c,
    opacity: 0.44,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });
  private shadowGeo = new THREE.PlaneGeometry(1.3, 0.92).rotateX(-Math.PI / 2);
  private cryoRimMat = new THREE.LineBasicMaterial({ color: 0x92efff, transparent: true, opacity: 0.13,
    blending: THREE.AdditiveBlending, depthWrite: false });
  private auraGeo = new THREE.SphereGeometry(1, 22, 14);
  private auraMat = new THREE.MeshBasicMaterial({
    color: 0x69e6ff,
    transparent: true,
    depthWrite: false,
    opacity: 0.08,
  });
  private snowGeo = new THREE.BufferGeometry();
  private snowMat = new THREE.PointsMaterial({
    color: 0xe0faff,
    size: 0.075,
    transparent: true,
    opacity: 0.84,
    depthWrite: false,
  });
  private cyan = new THREE.LineBasicMaterial({
    color: 0x38e4ff,
    transparent: true,
    opacity: 0.55,
    depthWrite: false,
  });
  private halo = new THREE.Group();
  private rim = new THREE.LineLoop(orbitGeometry(1), this.cyan);
  private trim = new THREE.LineSegments(orbitGeometry(0.978), this.cyan);
  private pulseUntil = new Map<number, number>();
  private live = new Set<number>();
  private selectedRing = new THREE.Mesh(new THREE.TorusGeometry(1, 0.045, 8, 60),
    new THREE.MeshBasicMaterial({ color: 0xffd166, transparent: true, depthWrite: false, toneMapped: false }));
  private deviceBounds = new Map<number, { kind: DeviceKind; center: THREE.Vector3; radius: number; pos: Vec3; up: Vec3; supportIndex: number }>();
  private alienBounds = new Map<
    number,
    { center: THREE.Vector3; radius: number; pos: Vec3; up: Vec3; supportIndex: number }
  >();
  private moteGeometry = new THREE.OctahedronGeometry(0.065);
  private orbitGeometry = orbitGeometry(1);
  private moteMaterial = new THREE.MeshBasicMaterial({ color: 0xb5f5c6 });
  private instances = new Map<number, Instance>();
  private assets: AssetLoader;
  private normal = new THREE.Vector3();
  private v = new THREE.Vector3();
  private fwd = new THREE.Vector3();
  private right = new THREE.Vector3();
  private tangent = new THREE.Vector3();
  private raySphere = new THREE.Sphere();
  constructor(assets: AssetLoader) {
    this.assets = assets;
    this.selectedRing.visible = false;
    this.group.add(this.halo, this.selectedRing);
    this.halo.add(this.rim, this.trim);
    this.halo.visible = false;
    this.snowGeo.setAttribute(
      'position',
      new THREE.Float32BufferAttribute(
        Array.from({ length: 36 }, (_, i) => {
          const j = Math.floor(i / 3);
          return i % 3 === 1 ? 1.35 + (j % 5) * 0.12 : 0.4 * Math.sin(j * 2.4 + (i % 3) * 0.8);
        }),
        3,
      ),
    );
  }
  get size() {
    return this.instances.size;
  }
  private instantiate(e: RenderEntity, key: string) {
    const object = this.assets.instantiate(e.modelKey),
      parts: THREE.Object3D[] = [],
      tints: THREE.Material[] = [],
      blink: THREE.MeshStandardMaterial[] = [],
      flash: THREE.MeshStandardMaterial[] = [];
    const motion = { value: 0 };
    const partMotion: Partial<Record<string, string>> = {
      seismic_thumper: 'if (position.y > 0.75 && abs(position.x) < 0.25) transformed.y += uMotion;',
      heat_death_executor: `if (position.y > 0.68 && position.y < 1.44 && abs(position.z) < 0.7) {
        bool upper = position.y > 1.1;
        float center = upper ? 0.17 : -0.22;
        vec2 p = position.xz - vec2(center,0.);
        float a = uMotion * (upper ? 1. : -1.);
        transformed.xz = vec2(center,0.) + mat2(cos(a), sin(a), -sin(a), cos(a)) * p;
      }`,
      alien_bureaucrat_crab: `if (position.x > 0.36 && position.y > 0.51 && position.z > 0.28) {
        vec2 p = position.xy - vec2(0.57,0.54);
        float a = 0.18 * sin(uMotion * 3.);
        transformed.xy = vec2(0.57,0.54) + mat2(cos(a),sin(a),-sin(a),cos(a))*p;
      }`,
    };
    const partShader = partMotion[e.modelKey];
    const isAlien = e.kind === 'alien' || e.modelKey.startsWith('alien_');
    object.traverse((n) => {
      if (!(n instanceof THREE.Mesh)) return;
      const mat = n.material;
      if (
        !Array.isArray(mat) &&
        ((e.modelKey === 'cryo_tower' && ['Ice', 'Frost', 'White', 'Brass'].includes(mat.name)) ||
          (e.modelKey === 'slave_robot' && ['Leather', 'Mist'].includes(mat.name)))
      )
        parts.push(n);
      const charge = e.modelKey === 'bomb' || e.modelKey === 'cryo_bomb';
      if (!partShader && !isAlien && !e.tintHex && !charge && !['dyson_cooler', 'cryo_tower'].includes(e.modelKey)) return;
      const tint = (m: THREE.Material) => {
        if (!(m instanceof THREE.MeshStandardMaterial)) return m;
        const copy = m.clone();
        if (partShader && (e.modelKey !== 'heat_death_executor' || ['Aqua', 'Frost'].includes(m.name))) {
          copy.customProgramCacheKey = () => e.modelKey;
          copy.onBeforeCompile = shader => {
            shader.uniforms.uMotion = motion;
            shader.vertexShader = 'uniform float uMotion;\n' + shader.vertexShader.replace(
              '#include <begin_vertex>', '#include <begin_vertex>\n' + partShader);
          };
        }
        if (e.tintHex) copy.color.lerp(new THREE.Color(e.tintHex), 0.28);
        if (charge) {
          copy.emissive.set(e.modelKey === 'bomb' ? 0xff3936 : 0x38e4ff);
          blink.push(copy);
        } else if (e.modelKey === 'dyson_cooler' && /ice|frost|aqua/i.test(m.name)) {
          copy.emissive.set(0x38e4ff);
          copy.emissiveIntensity = 0.9;
        } else if (e.modelKey === 'cryo_tower' && /navy|brass/i.test(m.name)) {
          copy.color.set(/navy/i.test(m.name) ? 0x24334c : 0xffbb42);
        }
        if (e.ecology === 'evolved') {
          copy.emissive.set(0x3267ba);
          copy.emissiveIntensity = .52;
        }
        if (isAlien) {
          copy.userData.baseEmissive = copy.emissive.clone();
          copy.userData.baseEmissiveIntensity = copy.emissiveIntensity;
          flash.push(copy);
        }
        tints.push(copy);
        return copy;
      };
      n.material = Array.isArray(mat) ? mat.map(tint) : tint(mat);
    });
    for (const material of blink) material.emissiveIntensity = 0;
    this.group.add(object);
    const instance: Instance = { object, key, parts, tints, blink, flash, motion };
    if (e.modelKey === 'nanite_hive' || e.modelKey === 'alien_chrono_turtle' || e.modelKey === 'alien_void_leech') {
      const ornament = new THREE.Group();
      if (e.modelKey === 'nanite_hive') {
        for (let i = 0; i < 5; i++) {
          const mote = new THREE.Mesh(this.moteGeometry, this.moteMaterial);
          mote.position.set(0.82 * Math.cos(i * 1.257), 0.7 + 0.18 * Math.sin(i * 2), 0.82 * Math.sin(i * 1.257));
          ornament.add(mote);
        }
      } else {
        const ring = new THREE.LineLoop(this.orbitGeometry, this.cyan);
        ring.rotation.x = e.modelKey === 'alien_chrono_turtle' ? 1.15 : 0.5;
        ring.scale.setScalar(e.modelKey === 'alien_chrono_turtle' ? 0.82 : 0.28);
        ornament.position.set(0, 0.45, e.modelKey === 'alien_void_leech' ? 0.5 : 0);
        ornament.add(ring);
      }
      object.add(ornament);
      instance.ornament = ornament;
    }
    if (e.ecology === 'evolved') {
      const satellites = new THREE.Group();
      for (let i=0; i<3; i++) {
        const m = new THREE.Mesh(this.moteGeometry,this.moteMaterial);
        m.position.set(.9*Math.cos(i*2.0944),.55+.22*Math.sin(i*2),.9*Math.sin(i*2.0944));
        satellites.add(m);
      }
      const stars = new THREE.Points(this.snowGeo,this.snowMat);
      stars.scale.setScalar(.53);
      stars.position.y = .48;
      satellites.add(stars);
      object.add(satellites);
      instance.ornament = satellites;
    }
    if (e.ecology) {
      this.instances.set(e.id,instance);
      return instance;
    }
    if (e.modelKey !== 'dyson_cooler') {
      instance.shadow = new THREE.Mesh(this.shadowGeo, this.shadowMat);
      this.group.add(instance.shadow);
    } else {
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(9), 3));
      instance.beam = new THREE.Line(geometry, this.cyan);
      instance.beam.frustumCulled = false;
      this.group.add(instance.beam);
    }
    if (e.aura) {
      instance.aura = new THREE.Mesh(this.auraGeo, this.auraMat);
      if (e.modelKey === 'heat_death_executor') {
        const ring = new THREE.LineLoop(this.orbitGeometry, this.cryoRimMat);
        ring.rotation.x = Math.PI / 2;
        instance.aura.add(ring);
      }
      this.group.add(instance.aura);
      instance.snow = new THREE.Points(this.snowGeo, this.snowMat);
      object.add(instance.snow);
    }
    this.instances.set(e.id, instance);
    return instance;
  }
  beep(id: number, time: number) {
    this.pulseUntil.set(id, time + 0.19);
  }
  pickDevice(ray: THREE.Ray, maxDist: number, kinds: readonly DeviceKind[]) {
    let best;
    for (const [id, b] of this.deviceBounds) {
      if (!kinds.includes(b.kind)) continue;
      const hit = ray.intersectSphere(this.raySphere.set(b.center, b.radius), this.v);
      if (!hit) continue;
      const dist = ray.origin.distanceTo(hit);
      if (dist > maxDist || (best && dist >= best.dist)) continue;
      best = { id, kind: b.kind, pos: b.pos, up: b.up, supportIndex: b.supportIndex, dist,
        hitPoint: { x: hit.x, y: hit.y, z: hit.z } };
    }
    return best;
  }
  pickAlien(ray: THREE.Ray, maxDist: number) {
    let best: { id: number; pos: Vec3; up: Vec3; supportIndex: number; hitPoint: Vec3; dist: number } | null = null;
    for (const [id, b] of this.alienBounds) {
      this.raySphere.set(b.center, b.radius);
      const hit = ray.intersectSphere(this.raySphere, this.v);
      if (!hit) continue;
      const dist = ray.origin.distanceTo(hit);
      if (dist > maxDist || (best && dist >= best.dist)) continue;
      best = {
        id,
        pos: { ...b.pos },
        up: { ...b.up },
        supportIndex: b.supportIndex,
        hitPoint: { x: hit.x, y: hit.y, z: hit.z },
        dist,
      };
    }
    return best;
  }
  sync(entities: readonly RenderEntity[], camera: THREE.Camera, radius: number, time: number) {
    const cooler = entities.find((e) => e.modelKey === 'dyson_cooler');
    this.halo.visible = !!cooler;
    if (cooler) {
      this.halo.scale.setScalar(radius * 1.28);
      this.halo.quaternion.copy(camera.quaternion);
      this.halo.rotateZ(-0.35);
      this.halo.rotateX(1.04);
      this.halo.rotateZ(-cooler.time * 0.12);
      this.halo.updateMatrixWorld();
    }
    const live = this.live;
    live.clear();
    this.selectedRing.visible = false;
    this.deviceBounds.clear();
    for (const e of entities) {
      live.add(e.id);
      const key = e.modelKey + '/' + (e.tintHex ?? '');
      let it = this.instances.get(e.id);
      if (it?.key !== key) {
        this.drop(e.id);
        it = this.instantiate(e, key);
      }
      const o = it.object;
      if (it.motion) it.motion.value = e.stroke ?? e.time;
      if (it.ornament) {
        it.ornament.rotation.y = e.time * (e.modelKey === 'nanite_hive' ? 2.6 : 0.55);
        if (e.modelKey === 'alien_void_leech') it.ornament.scale.setScalar(0.75 + 0.28 * Math.sin(e.time * 4));
      }
      this.normal.copy(e.up).normalize();
      const hurt = e.hurt ?? 0;
      const hurtPop = hurt > 0 ? Math.sin(hurt * Math.PI) : 0;
      o.position.copy(e.pos).addScaledVector(this.normal, (e.bob ?? 0) + hurtPop * 0.28);
      o.quaternion.setFromUnitVectors(up, this.normal);
      if (e.kind && isCosmicDevice(e.kind) || e.kind === 'cryo_tower' || e.kind === 'seismic_thumper') {
        this.deviceBounds.set(e.id, { kind: e.kind, center: o.position.clone().addScaledVector(this.normal, e.scale * 0.6),
          radius: e.scale * 0.73, pos: e.pos, up: e.up, supportIndex: e.supportIndex ?? -1 });
      }
      if (e.relocating) {
        const wave = Math.sin(e.time * Math.PI * 5);
        this.selectedRing.visible = true;
        this.selectedRing.position.copy(o.position).addScaledVector(this.normal, 0.08);
        this.selectedRing.quaternion.setFromUnitVectors(this.v.set(0, 0, 1), this.normal);
        this.selectedRing.scale.setScalar(e.scale * (0.87 + 0.08 * wave));
        this.selectedRing.material.opacity = 0.8 + 0.2 * wave;
      }
      if (e.time && e.thermalState === 'cold') o.translateX(0.03 * Math.sin(e.time * Math.PI * 36 + e.id));
      if (e.time && e.disasterStage) o.rotateZ(e.disasterStage * 0.034 * Math.sin(e.time * 23 + e.id));
      o.scale.setScalar(e.scale * (e.pulse ?? 1) * (1 + 0.16 * hurtPop));
      if (e.facing && (e.kind === 'robot' || e.kind === 'alien')) {
        this.tangent.copy(e.facing);
        this.tangent.addScaledVector(this.normal, -this.tangent.dot(this.normal));
        if (this.tangent.lengthSq() > 1e-6) {
          this.tangent.normalize();
          if (!it.facing || e.time === 0) {
            it.facing = (it.facing ?? new THREE.Vector3()).copy(this.tangent);
          } else {
            const dt = Math.max(0, Math.min(0.1, time - (it.lastTime ?? time)));
            const alpha = dt > 0 ? Math.min(1, dt * 11) : 1;
            it.facing.lerp(this.tangent, alpha);
            if (it.facing.lengthSq() > 1e-6) it.facing.normalize();
            else it.facing.copy(this.tangent);
          }
          this.fwd.set(0, 0, 1).applyQuaternion(o.quaternion);
          this.right.set(1, 0, 0).applyQuaternion(o.quaternion);
          o.rotateY(Math.atan2(it.facing.dot(this.right), it.facing.dot(this.fwd)));
        }
      } else if (e.modelKey === 'cryo_tower' && it.parts.length)
        for (const part of it.parts) part.rotation.y = e.yaw ?? 0;
      else o.rotateY(e.yaw ?? 0);
      it.lastTime = time;
      if (e.ecology || e.kind === 'alien' || e.modelKey.startsWith('alien_')) {
        let bounds = this.alienBounds.get(e.id);
        if (!bounds) {
          bounds = { center: new THREE.Vector3(), radius: 0, pos: e.pos, up: new THREE.Vector3(), supportIndex: -1 };
          this.alienBounds.set(e.id, bounds);
        }
        bounds.center.copy(o.position).addScaledVector(this.normal, e.ecology === 'cosmic' ? 0 : e.scale * 0.55);
        bounds.pos = e.pos;
        Object.assign(bounds.up, this.normal);
        bounds.radius = Math.max(0.85, e.scale * 0.92);
        bounds.supportIndex = e.supportIndex ?? -1;
      }
      for (const mat of it.flash) {
        if (hurt > 0) {
          mat.emissive.set(0xff6b57);
          mat.emissiveIntensity = hurt * 1.15;
        } else {
          const baseColor = mat.userData.baseEmissive as THREE.Color | undefined;
          const baseIntensity = mat.userData.baseEmissiveIntensity as number | undefined;
          if (baseColor) mat.emissive.copy(baseColor);
          mat.emissiveIntensity = baseIntensity ?? 0;
          if (e.thermalState === 'cold') {
            mat.emissive.set(0xbfefff);
            mat.emissiveIntensity = 0.42;
          } else if (e.thermalState === 'heat') {
            mat.emissive.set(0xff531c);
            mat.emissiveIntensity = 0.58 + 0.3 * Math.sin(e.time * 9);
          } else if (e.modelKey === 'alien_quantum_slime') {
            mat.emissive.set(0x89dacf);
            mat.emissiveIntensity = (1 - (e.pulse ?? 1)) * 2;
          }
        }
      }
      if (it.shadow) {
        it.shadow.visible = e.grounded;
        it.shadow.position.copy(e.pos).addScaledVector(this.v.copy(e.up), 0.025);
        it.shadow.quaternion.setFromUnitVectors(up, this.v.copy(e.up));
        it.shadow.scale.setScalar(e.scale);
      }
      for (const mat of it.blink)
        mat.emissiveIntensity = Math.max(0, ((this.pulseUntil.get(e.id) ?? -1) - time) * 5);
      if (it.aura && it.snow && e.aura) {
        it.aura.position.copy(e.pos);
        it.aura.quaternion.setFromUnitVectors(up, this.normal);
        it.aura.scale.setScalar(e.aura);
        this.auraMat.opacity = 0.08 + 0.01 * Math.sin(e.time * 2);
        it.snow.position.y = 0.12 * Math.sin(e.time * 1.7 + e.id);
        it.snow.rotation.y = e.time * 0.7;
      }
      if (it.beam && e.surface) {
        // Blend the disc normal toward the viewer to retain a three-quarter profile at the limb.
        const toward = this.v.copy(camera.position).sub(o.position).normalize();
        const normal = this.normal.copy(e.up);
        if (normal.dot(toward) < 0) normal.negate();
        normal.addScaledVector(toward, 0.38).normalize();
        o.quaternion.setFromUnitVectors(up, normal);
        o.rotateY(e.yaw ?? 0);
        const angle = e.id * 2.4 + e.time * 0.12;
        const ringPoint = this.v.set(Math.cos(angle), Math.sin(angle), 0).applyMatrix4(this.halo.matrixWorld);
        const points = it.beam.geometry.getAttribute('position');
        points.setXYZ(0, ringPoint.x, ringPoint.y, ringPoint.z);
        points.setXYZ(1, o.position.x, o.position.y, o.position.z);
        points.setXYZ(2, e.surface.x, e.surface.y, e.surface.z);
        points.needsUpdate = true;
      }
      if (e.modelKey === 'slave_robot' && it.parts.length) {
        // The authored pickaxe shares the robot origin. Rotate around its hand.
        const a = e.tilt ?? 0,
          x = 0.4,
          y = 0.45;
        for (const part of it.parts) {
          part.rotation.z = -a;
          part.position.set(x - x * Math.cos(a) - y * Math.sin(a), y + x * Math.sin(a) - y * Math.cos(a), 0);
        }
      } else o.rotateZ(e.tilt ?? 0);
    }
    for (const id of this.instances.keys()) if (!live.has(id)) this.drop(id);
  }
  dispose() {
    for (const id of this.instances.keys()) this.drop(id);
    for (const resource of [
      this.selectedRing.geometry, this.selectedRing.material,
      this.shadowMap,
      this.shadowMat,
      this.shadowGeo,
      this.cryoRimMat, this.auraGeo,
      this.auraMat,
      this.snowGeo,
      this.snowMat,
      this.cyan,
      this.moteGeometry, this.moteMaterial, this.orbitGeometry,
      this.rim.geometry,
      this.trim.geometry,
    ])
      resource.dispose();
  }
  private drop(id: number) {
    const it = this.instances.get(id);
    if (!it) return;
    this.group.remove(it.object);
    if (it.beam) {
      this.group.remove(it.beam);
      it.beam.geometry.dispose();
    }
    if (it.shadow) this.group.remove(it.shadow);
    if (it.aura) this.group.remove(it.aura);
    this.pulseUntil.delete(id);
    this.alienBounds.delete(id);
    it.tints.forEach((m) => m.dispose());
    this.instances.delete(id);
  }
}
