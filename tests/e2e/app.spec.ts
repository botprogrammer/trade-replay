import type { Page } from "@playwright/test";
import { fileURLToPath } from "node:url";
import { data, expect, ghostRun, landed, moment, open, openYear, pause, pictures, ready, snapshot, test } from "./fixtures";
import { dollars } from "../../src/core/format";
import { analyse } from "../../src/core/habits";

const count = (text: string | null) => Number((text ?? "").replace(/[^\d]/g, ""));
const isPhone = () => test.info().project.name === "phone";

async function showList(page: Page) {
  if (isPhone()) await page.getByTestId("open-list").click();
}

test.describe("opening", () => {
  test("a trade is already playing, with the result in view and no scrolling", async ({ page }) => {
    await open(page);
    const first = await snapshot(page);
    expect(first).toMatchObject({ mode: "trade", stage: "open", playing: true });
    const profit = page.getByTestId("profit");
    const before = { profit: await profit.textContent(), clock: await page.getByTestId("clock").textContent(), now: await moment(page) };
    await page.waitForTimeout(600);
    expect(await moment(page)).toBeGreaterThan(before.now);
    expect(await page.getByTestId("clock").textContent()).not.toBe(before.clock);
    expect(await profit.textContent()).not.toBe(before.profit);

    const difference = ghostRun({ skipRushed: true, usualSize: false, stopAfterLosses: false }).difference;
    await expect(page.getByTestId("headline")).toHaveText(`You’d have ${dollars(difference)} more`);
    await expect(page.getByTestId("headline-live")).toHaveText(`You’d have ${dollars(difference)} more`);
    for (const id of ["headline-live", "gap", "profit", "chart", "race", "simulated", "switch-skipRushed", "switch-stopAfterLosses", "play"]) {
      await expect(page.getByTestId(id)).toBeInViewport({ ratio: 1 });
    }
    const overflow = await page.evaluate(() => [document.documentElement.scrollHeight - innerHeight, document.documentElement.scrollWidth - innerWidth]);
    expect(overflow).toEqual([0, 0]);
  });

  test("shows the result, then moves on to the next interesting trade by itself", async ({ page }) => {
    await open(page);
    const first = await snapshot(page);
    await page.getByTestId("speed-60").click();
    await expect(page.getByTestId("trade-panel")).toHaveAttribute("data-stage", "closed", { timeout: 15_000 });
    const result = data().trades[first.index!].netProfit;
    await expect(page.getByTestId("profit")).toHaveText(`${result > 0 ? "+" : "−"}$${Math.abs(result).toFixed(2)}`);
    await page.waitForFunction((index) => window.tradeReplay!.getSnapshot().index !== index, first.index);
    expect((await snapshot(page)).playing).toBe(true);
  });
});

test.describe("zoom", () => {
  test("goes from the full year to single price changes without a blank frame", async ({ page }) => {
    await openYear(page);
    expect(count(await page.getByTestId("visible").textContent())).toBe(1_000_000);
    expect(count(await page.getByTestId("total").textContent())).toBe(1_000_000);
    // Watch every frame on the way in: the span only shrinks and the line is always there.
    await page.evaluate(() => {
      const engine = window.tradeReplay!;
      const log: { span: number; covered: number }[] = [];
      Object.assign(window, { log });
      const canvas = document.querySelector<HTMLCanvasElement>("[data-testid=chart]")!;
      const copy = new OffscreenCanvas(canvas.width, canvas.height).getContext("2d", { willReadFrequently: true })!;
      const scale = canvas.width / engine.painter.width;
      const left = Math.round(canvas.width * 0.25);
      const width = Math.round(canvas.width * 0.45);
      const top = Math.round((engine.painter.top - 20) * scale);
      const height = Math.round(engine.painter.floor * scale) - top;
      const covered = () => {
        // The share of pixel columns that have the price line in them: one pixel at
        // full brightness, or, when the line lies astride two pixel rows, two pixels
        // that together are brighter than one fully lit pixel, which is 236, 230, 216.
        // Grid lines and the ask line are too dim; coloured marks fail on red or blue.
        const { data } = copy.getImageData(left, top, width, height);
        const columns = new Uint8Array(width);
        const row = width * 4;
        const one = (i: number) => data[i] > 170 && data[i + 1] > 170 && data[i + 2] > 165;
        const pair = (i: number, j: number) =>
          data[i] + data[j] > 236 && data[i + 1] + data[j + 1] > 230 && data[i + 2] + data[j + 2] > 216;
        for (let i = 0; i < data.length; i += 4) {
          if (one(i) || (i + row < data.length && pair(i, i + row))) columns[(i / 4) % width] = 1;
        }
        return columns.reduce((sum, c) => sum + c, 0) / width;
      };
      engine.onFrame((live) => {
        copy.drawImage(canvas, 0, 0);
        log.push({ span: live.span, covered: covered() });
      });
      // Controls: the same picture with one column at half brightness, or missing, must not pass.
      copy.drawImage(canvas, 0, 0);
      const whole = covered();
      copy.fillStyle = "rgb(0 0 0 / 0.5)";
      copy.fillRect(left + 40, 0, 1, canvas.height);
      const dim = covered();
      copy.clearRect(left + 40, 0, 1, canvas.height);
      Object.assign(window, { control: { whole, dim, gap: covered() } });
    });
    const box = (await page.getByTestId("chart").boundingBox())!;
    if (isPhone()) {
      const touch = await page.context().newCDPSession(page);
      const x = box.x + box.width * 0.5;
      const y = box.y + box.height * 0.6;
      for (let pinch = 0; pinch < 16; pinch++) {
        const at = (gap: number) => [{ x: x - gap, y, id: 1 }, { x: x + gap, y, id: 2 }];
        await touch.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: at(20) });
        for (let gap = 30; gap <= 120; gap += 15) await touch.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: at(gap) });
        await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
      }
    } else {
      await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.6);
      for (let i = 0; i < 45; i++) {
        await page.mouse.wheel(0, -100);
        await page.waitForTimeout(16);
      }
    }
    await page.waitForTimeout(500);
    const visible = count(await page.getByTestId("visible").textContent());
    expect(visible).toBeGreaterThanOrEqual(1);
    expect(visible).toBeLessThanOrEqual(6);
    const log = await page.evaluate(() => (window as unknown as { log: { span: number; covered: number }[] }).log);
    expect(log.length).toBeGreaterThan(20);
    expect(Math.min(...log.map((f) => f.covered))).toBe(1);
    const control = await page.evaluate(() => (window as unknown as { control: { whole: number; dim: number; gap: number } }).control);
    expect(control.whole).toBe(1);
    expect(control.dim).toBeLessThan(1);
    expect(control.gap).toBeLessThan(1);
    if (!isPhone()) for (let i = 1; i < log.length; i++) expect(log[i].span).toBeLessThanOrEqual(log[i - 1].span * 1.001);
  });

  test("one drag down the rail covers the whole range", async ({ page }) => {
    await openYear(page);
    const rail = (await page.getByTestId("depth").boundingBox())!;
    const x = rail.x + rail.width - 16;
    await page.mouse.move(x, rail.y + 1);
    await page.mouse.down();
    await page.mouse.move(x, rail.y + rail.height, { steps: 30 });
    await page.mouse.up();
    await expect.poll(async () => count(await page.getByTestId("visible").textContent())).toBeLessThanOrEqual(12);
    expect(count(await page.getByTestId("visible").textContent())).toBeGreaterThanOrEqual(1);
  });

  test("dragging pans and leaves the replay, with a way back", async ({ page }) => {
    await open(page);
    await pause(page);
    const box = (await page.getByTestId("chart").boundingBox())!;
    const before = await page.evaluate(() => window.tradeReplay!.cam.t0);
    await page.mouse.move(box.x + 120, box.y + box.height * 0.6);
    await page.mouse.down();
    await page.mouse.move(box.x + 220, box.y + box.height * 0.6, { steps: 8 });
    await page.mouse.up();
    expect(await page.evaluate(() => window.tradeReplay!.cam.t0)).toBeLessThan(before);
    await page.getByTestId("follow").click();
    await landed(page);
    expect((await snapshot(page)).following).toBe(true);
  });
});

test.describe("rewind", () => {
  test("travels back to just before entry in about a second, then plays", async ({ page }) => {
    await openYear(page);
    await showList(page);
    await page.evaluate(() => {
      const engine = window.tradeReplay!;
      const log: { at: number; now: number }[] = [];
      Object.assign(window, { log });
      engine.onFrame(() => {
        if (engine.getSnapshot().flying !== 0) log.push({ at: performance.now(), now: engine.moment });
      });
    });
    const row = page.getByTestId("trade").nth(5);
    const index = Number(await row.getAttribute("data-index"));
    await row.click();
    expect((await snapshot(page)).flying).toBe(-1);
    await landed(page);
    const log = await page.evaluate(() => (window as unknown as { log: { at: number; now: number }[] }).log);
    const took = log.at(-1)!.at - log[0].at;
    expect(took).toBeGreaterThan(700);
    expect(took).toBeLessThan(1500);
    for (let i = 1; i < log.length; i++) expect(log[i].now).toBeLessThanOrEqual(log[i - 1].now);

    expect(await snapshot(page)).toMatchObject({ index, stage: "before", playing: true });
    await expect(page.getByTestId("trade-panel")).toContainText("Just before entry");
    await expect(page.getByTestId("trade-panel")).toHaveAttribute("data-stage", "open", { timeout: 8000 });
    await expect(page.getByTestId("profit")).toBeVisible();
  });

  test("works from a mark on the chart too", async ({ page }) => {
    await openYear(page);
    const spot = await page.evaluate(() => {
      const engine = window.tradeReplay!;
      const { width, floor } = engine.painter;
      for (let x = width * 0.3; x < width; x++) if (engine.tradeAt(x, floor + 8) !== null) return { x, y: floor + 8, index: engine.tradeAt(x, floor + 8) };
      return null;
    });
    await page.getByTestId("chart").click({ position: { x: spot!.x, y: spot!.y } });
    expect((await snapshot(page)).index).toBe(spot!.index);
  });
});

test.describe("switches", () => {
  const cases = [
    { name: "none", flip: ["skipRushed"], on: { skipRushed: false, usualSize: false, stopAfterLosses: false } },
    { name: "Skip rushed trades", flip: [], on: { skipRushed: true, usualSize: false, stopAfterLosses: false } },
    { name: "Keep my usual size", flip: ["skipRushed", "usualSize"], on: { skipRushed: false, usualSize: true, stopAfterLosses: false } },
    { name: "Stop after 3 losses", flip: ["skipRushed", "stopAfterLosses"], on: { skipRushed: false, usualSize: false, stopAfterLosses: true } },
    { name: "all three", flip: ["usualSize", "stopAfterLosses"], on: { skipRushed: true, usualSize: true, stopAfterLosses: true } },
  ];
  for (const { name, flip, on } of cases) {
    test(`${name}: headline, counts and ghost line all follow`, async ({ page }) => {
      await openYear(page);
      await expect(page.getByTestId("switch-skipRushed")).toHaveAttribute("aria-checked", "true");
      const before = (await pictures(page))[1];
      for (const id of flip) await page.getByTestId(`switch-${id}`).click();
      const run = ghostRun(on);
      const expected = Math.round(run.difference) === 0 ? "You’d have the same balance" : `You’d have ${dollars(run.difference)} ${run.difference > 0 ? "more" : "less"}`;
      await expect(page.getByTestId("headline")).toHaveText(expected);
      if (run.difference !== 0) {
        await expect(page.getByTestId("headline-live")).toHaveText(expected);
        await expect(page.getByTestId("changed")).toContainText(`${run.changed} `);
        await expect(page.getByTestId("changed")).toContainText(`${run.changedWinners} of them winners`);
      }
      await expect(page.getByTestId("balance-ghost")).toHaveText(dollars(run.ghost.at(-1)!));
      await expect(page.getByTestId("balance-you")).toHaveText(dollars(run.actual.at(-1)!));
      const after = (await pictures(page))[1];
      if (flip.length > 0) expect(after).not.toBe(before);
    });
  }

  test("the number counts to its new value instead of jumping", async ({ page }) => {
    await openYear(page);
    await expect(page.getByTestId("headline-live")).toHaveText(await page.getByTestId("headline").innerText());
    await page.evaluate(() => {
      const seen = new Set<string>();
      Object.assign(window, { seen });
      window.tradeReplay!.onFrame((live) => seen.add(live.headline.toFixed(0)));
    });
    await page.getByTestId("switch-usualSize").click();
    await page.getByTestId("switch-skipRushed").click();
    await page.waitForTimeout(1200);
    expect(await page.evaluate(() => (window as unknown as { seen: Set<string> }).seen.size)).toBeGreaterThan(10);
  });
});

test.describe("keyboard", () => {
  test("Space, arrows and Escape", async ({ page }) => {
    await open(page);
    await page.keyboard.press("Space");
    expect((await snapshot(page)).playing).toBe(false);
    const at = await moment(page);
    await page.keyboard.press("ArrowRight");
    expect(await moment(page)).toBeCloseTo(at + 5000, 3);
    await page.keyboard.press("ArrowLeft");
    await page.keyboard.press("ArrowLeft");
    expect(await moment(page)).toBeCloseTo(at - 5000, 3);
    await page.keyboard.press("Space");
    expect((await snapshot(page)).playing).toBe(true);
    // Clicking a control must not steal Space from play and pause.
    await page.getByTestId("speed-5").click();
    await page.keyboard.press("Space");
    expect(await snapshot(page)).toMatchObject({ playing: false, speed: 5 });
    await page.keyboard.press("Escape");
    await landed(page);
    expect((await snapshot(page)).mode).toBe("year");
    await expect(page.getByTestId("span")).toHaveText("1 year");
  });

  test("every control can be reached and used with Tab, Space and Enter", async ({ page }) => {
    // Get to the year by keyboard: a click would move where Tab starts from.
    await open(page);
    await page.keyboard.press("Escape");
    await landed(page);
    const reached = new Set<string>();
    for (let i = 0; i < 16; i++) {
      await page.keyboard.press("Tab");
      reached.add(await page.evaluate(() => (document.activeElement as HTMLElement).dataset.testid ?? ""));
    }
    for (const id of ["depth", "play", "scrub", "next", "year", "switch-skipRushed", "switch-usualSize", "switch-stopAfterLosses"]) expect(reached).toContain(id);
    await page.getByTestId("switch-usualSize").focus();
    await page.keyboard.press("Space");
    await expect(page.getByTestId("switch-usualSize")).toHaveAttribute("aria-checked", "true");
    expect((await snapshot(page)).playing).toBe(false);
    await page.getByTestId("depth").focus();
    await page.keyboard.press("End");
    await expect.poll(async () => count(await page.getByTestId("visible").textContent())).toBeLessThanOrEqual(12);
  });
});

test.describe("nothing after the current moment is visible", () => {
  const words = (page: Page) =>
    page.evaluate(() => {
      const copy = document.body.cloneNode(true) as HTMLElement;
      copy.querySelector("[data-testid=fps]")!.remove(); // the one thing allowed to change
      return copy.innerHTML;
    });

  test("rewriting the whole future changes no pixel and no word, at any zoom", async ({ page }) => {
    await open(page);
    await pause(page);
    for (const depth of [null, 0, 0.3, 0.55, 0.8, 1]) {
      if (depth !== null) await page.evaluate((d) => window.tradeReplay!.setDepth(d), depth);
      const before = { pictures: await pictures(page), words: await words(page) };
      const changed = await page.evaluate(() => window.tradeReplay!.scrambleFuture());
      expect(changed).toBeGreaterThan(100_000);
      const after = { pictures: await pictures(page), words: await words(page) };
      expect(after.pictures[0] === before.pictures[0]).toBe(true);
      expect(after.pictures[1] === before.pictures[1]).toBe(true);
      expect(after.words).toBe(before.words);
    }
    // And the check can fail: a few seconds later, the nonsense does show.
    await page.getByTestId("follow").click();
    await landed(page);
    const calm = await pictures(page);
    await page.keyboard.press("ArrowRight");
    expect((await pictures(page))[0]).not.toBe(calm[0]);
  });

  test("the area right of the playhead is empty", async ({ page }) => {
    await open(page);
    await pause(page);
    await pictures(page);
    const brightest = await page.evaluate(() => {
      const engine = window.tradeReplay!;
      const canvas = document.querySelector<HTMLCanvasElement>("[data-testid=chart]")!;
      const scale = canvas.width / engine.painter.width;
      const x = Math.ceil((((engine.moment - engine.cam.t0) / engine.cam.span) * engine.painter.width + 12) * scale);
      const { data } = canvas.getContext("2d")!.getImageData(x, 0, canvas.width - x, engine.painter.floor * scale);
      let max = 0;
      for (let i = 0; i < data.length; i++) if (i % 4 !== 3) max = Math.max(max, data[i]);
      return max;
    });
    expect(brightest).toBeLessThan(40); // grid lines only
  });

  test("the list, the details and the scrubber keep quiet about what comes next", async ({ page }) => {
    await open(page);
    await pause(page);
    const { index } = await snapshot(page);
    const { trades } = data();
    const trade = trades[index!];
    const html = await page.locator("body").innerHTML();
    expect(html).not.toContain(trade.closePrice.toFixed(2));
    await expect(page.getByTestId("chart-summary")).toContainText("still open");
    await showList(page);
    const rows = page.getByTestId("trade");
    await expect(rows).toHaveCount(index! + 1);
    await expect(rows.first()).toHaveAttribute("data-index", String(index));
    await expect(rows.first()).toContainText("Still open");
    await expect(rows.first()).not.toContainText("$");
    if (isPhone()) await page.getByTestId("close-list").click();

    // The scrubber's scale is the same for a short trade and a long one.
    const scale = () => page.evaluate(() => {
      const engine = window.tradeReplay!;
      engine.scrub(0, false);
      const from = engine.moment;
      engine.step(1);
      engine.step(1);
      return (engine.moment - from) / Number(document.querySelector<HTMLInputElement>("#scrub")!.value);
    });
    const lengths = trades.map((t) => t.closeTime - t.openTime);
    const scales: number[] = [];
    for (const i of [lengths.indexOf(Math.min(...lengths)), lengths.indexOf(Math.max(...lengths))]) {
      await page.evaluate((k) => window.tradeReplay!.select(k), i);
      await landed(page);
      await scale();
      await page.waitForTimeout(100);
      scales.push(await page.evaluate(() => {
        const node = document.querySelector<HTMLInputElement>("#scrub")!;
        return Number(node.value);
      }));
    }
    expect(scales[0]).toBeGreaterThan(0);
    expect(scales[0]).toBe(scales[1]);
  });
});

test("a full run through the app logs no errors", async ({ page }) => {
  await open(page);
  for (const speed of [1, 5, 60, 20]) await page.getByTestId(`speed-${speed}`).click();
  await page.getByTestId("next").click();
  await landed(page);
  await page.getByTestId("scrub").fill("0.08");
  const scrubbed = await moment(page);
  await page.waitForTimeout(200);
  expect(await moment(page)).toBeGreaterThan(scrubbed); // still running after a scrub
  await page.getByTestId("play").click();
  await page.getByTestId("year").click();
  await landed(page);
  await page.getByTestId("play").click(); // race the year
  await page.waitForTimeout(2500);
  const early = count(await page.getByTestId("balance-you").textContent());
  expect(early).toBeGreaterThan(5000);
  for (const id of ["skipRushed", "usualSize", "stopAfterLosses", "skipRushed"]) await page.getByTestId(`switch-${id}`).click();
  await page.getByTestId("play").click();
  await showList(page);
  await page.locator("#rushed-only").click();
  const { scores } = analyse(data().trades);
  const index = Number(await page.getByTestId("trade").first().getAttribute("data-index"));
  expect(scores[index].rushed).toBe(true);
  await page.getByTestId("trade").first().click();
  await landed(page);
  await page.waitForTimeout(3000);
  await expect(page.getByTestId("signals")).toContainText("Rushed trade: ");
  await page.setViewportSize(isPhone() ? { width: 844, height: 390 } : { width: 700, height: 900 });
  await page.waitForTimeout(300);
  await page.keyboard.press("Escape");
  await landed(page);
});

test("reduced motion: starts paused, and moves are cuts", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await open(page);
  expect(await snapshot(page)).toMatchObject({ stage: "open", playing: false });
  await page.getByTestId("year").click();
  expect(await snapshot(page)).toMatchObject({ mode: "year", flying: 0 });
});

test("fits a 360 px wide phone", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 });
  await open(page);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(360);
  for (const id of ["headline-live", "gap", "readout", "speed-1", "speed-60", "year", "switch-stopAfterLosses"]) {
    const box = (await page.getByTestId(id).boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(360);
    expect(box.y + box.height).toBeLessThanOrEqual(640);
  }
  expect((await page.getByTestId("chart").boundingBox())!.height).toBeGreaterThan(200);
});

test("the single-file build runs on its own, Worker included", async ({ page }) => {
  await page.goto(`file://${fileURLToPath(new URL("../../dist-artifact/index.html", import.meta.url))}`);
  await ready(page);
  expect(page.workers().length).toBeLessThanOrEqual(1);
  await expect(page.getByTestId("headline")).toContainText("You’d have $");
  expect((await snapshot(page)).playing).toBe(true);
});

test("still works where the page may not start a Worker", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, "Worker", { value: function () { throw new Error("blocked"); } });
  });
  await open(page);
  expect((await snapshot(page)).opened).toBeGreaterThan(100);
  await expect(page.getByTestId("headline")).toContainText("You’d have $");
});
