// Measures frame times in the production build and prints them next to the machine.
// Usage: npm run build && npm run bench
import { chromium } from "@playwright/test";
import { spawn } from "node:child_process";
import { get } from "node:http";
import { writeFileSync } from "node:fs";
import { cpus, release, totalmem } from "node:os";

const PORT = 4180;
const URL = `http://localhost:${PORT}/`;
const server = spawn("npx", ["vite", "preview", "--port", String(PORT), "--strictPort", "--bypass-lock"], { stdio: "ignore", detached: true });
const stop = () => {
  try {
    process.kill(-server.pid);
  } catch {
    // already gone
  }
};
process.on("exit", stop);
const answers = () => new Promise((done) => {
  get(URL, (r) => done(r.resume().statusCode === 200)).on("error", () => done(false));
});
for (let i = 0; ; i++) {
  if (await answers()) break;
  if (i > 60) throw new Error("The preview server did not start. Run npm run build first.");
  await new Promise((r) => setTimeout(r, 250));
}

const scenarios = {
  "Zoom, year to tick and back": async (page) => {
    await page.evaluate(() => window.tradeReplay.showYear());
    await page.waitForTimeout(1300);
    await page.mouse.move(page.viewportSize().width * 0.45, page.viewportSize().height * 0.45);
    await reset(page);
    for (const direction of [-1, 1, -1, 1]) {
      for (let i = 0; i < 40; i++) {
        await page.mouse.wheel(0, 100 * direction);
        await page.waitForTimeout(30);
      }
      await page.waitForTimeout(200);
    }
  },
  "Pan across a month": async (page) => {
    await page.evaluate(() => window.tradeReplay.showYear());
    await page.waitForTimeout(1300);
    await page.evaluate(() => window.tradeReplay.setDepth(0.15));
    await reset(page);
    await page.evaluate(() => new Promise((done) => {
      let left = 240;
      const move = () => {
        window.tradeReplay.pan(left > 120 ? 9 : -9);
        if (--left > 0) requestAnimationFrame(move);
        else done();
      };
      move();
    }));
  },
  "Replay at 20x": async (page) => {
    await replay(page, 20);
  },
  "Replay at 60x": async (page) => {
    await replay(page, 60);
  },
  "Rewind, eight in a row": async (page) => {
    await page.evaluate(() => window.tradeReplay.showYear());
    await page.waitForTimeout(1300);
    await reset(page);
    for (let i = 0; i < 8; i++) {
      await page.evaluate((k) => window.tradeReplay.select(k), 280 - i * 33);
      await page.waitForTimeout(1150);
    }
  },
  "Race the whole year": async (page) => {
    await page.evaluate(() => window.tradeReplay.showYear());
    await page.waitForTimeout(1300);
    await page.evaluate(() => window.tradeReplay.play());
    await page.waitForTimeout(1200);
    await reset(page);
    await page.waitForTimeout(8000);
  },
};

async function replay(page, speed) {
  await page.evaluate((s) => {
    window.tradeReplay.setSpeed(s);
    window.tradeReplay.select(200);
  }, speed);
  await page.waitForTimeout(1300);
  await reset(page);
  await page.waitForTimeout(8000);
}

const reset = (page) => page.evaluate(() => {
  window.tradeReplay.intervals.length = 0;
  window.tradeReplay.drawTimes.length = 0;
});
const read = (page) => page.evaluate(() => ({ frames: [...window.tradeReplay.intervals], draws: [...window.tradeReplay.drawTimes] }));
const at = (values, q) => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))] ?? NaN;
};

const setups = [
  { name: "Desktop 1440 x 900, 60 Hz", viewport: { width: 1440, height: 900 }, args: [] },
  { name: "Phone-sized 390 x 844 at 2x pixels, 60 Hz", viewport: { width: 390, height: 844 }, scale: 2, args: [] },
  { name: "Desktop 1440 x 900, no frame cap", viewport: { width: 1440, height: 900 }, args: ["--disable-frame-rate-limit", "--disable-gpu-vsync"] },
];

const lines = [];
const say = (text = "") => {
  console.log(text);
  lines.push(text);
};

let machine = "";
const pad = (s, n) => String(s).padEnd(n);
for (const setup of setups) {
  const browser = await chromium.launch({ args: setup.args });
  const page = await browser.newPage({ viewport: setup.viewport, deviceScaleFactor: setup.scale ?? 1 });
  await page.goto(URL);
  await page.waitForFunction(() => window.tradeReplay?.getSnapshot().data === "year");
  if (!machine) {
    const gpu = await page.evaluate(() => {
      const gl = document.createElement("canvas").getContext("webgl");
      const info = gl?.getExtension("WEBGL_debug_renderer_info");
      return info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : "no WebGL";
    });
    machine = `${cpus()[0].model.trim()}, ${cpus().length} cores, ${Math.round(totalmem() / 2 ** 30)} GB, Linux ${release()}, graphics: ${gpu}, Chromium ${browser.version()} headless`;
    say(`Machine: ${machine}`);
    say(`Date: ${new Date().toISOString().slice(0, 10)}. Ticks: 1,000,000. All times in ms.`);
  }
  say();
  say(setup.name);
  say(`| ${pad("Scenario", 28)} | frame p50 | frame p95 | draw p50 | draw p95 | frames |`);
  say(`| ${"-".repeat(28)} | --------- | --------- | -------- | -------- | ------ |`);
  for (const [name, run] of Object.entries(scenarios)) {
    await run(page);
    const { frames, draws } = await read(page);
    const cell = (values, q, width) => at(values, q).toFixed(2).padStart(width);
    say(`| ${pad(name, 28)} | ${cell(frames, 0.5, 9)} | ${cell(frames, 0.95, 9)} | ${cell(draws, 0.5, 8)} | ${cell(draws, 0.95, 8)} | ${String(frames.length).padStart(6)} |`);
  }
  await browser.close();
}
writeFileSync("docs/benchmark.md", `# Benchmark output\n\nWritten by \`npm run bench\`. A cloud machine, not a phone or a laptop.\n\n${lines.join("\n")}\n`);
stop();
process.exit(0);
