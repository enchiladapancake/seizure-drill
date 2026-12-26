import { describe, expect, it } from "vitest";
import { contain, joint, visible } from "../../src/recognition/geometry";
import { observePosture, TemporalPosture } from "../../src/recognition/posture";
import { horizontal, standing } from "../fixtures/landmarks";

describe("posture features and coordinate normalization", () => {
  it("uses aspect-corrected image geometry across source sizes", () => {
    const pose = standing();
    const wide = pose.map((point) => ({
      ...point,
      x: point.x / 2,
      z: point.z / 2,
    }));
    expect(joint(wide, 11, 2)).toEqual(joint(pose, 11, 1));
    expect(observePosture(wide, 2)).toEqual({ posture: "standing" });
    expect(contain(800, 400, 300, 600)).toEqual({
      x: 300,
      y: 0,
      width: 200,
      height: 400,
    });
    expect(contain(500, 500, 1920, 1080)).toEqual({
      x: 0,
      y: 109.375,
      width: 500,
      height: 281.25,
    });
  });

  it("recognizes synthetic horizontal orientation cues and rejects incompatible cues", () => {
    expect(observePosture(horizontal(), 1)).toEqual({ posture: "supine" });
    expect(observePosture(horizontal(true), 1)).toEqual({
      posture: "side-lying",
    });
    const ambiguous = horizontal();
    ambiguous[0]!.z = 0.04;
    expect(observePosture(ambiguous, 1)).toEqual({
      reason: "unresolved-orientation",
    });
  });

  it("handles empty, nonfinite, off-screen and low-visibility landmarks", () => {
    const pose = standing();
    pose[11]!.visibility = 0.4;
    expect(observePosture(pose, 1)).toEqual({
      reason: "insufficient-landmarks",
    });
    expect(observePosture([], 1)).toEqual({ reason: "insufficient-landmarks" });
    expect(visible({ x: NaN, y: 0, z: 0, visibility: 1 })).toBe(false);
    expect(visible({ x: 1.03, y: 0, z: 0, visibility: 1 })).toBe(false);
  });
});

describe("timestamp-based temporal posture", () => {
  it("requires enough time and samples at a variable frame rate", () => {
    const gate = new TemporalPosture();
    const observation = { posture: "standing" as const };
    for (const time of [10, 30, 95, 190, 405]) {
      expect(gate.update(observation, time)).toEqual({
        kind: "uncertain",
        reason: "accumulating-evidence",
      });
    }
    expect(gate.update(observation, 465)).toEqual({
      kind: "observed",
      posture: "standing",
      sinceMs: 10,
      samples: 6,
    });
  });

  it("invalidates evidence on a change, observation gap or missing landmarks", () => {
    const gate = new TemporalPosture();
    const standingPose = { posture: "standing" as const };
    gate.update(standingPose, 0);
    gate.update(standingPose, 200);
    expect(gate.update(standingPose, 410).kind).toBe("observed");
    expect(gate.update({ posture: "supine" }, 460).kind).toBe("uncertain");
    expect(gate.update({ reason: "insufficient-landmarks" }, 500).kind).toBe(
      "uncertain",
    );
    expect(gate.update({ posture: "supine" }, 530).kind).toBe("uncertain");
    expect(gate.update({ posture: "supine" }, 950).kind).toBe("uncertain");
    expect(gate.update({ posture: "supine" }, 1050).kind).toBe("uncertain");
    expect(gate.update({ posture: "supine" }, 1100).kind).toBe("uncertain");
  });
});
