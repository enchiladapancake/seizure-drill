/** All timestamps use milliseconds on the source timeline, within one continuity segment. */
export type TimestampMs = number;
export type ParticipantRole = "simulated-person" | "responder";
export type Posture = "standing" | "supine" | "side-lying";
export type Uncertainty =
  | "insufficient-landmarks"
  | "unresolved-orientation"
  | "accumulating-evidence"
  | "identity-ambiguous"
  | "identity-unconfirmed"
  | "stale-observation"
  | "not-observed";

export type PostureEvidence =
  | {
      kind: "observed";
      posture: Posture;
      sinceMs: TimestampMs;
      lastObservedMs: TimestampMs;
      samples: number;
    }
  | { kind: "uncertain"; reason: Uncertainty };

export interface Landmark {
  /** Image coordinates use source width for x, source height for y and width scale for z. */
  x: number;
  y: number;
  z: number;
  visibility: number;
}

export interface PoseDetection {
  landmarks: readonly Landmark[];
}

export interface PoseFrame {
  timestampMs: TimestampMs;
  width: number;
  height: number;
  /** Ordering is provider-defined and carries no participant identity. */
  detections: readonly PoseDetection[];
}

export interface ParticipantTrack {
  id: number;
  /** Effective operator assignment, only exposed with usable identity continuity. */
  role: ParticipantRole | null;
  roleConfirmationRequired: boolean;
  identity: "continuous" | "provisional" | "unresolved";
  status: "tracking" | "occluded" | "ambiguous" | "stale";
  lastSeenMs: TimestampMs;
  visibility: number | null;
  landmarks: readonly Landmark[] | null;
  posture: PostureEvidence;
}

export interface SessionTimeRange {
  startMs: TimestampMs;
  endMs: TimestampMs;
  segment: number;
}

export type EvidenceProvenance =
  | {
      kind: "pose-model";
      provider: string;
      model: string;
      modelVersion: string;
      ruleVersion: string;
      segment: number;
      frameTimestampMs: TimestampMs;
    }
  | {
      kind: "human-annotation" | "interactive-decision";
      segment: number;
      timestampMs: TimestampMs;
    };

export type ObservationCoverage =
  | { state: "observed"; time: SessionTimeRange; samples: number }
  | {
      state: "partial" | "unavailable";
      time: SessionTimeRange;
      reason: Uncertainty;
    };

export interface RawPoseObservation {
  frame: PoseFrame;
  provenance: Extract<EvidenceProvenance, { kind: "pose-model" }>;
}

export type ActionEvidence = {
  actionId: string;
  time: SessionTimeRange;
  provenance: readonly EvidenceProvenance[];
  coverage: readonly ObservationCoverage[];
} & (
  | { state: "observed"; participantId: number; observation: string }
  | {
      state: "ambiguous" | "unavailable";
      participantId?: number;
      reason: Uncertainty;
    }
);

export interface InteractiveDecision {
  promptId: string;
  optionId: string;
  time: { segment: number; timestampMs: TimestampMs };
  role: ParticipantRole | null;
}

export interface ProtocolDefinition {
  id: string;
  version: string;
  title: string;
  sources: readonly { title: string; url: string }[];
  criteria: readonly {
    id: string;
    label: string;
    evidenceActionIds: readonly string[];
  }[];
}

export interface ScenarioDefinition {
  id: string;
  protocol: Pick<ProtocolDefinition, "id" | "version">;
  title: string;
  roles: readonly ParticipantRole[];
}

export interface DrillSession {
  id: string;
  scenarioId: string;
  source: "camera" | "video";
  startedAt: string;
  evidence: readonly ActionEvidence[];
  decisions: readonly InteractiveDecision[];
}

export interface AssessmentResult {
  sessionId: string;
  criteria: readonly {
    criterionId: string;
    outcome: "confirmed" | "missed" | "unable-to-verify";
    evidence: readonly ActionEvidence[];
    coverage: readonly ObservationCoverage[];
    rationale: string;
  }[];
}
