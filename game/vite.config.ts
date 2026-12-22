import { defineConfig } from "vite";

export default defineConfig(({ mode }) => ({
  base: "./",
  server: { port: 5173, strictPort: true },
  build: { target: "es2022", chunkSizeWarningLimit: 2000 },
  // The test version (src/playtest.ts): only "--mode playtest" makes it.
  define: mode === "playtest" ? { "import.meta.env.VITE_PLAYTEST": JSON.stringify("1") } : {},
}));
