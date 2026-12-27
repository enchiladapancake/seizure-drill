import type {
  ActionEvidence,
  ActionReading,
  EvidenceProvenance,
} from "../contracts";
import { createRecognizers } from "../recognition/actions";
import type {
  ActionRecognizer,
  RecognitionSample,
} from "../recognition/actions";

/** A longer silence between analyzed frames ends the interval. */
export const MAX_SAMPLE_GAP_MS = 1000;

type PoseProvenance = Extract<EvidenceProvenance, { kind: "pose-model" }>;

function sameReading(a: ActionReading, b: ActionReading) {
  if (a.state !== b.state) return false;
  if ("reason" in a) return "reason" in b && a.reason === b.reason;
  return (
    "participantId" in b &&
    a.participantId === b.participantId &&
    a.observation === b.observation
  );
}

/** Folds per-frame readings into intervals that never cross a segment, person or gap. */
export class EvidenceCollector {
  private recognizers: ActionRecognizer[] = [];
  private readonly open = new Map<string, ActionEvidence>();
  private readonly closed: ActionEvidence[] = [];
  private segment: number | null = null;
  private lastMs = -Infinity;

  constructor(
    private readonly model: Omit<
      PoseProvenance,
      "kind" | "segment" | "frameTimestampMs"
    >,
    private readonly create: () => ActionRecognizer[] = createRecognizers,
  ) {}

  observe(sample: RecognitionSample, segment: number) {
    const { timestampMs } = sample;
    if (segment !== this.segment) {
      this.closeAll();
      this.segment = segment;
      this.recognizers = this.create();
    } else if (timestampMs <= this.lastMs) return;
    const continuous = timestampMs - this.lastMs <= MAX_SAMPLE_GAP_MS;
    this.lastMs = timestampMs;
    const provenance: PoseProvenance = {
      kind: "pose-model",
      ...this.model,
      segment,
      frameTimestampMs: timestampMs,
    };
    for (const recognizer of this.recognizers) {
      const reading = recognizer.read(sample);
      const open = this.open.get(recognizer.id);
      if (open && continuous && sameReading(open, reading)) {
        this.open.set(recognizer.id, {
          ...open,
          time: { ...open.time, endMs: timestampMs },
          samples: open.samples + 1,
          provenance: [open.provenance[0]!, provenance],
        });
        continue;
      }
      if (open) this.closed.push(open);
      this.open.set(recognizer.id, {
        actionId: recognizer.id,
        time: { startMs: timestampMs, endMs: timestampMs, segment },
        samples: 1,
        provenance: [provenance],
        ...reading,
      });
    }
  }

  /** The reading that is still going on for one recognizer. */
  current(actionId: string) {
    return this.open.get(actionId);
  }

  finish(): ActionEvidence[] {
    this.closeAll();
    return this.closed.toSorted((a, b) => a.time.startMs - b.time.startMs);
  }

  private closeAll() {
    this.closed.push(...this.open.values());
    this.open.clear();
  }
}
