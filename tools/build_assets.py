"""Build the game's asset folder from the extracted original art and sound.

Usage: python build_assets.py
Run from anywhere; paths are relative to the project root (the folder above tools/).
Needs: pip install pillow   (and extract_fla_media.py must have been run first)

Outputs to game/public/assets:
  tiles/<tileset>.png   spritesheet, frame N = tile number N (frame 0 is empty)
  img/<key>.png         individual sprites, renamed to stable keys
  sfx/<linkage>.wav     sound effects, named by the original linkage id
  music/<linkage>.wav   music loops
  assets.json           manifest the game loads
"""
import glob
import json
import os
import shutil
import sys

from PIL import Image

import make_logo
import worldmap
from tilesets import TILESETS, tile_media

ROOT = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
MEDIA = os.path.join(ROOT, "extracted", "media")
HA3 = os.path.join(ROOT, "original", "ha3")
HA2_SOUNDS = os.path.join(ROOT, "extracted", "sounds_ha2")
OUT = os.path.join(ROOT, "game", "public", "assets")

TILE = 34      # tile images are 34x34, drawn on a 32px grid with a 1px overlap
SPACING = 2
COLS = 16

# sprite key -> Media id in the original .fla library
SPRITES = {
    # player torso, ordered from aiming straight up to straight down
    "torso0": 92, "torso1": 91, "torso2": 90, "torso3": 80,
    "torso4": 89, "torso5": 86, "torso6": 88, "torso7": 87,
    # player legs
    "legs_idle": 81, "legs_crouch": 82, "legs_jump": 107,
    "legs_climb0": 108, "legs_climb1": 110, "legs_climb2": 111,
    "legs_run0": 112, "legs_run1": 113, "legs_run2": 114, "legs_run3": 115,
    "legs_run4": 116, "legs_run5": 117, "legs_run6": 118, "legs_run7": 119,
    # guns as held by the player (arm drawn in)
    "gun_machinegun": 79, "gun_shotgun0": 127, "gun_shotgun1": 126,
    "gun_pistol": 133, "gun_knife": 134, "gun_uzi": 241,
    "gun_grenade0": 120, "gun_grenade1": 124,
    "gun_doubleshotgun0": 167, "gun_doubleshotgun1": 166, "gun_minigun": 201,
    "gun_rocketlauncher": 231, "gun_flamethrower": 236, "gun_rpg": 242,
    "gun_grenadelauncher": 244, "gun_railgun": 246, "gun_abomb": 248,
    "gun_shotgunrockets0": 250, "gun_shotgunrockets1": 251, "gun_seekerlauncher": 255,
    "gun_drunkenlauncher": 266, "gun_guidedlauncher": 271, "gun_sparkplug": 276,
    "gun_blackhole": 290, "gun_airstrike": 293, "gun_bow0": 321, "gun_bow1": 322,
    "gun_sniper": 323, "gun_laserrifle": 324, "gun_laserauto": 325,
    "gun_lasershotgun0": 330, "gun_lasershotgun1": 331, "gun_taser": 332,
    "gun_flak": 333, "gun_goo": 337, "gun_bladerang": 342, "gun_anytime": 346,
    "gun_soundgun": 355,
    # guns without the arm (HUD icon, thrown-away gun)
    "plain_knife": 826, "plain_bow": 819, "plain_grenade": 846, "plain_pistol": 832,
    "plain_machinegun": 830, "plain_uzi": 845, "plain_minigun": 831, "plain_shotgun": 839,
    "plain_doubleshotgun": 820, "plain_sniper": 841, "plain_grenadelauncher": 824,
    "plain_rpg": 836, "plain_rocketlauncher": 834, "plain_seekerlauncher": 838,
    "plain_drunkenlauncher": 835, "plain_guidedlauncher": 825, "plain_flak": 821,
    "plain_shotgunrockets": 840, "plain_flamethrower": 822, "plain_sparkplug": 843,
    "plain_goo": 823, "plain_bladerang": 818, "plain_laserrifle": 827,
    "plain_laserauto": 828, "plain_lasershotgun": 829, "plain_railgun": 833,
    "plain_anytime": 816, "plain_airstrike": 815, "plain_taser": 844,
    "plain_soundgun": 842, "plain_abomb": 814, "plain_blackhole": 817,
    # projectiles and effects
    "bullet": 94, "enemy_bullet": 319, "brass_shotgun": 168, "brass_bullet": 169,
    "brass_rocket": 234, "smoke": 233, "grenade": 245,
    "muzzle1": 177, "muzzle2": 176, "muzzle3": 174, "muzzle4": 175, "muzzle5": 202,
    "muzzle6": 235, "muzzle7": 238, "muzzle8": 252, "muzzle9": 253, "muzzle10": 254,
    "muzzle11": 278, "muzzle12": 292, "muzzle13": 329, "muzzle14": 328, "muzzle15": 327,
    "muzzle16": 338, "muzzle17": 347, "muzzle18": 357,
    "shard0": 294, "shard1": 295, "shard2": 296, "shard3": 297,
    # level objects
    "target0": 453, "target1": 454, "target2": 455, "target3": 456, "target4": 457,
    "target5": 458, "helppod": 460, "flag": 1222,
    "button": 461, "button_down": 462, "button_shoot": 464, "button_shoot_down": 463,
    # HUD
    "hud_health_empty": 262, "hud_health_full": 265,
    "hud_hyperjump_empty": 259, "hud_hyperjump_full": 263,
    "hud_distort_empty": 261, "hud_distort_full": 264,
    "hud_timerift_empty": 267, "hud_timerift_full": 269,
    "hud_timebreak_empty": 268, "hud_timebreak_full": 270,
    "hud_ready_empty": 256, "hud_ready_full": 257, "hud_ready_fullready": 258,
    "hud_portrait1": 798, "hud_portrait2": 799, "hud_portrait3": 800,
    "hud_portrait4": 801, "hud_portrait5": 802,
    # enemies
    "sniper_body": 350, "sniper_gun": 349,
    "drone_body": 352, "drone_gun0": 353, "drone_gun1": 354, "drone_trail": 351,
    "critter0": 1354, "critter1": 1355, "critter2": 1356,
    "heli1": 358, "heli1_dead": 365, "heli1_rotor": 359, "heli_tailrotor": 812, "heli_gun": 807,
    "heli2": 806, "heli2_dead": 808, "heli2_rotor": 813,
    "heli3": 810, "heli3_dead": 809, "heli3_gun": 811,
    "bomb": 1342, "rocket": 232,
    # level flow
    "chute": 1339, "soldier_chute": 1338, "levelcomplete": 1304,
    "hud_heli": 1340, "hud_powerup_empty": 1238, "hud_powerup_full": 1239,
    # item boxes
    "box_health": 378, "box_powerup": 1240,
    "box_Knife": 379, "box_Bow_Arrow": 371, "box_Grenade": 376, "box_Pistol": 384,
    "box_MachineGun": 383, "box_AkimboMac10_s": 397, "box_ChainGun": 372, "box_Shotgun": 391,
    "box_DoubleShotgun": 373, "box_SniperRifle": 393, "box_GrenadeLauncher": 377, "box_RPG": 390,
    "box_RocketLauncher": 389, "box_SeekerLauncher": 388, "box_DrunkenLauncher": 386,
    "box_GuidedLauncher": 387, "box_FlakCannon": 398, "box_ShotgunRockets": 392,
    "box_FlameThrower": 374, "box_SparkPlug": 395, "box_GooGun": 375, "box_Bladerang": 370,
    "box_LaserRifle": 381, "box_AutoLaserRifle": 380, "box_ShotgunLasers": 382, "box_RailGun": 385,
    "box_Anytime": 368, "box_AirStrike": 367, "box_Taser": 396, "box_Soundwaave": 394,
    "box_A-BombLauncher": 366, "box_BlackHoleGenerator": 369,
    # projectiles and effects for the full weapon set
    "rocket_guided": 273, "rocket_drunken": 274, "rocket_seeker": 275, "rpg_shell": 243,
    "abomb_bullet": 249, "spark": 277, "arrow": 320, "laser": 326, "flak_shot": 334,
    "anytime_bullet": 345, "taser_bullet": 335, "goo": 336,
    "goo_splat0": 340, "goo_splat1": 341, "goo_splat2": 339,
    "blade": 343, "soundwave": 356, "flame": 237, "rail_trail": 247, "blackhole": 291,
    "purple_boom": 344, "bigboom": 123, "seeker_laser": 272,
    "nuke_smoke": 279, "nuke_stalk": 280, "nuke_ring": 281, "nuke_top": 282,
    # static backgrounds
    "bg_canyon": 128, "bg_jungle": 1214, "bg_snow": 1215,
}
for i in range(15):
    SPRITES[f"explosion{i}"] = 1323 + i
for i in range(7):    # knife swing: wind up, slash down, thrust, recover
    SPRITES[f"knife_ani{i}"] = 283 + i
for i in range(8):    # walker legs (walk cycle) and top (dome opening, then firing)
    SPRITES[f"walker_legs{i}"] = 304 + i
for i in range(7):
    SPRITES[f"walker_top{i}"] = 312 + i
for i in range(10):   # player death animation (64x64): hit, fall, lie down
    SPRITES[f"dying{i}"] = 1305 + i
for i in range(8):    # blood splat (48x48)
    SPRITES[f"blood{i}"] = 1315 + i
for i in range(6):    # weather: snowflakes (9x9), the six frames of the "snowFlake" clip
    SPRITES[f"snowflake{i}"] = 1216 + i
for i in range(3):    # weather: leaves (18x18), the three frames of the "leaf" clip
    SPRITES[f"leaf{i}"] = 1223 + i
for i in range(6):    # lens flare parts (Lense00..05), the six frames of the "flare" clip
    SPRITES[f"lense{i}"] = 1226 + i

JPEGS = {"bg_training": "Media_438.jpg"}

# music linkage id -> file in original/ha3/HA3Music
MUSIC = {
    "sLevelLoopTraining": "Lvl loop (Training).wav",
    "sLevelLoopHardcore": "Lvl loop (Hardcore).wav",
    "sLevelLoopJungle": "Lvl loop (Jungle).wav",
    "sLevelLoopEvil": "Lvl loop (Evil).wav",
    "sMenuLoop": "Theme.wav",
    "sLevelSelectLoop": "Level Select.wav",
    "sIntro": "Intro.wav",
    "sEndLevel": "End Level.wav",
}

# sound effects that are only in the Heli Attack 2 archive (linkage id -> file)
SFX_HA2 = {
    "sMetal0": "metal0.wav", "sMetal1": "metal1.wav", "sMetal2": "metal2.wav",
    "sMetal3": "metal3.wav", "sHyperJump": "hjump.wav",
}


def media_png(mid):
    g = glob.glob(os.path.join(MEDIA, f"Media_{mid}__*.png"))
    if not g:
        raise SystemExit(f"missing extracted image for Media {mid}")
    return g[0]


def build_tiles(manifest):
    os.makedirs(os.path.join(OUT, "tiles"), exist_ok=True)
    for name in TILESETS:
        tm = tile_media(name)
        count = max(tm) + 1
        rows = (count + COLS - 1) // COLS
        cell = TILE + SPACING
        sheet = Image.new("RGBA", (COLS * cell, rows * cell), (0, 0, 0, 0))
        for n, mid in tm.items():
            im = Image.open(media_png(mid)).convert("RGBA")
            sheet.paste(im, ((n % COLS) * cell, (n // COLS) * cell))
        sheet.save(os.path.join(OUT, "tiles", f"{name}.png"))
        manifest["tiles"][name] = {"frames": count, "size": TILE, "spacing": SPACING}
        print("tiles", name, count)


def build_sprites(manifest):
    d = os.path.join(OUT, "img")
    os.makedirs(d, exist_ok=True)
    for key, mid in SPRITES.items():
        im = Image.open(media_png(mid)).convert("RGBA")
        im.save(os.path.join(d, f"{key}.png"))
        manifest["img"][key] = {"w": im.width, "h": im.height, "ext": "png"}
    for key, fn in JPEGS.items():
        shutil.copyfile(os.path.join(MEDIA, fn), os.path.join(d, f"{key}.jpg"))
        im = Image.open(os.path.join(d, f"{key}.jpg"))
        manifest["img"][key] = {"w": im.width, "h": im.height, "ext": "jpg"}
    print("sprites", len(manifest["img"]))


def build_audio(manifest):
    fla = json.load(open(os.path.join(MEDIA, "manifest.json")))
    sfx_dir = os.path.join(OUT, "sfx")
    music_dir = os.path.join(OUT, "music")
    os.makedirs(sfx_dir, exist_ok=True)
    os.makedirs(music_dir, exist_ok=True)
    have = {f.lower(): f for f in os.listdir(os.path.join(HA3, "Sounds"))}
    for v in fla.values():
        link, name = v.get("linkage"), v.get("name", "")
        if not link or not link.startswith("s") or not name.lower().endswith(".wav"):
            continue
        if link in MUSIC:
            continue
        src = None
        if name.lower() in have:
            src = os.path.join(HA3, "Sounds", have[name.lower()])
        elif link in SFX_HA2 and os.path.exists(os.path.join(HA2_SOUNDS, SFX_HA2[link])):
            src = os.path.join(HA2_SOUNDS, SFX_HA2[link])
        if src:
            shutil.copyfile(src, os.path.join(sfx_dir, f"{link}.wav"))
            manifest["sfx"].append(link)
        else:
            print("  no source file for sound", link, name)
    for link, fn in MUSIC.items():
        src = os.path.join(HA3, "HA3Music", fn)
        if os.path.exists(src):
            shutil.copyfile(src, os.path.join(music_dir, f"{link}.wav"))
            manifest["music"].append(link)
        else:
            print("  no source file for music", link, fn)
    print("sfx", len(manifest["sfx"]), "music", len(manifest["music"]))


# Art used by the HTML menus (game/public/assets/ui). name -> Media id in the .fla
UI_ART = {
    "zone_training": 1283, "zone_snow": 1267, "zone_jungle": 1266, "zone_canyon": 1264,
    "zone_city": 1265, "portrait": 303,
}


def build_ui():
    d = os.path.join(OUT, "ui")
    os.makedirs(d, exist_ok=True)
    # The folders carry the original's logo: make_logo.py takes these and puts ours on them.
    plain = os.path.join(ROOT, "extracted", "media", "ui_original")
    os.makedirs(plain, exist_ok=True)
    Image.open(media_png(1304)).convert("RGBA").save(os.path.join(plain, "levelcomplete.png"))
    for key, mid in UI_ART.items():
        Image.open(media_png(mid)).convert("RGBA").save(os.path.join(plain if key.startswith("zone_") else d, f"{key}.png"))
    design = os.path.join(HA3, "Images", "design")
    # The original menu texture: a see-through camo and halftone pattern laid over a flat colour.
    Image.open(os.path.join(design, "Menu2.psd")).convert("RGBA").save(os.path.join(d, "menu_overlay.png"))
    make_logo.main()  # our own logo, level folders, icons and launch screens
    worldmap.render().save(os.path.join(d, "worldmap.png"))
    old = os.path.join(d, "menu_bg.jpg")
    if os.path.exists(old):
        os.remove(old)
    print("ui art", len(UI_ART) + 3)


def main():
    manifest = {"tiles": {}, "img": {}, "sfx": [], "music": []}
    build_tiles(manifest)
    build_sprites(manifest)
    build_audio(manifest)
    build_ui()
    manifest["sfx"].sort()
    json.dump(manifest, open(os.path.join(ROOT, "game", "src", "data", "assets.json"), "w"), indent=1)


if __name__ == "__main__":
    sys.exit(main())
