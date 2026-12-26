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
    const recovered = tracker.update(frame(600, detection(0.49)))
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
    expect(result.participants[0]).toMatchObject({
      role: null,
      roleConfirmationRequired: true,
    });
    expect(tracker.assignRole(2, "simulated-person")[1]?.role).toBeNull();
  });

  it("leaves a pose with only one horizontal torso pair unassociated and starts fresh after a rewind", () => {
    const tracker = new ParticipantTracker();
    tracker.update(frame(100, detection(0.5)));
    const partial = standing();
    partial[23]!.visibility = 0.1;
    partial[24]!.visibility = 0.1;
    expect(
      tracker.update(frame(150, { landmarks: partial })).unassociated,
    ).toHaveLength(1);
    tracker.reset();
    expect(tracker.update(frame(20, detection(0.5))).participants[0]?.id).toBe(
      2,
    );
  });

  it("uses shared landmarks for a partial track without asserting identity or changing roles", () => {
    const tracker = new ParticipantTracker();
    tracker.update(frame(0, detection(0.35), detection(0.75)));
    tracker.assignRole(1, "responder");
    const partial = standing(0.385);
    partial[11]!.visibility = 0.12;
    const result = tracker.update(
      frame(120, detection(0.75), { landmarks: partial }),
    );
    expect(result.detectionTrackIds).toEqual([2, 1]);
    expect(result.participants[0]).toMatchObject({
      id: 1,
      status: "tracking",
      identity: "provisional",
      role: null,
      posture: { kind: "uncertain", reason: "identity-unconfirmed" },
    });
    expect(tracker.assignRole(1, "simulated-person")[0]?.role).toBeNull();
    expect(
      tracker.update(frame(220, detection(0.4), detection(0.74)))
        .participants[0]?.role,
    ).toBe("responder");
  });

  it("requires explicit reconfirmation after a disputed crossing", () => {
    const tracker = new ParticipantTracker();
    tracker.update(frame(0, detection(0.38), detection(0.62)));
    tracker.assignRole(1, "simulated-person");
    tracker.update(frame(100, detection(0.5)));
    const first = tracker.update(frame(200, detection(0.63), detection(0.37)));
    expect(first.participants[0]).toMatchObject({
      role: null,
      identity: "provisional",
    });
    expect(tracker.assignRole(1, "simulated-person")[0]?.role).toBeNull();
    const recovered = tracker.update(
      frame(300, detection(0.35), detection(0.66)),
    );
    expect(recovered.participants[0]).toMatchObject({
      id: 1,
      role: null,
      identity: "continuous",
      roleConfirmationRequired: true,
    });
    expect(tracker.assignRole(1, "simulated-person")[0]).toMatchObject({
      role: "simulated-person",
      roleConfirmationRequired: false,
    });
  });

  it("does not revive an assignment after prolonged occlusion or transfer it to a new ID", () => {
    const tracker = new ParticipantTracker();
    tracker.update(frame(0, detection(0.48)));
    tracker.assignRole(1, "responder");
    tracker.update(frame(500));
    expect(
      tracker.update(frame(850, detection(0.49))).participants[0],
    ).toMatchObject({
      id: 1,
      role: null,
      roleConfirmationRequired: true,
    });
    expect(
      tracker.update(frame(2050, detection(0.49))).participants[0],
    ).toMatchObject({
      id: 2,
      role: null,
      roleConfirmationRequired: false,
    });
  });

  it("expires displayed evidence and ignores late results from the source timeline", () => {
    const tracker = new ParticipantTracker();
    tracker.update(frame(20, detection(0.48)));
    tracker.assignRole(1, "responder");
    tracker.update(frame(80, detection(0.49)));
    tracker.update(frame(250, detection(0.49)));
    expect(
      tracker.update(frame(490, detection(0.49))).participants[0]?.posture.kind,
    ).toBe("observed");
    expect(tracker.invalidateFreshness().participants[0]).toMatchObject({
      status: "stale",
      role: null,
      landmarks: null,
      posture: { kind: "uncertain", reason: "stale-observation" },
    });
    expect(
      tracker.update(frame(300, detection(0.49))).participants[0]?.status,
    ).toBe("stale");
    expect(
      tracker.update(frame(530, detection(0.49)), 1100).participants[0]?.status,
    ).toBe("stale");
    expect(tracker.assignRole(1, "responder")[0]?.role).toBeNull();
  });
});
