import { GUNS_GREN } from "../consts";
import { guns } from "../data/guns";
import { LEVEL_IDS, levels } from "../levels";
import { type Result, type Tally, newId } from "./records";

/** One finished game, in the high-score list. Like a Result (records.ts), a row a server could take as it is. */
export interface Run {
  /** Empty, 0 and "" in games finished before these were kept. */
  id: string;
  at: number;
  /** The level it ended on, from LEVEL_IDS. */
  level: string;
  name: string;
  score: number;
  time: number;
}

/** The saved player profile (the original's newPlayer()). */
export interface Stats {
  name: string;
  score: number;
  level: number;

  drawbg: boolean;
  drawenvironment: boolean;
  drawbrass: boolean;
  drawparticles: boolean;
  drawsound: boolean;
  drawmusic: boolean;
  drawhealthbar: boolean;
  drawpoints: boolean;
  drawweaponnames: boolean;
  drawcoronas: boolean;
  /** Arrows at the screen's edge toward flying enemies out of view (not in the original). */
  drawarrows: boolean;
  weaponswitch: boolean;

  guns: { unlocked: boolean; shotsfired: number; ammo: number }[];
  levels: boolean[];
  cgun: number;
  ctimemode: number;

  shotshit: number;
  gamesplayed: number;
  totalenemies: number;
  totalhelis: number;
  totaltime: number;
  totalscore: number;
  highscore: number;
  currentGame: boolean;
  gametime: number;
  timesplayed: number;
  besttime: number;
  worsttime: number;
  /** False until the player has been through the name screen. */
  named: boolean;
  /** The best ten finished games on this device, best first. */
  scores: Run[];
  /** The best results on each level (records.ts). */
  results: Result[];
  /** How often each level was started and finished, by its id. */
  tallies: Record<string, Tally>;

  // ----- settings added for phones (not in the original) -----
  /** Volumes, 0 to 100. drawmusic / drawsound (the original's switches) follow them: on above 0. */
  musicVolume: number;
  soundVolume: number;
  /** The mute button: silence, whatever the volumes say. */
  muted: boolean;
  /** Vibration: 0 off, 1 on, 2 the same but firmer. */
  vibration: number;
  /** On-screen controls: size and visibility in percent. */
  touchSize: number;
  touchOpacity: number;
  /** How far the aim stick is pushed before it fires, in percent of its travel. */
  touchFire: number;
  /** Swap the sides of the two sticks and their buttons (for left-handed players). */
  touchSwap: boolean;

  // ----- medals (see game/medals.ts) -----
  /** Medals earned: id -> when (milliseconds since 1970). */
  medals: Record<string, number>;
  /** The running totals medals are measured from. */
  counters: Record<string, number>;

  /** Levels finished by playing them (medals use this). */
  beaten: boolean[];

  /**
   * True from the start of a level until it is finished, lost or quit. A save that still has
   * it set was written by a game that was closed in the middle of a level (see save.ts).
   */
  inLevel: boolean;

  // ----- the purchase (see fullgame.ts and shop.ts) -----
  /** The "full game" purchase: every level after the free ones. */
  fullGame: boolean;
  /** Store transaction ids already seen (a record of the purchase). */
  purchases: string[];
}

export function newPlayer(name: string): Stats {
  return {
    name,
    score: 0,
    level: 0,
    drawbg: true,
    drawenvironment: true,
    drawbrass: true,
    drawparticles: true,
    drawsound: true,
    drawmusic: true,
    drawhealthbar: true,
    drawpoints: true,
    drawweaponnames: true,
    // The original shipped with lens flares off (they were slow in Flash); here they are on.
    drawcoronas: true,
    drawarrows: true,
    weaponswitch: false,
    guns: guns.map((g) => ({ unlocked: g.unlocked, shotsfired: 0, ammo: 0 })),
    levels: levels.map((_, i) => i === 0),
    cgun: 2,
    ctimemode: 0,
    shotshit: 0,
    gamesplayed: 0,
    totalenemies: 0,
    totalhelis: 0,
    totaltime: 0,
    totalscore: 0,
    highscore: 0,
    currentGame: false,
    gametime: 0,
    timesplayed: 1,
    besttime: 0,
    worsttime: 0,
    named: false,
    scores: [],
    results: [],
    tallies: {},
    musicVolume: 100,
    soundVolume: 100,
    muted: false,
    vibration: 1,
    touchSize: 100,
    touchOpacity: 100,
    touchFire: 60,
    touchSwap: false,
    medals: {},
    counters: {},
    beaten: levels.map(() => false),
    inLevel: false,
    fullGame: false,
    purchases: [],
  };
}

/** Add a finished game to the high-score list. */
export function recordScore(stats: Stats): void {
  if (stats.score <= 0) return;
  stats.scores.push({
    id: newId(), at: Date.now(), level: LEVEL_IDS[stats.level] ?? "", name: stats.name, score: stats.score, time: stats.gametime,
  });
  stats.scores.sort((a, b) => b.score - a.score);
  stats.scores.length = Math.min(stats.scores.length, 10);
}

/** Count a game that has ended into the totals and the high scores, as quitting does. */
export function countRun(stats: Stats): void {
  stats.totalscore += stats.score;
  if (stats.highscore < stats.score) stats.highscore = stats.score;
  stats.totaltime += stats.gametime;
  if (stats.besttime < stats.gametime) stats.besttime = stats.gametime;
  recordScore(stats);
}

/**
 * End a game between two levels and count its score. (Not in the original, which had no
 * way to leave a game there: used by "new game" and at the end of the free levels.)
 */
export function closeRun(stats: Stats): void {
  if (!stats.currentGame) return;
  stats.currentGame = false;
  countRun(stats);
}

/**
 * Port of resetSurvival(): what the original did when a new game started.
 * Starts at the furthest unlocked level with the Pistol, Knife and a clip of grenades.
 */
export function resetSurvival(stats: Stats): void {
  stats.score = 0;
  stats.level = 0;
  for (let i = 0; i < stats.levels.length; i++) {
    if (stats.levels[i]) stats.level = i;
  }
  stats.gametime = 0;
  stats.gamesplayed++;
  stats.currentGame = false;
  stats.counters.run = 0; // levels cleared in this game (for the medals)
  for (let i = 0; i < guns.length; i++) stats.guns[i].ammo = 0;
  const INF = Number.POSITIVE_INFINITY;
  stats.guns[0].ammo = INF;
  stats.guns[1].ammo = INF;
  stats.guns[2].ammo = INF;
  stats.guns[3].ammo = INF;
  stats.guns[GUNS_GREN].ammo = guns[GUNS_GREN].clip;
  stats.cgun = 3;
}
