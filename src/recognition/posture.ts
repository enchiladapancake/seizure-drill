import type {
  Landmark,
  Posture,
  PostureEvidence,
  TimestampMs,
  Uncertainty,
} from "../contracts";
import { distance, JOINT, joint, torso } from "./geometry";

export const POSTURE_RULE_VERSION = "image-geometry-1.5";

export interface PostureSettings {
  visibility: number;
  minTorso: number;
  upright: number;
  horizontal: number;
  thighDrop: number;
  shinDrop: number;
  legStraightness: number;
  noseRise: number;
  horizontalThigh: number;
  transverseAlignment: number;
  supineShoulderWidth: number;
  supineHipWidth: number;
  supineShoulderDepth: number;
  supineHipDepth: number;
  supineNoseDepth: number;
  sideShoulderWidth: number;
  sideHipWidth: number;
  sideShoulderDepth: number;
  sideHipDepth: number;
  minSamples: number;
  holdMs: number;
  maxGapMs: number;
  freshnessMs: number;
}

export const DEFAULT_POSTURE: Readonly<PostureSettings> = Object.freeze({
  visibility: 0.55,
  minTorso: 0.045,
  upright: 0.86,
  horizontal: 0.88,
  thighDrop: 0.45,
  shinDrop: 0.4,
  legStraightness: 0.94,
  noseRise: 0.2,
  horizontalThigh: 0.28,
  transverseAlignment: 0.58,
  supineShoulderWidth: 0.48,
  supineHipWidth: 0.3,
  supineShoulderDepth: 0.45,
  supineHipDepth: 0.55,
  supineNoseDepth: 0.08,
  sideShoulderWidth: 0.34,
  sideHipWidth: 0.28,
  sideShoulderDepth: 0.2,
  sideHipDepth: 0.15,
  minSamples: 3,
  holdMs: 400,
  maxGapMs: 350,
  freshnessMs: 500,
});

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
  settings: Readonly<PostureSettings> = DEFAULT_POSTURE,
): PostureObservation {
  const body = torso(landmarks, aspect, settings.visibility);
  if (!body || body.length < settings.minTorso)
    return { reason: "insufficient-landmarks" };
  const { hips, shoulders, length, ls, rs, lh, rh } = body;
  const up = (hips.y - shoulders.y) / length;
  const across = Math.abs(hips.x - shoulders.x) / length;
  const point = (index: number) =>
    joint(landmarks, index, aspect, settings.visibility);
  const nose = point(JOINT.nose);
  const legs = [
    { hip: lh, knee: point(JOINT.leftKnee), ankle: point(JOINT.leftAnkle) },
    { hip: rh, knee: point(JOINT.rightKnee), ankle: point(JOINT.rightAnkle) },
  ];

  if (up > settings.upright) {
    const extended = legs.some(({ hip, knee, ankle }) => {
      if (!knee || !ankle) return false;
      const segments = distance(hip, knee) + distance(knee, ankle);
      return (
        knee.y - hip.y > settings.thighDrop * length &&
        ankle.y - knee.y > settings.shinDrop * length &&
        distance(hip, ankle) > settings.legStraightness * segments
      );
    });
    if (!nose || !legs.some(({ knee, ankle }) => knee && ankle)) {
      return { reason: "insufficient-landmarks" };
    }
    if (extended && shoulders.y - nose.y > settings.noseRise * length)
      return { posture: "standing" };
  }

  if (across > settings.horizontal) {
    const direction = Math.sign(hips.x - shoulders.x);
    if (!legs.some(({ knee }) => knee))
      return { reason: "insufficient-landmarks" };
    const extendedAlongBody = legs.some(
      ({ hip, knee }) =>
        knee &&
        (knee.x - hip.x) * direction > length * settings.horizontalThigh,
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
      shoulderWidth > length * settings.supineShoulderWidth &&
      hipWidth > length * settings.supineHipWidth &&
      Math.abs(ls.y - rs.y) > shoulderWidth * settings.transverseAlignment &&
      Math.abs(lh.y - rh.y) > hipWidth * settings.transverseAlignment &&
      Math.abs(shoulderDepth) < shoulderWidth * settings.supineShoulderDepth &&
      Math.abs(hipDepth) < hipWidth * settings.supineHipDepth &&
      nose.z < Math.min(ls.z, rs.z) - length * settings.supineNoseDepth
    ) {
      return { posture: "supine" };
    }
    if (
      shoulderWidth < length * settings.sideShoulderWidth &&
      hipWidth < length * settings.sideHipWidth &&
      Math.abs(shoulderDepth) >
        Math.max(shoulderWidth, length * settings.sideShoulderDepth) &&
      Math.abs(hipDepth) > Math.max(hipWidth, length * settings.sideHipDepth) &&
      shoulderDepth * hipDepth > 0
    ) {
      return { posture: "side-lying" };
    }
  }
  return { reason: "unresolved-orientation" };
}

export class TemporalPosture {
  private candidate: {
    posture: Posture;
    sinceMs: number;
    lastMs: number;
    samples: number;
  } | null = null;

  constructor(
    private readonly settings: Readonly<PostureSettings> = DEFAULT_POSTURE,
  ) {}

  update(
    observation: PostureObservation,
    timestampMs: TimestampMs,
    currentSourceMs = timestampMs,
  ): PostureEvidence {
    if (
      !Number.isFinite(timestampMs) ||
      currentSourceMs - timestampMs > this.settings.freshnessMs
    ) {
      this.reset();
      return { kind: "uncertain", reason: "stale-observation" };
    }
    if ("reason" in observation) {
      this.reset();
      return { kind: "uncertain", reason: observation.reason };
    }
    const current = this.candidate;
    if (
      !current ||
      current.posture !== observation.posture ||
      timestampMs <= current.lastMs ||
      timestampMs - current.lastMs > this.settings.maxGapMs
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
      current.samples < this.settings.minSamples ||
      timestampMs - current.sinceMs < this.settings.holdMs
    ) {
      return { kind: "uncertain", reason: "accumulating-evidence" };
    }
    return {
      kind: "observed",
      posture: current.posture,
      sinceMs: current.sinceMs,
      lastObservedMs: timestampMs,
      samples: current.samples,
    };
  }

  reset() {
    this.candidate = null;
  }
}
