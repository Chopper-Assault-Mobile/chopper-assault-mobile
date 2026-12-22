import { Capacitor, registerPlugin } from "@capacitor/core";
import { Haptics, ImpactStyle, NotificationType } from "@capacitor/haptics";
import type { GunFn } from "./data/guns";
import { rumble } from "./gamepad";
import { session } from "./save";

// Vibration. Not in the original (a 2005 web game had no way to shake anything).
// It follows the game's own "camera shake", so it is felt exactly when the screen shakes,
// plus when the player shoots (gunKick), is hit, dies, or earns a medal.
//
// The Vibration setting: 0 off, 1 on, 2 the same but firmer.

/** What happened to the player. */
export type Buzz = "bump" | "hit" | "boom" | "death" | "medal";

interface Shape {
  /** Milliseconds (phones without fine control, and browsers). */
  ms: number;
  /** Strength on phones with fine control. */
  style: ImpactStyle;
  /** Strength of a game controller's rumble, 0 to 1. */
  pad: number;
  /** Shortest gap before the same kind plays again, in milliseconds. */
  gap: number;
}

const SHAPES: Record<Buzz, Shape> = {
  bump: { ms: 20, style: ImpactStyle.Light, pad: 0.35, gap: 120 },
  hit: { ms: 40, style: ImpactStyle.Medium, pad: 0.6, gap: 150 },
  boom: { ms: 70, style: ImpactStyle.Heavy, pad: 0.9, gap: 200 },
  death: { ms: 400, style: ImpactStyle.Heavy, pad: 1, gap: 1000 },
  medal: { ms: 60, style: ImpactStyle.Medium, pad: 0.5, gap: 500 },
};

const NATIVE = Capacitor.isNativePlatform();
const last: Partial<Record<Buzz | "kick", number>> = {};

/** Counted while testing: how many vibrations of each kind were asked for. */
export const buzzLog: Partial<Record<Buzz | "kick", number>> = {};

function firmer(style: ImpactStyle): ImpactStyle {
  return style === ImpactStyle.Light ? ImpactStyle.Medium : ImpactStyle.Heavy;
}

/** The iPhone app's own small plugin (GunKick in AppDelegate.swift): a tap of an exact strength. */
const GunKick = registerPlugin<{ play(kick: { feel: string; strength: number }): Promise<void> }>("GunKick");
const IOS = Capacitor.getPlatform() === "ios";

/**
 * How each kind of gun feels in the hand: "soft" (a dull push), "light", "medium", "heavy" or
 * "rigid" (a dry click), and how strong, 0 to 1. Best guesses to tune. Fast guns are faint on
 * purpose: they are felt up to 16 times a second.
 */
const KICKS: Record<GunFn, [string, number]> = {
  knife: ["soft", 0.4], bowArrow: ["soft", 0.5], grenade: ["soft", 0.5],
  machineGun: ["rigid", 0.4], mac10: ["rigid", 0.35], sniperGun: ["heavy", 0.7],
  shotGun: ["medium", 0.7], doubleShotGun: ["heavy", 0.75], shotGunRockets: ["medium", 0.75],
  grenadeLauncher: ["medium", 0.6], RPG: ["medium", 0.65], rocketLauncher: ["heavy", 0.7],
  seekerLauncher: ["heavy", 0.65], drunkenLauncher: ["heavy", 0.65], guidedLauncher: ["heavy", 0.65],
  flakCannon: ["heavy", 0.75], flameThrower: ["soft", 0.3], sparkPlug: ["rigid", 0.5],
  gooGun: ["soft", 0.55], bladerang: ["medium", 0.55], laserGun: ["rigid", 0.4],
  laserShotGun: ["rigid", 0.65], railGun: ["heavy", 0.85], anytime: ["heavy", 0.75],
  airStrike: ["light", 0.5], taser: ["rigid", 0.55], soundwaave: ["soft", 0.55],
  aBombLauncher: ["heavy", 0.9], blackHoleGenerator: ["heavy", 0.9],
};
/** The ChainGun shares the machine gun's shot but fires at twice the rate. */
const FASTEST = 2;

/** The player's own gun has just fired. `reload` is its reload time in the original's frames. */
export function gunKick(gun: GunFn, reload: number): void {
  const setting = session.stats.vibration;
  if (setting < 1) return;
  const now = performance.now();
  // iPhones can play a tap for every shot. Elsewhere one runs into the next, so leave a gap.
  if (now - (last.kick ?? -Infinity) < (IOS ? 30 : 90)) return;
  last.kick = now;
  buzzLog.kick = (buzzLog.kick ?? 0) + 1;

  const [feel, base] = KICKS[gun];
  const strength = Math.min(1, base * (reload <= FASTEST ? 0.8 : 1) * (setting > 1 ? 1.4 : 1));
  if (rumble(strength * 0.5, 60)) return; // a controller in use shakes instead of the phone
  if (IOS) {
    void GunKick.play({ feel, strength }).catch(() => undefined);
    return;
  }
  if (NATIVE) {
    void Haptics.impact({ style: strength > 0.8 ? ImpactStyle.Medium : ImpactStyle.Light }).catch(() => undefined);
    return;
  }
  shake(Math.round(6 + strength * 14));
}

export function buzz(kind: Buzz): void {
  const shape = SHAPES[kind];
  if (session.stats.vibration < 1) return;
  const now = performance.now();
  if (now - (last[kind] ?? -Infinity) < shape.gap) return;
  last[kind] = now;
  buzzLog[kind] = (buzzLog[kind] ?? 0) + 1;

  // A controller in use shakes instead of the phone.
  if (rumble(shape.pad, Math.max(60, shape.ms))) return;

  if (NATIVE) {
    if (kind === "death") void Haptics.vibrate({ duration: shape.ms }).catch(() => undefined);
    else if (kind === "medal") void Haptics.notification({ type: NotificationType.Success }).catch(() => undefined);
    else void Haptics.impact({ style: session.stats.vibration > 1 ? firmer(shape.style) : shape.style }).catch(() => undefined);
    return;
  }
  shake(shape.ms);
}

/** Browsers. */
function shake(ms: number): void {
  try {
    // Browsers refuse (and complain) until the page has been tapped once.
    if (navigator.userActivation?.hasBeenActive === false) return;
    navigator.vibrate?.(ms);
  } catch {
    // no vibration on this device or browser
  }
}
