import { Capacitor } from "@capacitor/core";
import { Preferences } from "@capacitor/preferences";
import { type Result, type Tally, prune } from "./game/records";
import { type Stats, countRun, newPlayer, resetSurvival } from "./game/stats";
import { LEVEL_IDS } from "./levels";

// Saving. The original kept player profiles in a Flash SharedObject called "heliattack3";
// this keeps one profile under the same name.
//
// Where it is kept depends on how the game is running:
// - in a browser (the test server): the browser's local storage, as before;
// - as an installed iPhone or Android app: the app's own settings storage (Capacitor
//   Preferences), because phones may clear a web view's local storage when space is short.

// (Kept through the change of name in December 2026, so that nobody's progress is lost.)
const KEY = "heliattack3";
/** The save as it was when the game last started: used if the main one cannot be read. */
const BACKUP = "heliattack3_backup";
/** How the last starts of the game went, kept apart from the player's progress. */
const START = "heliattack3_start";
const VERSION = 1;

/** True when running inside the packaged iPhone or Android app. */
const NATIVE = Capacitor.isNativePlatform();

/** The player's profile for this run of the app. */
export const session: { stats: Stats; saving: boolean } = {
  stats: newPlayer("Player"),
  /** False in developer test modes (for example "?allguns"), so they never overwrite the save. */
  saving: true,
};

// JSON has no Infinity (unlimited ammo), so it is written as a marker string.
const INF = "__inf__";

function encode(_key: string, value: unknown): unknown {
  return value === Number.POSITIVE_INFINITY ? INF : value;
}

function decode(_key: string, value: unknown): unknown {
  return value === INF ? Number.POSITIVE_INFINITY : value;
}

function readLocal(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null; // storage blocked
  }
}

/** A number from a save, kept within limits; anything else becomes `otherwise`. */
function num(v: unknown, otherwise: number, min = 0, max = Number.MAX_SAFE_INTEGER): number {
  return typeof v === "number" && Number.isFinite(v) ? Math.max(min, Math.min(max, v)) : otherwise;
}

/** The entries of a saved list of numbers by name (medals, counters) that really are numbers. */
function numbers(v: unknown): Record<string, number> {
  const out: Record<string, number> = {};
  if (!v || typeof v !== "object") return out;
  for (const [k, n] of Object.entries(v)) if (typeof n === "number" && Number.isFinite(n)) out[k] = n;
  return out;
}

const isLevel = (v: unknown): v is string => (LEVEL_IDS as readonly unknown[]).includes(v);
const text = (v: unknown, otherwise: string, max: number): string => (typeof v === "string" ? v.slice(0, max) : otherwise);

/** The results that can be read; one that is missing its level or makes no sense is dropped. */
function results(v: unknown, name: string): Result[] {
  if (!Array.isArray(v)) return [];
  const out: Result[] = [];
  for (const r of v as Partial<Result>[]) {
    if (!r || typeof r !== "object" || !isLevel(r.level) || typeof r.id !== "string" || !(num(r.time, 0) > 0)) continue;
    out.push({
      id: r.id.slice(0, 40),
      level: r.level,
      name: text(r.name, name, 12),
      score: num(r.score, 0),
      time: num(r.time, 0),
      real: num(r.real, 0),
      accuracy: num(r.accuracy, -1, -1, 100),
      kills: num(r.kills, 0),
      health: num(r.health, 0, 0, 100),
      flawless: r.flawless === true,
      fresh: r.fresh === true,
      cleared: r.cleared === true,
      at: num(r.at, 0),
      rules: num(r.rules, 1),
    });
  }
  return prune(out);
}

function tallies(v: unknown): Record<string, Tally> {
  const out: Record<string, Tally> = {};
  if (!v || typeof v !== "object") return out;
  for (const [k, t] of Object.entries(v as Record<string, Partial<Tally> | null>)) {
    if (isLevel(k) && t && typeof t === "object") out[k] = { tries: num(t.tries, 0), clears: num(t.clears, 0) };
  }
  return out;
}

/**
 * Build a profile from a saved one, taking only what makes sense. A save can be damaged (a
 * phone that loses power while writing) or come from an older version, and one bad value
 * used to be enough to stop every level from starting, for good.
 */
function repair(saved: Partial<Stats>, fresh: Stats): Stats {
  const stats: Stats = { ...fresh };
  const to = stats as unknown as Record<string, unknown>;
  // Plain values: kept when they are the kind of thing the game expects there.
  for (const [k, v] of Object.entries(fresh)) {
    const s = (saved as Record<string, unknown>)[k];
    if (typeof v === "number") to[k] = num(s, v);
    else if (typeof v === "boolean" && typeof s === "boolean") to[k] = s;
  }
  stats.name = typeof saved.name === "string" && saved.name.trim() ? saved.name.slice(0, 12) : fresh.name;

  stats.guns = fresh.guns.map((g, i) => {
    const s = Array.isArray(saved.guns) ? saved.guns[i] : null;
    if (!s || typeof s !== "object") return { ...g };
    return {
      unlocked: g.unlocked || s.unlocked === true,
      shotsfired: num(s.shotsfired, 0),
      ammo: s.ammo === Number.POSITIVE_INFINITY ? s.ammo : num(s.ammo, g.ammo),
    };
  });
  stats.levels = fresh.levels.map((v, i) => v || (Array.isArray(saved.levels) && saved.levels[i] === true));
  // Saves from before "beaten" existed: a level counts as beaten if the one after it is open.
  const last = fresh.levels.length - 1;
  stats.beaten = fresh.beaten.map((_, i) =>
    Array.isArray(saved.beaten) ? Boolean(saved.beaten[i]) : i < last && Boolean(stats.levels[i + 1]),
  );
  stats.scores = (Array.isArray(saved.scores) ? saved.scores : [])
    .filter((e) => e && typeof e === "object" && num(e.score, 0) > 0)
    .map((e) => ({
      id: text(e.id, "", 40), at: num(e.at, 0), level: isLevel(e.level) ? e.level : "",
      name: text(e.name, stats.name, 12), score: e.score, time: num(e.time, 0),
    }))
    .sort((x, y) => y.score - x.score)
    .slice(0, 10);
  stats.results = results(saved.results, stats.name);
  stats.tallies = tallies(saved.tallies);
  stats.medals = numbers(saved.medals);
  stats.counters = numbers(saved.counters);
  stats.purchases = Array.isArray(saved.purchases)
    ? saved.purchases.filter((p) => typeof p === "string").slice(-100)
    : [];

  // Choices with a fixed range.
  stats.level = Math.trunc(num(stats.level, 0, 0, last));
  while (stats.level > 0 && !stats.levels[stats.level]) stats.level--;
  stats.cgun = Math.trunc(num(stats.cgun, fresh.cgun, 0, fresh.guns.length - 1));
  if (!(stats.guns[stats.cgun].ammo > 0)) stats.cgun = fresh.cgun;
  stats.ctimemode = Math.trunc(num(stats.ctimemode, 0, 0, 2));
  stats.vibration = Math.trunc(num(stats.vibration, fresh.vibration, 0, 2));
  stats.musicVolume = num(stats.musicVolume, 100, 0, 100);
  stats.soundVolume = num(stats.soundVolume, 100, 0, 100);
  stats.touchSize = num(stats.touchSize, 100, 70, 150);
  stats.touchOpacity = num(stats.touchOpacity, 100, 30, 100);
  stats.touchFire = num(stats.touchFire, 60, 30, 95);
  return stats;
}

/** The profile inside a saved text, or null if it cannot be read. */
function parseSave(raw: string | null): Partial<Stats> | null {
  if (!raw) return null;
  try {
    const data = JSON.parse(raw, decode) as { version?: number; stats?: Partial<Stats> } | null;
    if (!data || data.version !== VERSION || !data.stats || typeof data.stats !== "object") return null;
    return data.stats;
  } catch {
    return null;
  }
}

/**
 * Make a saved profile the current one; null starts fresh.
 * Returns true if loading changed something that should be written back straight away.
 */
function applySaved(saved: Partial<Stats> | null): boolean {
  const fresh = newPlayer("Player");
  resetSurvival(fresh);
  fresh.gamesplayed = 0;
  session.stats = fresh;
  if (!saved) return false;

  const stats = repair(saved, fresh);
  // A save from before the volume sliders: carry the old on/off switches over, and
  // switch on the effects that did not exist yet (weather and lens flares).
  if (saved.musicVolume === undefined) {
    stats.musicVolume = saved.drawmusic === false ? 0 : 100;
    stats.soundVolume = saved.drawsound === false ? 0 : 100;
    stats.drawcoronas = true;
    stats.drawenvironment = true;
  }
  stats.drawmusic = stats.musicVolume > 0;
  stats.drawsound = stats.soundVolume > 0;
  stats.timesplayed = num(saved.timesplayed, 0) + 1;
  // Earlier builds had a "game quality" choice that could switch effects off.
  // It is gone, so a save that used it goes back to everything on.
  const quality = (saved as { quality?: unknown }).quality;
  if (typeof quality === "number" && quality < 2) {
    stats.drawbg = stats.drawparticles = stats.drawbrass = stats.drawenvironment = true;
  }
  // The game was closed in the middle of a level (the phone cleared it away, or it
  // crashed). A level cannot be picked up again, so that game ended there: its score
  // counts, as quitting from the pause menu does. (Not in the original.)
  const interrupted = Boolean(saved.inLevel);
  stats.inLevel = false;
  if (interrupted) countRun(stats);
  session.stats = stats;
  return interrupted;
}

async function read(key: string): Promise<string | null> {
  if (NATIVE) {
    try {
      const v = (await Preferences.get({ key })).value;
      if (v) return v;
    } catch {
      // fall through to the web view's own storage
    }
  }
  return readLocal(key);
}

/** Load the saved profile, or start a fresh one. Call once at start-up and wait for it. */
export async function loadSession(): Promise<void> {
  const raw = await read(KEY);
  let saved = parseSave(raw);
  // The last save that could be read is kept as a second copy, in case this one cannot be.
  if (saved && raw) write(BACKUP, raw);
  else saved = parseSave(await read(BACKUP));
  // An interrupted game has just been counted: write that down so it is not counted again.
  if (applySaved(saved)) saveSession();
}

function write(key: string, text: string): void {
  if (NATIVE) {
    // Handed to the phone to write; nothing in the game waits for it.
    void Preferences.set({ key, value: text }).catch(() => undefined);
    return;
  }
  try {
    window.localStorage.setItem(key, text);
  } catch {
    // Storage full or unavailable: the game still works, progress just isn't kept.
  }
}

/** Starts in a row that never got going, and the largest picture size this phone may use (main.ts). */
export interface StartRecord {
  tries: number;
  max: number;
}

export async function readStart(): Promise<StartRecord> {
  let saved: Partial<StartRecord> | null = null;
  try {
    saved = JSON.parse((await read(START)) ?? "null") as Partial<StartRecord> | null;
  } catch {
    // damaged: start counting again
  }
  return { tries: Math.floor(num(saved?.tries, 0, 0, 99)), max: Math.floor(num(saved?.max, 5, 2, 5)) };
}

/** Wait for this before doing anything that might kill the page. */
export async function writeStart(record: StartRecord): Promise<void> {
  const text = JSON.stringify(record);
  if (NATIVE) await Preferences.set({ key: START, value: text }).catch(() => undefined);
  else write(START, text);
}

/** Write the profile to storage (the original's so.flush()). */
export function saveSession(): void {
  if (!session.saving) return;
  let text: string;
  try {
    text = JSON.stringify({ version: VERSION, stats: session.stats }, encode);
  } catch {
    return;
  }
  write(KEY, text);
}

/**
 * Erase all progress and start a fresh profile. The full game is kept: the player paid for it.
 */
export function eraseSession(): void {
  const old = session.stats;
  const keep = {
    fullGame: old.fullGame,
    purchases: old.purchases.slice(),
  };
  for (const key of [KEY, BACKUP]) {
    if (NATIVE) void Preferences.remove({ key }).catch(() => undefined);
    try {
      window.localStorage.removeItem(key);
    } catch {
      // nothing to erase
    }
  }
  applySaved(null);
  const s = session.stats;
  s.fullGame = keep.fullGame;
  s.purchases = keep.purchases;
  saveSession();
}
