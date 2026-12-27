import { describe, expect, it } from "vitest";
import { assess } from "../../src/assessment/assess";
import type { ActionEvidence, DrillSession } from "../../src/contracts";
import {
  advance,
  choose,
  endEarly,
  startScenario,
} from "../../src/scenario/engine";
import { SEIZURE_PROTOCOL } from "../../src/scenario/protocol";
import { SEIZURE_SCENARIO as scenario } from "../../src/scenario/seizure-first-aid";

const STAGE_MS = 10_000;

/** Labeled fixture: hand-written evidence, never model output. */
function reading(
  state: "observed" | "absent" | "unavailable",
  startMs: number,
  endMs: number,
  { actionId = "responder-near", participantId = 1, segment = 1 } = {},
): ActionEvidence {
  return {
    actionId,
    time: { startMs, endMs, segment },
    samples: 10,
    provenance: [{ kind: "human-annotation", segment, timestampMs: startMs }],
    ...(state === "unavailable"
      ? { state, reason: "unresolved-orientation" as const }
      : { state, participantId, observation: "fixture" }),
  };
}

function session(
  choices: Record<string, string[]>,
  {
    storyline = "brief",
    callAfterMin = 5,
    evidence = [] as ActionEvidence[],
    stopAfter = Infinity,
  } = {},
): DrillSession {
  const at = (timestampMs: number) => ({ timestampMs, segment: 1 });
  let time = 0;
  let progress = startScenario(
    scenario,
    storyline,
    { callAfterMin, contact: "Sam" },
    at(0),
  );
  while (progress.status === "running") {
    const { stageId } = progress.visits.at(-1)!;
    for (const id of choices[stageId] ?? [])
      progress = choose(scenario, progress, id, at(time + 1000));
    if (progress.visits.length >= stopAfter) {
      progress = endEarly(progress);
      break;
    }
    time += STAGE_MS;
    progress = advance(scenario, progress, at(time));
  }
  return {
    id: "fixture",
    scenario: { id: scenario.id, version: scenario.version },
    protocol: { id: SEIZURE_PROTOCOL.id, version: SEIZURE_PROTOCOL.version },
    source: "camera",
    startedAt: "2026-01-01T00:00:00.000Z",
    startMs: 0,
    endMs: time + 2000,
    interruption: null,
    progress,
    roleConfirmations: [],
    evidence,
    recording: null,
  };
}

function result(id: string, input: DrillSession) {
  const found = assess(input, scenario, SEIZURE_PROTOCOL).criteria.find(
    ({ criterion }) => criterion.id === id,
  );
  if (!found) throw new Error("Criterion not assessed: " + id);
  return found;
}

describe("choices", () => {
  it("accepts the same objectives in a different order", () => {
    const first = session({
      onset: ["timer-start", "stay", "clear-area"],
      position: ["side-position", "cushion-head"],
    });
    const second = session({
      onset: ["stay"],
      position: ["cushion-head", "clear-area", "side-position", "timer-start"],
    });
    for (const id of ["stay", "time", "clear-area", "side", "cushion-head"]) {
      expect(result(id, first).outcome).toBe("confirmed");
      expect(result(id, second).outcome).toBe("confirmed");
    }
  });

  it("misses an offered choice only after its last stage has finished", () => {
    expect(result("time", session({})).outcome).toBe("missed");
    const early = session({}, { stopAfter: 1 });
    expect(result("time", early).outcome).toBe("unable-to-verify");
    expect(result("no-restraint", early).outcome).toBe("unable-to-verify");
  });

  it("treats a contradicted choice as missed even alongside the right one", () => {
    const stay = result("stay", session({ onset: ["stay", "leave"] }));
    expect(stay.outcome).toBe("missed");
    expect(stay.decisions[0]!.actionId).toBe("leave");
    expect(
      result("no-restraint", session({ onset: ["hold-still"] })).outcome,
    ).toBe("missed");
    expect(result("no-restraint", session({})).outcome).toBe("confirmed");
  });

  it("applies the emergency call by storyline and by the user's plan", () => {
    // The fixture shakes for 30 s, so a plan of zero minutes is due and five is not.
    const due = { storyline: "prolonged", callAfterMin: 0 };
    const late = result("call-plan", session({ recovery: ["call-911"] }, due));
    expect(late.outcome).toBe("missed");
    expect(late.rationale).toContain("0:00 in your plan");
    const early = result("call-plan", session({ onset: ["call-911"] }, due));
    expect(early.outcome).toBe("confirmed");
    expect(early.rationale).toContain("You called at 0:01");
    expect(() => result("call-plan", session({}))).toThrow();
    expect(result("call-plan", session({}, { callAfterMin: 0 })).outcome).toBe(
      "missed",
    );
    const first = session(
      { recovery: ["call-911"] },
      { storyline: "first-seizure", callAfterMin: 0 },
    );
    expect(result("call-first-seizure", first).outcome).toBe("confirmed");
    expect(() => result("call-plan", first)).toThrow();
  });

  it("compares the timer with how long the shaking lasted", () => {
    const timed = result(
      "time",
      session({ position: ["timer-start"], recovery: ["timer-stop"] }),
    );
    expect(timed.outcome).toBe("confirmed");
    expect(timed.rationale).toContain("0:11 after the seizure began");
    expect(timed.rationale).toContain("stopped it at 0:20");
    expect(timed.rationale).toContain("The shaking lasted 0:30");
  });

  it("scores the contact named in the plan", () => {
    const called = result(
      "contact-plan",
      session({ alert: ["offer-contact"] }),
    );
    expect(called.criterion.label).toBe("Offer to call Sam");
    expect(called.outcome).toBe("confirmed");
    expect(result("contact-plan", session({})).outcome).toBe("missed");
  });
});

describe("camera observations", () => {
  // Without the side choice, the stages after onset run from 10 s to 40 s.
  const judge = (...evidence: ActionEvidence[]) =>
    result("seen-nearby", session({}, { evidence }));
  const change = { actionId: "back-to-side" };
  const judgeChange = (...evidence: ActionEvidence[]) =>
    result("seen-back-to-side", session({}, { evidence }));

  it("confirms the back-to-side change from a sustained reading only", () => {
    expect(
      judgeChange(reading("observed", 14_000, 16_000, change)),
    ).toMatchObject({ outcome: "confirmed", basis: "experimental" });
    expect(
      judgeChange(reading("observed", 14_000, 14_500, change)).outcome,
    ).toBe("unable-to-verify");
  });

  it("does not accept side-lying without the change, and never calls it missed", () => {
    expect(
      judgeChange(
        reading("observed", 10_000, 40_000, { actionId: "side-lying" }),
      ).outcome,
    ).toBe("unable-to-verify");
    const clearView = judgeChange(reading("absent", 10_000, 40_000, change));
    expect(clearView.coverage!.readableMs).toBe(30_000);
    expect(clearView.outcome).toBe("unable-to-verify");
    expect(clearView.rationale).toContain("not counted as missed");
    expect(judgeChange().outcome).toBe("unable-to-verify");
  });

  it("misses distance only with clear coverage of the whole opportunity", () => {
    const missed = judge(reading("absent", 10_000, 40_000));
    expect(missed.outcome).toBe("missed");
    expect(missed.coverage).toEqual({
      windowMs: 30_000,
      readableMs: 30_000,
      longestGapMs: 0,
    });
  });

  it("never misses on absent, partial or gappy footage", () => {
    expect(judge()).toMatchObject({
      outcome: "unable-to-verify",
      coverage: { readableMs: 0 },
    });
    expect(judge(reading("absent", 10_000, 28_000)).outcome).toBe(
      "unable-to-verify",
    );
    // 90% readable, with one three-second blind spot across a stage boundary.
    const gap = judge(
      reading("absent", 10_000, 18_000),
      reading("unavailable", 18_000, 21_000),
      reading("absent", 21_000, 40_000),
    );
    expect(gap.outcome).toBe("unable-to-verify");
    expect(gap.rationale).toContain("orientation unresolved");
    expect(gap.coverage!.longestGapMs).toBe(3000);
  });

  it("never misses when identity or tracking segment changed", () => {
    for (const other of [{ participantId: 2 }, { segment: 2 }])
      expect(
        judge(
          reading("absent", 10_000, 20_000),
          reading("absent", 20_000, 40_000, other),
        ).outcome,
      ).toBe("unable-to-verify");
  });

  it("ignores evidence outside the stage and an unfinished opportunity", () => {
    expect(judge(reading("absent", 0, 9000)).outcome).toBe("unable-to-verify");
    const stopped = session(
      {},
      { stopAfter: 3, evidence: [reading("absent", 10_000, 22_000)] },
    );
    expect(result("seen-nearby", stopped).outcome).toBe("unable-to-verify");
  });

  it("reports mixed distance readings as unable to verify", () => {
    expect(judge(reading("observed", 10_000, 40_000)).outcome).toBe(
      "confirmed",
    );
    expect(
      judge(
        reading("observed", 10_000, 25_000),
        reading("absent", 25_000, 40_000),
      ).outcome,
    ).toBe("unable-to-verify");
  });

  it("keeps physical technique unverified whatever was seen or chosen", () => {
    const input = session(
      { position: ["side-position"] },
      { evidence: [reading("observed", 10_000, 40_000, change)] },
    );
    for (const id of ["technique-side", "technique-space"])
      expect(result(id, input)).toMatchObject({
        outcome: "unable-to-verify",
        basis: "unverified",
      });
  });
});

it("is deterministic and rejects a session from another version", () => {
  const input = session({ onset: ["stay"] });
  expect(assess(input, scenario, SEIZURE_PROTOCOL)).toEqual(
    assess(input, scenario, SEIZURE_PROTOCOL),
  );
  expect(() =>
    assess(
      { ...input, protocol: { ...input.protocol, version: "0.9.0" } },
      scenario,
      SEIZURE_PROTOCOL,
    ),
  ).toThrow("different definition");
});
