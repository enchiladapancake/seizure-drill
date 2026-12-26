import type {
  Landmark,
  ParticipantRole,
  ParticipantTrack,
  PoseFrame,
} from "../contracts";
import { distance, midpoint, torso, visible } from "./geometry";
import { observePosture, TemporalPosture } from "./posture";

const RETAIN_MS = 1100;
const UNMATCHED_COST = 0.95;
const AMBIGUITY_MARGIN = 0.12;
const MAX_TRACKS = 12;

interface Anchor {
  x: number;
  y: number;
  scale: number;
}

interface TrackState {
  track: ParticipantTrack;
  anchor: Anchor;
  vx: number;
  vy: number;
  temporal: TemporalPosture;
}

function anchorFor(
  landmarks: readonly Landmark[],
  aspect: number,
): Anchor | null {
  const body = torso(landmarks, aspect);
  if (!body || body.length < 0.025) return null;
  const { shoulders, hips, ls, rs } = body;
  return {
    ...midpoint(shoulders, hips),
    scale: Math.max(body.length, distance(ls, rs)),
  };
}

function cost(state: TrackState, anchor: Anchor, timestampMs: number) {
  const elapsed = Math.min(250, timestampMs - state.track.lastSeenMs);
  const prediction = {
    x: state.anchor.x + state.vx * elapsed,
    y: state.anchor.y + state.vy * elapsed,
  };
  const gate = Math.min(
    0.35,
    0.055 + Math.max(anchor.scale, state.anchor.scale) * 0.75,
  );
  const error = distance(prediction, anchor);
  const scaleError = Math.abs(Math.log(anchor.scale / state.anchor.scale));
  if (error > gate || scaleError > 1.2) return Infinity;
  return (error / gate) * 0.85 + scaleError * 0.16;
}

/** Enumerate the small assignment matrix and record the cheapest alternative for each detection. */
function match(costs: readonly number[][], trackCount: number) {
  const current = Array<number>(costs.length).fill(-1);
  const alternatives = costs.map(() =>
    Array<number>(trackCount + 1).fill(Infinity),
  );
  let best = current.slice();
  let bestCost = Infinity;

  function visit(row: number, used: number, total: number) {
    if (row === costs.length) {
      if (total < bestCost) {
        bestCost = total;
        best = current.slice();
      }
      current.forEach((index, detection) => {
        const options = alternatives[detection]!;
        options[index + 1] = Math.min(options[index + 1]!, total);
      });
      return;
    }
    current[row] = -1;
    visit(row + 1, used, total + UNMATCHED_COST);
    costs[row]!.forEach((value, index) => {
      const mask = 1 << index;
      if (!Number.isFinite(value) || used & mask) return;
      current[row] = index;
      visit(row + 1, used | mask, total + value);
    });
  }

  visit(0, 0, 0);
  const ambiguous = new Set<number>();
  const disputed = new Set<number>();
  alternatives.forEach((options, detection) => {
    const preferred = best[detection]!;
    options.forEach((value, option) => {
      const alternative = option - 1;
      if (alternative === preferred || value > bestCost + AMBIGUITY_MARGIN)
        return;
      ambiguous.add(detection);
      if (preferred >= 0) disputed.add(preferred);
      if (alternative >= 0) disputed.add(alternative);
    });
  });
  return { best, ambiguous, disputed };
}

export interface TrackingFrame {
  participants: readonly ParticipantTrack[];
  unassociated: readonly (readonly Landmark[])[];
}

export class ParticipantTracker {
  private states: TrackState[] = [];
  private nextId = 1;
  private lastTimestampMs = -Infinity;

  update(frame: PoseFrame): TrackingFrame {
    if (frame.timestampMs <= this.lastTimestampMs) this.states = [];
    this.lastTimestampMs = frame.timestampMs;
    const time = frame.timestampMs;
    const aspect = frame.width / frame.height;
    this.states = this.states.filter(
      ({ track }) => time - track.lastSeenMs <= RETAIN_MS,
    );
    const existing = this.states.slice();
    const detections = frame.detections.slice(0, 4);
    const anchors = detections.map(({ landmarks }) =>
      anchorFor(landmarks, aspect),
    );
    const { best, ambiguous, disputed } = match(
      anchors.map((anchor) =>
        existing.map((state) =>
          anchor ? cost(state, anchor, time) : Infinity,
        ),
      ),
      existing.length,
    );
    const seen = new Set<number>();
    const unassociated: (readonly Landmark[])[] = [];

    detections.forEach(({ landmarks }, index) => {
      const anchor = anchors[index];
      const assigned = best[index]!;
      if (!anchor || ambiguous.has(index) || disputed.has(assigned)) {
        unassociated.push(landmarks);
        return;
      }
      let state = existing[assigned];
      if (!state) {
        if (this.states.length >= MAX_TRACKS) {
          unassociated.push(landmarks);
          return;
        }
        state = {
          anchor,
          vx: 0,
          vy: 0,
          temporal: new TemporalPosture(),
          track: {
            id: this.nextId++,
            role: null,
            status: "tracking",
            lastSeenMs: time,
            landmarks: null,
            visibility: null,
            posture: { kind: "uncertain", reason: "accumulating-evidence" },
          },
        };
        this.states.push(state);
      } else {
        const elapsed = time - state.track.lastSeenMs;
        const velocityWeight =
          state.track.status === "tracking" && elapsed <= 250 ? 0.55 : 0;
        state.vx =
          velocityWeight * ((anchor.x - state.anchor.x) / elapsed) +
          0.35 * state.vx;
        state.vy =
          velocityWeight * ((anchor.y - state.anchor.y) / elapsed) +
          0.35 * state.vy;
      }

      state.anchor = anchor;
      seen.add(state.track.id);
      state.track = {
        ...state.track,
        status: "tracking",
        lastSeenMs: time,
        landmarks,
        visibility: landmarks.filter((point) => visible(point)).length / 33,
        posture: state.temporal.update(observePosture(landmarks, aspect), time),
      };
    });

    existing.forEach((state, index) => {
      if (seen.has(state.track.id)) return;
      const ambiguousIdentity = disputed.has(index);
      state.temporal.reset();
      state.track = {
        ...state.track,
        status: ambiguousIdentity ? "ambiguous" : "occluded",
        landmarks: null,
        visibility: null,
        posture: {
          kind: "uncertain",
          reason: ambiguousIdentity ? "identity-ambiguous" : "not-observed",
        },
      };
    });
    return { participants: this.participants(), unassociated };
  }

  assignRole(id: number, role: ParticipantRole | null) {
    const target = this.states.find(
      ({ track }) => track.id === id && track.status === "tracking",
    );
    if (!target) return this.participants();
    for (const state of this.states) {
      if (state === target) state.track = { ...state.track, role };
      else if (role && state.track.role === role)
        state.track = { ...state.track, role: null };
    }
    return this.participants();
  }

  reset() {
    this.states = [];
    this.lastTimestampMs = -Infinity;
  }

  private participants() {
    return this.states.map(({ track }) => track);
  }
}
