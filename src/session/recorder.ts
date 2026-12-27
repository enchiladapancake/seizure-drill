import type { SessionRecording } from "../contracts";

const TYPES = [
  "video/webm;codecs=vp9",
  "video/webm;codecs=vp8",
  "video/webm",
  "video/mp4",
];

/** Records the camera stream into browser memory. Nothing is written to disk or sent. */
export class SessionRecorder {
  private recorder: MediaRecorder | null = null;
  private chunks: Blob[] = [];
  private startMs: number | null = null;
  private stopped: Promise<void> = Promise.resolve();

  constructor(
    private readonly now: () => number,
    private readonly onFailure: () => void,
  ) {}

  start(stream: MediaStream) {
    try {
      const mimeType = TYPES.find((type) =>
        MediaRecorder.isTypeSupported(type),
      );
      const recorder = new MediaRecorder(stream, {
        ...(mimeType && { mimeType }),
        videoBitsPerSecond: 2_000_000,
      });
      recorder.onstart = () => {
        this.startMs = this.now();
      };
      recorder.ondataavailable = ({ data }) => {
        if (data.size) this.chunks.push(data);
      };
      recorder.onerror = () => this.onFailure();
      this.stopped = new Promise((resolve) => {
        recorder.onstop = () => resolve();
      });
      recorder.start(1000);
      this.recorder = recorder;
    } catch {
      this.onFailure();
    }
  }

  /** Resolves with whatever was captured, including after the camera disconnects. */
  async stop(endMs: number): Promise<SessionRecording | null> {
    const recorder = this.recorder;
    this.recorder = null;
    if (!recorder) return null;
    if (recorder.state !== "inactive") recorder.stop();
    await this.stopped;
    const chunks = this.chunks;
    this.chunks = [];
    return chunks.length && this.startMs !== null
      ? {
          blob: new Blob(chunks, { type: recorder.mimeType }),
          startMs: this.startMs,
          endMs,
        }
      : null;
  }

  discard() {
    const recorder = this.recorder;
    this.recorder = null;
    if (recorder) {
      recorder.ondataavailable = null;
      if (recorder.state !== "inactive") recorder.stop();
    }
    this.chunks = [];
  }
}
