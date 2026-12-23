import { test as base, expect, type Page } from "@playwright/test";
import { replayGhost, type Switches } from "../../src/core/ghost";
import { analyse } from "../../src/core/habits";
import type { Dataset } from "../../src/core/types";
import { createPlan, generateYear } from "../../src/data/generate";

/** Every test fails if the page logs an error, throws, or asks another server for anything. */
export const test = base.extend<{ clean: undefined }>({
  clean: [
    async ({ page }, use) => {
      const problems: string[] = [];
      page.on("console", (m) => {
        if (m.type() === "error" || m.type() === "warning") problems.push(`${m.type()}: ${m.text()}`);
      });
      page.on("pageerror", (e) => problems.push(`thrown: ${e.message}`));
      page.on("request", (r) => {
        if (!/^(http:\/\/localhost:4173|file:|data:|blob:)/.test(r.url())) problems.push(`request: ${r.url()}`);
      });
      await use(undefined);
      expect(problems).toEqual([]);
    },
    { auto: true },
  ],
});
export { expect };

let year: Dataset | undefined;
/** The same data the page generates, made here from the same seed. */
export const data = () => (year ??= generateYear(createPlan()));
export const ghostRun = (on: Switches) => replayGhost(data().trades, analyse(data().trades), on);

export async function open(page: Page): Promise<void> {
  await page.goto("/");
  await ready(page);
}

export async function ready(page: Page): Promise<void> {
  await page.waitForFunction(() => window.tradeReplay?.getSnapshot().data === "year");
}

export async function openYear(page: Page): Promise<void> {
  await open(page);
  await page.getByTestId("year").click();
  await landed(page);
  await expect(page.getByTestId("span")).toHaveText("1 year");
}

export const snapshot = (page: Page) => page.evaluate(() => window.tradeReplay!.getSnapshot());
export const moment = (page: Page) => page.evaluate(() => window.tradeReplay!.moment);
export const landed = (page: Page) => page.waitForFunction(() => window.tradeReplay!.getSnapshot().flying === 0);
export const pause = async (page: Page) => {
  if ((await snapshot(page)).playing) await page.getByTestId("play").click();
  expect((await snapshot(page)).playing).toBe(false);
};

/** Pictures of both canvases, once they have stopped changing. */
export const pictures = (page: Page) =>
  page.evaluate(async () => {
    const read = () => [...document.querySelectorAll("canvas")].map((c) => c.toDataURL());
    let last = read();
    for (let i = 0; i < 200; i++) {
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r))));
      const next = read();
      if (next.every((p, k) => p === last[k])) return next;
      last = next;
    }
    throw new Error("The canvases never settled");
  });
