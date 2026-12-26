import { describe, expect, it, vi } from "vitest";
import { selectProvider } from "../../src/vision/provider";
import type { PoseProvider } from "../../src/vision/provider";

const provider: PoseProvider = { infer: vi.fn(), close: vi.fn() };
const model = "http://localhost/models/lite.task";

describe("compute fallback", () => {
  it("tries GPU then CPU in a worker with an explicit fallback notice", async () => {
    const signal = new AbortController().signal;
    const worker = vi
      .fn()
      .mockRejectedValueOnce(new Error("WebGL unavailable"))
      .mockResolvedValueOnce(provider);
    const main = vi.fn();
    const result = await selectProvider("gpu", model, signal, worker, main);
    expect(worker.mock.calls.map(([config]) => config.delegate)).toEqual([
      "GPU",
      "CPU",
    ]);
    expect(result).toMatchObject({
      delegate: "CPU",
      execution: "worker",
      note: expect.stringContaining("unavailable"),
    });
    expect(main).not.toHaveBeenCalled();
  });

  it("falls back to main-thread CPU when workers are unavailable", async () => {
    const worker = vi.fn().mockRejectedValue(new Error("No OffscreenCanvas"));
    const main = vi.fn().mockResolvedValue(provider);
    const result = await selectProvider(
      "cpu",
      model,
      new AbortController().signal,
      worker,
      main,
    );
    expect(worker).toHaveBeenCalledTimes(1);
    expect(result).toMatchObject({
      provider,
      delegate: "CPU",
      execution: "main",
    });
  });

  it("reports total initialization failure and avoids fallback after cancellation", async () => {
    const abort = new AbortController();
    const worker = vi.fn().mockRejectedValue(new Error("Worker unavailable"));
    const main = vi.fn().mockRejectedValue(new Error("Model unavailable"));
    await expect(
      selectProvider("gpu", model, abort.signal, worker, main),
    ).rejects.toThrow("MediaPipe could not initialize");
    main.mockClear();
    worker.mockImplementationOnce(() => {
      abort.abort();
      return Promise.reject(abort.signal.reason);
    });
    await expect(
      selectProvider("gpu", model, abort.signal, worker, main),
    ).rejects.toMatchObject({ name: "AbortError" });
    expect(main).not.toHaveBeenCalled();
  });
});
