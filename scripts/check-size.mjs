// Fails the build if the JavaScript a visitor downloads first goes over budget.
import { readdirSync, readFileSync } from "node:fs";
import { gzipSync } from "node:zlib";

const LIMIT = 200 * 1024;
let total = 0;
for (const name of readdirSync("dist/assets").filter((n) => n.endsWith(".js"))) {
  const size = gzipSync(readFileSync(`dist/assets/${name}`)).length;
  total += size;
  console.log(`${name}: ${(size / 1024).toFixed(1)} KB gzipped`);
}
console.log(`JavaScript total: ${(total / 1024).toFixed(1)} KB gzipped (limit 200 KB)`);
if (total > LIMIT) process.exit(1);
