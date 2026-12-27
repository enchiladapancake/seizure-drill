import type {
  ActionEvidence,
  ActionPlan,
  DrillProgress,
  DrillSession,
  ParticipantRole,
  ProtocolDefinition,
  RoleConfirmation,
  ScenarioDefinition,
  SessionTime,
} from "../contracts";
import {
  DEFAULT_SETTINGS,
  initialLabState,
  LabController,
} from "../media/lab-controller";
import type { LabState } from "../media/lab-controller";
import { ACTION_RULE_VERSION, SUSTAINED_MS } from "../recognition/actions";
import { POSTURE_RULE_VERSION } from "../recognition/posture";
import {
  advance,
  awaitedCue,
  choose,
  endEarly,
  skipAhead,
  startScenario,
  tick,
} from "../scenario/engine";
import { EvidenceCollector } from "./evidence";
import { SessionRecorder } from "./recorder";

/** Bounds camera time and recording memory when a rehearsal is left running. */
export const MAX_SESSION_MS = 15 * 60_000;

export interface DrillState {
  lab: LabState;
  progress: DrillProgress | null;
  startMs: number;
  now: SessionTime;
  /** Live reading for the change the story is waiting to see. */
  watching: { change?: ActionEvidence; posture?: ActionEvidence } | null;
  recording: "off" | "on" | "failed";
}

export function initialDrillState(): DrillState {
  return {
    lab: initialLabState(),
    progress: null,
    startMs: 0,
    now: { segment: 0, timestampMs: 0 },
    watching: null,
    recording: "off",
  };
}

/** Runs one rehearsal at a time on top of the shared camera and tracking pipeline. */
export class DrillController {
  private readonly lab: LabController;
  private state = initialDrillState();
  private collector: EvidenceCollector | null = null;
  private recorder: SessionRecorder | null = null;
  private roles: RoleConfirmation[] = [];
  private now: SessionTime = { segment: 0, timestampMs: 0 };
  private lastFrameMs: number | null = null;
  private startedAt = "";
  private disposed = false;

  constructor(
    private readonly video: HTMLVideoElement,
    private readonly scenario: ScenarioDefinition,
    private readonly protocol: ProtocolDefinition,
    private readonly onState: (state: DrillState) => void,
    private readonly onSession: (session: DrillSession) => void,
  ) {
    this.lab = new LabController(video, this.onLab);
  }

  openCamera() {
    if (!this.state.progress) void this.lab.open({ kind: "camera" });
  }

  retryModel() {
    this.lab.retry();
  }

  assignRole(participantId: number, role: ParticipantRole) {
    this.lab.assignRole(participantId, role);
    const accepted = this.state.lab.tracking.participants.some(
      (track) => track.id === participantId && track.role === role,
    );
    if (accepted)
      this.roles.push({ participantId, role, time: this.readClock() });
  }

  begin(storylineId: string, plan: ActionPlan, record: boolean) {
    const stream = this.lab.cameraStream;
    if (this.state.progress || !stream || this.state.lab.phase === "opening")
      return;
    const at = this.readClock();
    this.startedAt = new Date().toISOString();
    this.collector = new EvidenceCollector({
      provider: "mediapipe-pose-landmarker",
      model: DEFAULT_SETTINGS.model,
      modelVersion: "float16/1",
      ruleVersion: POSTURE_RULE_VERSION + " + " + ACTION_RULE_VERSION,
    });
    this.patch({
      progress: startScenario(this.scenario, storylineId, plan, at),
      startMs: at.timestampMs,
      now: at,
      recording: record ? "on" : "off",
    });
    if (record) {
      this.recorder = new SessionRecorder(
        () => this.readClock().timestampMs,
        () => this.patch({ recording: "failed" }),
      );
      this.recorder.start(stream);
    }
  }

  choose(actionId: string) {
    const { progress } = this.state;
    if (progress)
      this.patch({
        progress: choose(this.scenario, progress, actionId, this.readClock()),
      });
  }

  advance() {
    const { progress } = this.state;
    if (!progress) return;
    const next = advance(this.scenario, progress, this.readClock());
    this.patch({ progress: next });
    if (next.status === "completed") void this.finish(null);
  }

  skipAhead() {
    const { progress } = this.state;
    if (progress)
      this.patch({
        progress: skipAhead(this.scenario, progress, this.readClock()),
      });
  }

  /** Ends the rehearsal and keeps what was collected for review. */
  end(reason = "You ended the rehearsal early.") {
    void this.finish(reason);
  }

  dispose() {
    this.disposed = true;
    this.recorder?.discard();
    this.lab.dispose();
  }

  private readonly onLab = (lab: LabState) => {
    const running = this.collector !== null;
    this.patch({ lab });
    if (lab.source) this.readClock();
    if (!running) return;
    if (!lab.source) {
      void this.finish("The camera stopped during the rehearsal.");
      return;
    }
    if (lab.frameMs !== null && lab.frameMs !== this.lastFrameMs) {
      this.collector?.observe(
        {
          timestampMs: lab.frameMs,
          aspect: lab.width / lab.height,
          participants: lab.tracking.participants,
        },
        lab.segment,
      );
    }
    this.lastFrameMs = lab.frameMs;
    this.moveStory();
    if (this.now.timestampMs - this.state.startMs > MAX_SESSION_MS)
      void this.finish("The rehearsal reached the 15 minute limit.");
  };

  /** Lets the clock and the camera move the story on. */
  private moveStory() {
    const { collector, scenario } = this;
    if (!collector || !this.state.progress) return;
    const now = this.readClock();
    let progress = tick(scenario, this.state.progress, now);
    const cue = awaitedCue(scenario, progress);
    const change = cue ? collector.current(cue) : undefined;
    if (
      change?.state === "observed" &&
      change.time.endMs - change.time.startMs >= SUSTAINED_MS
    )
      progress = advance(scenario, progress, now, "camera");
    this.patch({
      progress,
      now,
      watching: awaitedCue(scenario, progress)
        ? { change, posture: collector.current("side-lying") }
        : null,
    });
  }

  /** The source clock drops to zero when the camera closes, so keep the last reading. */
  private readClock(): SessionTime {
    if (this.state.lab.source)
      this.now = {
        segment: this.state.lab.segment,
        timestampMs: Math.max(
          this.now.timestampMs,
          this.video.currentTime * 1000,
        ),
      };
    return this.now;
  }

  private async finish(interruption: string | null) {
    const { collector, recorder, scenario, protocol } = this;
    const { progress, startMs } = this.state;
    if (!collector || !progress) return;
    this.collector = null;
    this.recorder = null;
    const endMs = this.readClock().timestampMs;
    const recording = (await recorder?.stop(endMs)) ?? null;
    this.lab.stop();
    if (this.disposed) return;
    this.onSession({
      id: crypto.randomUUID(),
      scenario: { id: scenario.id, version: scenario.version },
      protocol: { id: protocol.id, version: protocol.version },
      source: "camera",
      startedAt: this.startedAt,
      startMs,
      endMs,
      interruption,
      progress: endEarly(progress),
      roleConfirmations: this.roles,
      evidence: collector.finish(),
      recording,
    });
  }

  private patch(changes: Partial<DrillState>) {
    this.state = { ...this.state, ...changes };
    if (!this.disposed) this.onState(this.state);
  }
}
