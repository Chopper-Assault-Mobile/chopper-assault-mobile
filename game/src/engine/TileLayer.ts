import Phaser from "phaser";
import { DOWN, LEFT, RIGHT, STH, STW, TH, TW, UP, int } from "../consts";

/** Collision flags of a tile that is solid from every side. */
const SOLID = UP | DOWN | LEFT | RIGHT;

/**
 * Draws one tile layer the way the original did: a small pool of tile images
 * (one screen's worth plus one row and column) that is re-used as the view scrolls.
 * Tile images are 34x34 on a 32px grid, so each is drawn 1px up and left.
 */
export class TileLayer {
  /** Size of the layer in tiles. */
  readonly w: number;
  readonly h: number;
  /** Position of the layer, like the clip's _x/_y in the original. */
  _x = 0;
  _y = 0;
  /** Top-left visible tile (the original's clip.x / clip.y). */
  x = 0;
  y = 0;

  private pool: Phaser.GameObjects.Image[] = [];
  private lastX = Number.NaN;
  private lastY = Number.NaN;
  private dirty = true;
  /** For the picture past the ends of a level: its plain "inside a wall" tile... */
  private filler = 0;
  /** ...and whether the level ends in a wall up to the top, on the left and on the right. */
  private walled: [boolean, boolean] = [false, false];

  /**
   * @param screenSpace true for the parallax background, which moves on its own
   *                    instead of with the camera, and repeats sideways without end.
   * @param col the level's collision flags (foreground only).
   */
  constructor(
    scene: Phaser.Scene,
    private tileset: string,
    public map: number[][],
    depth: number,
    private screenSpace: boolean,
    private col: number[][] = [],
  ) {
    this.h = map.length;
    this.w = map[0]?.length ?? 0;
    if (col.length) {
      this.filler = this.findFiller();
      this.walled = [this.solid(0, 0), this.solid(this.w - 1, 0)];
    }
    for (let i = 0; i < (STW + 1) * (STH + 1); i++) {
      const img = scene.add.image(0, 0, tileset, 0).setOrigin(0, 0).setDepth(depth).setVisible(false);
      if (screenSpace) img.setScrollFactor(0);
      this.pool.push(img);
    }
  }

  /** Mark the layer as changed (for example after a tile was destroyed). */
  invalidate(): void {
    this.dirty = true;
  }

  /** Port of scroll(): work out which tiles are on screen and show them. */
  scroll(): void {
    // The wide view can start left of the level, so round down (the original truncated).
    this.x = Math.floor(-this._x / TW);
    this.y = Math.trunc(-this._y / TH);
    const moved = this.x !== this.lastX || this.y !== this.lastY;
    if (!moved && !this.dirty && !this.screenSpace) return;
    const retile = moved || this.dirty;
    const ox = this.screenSpace ? this._x : 0;
    const oy = this.screenSpace ? this._y : 0;
    let i = 0;
    for (let ty = this.y; ty <= this.y + STH; ty++) {
      for (let tx = this.x; tx <= this.x + STW; tx++) {
        const img = this.pool[i++];
        if (retile) {
          const n = this.tileAt(tx, ty);
          img.setFlipX(!this.screenSpace && (tx < 0 || tx >= this.w));
          if (n > 0) {
            img.setFrame(n);
            img.setVisible(true);
          } else {
            img.setVisible(false);
          }
        }
        img.setPosition(ox + tx * TW - 1, oy + ty * TH - 1);
      }
    }
    this.lastX = this.x;
    this.lastY = this.y;
    this.dirty = false;
  }

  /**
   * The tile to draw at a place that may be past the ends of the map, which the wide view can
   * see (the original never could). Only the picture goes on there; nothing solid is added.
   * The background's map holds its picture twice over, so it simply starts again. A level is
   * mirrored at its ends, except that a wall it ends in is shown as thick as the view needs.
   */
  private tileAt(tx: number, ty: number): number {
    const row = this.map[ty];
    if (!row || this.w === 0) return 0;
    if (this.screenSpace) return row[((tx % this.w) + this.w) % this.w];
    if (tx >= 0 && tx < this.w) return row[tx];
    const left = tx < 0;
    const beyond = left ? -tx - 1 : tx - this.w;
    const column = (i: number): number => (left ? i : this.w - 1 - i);
    if (this.walled[left ? 0 : 1] && this.solid(column(0), ty)) {
      for (let i = 0; i <= beyond + 1; i++) if (!this.solid(column(i), ty)) return this.filler;
    }
    return row[column(beyond)] ?? 0;
  }

  private solid(x: number, y: number): boolean {
    return ((this.col[y]?.[x] ?? 0) & SOLID) === SOLID;
  }

  /** The commonest tile with solid tiles all around it. */
  private findFiller(): number {
    const count = new Map<number, number>();
    let best = 0;
    for (let y = 1; y < this.h - 1; y++) {
      for (let x = 1; x < this.w - 1; x++) {
        let inside = true;
        for (let d = 0; d < 9 && inside; d++) inside = this.solid(x - 1 + (d % 3), y - 1 + int(d / 3));
        const n = this.map[y][x];
        if (!inside || n <= 0) continue;
        count.set(n, (count.get(n) ?? 0) + 1);
        if ((count.get(n) ?? 0) > (count.get(best) ?? 0)) best = n;
      }
    }
    return best;
  }

  destroy(): void {
    for (const img of this.pool) img.destroy();
    this.pool = [];
  }
}
