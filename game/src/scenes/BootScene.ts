import Phaser from "phaser";
import { GAME_FONT, SPH, SPW } from "../consts";
import manifest from "../data/assets.json";
import { levels } from "../levels";
import { session } from "../save";
import { showStart } from "../ui";

interface AssetManifest {
  tiles: Record<string, { frames: number; size: number; spacing: number }>;
  img: Record<string, { w: number; h: number; ext: string }>;
  sfx: string[];
  music: string[];
}

const assets = manifest as AssetManifest;

/** Loads the art and sound, with a simple progress bar, then starts the game. */
export class BootScene extends Phaser.Scene {
  constructor() {
    super("boot");
  }

  preload(): void {
    const K: number = this.registry.get("K") ?? 1;
    const cam = this.cameras.main;
    cam.setOrigin(0, 0);
    cam.setZoom(K);

    const w = 200;
    const x = (SPW - w) / 2;
    const y = SPH / 2;
    this.add.rectangle(x - 2, y - 2, w + 4, 12, 0x3a4028).setOrigin(0, 0);
    const bar = this.add.rectangle(x, y, 1, 8, 0xc8d890).setOrigin(0, 0);
    this.add
      .text(SPW / 2, y - 20, "Loading", {
        fontFamily: GAME_FONT,
        fontSize: "12px",
        color: "#c8d890",
        resolution: K,
      })
      .setOrigin(0.5, 0.5);
    this.load.on(Phaser.Loader.Events.PROGRESS, (p: number) => bar.setSize(Math.max(1, w * p), 8));

    this.load.setPath("assets");
    for (const [name, t] of Object.entries(assets.tiles)) {
      this.load.spritesheet(name, `tiles/${name}.png`, {
        frameWidth: t.size,
        frameHeight: t.size,
        spacing: t.spacing,
      });
    }
    for (const [key, info] of Object.entries(assets.img)) {
      this.load.image(key, `img/${key}.${info.ext}`);
    }
    for (const key of assets.sfx) this.load.audio(key, `sfx/${key}.wav`);

    // Menu music now; each level's music loads the first time that level is played.
    if (assets.music.includes("sMenuLoop")) this.load.audio("sMenuLoop", "music/sMenuLoop.wav");
  }

  create(): void {
    document.body.classList.remove("loading"); // the on-screen controls may show from here
    // While developing, "?level=3" in the address skips the menus and starts on that level.
    const param = import.meta.env.DEV ? new URLSearchParams(window.location.search).get("level") : null;
    if (param !== null && levels[Number(param)]) {
      session.saving = false;
      this.scene.start("game", { level: Number(param) });
    } else {
      this.scene.start("menu");
      showStart();
    }
  }
}
