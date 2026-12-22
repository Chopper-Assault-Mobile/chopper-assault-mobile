import Phaser from "phaser";
import { ANGLEUP, BREAKABLE, DEPTH, ORIG_SPW, PI180, STH, STW, TH, TW, int, random } from "../consts";
import type { GunDef } from "../data/guns";
import { Clip, type FrameFn, type Rect, rectsOverlap } from "../engine/Clip";
import type { GameScene } from "../scenes/GameScene";
import { EnemyBase, enemyKill } from "./enemies";

// Port of the weapon and bullet functions from the original (all 32 weapons).
// Each gun function has the original signature:
//   (x, y, rot, speed, damage, aim, targets, firedByPlayer)
// and each *Frame function is the per-frame behaviour of that gun's projectile.

/** Anything a bullet can hurt: an enemy or the player. */
export interface Shootable {
  health: number;
  /** The hit area (the original's `hit` clip). */
  getHit(): Rect;
}

/** A target with a position, for weapons that home in on or stick to it. */
interface Body extends Shootable {
  _x: number;
  _y: number;
  w2: number;
  h2: number;
}

export type GunArgs = [
  g: GameScene, x: number, y: number, rot: number, speed: number, damage: number, aim: number,
  tarr: Shootable[], player: boolean,
];

export type GunFunc = (...a: GunArgs) => void;

class Bullet extends Clip {
  targets: Shootable[] = [];
  /** Has this shot been counted in the accuracy statistics yet? */
  counted = false;
  /** Fired by the player at enemies (counted for the accuracy medals), and whether it has hit. */
  mine = false;
  scored = false;
  // Laser and Anytime: where the last path test ended and the game time gone by since
  pathSet = false;
  pathX = 0;
  pathY = 0;
  pathTime = 0;
  // SparkPlug: straight-line position and the wobble around it
  bx = 0;
  by = 0;
  phasespeed = 0;
  grav = 0;
  xspeed2 = 0;
  yspeed2 = 0;
  // Arrow / goo: the tile it is stuck in
  tx = 0;
  ty = 0;
  // Seeker rocket: what it is chasing
  seek: Body | null = null;
  // Drunken rocket
  rt = 0;
  re = 0;
  rd = 0;
  rs = 0;
  // Bladerang
  tspeed = 0;
  addy = 0;
  // Taser: what it is attached to, and where
  stuck: Body | null = null;
  xd = 0;
  yd = 0;
  // AirStrike: which side the bombs sweep in from
  side = 0;
  /** Extra display objects that belong to this bullet (the Taser's wire). */
  extra: Phaser.GameObjects.GameObject[] = [];

  override destroy(): void {
    for (const o of this.extra) o.destroy();
    this.extra = [];
    super.destroy();
  }
}

/** Textures for the frames of the original `bullet` (player) and `enemyBullet` clips. */
const BULLET_FRAMES: Record<number, string> = {
  1: "bullet",
  2: "plain_grenade", // hand grenade
  3: "rocket",
  4: "flame",
  5: "rocket_guided",
  6: "rocket_drunken",
  7: "grenade", // launcher grenade
  8: "rpg_shell",
  9: "abomb_bullet",
  11: "rocket_seeker",
  12: "spark",
  14: "arrow",
  15: "laser",
  16: "flak_shot",
  17: "anytime_bullet",
  18: "taser_bullet",
  19: "goo",
  20: "blade",
  21: "soundwave",
  23: "rocket", // AirStrike bombs (LAYOUT: guess)
};
const ENEMY_BULLET_FRAMES: Record<number, string> = {
  1: "enemy_bullet",
  2: "bomb",
  3: "rocket",
};

type BulletFrame = (this: Bullet, g: GameScene, timeStep: number, move: number) => void;

function addBullet(
  g: GameScene, x: number, y: number, rot: number, realrot: number, speed: number,
  setup: ((b: Bullet) => void) | null, func: BulletFrame,
  frame: number, damage: number, tarr: Shootable[], player: boolean,
): Bullet {
  const key = (player ? BULLET_FRAMES[frame] : ENEMY_BULLET_FRAMES[frame]) ?? "bullet";
  const b = new Bullet(g.add.image(x, y, key).setDepth(DEPTH.GAME));
  b.sped = speed;
  b.xspeed = speed * Math.cos(rot * PI180);
  b.yspeed = speed * Math.sin(rot * PI180);
  b._rotation = realrot;
  setFrame(g, b, func);
  b.damage = damage;
  setup?.(b);
  b.w2 = 0;
  b.h = 4;
  b.ob = Number.NEGATIVE_INFINITY;
  b.targets = tarr;
  b.arr = g.bulletArr;
  g.bulletArr.push(b);
  if (player && tarr === (g.enemyArr as Shootable[])) {
    b.mine = true;
    g.levelRun.bullets++;
  }
  return b;
}

/** The accuracy medals count a bullet that hits once, however many enemies it hits. */
function scoreBullet(g: GameScene, b: Bullet): void {
  if (b.mine && !b.scored) {
    b.scored = true;
    g.levelRun.bulletHits++;
  }
}

function setFrame(g: GameScene, b: Bullet, func: BulletFrame): void {
  b.frame = (timeStep, move) => func.call(b, g, timeStep, move);
}

function offScreen(g: GameScene, x: number, y: number, margin = 2): boolean {
  return (
    x < g.fg.x - margin || x > g.fg.x + STW + margin || y < g.fg.y - margin || y > g.fg.y + STH + margin
  );
}

function isSlope(hit: number): boolean {
  return hit !== 0 && hit >= ANGLEUP && hit < BREAKABLE;
}

/** Tile under (x, y), with slopes resolved by checkDown() as the original did. */
function tileHit(g: GameScene, b: Bullet, x: number, y: number, timeStep: number): number {
  const hit = g.colAt(x, y);
  return isSlope(hit) ? g.checkDown(b, x, y, timeStep, false) : hit;
}

function firedAtEnemies(g: GameScene, b: Bullet): boolean {
  return b.targets === (g.enemyArr as Shootable[]);
}

/** Damage everything in `b.targets` that the bullet overlaps. Returns true if anything was hit. */
function hitTargets(g: GameScene, b: Bullet, damage: number, countShots: boolean): boolean {
  let hit = false;
  const mine = b.bounds();
  for (let i = b.targets.length - 1; i >= 0; i--) {
    const e = b.targets[i];
    if (rectsOverlap(mine, e.getHit())) {
      e.health -= damage;
      if (countShots) g.stats.shotshit++;
      scoreBullet(g, b);
      hit = true;
    }
  }
  return hit;
}

/** Targets crossed by the bullet's path from where it is to (tx, ty). */
function crossed(b: Bullet, tx: number, ty: number, fx = b._x, fy = b._y): Shootable[] {
  const out: Shootable[] = [];
  for (let i = b.targets.length - 1; i >= 0; i--) {
    const r = b.targets[i].getHit();
    if (lineRectangleHitTest(r.x, r.y, r.w, r.h, fx, fy, tx, ty)) out.push(b.targets[i]);
  }
  return out;
}

/**
 * For shots that hurt whatever their path crosses, a little on every frame (lasers, Anytime).
 * The original tested the stretch covered by each of its 32 frames a second, with that
 * frame's share of the damage. Testing each drawn frame instead (two or more per original
 * frame) gives fewer hits than it should: an enemy the shot reached and left inside one
 * original frame counted for a whole frame there. So the path is tested once per original
 * frame (`g.rtick`), over everything covered since the last test, as the original did.
 * `last` forces a test (the shot is about to be removed). Returns the enemies crossed and
 * the game time to scale the damage by; an empty list between tests.
 */
function pathHits(g: GameScene, b: Bullet, tx: number, ty: number, timeStep: number, last: boolean): { hit: Shootable[]; time: number } {
  if (!b.pathSet) {
    b.pathSet = true;
    b.pathX = b._x;
    b.pathY = b._y;
  }
  b.pathTime += timeStep;
  if (!g.rtick && !last) return { hit: [], time: 0 };
  const out = { hit: crossed(b, tx, ty, b.pathX, b.pathY), time: b.pathTime };
  b.pathX = tx;
  b.pathY = ty;
  b.pathTime = 0;
  return out;
}

function countOnce(g: GameScene, b: Bullet): void {
  if (!b.counted) {
    g.stats.shotshit++;
    b.counted = true;
  }
  scoreBullet(g, b);
}

/** Break the tiles in a plus shape around (x, y), as explosive shots do. */
function breakAround(g: GameScene, x: number, y: number): void {
  for (let i = y - 1; i < y + 2; i++) {
    for (let j = x - 1; j < x + 2; j++) {
      if (i === y || j === x) g.breakTile(j, i);
    }
  }
}

function explode(g: GameScene, b: Bullet, splash: number): void {
  breakAround(g, int(b._x / TW), int(b._y / TH));
  g.addExplosion(b._x, b._y, splash, 12);
  g.removeArray(b, g.bulletArr);
}

/** Angle in degrees from (x, y) to (tx, ty) using the original's formula. */
function angleTo(x: number, y: number, tx: number, ty: number): number {
  return 360 - (Math.atan2(x - tx, y - ty) * 180) / Math.PI - 90;
}

/** Turn `b` toward `rotd` by 1/divisor of the difference per frame. */
function steer(b: Bullet, rotd: number, divisor: number, timeStep: number): void {
  const d = (rotd + 360) % 360;
  const n = (b._rotation + 360) % 360;
  let dif = d - n;
  dif = dif > 179 ? -360 + dif : dif;
  dif = dif < -179 ? 360 + dif : dif;
  b._rotation += (dif / divisor) * timeStep;
  b.xspeed = b.sped * Math.cos(b._rotation * PI180);
  b.yspeed = b.sped * Math.sin(b._rotation * PI180);
}

// ================================================================== bullets

function bulletFrame(this: Bullet, g: GameScene, timeStep: number, _move: number): void {
  this._x += this.xspeed * timeStep;
  this._y += this.yspeed * timeStep;
  const y = int(this._y / TH);
  const x = int(this._x / TW);
  let hit = tileHit(g, this, x, y, timeStep);
  if (hitTargets(g, this, this.damage, firedAtEnemies(g, this))) hit = 1;
  if (hit || offScreen(g, x, y)) {
    g.breakTile(x, y);
    g.removeArray(this, g.bulletArr);
  }
}

export function machineGun(...[g, x, y, rot, speed, damage, aim, tarr, player]: GunArgs): void {
  addBullet(g, x, y, rot - aim + random(aim * 2), 0, speed, null, bulletFrame, 1, damage, tarr, player);
  if (player) {
    g.brass++;
    if (g.brass > 3) {
      g.brass = 0;
      g.ejectBrass(2, -0.5 + Math.random() * 1, -6);
    }
    g.sb.start("sBulletSmall" + random(4));
  }
}

function mac10(...[g, x, y, rot, speed, damage, aim, tarr, player]: GunArgs): void {
  const r = random(aim * 2);
  addBullet(g, x, y, rot - aim + r, 0, speed, null, bulletFrame, 1, damage, tarr, player);
  addBullet(g, x, y, rot - aim + r, 0, speed, null, bulletFrame, 1, damage, tarr, player).frame(1, 1);
  if (player) {
    g.brass++;
    if (g.brass > 5) {
      g.brass = 0;
      g.ejectBrass(2, -0.5 + Math.random() * 1, -6);
      g.ejectBrass(2, -0.5 + Math.random() * 1, -3);
    }
    g.sb.start("sBulletSmall" + random(4));
  }
}

function shotGun(...[g, x, y, rot, speed, damage, , tarr, player]: GunArgs): void {
  for (const d of [-6, -2, 2, 6]) {
    addBullet(g, x, y, rot + d, 0, speed, null, bulletFrame, 1, damage, tarr, player);
  }
  if (player) g.ejectBrass(1, -0.5 + Math.random() * 1, -6);
  g.sb.start("sShotgun");
}

function doubleShotGun(...[g, x, y, rot, speed, damage, , tarr, player]: GunArgs): void {
  for (const d of [-15, -10, -5, 0, 5, 10, 15]) {
    addBullet(g, x, y, rot + d, 0, speed, null, bulletFrame, 1, damage, tarr, player);
  }
  if (player) {
    g.ejectBrass(1, -0.5 + Math.random() * 1, -6);
    g.ejectBrass(1, -0.5 + Math.random() * 1, -6);
  }
  g.sb.start("sShotgun");
}

/** Port of sniperFrame(): so fast that it tests the whole path each frame. */
function sniperFrame(this: Bullet, g: GameScene, timeStep: number, _move: number): void {
  const tx = this._x + this.xspeed * timeStep;
  const ty = this._y + this.yspeed * timeStep;
  const y = int(ty / TH);
  const x = int(tx / TW);
  let hit = tileHit(g, this, x, y, timeStep);
  const first = crossed(this, tx, ty)[0];
  if (first) {
    first.health -= this.damage;
    scoreBullet(g, this);
    hit = -1;
  }
  if (hit || offScreen(g, x, y)) {
    g.breakTile(x, y);
    g.removeArray(this, g.bulletArr);
    return;
  }
  this._x = tx;
  this._y = ty;
}

function sniperGun(...[g, x, y, rot, speed, damage, aim, tarr, player]: GunArgs): void {
  addBullet(g, x, y, rot - aim + random(aim * 2), 0, speed, null, sniperFrame, 1, damage, tarr, player);
  if (player) {
    g.ejectBrass(2, -0.5 + Math.random() * 1, -6);
    g.sb.start("sBullet");
  }
}

/** Port of flakFrame(): shrapnel that arcs and spins. */
function flakFrame(this: Bullet, g: GameScene, timeStep: number, _move: number): void {
  this._x += this.xspeed * timeStep;
  this._y += this.yspeed * timeStep;
  if (this.yspeed < TW / 2) this.yspeed += 0.5 * timeStep;
  this._rotation += this.rspeed * timeStep;
  const y = int(this._y / TH);
  const x = int(this._x / TW);
  let hit = tileHit(g, this, x, y, timeStep);
  if (hitTargets(g, this, this.damage, true)) hit = -1;
  if (hit || offScreen(g, x, y)) {
    g.breakTile(x, y);
    g.removeArray(this, g.bulletArr);
  }
}

function flakCannon(...[g, x, y, rot, speed, damage, aim, tarr, player]: GunArgs): void {
  for (let i = 0; i < 20; i++) {
    const r = -aim + random(aim * 2);
    const b = addBullet(g, x, y, rot + r, rot + r, speed + random(speed), null, flakFrame, 16, damage, tarr, player);
    b.rspeed = 10 + random(20);
  }
  if (player) {
    g.ejectBrass(3, -0.5 + Math.random() * 1, -6);
    g.addCamShake(5, true);
    g.sb.start("sBullet");
  }
}

// ================================================================== grenades

function grenadeFrame(this: Bullet, g: GameScene, timeStep: number, move: number): void {
  if (move) {
    if (this.yspeed < TW / 2) this.yspeed++;
  }
  let x = int((this._x + this.xspeed * timeStep) / TW);
  let y = int(this._y / TH);

  let hit = g.colAt(x, y);
  if (isSlope(hit)) hit = 0;
  if (hit) {
    this.hits++;
    if (hit & BREAKABLE) {
      this.hits = Number.POSITIVE_INFINITY;
      this._x += this.xspeed * timeStep;
    }
    this.xspeed *= -1;
  } else {
    this._x += this.xspeed * timeStep;
  }

  x = int(this._x / TW);
  y = int((this._y + this.yspeed * timeStep) / TH);

  hit = g.colAt(x, y);
  if (isSlope(hit)) {
    hit = g.checkDown(this, x, y, timeStep, false);
    if (hit) this._y += this.yspeed * timeStep * -1;
  }
  if (hit) {
    this.hits++;
    if (hit & BREAKABLE) {
      this.hits = Number.POSITIVE_INFINITY;
      this._y += this.yspeed * timeStep;
    }
    this.yspeed *= -0.5;
  } else {
    this._y += this.yspeed * timeStep;
  }
  this._rotation += Math.abs(this.xspeed + this.yspeed) * timeStep;

  if (hitTargets(g, this, this.damage, true)) this.hits = Number.POSITIVE_INFINITY;

  if (this.hits >= 4 || offScreen(g, x, y)) explode(g, this, 5);
}

function grenadeSetup(b: Bullet): void {
  b.hits = 0;
}

function grenade(...[g, x, y, rot, speed, damage, aim, tarr, player]: GunArgs): void {
  addBullet(g, x, y, rot - aim + random(aim * 2), random(360), speed, grenadeSetup, grenadeFrame, 2, damage, tarr, player);
  g.sb.start("sKnife");
}

function grenadeLauncher(...[g, x, y, rot, speed, damage, aim, tarr, player]: GunArgs): void {
  addBullet(g, x, y, rot - aim + random(aim * 2), random(360), speed, grenadeSetup, grenadeFrame, 7, damage, tarr, player);
  g.sb.start("sGrenade");
}

/** Port of RPGFrame(): starts slow, then doubles its speed six ticks in a row. */
function RPGFrame(this: Bullet, g: GameScene, timeStep: number, move: number): void {
  if (move) {
    this.t++;
    if (this.t > 5 && this.t < 12) {
      this.xspeed *= 2;
      this.yspeed *= 2;
    }
    if (this.t > 7 && this.t % 2 === 0) g.addSmoke(this._x, this._y, 25);
  }
  const tx = this._x + this.xspeed * timeStep;
  const ty = this._y + this.yspeed * timeStep;
  this._rotation += Math.abs(this.xspeed + this.yspeed) * timeStep;
  const y = int(this._y / TH);
  const x = int(this._x / TW);
  let hit = tileHit(g, this, x, y, timeStep);
  const first = crossed(this, tx, ty)[0];
  if (first) {
    first.health -= this.damage;
    scoreBullet(g, this);
    hit = -1;
  }
  if (hit || offScreen(g, x, y)) {
    g.breakTile(x, y);
    breakAround(g, x, y);
    g.addExplosion(this._x, this._y, 5, 12);
    g.removeArray(this, g.bulletArr);
    return;
  }
  this._x = tx;
  this._y = ty;
}

function RPG(...[g, x, y, rot, speed, damage, aim, tarr, player]: GunArgs): void {
  addBullet(g, x, y, rot - aim + random(aim * 2), random(360), speed, rocketSetup, RPGFrame, 8, damage, tarr, player);
  g.sb.start("sGrenade");
}

// ================================================================== rockets and bombs

function rocketSetup(b: Bullet): void {
  b.t = 0;
}

/**
 * Shared body of rocketFrame, rocketFrameNoSplash and bombFrame: fly, leave smoke,
 * explode on contact. `splash` is the explosion's own damage.
 */
function rocketStep(
  b: Bullet, g: GameScene, timeStep: number, move: number, gravity: number, margin: number, splash: number,
): void {
  if (move) {
    b.t++;
    if (b.t > 3) {
      b.t = 0;
      g.addSmoke(b._x, b._y, 25);
    }
    b.yspeed += gravity;
  }
  b._x += b.xspeed * timeStep;
  b._y += b.yspeed * timeStep;
  const y = int(b._y / TH);
  const x = int(b._x / TW);
  let hit = tileHit(g, b, x, y, timeStep);
  if (hitTargets(g, b, b.damage, firedAtEnemies(g, b))) hit = 1;
  if (hit || offScreen(g, x, y, margin)) explode(g, b, splash);
}

function rocketFrame(this: Bullet, g: GameScene, timeStep: number, move: number): void {
  rocketStep(this, g, timeStep, move, 0, 2, 5);
}

function rocketFrameNoSplash(this: Bullet, g: GameScene, timeStep: number, move: number): void {
  rocketStep(this, g, timeStep, move, 0, 5, 0);
}

function bombFrame(this: Bullet, g: GameScene, timeStep: number, move: number): void {
  rocketStep(this, g, timeStep, move, 0.5, 2, 0);
}

function launchEffects(g: GameScene, player: boolean): void {
  if (player) {
    g.ejectBrass(3, 0, 1);
    g.addCamShake(5, true);
    g.sb.start("sRocketlauncher");
  }
}

function rocketLauncher(...[g, x, y, rot, speed, damage, , tarr, player]: GunArgs): void {
  addBullet(g, x, y, rot, rot, speed, rocketSetup, rocketFrame, 3, damage, tarr, player);
  launchEffects(g, player);
}

/** The third helicopter's rockets. */
export function rocketLauncherNoSplash(...[g, x, y, rot, speed, damage, , tarr, player]: GunArgs): void {
  addBullet(g, x, y, rot, rot, speed, rocketSetup, rocketFrameNoSplash, 3, damage, tarr, player);
  launchEffects(g, player);
}

/** The second helicopter's bombs. */
export function bombDrop(...[g, x, y, rot, speed, damage, , tarr, player]: GunArgs): void {
  addBullet(g, x, y, rot, rot, speed, rocketSetup, bombFrame, 2, damage, tarr, player);
}

function shotGunRockets(...[g, x, y, rot, speed, damage, , tarr, player]: GunArgs): void {
  for (const d of [-10, 0, 10]) {
    addBullet(g, x, y, rot + d, rot + d, speed, rocketSetup, rocketFrame, 3, damage, tarr, player).scale(75);
  }
  g.sb.start("sShotgun");
}

/** Smoke for the steered rockets, and their shared ending. Returns true if the rocket is gone. */
function steeredEnd(b: Bullet, g: GameScene, timeStep: number): boolean {
  const y = int(b._y / TH);
  const x = int(b._x / TW);
  let hit = tileHit(g, b, x, y, timeStep);
  if (hitTargets(g, b, b.damage, true)) hit = 1;
  if (b.t > 320 || hit || offScreen(g, x, y)) {
    explode(g, b, 5);
    return true;
  }
  return false;
}

/** Port of guidedFrame(): the rocket turns toward wherever the player is aiming. */
function guidedFrame(this: Bullet, g: GameScene, timeStep: number, move: number): void {
  if (move) {
    this.t++;
    if (this.t % 3 === 0) g.addSmoke(this._x, this._y, 25);
  }
  const aim = g.player.aimPoint();
  steer(this, angleTo(this._x, this._y, aim.x, aim.y), 10, timeStep);
  this._x += this.xspeed * timeStep;
  this._y += this.yspeed * timeStep;
  steeredEnd(this, g, timeStep);
}

function guidedLauncher(...[g, x, y, rot, speed, damage, , tarr, player]: GunArgs): void {
  addBullet(g, x, y, rot, rot, speed, rocketSetup, guidedFrame, 5, damage, tarr, player);
  launchEffects(g, player);
}

/** Port of seekerFrame(): the rocket turns toward the nearest enemy. */
function seekerFrame(this: Bullet, g: GameScene, timeStep: number, move: number): void {
  if (move) {
    this.t++;
    if (this.t % 3 === 0) g.addSmoke(this._x, this._y, 25);
  }
  if (this.seek) {
    const s = this.seek;
    steer(this, angleTo(this._x, this._y, s._x + s.w2, s._y + s.h2), 15, timeStep);
  }
  this._x += this.xspeed * timeStep;
  this._y += this.yspeed * timeStep;

  // pick the closest target for the next frame
  let closest = Number.POSITIVE_INFINITY;
  this.seek = null;
  for (const e of this.targets as Body[]) {
    const d = Math.abs(this._x - e._x) + Math.abs(this._y - e._y);
    if (d < closest) {
      closest = d;
      this.seek = e;
    }
  }
  steeredEnd(this, g, timeStep);
}

function seekerLauncher(...[g, x, y, rot, speed, damage, , tarr, player]: GunArgs): void {
  addBullet(g, x, y, rot, rot, speed, rocketSetup, seekerFrame, 11, damage, tarr, player);
  launchEffects(g, player);
}

function drunkenSetup(b: Bullet): void {
  b.t = 0;
  b.rt = 0;
  b.re = random(35);
  b.rd = random(2);
  b.rs = 1 + random(2);
}

/** Port of drunkenFrame(): a rocket that keeps veering one way, then the other. */
function drunkenFrame(this: Bullet, g: GameScene, timeStep: number, move: number): void {
  if (move) {
    this.rt++;
    if (this.rt > this.re) {
      this.rd = this.rd ? 0 : 1;
      this.re = random(35);
      this.rs = 1 + random(2);
      this.rt = 0;
    }
  }
  this._rotation += (this.rd === 0 ? this.rs : -this.rs) * timeStep;
  this.xspeed = this.sped * Math.cos(this._rotation * PI180);
  this.yspeed = this.sped * Math.sin(this._rotation * PI180);
  rocketStep(this, g, timeStep, move, 0, 2, 5);
}

function drunkenLauncher(...[g, x, y, rot, speed, damage, , tarr, player]: GunArgs): void {
  for (let i = 0; i < 3; i++) {
    addBullet(g, x, y, rot, rot, speed, drunkenSetup, drunkenFrame, 6, damage, tarr, player);
  }
  launchEffects(g, player);
}

/** Port of aBombFrame(): a slow bomb that ends in a nuclear blast. */
function aBombFrame(this: Bullet, g: GameScene, timeStep: number, move: number): void {
  if (move) {
    this.t++;
    if (this.t > 3) {
      this.t = 0;
      g.addSmoke(this._x, this._y, 35);
    }
  }
  this._x += this.xspeed * timeStep;
  this._y += this.yspeed * timeStep;
  let y = int(this._y / TH);
  let x = int(this._x / TW);
  let hit = tileHit(g, this, x, y, timeStep);
  if (hitTargets(g, this, this.damage, true)) hit = 1;
  if (hit || offScreen(g, x, y)) {
    x = int(this._x / TW);
    y = int(this._y / TH);
    for (let i = y - 1; i < y + 2; i++) {
      for (let j = x - 1; j < x + 2; j++) g.breakTile(j, i);
    }
    const cloud = g.addNuke(this._x, this._y, 50);
    g.sb.start("sBigExplosion");
    g.addFlare(Number.POSITIVE_INFINITY, cloud);
    g.addCamShake(50, false);
    g.removeArray(this, g.bulletArr);
  }
}

function aBombLauncher(...[g, x, y, rot, speed, damage, , tarr, player]: GunArgs): void {
  const t = addBullet(g, x, y, rot, rot, speed, rocketSetup, aBombFrame, 9, damage, tarr, player);
  if (player) {
    g.ejectBrass(3, 0, 1);
    g.addCamShake(5, true);
    g.addFlare(30, t);
    g.sb.start("sABomb");
    g.sb.start("sRocketlauncher");
  }
}

/** Port of airStrikeFrame(): after a pause, a line of bombs sweeps across the screen. */
function airStrikeFrame(this: Bullet, g: GameScene, _timeStep: number, move: number): void {
  if (!move) return;
  this.t++;
  if (this.t > 40) {
    if (this.t % 4 === 0) {
      const r = 90;
      const y = g.fg.y;
      if (this.t % 8 === 0) g.sb.start("sAirstrike");
      const sweep = (this.t - 39) * 10;
      const bx =
        this.side === 1
          ? this._x - ORIG_SPW / 2 + sweep - g.player.xcamdif
          : this._x + ORIG_SPW / 2 - sweep - g.player.xcamdif;
      if (!g.colAt(int(bx / TH), y)) {
        addBullet(g, bx, g.fg.y * TH, r, r, 5, rocketSetup, bombFrame, 23, 50, g.enemyArr, true);
      }
    }
  }
  if (this.t > 87) g.removeArray(this, g.bulletArr);
}

function airStrike(...[g, dx, dy, rot, speed, damage, , tarr, player]: GunArgs): void {
  // The "bullet" here is only a timer for the bombing run; it has nothing to show.
  const t = addBullet(g, dx, dy, rot, rot, speed, rocketSetup, airStrikeFrame, 13, damage, tarr, player);
  // It can never hit anything itself, so it is not a shot for the accuracy medals (the bombs are).
  if (t.mine) {
    t.mine = false;
    g.levelRun.bullets--;
  }
  t._visible = false;
  t.blackhole = true;
  t.side = random(2);
  g.addFlare(10, t);
  g.sb.start("sAirstrikeCall");
}

// ================================================================== arrows and goo

/** Port of arrowFrameStuck(): an arrow lodged in a wall, fading after a while. */
function arrowFrameStuck(this: Bullet, g: GameScene, timeStep: number, move: number): void {
  if (move) this.t++;
  if (this.t > 90) this._alpha -= 10 * timeStep;
  if (offScreen(g, this.tx, this.ty) || this.t > 100) g.removeArray(this, g.bulletArr);
}

function stick(b: Bullet, g: GameScene, x: number, y: number, func: BulletFrame): void {
  b.t = 0;
  b.tx = x;
  b.ty = y;
  setFrame(g, b, func);
}

/** Port of arrowFrame(): arcs under gravity and points along its path. */
function arrowFrame(this: Bullet, g: GameScene, timeStep: number, _move: number): void {
  this._x += this.xspeed * timeStep;
  this._y += this.yspeed * timeStep;
  if (this.yspeed < TW / 2) this.yspeed += 0.5 * timeStep;
  this._rotation = (Math.atan2(-this.yspeed, -this.xspeed) * 180) / Math.PI + 180;

  const y = int(this._y / TH);
  const x = int(this._x / TW);
  let hit = g.colAt(x, y);
  if (isSlope(hit)) {
    hit = g.checkDown(this, x, y, timeStep, false);
    if (hit) {
      this._y = hit;
      stick(this, g, x, y, arrowFrameStuck);
    }
  }
  if (hitTargets(g, this, this.damage, true)) hit = -1;
  if (hit || offScreen(g, x, y)) {
    if (!g.breakTile(x, y) && hit !== -1) stick(this, g, x, y, arrowFrameStuck);
    else g.removeArray(this, g.bulletArr);
  }
}

function bowArrow(...[g, x, y, rot, speed, damage, aim, tarr, player]: GunArgs): void {
  const r = -aim + random(aim * 2);
  addBullet(g, x, y, rot + r, rot + r, speed, rocketSetup, arrowFrame, 14, damage, tarr, player);
  g.sb.start("sKnife");
}

/** Port of gooFrameStuck(): goo on the ground hurts the first enemy that touches it. */
function gooFrameStuck(this: Bullet, g: GameScene, _timeStep: number, move: number): void {
  if (move) this.t++;
  const hit = hitTargets(g, this, this.damage, true);
  if (hit || offScreen(g, this.tx, this.ty) || this.t > 250) {
    g.addExplosion(this._x, this._y, 0, 0, "goo");
    g.removeArray(this, g.bulletArr);
  }
}

/** Port of gooFrame(). */
function gooFrame(this: Bullet, g: GameScene, timeStep: number, _move: number): void {
  this._x += this.xspeed * timeStep;
  this._y += this.yspeed * timeStep;
  if (this.yspeed < TW / 2) this.yspeed += 0.5 * timeStep;
  this._rotation = (Math.atan2(-this.yspeed, -this.xspeed) * 180) / Math.PI + 180;

  const y = int(this._y / TH);
  const x = int(this._x / TW);
  let hit = g.colAt(x, y);
  if (isSlope(hit)) {
    hit = g.checkDown(this, x, y, timeStep, false);
    if (hit) {
      this._y = hit;
      stick(this, g, x, y, gooFrameStuck);
      g.sb.start("sGooHit");
    }
  }
  if (hitTargets(g, this, this.damage, true)) hit = -1;
  if (hit || offScreen(g, x, y)) {
    if (!g.breakTile(x, y) && hit !== -1) {
      this._x -= (this.xspeed * timeStep) / 2;
      stick(this, g, x, y, gooFrameStuck);
      g.sb.start("sGooHit");
    } else {
      g.addExplosion(this._x, this._y, 0, 0, "goo");
      g.removeArray(this, g.bulletArr);
    }
  }
}

function gooGun(...[g, x, y, rot, speed, damage, aim, tarr, player]: GunArgs): void {
  addBullet(g, x, y, rot - aim + random(aim * 2), rot, speed, rocketSetup, gooFrame, 19, damage, tarr, player);
  g.sb.start("sGooGun");
}

// ================================================================== energy weapons

/** Port of laserFrame(): passes through enemies, hurting each one it crosses. */
function laserFrame(this: Bullet, g: GameScene, timeStep: number, _move: number): void {
  const tx = this._x + this.xspeed * timeStep;
  const ty = this._y + this.yspeed * timeStep;
  const y = int(ty / TH);
  const x = int(tx / TW);
  const hit = tileHit(g, this, x, y, timeStep);
  const gone = Boolean(hit) || offScreen(g, x, y);
  const path = pathHits(g, this, tx, ty, timeStep, gone);
  for (const e of path.hit) {
    e.health -= this.damage * path.time;
    countOnce(g, this);
  }
  if (gone) {
    g.breakTile(x, y);
    g.removeArray(this, g.bulletArr);
    return;
  }
  this._x = tx;
  this._y = ty;
}

function laserGun(...[g, x, y, rot, speed, damage, aim, tarr, player]: GunArgs): void {
  const r = -aim + random(aim * 2);
  addBullet(g, x, y, rot + r, rot + r, speed, rocketSetup, laserFrame, 15, damage, tarr, player);
  g.sb.start("sLaser");
}

function laserShotGun(...[g, x, y, rot, speed, damage, , tarr, player]: GunArgs): void {
  for (const d of [-10, 0, 10]) {
    addBullet(g, x, y, rot + d, rot + d, speed, rocketSetup, laserFrame, 15, damage, tarr, player);
  }
  g.sb.start("sLaser");
  g.sb.start("sShotgun");
}

function sparkSetup(b: Bullet, pspeed: number, gravity: number): void {
  b.bx = b._x;
  b.by = b._y;
  b.phasespeed = pspeed;
  b.grav = pspeed + gravity;
  b.xspeed2 = Math.cos((b._rotation + 90) * PI180);
  b.yspeed2 = Math.sin((b._rotation + 90) * PI180);
}

/** Port of sparkFrame(): two sparks weaving around a straight line. */
function sparkFrame(this: Bullet, g: GameScene, timeStep: number, move: number): void {
  if (move) {
    if (this.phasespeed > 0) this.grav--;
    else this.grav++;
  }
  this.phasespeed += this.grav * timeStep;
  this.bx += this.xspeed * timeStep;
  this.by += this.yspeed * timeStep;
  this._x = this.bx + this.xspeed2 * this.phasespeed;
  this._y = this.by + this.yspeed2 * this.phasespeed;

  const y = int(this._y / TH);
  const x = int(this._x / TW);
  let hit = tileHit(g, this, x, y, timeStep);
  if (hitTargets(g, this, this.damage, true)) hit = 1;
  if (hit || offScreen(g, x, y)) {
    g.breakTile(x, y);
    g.removeArray(this, g.bulletArr);
  }
}

function sparkPlug(...[g, x, y, rot, speed, damage, , tarr, player]: GunArgs): void {
  sparkSetup(addBullet(g, x, y, rot, rot, speed, null, sparkFrame, 12, damage, tarr, player), -4, -1);
  sparkSetup(addBullet(g, x, y, rot, rot, speed, null, sparkFrame, 12, damage, tarr, player), 4, 1);
  g.sb.start("sSparkplug");
}

/** Port of railGun(): an instant beam through everything, even walls. */
function railGun(...[g, dx, dy, rot, speed, damage, , arr]: GunArgs): void {
  const t = g.addClip("rail_trail", dx, dy, DEPTH.GAME, g.particleArr);
  t.img.setOrigin(0, 0.5);
  t._rotation = rot;
  t.frame = (ts) => {
    t._alpha -= 10 * ts;
    if (t._alpha < 0) g.removeArray(t, g.particleArr);
  };

  const dx2 = dx + speed * Math.cos(rot * PI180);
  const dy2 = dy + speed * Math.sin(rot * PI180);
  for (let i = arr.length - 1; i >= 0; i--) {
    const b = arr[i].getHit();
    if (lineRectangleHitTest(b.x, b.y, b.w, b.h, dx, dy, dx2, dy2)) arr[i].health -= damage;
  }
  g.sb.start("sRailgun");
}

/** Port of anytimeFrame(): a slug that detonates on every enemy it passes through. */
function anytimeFrame(this: Bullet, g: GameScene, timeStep: number, _move: number): void {
  const tx = this._x + this.xspeed * timeStep;
  const ty = this._y + this.yspeed * timeStep;
  const y = int(ty / TH);
  const x = int(tx / TW);
  let hit = tileHit(g, this, x, y, timeStep);
  const path = pathHits(g, this, tx, ty, timeStep, offScreen(g, x, y));
  for (const e of path.hit) {
    e.health -= this.damage * path.time;
    scoreBullet(g, this);
    hit = -1;
  }
  if (hit === -1 || hit & BREAKABLE) {
    for (let j = y - 1; j < y + 2; j++) {
      for (let k = x - 1; k < x + 2; k++) {
        if (j === y || k === x) g.breakTile(k, j);
      }
    }
    g.addExplosion(tx, ty, 5, 12, "purple");
  }
  if (offScreen(g, x, y)) {
    g.addExplosion(tx, ty, 5, 12, "purple");
    g.removeArray(this, g.bulletArr);
    return;
  }
  this._x = tx;
  this._y = ty;
}

function anytime(...[g, x, y, rot, speed, damage, aim, tarr, player]: GunArgs): void {
  const r = -aim + random(aim * 2);
  const t = addBullet(g, x, y, rot + r, rot + r, speed, null, anytimeFrame, 17, damage, tarr, player);
  g.addFlare(Number.POSITIVE_INFINITY, t);
  g.sb.start("sRailgun");
}

/** Port of waveFrame(): a growing ring of sound that passes through walls and enemies. */
function waveFrame(this: Bullet, g: GameScene, timeStep: number, _move: number): void {
  this.scale(Math.min(150, this._xscale + 5 * timeStep));
  this._x += this.xspeed * timeStep;
  this._y += this.yspeed * timeStep;
  const y = int(this._y / TH);
  const x = int(this._x / TW);
  if (hitTargets(g, this, this.damage * timeStep, false)) countOnce(g, this);
  g.breakTile(x, y);
  if (offScreen(g, x, y)) g.removeArray(this, g.bulletArr);
}

function soundwaave(...[g, x, y, rot, speed, damage, aim, tarr, player]: GunArgs): void {
  const r = rot - aim + random(aim * 2);
  addBullet(g, x, y, r, r, speed, null, waveFrame, 21, damage, tarr, player).scale(50);
  g.sb.loopWhile("sSoundwaave");
}

function flameSetup(b: Bullet): void {
  b.counted = false;
  b.scale(10);
}

/** Port of flameFrame(): a puff of fire that grows, weakens and bounces off walls. */
function flameFrame(this: Bullet, g: GameScene, timeStep: number, _move: number): void {
  this.scale(this._xscale + 5 * timeStep);
  this._alpha = (1 - this._xscale / 150) * 100 * 1.5;

  const y = int((this._y + this.yspeed) / TH);
  const x = int((this._x + this.xspeed) / TW);
  let hit = g.colAt(x, y);
  if (isSlope(hit) || hit & BREAKABLE) hit = g.checkDown(this, x, y, timeStep, false);

  if (hit) {
    this._rotation += 150 + random(60);
    this.sped *= 0.5;
    this.xspeed = this.sped * Math.cos(this._rotation * PI180);
    this.yspeed = this.sped * Math.sin(this._rotation * PI180);
  } else {
    this._x += this.xspeed * timeStep;
    this._y += this.yspeed * timeStep;
  }

  if (hitTargets(g, this, this.damage * (1 - this._xscale / 150) * timeStep, false)) countOnce(g, this);
  g.breakTile(x, y);
  if (this._xscale > 120) g.removeArray(this, g.bulletArr);
}

function flameThrower(...[g, x, y, rot, speed, damage, aim, tarr, player]: GunArgs): void {
  addBullet(g, x, y, rot - aim + random(aim * 2), rot, speed, flameSetup, flameFrame, 4, damage, tarr, player);
  g.sb.loopWhile("sFlame");
}

// ================================================================== bladerang and taser

function bladerangSetup(b: Bullet): void {
  b.tspeed = 20;
  b.addy = 0;
}

/** Port of bladerangFrame(): flies out, slows, comes back, then drops. */
function bladerangFrame(this: Bullet, g: GameScene, timeStep: number, move: number): void {
  this._x += this.tspeed * this.xspeed * timeStep;
  this._y += (this.tspeed * this.yspeed + this.addy) * timeStep;
  if (move) {
    if (this.tspeed < -15) this.addy += 0.5;
    else this.tspeed--;
  }
  this.img.angle += 40 * timeStep; // spin: visual only, a guess

  const y = int(this._y / TH);
  const x = int(this._x / TW);
  let hit = tileHit(g, this, x, y, timeStep);
  if (hitTargets(g, this, this.damage * timeStep, false)) {
    countOnce(g, this);
    hit = -1;
  }
  if (hit || offScreen(g, x, y)) {
    if (!(hit === -1 || g.breakTile(x, y))) g.removeArray(this, g.bulletArr);
  }
}

function bladerang(...[g, x, y, rot, speed, damage, aim, tarr, player]: GunArgs): void {
  const r = -aim + random(aim * 2);
  addBullet(g, x, y, rot + r, rot + r, speed, bladerangSetup, bladerangFrame, 20, damage, tarr, player);
  g.sb.start("sBladerang");
}

/** Draw the Taser's wire from the dart back to the player. */
function taserWire(b: Bullet, g: GameScene): void {
  const wire = b.extra[0] as Phaser.GameObjects.Graphics | undefined;
  if (!wire) return;
  const p = g.player;
  wire.clear();
  wire.lineStyle(2, 0x000000, 1);
  wire.lineBetween(b._x, b._y, p._x + p.w2, p._y + p.h2);
}

/** Port of taserStuckFrame(): shocks whatever it is attached to until it dies. */
function taserStuckFrame(this: Bullet, g: GameScene, _timeStep: number, move: number): void {
  const target = this.stuck;
  if (!target || !(target.health > 0) || this.t > 500) {
    if (target instanceof EnemyBase && !target.removed) target.flash(false);
    g.removeArray(this, g.bulletArr);
    return;
  }
  this._x = target._x + this.xd;
  this._y = target._y + this.yd;
  taserWire(this, g);
  if (move) {
    this.t++;
    target.health -= this.damage;
    // the original flickered the victim's colours
    if (target instanceof EnemyBase && this.t % 2 === 0) target.flash(this.t % 4 !== 0);
  }
}

/** Port of taserFrame(): a dart on a wire. */
function taserFrame(this: Bullet, g: GameScene, timeStep: number, _move: number): void {
  const tx = this._x + this.xspeed * timeStep;
  const ty = this._y + this.yspeed * timeStep;
  const y = int(ty / TH);
  const x = int(tx / TW);
  const hit = tileHit(g, this, x, y, timeStep);

  const caught = crossed(this, tx, ty)[0] as Body | undefined;
  if (caught) {
    scoreBullet(g, this);
    this.stuck = caught;
    this._x = tx;
    this._y = ty;
    this.xd = this._x - caught._x;
    this.yd = this._y - caught._y;
    this.t = 0;
    g.addFlare(Number.POSITIVE_INFINITY, this);
    setFrame(g, this, taserStuckFrame);
  }
  if (hit || offScreen(g, x, y)) {
    g.removeArray(this, g.bulletArr);
    return;
  }
  this._x = tx;
  this._y = ty;
  taserWire(this, g);
}

function taser(...[g, x, y, rot, speed, damage, , tarr, player]: GunArgs): void {
  const b = addBullet(g, x, y, rot, rot, speed, rocketSetup, taserFrame, 18, damage, tarr, player);
  b.extra.push(g.add.graphics().setDepth(DEPTH.GAME));
  g.sb.start("sTaser");
}

// ================================================================== black hole

/** Anything the black hole can pull in. Item boxes, pods, flags and text are immune. */
interface Suckable {
  blackhole?: boolean;
  removed?: boolean;
  frame: FrameFn;
  _x: number;
  _y: number;
  _alpha: number;
  _rotation: number;
  bounds(): Rect;
  destroy?(): void;
}

function isSuckable(o: unknown): o is Suckable {
  const s = o as Suckable;
  return !!s && s.blackhole !== true && typeof s.bounds === "function";
}

/** Port of suckFrame() / enemySuckFrame(): spiral into the hole and fade away. */
function suck(g: GameScene, o: Suckable, tx: number, ty: number): void {
  o.blackhole = true;
  o.frame = (timeStep) => {
    o._rotation += 5 * timeStep;
    o._alpha -= 5 * timeStep;
    o._x += ((tx - o._x) / 10) * timeStep;
    o._y += ((ty - o._y) / 10) * timeStep;
    const near = o._x > tx - 5 && o._x < tx + 5 && o._y > ty - 5 && o._y < ty + 5;
    if (near && o._alpha <= 0) g.removeArray(o, g.particleArr);
  };
  g.particleArr.push(o);
}

/**
 * Port of blackHoleGenerator() + blackHoleFrame(): a hole that grows to 300 pixels across,
 * swallows enemies, bullets and debris for a while, then collapses.
 */
function blackHoleGenerator(...[g, dx, dy]: GunArgs): void {
  const hole = g.addClip("blackhole", dx, dy, DEPTH.GAME, g.bulletArr);
  hole.blackhole = true;
  hole.t = 0;
  hole._rotation = random(360);
  // The original scaled its clip from 100% to 2000%; the art is 300 pixels at full size.
  let size = 100;
  const apply = (): void => {
    hole.img.setScale(Math.max(0, size) / 2000);
  };
  apply();

  hole.frame = (timeStep, move) => {
    if (hole.t < 50) {
      const mine = hole.bounds();
      for (let i = g.enemyArr.length - 1; i >= 0; i--) {
        const e = g.enemyArr[i];
        if (e.blackhole !== true && rectsOverlap(mine, e.getHit())) {
          e.health = 0;
          enemyKill(g, e, true);
          e.bar?.destroy();
          e.bar = null;
          g.enemyArr.splice(i, 1);
          suck(g, e, hole._x, hole._y);
        }
      }
      for (let i = g.bulletArr.length - 1; i >= 0; i--) {
        const b = g.bulletArr[i];
        if (isSuckable(b) && rectsOverlap(mine, b.bounds())) {
          g.bulletArr.splice(i, 1);
          suck(g, b, hole._x, hole._y);
        }
      }
      for (let i = g.particleArr.length - 1; i >= 0; i--) {
        const p = g.particleArr[i];
        if (isSuckable(p) && rectsOverlap(mine, p.bounds())) {
          g.particleArr.splice(i, 1);
          suck(g, p, hole._x, hole._y);
        }
      }
    }
    hole._rotation += 1 * timeStep;
    if (hole.t === 0 && size < 2000) {
      size += (size / 10) * timeStep;
      apply();
    } else {
      if (move) hole.t++;
      if (hole.t > 75) {
        hole._alpha -= 10 * timeStep;
        size -= 200 * timeStep;
        apply();
        hole._rotation += 5 * timeStep;
        if (hole._alpha <= 0) g.removeArray(hole, g.bulletArr);
      }
    }
  };

  g.addFlare(125, g.player);
  g.addCamShake(125, false);
  g.sb.start("sBlackhole");
}

// ================================================================== knife

const OUT_LEFT = 1;
const OUT_TOP = 2;
const OUT_RIGHT = 4;
const OUT_BOTTOM = 8;

function outcode(x: number, y: number, w: number, h: number, lx: number, ly: number): number {
  let out = 0;
  if (w <= 0) out |= OUT_LEFT | OUT_RIGHT;
  else if (lx < x) out |= OUT_LEFT;
  else if (lx > x + w) out |= OUT_RIGHT;
  if (h <= 0) out |= OUT_TOP | OUT_BOTTOM;
  else if (ly < y) out |= OUT_TOP;
  else if (ly > y + h) out |= OUT_BOTTOM;
  return out;
}

/** Does the line (x1,y1)-(x2,y2) touch the rectangle? */
export function lineRectangleHitTest(
  tx: number, ty: number, tw: number, th: number, x1: number, y1: number, x2: number, y2: number,
): boolean {
  const out2 = outcode(tx, ty, tw, th, x2, y2);
  if (out2 === 0) return true;
  let out1: number;
  while ((out1 = outcode(tx, ty, tw, th, x1, y1)) !== 0) {
    if ((out1 & out2) !== 0) return false;
    if ((out1 & (OUT_LEFT | OUT_RIGHT)) !== 0) {
      let x = tx;
      if ((out1 & OUT_RIGHT) !== 0) x += tw;
      y1 = y1 + ((x - x1) * (y2 - y1)) / (x2 - x1);
      x1 = x;
    } else {
      let y = ty;
      if ((out1 & OUT_BOTTOM) !== 0) y += th;
      x1 = x1 + ((y - y1) * (x2 - x1)) / (y2 - y1);
      y1 = y;
    }
  }
  return true;
}

function knife(...[g, dx, dy, rot, speed, damage, , arr]: GunArgs): void {
  const dx2 = dx + speed * Math.cos(rot * PI180);
  const dy2 = dy + speed * Math.sin(rot * PI180);
  g.breakTile(int(dx / TW), int(dy / TH));
  g.breakTile(int(dx2 / TW), int(dy2 / TH));
  for (let i = arr.length - 1; i >= 0; i--) {
    const b = arr[i].getHit();
    if (lineRectangleHitTest(b.x, b.y, b.w, b.h, dx, dy, dx2, dy2)) arr[i].health -= damage;
  }
  g.sb.start("sKnife");
}

// ================================================================== dispatch

const GUN_FUNCS: Record<GunDef["gun"], GunFunc> = {
  knife, bowArrow, grenade, machineGun, mac10, shotGun, doubleShotGun, sniperGun, grenadeLauncher,
  RPG, rocketLauncher, seekerLauncher, drunkenLauncher, guidedLauncher, flakCannon, shotGunRockets,
  flameThrower, sparkPlug, gooGun, bladerang, laserGun, laserShotGun, railGun, anytime, airStrike,
  taser, soundwaave, aBombLauncher, blackHoleGenerator,
};

/** Fire a gun from (x, y) along `rot` degrees. `speed` overrides the gun's own (a charged bow). */
export function fireGun(
  g: GameScene, def: GunDef, x: number, y: number, rot: number, tarr: Shootable[], player: boolean,
  speed = def.speed,
): void {
  GUN_FUNCS[def.gun](g, x, y, rot, speed, def.damage, def.aim, tarr, player);
}
