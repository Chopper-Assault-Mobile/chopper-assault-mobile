import { SPW } from "./consts";
import { controls, touch } from "./input";
import { toggleMute } from "./mute";
import { session } from "./save";

// On-screen controls for phones and touch screens.
//
// One half of the screen:  move stick. Left/right to run, up to jump, down to crouch.
// The other half:          aim stick. Push a little to aim, push further to fire.
// Buttons: weapon previous/next, HYPERJUMP (hold, or tap to arm it for the next move; the
//          original's Space key), TIME DISTORT (tap on/off; the original's Shift key) and, beside the
//          health bars, pause, mute and the list of weapons and time powers. Grenades are picked like
//          any other weapon (the original's own key for them is still on the keyboard and pad).
//
// The Options screen can change their size, how see-through they are, how far the aim
// stick is pushed before it fires, and which side each stick is on (applyTouchSettings).

/** An invisible strip stretched across the screen's safe area, to measure its side insets. */
let probe: HTMLElement | null = null;

/** How far the safe area starts from the left or right screen edge (the larger), in CSS pixels. */
function safeSide(): number {
  if (!probe) {
    probe = document.createElement("div");
    probe.style.cssText =
      "position:fixed;top:0;height:0;visibility:hidden;pointer-events:none;" +
      "left:env(safe-area-inset-left,0px);right:env(safe-area-inset-right,0px)";
    document.body.append(probe);
  }
  const r = probe.getBoundingClientRect();
  return Math.max(0, r.left, window.innerWidth - r.right);
}

/**
 * How far in from the sides the game's displays (health, ammo) must start to be clear of the
 * camera cut-out and the rounded corners, in original pixels. 0 where the picture stops short.
 */
export function hudInset(): number {
  const r = document.querySelector<HTMLCanvasElement>("#game canvas")?.getBoundingClientRect();
  if (!r || r.width === 0) return 0;
  return Math.max(0, Math.ceil((safeSide() - r.left) / (r.width / SPW)));
}

/** How much larger the controls are on a tablet at the same setting. */
const TABLET = 1.4;
const RADIUS = 56; // stick travel in CSS pixels at 100% size
/** Width the button groups need beside the game picture before they move down (CSS pixels at 100%). */
const GROUP_WIDTH = 236;
/** Where the pause, mute and weapons buttons sit: just right of the HUD's health bars, in original pixels. */
const PAUSE_X = 126;
const PAUSE_Y = 3;
/** What those three need at 100% size, in CSS pixels, and the room to leave for half the score. */
const TOP_WIDTH = 136;
const HALF_SCORE = 42;
/** The width of the two GUN buttons together at 100% size, in CSS pixels. */
const GUN_PAIR = 130;
const MOVE_X = 0.3; // how far the move stick must be pushed sideways to run
const MOVE_Y = 0.55; // ...and up/down to jump/crouch
const AIM_MIN = 0.2; // aim stick: start aiming

/** Set from the Options: size multiplier, where the aim stick fires, and mirrored sides. */
let size = 1;
let fireMin = 0.6;
let swap = false;

interface Stick {
  el: HTMLDivElement;
  knob: HTMLDivElement;
  pointerId: number;
  cx: number;
  cy: number;
  nx: number;
  ny: number;
  apply: () => void;
}

function makeStick(parent: HTMLElement, cls: string, apply: (s: Stick) => void): Stick {
  const el = document.createElement("div");
  el.className = `stick ${cls}`;
  const knob = document.createElement("div");
  knob.className = "knob";
  el.appendChild(knob);
  parent.appendChild(el);
  const s: Stick = { el, knob, pointerId: -1, cx: 0, cy: 0, nx: 0, ny: 0, apply: () => apply(s) };
  return s;
}

function placeStick(s: Stick, x: number, y: number): void {
  s.cx = x;
  s.cy = y;
  s.el.style.left = `${x}px`;
  s.el.style.top = `${y}px`;
}

function setKnob(s: Stick, nx: number, ny: number): void {
  s.nx = nx;
  s.ny = ny;
  // The stick element is scaled by the size setting, which scales this travel with it.
  s.knob.style.transform = `translate(${nx * RADIUS}px, ${ny * RADIUS}px)`;
}

/** Keep receiving this finger's events even if it slides off the element. */
function capture(el: HTMLElement, pointerId: number): void {
  try {
    el.setPointerCapture(pointerId);
  } catch {
    // not a live pointer (for example a scripted test event); nothing to capture
  }
}

/**
 * A button drawn like the bars of the game's own display (see "touch buttons" in style.css).
 * `look` picks its colour, and "prev", "next", "pause", "mute" or "weapons" its symbol.
 */
function button(
  parent: HTMLElement, label: string, look: string, onDown: () => void, onUp?: () => void,
): HTMLDivElement {
  const b = document.createElement("div");
  b.className = `btn plate ${look}`;
  const face = document.createElement("span");
  face.className = "face";
  face.textContent = label;
  const symbol = document.createElement("i");
  if (b.classList.contains("prev")) face.prepend(symbol);
  else if (["next", "pause", "mute", "weapons"].some((c) => b.classList.contains(c))) face.append(symbol);
  b.append(face);
  b.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    e.stopPropagation();
    capture(b, e.pointerId);
    b.classList.add("down");
    onDown();
  });
  const up = (e: PointerEvent): void => {
    e.preventDefault();
    b.classList.remove("down");
    onUp?.();
  };
  b.addEventListener("pointerup", up);
  b.addEventListener("pointercancel", up);
  parent.appendChild(b);
  return b;
}

let timeButton: HTMLDivElement | null = null;
let modifyButton: HTMLDivElement | null = null;

// HYPERJUMP (the original's "Modify" key) is held together with the move stick (HyperJump, dropping through a floor), and both
// are under the same thumb. So a quick tap arms it instead: it stays on until it has been
// used, is tapped again, or a few seconds have passed. Holding it works as before.
const MODIFY_TAP = 280; // ms: a shorter press than this is a tap
const MODIFY_ARMED = 4000; // ms it stays on after a tap
let modifyDown = 0;
let modifyTimer = 0;
let modifyArmed = false;

function armModify(): void {
  modifyArmed = true;
  touch.special = true;
  modifyButton?.classList.add("on");
  window.clearTimeout(modifyTimer);
  modifyTimer = window.setTimeout(releaseModify, MODIFY_ARMED);
}

/** The game calls this when a tapped HYPERJUMP has been used, so it switches itself off. */
export function releaseModify(): void {
  if (!modifyArmed) return;
  modifyArmed = false;
  touch.special = false;
  window.clearTimeout(modifyTimer);
  modifyButton?.classList.remove("on");
}

/** A tapped HYPERJUMP is still being used (stepping through the time powers): keep it on a while longer. */
export function extendModify(): void {
  if (modifyArmed) armModify();
}
let rest: () => void = () => {};
let restSoon: () => void = () => {};

/** The game calls this when TimeDistort runs out, so the TIME DISTORT toggle switches itself off. */
export function releaseTimeToggle(): void {
  touch.time = false;
  timeButton?.classList.remove("on");
}

/** Apply the touch settings from the Options screen. Safe to call at any time. */
export function applyTouchSettings(): void {
  const s = session.stats;
  // On a tablet everything else is larger, and so are the distances for the thumbs.
  const tablet = Math.min(window.innerWidth, window.innerHeight) >= 600 ? TABLET : 1;
  size = Math.max(0.6, Math.min(1.6, s.touchSize / 100)) * tablet;
  fireMin = Math.max(0.25, Math.min(0.95, s.touchFire / 100));
  swap = s.touchSwap;
  const root = document.getElementById("touch");
  root?.style.setProperty("--ts", String(size));
  root?.style.setProperty("--to", String(Math.max(0.2, Math.min(1, s.touchOpacity / 100))));
  document.body.classList.toggle("swap", swap);
  restSoon();
}

export function initTouch(): void {
  const root = document.getElementById("touch");
  if (!root) return;

  const leftZone = document.createElement("div");
  leftZone.className = "zone left";
  const rightZone = document.createElement("div");
  rightZone.className = "zone right";
  root.append(leftZone, rightZone);

  const move = makeStick(root, "move", (s) => {
    touch.left = s.nx < -MOVE_X;
    touch.right = s.nx > MOVE_X;
    touch.up = s.ny < -MOVE_Y;
    touch.down = s.ny > MOVE_Y;
  });
  const aim = makeStick(root, "aim", (s) => {
    const m = Math.hypot(s.nx, s.ny);
    if (m > AIM_MIN) {
      touch.aiming = true;
      touch.aimAngle = (Math.atan2(s.ny, s.nx) * 180) / Math.PI;
    }
    touch.fire = m > fireMin;
    s.el.classList.toggle("firing", touch.fire);
  });
  const sticks = [move, aim];
  const aimSide = document.createElement("div");
  aimSide.className = "btns aim-side";
  const groups: HTMLElement[] = [];
  let pauseGroup: HTMLElement | null = null;

  rest = (): void => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    // Far enough in for the thumbs, and for the two GUN buttons, which are centred over the aim
    // stick, to stay clear of the camera cut-out.
    const inset = Math.max(
      Math.max(84, Math.min(130, w * 0.11)) * Math.max(1, size),
      safeSide() * 0.85 + (GUN_PAIR / 2) * size + 2,
    );
    const y = h - 96 * Math.max(1, size);
    const leftStick = swap ? aim : move;
    const rightStick = swap ? move : aim;
    if (leftStick.pointerId < 0) placeStick(leftStick, inset, y);
    if (rightStick.pointerId < 0) placeStick(rightStick, w - inset, y);

    // Wide phones leave empty margins beside the game picture, and the buttons sit there,
    // at the top. Tablets and 16:9 phones have none, so the buttons would cover the HUD;
    // there they sit just above the sticks instead (easier to reach on a big screen, too).
    const canvas = document.querySelector<HTMLCanvasElement>("#game canvas");
    const r = canvas?.getBoundingClientRect();
    const margin = r && r.width > 0 ? r.left : w;
    // The buttons start inside the screen's safe area (clear of the notch and the rounded
    // corners), so that strip is not room for them.
    const low = margin < GROUP_WIDTH * size + safeSide();
    document.body.classList.toggle("touch-low", low);
    const bottom = `${Math.round(h - (y - RADIUS * size) + 12)}px`;
    for (const g of groups) {
      g.style.top = low ? "auto" : "";
      g.style.bottom = low ? bottom : "";
    }
    // The gap between the two GUN buttons sits exactly over the middle of the stick.
    aimSide.style.left = `${swap ? inset : w - inset}px`;
    aimSide.style.right = "auto";
    aimSide.style.transform = "translateX(-50%)";
    // The pause, mute and weapons buttons: beside the health bars, so they cover neither them nor the score.
    if (pauseGroup && r && r.width > 0) {
      const u = r.width / SPW;
      // They may not grow (Options > size) into the score in the middle.
      const room = (SPW / 2 - HALF_SCORE - PAUSE_X - hudInset()) * u;
      pauseGroup.style.setProperty("--ts", String(Math.min(size, room / TOP_WIDTH)));
      pauseGroup.style.left = `${Math.round(r.left + (PAUSE_X + hudInset()) * u)}px`;
      pauseGroup.style.top = `${Math.round(Math.max(r.top, 0) + PAUSE_Y * u)}px`;
    }
  };
  // The game picture is re-fitted a moment after the screen changes (main.ts), so look again.
  restSoon = (): void => {
    rest();
    window.setTimeout(rest, 150);
    window.setTimeout(rest, 600);
  };
  window.addEventListener("resize", restSoon);
  window.addEventListener("orientationchange", restSoon);

  const bind = (zone: HTMLElement, side: "left" | "right"): void => {
    zone.addEventListener("pointerdown", (e) => {
      // The left half of the screen is the move stick, unless the sides are swapped.
      const s = (side === "left") !== swap ? move : aim;
      if (e.pointerType === "mouse" || s.pointerId >= 0) return;
      e.preventDefault();
      capture(zone, e.pointerId);
      s.pointerId = e.pointerId;
      // The stick appears under the thumb, kept fully on screen.
      const r = RADIUS * size;
      const x = Math.min(window.innerWidth - r, Math.max(r, e.clientX));
      const y = Math.min(window.innerHeight - r, Math.max(r, e.clientY));
      placeStick(s, x, y);
      setKnob(s, 0, 0);
      s.el.classList.add("active");
      s.apply();
    });
    zone.addEventListener("pointermove", (e) => {
      const s = sticks.find((k) => k.pointerId === e.pointerId);
      if (!s) return;
      e.preventDefault();
      const r = RADIUS * size;
      let dx = (e.clientX - s.cx) / r;
      let dy = (e.clientY - s.cy) / r;
      const m = Math.hypot(dx, dy);
      if (m > 1) {
        dx /= m;
        dy /= m;
      }
      setKnob(s, dx, dy);
      s.apply();
    });
    const end = (e: PointerEvent): void => {
      const s = sticks.find((k) => k.pointerId === e.pointerId);
      if (!s) return;
      s.pointerId = -1;
      setKnob(s, 0, 0);
      s.el.classList.remove("active");
      rest();
      s.apply();
    };
    zone.addEventListener("pointerup", end);
    zone.addEventListener("pointercancel", end);
  };
  bind(leftZone, "left");
  bind(rightZone, "right");

  // ----- buttons -----
  // "aim-side" sits above the aim stick and "move-side" above the move stick; the
  // style sheet puts them on the right and left, or the other way round when swapped.
  const weaponRow = document.createElement("div");
  weaponRow.className = "row";
  // The arrows are drawn by the style sheet: as text, the iPhone simulator showed a boxed
  // question mark. Each button has the colour of what it works in the game's display: brass for
  // the ammo, blue for HyperJump, green for TimeDistort.
  button(weaponRow, "GUN", "brass prev", () => (controls.wheel = -1));
  button(weaponRow, "GUN", "brass next", () => (controls.wheel = 1));
  aimSide.append(weaponRow);

  const moveSide = document.createElement("div");
  moveSide.className = "btns move-side";
  const leftRow = document.createElement("div");
  leftRow.className = "row";
  modifyButton = button(leftRow, "HYPERJUMP", "blue", () => {
    // A tap while it is armed switches it off again.
    if (modifyArmed) {
      releaseModify();
      modifyDown = 0;
      return;
    }
    modifyDown = performance.now();
    touch.special = true;
  }, () => {
    if (!modifyDown) return;
    if (performance.now() - modifyDown < MODIFY_TAP) armModify();
    else touch.special = false;
    modifyDown = 0;
  });
  timeButton = button(leftRow, "TIME DISTORT", "green", () => {
    touch.time = !touch.time;
    timeButton?.classList.toggle("on", touch.time);
  });
  moveSide.append(leftRow);
  const pause = document.createElement("div");
  pause.className = "btns pause-spot";
  button(pause, "", "steel pause", () => (controls.pauseRequest = true));
  button(pause, "", "steel mute", toggleMute);
  button(pause, "", "steel weapons", () => (controls.arsenalRequest = true));
  root.append(moveSide, aimSide, pause);
  groups.push(moveSide, aimSide);
  pauseGroup = pause;

  applyTouchSettings();

  // Show the controls the first time the screen is touched (or straight away on phones).
  const enable = (): void => {
    if (touch.active) return;
    touch.active = true;
    document.body.classList.add("touch");
    restSoon();
  };
  if (window.matchMedia("(pointer: coarse)").matches) enable();
  window.addEventListener(
    "pointerdown",
    (e) => {
      if (e.pointerType === "touch" || e.pointerType === "pen") enable();
    },
    { capture: true },
  );

  // Stop the page from scrolling, zooming or selecting while playing.
  // The menus are ordinary HTML, so taps and scrolling must keep working inside them.
  const inMenu = (e: Event): boolean => e.target instanceof Element && e.target.closest("#ui") !== null;
  for (const type of ["touchstart", "touchmove", "gesturestart", "dblclick"]) {
    document.addEventListener(
      type,
      (e) => {
        if (!inMenu(e)) e.preventDefault();
      },
      { passive: false },
    );
  }
}
