// Constants carried over from the original Heli Attack 3 source.

/** Tile size in pixels. */
export const TW = 32;
export const TH = 32;

/** Width of the original's screen. The camera and the level limits still work with this. */
export const ORIG_SPW = 448;

/**
 * Screen size. The height is the original's. The width is the original's 448 or, on screens
 * wider than that shape, as much as fills them (setViewShape). The original view stays in the
 * middle, exactly where it was, and VIEW_PAD more pixels of the level show on each side.
 */
export let SPW = ORIG_SPW;
export const SPH = 320;
export let VIEW_PAD = 0;

/** Screen size in tiles (rounded up). */
export let STW = Math.ceil(SPW / TW); // 14 at the original width
export const STH = Math.ceil(SPH / TH); // 10

/** Widest view allowed, as width / height (the longest phones are about 2.33). */
const WIDEST = 2.34;

/** Choose the view's width for a screen of this shape (width / height). Call once, before the game starts. */
export function setViewShape(shape: number): void {
  const w = SPH * Math.min(WIDEST, Number.isFinite(shape) ? shape : 0);
  SPW = Math.max(ORIG_SPW, Math.round(w / 2) * 2);
  STW = Math.ceil(SPW / TW);
  VIEW_PAD = (SPW - ORIG_SPW) / 2;
}

/** The original ran its logic at 32 frames per second. */
export const FRAME_RATE = 32;

// Tile collision flags
export const UP = 1;
export const DOWN = 2;
export const LEFT = 4;
export const RIGHT = 8;
export const SLIDE = 16;
export const CLIMB = 32;
export const ANGLEUP = 64;
export const ANGLEDOWN = 128;
export const SOFTANGLEUPSTART = 256;
export const SOFTANGLEUPEND = 512;
export const SOFTANGLEDOWNSTART = 1024;
export const SOFTANGLEDOWNEND = 2048;
export const BREAKABLE = 4096;
export const FALLTHROUGH = 8192;
export const PUSHUP = 16384;

// Entity types
export const PLAYERSTART = 1;
export const ENEMY = 2;
export const HELISPAWNER = 4;
export const TARGETSPAWNER = 8;
export const TARGET = 16;
export const HELPER = 32;
export const BUTTON = 64;
export const LEVELFLAG = 128;
export const ENEMYSPAWNER = 256;
export const PICKUP = 512;

// Player start properties
export const AIRDROP = 16;
export const TRAINING = 32;

// Enemy types (an ENEMY entity's parameter)
export const ENEMY_WALKER = 1;
export const ENEMY_DRONE = 2;
export const ENEMY_SNIPER = 4;
export const ENEMY_HELI = 8;
export const ENEMY_HELI2 = 16;
export const ENEMY_HELI3 = 32;
export const ENEMY_CRITTER = 64;
export const ENEMY_DROPITEM = 128;

// Power-ups
export const POWERUP_TIMESINK = 1;
export const POWERUP_INVULNERABLE = 2;
export const POWERUP_TRIDAMAGE = 4;

/** Killing an enemy during a HyperJump gives [gun index, bullets]. */
export const GUNS_HYPER: [number, number] = [4, 25];

// Helper flags
export const HELPER_HIDDEN = 1;
export const HELPER_ONCE = 2;

// Level environments
export const ENVIRONMENT_SNOW = 1;
export const ENVIRONMENT_LEAF = 2;

/** Index of the hand grenade in the gun list. */
export const GUNS_GREN = 2;

/** The lettering of everything drawn in the game itself: the menus' small print (see style.css). */
export const GAME_FONT = '"HA3 Digits", "Pixelify Sans", monospace';

/**
 * Text for that lettering. It joins "fi" and "fl" into one letter that reads as an A
 * ("InAnite", "RiAe"), so an invisible joint keeps them apart. (style.css does it for the menus.)
 */
export function apart(text: string): string {
  return text.replace(/f(?=[fil])/g, "f\u200c");
}

/** Draw order, back to front (matches the original clip stacking). */
export const DEPTH = {
  SBG: 0,
  BG: 10,
  UNDERGAME: 20,
  TILES: 30,
  GAME: 40,
  OVERGAME: 50,
  ENVIRONMENT: 60,
  FLASH: 90,
  HUD: 100,
} as const;

export const PI180 = Math.PI / 180;

/** ActionScript's random(n): an integer from 0 to n-1 (0 when n <= 0). */
export function random(n: number): number {
  if (n <= 0) return 0;
  return Math.floor(Math.random() * n);
}

/** ActionScript's int(): truncate toward zero. */
export function int(n: number): number {
  return n < 0 ? Math.ceil(n) : Math.floor(n);
}
