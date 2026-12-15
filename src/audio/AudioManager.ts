import type { EventBus } from '../core/EventBus.ts';
import type { GameState } from '../core/GameState.ts';
import { getMaterial } from '../data/index.ts';
import type { MaterialId } from '../data/index.ts';

export class AudioManager {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private settings: () => GameState['settings'];
  private events = new AbortController();
  private off: Array<() => void> = [];
  private lastHit = -1;
  private laser: { osc: OscillatorNode; lfo: OscillatorNode; env: GainNode } | null = null;
  private nextNote = 0;
  private nextCrit = 0;
  private nextCash = 0;
  private beat = 0;
  private clock = 0;
  private unlocked = false;
  private musicEnabled = false;
  constructor(
    bus: EventBus,
    settings: () => GameState['settings'],
    materialAt: (index: number) => MaterialId | undefined = () => undefined,
  ) {
    this.settings = settings;
    const unlock = async () => {
      if (this.unlocked) return;
      try {
        this.ctx ??= new AudioContext();
        if (!this.master) {
          this.master = this.ctx.createGain();
          this.master.gain.value = this.settings().sfxVolume;
          this.master.connect(this.ctx.destination);
          this.musicGain = this.ctx.createGain();
          this.musicGain.connect(this.master);
        }
        await this.ctx.resume();
        this.unlocked = this.ctx.state === 'running';
      } catch {
        /* Audio output is optional. */
      }
    };
    for (const type of ['pointerdown', 'keydown'])
      document.addEventListener(type, unlock, { capture: true, signal: this.events.signal });
    const hit = (id: MaterialId | undefined) => {
      if (!id || !this.ctx || this.ctx.currentTime - this.lastHit < 0.07) return;
      this.lastHit = this.ctx.currentTime;
      const cat = getMaterial(id).category;
      const crystal = id.includes('crystal') || id.includes('diamond') || cat === 'exotic';
      const hz = crystal ? 1240 : cat === 'metal' ? 760 : cat === 'ice' || cat === 'volatile' ? 980 : 145;
      this.tone(
        hz,
        crystal ? hz * 1.5 : hz * 0.64,
        0.09,
        crystal || cat === 'ice' ? 'sine' : 'triangle',
        0.13,
      );
    };
    this.off.push(
      bus.on('voxel:damaged', (e) => hit(materialAt(e.index))),
      bus.on('voxel:destroyed', (e) => hit(e.material)),
      bus.on('charge:beep', ({ remainingSec }) =>
        this.tone(920 / (0.5 + remainingSec), 1200, 0.06, 'square', 0.07),
      ),
      bus.on('tool:released', () => this.stopLaser()),
      bus.on('tool:selected', () => this.stopLaser()),
      bus.on('phase:changed', () => this.stopLaser()),
      bus.on('entity:damaged', (e) => {
        if (e.kind === 'alien') this.tone(360, 190, 0.09, 'triangle', 0.14);
      }),
      bus.on('entity:removed', (e) => {
        if (e.reason === 'abducted') this.chord([660, 990, 1320]);
        else if (e.kind === 'alien' && (e.reason === 'killed' || e.reason === 'bypassed')) {
          this.tone(480, 140, 0.14, 'sine', 0.16);
          this.tone(240, 90, 0.16, 'triangle', 0.12, 0.04);
        }
      }),
      bus.on('speech', () => {
        const pitch = 580 + 180 * Math.random();
        this.tone(pitch, pitch * 1.15, 0.06, 'sine', 0.035);
        this.tone(pitch * 1.2, pitch, 0.05, 'sine', 0.025, 0.055);
      }),
      bus.on('tool:used', (e) => {
        switch (e.toolId) {
          case 'seismic_thumper':
            this.tone(95, 42, 0.16, 'triangle');
            break;
          case 'nanite_swarm':
            this.tone(720, 1160, 0.12, 'square', 0.045);
            break;
          case 'heat_death_executor':
          case 'cosmic_menagerie':
            this.chord([1470, 980, 490]);
            break;
          case 'stellar_excavator':
          case 'von_neumann_union':
          case 'quasar_rig':
            this.tone(1600, 130, 0.22, 'sawtooth', 0.07);
            break;
          case 'crunch_hammer':
          case 'nova_lance':
          case 'vacuum_collapse_post':
            this.tone(180, 56, 0.08, 'sawtooth', 0.075);
            break;
          case 'drill':
            this.tone(122, 62, 0.28, 'sawtooth');
            break;
          case 'bomb':
          case 'cryo_bomb':
            this.tone(920, 930, 0.07, 'square');
            break;
          case 'abduction_beam':
            this.tone(340, 1100, 0.35, 'sine');
            this.tone(1100, 560, 0.28, 'sine', 0.12, 0.22);
            break;
          case 'orbital_laser':
            this.startLaser();
            break;
          case 'slave_robot':
            this.tone(680, 810, 0.09, 'sine', 0.11);
            this.tone(530, 430, 0.12, 'triangle', 0.1, 0.1);
            this.tone(110, 48, 0.12, 'triangle', 0.18, 0.16);
            break;
          case 'cryo_tower':
          case 'dyson_cooler':
            this.hiss();
            this.chord(e.toolId === 'cryo_tower' ? [880, 1320] : [660, 990, 1320]);
            break;
          case 'singularity_crusher':
            this.tone(68, 560, 0.38, 'triangle', 0.12);
            this.tone(165, 28, 0.24, 'sine', 0.28, 0.38);
            break;
          case 'hyperspace_bypass':
            [147, 185, 219].forEach((hz) => this.tone(hz, hz * 1.015, 0.38, 'sawtooth', 0.035));
            break;
        }
      }),
      bus.on('explosion', (e) => {
        if (e.kind === 'crusher') return;
        this.tone(116 + e.chainDepth * 28, 26, 0.52, 'sawtooth', 0.26);
        this.tone(82, 36, 0.65, 'sine', 0.4);
        if (e.kind === 'cryo') this.chord([880, 1320, 1760]);
      }),
      bus.on('voxel:frozen', (e) => {
        if (e.count) this.chord([1100, 1650]);
      }),
      bus.on('credits:changed', (e) => {
        if (
          (e.reason === 'exchange' || e.reason === 'bounty') &&
          this.ctx &&
          this.ctx.currentTime >= this.nextCash
        ) {
          this.nextCash = this.ctx.currentTime + 0.2;
          this.chord([880, 1180]);
        }
      }),
      bus.on('seismic:pulse', () => this.tone(75, 28, 0.28, 'sine', 0.18)),
      bus.on('nanite:pulse', () => this.tone(640, 920, 0.08, 'triangle', 0.07)),
      bus.on('crit:hit', () => {
        if (!this.ctx || this.ctx.currentTime < this.nextCrit) return;
        this.nextCrit = this.ctx.currentTime + 0.1;
        this.tone(1500, 2200, 0.07, 'sine', 0.09);
      }),
      bus.on('policy:bought', () => this.chord([440, 554, 660])),
      bus.on('achievement:unlocked', () => this.chord([523, 659, 880])),
      bus.on('achievement:claimed', () => this.chord([659, 830, 988, 1318])),
      bus.on('prestige:spinoff', () => this.chord([262, 392, 523, 659, 784])),
      bus.on('license:levelup', () => this.chord([392, 494, 587, 784])),
      bus.on('site:completed', () => this.chord([523, 659, 784, 1047])),
    );
  }
  setSfxVolume(volume: number) {
    this.settings().sfxVolume = Math.max(0, Math.min(1, volume));
    if (this.master && this.ctx)
      this.master.gain.setTargetAtTime(this.settings().sfxVolume, this.ctx.currentTime, 0.02);
  }
  setMusic(enabled: boolean) {
    this.settings().music = enabled;
    this.musicEnabled = enabled;
    if (this.musicGain && this.ctx)
      this.musicGain.gain.setTargetAtTime(enabled ? 1 : 0, this.ctx.currentTime, 0.02);
    this.nextNote = 0;
    this.beat = 0;
  }
  private hiss() {
    const ctx = this.ctx;
    if (!ctx || !this.master || !this.settings().sfxVolume) return;
    const buffer = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * 0.26), ctx.sampleRate);
    const samples = buffer.getChannelData(0);
    for (let i = 0; i < samples.length; i++)
      samples[i] = (2 * Math.random() - 1) * 0.08 * (1 - i / samples.length) ** 2;
    const noise = ctx.createBufferSource(),
      filter = ctx.createBiquadFilter();
    noise.buffer = buffer;
    filter.type = 'bandpass';
    filter.frequency.value = 3100;
    noise.connect(filter).connect(this.master);
    noise.onended = () => {
      noise.disconnect();
      filter.disconnect();
    };
    noise.start();
  }
  private startLaser() {
    const ctx = this.ctx;
    if (this.laser || !ctx || !this.master || !this.settings().sfxVolume || ctx.state !== 'running') return;
    const osc = ctx.createOscillator(),
      lfo = ctx.createOscillator(),
      depth = ctx.createGain(),
      env = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.value = 176;
    lfo.frequency.value = 2.4;
    depth.gain.value = 4;
    lfo.connect(depth).connect(osc.frequency);
    env.gain.setValueAtTime(0, ctx.currentTime);
    env.gain.linearRampToValueAtTime(0.075, ctx.currentTime + 0.04);
    osc.connect(env).connect(this.master);
    osc.onended = () => {
      osc.disconnect();
      lfo.disconnect();
      depth.disconnect();
      env.disconnect();
    };
    osc.start();
    lfo.start();
    this.laser = { osc, lfo, env };
  }
  private stopLaser() {
    if (!this.laser || !this.ctx) return;
    const { osc, lfo, env } = this.laser,
      now = this.ctx.currentTime;
    const level = env.gain.value;
    env.gain.cancelScheduledValues(now);
    env.gain.setValueAtTime(level, now);
    env.gain.linearRampToValueAtTime(0, now + 0.05);
    osc.stop(now + 0.06);
    lfo.stop(now + 0.06);
    this.laser = null;
  }
  private tone(
    from: number,
    to: number,
    duration: number,
    type: OscillatorType,
    volume = 0.1,
    delay = 0,
    music = false,
  ) {
    const ctx = this.ctx,
      output = music ? this.musicGain : this.master;
    if (!ctx || !output || ctx.state !== 'running' || (!music && this.settings().sfxVolume <= 0)) return;
    const t = ctx.currentTime + delay,
      osc = ctx.createOscillator(),
      env = ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(from, t);
    osc.frequency.exponentialRampToValueAtTime(to, t + duration);
    env.gain.setValueAtTime(0.0001, t);
    env.gain.exponentialRampToValueAtTime(volume, t + 0.009);
    env.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    osc.connect(env).connect(output);
    osc.onended = () => {
      osc.disconnect();
      env.disconnect();
    };
    osc.start(t);
    osc.stop(t + duration + 0.01);
  }
  private chord(notes: number[]) {
    notes.forEach((n, i) => this.tone(n, n, 0.19, 'sine', 0.14, i * 0.09));
  }
  update(dt: number, laserActive: boolean) {
    if (!laserActive) this.stopLaser();
    if (this.master && this.ctx && Math.abs(this.master.gain.value - this.settings().sfxVolume) > 0.001)
      this.master.gain.setTargetAtTime(this.settings().sfxVolume, this.ctx.currentTime, 0.02);
    if (this.musicEnabled !== this.settings().music) this.setMusic(this.settings().music);
    if (!this.musicEnabled || !this.unlocked || !this.settings().sfxVolume) return;
    this.clock += dt;
    if (this.clock < this.nextNote) return;
    const progression = [261.63, 220, 174.61, 196],
      root = progression[Math.floor(this.beat / 4) % 4],
      note = root * [1, 1.25, 1.5, 1.875][this.beat % 4];
    this.tone(note, note, 0.45, 'sine', 0.045, 0, true);
    if (this.beat % 4 === 0) this.tone(root / 2, root / 2, 1.2, 'triangle', 0.06, 0, true);
    this.beat++;
    this.nextNote = this.clock + 0.52;
  }
  dispose() {
    this.stopLaser();
    this.events.abort();
    this.off.forEach((off) => off());
    void this.ctx?.close().catch(() => {});
  }
}
