<p align="center">
  <img src="docs/logo.png" alt="Chopper Assault Mobile" width="470">
</p>

<p align="center">
  <b>A mobile port of the 2005 web game <i>Heli Attack 3</i>, rebuilt for touch screens.</b>
</p>

<p align="center">
  <a href="LICENSE"><img src="https://img.shields.io/badge/licence-GPL--3.0-6b9f3a" alt="Licence: GPL-3.0"></a>
  <img src="https://img.shields.io/badge/platforms-iPhone%20%C2%B7%20iPad%20%C2%B7%20Android-12150c" alt="Platforms: iPhone, iPad, Android">
  <img src="https://img.shields.io/badge/built%20with-TypeScript%20%C2%B7%20Phaser%20%C2%B7%20Capacitor-12150c" alt="Built with TypeScript, Phaser and Capacitor">
</p>

<p align="center">
  <img src="docs/screenshots/canyon.png" alt="Fighting a helicopter in the canyon" width="49%">
  <img src="docs/screenshots/snow.png" alt="Fighting in the snow" width="49%">
</p>
<p align="center">
  <img src="docs/screenshots/jungle.png" alt="Rockets in the jungle" width="49%">
  <img src="docs/screenshots/factory.png" alt="Under fire in the factory" width="49%">
</p>
<p align="center">
  <img src="docs/screenshots/arsenal.png" alt="The weapons menu" width="49%">
  <img src="docs/screenshots/scores.png" alt="High scores by level" width="49%">
</p>

One soldier, 32 weapons, a parachute, and a sky full of helicopters. Seventeen levels run from a
training ground through snow, jungle and canyon to a factory, and end in a zone that never ends.

## Why this exists

*Heli Attack 3* came out in 2005 as a Flash game, played in web browsers all over the world. In
January 2021 Flash stopped running in browsers, and thousands of games like it went dark.

In 2022 its creator, Chris Rhodes, published the source code and assets of the series under the GNU
General Public License. That is a generous thing to do, and it made this possible: the same game, on
the device people carry today, with controls made for thumbs.

This repository is public for two reasons. The licence asks for it: whoever receives the game must
be able to get its source. It is also simply fair. The original was shared so that others could
learn from it and build on it, and this version is passed on in the same way.

## How close is it to the original?

Very. The game logic is ported function by function from the original ActionScript, and keeps its
numbers: speeds, damage, reload times, enemy waves and level layouts. It runs on the original's
clock of 32 ticks a second, drawn smoothly at the screen's own rate. The art, music and sounds are
the original's.

What was added is there because a phone needs it, or because players expect it today: two touch
sticks, a wide view that fills the screen, a weapons menu, medals, records for each level, vibration
and controller support. [CHANGES.md](CHANGES.md) has the full list.

## Controls

| | Touch | Keyboard and mouse |
|---|---|---|
| Run, jump, crouch | Left stick | A / D, W, S |
| Aim and fire | Right stick (push further to fire) | Mouse |
| Change weapon | GUN buttons, or the pistol button for the full list | Q / E, wheel, Tab |
| HyperJump | HYPERJUMP, then stick up | Space + W |
| Drop through a floor | HYPERJUMP, then stick down | Space + S |
| Slow time | TIME DISTORT | Shift |
| Mute, pause | The buttons beside your health | M, P |

Game controllers work too; the in-game Help lists their buttons.

## Building it yourself

You need [Node.js](https://nodejs.org) 22 or newer.

```bash
cd game
npm install
npm run dev
```

Then open <http://localhost:5173>. Every level is free in the browser.

**iPhone and iPad** (a Mac with Xcode):

```bash
npm run sync
open ios/App/App.xcodeproj
```

Choose your own team and a bundle identifier of your own under *Signing & Capabilities*, then press Run.
On iPhone the levels after Zone 1 belong to a one-time purchase in the store version. To build a copy
with every level open, use `npm run playtest:ios` instead of `npm run sync`.

**Android** (Android Studio): `npm run sync`, then open `game/android`.

## Finding your way around

| Path | What is there |
|---|---|
| `game/src/scenes/GameScene.ts` | The game loop, camera, levels and spawning |
| `game/src/game/` | Player, weapons, enemies, items, medals, records |
| `game/src/data/` | Levels, weapons and the list of art |
| `game/src/ui.ts`, `style.css` | Menus |
| `game/src/touch.ts`, `gamepad.ts`, `input.ts` | Controls |
| `game/public/assets/` | Art, music and sounds |
| `game/ios/`, `game/android/` | The app projects |
| `tools/` | Scripts that turn the original's files into game assets, and draw the logo and icons |

Many functions name the ActionScript function they were ported from, so the two can be read side by
side with the [original source](https://github.com/iopred/heliattack).

## Contributing

Bug reports and fixes are welcome. For anything in the game itself, please compare with the original
first: where the two differ and [CHANGES.md](CHANGES.md) does not say so, it is probably a bug.

## Credits and thanks

Everything that makes this game what it is was made by three people:

- **Chris "iopred" Rhodes**: game design and programming
- **Chris "DayDream" Hildenbrand**: art
- **David "Psykopig" Desi**: music

Thank you, sincerely. You made something people still want to play twenty years later, and then you
gave it away so that it could live on. This port is a small addition to your work, and we hope it
does it justice.

This is an unofficial version. It is not made or maintained by the original team.

## Licence

Chopper Assault Mobile is a modified version of *Heli Attack 3*, changed in 2026.

Like the original, it is free software under the **[GNU General Public License, version 3](LICENSE)**.
You may use, study, share and change it, as long as you pass the same freedom on. It comes with **no
warranty**, to the extent the law allows.

Included under their own licences: [Phaser](https://phaser.io) (MIT), [Capacitor](https://capacitorjs.com)
(MIT), [Native Purchases](https://github.com/Cap-go/capacitor-native-purchases) (MPL-2.0) and the typeface
[Pixelify Sans](https://fonts.google.com/specimen/Pixelify+Sans) (SIL Open Font License).
