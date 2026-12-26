import type { PoseFrame, Posture } from "../contracts";
import { match } from "../recognition/assignment";
import { detectionCenter } from "../recognition/tracker";
import type { TrackingFrame } from "../recognition/tracker";
import { POSTURE_RULE_VERSION } from "../recognition/posture";
import type { PostureSettings } from "../recognition/posture";
import { DETECTION_THRESHOLDS } from "../vision/provider";
import type { ActiveProvider, VisionSettings } from "../vision/provider";
import { ALIGNMENT_WINDOW_MS } from "./annotations";
import type { Annotations, ImagePoint, Subject } from "./annotations";

export const MATCH_RADIUS = 0.14;
const POSTURES = ["standing", "supine", "side-lying"] as const;

export interface Prediction {
  center: ImagePoint | null;
  trackId: number | null;
  identityContinuous?: boolean;
  posture: Posture | null;
}
export interface BenchmarkFrame {
  timeMs: number;
  predictions: readonly Prediction[];
}
interface ClassCounts {
  tp: number;
  fp: number;
  fn: number;
}

function ratio(numerator: number, denominator: number) {
  return denominator ? numerator / denominator : null;
}
function p95(samples: readonly number[]) {
  const ordered = [...samples].sort((a, b) => a - b);
  return ordered[Math.ceil(ordered.length * 0.95) - 1] ?? null;
}

export function scoreCheckpoints(
  annotations: Annotations,
  closest: readonly (BenchmarkFrame | undefined)[],
) {
  const counts: Record<Posture, ClassCounts> = {
    standing: { tp: 0, fp: 0, fn: 0 },
    supine: { tp: 0, fp: 0, fn: 0 },
    "side-lying": { tp: 0, fp: 0, fn: 0 },
  };
  const aspect = annotations.recording.width / annotations.recording.height;
  const timestampErrors: number[] = [];
  const previous = new Map<Subject, { trackId: number; checkpoint: number }>();
  let detectionMisses = 0;
  let visibleWithFrame = 0;
  let visibleSubjects = 0;
  let ambiguousMatches = 0;
  let extraDetections = 0;
  let unlocalizedDetections = 0;
  let identitySwitches = 0;
  let reacquisitionIdChanges = 0;
  let trackedSubjects = 0;
  let continuousIdentities = 0;
  let ratedPostures = 0;
  let coveredPostures = 0;
  let falseConfirmations = 0;
  let scoredConfirmations = 0;
  let unscoredConfirmations = 0;

  annotations.checkpoints.forEach(({ timeMs, people }, checkpoint) => {
    const frame = closest[checkpoint];
    const usable =
      frame && Math.abs(frame.timeMs - timeMs) <= ALIGNMENT_WINDOW_MS
        ? frame
        : undefined;
    const predictions = usable?.predictions ?? [];
    visibleSubjects += people.length;
    if (usable) {
      timestampErrors.push(Math.abs(usable.timeMs - timeMs));
      visibleWithFrame += people.length;
    }
    const costs = people.map((person) =>
      predictions.map(({ center }) => {
        if (!center) return Infinity;
        const distance = Math.hypot(
          (person.x - center.x) * aspect,
          person.y - center.y,
        );
        return distance <= MATCH_RADIUS ? distance / MATCH_RADIUS : Infinity;
      }),
    );
    const assignment = match(costs, predictions.length, 1.12, 0.12);
    const matched = assignment.best.filter((index) => index >= 0).length;
    if (usable) {
      detectionMisses += people.length - matched;
      extraDetections +=
        predictions.filter(({ center }) => center).length - matched;
      unlocalizedDetections += predictions.filter(
        ({ center }) => !center,
      ).length;
    }
    const consumedPredictions = new Set<number>();

    people.forEach(({ subject, posture }, index) => {
      const assigned = assignment.best[index]!;
      const ambiguous =
        assignment.ambiguous.has(index) || assignment.disputed.has(assigned);
      if (ambiguous) ambiguousMatches++;
      const prediction = ambiguous ? undefined : predictions[assigned];
      if (prediction) consumedPredictions.add(assigned);
      const trackId = prediction?.trackId;
      if (trackId != null) {
        trackedSubjects++;
        if (prediction?.identityContinuous) continuousIdentities++;
        const last = previous.get(subject);
        if (last && last.trackId !== trackId) {
          if (last.checkpoint === checkpoint - 1) identitySwitches++;
          else reacquisitionIdChanges++;
        }
        previous.set(subject, { trackId, checkpoint });
      }

      const estimate = prediction?.posture;
      if (posture === "unknown") {
        if (estimate) unscoredConfirmations++;
        return;
      }
      ratedPostures++;
      if (estimate) {
        coveredPostures++;
        scoredConfirmations++;
        if (estimate === posture) counts[estimate].tp++;
        else {
          falseConfirmations++;
          counts[estimate].fp++;
        }
      }
      if (posture !== "other" && estimate !== posture) counts[posture].fn++;
    });

    predictions.forEach(({ posture, center }, index) => {
      if (!posture || consumedPredictions.has(index)) return;
      if (!center || assignment.disputed.has(index)) {
        unscoredConfirmations++;
        return;
      }
      scoredConfirmations++;
      falseConfirmations++;
      counts[posture].fp++;
    });
  });

  const meanError = timestampErrors.length
    ? timestampErrors.reduce((sum, value) => sum + value, 0) /
      timestampErrors.length
    : null;
  return {
    checkpoints: annotations.checkpoints.length,
    alignedCheckpoints: timestampErrors.length,
    visibleSubjects,
    visibleWithFrame,
    detectionMisses,
    extraDetections,
    unlocalizedDetections,
    ambiguousMatches,
    trackedSubjects,
    continuousIdentities,
    identityCoverage: ratio(continuousIdentities, visibleSubjects),
    identitySwitches,
    reacquisitionIdChanges,
    ratedPostures,
    coveredPostures,
    postureCoverage: ratio(coveredPostures, ratedPostures),
    scoredConfirmations,
    unscoredConfirmations,
    falseConfirmations,
    falseConfirmationRate: ratio(falseConfirmations, scoredConfirmations),
    meanTimestampErrorMs: meanError,
    p95TimestampErrorMs: p95(timestampErrors),
    postures: Object.fromEntries(
      POSTURES.map((posture) => {
        const { tp, fp, fn } = counts[posture];
        return [
          posture,
          {
            tp,
            fp,
            fn,
            precision: ratio(tp, tp + fp),
            recall: ratio(tp, tp + fn),
          },
        ];
      }),
    ) as Record<
      Posture,
      ClassCounts & { precision: number | null; recall: number | null }
    >,
  };
}

const LATENCY_LIMIT_MS = 12_000;
class Latency {
  private bins = new Uint32Array(LATENCY_LIMIT_MS + 1);
  private count = 0;
  private sum = 0;

  add(ms: number) {
    const bin = Math.min(Math.ceil(ms), LATENCY_LIMIT_MS);
    this.bins[bin] = this.bins[bin]! + 1;
    this.count++;
    this.sum += ms;
  }
  summary() {
    const rank = Math.ceil(this.count * 0.95);
    let visited = 0;
    const percentile = this.bins.findIndex(
      (count) => (visited += count) >= rank,
    );
    return {
      meanMs: ratio(this.sum, this.count),
      p95Ms: this.count ? percentile : null,
    };
  }
}

export class BenchmarkRun {
  private closest: (BenchmarkFrame | undefined)[];
  private cursor = 0;
  private inference = new Latency();
  private pipeline = new Latency();
  private frames = 0;
  private firstSourceMs: number | null = null;
  private lastSourceMs: number | null = null;

  constructor(private readonly annotations: Annotations) {
    this.closest = Array.from({ length: annotations.checkpoints.length });
  }

  record(
    frame: PoseFrame,
    tracking: TrackingFrame,
    inferenceMs: number,
    pipelineMs: number,
  ) {
    this.frames++;
    this.firstSourceMs ??= frame.timestampMs;
    this.lastSourceMs = frame.timestampMs;
    this.inference.add(inferenceMs);
    this.pipeline.add(pipelineMs);
    const checkpoints = this.annotations.checkpoints;
    while (
      checkpoints[this.cursor] &&
      checkpoints[this.cursor]!.timeMs < frame.timestampMs - ALIGNMENT_WINDOW_MS
    ) {
      this.cursor++;
    }
    const checkpoint = checkpoints[this.cursor];
    if (!checkpoint) return;
    const delta = Math.abs(checkpoint.timeMs - frame.timestampMs);
    const closest = this.closest[this.cursor];
    if (
      delta > ALIGNMENT_WINDOW_MS ||
      (closest && Math.abs(checkpoint.timeMs - closest.timeMs) <= delta)
    )
      return;
    this.closest[this.cursor] = {
      timeMs: frame.timestampMs,
      predictions: frame.detections.map(({ landmarks }, index) => {
        const trackId = tracking.detectionTrackIds[index] ?? null;
        const track = tracking.participants.find(({ id }) => id === trackId);
        return {
          center: detectionCenter(landmarks, frame.width / frame.height),
          trackId,
          identityContinuous: track?.identity === "continuous",
          posture:
            track?.posture.kind === "observed" &&
            track.identity === "continuous"
              ? track.posture.posture
              : null,
        };
      }),
    };
  }

  finish(
    settings: VisionSettings,
    posture: Readonly<PostureSettings>,
    backend: Pick<ActiveProvider, "delegate" | "execution">,
    elapsedMs: number,
    skipped: number,
  ) {
    const { width, height, durationMs } = this.annotations.recording;
    return {
      version: 1 as const,
      provider: "MediaPipe Pose Landmarker",
      modelAssetRelease: "float16/1",
      postureRule: POSTURE_RULE_VERSION,
      settings: { ...settings },
      detectionThresholds: {
        ...DETECTION_THRESHOLDS[settings.detectionProfile],
        tracking: 0.55,
      },
      postureSettings: { ...posture },
      backend: { delegate: backend.delegate, execution: backend.execution },
      recording: { width, height, durationMs },
      scoring: {
        alignmentWindowMs: ALIGNMENT_WINDOW_MS,
        matchRadiusImageHeights: MATCH_RADIUS,
      },
      performance: {
        frames: this.frames,
        skipped,
        elapsedMs,
        firstSourceMs: this.firstSourceMs,
        lastSourceMs: this.lastSourceMs,
        fps: ratio(1000 * this.frames, elapsedMs),
        inference: this.inference.summary(),
        pipeline: this.pipeline.summary(),
      },
      scores: scoreCheckpoints(this.annotations, this.closest),
    };
  }
}

export type BenchmarkReport = ReturnType<BenchmarkRun["finish"]>;

export function benchmarkCsv(reports: readonly BenchmarkReport[]) {
  const records = reports.map((report) => {
    const fields: [string, string | number | null][] = [];
    const flatten = (value: unknown, path: string) => {
      if (value !== null && typeof value === "object") {
        for (const [key, child] of Object.entries(value))
          flatten(child, path ? path + "." + key : key);
      } else if (
        value === null ||
        typeof value === "string" ||
        typeof value === "number"
      ) {
        fields.push([path, value]);
      }
    };
    flatten(report, "");
    return fields;
  });
  if (!records.length) return "";
  const csv = (value: string | number | null) =>
    '"' + String(value ?? "").replaceAll('"', '""') + '"';
  return (
    [
      records[0]!.map(([field]) => csv(field)).join(","),
      ...records.map((record) =>
        record.map(([, value]) => csv(value)).join(","),
      ),
    ].join("\r\n") + "\r\n"
  );
}
