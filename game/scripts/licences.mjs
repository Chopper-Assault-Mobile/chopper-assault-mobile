// Collects the licence texts of everything the game ships with into public/licences.txt,
// which the game's Licences screen shows. Runs as part of "npm run build".
//
// The fonts' licence (SIL Open Font License) asks that it travel with the fonts, and the
// code libraries' licence (MIT) asks that their copyright notice travel with the code.

import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

const PARTS = [
  ["Chopper Assault Mobile, and Heli Attack 3, which it is based on", "../LICENSE"],
  ["Pixelify Sans (font)", "node_modules/@fontsource/pixelify-sans/LICENSE"],
  ["Phaser (game engine)", "node_modules/phaser/LICENSE.md"],
  ["Capacitor (app wrapper)", "node_modules/@capacitor/core/LICENSE"],
  ["Capacitor App plugin", "node_modules/@capacitor/app/LICENSE"],
  ["Capacitor Haptics plugin", "node_modules/@capacitor/haptics/LICENSE"],
  ["Capacitor Preferences plugin", "node_modules/@capacitor/preferences/LICENSE"],
  ["Capgo Native Purchases plugin (in-app purchases)", "node_modules/@capgo/native-purchases/LICENSE"],
];

const line = "=".repeat(72);
let out = "Licences of Chopper Assault Mobile and the software it includes\n";
for (const [name, file] of PARTS) {
  const text = readFileSync(join(root, file), "utf8").replace(/\r\n/g, "\n").trim();
  out += `\n${line}\n${name}\n${line}\n\n${text}\n`;
}
writeFileSync(join(root, "public", "licences.txt"), out);
console.log(`licences.txt: ${PARTS.length} licences, ${out.length} characters`);
