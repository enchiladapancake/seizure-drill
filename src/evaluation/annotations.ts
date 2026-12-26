import type { Posture } from "../contracts";

export const ALIGNMENT_WINDOW_MS = 150;
export const MIN_CHECKPOINT_SPACING_MS = ALIGNMENT_WINDOW_MS * 2 + 1;
export const SUBJECTS = ["A", "B", "C", "D"] as const;
export const TRUTH_POSTURES = [
  "standing",
  "supine",
  "side-lying",
  "other",
  "unknown",
] as const;

export type Subject = (typeof SUBJECTS)[number];
export type TruthPosture = Posture | "other" | "unknown";
export interface ImagePoint {
  x: number;
  y: number;
}
export interface TruthSubject extends ImagePoint {
  subject: Subject;
  posture: TruthPosture;
}
export interface Checkpoint {
  timeMs: number;
  people: readonly TruthSubject[];
}
export interface RecordingMetadata {
  durationMs: number;
  width: number;
  height: number;
  bytes: number;
}
export interface Annotations {
  version: 1;
  recording: RecordingMetadata;
  checkpoints: readonly Checkpoint[];
}

function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new Error("Expected an annotation object.");
  return value as Record<string, unknown>;
}
function number(value: unknown, min: number, max = Number.MAX_SAFE_INTEGER) {
  if (
    typeof value !== "number" ||
    !Number.isFinite(value) ||
    value < min ||
    value > max
  ) {
    throw new Error("An annotation number is outside its supported range.");
  }
  return value;
}

export function saveCheckpoint(
  checkpoints: readonly Checkpoint[],
  point: Checkpoint,
  replaceTime?: number,
) {
  const remaining = checkpoints.filter(
    (item) => item.timeMs !== replaceTime && item.timeMs !== point.timeMs,
  );
  if (
    remaining.some(
      ({ timeMs }) =>
        Math.abs(timeMs - point.timeMs) < MIN_CHECKPOINT_SPACING_MS,
    )
  ) {
    throw new Error(
      "Separate checkpoints by at least " + MIN_CHECKPOINT_SPACING_MS + " ms.",
    );
  }
  return [...remaining, point].sort((a, b) => a.timeMs - b.timeMs);
}

export function parseAnnotations(text: string): Annotations {
  const input = object(JSON.parse(text));
  if (input.version !== 1 || !Array.isArray(input.checkpoints)) {
    throw new Error("Choose a version 1 Vision Lab annotation JSON file.");
  }
  const source = object(input.recording);
  const recording = {
    durationMs: number(source.durationMs, 1),
    width: number(source.width, 1),
    height: number(source.height, 1),
    bytes: number(source.bytes, 1),
  };
  const checkpoints: Checkpoint[] = input.checkpoints.map((entry: unknown) => {
    const row = object(entry);
    if (!Array.isArray(row.people) || row.people.length > SUBJECTS.length) {
      throw new Error("A checkpoint supports up to four visible participants.");
    }
    const people: TruthSubject[] = row.people.map((entry: unknown) => {
      const person = object(entry);
      if (
        !SUBJECTS.includes(person.subject as Subject) ||
        !TRUTH_POSTURES.includes(person.posture as TruthPosture)
      ) {
        throw new Error(
          "Participant and posture labels must use the editor's choices.",
        );
      }
      return {
        subject: person.subject as Subject,
        posture: person.posture as TruthPosture,
        x: number(person.x, 0, 1),
        y: number(person.y, 0, 1),
      };
    });
    if (new Set(people.map(({ subject }) => subject)).size !== people.length) {
      throw new Error("Use a participant label only once per checkpoint.");
    }
    return { timeMs: number(row.timeMs, 0, recording.durationMs), people };
  });
  checkpoints.sort((a, b) => a.timeMs - b.timeMs);
  if (
    checkpoints.some(
      ({ timeMs }, index) =>
        index > 0 &&
        timeMs - checkpoints[index - 1]!.timeMs < MIN_CHECKPOINT_SPACING_MS,
    )
  ) {
    throw new Error(
      "Imported checkpoints must be at least " +
        MIN_CHECKPOINT_SPACING_MS +
        " ms apart.",
    );
  }
  return { version: 1, recording, checkpoints };
}

export function matchesRecording(a: RecordingMetadata, b: RecordingMetadata) {
  return (
    a.width === b.width &&
    a.height === b.height &&
    Math.abs(a.durationMs - b.durationMs) <= 50 &&
    a.bytes === b.bytes
  );
}
