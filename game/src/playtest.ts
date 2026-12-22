// The test version: for trying the whole game on a phone before anything can be bought.
//
// Made only by "npm run playtest" and "npm run playtest:ios" (see vite.config.ts). In it
// nothing is sold, so no level is locked behind the purchase, and Options has a button that opens
// every level. It says "Test version" on every menu. The normal build ("npm run build", which the
// App Store recipe uses) knows nothing of this.

export const PLAYTEST = import.meta.env.VITE_PLAYTEST === "1";
