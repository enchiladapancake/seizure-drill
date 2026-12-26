import type { PoseDetection } from "../contracts";

export type PoseModel = "lite" | "full" | "heavy";
export type ComputePreference = "cpu" | "gpu";
export type Delegate = "CPU" | "GPU";
export type DetectionProfile = "balanced" | "sensitive";
export const DETECTION_THRESHOLDS = {
  balanced: { detection: 0.5, presence: 0.5 },
  sensitive: { detection: 0.35, presence: 0.45 },
} as const;

export interface VisionSettings {
  model: PoseModel;
  compute: ComputePreference;
  detectionProfile: DetectionProfile;
}

export interface ProviderConfig {
  delegate: Delegate;
  modelUrl: string;
  detectionProfile: DetectionProfile;
}

export interface InferenceResult {
  detections: PoseDetection[];
  inferenceMs: number;
}

export interface PoseProvider {
  infer(video: HTMLVideoElement, timestampMs: number): Promise<InferenceResult>;
  close(): void;
}

export interface ActiveProvider {
  provider: PoseProvider;
  delegate: Delegate;
  execution: "worker" | "main";
  note: string | null;
}

export type ProviderFactory = (
  config: ProviderConfig,
  signal: AbortSignal,
) => Promise<PoseProvider>;

export async function selectProvider(
  compute: ComputePreference,
  modelUrl: string,
  signal: AbortSignal,
  createWorker: ProviderFactory,
  createMain: ProviderFactory,
  detectionProfile: DetectionProfile = "balanced",
): Promise<ActiveProvider> {
  const delegates: Delegate[] = compute === "cpu" ? ["CPU"] : ["GPU", "CPU"];
  const failures: unknown[] = [];
  for (const delegate of delegates) {
    signal.throwIfAborted();
    try {
      return {
        provider: await createWorker(
          { delegate, modelUrl, detectionProfile },
          signal,
        ),
        delegate,
        execution: "worker",
        note:
          delegate === "CPU" && compute !== "cpu"
            ? "Worker GPU unavailable. Using worker CPU."
            : null,
      };
    } catch (error) {
      failures.push(error);
    }
  }
  signal.throwIfAborted();
  try {
    return {
      provider: await createMain(
        { delegate: "CPU", modelUrl, detectionProfile },
        signal,
      ),
      delegate: "CPU",
      execution: "main",
      note: "Worker unavailable. Main-thread CPU is limited to 10 inference FPS.",
    };
  } catch (error) {
    signal.throwIfAborted();
    throw new AggregateError(failures, "MediaPipe could not initialize.", {
      cause: error,
    });
  }
}
