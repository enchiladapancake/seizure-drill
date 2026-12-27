import type {
  ActionPlan,
  Condition,
  DrillProgress,
  ScenarioDefinition,
  ScenarioStage,
  SessionTime,
  StageVisit,
} from "../contracts";

/** Leaves time to act when someone reaches the last shaking stage late. */
const MIN_SHAKING_STAGE_MS = 10_000;
const SKIP_SEC = 60;
/** A skip stops this far short of a key moment, so it still has to be noticed. */
const SKIP_MARGIN_SEC = 10;

/** Real time since the start plus skipped time. */
export function storySecAt(
  progress: Pick<DrillProgress, "visits" | "skippedSec">,
  timestampMs: number,
) {
  const start = progress.visits[0]?.start.timestampMs ?? timestampMs;
  return (timestampMs - start) / 1000 + progress.skippedSec;
}

/** When the shaking stopped in the story, or when the script plans to stop it. */
export function shakingStopsSec(
  scenario: ScenarioDefinition,
  progress: DrillProgress,
) {
  const index = progress.visits.findIndex(
    ({ stageId }) =>
      scenario.stages.find(({ id }) => id === stageId)?.endsWithShaking,
  );
  const after = index < 0 ? undefined : progress.visits[index + 1];
  return (
    after?.storySec ??
    scenario.storylines
      .find(({ id }) => id === progress.storylineId)!
      .shakingStopsSec(progress.plan)
  );
}

export function holds(
  condition: Condition | undefined,
  scenario: ScenarioDefinition,
  progress: DrillProgress,
) {
  if (!condition) return true;
  const chosen = (id: string) =>
    progress.decisions.some(({ actionId }) => actionId === id);
  return (
    (!condition.storylines ||
      condition.storylines.includes(progress.storylineId)) &&
    (!condition.chosen || chosen(condition.chosen)) &&
    (!condition.notChosen || !chosen(condition.notChosen)) &&
    (!condition.callDue ||
      shakingStopsSec(scenario, progress) > progress.plan.callAfterMin * 60)
  );
}

/** Puts the user's own contact into scripted text. */
export function fill(text: string, { contact }: ActionPlan) {
  return text.replaceAll("{contact}", () => contact);
}

function enter(
  progress: DrillProgress,
  stage: ScenarioStage,
  at: SessionTime,
): DrillProgress {
  return {
    ...progress,
    visits: [
      ...progress.visits,
      {
        stageId: stage.id,
        start: at,
        end: null,
        endedBy: null,
        storySec: storySecAt(progress, at.timestampMs),
      },
    ],
  };
}

export function opening(
  stage: ScenarioStage,
  scenario: ScenarioDefinition,
  progress: DrillProgress,
) {
  const match = stage.openings.find(({ when }) =>
    holds(when, scenario, progress),
  );
  if (!match) throw new Error("No opening applies to stage " + stage.id);
  return match;
}

export function currentStage(
  scenario: ScenarioDefinition,
  progress: DrillProgress,
) {
  if (progress.status !== "running") return null;
  const id = progress.visits.at(-1)?.stageId;
  return scenario.stages.find((stage) => stage.id === id) ?? null;
}

export function startScenario(
  scenario: ScenarioDefinition,
  storylineId: string,
  plan: ActionPlan,
  at: SessionTime,
): DrillProgress {
  if (!scenario.storylines.some(({ id }) => id === storylineId))
    throw new Error("Unknown storyline " + storylineId);
  if (
    !Number.isInteger(plan.callAfterMin) ||
    plan.callAfterMin < 0 ||
    plan.callAfterMin > 5 ||
    !plan.contact.trim()
  )
    throw new Error("The action plan is incomplete.");
  const progress: DrillProgress = {
    storylineId,
    plan,
    skippedSec: 0,
    status: "running",
    visits: [],
    decisions: [],
  };
  const first = scenario.stages.find(({ when }) =>
    holds(when, scenario, progress),
  );
  if (!first) throw new Error("No stage applies to " + storylineId);
  return enter(progress, first, at);
}

/** Records a choice once. Choices outside the current stage are ignored. */
export function choose(
  scenario: ScenarioDefinition,
  progress: DrillProgress,
  actionId: string,
  at: SessionTime,
): DrillProgress {
  const stage = currentStage(scenario, progress);
  if (
    !stage?.actionIds.includes(actionId) ||
    progress.decisions.some((decision) => decision.actionId === actionId)
  )
    return progress;
  return {
    ...progress,
    decisions: [
      ...progress.decisions,
      {
        stageId: stage.id,
        actionId,
        time: at,
        storySec: storySecAt(progress, at.timestampMs),
        role: "responder",
      },
    ],
  };
}

/** Moves to the next stage whose condition holds, or completes the scenario. */
export function advance(
  scenario: ScenarioDefinition,
  progress: DrillProgress,
  at: SessionTime,
  endedBy: NonNullable<StageVisit["endedBy"]> = "user",
): DrillProgress {
  const stage = currentStage(scenario, progress);
  if (!stage) return progress;
  const left: DrillProgress = {
    ...progress,
    visits: progress.visits.map((visit) =>
      visit.end ? visit : { ...visit, end: at, endedBy },
    ),
  };
  const next = scenario.stages
    .slice(scenario.stages.indexOf(stage) + 1)
    .find(({ when }) => holds(when, scenario, left));
  return next ? enter(left, next, at) : { ...left, status: "completed" };
}

/** The behavior the camera is waiting for, once its choice has been made. */
export function awaitedCue(
  scenario: ScenarioDefinition,
  progress: DrillProgress,
) {
  const cue = currentStage(scenario, progress)?.cue;
  return cue &&
    progress.decisions.some(({ actionId }) => actionId === cue.afterChoosing)
    ? cue.evidenceActionId
    : null;
}

/** Stops the shaking when the story clock reaches the scripted moment. */
export function tick(
  scenario: ScenarioDefinition,
  progress: DrillProgress,
  at: SessionTime,
): DrillProgress {
  const stage = currentStage(scenario, progress);
  if (
    !stage?.endsWithShaking ||
    storySecAt(progress, at.timestampMs) <
      shakingStopsSec(scenario, progress) ||
    at.timestampMs - progress.visits.at(-1)!.start.timestampMs <
      MIN_SHAKING_STAGE_MS
  )
    return progress;
  return advance(scenario, progress, at, "clock");
}

/** Seconds the skip control would jump now. Zero when a key moment is close. */
export function skippableSec(
  scenario: ScenarioDefinition,
  progress: DrillProgress,
  at: SessionTime,
) {
  if (!currentStage(scenario, progress)?.endsWithShaking) return 0;
  const now = storySecAt(progress, at.timestampMs);
  const next = Math.min(
    ...[
      progress.plan.callAfterMin * 60,
      shakingStopsSec(scenario, progress),
    ].filter((moment) => moment > now),
  );
  return Number.isFinite(next)
    ? Math.min(SKIP_SEC, Math.max(0, next - SKIP_MARGIN_SEC - now))
    : 0;
}

export function skipAhead(
  scenario: ScenarioDefinition,
  progress: DrillProgress,
  at: SessionTime,
): DrillProgress {
  const seconds = skippableSec(scenario, progress, at);
  return seconds
    ? { ...progress, skippedSec: progress.skippedSec + seconds }
    : progress;
}

/** Leaves the current stage open-ended: its opportunity was never completed. */
export function endEarly(progress: DrillProgress): DrillProgress {
  return progress.status === "running"
    ? { ...progress, status: "ended-early" }
    : progress;
}
