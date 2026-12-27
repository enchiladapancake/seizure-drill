import { expect, it } from "vitest";
import type { DrillSession } from "../../src/contracts";
import { SEIZURE_SCENARIO } from "../../src/scenario/seizure-first-aid";
import { momentAt, toSourceMs, toVideoSeconds } from "../../src/session/replay";

it("maps between the session clock and a recording that started later", () => {
  const recording = { startMs: 5200 };
  expect(toVideoSeconds(recording, 7200)).toBe(2);
  expect(toVideoSeconds(recording, 5000)).toBe(0);
  expect(toSourceMs(recording, toVideoSeconds(recording, 9134))).toBeCloseTo(
    9134,
  );
});

it("finds the stage and only the readings that cover a moment", () => {
  const time = (timestampMs: number) => ({ timestampMs, segment: 1 });
  const reading = (startMs: number, endMs: number) => ({
    actionId: "side-lying",
    time: { startMs, endMs, segment: 1 },
    samples: 2,
    provenance: [],
    state: "observed" as const,
    participantId: 1,
    observation: "fixture",
  });
  const session = {
    progress: {
      visits: [
        { stageId: "onset", start: time(5000), end: time(8000) },
        { stageId: "position", start: time(8000), end: null },
      ],
    },
    evidence: [reading(5000, 7000), reading(8500, 9000)],
  } as unknown as DrillSession;
  const at = (ms: number) => momentAt(session, SEIZURE_SCENARIO, ms);
  expect(at(6000).stage?.id).toBe("onset");
  expect(at(6000).readings).toHaveLength(1);
  expect(at(8000).stage?.id).toBe("position");
  expect(at(8000).readings).toHaveLength(0);
});
