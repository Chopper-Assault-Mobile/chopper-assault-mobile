import Phaser from "phaser";
import {
  ANGLEDOWN, ANGLEUP, BREAKABLE, CLIMB, DEPTH, DOWN, FALLTHROUGH, GUNS_GREN, LEFT, RIGHT, SLIDE,
  SOFTANGLEDOWNEND, SOFTANGLEDOWNSTART, SOFTANGLEUPEND, SOFTANGLEUPSTART, SPH, SPW, TH, TW, UP, int,
} from "../consts";
import { type GunDef, guns } from "../data/guns";
import type { Rect } from "../engine/Clip";
import { buzz, gunKick } from "../haptics";
import { controls } from "../input";
import type { GameScene } from "../scenes/GameScene";
import { releaseModify } from "../touch";
import { bump } from "./medals";
import { fireGun } from "./weapons";

// Port of the player code from the original (setupPlayer, playerMove, playerClimb,
// playerAir, playerGround, playerAim, playerAimDo, playerShoot, playerFrame).
// `timeStep` is how much game time this call covers (1 = one original frame) and
// `move` is 1 on calls where a whole original frame has elapsed, exactly as the
// original used them for its slow-motion powers.

/** Where the arm attaches to the body, in pixels from the player's top-left. Best guess. */
const SHOULDER_X = 12;
const SHOULDER_Y = 19;

/** How far the taller leg images are lifted so the feet sit on the ground. Best guess. */
const TALL_LEGS_Y = -3;

/** With the aim stick, guided rockets steer toward a point this far along the aim. */
const STICK_AIM_DISTANCE = 160;

/** The Pistol's place in the gun list: it never runs out. */
const PISTOL = 3;

/**
 * Bow: ticks of holding fire for a full draw (one second). A full draw doubles the arrow's
 * speed; a quick tap shoots at the original speed. The original bow had no charging.
 */
export const BOW_CHARGE_TICKS = 32;

/** Length of the death animation in ticks: 10 images at 2 ticks each, then lying still. Best guess. */
const DEATH_FRAMES = 60;

type Pose =
  | "stand" | "running" | "crunning" | "crouch" | "jump" | "jumpCrouch" | "climb" | "climbMove";

interface GunState {
  reloadtime: number;
  bullets: number;
}

export class Player {
  // --- display ---
  root: Phaser.GameObjects.Container;
  private legs: Phaser.GameObjects.Image;
  private torso: Phaser.GameObjects.Container;
  private torsoGfx: Phaser.GameObjects.Image;
  private arm: Phaser.GameObjects.Container;
  private gun: Phaser.GameObjects.Image;

  // --- state carried over from the original clip ---
  _x = 0;
  _y = 0;
  /** Start position in tiles. */
  x = 0;
  y = 0;

  fr: Pose = "stand";

  readonly nw = 32;
  readonly nh = 48;
  readonly cw = 32;
  readonly ch = 32;
  w = this.nw;
  h = this.nh;
  w2 = this.w / 2;
  h2 = this.h / 2;

  gunrotation = 0;
  realgunrotation = 0;

  yspeed = 0;
  xspeed = 0;
  forcexspeed = 0;
  forcestop = 1;

  crouch = 0;
  jumpSpeed = 8;
  maxJump = 5;
  jumps = 3;
  jump = 0;
  jumptime = 0;
  hyperJump = 0;
  angle = 0;

  /** 0 = free aim, 1 = climbing a wall on the left, 2 = on the right. */
  lockAim = 0;

  speed = 5;
  crouchSpeed = 2;

  func: "normal" | "climb" = "normal";
  action: "air" | "ground" = "air";

  guns: GunState[] = [];
  cgun = 0;
  lgun = 0;
  ggun = -1;
  recoil = 0;
  recoiltime = 0;
  gunframe = 1;

  maxHealth = 100;
  health = 100;
  lastHealth = 100;
  hitFlash = false;

  maxTimeDistortTime = 150;
  maxHyperJumpTime = 150;
  hyperJumpTime = 150;
  timeDistortTime = 150;

  xcamdif = 0;
  ycamdif = 0;
  camtimer = 0;
  crouchtimer = 0;

  // "old" tile positions, refreshed after each move
  ox = 0;
  ol = 0;
  orr = 0;
  ot = 0;
  ob = Number.NEGATIVE_INFINITY;

  climbx = 0;
  onx = 0;
  climbj: "left" | "right" = "left";

  // key edge detectors (globals in the original)
  private jumpKeyD = 1;
  private grenadeK = 1;
  // (The original's globals of the same names; the game's main loop uses them too.)
  switchK = 1;
  switchDownK = 1;

  /** The weapon chosen from the weapon list, waiting for the next frame; -1 for none. */
  private pick = -1;

  private torsoFlip = false;
  private legsFlip = false;
  private legTick = 0;
  private lastGunName = "";

  /** How far the bow is drawn, in ticks, and whether it is being held drawn. */
  bowCharge = 0;
  private bowDrawn = false;
  /** The sniper rifle's laser sight. */
  private sight: Phaser.GameObjects.Graphics;

  /** True once health has run out and the death animation is playing. */
  dead = false;
  private deadfloor = false;
  private deadFrame = 0;
  private chute = false;
  /** One image that replaces the body parts for the death and parachute poses. */
  private pose: Phaser.GameObjects.Image;

  constructor(private g: GameScene, tileX: number, tileY: number, training: boolean) {
    const s = g;
    this.sight = s.add.graphics().setDepth(DEPTH.OVERGAME);
    this.root = s.add.container(0, 0).setDepth(DEPTH.OVERGAME);
    this.legs = s.add.image(0, 0, "legs_idle").setOrigin(0, 0);
    this.torso = s.add.container(0, 0);
    this.torsoGfx = s.add.image(0, 0, "torso3").setOrigin(0, 0);
    this.arm = s.add.container(SHOULDER_X, SHOULDER_Y);
    this.gun = s.add.image(0, 0, "gun_machinegun");
    this.arm.add(this.gun);
    this.torso.add([this.torsoGfx, this.arm]);
    this.pose = s.add.image(0, 0, "dying0").setOrigin(0, 0).setVisible(false);
    this.root.add([this.legs, this.torso, this.pose]);

    // setupPlayer()
    this.x = tileX;
    this.y = tileY;
    this._x = this.x * TW;
    this._y = this.y * TH - (this.h - TH);

    g.worldTraining = training;
    for (let i = 0; i < guns.length; i++) {
      const stat = g.stats.guns[i];
      if (!stat.unlocked) {
        this.guns.push({ reloadtime: Number.POSITIVE_INFINITY, bullets: 0 });
      } else if (training) {
        this.guns.push({ reloadtime: Number.POSITIVE_INFINITY, bullets: Number.POSITIVE_INFINITY });
      } else {
        this.guns.push({ reloadtime: Number.POSITIVE_INFINITY, bullets: stat.ammo });
      }
    }
    this.cgun = g.stats.cgun;
    if (this.guns[GUNS_GREN].bullets < guns[GUNS_GREN].clip) {
      this.guns[GUNS_GREN].bullets = guns[GUNS_GREN].clip;
    }
    this.lgun = this.cgun;
    this.health = this.lastHealth = this.maxHealth;
    this.hyperJumpTime = this.maxHyperJumpTime;
    this.timeDistortTime = this.maxTimeDistortTime;
    this.sync();
  }

  /** The player's hit area (the original's `hit` clip): the collision box. */
  getHit(): Rect {
    return { x: this._x, y: this._y, w: this.w, h: this.h };
  }

  // ------------------------------------------------------------------ movement

  private old(): void {
    this.ox = int((this._x + this.w2) / TW);
    this.ol = int((this._x + 1) / TW);
    this.orr = int((this._x + this.w - 1) / TW);
    this.ot = int((this._y + 1) / TH);
    this.ob = int((this._y + this.h - 1) / TH);
  }

  private crouchAction(go: number): number {
    const g = this.g;
    if (go) {
      if (!this.crouch) {
        this.crouch = 1;
        this.w = this.cw;
        this.h = this.ch;
        this.w2 = this.w / 2;
        this.h2 = this.h / 2;
        this._y += this.nh - this.ch;
        this.fr = "crouch";
      }
      this.crouchtimer++;
    } else {
      this.crouchtimer = 0;
      if (this.crouch) {
        const x = int((this._x + this.w2) / TW);
        const y = int((this._y - (this.nh - this.ch)) / TH);
        if (!(g.colAt(x, y) & DOWN)) {
          this.crouch = 0;
          this.w = this.nw;
          this.h = this.nh;
          this.w2 = this.w / 2;
          this.h2 = this.h / 2;
          this._y -= this.nh - this.ch;
          this.fr = "stand";
        } else {
          return 0;
        }
      }
    }
    return 1;
  }

  private move(timeStep: number, move: number): void {
    const g = this.g;
    const c = controls;

    if (move) {
      let s = this.speed;
      if (this.crouch && this.action !== "air") s = this.crouchSpeed;
      if (c.left) {
        this.xspeed = -s;
        this.legsFlip = true;
        this.fr = this.crouch ? "crunning" : "running";
      }
      if (c.right) {
        this.xspeed = s;
        this.legsFlip = false;
        this.fr = this.crouch ? "crunning" : "running";
      }
      if ((!c.right && !c.left) || (c.right && c.left)) {
        this.xspeed = 0;
        this.fr = this.crouch ? "crouch" : "stand";
      }
    }

    let xdif = (this.xspeed + this.forcexspeed) * timeStep;
    if (move) {
      if (this.forcestop) {
        if (this.forcexspeed >= 1) this.forcexspeed--;
        else if (this.forcexspeed <= -1) this.forcexspeed++;
        else this.forcexspeed = 0;
      } else {
        this.forcestop = 1;
      }
      if (this.forcexspeed > 16) this.forcexspeed = 16;
      if (this.forcexspeed < -16) this.forcexspeed = -16;
    }

    if (xdif < 0) {
      const x = int((this._x + this.w2 + xdif) / TW);
      const y = int((this._y + 1) / TH);
      const y2 = int((this._y + this.h - 1) / TH);
      let n = 0;
      for (let i = y; i <= y2; i++) {
        if (g.colAt(x, i) & RIGHT && x < this.ox) {
          this.xspeed = 0;
          this._x = (x + 1) * TW - this.w2;
          n++;
          if (g.colAt(x, i) & CLIMB) {
            if (n === y2 - y + 1) {
              this.hyperJump = 0;
              this.onx = this.ox;
              this.climbx = x;
              this.climbj = "right";
              this.xspeed = this.yspeed = 0;
              this.func = "climb";
              this.action = "air";
              this.crouchAction(0);
              this.lockAim = 1;
            }
          } else {
            break;
          }
        }
      }
      if (!n) this._x += xdif;
      else xdif = 0;
    } else if (xdif > 0) {
      const x = int((this._x + this.w2 + xdif) / TW);
      const y = int((this._y + 1) / TH);
      const y2 = int((this._y + this.h - 1) / TH);
      let n = 0;
      for (let i = y; i <= y2; i++) {
        if (g.colAt(x, i) & LEFT && x > this.ox) {
          this.xspeed = 0;
          this._x = x * TW - this.w2 - 1;
          n++;
          if (g.colAt(x, i) & CLIMB) {
            if (n === y2 - y + 1) {
              this.hyperJump = 0;
              this.climbx = x;
              this.onx = this.ox;
              this.climbj = "left";
              this.xspeed = this.yspeed = 0;
              this.func = "climb";
              this.action = "air";
              this.crouchAction(0);
              this.lockAim = 2;
            }
          } else {
            break;
          }
        }
      }
      if (!n) this._x += xdif;
      else xdif = 0;
    }

    // Camera look-ahead. The original ran this once per frame, so it runs on real-time ticks here.
    if (g.rtick) {
      if (xdif > 0 && c.right) {
        if (this.camtimer >= 0) this.camtimer++;
        else this.camtimer = 0;
      } else if (xdif < 0 && c.left) {
        if (this.camtimer <= 0) this.camtimer--;
        else this.camtimer = 0;
      }
      if (this.camtimer > 50 || this.camtimer < -50) {
        if (this.camtimer > 50) {
          if (xdif > 0) this.camtimer = 150;
          this.xcamdif += (-40 - this.xcamdif) / 20;
        }
        if (this.camtimer < 50) {
          if (xdif < 0) this.camtimer = -150;
          this.xcamdif += (40 - this.xcamdif) / 20;
        }
      } else {
        this.xcamdif += (0 - this.xcamdif) / 20;
      }
      this.xcamdif = int(this.xcamdif);
    }

    if (this._x < g.cll) this._x = g.cll;
    if (this._x + this.w > g.clr) this._x = g.clr - this.w;
  }

  private climb(timeStep: number, move: number): void {
    const g = this.g;
    const c = controls;
    if (move) {
      const s = this.crouchSpeed;
      if (c.up) {
        this.fr = "climbMove";
        this.yspeed = -s;
        if (this.climbj === "left" ? c.left : c.right) {
          this.jumpKeyD = 0;
          this.jump = this.jumps - 1;
          this.jumptime = 0;
          this.xspeed = (this.jumpSpeed / 2) * (this.onx - this.climbx);
          this.yspeed = -this.jumpSpeed;
          this.func = "normal";
          this.action = "air";
          this.lockAim = 0;
          return;
        }
      } else {
        this.jumpKeyD = 1;
      }
      if (c.down) {
        this.yspeed = s;
        this.fr = "climbMove";
      }
      if ((!c.up && !c.down) || (c.up && c.down)) {
        this.yspeed = 0;
        this.fr = "climb";
      }
    }

    const ydif = this.yspeed * timeStep;

    if (ydif < 0) {
      const x = this.climbx;
      const x2 = this.onx;
      const y = int((this._y + 1) / TH);
      if (!(g.colAt(x2, y) & DOWN)) {
        this._y += ydif;
        if (!(g.colAt(x, y) & CLIMB)) {
          // reached the top of the wall: hop up
          this.jump = this.jumps - 1;
          this.jumptime = 0;
          this.func = "normal";
          this.yspeed = -this.jumpSpeed;
          this.lockAim = 0;
        }
      }
    } else {
      const x = this.climbx;
      const x2 = this.onx;
      const y2 = int((this._y + this.h - 1 + ydif) / TH);
      if (g.colAt(x2, y2) & UP) {
        this.jump = 0;
        this.jumptime = 0;
        this.func = "normal";
        this.action = "ground";
        this._y = y2 * TH - this.h;
        this.lockAim = 0;
      } else {
        this._y += ydif;
        if (!(g.colAt(x, y2) & CLIMB)) {
          this.jump = this.jumps;
          this.jumptime = this.maxJump;
          this.func = "normal";
          this.lockAim = 0;
        }
      }
    }
  }

  private air(timeStep: number, move: number): void {
    const g = this.g;
    const c = controls;
    if (move) {
      if (this.yspeed < TW / 2) this.yspeed += 1;
      if (c.up) {
        if (this.jump < this.jumps && this.jumptime < this.maxJump) {
          if (this.hyperJump) {
            this.jumptime += 0.5;
            this.yspeed = -this.jumpSpeed * 2;
          } else {
            this.yspeed = -this.jumpSpeed;
            this.jumptime++;
          }
        } else if (this.jumpKeyD) {
          this.jumpKeyD = 0;
          this.jump++;
          this.jumptime = 0;
        }
      } else {
        this.jumpKeyD = 1;
        this.jumptime = this.maxJump;
      }
      if (c.down) this.crouchAction(1);
      else this.crouchAction(0);
    }

    this.fr = this.crouch ? "jumpCrouch" : "jump";

    const ydif = this.yspeed * timeStep;

    if (ydif < 0) {
      const x = int((this._x + this.w2) / TW);
      const y = int((this._y + ydif) / TH);
      if (g.colAt(x, y) & DOWN && y < this.ot) {
        this.yspeed = 0;
        this._y = (y + 1) * TH;
        this.jump = this.jumps;
        this.jumptime = this.maxJump;
      } else {
        this._y += ydif;
      }
    } else {
      const x = int((this._x + this.w2) / TW);
      const y = int((this._y + this.h + ydif) / TH);
      const y2 = int((this._y + this.h + ydif * 2 + 1) / TH);
      const o = y2 !== y;
      const hit = g.checkDown(this, x, y, timeStep, o);
      if (hit) {
        this._y = hit;
        this.yspeed = 0;
        this.action = "ground";
        this.hyperJump = 0;
        this.jump = 0;
        this.jumptime = 0;
      } else {
        this._y += ydif;
      }
    }
  }

  private ground(_timeStep: number, move: number): void {
    const g = this.g;
    const c = controls;
    const x = int((this._x + this.w2) / TW);
    let y = int((this._y + this.h - 1) / TH);
    if (move) {
      if (c.up) {
        if (this.jumpKeyD) {
          this.jumpKeyD = 0;
          if (c.special && this.hyperJumpTime >= this.maxHyperJumpTime) {
            g.sb.start("sHyperJump");
            bump(g.stats, "hyperjumps");
            this.yspeed = -this.jumpSpeed * 2;
            this.action = "air";
            this.jump = this.jumps - 1;
            this.hyperJump = 1;
            this.hyperJumpTime = 0;
            releaseModify();
          } else {
            this.yspeed = -this.jumpSpeed;
            this.action = "air";
          }
          return;
        }
      } else {
        this.jumpKeyD = 1;
      }
      if (c.down) {
        if (c.special && g.colAt(x, y + 1) & FALLTHROUGH) {
          this.jump = this.jumps;
          this.jumptime = this.maxJump;
          this.yspeed = 0;
          this._y += 2;
          this.action = "air";
          releaseModify();
          return;
        } else {
          this.crouchAction(1);
        }
      } else {
        this.crouchAction(0);
      }
    }

    // Follow the floor: flat tiles and the various slopes.
    const slide = (amount: number): void => {
      if (move && g.colAt(x, y) & SLIDE) {
        this.forcexspeed += amount;
        if (c.down) this.forcestop = 0;
      }
    };
    let n = 0;
    do {
      const t = g.colAt(x, y);
      const xd = (this._x + this.w2) % TW;
      if (t & UP) {
        if (this.angle) {
          this._y = y * TW - this.h;
          this.angle = 0;
        }
        return;
      } else if (t & ANGLEUP) {
        slide(-1);
        this.angle = 1;
        this._y = (y + 1) * TH - this.h - xd;
        return;
      } else if (t & ANGLEDOWN) {
        slide(1);
        this.angle = 1;
        this._y = (y + 1) * TH - this.h - (TW - xd);
        return;
      } else if (t & SOFTANGLEUPSTART) {
        slide(-0.5);
        this.angle = 1;
        this._y = (y + 1) * TH - this.h - xd / 2;
        return;
      } else if (t & SOFTANGLEUPEND) {
        slide(-0.5);
        this.angle = 1;
        this._y = (y + 1) * TH - this.h - xd / 2 - TH / 2;
        return;
      } else if (t & SOFTANGLEDOWNSTART) {
        slide(0.5);
        this.angle = 1;
        this._y = (y + 1) * TH - this.h - (TW - xd) / 2 - TH / 2;
        return;
      } else if (t & SOFTANGLEDOWNEND) {
        slide(0.5);
        this.angle = 1;
        this._y = (y + 1) * TH - this.h - (TW - xd) / 2;
        return;
      } else {
        y++;
        n++;
        if (n > 1) break;
      }
    } while (n);
    // nothing under the feet: fall
    this.angle = 0;
    this.jump = 0;
    this.jumptime = this.maxJump;
    this.action = "air";
  }

  // ------------------------------------------------------------------ aiming

  private aim(timeStep: number, move: number): void {
    const g = this.g;
    const c = controls;
    let sw = false;

    if (c.grenade) {
      if (this.grenadeK) {
        // Back to the weapon that was in hand before. (The original only remembered weapons
        // chosen with the change-weapon keys, so at the start of a level this gave the Knife.)
        if (this.cgun !== GUNS_GREN) {
          if (this.guns[GUNS_GREN].bullets > 0) {
            this.lgun = this.cgun;
            this.cgun = GUNS_GREN;
          }
        } else {
          this.cgun = this.lgun !== GUNS_GREN && this.guns[this.lgun].bullets > 0 ? this.lgun : PISTOL;
        }
        sw = true;
        c.cancelFire();
        this.gunframe = 1;
        this.recoiltime = 0;
        this.recoil = 0;
        if (this.guns[this.cgun].reloadtime < guns[this.cgun].reloadtime) {
          this.guns[this.cgun].reloadtime = 0;
        }
      }
      this.grenadeK = 0;
    } else {
      this.grenadeK = 1;
    }

    const bl = this.guns[this.cgun].bullets;

    if (!c.special) {
      if (c.switchUp) {
        if (this.switchK) c.wheel = 1;
        this.switchK = 0;
      } else {
        this.switchK = 1;
      }
      if (c.switchDown) {
        if (this.switchDownK) c.wheel = -1;
        this.switchDownK = 0;
      } else {
        this.switchDownK = 1;
      }
    }

    let dos = false;
    if (g.stats.weaponswitch && this.ggun !== -1) {
      if (this.ggun > this.cgun) {
        this.cgun = this.ggun;
        dos = true;
      }
      this.ggun = -1;
    }
    if (this.pick >= 0) {
      this.cgun = this.pick;
      this.pick = -1;
      dos = true;
    }
    if (dos || c.wheel !== 0 || bl <= 0) {
      if (dos) {
        // already switched to the gun just picked up, or chosen from the list
      } else if (c.wheel >= 0 && bl > 0) {
        let guard = 0;
        do {
          this.cgun++;
          if (this.cgun >= this.guns.length) this.cgun = 0;
        } while (this.guns[this.cgun].bullets <= 0 && ++guard < 100);
      } else {
        let guard = 0;
        do {
          this.cgun--;
          if (this.cgun < 0) this.cgun = this.guns.length - 1;
        } while (this.guns[this.cgun].bullets <= 0 && ++guard < 100);
      }
      this.lgun = this.cgun;
      sw = true;
      c.cancelFire();
      this.gunframe = 1;
      this.recoiltime = 0;
      this.recoil = 0;
      if (this.guns[this.cgun].reloadtime < guns[this.cgun].reloadtime) {
        this.guns[this.cgun].reloadtime = 0;
      }
      c.wheel = 0;
    }

    if (c.aimMode === "stick") {
      this.gunrotation = c.aimAngle;
    } else {
      // The original measured from the arm's position without accounting for the flip.
      const ax = g.fg._x + this._x + SHOULDER_X;
      const ay = g.fg._y + this._y + SHOULDER_Y;
      this.gunrotation =
        360 - (Math.atan2(ax - c.pointerX, ay - c.pointerY) * 180) / Math.PI - 90;
    }

    if (sw) {
      this.gunrotation = this.realgunrotation = this.torsoFlip ? 91 : 89;
      this.bowCharge = 0;
      this.bowDrawn = false;
    }

    let rotd = this.gunrotation;
    let rotn = this.realgunrotation;
    rotd = (rotd + 360) % 360;
    rotn = (rotn + 360) % 360;

    if (this.lockAim === 1) {
      if (rotd <= 290 && rotd >= 180) rotd = 291;
      else if (rotd < 180 && rotd >= 60) rotd = 59;
      this.torsoFlip = false;
    }
    if (this.lockAim === 2) {
      if (rotd >= 250) rotd = 249;
      else if (rotd <= 120) rotd = 121;
      this.torsoFlip = true;
    }

    let dif = rotd - rotn;
    dif = dif > 179 ? -360 + dif : dif;
    dif = dif < -179 ? 360 + dif : dif;
    if (this.recoiltime) {
      if (move) {
        this.gunframe++;
        this.recoiltime--;
        if (this.recoiltime === 0) this.gunframe = 1;
      }
      this.realgunrotation += (dif / 10) * timeStep;
    } else {
      this.realgunrotation += (dif / 2) * timeStep;
    }
    if (this.realgunrotation < -180) this.realgunrotation += 360;
    if (this.realgunrotation > 180) this.realgunrotation -= 360;
  }

  /** Torso frame (0 = aiming straight up .. 180 = straight down) and gun angle, set by aimDo. */
  private torsoAngle = 90;
  private gunLocalRotation = 0;

  private aimDo(): void {
    let rgr = this.realgunrotation;
    const rot = (rgr + 90 + 360) % 360;

    if (rgr > 90 || rgr < -90) {
      this.realgunrotation += this.recoil;
      if (rgr + this.recoil > -91 && rgr < 0) {
        this.realgunrotation = -91;
        rgr = -91;
      }
      if (rgr + this.recoil < 91 && rgr > 0) {
        this.realgunrotation = 91;
        rgr = 91;
      }
      this.recoil = 0;
      this.torsoAngle = 360 - int(rot);
      if (this.lockAim === 0) this.torsoFlip = true;
    } else {
      this.realgunrotation -= this.recoil;
      if (rgr - this.recoil < -89) {
        this.realgunrotation = -89;
        rgr = -89;
      }
      if (rgr - this.recoil > 89) {
        this.realgunrotation = 89;
        rgr = 89;
      }
      this.recoil = 0;
      this.torsoAngle = int(rot);
      if (this.lockAim === 0) this.torsoFlip = false;
    }

    this.gunLocalRotation = this.torsoFlip ? 180 - rgr : rgr;
  }

  /** World position of a point given in gun-image pixels (the original's localToGlobal). */
  private gunPoint(p: [number, number]): { x: number; y: number } {
    const hold = guns[this.cgun].hold;
    const lx = p[0] - hold.pivot[0];
    const ly = p[1] - hold.pivot[1];
    const th = (this.gunLocalRotation * Math.PI) / 180;
    const ax = SHOULDER_X + lx * Math.cos(th) - ly * Math.sin(th);
    const ay = SHOULDER_Y + lx * Math.sin(th) + ly * Math.cos(th);
    return {
      x: this.torsoFlip ? this._x + this.w - ax : this._x + ax,
      y: this._y + ay,
    };
  }

  /**
   * The point in the level the player is aiming at (guided rockets fly toward it).
   * With the mouse this is the pointer; with the aim stick it is a spot ahead of the gun.
   */
  aimPoint(): { x: number; y: number } {
    const g = this.g;
    if (controls.aimMode === "pointer") {
      return { x: controls.pointerX - g.fg._x, y: controls.pointerY - g.fg._y };
    }
    const th = (this.gunrotation * Math.PI) / 180;
    return {
      x: this._x + SHOULDER_X + Math.cos(th) * STICK_AIM_DISTANCE,
      y: this._y + SHOULDER_Y + Math.sin(th) * STICK_AIM_DISTANCE,
    };
  }

  /** Where spent shells come out (used by ejectBrass). */
  ejectPoint(): { x: number; y: number } {
    return this.gunPoint(guns[this.cgun].hold.eject);
  }

  private shoot(_timeStep: number, move: number): void {
    const g = this.g;
    const def = guns[this.cgun];
    const state = this.guns[this.cgun];
    if (move) state.reloadtime++;
    const ready = state.bullets > 0 && state.reloadtime >= def.reloadtime;
    let speed = def.speed;
    if (def.gun === "bowArrow") {
      // Hold fire to draw the bow, release to shoot.
      if (controls.fire) {
        if (ready) {
          this.bowDrawn = true;
          if (move) this.bowCharge = Math.min(BOW_CHARGE_TICKS, this.bowCharge + 1);
        }
        return;
      }
      if (!this.bowDrawn) return;
      speed = def.speed * (1 + this.bowCharge / BOW_CHARGE_TICKS);
      this.bowDrawn = false;
      this.bowCharge = 0;
      if (!ready) return;
    } else if (!controls.fire || !move || !ready) {
      return;
    }

    // Don't fire if the gun is poking into a wall (slopes don't count). A wall that can be
    // broken does not stop it either: the shot breaks it. (In the original a player standing
    // right against such a wall could not shoot at all, which looks like a broken button.)
    const blocked = (px: number, py: number): boolean => {
      const t = g.colAt(int(px / TW), int(py / TH));
      return !(t === 0 || (t >= ANGLEUP && t < BREAKABLE) || t & BREAKABLE);
    };
    const check = def.hold.check;
    if (check) {
      const cp = this.gunPoint(check);
      if (blocked(cp.x, cp.y)) return;
    }
    const point = this.gunPoint(def.hold.barrel);
    if (check && blocked(point.x, point.y)) return;

    state.reloadtime = 0;
    state.bullets--;
    if (state.bullets <= 0) {
      state.reloadtime = Number.POSITIVE_INFINITY;
      g.throwGun(def, this._x + this.w2, this._y + this.h2);
    }

    fireGun(g, def, point.x, point.y, this.realgunrotation, g.enemyArr, true, speed);
    g.stats.guns[this.cgun].shotsfired++;
    gunKick(def.gun, def.reloadtime);
    if (def.flash) g.addMuzzleFlash(point.x, point.y, this.realgunrotation, def.flash);
    this.recoil = def.recoil;
    this.recoiltime = def.recoiltime;
    this.gunframe = 2;
  }

  // ------------------------------------------------------------------ per-frame

  frame(timeStep: number, move: number): void {
    const g = this.g;

    if (this.dead) {
      this.deathFrame(timeStep, move);
      this.sync();
      return;
    }

    this.aim(timeStep, move);
    if (this.func === "climb") {
      this.climb(timeStep, move);
    } else {
      this.move(timeStep, move);
      if (this.action === "air") this.air(timeStep, move);
      else this.ground(timeStep, move);
      this.old();
    }
    this.aimDo();
    this.shoot(timeStep, move);
    g.hud.update(this, move);

    if (move) {
      this.legTick++;
      if (this.hyperJumpTime < this.maxHyperJumpTime) this.hyperJumpTime++;

      if (this.hitFlash) {
        this.hitFlash = false;
        g.setWorldFlash(null);
      }
      if (this.health !== this.lastHealth) {
        if (g.invulnerable && this.health < this.lastHealth) this.health = this.lastHealth;
        if (this.health < this.lastHealth) {
          this.hitFlash = true;
          g.levelRun.damaged = true;
          buzz("hit");
          g.setWorldFlash(0xff0000);
          g.sb.start("sPlayerHit");
          g.addBlood(this._x + this.w2, this._y + this.h2);
        }
        this.lastHealth = this.health;
      }
    }
    // Invulnerable: undo damage on every frame, not only on ticks. The original did this once
    // per frame, which at its 32 frames a second was every tick. Here most screens draw two
    // frames per tick, and a hit landing between two ticks must not kill.
    if (g.invulnerable && this.health < this.lastHealth) this.health = this.lastHealth;
    if (g.rtick && this._y > (g.fg.h + 2) * TH) this.health -= 50;

    if (this.health <= 0) g.death();

    this.sync();
  }

  // ------------------------------------------------------------------ death and parachute

  /** Take this weapon in hand (from the weapon list). Does nothing if it is empty. */
  chooseGun(i: number): void {
    if (this.guns[i]?.bullets > 0 && i !== this.cgun) this.pick = i;
  }

  /** The gun currently in hand. */
  gunDef(): GunDef {
    return guns[this.cgun];
  }

  /** Called by the game when health runs out. */
  die(): void {
    this.dead = true;
    this.deadfloor = false;
    this.deadFrame = 0;
  }

  /** Show or hide the parachute pose used for the air-drop entry. */
  setChute(on: boolean): void {
    this.chute = on;
    if (!on) this.fr = "jump";
  }

  /**
   * Port of playerDeath(): play the death animation, falling until the body lands.
   * The original held frame 19 until landing and then played to the end of its clip;
   * the clip's total length is a guess.
   */
  private deathFrame(timeStep: number, move: number): void {
    const g = this.g;
    if (move) {
      if (this.deadFrame < 19 || this.deadfloor) this.deadFrame++;
      if (this.deadFrame >= DEATH_FRAMES) {
        g.deathDo();
        return;
      }
      if (this.yspeed < TW / 2) this.yspeed += 1;
    }
    if (this.deadfloor) return;

    const ydif = this.yspeed * timeStep;
    const x = int((this._x + this.w2) / TW);
    if (ydif < 0) {
      const y = int((this._y + ydif) / TH);
      if (g.colAt(x, y) & DOWN && y < this.ot) {
        this.yspeed = 0;
        this._y = (y + 1) * TH;
      } else {
        this._y += ydif;
      }
    } else {
      const y = int((this._y + this.h + ydif) / TH);
      const y2 = int((this._y + this.h + ydif * 2 + 1) / TH);
      const hit = g.checkDown(this, x, y, timeStep, y2 !== y);
      if (hit) {
        this._y = hit;
        this.deadfloor = true;
      } else {
        this._y += ydif;
        // fell out of the level: nothing to land on, so finish the animation anyway
        if (this._y > (g.fg.h + 6) * TH) this.deadfloor = true;
      }
    }
  }

  // ------------------------------------------------------------------ drawing

  /** Push the logical state to the sprites. Layout values here are best guesses. */
  sync(): void {
    const def = guns[this.cgun];
    this.root.setPosition(this._x, this._y);
    this.sight.clear();

    // Death and parachute use a single image instead of the separate body parts.
    const single = this.dead || this.chute;
    this.legs.setVisible(!single);
    this.torso.setVisible(!single);
    this.pose.setVisible(single);
    if (this.dead) {
      // 64x64 frames, centred on the body with the feet on the ground
      this.pose.setTexture(`dying${Math.min(9, Math.floor(this.deadFrame / 2))}`);
      this.pose.setFlipX(this.torsoFlip);
      this.pose.setPosition((this.w - 64) / 2, this.h - 64);
      return;
    }
    if (this.chute) {
      this.pose.setTexture("soldier_chute");
      this.pose.setFlipX(false);
      this.pose.setPosition(-2, -4);
      return;
    }

    // legs
    let legsKey = "legs_idle";
    let legsY = 0;
    let bob = 0;
    const run = Math.floor(this.legTick / 2) % 8;
    switch (this.fr) {
      case "running":
        legsKey = `legs_run${run}`;
        legsY = TALL_LEGS_Y;
        bob = run % 4 < 2 ? 0 : 1;
        break;
      case "crunning":
        legsKey = `legs_run${run}`;
        legsY = TALL_LEGS_Y - (this.nh - this.ch);
        break;
      case "crouch":
        legsKey = "legs_crouch";
        legsY = -(this.nh - this.ch);
        break;
      case "jump":
        legsKey = "legs_jump";
        legsY = TALL_LEGS_Y;
        break;
      case "jumpCrouch":
        legsKey = "legs_jump";
        legsY = TALL_LEGS_Y - (this.nh - this.ch);
        break;
      case "climb":
        legsKey = "legs_climb0";
        legsY = TALL_LEGS_Y;
        break;
      case "climbMove":
        legsKey = `legs_climb${Math.floor(this.legTick / 4) % 3}`;
        legsY = TALL_LEGS_Y;
        break;
      default:
        break;
    }
    // While climbing, the legs face the same way as the body.
    const legsFlip = this.lockAim ? this.torsoFlip : this.legsFlip;
    this.legs.setTexture(legsKey);
    this.legs.setPosition(legsFlip ? this.nw : 0, legsY);
    this.legs.setScale(legsFlip ? -1 : 1, 1);

    // torso: eight images cover aiming from straight up (0) to straight down (180)
    const idx = Math.max(0, Math.min(7, Math.floor((this.torsoAngle / 180) * 8)));
    this.torsoGfx.setTexture(`torso${idx}`);
    this.torso.setPosition(this.torsoFlip ? this.nw : 0, bob);
    this.torso.setScale(this.torsoFlip ? -1 : 1, 1);

    // gun
    const hold = def.hold;
    let key = this.gunframe >= 2 && hold.recoilKey ? hold.recoilKey : hold.key;
    let pivot = hold.pivot;
    if (hold.anim && this.gunframe >= 2) {
      // a swing played once after each use (the knife)
      const i = Math.min(hold.anim.keys.length - 1, Math.floor((this.gunframe - 2) / hold.anim.ticks));
      key = hold.anim.keys[i];
      pivot = hold.anim.pivot;
    }
    if (hold.drawnKey && this.bowDrawn) key = hold.drawnKey;
    if (this.gun.texture.key !== key) this.gun.setTexture(key);
    this.gun.setOrigin(pivot[0] / this.gun.width, pivot[1] / this.gun.height);
    this.gun.setAngle(this.gunLocalRotation);
    if (def.gun === "sniperGun") this.drawLaserSight(def);

    if (this.lastGunName !== def.name) {
      this.lastGunName = def.name;
      this.g.hud.gunDisplay(def.name);
    }
  }

  /**
   * The sniper rifle's laser sight: a line from the muzzle to the first wall or enemy
   * in the way, or to the edge of the screen. LAYOUT: its look is a guess.
   */
  private drawLaserSight(def: GunDef): void {
    const g = this.g;
    const from = this.gunPoint(def.hold.barrel);
    const th = (this.realgunrotation * Math.PI) / 180;
    const dx = Math.cos(th);
    const dy = Math.sin(th);
    const left = -g.fg._x - 8;
    const right = -g.fg._x + SPW + 8;
    const top = -g.fg._y - 8;
    const bottom = -g.fg._y + SPH + 8;
    let x = from.x;
    let y = from.y;
    for (let d = 0; d < 800; d += 3) {
      const nx = from.x + dx * d;
      const ny = from.y + dy * d;
      if (nx < left || nx > right || ny < top || ny > bottom) break;
      x = nx;
      y = ny;
      const t = g.colAt(int(nx / TW), int(ny / TH));
      if (t !== 0 && !(t >= ANGLEUP && t < BREAKABLE)) break;
      let onEnemy = false;
      for (const e of g.enemyArr) {
        const r = e.getHit();
        if (nx >= r.x && nx <= r.x + r.w && ny >= r.y && ny <= r.y + r.h) {
          onEnemy = true;
          break;
        }
      }
      if (onEnemy) break;
    }
    this.sight.lineStyle(1, 0xff2a2a, 0.85);
    this.sight.lineBetween(from.x, from.y, x, y);
    this.sight.fillStyle(0xff2a2a, 1);
    this.sight.fillCircle(x, y, 1.5);
  }

  destroy(): void {
    this.sight.destroy();
    this.root.destroy();
  }
}

/** What checkDown() needs to know about a falling object. */
export interface Lander {
  _x: number;
  _y: number;
  w2: number;
  h: number;
  ob: number;
}
