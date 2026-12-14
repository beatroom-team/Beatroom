/// <reference types="vitest/config" />
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defaultClientConditions, defaultServerConditions, defineConfig } from "vite";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  // Resolve @beatroom/shared from source in dev, build and tests (see packages/shared exports).
  resolve: { conditions: ["@beatroom/source", ...defaultClientConditions] },
  // Same for tests that run in the node environment (`// @vitest-environment node`), which resolve via SSR.
  ssr: { resolve: { conditions: ["@beatroom/source", ...defaultServerConditions] } },
  test: {
    name: "web",
    environment: "jsdom",
    setupFiles: ["./src/test/setup.ts"],
  },
});
