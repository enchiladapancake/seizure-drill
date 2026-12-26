const WINDOW_MS = 2000;

export interface Metrics {
  fps: number | null;
  inferenceMs: number | null;
  pipelineP95Ms: number | null;
  processed: number;
  skipped: number;
}

export function emptyMetrics(): Metrics {
  return {
    fps: null,
    inferenceMs: null,
    pipelineP95Ms: null,
    processed: 0,
    skipped: 0,
  };
}

export class PerformanceWindow {
  private samples: { end: number; inferenceMs: number; pipelineMs: number }[] =
    [];
  private processed = 0;
  private skipped = 0;

  skip(count: number) {
    this.skipped += count;
  }

  record(end: number, inferenceMs: number, pipelineMs: number) {
    this.samples.push({ end, inferenceMs, pipelineMs });
    this.samples = this.samples
      .filter((sample) => end - sample.end <= WINDOW_MS)
      .slice(-120);
    this.processed++;
    return this.snapshot();
  }

  restartRate() {
    this.samples = [];
  }

  private snapshot(): Metrics {
    const first = this.samples[0];
    const last = this.samples.at(-1);
    const count = this.samples.length;
    const sorted = this.samples
      .map((sample) => sample.pipelineMs)
      .sort((a, b) => a - b);
    return {
      fps:
        first && last && last.end > first.end
          ? (1000 * (count - 1)) / (last.end - first.end)
          : null,
      inferenceMs: count
        ? this.samples.reduce((sum, sample) => sum + sample.inferenceMs, 0) /
          count
        : null,
      pipelineP95Ms: sorted[Math.ceil(count * 0.95) - 1] ?? null,
      processed: this.processed,
      skipped: this.skipped,
    };
  }
}
