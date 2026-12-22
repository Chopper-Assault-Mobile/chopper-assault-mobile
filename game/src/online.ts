import { medalPoints } from "./game/medals";
import type { Stats } from "./game/stats";

// Online leaderboards and medals: Apple Game Center and Google Play Games.
//
// NOT CONNECTED YET. Both services need the developer accounts and an app record in each
// store before anything can be sent, so for now the game only keeps everything on the
// device: the high-score table (stats.scores), the medals (stats.medals) and the numbers
// below. When the accounts exist, syncOnline() is the one place that has to learn to
// send them; the game already calls it at the right moments.
//
// The ids here are the ones to create in App Store Connect and Google Play Console
// for this game. Every value is "bigger is better".

export const LEADERBOARDS = {
  high_score: "Best score in one game",
  helicopters: "Helicopters destroyed, all time",
  zone_x: "Helicopters destroyed in one visit to Zone X",
  medal_points: "Medal points",
} as const;

export type Board = keyof typeof LEADERBOARDS;

/** The numbers each leaderboard would show for this player. */
export function leaderboardValues(stats: Stats): Record<Board, number> {
  return {
    high_score: stats.highscore * 100, // the score as shown on screen
    helicopters: stats.totalhelis,
    zone_x: stats.counters.zoneX ?? 0,
    medal_points: medalPoints(stats),
  };
}

/**
 * Send the player's best scores and earned medals to the phone's game service.
 * Called when a game ends and when a medal is earned. Does nothing until a service is connected.
 */
export function syncOnline(_stats: Stats): void {
  // Nothing to send to yet.
}
