// Game controller support (Xbox, PlayStation, Switch Pro and "made for iPhone" pads).
// Not in the original. Browsers and phone web views all report these controllers through
// the same Gamepad API with the same "standard" button numbering used below.
//
// In a level:
//   left stick       run, up to jump, down to crouch (as the touch stick)
//   A / Cross        jump                B / Circle    crouch
//   right stick      aim                 RT / R2       fire
//   LT / L2          TimeDistort (hold)  LB / L1       Modify (hold): HyperJump, drop through
//   RB / R1, D-pad right   next weapon   Y / Triangle, D-pad left   previous weapon
//   X / Square       grenades on / off   Start / Options   pause
//   Back / Share     the list of weapons and time powers
// In the menus: stick or D-pad moves the highlight, A chooses, B or Start goes back.

/** What the controller is asking for. input.ts mixes this with the keyboard and touch. */
export const pad = {
  /** A controller is connected. */
  connected: false,
  /** The controller was the last thing used; the on-screen touch controls hide meanwhile. */
  active: false,
  left: false,
  right: false,
  up: false,
  down: false,
  special: false,
  time: false,
  grenade: false,
  fire: false,
  /** True while the right stick is pushed; aimAngle is then its direction (0 = right, 90 = down). */
  aiming: false,
  aimAngle: 0,
  /** One-shot: +1 next weapon, -1 previous. Whoever reads it sets it back to 0. */
  wheel: 0,
  /** One-shot: Start was pressed in a level. */
  pause: false,
  /** One-shot: Back (View, Share) was pressed in a level: the weapon list. */
  arsenal: false,
};

/** Standard button numbers. */
const B = {
  A: 0, B: 1, X: 2, Y: 3, LB: 4, RB: 5, LT: 6, RT: 7, BACK: 8, START: 9,
  UP: 12, DOWN: 13, LEFT: 14, RIGHT: 15,
} as const;

const STICK_RUN = 0.35; // left stick sideways before the player runs
const STICK_JUMP = 0.55; // ...and up or down before jumping or crouching (same as touch)
const STICK_AIM = 0.3; // right stick before it aims
const TRIGGER = 0.3; // how far a trigger is squeezed before it counts
const MENU_STICK = 0.6; // left stick before it moves the menu highlight
const MENU_REPEAT_FIRST = 380; // ms held before the highlight keeps moving
const MENU_REPEAT = 140; // ms between moves after that

/** What the menus need from the controller. */
export interface PadMenu {
  isOpen(): boolean;
  back(): void;
}

let menu: PadMenu | null = null;
let prev: boolean[] = [];
/** Buttons held when a menu opened or closed; they do nothing until let go. */
const masked = new Set<number>();
let wasMenu = false;
let navDir = "";
let navNext = 0;
let focused: HTMLElement | null = null;

function current(): Gamepad | null {
  if (typeof navigator.getGamepads !== "function") return null;
  let best: Gamepad | null = null;
  for (const g of navigator.getGamepads()) {
    if (!g || !g.connected) continue;
    if (g.mapping === "standard") return g;
    best ??= g;
  }
  return best;
}

function setActive(on: boolean): void {
  if (pad.active === on) return;
  pad.active = on;
  document.body.classList.toggle("pad", on);
  if (!on) setFocus(null);
}

function setFocus(el: HTMLElement | null): void {
  focused?.classList.remove("pad-focus");
  focused = el;
  if (el) {
    el.classList.add("pad-focus");
    el.focus({ preventScroll: true });
    el.scrollIntoView({ block: "nearest", inline: "nearest" });
  }
}

function focusables(): HTMLElement[] {
  const all = document.querySelectorAll<HTMLElement>("#ui button:not([disabled]), #ui input");
  return Array.from(all).filter((e) => e.offsetParent !== null);
}

/** Move the menu highlight to the nearest choice in a direction. */
function moveFocus(dx: number, dy: number): void {
  const list = focusables();
  if (list.length === 0) return;
  if (!focused || !list.includes(focused)) {
    setFocus(list.find((e) => e.classList.contains("go")) ?? list[0]);
    return;
  }
  // A slider: left and right change its value.
  if (focused instanceof HTMLInputElement && focused.type === "range" && dx !== 0) {
    const step = Number(focused.step) || 1;
    const v = Math.max(Number(focused.min), Math.min(Number(focused.max), Number(focused.value) + dx * step));
    if (v !== Number(focused.value)) {
      focused.value = String(v);
      focused.dispatchEvent(new Event("input", { bubbles: true }));
      focused.dispatchEvent(new Event("change", { bubbles: true }));
    }
    return;
  }
  const from = focused.getBoundingClientRect();
  const fx = from.left + from.width / 2;
  const fy = from.top + from.height / 2;
  // Stay inside a scrolling list until its end (its lower entries may be scrolled out of view).
  const panel = focused.closest(".m-panel");
  let best: HTMLElement | null = null;
  let bestScore = Number.POSITIVE_INFINITY;
  for (const e of list) {
    if (e === focused) continue;
    const r = e.getBoundingClientRect();
    const ex = r.left + r.width / 2 - fx;
    const ey = r.top + r.height / 2 - fy;
    const along = ex * dx + ey * dy; // how far it is in the pressed direction
    if (along < 4) continue;
    const across = Math.abs(ex * dy) + Math.abs(ey * dx);
    // the nearest row (or column) first, then the closest choice in it
    const score = along * 2 + across + (panel && e.closest(".m-panel") !== panel ? 100000 : 0);
    if (score < bestScore) {
      bestScore = score;
      best = e;
    }
  }
  if (best) setFocus(best);
}

/** Read the controller. Runs every frame, in levels and in menus. */
export function pollGamepad(): void {
  const g = current();
  pad.connected = g !== null;
  if (!g) {
    pad.left = pad.right = pad.up = pad.down = false;
    pad.special = pad.time = pad.grenade = pad.fire = pad.aiming = false;
    prev = [];
    masked.clear();
    setActive(false);
    return;
  }

  const down = (i: number): boolean => {
    const b = g.buttons[i];
    return b !== undefined && (b.pressed || b.value > TRIGGER);
  };
  const now: boolean[] = [];
  for (let i = 0; i < g.buttons.length; i++) now[i] = down(i);
  const pressed = (i: number): boolean => now[i] === true && prev[i] !== true && !masked.has(i);
  const held = (i: number): boolean => now[i] === true && !masked.has(i);

  const lx = g.axes[0] ?? 0;
  const ly = g.axes[1] ?? 0;
  const rx = g.axes[2] ?? 0;
  const ry = g.axes[3] ?? 0;

  if (now.some(Boolean) || Math.hypot(lx, ly) > STICK_RUN || Math.hypot(rx, ry) > STICK_AIM) setActive(true);

  const inMenu = menu?.isOpen() ?? false;
  if (inMenu !== wasMenu) {
    // A menu opened or closed: whatever is held down belongs to the old screen.
    // (Not when the controller has only just been connected: that press is meant for this screen.)
    wasMenu = inMenu;
    masked.clear();
    if (prev.length) for (let i = 0; i < now.length; i++) if (now[i]) masked.add(i);
    navDir = "";
    if (!inMenu) setFocus(null);
  }
  for (const i of [...masked]) if (!now[i]) masked.delete(i);

  if (inMenu) {
    pad.left = pad.right = pad.up = pad.down = false;
    pad.special = pad.time = pad.grenade = pad.fire = pad.aiming = false;
    if (pad.active) {
      let dir = "";
      if (held(B.UP) || ly < -MENU_STICK) dir = "up";
      else if (held(B.DOWN) || ly > MENU_STICK) dir = "down";
      else if (held(B.LEFT) || lx < -MENU_STICK) dir = "left";
      else if (held(B.RIGHT) || lx > MENU_STICK) dir = "right";
      const t = performance.now();
      if (dir !== navDir) {
        navDir = dir;
        navNext = t + MENU_REPEAT_FIRST;
        if (dir) moveFocus(dir === "left" ? -1 : dir === "right" ? 1 : 0, dir === "up" ? -1 : dir === "down" ? 1 : 0);
      } else if (dir && t >= navNext) {
        navNext = t + MENU_REPEAT;
        moveFocus(dir === "left" ? -1 : dir === "right" ? 1 : 0, dir === "up" ? -1 : dir === "down" ? 1 : 0);
      }
      if (pressed(B.A)) {
        if (focused && focusables().includes(focused)) focused.click();
        else moveFocus(0, 1);
      }
      if (pressed(B.B) || pressed(B.START)) menu?.back();
    }
  } else {
    pad.left = lx < -STICK_RUN;
    pad.right = lx > STICK_RUN;
    pad.up = ly < -STICK_JUMP || held(B.A);
    pad.down = ly > STICK_JUMP || held(B.B);
    pad.special = held(B.LB);
    pad.time = held(B.LT);
    pad.grenade = held(B.X);
    pad.fire = held(B.RT);
    pad.aiming = Math.hypot(rx, ry) > STICK_AIM;
    if (pad.aiming) pad.aimAngle = (Math.atan2(ry, rx) * 180) / Math.PI;
    if (pressed(B.RB) || pressed(B.RIGHT)) pad.wheel = 1;
    if (pressed(B.Y) || pressed(B.LEFT)) pad.wheel = -1;
    if (pressed(B.START)) pad.pause = true;
    if (pressed(B.BACK)) pad.arsenal = true;
  }
  prev = now;
}

/**
 * Shake the controller, if it is the thing being used and it can. `strength` is 0 to 1.
 * Returns true when the controller took it (so the phone itself stays still).
 */
export function rumble(strength: number, ms: number): boolean {
  if (!pad.active) return false;
  const g = current();
  const act = (g as (Gamepad & { vibrationActuator?: GamepadHapticActuator | null }) | null)?.vibrationActuator;
  if (!act || typeof act.playEffect !== "function") return false;
  void act
    .playEffect("dual-rumble", { duration: ms, strongMagnitude: strength, weakMagnitude: Math.min(1, strength * 1.2) })
    .catch(() => undefined);
  return true;
}

/** Start watching for controllers. `hooks` lets the controller drive the menus. */
export function initGamepad(hooks: PadMenu): void {
  menu = hooks;
  // Touching the screen brings the on-screen controls back.
  window.addEventListener(
    "pointerdown",
    (e) => {
      if (e.pointerType === "touch" || e.pointerType === "pen") setActive(false);
    },
    { capture: true },
  );
  const loop = (): void => {
    pollGamepad();
    window.requestAnimationFrame(loop);
  };
  window.requestAnimationFrame(loop);
}
