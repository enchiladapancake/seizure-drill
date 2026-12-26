import { describe, expect, it } from "vitest";
import {
  matchesRecording,
  parseAnnotations,
  saveCheckpoint,
} from "../../src/evaluation/annotations";
import type { Annotations } from "../../src/evaluation/annotations";
import {
  BenchmarkRun,
  benchmarkCsv,
  scoreCheckpoints,
} from "../../src/evaluation/metrics";
import { DEFAULT_POSTURE } from "../../src/recognition/posture";
import { ParticipantTracker } from "../../src/recognition/tracker";
import { detection, frame } from "../fixtures/landmarks";

const recording = { durationMs: 4000, width: 600, height: 600, bytes: 999 };
const truth: Annotations = {
  version: 1,
  recording,
  checkpoints: [
    {
      timeMs: 200,
      people: [
        { subject: "A", posture: "standing", x: 0.3, y: 0.43 },
        { subject: "B", posture: "other", x: 0.7, y: 0.43 },
      ],
    },
    {
      timeMs: 1000,
      people: [{ subject: "A", posture: "supine", x: 0.3, y: 0.43 }],
    },
    {
      timeMs: 2000,
      people: [{ subject: "A", posture: "supine", x: 0.3, y: 0.43 }],
    },
    { timeMs: 3000, people: [] },
  ],
};

describe("benchmark labels and scoring", () => {
  it("round-trips only recognized label fields and rejects overlap and mismatched provenance", () => {
    expect(
      parseAnnotations(JSON.stringify({ ...truth, filename: "private clip" })),
    ).toEqual(truth);
    expect(matchesRecording(recording, { ...recording, bytes: 1000 })).toBe(
      false,
    );
    expect(() =>
      saveCheckpoint(truth.checkpoints, { timeMs: 400, people: [] }),
    ).toThrow("301 ms");
    expect(() =>
      parseAnnotations(
        JSON.stringify({
          ...truth,
          checkpoints: [...truth.checkpoints, { timeMs: 400, people: [] }],
        }),
      ),
    ).toThrow("301 ms");
  });

  it("counts misses, switches, coverage, and false confirmations on independent labels", () => {
    const first = {
      timeMs: 210,
      predictions: [
        {
          center: { x: 0.3, y: 0.43 },
          trackId: 4,
          posture: "standing" as const,
        },
      ],
    };
    const second = {
      timeMs: 960,
      predictions: [
        {
          center: { x: 0.3, y: 0.43 },
          trackId: 5,
          posture: "standing" as const,
        },
      ],
    };
    const extra = {
      timeMs: 3010,
      predictions: [
        {
          center: { x: 0.4, y: 0.5 },
          trackId: 9,
          posture: "side-lying" as const,
        },
      ],
    };
    const score = scoreCheckpoints(truth, [first, second, undefined, extra]);
    expect(score).toMatchObject({
      checkpoints: 4,
      alignedCheckpoints: 3,
      visibleSubjects: 4,
      visibleWithFrame: 3,
      detectionMisses: 1,
      extraDetections: 1,
      identitySwitches: 1,
      trackedSubjects: 2,
      coveredPostures: 2,
      ratedPostures: 4,
      postureCoverage: 0.5,
      meanTimestampErrorMs: 20,
      p95TimestampErrorMs: 40,
      falseConfirmations: 2,
      scoredConfirmations: 3,
      falseConfirmationRate: 2 / 3,
    });
    expect(score.postures).toEqual({
      standing: { tp: 1, fp: 1, fn: 0, precision: 0.5, recall: 1 },
      supine: { tp: 0, fp: 0, fn: 2, precision: null, recall: 0 },
      "side-lying": { tp: 0, fp: 1, fn: 0, precision: 0, recall: null },
    });
  });

  it("withholds identity and posture scores when two truth centers compete for one detection", () => {
    const annotation: Annotations = {
      ...truth,
      checkpoints: [
        {
          timeMs: 200,
          people: [
            { subject: "A", posture: "standing", x: 0.4, y: 0.43 },
            { subject: "B", posture: "supine", x: 0.6, y: 0.43 },
          ],
        },
      ],
    };
    const score = scoreCheckpoints(annotation, [
      {
        timeMs: 200,
        predictions: [
          { center: { x: 0.5, y: 0.43 }, posture: "standing", trackId: 1 },
        ],
      },
    ]);
    expect(score).toMatchObject({
      detectionMisses: 1,
      ambiguousMatches: 2,
      trackedSubjects: 0,
      postureCoverage: 0,
      falseConfirmations: 0,
      unscoredConfirmations: 1,
    });
  });

  it("tracks timing for the whole pass, uses the closest frame, and exports aggregate fields", () => {
    const run = new BenchmarkRun({
      ...truth,
      checkpoints: truth.checkpoints.slice(0, 1),
    });
    const tracker = new ParticipantTracker();
    for (const [time, inference, pipeline] of [
      [0, 10, 12],
      [180, 5, 10],
      [205, 70, 75],
      [3990, 15, 20],
    ] as const) {
      const input = frame(time, detection(0.3));
      run.record(input, tracker.update(input), inference, pipeline);
    }
    const report = run.finish(
      { model: "lite", compute: "cpu", detectionProfile: "balanced" },
      DEFAULT_POSTURE,
      { delegate: "CPU", execution: "worker" },
      4000,
      9,
    );
    expect(report.performance).toMatchObject({
      frames: 4,
      fps: 1,
      firstSourceMs: 0,
      lastSourceMs: 3990,
      skipped: 9,
      inference: { meanMs: 25, p95Ms: 70 },
      pipeline: { p95Ms: 75 },
    });
    expect(report.scores.meanTimestampErrorMs).toBe(5);
    expect(report).not.toHaveProperty("recording.bytes");
    expect(JSON.stringify(report)).not.toContain('"subject"');
    expect(benchmarkCsv([report])).toContain('"scores.meanTimestampErrorMs"');
  });
});
