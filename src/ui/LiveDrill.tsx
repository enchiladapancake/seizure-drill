import { Check, Circle, Video } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { DrillSession } from "../contracts";
import { currentStage, opening } from "../scenario/engine";
import { SEIZURE_PROTOCOL } from "../scenario/protocol";
import { SEIZURE_SCENARIO } from "../scenario/seizure-first-aid";
import {
  DrillController,
  initialDrillState,
} from "../session/drill-controller";
import { FiveMinutes } from "./FiveMinutes";
import { Overlay } from "./Overlay";
import { RolePicker } from "./RolePicker";
import { Shell } from "./Shell";
import { formatTime } from "./time";

const OVERLAY = { skeleton: true, landmarks: false, visibility: false };

export function LiveDrill({
  storylineId,
  record,
  onBack,
  onSession,
}: {
  storylineId: string;
  record: boolean;
  onBack: () => void;
  onSession: (session: DrillSession) => void;
}) {
  const [state, setState] = useState(initialDrillState);
  const videoRef = useRef<HTMLVideoElement>(null);
  const controller = useRef<DrillController | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const complete = useRef(onSession);
  useEffect(() => {
    complete.current = onSession;
  });

  useEffect(() => {
    const drill = new DrillController(
      videoRef.current!,
      SEIZURE_SCENARIO,
      SEIZURE_PROTOCOL,
      setState,
      (session) => complete.current(session),
    );
    controller.current = drill;
    return () => {
      controller.current = null;
      drill.dispose();
    };
  }, []);

  const { lab, progress } = state;
  const stage = progress && currentStage(SEIZURE_SCENARIO, progress);
  const stageId = stage?.id;
  useEffect(() => {
    if (stageId) heading.current?.focus();
  }, [stageId]);

  const tracks = lab.tracking.participants;
  const assigned = new Set(tracks.map(({ role }) => role).filter(Boolean));
  const rolesReady = assigned.size === 2;
  const cameraOn = !!lab.source && lab.width > 0;
  // The first frame can take seconds after the model loads. Starting sooner loses evidence.
  const warmingUp = cameraOn && lab.phase !== "error" && lab.frameMs === null;
  const chosen = new Set(
    progress?.decisions
      .filter((decision) => decision.stageId === stageId)
      .map(({ actionId }) => actionId),
  );
  const simulatedSec = progress?.visits.at(-1)?.simulatedSec ?? 0;

  return (
    <Shell nav={!progress}>
      <main className={"app-width live" + (progress ? " running" : "")}>
        <div className="live-main">
          {!progress && (
            <>
              <h1>Check the camera</h1>
              <p className="lead">
                Place the camera so the whole mat and both people fit in view.
                Stand apart for a moment, then say who is who.
              </p>
              {cameraOn && (
                <RolePicker
                  tracks={tracks}
                  assign={(id, role) =>
                    controller.current?.assignRole(id, role)
                  }
                />
              )}
              {cameraOn && !rolesReady && (
                <p className="quiet-note">
                  You can start without choosing. Camera observations will then
                  be marked as unable to verify.
                </p>
              )}
              <div className="actions-row">
                <button
                  className="btn strong"
                  disabled={!cameraOn || warmingUp}
                  onClick={() => controller.current?.begin(storylineId, record)}
                >
                  {rolesReady || !cameraOn
                    ? "Start rehearsal"
                    : "Start without roles"}
                </button>
                <button className="btn" onClick={onBack}>
                  Back to setup
                </button>
              </div>
            </>
          )}
          {progress && !stage && <p role="status">Preparing your review…</p>}
          {progress && stage && (
            <>
              <div className="story-clock">
                <p>
                  Story time <strong>{formatTime(simulatedSec)}</strong>
                </p>
                <FiveMinutes seconds={simulatedSec} />
              </div>
              <h1 ref={heading} tabIndex={-1}>
                {stage.title}
              </h1>
              <p className="narration">{opening(stage, progress).narration}</p>
              <h2>What do you do? Choose everything you would do now.</h2>
              <div className="choices">
                {stage.actionIds.map((id) => (
                  <button
                    key={stage.id + id}
                    className="choice"
                    aria-pressed={chosen.has(id)}
                    onClick={() => controller.current?.choose(id)}
                  >
                    {chosen.has(id) ? (
                      <Check size={18} aria-hidden="true" />
                    ) : (
                      <Circle size={18} aria-hidden="true" />
                    )}
                    {SEIZURE_SCENARIO.actions[id]}
                  </button>
                ))}
              </div>
              {chosen.has("call-911") && (
                <p className="notice" role="status">
                  Simulated call noted. This app cannot place a real call.
                </p>
              )}
              <div className="actions-row">
                <button
                  className="btn strong"
                  onClick={() => controller.current?.advance()}
                >
                  {stage === SEIZURE_SCENARIO.stages.at(-1)
                    ? "Finish and review"
                    : "Continue the story"}
                </button>
                <button
                  className="btn"
                  onClick={() => controller.current?.end()}
                >
                  Stop rehearsal
                </button>
              </div>
            </>
          )}
        </div>

        <div className="live-side">
          <div className="camera-frame">
            <video
              ref={videoRef}
              className={cameraOn ? "visible" : ""}
              muted
              playsInline
              aria-label="Camera preview"
            />
            <Overlay
              tracking={lab.tracking}
              width={cameraOn ? lab.width : 0}
              height={lab.height}
              settings={OVERLAY}
              noun="Person"
            />
            {!cameraOn && (
              <div className="camera-off">
                <button
                  className="btn strong"
                  disabled={lab.phase === "opening"}
                  onClick={() => controller.current?.openCamera()}
                >
                  <Video size={18} aria-hidden="true" />
                  {lab.phase === "opening"
                    ? "Waiting for the camera"
                    : "Turn on camera"}
                </button>
              </div>
            )}
            {state.recording === "on" && progress && (
              <p className="recording">Recording</p>
            )}
          </div>
          {lab.error && (
            <div className="notice" role="alert">
              <p>{lab.error}</p>
              {lab.retryable && (
                <button
                  className="btn"
                  onClick={() => controller.current?.retryModel()}
                >
                  Try camera reading again
                </button>
              )}
            </div>
          )}
          {warmingUp && (
            <p className="quiet-note" role="status">
              Getting the camera reading ready…
            </p>
          )}
          {state.recording === "failed" && (
            <p className="notice" role="alert">
              Video recording stopped. The rehearsal continues and your choices
              are still saved for review.
            </p>
          )}
          {stage && (
            <>
              <dl className="staging">
                <div>
                  <dt>Person playing Alex</dt>
                  <dd>{stage.staging["simulated-person"]}</dd>
                </div>
                <div>
                  <dt>Responder</dt>
                  <dd>{stage.staging.responder}</dd>
                </div>
              </dl>
              <details className="role-check" open={!rolesReady}>
                <summary>
                  {rolesReady
                    ? "Camera can tell who is who"
                    : "Camera does not know who is who"}
                </summary>
                <RolePicker
                  tracks={tracks}
                  assign={(id, role) =>
                    controller.current?.assignRole(id, role)
                  }
                />
              </details>
            </>
          )}
        </div>
      </main>
    </Shell>
  );
}
