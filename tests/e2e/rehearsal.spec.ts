import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { detection, horizontal } from "../fixtures/landmarks";
import { installSyntheticWorker } from "./synthetic-worker";

// Synthetic camera and synthetic poses. These tests cover the product flow and
// real MediaRecorder timing. They say nothing about recognition accuracy.
const TICK_MS = 50;
const BITS = 14;

const lying = (side: boolean) => ({
  landmarks: horizontal(side).map((point) => ({ ...point, y: point.y + 0.3 })),
});
const ON_BACK = [lying(false), detection(0.2)];
const ON_SIDE = [lying(true), detection(0.2)];

/** A camera whose picture is a binary clock, so any recorded frame can be dated. */
async function installClockCamera(page: Page) {
  await page.addInitScript(
    ({ TICK_MS, BITS }) => {
      navigator.mediaDevices.getUserMedia = async () => {
        const canvas = document.createElement("canvas");
        canvas.width = canvas.height = 560;
        const context = canvas.getContext("2d")!;
        const draw = () => {
          const tick = Math.floor(performance.now() / TICK_MS);
          for (let bit = 0; bit < BITS; bit++) {
            context.fillStyle = (tick >> bit) & 1 ? "#fff" : "#000";
            context.fillRect(bit * 40, 0, 40, 560);
          }
        };
        draw();
        const stream = canvas.captureStream(30);
        const track = stream.getVideoTracks()[0]!;
        const interval = setInterval(draw, 15);
        const stop = track.stop.bind(track);
        track.stop = () => {
          clearInterval(interval);
          stop();
          document.body.dataset.camera = track.readyState;
        };
        document.addEventListener("unplug-test-camera", () => {
          stop();
          track.dispatchEvent(new Event("ended"));
        });
        return stream;
      };
    },
    { TICK_MS, BITS },
  );
}

/** The page clock drawn into the frame that the replay is showing. */
function readReplayClock(page: Page) {
  return page.getByLabel("Rehearsal recording").evaluate(
    (element, { TICK_MS, BITS }) => {
      const video = element as HTMLVideoElement;
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = 560;
      const context = canvas.getContext("2d")!;
      context.drawImage(video, 0, 0, 560, 560);
      let tick = 0;
      for (let bit = 0; bit < BITS; bit++)
        if (context.getImageData(bit * 40 + 20, 280, 1, 1).data[0]! > 127)
          tick |= 1 << bit;
      return tick * TICK_MS;
    },
    { TICK_MS, BITS },
  );
}

async function openCamera(
  page: Page,
  { storyline = /short seizure/, record = false } = {},
) {
  await page.goto("/");
  await page.getByRole("link", { name: "Set up this rehearsal" }).click();
  await page.getByRole("radio", { name: storyline }).check();
  for (const box of await page
    .getByRole("group", { name: "Agree on safety" })
    .getByRole("checkbox")
    .all())
    await box.check();
  if (record)
    await page.getByRole("checkbox", { name: /Record video/ }).check();
  await page.getByRole("button", { name: "Continue to camera" }).click();
  await page.getByRole("button", { name: "Turn on camera" }).click();
}

async function assignRoles(page: Page) {
  for (const [group, person] of [
    ["Who is playing Alex?", "Person 1"],
    ["Who is responding?", "Person 2"],
  ] as const) {
    const button = page
      .getByRole("group", { name: group })
      .getByRole("button", { name: person });
    await button.click();
    await expect(button).toHaveAttribute("aria-pressed", "true");
  }
}

const finding = (page: Page, label: string) =>
  page.locator("details.finding").filter({
    has: page.locator("summary").getByText(label, { exact: true }),
  });

test("completes a recorded rehearsal and replays the moment behind a result", async ({
  page,
}) => {
  test.setTimeout(45_000);
  const external: string[] = [];
  page.on("request", (request) => {
    const url = new URL(request.url());
    if (url.protocol.startsWith("http") && url.hostname !== "127.0.0.1")
      external.push(url.href);
  });
  await installSyntheticWorker(page, false, ON_BACK);
  await installClockCamera(page);
  await openCamera(page, { record: true });
  await assignRoles(page);
  await page.getByRole("button", { name: "Start rehearsal" }).click();

  await expect(
    page.getByRole("heading", { name: "The seizure starts" }),
  ).toBeFocused();
  await page.getByRole("button", { name: "Stay with Alex" }).click();
  await page.waitForTimeout(1500);
  const chosenAt = await page
    .getByRole("button", { name: "Check the clock" })
    .evaluate((button: HTMLButtonElement) => {
      button.click();
      return performance.now();
    });
  await page.getByRole("button", { name: "Continue the story" }).click();

  await expect(page.getByText("0:40", { exact: true })).toBeVisible();
  await page.waitForTimeout(1200);
  await page.evaluate((poses) => {
    window.syntheticPoses = poses;
  }, ON_SIDE);
  await page.getByRole("button", { name: "onto their side" }).click();
  await page.waitForTimeout(2200);
  await page.getByRole("button", { name: "Continue the story" }).click();
  await page.getByRole("button", { name: "Give Alex some water" }).click();
  await page.getByRole("button", { name: "Continue the story" }).click();
  await page.getByRole("button", { name: "Comfort Alex" }).click();
  await page.getByRole("button", { name: "Finish and review" }).click();

  await expect(
    page.getByRole("heading", { name: "Review your rehearsal" }),
  ).toBeVisible();
  await expect(page.locator("body")).toHaveAttribute("data-camera", "ended");
  for (const [label, outcome] of [
    ["Time the seizure", "Confirmed"],
    ["Turn them onto their side", "Confirmed"],
    ["Cushion their head", "Missed"],
    ["Keep everything out of their mouth", "Missed"],
    ["Avoid holding the person down", "Confirmed"],
    ["Alex seen lying on their side", "Confirmed"],
    ["Side-position technique and a clear airway", "Unable to verify"],
  ] as const)
    await expect(finding(page, label).locator("summary")).toContainText(
      outcome,
    );

  await expect(page.getByRole("button", { name: "Play replay" })).toBeEnabled();
  const timed = finding(page, "Time the seizure");
  await timed.locator("summary").click();
  await expect(timed).toContainText("Centers for Disease Control");
  await timed.getByRole("button", { name: /Go to/ }).click();
  const video = page.getByLabel("Rehearsal recording");
  await expect(video).toHaveJSProperty("seeking", false);
  await expect
    .poll(async () => Math.abs((await readReplayClock(page)) - chosenAt))
    .toBeLessThan(250);
  await expect(page.locator(".moment")).toContainText("The seizure starts");
  await expect(page.locator(".moment")).toContainText("Lying on back");

  const side = finding(page, "Alex seen lying on their side");
  await side.locator("summary").click();
  await side
    .getByRole("listitem")
    .filter({ hasText: "Lying on side" })
    .first()
    .getByRole("button")
    .click();
  await expect(page.locator(".moment")).toContainText("Lying on side");

  const before = await page.getByLabel("Replay position").inputValue();
  await page.getByRole("button", { name: "Play replay" }).click();
  await expect
    .poll(async () =>
      Number(await page.getByLabel("Replay position").inputValue()),
    )
    .toBeGreaterThan(Number(before) + 300);

  page.on("dialog", (dialog) => void dialog.accept());
  await page.getByRole("button", { name: "Delete video only" }).click();
  await expect(video).toHaveCount(0);
  await expect(finding(page, "Time the seizure")).toBeVisible();
  await page.getByRole("button", { name: "Delete rehearsal" }).click();
  await expect(
    page.getByRole("heading", { name: /Practice the first five minutes/ }),
  ).toBeVisible();
  await expect(page.getByText("still open")).toHaveCount(0);
  expect(external).toEqual([]);
});

test("reports unable to verify without roles, recording or a finished story", async ({
  page,
}) => {
  await installSyntheticWorker(page, false, ON_BACK);
  await installClockCamera(page);
  await openCamera(page, { storyline: /long seizure/ });
  await page.getByRole("button", { name: "Start without roles" }).click();
  await page.getByRole("button", { name: "Hold Alex still" }).click();
  await page.getByRole("button", { name: "Stop rehearsal" }).click();
  await expect(page.getByText("You ended the rehearsal early.")).toBeVisible();
  await expect(page.getByText("No video is stored.")).toBeVisible();
  for (const [label, outcome] of [
    ["Avoid holding the person down", "Missed"],
    ["Time the seizure", "Unable to verify"],
    [
      "Call 911 by the time the seizure passes five minutes",
      "Unable to verify",
    ],
    ["Responder seen near Alex", "Unable to verify"],
    ["Alex seen lying on their side", "Unable to verify"],
  ] as const)
    await expect(finding(page, label).locator("summary")).toContainText(
      outcome,
    );
  // The finished rehearsal stays available while the tab is open.
  await page.getByRole("link", { name: "Vision Lab" }).click();
  await expect(page.getByRole("heading", { name: "Vision Lab" })).toBeVisible();
  await page.getByRole("link", { name: "Seizure Drill" }).click();
  await page.getByRole("link", { name: "Open review" }).click();
  await expect(
    page.getByRole("heading", { name: "Review your rehearsal" }),
  ).toBeVisible();
});

test("keeps the partial recording and results when the camera disconnects", async ({
  page,
}) => {
  await installSyntheticWorker(page, false, ON_BACK);
  await installClockCamera(page);
  await openCamera(page, { record: true });
  await assignRoles(page);
  await page.getByRole("button", { name: "Start rehearsal" }).click();
  await page.waitForTimeout(1500);
  await page.evaluate(() =>
    document.dispatchEvent(new Event("unplug-test-camera")),
  );
  await expect(
    page.getByText("The camera stopped during the rehearsal."),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Play replay" })).toBeEnabled();
  await expect(
    finding(page, "Stay with the person").locator("summary"),
  ).toContainText("Unable to verify");
});

test("fits a phone from home to review", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await installSyntheticWorker(page, false, ON_BACK);
  await installClockCamera(page);
  const fits = async () =>
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(375);
  await page.goto("/");
  await fits();
  await openCamera(page);
  await assignRoles(page);
  await fits();
  await page.getByRole("button", { name: "Start rehearsal" }).click();
  await fits();
  await page.getByRole("button", { name: "Stop rehearsal" }).click();
  await finding(page, "Time the seizure").locator("summary").click();
  await fits();
});

test("@inference runs the rehearsal on real MediaPipe output with nobody in view", async ({
  page,
}) => {
  test.setTimeout(60_000);
  await installClockCamera(page);
  await openCamera(page);
  // Starting is blocked until the pose model has read its first frame.
  const start = page.getByRole("button", { name: "Start without roles" });
  await expect(start).toBeEnabled({ timeout: 40_000 });
  await start.click();
  await page.waitForTimeout(1500);
  for (let stage = 0; stage < 3; stage++) {
    await page.getByRole("button", { name: "Continue the story" }).click();
    await page.waitForTimeout(2500);
  }
  await page.getByRole("button", { name: "Finish and review" }).click();
  // Real readings arrived, and an empty room never becomes a miss.
  await page.getByRole("button", { name: "Alex is on the floor" }).click();
  await page.getByLabel("Replay position").press("PageUp");
  await expect(page.locator(".moment")).toContainText(
    "No reading: out of view",
  );
  for (const label of [
    "Responder seen near Alex",
    "Alex seen lying on their side",
  ])
    await expect(finding(page, label).locator("summary")).toContainText(
      "Unable to verify",
    );
});
