import Phaser from "phaser";

type Snd = Phaser.Sound.WebAudioSound | Phaser.Sound.HTML5AudioSound | Phaser.Sound.NoAudioSound;

/**
 * The player's volume sliders, 0 to 1. Every sound and track is multiplied by these.
 * (The original only had on/off switches; 0 here is the same as off.)
 */
export const mix = { music: 1, sound: 1 };

/** Set the volumes from the saved settings (0 to 100 each). */
export function setMix(musicVolume: number, soundVolume: number): void {
  mix.music = Math.max(0, Math.min(1, musicVolume / 100));
  mix.sound = Math.max(0, Math.min(1, soundVolume / 100));
  claimSound();
}

/**
 * iPhone: left alone, iOS treats the game's sound like a web page's and mutes it whenever the phone
 * is in silent mode, which many phones always are. "playback" is what music and games ask for, and
 * is heard. With both sliders at zero the game steps back, so the player's own music can play on.
 */
function claimSound(): void {
  const audio = (navigator as Navigator & { audioSession?: { type: string } }).audioSession;
  if (!audio) return; // not an iPhone or iPad
  try {
    audio.type = mix.music > 0 || mix.sound > 0 ? "playback" : "ambient";
  } catch {
    // an iOS that does not know the word: sound still works outside silent mode
  }
}

/**
 * Stand-in for the original SoundBoard: one instance per sound name;
 * starting a sound that is already playing restarts it.
 */
export class SoundBoard {
  active = true;
  private sounds = new Map<string, Snd>();

  constructor(private scene: Phaser.Scene) {}

  start(name: string, volume = 1): void {
    if (!this.active || mix.sound <= 0) return;
    if (!this.scene.cache.audio.exists(name)) return;
    let s = this.sounds.get(name);
    if (!s) {
      s = this.scene.sound.add(name) as Snd;
      this.sounds.set(name, s);
    }
    s.stop();
    s.play({ volume: volume * mix.sound });
  }

  stop(name: string): void {
    this.sounds.get(name)?.stop();
  }

  stopAll(): void {
    for (const s of this.sounds.values()) s.stop();
    this.loops.clear();
  }

  /** The level is over: stop every sound and give its memory back. */
  destroy(): void {
    for (const s of this.sounds.values()) {
      s.stop();
      s.destroy();
    }
    this.sounds.clear();
    this.loops.clear();
  }

  private loops = new Map<string, number>();

  /**
   * Keep a sound looping for as long as this is called every frame (the original's
   * addTransformStartLoop with a 350 ms stop timer). Used for the helicopter noise.
   */
  loopWhile(name: string, volume = 0.6): void {
    if (!this.active || mix.sound <= 0 || !this.scene.cache.audio.exists(name)) return;
    let s = this.sounds.get(name);
    if (!s) {
      s = this.scene.sound.add(name) as Snd;
      this.sounds.set(name, s);
    }
    if (!s.isPlaying) s.play({ loop: true, volume: volume * mix.sound });
    this.loops.set(name, this.scene.time.now + 350);
  }

  /** Stop looping sounds that were not refreshed recently. Call once per frame. */
  update(): void {
    const now = this.scene.time.now;
    for (const [name, until] of this.loops) {
      if (now > until) {
        this.sounds.get(name)?.stop();
        this.loops.delete(name);
      }
    }
  }
}

/**
 * Stand-in for the original MusicBoard: one looping track at a time with fades.
 * Volumes use the original 0..100 scale, then the player's music slider is applied.
 */
export class MusicBoard {
  active = true;
  private current: Snd | null = null;
  private currentName: string | null = null;
  /** The volume the game last asked for, 0 to 1, before the slider. */
  private level = 1;
  /** Tracks that are fading out and will be removed when the fade ends. */
  private fading = new Set<Snd>();
  /** A track waiting for the first tap before it may play (browsers require one). */
  private waiting: (() => void) | null = null;

  constructor(private scene: Phaser.Scene) {}

  /** Start (or keep) a looping track at the given volume. */
  start(name: string, volume = 100): void {
    this.level = Math.min(1, volume / 100);
    const vol = this.level * mix.music;
    if (!this.active || !this.scene.cache.audio.exists(name)) {
      this.currentName = name;
      return;
    }
    if (this.currentName === name && this.current) {
      this.fadeTo(this.current, vol, 300);
      return;
    }
    const old = this.current;
    this.forget();
    if (old) this.fadeOut(old);
    const s = this.scene.sound.add(name, { loop: true, volume: 0 }) as Snd;
    this.current = s;
    this.currentName = name;
    const begin = (): void => {
      this.waiting = null;
      // Replaced or stopped while it waited: it no longer exists, and must not be played.
      if (this.current !== s) return;
      s.play();
      // Read the slider again here: it may have moved while waiting for the first tap.
      this.fadeTo(s, this.level * mix.music, 400);
    };
    // Browsers only allow sound after the first tap or key press. (If sound is in fact
    // already running, for example the player has only used a controller so far, start now.)
    const context = (this.scene.sound as Phaser.Sound.WebAudioSoundManager).context as AudioContext | undefined;
    if (this.scene.sound.locked && context?.state !== "running") {
      this.waiting = begin;
      this.scene.sound.once(Phaser.Sound.Events.UNLOCKED, begin);
    } else {
      begin();
    }
  }

  /** Stop waiting for the first tap on behalf of a track that is being replaced or stopped. */
  private forget(): void {
    if (!this.waiting) return;
    this.scene.sound.off(Phaser.Sound.Events.UNLOCKED, this.waiting);
    this.waiting = null;
  }

  private fadeOut(old: Snd): void {
    this.fading.add(old);
    this.scene.tweens.add({
      targets: old,
      volume: 0,
      duration: 400,
      onComplete: () => {
        this.fading.delete(old);
        old.destroy();
      },
    });
  }

  /** The music slider moved: follow it straight away. */
  refresh(): void {
    const s = this.current;
    if (!s) return;
    this.scene.tweens.killTweensOf(s);
    s.setVolume(this.level * mix.music);
  }

  /** Turn music on or off (the Music option). The track asked for last resumes when turned on. */
  setActive(on: boolean): void {
    if (on === this.active) return;
    this.active = on;
    if (!on) {
      const name = this.currentName;
      this.stop();
      this.currentName = name;
    }
  }

  /**
   * Stop the music, with a short fade. `now` stops it at once instead: that is what a
   * screen must use when it closes, because a fade needs the screen to keep running, and
   * a track left fading on a closed screen would play on for ever under the next one.
   */
  stop(now = false): void {
    const old = this.current;
    this.current = null;
    this.currentName = null;
    this.forget();
    if (!now) {
      if (old) this.fadeOut(old);
      return;
    }
    if (old) this.fading.add(old);
    for (const s of this.fading) {
      this.scene.tweens.killTweensOf(s);
      s.stop();
      s.destroy();
    }
    this.fading.clear();
  }

  private fadeTo(s: Snd, volume: number, duration: number): void {
    this.scene.tweens.add({ targets: s, volume, duration });
  }
}
