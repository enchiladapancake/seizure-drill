import type {
  Condition,
  DrillProgress,
  ScenarioDefinition,
  ScenarioStage,
  SessionTime,
} from "../contracts";

export function holds(
  condition: Condition | undefined,
  progress: Pick<DrillProgress, "storylineId" | "decisions">,
) {
  if (!condition) return true;
  const chosen = (id: string) =>
    progress.decisions.some(({ actionId }) => actionId === id);
  return (
    (!condition.storylines ||
      condition.storylines.includes(progress.storylineId)) &&
    (!condition.chosen || chosen(condition.chosen)) &&
    (!condition.notChosen || !chosen(condition.notChosen))
  );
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
        simulatedSec: opening(stage, progress).simulatedSec,
      },
    ],
  };
}

function leave(progress: DrillProgress, at: SessionTime): DrillProgress {
  return {
    ...progress,
    visits: progress.visits.map((visit) =>
      visit.end ? visit : { ...visit, end: at },
    ),
  };
}

export function opening(
  stage: ScenarioStage,
  progress: Pick<DrillProgress, "storylineId" | "decisions">,
) {
  const match = stage.openings.find(({ when }) => holds(when, progress));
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
  at: SessionTime,
): DrillProgress {
  if (!scenario.storylines.some(({ id }) => id === storylineId))
    throw new Error("Unknown storyline " + storylineId);
  const progress: DrillProgress = {
    storylineId,
    status: "running",
    visits: [],
    decisions: [],
  };
  const first = scenario.stages.find(({ when }) => holds(when, progress));
  if (!first) throw new Error("No stage applies to " + storylineId);
  return enter(progress, first, at);
}

/** Records a choice. Choices outside the current stage and repeats within it are ignored. */
export function choose(
  scenario: ScenarioDefinition,
  progress: DrillProgress,
  actionId: string,
  at: SessionTime,
): DrillProgress {
  const stage = currentStage(scenario, progress);
  if (
    !stage?.actionIds.includes(actionId) ||
    progress.decisions.some(
      (decision) =>
        decision.stageId === stage.id && decision.actionId === actionId,
    )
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
        simulatedSec: progress.visits.at(-1)!.simulatedSec,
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
): DrillProgress {
  const stage = currentStage(scenario, progress);
  if (!stage) return progress;
  const left = leave(progress, at);
  const next = scenario.stages
    .slice(scenario.stages.indexOf(stage) + 1)
    .find(({ when }) => holds(when, left));
  return next ? enter(left, next, at) : { ...left, status: "completed" };
}

/** Leaves the current stage open-ended: its opportunity was never completed. */
export function endEarly(progress: DrillProgress): DrillProgress {
  return progress.status === "running"
    ? { ...progress, status: "ended-early" }
    : progress;
}
