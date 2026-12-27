import { describe, expect, it } from "vitest";
import type { ActionEvidence } from "../../src/contracts";
import { ParticipantTracker } from "../../src/recognition/tracker";
import { EvidenceCollector } from "../../src/session/evidence";
import { frame, horizontal, standing } from "../fixtures/landmarks";

// Synthetic landmarks. These tests check bookkeeping, not recognition accuracy.
const MODEL = {
  provider: "synthetic-fixture",
  model: "none",
  modelVersion: "0",
  ruleVersion: "test",
};

function setup() {
  const tracker = new ParticipantTracker();
  const collector = new EvidenceCollector(MODEL);
  const feed = (
    startMs: number,
    count: number,
    poses: ReturnType<typeof standing>[],
    segment = 1,
  ) => {
    for (let index = 0; index < count; index++) {
      const timestampMs = startMs + index * 100;
      const { participants } = tracker.update(
        frame(timestampMs, ...poses.map((landmarks) => ({ landmarks }))),
      );
      collector.observe({ timestampMs, aspect: 1, participants }, segment);
    }
  };
  return { tracker, collector, feed };
}

const shifted = (side: boolean) =>
  horizontal(side).map((point) => ({ ...point, y: point.y + 0.3 }));
const only = (evidence: ActionEvidence[], id: string) =>
  evidence.filter(({ actionId }) => actionId === id);

describe("evidence collection", () => {
  it("records nothing role-linked until roles are confirmed", () => {
    const { collector, feed } = setup();
    feed(0, 10, [standing(0.25), standing(0.75)]);
    expect(
      collector.finish().every((item) => item.state === "unavailable"),
    ).toBe(true);
  });

  it("detects a back-to-side change with model provenance on every interval", () => {
    const { tracker, collector, feed } = setup();
    feed(0, 1, [shifted(false)]);
    tracker.assignRole(1, "simulated-person");
    feed(100, 15, [shifted(false)]);
    feed(1600, 20, [shifted(true)]);
    const evidence = collector.finish();
    expect(only(evidence, "side-lying").map((item) => item.state)).toEqual(
      expect.arrayContaining(["absent", "observed"]),
    );
    const [change] = only(evidence, "back-to-side").filter(
      ({ state }) => state === "observed",
    );
    expect(change).toMatchObject({
      participantId: 1,
      observation: "Moved from back to side",
    });
    expect(change!.provenance).toHaveLength(2);
    expect(change!.provenance[0]).toMatchObject({
      kind: "pose-model",
      provider: "synthetic-fixture",
      segment: 1,
      frameTimestampMs: change!.time.startMs,
    });
  });

  it("does not call a person already on their side a change", () => {
    const { tracker, collector, feed } = setup();
    feed(0, 1, [shifted(true)]);
    tracker.assignRole(1, "simulated-person");
    feed(100, 20, [shifted(true)]);
    const evidence = only(collector.finish(), "back-to-side");
    expect(evidence.some(({ state }) => state === "observed")).toBe(false);
  });

  it("splits intervals at a segment boundary and at a sampling gap", () => {
    const { tracker, collector, feed } = setup();
    feed(0, 1, [standing(0.3)]);
    tracker.assignRole(1, "responder");
    feed(100, 5, [standing(0.3)]);
    // The same readable person, seen after a provider restart.
    feed(600, 5, [standing(0.3)], 2);
    const seen = only(collector.finish(), "responder-present").filter(
      ({ state }) => state === "observed",
    );
    expect(seen.map(({ time }) => time)).toEqual([
      { startMs: 100, endMs: 500, segment: 1 },
      { startMs: 600, endMs: 1000, segment: 2 },
    ]);

    const second = setup();
    second.feed(0, 1, [standing(0.3)]);
    second.tracker.assignRole(1, "responder");
    second.feed(100, 3, [standing(0.3)]);
    second.feed(1350, 3, [standing(0.3)]);
    expect(
      only(second.collector.finish(), "responder-present").every(
        ({ time }) => time.endMs - time.startMs <= 200,
      ),
    ).toBe(true);
  });

  it("ends an interval when a role moves to a different person", () => {
    const { tracker, collector, feed } = setup();
    const people = [standing(0.25), standing(0.75)];
    feed(0, 1, people);
    tracker.assignRole(1, "responder");
    feed(100, 5, people);
    tracker.assignRole(2, "responder");
    feed(600, 5, people);
    const ids = only(collector.finish(), "responder-present").flatMap((item) =>
      "participantId" in item ? [item.participantId] : [],
    );
    expect(ids).toEqual([1, 2]);
  });

  it("reads responder distance only when both roles are usable", () => {
    const { tracker, collector, feed } = setup();
    feed(0, 1, [standing(0.35), standing(0.65)]);
    tracker.assignRole(1, "responder");
    feed(100, 5, [standing(0.35), standing(0.65)]);
    tracker.assignRole(2, "simulated-person");
    feed(600, 5, [standing(0.35), standing(0.65)]);
    expect(
      only(collector.finish(), "responder-near").map(({ state }) => state),
    ).toEqual(["unavailable", "observed"]);
  });
});
