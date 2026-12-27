import { describe, expect, it } from "vitest";
import {
  advance,
  choose,
  currentStage,
  endEarly,
  opening,
  startScenario,
} from "../../src/scenario/engine";
import { SEIZURE_PROTOCOL } from "../../src/scenario/protocol";
import { SEIZURE_SCENARIO as scenario } from "../../src/scenario/seizure-first-aid";

const at = (timestampMs: number, segment = 1) => ({ timestampMs, segment });

function path(storyline: string) {
  let progress = startScenario(scenario, storyline, at(0));
  for (let time = 1; progress.status === "running"; time++)
    progress = advance(scenario, progress, at(time * 1000));
  return progress;
}

describe("scenario engine", () => {
  it("follows a different stage path for each storyline", () => {
    const stages = (storyline: string) =>
      path(storyline).visits.map(({ stageId }) => stageId);
    expect(stages("prolonged")).toEqual([
      "onset",
      "position",
      "five-minutes",
      "recovery",
      "alert",
    ]);
    expect(stages("brief")).toEqual(["onset", "position", "recovery", "alert"]);
    expect(stages("first-seizure")).toEqual(stages("brief"));
  });

  it("closes each stage exactly where the next begins and keeps simulated time separate", () => {
    const { visits, status } = path("prolonged");
    expect(status).toBe("completed");
    visits.slice(1).forEach((visit, index) => {
      expect(visits[index]!.end).toEqual(visit.start);
    });
    expect(visits.map(({ simulatedSec }) => simulatedSec)).toEqual([
      0, 40, 300, 390, 780,
    ]);
  });

  it("changes a scripted event when the call was already made", () => {
    let progress = startScenario(scenario, "prolonged", at(0));
    progress = choose(scenario, progress, "call-911", at(500));
    progress = advance(scenario, progress, at(1000));
    progress = advance(scenario, progress, at(2000));
    expect(
      opening(currentStage(scenario, progress)!, progress).narration,
    ).toContain("already on the way");
  });

  it("ignores repeats, unoffered actions and input after the end", () => {
    const start = startScenario(scenario, "brief", at(0));
    const once = choose(scenario, start, "stay", at(10));
    expect(choose(scenario, once, "stay", at(20))).toBe(once);
    expect(choose(scenario, once, "offer-water", at(20))).toBe(once);
    const ended = endEarly(once);
    expect(choose(scenario, ended, "leave", at(30))).toBe(ended);
    expect(advance(scenario, ended, at(30))).toBe(ended);
    expect(ended.visits.at(-1)!.end).toBeNull();
    expect(() => startScenario(scenario, "unknown", at(0))).toThrow();
  });

  it("has consistent references across the scenario and protocol", () => {
    const stages = new Map(scenario.stages.map((stage) => [stage.id, stage]));
    for (const stage of scenario.stages)
      for (const id of stage.actionIds)
        expect(scenario.actions[id]).toBeTruthy();
    const sources = new Map(SEIZURE_PROTOCOL.sources.map((s) => [s.id, s]));
    for (const { rule, references } of SEIZURE_PROTOCOL.criteria) {
      expect(references.length).toBeGreaterThan(0);
      // Quotes may only come from sources whose text was read directly.
      for (const { sourceId } of references)
        expect(sources.get(sourceId)?.access).toBe("full-text");
      if (rule.kind === "unsupported") continue;
      const offered = rule.stageIds.flatMap((id) => stages.get(id)!.actionIds);
      if (rule.kind === "observe") continue;
      for (const id of rule.actionIds) expect(offered).toContain(id);
    }
    expect(SEIZURE_PROTOCOL.review.clinical).toBe("not-reviewed");
  });
});
