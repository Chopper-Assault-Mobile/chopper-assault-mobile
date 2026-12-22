import { session } from "./save";

// The full game. Not in the original, which was a free web game.
//
// The download is free. The Training Zone and Zone 1 are free for ever, with no adverts
// and no limit on tries. One purchase, the "full game" (shop.ts), opens every level after
// them for good. Nothing else is sold.
//
// Levels are still opened one at a time by playing, exactly as in the original. This only
// adds a second lock on the levels after the free ones, and only where the full game is
// sold (shop.ts decides): on a copy of the game that sells nothing, every level is free.

/** The last free level: Zone 1-4. Every level after it belongs to the full game. TUNE. */
export const LAST_FREE_LEVEL = 4;

/** Set by shop.ts: true only on a copy of the game that sells the full game. */
let sold = false;

export function setFullGameSold(on: boolean): void {
  sold = on;
}

/** True when the full game is sold here (whether or not this player has bought it). */
export function fullGameSold(): boolean {
  return sold;
}

/** True when this player may play every level: they bought it, or nothing is sold here. */
export function hasFullGame(): boolean {
  return !sold || session.stats.fullGame;
}

/** True when the level belongs to the full game and this player does not have it. */
export function levelLocked(level: number): boolean {
  return level > LAST_FREE_LEVEL && !hasFullGame();
}
