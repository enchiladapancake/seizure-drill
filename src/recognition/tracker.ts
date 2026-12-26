import type {
  Landmark,
  ParticipantRole,
  ParticipantTrack,
  PoseFrame,
} from "../contracts";
import { distance, JOINT, joint, midpoint, visible } from "./geometry";
import type { Point } from "./geometry";
import { DEFAULT_POSTURE, observePosture, TemporalPosture } from "./posture";
import type { PostureSettings } from "./posture";
import { match } from "./assignment";

const RETAIN_MS = 1100;
const UNMATCHED_COST = 0.95;
const AMBIGUITY_MARGIN = 0.12;
const MAX_TRACKS = 12;
const MAX_CONTINUITY_GAP_MS = 600;
const MAX_MISSING_RECOVERY_MS = 250;
const TORSO_JOINTS = [
  JOINT.leftShoulder,
  JOINT.rightShoulder,
  JOINT.leftHip,
  JOINT.rightHip,
];

interface Anchor {
  x: number;
  y: number;
  scale: number;
}

interface Geometry {
  joints: readonly (Point | null)[];
  anchor: Anchor | null;
}

interface TrackState {
  track: ParticipantTrack;
  anchor: Anchor;
  vx: number;
  vy: number;
  temporal: TemporalPosture;
  reference: Geometry;
  selectedRole: ParticipantRole | null;
  reconfirm: boolean;
  lastCertainMs: number;
  clearFrames: number;
}

function geometryFor(landmarks: readonly Landmark[], aspect: number): Geometry {
  const joints = TORSO_JOINTS.map((index) => joint(landmarks, index, aspect));
  const [ls, rs, lh, rh] = joints;
  if (!ls || !rs || !lh || !rh) return { joints, anchor: null };
  const shoulders = midpoint(ls, rs);
  const hips = midpoint(lh, rh);
  const length = distance(shoulders, hips);
  return {
    joints,
    anchor:
      length >= 0.025
        ? {
            ...midpoint(shoulders, hips),
            scale: Math.max(length, distance(ls, rs)),
          }
        : null,
  };
}

/** Torso point for geometric benchmark matching, even when identity cannot be associated. */
export function detectionCenter(
  landmarks: readonly Landmark[],
  aspect: number,
) {
  const geometry = geometryFor(landmarks, aspect);
  const points = geometry.joints.filter(
    (point): point is Point => point !== null,
  );
  if (!points.length) return null;
  return {
    x: points.reduce((sum, point) => sum + point.x / aspect, 0) / points.length,
    y: points.reduce((sum, point) => sum + point.y, 0) / points.length,
  };
}

function anchorForTrack(state: TrackState, geometry: Geometry, time: number) {
  if (geometry.anchor) return geometry.anchor;
  const joints = geometry.joints;
  const sameSide = (joints[0] && joints[2]) || (joints[1] && joints[3]);
  if (
    !sameSide ||
    state.clearFrames < 1 ||
    time - state.lastCertainMs > MAX_CONTINUITY_GAP_MS
  )
    return null;
  const reference = state.reference.anchor!;
  const shifts = joints.flatMap((point, index) => {
    const prior = state.reference.joints[index];
    return point && prior
      ? [{ x: point.x - prior.x, y: point.y - prior.y }]
      : [];
  });
  const dx = shifts.reduce((sum, point) => sum + point.x, 0) / shifts.length;
  const dy = shifts.reduce((sum, point) => sum + point.y, 0) / shifts.length;
  if (
    shifts.some(
      (shift) => distance(shift, { x: dx, y: dy }) > reference.scale * 0.4,
    )
  )
    return null;
  return { x: reference.x + dx, y: reference.y + dy, scale: reference.scale };
}

function predicted(state: TrackState, timestampMs: number) {
  const elapsed = Math.min(250, timestampMs - state.track.lastSeenMs);
  return {
    x: state.anchor.x + state.vx * elapsed,
    y: state.anchor.y + state.vy * elapsed,
  };
}

function cost(
  state: TrackState,
  anchor: Anchor,
  timestampMs: number,
  partial: boolean,
) {
  const prediction = predicted(state, timestampMs);
  const gate = Math.min(
    0.35,
    0.055 + Math.max(anchor.scale, state.anchor.scale) * 0.75,
  );
  const error = distance(prediction, anchor);
  const scaleError = Math.abs(Math.log(anchor.scale / state.anchor.scale));
  if (error > gate * (partial ? 0.65 : 1) || scaleError > 1.2) return Infinity;
  return (error / gate) * 0.85 + scaleError * 0.16 + (partial ? 0.15 : 0);
}

export interface TrackingFrame {
  participants: readonly ParticipantTrack[];
  unassociated: readonly (readonly Landmark[])[];
  /** Indexed within this frame only. Null means no track association. */
  detectionTrackIds: readonly (number | null)[];
}

export class ParticipantTracker {
  private states: TrackState[] = [];
  private nextId = 1;
  private lastTimestampMs = -Infinity;
  private postureSettings: Readonly<PostureSettings> = DEFAULT_POSTURE;

  configurePosture(settings: Readonly<PostureSettings>) {
    this.postureSettings = settings;
    for (const state of this.states) {
      state.temporal = new TemporalPosture(settings);
      if (
        state.track.status === "tracking" &&
        state.track.identity === "continuous"
      ) {
        state.track = {
          ...state.track,
          posture: { kind: "uncertain", reason: "accumulating-evidence" },
        };
      }
    }
    return this.participants();
  }

  update(frame: PoseFrame, currentSourceMs = frame.timestampMs): TrackingFrame {
    if (
      !Number.isFinite(frame.timestampMs) ||
      frame.timestampMs <= this.lastTimestampMs
    ) {
      return {
        participants: this.participants(),
        unassociated: [],
        detectionTrackIds: [],
      };
    }
    this.lastTimestampMs = frame.timestampMs;
    const time = frame.timestampMs;
    const aspect = frame.width / frame.height;
    this.states = this.states.filter(
      ({ track }) => time - track.lastSeenMs <= RETAIN_MS,
    );
    const existing = this.states.slice();
    const detections = frame.detections.slice(0, 4);
    const geometries = detections.map(({ landmarks }) =>
      geometryFor(landmarks, aspect),
    );
    const anchors = geometries.map((geometry) =>
      existing.map((state) => anchorForTrack(state, geometry, time)),
    );
    const costs = anchors.map((row, index) =>
      row.map((anchor, track) =>
        anchor
          ? cost(existing[track]!, anchor, time, !geometries[index]!.anchor)
          : Infinity,
      ),
    );
    const { best, ambiguous, disputed } = match(
      costs,
      existing.length,
      UNMATCHED_COST,
      AMBIGUITY_MARGIN,
    );
    const crowded = new Set<number>();
    costs.forEach((row, index) => {
      const assigned = best[index]!;
      if (assigned < 0) return;
      const center = anchors[index]![assigned]!;
      row.forEach((value, alternative) => {
        if (alternative === assigned || value >= UNMATCHED_COST) return;
        const other = existing[alternative]!;
        if (
          distance(center, predicted(other, time)) >
          Math.max(center.scale, other.anchor.scale) * 0.8
        )
          return;
        crowded.add(assigned);
        crowded.add(alternative);
        if (!geometries[index]!.anchor) {
          ambiguous.add(index);
          disputed.add(assigned);
          disputed.add(alternative);
        }
      });
    });
    const seen = new Set<number>();
    const unassociated: (readonly Landmark[])[] = [];
    const detectionTrackIds = Array<number | null>(detections.length).fill(
      null,
    );
    const fresh = currentSourceMs - time <= this.postureSettings.freshnessMs;

    detections.forEach(({ landmarks }, index) => {
      const geometry = geometries[index]!;
      const assigned = best[index]!;
      const anchor = assigned < 0 ? geometry.anchor : anchors[index]![assigned];
      if (!anchor || ambiguous.has(index) || disputed.has(assigned)) {
        unassociated.push(landmarks);
        return;
      }
      let state = existing[assigned];
      if (!state) {
        if (this.states.length >= MAX_TRACKS || !geometry.anchor) {
          unassociated.push(landmarks);
          return;
        }
        state = {
          anchor,
          vx: 0,
          vy: 0,
          temporal: new TemporalPosture(this.postureSettings),
          reference: geometry,
          selectedRole: null,
          reconfirm: false,
          lastCertainMs: time,
          clearFrames: 2,
          track: {
            id: this.nextId++,
            role: null,
            roleConfirmationRequired: false,
            identity: "continuous",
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
          geometry.anchor && state.track.status === "tracking" && elapsed <= 250
            ? 0.55
            : 0;
        state.vx =
          velocityWeight * ((anchor.x - state.anchor.x) / elapsed) +
          0.35 * state.vx;
        state.vy =
          velocityWeight * ((anchor.y - state.anchor.y) / elapsed) +
          0.35 * state.vy;
      }

      state.anchor = anchor;
      const risky = crowded.has(assigned);
      const uncertainReturn =
        state.track.status === "occluded" &&
        (time - state.track.lastSeenMs > MAX_MISSING_RECOVERY_MS ||
          (costs[index]?.[assigned] ?? Infinity) > 0.4);
      if (
        risky ||
        uncertainReturn ||
        time - state.lastCertainMs > MAX_CONTINUITY_GAP_MS
      )
        state.reconfirm = true;
      if (geometry.anchor && !risky && fresh) {
        state.reference = geometry;
        state.clearFrames = Math.min(2, state.clearFrames + 1);
      } else if (risky) {
        state.clearFrames = 0;
      }
      const continuous =
        !!geometry.anchor && fresh && !risky && state.clearFrames >= 2;
      if (continuous) state.lastCertainMs = time;
      const posture = continuous
        ? state.temporal.update(
            observePosture(landmarks, aspect, this.postureSettings),
            time,
            currentSourceMs,
          )
        : {
            kind: "uncertain" as const,
            reason: fresh
              ? ("identity-unconfirmed" as const)
              : ("stale-observation" as const),
          };
      if (!continuous) state.temporal.reset();
      seen.add(state.track.id);
      detectionTrackIds[index] = state.track.id;
      state.track = {
        ...state.track,
        status: fresh ? "tracking" : "stale",
        identity: continuous ? "continuous" : "provisional",
        role: continuous && !state.reconfirm ? state.selectedRole : null,
        roleConfirmationRequired: state.reconfirm && !!state.selectedRole,
        lastSeenMs: time,
        landmarks: fresh ? landmarks : null,
        visibility: fresh
          ? landmarks.filter((point) => visible(point)).length / 33
          : null,
        posture,
      };
    });

    existing.forEach((state, index) => {
      if (seen.has(state.track.id)) return;
      const ambiguousIdentity = disputed.has(index) || crowded.has(index);
      if (
        ambiguousIdentity ||
        time - state.lastCertainMs > MAX_CONTINUITY_GAP_MS
      )
        state.reconfirm = true;
      if (ambiguousIdentity) state.clearFrames = 0;
      state.temporal.reset();
      state.track = {
        ...state.track,
        identity: "unresolved",
        role: null,
        roleConfirmationRequired: state.reconfirm && !!state.selectedRole,
        status: ambiguousIdentity ? "ambiguous" : "occluded",
        landmarks: null,
        visibility: null,
        posture: {
          kind: "uncertain",
          reason: ambiguousIdentity ? "identity-ambiguous" : "not-observed",
        },
      };
    });
    return {
      participants: this.participants(),
      unassociated: fresh ? unassociated : [],
      detectionTrackIds,
    };
  }

  assignRole(id: number, role: ParticipantRole | null) {
    const target = this.states.find(
      ({ track }) =>
        track.id === id &&
        track.status === "tracking" &&
        track.identity === "continuous",
    );
    if (!target) return this.participants();
    for (const state of this.states) {
      if (state !== target && (!role || state.selectedRole !== role)) continue;
      state.selectedRole = state === target ? role : null;
      state.reconfirm = false;
      state.temporal.reset();
      state.track = {
        ...state.track,
        role: state.selectedRole,
        roleConfirmationRequired: false,
        posture:
          state.track.identity === "continuous"
            ? { kind: "uncertain", reason: "accumulating-evidence" }
            : state.track.posture,
      };
    }
    return this.participants();
  }

  invalidateFreshness() {
    for (const state of this.states) {
      if (state.track.status !== "tracking") continue;
      state.temporal.reset();
      state.track = {
        ...state.track,
        role: null,
        status: "stale",
        identity: "unresolved",
        landmarks: null,
        visibility: null,
        posture: { kind: "uncertain", reason: "stale-observation" },
      };
    }
    return {
      participants: this.participants(),
      unassociated: [],
      detectionTrackIds: [],
    };
  }

  reset() {
    this.states = [];
    this.lastTimestampMs = -Infinity;
  }

  private participants() {
    return this.states.map(({ track }) => track);
  }
}
