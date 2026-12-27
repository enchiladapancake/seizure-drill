import type { ParticipantRole } from "../contracts";
import { matchesRecording } from "../evaluation/annotations";
import type { Annotations, RecordingMetadata } from "../evaluation/annotations";
import { BenchmarkRun } from "../evaluation/metrics";
import type { BenchmarkReport } from "../evaluation/metrics";
import { DEFAULT_POSTURE } from "../recognition/posture";
import type { PostureSettings } from "../recognition/posture";
import { ParticipantTracker } from "../recognition/tracker";
import type { TrackingFrame } from "../recognition/tracker";
import { startProvider } from "../vision/browser-provider";
import type { ActiveProvider, VisionSettings } from "../vision/provider";
import { emptyMetrics, PerformanceWindow } from "./metrics";
import type { Metrics } from "./metrics";
import { MediaSource, mediaError } from "./source";
import type { MediaInput } from "./source";

export interface LabState {
  source: { kind: MediaInput["kind"]; name: string; bytes: number } | null;
  phase: "idle" | "opening" | "loading" | "ready" | "error";
  error: string | null;
  retryable: boolean;
  backend: Pick<ActiveProvider, "delegate" | "execution" | "note"> | null;
  tracking: TrackingFrame;
  /** Increases whenever tracking restarts, so identities never carry across. */
  segment: number;
  /** Source time of the frame behind the current tracks. */
  frameMs: number | null;
  metrics: Metrics;
  detections: number | null;
  width: number;
  height: number;
  time: number;
  duration: number;
  playing: boolean;
  evaluation: boolean;
  benchmarking: boolean;
  reports: readonly BenchmarkReport[];
}

const NO_TRACKS: TrackingFrame = {
  participants: [],
  unassociated: [],
  detectionTrackIds: [],
};

export function recordingMetadata(state: LabState): RecordingMetadata | null {
  if (
    state.source?.kind !== "video" ||
    !state.width ||
    !state.height ||
    !state.duration
  )
    return null;
  return {
    bytes: state.source.bytes,
    width: state.width,
    height: state.height,
    durationMs: Math.round(state.duration * 1000),
  };
}

export function initialLabState(): LabState {
  return {
    source: null,
    phase: "idle",
    error: null,
    retryable: false,
    backend: null,
    tracking: NO_TRACKS,
    segment: 0,
    frameMs: null,
    metrics: emptyMetrics(),
    detections: null,
    width: 0,
    height: 0,
    time: 0,
    duration: 0,
    playing: false,
    evaluation: false,
    benchmarking: false,
    reports: [],
  };
}

export const DEFAULT_SETTINGS: VisionSettings = {
  model: "lite",
  compute: "gpu",
  detectionProfile: "balanced",
};

export class LabController {
  private readonly source: MediaSource;
  private readonly tracker = new ParticipantTracker();
  private settings = DEFAULT_SETTINGS;
  private postureSettings = DEFAULT_POSTURE;
  private state = initialLabState();
  private generation = 0;
  private segment = 0;
  private run: AbortController | null = null;
  private backend: ActiveProvider | null = null;
  private cancelFrame: (() => void) | null = null;
  private queueFrame: (() => void) | null = null;
  private drainFrames: (() => void) | null = null;
  private freshnessTimer: number | null = null;
  private freshUntil = -Infinity;
  private benchmark: { run: BenchmarkRun; startedAt: number | null } | null =
    null;
  private resumeAfterSeek = false;
  private cpuRecovery = false;
  private disposed = false;

  constructor(
    private readonly video: HTMLVideoElement,
    private readonly onState: (state: LabState) => void,
  ) {
    this.source = new MediaSource(video);
    for (const event of [
      "loadeddata",
      "durationchange",
      "timeupdate",
      "play",
      "pause",
      "ended",
      "seeking",
      "seeked",
      "error",
      "resize",
    ] as const) {
      video.addEventListener(event, this.onVideoEvent);
    }
    window.addEventListener("pagehide", this.onPageHide);
  }

  async open(input: MediaInput) {
    if (input.kind === "camera" && this.state.evaluation) return;
    this.stop();
    const generation = this.generation;
    this.patch({
      source: {
        kind: input.kind,
        name: input.kind === "camera" ? "Webcam" : input.file.name,
        bytes: input.kind === "video" ? input.file.size : 0,
      },
      phase: "opening",
    });
    try {
      await this.source.open(input, () =>
        this.sourceFailed(
          "The camera disconnected. Reconnect it and try again.",
        ),
      );
      if (generation === this.generation && input.kind === "camera")
        await this.video.play();
    } catch (error) {
      if (generation === this.generation) this.sourceFailed(mediaError(error));
    }
  }

  configure(settings: VisionSettings) {
    if (this.benchmark) return;
    this.settings = settings;
    this.cpuRecovery = false;
    if (!this.state.evaluation && this.hasFrame() && !this.video.seeking) {
      void this.startAnalysis(
        this.state.source?.kind === "video" && !this.video.paused,
      );
    }
  }

  configurePosture(settings: Readonly<PostureSettings>) {
    if (this.benchmark) return;
    this.postureSettings = { ...settings };
    this.patch({
      tracking: {
        ...this.state.tracking,
        participants: this.tracker.configurePosture(this.postureSettings),
      },
    });
  }

  setEvaluation(enabled: boolean) {
    if (this.state.evaluation === enabled || this.benchmark) return;
    if (enabled && this.state.source?.kind === "camera") this.stop();
    this.video.pause();
    this.cancelAnalysis();
    this.patch({
      evaluation: enabled,
      error: null,
      retryable: false,
      backend: null,
      tracking: NO_TRACKS,
      detections: null,
      metrics: emptyMetrics(),
      phase: this.hasFrame()
        ? "ready"
        : this.state.source
          ? this.state.phase
          : "idle",
    });
    if (!enabled && this.hasFrame() && !this.video.seeking)
      void this.startAnalysis(false);
  }

  captureAnnotationTime() {
    if (
      !this.state.evaluation ||
      this.benchmark ||
      !this.hasFrame() ||
      this.video.seeking
    )
      return null;
    this.video.pause();
    return Math.round(this.video.currentTime * 1000);
  }

  runBenchmark(annotations: Annotations) {
    const recording = recordingMetadata(this.state);
    if (
      !this.state.evaluation ||
      this.benchmark ||
      !recording ||
      !annotations.checkpoints.length
    )
      return;
    if (!matchesRecording(recording, annotations.recording)) {
      this.patch({
        error:
          "Annotations do not match this recording's size, dimensions, and duration.",
      });
      return;
    }
    this.video.pause();
    this.cancelAnalysis();
    this.cpuRecovery = false;
    this.benchmark = { run: new BenchmarkRun(annotations), startedAt: null };
    this.patch({ benchmarking: true, error: null, retryable: false });
    if (this.video.currentTime !== 0 || this.video.seeking)
      this.video.currentTime = 0;
    else void this.startAnalysis(true);
  }

  cancelBenchmark(error: string | null = null) {
    if (!this.benchmark) return;
    this.benchmark = null;
    this.video.pause();
    this.cancelAnalysis();
    this.patch({
      benchmarking: false,
      phase: "ready",
      tracking: NO_TRACKS,
      backend: null,
      detections: null,
      metrics: emptyMetrics(),
      error,
      retryable: false,
    });
  }

  retry() {
    if (!this.state.retryable || !this.hasFrame()) return;
    this.cpuRecovery = false;
    void this.startAnalysis(this.state.source?.kind === "video");
  }

  async togglePlayback() {
    if (
      this.benchmark ||
      this.state.source?.kind !== "video" ||
      !this.hasFrame()
    )
      return;
    if (!this.video.paused) {
      this.video.pause();
    } else if (this.video.ended) {
      this.resumeAfterSeek = !this.state.evaluation;
      this.video.currentTime = 0;
      if (this.state.evaluation) await this.playFile();
    } else {
      await this.playFile();
    }
  }

  seek(seconds: number) {
    if (
      this.state.source?.kind !== "video" ||
      this.benchmark ||
      !Number.isFinite(this.video.duration)
    )
      return;
    const target = Math.min(this.video.duration, Math.max(0, seconds));
    if (target !== this.video.currentTime) this.video.currentTime = target;
  }

  assignRole(id: number, role: ParticipantRole | null) {
    if (this.state.evaluation || performance.now() > this.freshUntil) return;
    this.patch({
      tracking: {
        ...this.state.tracking,
        participants: this.tracker.assignRole(id, role),
      },
    });
  }

  get cameraStream() {
    return this.source.cameraStream;
  }

  stop() {
    this.generation++;
    this.cancelAnalysis();
    this.resumeAfterSeek = false;
    this.cpuRecovery = false;
    this.benchmark = null;
    this.patch({ ...initialLabState(), evaluation: this.state.evaluation });
    this.source.close();
  }

  dispose() {
    this.disposed = true;
    this.stop();
    for (const event of [
      "loadeddata",
      "durationchange",
      "timeupdate",
      "play",
      "pause",
      "ended",
      "seeking",
      "seeked",
      "error",
      "resize",
    ] as const) {
      this.video.removeEventListener(event, this.onVideoEvent);
    }
    window.removeEventListener("pagehide", this.onPageHide);
  }

  private readonly onPageHide = () => this.stop();

  private readonly onVideoEvent = (event: Event) => {
    const source = this.state.source;
    if (!source) return;
    const video = this.video;
    switch (event.type) {
      case "loadeddata":
        if (this.state.evaluation && !this.benchmark)
          this.patch({ phase: "ready" });
        else if (this.state.phase === "opening")
          void this.startAnalysis(source.kind === "video");
        break;
      case "error":
        this.sourceFailed(
          source.kind === "camera"
            ? "The camera preview stopped. Check the connection and try again."
            : "The browser could not decode this video. Try a supported MP4 or WebM file.",
        );
        break;
      case "seeking":
        if (this.state.evaluation) {
          if (this.benchmark?.startedAt != null)
            this.cancelBenchmark(
              "Playback position changed. Start a new benchmark.",
            );
          break;
        }
        if (source.kind === "video") {
          if (!video.paused) {
            this.resumeAfterSeek = true;
            video.pause();
          }
          this.cancelAnalysis();
          this.patch({
            phase: "loading",
            backend: null,
            tracking: NO_TRACKS,
            metrics: emptyMetrics(),
            detections: null,
            error: null,
            retryable: false,
          });
        }
        break;
      case "seeked":
        if (this.state.evaluation) {
          if (this.benchmark && !this.run) void this.startAnalysis(true);
          break;
        }
        if (source.kind === "video") {
          const play = this.resumeAfterSeek;
          this.resumeAfterSeek = false;
          void this.startAnalysis(play);
        }
        break;
      case "play":
        this.queueFrame?.();
        break;
      case "pause":
      case "ended":
        this.cancelFrame?.();
        this.cancelFrame = null;
        if (event.type === "ended") this.drainFrames?.();
        break;
    }
    this.patch({
      time: video.currentTime,
      duration: Number.isFinite(video.duration) ? video.duration : 0,
      playing: !video.paused && !video.ended,
      width: video.videoWidth,
      height: video.videoHeight,
    });
  };

  private hasFrame() {
    return (
      this.state.source &&
      this.video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA
    );
  }

  private async playFile() {
    const generation = this.generation;
    try {
      await this.video.play();
    } catch (error) {
      if (
        generation === this.generation &&
        !(error instanceof DOMException && error.name === "AbortError")
      ) {
        if (this.benchmark) {
          this.cancelBenchmark(
            "The browser blocked playback. Start the benchmark again.",
          );
          return;
        }
        this.patch({
          error: "Playback did not start. Press Play to try again.",
        });
      }
    }
  }

  private sourceFailed(error: string) {
    this.stop();
    this.patch({ phase: "error", error });
  }

  private patch(changes: Partial<LabState>) {
    this.state = { ...this.state, ...changes };
    if (!this.disposed) this.onState(this.state);
  }

  private cancelAnalysis() {
    this.cancelFrame?.();
    this.cancelFrame = null;
    this.queueFrame = null;
    this.drainFrames = null;
    if (this.freshnessTimer !== null) window.clearTimeout(this.freshnessTimer);
    this.freshnessTimer = null;
    this.freshUntil = -Infinity;
    this.run?.abort();
    this.run = null;
    this.backend?.provider.close();
    this.backend = null;
    this.tracker.reset();
  }

  private async startAnalysis(autoplay: boolean) {
    this.cancelAnalysis();
    if (this.state.source?.kind === "video" && autoplay) this.video.pause();
    const run = new AbortController();
    this.run = run;
    this.patch({
      phase: "loading",
      backend: null,
      tracking: NO_TRACKS,
      segment: ++this.segment,
      frameMs: null,
      metrics: emptyMetrics(),
      detections: null,
      error: null,
      retryable: false,
    });
    try {
      const settings = this.cpuRecovery
        ? { ...this.settings, compute: "cpu" as const }
        : this.settings;
      const backend = await startProvider(settings, run.signal);
      if (run.signal.aborted) {
        backend.provider.close();
        return;
      }
      this.backend = backend;
      this.patch({
        phase: "ready",
        backend: {
          delegate: backend.delegate,
          execution: backend.execution,
          note: this.cpuRecovery
            ? "GPU inference failed. Switched to CPU. " + (backend.note ?? "")
            : backend.note,
        },
      });
      this.startFrames(backend, run.signal);
      if (autoplay) await this.playFile();
    } catch (error) {
      if (run.signal.aborted) return;
      console.error("Seizure Drill model startup failed", error);
      if (this.benchmark) {
        this.cancelBenchmark(
          "MediaPipe could not start the benchmark. Run npm run models, then try again.",
        );
        return;
      }
      this.patch({
        phase: "error",
        retryable: true,
        error:
          "MediaPipe could not load. Run npm run models, restart the server, then retry. Check browser graphics support if the error persists.",
      });
    }
  }

  private startFrames(backend: ActiveProvider, signal: AbortSignal) {
    const video = this.video;
    const performanceWindow = new PerformanceWindow();
    let busy = false;
    let lastMediaTime = -1;
    let lastStart = -Infinity;
    let lastPresented: number | undefined;
    const benchmark = this.benchmark;
    if (benchmark) benchmark.startedAt = performance.now();

    const finish = () => {
      if (
        busy ||
        signal.aborted ||
        !benchmark ||
        this.benchmark !== benchmark ||
        benchmark.startedAt === null
      )
        return;
      const report = benchmark.run.finish(
        this.settings,
        this.postureSettings,
        backend,
        performance.now() - benchmark.startedAt,
        performanceWindow.snapshot().skipped,
      );
      this.benchmark = null;
      this.cancelAnalysis();
      this.patch({
        benchmarking: false,
        reports: [...this.state.reports, report],
        tracking: NO_TRACKS,
      });
    };
    this.drainFrames = finish;

    const submit = (mediaTime: number, presented?: number) => {
      if (signal.aborted || video.seeking || !this.hasFrame()) return;
      if (presented !== undefined) {
        if (lastPresented !== undefined)
          performanceWindow.skip(Math.max(0, presented - lastPresented - 1));
        lastPresented = presented;
      }
      if (mediaTime <= lastMediaTime) return;
      const now = performance.now();
      lastMediaTime = mediaTime;
      if (busy || (backend.execution === "main" && now - lastStart < 100)) {
        performanceWindow.skip(1);
        return;
      }
      if (now - lastStart > 1800) performanceWindow.restartRate();
      lastStart = now;
      busy = true;
      const width = video.videoWidth;
      const height = video.videoHeight;
      const timestampMs = mediaTime * 1000;
      void backend.provider
        .infer(video, timestampMs)
        .then((result) => {
          if (signal.aborted) return;
          const frame = {
            timestampMs,
            width,
            height,
            detections: result.detections,
          };
          const tracking = this.tracker.update(frame, video.currentTime * 1000);
          const end = performance.now();
          const metrics = performanceWindow.record(
            end,
            result.inferenceMs,
            end - now,
          );
          benchmark?.run.record(frame, tracking, result.inferenceMs, end - now);
          if (!benchmark) {
            this.freshUntil = end + this.postureSettings.freshnessMs;
            if (this.freshnessTimer !== null)
              window.clearTimeout(this.freshnessTimer);
            this.freshnessTimer = window.setTimeout(() => {
              this.freshnessTimer = null;
              if (!signal.aborted)
                this.patch({
                  tracking: this.tracker.invalidateFreshness(),
                  detections: null,
                });
            }, this.postureSettings.freshnessMs);
          }
          this.patch({
            tracking,
            frameMs: timestampMs,
            metrics,
            detections: result.detections.length,
            width,
            height,
          });
        })
        .catch((error: unknown) => {
          if (signal.aborted) return;
          if (benchmark) {
            this.cancelBenchmark(
              "Inference interrupted this pass. Retry the full recording or select CPU.",
            );
            return;
          }
          if (backend.delegate === "GPU") {
            this.cpuRecovery = true;
            void this.startAnalysis(
              this.state.source?.kind === "video" && !video.paused,
            );
            return;
          }
          console.error("Seizure Drill inference failed", error);
          this.cancelAnalysis();
          this.patch({
            phase: "error",
            backend: null,
            tracking: NO_TRACKS,
            detections: null,
            retryable: true,
            error:
              "Inference stopped. Retry the model or choose a different input.",
          });
        })
        .finally(() => {
          busy = false;
          if (video.ended) finish();
        });
    };

    const queue = () => {
      if (this.cancelFrame || signal.aborted || video.paused || video.ended)
        return;
      if (typeof video.requestVideoFrameCallback === "function") {
        const handle = video.requestVideoFrameCallback((_now, metadata) => {
          this.cancelFrame = null;
          submit(metadata.mediaTime, metadata.presentedFrames);
          queue();
        });
        this.cancelFrame = () => video.cancelVideoFrameCallback(handle);
      } else {
        const handle = requestAnimationFrame(() => {
          this.cancelFrame = null;
          submit(video.currentTime);
          queue();
        });
        this.cancelFrame = () => cancelAnimationFrame(handle);
      }
    };

    this.queueFrame = queue;
    if (video.paused) submit(video.currentTime);
    else queue();
  }
}
