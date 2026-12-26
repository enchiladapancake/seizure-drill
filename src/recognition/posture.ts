import type {
  Landmark,
  Posture,
  PostureEvidence,
  TimestampMs,
  Uncertainty,
} from "../contracts";
import { distance, JOINT, joint, torso } from "./geometry";

export type PostureObservation =
  | { posture: Posture }
  | {
      reason: Extract<
        Uncertainty,
        "insufficient-landmarks" | "unresolved-orientation"
      >;
    };

export function observePosture(
  landmarks: readonly Landmark[],
  aspect: number,
): PostureObservation {
  const body = torso(landmarks, aspect);
  if (!body || body.length < 0.045) return { reason: "insufficient-landmarks" };
  const { hips, shoulders, length, ls, rs, lh, rh } = body;
  const up = (hips.y - shoulders.y) / length;
  const across = Math.abs(hips.x - shoulders.x) / length;
  const point = (index: number) => joint(landmarks, index, aspect);
  const nose = point(JOINT.nose);
  const legs = [
    { hip: lh, knee: point(JOINT.leftKnee), ankle: point(JOINT.leftAnkle) },
    { hip: rh, knee: point(JOINT.rightKnee), ankle: point(JOINT.rightAnkle) },
  ];

  if (up > 0.86) {
    const extended = legs.some(({ hip, knee, ankle }) => {
      if (!knee || !ankle) return false;
      const segments = distance(hip, knee) + distance(knee, ankle);
      return (
        knee.y - hip.y > 0.45 * length &&
        ankle.y - knee.y > 0.4 * length &&
        distance(hip, ankle) > 0.94 * segments
      );
    });
    if (!nose || !legs.some(({ knee, ankle }) => knee && ankle)) {
      return { reason: "insufficient-landmarks" };
    }
    if (extended && shoulders.y - nose.y > 0.2 * length)
      return { posture: "standing" };
  }

  if (across > 0.88) {
    const direction = Math.sign(hips.x - shoulders.x);
    if (!legs.some(({ knee }) => knee))
      return { reason: "insufficient-landmarks" };
    const extendedAlongBody = legs.some(
      ({ hip, knee }) => knee && (knee.x - hip.x) * direction > length * 0.28,
    );
    if (!extendedAlongBody) return { reason: "unresolved-orientation" };

    const shoulderWidth = distance(ls, rs);
    const hipWidth = distance(lh, rh);
    const shoulderDepth = ls.z - rs.z;
    const hipDepth = lh.z - rh.z;
    const faceVisible =
      nose &&
      point(JOINT.leftEye) &&
      point(JOINT.rightEye) &&
      point(JOINT.leftEar) &&
      point(JOINT.rightEar);
    if (
      faceVisible &&
      shoulderWidth > length * 0.48 &&
      hipWidth > length * 0.3 &&
      Math.abs(shoulderDepth) < shoulderWidth * 0.45 &&
      Math.abs(hipDepth) < hipWidth * 0.55 &&
      nose.z < Math.min(ls.z, rs.z) - length * 0.08
    ) {
      return { posture: "supine" };
    }
    if (
      shoulderWidth < length * 0.34 &&
      hipWidth < length * 0.28 &&
      Math.abs(shoulderDepth) > Math.max(shoulderWidth, length * 0.2) &&
      Math.abs(hipDepth) > Math.max(hipWidth, length * 0.15) &&
      shoulderDepth * hipDepth > 0
    ) {
      return { posture: "side-lying" };
    }
  }
  return { reason: "unresolved-orientation" };
}

const MAX_GAP_MS = 350;
const REQUIRED_DURATION_MS = 400;
const REQUIRED_SAMPLES = 3;

export class TemporalPosture {
  private candidate: {
    posture: Posture;
    sinceMs: number;
    lastMs: number;
    samples: number;
  } | null = null;

  update(
    observation: PostureObservation,
    timestampMs: TimestampMs,
  ): PostureEvidence {
    if ("reason" in observation) {
      this.reset();
      return { kind: "uncertain", reason: observation.reason };
    }
    const current = this.candidate;
    if (
      !current ||
      current.posture !== observation.posture ||
      timestampMs <= current.lastMs ||
      timestampMs - current.lastMs > MAX_GAP_MS
    ) {
      this.candidate = {
        posture: observation.posture,
        sinceMs: timestampMs,
        lastMs: timestampMs,
        samples: 1,
      };
      return { kind: "uncertain", reason: "accumulating-evidence" };
    }
    current.lastMs = timestampMs;
    current.samples++;
    if (
      current.samples < REQUIRED_SAMPLES ||
      timestampMs - current.sinceMs < REQUIRED_DURATION_MS
    ) {
      return { kind: "uncertain", reason: "accumulating-evidence" };
    }
    return {
      kind: "observed",
      posture: current.posture,
      sinceMs: current.sinceMs,
      samples: current.samples,
    };
  }

  reset() {
    this.candidate = null;
  }
}
