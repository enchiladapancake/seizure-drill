import { PoseLandmarker } from "@mediapipe/tasks-vision";
import type { WasmFileset } from "@mediapipe/tasks-vision";
import type { InferenceResult, ProviderConfig } from "./provider";
import { DETECTION_THRESHOLDS } from "./provider";

export async function createLandmarker(
  config: ProviderConfig,
  fileset: WasmFileset,
  signal?: AbortSignal,
) {
  const response = await fetch(config.modelUrl, { signal });
  if (!response.ok)
    throw new Error("Model file unavailable (" + response.status + ").");
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (bytes.byteLength < 1_000_000)
    throw new Error("Model file missing or incomplete.");

  const thresholds = DETECTION_THRESHOLDS[config.detectionProfile];
  return PoseLandmarker.createFromOptions(fileset, {
    baseOptions: { modelAssetBuffer: bytes, delegate: config.delegate },
    runningMode: "VIDEO",
    numPoses: 4,
    minPoseDetectionConfidence: thresholds.detection,
    minPosePresenceConfidence: thresholds.presence,
    minTrackingConfidence: 0.55,
    outputSegmentationMasks: false,
  });
}

export function detect(
  task: PoseLandmarker,
  image: HTMLVideoElement | ImageBitmap,
  timestampMs: number,
): InferenceResult {
  const start = performance.now();
  const result = task.detectForVideo(image, timestampMs);
  return {
    inferenceMs: performance.now() - start,
    detections: result.landmarks.map((landmarks) => ({ landmarks })),
  };
}
