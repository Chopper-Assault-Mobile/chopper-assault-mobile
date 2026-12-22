import {
  DEPTH, FRAME_RATE, POWERUP_INVULNERABLE, POWERUP_TIMESINK, POWERUP_TRIDAMAGE, STH, STW, TH, TW,
  int, random,
} from "../consts";
import { guns } from "../data/guns";
import { Clip, rectsOverlap } from "../engine/Clip";
import type { GameScene } from "../scenes/GameScene";
import { bump } from "./medals";

// Port of dropItem() and itemFrame(): the boxes enemies drop and the pickups placed in levels.
// type -1 = health, -2 = a random unlocked weapon, 0..31 = that weapon, 32+ = a power-up.

/** Texture key of the box for a weapon name ("AkimboMac10's" -> "box_AkimboMac10_s"). */
function boxKey(name: string): string {
  return "box_" + name.replace(/[^A-Za-z0-9_.-]/g, "_");
}

export function dropItem(g: GameScene, x: number, y: number, type: number, under: boolean): void {
  const stats = g.stats;
  if (type === -2) {
    type = random(guns.length - 2) + 3;
    while (type < guns.length && !stats.guns[type].unlocked) type = random(guns.length - 3) + 3;
  }
  if (type === 3) type = 2;

  let key = "box_powerup";
  if (type === -1) key = "box_health";
  else if (type < guns.length) key = boxKey(guns[type].name);
  if (!g.textures.exists(key)) key = "box_powerup";

  const o = new Clip(g.add.image(x, y, key).setDepth(under ? DEPTH.UNDERGAME : DEPTH.GAME));
  o.arr = g.particleArr as Clip[];
  g.particleArr.push(o);
  o.blackhole = true;
  o.yspeed = 0;
  const height = 32;
  const width = 33;

  o.frame = (timeStep, move) => {
    const player = g.player;
    if (move) {
      if (o.yspeed < TW / 2) o.yspeed++;
    }
    if (o._x < g.cll) o._x = g.cll;
    if (o._x + width > g.clr) o._x = g.clr - width;

    o._y += o.yspeed * timeStep;
    const x2 = int(o._x / TW);
    const y2 = int((o._y + height / 2) / TH);
    if (g.colAt(x2, y2) !== 0) {
      o._y -= o.yspeed * timeStep;
      o.yspeed *= -0.5;
      if (o.yspeed > -2) {
        o.yspeed = 0;
        o._y = y2 * TH - height / 2;
      }
    }

    // Fell out of the level through a gap: gone for good. (The original let it fall for ever.)
    if (o._y > (g.h + 4) * TH) {
      g.removeArray(o, g.particleArr);
      return;
    }

    if (rectsOverlap(o.bounds(), player.getHit())) {
      if (type === -1) {
        player.health = Math.min(player.maxHealth, player.health + 30);
        g.addCenteredPopUp(o._x + 16, o._y + 16, "Health", true);
      } else if (type >= guns.length) {
        bump(stats, "powerups");
        const p = 1 << random(3);
        if (p & POWERUP_TIMESINK) {
          g.powerups.push({ powerup: p, t: FRAME_RATE * 10 });
          g.addCenteredPopUp(o._x + 16, o._y + 16, "TimeSink", true);
        } else if (p & POWERUP_INVULNERABLE) {
          g.powerups.push({ powerup: p, t: FRAME_RATE * 15 });
          g.addCenteredPopUp(o._x + 16, o._y + 16, "Invulnerable", true);
        } else if (p & POWERUP_TRIDAMAGE) {
          g.powerups.push({ powerup: p, t: FRAME_RATE * 10 });
          g.addCenteredPopUp(o._x + 16, o._y + 16, "TriDamage", true);
        }
      } else {
        player.ggun = type;
        player.guns[type].bullets += guns[type].clip;
        if (!stats.guns[type].unlocked) {
          stats.guns[type].unlocked = true;
          g.addCenteredPopUp(o._x + 16, o._y + 16, guns[type].name + " Unlocked!", true);
        } else {
          g.addCenteredPopUp(o._x + 16, o._y + 16, guns[type].name, true);
        }
      }
      g.sb.start("sPickup");
      g.score += 10;
      bump(stats, "pickups");
      g.medalCheck();
      g.removeArray(o, g.particleArr);
      return;
    }

    o._visible = !(x2 < g.fg.x - 2 || x2 > g.fg.x + STW + 2 || y2 < g.fg.y - 2 || y2 > g.fg.y + STH + 2);
  };
}
