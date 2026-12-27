import type {
  ActionEvidence,
  AssessmentResult,
  CoverageSummary,
  CriterionResult,
  CriterionRule,
  DrillSession,
  ProtocolCriterion,
  ProtocolDefinition,
  ScenarioDefinition,
  SessionTimeRange,
} from "../contracts";
import { SUSTAINED_MS } from "../recognition/actions";
import { UNCERTAINTY_LABELS } from "../recognition/labels";
import { fill, holds, shakingStopsSec } from "../scenario/engine";
import { formatTime } from "../time";

export const ASSESSMENT_RULES_VERSION = "2.0.0";

/** Starting values. Staged recordings still need to show that they are strict enough. */
const MIN_WINDOW_MS = 5000;
const MIN_COVERAGE = 0.8;
const MAX_GAP_MS = 2000;
const MOSTLY = 0.8;

type Verdict = Pick<
  CriterionResult,
  "outcome" | "rationale" | "coverage" | "decisions" | "evidence"
>;

const seconds = (ms: number) => (ms / 1000).toFixed(1) + " s";
const percent = (ratio: number) => Math.round(ratio * 100) + "%";

function clip(item: ActionEvidence, window: SessionTimeRange) {
  return {
    item,
    startMs: Math.max(item.time.startMs, window.startMs),
    endMs: Math.min(item.time.endMs, window.endMs),
  };
}

export function measureCoverage(
  evidence: readonly ActionEvidence[],
  windows: readonly SessionTimeRange[],
): CoverageSummary {
  let windowMs = 0;
  let readableMs = 0;
  let longestGapMs = 0;
  for (const window of windows) {
    windowMs += window.endMs - window.startMs;
    let reached = window.startMs;
    const readable = evidence
      .filter(({ state }) => state === "observed" || state === "absent")
      .map((item) => clip(item, window))
      .filter(({ startMs, endMs }) => endMs > startMs)
      .toSorted((a, b) => a.startMs - b.startMs);
    for (const { startMs, endMs } of readable) {
      longestGapMs = Math.max(longestGapMs, startMs - reached);
      readableMs += Math.max(0, endMs - Math.max(startMs, reached));
      reached = Math.max(reached, endMs);
    }
    longestGapMs = Math.max(longestGapMs, window.endMs - reached);
  }
  return { windowMs, readableMs, longestGapMs };
}

function mainObstacle(
  evidence: readonly ActionEvidence[],
  windows: readonly SessionTimeRange[],
) {
  const totals = new Map<string, number>();
  for (const window of windows)
    for (const item of evidence) {
      if (!("reason" in item)) continue;
      const { startMs, endMs } = clip(item, window);
      if (endMs <= startMs) continue;
      const label = UNCERTAINTY_LABELS[item.reason].toLowerCase();
      totals.set(label, (totals.get(label) ?? 0) + endMs - startMs);
    }
  return [...totals].toSorted((a, b) => b[1] - a[1])[0]?.[0];
}

function judgeTimer(
  rule: Extract<CriterionRule, { kind: "timer" }>,
  session: DrillSession,
  scenario: ScenarioDefinition,
  opportunityComplete: boolean,
): Verdict {
  const { progress } = session;
  const find = (id: string) =>
    progress.decisions.find(({ actionId }) => actionId === id);
  const start = find(rule.startId);
  const stop = find(rule.stopId);
  const base = { coverage: null, evidence: [] };
  if (!start)
    return {
      ...base,
      outcome: opportunityComplete ? "missed" : "unable-to-verify",
      decisions: [],
      rationale: opportunityComplete
        ? "The shaking stopped before you started the timer."
        : "The rehearsal ended before every chance to start the timer had passed.",
    };
  let rationale =
    "You started the timer " +
    formatTime(start.storySec) +
    " after the seizure began";
  rationale += stop
    ? " and stopped it at " + formatTime(stop.storySec - start.storySec) + "."
    : " and did not stop it.";
  if (opportunityComplete)
    rationale +=
      " The shaking lasted " +
      formatTime(shakingStopsSec(scenario, progress)) +
      ".";
  if (progress.skippedSec)
    rationale +=
      " You skipped " + formatTime(progress.skippedSec) + " of the wait.";
  return {
    ...base,
    outcome: "confirmed",
    decisions: stop ? [start, stop] : [start],
    rationale,
  };
}

function judgeChoice(
  rule: Extract<CriterionRule, { kind: "choose" | "avoid" }>,
  session: DrillSession,
  opportunityComplete: boolean,
): Verdict {
  const taken = session.progress.decisions.filter(({ actionId }) =>
    rule.actionIds.includes(actionId),
  );
  const base = { coverage: null, evidence: [] };
  const unfinished: Verdict = {
    ...base,
    outcome: "unable-to-verify",
    decisions: taken,
    rationale:
      "The rehearsal ended before every chance to make this choice had passed.",
  };
  if (rule.kind === "avoid") {
    if (taken.length)
      return {
        ...base,
        outcome: "missed",
        decisions: taken,
        rationale: "You chose an action the cited guidance says to avoid.",
      };
    return opportunityComplete
      ? {
          ...base,
          outcome: "confirmed",
          decisions: [],
          rationale:
            "The action was offered and you did not choose it at any point.",
        }
      : unfinished;
  }
  const contradicted = session.progress.decisions.filter(({ actionId }) =>
    rule.contradictedBy?.includes(actionId),
  );
  if (contradicted.length)
    return {
      ...base,
      outcome: "missed",
      decisions: contradicted,
      rationale: "You chose an action that conflicts with the cited guidance.",
    };
  const inTime = taken.filter(({ stageId }) => rule.stageIds.includes(stageId));
  if (inTime.length)
    return {
      ...base,
      outcome: "confirmed",
      decisions: inTime,
      rationale: rule.dueByPlan
        ? "You called at " +
          formatTime(inTime[0]!.storySec) +
          ". Your plan says " +
          formatTime(session.progress.plan.callAfterMin * 60) +
          ". Calling sooner is never counted against you."
        : "You made this choice while it applied. This records the decision, not how it was carried out.",
    };
  if (!opportunityComplete) return unfinished;
  return {
    ...base,
    outcome: "missed",
    decisions: taken,
    rationale: rule.dueByPlan
      ? "The shaking went past the " +
        formatTime(session.progress.plan.callAfterMin * 60) +
        " in your plan and stopped before you called."
      : taken.length
        ? "You made this choice after the point where the cited guidance calls for it."
        : "The choice was available and the story moved on without it.",
  };
}

function judgeObservation(
  rule: Extract<CriterionRule, { kind: "observe" }>,
  session: DrillSession,
  windows: readonly SessionTimeRange[],
  opportunityComplete: boolean,
): Verdict {
  const evidence = session.evidence.filter(
    (item) =>
      item.actionId === rule.actionId &&
      windows.some((window) => {
        const { startMs, endMs } = clip(item, window);
        return endMs > startMs;
      }),
  );
  const coverage = measureCoverage(evidence, windows);
  const ratio = coverage.windowMs ? coverage.readableMs / coverage.windowMs : 0;
  const base = { coverage, decisions: [], evidence };
  const observed = windows.flatMap((window) =>
    evidence
      .filter(({ state }) => state === "observed")
      .map((item) => clip(item, window))
      .filter(({ startMs, endMs }) => endMs > startMs),
  );
  const readable = evidence.flatMap((item) =>
    "participantId" in item ? [item] : [],
  );
  const clear =
    coverage.windowMs >= MIN_WINDOW_MS &&
    ratio >= MIN_COVERAGE &&
    coverage.longestGapMs <= MAX_GAP_MS;
  const sameIdentity =
    new Set(
      readable.map((item) => item.time.segment + ":" + item.participantId),
    ).size === 1;
  const readableText =
    "The camera had a usable reading for " +
    percent(ratio) +
    " of " +
    seconds(coverage.windowMs) +
    ".";

  if (rule.extent === "once") {
    const longest = Math.max(
      0,
      ...observed.map(({ startMs, endMs }) => endMs - startMs),
    );
    if (longest >= SUSTAINED_MS)
      return {
        ...base,
        outcome: "confirmed",
        rationale:
          "The experimental reading held for " +
          seconds(longest) +
          ". It shows a body position and says nothing about technique.",
      };
  }
  const observedMs = observed.reduce(
    (sum, { startMs, endMs }) => sum + endMs - startMs,
    0,
  );
  const share = coverage.readableMs ? observedMs / coverage.readableMs : 0;
  if (rule.extent === "throughout" && clear && share >= MOSTLY)
    return {
      ...base,
      outcome: "confirmed",
      rationale:
        readableText +
        " The experimental reading held for " +
        percent(share) +
        " of that time.",
    };
  const notSeen = rule.extent === "once" ? !observedMs : share <= 1 - MOSTLY;
  if (rule.neverMissed)
    return {
      ...base,
      outcome: "unable-to-verify",
      rationale:
        readableText +
        " It did not see the whole change, which can happen when it was hidden or too quick to read. This is not counted as missed.",
    };
  if (clear && notSeen && sameIdentity && opportunityComplete)
    return {
      ...base,
      outcome: "missed",
      rationale:
        readableText +
        " The experimental reading did not show this. Check the video before drawing a conclusion.",
    };

  const obstacle = mainObstacle(evidence, windows);
  let reason = readableText;
  if (!windows.length) reason = "The rehearsal ended before this part.";
  else if (!readable.length)
    reason = "The camera had no usable reading for this part.";
  else if (coverage.windowMs < MIN_WINDOW_MS)
    reason += " That stretch was too short to judge.";
  else if (!clear) reason += " That is not enough to judge.";
  else if (!sameIdentity)
    reason += " Tracking restarted or a role changed person partway through.";
  else if (!opportunityComplete)
    reason += " The rehearsal ended before this part finished.";
  else reason += " The reading was mixed.";
  if (obstacle && !clear) reason += " Most common obstacle: " + obstacle + ".";
  return { ...base, outcome: "unable-to-verify", rationale: reason };
}

function judge(
  criterion: ProtocolCriterion,
  session: DrillSession,
  scenario: ScenarioDefinition,
): CriterionResult {
  const { rule } = criterion;
  if (rule.kind === "unsupported")
    return {
      criterion,
      outcome: "unable-to-verify",
      basis: "unverified",
      rationale: rule.reason,
      windows: [],
      coverage: null,
      decisions: [],
      evidence: [],
    };
  const { progress } = session;
  const visits = progress.visits.filter(({ stageId }) =>
    rule.stageIds.includes(stageId),
  );
  const opportunityComplete = scenario.stages
    .filter(
      ({ id, when }) =>
        rule.stageIds.includes(id) && holds(when, scenario, progress),
    )
    .every(({ id }) =>
      visits.some(({ stageId, end }) => stageId === id && end),
    );
  const windows: SessionTimeRange[] = [];
  for (const { start, end } of visits) {
    const endMs = end?.timestampMs ?? session.endMs;
    const previous = windows.at(-1);
    // Join adjacent stages so a blind spot across the boundary counts as one gap.
    if (previous?.endMs === start.timestampMs) previous.endMs = endMs;
    else
      windows.push({
        startMs: start.timestampMs,
        endMs,
        segment: start.segment,
      });
  }
  const verdict =
    rule.kind === "observe"
      ? judgeObservation(rule, session, windows, opportunityComplete)
      : rule.kind === "timer"
        ? judgeTimer(rule, session, scenario, opportunityComplete)
        : judgeChoice(rule, session, opportunityComplete);
  return {
    criterion,
    basis: rule.kind === "observe" ? "experimental" : "recorded-choice",
    windows,
    ...verdict,
  };
}

/** Pure and deterministic: the same session and definitions always give the same result. */
export function assess(
  session: DrillSession,
  scenario: ScenarioDefinition,
  protocol: ProtocolDefinition,
): AssessmentResult {
  if (
    session.scenario.id !== scenario.id ||
    session.scenario.version !== scenario.version ||
    session.protocol.id !== protocol.id ||
    session.protocol.version !== protocol.version
  )
    throw new Error("The session was recorded with a different definition.");
  return {
    sessionId: session.id,
    rulesVersion: ASSESSMENT_RULES_VERSION,
    criteria: protocol.criteria
      .filter(({ when }) => holds(when, scenario, session.progress))
      .map((criterion) =>
        judge(
          {
            ...criterion,
            label: fill(criterion.label, session.progress.plan),
          },
          session,
          scenario,
        ),
      ),
  };
}
