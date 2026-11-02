import { defineConfig } from "vite";
import { svelte } from "@sveltejs/vite-plugin-svelte";

const port = process.env["DESIGN_AGENT_PORT"] ?? "4777";

export default defineConfig({
  plugins: [svelte()],
  build: {
    outDir: "dist",
  },
  server: {
    proxy: {
      "/api": {
        target: `http://127.0.0.1:${port}`,
        changeOrigin: true,
      },
      "/fonts": {
        target: `http://127.0.0.1:${port}`,
        changeOrigin: true,
      },
    },
  },
});
