import { FRAME_RATE, GUNS_GREN } from "../consts";
import { guns } from "../data/guns";
import type { Stats } from "./stats";

// Medals (achievements). Not in the original.
//
// Every medal is a number measured during play and a target for it. The numbers live in
// the saved profile: either statistics the original already kept (helicopters destroyed,
// shots fired...) or `stats.counters`, which the game adds to as things happen (see the
// calls to bump() and raise() in GameScene, Player, enemies and items).
//
// Earning a medal is worth points: bronze 10, silver 25, gold 45 (960 in all). The points add
// up to the player's rank, and each medal also adds its points x 100 to the score of the game
// being played (so a gold medal earned mid-level is +4,500 on the score shown).
// Apple Game Center allows at most 100 points per achievement and 1,000 per game; Google Play
// Games wants multiples of 5 from 5 to 200, and 2,000 per game. These fit both unchanged.
// (Checked 2026-11-29.)

export type Tier = "bronze" | "silver" | "gold";

export const TIER_POINTS: Record<Tier, number> = { bronze: 10, silver: 25, gold: 45 };

export interface Medal {
  id: string;
  tier: Tier;
  name: string;
  /** What to do, in a sentence. */
  text: string;
  target: number;
  /** The measured number today. `score` is the score of the game in progress, if any. */
  value(s: Stats, score: number): number;
  /** How to print the number (the score is shown x 100, as everywhere in the game). */
  show?(n: number): string;
}

// ------------------------------------------------------------------ counters

export function count(s: Stats, key: string): number {
  return s.counters[key] ?? 0;
}

/** Add to a running total. */
export function bump(s: Stats, key: string, n = 1): void {
  s.counters[key] = (s.counters[key] ?? 0) + n;
}

/** Keep the best value seen. */
export function raise(s: Stats, key: string, value: number): void {
  if (value > (s.counters[key] ?? 0)) s.counters[key] = value;
}

// ------------------------------------------------------------------ measures

const unlockedGuns = (s: Stats): number => s.guns.filter((g) => g.unlocked).length;
const shotsFired = (s: Stats): number => s.guns.reduce((n, g) => n + g.shotsfired, 0);
const bestScore = (s: Stats, score: number): number => Math.max(s.highscore, score);
const points = (n: number): string => (Math.trunc(n) * 100).toLocaleString("en-US");
const bits = (n: number): number => (n & 1) + ((n >> 1) & 1) + ((n >> 2) & 1);

/** Levels of a zone beaten by playing them. */
function cleared(s: Stats, first: number, last: number): number {
  let n = 0;
  for (let i = first; i <= last; i++) if (s.beaten[i]) n++;
  return n;
}

/** The 40 medals: 16 bronze, 14 silver, 10 gold. */
export const MEDALS: Medal[] = [
  // ----- bronze: the first few hours -----
  { id: "boot_camp", tier: "bronze", name: "Boot Camp", text: "Finish the Training Zone.",
    target: 1, value: (s) => count(s, "training") },
  { id: "first_blood", tier: "bronze", name: "First Blood", text: "Destroy a helicopter.",
    target: 1, value: (s) => s.totalhelis },
  { id: "scrap_dealer", tier: "bronze", name: "Scrap Dealer", text: "Destroy 25 helicopters.",
    target: 25, value: (s) => s.totalhelis },
  { id: "bug_zapper", tier: "bronze", name: "Bug Zapper", text: "Destroy 50 drones, walkers and other small enemies.",
    target: 50, value: (s) => s.totalenemies },
  { id: "supply_run", tier: "bronze", name: "Supply Run", text: "Pick up 10 item boxes.",
    target: 10, value: (s) => count(s, "pickups") },
  { id: "power_trip", tier: "bronze", name: "Power Trip", text: "Collect a power-up.",
    target: 1, value: (s) => count(s, "powerups") },
  { id: "lift_off", tier: "bronze", name: "Lift Off", text: "HyperJump 10 times.",
    target: 10, value: (s) => count(s, "hyperjumps") },
  { id: "slow_motion", tier: "bronze", name: "Slow Motion", text: "Spend 30 seconds with a time power switched on.",
    target: 30, value: (s) => Math.floor(count(s, "slowmo") / FRAME_RATE) },
  { id: "demolition", tier: "bronze", name: "Demolition", text: "Break 20 walls.",
    target: 20, value: (s) => count(s, "tiles") },
  { id: "snow_patrol", tier: "bronze", name: "Snow Patrol", text: "Clear all four levels of Zone 1.",
    target: 4, value: (s) => cleared(s, 1, 4) },
  { id: "armed", tier: "bronze", name: "Armed", text: "Unlock 18 weapons (you start with 14).",
    target: 18, value: unlockedGuns },
  { id: "trigger_happy", tier: "bronze", name: "Trigger Happy", text: "Fire 1,000 shots.",
    target: 1000, value: shotsFired },
  { id: "on_target", tier: "bronze", name: "On Target", text: "Land 500 hits.",
    target: 500, value: (s) => s.shotshit },
  { id: "pineapple", tier: "bronze", name: "Pineapple", text: "Throw 50 grenades.",
    target: 50, value: (s) => s.guns[GUNS_GREN].shotsfired },
  { id: "regular", tier: "bronze", name: "Regular", text: "Start 10 games.",
    target: 10, value: (s) => s.counters.games ?? 0 },
  { id: "dust_off", tier: "bronze", name: "Dust Yourself Off", text: "Get shot down 5 times and keep playing.",
    target: 5, value: (s) => count(s, "deaths") },

  // ----- silver: knowing the game -----
  { id: "jungle_fever", tier: "silver", name: "Jungle Fever", text: "Clear all four levels of Zone 2.",
    target: 4, value: (s) => cleared(s, 5, 8) },
  { id: "canyon_run", tier: "silver", name: "Canyon Run", text: "Clear all four levels of Zone 3.",
    target: 4, value: (s) => cleared(s, 9, 12) },
  { id: "ace", tier: "silver", name: "Ace", text: "Destroy 250 helicopters.",
    target: 250, value: (s) => s.totalhelis },
  { id: "exterminator", tier: "silver", name: "Exterminator", text: "Destroy 500 small enemies.",
    target: 500, value: (s) => s.totalenemies },
  { id: "untouchable", tier: "silver", name: "Untouchable", text: "Finish a zone level without losing any health.",
    target: 1, value: (s) => count(s, "flawless") },
  { id: "knife_fight", tier: "silver", name: "Knife to a Gunfight", text: "Destroy a helicopter with the Knife in your hand.",
    target: 1, value: (s) => count(s, "knifeHelis") },
  { id: "robin_hood", tier: "silver", name: "Robin Hood", text: "Destroy 10 helicopters with the Bow & Arrow in your hand.",
    target: 10, value: (s) => count(s, "bowHelis") },
  { id: "death_from_above", tier: "silver", name: "Death From Above", text: "Destroy 10 enemies in the middle of a HyperJump.",
    target: 10, value: (s) => count(s, "hyperKills") },
  { id: "time_lord", tier: "silver", name: "Time Lord", text: "Use all three time powers: TimeDistort, TimeRift and TimeBreak.",
    target: 3, value: (s) => bits(count(s, "timeKinds")) },
  { id: "double_kill", tier: "silver", name: "Double Kill", text: "Destroy 2 enemies within 2 seconds.",
    target: 2, value: (s) => count(s, "multi2") },
  { id: "close_call", tier: "silver", name: "Close Call", text: "Finish a zone level with a tenth of your health or less.",
    target: 1, value: (s) => count(s, "closeCalls") },
  { id: "gunsmith", tier: "silver", name: "Gunsmith", text: "Unlock 25 weapons.",
    target: 25, value: unlockedGuns },
  { id: "high_roller", tier: "silver", name: "High Roller", text: "Score 1,000,000 in one game.",
    target: 10000, value: bestScore, show: points },
  { id: "sharpshooter", tier: "silver", name: "Sharpshooter", text: "Finish a zone level with half your shots hitting (30 shots or more; each pellet counts).",
    target: 50, value: (s) => count(s, "acc30"), show: (n) => `${n}%` },

  // ----- gold: mastery -----
  { id: "mission_complete", tier: "gold", name: "Mission Complete", text: "Clear all three levels of Zone 4.",
    target: 3, value: (s) => cleared(s, 13, 15) },
  { id: "heli_legend", tier: "gold", name: "Heli Legend", text: "Destroy 1,000 helicopters.",
    target: 1000, value: (s) => s.totalhelis },
  { id: "full_arsenal", tier: "gold", name: "Full Arsenal", text: `Unlock all ${guns.length} weapons.`,
    target: guns.length, value: unlockedGuns },
  { id: "one_man_army", tier: "gold", name: "One Man Army", text: "Clear 15 levels in a single game, without being shot down.",
    target: 15, value: (s) => count(s, "runBest") },
  { id: "zone_x", tier: "gold", name: "Zone X", text: "Destroy 10 helicopters in one visit to Zone X.",
    target: 10, value: (s) => count(s, "zoneX") },
  { id: "five_million", tier: "gold", name: "Five Million", text: "Score 5,000,000 in one game.",
    target: 50000, value: bestScore, show: points },
  { id: "sidearm", tier: "gold", name: "Sidearm Specialist", text: "Finish a helicopter level firing nothing but the Pistol.",
    target: 1, value: (s) => count(s, "pistolLevels") },
  { id: "deadeye", tier: "gold", name: "Deadeye", text: "Finish a zone level with three quarters of your shots hitting (50 shots or more; each pellet counts).",
    target: 75, value: (s) => count(s, "acc50"), show: (n) => `${n}%` },
  { id: "triple_kill", tier: "gold", name: "Triple Kill", text: "Destroy 3 enemies within 3 seconds.",
    target: 3, value: (s) => count(s, "multi3") },
  { id: "hero", tier: "gold", name: "Chopper Assault Hero", text: "Earn every other medal.",
    target: 39, value: (s) => MEDALS.filter((m) => m.id !== "hero" && s.medals[m.id]).length },
];

// ------------------------------------------------------------------ earning

export interface Progress {
  value: number;
  target: number;
  done: boolean;
  /** "12 / 25", "350,000 / 1,000,000"... */
  label: string;
}

export function progress(m: Medal, s: Stats, score = 0): Progress {
  const done = Boolean(s.medals[m.id]);
  const value = done ? m.target : Math.max(0, Math.min(m.target, Math.floor(m.value(s, score))));
  const show = m.show ?? ((n: number) => n.toLocaleString("en-US"));
  return { value, target: m.target, done, label: `${show(value)} / ${show(m.target)}` };
}

/**
 * Mark every medal whose target has been reached and return the ones earned just now.
 * The caller rewards them (score bonus, the pop-up, vibration).
 */
export function checkMedals(s: Stats, score = 0): Medal[] {
  const earned: Medal[] = [];
  for (const m of MEDALS) {
    if (s.medals[m.id]) continue;
    if (m.value(s, score) >= m.target) {
      s.medals[m.id] = Date.now();
      earned.push(m);
    }
  }
  return earned;
}

/** Total medal points earned. */
export function medalPoints(s: Stats): number {
  let n = 0;
  for (const m of MEDALS) if (s.medals[m.id]) n += TIER_POINTS[m.tier];
  return n;
}

export const MAX_POINTS = MEDALS.reduce((n, m) => n + TIER_POINTS[m.tier], 0);

/** Ranks by medal points, lowest first. */
export const RANKS: [number, string][] = [
  [0, "Recruit"],
  [40, "Private"],
  [120, "Corporal"],
  [250, "Sergeant"],
  [420, "Lieutenant"],
  [600, "Captain"],
  [780, "Major"],
  [MAX_POINTS, "Chopper Assault Hero"],
];

export function rankOf(pts: number): { name: string; next: number | null; nextName: string | null } {
  let i = 0;
  while (i + 1 < RANKS.length && pts >= RANKS[i + 1][0]) i++;
  const up = RANKS[i + 1];
  return { name: RANKS[i][1], next: up ? up[0] : null, nextName: up ? up[1] : null };
}
