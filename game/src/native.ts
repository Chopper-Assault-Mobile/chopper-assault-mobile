import { App } from "@capacitor/app";
import { Capacitor, SystemBarType, SystemBars } from "@capacitor/core";
import { requestPause } from "./input";
import { handleBack } from "./ui";

// Things that only exist inside the installed iPhone and Android apps.

/** Call once at start-up. Does nothing in a browser. */
export function initNative(): void {
  if (!Capacitor.isNativePlatform()) return;

  // Android's Back button (or back swipe): go back one menu screen, or pause the level.
  // On the first screen, where there is nothing to go back to, it puts the app away
  // (as the Home button does) instead of closing it.
  void App.addListener("backButton", () => {
    if (!handleBack()) void App.minimizeApp().catch(() => undefined);
  });

  // The phone says the app is no longer in front: a call, the lock button, the app
  // switcher, the control centre or notification shade. Pause the level.
  void App.addListener("appStateChange", (state) => {
    if (!state.isActive) requestPause();
  });
  void App.addListener("pause", () => requestPause());
  // Android does not send either of those when the notification shade is pulled down over
  // the game: the app only loses the window's focus. The page hears that as "blur".
  window.addEventListener("blur", requestPause);

  // iPhone: keep the Home bar on show (dimmed) instead of hidden. The "SystemBars" setting
  // in capacitor.config.ts hides it along with the status bar, and with a hidden Home bar
  // iOS ignores the app's request to hold back edge swipes (GameViewController, in
  // AppDelegate.swift): one swipe up from a thumb on a stick would close the game.
  if (Capacitor.getPlatform() === "ios") {
    void SystemBars.show({ bar: SystemBarType.NavigationBar }).catch(() => undefined);
  }
}
