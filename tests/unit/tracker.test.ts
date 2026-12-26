import { describe, expect, it } from "vitest";
import { ParticipantTracker } from "../../src/recognition/tracker";
import { detection, frame, standing } from "../fixtures/landmarks";

describe("participant tracking with synthetic detections", () => {
  it("associates reordered detections and preserves their assigned roles", () => {
    const tracker = new ParticipantTracker();
    tracker.update(frame(0, detection(0.27), detection(0.72)));
    tracker.assignRole(1, "responder");
    const { participants } = tracker.update(
      frame(110, detection(0.7), detection(0.3)),
    );
    expect(
      participants.map(({ id, role, landmarks }) => [
        id,
        role,
        landmarks?.[0]?.x,
      ]),
    ).toEqual([
      [1, "responder", 0.3],
      [2, null, 0.7],
    ]);
    expect(tracker.assignRole(2, "responder").map(({ role }) => role)).toEqual([
      null,
      "responder",
    ]);
  });

  it("retains a short missing track and clears stale landmarks and posture", () => {
    const tracker = new ParticipantTracker();
    for (const time of [0, 200, 420])
      tracker.update(frame(time, detection(0.5)));
    tracker.assignRole(1, "simulated-person");
    const missing = tracker.update(frame(470)).participants[0];
    expect(missing).toMatchObject({
      id: 1,
      status: "occluded",
      landmarks: null,
      visibility: null,
      posture: { kind: "uncertain", reason: "not-observed" },
    });
    const recovered = tracker.update(frame(850, detection(0.49)))
      .participants[0];
    expect(recovered).toMatchObject({
      id: 1,
      status: "tracking",
      role: "simulated-person",
      posture: { kind: "uncertain", reason: "accumulating-evidence" },
    });
    expect(
      tracker.update(frame(2000, detection(0.49))).participants[0],
    ).toMatchObject({
      id: 2,
      role: null,
    });
  });

  it("withholds both identities when one detection could match either participant", () => {
    const tracker = new ParticipantTracker();
    tracker.update(frame(0, detection(0.4), detection(0.6)));
    tracker.assignRole(1, "responder");
    const result = tracker.update(frame(100, detection(0.5)));
    expect(result.unassociated).toHaveLength(1);
    expect(result.participants).toHaveLength(2);
    for (const track of result.participants) {
      expect(track).toMatchObject({
        status: "ambiguous",
        landmarks: null,
        posture: { kind: "uncertain", reason: "identity-ambiguous" },
      });
    }
    expect(result.participants[0]?.role).toBe("responder");
    expect(tracker.assignRole(2, "simulated-person")[1]?.role).toBeNull();
  });

  it("leaves a pose with an unreliable torso unassociated and starts fresh after a rewind", () => {
    const tracker = new ParticipantTracker();
    tracker.update(frame(100, detection(0.5)));
    const partial = standing();
    partial[11]!.visibility = 0.1;
    expect(
      tracker.update(frame(150, { landmarks: partial })).unassociated,
    ).toHaveLength(1);
    expect(tracker.update(frame(20, detection(0.5))).participants[0]?.id).toBe(
      2,
    );
  });
});
