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
  /** Tracking segment at the start of the range. */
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

export interface RawPoseObservation {
  frame: PoseFrame;
  provenance: Extract<EvidenceProvenance, { kind: "pose-model" }>;
}

/**
 * One unbroken interval with the same reading. "absent" means the participant was
 * readable and the behavior was not seen. "ambiguous" and "unavailable" are gaps.
 */
export type ActionEvidence = {
  actionId: string;
  time: SessionTimeRange;
  samples: number;
  provenance: readonly EvidenceProvenance[];
} & ActionReading;

export type ActionReading =
  | {
      state: "observed" | "absent";
      participantId: number;
      observation: string;
    }
  | { state: "ambiguous" | "unavailable"; reason: Uncertainty };

export interface SessionTime {
  segment: number;
  timestampMs: TimestampMs;
}

export interface InteractiveDecision {
  stageId: string;
  actionId: string;
  time: SessionTime;
  /** Position on the story's clock: real elapsed time plus anything skipped. */
  storySec: number;
  /** The role the choice was entered for. The app cannot tell who used the screen. */
  role: ParticipantRole;
}

export interface RoleConfirmation {
  participantId: number;
  role: ParticipantRole;
  time: SessionTime;
}

export interface ProtocolSource {
  id: string;
  publisher: string;
  title: string;
  url: string;
  /** Date printed by the publisher, or a note that none is shown. */
  published: string;
  /** "full-text" means the quoted text was read directly. "excerpts" means the page itself was not opened and still needs a manual check. */
  access: "full-text" | "excerpts";
  accessNote?: string;
}

export type CriterionRule =
  | {
      /** Starting a real timer. The rationale compares it with the shaking. */
      kind: "timer";
      startId: string;
      stopId: string;
      stageIds: readonly string[];
    }
  | {
      kind: "choose";
      /** The user's action plan sets when this is due. */
      dueByPlan?: true;
      /** Any one of these satisfies the criterion. */
      actionIds: readonly string[];
      /** Choosing any of these contradicts it. */
      contradictedBy?: readonly string[];
      stageIds: readonly string[];
    }
  | { kind: "avoid"; actionIds: readonly string[]; stageIds: readonly string[] }
  | {
      kind: "observe";
      actionId: string;
      /** "once" needs one sustained interval. "throughout" needs most of the readable time. */
      extent: "once" | "throughout";
      /** Set when not seeing it proves nothing, so it can never be missed. */
      neverMissed?: true;
      stageIds: readonly string[];
    }
  | { kind: "unsupported"; reason: string };

export interface ProtocolCriterion {
  id: string;
  label: string;
  when?: Condition;
  rule: CriterionRule;
  references: readonly { sourceId: string; quote: string }[];
}

export interface ProtocolDefinition {
  id: string;
  version: string;
  title: string;
  review: {
    clinical: "not-reviewed" | "reviewed";
    sourcesCheckedOn: string;
    note: string;
  };
  sources: readonly ProtocolSource[];
  criteria: readonly ProtocolCriterion[];
}

/** Every stated clause must hold. An empty condition always holds. */
export interface Condition {
  storylines?: readonly string[];
  chosen?: string;
  notChosen?: string;
  /** Holds when the shaking lasts past the call time in the action plan. */
  callDue?: true;
}

/** Entered and confirmed by the user. The app never suggests or checks its content. */
export interface ActionPlan {
  /** Whole minutes of shaking before calling 911. Zero means straight away. */
  callAfterMin: number;
  contact: string;
}

export interface ScenarioStage {
  id: string;
  title: string;
  when?: Condition;
  /** The first entry whose condition holds is used. */
  openings: readonly {
    when?: Condition;
    narration: string;
  }[];
  /** The camera can end this stage by seeing the behavior after the choice is made. */
  cue?: { afterChoosing: string; evidenceActionId: string };
  /** Ends by itself when the shaking stops. */
  endsWithShaking?: true;
  staging: Readonly<Record<ParticipantRole, string>>;
  actionIds: readonly string[];
}

export interface ScenarioDefinition {
  id: string;
  version: string;
  protocol: Pick<ProtocolDefinition, "id" | "version">;
  title: string;
  summary: string;
  storylines: readonly {
    id: string;
    title: string;
    description: string;
    shakingStopsSec: (plan: ActionPlan) => number;
  }[];
  actions: Readonly<Record<string, string>>;
  stages: readonly ScenarioStage[];
}

export interface StageVisit {
  stageId: string;
  start: SessionTime;
  end: SessionTime | null;
  /** What ended the stage. */
  endedBy: "user" | "camera" | "clock" | null;
  /** Story clock at the start of the stage. */
  storySec: number;
}

export interface DrillProgress {
  storylineId: string;
  plan: ActionPlan;
  /** Story time jumped over with the skip control. */
  skippedSec: number;
  status: "running" | "completed" | "ended-early";
  visits: readonly StageVisit[];
  decisions: readonly InteractiveDecision[];
}

export interface SessionRecording {
  blob: Blob;
  /** Source time of the first recorded frame. */
  startMs: TimestampMs;
  endMs: TimestampMs;
}

export interface DrillSession {
  id: string;
  scenario: Pick<ScenarioDefinition, "id" | "version">;
  protocol: Pick<ProtocolDefinition, "id" | "version">;
  source: "camera";
  startedAt: string;
  startMs: TimestampMs;
  endMs: TimestampMs;
  /** Why the session stopped before the story finished, when it did. */
  interruption: string | null;
  progress: DrillProgress;
  roleConfirmations: readonly RoleConfirmation[];
  evidence: readonly ActionEvidence[];
  recording: SessionRecording | null;
}

export interface CoverageSummary {
  windowMs: number;
  readableMs: number;
  longestGapMs: number;
}

export type EvidenceBasis = "recorded-choice" | "experimental" | "unverified";

export interface CriterionResult {
  criterion: ProtocolCriterion;
  outcome: "confirmed" | "missed" | "unable-to-verify";
  basis: EvidenceBasis;
  rationale: string;
  /** Stage intervals in which the criterion could have been met. */
  windows: readonly SessionTimeRange[];
  coverage: CoverageSummary | null;
  decisions: readonly InteractiveDecision[];
  evidence: readonly ActionEvidence[];
}

export interface AssessmentResult {
  sessionId: string;
  rulesVersion: string;
  criteria: readonly CriterionResult[];
}
