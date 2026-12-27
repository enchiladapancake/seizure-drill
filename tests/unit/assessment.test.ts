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
  { actionId = "side-lying", participantId = 1, segment = 1 } = {},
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
    evidence = [] as ActionEvidence[],
    stopAfter = Infinity,
  } = {},
): DrillSession {
  const at = (timestampMs: number) => ({ timestampMs, segment: 1 });
  let time = 0;
  let progress = startScenario(scenario, storyline, at(0));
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
      onset: ["note-time", "stay", "clear-area"],
      position: ["side-position", "cushion-head"],
    });
    const second = session({
      onset: ["stay"],
      position: ["cushion-head", "clear-area", "side-position", "note-time"],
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

  it("applies the emergency call by storyline and by simulated time", () => {
    const late = session(
      { recovery: ["call-911"] },
      { storyline: "prolonged" },
    );
    expect(result("call-five-minutes", late)).toMatchObject({
      outcome: "missed",
      rationale: expect.stringContaining("after the point"),
    });
    const early = session({ onset: ["call-911"] }, { storyline: "prolonged" });
    expect(result("call-five-minutes", early).outcome).toBe("confirmed");
    const first = session(
      { recovery: ["call-911"] },
      { storyline: "first-seizure" },
    );
    expect(result("call-first-seizure", first).outcome).toBe("confirmed");
    expect(() => result("call-five-minutes", session({}))).toThrow();
  });
});

describe("camera observations", () => {
  // The brief storyline offers side-lying from 10 s to 30 s.
  const judge = (...evidence: ActionEvidence[]) =>
    result("seen-on-side", session({}, { evidence }));

  it("confirms a sustained reading and names its basis", () => {
    const confirmed = judge(reading("observed", 14_000, 16_000));
    expect(confirmed).toMatchObject({
      outcome: "confirmed",
      basis: "experimental",
    });
    expect(confirmed.evidence).toHaveLength(1);
    expect(judge(reading("observed", 14_000, 14_500)).outcome).toBe(
      "unable-to-verify",
    );
  });

  it("misses only with clear coverage of the whole opportunity", () => {
    const missed = judge(reading("absent", 10_000, 30_000));
    expect(missed.outcome).toBe("missed");
    expect(missed.coverage).toEqual({
      windowMs: 20_000,
      readableMs: 20_000,
      longestGapMs: 0,
    });
  });

  it("never misses on absent, partial or gappy footage", () => {
    expect(judge()).toMatchObject({
      outcome: "unable-to-verify",
      coverage: { readableMs: 0 },
    });
    expect(judge(reading("absent", 10_000, 18_000)).outcome).toBe(
      "unable-to-verify",
    );
    // 85% readable, with one three-second blind spot.
    const gap = judge(
      reading("absent", 10_000, 18_000),
      reading("unavailable", 18_000, 21_000),
      reading("absent", 21_000, 30_000),
    );
    expect(gap.outcome).toBe("unable-to-verify");
    expect(gap.rationale).toContain("orientation unresolved");
    expect(gap.coverage!.longestGapMs).toBe(3000);
  });

  it("never misses when identity or tracking segment changed", () => {
    for (const change of [{ participantId: 2 }, { segment: 2 }])
      expect(
        judge(
          reading("absent", 10_000, 20_000),
          reading("absent", 20_000, 30_000, change),
        ).outcome,
      ).toBe("unable-to-verify");
  });

  it("ignores evidence outside the stage and an unfinished opportunity", () => {
    expect(judge(reading("observed", 0, 9000)).outcome).toBe(
      "unable-to-verify",
    );
    const stopped = session(
      {},
      { stopAfter: 3, evidence: [reading("absent", 10_000, 22_000)] },
    );
    expect(result("seen-on-side", stopped).outcome).toBe("unable-to-verify");
  });

  it("reports mixed distance readings as unable to verify", () => {
    const near = { actionId: "responder-near" };
    const outcome = (...evidence: ActionEvidence[]) =>
      result("seen-nearby", session({}, { evidence })).outcome;
    expect(outcome(reading("observed", 10_000, 30_000, near))).toBe(
      "confirmed",
    );
    expect(
      outcome(
        reading("observed", 10_000, 20_000, near),
        reading("absent", 20_000, 30_000, near),
      ),
    ).toBe("unable-to-verify");
    expect(outcome(reading("absent", 10_000, 30_000, near))).toBe("missed");
  });

  it("keeps physical technique unverified whatever was seen or chosen", () => {
    const input = session(
      { position: ["side-position"] },
      { evidence: [reading("observed", 10_000, 30_000)] },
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
