import { LEVEL_IDS } from "../levels";
import type { Stats } from "./stats";

// The player's best results on each level (not in the original, which only ranked whole games).
//
// Kept the way a worldwide list will need them (docs/worldwide-scores.md): a flat list of
// results, each one complete in itself, like the rows of a database table. "Best score on
// Zone 1-1" is worked out from the list, never stored on its own, so the same rows can later be
// sent to a server and ranked there by the same rules. Rows are never changed once written.

/** One finished level, or one visit to Zone X (which has no end). */
export interface Result {
  /** Unique, so that a server can tell a result it already has. */
  id: string;
  /** From LEVEL_IDS: never the level's number or its shown name, which may change. */
  level: string;
  /** The player's name at the time. */
  name: string;
  /** Earned in this level: health bonus included, medal bonuses not (those come only once). Shown x 100. */
  score: number;
  /** On the game's own clock, which slows down with the time powers, in ticks of 1/32 s. The one shown. */
  time: number;
  /** The same in real time. */
  real: number;
  /** Bullets that hit, in percent; -1 if none were fired. */
  accuracy: number;
  /** Enemies destroyed. */
  kills: number;
  /** Health left at the end, in percent. */
  health: number;
  /** No health was lost. */
  flawless: boolean;
  /** The game began on this level, with only the starting weapons. */
  fresh: boolean;
  /** Finished. False only for Zone X. */
  cleared: boolean;
  /** When, in milliseconds since 1970. */
  at: number;
  /** RULES at the time. */
  rules: number;
}

/** How often a level was started and finished. */
export interface Tally {
  tries: number;
  clears: number;
}

/** Raise this when a change makes new scores or times unfair to compare with older ones. */
export const RULES = 1;

/** Results kept for each level: this many of the best scores and as many of the best times. */
export const KEEP = 5;

export type Ranking = "score" | "time";

/** A level's results, best first. Only a finished level has a time worth ranking. */
export function ranked(results: Result[], level: string, by: Ranking): Result[] {
  const rows = results.filter((r) => r.level === level && (by === "score" || r.cleared));
  // Equal scores: the faster one first. Equal times: the higher score. Then whoever was first.
  return rows.sort((a, b) =>
    by === "score" ? b.score - a.score || a.time - b.time || a.at - b.at : a.time - b.time || b.score - a.score || a.at - b.at,
  );
}

/** Keep only the results that are among the best of their level. */
export function prune(results: Result[]): Result[] {
  const keep = new Set<Result>();
  for (const level of LEVEL_IDS) {
    for (const by of ["score", "time"] as const) {
      for (const r of ranked(results, level, by).slice(0, KEEP)) keep.add(r);
    }
  }
  return results.filter((r) => keep.has(r));
}

export function newId(): string {
  // (randomUUID is missing on pages served without https, such as the test server seen from a phone)
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");
}

export function tally(stats: Stats, level: string): Tally {
  return (stats.tallies[level] ??= { tries: 0, clears: 0 });
}

/** Add a result. Says whether it beat an earlier best score or time (a first result beats nothing). */
export function addResult(stats: Stats, r: Omit<Result, "id" | "name" | "at" | "rules">): Record<Ranking, boolean> {
  const beats = (by: Ranking): boolean => {
    const best = ranked(stats.results, r.level, by)[0];
    if (!best) return false;
    return by === "score" ? r.score > best.score : r.cleared && r.time < best.time;
  };
  const news = { score: beats("score"), time: beats("time") };
  stats.results = prune([...stats.results, { ...r, id: newId(), name: stats.name, at: Date.now(), rules: RULES }]);
  return news;
}
