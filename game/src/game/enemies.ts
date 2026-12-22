import Phaser from "phaser";
import {
  ANGLEUP, BREAKABLE, DEPTH, ENEMY_CRITTER, ENEMY_DRONE, ENEMY_DROPITEM, ENEMY_HELI, ENEMY_HELI2,
  ENEMY_HELI3, ENEMY_SNIPER, ENEMY_WALKER, GUNS_HYPER, SPH, SPW, STH, STW, TH, TW, int, random,
} from "../consts";
import { guns } from "../data/guns";
import type { FrameFn, Rect } from "../engine/Clip";
import type { EntityDef, GameScene } from "../scenes/GameScene";
import { type GunFunc, bombDrop, machineGun, rocketLauncherNoSplash } from "./weapons";

// Port of the enemy code from the original: addEnemy, barUpdate, enemyShoot, enemyFall,
// enemyKill and the frame functions for each enemy type.
//
// The behaviour and numbers are the original's. How each enemy is assembled from its
// images (where guns, rotors and hit areas sit) is a best guess; see the LAYOUT notes.

type Img = Phaser.GameObjects.Image;

/** Base for everything in enemyArr. `_x`/`_y` is the top-left of the collision box. */
export abstract class EnemyBase {
  root: Phaser.GameObjects.Container;
  w2: number;
  h2: number;
  health: number;
  lastHealth: number;
  maxHealth: number;
  hitFlash = false;
  bar: Phaser.GameObjects.Rectangle | null = null;
  bartime = 0;
  removed = false;
  /** Set once a freshly spawned enemy has finished fading in. */
  vis = false;
  /** Set while the Black Hole Generator is swallowing it. */
  blackhole?: boolean;
  /** False for practice targets, which give no score. */
  scores = true;

  reloadTime = 0;
  gunrotation = 0;
  realgunrotation = 180;
  xspeed = 0;
  yspeed = 0;
  rspeed = 0;
  t = 0;
  dir = 1;
  /** Debris count when a flying wreck hits the ground. */
  particles = 0;

  frame: FrameFn = () => {};
  private alpha100 = 100;

  constructor(
    protected g: GameScene, public o: EntityDef, public w: number, public h: number, health: number,
  ) {
    this.w2 = w / 2;
    this.h2 = h / 2;
    this.health = this.lastHealth = this.maxHealth = health;
    this.root = g.add.container(o.x * TW, o.y * TH - (h - TH)).setDepth(DEPTH.GAME);
  }

  get _x(): number {
    return this.root.x;
  }
  set _x(v: number) {
    this.root.x = v;
  }
  get _y(): number {
    return this.root.y;
  }
  set _y(v: number) {
    this.root.y = v;
  }
  get _alpha(): number {
    return this.alpha100;
  }
  set _alpha(v: number) {
    this.alpha100 = v;
    this.root.setAlpha(Math.max(0, Math.min(1, v / 100)));
  }
  get _rotation(): number {
    return this.root.angle;
  }
  set _rotation(v: number) {
    this.root.angle = v;
  }

  protected img(key: string, x = 0, y = 0, parent: Phaser.GameObjects.Container = this.root): Img {
    const i = this.g.add.image(x, y, key).setOrigin(0, 0);
    parent.add(i);
    return i;
  }

  /** The area bullets test against. */
  getHit(): Rect {
    return { x: this._x, y: this._y, w: this.w, h: this.h };
  }

  /** The whole sprite's bounds (explosions test against this). */
  bounds(): Rect {
    return { x: this._x, y: this._y, w: this.w, h: this.h };
  }

  /** White flash when hit (the original's colour transform). */
  flash(on: boolean): void {
    const each = (c: Phaser.GameObjects.Container): void => {
      for (const child of c.list) {
        if (child instanceof Phaser.GameObjects.Container) each(child);
        else if (child instanceof Phaser.GameObjects.Image) {
          if (on) child.setTintFill(0xffffff);
          else child.clearTint();
        }
      }
    };
    each(this.root);
  }

  destroy(): void {
    this.removed = true;
    this.bar?.destroy();
    this.bar = null;
    this.root.destroy();
  }
}

/** Port of barUpdate(): hit flash and the small health bar beside an enemy. */
export function barUpdate(g: GameScene, e: EnemyBase, move: number): void {
  if (move && e.hitFlash) {
    e.hitFlash = false;
    e.flash(false);
  }
  if (e.health !== e.lastHealth) {
    if (g.triDamage) {
      const t = e.lastHealth - e.health;
      e.health -= t * 2;
    }
    if (e.health > 0) {
      e.lastHealth = e.health;
      e.hitFlash = true;
      e.flash(true);
      if (e.bar === null && g.stats.drawhealthbar) {
        e.bar = g.add.rectangle(0, 0, 4, 1, 0x33ff33).setOrigin(0, 0).setDepth(DEPTH.OVERGAME);
      }
      e.bartime = 0;
      g.sb.start("sMetal" + random(4));
    } else {
      e.hitFlash = false;
      e.flash(false);
      e.bar?.destroy();
      e.bar = null;
    }
  } else if (move) {
    e.bartime++;
  }
  if (e.bartime > 50) {
    e.bar?.destroy();
    e.bar = null;
  } else if (e.bar) {
    e.bar.setPosition(e._x - 5, e._y + 5);
    e.bar.setSize(4, Math.max(0, (e.health / e.maxHealth) * e.h2));
  }
}

/**
 * Port of enemyShoot(): count up and fire when loaded. Call on `move` ticks only.
 * `rot` overrides the enemy's own aim (used for bombs and rockets).
 */
function enemyShoot(
  g: GameScene, e: EnemyBase, point: { x: number; y: number }, reloadTime: number, func: GunFunc,
  speed: number, damage: number, aim: number, flash: number, rot?: number,
): void {
  e.reloadTime++;
  if (e.reloadTime >= reloadTime) {
    const angle = rot ?? e.realgunrotation;
    func(g, point.x, point.y, angle, speed, damage, aim, g.playerArr, false);
    if (flash) g.addMuzzleFlash(point.x, point.y, angle, flash);
    if (reloadTime !== -1) e.reloadTime = 0;
  }
}

/** Port of enemyKill(): score, TimeDistort refill, pop-ups and item drops. */
export function enemyKill(g: GameScene, e: EnemyBase, drawPoints: boolean): void {
  if (!e.scores) return;
  const player = g.player;
  const scoreadd = e.maxHealth + -e.health;
  g.score += scoreadd;
  g.medalKill((e.o.p & (ENEMY_HELI | ENEMY_HELI2 | ENEMY_HELI3)) !== 0);

  player.timeDistortTime = Math.min(
    player.maxTimeDistortTime,
    player.timeDistortTime + Math.max(25, Math.floor(scoreadd / 10)),
  );
  let t = 0;
  if (g.stats.drawpoints && drawPoints) {
    t += g.addCenteredPopUp(e._x + e.w2, e._y + e.h2, `+${(int(scoreadd) * 100).toLocaleString("en-US")}`, true).text.height;
  }
  if (player.hyperJump) {
    player.guns[GUNS_HYPER[0]].bullets += GUNS_HYPER[1];
    g.addCenteredPopUp(e._x + e.w2, e._y + e.h2 + t, guns[GUNS_HYPER[0]].name, true);
  }
  if (e.o.p & ENEMY_DROPITEM) {
    g.dropItem(e._x + e.w2, e._y + e.h2, int(Number(e.o.a[0])), false);
  }
}

/** Shared ending for ground enemies: explode when dead, go back to sleep when far off screen. */
function groundEnemyEnd(g: GameScene, e: EnemyBase, move: number): void {
  const y = int((e._y + e.h2) / TH);
  const x = int((e._x + e.w2) / TW);

  barUpdate(g, e, move);
  if (e.health <= 0) {
    g.addExplosion(e._x + e.w2, e._y + e.h2, 0, 5);
    g.addParticle(3, "metalShard", e._x + e.w2, e._y + e.h2, 6, 6, 10);
    enemyKill(g, e, true);
    g.removeArray(e, g.enemyArr);
    g.stats.totalenemies++;
    return;
  }
  if (x < g.fg.x - 4 || x > g.fg.x + STW + 4 || y < g.fg.y - 4 || y > g.fg.y + STH + 10) {
    e.o.x = x;
    e.o.y = y;
    if (e.o.f !== true) g.storeEntity(e.o);
    g.removeArray(e, g.enemyArr);
  }
}

/** Walk sideways with the original's wall and ledge rules. Returns true if it moved. */
function groundWalk(g: GameScene, e: EnemyBase, xdif: number, dify: number): boolean {
  if (xdif === 0) return false;
  const left = xdif < 0;
  const x = int((e._x + e.w2 + xdif) / TW);
  const y = int((e._y + 1) / TH);
  const y2 = int((e._y + e.h - 1) / TH);
  // Walking right, look one pixel further: that is where the wall stops it. Without this, the
  // smaller steps of a 60 Hz screen let it creep in and be put back over and over, shivering.
  const wall = left ? x : int((e._x + e.w2 + xdif + 1) / TW);
  for (let i = y; i <= y2; i++) {
    if (g.colAt(wall, i)) {
      if (dify >= 100) e.dir = left ? 1 : -1;
      e._x = left ? (wall + 1) * TW - e.w2 : wall * TW - e.w2 - 1;
      return false;
    }
  }
  // only step forward if there is floor ahead (slopes do not count)
  let cx = g.colAt(x, y2 + 1);
  if (cx >= ANGLEUP && cx < BREAKABLE) cx = 0;
  if (cx) {
    e._x += xdif;
    return true;
  }
  return false;
}

function groundFall(g: GameScene, e: EnemyBase, timeStep: number, move: number): void {
  if (move) {
    if (e.yspeed < TW / 2) e.yspeed += 1;
  }
  const ydif = e.yspeed * timeStep;
  const x = int((e._x + e.w2) / TW);
  const y = int((e._y + e.h + ydif) / TH);
  if (g.colAt(x, y)) {
    e._y = (y - 1) * TH - (e.h - TH);
    e.yspeed = 0;
  } else {
    e._y += ydif;
  }
}

/** Shortest signed turn from `from` to `to`, in degrees. */
function turn(to: number, from: number): number {
  const rotd = (to + 360) % 360;
  const rotn = (from + 360) % 360;
  let dif = rotd - rotn;
  dif = dif > 179 ? -360 + dif : dif;
  dif = dif < -179 ? 360 + dif : dif;
  return dif;
}

function wrap180(a: number): number {
  if (a < -180) a += 360;
  if (a > 180) a -= 360;
  return a;
}

/** The original's aim formula: angle from (x, y) to the player's centre. */
function angleToPlayer(g: GameScene, x: number, y: number, leadX = 0, leadY = 0): number {
  const p = g.player;
  return (
    360 - (Math.atan2(x - (p._x + p.w2 + leadX), y - (p._y + p.h2 + leadY)) * 180) / Math.PI - 90
  );
}

// ================================================================== practice target

export class Target extends EnemyBase {
  private image: Img;
  private anim = 0;

  constructor(g: GameScene, o: EntityDef) {
    super(g, o, 32, 32, 25);
    this.scores = false;
    this.image = this.img("target0", -1, -1); // 34x34 art around a 32x32 box
    this.frame = (_ts, mv) => this.update(mv);
  }

  private update(move: number): void {
    const g = this.g;
    if (move) {
      this.anim++;
      this.image.setTexture(`target${Math.floor(this.anim / 3) % 6}`);
    }
    barUpdate(g, this, move);
    if (this.health <= 0) {
      g.addExplosion(this._x + this.w2, this._y + this.h2, 0, 5);
      g.addParticle(3, "metalShard", this._x + this.w2, this._y + this.h2, 6, 6, 10);
      g.removeArray(this, g.enemyArr);
    }
  }
}

// ================================================================== critter

/**
 * A small robot that scuttles toward the player. LAYOUT: 32x34 art on a 32x30 box.
 * Its three pictures have the head turned right, left, and to the front, so they are shown as
 * right, front, left, front: it looks around while it walks. How long each is held is a guess.
 */
class Critter extends EnemyBase {
  private gfx: Img;
  private gfxFrame = 0;

  private static readonly WALK = [0, 2, 1, 2];
  /** Ticks (1/32 s) each picture is held. It walks one pixel a tick. */
  private static readonly HOLD = 6;

  constructor(g: GameScene, o: EntityDef) {
    super(g, o, 32, 30, 10);
    this.dir = -1;
    this.gfx = this.img("critter0", 0, -4);
    this.frame = (ts, mv) => this.update(ts, mv);
  }

  override getHit(): Rect {
    return { x: this._x + 5, y: this._y, w: this.w - 10, h: this.h };
  }

  private update(timeStep: number, move: number): void {
    const g = this.g;
    const px = g.player._x;
    const dify = Math.abs(this._y - g.player._y);

    if (this._x > px + 1) this.dir = -1;
    else if (this._x < px - 1) this.dir = 1;
    else this.dir = 0;
    const xdif = this.dir * 1 * timeStep;

    if (groundWalk(g, this, xdif, dify)) {
      if (move) this.gfxFrame = (this.gfxFrame + 1) % (Critter.WALK.length * Critter.HOLD);
    } else if (xdif !== 0) {
      this.gfxFrame = 0;
    }
    groundFall(g, this, timeStep, move);

    this.gfx.setTexture(`critter${Critter.WALK[Math.floor(this.gfxFrame / Critter.HOLD)]}`);
    this.gfx.setFlipX(this.dir <= 0);
    groundEnemyEnd(g, this, move);
  }
}

// ================================================================== walker

/**
 * A walking turret. States: 0 walking, 1 opening, 2 shooting, 3 closing.
 * LAYOUT: legs and dome are 32x40 images on a 32x38 box; animation speeds are guesses.
 */
class Walker extends EnemyBase {
  private legs: Img;
  private gfx: Img;
  private state = 0;
  private legFrame = 0;
  private gfxFrame = 0;

  private static readonly OPEN = [0, 1, 2, 3, 4, 5];
  private static readonly FIRE = [5, 6];
  private static readonly CLOSE = [5, 4, 3, 2, 1, 0];

  constructor(g: GameScene, o: EntityDef) {
    super(g, o, 32, 38, 20);
    this.dir = -1;
    this.reloadTime = Number.POSITIVE_INFINITY;
    this.realgunrotation = 180;
    this.legs = this.img("walker_legs0", 0, -2);
    this.gfx = this.img("walker_top0", 0, -2);
    this.frame = (ts, mv) => this.update(ts, mv);
  }

  override getHit(): Rect {
    return { x: this._x + 5, y: this._y, w: this.w - 10, h: this.h };
  }

  private frames(): number[] {
    return this.state === 1 ? Walker.OPEN : this.state === 2 ? Walker.FIRE : this.state === 3 ? Walker.CLOSE : [0];
  }

  private setState(s: number): void {
    this.state = s;
    this.gfxFrame = 0;
  }

  private update(timeStep: number, move: number): void {
    const g = this.g;
    if (move) {
      const last = this.frames().length * 2 - 1; // each image is held for two ticks
      if (this.state === 1) {
        if (this.gfxFrame >= last) {
          this.setState(2);
          this.t = 0;
        } else this.gfxFrame++;
      } else if (this.state === 2) {
        this.gfxFrame = this.gfxFrame >= last ? 0 : this.gfxFrame + 1;
      } else if (this.state === 3) {
        if (this.gfxFrame >= last) {
          this.reloadTime = Number.POSITIVE_INFINITY;
          this.setState(0);
        } else this.gfxFrame++;
      }
    }

    const px = g.player._x;
    const difx = Math.abs(this._x - px);
    const dify = Math.abs(this._y - g.player._y);
    let xdif = 0;

    if (dify < 100) {
      this.dir = px < this._x ? -1 : 1;
      this.realgunrotation = this.dir < 0 ? 180 : 0;
      if (this.state === 0) {
        if (difx < 200) this.setState(1);
      } else if (this.state === 2) {
        if (move) enemyShoot(g, this, this.barrel(), 120, machineGun, 5, 5, 2, 1);
        if (difx > 250) this.setState(3);
      }
      if (difx > 150) xdif += this.dir * 2 * timeStep;
    } else {
      if (this.state !== 0 && this.state !== 3) this.setState(3);
      xdif += this.dir * 2 * timeStep;
    }

    if (groundWalk(g, this, xdif, dify)) {
      if (move) this.legFrame = (this.legFrame + 1) % 16;
    } else if (xdif !== 0) {
      this.legFrame = 0;
    }
    groundFall(g, this, timeStep, move);

    this.realgunrotation = this.dir <= 0 ? 180 : 0;
    const flip = this.dir <= 0;
    this.legs.setTexture(`walker_legs${Math.floor(this.legFrame / 2)}`).setFlipX(flip);
    const f = this.frames();
    this.gfx.setTexture(`walker_top${f[Math.min(f.length - 1, Math.floor(this.gfxFrame / 2))]}`).setFlipX(flip);

    groundEnemyEnd(g, this, move);
  }

  private barrel(): { x: number; y: number } {
    return { x: this.dir <= 0 ? this._x : this._x + this.w, y: this._y + 16 };
  }
}

// ================================================================== sniper

/**
 * A fixed gun turret that tracks the player.
 * LAYOUT: base 38x23; the gun pivots about its ball joint on top of the base.
 */
class Sniper extends EnemyBase {
  private legs: Img;
  private gfx: Img;
  private static readonly PIVOT: [number, number] = [16, 18];
  private static readonly BARREL: [number, number] = [52, 19];
  private static readonly CHECK: [number, number] = [34, 19];
  private static readonly MOUNT: [number, number] = [19, 4];

  constructor(g: GameScene, o: EntityDef) {
    super(g, o, 38, 21, 10);
    this.legs = this.img("sniper_body", 0, -2);
    this.gfx = this.img("sniper_gun", Sniper.MOUNT[0], Sniper.MOUNT[1]);
    this.gfx.setOrigin(Sniper.PIVOT[0] / this.gfx.width, Sniper.PIVOT[1] / this.gfx.height);
    this.frame = (ts, mv) => this.update(ts, mv);
  }

  /** World position of a point given in gun-image pixels. */
  private gunPoint(p: [number, number]): { x: number; y: number } {
    const lx = p[0] - Sniper.PIVOT[0];
    const ly = (p[1] - Sniper.PIVOT[1]) * (this.dir === -1 ? -1 : 1);
    const th = (this.realgunrotation * Math.PI) / 180;
    return {
      x: this._x + Sniper.MOUNT[0] + lx * Math.cos(th) - ly * Math.sin(th),
      y: this._y + Sniper.MOUNT[1] + lx * Math.sin(th) + ly * Math.cos(th),
    };
  }

  private update(timeStep: number, move: number): void {
    const g = this.g;
    if (move) {
      const c = this.gunPoint(Sniper.CHECK);
      if (!g.colAt(int(c.x / TW), int(c.y / TH))) {
        enemyShoot(g, this, this.gunPoint(Sniper.BARREL), 60, machineGun, 5, 5, 4, 1);
      }
    }

    if (this._x > g.player._x) this.dir = -1;
    else if (this._x < g.player._x) this.dir = 1;

    this.gunrotation = angleToPlayer(g, this._x + Sniper.MOUNT[0], this._y + Sniper.MOUNT[1]);
    this.realgunrotation = wrap180(
      this.realgunrotation + (turn(this.gunrotation, this.realgunrotation) / 2) * timeStep,
    );

    this.legs.setFlipX(this.dir === -1);
    this.gfx.setAngle(this.realgunrotation);
    this.gfx.setFlipY(this.dir === -1);

    groundFall(g, this, timeStep, move);
    groundEnemyEnd(g, this, move);
  }
}

// ================================================================== flying wrecks

/** Port of enemyFall(): a shot-down drone or helicopter tumbling to the ground. */
function startFall(g: GameScene, e: EnemyBase, wreck: Img): void {
  e.bar?.destroy();
  e.bar = null;
  e.t = 0;
  const i = g.enemyArr.indexOf(e);
  if (i >= 0) g.enemyArr.splice(i, 1);
  g.particleArr.push(e);
  e.frame = (timeStep, move) => {
    if (move) {
      if (e.t++ % 3 === 0) {
        if (e.t % 6 === 1) {
          g.addParticle(1, "metalShard", e._x + random(e.w), e._y + random(e.h), 6, -6, 10);
        } else {
          g.addPlainExplosion(e._x + random(e.w), e._y + random(e.h), e.w / 2);
        }
      }
      if (e.yspeed < TW / 2) e.yspeed++;
    }

    e._y += e.yspeed * timeStep;
    const x = int((e._x + e.w2) / TW);
    const y = int((e._y + e.h2) / TH);
    if (g.colAt(x, y) !== 0) {
      const boom = g.addExplosion(e._x + e.w2, e._y + e.h2, 0, 5);
      g.addFlare(Number.POSITIVE_INFINITY, boom);
      g.addParticle(e.particles, "metalShard", e._x + e.w2, y * TH - 2, 6, -6, 10);
      g.removeArray(e, g.particleArr);
      return;
    }

    e._x += e.xspeed * timeStep;
    if (g.colAt(int(e._x / TW), int(e._y / TH)) !== 0) {
      e._x -= e.xspeed * timeStep;
      e.xspeed *= 0.5;
    }
    wreck.angle += e.rspeed * timeStep;

    if (e._y > -g.fg._y + SPH * 2) g.removeArray(e, g.particleArr);
  };
}

// ================================================================== drone

/**
 * A flying gun pod that sweeps back and forth above the player.
 * LAYOUT: body 48x32 on a 46x30 box, gun hung under the middle, exhaust trail behind.
 */
class Drone extends EnemyBase {
  private body: Phaser.GameObjects.Container;
  private bodyImg: Img;
  private gfx: Img;
  private first = true;
  private static readonly GUN_PIVOT: [number, number] = [6, 9];
  private static readonly GUN_BARREL: [number, number] = [23, 9];
  private static readonly GUN_MOUNT: [number, number] = [23, 20];

  constructor(g: GameScene, o: EntityDef) {
    super(g, o, 46, 30, 50);
    this.body = g.add.container(this.w2, this.h2);
    this.root.add(this.body);
    const trail = g.add.image(-18, 1, "drone_trail").setOrigin(1, 0.5).setAlpha(0.8);
    this.bodyImg = g.add.image(0, 0, "drone_body");
    this.body.add([trail, this.bodyImg]);
    this.gfx = this.img("drone_gun0", Drone.GUN_MOUNT[0], Drone.GUN_MOUNT[1]);
    this.gfx.setOrigin(Drone.GUN_PIVOT[0] / this.gfx.width, Drone.GUN_PIVOT[1] / this.gfx.height);
    this.frame = (ts, mv) => this.update(ts, mv);
  }

  private barrel(): { x: number; y: number } {
    const lx = Drone.GUN_BARREL[0] - Drone.GUN_PIVOT[0];
    const th = (this.realgunrotation * Math.PI) / 180;
    return {
      x: this._x + Drone.GUN_MOUNT[0] + lx * Math.cos(th),
      y: this._y + Drone.GUN_MOUNT[1] + lx * Math.sin(th),
    };
  }

  private wallAhead(x: number): boolean {
    const g = this.g;
    const tx = int(x / TW);
    const y = int((this._y + 1) / TH);
    const y2 = int((this._y + this.h - 1) / TH);
    for (let i = y; i <= y2; i++) if (g.colAt(tx, i)) return true;
    return false;
  }

  private update(timeStep: number, move: number): void {
    const g = this.g;
    const fg = g.fg;
    if (move) {
      enemyShoot(g, this, this.barrel(), 25, machineGun, 5, 5, 15, 1);
      this.t++;
      if (this.t > 5) {
        this.t = 0;
        g.addSmoke(this._x + this.w2 - this.xspeed, this._y + this.h2, 25);
      }
    }

    if (this.dir === 1) {
      if (this.first || this.wallAhead(this._x + this.w + this.xspeed) || this._x > -fg._x + SPW + this.w) {
        this.first = false;
        this.dir = -1;
      }
    }
    if (this.dir === -1) {
      if (this.wallAhead(this._x + this.xspeed) || this._x < -fg._x - this.w) this.dir = 1;
    }

    if (move) {
      this.xspeed += this.dir;
      if (this.xspeed > 5) this.xspeed = 5;
      if (this.xspeed < -5) this.xspeed = -5;
    }

    // hold a height a few tiles below the top of the screen
    this.yspeed = 0;
    if (this._y > (fg.y + 4) * TH) this.yspeed -= 2 * timeStep;
    else if (this._y < (fg.y + 2) * TH) this.yspeed += 2 * timeStep;
    if (this._y + this.h < -fg._y || this._y > -fg._y + SPH) this.yspeed *= 2;
    this._y += this.yspeed;

    let xd = this.xspeed * timeStep;
    if (this._x + this.w < -fg._x || this._x > -fg._x + SPW) xd *= 2;
    this._x += xd;

    this.gunrotation = angleToPlayer(g, this._x + Drone.GUN_MOUNT[0], this._y + Drone.GUN_MOUNT[1]);
    const rotd = this.gunrotation - 15 + random(30);
    this.realgunrotation = wrap180(
      this.realgunrotation + (turn(rotd, this.realgunrotation) / 5) * timeStep,
    );

    this.body.setScale(this.dir === -1 ? -1 : 1, 1);
    this.gfx.setAngle(this.realgunrotation);
    this.gfx.setFlipY(this.dir === -1);

    barUpdate(g, this, move);
    if (this.health <= 0) {
      g.addExplosion(this._x + this.w2, this._y + this.h2, 0, 5);
      g.addParticle(3, "metalShard", this._x + this.w2, this._y + this.h2, 6, 6, 10);
      enemyKill(g, this, true);
      g.stats.totalenemies++;
      this.particles = 6;
      this.rspeed = this.xspeed * 2;
      // the "dead" pose: the bare body, darkened, spinning as it falls
      this.gfx.setVisible(false);
      this.body.removeAll(true);
      const wreck = g.add.image(0, 0, "drone_body").setTint(0x555555);
      this.body.add(wreck);
      startFall(g, this, wreck);
    }
  }
}

// ================================================================== helicopters

interface HeliSpec {
  w: number;
  h: number;
  health: number;
  art: string;
  dead: string;
  gun: string;
  /** Pixels in the gun image: the pivot and the muzzle. */
  gunPivot: [number, number];
  gunBarrel: [number, number];
  /** Offsets from the helicopter's centre while it faces right. */
  gunAt: [number, number];
  bombAt: [number, number];
  rotorKey: string;
  rotorAt: [number, number];
  rotorScale: number;
  tailAt: [number, number];
  /** Behaviour differences between the three types. */
  reload: number;
  maxSpeed: number;
  aimDivisor: number;
  aimJitter: boolean;
  ydTop: number;
  wreckSpin: number;
  particles: number;
}

// LAYOUT: every *At offset below is a best guess measured from the art.
const HELIS: Record<1 | 2 | 3, HeliSpec> = {
  1: {
    w: 100, h: 60, health: 300, art: "heli1", dead: "heli1_dead", gun: "heli_gun",
    gunPivot: [6, 9], gunBarrel: [34, 9], gunAt: [22, 17], bombAt: [0, 26],
    rotorKey: "heli1_rotor", rotorAt: [10, -27], rotorScale: 1.7, tailAt: [-42, -14],
    reload: 26, maxSpeed: 7, aimDivisor: 4, aimJitter: true, ydTop: -200, wreckSpin: 2, particles: 10,
  },
  2: {
    w: 130, h: 70, health: 450, art: "heli2", dead: "heli2_dead", gun: "heli_gun",
    gunPivot: [6, 9], gunBarrel: [34, 9], gunAt: [38, 19], bombAt: [-4, 28],
    rotorKey: "heli2_rotor", rotorAt: [22, -23], rotorScale: 0.7, tailAt: [-56, -12],
    reload: 22, maxSpeed: 6, aimDivisor: 3, aimJitter: false, ydTop: -200, wreckSpin: 1.5, particles: 10,
  },
  3: {
    w: 215, h: 90, health: 600, art: "heli3", dead: "heli3_dead", gun: "heli3_gun",
    gunPivot: [6, 7], gunBarrel: [42, 8], gunAt: [68, 30], bombAt: [38, 25],
    rotorKey: "heli2_rotor", rotorAt: [16, -44], rotorScale: 1.1, tailAt: [-92, -8],
    reload: 20, maxSpeed: 5, aimDivisor: 2, aimJitter: false, ydTop: -250, wreckSpin: 1, particles: 10,
  },
};

/**
 * Port of enemyHeli, enemyHeli2 and enemyHeli3, which share most of their code.
 * Type 2 adds bombing runs; type 3 adds rocket runs and a spinning-gun attack.
 */
class Heli extends EnemyBase {
  private spec: HeliSpec;
  private body: Phaser.GameObjects.Container;
  private gunImg: Img;
  private rotor: Img;
  private tail: Img;
  private bodyRotation = 0;

  private vdir: number;
  private ydir = 0;
  private middle: number;
  private xd: number;
  private yd: number;
  private collision = 0;

  private bombs = false;
  private bombtimer = 0;
  private spintimer = 0;
  private spin = false;
  private spinangle = 0;

  constructor(g: GameScene, o: EntityDef, private kind: 1 | 2 | 3) {
    const spec = HELIS[kind];
    super(g, o, spec.w, spec.h, spec.health);
    this.spec = spec;
    this.dir = 1;
    this.vdir = random(100) > 50 ? -1 : 1;
    this.realgunrotation = 180;
    this.middle = 100 + random(150);
    this.xd = -150 + random(300);
    this.yd = -200 + random(50);
    if (kind === 2) this.bombtimer = 300 + random(300);
    if (kind === 3) {
      this.bombtimer = random(900);
      this.spintimer = random(800);
    }

    this.body = g.add.container(this.w2, this.h2);
    this.root.add(this.body);
    const art = g.add.image(0, 0, spec.art);
    this.tail = g.add.image(spec.tailAt[0], spec.tailAt[1], "heli_tailrotor").setAlpha(0.75);
    this.rotor = g.add.image(spec.rotorAt[0], spec.rotorAt[1], spec.rotorKey);
    this.gunImg = g.add.image(spec.gunAt[0], spec.gunAt[1], spec.gun);
    this.gunImg.setOrigin(spec.gunPivot[0] / this.gunImg.width, spec.gunPivot[1] / this.gunImg.height);
    this.body.add([this.tail, art, this.gunImg, this.rotor]);

    this.frame = (ts, mv) => this.update(ts, mv);
  }

  /** LAYOUT: the cabin, not the tail boom (the original shifted its hit clip by 30px when facing right). */
  override getHit(): Rect {
    return {
      x: this._x + (this.vdir === 1 ? 30 : 0),
      y: this._y + 8,
      w: this.w - 30,
      h: this.h - 12,
    };
  }

  /** World position of a point given as an offset from the centre while facing right. */
  private bodyPoint(px: number, py: number): { x: number; y: number } {
    const sx = px * this.vdir;
    const th = (this.bodyRotation * Math.PI) / 180;
    return {
      x: this._x + this.w2 + sx * Math.cos(th) - py * Math.sin(th),
      y: this._y + this.h2 + sx * Math.sin(th) + py * Math.cos(th),
    };
  }

  private barrel(): { x: number; y: number } {
    const s = this.spec;
    const len = s.gunBarrel[0] - s.gunPivot[0];
    const local = this.vdir === 1 ? this.realgunrotation : 180 - this.realgunrotation;
    const th = (local * Math.PI) / 180;
    return this.bodyPoint(s.gunAt[0] + len * Math.cos(th), s.gunAt[1] + len * Math.sin(th));
  }

  private wallAt(xt: number): boolean {
    const g = this.g;
    const x = int(xt / TW);
    const y = int((this._y + 1) / TH);
    const y2 = int((this._y + this.h - 1) / TH);
    for (let i = y; i <= y2; i++) if (g.colAt(x, i)) return true;
    return false;
  }

  private floorAt(yt: number): boolean {
    const g = this.g;
    const y = int(yt / TH);
    const x = int((this._x + 1) / TW);
    const x2 = int((this._x + this.w - 1) / TH);
    for (let i = x; i <= x2; i++) if (g.colAt(i, y)) return true;
    return false;
  }

  private randomSide(): void {
    this.vdir = random(100) > 50 ? 1 : -1;
  }

  private followHeight(): void {
    const p = this.g.player;
    if (this._y > p._y + p.h2 + this.yd) this.ydir = -1;
    else if (this._y < p._y + p.h2 + this.yd - 30) this.ydir = 1;
    else this.ydir = 0;
  }

  /** The decision-making part, run once per original frame. */
  private think(): void {
    const g = this.g;
    const fg = g.fg;
    const p = g.player;
    const kind = this.kind;
    const offRight = this._x > -fg._x + SPW + this.w;
    const offLeft = this._x < -fg._x - this.w;

    if (this.collision-- >= 0) return;

    if (this.bombs) {
      // attack run: keep height and fly straight across the screen
      this.followHeight();
      if ((this.dir === 1 && offRight) || (this.dir === -1 && offLeft)) {
        this.bombs = false;
        this.middle = 0;
      }
    } else if (this.middle-- > 0) {
      // hover near the player, picking a new spot now and then
      if (this.middle % 125 === 0) {
        this.xd = -150 + random(300);
        this.yd = this.spec.ydTop + random(50);
      }
      if (kind === 3) {
        if (!this.spin) {
          if (this.spintimer > 400 + random(400)) {
            this.spin = true;
            this.spinangle = 0;
            this.middle++;
          }
        } else {
          this.middle++;
        }
      }
      if (this._x > p._x + p.w2 + this.xd) this.dir = -1;
      else if (this._x < p._x + p.w2 + this.xd - 30) this.dir = 1;
      else {
        this.dir = 0;
        this.xd = -150 + random(300);
      }
      this.followHeight();
    } else {
      // fly off the screen, then come back in from a side
      if (kind === 1) {
        if (this.ydir === 1) this.ydir = -1 + random(2);
        if (this._y < -fg._y - this.h * 1.5) this.ydir = 0;
      } else {
        if (this._y > p._y + p.h2 + this.yd) this.ydir = -1;
        if (this._y < -fg._y - this.h * 1.5) {
          this.ydir = 1;
          if (this.bombtimer <= (kind === 2 ? 600 : 800)) {
            this.middle = 100 + random(150);
            this.randomSide();
          }
        }
      }
      if (this.dir === 0) this.dir = random(100) > 50 ? -1 : 1;

      if (offRight || offLeft) {
        if (kind !== 3) this.ydir = -1;
        this.dir = offRight ? -1 : 1;
        if (kind === 2 && this.bombtimer > 600 + random(150)) {
          this.bombs = true;
          this.bombtimer = 0;
        }
        this.middle = 100 + random(150);
        this.randomSide();
        if (kind === 3 && this.bombtimer > 600 + random(300)) {
          this.bombs = true;
          this.bombtimer = 0;
          this.vdir = this.dir === 1 ? 1 : -1;
        }
      }
    }
  }

  private update(timeStep: number, move: number): void {
    const g = this.g;
    const s = this.spec;
    const kind = this.kind;
    const p = g.player;
    const fg = g.fg;

    g.sb.loopWhile("sHeli");

    if (move) {
      if (kind !== 1) {
        this.bombtimer++;
        if (kind === 3) this.spintimer++;
        if (this.bombs) {
          if (kind === 2 && this.bombtimer === 20) {
            enemyShoot(g, this, this.bodyPoint(s.bombAt[0], s.bombAt[1]), -1, bombDrop, 1, 10, 0, 19, 90);
            g.sb.start("sAirstrike");
            this.bombtimer = 0;
          } else if (kind === 3 && this.bombtimer === 13) {
            const ro = this.vdir === 1 ? 25 : 155;
            enemyShoot(g, this, this.bodyPoint(s.bombAt[0], s.bombAt[1]), -1, rocketLauncherNoSplash, 10, 10, 5, 6, ro);
            g.sb.start("sRocketlauncher");
            this.bombtimer = 0;
          }
        }
      }
      enemyShoot(g, this, this.barrel(), s.reload, machineGun, 5, 5, 10, 1);

      if (this.health < 150) {
        this.t++;
        if (this.t > 5) {
          this.t = 0;
          g.addSmoke(this._x + this.w2 - this.xspeed, this._y + this.h2, 50);
        }
      }
    }

    if (g.rtick) this.think();

    if (move) {
      if (this.dir === 0) {
        if (this.xspeed > 0) this.xspeed--;
        if (this.xspeed < 0) this.xspeed++;
      }
      this.xspeed += this.dir;
      if (this.xspeed > s.maxSpeed) this.xspeed = s.maxSpeed;
      if (this.xspeed < -s.maxSpeed) this.xspeed = -s.maxSpeed;

      if (this.ydir === 0) {
        if (this.yspeed > 0) this.yspeed--;
        if (this.yspeed < 0) this.yspeed++;
      }
      this.yspeed += this.ydir;
      if (this.yspeed > 2) this.yspeed = 2;
      if (this.yspeed < -2) this.yspeed = -2;
    }

    let xd = this.xspeed * timeStep;
    if (this._x + this.w < -fg._x || this._x > -fg._x + SPW) xd *= 2;
    if (this.bombs) xd *= 1.2;

    // steer away from walls on the side it is heading for
    let xc = false;
    if (this.xd >= 0) {
      const xt = this._x + this.w + this.xd;
      if (xt < g.clr && this.wallAt(xt)) {
        xc = true;
        this.dir = -1;
        this.ydir = -1;
        this.collision = 10;
        this.bombs = false;
      }
    }
    if (!xc && this.xd < 0) {
      const xt = this._x + this.xd;
      if (xt > g.cll && this.wallAt(xt)) {
        this.dir = 1;
        this.ydir = -1;
        this.collision = 10;
        this.bombs = false;
      }
    }
    this._x += xd;

    if (this.ydir === 1 && this.floorAt(this._y + this.h + this.yspeed)) {
      this.yspeed = 0;
      this.ydir = -1;
      this.collision = 10;
      this.bombs = false;
    }
    if (this.ydir === -1 && this.floorAt(this._y - this.yspeed)) {
      this.yspeed = 0;
      this.ydir = 1;
      this.collision = 10;
      this.bombs = false;
    }
    this._y += this.yspeed * timeStep;

    // aiming
    const cx = this._x + this.w2;
    const cy = this._y + this.h2;
    this.bodyRotation = this.xspeed;
    if (kind === 3) {
      const leadX = p.xspeed * 2;
      const leadY = p.yspeed * 2;
      if (this.spin) {
        if (g.rtick) {
          this.gunrotation += 5;
          this.spinangle += 5;
          if (this.reloadTime < 18) this.reloadTime = 18;
          if (this.spinangle > 720) {
            this.spin = false;
            this.spintimer = 0;
          }
        }
      } else if (this.bombs) {
        const ro = this.vdir * 25;
        this.bodyRotation = this.xspeed + ro;
        this.gunrotation = angleToPlayer(g, cx, cy, leadX, leadY) + ro;
      } else {
        this.gunrotation = angleToPlayer(g, cx, cy, leadX, leadY);
      }
    } else {
      this.gunrotation = angleToPlayer(g, cx, cy);
    }
    const rotd = s.aimJitter ? this.gunrotation - 5 + random(10) : this.gunrotation;
    this.realgunrotation = wrap180(
      this.realgunrotation + (turn(rotd, this.realgunrotation) / s.aimDivisor) * timeStep,
    );

    // drawing
    this.body.setAngle(this.bodyRotation);
    this.body.setScale(this.vdir === 1 ? 1 : -1, 1);
    this.gunImg.setAngle(this.vdir === 1 ? this.realgunrotation : 180 - this.realgunrotation);
    this.rotor.setScale(s.rotorScale * (0.25 + 0.75 * Math.abs(Math.sin(g.time.now / 28))), 1);
    this.tail.angle += 40 * timeStep;

    barUpdate(g, this, move);
    if (this.health <= 0) {
      g.addExplosion(cx, cy, 0, 5);
      g.addParticle(5, "metalShard", cx, cy, 6, 6, 10);
      enemyKill(g, this, true);
      g.sb.start("sBigExplosion");
      g.stats.totalhelis++;
      this.particles = s.particles;
      this.rspeed = this.xspeed * s.wreckSpin;
      // the "dead" pose: the burnt-out hull, facing the same way
      this.body.removeAll(true);
      this.body.setAngle(0);
      const wreck = g.add.image(0, 0, s.dead);
      this.body.add(wreck);
      startFall(g, this, wreck);
    }
  }
}

// ================================================================== factory

/** Port of addEnemy(): create the enemy named by the entity's type flags. */
export function addEnemy(g: GameScene, o: EntityDef): EnemyBase | null {
  let e: EnemyBase | null = null;
  if (o.p & ENEMY_WALKER) e = new Walker(g, o);
  else if (o.p & ENEMY_DRONE) e = new Drone(g, o);
  else if (o.p & ENEMY_SNIPER) e = new Sniper(g, o);
  else if (o.p & ENEMY_HELI) e = new Heli(g, o, 1);
  else if (o.p & ENEMY_HELI2) e = new Heli(g, o, 2);
  else if (o.p & ENEMY_HELI3) e = new Heli(g, o, 3);
  else if (o.p & ENEMY_CRITTER) e = new Critter(g, o);
  if (!e) return null;
  g.enemyArr.push(e);
  e.frame(0, 0);
  return e;
}
