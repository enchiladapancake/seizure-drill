import type { InferenceResult, ProviderConfig } from "./provider";

export type WorkerRequest =
  | { type: "init"; config: ProviderConfig }
  | { type: "frame"; image: ImageBitmap; timestampMs: number };

export type WorkerReply =
  | { type: "ready" }
  | { type: "result"; result: InferenceResult }
  | { type: "error"; message: string };
