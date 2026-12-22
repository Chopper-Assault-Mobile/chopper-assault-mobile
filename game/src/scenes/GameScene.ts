import Phaser from "phaser";
import { MusicBoard, SoundBoard, mix } from "../audio";
import {
  AIRDROP, ANGLEDOWN, ANGLEUP, BREAKABLE, DEPTH, ENEMY, ENEMYSPAWNER, ENEMY_DROPITEM, ENEMY_HELI,
  FRAME_RATE, GAME_FONT, HELISPAWNER, HELPER, HELPER_HIDDEN, HELPER_ONCE, LEVELFLAG, ORIG_SPW, PICKUP,
  PLAYERSTART, PUSHUP, SOFTANGLEDOWNEND, SOFTANGLEDOWNSTART, SOFTANGLEUPEND, SOFTANGLEUPSTART, SPH,
  SPW, STH, STW, TARGET, TARGETSPAWNER, TH, TRAINING, TW, UP, VIEW_PAD, apart, int, random,
} from "../consts";
import manifest from "../data/assets.json";
import { type GunDef, guns } from "../data/guns";
import { Clip, type FrameFn, type Rect, rectsOverlap } from "../engine/Clip";
import { TileLayer } from "../engine/TileLayer";
import { Flare, type FlareTarget, Weather } from "../game/effects";
import { Hud } from "../game/Hud";
import { TIER_POINTS, bump, checkMedals, raise } from "../game/medals";
import { type Lander, Player } from "../game/Player";
import { type EnemyBase, Target, addEnemy } from "../game/enemies";
import { dropItem } from "../game/items";
import { addResult, tally } from "../game/records";
import { type Stats, recordScore } from "../game/stats";
import { pad } from "../gamepad";
import { buzz } from "../haptics";
import { controls, pollInput, setCheckpoint, touch } from "../input";
import { BG_KEYS, LEVEL_IDS, type LevelDef, levelGoal, levels, uncompress } from "../levels";
import { applyMix } from "../mute";
import { syncOnline } from "../online";
import { saveSession, session } from "../save";
import { extendModify, releaseModify, releaseTimeToggle } from "../touch";
import { showArsenal, showGameOver, showMedalToast, showNextLevel, showPause } from "../ui";

// The game world: a port of the original's level loading, main loop (gameFrame),
// camera (playerCam), entity spawning, level flow and the small effect objects.
//
// Timing: the original ran its logic 32 times a second. Here the same logic runs once
// per rendered frame with a proportionally smaller timeStep, using the mechanism the
// original already had for slow motion. Game speed is unchanged; motion is smoother.

/** Anything in enemyArr. */
export type Enemy = EnemyBase;

interface Frameable {
  frame: FrameFn;
  removed?: boolean;
  destroy?(): void;
}

/** One entry of a level's entity list: type, tile position, parameter, extra values. */
export interface EntityDef {
  t: number;
  x: number;
  y: number;
  p: number;
  a: string[];
  /** Set on enemies made by a spawner: they are not put back when they wander off screen. */
  f?: boolean;
}

/** A text box in the world (the original's addPopUp). */
export class Popup implements Frameable {
  t = 0;
  removed = false;
  /** Text is never swallowed by the Black Hole Generator. */
  blackhole = true;
  frame: FrameFn = () => {};
  private alpha100 = 100;
  constructor(public text: Phaser.GameObjects.Text) {}
  get _alpha(): number {
    return this.alpha100;
  }
  set _alpha(v: number) {
    this.alpha100 = v;
    this.text.setAlpha(Math.max(0, Math.min(1, v / 100)));
  }
  destroy(): void {
    this.removed = true;
    this.text.destroy();
  }
}

class Helper extends Clip {
  popup: Popup | null = null;
}

/** Training hints mention keyboard keys; on touch screens they describe the touch controls. */
const TOUCH_HINTS: [RegExp, string][] = [
  [/Press Left and Right to move\n\(Default A & D\)/, "Push the left stick\nleft and right to move"],
  [/Jump to get up here\n\(Default W\)/, "Jump to get up here\n(Push the left stick up)"],
  [/Press Jump and Left\/Right to\njump off walls while climbing/, "Push the stick up and away\nfrom the wall to jump off it"],
  [/Crouch to get through here\n\(Default S\)/, "Crouch to get through here\n(Pull the left stick down)"],
  [/Aim with the mouse and Click to shoot/, "Aim with the right stick\nPush it further to shoot"],
  [/Change weapons with the Buttons or Mouse Wheel\n\(Default Q & E\)/, "Change weapons with the GUN buttons\nor the pistol button at the top"],
  [/Hold Modify and press Jump to HyperJump\n\(Default Space \+ W\)/, "Tap HYPERJUMP, then jump"],
  [/Hold Modify and Crouch to drop through/, "Tap HYPERJUMP, then crouch\nto drop through"],
  [/Use the TimeDistort button\nto trigger time powers\n\(Default Shift\)\nHold Modify and change weapon\nto change time powers\n\(Default Space \+ Q or E\)/,
    "Tap TIME DISTORT to slow time\nTap the pistol button at the top\nto change time powers"],
  [/You can change your controls\nselect options or quit at\nany time in the Pause Menu\n\(Default P\)/,
    "Shoot the targets to practise"],
];

/** ...and with a game controller in use, its buttons. */
const PAD_HINTS: [RegExp, string][] = [
  [/Press Left and Right to move\n\(Default A & D\)/, "Push the left stick\nleft and right to move"],
  [/Jump to get up here\n\(Default W\)/, "Jump to get up here\n(A, or the left stick up)"],
  [/Crouch to get through here\n\(Default S\)/, "Crouch to get through here\n(B, or the left stick down)"],
  [/Aim with the mouse and Click to shoot/, "Aim with the right stick\nSqueeze the right trigger to shoot"],
  [/Change weapons with the Buttons or Mouse Wheel\n\(Default Q & E\)/, "Change weapons with\nRB and Y, or the D-pad"],
  [/Hold Modify and press Jump to HyperJump\n\(Default Space \+ W\)/, "Hold LB and Jump to HyperJump"],
  [/Hold Modify and Crouch to drop through/, "Hold LB and Crouch to drop through"],
  [/Use the TimeDistort button\nto trigger time powers\n\(Default Shift\)\nHold Modify and change weapon\nto change time powers\n\(Default Space \+ Q or E\)/,
    "Hold the left trigger for time powers\nHold LB and change weapon\nto change time powers"],
  [/You can change your controls\nselect options or quit at\nany time in the Pause Menu\n\(Default P\)/,
    "Press Start for the Pause Menu"],
];

function hintText(s: string): string {
  const table = pad.active ? PAD_HINTS : touch.active ? TOUCH_HINTS : [];
  for (const [re, to] of table) s = s.replace(re, to);
  return s.replace("while your mid-air", "while in mid-air"); // a slip in the original
}

/** The count after the pause menu: how many beats, and how long each is, in seconds. */
const READY_COUNT = 3;
const READY_BEAT = 0.5;

/** Zone X, the level that never ends. */
const ZONE_X = levels.length - 1;

type Mode = "airdrop" | "play" | "levelEnd" | "gameOver";

export class GameScene extends Phaser.Scene {
  /** How many screen pixels one original pixel is drawn with. */
  K = 1;

  sb!: SoundBoard;
  mb!: MusicBoard;
  hud!: Hud;
  stats!: Stats;

  // ----- level -----
  levelIndex = 0;
  level!: LevelDef;
  map: number[][] = [];
  col: number[][] = [];
  back: number[][] = [];
  tileset = "";
  /** Level size in tiles. */
  w = 0;
  h = 0;
  fg!: TileLayer;
  bg!: TileLayer;
  private worldFlash!: Phaser.GameObjects.Rectangle;

  // ----- objects -----
  player!: Player;
  playerArr: Player[] = [];
  enemyArr: Enemy[] = [];
  bulletArr: Clip[] = [];
  particleArr: Frameable[] = [];
  entityArr: Frameable[] = [];
  powerups: { powerup: number; t: number }[] = [];
  private entities: EntityDef[][] = [];
  private etw = STW + 1;
  private eth = STH + 1;
  private ew = 0;
  private eh = 0;

  // ----- camera -----
  /** Left and right limits the player and camera stay inside. */
  cll = 0;
  clr = 0;
  camshake = 0;
  baseshake = 0;
  private csx = 0;
  private csy = 0;
  levelScroll = 0;

  // ----- time -----
  /** Game speed: 1 normal, down to 0.2 (or 0) under the time powers. */
  cSpeed = 1;
  moveStep = 0;
  private rtStep = 0;
  /** 1 on calls where a whole original frame of real time has passed. */
  rtick = 0;
  /** Original frames covered by the current step (0..1). */
  frameScale = 1;
  minGameSpeed = 0.2;
  timeMode = 0;
  /** Cleared by a TimeSink power-up running out; the time key must be released first. */
  timeKeyD = true;
  private tMK = 1;
  gametime = 0;

  // ----- game state -----
  private mode: Mode = "play";
  private paused = false;
  worldTraining = false;
  timeSink = false;
  invulnerable = false;
  triDamage = false;
  score = 0;
  brass = 0;
  gameOver = false;
  /** The helicopter counter shown in the HUD. */
  heliSpawner = false;
  heliSpawnerTotal = 0;
  heliSpawnerKilled = 0;

  // ----- weather, lens flares, medals -----
  private weather: Weather | null = null;
  private flares: Flare[] = [];
  /** What the medals need to know about the level being played. */
  levelRun = {
    damaged: false,
    /** Shots fired with each gun when the level started (for "nothing but the Pistol"). */
    shots: [] as number[],
    /** The player's bullets fired at enemies in this level, and how many of them hit. */
    bullets: 0,
    bulletHits: 0,
    helis: 0,
    kills: [] as number[],
    /** For this level's result (records.ts). */
    destroyed: 0,
    startScore: 0,
    medalScore: 0,
    real: 0,
    fresh: false,
  };
  /** The game that has just ended beat the high score. */
  private newBest = false;
  private medalClock = 0;
  /** Set by a kill: check the medals at the end of this frame, once the kill is counted. */
  private medalSoon = false;

  // air-drop entry
  private adopx = 0;
  private chute: Phaser.GameObjects.Image | null = null;
  // end-of-level and game-over timers, in original frames
  private egf = 0;
  private banner: Phaser.GameObjects.GameObject | null = null;
  /** Seconds left of the "get ready" count after the pause menu, and its number on screen. */
  private readyIn = 0;
  private readyText: Phaser.GameObjects.Text | null = null;
  /** The game's time when this level started, in original frames. */
  private levelStart = 0;

  constructor() {
    super("game");
  }

  init(data: { level?: number }): void {
    const stats = session.stats;
    this.stats = stats;
    // While developing, "?allguns" in the address unlocks every weapon with a full clip
    // (unlimited in the Training Zone). Nothing is saved in that mode.
    if (import.meta.env.DEV && new URLSearchParams(window.location.search).has("allguns")) {
      session.saving = false;
      for (let i = 0; i < guns.length; i++) {
        stats.guns[i].unlocked = true;
        stats.guns[i].ammo = Math.max(stats.guns[i].ammo, guns[i].clip);
      }
    }
    this.levelIndex = data.level ?? stats.level;
  }

  preload(): void {
    // Each level's music is loaded the first time that level is played.
    const bgm = levels[this.levelIndex].bgm;
    this.load.setPath("assets");
    for (const key of [bgm, "sEndLevel", "sMenuLoop"]) {
      if (!this.cache.audio.exists(key) && (manifest.music as string[]).includes(key)) {
        this.load.audio(key, `music/${key}.wav`);
      }
    }
  }

  create(): void {
    this.K = this.registry.get("K") ?? 1;
    const cam = this.cameras.main;
    cam.setOrigin(0, 0);
    cam.setZoom(this.K);
    cam.setBackgroundColor(0x000000);

    this.sb = new SoundBoard(this);
    this.mb = new MusicBoard(this);
    applyMix();
    this.sb.active = this.stats.soundVolume > 0;
    this.mb.active = this.stats.musicVolume > 0;

    this.loadLevel(this.levelIndex);

    // If the app is interrupted during the level, the game so far is saved at once (input.ts).
    setCheckpoint(() => this.checkpoint());
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      setCheckpoint(null);
      // At once, not with a fade: this screen is closing (see MusicBoard.stop).
      this.mb.stop(true);
      this.sb.destroy();
      this.hud.setLow(false);
    });
  }

  // ================================================================== level

  /** Port of loadLevel(). */
  private loadLevel(l: number): void {
    const mapobj = levels[l];
    this.level = mapobj;
    this.mode = "play";
    this.paused = false;
    this.gameOver = false;
    this.banner = null;
    this.chute = null;
    this.score = this.stats.score;
    tally(this.stats, LEVEL_IDS[l]).tries++;
    this.gametime = this.stats.gametime;
    this.levelStart = this.gametime;
    this.readyIn = 0;
    this.readyText = null;

    this.mb.start(mapobj.bgm, 90);

    this.map = uncompress(mapobj.d);
    this.col = uncompress(mapobj.c);
    this.back = uncompress(mapobj.b);
    this.tileset = mapobj.t;
    this.w = this.map[0].length;
    this.h = this.map.length;

    this.addBackdrop(BG_KEYS[mapobj.bg] ?? "bg_training");

    this.bg = new TileLayer(this, this.tileset, this.stats.drawbg ? this.back : [[]], DEPTH.BG, true);
    this.fg = new TileLayer(this, this.tileset, this.map, DEPTH.TILES, false, this.col);

    this.worldFlash = this.add
      .rectangle(0, 0, SPW, SPH, 0x000000)
      .setOrigin(0, 0)
      .setScrollFactor(0)
      .setDepth(DEPTH.FLASH)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setVisible(false);

    this.hud = new Hud(this);
    this.hud.hudscore = this.score; // carried-over score shows at once, as in the original

    this.cSpeed = 1;
    this.moveStep = 0;
    this.rtStep = 0;
    this.timeMode = this.stats.ctimemode;
    this.baseshake = mapobj.bs;
    this.levelScroll = mapobj.s;
    this.heliSpawner = false;

    const airdrop = this.drawEntities(mapobj.e);

    // Port of the end of loadLevel(): the level's weather (snow or leaves), if switched on.
    this.flares = [];
    this.weather = this.stats.drawenvironment && mapobj.env ? new Weather(this, mapobj.env) : null;

    this.levelRun = {
      damaged: false,
      shots: this.stats.guns.map((gun) => gun.shotsfired),
      bullets: 0,
      bulletHits: 0,
      helis: 0,
      kills: [],
      destroyed: 0,
      startScore: this.stats.score,
      medalScore: 0,
      real: 0,
      fresh: this.stats.gametime === 0,
    };
    this.medalClock = 0;
    controls.pauseRequest = false;
    // Nothing pressed during the last level, its end or the menus carries into this one:
    // the on-screen TIME DISTORT switch is off again, and no weapon change is waiting.
    controls.wheel = 0;
    controls.arsenalRequest = false;
    releaseTimeToggle();
    releaseModify();
    this.hud.showIntro(mapobj.name, l === 0 ? "Touch the flag to finish." : levelGoal(l));

    if (airdrop) {
      // The player parachutes in from the top of the screen.
      const p = this.player;
      this.adopx = p._x;
      p._y = 0;
      p._x += ORIG_SPW / 2;
      this.chute = this.add.image(0, 0, "chute").setOrigin(0.5, 1).setDepth(DEPTH.UNDERGAME);
      p.setChute(true);
      this.mode = "airdrop";
      this.hud.update(p, 1);
    }

    this.cam(1, 1, 1, 1);
    this.fg.scroll();
    this.bg.scroll();
    this.applyCamera();
  }

  /**
   * The level's still background picture, where the original had it. In a wide view mirrored
   * copies carry it on to the sides, so the edges always meet.
   */
  private addBackdrop(key: string): void {
    const add = (x: number): Phaser.GameObjects.Image =>
      this.add.image(x, -1, key).setOrigin(0, 0).setScrollFactor(0).setDepth(DEPTH.SBG);
    const x = VIEW_PAD - 1;
    const { width } = add(x);
    if (VIEW_PAD > 0) {
      add(x - width).setFlipX(true);
      add(x + width).setFlipX(true);
    }
  }

  /** Collision flags of a tile; 0 outside the level. */
  colAt(x: number, y: number): number {
    return this.col[y]?.[x] ?? 0;
  }

  /**
   * Port of drawEntities(): sort the level's entities into screen-sized buckets.
   * Returns true if the player start asks for an air-drop entry.
   */
  private drawEntities(ents: string): boolean {
    this.playerArr = [];
    this.enemyArr = [];
    this.bulletArr = [];
    this.particleArr = [];
    this.entityArr = [];
    this.powerups = [];
    this.timeSink = false;
    this.camshake = 0;

    this.ew = Math.ceil(this.w / this.etw);
    this.eh = Math.ceil(this.h / this.eth);
    this.entities = [];
    for (let i = 0; i < this.ew * this.eh; i++) this.entities.push([]);

    let airdrop = false;
    for (const raw of ents.split("|")) {
      if (!raw) continue;
      const e = raw.split(",");
      const t = int(Number(e[0]));
      const obj: EntityDef = {
        t,
        x: int(Number(e[1])),
        y: int(Number(e[2])),
        p: int(Number(e[3])),
        // Hint text may itself contain commas, so help pods keep the rest as one string.
        a: t & HELPER ? [e.slice(4).join(",")] : e.slice(4),
      };
      if (obj.t & PLAYERSTART) {
        this.player = new Player(this, obj.x, obj.y, (obj.p & TRAINING) !== 0);
        this.playerArr.push(this.player);
        this.cll = 0;
        this.clr = this.w * TW;
        airdrop = !(obj.p & TRAINING) && (obj.p & AIRDROP) !== 0;
      } else {
        this.storeEntity(obj);
      }
    }
    return airdrop;
  }

  /**
   * Port of spawnEntity(). Returns the created object, true when the entity was handled
   * without one, or false to leave it waiting (a helicopter spawner the camera has not reached).
   */
  private spawnEntity(o: EntityDef): Enemy | boolean {
    if (o.t & ENEMY) return addEnemy(this, o) ?? true;
    if (o.t & HELISPAWNER) return this.addSpawner(o);
    if (o.t & TARGETSPAWNER) return this.addTargetSpawner(o);
    if (o.t & TARGET) return this.addTarget(o);
    if (o.t & HELPER) return this.addHelper(o);
    if (o.t & LEVELFLAG) return this.addLevelFlag(o);
    if (o.t & ENEMYSPAWNER) return this.addEnemySpawner(o);
    if (o.t & PICKUP) {
      dropItem(this, o.x * TW + TW / 2, o.y * TH, o.p, o.a[0] !== undefined);
      return true;
    }
    // Buttons exist in the original code but no level uses them.
    return true;
  }

  /** Port of entityFrame(): create entities as they scroll into view. */
  private entityFrame(): void {
    const tx = this.fg.x;
    const ty = this.fg.y;
    const tx2 = this.fg.x + STW;
    const ty2 = this.fg.y + STH;
    const dx = int(tx / this.etw);
    const dy = int(ty / this.eth);
    const dx2 = int(tx2 / this.etw);
    const dy2 = int(ty2 / this.eth);
    for (let y = dy; y <= dy2; y++) {
      for (let x = dx; x <= dx2; x++) {
        if (x < 0 || x >= this.ew || y < 0 || y >= this.eh) continue;
        const list = this.entities[y * this.ew + x];
        for (let z = list.length - 1; z >= 0; z--) {
          const t = list[z];
          if (t.x >= tx - 2 && t.x <= tx2 + 2 && t.y >= ty - 2 && t.y <= ty2 + 2) {
            if (this.spawnEntity(t)) {
              const i = list.indexOf(t);
              if (i >= 0) list.splice(i, 1);
            }
          }
        }
      }
    }
  }

  /** Put an entity back in its bucket so it re-appears when the player returns. */
  storeEntity(o: EntityDef): void {
    const x2 = Math.max(0, Math.min(this.ew - 1, int(o.x / this.etw)));
    const y2 = Math.max(0, Math.min(this.eh - 1, int(o.y / this.eth)));
    this.entities[y2 * this.ew + x2]?.push(o);
  }

  // ================================================================== main loop

  // ================================================================== pause and options

  /** Port of doPause(): freeze the game and show the Pause Menu. */
  pause(): void {
    // Not once the player has died: that game is already counted, and quitting from the
    // pause menu would count it a second time.
    if (this.paused || this.gameOver || (this.mode !== "play" && this.mode !== "airdrop")) return;
    this.paused = true;
    this.endCount();
    this.hud.hideIntro();
    this.checkpoint();
    this.sb.stopAll();
    this.mb.start("sMenuLoop", 100);
    showPause();
  }

  /**
   * Port of undoPause(). With `count`, players using the touch controls first get a moment
   * to put their thumbs back on the sticks (not in the original).
   */
  resume(count = false): void {
    if (!this.paused) return;
    this.paused = false;
    controls.wheel = 0;
    controls.pauseRequest = false;
    controls.arsenalRequest = false;
    controls.cancelFire();
    this.mb.start(this.level.bgm, 90);
    if (count && touch.active && !pad.active) this.readyIn = READY_COUNT * READY_BEAT;
  }

  /** Count down after the pause menu. True while the game should still stand still. */
  private counting(delta: number): boolean {
    if (this.readyIn <= 0) return false;
    this.readyIn -= Math.min(delta, 100) / 1000;
    if (this.readyIn <= 0) {
      this.endCount();
      return false;
    }
    this.readyText ??= this.add
      .text(SPW / 2, SPH / 2 - 30, "", {
        fontFamily: GAME_FONT,
        fontSize: "44px",
        fontStyle: "bold",
        color: "#ffffff",
        stroke: "#000000",
        strokeThickness: 6,
        resolution: this.K,
      })
      .setOrigin(0.5, 0.5)
      .setScrollFactor(0)
      .setDepth(DEPTH.HUD);
    this.readyText.setText(String(Math.ceil(this.readyIn / READY_BEAT)));
    return true;
  }

  private endCount(): void {
    this.readyIn = 0;
    this.readyText?.destroy();
    this.readyText = null;
  }

  /** Freeze the game and show the list of weapons and time powers (not in the original). */
  private openArsenal(): void {
    if (this.paused || this.gameOver || this.mode !== "play") return;
    this.paused = true;
    this.endCount();
    this.hud.hideIntro();
    this.sb.stopAll();
    showArsenal(this.player.guns.map((g) => g.bullets), this.player.cgun, this.timeMode);
  }

  /** What was tapped in that list. */
  chooseGun(i: number): void {
    this.player.chooseGun(i);
  }

  chooseTimePower(mode: number): void {
    this.timeMode = mode;
    this.stats.ctimemode = mode;
  }

  /** "3 of 9 destroyed", for the pause menu; empty on a level without a wave. */
  progressNote(): string {
    if (!this.heliSpawner) return "";
    return this.heliSpawnerTotal > 0
      ? `${this.heliSpawnerKilled} of ${this.heliSpawnerTotal} destroyed`
      : `${this.heliSpawnerKilled} destroyed`;
  }

  /**
   * Write the game so far into the save (not in the original). Called when the game is
   * paused, when the app is interrupted, and when a medal is earned. If the app is then
   * closed, the next start-up counts this game as ended with this score (save.ts), and the
   * kills, counters and medals of the level so far are kept.
   */
  checkpoint(): void {
    if (this.gameOver || (this.mode !== "play" && this.mode !== "airdrop")) return;
    this.stats.score = this.score;
    this.stats.gametime = this.gametime;
    saveSession();
  }

  /** Quit from the Pause Menu: the game ends here and cannot be continued. */
  quit(): void {
    const stats = this.stats;
    if (this.gameOver) return; // already counted by death()
    stats.inLevel = false;
    this.recordEndless();
    stats.score = this.score;
    stats.gametime = this.gametime;
    stats.totalscore += stats.score;
    if (stats.highscore < stats.score) stats.highscore = stats.score;
    stats.totaltime += stats.gametime;
    if (stats.besttime < stats.gametime) stats.besttime = stats.gametime;
    stats.currentGame = false;
    recordScore(stats);
    syncOnline(stats);
    saveSession();
  }

  /** Apply the Options switches to the running game (the original's toggleBG and friends). */
  applyOptions(): void {
    const stats = this.stats;
    this.applyAudio();

    // Draw Environment (the original's toggleEnvironment) and Draw Coronas
    const wantWeather = stats.drawenvironment && this.level.env !== 0;
    if (!wantWeather && this.weather) {
      this.weather.destroy();
      this.weather = null;
    } else if (wantWeather && !this.weather) {
      this.weather = new Weather(this, this.level.env);
    }
    if (!stats.drawcoronas) {
      for (const fl of this.flares) fl.destroy();
      this.flares = [];
    }

    // Draw Background: rebuild the parallax layer where it was
    const x = this.bg._x;
    const y = this.bg._y;
    this.bg.destroy();
    this.bg = new TileLayer(this, this.tileset, stats.drawbg ? this.back : [[]], DEPTH.BG, true);
    this.bg._x = x;
    this.bg._y = y;
    this.bg.scroll();

    this.hud.gunDisplay(this.player.gunDef().name);
  }

  /** The volume sliders moved (or sound or music was switched off or on). */
  applyAudio(): void {
    applyMix();
    this.sb.active = mix.sound > 0;
    if (!this.sb.active) this.sb.stopAll();
    this.mb.setActive(mix.music > 0);
    this.mb.start(this.paused ? "sMenuLoop" : this.level.bgm, this.paused ? 100 : 90);
    this.mb.refresh();
  }

  override update(_time: number, delta: number): void {
    pollInput();
    this.sb.update();
    if (controls.pauseRequest) {
      controls.pauseRequest = false;
      this.pause();
    }
    if (controls.arsenalRequest) {
      controls.arsenalRequest = false;
      this.openArsenal();
    }
    if (this.paused || this.counting(delta)) return;
    // Convert elapsed time into original frames (32 per second) and never step more than one at a time.
    let steps = Math.min((delta / 1000) * FRAME_RATE, 4);
    while (steps > 0.0001) {
      const f = Math.min(1, steps);
      steps -= f;
      if (this.mode === "play") this.gameFrame(f);
      else if (this.mode === "airdrop") this.airDropFrame(f);
      else if (this.mode === "levelEnd") this.endGameFrame(f);
      else return;
    }
    this.applyCamera();
  }

  /** Port of gameFrame(). `f` is how many original frames this call covers (at most 1). */
  private gameFrame(f: number): void {
    const c = controls;
    const player = this.player;
    this.frameScale = f;

    this.rtStep += f;
    this.rtick = 0;
    if (this.rtStep >= 1) {
      this.rtick = 1;
      this.rtStep -= 1;
    }

    if (this.worldTraining) this.timeSink = true;

    let timeBreak = 0;

    // With Modify held, the change-weapon keys act as the mouse wheel (the original's
    // switchK / switchDownK block), so Modify + Q or E changes the time power.
    if (c.special) {
      if (c.switchUp) {
        if (player.switchK) c.wheel = 1;
        player.switchK = 0;
      } else {
        player.switchK = 1;
      }
      if (c.switchDown) {
        if (player.switchDownK) c.wheel = -1;
        player.switchDownK = 0;
      } else {
        player.switchDownK = 1;
      }
    }

    // Modify + change weapon cycles the time power instead.
    if (c.special && c.wheel) {
      if (this.tMK) {
        this.tMK = 0;
        if (c.wheel >= 0) {
          this.timeMode++;
          if (this.timeMode > 2) this.timeMode = 0;
        } else {
          this.timeMode--;
          if (this.timeMode < 0) this.timeMode = 2;
        }
        this.stats.ctimemode = this.timeMode;
        c.wheel = 0;
        extendModify();
      }
    } else {
      this.tMK = 1;
    }

    if (c.time && player.timeDistortTime > 0 && this.timeKeyD && !player.dead) {
      // medals: time spent with a time power on, and which powers have been tried
      bump(this.stats, "slowmo", f);
      this.stats.counters.timeKinds = (this.stats.counters.timeKinds ?? 0) | (1 << this.timeMode);
      this.cSpeed -= 0.1 * f;
      if (this.timeMode === 0) {
        if (!this.timeSink) player.timeDistortTime -= f;
        if (this.cSpeed < this.minGameSpeed) this.cSpeed = this.minGameSpeed;
      } else if (this.timeMode === 1) {
        if (!this.timeSink) player.timeDistortTime -= f;
        timeBreak = 1;
        if (this.cSpeed < this.minGameSpeed) {
          if (!this.timeSink) player.timeDistortTime -= f;
          this.cSpeed = this.minGameSpeed;
        }
      } else if (this.timeMode === 2) {
        if (!this.timeSink) player.timeDistortTime -= f;
        timeBreak = 2;
        if (this.cSpeed < 0) {
          if (!this.timeSink) player.timeDistortTime -= 2 * f;
          this.cSpeed = 0;
        }
      }
    } else {
      if (!c.time) this.timeKeyD = true;
      if (c.time && player.timeDistortTime <= 0) releaseTimeToggle();
      if (this.cSpeed < 1) {
        if (this.timeMode === 1) timeBreak = 1;
        else if (this.timeMode === 2) timeBreak = 2;
        this.cSpeed += 0.1 * f;
        if (this.cSpeed > 1) this.cSpeed = 1;
      } else {
        this.cSpeed = 1;
      }
    }

    // `move` is 1 when a whole frame of GAME time has passed (slower under time powers).
    let move = 0;
    if (this.cSpeed === 1) {
      move = this.rtick;
      this.moveStep = this.rtStep;
    } else {
      this.moveStep += this.cSpeed * f;
      if (this.moveStep >= 1) {
        move = 1;
        this.moveStep -= 1;
      }
    }

    this.entityFrame();

    const ts = this.cSpeed * f;
    if (this.cSpeed > 0) {
      this.runAll(this.enemyArr, ts, move);
      this.runAll(this.bulletArr, ts, move);
      this.runAll(this.particleArr, ts, move);
      this.runAll(this.entityArr, ts, move);
      this.weather?.frame(ts, move);
    }

    // Under TimeRift / TimeBreak the player keeps moving at full speed.
    for (const p of this.playerArr) {
      if (timeBreak) p.frame(f, this.rtick);
      else p.frame(ts, move);
      if (this.mode !== "play") return;
    }
    // Lens flares lived in the original's player list, so they keep the player's time.
    if (this.flares.length) {
      for (let i = this.flares.length - 1; i >= 0; i--) {
        const fl = this.flares[i];
        if (timeBreak) fl.frame(f, this.rtick);
        else fl.frame(ts, move);
        if (fl.removed) this.flares.splice(i, 1);
      }
    }

    // Medals are checked straight after a kill, and once a second for those that fill up over time.
    if (this.rtick) this.medalClock++;
    if (this.medalSoon || this.medalClock >= FRAME_RATE) {
      this.medalSoon = false;
      this.medalClock = 0;
      this.medalCheck();
    }

    this.cam(this.cSpeed, move, 2, f);
    this.fg.scroll();
    this.bg.scroll();

    this.gametime += ts;
    this.levelRun.real += f;
  }

  private runAll(arr: Frameable[], timeStep: number, move: number): void {
    for (let i = arr.length - 1; i >= 0; i--) {
      const o = arr[i];
      if (o && !o.removed) o.frame(timeStep, move);
    }
  }

  /** Port of airDropFrame(): the player drifts down under a parachute, then play begins. */
  private airDropFrame(f: number): void {
    const p = this.player;
    this.frameScale = f;
    p._x -= 1 * f;
    p._y += 2 * f;
    if (p._x < this.adopx) {
      p._x = this.adopx;
      p.setChute(false);
      p.gunrotation = p.realgunrotation = 89;
      // the parachute drifts away
      const chute = this.chute;
      this.chute = null;
      if (chute) {
        const c = new Clip(chute);
        let scale = 100;
        c.frame = (ts, mv) => {
          c._x -= 1 * ts;
          c._y -= 1 * ts;
          if (mv) {
            scale = Math.max(0, scale - 1);
            chute.setScale(scale / 100, 1);
          }
          if (c._x < -this.fg._x - chute.width || scale <= 0) this.removeArray(c, this.particleArr);
        };
        this.particleArr.push(c);
      }
      this.mode = "play";
    }
    p.sync();
    this.chute?.setPosition(p._x + p.w2, p._y + 10);
    // The original ran the weather during the air drop too.
    this.rtStep += f;
    let tick = 0;
    if (this.rtStep >= 1) {
      tick = 1;
      this.rtStep -= 1;
    }
    this.weather?.frame(f, tick);
    this.cam(1, 1, 2, f);
    this.fg.scroll();
    this.bg.scroll();
  }

  // ================================================================== camera

  /**
   * Port of playerCam(). `perc` is the easing divisor (1 = jump straight there);
   * `f` scales the easing so it takes the same real time at any frame rate.
   */
  private cam(timeStep: number, move: number, perc: number, f: number): void {
    const ct = this.player;
    const fg = this.fg;
    const bg = this.bg;

    // Sideways this is the original's camera, limits and all; VIEW_PAD then moves the view's
    // left edge out, so the original's view stays in the middle of a wide one.
    let cx = -(ct._x + ct.w2) + ORIG_SPW / 2;
    let cy = -(ct._y + ct.h - 25) + SPH / 2 + ct.h * 1.3;

    cx += ct.xcamdif;
    if (cx < -this.clr + ORIG_SPW) cx = -this.clr + ORIG_SPW;
    if (cx > -this.cll) cx = -this.cll;
    cx += VIEW_PAD;

    if (cy > 0) cy = 0;
    cy += ct.ycamdif;
    if (cy < -(this.h - STH) * TH) cy = -(this.h - STH) * TH;

    this.camshake = Math.max(this.baseshake, this.camshake);
    if (this.camshake) {
      const cs = Math.min(this.camshake, 50);
      if (move) {
        this.camshake--;
        this.csx = (-cs + random(cs * 2)) * timeStep;
        this.csy = (-cs + random(cs * 2)) * timeStep;
      }
      cx += this.csx;
      cy += this.csy;
    }

    const k = perc === 1 ? 1 : 1 - Math.pow(1 - 1 / perc, f);

    if (cx !== fg._x || perc === 1 || this.levelScroll) {
      const cax = (cx - fg._x) * k;
      fg._x += cax;
      if (this.stats.drawbg && bg.w > 0) {
        bg._x += cax / 2;
        bg._x -= this.levelScroll * f;
        const half = (bg.w / 2) * TW;
        while (bg._x > 0) bg._x -= half;
        while (bg._x < -half) bg._x += half;
      }
    }

    if (cy !== fg._y || perc === 1) {
      const cay = (cy - fg._y) * k;
      fg._y += cay;
      if (this.stats.drawbg && bg.w > 0) {
        const minfg = -(this.h - STH) * TH;
        const fgdif = fg._y - minfg;
        bg._y = Math.min(0, -(bg.h - STH) * TH + fgdif / 2);
      }
    }
  }

  private applyCamera(): void {
    this.cameras.main.setScroll(-this.fg._x, -this.fg._y);
  }

  addCamShake(num: number, trim: boolean): void {
    // The big untrimmed shakes are the A-Bomb and the Black Hole Generator.
    if (!trim) buzz("boom");
    if (trim) {
      if (this.camshake < 15) this.camshake = Math.min(this.camshake + num, 15);
    } else {
      this.camshake += num;
    }
  }

  /** Tint the whole view (the original's Color transform on `world`); null clears it. */
  setWorldFlash(color: number | null): void {
    if (color === null) {
      this.worldFlash.setVisible(false);
    } else {
      // The original added 150/255 to one colour channel.
      const r = (color >> 16) & 0xff ? 150 : 0;
      const gch = (color >> 8) & 0xff ? 150 : 0;
      const b = color & 0xff ? 150 : 0;
      this.worldFlash.setFillStyle((r << 16) | (gch << 8) | b).setVisible(true);
    }
  }

  // ================================================================== collision helpers

  /**
   * Port of checkDown(): where would this object land on tile (x, y)?
   * Returns the y to snap to, or 0 if it does not land.
   */
  checkDown(o: Lander, x: number, y: number, timeStep: number, overShoot: boolean): number {
    const t = this.colAt(x, y);
    const xd = (o._x + o.w2) % TW;
    let yd: number;
    if (t & UP && y > o.ob) {
      return y * TH - o.h;
    } else if (t & PUSHUP) {
      return y * TH - o.h;
    } else if (t & ANGLEUP) {
      yd = (y + 1) * TH - o.h - xd;
    } else if (t & ANGLEDOWN) {
      yd = (y + 1) * TH - o.h - (TW - xd);
    } else if (t & SOFTANGLEUPSTART) {
      yd = (y + 1) * TH - o.h - xd / 2;
    } else if (t & SOFTANGLEUPEND) {
      yd = (y + 1) * TH - o.h - xd / 2 - TH / 2;
    } else if (t & SOFTANGLEDOWNSTART) {
      yd = (y + 1) * TH - o.h - (TW - xd) / 2 - TH / 2;
    } else if (t & SOFTANGLEDOWNEND) {
      yd = (y + 1) * TH - o.h - (TW - xd) / 2;
    } else {
      return 0;
    }
    if (o._y >= yd - 10 * timeStep || overShoot) return yd;
    return 0;
  }

  /** Port of breakTile(): destroy a breakable tile. */
  breakTile(x: number, y: number): boolean {
    if (this.colAt(x, y) & BREAKABLE) {
      const tile = this.map[y][x];
      this.col[y][x] = 0;
      this.map[y][x] = 0;
      this.fg.invalidate();
      this.addParticle(1, "crumble", x * TW + TW / 2, y * TH + TH / 2, 4, 4, 10, tile);
      this.addCamShake(7, true);
      buzz("bump");
      bump(this.stats, "tiles");
      return true;
    }
    return false;
  }

  // ================================================================== objects

  /** Port of removeArray(): take an object out of its list and delete it. */
  removeArray(obj: Frameable | null | undefined, arr: Frameable[]): void {
    if (!obj) return;
    const i = arr.indexOf(obj);
    if (i >= 0) arr.splice(i, 1);
    obj.removed = true;
    obj.destroy?.();
  }

  /** Create a one-image object in the given list (the original's addObject). */
  addClip(key: string, x: number, y: number, depth: number, arr: Frameable[]): Clip {
    const c = new Clip(this.add.image(x, y, key).setDepth(depth));
    c.arr = arr as Clip[];
    arr.push(c);
    return c;
  }

  /** Port of particleFrame(): a bouncing, spinning bit of debris. */
  private particleFrame(c: Clip, timeStep: number, move: number): void {
    if (move) {
      if (c.yspeed < TW / 2) c.yspeed++;
    }
    c._y += c.yspeed * timeStep;
    if (this.colAt(int(c._x / TW), int(c._y / TH)) !== 0) {
      c._y -= c.yspeed * timeStep;
      c.yspeed *= -0.5;
      if (c.yspeed > -2) {
        this.removeArray(c, c.arr);
        return;
      }
    }
    c._x += c.xspeed * timeStep;
    if (this.colAt(int(c._x / TW), int(c._y / TH)) !== 0) {
      c._x -= c.xspeed * timeStep;
      c.xspeed *= 0.5;
    }
    c._rotation += c.rspeed * timeStep;
    if (c._y > -this.fg._y + SPH * 2) this.removeArray(c, c.arr);
  }

  /**
   * A quarter of a tile's own picture, as a texture frame, for wall debris.
   * LAYOUT: the original's "<tileset>Crumble" clips could not be read from the .fla,
   * so a piece of the wall that was broken stands in for them.
   */
  private crumbleFrame(tile: number): string | null {
    const tex = this.textures.get(this.tileset);
    if (tile <= 0 || !tex.has(String(tile))) return null;
    const q = random(4);
    const name = `crumble${tile}_${q}`;
    if (!tex.has(name)) {
      const fr = tex.get(tile);
      const w = Math.floor(fr.cutWidth / 2);
      const h = Math.floor(fr.cutHeight / 2);
      tex.add(name, 0, fr.cutX + (q % 2) * w, fr.cutY + (q >> 1) * h, w, h);
    }
    return name;
  }

  /**
   * Port of addParticle(): `type` is "metalShard" or "crumble" (the original's
   * tileset + "Crumble"). For crumble, `tile` is the tile that broke.
   */
  addParticle(
    num: number, type: string, x: number, y: number, xr: number, yr: number, rotr: number, tile = 0,
  ): void {
    if (!this.stats.drawparticles) return;
    for (let i = 0; i < num; i++) {
      const chunk = type === "crumble" ? this.crumbleFrame(tile) : null;
      let o: Clip;
      if (chunk) {
        o = new Clip(this.add.image(x, y, this.tileset, chunk).setDepth(DEPTH.GAME));
        o.arr = this.particleArr as Clip[];
        this.particleArr.push(o);
      } else {
        o = this.addClip(`shard${random(4)}`, x, y, DEPTH.GAME, this.particleArr);
      }
      o.xspeed = -xr + random(xr * 2);
      o.yspeed = yr < 0 ? -random(-yr) : -yr + random(yr * 2);
      o._rotation = random(360);
      o.rspeed = -rotr + random(rotr * 2);
      o.frame = (ts, mv) => this.particleFrame(o, ts, mv);
    }
  }

  /** A puff of smoke that grows and fades (the original's smokeFrame). `scale` is in percent. */
  addSmoke(x: number, y: number, scale: number): void {
    const o = this.addClip("smoke", x, y, DEPTH.GAME, this.particleArr);
    let s = scale;
    o.scale(s);
    o.frame = (ts) => {
      s += 5 * ts;
      o.scale(s);
      o._alpha -= 10 * ts;
      if (o._alpha < 0) this.removeArray(o, o.arr);
    };
  }

  /** Port of ejectBrass(): pop a spent shell out of the player's gun. */
  ejectBrass(frame: number, xs: number, ys: number): void {
    if (!this.stats.drawbrass) return;
    const p = this.player.ejectPoint();
    const key = frame === 1 ? "brass_shotgun" : frame === 2 ? "brass_bullet" : "brass_rocket";
    const o = this.addClip(key, p.x, p.y, DEPTH.GAME, this.particleArr);
    o.xspeed = xs;
    o.yspeed = ys;
    o._rotation = random(360);
    o.rspeed = -10 + random(20);
    o.frame = (ts, mv) => this.particleFrame(o, ts, mv);
  }

  /** Port of throwGun(): toss away an empty gun. */
  throwGun(def: GunDef, x: number, y: number): void {
    const o = this.addClip(def.plain, x, y, DEPTH.OVERGAME, this.particleArr);
    o.xspeed = -2 + 4;
    o.yspeed = -5;
    o._rotation += -10 + random(20);
    o.rspeed = -5 + random(10);
    o.frame = (ts, mv) => this.particleFrame(o, ts, mv);
  }

  /** The muzzle flash: fades over four ticks (the original's muzzleFrame). */
  addMuzzleFlash(x: number, y: number, rotation: number, flash: number): void {
    const key = `muzzle${flash}`;
    if (!this.textures.exists(key)) return;
    const o = this.addClip(key, x, y, DEPTH.GAME, this.particleArr);
    o.img.setOrigin(0, 0.5);
    o._rotation = rotation;
    o.frame = (_ts, mv) => {
      if (mv) o._alpha -= 25;
      if (o._alpha <= 0) this.removeArray(o, o.arr);
    };
  }

  private explosionClip(x: number, y: number): Clip {
    const t = this.addClip("explosion0", x, y, DEPTH.GAME, this.bulletArr);
    t.frames = Array.from({ length: 15 }, (_, i) => `explosion${i}`);
    t._rotation = random(360);
    return t;
  }

  /**
   * Port of addExplosion() + explosionFrame(): hurts enemies during its first half.
   * `kind` picks the art: the normal blast, the Anytime's purple one, or a goo splat.
   */
  addExplosion(
    x: number, y: number, damage: number, shake: number, kind: "explosion" | "purple" | "goo" = "explosion",
  ): Clip {
    const t = this.explosionClip(x, y);
    if (kind === "purple") {
      // LAYOUT: one image that swells and fades over the same 15 ticks (a guess)
      t.frames = Array.from({ length: 15 }, () => "purple_boom");
      t.gotoAndStop(1);
      t.scale(30);
    } else if (kind === "goo") {
      t.frames = ["goo_splat0", "goo_splat0", "goo_splat1", "goo_splat1", "goo_splat2", "goo_splat2"];
      t.gotoAndStop(1);
    }
    t.damage = damage;
    t.frame = (ts, mv) => {
      if (mv) {
        t.nextFrame();
        if (kind === "purple") {
          const k = t.currentFrame / t.totalFrames;
          t.scale(30 + 70 * k);
          t._alpha = 100 * (1 - k * k);
        }
      }
      if (t.currentFrame === t.totalFrames) {
        this.removeArray(t, t.arr);
        return;
      }
      if (t.damage && t.currentFrame < t.totalFrames / 2) {
        const mine = t.bounds();
        for (let i = this.enemyArr.length - 1; i >= 0; i--) {
          const e = this.enemyArr[i];
          if (rectsOverlap(mine, e.bounds())) e.health -= t.damage * ts;
        }
      }
    };
    this.addCamShake(shake, true);
    buzz(shake >= 10 ? "boom" : "bump");
    this.sb.start("sExplosion");
    return t;
  }

  /** Port of attachEnvFlare(): a lens flare that follows `targ` for `t` ticks (Draw Coronas). */
  addFlare(t: number, targ: FlareTarget): void {
    if (!this.stats.drawcoronas) return;
    this.flares.push(new Flare(this, t, targ));
  }

  /**
   * The A-Bomb's mushroom cloud (the original's "nuke" clip at 150% size).
   * Like any explosion it hurts enemies it overlaps during its first half.
   * LAYOUT: the original animation could not be read; this one is built from its four images.
   */
  addNuke(x: number, y: number, damage: number): FlareTarget {
    const S = 1.5;
    const TOTAL = 44;
    const part = (key: string, ox: number, oy: number): Phaser.GameObjects.Image =>
      this.add.image(x, y, key).setOrigin(ox, oy).setDepth(DEPTH.GAME);
    const flash = part("bigboom", 0.5, 0.5).setBlendMode(Phaser.BlendModes.ADD);
    const smoke = part("nuke_smoke", 0.5, 0.8);
    const stalk = part("nuke_stalk", 0.5, 1);
    const ring = part("nuke_ring", 0.5, 0.5);
    const top = part("nuke_top", 0.5, 0.6);
    const parts = [flash, smoke, stalk, ring, top];
    let t = 0;
    const draw = (): void => {
      const k = Math.min(1, t / TOTAL);
      const rise = Math.min(1, k * 2.2);
      const fade = k < 0.7 ? 1 : Math.max(0, 1 - (k - 0.7) / 0.3);
      flash.setScale(0.3 + k * 2).setAlpha(Math.max(0, 1 - k * 4));
      smoke.setScale(S * (0.6 + k * 1.2)).setAlpha(fade * 0.9);
      stalk.setScale(S * (0.7 + 0.3 * rise), S * rise).setAlpha(fade);
      const stalkTop = y - 97 * S * rise;
      top.setPosition(x, stalkTop).setScale(S * (0.4 + 0.6 * rise + 0.2 * k)).setAlpha(fade);
      ring.setPosition(x, y - 40 * S * rise).setScale(S * (0.5 + k * 1.4)).setAlpha(fade * (1 - k));
    };
    draw();
    const cloud: Frameable & FlareTarget & { blackhole: boolean } = {
      blackhole: true,
      _x: x,
      _y: y,
      frame: (ts, mv) => {
        if (mv) t++;
        draw();
        if (t >= TOTAL) {
          this.removeArray(cloud, this.bulletArr as Frameable[]);
          return;
        }
        if (t < TOTAL / 2) {
          const mine: Rect = { x: x - 120 * S, y: y - 170 * S, w: 240 * S, h: 190 * S };
          for (let i = this.enemyArr.length - 1; i >= 0; i--) {
            const e = this.enemyArr[i];
            if (rectsOverlap(mine, e.bounds())) e.health -= damage * ts;
          }
        }
      },
      destroy: () => {
        for (const p of parts) p.destroy();
      },
    };
    (this.bulletArr as Frameable[]).push(cloud);
    this.sb.start("sExplosion");
    return cloud;
  }

  /** A silent, harmless explosion puff (used on falling wrecks). `scale` is in percent. */
  addPlainExplosion(x: number, y: number, scale: number): void {
    const t = this.explosionClip(x, y);
    t.scale(scale);
    t.frame = (_ts, mv) => {
      if (mv) t.nextFrame();
      if (t.currentFrame === t.totalFrames) this.removeArray(t, t.arr);
    };
  }

  /** Blood splash when the player is hit. */
  addBlood(x: number, y: number): void {
    const t = this.addClip("blood0", x, y, DEPTH.OVERGAME, this.particleArr);
    t.frames = Array.from({ length: 8 }, (_, i) => `blood${i}`);
    if (random(10) > 5) t.img.setFlipX(true);
    t.frame = (_ts, mv) => {
      if (mv) t.nextFrame();
      if (t.currentFrame === t.totalFrames) this.removeArray(t, t.arr);
    };
  }

  /** Port of addCenteredPopUp(): a text box centred above (x, y). */
  addCenteredPopUp(x: number, y: number, str: string, animate: boolean, color = 0x000000, alpha = 50): Popup {
    const r = (color >> 16) & 0xff;
    const gch = (color >> 8) & 0xff;
    const b = color & 0xff;
    const text = this.add
      .text(x, y, apart(str), {
        fontFamily: GAME_FONT,
        fontSize: "12px",
        color: "#ffffff",
        align: "center",
        backgroundColor: `rgba(${r},${gch},${b},${alpha / 100})`,
        padding: { x: 3, y: 3 },
        resolution: this.K,
      })
      .setOrigin(0.5, 1)
      .setDepth(DEPTH.GAME);
    if (text.x - text.width / 2 < 0) text.x = text.width / 2;
    const p = new Popup(text);
    p.frame = (ts, mv) => {
      if (mv) p.t++;
      if (p.t > (animate ? 50 : 100)) {
        p._alpha -= 10 * ts;
        if (p._alpha <= 0) {
          this.removeArray(p, this.particleArr);
          return;
        }
      }
      if (animate) p.text.y -= 1 * ts;
    };
    this.particleArr.push(p);
    return p;
  }

  /** Port of dropItem(): an item box (see game/items.ts). */
  dropItem(x: number, y: number, type: number, under: boolean): void {
    dropItem(this, x, y, type, under);
  }

  private farOffScreen(x: number, y: number): boolean {
    return x < this.fg.x - 4 || x > this.fg.x + STW + 4 || y < this.fg.y - 4 || y > this.fg.y + STH + 4;
  }

  // ------------------------------------------------------------------ targets

  /** Port of addTarget(). */
  private addTarget(o: EntityDef): Target {
    const t = new Target(this, o);
    this.enemyArr.push(t);
    t.frame(0, 0);
    return t;
  }

  /** Port of addTargetSpawner() + targetSpawnerFrame(): keeps a practice target in place. */
  private addTargetSpawner(o: EntityDef): boolean {
    let current: Target | null = null;
    let t = 0;
    const spawner: Frameable = {
      frame: (ts, mv) => {
        if (!current || current.removed) {
          if (t > 100 || t === 0) {
            current = this.addTarget({ t: TARGET, x: o.x, y: o.y, p: 0, a: [] });
            current._alpha = 0;
          }
          if (mv) t++;
        } else {
          if (!current.vis) {
            current._alpha = Math.min(100, current._alpha + 10 * ts);
            if (current._alpha >= 100) current.vis = true;
          }
          t = 1;
        }
        if (this.farOffScreen(o.x, o.y)) {
          this.storeEntity(o);
          if (current && !current.removed) this.removeArray(current, this.enemyArr);
          this.forget(spawner, this.entityArr);
        }
      },
    };
    this.entityArr.push(spawner);
    return true;
  }

  /** The original's removeArrayNoClip(): drop from a list without destroying. */
  private forget(obj: Frameable, arr: Frameable[]): void {
    const i = arr.indexOf(obj);
    if (i >= 0) arr.splice(i, 1);
  }

  // ------------------------------------------------------------------ enemy spawners

  /**
   * Port of addSpawner() + spawnerFrame(): the main objective of most levels.
   * Sends in `num` enemies one at a time; when the last is destroyed the level is won.
   */
  private addSpawner(o: EntityDef): boolean {
    const lockl = o.x * TW;
    const lockr = lockl + o.p * TW + ORIG_SPW;
    let num = int(Number(o.a[0]));
    const types = int(Number(o.a[1]));

    if (!(VIEW_PAD - this.fg._x >= lockl)) return false;

    if (o.p !== -1) {
      this.cll = lockl;
      this.clr = lockr;
    }

    let current: Enemy | null = null;
    let destroyed = 0;
    let nextHealth = 0;
    let dropItemNum = 0;
    const spawner: Frameable = {
      frame: () => {
        if (current && !current.removed) return;
        if (num !== -1) {
          num--;
          if (num < 0) {
            this.cll = 0;
            this.clr = this.w * TW;
            this.heliSpawner = false;
            this.forget(spawner, this.entityArr);
            if (!this.gameOver) this.nextLevel();
            return;
          }
        }
        const fromRight = random(100) > 50 || destroyed === 0;
        const e: EntityDef = {
          t: ENEMY,
          x: fromRight ? this.fg.x + STW + 2 : this.fg.x - 4,
          y: this.fg.y + 2,
          p: types,
          a: [],
        };
        if (destroyed === 0) {
          if (types >= ENEMY_HELI) {
            nextHealth = 14;
            dropItemNum = 2;
          } else {
            nextHealth = 30;
            dropItemNum = 3;
          }
        }
        this.heliSpawnerKilled = destroyed;
        destroyed++;
        if (num !== 0) {
          if (destroyed % dropItemNum === 0) {
            e.p |= ENEMY_DROPITEM;
            if (destroyed === nextHealth) {
              nextHealth *= 2;
              e.a = ["-1"];
            } else {
              e.a = ["-2"];
            }
          }
        }
        current = addEnemy(this, e);
      },
    };
    this.entityArr.push(spawner);

    this.heliSpawner = true;
    this.heliSpawnerTotal = num;
    this.heliSpawnerKilled = 0;
    return true;
  }

  /** Port of addEnemySpawner() + enemySpawnerFrame(): re-creates a ground enemy every so often. */
  private addEnemySpawner(o: EntityDef): boolean {
    let current: Enemy | null = null;
    let t = Number.POSITIVE_INFINITY;
    const delay = Number(o.a[0]);
    const spawner: Frameable = {
      frame: (ts, mv) => {
        if (mv) t++;
        const alive = current !== null && !current.removed;
        const near =
          o.x > this.fg.x - 4 && o.x < this.fg.x + STW + 4 && o.y > this.fg.y - 4 && o.y < this.fg.y + STH + 10;
        if (near || alive) {
          if (!alive) {
            if (t > delay) {
              current = addEnemy(this, { t: ENEMY, x: o.x, y: o.y, p: o.p, a: [], f: true });
              if (current) current._alpha = 0;
            }
          } else if (current) {
            if (!current.vis) {
              current._alpha = Math.min(100, current._alpha + 10 * ts);
              if (current._alpha >= 100) current.vis = true;
            }
            t = 1;
          }
        } else {
          t = Number.POSITIVE_INFINITY;
        }
      },
    };
    this.entityArr.push(spawner);
    return true;
  }

  // ------------------------------------------------------------------ help pods and the flag

  /** Port of addHelper() + helperFrame(): a pod that shows a hint while the player touches it. */
  private addHelper(o: EntityDef): boolean {
    const img = this.add.image(o.x * TW, o.y * TH + 1, "helppod").setOrigin(0, 0).setDepth(DEPTH.GAME);
    const t = new Helper(img);
    t.blackhole = true;
    if (o.p & HELPER_HIDDEN) t._visible = false;
    const w2 = 16;
    const h2 = 16;
    t.frame = () => {
      const y = int((t._y + h2) / TH);
      const x = int((t._x + w2) / TW);
      const touching = rectsOverlap({ x: t._x, y: t._y, w: 32, h: 32 }, this.player.getHit());
      if (touching) {
        const str = hintText(o.a[0] ?? "");
        if (o.p & HELPER_ONCE) {
          this.addCenteredPopUp(t._x + w2, t._y - h2, str, false, 0x000000);
          this.removeArray(t, this.particleArr);
          return;
        }
        if (!t.popup || t.popup.removed) {
          t.popup = this.addCenteredPopUp(t._x + w2, t._y - h2, str, false, 0x00ff00, 75);
        }
        t.popup.t = 0;
        t.popup._alpha = 100;
      } else if (t.popup) {
        this.removeArray(t.popup, this.particleArr);
        t.popup = null;
      }
      if (this.farOffScreen(x, y)) {
        this.storeEntity(o);
        if (t.popup) this.removeArray(t.popup, this.particleArr);
        this.removeArray(t, this.particleArr);
      }
    };
    t.arr = this.particleArr as Clip[];
    this.particleArr.push(t);
    return true;
  }

  /** Port of addLevelFlag() + levelFlagFrame(): touching the flag finishes the level. */
  private addLevelFlag(o: EntityDef): boolean {
    const img = this.add.image(o.x * TW, o.y * TH + 1, "flag").setOrigin(0, 0).setDepth(DEPTH.GAME);
    const t = new Clip(img);
    t.blackhole = true;
    t.frame = () => {
      const hit: Rect = { x: t._x, y: t._y, w: 32, h: 32 };
      if (rectsOverlap(hit, this.player.getHit())) {
        this.nextLevel();
        return;
      }
      if (this.farOffScreen(int(t._x / TW), int(t._y / TH))) {
        this.storeEntity(o);
        this.removeArray(t, this.particleArr);
      }
    };
    t.arr = this.particleArr as Clip[];
    this.particleArr.push(t);
    return true;
  }

  // ================================================================== level flow

  /** Port of nextLevel(): show "level complete", then move on after two seconds. */
  nextLevel(): void {
    if (this.mode !== "play" || this.gameOver) return;
    this.mode = "levelEnd";
    this.banner = this.add
      .image(SPW / 2, SPH / 2, "levelcomplete")
      .setScrollFactor(0)
      .setDepth(DEPTH.HUD);
    this.mb.stop();
    this.sb.start("sEndLevel");
    this.egf = 0;

    // The original announced the level's weapon unlock on its between-levels screen.
    const gu = this.level.gunUnlock;
    if (gu >= 0 && !this.stats.guns[gu].unlocked) {
      this.add
        .text(SPW / 2, SPH / 2 + 40, apart(`${guns[gu].name} unlocked!`), {
          fontFamily: GAME_FONT,
          fontSize: "14px",
          fontStyle: "bold",
          color: "#ffffff",
          stroke: "#000000",
          strokeThickness: 4,
          resolution: this.K,
        })
        .setOrigin(0.5, 0)
        .setScrollFactor(0)
        .setDepth(DEPTH.HUD);
    }
  }

  /** Port of endGameFrame(). */
  private endGameFrame(f: number): void {
    this.egf += f;
    if (this.egf > FRAME_RATE * 2) this.nextLevelDo();
  }

  /** Port of nextLevelDo(): carry weapons and score over and start the next level. */
  private nextLevelDo(): void {
    const stats = this.stats;
    const player = this.player;
    if (!this.worldTraining) {
      for (let i = 0; i < stats.guns.length; i++) stats.guns[i].ammo = player.guns[i].bullets;
      stats.cgun = stats.guns[player.cgun].ammo > 0 ? player.cgun : 2;
    }
    const healthbonus = Math.max(0, int((player.health / player.maxHealth) * 100));
    this.score += healthbonus;
    stats.inLevel = false;

    // Finishing a level unlocks its weapon (the Bow & Arrow comes with unlimited arrows).
    // This comes before the medals, so a weapon-count medal is earned here, with its bonus.
    const gu = this.level.gunUnlock;
    let unlocked = -1;
    if (gu >= 0 && !stats.guns[gu].unlocked) {
      stats.guns[gu].unlocked = true;
      if (gu === 1) stats.guns[gu].ammo = Number.POSITIVE_INFINITY;
      unlocked = gu;
    }

    // Beaten by playing: counts for the medals.
    stats.beaten[this.levelIndex] = true;
    this.medalLevelEnd();
    this.medalCheck();
    const news = this.recordLevel(true);

    stats.level++;
    // After the last level, go round again (the original returned to its menu).
    if (stats.level >= levels.length) stats.level = 1;
    stats.levels[stats.level] = true;
    stats.currentGame = true;
    stats.score = this.score;
    stats.gametime = this.gametime;

    // Stay frozen behind the between-levels screen; it starts the next level.
    this.mode = "gameOver";
    saveSession();
    this.hud.setLow(false);
    showNextLevel({
      completed: this.levelIndex,
      healthbonus,
      unlocked,
      time: this.gametime - this.levelStart,
      score: news.earned,
      newScore: news.score,
      newTime: news.time,
      accuracy: this.accuracy(),
      flawless: !this.levelRun.damaged,
    });
  }

  /** Bullets that hit in this level, in percent, or -1. (The Training Zone has nothing that counts as a target.) */
  private accuracy(): number {
    const run = this.levelRun;
    return run.bullets > 0 && this.levelIndex > 0 ? Math.min(100, Math.floor((run.bulletHits * 100) / run.bullets)) : -1;
  }

  /** Keep how this level went, if it is among the best. Says whether it beat an earlier score or time. */
  private recordLevel(cleared: boolean): { score: boolean; time: boolean; earned: number } {
    const run = this.levelRun;
    const level = LEVEL_IDS[this.levelIndex];
    const earned = Math.max(0, this.score - run.startScore - run.medalScore);
    if (cleared) tally(this.stats, level).clears++;
    const news = addResult(this.stats, {
      level,
      score: Math.round(earned),
      time: Math.max(1, Math.round(this.gametime - this.levelStart)),
      real: Math.round(run.real),
      accuracy: this.accuracy(),
      kills: run.destroyed,
      health: Math.max(0, Math.round((this.player.health / this.player.maxHealth) * 100)),
      flawless: !run.damaged,
      fresh: run.fresh,
      cleared,
    });
    return { ...news, earned };
  }

  /** Zone X never ends, so its result is taken when the player dies or quits. */
  private recordEndless(): void {
    if (this.levelIndex === ZONE_X && this.score > this.levelRun.startScore + this.levelRun.medalScore) this.recordLevel(false);
  }

  /** Port of death(): the player has run out of health. */
  death(): void {
    // Only during play: if the level was completed earlier in this same frame, it stays completed.
    if (this.gameOver || this.mode !== "play") return;
    this.gameOver = true;
    const stats = this.stats;
    stats.inLevel = false;
    buzz("death");
    bump(stats, "deaths");
    this.medalCheck();
    this.recordEndless();
    stats.score = this.score;
    stats.gametime = this.gametime;
    stats.totalscore += stats.score;
    this.newBest = stats.score > stats.highscore;
    if (stats.highscore < stats.score) stats.highscore = stats.score;
    stats.totaltime += stats.gametime;
    if (stats.besttime < stats.gametime) stats.besttime = stats.gametime;
    if (stats.worsttime > stats.gametime || stats.worsttime === 0) stats.worsttime = stats.gametime;
    recordScore(stats);
    syncOnline(stats);
    saveSession();

    this.hud.setLow(false);
    const p = this.player;
    this.setWorldFlash(0xff0000);
    this.throwGun(p.gunDef(), p._x + p.w2, p._y + p.h2);
    p.die();
  }

  /** Port of deathDo(): the death animation has finished; show the Game Over screen. */
  deathDo(): void {
    if (this.mode !== "play") return;
    this.mode = "gameOver";
    this.mb.start("sMenuLoop", 100);
    saveSession();
    showGameOver({ level: this.levelIndex, best: this.newBest, note: this.progressNote() });
  }

  // ================================================================== medals

  /**
   * Hand out any medals whose target has just been reached: the pop-up, a vibration,
   * and the medal's points x 100 added to this game's score. (See game/medals.ts.)
   */
  medalCheck(): void {
    if (!session.saving) return; // the developer test modes earn nothing
    let any = false;
    for (;;) {
      const earned = checkMedals(this.stats, this.score);
      if (earned.length === 0) break;
      any = true;
      for (const m of earned) {
        this.score += TIER_POINTS[m.tier];
        this.levelRun.medalScore += TIER_POINTS[m.tier];
        showMedalToast(m);
      }
    }
    if (any) {
      buzz("medal");
      this.sb.start("sPickup");
      syncOnline(this.stats);
      // Keep it even if the app is closed before the level ends.
      this.checkpoint();
    }
  }

  /** An enemy that scores was destroyed (called from enemyKill). */
  medalKill(heli: boolean): void {
    const s = this.stats;
    const p = this.player;
    const run = this.levelRun;
    run.destroyed++;
    if (p.hyperJump) bump(s, "hyperKills");
    if (heli) {
      run.helis++;
      if (p.cgun === 0) bump(s, "knifeHelis");
      if (p.cgun === 1) bump(s, "bowHelis");
      if (this.levelIndex === ZONE_X) raise(s, "zoneX", run.helis);
    }
    // kills close together, in real seconds
    const now = this.time.now;
    run.kills.push(now);
    while (run.kills.length && now - run.kills[0] > 3000) run.kills.shift();
    raise(s, "multi3", run.kills.length);
    raise(s, "multi2", run.kills.filter((t) => now - t <= 2000).length);
    this.medalSoon = true;
  }

  /** A level was finished: the medals measured per level. */
  private medalLevelEnd(): void {
    const s = this.stats;
    const p = this.player;
    const run = this.levelRun;
    if (this.levelIndex === 0) {
      raise(s, "training", 1);
      return;
    }
    bump(s, "levelsDone");
    bump(s, "run");
    raise(s, "runBest", s.counters.run ?? 0);
    if (!run.damaged) bump(s, "flawless");
    if (p.health <= p.maxHealth * 0.1) bump(s, "closeCalls");

    // Accuracy counts bullets: each shotgun pellet is one, and a bullet that hits two
    // enemies is still one hit (the Statistics screen counts differently, as the original did).
    const total = run.bullets;
    const accuracy = total > 0 ? Math.min(100, Math.floor((run.bulletHits * 100) / total)) : 0;
    if (total >= 30) raise(s, "acc30", accuracy);
    if (total >= 50) raise(s, "acc50", accuracy);
    const fired = s.guns.map((gun, i) => gun.shotsfired - (run.shots[i] ?? 0));
    // nothing but the Pistol (gun 3) fired, on a level with helicopters
    if (run.helis > 0 && fired[3] > 0 && fired.every((n, i) => i === 3 || n === 0)) bump(s, "pistolLevels");
  }
}
