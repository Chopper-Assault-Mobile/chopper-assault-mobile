import Phaser from "phaser";
import {
  DEPTH, ENEMY_DRONE, ENEMY_HELI, ENEMY_HELI2, ENEMY_HELI3, GAME_FONT, POWERUP_INVULNERABLE,
  POWERUP_TIMESINK, POWERUP_TRIDAMAGE, SPH, SPW, apart,
} from "../consts";
import { guns } from "../data/guns";
import type { GameScene } from "../scenes/GameScene";
import { hudInset, releaseTimeToggle } from "../touch";
import { BOW_CHARGE_TICKS, type Player } from "./Player";

// The heads-up display. The logic follows the original hudUpdate(); the LAYOUT is a
// best guess (the original positions are in the binary .fla), so tune the numbers below.

const BAR_X = 46;
const BAR_W = 75;
const BAR_H = 14;

/** Enemies that get an arrow at the screen's edge while they are out of view. */
const FLYERS = ENEMY_DRONE | ENEMY_HELI | ENEMY_HELI2 | ENEMY_HELI3;
/** Health, in percent, at which the edges of the screen start to pulse red. */
const LOW_HEALTH = 25;
/** The ammo count turns amber at this share of a full clip. */
const LOW_AMMO = 0.2;

const TIME_BARS = ["distort", "timerift", "timebreak"];

interface Bar {
  off: Phaser.GameObjects.Image;
  on: Phaser.GameObjects.Image;
}

export class Hud {
  private objs: Phaser.GameObjects.GameObject[] = [];
  private portrait: Phaser.GameObjects.Image;
  private health: Bar;
  private one: Bar;
  private two: Bar;
  private reloadOff: Phaser.GameObjects.Image;
  private reloadOn: Phaser.GameObjects.Image;
  private weapon: Phaser.GameObjects.Image;
  private ammo: Phaser.GameObjects.Text;
  private scoreText: Phaser.GameObjects.Text;
  private heli: Phaser.GameObjects.Image;
  private helis: Phaser.GameObjects.Text;
  private powerupText: Phaser.GameObjects.Text;
  private gunName: Phaser.GameObjects.Text;
  private arrows: Phaser.GameObjects.Graphics;
  private intro: Phaser.GameObjects.Text[] = [];
  private inset: number;
  private low = false;
  private ammoLow = false;

  hudscore = 0;

  constructor(private g: GameScene) {
    // Clear of the camera cut-out and the rounded corners, now that the picture reaches them.
    const inset = hudInset();
    this.inset = inset;
    const barX = BAR_X + inset;
    const right = SPW - inset;
    const img = (x: number, y: number, key: string): Phaser.GameObjects.Image => {
      const o = g.add.image(x, y, key).setOrigin(0, 0).setScrollFactor(0).setDepth(DEPTH.HUD);
      this.objs.push(o);
      return o;
    };
    const bar = (y: number, name: string): Bar => ({
      off: img(barX, y, `hud_${name}_empty`),
      on: img(barX, y, `hud_${name}_full`),
    });

    this.portrait = img(2 + inset, 2, "hud_portrait1");
    this.health = bar(3, "health");
    this.one = bar(18, "hyperjump");
    this.two = bar(33, "distort");

    this.reloadOff = img(right - 18, 2, "hud_ready_empty");
    this.reloadOn = img(right - 18, 2, "hud_ready_full");
    this.weapon = img(right - 22, 34, "plain_machinegun").setOrigin(1, 0);

    this.ammo = this.text(right - 22, 4, "", 1);
    // The weapon's name sits under the ammo count. (The original flashed it briefly
    // at the bottom right instead.)
    this.gunName = this.text(right - 22, 19, "", 1).setFontSize(10);
    this.gunName.setVisible(g.stats.drawweaponnames);
    this.scoreText = this.text(SPW / 2, 4, "0", 0.5);

    // helicopter counter: destroyed / total for the level's enemy wave
    this.heli = img(SPW / 2 - 30, 22, "hud_heli").setVisible(false);
    this.helis = this.text(SPW / 2 - 4, 20, "", 0);
    this.powerupText = this.text(barX, 50, "", 0);
    this.arrows = g.add.graphics().setScrollFactor(0).setDepth(DEPTH.HUD);
    this.objs.push(this.arrows);
  }

  /** The level's name and what to do in it, for the first few seconds. (Not in the original.) */
  showIntro(name: string, goal: string): void {
    this.hideIntro();
    const title = this.text(SPW / 2, 72, apart(name), 0.5).setFontSize(22);
    const line = this.text(SPW / 2, 100, apart(goal), 0.5).setFontSize(11).setColor("#dfe6cf");
    line.setWordWrapWidth(300).setAlign("center");
    this.intro = [title, line];
    this.g.tweens.add({
      targets: this.intro,
      alpha: 0,
      delay: 2600,
      duration: 500,
      onComplete: () => this.hideIntro(),
    });
  }

  /** The pause menu opened over it. */
  hideIntro(): void {
    for (const t of this.intro) t.setVisible(false);
  }

  /** Pulse the edges of the screen red (style.css) while the player is nearly dead. */
  setLow(on: boolean): void {
    if (on === this.low) return;
    this.low = on;
    document.body.classList.toggle("low-health", on);
  }

  /** Point at flying enemies that are out of view. */
  private drawArrows(): void {
    const g = this.g;
    const a = this.arrows;
    a.clear();
    if (!g.stats.drawarrows) return;
    const left = this.inset + 12;
    const right = SPW - left;
    const top = 62; // under the bars, the score and the ammo
    const bottom = SPH - 14;
    for (const e of g.enemyArr) {
      if (e.removed || !e.scores || !(e.o.p & FLYERS)) continue;
      const x = e._x + e.w2 + g.fg._x;
      const y = e._y + e.h2 + g.fg._y;
      // In view as soon as a good part of it is.
      if (x > -e.w2 / 2 && x < SPW + e.w2 / 2 && y > -e.h2 / 2 && y < SPH + e.h2 / 2) continue;
      const ax = Math.max(left, Math.min(right, x));
      const ay = Math.max(top, Math.min(bottom, y));
      const th = Math.atan2(y - ay, x - ax);
      const tri = (size: number): Phaser.Math.Vector2[] =>
        [0, 2.45, -2.45].map((d) => new Phaser.Math.Vector2(ax + Math.cos(th + d) * size, ay + Math.sin(th + d) * size));
      a.fillStyle(0x12150c, 0.9).fillPoints(tri(11), true);
      a.fillStyle(0xea3a2c, 1).fillPoints(tri(7.5), true);
    }
  }

  private text(x: number, y: number, str: string, originX: number): Phaser.GameObjects.Text {
    const t = this.g.add
      .text(x, y, str, {
        fontFamily: GAME_FONT,
        fontSize: "12px",
        fontStyle: "bold",
        color: "#ffffff",
        stroke: "#000000",
        strokeThickness: 3,
        resolution: this.g.K,
      })
      .setOrigin(originX, 0)
      .setScrollFactor(0)
      .setDepth(DEPTH.HUD);
    this.objs.push(t);
    return t;
  }

  /** Port of hudUpdate(). */
  update(p: Player, move: number): void {
    const g = this.g;

    if (g.score > 0) {
      if (g.rtick) {
        if (this.hudscore < g.score) this.hudscore += 10;
        if (this.hudscore > g.score) this.hudscore = g.score;
      }
      this.scoreText.setText((Math.trunc(this.hudscore) * 100).toLocaleString("en-US"));
    } else {
      this.hudscore = 0;
      this.scoreText.setText("0");
    }

    if (g.heliSpawner) {
      this.heli.setVisible(true);
      this.helis.setText(
        g.heliSpawnerTotal > 0 ? `${g.heliSpawnerKilled}/${g.heliSpawnerTotal}` : `${g.heliSpawnerKilled}`,
      );
    } else {
      this.heli.setVisible(false);
      this.helis.setText("");
    }

    const a = p.guns[p.cgun].bullets;
    this.ammo.setText(a !== Number.POSITIVE_INFINITY ? `${a} x` : apart("Infinite x"));
    const ammoLow = a !== Number.POSITIVE_INFINITY && a <= Math.max(1, guns[p.cgun].clip * LOW_AMMO);
    if (ammoLow !== this.ammoLow) {
      this.ammoLow = ammoLow;
      this.ammo.setColor(ammoLow ? "#ffc84a" : "#ffffff");
    }

    const def = guns[p.cgun];
    if (this.weapon.texture.key !== def.plain) this.weapon.setTexture(def.plain);

    // reload indicator: the bullet fills from 55% to 100%
    // While the bow is being drawn the same indicator shows how far it is charged.
    const b =
      p.bowCharge > 0
        ? 55 + (p.bowCharge / BOW_CHARGE_TICKS) * 45
        : 55 + Math.min(45, ((p.guns[p.cgun].reloadtime + g.moveStep) / def.reloadtime) * 45);
    const rh = this.reloadOn.height;
    const shown = (rh * b) / 100;
    this.reloadOn.setTexture(b >= 100 ? "hud_ready_fullready" : "hud_ready_full");
    this.reloadOn.setCrop(0, rh - shown, this.reloadOn.width, shown);

    const he = Math.min(100, Math.max(0, (p.health / p.maxHealth) * 100));
    this.setBar(this.health, he);
    this.setLow(he > 0 && he <= LOW_HEALTH);
    this.drawArrows();
    // five portraits, from healthy to nearly dead
    const face = he > 80 ? 1 : he > 60 ? 2 : he > 40 ? 3 : he > 20 ? 4 : 5;
    this.portrait.setTexture(`hud_portrait${face}`);

    const tb = TIME_BARS[g.timeMode] ?? TIME_BARS[0];
    this.two.off.setTexture(`hud_${tb}_empty`);
    this.two.on.setTexture(`hud_${tb}_full`);
    this.setBar(this.two, (p.timeDistortTime / p.maxTimeDistortTime) * 100);
    this.setBar(this.one, (p.hyperJumpTime / p.maxHyperJumpTime) * 100);

    // power-ups: count down and tint the view while one is active
    g.timeSink = false;
    g.invulnerable = false;
    g.triDamage = false;
    let label = "";
    for (let i = g.powerups.length - 1; i >= 0; i--) {
      const pu = g.powerups[i];
      if (move) pu.t--;
      if (pu.t <= 0) {
        if (pu.powerup & POWERUP_TIMESINK) {
          g.timeKeyD = false;
          // The on-screen TIME DISTORT switch stays lit otherwise, and would need two taps.
          releaseTimeToggle();
        }
        g.powerups.splice(i, 1);
        g.setWorldFlash(null);
      } else if (pu.powerup & POWERUP_TIMESINK) {
        g.timeSink = true;
        g.setWorldFlash(0x00ff00);
        label += " TimeSink";
      } else if (pu.powerup & POWERUP_INVULNERABLE) {
        g.invulnerable = true;
        g.setWorldFlash(0xff0000);
        label += " Invulnerable";
      } else if (pu.powerup & POWERUP_TRIDAMAGE) {
        g.triDamage = true;
        g.setWorldFlash(0x0000ff);
        label += " TriDamage";
      }
    }
    this.powerupText.setText(label.trim());

  }

  private setBar(bar: Bar, percent: number): void {
    const p = Math.min(100, Math.max(0, percent));
    bar.on.setCrop(0, 0, (BAR_W * p) / 100, BAR_H);
  }

  /** The original's gunDisplay(): called when the weapon in hand changes. */
  gunDisplay(name: string): void {
    this.gunName.setText(apart(name));
    this.gunName.setVisible(this.g.stats.drawweaponnames);
  }

  destroy(): void {
    this.setLow(false);
    for (const o of this.objs) o.destroy();
    this.objs = [];
  }
}
