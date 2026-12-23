// The preview must be one file that asks the network for nothing.
import { readdirSync, readFileSync } from "node:fs";

const files = readdirSync("dist-artifact", { recursive: true });
const html = readFileSync("dist-artifact/index.html", "utf8");
const problems = [];
if (files.length !== 1) problems.push(`expected only index.html, found ${files.join(", ")}`);
if (/<script[^>]+src=/.test(html)) problems.push("a script is not inlined");
if (/<link[^>]+stylesheet/.test(html)) problems.push("a stylesheet is not inlined");
if (/url\((?!["']?data:)/.test(html)) problems.push("a stylesheet refers to an outside file");
console.log(`dist-artifact/index.html: ${(html.length / 1024).toFixed(0)} KB, limit 16 MB`);
if (html.length > 16 * 1024 * 1024) problems.push("too large");
if (problems.length) {
  console.error(problems.join("\n"));
  process.exit(1);
}
