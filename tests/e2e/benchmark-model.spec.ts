import { expect, test } from "@playwright/test";
import { stat } from "node:fs/promises";
import { emptyClip, openEvaluation, readReport } from "./evaluation-fixture";

for (const [model, profile] of [
  ["lite", "balanced"],
  ["full", "balanced"],
  ["heavy", "balanced"],
  ["lite", "sensitive"],
] as const) {
  test(
    "@inference " +
      model +
      "/" +
      profile +
      " completes a real MediaPipe pass on an empty synthetic video",
    async ({ page }) => {
      test.setTimeout(55_000);
      const external: string[] = [];
      page.on("request", (request) => {
        const url = new URL(request.url());
        if (url.protocol !== "blob:" && url.origin !== "http://127.0.0.1:4173")
          external.push(url.origin);
      });
      await openEvaluation(page);
      await page.getByLabel("Compute backend").selectOption("cpu");
      await page.getByRole("radio", { name: model, exact: true }).check();
      await page.getByLabel("Detection profile").selectOption(profile);
      const recording = await page.locator("video").evaluate((video) => {
        if (!(video instanceof HTMLVideoElement))
          throw new Error("Missing input preview");
        return {
          durationMs: Math.round(video.duration * 1000),
          width: video.videoWidth,
          height: video.videoHeight,
        };
      });
      const annotations = {
        version: 1,
        recording: { ...recording, bytes: (await stat(emptyClip)).size },
        checkpoints: [500, 1500, 2500, 3500].map((timeMs) => ({
          timeMs,
          people: [],
        })),
      };
      await page.getByLabel("Annotation JSON").setInputFiles({
        name: "empty-synthetic-clip.json",
        mimeType: "application/json",
        buffer: Buffer.from(JSON.stringify(annotations)),
      });
      await page.getByRole("button", { name: "Run benchmark" }).click();
      await expect(
        page.getByRole("heading", { name: "Completed passes" }),
      ).toBeVisible({ timeout: 45_000 });
      const [report] = await readReport(page);
      expect(report?.settings.model).toBe(model);
      expect(report?.settings.detectionProfile).toBe(profile);
      expect(report?.performance.frames).toBeGreaterThan(8);
      expect(report?.performance.firstSourceMs).toBeLessThan(250);
      expect(report?.performance.lastSourceMs).toBeGreaterThan(
        recording.durationMs - 500,
      );
      expect(report?.scores.alignedCheckpoints).toBeGreaterThanOrEqual(3);
      expect(report?.scores.extraDetections).toBe(0);
      expect(report?.scores.falseConfirmations).toBe(0);
      expect(external).toEqual([]);
      console.log(
        model + "/" + profile + " empty-video integration",
        report?.performance,
        {
          aligned: report?.scores.alignedCheckpoints,
          extraDetections: report?.scores.extraDetections,
        },
      );
    },
  );
}
