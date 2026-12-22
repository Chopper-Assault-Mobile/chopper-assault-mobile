import { setMix } from "./audio";
import { saveSession, session } from "./save";

// The mute button (not in the original): on every menu, beside pause while playing, and the M key.
// It silences music and effects together and leaves the two sliders in Options where they are.

let changed = (): void => {};

/** What else has to happen when the sound goes off or on: the running screen's tracks (ui.ts). */
export function onMute(then: () => void): void {
  changed = then;
}

/** Nothing can be heard: muted, or both sliders are at zero. */
function silent(): boolean {
  const s = session.stats;
  return s.muted || (s.musicVolume === 0 && s.soundVolume === 0);
}

/** Set the volumes from the profile. Every change of a slider, the mute button or the profile ends here. */
export function applyMix(): void {
  const s = session.stats;
  setMix(s.muted ? 0 : s.musicVolume, s.muted ? 0 : s.soundVolume);
  s.drawmusic = s.musicVolume > 0;
  s.drawsound = s.soundVolume > 0;
  document.body.classList.toggle("silent", silent());
}

export function toggleMute(): void {
  const s = session.stats;
  if (silent()) {
    s.muted = false;
    // Both sliders were at zero: asking for sound has to give some.
    if (silent()) s.musicVolume = s.soundVolume = 100;
  } else {
    s.muted = true;
  }
  applyMix();
  changed();
  saveSession();
}

/** Call once at start-up. */
export function initMute(): void {
  window.addEventListener("keydown", (e) => {
    if (e.code === "KeyM" && !e.repeat && !(e.target instanceof HTMLInputElement)) toggleMute();
  });
}
