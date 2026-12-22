import type Phaser from "phaser";
import { mix } from "./audio";
import { FRAME_RATE, GUNS_GREN } from "./consts";
import { guns } from "./data/guns";
import {
  MAX_POINTS, MEDALS, type Medal, TIER_POINTS, type Tier, bump, checkMedals, medalPoints, progress, rankOf,
} from "./game/medals";
import { KEEP, type Ranking, type Result, ranked } from "./game/records";
import { type Stats, closeRun, newPlayer, resetSurvival } from "./game/stats";
import { pad } from "./gamepad";
import { buzz } from "./haptics";
import { controls, touch } from "./input";
import { LEVEL_IDS, levelGoal, levels } from "./levels";
import { applyMix, onMute, toggleMute } from "./mute";
import { LEADERBOARDS, leaderboardValues, syncOnline } from "./online";
import { PLAYTEST } from "./playtest";
import { GAME_NAME } from "./name";
import { PUBLISHER } from "./publisher";
import { LAST_FREE_LEVEL, fullGameSold, hasFullGame, levelLocked } from "./fullgame";
import { buyFullGame, connectShop, fullGamePrice, restore, storeName } from "./shop";
import { eraseSession, saveSession, session } from "./save";
import type { GameScene } from "./scenes/GameScene";
import type { MenuScene } from "./scenes/MenuScene";
import { applyTouchSettings } from "./touch";

// The menus. They follow the original's screens: a flat colour under the camo-and-halftone
// texture, the logo top left, the screen's name top right, plain lowercase text to tap,
// and "Current Player" bottom left. They are HTML so they stay sharp and easy to tap on
// a phone; see style.css for the look.

let game: Phaser.Game;
let root: HTMLElement;
/** What Escape (or a phone's Back button) does on the current screen. */
let onBack: (() => void) | null = null;

export function initUI(g: Phaser.Game): void {
  game = g;
  root = document.getElementById("ui") as HTMLElement;
  onMute(() => {
    gameScene()?.applyAudio();
    menuScene()?.applyOptions();
    refreshSliders();
  });
  window.addEventListener("keydown", (e) => {
    if (!isOpen()) return;
    const typing = e.target instanceof HTMLInputElement;
    if (e.code === "Escape" || (e.code === "KeyP" && !typing)) {
      e.preventDefault();
      onBack?.();
    }
  });
}

export function isOpen(): boolean {
  return root.classList.contains("open");
}

/**
 * "Back": Android's Back button and a controller's B button. Goes back one menu screen,
 * or pauses the level being played. Returns false when there is nothing to go back to
 * (the first screen), so the app can be put away instead.
 */
export function handleBack(): boolean {
  if (isOpen()) {
    if (!onBack) return false;
    onBack();
    return true;
  }
  if (gameScene()) {
    controls.pauseRequest = true;
    return true;
  }
  return false;
}

// ------------------------------------------------------------------ medal pop-up

const toastQueue: { medal: Medal; bonus: boolean }[] = [];
let toastBusy = false;

function nextToast(): void {
  const next = toastQueue.shift();
  if (!next) {
    toastBusy = false;
    return;
  }
  const m = next.medal;
  toastBusy = true;
  // Several in a row are shown faster.
  const show = toastQueue.length > 0 ? 1500 : 2600;
  let box = document.getElementById("toast");
  if (!box) {
    box = el("div");
    box.id = "toast";
    document.body.append(box);
  }
  const card = el(
    "div",
    "toast-card",
    el("span", `md-disc ${m.tier}`),
    el(
      "div",
      "",
      el("div", "toast-top", `${m.tier} medal earned`),
      el("div", "toast-name", m.name),
      el(
        "div",
        "toast-sub",
        `+${TIER_POINTS[m.tier]} medal points` + (next.bonus ? `   +${TIER_POINTS[m.tier]}00 score` : ""),
      ),
    ),
  );
  box.replaceChildren(card);
  window.setTimeout(() => card.classList.add("out"), show);
  window.setTimeout(() => {
    card.remove();
    nextToast();
  }, show + 400);
}

/**
 * Tell the player a medal was earned. Several at once are shown one after another.
 * `bonus` is false when no score came with it (a medal earned from a menu).
 */
export function showMedalToast(m: Medal, bonus = true): void {
  toastQueue.push({ medal: m, bonus });
  if (!toastBusy) nextToast();
}

/** Medals reached outside a level (for example by a setting): earned without a score bonus. */
function menuMedalCheck(): void {
  if (!session.saving) return;
  const earned = checkMedals(session.stats);
  for (const m of earned) showMedalToast(m, false);
  if (earned.length) {
    buzz("medal");
    saveSession();
  }
}

// ------------------------------------------------------------------ building blocks

type Child = HTMLElement | string | null | false;

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = "", ...children: Child[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  for (const c of children) {
    if (c === null || c === false) continue;
    e.append(c);
  }
  return e;
}

/** A plain-text choice, like the original's menu entries. */
function item(label: string, onClick: () => void, cls = ""): HTMLButtonElement {
  const b = el("button", `m-item ${cls}`.trim(), label);
  b.type = "button";
  b.addEventListener("click", (e) => {
    e.preventDefault();
    onClick();
  });
  return b;
}

function rows(pairs: [string, string | number][]): HTMLDivElement {
  const box = el("div");
  for (const [k, v] of pairs) box.append(el("div", "m-row", el("span", "", k), el("span", "", String(v))));
  return box;
}

function spacer(): HTMLElement {
  return el("div", "spacer");
}

interface Screen {
  /** What the screen is, for screen readers. (The original also wrote it at the top right.) */
  title: string;
  /** Background colour: 1 green, 2 red (game over), 6 grey-green (statistics, weapons). */
  tint?: 1 | 2 | 3 | 6;
  body: Child[];
  /** "tall" for lists and the level select, "center-all" for a column of choices. */
  layout?: "tall" | "center-all";
  /** The row of choices along the bottom. */
  nav?: Child[];
  /** Show the creator's wordmark bottom right (the main menu only, as in the original). */
  back?: (() => void) | null;
  /** For a screen that shows the price or the offer: how to draw it again when the store reports news. */
  onStore?: () => void;
}

/** How to redraw the screen on show when the store reports news; null if it does not show the offer. */
let storeRedraw: (() => void) | null = null;
/** True while a purchase or a restore is waiting for the store's answer. */
let waiting = false;

/** "Free version" or "Full game" after the player's name, where the full game is sold. */
function versionNote(): string {
  if (PLAYTEST) return "   ·   Test version";
  if (!fullGameSold()) return "";
  return hasFullGame() ? "   ·   Full game" : "   ·   Free version";
}

/**
 * The store has told the game something new (the price has loaded, a purchase was given
 * back, a payment that was waiting went through): redraw the screen on show if it has the
 * offer on it. Not while a purchase is waiting; that screen is updated by its own answer.
 */
export function purchasesChanged(): void {
  if (waiting || !storeRedraw || !root.classList.contains("full")) return;
  storeRedraw();
}

/** Show a full-screen menu screen. */
function screen(s: Screen): void {
  const logo = el("img", "m-logo");
  logo.src = "assets/ui/logo.png";
  logo.alt = GAME_NAME;
  root.className = `open full tint-${s.tint ?? 1}`;
  root.ariaLabel = s.title;
  root.style.backgroundImage = 'url("assets/ui/menu_overlay.png")';
  const parts: HTMLElement[] = [
    logo,
    muteButton(),
    el("div", `m-body ${s.layout ?? ""}`.trim(), ...s.body),
    el("div", "m-nav", ...(s.nav ?? [])),
    live(el("div", "m-player"), () => `Current Player: ${session.stats.name}${versionNote()}`),
  ];
  storeRedraw = s.onStore ?? null;
  root.replaceChildren(...parts);
  document.body.classList.add("ui-open");
  onBack = s.back ?? null;
  watchScroll();
}

/** Lists longer than their panel fade out at the bottom, until they are scrolled to the end. */
function watchScroll(): void {
  for (const p of root.querySelectorAll<HTMLElement>(".scroll")) {
    const more = el("div", "more");
    p.append(more);
    const paint = (): void => {
      more.classList.toggle("on", p.scrollHeight - p.scrollTop - p.clientHeight > 6);
    };
    p.addEventListener("scroll", paint, { passive: true });
    // Now, and again when the pictures and fonts in it have settled.
    paint();
    window.setTimeout(paint, 250);
  }
}

/** Keep a line of text up to date once a second for as long as it is on screen. */
function live<T extends HTMLElement>(node: T, text: () => string): T {
  const paint = (): void => {
    const t = text();
    if (node.textContent !== t) node.textContent = t;
  };
  paint();
  const id = window.setInterval(() => {
    if (!node.isConnected) window.clearInterval(id);
    else paint();
  }, 1000);
  return node;
}

/** Sound off and on: on every menu, under the logo or in the corner of the box. */
function muteButton(): HTMLButtonElement {
  const b = el("button", "m-mute plate steel mute", el("span", "face", el("i")));
  b.type = "button";
  b.ariaLabel = "mute";
  b.addEventListener("click", toggleMute);
  return b;
}

/** Show a box over the frozen game (the pause menu and its screens). */
function box(title: string, children: Child[], back: (() => void) | null): void {
  root.className = "open overlay";
  root.style.backgroundImage = "";
  root.replaceChildren(el("div", "m-box", muteButton(), el("div", "m-box-title", title), ...children));
  document.body.classList.add("ui-open");
  onBack = back;
  storeRedraw = null;
  watchScroll();
}

function close(): void {
  root.className = "";
  root.style.backgroundImage = "";
  root.replaceChildren();
  document.body.classList.remove("ui-open");
  onBack = null;
  storeRedraw = null;
}

function gameScene(): GameScene | null {
  const s = game.scene.getScene("game") as GameScene | null;
  return s && game.scene.isActive("game") ? s : null;
}

function menuScene(): MenuScene | null {
  const s = game.scene.getScene("menu") as MenuScene | null;
  return s && game.scene.isActive("menu") ? s : null;
}

/** A score as shown everywhere: times 100, with separators ("423,500"). */
function scoreText(score: number): string {
  return (Math.trunc(score) * 100).toLocaleString("en-US");
}

/** A length of time in the game's ticks, as "1:05" or "1:02:05". (The original showed seconds.) */
function clock(ticks: number): string {
  const s = Math.trunc(ticks / FRAME_RATE);
  const two = (n: number): string => String(n).padStart(2, "0");
  const h = Math.trunc(s / 3600);
  const m = Math.trunc(s / 60) % 60;
  return h > 0 ? `${h}:${two(m)}:${two(s % 60)}` : `${m}:${two(s % 60)}`;
}

/** The same to a tenth of a second, for level times: "0:45.3". */
function fineClock(ticks: number): string {
  const tenth = Math.trunc((ticks / FRAME_RATE) * 10) % 10;
  return `${clock(ticks)}.${tenth}`;
}

/** "22 Dec 2026", or "" for results from before dates were kept. */
function day(at: number): string {
  return at > 0 ? new Date(at).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "";
}

// ------------------------------------------------------------------ flow

/** The first screen after loading: the name screen for a new player, otherwise the main menu. */
export function showStart(): void {
  if (session.stats.named) showMain();
  else showNewPlayer(null);
}

/** Port of startGame(): from here until the level is finished there is nothing to continue. */
function startGame(level: number): void {
  const stats = session.stats;
  // A level of the full game, and this player has the free version (fullgame.ts).
  if (levelLocked(level)) {
    stats.level = level;
    showFullGame(showLevelSelect);
    return;
  }
  // A new game begins here (not the next level of a game in progress): count it for the medals.
  if (!stats.currentGame) bump(stats, "games");
  stats.currentGame = false;
  stats.level = level;
  // Until the level is finished, lost or quit. If the game is closed before that, the next
  // start-up finds this still set and counts the game as ended (save.ts).
  stats.inLevel = true;
  saveSession();
  close();
  game.scene.stop("menu");
  game.scene.start("game", { level });
}

function toMainMenu(): void {
  game.scene.stop("game");
  if (!game.scene.isActive("menu")) game.scene.start("menu");
  showMain();
}

// ------------------------------------------------------------------ new player

/**
 * Port of the "new" screen: the player's name. (The original also asked for a game
 * quality, for slow computers; this version always runs with everything switched on.)
 * `back` is null the first time (there is nothing to go back to).
 */
function showNewPlayer(back: (() => void) | null): void {
  const stats = session.stats;

  const input = el("input");
  input.type = "text";
  input.maxLength = 12;
  input.value = stats.named ? stats.name : "";
  input.placeholder = "player";
  input.autocomplete = "off";
  input.spellcheck = false;
  input.setAttribute("autocapitalize", "off");
  input.setAttribute("enterkeyhint", "done");

  const portrait = el("img");
  portrait.src = "assets/ui/portrait.png";
  portrait.alt = "";

  const ok = (): void => {
    stats.name = input.value.trim() || "Player";
    stats.named = true;
    saveSession();
    showMain();
  };
  input.addEventListener("keydown", (e) => {
    if (e.key === "Enter") ok();
  });

  screen({
    title: back ? "player" : "new player",
    body: [
      el("div", "np", portrait, el("div", "", el("div", "np-label", "name:"), input)),
      item("ok", ok, "go"),
    ],
    nav: back ? [item("back", back)] : [],
    back,
  });
}

// ------------------------------------------------------------------ main menu

/** The main menu: the original's six entries, plus "medals". */
export function showMain(): void {
  menuMedalCheck();
  screen({
    title: "main menu",
    layout: "center-all",
    body: [
      item(session.stats.currentGame ? "continue" : "start", start, "go big"),
      item("high scores", () => showHighscores()),
      item("medals", showMedals),
      item("help", () => showHelp(showMain)),
      item("options", () => showOptions(showMain)),
      item("player", showPlayer),
      item("credits", showCredits),
    ],
    // The free version says so on the title screen, with the way to the full game.
    nav: hasFullGame()
      ? []
      : [spacer(), item(withPrice("unlock full game"), () => showFullGame(showMain), "small offer-link")],
    back: null,
    onStore: showMain,
  });
}

/** Port of the original's start button: carry on a game in progress, or begin a new one. */
function start(): void {
  if (!session.stats.currentGame) newRun();
  showLevelSelect();
}

/** Begin a new game (the original's resetSurvival), no further on than this player can play. */
function newRun(): void {
  const stats = session.stats;
  resetSurvival(stats);
  while (stats.level > 0 && levelLocked(stats.level)) stats.level--;
  saveSession();
}

/**
 * End the game in progress between two levels and count its score, as dying or quitting
 * does. (The original had no way to leave a game there: its "new game" button on this
 * screen was switched off. So there is nothing to port, and throwing the score away would
 * be a loss the player did not ask for.)
 */
function endRun(): void {
  const stats = session.stats;
  if (!stats.currentGame) return;
  closeRun(stats);
  syncOnline(stats);
  saveSession();
}

// ------------------------------------------------------------------ level select

/** The five folders of the original's level select, and the map spot of each level. */
const ZONE_ICONS = ["zone_training", "zone_snow", "zone_jungle", "zone_canyon", "zone_city"];

/** Where each level sits on the world map, as [longitude, latitude]. LAYOUT: our own placing. */
const SPOTS: [number, number][] = [
  [-150, 64],
  [-46, 70], [-40, 73], [-34, 70], [-42, 65],
  [-66, -3], [-61, -6], [-56, -9], [-64, -12],
  [-113, 37], [-109, 39], [-105, 36], [-111, 33],
  [92, 60], [101, 57], [110, 61],
  [134, -25],
];

function zoneOf(level: number): number {
  return Math.min(ZONE_ICONS.length - 1, levels[level].mapd);
}

/**
 * Port of the "levelSelect" screen. At the start of a new game any unlocked level can be
 * picked; between levels of a game in progress only the next one is offered, and leaving
 * saves the game so it can be continued later.
 */
export function showLevelSelect(): void {
  const stats = session.stats;
  const free = !stats.currentGame;

  const name = el("div", "ls-name");
  const chips = el("div", "ls-chips");
  const desc = el("div", "m-note");
  const marker = el("div", "ls-marker");
  const map = el("img");
  map.src = "assets/ui/worldmap.png";
  map.alt = "";
  const zones = ZONE_ICONS.map((icon, z) => {
    const img = el("img");
    img.src = `assets/ui/${icon}.png`;
    img.alt = "";
    // A band of light that sweeps across the folder when it is hovered or selected,
    // as in the original. It is cut to the folder's own shape.
    const shine = el("span", "ls-shine");
    const mask = `url("assets/ui/${icon}.png")`;
    shine.style.setProperty("-webkit-mask-image", mask);
    shine.style.setProperty("mask-image", mask);
    const b = el("button", "ls-zone", img, shine);
    b.type = "button";
    b.addEventListener("click", () => {
      // jump to the first unlocked level of that zone
      const to = levels.findIndex((_, i) => zoneOf(i) === z && stats.levels[i]);
      if (free && to >= 0) {
        stats.level = to;
        refresh();
      }
    });
    return b;
  });

  // On a level of the full game this button reads "unlock" and leads to the offer (startGame).
  const go = item("start", () => startGame(stats.level), "go");

  const refresh = (): void => {
    const lv = levels[stats.level];
    name.textContent = lv.name;
    const locked = levelLocked(stats.level);
    desc.textContent = locked
      ? `${lv.name} is part of the full game. The ${freeZones()} are free to play as often as you like.`
      : levelGoal(stats.level);
    go.textContent = locked ? "unlock" : "start";
    const [lon, lat] = SPOTS[stats.level] ?? [0, 0];
    marker.style.left = `${((lon + 180) / 360) * 100}%`;
    marker.style.top = `${((84 - lat) / 142) * 100}%`;
    zones.forEach((b, z) => {
      b.classList.toggle("current", z === zoneOf(stats.level));
      b.classList.toggle("locked", !levels.some((_, i) => zoneOf(i) === z && stats.levels[i]));
    });
    // One button for each level of the zone: tap it to pick the level. A dot marks a level
    // that has been beaten. (The original only had "previous" and "next".)
    chips.replaceChildren(
      ...levels.flatMap((def, i) => {
        if (zoneOf(i) !== zoneOf(stats.level)) return [];
        const label = i === 0 ? "T" : (/-(\d)$/.exec(def.name)?.[1] ?? "X");
        const b = el("button", `chip plate ${i === stats.level ? "green" : "dark"}`, el("span", "face", label));
        b.type = "button";
        b.title = def.name;
        b.disabled = i !== stats.level && !(free && stats.levels[i]);
        b.classList.toggle("beaten", stats.beaten[i]);
        b.addEventListener("click", () => {
          stats.level = i;
          refresh();
        });
        return [b];
      }),
    );
  };
  refresh();

  const leave = (): void => {
    saveSession();
    toMainMenu();
  };
  const newGame = (): void => {
    endRun();
    newRun();
    showLevelSelect();
  };

  screen({
    title: "level select",
    layout: "tall",
    body: [
      el("div", "ls-top", name, chips),
      el("div", "m-panel ls-panel", el("div", "ls-map", map, marker), el("div", "ls-zones", ...zones), desc),
    ],
    nav: free
      ? [
          item("back", leave),
          spacer(),
          go,
        ]
      : [
          item("save and quit", leave, "mid"),
          item("new game", newGame, "mid"),
          spacer(),
          go,
        ],
    back: leave,
    onStore: showLevelSelect,
  });
}

// ------------------------------------------------------------------ between levels and game over

function weaponData(i: number): string {
  const g = guns[i];
  const clip = g.clip === Number.POSITIVE_INFINITY ? "Infinity" : String(g.clip);
  const reload = Number((g.reloadtime / FRAME_RATE).toFixed(2));
  return `Clip ${clip === "Infinity" ? "unlimited" : clip} · Damage ${g.damage} · Reload ${reload} s`;
}

export interface LevelResult {
  completed: number;
  healthbonus: number;
  /** The weapon this level unlocked, or -1. */
  unlocked: number;
  /** How long the level took, in ticks. */
  time: number;
  /** What was earned in it, medal bonuses left out. */
  score: number;
  /** It beat the player's earlier best score, or best time, on this level. */
  newScore: boolean;
  newTime: boolean;
  /** Bullets that hit, in percent; -1 if none were fired. */
  accuracy: number;
  /** No health was lost. */
  flawless: boolean;
}

/** Port of the "nextLevel" screen shown after a level is finished. */
export function showNextLevel(info: LevelResult): void {
  const stats = session.stats;
  const best = (label: string, beaten: boolean): string => (beaten ? `${label} (new best!)` : label);
  const result: [string, string][] = [
    [best("Level score", info.newScore), scoreText(info.score)],
    [best("Level time", info.newTime), fineClock(info.time)],
  ];
  if (info.accuracy >= 0) result.push(["Accuracy", `${info.accuracy}%`]);
  result.push(
    [info.flawless ? "Health bonus (not a scratch!)" : "Health bonus", scoreText(info.healthbonus)],
    ["Score so far", scoreText(stats.score)],
  );
  const panel = el(
    "div",
    "m-panel scroll",
    el("div", "m-head", `${levels[info.completed].name} completed!`),
    rows(result),
  );
  if (info.unlocked >= 0) {
    const gun = guns[info.unlocked];
    const icon = el("span", "ar-pic", gunPicture(info.unlocked));
    panel.append(
      el(
        "div",
        "wp",
        icon,
        el(
          "div",
          "",
          el("div", "m-head", `${gun.name} unlocked!`),
          info.unlocked > 2 ? el("div", "m-text", "(This gun can now drop from enemies)") : null,
          el("div", "m-text", gun.info),
          el("div", "m-text", weaponData(info.unlocked)),
        ),
      ),
    );
  }
  // The last zone is cleared: the ending comes before Zone X.
  if (info.completed === levels.length - 2) {
    screen({
      title: "level complete",
      layout: "tall",
      body: [panel],
      nav: [spacer(), item("continue", showVictory, "go")],
      back: showVictory,
    });
    return;
  }
  // The next level may belong to the full game while the player has the free version.
  const locked = levelLocked(stats.level);
  const onward = (): void => (locked ? showFreeEnd() : startGame(stats.level));
  if (!locked) panel.append(el("div", "m-note next", `Next: ${levels[stats.level].name}. ${levelGoal(stats.level)}`));
  screen({
    title: "level complete",
    layout: "tall",
    body: [panel],
    // Straight on to the next level. (The original went by way of the level select, which has
    // nothing to choose between two levels of a game.) The game is already saved here.
    nav: locked
      ? [spacer(), item("continue", onward, "go")]
      : [item("save and quit", toMainMenu, "small"), spacer(), item("next level", onward, "go")],
    back: locked ? onward : toMainMenu,
  });
}

/** Every zone is cleared (not in the original, which went back to its menu without a word). */
function showVictory(): void {
  const stats = session.stats;
  const pts = medalPoints(stats);
  screen({
    title: "mission complete",
    layout: "tall",
    body: [
      el(
        "div",
        "m-panel scroll",
        el("div", "m-head", `You did it, ${stats.name}. Every zone is clear.`),
        el("div", "m-text", `From the snow to the factory, nothing with a rotor is left in the sky. Thank you for playing ${GAME_NAME}.`),
        rows([
          ["Score", scoreText(stats.score)],
          ["Time", clock(stats.gametime)],
          ["Helicopters destroyed, all time", stats.totalhelis.toLocaleString("en-US")],
          ["Medals", `${MEDALS.filter((m) => stats.medals[m.id]).length} of ${MEDALS.length}`],
          ["Rank", rankOf(pts).name],
        ]),
        el("div", "m-note next", "One place is left: Zone X, where they never stop coming. Your score and weapons go with you."),
      ),
    ],
    nav: [item("save and quit", toMainMenu, "small"), spacer(), item("enter zone x", () => startGame(stats.level), "go")],
    back: toMainMenu,
  });
}

/** Port of the "gameOver" screen. `note` says how far the level had got ("3 of 9 destroyed"). */
export function showGameOver(info: { level: number; best: boolean; note: string }): void {
  const stats = session.stats;
  const data: [string, string][] = [
    ["Score", scoreText(stats.score)],
    ["High score", scoreText(stats.highscore)],
    ["Time", clock(stats.gametime)],
  ];
  if (info.note) data.unshift([levels[info.level].name, info.note]);
  const panel = el(
    "div",
    "m-panel scroll",
    el("div", "m-head", info.best && stats.score > 0 ? "Shot down, but with a new high score!" : "You have been shot down."),
    rows(data),
    el("div", "m-note next", TIPS[Math.floor(Math.random() * TIPS.length)]),
  );
  screen({
    title: "game over",
    tint: 2,
    layout: "tall",
    body: [panel],
    nav: [
      item("menu", toMainMenu, "small"),
      item("level select", start, "small"),
      spacer(),
      item("try again", () => replay(info.level), "go"),
    ],
    back: toMainMenu,
  });
}

/** Shown one at a time after a defeat. */
const TIPS = [
  "Keep moving. Most enemies aim at where you are, not at where you are going.",
  "TIME DISTORT buys you room to think, and every enemy you destroy refills some of it.",
  "Tap HYPERJUMP and then jump to go straight over the gunfire.",
  "Destroy something in the middle of a HyperJump and you are handed 25 MachineGun rounds.",
  "A crouching soldier is a smaller target.",
  "Enemies that drop a box are worth chasing: it may hold health.",
  "Shotguns hit hardest up close, where every pellet lands.",
  "The TriDamage power-up triples every hit for ten seconds. Use your best weapon.",
];

/** A new game that starts on this level: "try again" and "restart level". */
function replay(level: number): void {
  newRun();
  session.stats.level = level;
  startGame(level);
}

// ------------------------------------------------------------------ pause

/** The level on screen. */
function playing(): number {
  return gameScene()?.levelIndex ?? session.stats.level;
}

/** Port of drawPauseMenu(). */
export function showPause(): void {
  const resume = (): void => {
    close();
    gameScene()?.resume(true);
  };
  const note = gameScene()?.progressNote();
  box(
    "pause menu",
    [
      el("div", "m-note where", `${levels[playing()].name}${note ? ` · ${note}` : ""} · Score ${scoreText(session.stats.score)}`),
      item("continue", resume, "go"),
      item("restart level", showRestartConfirm),
      item("options", () => showOptions(showPause)),
      item("controls", () => showHelp(showPause)),
      item("quit", showQuitConfirm),
    ],
    resume,
  );
}

/** "Are you sure?" for leaving a level: both ways end the game being played and count its score. */
function confirmLeave(title: string, text: string, label: string, go: () => void): void {
  box(
    title,
    [
      el("div", "m-text", text),
      item(label, () => {
        gameScene()?.quit();
        go();
      }, "danger"),
      item("back", showPause, "go"),
    ],
    showPause,
  );
}

/** Port of drawQuitConfirm(). */
function showQuitConfirm(): void {
  confirmLeave("quit?", "This ends the game you are playing. Your score is kept in the high scores.", "quit", toMainMenu);
}

/** (Not in the original.) */
function showRestartConfirm(): void {
  const level = playing();
  confirmLeave(
    "restart?",
    `This ends the game you are playing and starts a new one on ${levels[level].name}. Your score is kept in the high scores.`,
    "restart",
    () => replay(level),
  );
}

// ------------------------------------------------------------------ the weapon list, in a level

/** The picture of a weapon, at the size it has in the game (one of its pixels is one `--u`). */
function gunPicture(i: number): HTMLImageElement {
  const img = el("img");
  // The grenade in the soldier's hand has no picture of its own (only the pin), so show one in flight.
  img.src = `assets/img/${i === GUNS_GREN ? "grenade" : guns[i].plain}.png`;
  img.alt = "";
  img.addEventListener("load", () => {
    img.style.width = `calc(var(--u) * ${img.naturalWidth * (i === GUNS_GREN ? 1.6 : 1)})`;
  });
  return img;
}

/** "GrenadeLauncher" may break into two lines between its words. */
function breakable(name: string): string {
  return name.replace(/([a-z])([A-Z])/g, "$1\u200b$2");
}

/** Name, what it does, and its colour: the same as its bar in the game's display. */
const TIME_POWERS: [string, string, string][] = [
  ["TimeDistort", "Slows everything, you too", "green"],
  ["TimeRift", "Slows everything but you", "yellow"],
  ["TimeBreak", "Stops everything but you", "orange"],
];

/**
 * Every weapon with ammunition, to pick from while the game stands still, and the three time
 * powers. Not in the original, where 32 weapons were stepped through one by one.
 */
export function showArsenal(ammo: number[], inHand: number, timeMode: number): void {
  const done = (): void => {
    close();
    gameScene()?.resume();
  };
  const grid = el("div", "ar-grid");
  guns.forEach((g, i) => {
    if (!(ammo[i] > 0)) return;
    const b = el(
      "button",
      // ("go": where a controller's highlight starts)
      `ar-gun plate ${i === inHand ? "green go" : "dark"}`,
      el(
        "span",
        "face",
        el("span", "ar-pic", gunPicture(i)),
        el("span", "ar-name", breakable(g.name)),
        el("span", "ar-ammo", ammo[i] === Number.POSITIVE_INFINITY ? "unlimited" : `${ammo[i]} left`),
      ),
    );
    b.type = "button";
    b.addEventListener("click", () => {
      gameScene()?.chooseGun(i);
      done();
    });
    grid.append(b);
  });
  const powers = el("div", "ar-powers");
  TIME_POWERS.forEach(([name, text, colour], i) => {
    const b = el(
      "button",
      `ar-power plate ${colour}${i === timeMode ? " chosen" : ""}`,
      el("span", "face", el("span", "ar-name", name), el("span", "ar-ammo", text)),
    );
    b.type = "button";
    b.addEventListener("click", () => {
      gameScene()?.chooseTimePower(i);
      for (const other of powers.children) other.classList.toggle("chosen", other === b);
    });
    powers.append(b);
  });
  box(
    "weapons",
    [
      el("div", "m-panel scroll ar-panel", powers, grid),
      item("continue", done, "go"),
    ],
    done,
  );
}

// ------------------------------------------------------------------ options

type Toggle = keyof {
  [K in keyof Stats as Stats[K] extends boolean ? K : never]: true;
};

/**
 * The switches of the original's drawOptions(), in plainer words, in two groups. Its Music and
 * Sound switches became the volume sliders below; "snow and leaves" is its Draw Environment and
 * "lens flares" its Draw Coronas. "Enemy arrows" is new.
 */
const PICTURE: [string, Toggle][] = [
  ["moving background", "drawbg"],
  ["sparks and debris", "drawparticles"],
  ["spent shells", "drawbrass"],
  ["snow and leaves", "drawenvironment"],
  ["lens flares", "drawcoronas"],
];
const PLAY: [string, Toggle][] = [
  ["enemy arrows", "drawarrows"],
  ["enemy health bars", "drawhealthbar"],
  ["score pop-ups", "drawpoints"],
  ["weapon name", "drawweaponnames"],
  ["auto-switch weapons", "weaponswitch"],
];

type NumberSetting = "musicVolume" | "soundVolume" | "touchSize" | "touchOpacity" | "touchFire";

/** An on/off switch drawn as a pill, like the original's. */
function toggle(label: string, key: Toggle, changed: () => void): HTMLElement {
  const stats = session.stats;
  const pill = el("span", "pill");
  const paint = (): void => {
    pill.textContent = stats[key] ? "on" : "off";
    pill.classList.toggle("on", stats[key]);
  };
  const b = el("button", "opt", el("span", "", label), pill);
  b.type = "button";
  b.addEventListener("click", () => {
    stats[key] = !stats[key];
    paint();
    saveSession();
    changed();
  });
  paint();
  return b;
}

/** A slider. `changed` runs while it is dragged, `released` once when it is let go. */
/** Draws every volume slider on the screen again; the mute button can move them. */
let refreshSliders = (): void => {};

function slider(
  label: string, key: NumberSetting, min: number, max: number, step: number, show: (n: number) => string,
  changed: () => void, released?: () => void,
): HTMLElement {
  const stats = session.stats;
  const input = el("input");
  input.type = "range";
  input.min = String(min);
  input.max = String(max);
  input.step = String(step);
  input.value = String(stats[key]);
  const value = el("span", "sl-val");
  const paint = (): void => {
    value.textContent = show(stats[key]);
  };
  const before = refreshSliders;
  refreshSliders = () => {
    if (!input.isConnected) return; // an Options screen that has been left
    before();
    input.value = String(stats[key]);
    paint();
  };
  input.addEventListener("input", () => {
    stats[key] = Number(input.value);
    paint();
    changed();
  });
  input.addEventListener("change", () => {
    saveSession();
    released?.();
  });
  paint();
  return el("label", "sl", el("span", "sl-name", label), input, value);
}

const VIBRATION = ["off", "on", "strong"];

/** Put every setting back as it was for a new player; progress is not touched. */
function resetSettings(): void {
  const stats = session.stats;
  const fresh = newPlayer(stats.name);
  for (const [, key] of [...PICTURE, ...PLAY]) stats[key] = fresh[key];
  for (const key of ["musicVolume", "soundVolume", "vibration", "touchSize", "touchOpacity", "touchFire"] as const) {
    stats[key] = fresh[key];
  }
  stats.touchSwap = fresh.touchSwap;
}

/** Everything on the Options screen. `again` draws the screen anew. */
function optionsPanel(again: () => void): HTMLElement {
  const stats = session.stats;
  refreshSliders = () => {};
  const audio = (): void => {
    stats.muted = false; // moving a slider asks to hear it
    applyMix();
    gameScene()?.applyAudio();
    menuScene()?.applyOptions();
  };
  const redraw = (): void => {
    gameScene()?.applyOptions();
    menuScene()?.applyOptions();
  };
  const volume = (n: number): string => (n === 0 ? "off" : `${n}%`);
  const percent = (n: number): string => `${n}%`;

  // Vibration: off, on (your shots, hits, explosions, medals), strong (the same, firmer).
  const vibPill = el("span", "pill");
  const paintVib = (): void => {
    vibPill.textContent = VIBRATION[stats.vibration] ?? "on";
    vibPill.classList.toggle("on", stats.vibration > 0);
  };
  const vib = el("button", "opt", el("span", "", "vibration"), vibPill);
  vib.type = "button";
  vib.addEventListener("click", () => {
    stats.vibration = (stats.vibration + 1) % VIBRATION.length;
    paintVib();
    saveSession();
    buzz("hit");
  });
  paintVib();

  const switches = (list: [string, Toggle][]): HTMLElement =>
    el("div", "opt-grid", ...list.map(([label, key]) => toggle(label, key, redraw)));

  return el(
    "div",
    "m-panel scroll opt-panel",
    el("div", "opt-sec", "sound"),
    slider("music", "musicVolume", 0, 100, 5, volume, audio),
    slider("sound effects", "soundVolume", 0, 100, 5, volume, audio, () => {
      // a sample, so the new level can be heard
      if (mix.sound > 0 && game.cache.audio.exists("sPickup")) game.sound.play("sPickup", { volume: mix.sound });
    }),
    el("div", "opt-grid", vib),
    el("div", "opt-sec", "help on screen"),
    switches(PLAY),
    el("div", "opt-sec", "touch controls"),
    slider("size", "touchSize", 70, 150, 5, percent, applyTouchSettings),
    slider("visibility", "touchOpacity", 30, 100, 5, percent, applyTouchSettings),
    slider("push to fire", "touchFire", 30, 95, 5, percent, applyTouchSettings),
    el("div", "opt-grid", toggle("left-handed (swap)", "touchSwap", applyTouchSettings)),
    el(
      "div",
      "m-note",
      "Push to fire: how far the aim stick is pushed before it shoots. A game controller works too: see Help.",
    ),
    el("div", "opt-sec", "picture"),
    switches(PICTURE),
    PLAYTEST ? el("div", "opt-sec", "test version") : null,
    PLAYTEST
      ? el("div", "opt-reset", item("open every level", () => {
          stats.levels.fill(true);
          saveSession();
          again();
        }, "small"))
      : null,
    el("div", "opt-reset", item("reset settings", () => {
      resetSettings();
      audio();
      redraw();
      applyTouchSettings();
      saveSession();
      again();
    }, "small")),
  );
}

function showOptions(back: () => void): void {
  const again = (): void => showOptions(back);
  if (gameScene()) {
    box("options", [optionsPanel(again), item("back", back, "go")], back);
    return;
  }
  screen({
    title: "options",
    layout: "tall",
    body: [optionsPanel(again)],
    nav: [item("back", back)],
    back,
  });
}

// ------------------------------------------------------------------ help

const TOUCH_CONTROLS: [string, string][] = [
  ["Run", "Left stick left / right"],
  ["Jump", "Left stick up"],
  ["Double and triple jump", "Let the stick return, then push up again"],
  ["Jump higher", "Hold the stick up"],
  ["Crouch", "Left stick down"],
  ["Climb a wall", "Push into it, then stick up / down"],
  ["Aim", "Right stick (a small push aims without firing)"],
  ["Fire", "Push the right stick further"],
  ["Draw the bow", "Hold fire, then let go"],
  ["Change weapon", "GUN buttons"],
  ["Weapons and time powers", "The pistol button at the top"],
  ["Grenades", "Pick them like a weapon"],
  ["HyperJump", "Tap HYPERJUMP, then stick up"],
  ["Drop through a platform", "Tap HYPERJUMP, then stick down"],
  ["TimeDistort", "Tap TIME DISTORT, tap again to stop"],
  ["Pause, mute, weapons", "The three buttons beside your health"],
];

const KEY_CONTROLS: [string, string][] = [
  ["Move Left / Right", "A / D"],
  ["Jump", "W"],
  ["Crouch", "S"],
  ["Aim and fire", "Mouse"],
  ["Draw the bow", "Hold the mouse button, then let go"],
  ["Next / Previous Weapon", "E / Q or mouse wheel"],
  ["List of weapons and time powers", "Tab"],
  ["Grenade Switch", "F"],
  ["Modify (HyperJump, drop through)", "Space"],
  ["TimeDistort", "Shift"],
  ["Change time power", "Space + Q or E"],
  ["Mute", "M"],
  ["Pause Menu", "P or Escape"],
];

const PAD_CONTROLS: [string, string][] = [
  ["Run", "Left stick"],
  ["Jump", "A (Cross), or left stick up"],
  ["Crouch", "B (Circle), or left stick down"],
  ["Aim", "Right stick"],
  ["Fire", "Right trigger (RT / R2)"],
  ["Draw the bow", "Hold the trigger, then let go"],
  ["Next / previous weapon", "RB / Y, or D-pad right / left"],
  ["List of weapons and time powers", "Back (View, Share)"],
  ["Grenades on / off", "X (Square)"],
  ["HyperJump", "Hold LB (L1), then jump"],
  ["Drop through a platform", "Hold LB (L1), then crouch"],
  ["TimeDistort", "Hold the left trigger (LT / L2)"],
  ["Change time power", "Hold LB and change weapon"],
  ["Pause", "Start (Options)"],
  ["In the menus", "Stick or D-pad to move, A to choose, B to go back"],
];

function showHelp(back: () => void): void {
  const table = rows(pad.active ? PAD_CONTROLS : touch.active ? TOUCH_CONTROLS : KEY_CONTROLS);
  const tip = el(
    "div",
    "m-note",
    "Destroy every enemy in a zone to move on. Enemies drop weapons, health and power-ups." +
      (fullGameSold()
        ? ` The ${freeZones()} are free. The full game, a single purchase, adds every level after them.`
        : ""),
  );
  if (gameScene()) {
    box("controls", [el("div", "m-panel scroll", table), item("back", back, "go")], back);
    return;
  }
  screen({
    title: "help",
    layout: "tall",
    body: [el("div", "m-panel scroll", table, tip)],
    nav: [item("back", back)],
    back,
  });
}

// ------------------------------------------------------------------ highscores, player, credits

type ScoreTab = "levels" | "games";

/** The two lists: the best result on each level, and the best whole games (all the original had). */
function showHighscores(tab: ScoreTab = "levels"): void {
  const tabs = el("div", "ls-top hs-tabs");
  for (const [key, label] of [["levels", "by level"], ["games", "whole games"]] as const) {
    const b = el("button", `hs-tab plate ${key === tab ? "green go" : "dark"}`, el("span", "face", label));
    b.type = "button";
    b.addEventListener("click", () => showHighscores(key));
    tabs.append(b);
  }
  screen({
    title: "high scores",
    tint: 3,
    layout: "tall",
    body: [tabs, tab === "levels" ? levelList() : gameList()],
    nav: [item("back", showMain)],
    back: showMain,
  });
}

/** Every level with its best score and best time. Tap one for its own list. */
function levelList(): HTMLElement {
  const stats = session.stats;
  const list = el("div", "m-panel scroll");
  list.append(el("div", "hs-row hs-head", ...["Level", "Best score", "Best time", "Finished"].map((t) => el("span", "", t))));
  levels.forEach((def, i) => {
    const id = LEVEL_IDS[i];
    const score = ranked(stats.results, id, "score")[0];
    const time = ranked(stats.results, id, "time")[0];
    const count = stats.tallies[id];
    // (finished before results were kept: it still says so)
    const done = i === levels.length - 1 ? "endless" : count ? `${count.clears} of ${count.tries}` : stats.beaten[i] ? "yes" : "-";
    const b = el(
      "button",
      `hs-row${stats.levels[i] ? "" : " locked"}`,
      el("span", "", def.name),
      el("span", "", score ? scoreText(score.score) : "-"),
      el("span", "", time ? fineClock(time.time) : "-"),
      el("span", "", stats.levels[i] ? done : "locked"),
    );
    b.type = "button";
    b.disabled = !score;
    b.addEventListener("click", () => showLevelScores(i));
    list.append(b);
  });
  return list;
}

/** One level's best results, by score and by time. */
function showLevelScores(i: number): void {
  const stats = session.stats;
  const id = LEVEL_IDS[i];
  const all = stats.results.filter((r) => r.level === id);
  const count = stats.tallies[id];
  const accuracy = Math.max(-1, ...all.map((r) => r.accuracy));
  const facts: [string, string | number][] = [];
  if (i < levels.length - 1 && count) facts.push(["Finished", `${count.clears} of ${count.tries} tries`]);
  if (accuracy >= 0) facts.push(["Best accuracy", `${accuracy}%`]);
  if (i > 0) facts.push(["Most destroyed", Math.max(0, ...all.map((r) => r.kills))]);
  if (all.some((r) => r.flawless)) facts.push(["Finished without a scratch", "yes"]);

  const table = (title: string, by: Ranking): Child[] => {
    const best: Result[] = ranked(stats.results, id, by).slice(0, KEEP);
    if (best.length === 0) return [];
    return [
      el("div", "m-head bests", title),
      el("div", "hs-row hs-one hs-head", ...["", "Score", "Time", "Accuracy", "Date"].map((t) => el("span", "", t))),
      ...best.map((r, n) =>
        el(
          "div",
          "hs-row hs-one",
          el("span", "", `${n + 1}.  ${r.name}`),
          el("span", "", scoreText(r.score)),
          el("span", "", fineClock(r.time)),
          el("span", "", r.accuracy < 0 ? "-" : `${r.accuracy}%`),
          el("span", "", day(r.at)),
        ),
      ),
    ];
  };
  const back = (): void => showHighscores("levels");
  screen({
    title: `high scores, ${levels[i].name}`,
    tint: 3,
    layout: "tall",
    body: [
      el("div", "ls-top", el("div", "ls-name", levels[i].name)),
      el("div", "m-panel scroll", rows(facts), ...table("Best scores", "score"), ...table("Fastest", "time")),
    ],
    nav: [item("back", back)],
    back,
  });
}

/**
 * The best ten whole games on this device (the original's table was online), and the numbers the
 * online leaderboards will rank.
 */
function gameList(): HTMLElement {
  const scores = session.stats.scores;
  const list = el("div", "m-panel scroll");
  if (scores.length === 0) {
    list.append(el("div", "m-note", "No scores yet. Every game you play is ranked here."));
  } else {
    list.append(el("div", "hs-row hs-head", ...["", "Score", "Time", "Reached"].map((t) => el("span", "", t))));
    scores.forEach((s, i) => {
      const reached = (LEVEL_IDS as readonly string[]).indexOf(s.level);
      list.append(
        el(
          "div",
          "hs-row",
          el("span", "", `${i + 1}.  ${s.name}`),
          el("span", "", scoreText(s.score)),
          el("span", "", clock(s.time)),
          el("span", "", reached >= 0 ? levels[reached].name.replace(/ - .*| Zone$/, "") : "-"),
        ),
      );
    });
  }
  const best = leaderboardValues(session.stats);
  list.append(
    el("div", "m-head bests", "Your bests"),
    rows(
      (Object.keys(LEADERBOARDS) as (keyof typeof LEADERBOARDS)[]).map((k) => [
        LEADERBOARDS[k],
        best[k].toLocaleString("en-US"),
      ]),
    ),
  );
  return list;
}

/** The original's "players" screen, for the one player this version keeps. */
function showPlayer(): void {
  screen({
    title: "player",
    layout: "center-all",
    body: [
      item("statistics", showStatistics),
      item("weapons", showWeapons),
      item("change name", () => showNewPlayer(showPlayer)),
      fullGameSold() ? item("full game", () => showFullGame(showPlayer)) : null,
      item("erase progress", confirmErase, "danger"),
    ],
    nav: [item("back", showMain)],
    back: showMain,
  });
}

function confirmErase(): void {
  screen({
    title: "player",
    tint: 2,
    body: [
      el(
        "div",
        "m-panel",
        el("div", "m-head", "Erase all progress?"),
        el("div", "m-text", "This removes your unlocked levels and weapons, statistics, scores, medals and settings."),
        el("div", "m-text", "It cannot be undone. Purchases are kept."),
      ),
    ],
    nav: [
      item("back", showPlayer),
      spacer(),
      item("erase everything", () => {
        eraseSession();
        applyMix(); // the fresh profile's volumes
        menuScene()?.applyOptions();
        applyTouchSettings();
        showStart();
      }, "danger"),
    ],
    back: showPlayer,
  });
}

/** Port of the "weapons" screen: every unlocked weapon with its description. */
function showWeapons(): void {
  const stats = session.stats;
  const list = el("div", "m-panel scroll");
  guns.forEach((g, i) => {
    if (!stats.guns[i].unlocked) return;
    const img = el("span", "ar-pic", gunPicture(i));
    list.append(
      el(
        "div",
        "wp",
        img,
        el("div", "", el("div", "m-head", g.name), el("div", "m-text", g.info), el("div", "m-text", weaponData(i))),
      ),
    );
  });
  screen({
    title: "weapons",
    tint: 6,
    layout: "tall",
    body: [list],
    nav: [item("back", showPlayer)],
    back: showPlayer,
  });
}

/** Port of the "stats" screen. */
function showStatistics(): void {
  const s = session.stats;
  let shots = 0;
  let unlocked = 0;
  let max = 0;
  let maxi = 0;
  s.guns.forEach((g, i) => {
    if (!g.unlocked) return;
    unlocked++;
    shots += g.shotsfired;
    if (g.shotsfired > max) {
      max = g.shotsfired;
      maxi = i;
    }
  });
  const data: [string, string | number][] = [
    ["Times Played", s.timesplayed],
    ["Games Played", s.gamesplayed],
    ["Total Time Played", clock(s.totaltime)],
    ["Longest Game", clock(s.besttime)],
    ["Shortest Game", clock(s.worsttime)],
    ["Total Score", scoreText(s.totalscore)],
    ["High Score", scoreText(s.highscore)],
    ["Helis Destroyed", s.totalhelis],
    ["Enemies Destroyed", s.totalenemies],
    ["Weapons Unlocked", `${unlocked}/${guns.length}`],
    ["Levels Unlocked", `${s.levels.filter(Boolean).length}/${levels.length}`],
    ["Shots Fired", shots],
    ["Shots Hit", s.shotshit],
    ["Accuracy", shots > 0 ? `${Math.round((s.shotshit / shots) * 100)}%` : "n/a"],
  ];
  if (max > 0) data.push(["Most used weapon", guns[maxi].name]);
  const pts = medalPoints(s);
  data.push(["Medals", `${MEDALS.filter((m) => s.medals[m.id]).length}/${MEDALS.length}`]);
  data.push(["Rank", `${rankOf(pts).name} (${pts} points)`]);
  screen({
    title: "statistics",
    tint: 6,
    layout: "tall",
    body: [el("div", "m-panel scroll", el("div", "m-head", `Statistics for ${s.name}`), rows(data))],
    nav: [item("back", showPlayer)],
    back: showPlayer,
  });
}

const TIER_TITLES: [Tier, string][] = [
  ["bronze", "bronze"],
  ["silver", "silver"],
  ["gold", "gold"],
];

/** The medals: every one with how far along it is, and the rank the points add up to. */
function showMedals(): void {
  const s = session.stats;
  const pts = medalPoints(s);
  const rank = rankOf(pts);
  const list = el("div", "m-panel scroll");
  list.append(
    el("div", "m-head", `${rank.name}  ·  ${pts} / ${MAX_POINTS} medal points`),
    el(
      "div",
      "m-text",
      rank.next === null
        ? "Top rank. Every medal earned."
        : `Next rank: ${rank.nextName} at ${rank.next} points. A medal also adds its points x 100 to your score.`,
    ),
  );
  for (const [tier, title] of TIER_TITLES) {
    const medals = MEDALS.filter((m) => m.tier === tier);
    const got = medals.filter((m) => s.medals[m.id]).length;
    list.append(el("div", "opt-sec", `${title}  ·  ${TIER_POINTS[tier]} points each  ·  ${got} / ${medals.length}`));
    for (const m of medals) {
      const p = progress(m, s);
      const fill = el("span", "md-fill");
      fill.style.width = `${Math.round((p.value / p.target) * 100)}%`;
      list.append(
        el(
          "div",
          `md ${p.done ? "done" : ""}`.trim(),
          el("span", `md-disc ${tier}`),
          el(
            "div",
            "md-main",
            el("div", "md-name", m.name),
            el("div", "m-text", m.text),
            el("div", "md-bar", fill),
          ),
          el("div", "md-count", p.done ? "earned" : p.label),
        ),
      );
    }
  }
  screen({
    title: "medals",
    tint: 6,
    layout: "tall",
    body: [list],
    nav: [item("back", showMain)],
    back: showMain,
  });
}

// ------------------------------------------------------------------ the full game (not in the original)

/** "Training Zone and Zone 1": the free levels, in words taken from the level names. */
function freeZones(): string {
  return `${levels[0].name} and ${levels[LAST_FREE_LEVEL].name.split("-")[0]}`;
}

/** What the full game adds, counted from the level list (the last level is Zone X). */
function fullGameAdds(): string {
  const more = levels.slice(LAST_FREE_LEVEL + 1, levels.length - 1);
  const weapons = more.filter((l) => l.gunUnlock >= 0).length;
  return `${more.length} more levels across the jungle, the canyon and the factory, ${weapons} more weapons to unlock, and Zone X, the level that never ends.`;
}

/** "unlock full game · $3.99": a label with the store's price, once the store has given it. */
function withPrice(label: string): string {
  const price = fullGamePrice();
  return price ? `${label} · ${price}` : label;
}

/**
 * Ask the store for something (a purchase, a restore) and wait for its answer. Until it
 * comes, nothing on the screen can be tapped and the screen cannot be left or redrawn, so
 * the answer always lands on the screen that asked. `then` gets the answer.
 */
function askStore<T>(status: HTMLElement, text: string, work: () => Promise<T>, then: (r: T) => void): void {
  if (waiting) return;
  waiting = true;
  const back = onBack;
  onBack = null;
  const buttons = [...document.querySelectorAll<HTMLButtonElement>("#ui button")].filter((b) => !b.disabled);
  for (const b of buttons) b.disabled = true;
  status.textContent = text;
  const finish = (): boolean => {
    waiting = false;
    for (const b of buttons) b.disabled = false;
    if (!status.isConnected) return false; // the screen is gone (should not happen)
    onBack = back;
    return true;
  };
  void work().then(
    (r) => {
      if (finish()) then(r);
      else purchasesChanged();
    },
    () => {
      if (finish()) status.textContent = "Something went wrong. Please try again.";
    },
  );
}

/** The button that buys the full game: waits for the store, then runs `done`. */
function buyButton(label: string, status: HTMLElement, done: () => void): HTMLButtonElement {
  const b = el("button", "buy plate green go", el("span", "face", withPrice(label)));
  b.type = "button";
  b.addEventListener("click", () => {
    askStore(status, `Waiting for ${storeName()}...`, buyFullGame, (r) => {
      if (r === "bought") {
        buzz("medal");
        done();
        return;
      }
      status.textContent =
        r === "cancelled"
          ? "Purchase cancelled. Nothing was charged."
          : r === "pending"
            ? "The payment is waiting to be completed. The full game will open once it goes through."
            : r === "unavailable"
              ? `${storeName()} is not available right now. Check your connection and try again.`
              : "The purchase did not go through. Please try again.";
    });
  });
  return b;
}

/** The offer box: what the full game adds and the button that buys it. `done` runs after the purchase. */
function fullGameOffer(done: () => void, note = ""): HTMLElement {
  const status = el("div", "m-note", "");
  return el(
    "div",
    "offer",
    el("div", "m-head", "The full game"),
    el("div", "m-text", `${fullGameAdds()} One purchase, yours for good. No adverts, no subscriptions.`),
    note ? el("div", "m-text", note) : null,
    el("div", "offer-buttons", buyButton("unlock full game", status, done)),
    status,
  );
}

/**
 * Shown when a game reaches the end of the free levels: the score so far and the offer.
 * Buying carries the same game on into the next zone; leaving ends it and counts its score.
 */
function showFreeEnd(): void {
  const stats = session.stats;
  if (!levelLocked(stats.level)) {
    showLevelSelect();
    return;
  }
  const leave = (then: () => void) => (): void => {
    endRun();
    then();
  };
  const panel = el(
    "div",
    "m-panel scroll",
    el("div", "m-head", "You have cleared the free zones!"),
    rows([
      ["Time", clock(stats.gametime)],
      ["Score", scoreText(stats.score)],
    ]),
    fullGameOffer(
      start,
      `Unlock it now and this game carries on into ${levels[stats.level].name} with your score and weapons.`,
    ),
  );
  screen({
    title: "full game",
    layout: "tall",
    body: [panel],
    nav: [item("menu", leave(toMainMenu), "small"), spacer(), item("play again", leave(start), "small")],
    back: leave(toMainMenu),
    // A payment that was waiting has gone through: this screen then leads on to the next level.
    onStore: showFreeEnd,
  });
}

/** The full game screen: what is free, what the purchase adds, and Restore Purchases. */
function showFullGame(back: () => void): void {
  const again = (): void => showFullGame(back);
  const panel = el("div", "m-panel scroll");
  // If the store could not be reached when the game started (no connection), try again now.
  // If that brings the price or a purchase made earlier, the screen is redrawn (onStore below).
  void connectShop();
  if (session.stats.fullGame) {
    panel.append(
      el("div", "m-head", "You have the full game"),
      el(
        "div",
        "m-text",
        `No level is locked any more, for good. As always, each level opens when you finish the one before it. Thank you for supporting ${GAME_NAME}.`,
      ),
      el("div", "m-note", "On a new phone, open this screen and tap Restore Purchases to get it back at no charge."),
    );
  } else {
    const status = el("div", "m-note", "");
    const restoreBtn = item("restore purchases", () => {
      askStore(status, `Checking ${storeName()}...`, restore, (r) => {
        if (r === "restored") {
          buzz("medal");
          again();
          return;
        }
        status.textContent =
          r === "nothing"
            ? "No purchase was found on this account."
            : r === "unavailable"
              ? `${storeName()} is not available right now. Check your connection and try again.`
              : `Could not restore. Check that you are signed in to ${storeName()} and try again.`;
      });
    }, "small");
    panel.append(
      el("div", "m-head", "Free version"),
      el("div", "m-text", `The ${freeZones()} are free for good: play them as often as you like, with no adverts.`),
      fullGameOffer(again),
      el(
        "div",
        "shop-row",
        el("div", "m-text", "Already bought it, on another phone or before reinstalling?"),
        restoreBtn,
      ),
      status,
      el("div", "m-note", `Payment is handled by ${storeName()}.`),
    );
  }
  screen({
    title: "full game",
    layout: "tall",
    body: [panel],
    nav: [item("back", back)],
    back,
    onStore: again,
  });
}

/** A link that opens outside the game (the phone's browser or mail app). */
function link(text: string, href: string): HTMLAnchorElement {
  const a = el("a", "m-link", text);
  a.href = href;
  a.target = "_blank";
  a.rel = "noopener";
  return a;
}

const TO_BE_ADDED = "(to be added)";

/** The publisher's contact line: an email link, or a reminder that it is not filled in yet. */
function contact(): HTMLElement | string {
  return PUBLISHER.email ? link(PUBLISHER.email, `mailto:${PUBLISHER.email}`) : TO_BE_ADDED;
}

function showCredits(): void {
  const p = (text: string): HTMLElement => el("div", "m-text", text);
  const panel = el(
    "div",
    "m-panel scroll",
    el("div", "m-head", GAME_NAME),
    p("In essence, this is Heli Attack 3 on your phone: a mobile port of the 2005 web game, with minor changes for touch screens."),
    el("div", "m-head bests", "The original: Heli Attack 3 (2005)"),
    rows([
      ["Game design and programming", 'Chris "iopred" Rhodes'],
      ["Art", 'Chris "DayDream" Hildenbrand'],
      ["Music", 'David "Psykopig" Desi'],
    ]),
    el("div", "m-head bests", "Thank you"),
    p("To Chris, Chris and David: thank you, sincerely. The weapons, the levels, the art and the music that make this game what it is are your work. Thank you for making something people still want to play, and for sharing its source code so that it could live on."),
    el("div", "m-head bests", "Free software"),
    p("The original was released under the GNU General Public License, version 3, and so is this version, changed in 2026. You are free to use it, study it, share it and change it, as long as you pass the same freedom on. It comes without any warranty."),
  );
  const source = PUBLISHER.source;
  panel.append(
    el("div", "m-row", el("span", "", "Source code"), el("span", "", source ? link(source.replace(/^https:\/\//, ""), source) : TO_BE_ADDED)),
  );
  const contactRow = el("div", "m-row", el("span", "", "Published by"), el("span", "", PUBLISHER.company || TO_BE_ADDED));
  const mailRow = el("div", "m-row", el("span", "", "Contact and support"), el("span", "", contact()));
  panel.append(contactRow, mailRow);
  screen({
    title: "credits",
    layout: "tall",
    body: [panel],
    nav: [
      item("back", showMain),
      spacer(),
      item("privacy", () => showPrivacy(showCredits), "small"),
      item("licences", () => showLicences(showCredits), "small"),
    ],
    back: showMain,
  });
}

/**
 * The privacy policy, in short, inside the game (both stores require it to be reachable
 * from the app). The full text is online (PUBLISHER.privacyUrl); keep the two saying the same.
 */
function showPrivacy(back: () => void): void {
  const p = (text: string): HTMLElement => el("div", "m-text", text);
  // Only a copy of the game that sells the full game has anything to say about purchases.
  const sold = fullGameSold();
  const panel = el(
    "div",
    "m-panel scroll",
    el("div", "m-head", "Privacy"),
    p(`${GAME_NAME} does not collect, share or sell any information about you. It has no accounts, no ads, no analytics and no tracking. The game itself does not connect to the internet.`),
    p(`What the game saves stays on this device: your progress, statistics, medals, high scores, settings and the player name you type in (it does not need to be your real name)${sold ? ", and a record of your purchase" : ""}. Nobody else can see it, including us.`),
    sold
      ? p("The full game is an optional purchase, handled entirely by the App Store or Google Play under their own terms. We never see your name, email or payment details. The game only learns whether the purchase went through, and its order number.")
      : null,
    p("If your phone's own backup (iCloud or Google) is switched on, it may include the game's save. That backup is made by Apple or Google under your account, not by us."),
    p("The game does not use your location, camera, microphone, contacts or photos. Vibration and game controllers work entirely on this device."),
    p(
      sold
        ? "Deleting the game deletes its save. Erase Progress (on the Player screen) deletes everything except your purchase. The full game can be restored with Restore Purchases."
        : "Deleting the game deletes its save. Erase Progress (on the Player screen) deletes everything.",
    ),
  );
  panel.append(
    el("div", "m-row", el("span", "", "Full privacy policy"), el("span", "", PUBLISHER.privacyUrl ? link("open", PUBLISHER.privacyUrl) : TO_BE_ADDED)),
    el("div", "m-row", el("span", "", "Questions"), el("span", "", contact())),
  );
  screen({
    title: "privacy",
    layout: "tall",
    body: [panel],
    nav: [item("back", back)],
    back,
  });
}

/** The licences of the fonts and code libraries the game includes (public/licences.txt). */
function showLicences(back: () => void): void {
  const text = el("pre", "m-licence", "Loading...");
  const panel = el(
    "div",
    "m-panel scroll",
    el("div", "m-head", "Licences"),
    el("div", "m-text", `${GAME_NAME} is free software under the GNU General Public License, version 3. It includes a font and code libraries under their own licences. All of them are below.`),
    text,
  );
  fetch("licences.txt")
    .then((r) => (r.ok ? r.text() : Promise.reject(new Error(String(r.status)))))
    .then((t) => {
      text.textContent = t;
    })
    .catch(() => {
      text.textContent = "The licence text could not be loaded.";
    });
  screen({
    title: "licences",
    layout: "tall",
    body: [panel],
    nav: [item("back", back)],
    back,
  });
}
