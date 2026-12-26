import { selectProvider } from "./provider";
import wasmLoaderPath from "@mediapipe/tasks-vision/vision_wasm_internal.js?url";
import wasmBinaryPath from "@mediapipe/tasks-vision/vision_wasm_internal.wasm?url";
import type { ProviderFactory, VisionSettings } from "./provider";
import type { WorkerReply, WorkerRequest } from "./worker-protocol";

const createWorker: ProviderFactory = async (config, signal) => {
  signal.throwIfAborted();
  if (
    typeof Worker === "undefined" ||
    typeof OffscreenCanvas === "undefined" ||
    typeof createImageBitmap === "undefined"
  ) {
    throw new Error("Browser lacks worker canvas support.");
  }

  const worker = new Worker(new URL("./pose.worker.ts", import.meta.url), {
    type: "module",
  });
  let closed = false;
  let fail: ((error: unknown) => void) | null = null;
  let receive: ((reply: WorkerReply) => void) | null = null;

  const close = () => {
    if (closed) return;
    closed = true;
    signal.removeEventListener("abort", close);
    worker.terminate();
    fail?.(new DOMException("Inference stopped.", "AbortError"));
  };
  signal.addEventListener("abort", close, { once: true });
  worker.onmessage = (event: MessageEvent<WorkerReply>) =>
    receive?.(event.data);
  worker.onerror = (event) =>
    fail?.(new Error(event.message || "Worker failed to run."));
  worker.onmessageerror = () =>
    fail?.(new Error("Worker reply could not be read."));

  function request(
    message: WorkerRequest,
    timeoutMs: number,
    transfer: Transferable[] = [],
  ) {
    return new Promise<WorkerReply>((resolve, reject) => {
      if (closed || receive) {
        reject(new Error("Worker is closed or busy."));
        return;
      }
      const timeout = window.setTimeout(
        () => fail?.(new Error("Worker timed out.")),
        timeoutMs,
      );
      const clear = () => {
        window.clearTimeout(timeout);
        fail = null;
        receive = null;
      };
      fail = (error) => {
        clear();
        reject(error);
      };
      receive = (reply) => {
        clear();
        if (reply.type === "error") reject(new Error(reply.message));
        else resolve(reply);
      };
      try {
        worker.postMessage(message, transfer);
      } catch (error) {
        fail(error);
      }
    });
  }

  try {
    const reply = await request({ type: "init", config }, 40_000);
    if (reply.type !== "ready")
      throw new Error("Unexpected worker initialization reply.");
    signal.throwIfAborted();
  } catch (error) {
    close();
    throw error;
  }

  return {
    async infer(video, timestampMs) {
      const image = await createImageBitmap(video);
      try {
        const reply = await request(
          { type: "frame", image, timestampMs },
          12_000,
          [image],
        );
        if (reply.type !== "result")
          throw new Error("Unexpected inference reply.");
        return reply.result;
      } finally {
        // Also releases the bitmap if the worker closed before ownership could transfer.
        image.close();
      }
    },
    close,
  };
};

const createMain: ProviderFactory = async (config, signal) => {
  const { createLandmarker, detect } = await import("./mediapipe");
  signal.throwIfAborted();
  const url = new URL(wasmLoaderPath, document.baseURI).href;
  const events = new AbortController();
  const removeLoader = (event: Event) => {
    if (event.target instanceof HTMLScriptElement && event.target.src === url)
      event.target.remove();
  };
  // MediaPipe inserts a fresh classic loader script on each main-thread initialization.
  const listener = { capture: true, signal: events.signal };
  document.addEventListener("load", removeLoader, listener);
  document.addEventListener("error", removeLoader, listener);
  const task = await createLandmarker(
    config,
    { wasmLoaderPath, wasmBinaryPath },
    AbortSignal.any([signal, AbortSignal.timeout(25_000)]),
  ).finally(() => events.abort());
  if (signal.aborted) {
    task.close();
    signal.throwIfAborted();
  }
  return {
    async infer(video, timestampMs) {
      return detect(task, video, timestampMs);
    },
    close() {
      task.close();
    },
  };
};

export function startProvider(settings: VisionSettings, signal: AbortSignal) {
  const modelUrl = new URL(
    import.meta.env.BASE_URL +
      "models/pose_landmarker_" +
      settings.model +
      ".task",
    document.baseURI,
  ).href;
  return selectProvider(
    settings.compute,
    modelUrl,
    signal,
    createWorker,
    createMain,
    settings.detectionProfile,
  );
}
