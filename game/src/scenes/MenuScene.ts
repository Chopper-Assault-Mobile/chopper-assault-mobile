import Phaser from "phaser";
import { MusicBoard, mix } from "../audio";
import { applyMix } from "../mute";
import { session } from "../save";

/**
 * Runs while the menus are showing and no level is loaded. The menus themselves are
 * HTML (see ui.ts); this scene only plays the menu music.
 */
export class MenuScene extends Phaser.Scene {
  private mb!: MusicBoard;

  constructor() {
    super("menu");
  }

  create(): void {
    this.mb = new MusicBoard(this);
    this.applyOptions();
    // At once, not with a fade: this screen is closing (see MusicBoard.stop).
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.mb.stop(true));
  }

  /** Called when the music volume changes. */
  applyOptions(): void {
    applyMix();
    this.mb.setActive(mix.music > 0);
    this.mb.start("sMenuLoop", 100);
    this.mb.refresh();
  }
}
