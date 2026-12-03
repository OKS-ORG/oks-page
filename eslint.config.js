import js from "@eslint/js";
import nextPlugin from "@next/eslint-plugin-next";
import reactHooks from "eslint-plugin-react-hooks";
import tseslint from "typescript-eslint";

export default tseslint.config(
  { ignores: ["**/dist/**", "**/node_modules/**", "**/.next/**", "**/.oks/**"] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  // React's rules for hooks and components (audit Q7): hooks called in the same order, effects that list what they read,
  // no state set while drawing.
  // The core has no React: its functions named use… (useTheme, a `use` callback) are not hooks.
  {
    ...reactHooks.configs.flat.recommended,
    files: ["**/*.{ts,tsx}"],
    ignores: ["packages/core/**", "packages/db/**"],
    rules: {
      ...reactHooks.configs.flat.recommended.rules,
      // Advice for the React Compiler, which the product does not use: warnings for now, and `pnpm lint` allows no more
      // warnings than there are today (package.json), so the count only goes down.
      ...Object.fromEntries(
        [
          "set-state-in-effect",
          "refs",
          "purity",
          "error-boundaries",
          "use-memo",
          "immutability",
          "globals",
          "static-components",
          "preserve-manual-memoization",
        ].map((rule) => [`react-hooks/${rule}`, "warn"]),
      ),
    },
  },
  // Next.js's own rules, with the ones that keep pages fast (core web vitals).
  {
    files: ["**/*.{ts,tsx}"],
    plugins: { "@next/next": nextPlugin },
    rules: {
      ...nextPlugin.configs.recommended.rules,
      ...nextPlugin.configs["core-web-vitals"].rules,
      // The admin's plain links reload the whole page (audit Q1); a warning until they move to Next.js navigation.
      "@next/next/no-html-link-for-pages": "warn",
    },
    settings: { next: { rootDir: ["apps/site/", "packages/oks-page/"] } },
  },
  {
    // Files that Next.js loads with require(): the cache handlers.
    files: ["**/*.cjs"],
    languageOptions: {
      sourceType: "commonjs",
      globals: {
        module: "writable",
        require: "readonly",
        process: "readonly",
        console: "readonly",
        ReadableStream: "readonly",
        Response: "readonly",
      },
    },
    rules: { "@typescript-eslint/no-require-imports": "off" },
  },
  {
    files: ["**/*.mjs"],
    languageOptions: { globals: { process: "readonly", console: "readonly", URL: "readonly" } },
  },
);
