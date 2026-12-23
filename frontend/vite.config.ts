import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import { fileURLToPath, URL } from "node:url";

/**
 * Sonner adds its CSS through a <style> tag when it loads. Our CSP blocks that and logs an
 * error on every page; src/index.tsx imports the same CSS as a stylesheet instead.
 */
const dropSonnerStyleTag: Plugin = {
  name: "drop-sonner-style-tag",
  apply: "build",
  transform(code, id) {
    if (!/[\\/]sonner[\\/]dist[\\/]index\.mjs$/.test(id)) return;
    const out = code.replace(/^__insertCSS\(.*\);$/m, "");
    if (out === code)
      this.warn("sonner changed how it injects styles; check the CSP console errors");
    return { code: out, map: null };
  },
};

export default defineConfig(({ mode }) => ({
  plugins: [react(), dropSonnerStyleTag],
  // Apollo Client strips its development checks and messages when this is false.
  define: { "globalThis.__DEV__": JSON.stringify(mode !== "production") },
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  server: {
    port: 3000,
    proxy: {
      "/api/auth/google": {
        target: "http://localhost:4000",
        changeOrigin: true,
        configure(proxy) {
          // Vite's error handler otherwise includes the full callback query in its log.
          proxy.prependListener("error", (_error, req) => {
            req.url = "/api/auth/google";
          });
        },
      },
      "/graphql": { target: "http://localhost:4000", changeOrigin: true },
      "/export": { target: "http://localhost:4000", changeOrigin: true },
    },
  },
  build: {
    outDir: "build",
    // the single vendor chunk is intentionally large (~230 kB gzip) and long-cached
    chunkSizeWarningLimit: 800,
    sourcemap: false,
    rollupOptions: {
      output: {
        // One vendor chunk: it survives app deploys in the browser cache. Finer groups
        // (react/ui/apollo…) created import cycles between chunks that broke React at
        // start-up, so only lazily used libraries (charts, the HEIC converter) are left to
        // Rollup, which keeps them in the chunks that load on demand.
        manualChunks(id) {
          if (!id.includes("node_modules")) return undefined;
          if (
            /[\\/](heic-to|recharts|d3-[a-z-]+|victory-vendor|decimal\.js-light|internmap|react-redux|@reduxjs|redux|reselect|immer)[\\/]/.test(
              id,
            )
          )
            return undefined;
          return "vendor";
        },
      },
    },
  },
}));
