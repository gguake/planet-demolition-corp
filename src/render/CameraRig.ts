import type { Vec3 } from '../core/rng.ts';
import { MathUtils, PerspectiveCamera, Spherical, Vector3 } from 'three';
import type { PickResult } from './Picking.ts';

interface Pointer {
  x: number;
  y: number;
  mode: 'mine' | 'orbit' | 'pan';
}
const panKeys = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowLeft', 'ArrowDown', 'ArrowRight']);

export function panTarget(target: Vector3, camera: PerspectiveCamera, size: number, dx: number, dy: number) {
  const e = camera.matrixWorld.elements;
  target.x += e[0] * dx + e[4] * dy;
  target.y += e[1] * dx + e[5] * dy;
  target.z += e[2] * dx + e[6] * dy;
  target.clampLength(0, size * 0.55);
}

export class CameraRig {
  readonly target = new Vector3();
  private desiredTarget = new Vector3();
  private keys = new Set<string>();
  canNavigate = () => true;
  readonly camera = new PerspectiveCamera(45, 1, 0.1, 500);
  private canvas: HTMLCanvasElement;
  private picker: (x: number, y: number) => PickResult | null;
  private events = new AbortController();
  private pointers = new Map<number, Pointer>();
  private touchPress: { hit: PickResult; timer: number } | null = null;
  private miningId: number | null = null;
  private desired = new Spherical();
  private current = new Spherical();
  private tier = 1;
  private size = 15;
  private wide = false;
  /** seconds left of a focus flight; input cancels the slow easing, not the destination */
  private flight = 0;
  reducedMotion = false;
  /** true while the whole site is framed; the focus bar follows it */
  overviewing = true;
  pointer: { x: number; y: number } | null = null;
  pointerType = 'mouse';
  onToolDown?: (pick: PickResult) => void;
  onToolUp?: () => void;
  onInput?: () => void;
  get isNavigating() {
    for (const p of this.pointers.values()) if (p.mode !== 'mine') return true;
    return this.keys.size > 0 || this.target.distanceToSquared(this.desiredTarget) > 1e-5;
  }

  constructor(canvas: HTMLCanvasElement, picker: (x: number, y: number) => PickResult | null) {
    this.canvas = canvas;
    this.picker = picker;
    canvas.style.touchAction = 'none';
    const options = { signal: this.events.signal };
    canvas.addEventListener(
      'mousedown',
      (e) => {
        if (e.button === 1) e.preventDefault();
      },
      options,
    );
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
        if (e.isComposing || e.keyCode === 229 || e.altKey || e.ctrlKey || e.metaKey || !this.keyboardAllowed()) {
          this.keys.clear();
          return;
        }
        if (e.defaultPrevented || (e.code !== 'KeyR' && !panKeys.has(e.code))) return;
        e.preventDefault();
        if (e.repeat) return;
        this.stopMining();
        if (e.code === 'KeyR') this.reset();
        else this.keys.add(e.code);
        this.onInput?.();
      },
      options,
    );
    window.addEventListener('keyup', (e) => this.keys.delete(e.code), options);
    document.addEventListener('visibilitychange', () => this.cancel(), options);
    document.addEventListener('compositionstart', () => this.keys.clear(), options);
    document.addEventListener(
      'focusin',
      () => {
        if (!this.keyboardAllowed()) this.keys.clear();
      },
      options,
    );
    window.addEventListener('blur', () => this.cancel(), options);
    this.reset();
  }
  private keyboardAllowed() {
    const el = document.activeElement;
    return (
      this.canNavigate() &&
      !document.hidden &&
      !(
        el instanceof HTMLElement &&
        (el.isContentEditable ||
          el.closest('input,textarea,select,.toolbar,.drawer-tabs,[role=toolbar],[role=tab],[role=tablist]'))
      )
    );
  }
  private pan(dx: number, dy: number) {
    const k =
      (2 * this.current.radius * Math.tan(MathUtils.degToRad(this.camera.fov / 2))) /
      Math.max(1, this.canvas.clientHeight);
    panTarget(this.desiredTarget, this.camera, this.size, -dx * k, dy * k);
  }
  private down = (e: PointerEvent) => {
    if (e.button < 0 || e.button > 2) return;
    const pan = e.button === 1 || (e.button === 2 && e.shiftKey);
    this.pointerType = e.pointerType || 'mouse';
    const hit = e.button === 0 && !this.keys.size ? this.picker(e.clientX, e.clientY) : null;
    this.pointer = { x: e.clientX, y: e.clientY };
    this.pointers.set(e.pointerId, { ...this.pointer, mode: pan ? 'pan' : hit ? 'mine' : 'orbit' });
    this.canvas.setPointerCapture(e.pointerId);
    if (this.pointers.size > 1) {
      this.stopMining();
      this.pointers.forEach((p) => (p.mode = 'pan'));
    } else if (e.button === 0 && hit) {
      this.miningId = e.pointerId;
      // Give a second finger a chance to join before spending a consumable.
      if (e.pointerType === 'touch') {
        this.touchPress = { hit, timer: window.setTimeout(() => this.commitTouch(), 110) };
      } else this.onToolDown?.(hit);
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
    if (p.mode === 'orbit') {
      this.desired.theta -= dx * 0.007;
      this.desired.phi = MathUtils.clamp(this.desired.phi - dy * 0.007, MathUtils.degToRad(8), MathUtils.degToRad(172));
    } else if (p.mode === 'pan') {
      const other = Array.from(this.pointers.values()).find((q) => q !== p);
      if (other) {
        this.pan(dx / 2, dy / 2);
        const before = Math.hypot(other.x - p.x, other.y - p.y),
          now = Math.hypot(other.x - e.clientX, other.y - e.clientY);
        if (before > 4 && now > 4) this.zoom(before / now);
      } else this.pan(dx, dy);
    }
    p.x = e.clientX;
    p.y = e.clientY;
    this.onInput?.();
  };
  private up = (e: PointerEvent) => {
    if (this.miningId === e.pointerId) {
      if (e.type === 'pointerup') this.commitTouch();
      this.stopMining();
    }
    this.pointers.delete(e.pointerId);
    if (e.pointerType === 'touch') {
      this.pointer = null;
      if (this.pointers.size === 1) this.pointers.forEach((p) => (p.mode = 'orbit'));
    }
    this.onInput?.();
  };
  private commitTouch() {
    const press = this.touchPress;
    if (!press) return;
    window.clearTimeout(press.timer);
    this.touchPress = null;
    if (this.canNavigate()) this.onToolDown?.(press.hit);
  }
  private stopMining() {
    if (this.touchPress) {
      window.clearTimeout(this.touchPress.timer);
      this.touchPress = null;
      this.miningId = null;
      return;
    }
    if (this.miningId !== null) this.onToolUp?.();
    this.miningId = null;
  }
  cancel() {
    this.keys.clear();
    this.stopMining();
    this.pointers.clear();
    this.pointer = null;
  }
  private clampDistance(distance: number) {
    return MathUtils.clamp(distance, this.wide ? 10 : Math.max(6, this.size * 0.16), this.size * (this.wide ? 1.8 : 3.5));
  }
  private zoom(factor: number) {
    this.flight = 0;
    this.desired.radius = this.clampDistance(this.desired.radius * factor);
  }
  reframe(aspect: number) {
    const oldAspect = this.camera.aspect;
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
    this.zoom(Math.min(1, oldAspect) / Math.min(1, aspect));
    this.update(0);
  }
  focus(center: Vec3, radius: number) {
    this.keys.clear();
    this.overviewing = false;
    this.desiredTarget.copy(center).clampLength(0, this.size * 0.55);
    this.desired.radius = this.clampDistance((radius * 3.2) / Math.min(1, this.camera.aspect));
    this.flight = this.reducedMotion ? 0 : 0.9;
    if (this.reducedMotion) {
      this.current.copy(this.desired);
      this.update(0);
    }
  }
  /** Pull back to the whole site without changing the viewing direction. */
  overview() {
    this.focus({ x: 0, y: 0, z: 0 }, (this.size * 1.2) / 3.2);
    this.overviewing = true;
  }
  reset(size = this.size, tier = this.tier, wide = this.wide) {
    this.keys.clear();
    this.overviewing = true;
    this.size = size;
    this.wide = wide;
    // At 1.2 grid widths a 50° view fits the outer belt and the tips of polar jets.
    this.camera.fov = wide ? 50 : 45;
    this.camera.near = wide ? 0.5 : 0.1;
    this.camera.far = wide ? Math.max(1600, size * 10) : Math.max(600, size * 9);
    this.camera.updateProjectionMatrix();
    this.tier = tier;
    const distances = [3.4, 2, 1.36, 1.2, 1.2, 1.5, 1.5, 1.5, 1.5, 1.55];
    const mult = distances[MathUtils.clamp(tier - 1, 0, distances.length - 1)] / Math.min(1, this.camera.aspect);
    this.setView(24, 68, size * mult);
  }
  setView(azimuthDeg: number, polarDeg: number, distance = this.desired.radius, target: Vec3 = { x: 0, y: 0, z: 0 }) {
    this.desiredTarget.copy(target).clampLength(0, this.size * 0.55);
    this.desired.set(
      this.clampDistance(distance),
      MathUtils.degToRad(MathUtils.clamp(polarDeg, 8, 172)),
      MathUtils.degToRad(azimuthDeg),
    );
    this.current.copy(this.desired);
    this.update(0);
  }
  update(dt: number) {
    // A single on-demand frame must reach the requested orbit and zoom immediately.
    const t = dt === 0 ? 1 : 1 - Math.exp(-(this.flight > 0 ? 5.5 : 14) * dt);
    this.flight = Math.max(0, this.flight - dt);
    this.current.theta = MathUtils.lerp(this.current.theta, this.desired.theta, t);
    this.current.phi = MathUtils.lerp(this.current.phi, this.desired.phi, t);
    this.current.radius = MathUtils.lerp(this.current.radius, this.desired.radius, t);
    if (this.keys.size && !this.keyboardAllowed()) this.keys.clear();
    if (this.keys.size) {
      const held = (key: string, arrow: string) => Number(this.keys.has(key) || this.keys.has(arrow));
      const dx = held('KeyD', 'ArrowRight') - held('KeyA', 'ArrowLeft');
      const dy = held('KeyW', 'ArrowUp') - held('KeyS', 'ArrowDown');
      const k = (0.9 * this.current.radius * dt) / Math.max(1, Math.hypot(dx, dy));
      panTarget(this.desiredTarget, this.camera, this.size, dx * k, dy * k);
    }
    this.target.lerp(this.desiredTarget, t);
    this.camera.position.setFromSpherical(this.current).add(this.target);
    this.camera.lookAt(this.target);
    this.camera.updateMatrixWorld();
  }
  dispose() {
    this.cancel();
    this.events.abort();
  }
}
