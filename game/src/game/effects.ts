import Phaser from "phaser";
import {
  DEPTH, ENVIRONMENT_LEAF, ENVIRONMENT_SNOW, ORIG_SPW, PI180, SPH, SPW, TH, TW, int, random,
} from "../consts";
import type { GameScene } from "../scenes/GameScene";

// Weather and lens flares: the original's "environment" objects (snow in Zone 1, leaves
// in Zone 2) and its "coronas" (a lens flare over the brightest blasts).
// The movement and timing are ported from the original functions named below; where
// each image is anchored is a guess (LAYOUT), as for every sprite.

// ------------------------------------------------------------------ weather

interface Flake {
  img: Phaser.GameObjects.Image;
  xspeed: number;
  yspeed: number;
  speed: number;
  cycle: number;
  rot: number;
}

/**
 * Port of setupEnvSnow()/envSnow()/snowFlakeFrame() and setupEnvLeaf()/envLeaf()/leafFrame().
 * At most ten flakes or leaves at a time (more in a wide view), each removed when it touches
 * a solid tile or leaves the screen.
 */
export class Weather {
  private arr: Flake[] = [];
  private timer = 0;

  /** How many at once: ten on the original's screen, more on a wider one. */
  private most = Math.round((10 * SPW) / ORIG_SPW);

  constructor(private g: GameScene, private env: number) {}

  /** Port of envFrame(): called with the game's time step. */
  frame(timeStep: number, move: number): void {
    const g = this.g;
    const snow = (this.env & ENVIRONMENT_SNOW) !== 0;
    if (move) {
      this.timer++;
      if (snow) {
        if (this.timer % 15 === 0 && this.arr.length < this.most) {
          this.add(`snowflake${random(6)}`, -g.fg._x + random(SPW * 1.25), -g.fg._y, 0);
        }
      } else if (this.timer % 30 === 0 && this.arr.length < this.most) {
        this.add(`leaf${random(3)}`, -g.fg._x - SPW * 0.25 + random(SPW * 1.5), -g.fg._y, -5 + random(10));
      }
    }
    for (let i = this.arr.length - 1; i >= 0; i--) {
      const o = this.arr[i];
      const img = o.img;
      if (snow) {
        // snowFlakeFrame(): drifts left, swaying
        if (move) {
          o.cycle += 0.1;
          o.xspeed = o.speed + 2 * Math.sin(o.cycle);
        }
      } else {
        // leafFrame(): flies the way it points while it spins, and always sinks
        if (move) {
          o.xspeed = o.speed * Math.cos(img.angle * PI180);
          o.yspeed = o.speed * Math.sin(img.angle * PI180) + 2;
        }
        // The original turned the leaf once per frame whatever the game speed.
        img.angle += o.rot * g.frameScale;
      }
      img.x += o.xspeed * timeStep;
      img.y += o.yspeed * timeStep;

      const left = snow ? -g.fg._x : -g.fg._x - SPW * 0.25;
      if (
        g.colAt(int(img.x / TW), int(img.y / TH)) !== 0 ||
        img.x < left ||
        img.x > -g.fg._x + SPW * 1.25 ||
        img.y < -g.fg._y - 50 ||
        img.y > -g.fg._y + SPH
      ) {
        img.destroy();
        this.arr.splice(i, 1);
      }
    }
  }

  /** Port of addEnvObject() with snowFlakeSetup() / leafSetup(). */
  private add(key: string, x: number, y: number, rot: number): void {
    const img = this.g.add.image(x, y, key).setDepth(DEPTH.ENVIRONMENT);
    this.arr.push({ img, xspeed: -2, yspeed: 2, speed: -2, cycle: 0, rot });
  }

  /** How many flakes or leaves are in the air (for tests). */
  get count(): number {
    return this.arr.length;
  }

  destroy(): void {
    for (const o of this.arr) o.img.destroy();
    this.arr = [];
  }
}

// ------------------------------------------------------------------ lens flares

/** Anything a flare can follow: a bullet, an explosion, the player. */
export interface FlareTarget {
  _x: number;
  _y: number;
  removed?: boolean;
}

/**
 * The 18 parts of a flare, from drawLenseFlare(): how far along the line from the light
 * through the middle of the screen (0 = on the light, 1 = the middle, 2 = mirrored),
 * which frame of the "flare" clip, its size in percent, and whether it turns at double speed.
 */
const PARTS: [along: number, frame: number, scale: number, doubleTurn: boolean][] = [
  [0, 1, 100, true],
  [-0.4, 2, 70, false],
  [0.3, 1, 30, false],
  [-0.7, 4, 40, false],
  [2.1, 2, 100, false],
  [1.9, 3, 100, false],
  [-0.3, 3, 100, false],
  [0.5, 4, 100, false],
  [0.8, 4, 140, false],
  [1.3, 5, 100, false],
  [1.1, 5, 120, false],
  [2.7, 6, 100, false],
  [0.7, 2, 100, false],
  [1.2, 6, 100, false],
  [-0.65, 6, 100, false],
  [1.5, 3, 100, false],
  [1.7, 4, 50, false],
  [1.8, 1, 25, false],
];

/** Port of attachEnvFlare()'s object and envFlareFrame(). Drawn over the HUD, in screen space. */
export class Flare {
  removed = false;
  private bit = 0;
  private x = 0;
  private y = 0;
  private imgs: Phaser.GameObjects.Image[];

  /**
   * @param flare how many ticks it lasts (Infinity: until its target is gone);
   *              it always fades out over its last ten.
   */
  constructor(private g: GameScene, private flare: number, private targ: FlareTarget) {
    // LAYOUT: frame N of the "flare" clip is taken to be image Lense0(N-1).
    this.imgs = PARTS.map(([, frame]) =>
      g.add.image(0, 0, `lense${frame - 1}`).setScrollFactor(0).setDepth(DEPTH.HUD + 1),
    );
    this.frame(1, 1);
  }

  frame(timeStep: number, move: number): void {
    if (this.removed) return;
    const g = this.g;
    if (move) {
      this.flare--;
      this.bit = 0;
    } else {
      this.bit += timeStep;
    }
    if (!this.targ.removed) {
      this.x = this.targ._x + g.fg._x;
      this.y = this.targ._y + g.fg._y;
    } else if (this.flare > 10) {
      this.flare = 10;
    }
    if (this.flare > 10) {
      this.draw(1, 100);
    } else if (this.flare > 0) {
      const a = (10 - (this.flare - this.bit)) / 10;
      this.draw(1 + a, (this.flare - this.bit) * 10);
    } else {
      this.destroy();
    }
  }

  /** Port of drawLenseFlare(): lay the parts out along the line through the screen's middle. */
  private draw(perc: number, alpha: number): void {
    const x = this.x;
    const y = this.y;
    const aim = 360 - (Math.atan2(SPW / 2 - x, SPH / 2 - y) * 180) / Math.PI + 90;
    const dis = Math.hypot(x - SPW / 2, y - SPH / 2);
    const vx = Math.cos(aim * PI180);
    const vy = Math.sin(aim * PI180);
    const a = Math.max(0, Math.min(1, alpha / 100));
    for (let i = 0; i < PARTS.length; i++) {
      const [along, , scale, doubleTurn] = PARTS[i];
      const d = along * dis * perc;
      this.imgs[i]
        .setPosition(x + vx * d, y + vy * d)
        .setScale(scale / 100)
        .setAngle(doubleTurn ? aim * 2 : aim)
        .setAlpha(a);
    }
  }

  destroy(): void {
    if (this.removed) return;
    this.removed = true;
    for (const img of this.imgs) img.destroy();
    this.imgs = [];
  }
}
