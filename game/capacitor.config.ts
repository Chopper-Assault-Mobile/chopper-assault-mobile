import type { CapacitorConfig } from "@capacitor/cli";

// Capacitor wraps the built game (the "dist" folder) as an iPhone and an Android app.
//
// PLACEHOLDER: the stores do not take "com.example". Choose the real appId before the first upload.
// appId is the app's permanent identity in both stores. It is easy to change now and
// impossible to change after the first release, so settle it before publishing.
// (Changing it means editing it here, then deleting and re-creating the android and
// ios folders with "npx cap add android" / "npx cap add ios".)
const config: CapacitorConfig = {
  appId: "com.example.chopperassault",
  appName: "Chopper Assault Mobile",
  webDir: "dist",
  backgroundColor: "#000000",
  zoomEnabled: false,
  ios: {
    contentInset: "never",
    scrollEnabled: false,
    backgroundColor: "#000000",
  },
  android: {
    backgroundColor: "#000000",
  },
  plugins: {
    // Full screen on both phones: no status bar, no Android navigation bar.
    SystemBars: {
      hidden: true,
      style: "DARK",
      initialViewportFitValueHint: "cover",
    },
  },
};

export default config;
