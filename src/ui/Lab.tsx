import {
  Activity,
  Aperture,
  ChevronDown,
  CircleAlert,
  Cpu,
  Crosshair,
  Eye,
  Film,
  LockKeyhole,
  Pause,
  Play,
  RotateCcw,
  SlidersHorizontal,
  Square,
  Video,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import {
  DEFAULT_SETTINGS,
  initialLabState,
  LabController,
} from "../media/lab-controller";
import type { LabState } from "../media/lab-controller";
import type { ComputePreference, PoseModel } from "../vision/provider";
import { Overlay } from "./Overlay";
import type { OverlaySettings } from "./Overlay";
import { Participants } from "./Participants";

const MODEL_DETAILS: Record<PoseModel, string> = {
  lite: "Lowest inference cost. Start here for live capture.",
  full: "Mid-size model for comparing landmark stability.",
  heavy: "Largest model. Compare detail and inference cost.",
};

const OVERLAYS: { key: keyof OverlaySettings; label: string }[] = [
  { key: "skeleton", label: "Skeleton" },
  { key: "landmarks", label: "Landmarks" },
  { key: "visibility", label: "Low-visibility joints" },
];

const SOURCE_STATUS: Record<LabState["phase"], string> = {
  idle: "No input",
  opening: "Opening input",
  loading: "Loading model",
  ready: "Inference ready",
  error: "Needs attention",
};

function formatTime(time: number) {
  const seconds = Math.floor(time);
  return (
    Math.floor(seconds / 60) + ":" + (seconds % 60).toString().padStart(2, "0")
  );
}

export function Lab() {
  const [state, setState] = useState(initialLabState);
  const [settings, setSettings] = useState(DEFAULT_SETTINGS);
  const [overlays, setOverlays] = useState<OverlaySettings>({
    skeleton: true,
    landmarks: true,
    visibility: true,
  });
  const videoRef = useRef<HTMLVideoElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const controller = useRef<LabController | null>(null);

  useEffect(() => {
    const lab = new LabController(videoRef.current!, setState);
    controller.current = lab;
    return () => {
      controller.current = null;
      lab.dispose();
    };
  }, []);

  function configure(next: typeof settings) {
    setSettings(next);
    controller.current?.configure(next);
  }

  const camera = () => void controller.current?.open({ kind: "camera" });
  const chooseVideo = () => fileRef.current?.click();
  const showVideo = state.width > 0 && !!state.source;
  let phaseText = SOURCE_STATUS[state.phase];
  if (state.phase === "ready") {
    if (state.playing) phaseText = "Running";
    else if (state.source?.kind === "video") {
      phaseText =
        state.duration > 0 && state.time >= state.duration ? "Ended" : "Paused";
    }
  }
  const activeTracks = state.tracking.participants.filter(
    ({ status }) => status === "tracking",
  ).length;
  const processed = state.metrics.processed;
  const skipped = state.metrics.skipped;

  return (
    <>
      <header className="topbar">
        <div className="topbar-inner">
          <div className="brand">
            <img src="./mark.svg" width="36" height="36" alt="" />
            <span>Seizure Drill</span>
          </div>
          <div className="privacy">
            <LockKeyhole size={14} aria-hidden="true" /> On-device processing
          </div>
        </div>
      </header>
      <main className="workspace">
        <div className="page-heading">
          <div>
            <h1>Vision Lab</h1>
            <p>Inspect multi-person pose tracking and posture evidence.</p>
          </div>
        </div>
        <div className="lab-grid grid items-start">
          <div className="monitor-column">
            <section className="panel monitor" aria-labelledby="monitor-title">
              <div className="panel-heading monitor-heading">
                <Aperture size={18} />
                <h2 id="monitor-title">Source monitor</h2>
                <span role="status" className={"source-status " + state.phase}>
                  <span aria-hidden="true" />
                  {phaseText}
                </span>
              </div>
              <div
                className={"viewport" + (showVideo ? " has-video" : "")}
                onDragOver={(event) => {
                  if (event.dataTransfer.types.includes("Files"))
                    event.preventDefault();
                }}
                onDrop={(event) => {
                  event.preventDefault();
                  const file = event.dataTransfer.files[0];
                  if (file)
                    void controller.current?.open({ kind: "video", file });
                }}
              >
                <video
                  ref={videoRef}
                  className={showVideo ? "visible" : ""}
                  muted
                  playsInline
                  preload="auto"
                  aria-label="Input preview"
                />
                <Overlay
                  tracking={state.tracking}
                  width={showVideo ? state.width : 0}
                  height={state.height}
                  settings={overlays}
                />
                {!showVideo && (
                  <>
                    <div aria-hidden="true" className="reticle">
                      <i />
                      <i />
                      <i />
                      <i />
                    </div>
                    <div className="viewport-message">
                      <div className="crosshair">
                        <Crosshair size={31} strokeWidth={1.35} />
                      </div>
                      <strong>
                        {state.phase === "opening"
                          ? "Waiting for input"
                          : "Connect a video source"}
                      </strong>
                      <p>
                        {state.phase === "opening"
                          ? "The preview will appear when the input is ready."
                          : "Use a webcam or drop a local video here."}
                      </p>
                      {state.phase !== "opening" && (
                        <div className="source-actions">
                          <button className="button primary" onClick={camera}>
                            <Video size={16} /> Enable webcam
                          </button>
                          <button
                            className="button secondary"
                            onClick={chooseVideo}
                          >
                            <Film size={16} /> Open video
                          </button>
                        </div>
                      )}
                    </div>
                  </>
                )}
                {showVideo && state.phase === "loading" && (
                  <div className="loading-model" role="status">
                    Preparing MediaPipe {settings.model}…
                  </div>
                )}
              </div>
              <input
                aria-label="Local video file"
                type="file"
                ref={fileRef}
                className="sr-only"
                tabIndex={-1}
                accept="video/*,.mp4,.webm,.mov,.m4v"
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  event.target.value = "";
                  if (file)
                    void controller.current?.open({ kind: "video", file });
                }}
              />
              {state.error && (
                <div className="error-strip" role="alert">
                  <CircleAlert size={17} />
                  <span>{state.error}</span>
                  {state.retryable && (
                    <button
                      className="button compact secondary"
                      onClick={() => controller.current?.retry()}
                    >
                      <RotateCcw size={14} /> Retry model
                    </button>
                  )}
                </div>
              )}
              <div className="monitor-footer">
                <div className="source-name">
                  {state.source?.kind === "camera" ? (
                    <Video size={15} />
                  ) : (
                    <Film size={15} />
                  )}
                  <span title={state.source?.name}>
                    {state.source?.name ?? "No source selected"}
                  </span>
                </div>
                {state.source ? (
                  <div className="capture-controls">
                    {state.source.kind === "video" && (
                      <button className="button compact quiet" onClick={camera}>
                        Use webcam
                      </button>
                    )}
                    <button
                      className="button compact quiet"
                      onClick={chooseVideo}
                    >
                      Open video
                    </button>
                    <button
                      className="button compact secondary"
                      onClick={() => controller.current?.stop()}
                    >
                      <Square size={13} /> Stop input
                    </button>
                  </div>
                ) : (
                  <span className="source-format">Webcam / Local video</span>
                )}
              </div>
              {showVideo && state.source?.kind === "video" && (
                <div className="transport">
                  <button
                    className="button compact secondary"
                    onClick={() => void controller.current?.togglePlayback()}
                    aria-label={state.playing ? "Pause video" : "Play video"}
                  >
                    {state.playing ? <Pause size={15} /> : <Play size={15} />}
                  </button>
                  <span className="mono transport-time">
                    {formatTime(state.time)}
                  </span>
                  <input
                    type="range"
                    aria-label="Video position"
                    min={0}
                    max={state.duration || 1}
                    step={0.001}
                    value={Math.min(state.time, state.duration)}
                    disabled={!state.duration}
                    onChange={(event) =>
                      controller.current?.seek(event.target.valueAsNumber)
                    }
                  />
                  <span className="mono transport-time">
                    {state.duration ? formatTime(state.duration) : "—"}
                  </span>
                </div>
              )}
            </section>
            <section
              className="panel diagnostics"
              aria-labelledby="diagnostics-title"
            >
              <div className="panel-heading">
                <Activity size={17} />
                <h2 id="diagnostics-title">Run diagnostics</h2>
                <span className="panel-count mono">
                  {state.width ? state.width + " × " + state.height : "— × —"}
                </span>
              </div>
              <dl className="metrics">
                <div>
                  <dt>Inference rate</dt>
                  <dd className="mono">
                    <span data-testid="inference-rate">
                      {state.playing
                        ? (state.metrics.fps?.toFixed(1) ?? "—")
                        : "—"}
                    </span>{" "}
                    <small>FPS</small>
                  </dd>
                </div>
                <div>
                  <dt>Mean inference</dt>
                  <dd className="mono">
                    <span data-testid="inference-latency">
                      {state.metrics.inferenceMs?.toFixed(1) ?? "—"}
                    </span>{" "}
                    <small>ms</small>
                  </dd>
                </div>
                <div>
                  <dt>Pipeline p95</dt>
                  <dd className="mono">
                    {state.metrics.pipelineP95Ms?.toFixed(1) ?? "—"}{" "}
                    <small>ms</small>
                  </dd>
                </div>
                <div>
                  <dt>Detections / tracked</dt>
                  <dd className="mono">
                    <span data-testid="pose-count">
                      {state.detections ?? "—"}
                    </span>{" "}
                    <small>/</small>{" "}
                    <span>
                      {state.detections === null ? "—" : activeTracks}
                    </span>
                  </dd>
                </div>
              </dl>
              <div className="diagnostics-footer">
                <span>
                  <Cpu size={14} />{" "}
                  {state.backend
                    ? state.backend.delegate +
                      " · " +
                      (state.backend.execution === "worker"
                        ? "Worker"
                        : "Main thread")
                    : "Backend idle"}
                </span>
                <span className="mono" data-testid="frame-count">
                  {processed} processed · {skipped} skipped
                </span>
              </div>
              {state.backend?.note && (
                <p className="fallback-note" role="status">
                  {state.backend.note}
                </p>
              )}
            </section>
          </div>
          <aside className="sidebar" aria-label="Vision controls and tracks">
            <section
              className="panel settings"
              aria-labelledby="settings-title"
            >
              <div className="panel-heading">
                <SlidersHorizontal size={17} />
                <h2 id="settings-title">Inference settings</h2>
              </div>
              <div className="settings-body">
                <fieldset>
                  <legend>Pose model</legend>
                  <div className="segmented">
                    {(["lite", "full", "heavy"] as const).map((model) => (
                      <label key={model}>
                        <input
                          type="radio"
                          name="model"
                          value={model}
                          checked={settings.model === model}
                          onChange={() => configure({ ...settings, model })}
                        />
                        <span>{model}</span>
                      </label>
                    ))}
                  </div>
                  <p className="field-hint">{MODEL_DETAILS[settings.model]}</p>
                </fieldset>
                <label className="compute-label">
                  <span>Compute backend</span>
                  <span className="select-wrap">
                    <select
                      aria-label="Compute backend"
                      value={settings.compute}
                      onChange={(event) =>
                        configure({
                          ...settings,
                          compute: event.target.value as ComputePreference,
                        })
                      }
                    >
                      <option value="gpu">GPU preferred · CPU fallback</option>
                      <option value="cpu">CPU</option>
                    </select>
                    <ChevronDown size={15} aria-hidden="true" />
                  </span>
                </label>
              </div>
              <fieldset className="overlay-settings">
                <legend className="sr-only">Overlay</legend>
                <div className="overlay-heading" aria-hidden="true">
                  <Eye size={15} /> Overlay
                </div>
                {OVERLAYS.map(({ key, label }) => (
                  <label className="switch-row" key={key}>
                    <span>{label}</span>
                    <input
                      type="checkbox"
                      role="switch"
                      checked={overlays[key]}
                      onChange={(event) =>
                        setOverlays({
                          ...overlays,
                          [key]: event.target.checked,
                        })
                      }
                    />
                    <span aria-hidden="true" className="switch" />
                  </label>
                ))}
              </fieldset>
            </section>
            <Participants
              tracks={state.tracking.participants}
              assignRole={(id, role) =>
                controller.current?.assignRole(id, role)
              }
            />
          </aside>
        </div>
        <footer className="workspace-footer">
          <span>Educational rehearsal only. Use safely staged footage.</span>
          <span>Experimental posture estimates. Technique is unverified.</span>
        </footer>
      </main>
    </>
  );
}
