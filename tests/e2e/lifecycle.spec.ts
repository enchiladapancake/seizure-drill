import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { fileURLToPath } from "node:url";
import { detection } from "../fixtures/landmarks";
import { openEvaluation, readReport } from "./evaluation-fixture";
import type {
  WorkerReply,
  WorkerRequest,
} from "../../src/vision/worker-protocol";

const clip = fileURLToPath(
  new URL("../fixtures/color-bars.webm", import.meta.url),
);

async function installSyntheticWorker(page: Page, gpuFails = false) {
  await page.addInitScript(
    ({ poses, gpuFails }) => {
      class SyntheticWorker {
        onmessage: ((event: { data: WorkerReply }) => void) | null = null;
        terminated = false;
        frames = 0;

        postMessage(request: WorkerRequest) {
          if (this.terminated) throw new Error("Worker was already terminated");
          if (request.type === "init") {
            const reply: WorkerReply =
              gpuFails && request.config.delegate === "GPU"
                ? { type: "error", message: "Synthetic GPU failure" }
                : { type: "ready" };
            setTimeout(() => {
              if (!this.terminated) this.onmessage?.({ data: reply });
            }, 30);
          } else {
            const detections = this.frames++ % 2 ? [...poses].reverse() : poses;
            setTimeout(() => {
              if (!this.terminated)
                this.onmessage?.({
                  data: {
                    type: "result",
                    result: { detections, inferenceMs: 5 },
                  },
                });
            }, 12);
          }
        }

        terminate() {
          this.terminated = true;
        }
      }
      Object.defineProperty(window, "Worker", { value: SyntheticWorker });
    },
    { poses: [detection(0.29), detection(0.65)], gpuFails },
  );
}

test("plays local video, tracks two synthetic participants, seeks and stops", async ({
  page,
}) => {
  await installSyntheticWorker(page);
  await page.addInitScript(() => {
    const revoke = URL.revokeObjectURL.bind(URL);
    URL.revokeObjectURL = (url) => {
      document.body.dataset.revoked = url;
      revoke(url);
    };
  });
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Vision Lab" })).toBeVisible();
  await page.getByLabel("Local video file").setInputFiles(clip);
  await expect(page.getByTestId("pose-count")).toHaveText("2");
  const role = page.getByLabel("Role for track 1");
  await role.selectOption("responder");
  await expect(page.getByTestId("frame-count")).toHaveText(
    /\b(?:[3-9]|[1-9]\d+) processed/,
  );
  await expect(role).toHaveValue("responder");
  await page.getByRole("switch", { name: "Skeleton", exact: true }).uncheck();
  await expect(
    page.getByRole("switch", { name: "Skeleton", exact: true }),
  ).not.toBeChecked();
  await page.getByRole("button", { name: "Pause video" }).click();
  await expect(page.locator("video")).toHaveJSProperty("paused", true);
  await page.getByRole("slider", { name: "Video position" }).fill("1.25");
  await expect(page.getByLabel("Role for track 3")).toHaveValue("");
  await expect(page.getByTestId("pose-count")).toHaveText("2");
  await expect(page.locator("video")).toHaveJSProperty("paused", true);
  await page.getByRole("button", { name: "Stop input" }).click();
  await expect(
    page.getByRole("status").filter({ hasText: "No input" }),
  ).toBeVisible();
  await expect(page.locator("video")).toHaveJSProperty("srcObject", null);
  await expect(page.locator("video")).not.toHaveAttribute("src");
  await expect(page.locator("body")).toHaveAttribute("data-revoked", /^blob:/);
  await expect(page.getByText("No active tracks")).toBeVisible();
});

test("starts a camera stream, switches to CPU when GPU fails and releases camera on replacement", async ({
  page,
}) => {
  await installSyntheticWorker(page, true);
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = async () => {
      const canvas = document.createElement("canvas");
      canvas.width = 64;
      canvas.height = 48;
      const context = canvas.getContext("2d")!;
      const stream = canvas.captureStream(12);
      const track = stream.getVideoTracks()[0]!;
      const originalStop = track.stop.bind(track);
      const interval = setInterval(() => {
        context.fillRect(0, 0, 64, 48);
      }, 50);
      track.stop = () => {
        clearInterval(interval);
        originalStop();
        document.body.dataset.camera = track.readyState;
      };
      return stream;
    };
  });
  await page.goto("/");
  await page.getByRole("button", { name: "Enable webcam" }).click();
  await expect(page.getByText("CPU · Worker", { exact: true })).toBeVisible();
  await expect(
    page.getByText("Worker GPU unavailable. Using worker CPU."),
  ).toBeVisible();
  await expect(page.getByTestId("pose-count")).toHaveText("2");
  await page.getByLabel("Local video file").setInputFiles(clip);
  await expect(page.locator("body")).toHaveAttribute("data-camera", "ended");
  await expect(page.locator("video")).toHaveJSProperty("srcObject", null);
  await expect(page.getByTestId("pose-count")).toHaveText("2");
});

test("reports denied permission and an undecodable clip, then recovers", async ({
  page,
}) => {
  await installSyntheticWorker(page);
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = async () => {
      throw new DOMException("Test permission denied", "NotAllowedError");
    };
  });
  await page.goto("/");
  await page.getByRole("button", { name: "Enable webcam" }).click();
  await expect(page.getByRole("alert")).toContainText(
    "Camera permission denied",
  );
  await page.getByLabel("Local video file").setInputFiles({
    name: "broken.webm",
    mimeType: "video/webm",
    buffer: Buffer.from("not a video"),
  });
  await expect(page.getByRole("alert")).toContainText("could not decode");
  await page.getByLabel("Local video file").setInputFiles(clip);
  await expect(page.getByTestId("pose-count")).toHaveText("2");
  await expect(page.getByRole("alert")).toHaveCount(0);
});

test("releases a camera stream that resolves after Stop", async ({ page }) => {
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = () =>
      new Promise((resolve) => {
        document.addEventListener(
          "release-test-camera",
          () => {
            const canvas = document.createElement("canvas");
            const stream = canvas.captureStream();
            const track = stream.getVideoTracks()[0]!;
            const originalStop = track.stop.bind(track);
            track.stop = () => {
              originalStop();
              document.body.dataset.camera = track.readyState;
            };
            resolve(stream);
          },
          { once: true },
        );
      });
  });
  await page.goto("/");
  await page.getByRole("button", { name: "Enable webcam" }).click();
  await expect(page.getByText("Waiting for input")).toBeVisible();
  await page.getByRole("button", { name: "Stop input" }).click();
  await page.evaluate(() =>
    document.dispatchEvent(new Event("release-test-camera")),
  );
  await expect(page.locator("body")).toHaveAttribute("data-camera", "ended");
  await expect(page.locator("video")).toHaveJSProperty("srcObject", null);
});

test("keeps a usable layout at a narrow viewport", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await page.goto("/");
  await expect(page.getByRole("button", { name: "Open video" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    375,
  );
  const viewportWidth = await page
    .locator(".viewport")
    .evaluate((view) => view.clientWidth);
  expect(viewportWidth).toBe(
    await page.locator(".monitor").evaluate((monitor) => monitor.clientWidth),
  );
  await page.getByRole("radio", { name: "full", exact: true }).check();
  await expect(
    page.getByText("Mid-size model", { exact: false }),
  ).toBeVisible();
});

test("records private labels and exports aggregate metrics from uninterrupted full passes", async ({
  page,
}) => {
  await installSyntheticWorker(page);
  await openEvaluation(page);
  await expect(page.getByText("Backend idle", { exact: true })).toBeVisible();
  await page.getByRole("slider", { name: "Video position" }).fill("1.25");
  await expect(page.locator("video")).toHaveJSProperty("seeking", false);
  await page.getByRole("button", { name: "New checkpoint" }).click();
  await page.getByLabel("X (%)", { exact: true }).fill("29");
  await page.getByLabel("Y (%)", { exact: true }).fill("43");
  await page.getByRole("button", { name: "Set participant" }).click();
  await page.getByLabel("X (%)", { exact: true }).fill("65");
  await page.getByLabel("Y (%)", { exact: true }).fill("43");
  await page.getByRole("button", { name: "Set participant" }).click();
  await page
    .getByRole("button", { name: "Save checkpoint", exact: true })
    .click();
  await expect(
    page.getByRole("list", { name: "Saved checkpoints" }),
  ).toContainText("A · Standing / B · Standing");
  await page.getByRole("button", { name: "Run benchmark" }).click();
  await expect(
    page.getByRole("slider", { name: "Video position" }),
  ).toBeDisabled();
  await expect(
    page.getByRole("heading", { name: "Completed passes" }),
  ).toBeVisible({ timeout: 12_000 });
  const [report] = await readReport(page);
  expect(report?.scores).toMatchObject({
    checkpoints: 1,
    alignedCheckpoints: 1,
    visibleSubjects: 2,
    detectionMisses: 0,
    postureCoverage: 1,
    falseConfirmations: 0,
  });
  expect(report?.performance.lastSourceMs).toBeGreaterThan(3500);
  expect(JSON.stringify(report)).not.toContain("color-bars");

  await page.getByRole("radio", { name: "full", exact: true }).check();
  await page.getByRole("button", { name: "Run benchmark" }).click();
  await expect(page.getByRole("button", { name: "Cancel pass" })).toBeVisible();
  await page.getByRole("button", { name: "Cancel pass" }).click();
  expect(await readReport(page)).toHaveLength(1);
  await expect(
    page.getByRole("list", { name: "Saved checkpoints" }),
  ).toContainText("A · Standing");
});
