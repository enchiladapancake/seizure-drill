import type {
  ActionReading,
  ParticipantRole,
  ParticipantTrack,
  Posture,
  Uncertainty,
} from "../contracts";
import { distance, midpoint, torso } from "./geometry";

export const ACTION_RULE_VERSION = "observable-actions-0.1";

/** Image distance in torso lengths. An uncalibrated starting value that ignores depth. */
const NEAR_TORSOS = 4;
/** A reading must hold this long before it confirms anything or moves the story. */
export const SUSTAINED_MS = 1000;
const TRANSITION_WINDOW_MS = 10_000;

export interface RecognitionSample {
  timestampMs: number;
  aspect: number;
  participants: readonly ParticipantTrack[];
}

/**
 * Reads one observable behavior from tracked frames. A recognizer may keep state
 * between frames and is recreated for every tracking segment.
 */
export interface ActionRecognizer {
  readonly id: string;
  read(sample: RecognitionSample): ActionReading;
}

const POSTURES: Record<Posture, string> = {
  standing: "Standing",
  supine: "Lying on back",
  "side-lying": "Lying on side",
};

function gap(reason: Uncertainty): ActionReading {
  return {
    state: reason === "identity-ambiguous" ? "ambiguous" : "unavailable",
    reason,
  };
}

function find(
  sample: RecognitionSample,
  role: ParticipantRole,
): ParticipantTrack | Uncertainty {
  const track = sample.participants.find(
    (item) =>
      item.role === role &&
      item.status === "tracking" &&
      item.identity === "continuous",
  );
  if (track) return track;
  if (sample.participants.some(({ status }) => status === "ambiguous"))
    return "identity-ambiguous";
  return sample.participants.some(({ status }) => status === "tracking")
    ? "identity-unconfirmed"
    : "not-observed";
}

function presence(
  id: string,
  role: ParticipantRole,
  observation: string,
): ActionRecognizer {
  return {
    id,
    read(sample) {
      const track = find(sample, role);
      return typeof track === "string"
        ? gap(track)
        : { state: "observed", participantId: track.id, observation };
    },
  };
}

const near: ActionRecognizer = {
  id: "responder-near",
  read(sample) {
    const responder = find(sample, "responder");
    if (typeof responder === "string") return gap(responder);
    const person = find(sample, "simulated-person");
    if (typeof person === "string") return gap(person);
    const a = torso(responder.landmarks ?? [], sample.aspect);
    const b = torso(person.landmarks ?? [], sample.aspect);
    if (!a || !b) return gap("insufficient-landmarks");
    const apart =
      distance(midpoint(a.hips, a.shoulders), midpoint(b.hips, b.shoulders)) /
      Math.max(a.length, b.length);
    return apart <= NEAR_TORSOS
      ? {
          state: "observed",
          participantId: responder.id,
          observation: "Responder near Alex",
        }
      : {
          state: "absent",
          participantId: responder.id,
          observation: "Responder apart from Alex",
        };
  },
};

const sideLying: ActionRecognizer = {
  id: "side-lying",
  read(sample) {
    const person = find(sample, "simulated-person");
    if (typeof person === "string") return gap(person);
    if (person.posture.kind === "uncertain") return gap(person.posture.reason);
    const { posture } = person.posture;
    return {
      state: posture === "side-lying" ? "observed" : "absent",
      participantId: person.id,
      observation: POSTURES[posture],
    };
  },
};

function backToSide(): ActionRecognizer {
  let supine: { participantId: number; timestampMs: number } | null = null;
  let onSide = false;
  return {
    id: "back-to-side",
    read(sample) {
      const person = find(sample, "simulated-person");
      if (typeof person === "string") {
        supine = null;
        onSide = false;
        return gap(person);
      }
      if (person.posture.kind === "uncertain")
        return gap(person.posture.reason);
      const { posture } = person.posture;
      if (posture === "side-lying") {
        onSide ||=
          supine?.participantId === person.id &&
          sample.timestampMs - supine.timestampMs <= TRANSITION_WINDOW_MS;
      } else {
        onSide = false;
        supine =
          posture === "supine"
            ? { participantId: person.id, timestampMs: sample.timestampMs }
            : null;
      }
      return onSide
        ? {
            state: "observed",
            participantId: person.id,
            observation: "Moved from back to side",
          }
        : {
            state: "absent",
            participantId: person.id,
            observation: "No back-to-side change",
          };
    },
  };
}

/** Every rule here is experimental and has no staged validation result yet. */
export function createRecognizers(): ActionRecognizer[] {
  return [
    presence("responder-present", "responder", "Responder in view"),
    presence("person-present", "simulated-person", "Alex in view"),
    near,
    sideLying,
    backToSide(),
  ];
}
