// The weapon table from the original source, plus how each gun is drawn in the player's hands.

/** Name of the function in game/weapons.ts that fires this gun. */
export type GunFn =
  | "knife" | "bowArrow" | "grenade" | "machineGun" | "mac10" | "shotGun" | "doubleShotGun"
  | "sniperGun" | "grenadeLauncher" | "RPG" | "rocketLauncher" | "seekerLauncher"
  | "drunkenLauncher" | "guidedLauncher" | "flakCannon" | "shotGunRockets" | "flameThrower"
  | "sparkPlug" | "gooGun" | "bladerang" | "laserGun" | "laserShotGun" | "railGun" | "anytime"
  | "airStrike" | "taser" | "soundwaave" | "aBombLauncher" | "blackHoleGenerator";

/**
 * How the held gun sprite is placed. All values are pixels inside the gun image.
 * NOTE: the original positions live in the binary .fla and could not be read,
 * so these are best guesses measured from the art. Tune them here.
 */
export interface GunHold {
  /** Sprite key for the idle frame, and optional recoil frame. */
  key: string;
  recoilKey?: string;
  /** The shoulder: the point the gun rotates around. */
  pivot: [number, number];
  /** Where bullets leave the gun. */
  barrel: [number, number];
  /** Where spent shells pop out. */
  eject: [number, number];
  /** Mid-barrel point checked against walls; omitted for thrown weapons. */
  check?: [number, number];
  /** A swing animation played once after each use (the knife). */
  anim?: { keys: string[]; pivot: [number, number]; ticks: number };
  /** Sprite shown while the weapon is being charged (the bow at full draw). */
  drawnKey?: string;
}

export interface GunDef {
  name: string;
  gun: GunFn;
  reloadtime: number;
  recoil: number;
  recoiltime: number;
  speed: number;
  damage: number;
  aim: number;
  flash: number;
  clip: number;
  unlocked: boolean;
  info: string;
  /** Sprite key of the gun without the arm (HUD icon, thrown-away gun). */
  plain: string;
  hold: GunHold;
}

const INF = Number.POSITIVE_INFINITY;

export const guns: GunDef[] = [
  {
    name: "Knife", gun: "knife", reloadtime: 15, recoil: 0, recoiltime: 15, speed: 20, damage: 50, aim: 0, flash: 0, clip: INF, unlocked: true,
    info: "A simple melee weapon and the last line of defense, it does high damage for its reload time, however you must be extremely close to the enemy for it to do damage",
    plain: "plain_knife",
    hold: {
      key: "gun_knife", pivot: [3, 20], barrel: [14, 20], eject: [14, 20],
      anim: {
        keys: ["knife_ani0", "knife_ani1", "knife_ani2", "knife_ani3", "knife_ani4", "knife_ani5", "knife_ani6"],
        pivot: [7, 17], ticks: 2,
      },
    },
  },
  {
    name: "Bow&Arrow", gun: "bowArrow", reloadtime: 20, recoil: -5, recoiltime: 10, speed: 12, damage: 30, aim: 6, flash: 0, clip: INF, unlocked: false,
    info: "A primitive weapon, it does good damage, but it is hard to aim",
    plain: "plain_bow",
    hold: { key: "gun_bow0", drawnKey: "gun_bow1", pivot: [4, 28], barrel: [22, 27], eject: [22, 27], check: [14, 27] },
  },
  {
    name: "Grenade", gun: "grenade", reloadtime: 20, recoil: -50, recoiltime: 12, speed: 12, damage: 50, aim: 2, flash: 0, clip: 25, unlocked: true,
    info: "The basic explosive weapon, does high damage, but is hard to aim. After the initial damage, the explosion itself will also damage an enemy",
    plain: "plain_grenade",
    hold: { key: "gun_grenade0", recoilKey: "gun_grenade1", pivot: [9, 24], barrel: [12, 7], eject: [12, 7] },
  },
  {
    name: "Pistol", gun: "machineGun", reloadtime: 8, recoil: 10, recoiltime: 6, speed: 10, damage: 10, aim: 4, flash: 1, clip: INF, unlocked: true,
    info: "The work-horse of weapons. Good damage, fast reload and easy to aim. The Pistol is usually the most used weapon in a soldier's arsenal",
    plain: "plain_pistol",
    hold: { key: "gun_pistol", pivot: [3, 8], barrel: [34, 3], eject: [24, 2], check: [26, 3] },
  },
  {
    name: "MachineGun", gun: "machineGun", reloadtime: 5, recoil: 5, recoiltime: 3, speed: 10, damage: 10, aim: 2, flash: 2, clip: 150, unlocked: true,
    info: "Fast firing, good damage and fast reload. A great all purpose weapon.",
    plain: "plain_machinegun",
    hold: { key: "gun_machinegun", pivot: [5, 5], barrel: [45, 5], eject: [22, 3], check: [32, 5] },
  },
  {
    name: "AkimboMac10's", gun: "mac10", reloadtime: 4, recoil: 4, recoiltime: 2, speed: 10, damage: 8, aim: 10, flash: 8, clip: 75, unlocked: true,
    info: "For the action movie fan, fast firing, two bullets per shot",
    plain: "plain_uzi",
    hold: { key: "gun_uzi", pivot: [4, 5], barrel: [32, 6], eject: [20, 3], check: [24, 6] },
  },
  {
    name: "ChainGun", gun: "machineGun", reloadtime: 2, recoil: 3, recoiltime: 2, speed: 10, damage: 10, aim: 6, flash: 5, clip: 100, unlocked: false,
    info: "Fires bullets faster than any other gun, has high recoil so aim carefully",
    plain: "plain_minigun",
    hold: { key: "gun_minigun", pivot: [4, 8], barrel: [58, 13], eject: [24, 8], check: [42, 13] },
  },
  {
    name: "Shotgun", gun: "shotGun", reloadtime: 25, recoil: 15, recoiltime: 15, speed: 10, damage: 15, aim: 0, flash: 3, clip: 20, unlocked: true,
    info: "Shoots 4 bullets at once, aim carefully, they spread",
    plain: "plain_shotgun",
    hold: { key: "gun_shotgun0", recoilKey: "gun_shotgun1", pivot: [5, 5], barrel: [45, 5], eject: [20, 3], check: [32, 5] },
  },
  {
    name: "DoubleShotgun", gun: "doubleShotGun", reloadtime: 35, recoil: 20, recoiltime: 15, speed: 10, damage: 10, aim: 0, flash: 4, clip: 15, unlocked: false,
    info: "The super shotgun! Shoots 8 bullets at once with heavy spread",
    plain: "plain_doubleshotgun",
    hold: { key: "gun_doubleshotgun0", recoilKey: "gun_doubleshotgun1", pivot: [6, 12], barrel: [46, 9], eject: [20, 6], check: [34, 9] },
  },
  {
    name: "SniperRifle", gun: "sniperGun", reloadtime: 20, recoil: 30, recoiltime: 25, speed: 75, damage: 75, aim: 0, flash: 5, clip: 12, unlocked: false,
    info: "Super accurate weapon with laser sight, almost impossible to miss with",
    plain: "plain_sniper", hold: { key: "gun_sniper", pivot: [4, 13], barrel: [63, 9], eject: [28, 7], check: [46, 9] },
  },
  {
    name: "GrenadeLauncher", gun: "grenadeLauncher", reloadtime: 30, recoil: 30, recoiltime: 20, speed: 18, damage: 75, aim: 4, flash: 10, clip: 15, unlocked: true,
    info: "Fires grenades at moderate speeds with an arc, aim carefully. Great for taking out ground troops",
    plain: "plain_grenadelauncher",
    hold: { key: "gun_grenadelauncher", pivot: [4, 12], barrel: [43, 12], eject: [20, 8], check: [32, 12] },
  },
  {
    name: "RPG", gun: "RPG", reloadtime: 25, recoil: 35, recoiltime: 25, speed: 1, damage: 85, aim: 4, flash: 10, clip: 15, unlocked: true,
    info: "Rocket Propelled Grenades, for when you need a grenade to get there on time. The grenade leaves the gun at a very low speed, but accelerates to incredible speeds",
    plain: "plain_rpg", hold: { key: "gun_rpg", pivot: [4, 17], barrel: [55, 15], eject: [20, 12], check: [40, 15] },
  },
  {
    name: "RocketLauncher", gun: "rocketLauncher", reloadtime: 40, recoil: 50, recoiltime: 30, speed: 6, damage: 100, aim: 0, flash: 6, clip: 11, unlocked: true,
    info: "The standard launcher, shoots slow straight firing rockets",
    plain: "plain_rocketlauncher", hold: { key: "gun_rocketlauncher", pivot: [15, 21], barrel: [59, 10], eject: [4, 10], check: [44, 10] },
  },
  {
    name: "SeekerLauncher", gun: "seekerLauncher", reloadtime: 50, recoil: 50, recoiltime: 30, speed: 6, damage: 100, aim: 0, flash: 6, clip: 7, unlocked: true,
    info: "Shoots rockets which automatically seek the closest enemy, almost guaranteed to hit",
    plain: "plain_seekerlauncher", hold: { key: "gun_seekerlauncher", pivot: [15, 25], barrel: [59, 12], eject: [4, 12], check: [44, 12] },
  },
  {
    name: "DrunkenLauncher", gun: "drunkenLauncher", reloadtime: 60, recoil: 50, recoiltime: 30, speed: 6, damage: 50, aim: 0, flash: 6, clip: 6, unlocked: false,
    info: "Fires 3 drunken rockets that fly around randomly, very hard to aim",
    plain: "plain_drunkenlauncher", hold: { key: "gun_drunkenlauncher", pivot: [17, 24], barrel: [64, 10], eject: [4, 10], check: [48, 10] },
  },
  {
    name: "GuidedLauncher", gun: "guidedLauncher", reloadtime: 50, recoil: 50, recoiltime: 30, speed: 6, damage: 100, aim: 0, flash: 6, clip: 9, unlocked: false,
    info: "Guided rockets are special, fire them and they follow where you aim, keep your aim on an enemy, and it will aim to it",
    plain: "plain_guidedlauncher", hold: { key: "gun_guidedlauncher", pivot: [15, 25], barrel: [59, 12], eject: [4, 12], check: [44, 12] },
  },
  {
    name: "FlakCannon", gun: "flakCannon", reloadtime: 50, recoil: 50, recoiltime: 30, speed: 9, damage: 10, aim: 20, flash: 10, clip: 8, unlocked: false,
    info: "Shoots 20 separate pieces of flak at random speeds and trajectories. Extremely hard to aim with, get up close to do maximum damage",
    plain: "plain_flak", hold: { key: "gun_flak", pivot: [4, 13], barrel: [46, 9], eject: [20, 6], check: [34, 9] },
  },
  {
    name: "ShotgunRockets", gun: "shotGunRockets", reloadtime: 40, recoil: 30, recoiltime: 20, speed: 7, damage: 25, aim: 0, flash: 9, clip: 7, unlocked: true,
    info: "Fires three small rockets, a devastating weapon",
    plain: "plain_shotgunrockets", hold: { key: "gun_shotgunrockets0", recoilKey: "gun_shotgunrockets1", pivot: [6, 12], barrel: [46, 8], eject: [20, 5], check: [34, 8] },
  },
  {
    name: "FlameThrower", gun: "flameThrower", reloadtime: 2, recoil: 1, recoiltime: 1, speed: 8, damage: 2, aim: 10, flash: 7, clip: 150, unlocked: true,
    info: "For when you want to make toast from your enemies. Does its damage over its entire life, but does less damage the bigger the flame",
    plain: "plain_flamethrower", hold: { key: "gun_flamethrower", pivot: [12, 5], barrel: [56, 6], eject: [30, 6], check: [42, 6] },
  },
  {
    name: "SparkPlug", gun: "sparkPlug", reloadtime: 15, recoil: 20, recoiltime: 10, speed: 10, damage: 30, aim: 0, flash: 11, clip: 30, unlocked: false,
    info: "Shoots two sparks which do equal damage",
    plain: "plain_sparkplug", hold: { key: "gun_sparkplug", pivot: [4, 9], barrel: [46, 10], eject: [24, 8], check: [34, 10] },
  },
  {
    name: "GooGun", gun: "gooGun", reloadtime: 10, recoil: 10, recoiltime: 10, speed: 15, damage: 50, aim: 10, flash: 16, clip: 25, unlocked: false,
    info: "Goo is a strange substance, it will stick to the ground and do damage to anything that walks over it",
    plain: "plain_goo", hold: { key: "gun_goo", pivot: [5, 16], barrel: [38, 16], eject: [20, 12], check: [28, 16] },
  },
  {
    name: "Bladerang", gun: "bladerang", reloadtime: 50, recoil: 50, recoiltime: 30, speed: 1, damage: 20, aim: 2, flash: 10, clip: 7, unlocked: false,
    info: "An extremely tricky gun to use, the projectile fires out forwards but soon returns like a boomerang. Aim it carefully, and you can hit your enemy twice!",
    plain: "plain_bladerang", hold: { key: "gun_bladerang", pivot: [4, 12], barrel: [43, 13], eject: [22, 10], check: [32, 13] },
  },
  {
    name: "LaserRifle", gun: "laserGun", reloadtime: 16, recoil: 10, recoiltime: 10, speed: 50, damage: 30, aim: 2, flash: 13, clip: 25, unlocked: false,
    info: "The laser is one of the fastest moving projectiles, and it will pass through multiple enemies. It can do its damage multiple times to the same enemy",
    plain: "plain_laserrifle", hold: { key: "gun_laserrifle", pivot: [4, 14], barrel: [55, 11], eject: [28, 10], check: [40, 11] },
  },
  {
    name: "AutoLaserRifle", gun: "laserGun", reloadtime: 8, recoil: 10, recoiltime: 10, speed: 50, damage: 20, aim: 10, flash: 14, clip: 25, unlocked: false,
    info: "Shoots lasers faster than the standard rifle, but is very inaccurate",
    plain: "plain_laserauto", hold: { key: "gun_laserauto", pivot: [4, 15], barrel: [61, 12], eject: [30, 10], check: [46, 12] },
  },
  {
    name: "ShotgunLasers", gun: "laserShotGun", reloadtime: 30, recoil: 30, recoiltime: 15, speed: 50, damage: 20, aim: 0, flash: 15, clip: 12, unlocked: false,
    info: "Fires 3 lasers at once, in a large spread pattern",
    plain: "plain_lasershotgun", hold: { key: "gun_lasershotgun0", recoilKey: "gun_lasershotgun1", pivot: [5, 22], barrel: [56, 14], eject: [28, 10], check: [42, 14] },
  },
  {
    name: "RailGun", gun: "railGun", reloadtime: 75, recoil: 40, recoiltime: 20, speed: 500, damage: 200, aim: 0, flash: 0, clip: 6, unlocked: true,
    info: "Instant rail delivery. Fires depleted uranium slugs at near light-speed. If your aim is correct it is guaranteed to hit, even through walls",
    plain: "plain_railgun", hold: { key: "gun_railgun", pivot: [8, 11], barrel: [57, 13], eject: [30, 10], check: [42, 13] },
  },
  {
    name: "Anytime", gun: "anytime", reloadtime: 150, recoil: 50, recoiltime: 30, speed: 100, damage: 130, aim: 4, flash: 17, clip: 5, unlocked: false,
    info: "It has been done, an upgraded RailGun! Anytime fires similar slugs to the RailGun, but they detonate when they come in contact with an enemy and do more damage. This added explosive power slows the shots down enough to be seen in slowed time",
    plain: "plain_anytime", hold: { key: "gun_anytime", pivot: [5, 18], barrel: [63, 18], eject: [32, 12], check: [46, 18] },
  },
  {
    name: "AirStrike", gun: "airStrike", reloadtime: 40, recoil: -10, recoiltime: 5, speed: 0, damage: 0, aim: 0, flash: 0, clip: 4, unlocked: false,
    info: "While this device does no damage by itself, it calls down an AirStrike which bombards the field with rockets which do high damage each",
    plain: "plain_airstrike", hold: { key: "gun_airstrike", pivot: [4, 8], barrel: [26, 8], eject: [26, 8] },
  },
  {
    name: "Taser", gun: "taser", reloadtime: 200, recoil: 10, recoiltime: 10, speed: 30, damage: 5, aim: 0, flash: 0, clip: 2, unlocked: true,
    info: "A large socket is fired at high speeds, when it comes in contact with an enemy, the Taser fires electricity over time that shocks the enemy. If the Taser is attached to an enemy, it is guaranteed to kill them",
    plain: "plain_taser", hold: { key: "gun_taser", pivot: [4, 16], barrel: [46, 12], eject: [24, 10], check: [34, 12] },
  },
  {
    name: "Soundwaave", gun: "soundwaave", reloadtime: 10, recoil: 10, recoiltime: 10, speed: 15, damage: 10, aim: 0, flash: 18, clip: 30, unlocked: false,
    info: "Uber bass! Fires large waves of sound which do constant damage to enemies, and also shoots through walls",
    plain: "plain_soundgun", hold: { key: "gun_soundgun", pivot: [18, 30], barrel: [58, 18], eject: [30, 14], check: [44, 18] },
  },
  {
    name: "A-BombLauncher", gun: "aBombLauncher", reloadtime: 300, recoil: 80, recoiltime: 40, speed: 4, damage: 500, aim: 0, flash: 6, clip: 3, unlocked: false,
    info: "U235 harnessed in the worst possible way. Fires extremely slow moving projectiles, that do incredible amounts of damage. The explosion fallout does equally high damage also",
    plain: "plain_abomb", hold: { key: "gun_abomb", pivot: [16, 37], barrel: [58, 18], eject: [4, 18], check: [44, 18] },
  },
  {
    name: "BlackHoleGenerator", gun: "blackHoleGenerator", reloadtime: 600, recoil: 100, recoiltime: 50, speed: 0, damage: 0, aim: 0, flash: 12, clip: 1, unlocked: false,
    info: "The ultimate weapon. Nothing commands as much fear as this weapon. It fires a micro sized black-hole which will suck up all enemies that come in contact with it",
    plain: "plain_blackhole", hold: { key: "gun_blackhole", pivot: [30, 38], barrel: [79, 20], eject: [40, 20], check: [60, 20] },
  },
];
