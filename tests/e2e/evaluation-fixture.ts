import { expect } from "@playwright/test";
import type { Page } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import type { BenchmarkReport } from "../../src/evaluation/metrics";

export const emptyClip = fileURLToPath(
  new URL("../fixtures/color-bars.webm", import.meta.url),
);

export async function openEvaluation(page: Page) {
  await page.goto("/#/lab");
  await page.getByRole("button", { name: "Evaluation mode" }).click();
  await page.getByLabel("Local video file").setInputFiles(emptyClip);
  await expect(
    page.getByRole("button", { name: "New checkpoint" }),
  ).toBeEnabled();
}

export async function readReport(page: Page) {
  const next = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export JSON" }).click();
  const download = await next;
  const path = await download.path();
  return JSON.parse(await readFile(path, "utf8")) as BenchmarkReport[];
}
