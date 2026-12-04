import { defaultClientConditions, defineConfig } from "vite";

export default defineConfig({
  // Resolve @beatroom/shared from source in dev and build (see packages/shared exports).
  resolve: { conditions: ["@beatroom/source", ...defaultClientConditions] },
});
