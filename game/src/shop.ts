import { Capacitor } from "@capacitor/core";
import { NativePurchases, PURCHASE_TYPE, type Transaction } from "@capgo/native-purchases";
import { setFullGameSold } from "./fullgame";
import { PLAYTEST } from "./playtest";
import { saveSession, session } from "./save";

// The one in-app purchase. Not in the original (it was a free web game).
//
// The download is free, and so are the Training Zone and Zone 1 (fullgame.ts). One purchase,
// "full_game", opens every other level for good. It is bought once, never runs out, and
// comes back on a new phone through Restore Purchases. Nothing else is sold: no adverts,
// no lives, no coins.
//
// Payment goes straight through Apple (StoreKit) or Google Play Billing, using the
// @capgo/native-purchases plugin. The game only learns that the purchase went through and
// keeps that in the save. The product must exist in App Store Connect (and in Play Console,
// if Android ever sells it) with exactly this id.
//
// In a browser there is no store: the developer test server uses a pretend store instead
// (marked "test", no money), and a published web build sells nothing, so every level is free.

/** The store's id for the purchase. It can never be changed once the product exists in a store. */
export const FULL_GAME_ID = "full_game";

export type BuyResult = "bought" | "cancelled" | "pending" | "failed" | "unavailable";
export type RestoreResult = "restored" | "nothing" | "failed" | "unavailable";

/**
 * Which app versions sell the full game. Android is off for now. Where it is not sold, every
 * level is free.
 */
export const SELLS_ON = { ios: true, android: false };

const NATIVE = Capacitor.isNativePlatform();
const TEST = !NATIVE && import.meta.env.DEV;
const PLATFORM = Capacitor.getPlatform();
/** This copy of the game sells the full game (or is the test server's pretend store). The test version never does. */
const SELLING = !PLAYTEST && (TEST || (NATIVE && (PLATFORM === "ios" ? SELLS_ON.ios : PLATFORM === "android" ? SELLS_ON.android : false)));

// The levels after the free ones are locked only where they can be bought.
setFullGameSold(SELLING);

/** The price as the store shows it in the player's currency, once loaded. */
let price = "";
/** The store has given the price: the full game can be bought. */
let ready = false;
/** The store has been asked what the player already owns. */
let checked = false;

/** "App Store", "Google Play", or what the test store calls itself. */
export function storeName(): string {
  return PLATFORM === "ios" ? "App Store" : PLATFORM === "android" ? "Google Play" : "test store";
}

/** The full game's price for showing on a button, or "" while it is not known. */
export function fullGamePrice(): string {
  if (TEST) return "test";
  return price;
}

// ------------------------------------------------------------------ granting

/** True for a transaction the store reports as paid (Android reports ones still waiting for payment). */
function paid(t: Transaction): boolean {
  if (t.revocationDate) return false; // refunded or taken back by the store
  return t.purchaseState === undefined || t.purchaseState === "1" || t.purchaseState.toUpperCase() === "PURCHASED";
}

/** Give the player the full game and write it to the save straight away: they have paid. */
function grant(transactionId: string): boolean {
  const s = session.stats;
  if (transactionId && !s.purchases.includes(transactionId)) {
    s.purchases.push(transactionId);
    if (s.purchases.length > 100) s.purchases.splice(0, s.purchases.length - 100);
  }
  if (s.fullGame) return false;
  s.fullGame = true;
  // (In the apps saving is always on. It is only off in the developer test modes, which
  // must never write to the save, not even for a pretend purchase.)
  saveSession();
  return true;
}

/** Returns true if this transaction changed anything (the player did not have the full game yet). */
function grantTransaction(t: Transaction): boolean {
  if (t.productIdentifier !== FULL_GAME_ID || !paid(t)) return false;
  return grant(t.transactionId || t.orderId || "");
}

// ------------------------------------------------------------------ start-up

/** What to run when the store tells the game something new (set by initShop). */
let changed: () => void = () => undefined;
/** An attempt to reach the store that is still going, so two callers share it. */
let connecting: Promise<void> | null = null;
let listening = false;

/**
 * Call once at start-up. Loads the price and quietly gives the full game back to a player
 * who already owns it (a new phone, a reinstall). `onChange` runs when the price arrives
 * or the full game is given back.
 */
export function initShop(onChange: () => void): Promise<void> {
  changed = onChange;
  return connectShop();
}

/**
 * Reach the store, if that has not worked yet. It is tried at start-up, and again when the
 * full game screen opens or a purchase or restore is asked for, so a phone that was offline
 * when the game started does not need the game restarted. Safe to call as often as needed.
 */
export function connectShop(): Promise<void> {
  if (!NATIVE || !SELLING || (ready && checked)) return Promise.resolve();
  connecting ??= connect().finally(() => {
    connecting = null;
  });
  return connecting;
}

async function connect(): Promise<void> {
  try {
    const { isBillingSupported } = await NativePurchases.isBillingSupported();
    if (!isBillingSupported) return;
    // Purchases that finish later (a payment that was waiting, an interrupted purchase).
    if (!listening) {
      listening = true;
      void NativePurchases.addListener("transactionUpdated", (t) => {
        if (grantTransaction(t)) changed();
      });
    }
  } catch {
    return; // no store on this phone
  }
  // What the player already owns comes first and on its own: giving the full game back
  // must not depend on the product still being on sale.
  if (!checked) {
    try {
      const gave = await checkOwned();
      checked = true;
      if (gave) changed();
    } catch {
      // no connection: tried again next time
    }
  }
  if (!ready) {
    try {
      const { products } = await NativePurchases.getProducts({
        productIdentifiers: [FULL_GAME_ID],
        productType: PURCHASE_TYPE.INAPP,
      });
      const product = products.find((p) => p.identifier === FULL_GAME_ID);
      // If the store answers but does not know the product (not set up yet, or not sold
      // in this country), there is nothing to sell.
      if (product) {
        price = product.priceString;
        ready = true;
        // The price has arrived, so screens that show it can be redrawn.
        changed();
      }
    } catch {
      // no connection: the purchase stays unavailable until the next try
    }
  }
}

/** Reach the store, but do not wait for ever: a hanging connection must not freeze a screen. */
function connectSoon(): Promise<void> {
  return Promise.race([connectShop(), new Promise<void>((done) => window.setTimeout(done, 15000))]);
}

/** Ask the store what the player owns. Returns true if the full game was given back. */
async function checkOwned(): Promise<boolean> {
  const { purchases } = await NativePurchases.getPurchases({
    productType: PURCHASE_TYPE.INAPP,
    onlyCurrentEntitlements: true,
  });
  let changed = false;
  for (const t of purchases) changed = grantTransaction(t) || changed;
  return changed;
}

// ------------------------------------------------------------------ buying

function errorText(e: unknown): string {
  return `${(e as { code?: string })?.code ?? ""} ${(e as Error)?.message ?? e}`.toUpperCase();
}

/** Buy the full game. The store shows its own confirmation and payment sheet. */
export async function buyFullGame(): Promise<BuyResult> {
  if (!SELLING) return "unavailable";
  if (TEST) {
    grant(`test-${Date.now()}`);
    return "bought";
  }
  await connectSoon();
  // Reaching the store may just have given back a purchase made earlier.
  if (session.stats.fullGame) return "bought";
  if (!ready) return "unavailable";
  try {
    const t = await NativePurchases.purchaseProduct({
      productIdentifier: FULL_GAME_ID,
      productType: PURCHASE_TYPE.INAPP,
      isConsumable: false,
      quantity: 1,
    });
    grantTransaction(t);
    return paid(t) ? "bought" : "pending";
  } catch (e) {
    const text = errorText(e);
    if (text.includes("CANCEL")) return "cancelled";
    if (text.includes("PENDING")) return "pending";
    // Already owned (bought on another phone): give it back.
    if (text.includes("ALREADY_OWNED")) {
      grant("");
      return "bought";
    }
    return "failed";
  }
}

/** The "Restore purchases" button (both stores require one for a one-time purchase). */
export async function restore(): Promise<RestoreResult> {
  if (!SELLING) return "unavailable";
  if (TEST) return session.stats.fullGame ? "restored" : "nothing";
  await connectSoon();
  // Asking the store what is owned may already have given it back, with no sign-in needed.
  if (session.stats.fullGame) return "restored";
  try {
    // This is the step that may ask the player to sign in to the store.
    await NativePurchases.restorePurchases();
    await checkOwned();
    checked = true;
    return session.stats.fullGame ? "restored" : "nothing";
  } catch {
    return "failed";
  }
}
