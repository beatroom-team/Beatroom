// @ts-check
import js from "@eslint/js";
import globals from "globals";
import tseslint from "typescript-eslint";

/**
 * Dependency direction (implementation guide §2): web and server import only from
 * @beatroom/shared, never from each other; shared stays environment-neutral.
 */
const webOnly = ["@beatroom/web", "@beatroom/web/*", "**/apps/web/**", "**/web/src/**"];
const serverOnly = [
  "@beatroom/server",
  "@beatroom/server/*",
  "**/apps/server/**",
  "**/server/src/**",
];
const runtimeSpecific = [
  "node:*",
  "react",
  "react-dom",
  "tone",
  "mongoose",
  "express",
  "socket.io",
  "socket.io-client",
];

/** @param {string[]} group @param {string} message */
const restrict = (group, message) => ({
  "no-restricted-imports": ["error", { patterns: [{ group, message }] }],
});

export default tseslint.config(
  { ignores: ["**/dist/**", "**/coverage/**", "**/node_modules/**"] },
  js.configs.recommended,
  {
    files: ["**/*.ts", "**/*.tsx"],
    extends: [tseslint.configs.recommendedTypeChecked],
    languageOptions: {
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      "@typescript-eslint/consistent-type-imports": "error",
      "@typescript-eslint/no-unused-vars": [
        "error",
        { argsIgnorePattern: "^_", varsIgnorePattern: "^_" },
      ],
    },
  },
  {
    files: ["*.js", "*.ts"],
    languageOptions: { globals: globals.node },
  },
  {
    files: ["apps/web/**"],
    languageOptions: { globals: globals.browser },
    rules: restrict(serverOnly, "apps/web must not import from apps/server. Use @beatroom/shared."),
  },
  {
    files: ["apps/server/**"],
    languageOptions: { globals: globals.node },
    rules: restrict(webOnly, "apps/server must not import from apps/web. Use @beatroom/shared."),
  },
  {
    files: ["packages/shared/**"],
    rules: restrict(
      [...webOnly, ...serverOnly, ...runtimeSpecific],
      "packages/shared must stay environment-neutral: only zod and pure TypeScript.",
    ),
  },
);
