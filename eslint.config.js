import tseslint from "typescript-eslint";
import reactHooks from "eslint-plugin-react-hooks";

export default tseslint.config(
  { ignores: ["dist", "dist-artifact", "node_modules", "test-results", "playwright-report"] },
  ...tseslint.configs.strict,
  {
    files: ["src/**/*.{ts,tsx}"],
    plugins: { "react-hooks": reactHooks },
    rules: { ...reactHooks.configs.recommended.rules },
  },
  {
    // The habit and ghost logic must stay free of React and browser code.
    files: ["src/core/**/*.ts", "src/data/generate.ts", "src/data/plan.ts", "src/data/rng.ts"],
    rules: {
      "no-restricted-imports": ["error", { patterns: ["react*", "**/ui/*", "**/render/*"] }],
      "no-restricted-globals": ["error", "window", "document", "navigator", "self"],
    },
  },
  {
    rules: {
      // Typed-array hot loops index by construction, not by luck.
      "@typescript-eslint/no-non-null-assertion": "off",
      // Rollup plugins remove output files by deleting them from the bundle object.
      "@typescript-eslint/no-dynamic-delete": "off",
    },
  },
);
