import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { fileURLToPath } from "node:url";
import { singleFile } from "./scripts/single-file.ts";

const worker = fileURLToPath(new URL("./src/data/worker.ts", import.meta.url));

/**
 * `vite build` makes the normal production site. `vite build --mode artifact`
 * makes one HTML file with script, styles, font and Worker (as a blob) inlined.
 */
export default defineConfig(({ mode }) => {
  const artifact = mode === "artifact";
  return {
    base: "./",
    plugins: [react(), tailwindcss(), ...(artifact ? [singleFile()] : [])],
    resolve: {
      alias: { "#market-worker": artifact ? `${worker}?worker&inline` : `${worker}?worker` },
    },
    worker: { format: "es" },
    build: {
      target: "es2022",
      outDir: artifact ? "dist-artifact" : "dist",
      assetsInlineLimit: artifact ? 100_000_000 : 4096,
      cssCodeSplit: !artifact,
      modulePreload: false,
    },
    test: { include: ["tests/unit/**/*.test.ts"] },
  };
});
