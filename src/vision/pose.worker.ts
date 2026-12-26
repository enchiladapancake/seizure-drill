import type { PoseLandmarker } from "@mediapipe/tasks-vision";
import wasmLoaderPath from "@mediapipe/tasks-vision/vision_wasm_module_internal.js?url";
import wasmBinaryPath from "@mediapipe/tasks-vision/vision_wasm_module_internal.wasm?url";
import { createLandmarker, detect } from "./mediapipe";
import type { WorkerReply, WorkerRequest } from "./worker-protocol";

let task: PoseLandmarker | null = null;

function reply(message: WorkerReply) {
  self.postMessage(message);
}

self.addEventListener("message", async (event: MessageEvent<WorkerRequest>) => {
  const request = event.data;
  try {
    if (request.type === "init") {
      task = await createLandmarker(request.config, {
        wasmLoaderPath,
        wasmBinaryPath,
      });
      reply({ type: "ready" });
      return;
    }
    try {
      if (!task) throw new Error("Worker model is missing.");
      reply({
        type: "result",
        result: detect(task, request.image, request.timestampMs),
      });
    } finally {
      request.image.close();
    }
  } catch (error) {
    reply({
      type: "error",
      message: error instanceof Error ? error.message : String(error),
    });
  }
});
