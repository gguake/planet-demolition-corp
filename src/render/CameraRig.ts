import { MathUtils, PerspectiveCamera, Spherical } from 'three';
import type { PickResult } from './Picking.ts';

interface Pointer {
  x: number;
  y: number;
  orbit: boolean;
}
export class CameraRig {
  readonly camera = new PerspectiveCamera(45, 1, 0.1, 500);
  private canvas: HTMLCanvasElement;
  private picker: (x: number, y: number) => PickResult | null;
  private events = new AbortController();
  private pointers = new Map<number, Pointer>();
  private miningId: number | null = null;
  private desired = new Spherical();
  private current = new Spherical();
  private tier = 1;
  private size = 15;
  pointer: { x: number; y: number } | null = null;
  pointerType = 'mouse';
  onToolDown?: (pick: PickResult) => void;
  onToolUp?: () => void;
  onInput?: () => void;
  get isOrbiting() {
    for (const p of this.pointers.values()) if (p.orbit) return true;
    return false;
  }

  constructor(canvas: HTMLCanvasElement, picker: (x: number, y: number) => PickResult | null) {
    this.canvas = canvas;
    this.picker = picker;
    canvas.style.touchAction = 'none';
    const options = { signal: this.events.signal };
    canvas.addEventListener('contextmenu', (e) => e.preventDefault(), options);
    canvas.addEventListener('pointerdown', this.down, options);
    canvas.addEventListener('pointermove', this.move, options);
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'] as const)
      canvas.addEventListener(type, this.up, options);
    canvas.addEventListener(
      'pointerleave',
      () => {
        if (!this.pointers.size) {
          this.pointer = null;
          this.onInput?.();
        }
      },
      options,
    );
    canvas.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        this.zoom(Math.exp(MathUtils.clamp(e.deltaY * (e.deltaMode === 1 ? 16 : 1) * 0.001, -1, 1)));
        this.onInput?.();
      },
      { ...options, passive: false },
    );
    window.addEventListener(
      'keydown',
      (e) => {
        if (
          e.code === 'KeyR' &&
          !(
            e.target instanceof HTMLElement &&
            (e.target.isContentEditable || e.target.closest('input,textarea,select'))
          )
        ) {
          this.reset();
          this.onInput?.();
        }
      },
      options,
    );
    window.addEventListener('blur', () => this.cancel(), options);
    this.reset();
  }
  private down = (e: PointerEvent) => {
    if (e.button !== 0 && e.button !== 2) return;
    this.pointerType = e.pointerType || 'mouse';
    const hit = this.picker(e.clientX, e.clientY);
    this.pointer = { x: e.clientX, y: e.clientY };
    this.pointers.set(e.pointerId, { ...this.pointer, orbit: e.button === 2 || !hit });
    this.canvas.setPointerCapture(e.pointerId);
    if (this.pointers.size > 1) {
      this.stopMining();
      this.pointers.forEach((p) => (p.orbit = true));
    } else if (e.button === 0 && hit) {
      this.miningId = e.pointerId;
      this.onToolDown?.(hit);
    }
    this.onInput?.();
  };
  private move = (e: PointerEvent) => {
    this.pointerType = e.pointerType || 'mouse';
    this.pointer = { x: e.clientX, y: e.clientY };
    const p = this.pointers.get(e.pointerId);
    if (!p) {
      this.onInput?.();
      return;
    }
    const dx = e.clientX - p.x,
      dy = e.clientY - p.y;
    if (p.orbit) {
      const other = Array.from(this.pointers.values()).find((q) => q !== p);
      const speed = other ? 0.0035 : 0.007;
      this.desired.theta -= dx * speed;
      this.desired.phi = MathUtils.clamp(this.desired.phi - dy * speed, MathUtils.degToRad(8), MathUtils.degToRad(172));
      if (other) {
        const before = Math.hypot(other.x - p.x, other.y - p.y),
          now = Math.hypot(other.x - e.clientX, other.y - e.clientY);
        if (before > 4 && now > 4) this.zoom(before / now);
      }
    }
    p.x = e.clientX;
    p.y = e.clientY;
    this.onInput?.();
  };
  private up = (e: PointerEvent) => {
    if (this.miningId === e.pointerId) this.stopMining();
    this.pointers.delete(e.pointerId);
    if (e.pointerType === 'touch') this.pointer = null;
    this.onInput?.();
  };
  private stopMining() {
    if (this.miningId !== null) this.onToolUp?.();
    this.miningId = null;
  }
  cancel() {
    this.stopMining();
    this.pointers.clear();
    this.pointer = null;
  }
  private zoom(factor: number) {
    this.desired.radius = MathUtils.clamp(this.desired.radius * factor, this.size * 0.9, this.size * 3.5);
  }
  reframe(aspect: number) {
    const oldAspect = this.camera.aspect;
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
    this.zoom(Math.min(1, oldAspect) / Math.min(1, aspect));
    this.update(0);
  }
  reset(size = this.size, tier = this.tier) {
    this.size = size;
    this.tier = tier;
    const distances = [2.5, 1.92, 1.62, 1.52, 1.75, 1.72, 1.86, 1.92, 1.76, 1.84];
    const mult = distances[MathUtils.clamp(tier - 1, 0, distances.length - 1)] / Math.min(1, this.camera.aspect);
    this.setView(24, 68, size * mult);
  }
  setView(azimuthDeg: number, polarDeg: number, distance = this.desired.radius) {
    this.desired.set(
      MathUtils.clamp(distance, this.size * 0.9, this.size * 3.5),
      MathUtils.degToRad(MathUtils.clamp(polarDeg, 8, 172)),
      MathUtils.degToRad(azimuthDeg),
    );
    this.current.copy(this.desired);
    this.update(0);
  }
  update(dt: number) {
    // A single on-demand frame must reach the requested orbit and zoom immediately.
    const t = dt === 0 ? 1 : 1 - Math.exp(-14 * dt);
    this.current.theta = MathUtils.lerp(this.current.theta, this.desired.theta, t);
    this.current.phi = MathUtils.lerp(this.current.phi, this.desired.phi, t);
    this.current.radius = MathUtils.lerp(this.current.radius, this.desired.radius, t);
    this.camera.position.setFromSpherical(this.current);
    this.camera.lookAt(0, 0, 0);
    this.camera.updateMatrixWorld();
  }
  dispose() {
    this.cancel();
    this.events.abort();
  }
}
