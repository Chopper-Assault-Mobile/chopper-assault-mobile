import Phaser from "phaser";

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export function rectsOverlap(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

export type FrameFn = (timeStep: number, move: number) => void;

/**
 * A stand-in for a Flash MovieClip: one image with Flash-style properties
 * (_x, _y, _rotation in degrees, _alpha and scale in percent) so the original
 * logic can be ported almost line for line.
 */
export class Clip {
  /** The array this clip lives in (bullets, particles, enemies...). */
  arr: Clip[] = [];
  /** Called every frame, like the original's `frame` function. */
  frame: FrameFn = () => {};
  removed = false;
  /** True for things the Black Hole Generator must not swallow (item boxes, pods, the hole itself). */
  blackhole?: boolean;

  // Fields the original attached to clips ad hoc.
  xspeed = 0;
  yspeed = 0;
  rspeed = 0;
  sped = 0;
  t = 0;
  damage = 0;
  hits = 0;
  /** Used by checkDown() when a bullet lands on a slope. */
  w2 = 0;
  h = 0;
  ob = Number.NEGATIVE_INFINITY;
  /** Current animation frame (1-based, like Flash) and the texture keys for each frame. */
  currentFrame = 1;
  frames: string[] = [];

  private alpha100 = 100;
  private scale100 = 100;

  constructor(public img: Phaser.GameObjects.Image) {}

  get _x(): number {
    return this.img.x;
  }
  set _x(v: number) {
    this.img.x = v;
  }
  get _y(): number {
    return this.img.y;
  }
  set _y(v: number) {
    this.img.y = v;
  }
  get _rotation(): number {
    return this.img.angle;
  }
  set _rotation(v: number) {
    this.img.angle = v;
  }
  get _alpha(): number {
    return this.alpha100;
  }
  set _alpha(v: number) {
    this.alpha100 = v;
    this.img.alpha = Math.max(0, Math.min(1, v / 100));
  }
  get _xscale(): number {
    return this.scale100;
  }
  /** Uniform scale in percent (the original's MovieClip.scale helper). */
  scale(n: number): this {
    this.scale100 = n;
    this.img.setScale(n / 100);
    return this;
  }
  set _visible(v: boolean) {
    this.img.visible = v;
  }

  get totalFrames(): number {
    return this.frames.length;
  }

  /** Show animation frame n (1-based). */
  gotoAndStop(n: number): void {
    if (this.frames.length === 0) return;
    this.currentFrame = Math.max(1, Math.min(this.frames.length, n));
    this.img.setTexture(this.frames[this.currentFrame - 1]);
  }

  nextFrame(): void {
    this.gotoAndStop(this.currentFrame + 1);
  }

  /** Axis-aligned bounds, like Flash's hitTest between two clips. */
  bounds(): Rect {
    const b = this.img.getBounds();
    return { x: b.x, y: b.y, w: b.width, h: b.height };
  }

  destroy(): void {
    this.removed = true;
    this.img.destroy();
  }
}
