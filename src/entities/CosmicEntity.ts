import { COSMIC_ENTITIES as defs, COSMIC_ENTITY_IDS, isEntityId } from '../data/cosmicEntities.ts';
import type { CosmicEntityId } from '../data/cosmicEntities.ts';
import { BIO_REF_HP, BIO_TOO_BIG, BIO_TOO_SMALL, EVOLVED, evolvedName } from '../data/aliens.ts';
import type { AlienTraitId, MaterialId, CosmicTier, GateToolId } from '../data/index.ts';
import { getTierPriceIndex, getVoxelMaxHp, isGateTool, MATERIALS, requireToolStat, getTool } from '../data/index.ts';
import { baySlots } from '../core/GameState.ts';
import type { BayStack } from '../core/GameState.ts';
import type { Vec3 } from '../core/rng.ts';
import { bioSoft } from '../data/bio.ts';
import { distance, direction, offset } from '../world/Surface.ts';
import { applyDamage } from '../world/damage.ts';
import type { Device } from './Device.ts';
import type { EntitySystem } from './EntitySystem.ts';
import { canHarm } from './harm.ts';
import { updateFauna } from './Evolved.ts';

interface Actor {
  id: number;
  pos: Vec3;
  origin: 'native' | 'deployed';
  originTier: CosmicTier;
  locked: boolean;
  next: number;
}
export interface CosmicEntity extends Actor {
  kind: 'cosmic';
  species: CosmicEntityId;
  stability: number;
  consent: number;
  stamina: number;
  thresholds: number;
  phase: 'calm' | 'alert' | 'fleeing' | 'exhausted';
  stunnedUntil: number;
  exhaustedUntil: number;
  restUntil: number;
  trailUntil: number;
  from: Vec3;
  to: Vec3;
  flightStart: number;
  flightEnd: number;
  dodgeAt: number;
  past: { time: number; pos: Vec3 }[];
  target: Vec3;
  warningUntil: number;
  activeUntil: number;
  device: number;
  audited: GateToolId | null;
  line: number;
  speakUntil: number;
  tether: number;
}
export interface Evolved extends Actor {
  kind: 'evolved';
  primary: AlienTraitId;
  secondary: AlienTraitId | null;
  bred: boolean;
  guard: boolean;
  meals: number;
  colonies: Vec3[];
  timers: Partial<Record<AlienTraitId, number>>;
}
export type CosmicActor = CosmicEntity | Evolved;
interface Trace { index: number; material: MaterialId; time: number; credits: number }
interface Repeat { pos: Vec3; radius: number; power: number; due: number }
export interface EcologySave {
  actors: CosmicActor[];
  zeroYield: number[];
  restored: number;
  history: Trace[];
  used: Partial<Record<GateToolId, number>>;
  last: Vec3 | null;
  repeats: Repeat[];
  halted: { kind: string; pos: Vec3; until: number } | null;
}
const near = (a: Vec3, b: Vec3, r: number) => distance(a,b) <= r;
export function has(a: Evolved, id: AlienTraitId) {
  return a.primary === id || a.secondary === id;
}
export function factor(a: Evolved, id: AlienTraitId) {
  return a.primary === id ? 1 : a.secondary === id ? .6 : 0;
}
function specimen(a: CosmicActor): BayStack {
  const base = { count: 1, originTier: a.originTier, locked: a.locked };
  return a.kind === 'cosmic' ? { ...base, form: 'cosmic', entityId: a.species, primary: 'intelligent',
    secondary: null, nameKo: defs[a.species].nameKo } :
    { ...base, form: 'evolved', primary: a.primary, secondary: a.secondary, nameKo: evolvedName(a.primary, a.secondary) };
}

export class CosmicEcology {
  readonly sys: EntitySystem;
  actors: CosmicActor[] = [];
  history: Trace[] = [];
  used: EcologySave['used'] = {};
  last: Vec3 | null = null;
  repeats: Repeat[] = [];
  halted: EcologySave['halted'] = null;
  restored = 0;
  private seq = 0;
  aim: Vec3 | null = null;
  private channel: Vec3 | null = null;
  private anchors: Vec3[];
  private originalMods;
  constructor(sys: EntitySystem, spawn: boolean) {
    this.sys = sys;
    const { site } = sys;
    this.anchors = [...site.meta.navAnchors, ...site.meta.bodies.map(b => b.center)];
    this.originalMods = { ...site.modEffects };
    if (spawn) this.populate();
  }
  get site() { return this.sys.site; }
  get state() { return this.sys.state; }
  get now() { return this.site.elapsedSec; }
  get hp() { return BIO_REF_HP[this.site.template.tier]; }
  get wild() { return this.actors.find((a): a is CosmicEntity => a.kind === 'cosmic' && a.origin === 'native'); }
  get workers() { return this.actors.filter((a): a is Evolved => a.kind === 'evolved' && a.origin === 'deployed'); }
  get fauna() { return this.actors.filter((a): a is Evolved => a.kind === 'evolved'); }
  get allies() { return this.actors.filter((a): a is CosmicEntity => a.kind === 'cosmic' && a.origin === 'deployed'); }
  get reserved() {
    return this.actors.reduce((n, a) => n + (a.origin === 'deployed' && !(a.kind === 'evolved' && a.bred) ? baySlots(specimen(a)) : 0), 0);
  }
  get cap() {
    return 4 + this.site.buffs.policyStats.deployedCapAdd + this.stat('deployCapAdd') + 2 * this.effect('universe_shepherd');
  }
  get efficiency() { return this.sys.bioEfficiency * (1 + .2 * this.effect('universe_shepherd')); }
  effect(id: CosmicEntityId) {
    let n = 0;
    for (const a of this.actors) if (a.kind === 'cosmic' && a.origin === 'deployed' && a.species === id) n++;
    return n === 2 ? 1.5 : n;
  }
  strength(a: CosmicEntity) {
    const second = this.actors.some(b => b.kind === 'cosmic' && b.origin === 'deployed' &&
      b.species === a.species && b.id > a.id);
    return (second ? .5 : 1) * (a.species === 'universe_shepherd' ? 1 : 1 + .2 * this.effect('universe_shepherd'));
  }
  stat(key: 'deployCapAdd' | 'tetherRange' | 'autoTethers' | 'tetherPower') {
    return requireToolStat('cosmic_menagerie', key, this.sys.levels);
  }
  point(from?: Vec3) {
    const g = this.site.grid;
    const far = from ? this.anchors.filter(p => !near(p, from, 20)) : this.anchors;
    const list = far.length ? far : this.anchors;
    const p = list[Math.floor(this.sys.rng() * list.length)] ?? { x: 0, y: 0, z: 0 };
    const i = g.nearestExposed(p, () => true, g.size * 2, true);
    return i >= 0 ? g.worldOf(i) : { ...p };
  }
  private populate() {
    const tier = this.site.template.tier, rand = this.sys.rng;
    const lower = tier > 6 && rand() < .25;
    const pool = COSMIC_ENTITY_IDS.filter(k => lower ? defs[k].tier < tier : defs[k].tier === tier);
    const species = pool.length === 2 ? pool[rand() < (tier === 10 ? .5 : .75) ? 0 : 1] : pool[Math.floor(rand() * pool.length)];
    this.spawn(species, this.point());
    for (let i = Math.floor(rand() * 4); i > 0; i--) this.wildFauna(false);
  }
  private wildFauna(guard: boolean) {
    const traits = this.site.template.allowedAlienTraits;
    const id = traits[Math.floor(this.sys.rng() * traits.length)] ?? 'intelligent';
    this.evolve(id, null, this.point(), 'native').guard = guard;
  }
  spawn(species: CosmicEntityId, pos: Vec3, origin: Actor['origin'] = 'native') {
    const a: CosmicEntity = { id: --this.seq, kind: 'cosmic', species, pos: { ...pos }, origin,
      originTier: this.site.template.tier, locked: false, phase: 'calm', stability: 100, consent: 0, stamina: 3,
      thresholds: 0, restUntil: 0, exhaustedUntil: 0, stunnedUntil: 0, trailUntil: 0,
      from: pos, to: pos, flightStart: 0, flightEnd: 0, past: [], dodgeAt: 0, target: pos,
      warningUntil: 0, activeUntil: 0, device: 0, audited: null, line: 0, speakUntil: 0, tether: 0,
      next: this.now + (origin === 'native' ? defs[species].period - defs[species].warning :
        species === 'causality_clerk' ? 45 : species === 'silent_sniper' ? 8 : 1) };
    if (origin === 'native' && this.wild) this.remove(this.wild!);
    this.actors.push(a);
    return a;
  }
  evolve(primary: AlienTraitId, secondary: AlienTraitId | null, pos: Vec3, origin: Actor['origin'], bred = false) {
    const a: Evolved = { id: --this.seq, kind: 'evolved', primary, secondary, origin, originTier: this.site.template.tier,
      pos: { ...pos }, locked: false, next: this.now + 1, bred, guard: false, meals: 0, colonies: [pos], timers: {} };
    for (const id of [primary, secondary]) if (id) {
      if (!this.state.seenEvolvedTraits.includes(id)) this.state.seenEvolvedTraits.push(id);
      a.timers[id] = this.now + (id === 'boomer' ? 18 : id === 'breeder' ? 14 : id === 'sonic_burrower' ? 4 : 1.2);
    }
    if (has(a,'quantum_slime')) a.colonies.push(this.point(pos));
    if (has(a,'intelligent')) a.next = this.now + (has(a,'chrono_turtle') ? 18 : 30)/bioSoft(this.efficiency,.5);
    this.actors.push(a);
    return a;
  }
  remove(a: CosmicActor) { this.actors = this.actors.filter(b => b !== a); }
  recall() {
    for (const a of this.actors) if (a.origin === 'deployed' && !(a.kind === 'evolved' && a.bred)) this.state.addToBay(specimen(a));
    this.actors = [];
    this.sys.bayChanged();
  }
  refuse(textKo: string) {
    this.site.bus.emit('toast', { textKo, tone: 'bad' });
    return false;
  }
  deploy(s: BayStack, pos: Vec3) {
    if (s.form === 'base') return this.refuse(BIO_TOO_SMALL);
    if (this.site.template.tier < 6) return this.refuse(BIO_TOO_BIG);
    if (!this.state.cosmicTools.includes('cosmic_menagerie')) return false;
    if (this.actors.filter(a => a.origin === 'deployed' && !(a.kind === 'evolved' && a.bred)).length >= this.cap)
      return this.refuse('현장 파견 정원을 초과했습니다.');
    let a: CosmicActor;
    if (s.form === 'cosmic') {
      if (!isEntityId(s.entityId)) return false;
      if (this.effect(s.entityId) > 1) return this.refuse('같은 거대존재는 2체까지 파견할 수 있습니다.');
      a = this.spawn(s.entityId, pos, 'deployed');
    } else a = this.evolve(s.primary, s.secondary, pos, 'deployed');
    a.originTier = s.originTier;
    a.locked = s.locked;
    return true;
  }
  credit(delta: number) {
    this.state.credits += delta;
    this.site.bus.emit('credits:changed', { delta, credits: this.state.credits, reason: 'bounty' });
  }
  capture(a: CosmicActor) {
    if (!this.actors.includes(a)) return false;
    if (!this.state.cosmicTools.includes('cosmic_menagerie') ||
      a.kind === 'cosmic' && a.origin === 'native' && a.consent < 100) return false;
    if (a.kind === 'evolved' && a.bred) {
      this.remove(a);
      return this.refuse('출생신고 누락(분열 증식 개체)으로 수용소 인수가 거부되었습니다.');
    }
    const s = specimen(a);
    if (a.origin === 'native' && baySlots(s) > this.sys.freeBerths || !this.state.addToBay(s)) return false;
    if (a.origin === 'native') {
      this.state.stats.aliensAbducted++;
      this.site.tally.abducted++;
      if (a.kind === 'cosmic') {
        if (!this.state.seenCosmicEntities.includes(a.species)) {
          this.state.seenCosmicEntities.push(a.species);
          this.state.cosmicVouchers++;
          this.site.bus.emit('toast', { textKo: s.nameKo + ' · 최초 인수 · 특1종 개조 비용 10% 할인권 지급', tone: 'good' });
        }
        this.credit(600 * defs[a.species].weight * getTierPriceIndex(this.site.template.tier));
      } else this.sys.bounty(20);
    }
    this.remove(a);
    this.sys.bayChanged();
    return true;
  }
  tether(pos: Vec3, id?: number) {
    this.channel = pos;
    const exact = this.actors.find(a => a.id === id);
    if (exact && (exact.kind === 'evolved' || exact.origin === 'deployed')) return this.capture(exact);
    if (!exact && (!this.wild || !near(this.wild.pos,pos,this.stat('tetherRange')))) {
      const a = this.fauna.find(b => near(b.pos,pos,4));
      if (a) return this.capture(a);
    }
    return true;
  }
  private fly(a: CosmicEntity, to: Vec3, duration: number) {
    a.from = a.pos;
    a.to = to;
    a.flightStart = this.now;
    a.flightEnd = this.now + duration;
    a.trailUntil = a.flightEnd + 1.5;
    a.phase = 'fleeing';
  }
  private move(a: CosmicEntity) {
    const t = this.now, style = defs[a.species].flight;
    if (style === 'rewind' && (!a.past.length || t - a.past.at(-1)!.time >= .2)) {
      a.past.push({ time: t, pos: a.pos });
      while (a.past.length > 1 && t - a.past[1].time >= 4) a.past.shift();
    }
    if (a.flightEnd > t) {
      const u = (t - a.flightStart) / (a.flightEnd - a.flightStart);
      const f = style === 'blink' ? Number(u > .75) : u*u*(3-2*u);
      const arc = Math.sin(Math.PI*f), angle = f * Math.PI * (style === 'spiral' ? 6 : 2);
      const bend = style === 'filament' ? 0 : style === 'zigzag' ? 8 * Math.sin(3*angle) : 6;
      a.pos = { x: a.from.x + (a.to.x-a.from.x)*f + arc*bend*Math.cos(angle),
        y: a.from.y + (a.to.y-a.from.y)*f + arc*(style === 'filament' ? 0 : style === 'herd' ? 15 : 7),
        z: a.from.z + (a.to.z-a.from.z)*f + arc*bend*Math.sin(angle) };
      return;
    }
    if (a.flightEnd) { a.pos = a.to; a.flightEnd = 0; }
    a.phase = a.warningUntil || a.activeUntil || this.aim && near(this.aim,a.pos,10) ? 'alert' : 'calm';
    if (a.thresholds === 7 && a.stamina < 3 && t >= a.restUntil && this.site.progress() < .9) { a.stamina++; a.restUntil = t + 10; }
    if (!a.stamina || t < a.dodgeAt || a.warningUntil || a.activeUntil) return;
    if (this.aim && near(this.aim,a.pos,10)) {
      this.fly(a, offset(a.pos, direction(a.pos, this.point(a.pos)), 4), .55);
      a.dodgeAt = t + 3;
    } else if (t > a.dodgeAt + 9) {
      this.fly(a, this.point(a.pos), 3);
      a.dodgeAt = t + 8;
    }
  }
  private consent(a: CosmicEntity, dt: number) {
    const drones = this.stat('autoTethers'), range = this.stat('tetherRange');
    const manual = this.channel && near(this.channel,a.pos,range);
    const auto = drones && (this.aim && near(this.aim,a.pos,range) ||
      this.devices().some(e => near(e.pos,a.pos,range))) ? drones : 0;
    a.tether = manual ? 1 + .4*drones : .35*auto;
    const band = a.phase === 'exhausted' ? 3 : a.stability > 60 ? .35 : a.stability >= 30 ? .7 : 1.4;
    const rate = 100 / defs[a.species].resistSec * this.stat('tetherPower') * bioSoft(this.efficiency,1.5)
      * band * (a.stunnedUntil > this.now ? 2 : 1) * a.tether;
    const help = this.workers.reduce((n,b) => n + 2*factor(b,'predator'),0);
    a.consent = Math.min(100, Math.max(0,a.consent + dt*((rate || -4) + help)));
    if (a.consent >= 100) { this.capture(a); return; }
    for (let i = 0; i < 3; i++) {
      if (a.consent < 25*(i+1) || (a.thresholds & (1<<i))) continue;
      a.thresholds |= 1<<i;
      if (a.stamina && a.phase !== 'exhausted' && a.stunnedUntil <= this.now) {
        a.consent *= .6;
        a.stamina--;
        a.restUntil = this.now + 10;
        this.fly(a, a.past[0]?.pos ?? this.point(a.pos), .9);
        break;
      }
    }
  }
  cancel(a: CosmicEntity) {
    a.warningUntil = a.activeUntil = 0;
    a.audited = null;
    a.device = 0;
  }
  stun(a: CosmicEntity, seconds: number) {
    a.stunnedUntil = Math.max(a.stunnedUntil, this.now + seconds);
    a.flightEnd = 0;
    if (a.species === 'causality_clerk') this.cancel(a);
  }
  impact(a: CosmicEntity, damage: number, id: GateToolId, stun = 0) {
    if (!canHarm(a,{ by: 'player', toolId: id }) || a.phase === 'exhausted') return;
    if (stun) this.stun(a,stun);
    if (a.species === 'stellar_grazer') this.cancel(a);
    a.stability = Math.max(0,a.stability - 100*Math.max(.012,Math.min(.08,damage/(25*this.hp))));
    if (!a.stability) {
      a.phase = 'exhausted';
      a.exhaustedUntil = this.now + 12;
      a.flightEnd = 0;
      this.cancel(a);
    } else if (a.stunnedUntil <= this.now && a.stamina && this.now >= a.dodgeAt && this.sys.rng() < .35) {
      this.fly(a, offset(a.pos,direction(a.pos,this.point(a.pos)),6 + this.sys.rng()*4),.5);
      a.dodgeAt = this.now + 2;
    }
  }
  // Only original equipment casts enter this method. Biological and relayed
  // damage uses applyDamage directly and can never enqueue another replay.
  cast(id: GateToolId, center: Vec3, radius: number, power: number, stun: number, hit: boolean) {
    this.last = { ...center };
    this.used[id] = (this.used[id] ?? 0) + 1;
    const a = this.wild;
    if (a) {
      if (hit) this.impact(a,power,id,stun);
      if (a.species === 'echo_mimic' && !near(center,a.target,5) ||
          a.species === 'boltzmann_auditor' && a.audited && a.audited !== id ||
          a.species === 'accretion_moth' && !near(center,a.target,10)) this.cancel(a);
      if (getTool(id).inputMode === 'place' && near(center,a.pos,9) && a.phase === 'calm' &&
          a.stamina && a.stunnedUntil <= this.now && this.now >= a.dodgeAt) {
        this.fly(a, offset(a.pos,direction(center,a.pos),7),.55);
        a.dodgeAt = this.now + 3;
      }
    }
    for (const b of this.allies) {
      const x = this.strength(b);
      if (b.species === 'echo_mimic') this.repeats.push({ pos: center, radius, power: power*.35*x, due: this.now+1.2 });
      if (b.species === 'web_nerve') {
        const nodes = this.anchors.slice().sort((p,q) => distance(center,p)-distance(center,q));
        for (const p of nodes.slice(1,3)) this.blast(p,Math.min(radius,4),power*.3*x);
      }
    }
  }
  power(id: GateToolId, pos: Vec3) {
    const tags = getTool(id).tags ?? [];
    let bonus = 0;
    for (const a of this.workers) {
      if (tags.includes(EVOLVED[a.primary].tag)) bonus += .04;
      else if (a.secondary && tags.includes(EVOLVED[a.secondary].tag)) bonus += .024;
    }
    let mult = 1 + Math.min(.2,bonus);
    const w = this.wild;
    if (w?.audited === id && w.activeUntil > this.now) mult *= .7;
    if (this.allies.some(a => a.species === 'void_angler' && near(a.pos,pos,14))) mult *= 1 + .25*this.effect('void_angler');
    const penalty = this.originalMods.hpMult;
    if (penalty > 1) {
      const relief = this.workers.reduce((n,a) => Math.max(n,.25*factor(a,'bureaucrat_crab')),0);
      mult *= penalty / (penalty - (penalty-1)*relief);
    }
    return mult * (1 + .08*Object.keys(this.used).length*this.effect('boltzmann_auditor'));
  }
  get slowdown() {
    const a = this.wild;
    return a?.species === 'accretion_moth' && a.activeUntil > this.now ? 1.5 : 1;
  }
  deviceSpeed(e: Device) {
    const h = this.halted;
    if (h && h.until > this.now && h.kind === e.kind && near(h.pos,e.pos,.1)) return 0;
    let speed = 1 / this.slowdown;
    for (const a of this.workers) if (near(a.pos,e.pos,10))
      speed = Math.max(speed,(1+.3*factor(a,'chrono_turtle'))/this.slowdown);
    return speed / (1-.25*this.effect('accretion_moth'));
  }
  focus() {
    const a = this.wild;
    if (a && (a.species === 'silent_sniper' || a.species === 'accretion_moth')) this.cancel(a);
    this.halted = null;
  }
  destroyed(index: number, material: MaterialId, credits: number) {
    const a = this.wild;
    if (a && (a.warningUntil || a.activeUntil) && (a.species === 'vacuum_gardener' || a.species === 'web_nerve')) {
      const p = this.site.grid.worldOf(index);
      if (near(p,a.target,6) || a.species === 'web_nerve' && distance(a.pos,p)+distance(p,a.target) < distance(a.pos,a.target)+1) this.cancel(a);
    }
    if (a?.species === 'echo_mimic' || a?.species === 'causality_clerk' || this.effect('causality_clerk'))
      this.history.push({ index, material, credits, time: this.now });
  }
  restoreBlocks(count: number, center?: Vec3) {
    const s = this.site, g = s.grid, limit = Math.floor(.05*s.initialVoxelCount);
    let n = 0;
    for (let k = this.history.length-1; k >= 0 && n < count && this.restored < limit; k--) {
      const { index, material } = this.history[k];
      if (!g.isEmpty(index) || center && !near(center,g.worldOf(index),12)) continue;
      const m = MATERIALS[s.initialMaterial[index]-1];
      if (!m) continue;
      const def = MATERIALS.find(d => d.id === material)!;
      g.set(index,material,getVoxelMaxHp(def,def.state,s.hpScale));
      s.destroyedVoxels = Math.max(0,s.destroyedVoxels-1);
      s.zeroYield.add(index);
      s.bus.emit('voxel:placed',{index,material});
      this.restored++;
      n++;
    }
    if (n) s.thermal.freezePass();
    return n;
  }
  blast(p: Vec3, radius: number, power: number, yieldMult = 1, pierce = 0) {
    const src = { toolId: null, armorPiercePct: pierce, yieldMult, fluid: { damageMult: 1, yieldMult: 1 } };
    this.site.grid.forEachInSphere(p.x,p.y,p.z,radius,i => applyDamage(this.site,i,power,src));
  }
  private garden(p: Vec3, wild: boolean) {
    const s = this.site, g = s.grid, key = wild ? 'durability' : 'basePrice';
    const options = MATERIALS.filter(m => m.id !== 'event_horizon' && !m.noYield && s.meta.compositionByMaterial[m.id])
      .sort((a,b) => a[key] - b[key]);
    let count = 0;
    g.forEachInSphere(p.x,p.y,p.z,5,i => {
      const m = g.materialDef(i);
      if (!m || m.id === 'event_horizon' || count >= 24) return;
      const next = options.find(n => n[key] > m[key]);
      if (!next) return;
      const ratio = g.hp[i] / getVoxelMaxHp(m,g.phaseOf(i)!,s.hpScale);
      g.set(i,next.id,getVoxelMaxHp(next,next.state,s.hpScale)*Math.min(1,ratio));
      s.bus.emit('voxel:placed',{index:i,material:next.id});
      count++;
    });
    if (count) s.thermal.freezePass();
  }
  private speak(a: CosmicEntity) {
    a.line = a.origin === 'deployed' ? 2 : Math.floor(this.sys.rng()*2);
    a.speakUntil = this.now+2.4;
  }
  private devices() {
    return this.sys.all().filter((e): e is Device => 'progress' in e && !!e.progress);
  }
  warn(a: CosmicEntity) {
    const d = defs[a.species];
    a.next = this.now + d.period;
    if (a.species === 'boltzmann_auditor' && this.state.cosmicTools.filter(isGateTool).length <= 1) return;
    const target = this.devices().sort((e,f) => Number(e.progress!.free)-Number(f.progress!.free))[0];
    if (a.species === 'silent_sniper' && !target) return;
    if (a.species === 'echo_mimic' && !this.last) return;
    a.device = target?.id ?? 0;
    a.target = { ...(a.species === 'silent_sniper' ? target!.pos : a.species === 'stellar_grazer' ||
      a.species === 'void_angler' ? a.pos : this.last ?? target?.pos ?? this.point()) };
    a.warningUntil = this.now + d.warning;
    this.speak(a);
  }
  disrupt(a: CosmicEntity) {
    const g = this.site.grid, t = this.now;
    a.warningUntil = 0;
    switch (a.species) {
      case 'stellar_grazer': {
        let n = 0;
        g.forEachInSphere(a.target.x,a.target.y,a.target.z,4,i => {
          if (n >= 8 || g.isEmpty(i) || g.materialDef(i)?.id === 'event_horizon') return;
          this.site.zeroYield.add(i);
          this.bite(i);
          a.stability = Math.min(100,a.stability+2);
          n++;
        });
        break;
      }
      case 'accretion_moth': case 'web_nerve': case 'void_angler': a.activeUntil = t+8; break;
      case 'echo_mimic': this.restoreBlocks(12+Math.floor(this.sys.rng()*9),a.target); break;
      case 'silent_sniper': {
        const e = this.devices().find(e => near(e.pos,a.target,.1));
        if (e) this.halted = { kind: e.kind, pos: { ...e.pos }, until: t + (e.progress!.free ? 3 : 8) };
        break;
      }
      case 'vacuum_gardener': this.garden(a.target,true); break;
      case 'causality_clerk': this.restoreBlocks(Math.floor(this.history.length*.4)); break;
      case 'boltzmann_auditor': {
        const tools = this.state.cosmicTools.filter(isGateTool);
        if (tools.length <= 1) break;
        a.audited = tools.sort((p,q) => (this.used[q] ?? 0)-(this.used[p] ?? 0))[0];
        a.activeUntil = t+8;
        break;
      }
      case 'universe_shepherd':
        if (!this.workers.some(b => has(b,'predator')))
          for (let i = this.fauna.filter(b => b.guard).length; i < 4; i++) this.wildFauna(true);
        break;
    }
  }
  bite(i: number) {
    applyDamage(this.site,i,Number.MAX_VALUE,{ toolId:null, fluid:{damageMult:1,yieldMult:1}, armorPiercePct:0, yieldMult:1 });
  }
  private runWild(a: CosmicEntity, dt: number) {
    if (a.phase === 'exhausted' && this.now >= a.exhaustedUntil) { a.phase = 'calm'; a.stability = 40; }
    if (a.phase !== 'exhausted' && this.now >= a.stunnedUntil) {
      this.move(a);
      if (a.activeUntil && this.now >= a.activeUntil) this.cancel(a);
      if (a.species === 'accretion_moth' && this.aim && !near(this.aim,a.target,10)) this.cancel(a);
      if (a.warningUntil && this.now >= a.warningUntil) this.disrupt(a);
      if (!a.warningUntil && !a.activeUntil && this.now >= a.next) this.warn(a);
      if (a.species === 'web_nerve' && a.activeUntil > this.now) {
        const s = this.site, g = s.grid;
        g.forEachInCylinder(a.pos,direction(a.pos,a.target),3,distance(a.pos,a.target),i => {
          const m = g.materialDef(i);
          if (!m) return;
          const max = getVoxelMaxHp(m,g.phaseOf(i)!,s.hpScale);
          if (g.hp[i] < max) { g.hp[i] = Math.min(max,g.hp[i]+.02*max*dt); g.markChanged(i); }
        });
      }
    }
    if (this.state.cosmicTools.includes('cosmic_menagerie')) this.consent(a,dt);
  }
  private work(a: CosmicEntity) {
    if (a.next > this.now) return;
    const g = this.site.grid, x = this.strength(a), p = a.pos;
    a.next = this.now + 3;
    if (a.speakUntil + 15 < this.now) this.speak(a);
    switch (a.species) {
      case 'stellar_grazer':
        this.blast(p,3,this.hp*.6*x,1.3);
        a.pos = this.point();
        break;
      case 'silent_sniper': {
        a.next = this.now + 8/x;
        let best = -1;
        for (const i of g.active.subarray(0,g.activeCount)) if (best < 0 || g.hp[i] > g.hp[best]) best = i;
        if (best >= 0) { a.pos = g.worldOf(best); this.blast(a.pos,3,Number.MAX_VALUE); }
        break;
      }
      case 'vacuum_gardener': this.garden(p,false); a.pos = this.point(); a.next = this.now+10/x; break;
      case 'causality_clerk': {
        const delta = this.history.reduce((sum,h) => sum+h.credits,0)*x;
        if (delta) { this.credit(delta); this.site.tally.voxelIncome += delta; }
        a.next = this.now + 45;
        break;
      }
      case 'accretion_moth': a.pos = { ...(this.devices()[0]?.pos ?? p) }; break;
      case 'void_angler': {
        // Pull scattered matter into vacant original slots, preserving provenance.
        const destinations: number[] = [], sources: number[] = [];
        for (const i of this.site.initialActive) {
          const d = distance(p,g.worldOf(i));
          if (d < 5 && g.isEmpty(i)) destinations.push(i);
          else if (d > 8 && d < 14 && !g.isEmpty(i) && g.materialDef(i)?.id !== 'event_horizon') sources.push(i);
          if (sources.length >= 8 && destinations.length >= 8) break;
        }
        for (let j=0; j<Math.min(8,sources.length,destinations.length); j++) {
          const from = sources[j], to = destinations[j], material = g.materialDef(from)!.id;
          g.set(to,material,g.hp[from]);
          g.clear(from);
          if (this.site.zeroYield.delete(from)) this.site.zeroYield.add(to);
          this.site.bus.emit('voxel:placed',{index:to,material});
        }
        break;
      }
    }
  }
  update(dt: number) {
    const first = this.history.findIndex(h => h.time >= this.now-4);
    if (first !== 0) this.history.splice(0,first < 0 ? this.history.length : first);
    for (const r of this.repeats) if (r.due <= this.now) this.blast(r.pos,r.radius,r.power);
    if (this.repeats.length) this.repeats = this.repeats.filter(r => r.due > this.now);
    for (const a of [...this.actors]) {
      if (a.kind !== 'cosmic') continue;
      if (a.origin === 'native') this.runWild(a,dt);
      else this.work(a);
    }
    updateFauna(this,dt);
    const relief = this.workers.reduce((n,a) => Math.max(n,.25*factor(a,'bureaucrat_crab')),0);
    for (const key of ['costMult','reheatMult','tempOffsetK'] as const) {
      const base = key === 'tempOffsetK' ? 0 : 1, v = this.originalMods[key];
      this.site.modEffects[key] = v - Math.max(0,v-base)*relief;
    }
    const reward = this.originalMods.rewardMult;
    this.site.modEffects.rewardMult = reward + Math.max(0,1-reward)*relief;
    this.channel = null;
  }
  save(): EcologySave {
    return structuredClone({ actors: this.actors, zeroYield: [...this.site.zeroYield], restored: this.restored,
      history: this.history, used: this.used, last: this.last, repeats: this.repeats, halted: this.halted });
  }
  load(s: EcologySave) {
    this.actors = structuredClone(s.actors);
    this.seq = Math.min(0,...this.actors.map(a => a.id));
    this.site.zeroYield = new Set(s.zeroYield);
    this.restored = s.restored;
    this.history = s.history;
    this.used = s.used;
    this.last = s.last;
    this.repeats = s.repeats;
    this.halted = s.halted;
  }
}
