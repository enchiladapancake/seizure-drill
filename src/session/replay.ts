import type {
  DrillSession,
  ScenarioDefinition,
  SessionRecording,
} from "../contracts";

type Clock = Pick<SessionRecording, "startMs">;

export function toVideoSeconds(recording: Clock, sourceMs: number) {
  return Math.max(0, (sourceMs - recording.startMs) / 1000);
}

export function toSourceMs(recording: Clock, videoSeconds: number) {
  return recording.startMs + videoSeconds * 1000;
}

/** Everything the session recorded at one source time. */
export function momentAt(
  session: DrillSession,
  scenario: ScenarioDefinition,
  sourceMs: number,
) {
  const visit = session.progress.visits.findLast(
    ({ start }) => start.timestampMs <= sourceMs,
  );
  return {
    stage: scenario.stages.find(({ id }) => id === visit?.stageId) ?? null,
    readings: session.evidence.filter(
      ({ time }) => time.startMs <= sourceMs && sourceMs <= time.endMs,
    ),
  };
}
