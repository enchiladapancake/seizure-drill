import { expect, test } from "@playwright/test";
import type { ComputePreference } from "../../src/vision/provider";

test.use({ trace: "off", screenshot: "off", video: "off" });

const modelClip = process.env.SEIZURE_DRILL_CLIP;
const compute = (process.env.SEIZURE_DRILL_COMPUTE ??
  "cpu") as ComputePreference;

for (const model of ["lite", "full", "heavy"] as const) {
  test(
    "@inference " + model + " processes a staged two-person local clip",
    async ({ page }) => {
      test.skip(
        !modelClip,
        "Set SEIZURE_DRILL_CLIP to run the optional two-person integration probe.",
      );
      test.setTimeout(65_000);
      if (!modelClip)
        throw new Error(
          "Set SEIZURE_DRILL_CLIP to an absolute path to a local staged two-person clip.",
        );
      const externalRequests: string[] = [];
      page.on("request", (request) => {
        const url = new URL(request.url());
        if (url.protocol !== "blob:" && url.origin !== "http://127.0.0.1:4173")
          externalRequests.push(url.origin);
      });

      await page.goto("/#/lab");
      await page.getByLabel("Compute backend").selectOption(compute);
      await page.getByRole("radio", { name: model, exact: true }).check();
      const started = performance.now();
      await page.getByLabel("Local video file").setInputFiles(modelClip);
      await expect(page.getByTestId("pose-count")).toHaveText(/^[2-4]$/, {
        timeout: 50_000,
      });
      const firstTwoMs = Math.round(performance.now() - started);
      await expect(page.getByTestId("frame-count")).toHaveText(
        /\b(?:[3-9]|[1-9]\d+) processed/,
        { timeout: 8000 },
      );
      await expect(page.getByTestId("inference-latency")).toHaveText(/\d+\.\d/);
      const stats = await page
        .getByRole("region", { name: "Run diagnostics" })
        .innerText();
      console.log(
        model +
          " · first multi-pose frame after " +
          firstTwoMs +
          " ms\n" +
          stats,
      );
      expect(externalRequests).toEqual([]);
      await page.getByRole("button", { name: "Stop input" }).click();
      await expect(page.getByText("No active tracks")).toBeVisible();
    },
  );
}
