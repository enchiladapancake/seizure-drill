/** All timestamps use milliseconds on the source timeline, within one continuity segment. */
export type TimestampMs = number;
export type ParticipantRole = "simulated-person" | "responder";
export type Posture = "standing" | "supine" | "side-lying";
export type Uncertainty =
  | "insufficient-landmarks"
  | "unresolved-orientation"
  | "accumulating-evidence"
  | "identity-ambiguous"
  | "not-observed";

export type PostureEvidence =
  | {
      kind: "observed";
      posture: Posture;
      sinceMs: TimestampMs;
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
  role: ParticipantRole | null;
  status: "tracking" | "occluded" | "ambiguous";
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

export interface ActionEvidence {
  actionId: string;
  participantId: number;
  time: SessionTimeRange;
  state: "observed" | "uncertain";
  observation: string;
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
}

export interface AssessmentResult {
  sessionId: string;
  criteria: readonly {
    criterionId: string;
    outcome: "confirmed" | "missed" | "unable-to-verify";
    evidence: readonly ActionEvidence[];
    rationale: string;
  }[];
}
