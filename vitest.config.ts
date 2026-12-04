import { defaultClientConditions, defaultServerConditions } from "vite";
import { defineConfig } from "vitest/config";

// Resolve @beatroom/shared from its TypeScript source, so tests never need a prior build.
const SOURCE_CONDITION = "@beatroom/source";

export default defineConfig({
  resolve: { conditions: [SOURCE_CONDITION, ...defaultClientConditions] },
  ssr: { resolve: { conditions: [SOURCE_CONDITION, ...defaultServerConditions] } },
  test: {
    projects: [
      { extends: true, test: { name: "shared", root: "packages/shared", environment: "node" } },
      { extends: true, test: { name: "server", root: "apps/server", environment: "node" } },
      // The web app has its own Vite config (React, Tailwind, jsdom).
      "apps/web",
    ],
  },
});
