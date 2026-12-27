import { describe, expect, it } from "vitest";
import type { DrillProgress } from "../../src/contracts";
import {
  advance,
  awaitedCue,
  choose,
  currentStage,
  endEarly,
  holds,
  opening,
  skipAhead,
  startScenario,
  storySecAt,
  tick,
} from "../../src/scenario/engine";
import { SEIZURE_PROTOCOL } from "../../src/scenario/protocol";
import { SEIZURE_SCENARIO as scenario } from "../../src/scenario/seizure-first-aid";

const at = (timestampMs: number, segment = 1) => ({ timestampMs, segment });
const plan = { callAfterMin: 5, contact: "Sam" };
const begin = (storyline: string, callAfterMin = 5) =>
  startScenario(scenario, storyline, { ...plan, callAfterMin }, at(1000));

/** Continues to the stage that waits for the shaking to stop, 2 s per stage. */
function reachShaking(storyline: string, callAfterMin = 5) {
  let progress = begin(storyline, callAfterMin);
  progress = advance(scenario, progress, at(3000));
  return advance(scenario, progress, at(5000));
}
const stageId = (progress: DrillProgress) =>
  currentStage(scenario, progress)?.id;

describe("scenario engine", () => {
  it("adds the side stage only after the side choice", () => {
    expect(stageId(reachShaking("brief"))).toBe("still-shaking");
    let progress = advance(scenario, begin("brief"), at(3000));
    progress = choose(scenario, progress, "side-position", at(3500));
    progress = advance(scenario, progress, at(5000), "camera");
    expect(stageId(progress)).toBe("on-side");
    expect(progress.visits.at(-2)).toMatchObject({
      end: progress.visits.at(-1)!.start,
      endedBy: "camera",
    });
  });

  it("waits for the camera only after the side choice", () => {
    let progress = advance(scenario, begin("brief"), at(3000));
    expect(awaitedCue(scenario, progress)).toBeNull();
    progress = choose(scenario, progress, "side-position", at(3500));
    expect(awaitedCue(scenario, progress)).toBe("back-to-side");
    progress = advance(scenario, progress, at(5000));
    expect(awaitedCue(scenario, progress)).toBeNull();
  });

  it("runs on real time and stops the shaking by itself", () => {
    const progress = reachShaking("brief");
    expect(storySecAt(progress, 61_000)).toBe(60);
    expect(tick(scenario, progress, at(120_900))).toBe(progress);
    const stopped = tick(scenario, progress, at(121_000));
    expect(stageId(stopped)).toBe("recovery");
    expect(stopped.visits.at(-2)!.endedBy).toBe("clock");
    expect(stopped.visits.at(-1)!.storySec).toBe(120);
  });

  it("follows the call time in the plan", () => {
    const stops = (storyline: string, minutes: number) => {
      const progress = reachShaking(storyline, minutes);
      for (let sec = 1; ; sec++)
        if (tick(scenario, progress, at(1000 + sec * 1000)) !== progress)
          return sec;
    };
    expect(stops("prolonged", 2)).toBe(180);
    expect(stops("prolonged", 5)).toBe(360);
    expect(stops("brief", 1)).toBe(30);
    expect(stops("first-seizure", 1)).toBe(120);
  });

  it("gives someone who arrives late time to act", () => {
    let progress = advance(scenario, begin("brief"), at(200_000));
    progress = advance(scenario, progress, at(300_000));
    expect(tick(scenario, progress, at(309_000))).toBe(progress);
    progress = tick(scenario, progress, at(310_000));
    expect(stageId(progress)).toBe("recovery");
    // The shaking outlasted a five-minute plan, so the call became due.
    expect(holds({ callDue: true }, scenario, progress)).toBe(true);
  });

  it("skips the wait but never past the moment that has to be noticed", () => {
    let progress = reachShaking("prolonged", 2);
    const now = at(11_000);
    const clock = () => storySecAt(progress, now.timestampMs);
    progress = skipAhead(scenario, progress, now);
    expect(clock()).toBe(70);
    progress = skipAhead(scenario, progress, now);
    expect(clock()).toBe(110);
    expect(skipAhead(scenario, progress, now)).toBe(progress);
    // A short seizure ends well before a five-minute plan.
    let brief = skipAhead(scenario, reachShaking("brief"), now);
    brief = skipAhead(scenario, brief, now);
    expect(storySecAt(brief, now.timestampMs)).toBe(110);
    const start = begin("brief");
    expect(skipAhead(scenario, start, now)).toBe(start);
  });

  it("changes a scripted event when the call was already made", () => {
    let progress = choose(scenario, begin("prolonged"), "call-911", at(1500));
    progress = advance(scenario, progress, at(3000));
    progress = advance(scenario, progress, at(5000));
    expect(
      opening(currentStage(scenario, progress)!, scenario, progress).narration,
    ).toContain("help is on the way");
  });

  it("ignores repeats, unoffered actions, input after the end and bad plans", () => {
    const start = begin("brief");
    const once = choose(scenario, start, "stay", at(1010));
    expect(choose(scenario, once, "stay", at(1020))).toBe(once);
    expect(choose(scenario, once, "offer-water", at(1020))).toBe(once);
    const ended = endEarly(once);
    expect(choose(scenario, ended, "leave", at(1030))).toBe(ended);
    expect(advance(scenario, ended, at(1030))).toBe(ended);
    expect(ended.visits.at(-1)!.end).toBeNull();
    expect(() => begin("unknown")).toThrow();
    for (const callAfterMin of [6, -1, 1.5, NaN])
      expect(() => begin("brief", callAfterMin)).toThrow("incomplete");
    expect(() =>
      startScenario(scenario, "brief", { ...plan, contact: " " }, at(0)),
    ).toThrow("incomplete");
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
      for (const id of rule.kind === "timer" ? [rule.startId] : rule.actionIds)
        expect(offered).toContain(id);
    }
    expect(SEIZURE_PROTOCOL.review.clinical).toBe("not-reviewed");
  });
});
