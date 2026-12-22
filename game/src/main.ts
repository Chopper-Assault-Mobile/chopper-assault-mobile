import Phaser from "phaser";
import { SPH, SPW, VIEW_PAD, setViewShape } from "./consts";
import { initGamepad, pad, pollGamepad } from "./gamepad";
import { buzzLog } from "./haptics";
import { controls, initInput, touch } from "./input";
import { applyMix, initMute } from "./mute";
import { initNative } from "./native";
import { initShop } from "./shop";
import { loadSession, readStart, session, writeStart } from "./save";
import { BootScene } from "./scenes/BootScene";
import { GameScene } from "./scenes/GameScene";
import { MenuScene } from "./scenes/MenuScene";
// The one lettering of the whole game (SIL Open Font License); its numbers are our own (style.css).
import "@fontsource/pixelify-sans/400.css";
import "@fontsource/pixelify-sans/600.css";
import "./style.css";
import { initTouch } from "./touch";
import { handleBack, initUI, isOpen, purchasesChanged } from "./ui";

// The game keeps the original view, 448x320, and shows more of the level on each side where
// the screen is wider than that (setViewShape in consts.ts). Phones are always played
// sideways, but can still report their upright size while the app starts.
function screenShape(): number {
  const w = window.innerWidth;
  const h = window.innerHeight;
  if (window.matchMedia("(pointer: coarse)").matches) return Math.max(w, h) / Math.min(w, h);
  return w / h;
}

// The most dots the game's picture may have. A real iPhone 16 Pro Max (iOS 27.2) runs it at
// 3306 x 1520 (5.0 million), but at 3480 x 1600 (5.6 million) iOS kills the page as soon as it
// draws, again and again: a black screen flashing white. The simulator does not show this.
// 3.7 million is about what that phone's own screen has, so more would not look any sharper.
const MAX_DOTS = 3_700_000;

// To stay sharp on high-resolution phone screens the game is drawn K times larger and the
// browser scales that to fit the screen.
function renderScale(): number {
  const dpr = window.devicePixelRatio || 1;
  const long = Math.max(window.screen.width, window.screen.height) * dpr;
  const short = Math.min(window.screen.width, window.screen.height) * dpr;
  const fit = Math.min(long / SPW, short / SPH);
  let K = Math.max(2, Math.min(5, Math.ceil(fit)));
  while (K > 2 && SPW * K * SPH * K > MAX_DOTS) K--;
  return K;
}

/** Starts in a row that may die before the game is up. After that the picture is made smaller. */
const BAD_STARTS = 3;

/**
 * Safety net for phones nobody has tried: if the page keeps being killed while it starts, draw
 * a smaller picture from then on instead of flashing for ever. A start counts as good once the
 * game has run for five seconds, or when the player leaves it before that.
 */
async function safeScale(K: number): Promise<number> {
  const record = await readStart();
  if (record.tries >= BAD_STARTS) {
    record.max = Math.max(2, Math.min(record.max, K) - 1);
    record.tries = 0;
  }
  record.tries++;
  await writeStart(record);
  const good = (): void => {
    if (record.tries === 0) return;
    record.tries = 0;
    void writeStart(record);
  };
  window.setTimeout(good, 5000);
  window.addEventListener("pagehide", good);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) good();
  });
  return Math.min(K, record.max);
}

/**
 * The game draws its own text (score, ammo, hints) as pictures, once, so the lettering has to
 * be there first. It comes with the game; if it is not ready in a second, start without it.
 */
async function loadLettering(): Promise<void> {
  const fonts = ['400 12px "Pixelify Sans"', '600 12px "Pixelify Sans"', '400 12px "HA3 Digits"', '600 12px "HA3 Digits"'];
  const loaded = Promise.all(fonts.map((f) => document.fonts.load(f, "AZ0"))).catch(() => undefined);
  await Promise.race([loaded, new Promise((done) => window.setTimeout(done, 1000))]);
}

async function start(): Promise<void> {
  // The saved profile is read first (inside the phone apps this takes a moment), so
  // the menus that appear once the art has loaded already know the player.
  await loadSession();
  await loadLettering();
  applyMix();

  setViewShape(screenShape());
  // Room beside the original's picture for the buttons on the left (style.css).
  document.body.classList.toggle("wide", VIEW_PAD >= 60);
  const K = await safeScale(renderScale());

  const game = new Phaser.Game({
    type: Phaser.AUTO,
    parent: "game",
    width: SPW * K,
    height: SPH * K,
    backgroundColor: "#000000",
    pixelArt: true,
    scale: {
      mode: Phaser.Scale.FIT,
      autoCenter: Phaser.Scale.CENTER_BOTH,
    },
    audio: { disableWebAudio: false },
    input: { keyboard: false, mouse: false, touch: false },
    scene: [BootScene, MenuScene, GameScene],
  });

  game.registry.set("K", K);

  initInput(() => game.canvas);
  initTouch();
  initMute();
  initUI(game);
  initGamepad({ isOpen, back: () => void handleBack() });
  initNative();
  void initShop(purchasesChanged);

  // Re-fit the game whenever the screen changes size or the phone is rotated.
  // Phaser's own handling can be left with a stale size after a rotation, and phones
  // report their new size a moment late, so this runs again shortly afterwards.
  function refit(): void {
    game.scale.getParentBounds();
    game.scale.refresh();
  }
  function refitSoon(): void {
    refit();
    window.setTimeout(refit, 120);
    window.setTimeout(refit, 500);
  }
  window.addEventListener("resize", refitSoon);
  window.addEventListener("orientationchange", refitSoon);
  window.screen.orientation?.addEventListener("change", refitSoon);
  window.visualViewport?.addEventListener("resize", refitSoon);

  // Handy while developing: inspect and drive the running game from the browser console.
  if (import.meta.env.DEV) {
    Object.assign(window, { game, controls, touch, pad, pollGamepad, session, buzzLog });
  }
}

void start();
