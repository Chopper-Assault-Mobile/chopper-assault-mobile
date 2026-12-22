import raw from "./data/levels.json";

/** A level exactly as stored in the original source (see tools/build_levels.py). */
export interface LevelDef {
  index: number;
  /** Foreground tiles, collision flags, background tiles: run-length strings. */
  d: string;
  c: string;
  b: string;
  /** Entities: "type,x,y,param[,extra...]" separated by "|". */
  e: string;
  /** Tileset name. */
  t: string;
  /** Static background name. */
  bg: string;
  /** Base camera shake and auto-scroll speed. */
  bs: number;
  s: number;
  env: number;
  name: string;
  gunUnlock: number;
  bgm: string;
  mapd: number;
  mapdx: number;
  mapdy: number;
}

export const levels = raw as LevelDef[];

/**
 * Each level's permanent name in saved results and, later, in the worldwide list. Never change or
 * reuse one: old results would move to another level. A new level gets a new one, at its place here.
 */
export const LEVEL_IDS = [
  "training",
  "1-1", "1-2", "1-3", "1-4",
  "2-1", "2-2", "2-3", "2-4",
  "3-1", "3-2", "3-3", "3-4",
  "4-1", "4-2", "4-3",
  "x",
] as const;

/**
 * Port of uncompress(): "w,h,..." where a negative number -n followed by v means
 * "v repeated n times". Returns rows of tile numbers.
 */
export function uncompress(str: string): number[][] {
  const c = str.split(",").map((s) => Number(s));
  const w = c[0];
  const h = c[1];
  const u: number[] = [];
  for (let i = 2; i < c.length; i++) {
    let n = c[i];
    if (n < 0) {
      n *= -1;
      const nm = c[i + 1];
      for (let j = 0; j < n; j++) u.push(nm);
      i++;
    } else {
      u.push(n);
    }
  }
  const a: number[][] = [];
  for (let y = 0; y < h; y++) {
    const row: number[] = new Array(w);
    for (let x = 0; x < w; x++) row[x] = (u[y * w + x] ?? 0) | 0;
    a.push(row);
  }
  return a;
}

/** A line describing the level, built from its enemy wave. */
export function levelGoal(level: number): string {
  if (level === 0) return "Learn to move, shoot and use your time powers. Touch the flag to finish.";
  for (const raw of levels[level].e.split("|")) {
    const e = raw.split(",").map(Number);
    if (!(e[0] & 4)) continue; // the helicopter spawner
    const num = e[4];
    const types = e[5];
    if (num < 0) return "This level does not end. Destroy as many as you can for a high score.";
    const what =
      types & 2 ? "drones" : types & 8 ? "helicopters" : types & 16 ? "bomber helicopters" : "gunships";
    return `Destroy ${num} ${what} to clear the zone.`;
  }
  return "";
}

/** Sprite key of the static background for a level's `bg` name. */
export const BG_KEYS: Record<string, string> = {
  trainingBG: "bg_training",
  snowBG: "bg_snow",
  jungleBG: "bg_jungle",
  canyonBG: "bg_canyon",
};
