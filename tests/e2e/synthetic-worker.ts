import type { Page } from "@playwright/test";
import type { PoseDetection } from "../../src/contracts";
import type {
  WorkerReply,
  WorkerRequest,
} from "../../src/vision/worker-protocol";
import { detection } from "../fixtures/landmarks";

declare global {
  interface Window {
    syntheticPoses?: PoseDetection[];
  }
}

/**
 * Replaces the pose worker with labeled synthetic poses. Nothing here measures
 * recognition. Set window.syntheticPoses in the page to change the staged poses.
 */
export async function installSyntheticWorker(
  page: Page,
  gpuFails = false,
  poses: PoseDetection[] = [detection(0.29), detection(0.65)],
) {
  await page.addInitScript(
    ({ poses, gpuFails }) => {
      class SyntheticWorker {
        onmessage: ((event: { data: WorkerReply }) => void) | null = null;
        terminated = false;
        frames = 0;

        postMessage(request: WorkerRequest) {
          if (this.terminated) throw new Error("Worker was already terminated");
          if (request.type === "init") {
            const reply: WorkerReply =
              gpuFails && request.config.delegate === "GPU"
                ? { type: "error", message: "Synthetic GPU failure" }
                : { type: "ready" };
            setTimeout(() => {
              if (!this.terminated) this.onmessage?.({ data: reply });
            }, 30);
          } else {
            const staged = window.syntheticPoses ?? poses;
            const detections =
              this.frames++ % 2 ? [...staged].reverse() : staged;
            setTimeout(() => {
              if (!this.terminated)
                this.onmessage?.({
                  data: {
                    type: "result",
                    result: { detections, inferenceMs: 5 },
                  },
                });
            }, 12);
          }
        }

        terminate() {
          this.terminated = true;
        }
      }
      Object.defineProperty(window, "Worker", { value: SyntheticWorker });
    },
    { poses, gpuFails },
  );
}
