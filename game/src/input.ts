import { SPH, SPW } from "./consts";
import { pad, pollGamepad } from "./gamepad";

/**
 * One place the game reads its controls from, whatever the device.
 * The original read the keyboard (move, jump, crouch, modify, time, switch, grenade)
 * and the mouse (aim, fire, wheel). Touch controls fill in the same fields.
 */
export class Controls {
  left = false;
  right = false;
  up = false;
  down = false;
  /** "Modify" in the original (Space): HyperJump, drop through floors, change time power. */
  special = false;
  /** TimeDistort (Shift). */
  time = false;
  grenade = false;
  switchUp = false;
  switchDown = false;
  pause = false;

  /** Set when Pause is pressed (P, Escape or the on-screen button); the game clears it. */
  pauseRequest = false;
  /** Set when the weapon list is asked for (the weapon top right, Tab, or Back on a controller). */
  arsenalRequest = false;

  /** The original's mouseD. */
  fire = false;
  /** The original's mouseW: +1 next weapon, -1 previous, 0 nothing. The game clears it. */
  wheel = 0;

  /** "pointer": aim at pointerX/Y like the mouse. "stick": aim along aimAngle. */
  aimMode: "pointer" | "stick" = "pointer";
  /** Pointer position in original screen pixels (0..SPW, 0..SPH). */
  pointerX = SPW * 0.75;
  pointerY = SPH * 0.5;
  /** Stick aim direction in degrees: 0 = right, 90 = down. */
  aimAngle = 0;

  /** Called by the game where the original set mouseD = 0 (a new click is needed to fire). */
  cancelFire(): void {
    mouse.fire = false;
    this.fire = touch.fire || pad.fire;
  }
}

export const controls = new Controls();

/** State written by the touch controls (see touch.ts). */
export const touch = {
  active: false,
  left: false,
  right: false,
  up: false,
  down: false,
  special: false,
  time: false,
  fire: false,
  aiming: false,
  aimAngle: 0,
};

const mouse = { fire: false };
const keys = new Set<string>();

const GAME_KEYS = new Set([
  "KeyA", "KeyD", "KeyW", "KeyS", "KeyE", "KeyQ", "KeyF", "KeyP",
  "ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Space", "ShiftLeft", "ShiftRight",
]);

/** Start listening for keyboard and mouse. `canvas` is the game canvas, used to map the mouse. */
export function initInput(getCanvas: () => HTMLCanvasElement | null): void {
  const uiOpen = (): boolean => document.body.classList.contains("ui-open");

  window.addEventListener("keydown", (e) => {
    // While a menu is open the keys belong to it (typing a name, scrolling a list).
    if (uiOpen()) return;
    if (GAME_KEYS.has(e.code)) e.preventDefault();
    if ((e.code === "KeyP" || e.code === "Escape") && !e.repeat) controls.pauseRequest = true;
    if (e.code === "Tab" && !e.repeat) {
      e.preventDefault();
      controls.arsenalRequest = true;
    }
    keys.add(e.code);
  });
  window.addEventListener("keyup", (e) => keys.delete(e.code));
  window.addEventListener("blur", () => {
    keys.clear();
    mouse.fire = false;
  });
  // Leaving the app pauses the game: switching tabs or apps, locking the phone, a call.
  // (Inside the phone apps native.ts also listens for the phone's own "app is no longer
  // in front" signal, which covers a call or the control centre sliding over the game.)
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) requestPause();
  });
  window.addEventListener("pagehide", requestPause);
  document.addEventListener("freeze", requestPause);

  const toGame = (e: PointerEvent): void => {
    const c = getCanvas();
    if (!c) return;
    const r = c.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) return;
    controls.pointerX = ((e.clientX - r.left) / r.width) * SPW;
    controls.pointerY = ((e.clientY - r.top) / r.height) * SPH;
  };

  window.addEventListener("pointermove", (e) => {
    if (e.pointerType !== "mouse") return;
    controls.aimMode = "pointer";
    // The mouse takes the aim back from a stick that was used earlier.
    touch.aiming = false;
    toGame(e);
  });
  window.addEventListener("pointerdown", (e) => {
    if (e.pointerType !== "mouse" || e.button !== 0 || uiOpen()) return;
    controls.aimMode = "pointer";
    toGame(e);
    mouse.fire = true;
  });
  window.addEventListener("pointerup", (e) => {
    if (e.pointerType !== "mouse" || e.button !== 0) return;
    mouse.fire = false;
  });
  window.addEventListener(
    "wheel",
    (e) => {
      if (uiOpen()) return; // let menu lists scroll
      controls.wheel = e.deltaY < 0 ? 1 : -1;
      e.preventDefault();
    },
    { passive: false },
  );
  window.addEventListener("contextmenu", (e) => e.preventDefault());
}

/**
 * Ask the game to pause. If a level is running it shows the Pause Menu on its next frame
 * (which, after the app was in the background, is the moment the player comes back).
 */
export function requestPause(): void {
  // Nothing to pause while a menu is showing (and the request must not wait for the next level).
  if (document.body.classList.contains("ui-open")) return;
  controls.pauseRequest = true;
  // The pause itself happens on the game's next frame, and a phone may stop the game before
  // there is one (a call, the app switcher, the screen locking). So save straight away.
  checkpoint?.();
}

/** Set by the level being played: writes the game so far into the save. */
let checkpoint: (() => void) | null = null;

/** The level scene registers its "save the game so far" here while a level is on (null when it ends). */
export function setCheckpoint(fn: (() => void) | null): void {
  checkpoint = fn;
}

/** Combine keyboard, mouse, touch and controller into `controls`. Call once per rendered frame. */
export function pollInput(): void {
  pollGamepad();
  const k = (code: string): boolean => keys.has(code);
  controls.left = k("KeyA") || k("ArrowLeft") || touch.left || pad.left;
  controls.right = k("KeyD") || k("ArrowRight") || touch.right || pad.right;
  controls.up = k("KeyW") || k("ArrowUp") || touch.up || pad.up;
  controls.down = k("KeyS") || k("ArrowDown") || touch.down || pad.down;
  controls.special = k("Space") || touch.special || pad.special;
  controls.time = k("ShiftLeft") || k("ShiftRight") || touch.time || pad.time;
  controls.switchUp = k("KeyE");
  controls.switchDown = k("KeyQ");
  controls.grenade = k("KeyF") || pad.grenade;
  controls.pause = k("KeyP");
  controls.fire = mouse.fire || touch.fire || pad.fire;
  if (pad.wheel) {
    controls.wheel = pad.wheel;
    pad.wheel = 0;
  }
  if (pad.arsenal) {
    pad.arsenal = false;
    controls.arsenalRequest = true;
  }
  if (pad.pause) {
    pad.pause = false;
    controls.pauseRequest = true;
  }
  if (pad.aiming) {
    // The controller's right stick aims like the touch stick; remember its direction
    // there, so the aim stays put when the stick is let go.
    touch.aiming = true;
    touch.aimAngle = pad.aimAngle;
  }
  if (touch.aiming) {
    controls.aimMode = "stick";
    controls.aimAngle = touch.aimAngle;
  }
}
