import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // Tests are filesystem-bound; on a loaded macOS host single writes stall for seconds.
    testTimeout: 30_000,
    hookTimeout: 30_000,
  },
});
