import { ChevronDown, Pause, Play } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { assess } from "../assessment/assess";
import type {
  ActionEvidence,
  CriterionResult,
  DrillSession,
  EvidenceBasis,
} from "../contracts";
import { UNCERTAINTY_LABELS } from "../recognition/labels";
import { fill } from "../scenario/engine";
import { SEIZURE_PROTOCOL } from "../scenario/protocol";
import { SEIZURE_SCENARIO } from "../scenario/seizure-first-aid";
import { momentAt, toSourceMs, toVideoSeconds } from "../session/replay";
import { BASES, Basis, Outcome } from "./Outcome";
import { Shell } from "./Shell";
import { formatTime } from "../time";

const LANES: { id: string; label: string }[] = [
  { id: "person-present", label: "Alex in view" },
  { id: "responder-present", label: "Responder in view" },
  { id: "responder-near", label: "Responder near Alex" },
  { id: "side-lying", label: "Alex on side" },
  { id: "back-to-side", label: "Back-to-side change" },
];

const GROUPS: { basis: EvidenceBasis; title: string }[] = [
  { basis: "recorded-choice", title: "Your choices" },
  { basis: "experimental", title: "What the camera could see" },
  { basis: "unverified", title: "What this app cannot check" },
];

const MAX_DRIFT_MS = 750;

function describe(item: ActionEvidence) {
  return "reason" in item
    ? "No reading: " + UNCERTAINTY_LABELS[item.reason].toLowerCase()
    : item.observation;
}

export function Review({
  session,
  onDeleteRecording,
  onDelete,
}: {
  session: DrillSession;
  onDeleteRecording: () => void;
  onDelete: () => void;
}) {
  const { recording, startMs, endMs, progress } = session;
  const result = useMemo(
    () => assess(session, SEIZURE_SCENARIO, SEIZURE_PROTOCOL),
    [session],
  );
  const [position, setPosition] = useState(startMs);
  const [playing, setPlaying] = useState(false);
  const [ready, setReady] = useState(false);
  const [videoError, setVideoError] = useState(false);
  const [driftMs, setDriftMs] = useState(0);
  const videoRef = useRef<HTMLVideoElement>(null);
  const player = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const video = videoRef.current;
    if (!recording || !video) return;
    const url = URL.createObjectURL(recording.blob);
    let measuring = false;
    let frame = 0;
    const settle = () => {
      setDriftMs(
        Math.abs(video.duration * 1000 - (recording.endMs - recording.startMs)),
      );
      setReady(true);
    };
    const onMetadata = () => {
      if (Number.isFinite(video.duration)) return settle();
      // MediaRecorder files omit their duration until the browser seeks to the end.
      measuring = true;
      video.currentTime = 1e7;
    };
    const onSeeked = () => {
      if (!measuring) return;
      measuring = false;
      video.currentTime = 0;
      settle();
    };
    const follow = () => {
      if (!measuring) setPosition(toSourceMs(recording, video.currentTime));
      frame = video.paused ? 0 : requestAnimationFrame(follow);
    };
    const onPlay = () => {
      setPlaying(true);
      if (!frame) follow();
    };
    const onPause = () => setPlaying(false);
    const onError = () => setVideoError(true);
    video.addEventListener("loadedmetadata", onMetadata);
    video.addEventListener("seeked", onSeeked);
    video.addEventListener("play", onPlay);
    video.addEventListener("pause", onPause);
    video.addEventListener("error", onError);
    video.src = url;
    return () => {
      cancelAnimationFrame(frame);
      video.removeEventListener("loadedmetadata", onMetadata);
      video.removeEventListener("seeked", onSeeked);
      video.removeEventListener("play", onPlay);
      video.removeEventListener("pause", onPause);
      video.removeEventListener("error", onError);
      video.pause();
      video.removeAttribute("src");
      video.load();
      URL.revokeObjectURL(url);
      setReady(false);
      setPlaying(false);
    };
  }, [recording]);

  function seek(sourceMs: number) {
    setPosition(sourceMs);
    const video = videoRef.current;
    if (recording && video && ready)
      video.currentTime = Math.min(
        toVideoSeconds(recording, sourceMs),
        video.duration,
      );
  }

  function jump(sourceMs: number) {
    videoRef.current?.pause();
    seek(sourceMs);
    player.current?.scrollIntoView({ block: "nearest" });
  }

  const length = Math.max(1, endMs - startMs);
  const at = (ms: number) =>
    Math.min(100, Math.max(0, ((ms - startMs) / length) * 100)) + "%";
  const span = (from: number, to: number) => ({
    left: at(from),
    width: "calc(" + at(to) + " - " + at(from) + ")",
  });
  const clock = (ms: number) => formatTime(Math.max(0, ms - startMs) / 1000);
  const actionLabel = (id: string) =>
    fill(SEIZURE_SCENARIO.actions[id]!, progress.plan);
  const moment = momentAt(session, SEIZURE_SCENARIO, position);
  const storyline = SEIZURE_SCENARIO.storylines.find(
    ({ id }) => id === progress.storylineId,
  );

  return (
    <Shell>
      <main className="app-width review">
        <div className="review-head">
          <div>
            <h1>Review your rehearsal</h1>
            <p>
              {SEIZURE_SCENARIO.title}. {storyline?.title}.{" "}
              {new Date(session.startedAt).toLocaleString([], {
                dateStyle: "medium",
                timeStyle: "short",
              })}
            </p>
            <p>
              Your plan: call 911{" "}
              {progress.plan.callAfterMin
                ? "after " + formatTime(progress.plan.callAfterMin * 60)
                : "as soon as a seizure starts"}
              , contact {progress.plan.contact}.
            </p>
          </div>
          <div className="actions-row">
            <a className="btn" href="#/rehearse">
              Rehearse again
            </a>
            <button
              className="btn"
              onClick={() => {
                if (window.confirm("Delete this rehearsal and its video?"))
                  onDelete();
              }}
            >
              Delete rehearsal
            </button>
          </div>
        </div>
        {session.interruption && (
          <p className="notice">
            {session.interruption} Parts that did not finish are marked as
            unable to verify.
          </p>
        )}

        <div className="review-grid">
          <section
            className="replay"
            aria-labelledby="replay-title"
            ref={player}
          >
            <h2 id="replay-title">Replay</h2>
            {recording ? (
              <video
                ref={videoRef}
                muted
                playsInline
                preload="auto"
                aria-label="Rehearsal recording"
              />
            ) : (
              <p className="no-video">
                No video is stored. You can still step through the timeline.
              </p>
            )}
            {videoError && (
              <p className="notice" role="alert">
                This browser could not play the recording. The timeline and
                results still work.
              </p>
            )}
            <div className="scrub">
              {recording && (
                <button
                  className="btn"
                  disabled={!ready}
                  aria-label={playing ? "Pause replay" : "Play replay"}
                  onClick={() => {
                    const video = videoRef.current!;
                    if (playing) video.pause();
                    else void video.play().catch(() => setVideoError(true));
                  }}
                >
                  {playing ? <Pause size={17} /> : <Play size={17} />}
                </button>
              )}
              <input
                type="range"
                aria-label="Replay position"
                aria-valuetext={clock(position)}
                min={startMs}
                max={endMs}
                step={10}
                value={position}
                disabled={!!recording && !ready}
                onChange={(event) => seek(event.target.valueAsNumber)}
              />
              <span className="clock">
                {clock(position)} / {clock(endMs)}
              </span>
            </div>
            {driftMs > MAX_DRIFT_MS && (
              <p className="notice">
                The video length differs from the rehearsal clock by{" "}
                {(driftMs / 1000).toFixed(1)} s, so positions may be slightly
                off.
              </p>
            )}

            <div className="lanes">
              <div className="lane story">
                <span>Story</span>
                <div>
                  {progress.visits.map((visit) => (
                    <button
                      key={visit.stageId}
                      style={span(
                        visit.start.timestampMs,
                        visit.end?.timestampMs ?? endMs,
                      )}
                      onClick={() => jump(visit.start.timestampMs)}
                      title={
                        SEIZURE_SCENARIO.stages.find(
                          ({ id }) => id === visit.stageId,
                        )?.title
                      }
                    >
                      {
                        SEIZURE_SCENARIO.stages.find(
                          ({ id }) => id === visit.stageId,
                        )?.title
                      }
                    </button>
                  ))}
                </div>
              </div>
              <div className="lane marks">
                <span>Choices</span>
                <div>
                  {progress.decisions.map((decision) => (
                    <button
                      key={decision.stageId + decision.actionId}
                      style={{ left: at(decision.time.timestampMs) }}
                      aria-label={
                        "Go to " +
                        clock(decision.time.timestampMs) +
                        ", " +
                        actionLabel(decision.actionId)
                      }
                      title={actionLabel(decision.actionId)}
                      onClick={() => jump(decision.time.timestampMs)}
                    />
                  ))}
                </div>
              </div>
              {LANES.map(({ id, label }) => (
                <div className="lane" key={id}>
                  <span>{label}</span>
                  <div aria-hidden="true">
                    {session.evidence
                      .filter(
                        (item) => item.actionId === id && !("reason" in item),
                      )
                      .map((item) => (
                        <i
                          key={item.time.startMs}
                          className={item.state}
                          style={span(item.time.startMs, item.time.endMs)}
                        />
                      ))}
                  </div>
                </div>
              ))}
              <div className="playhead-area" aria-hidden="true">
                <i style={{ left: at(position) }} />
              </div>
            </div>
            <p className="lane-key">
              Solid means seen, outlined means readable but not seen, and blank
              means no usable reading. Camera lanes are experimental.
            </p>

            <div className="moment">
              <h3>
                At {clock(position)}
                {moment.stage && ": " + moment.stage.title}
              </h3>
              {moment.readings.length ? (
                <ul>
                  {LANES.flatMap(({ id, label }) => {
                    const reading = moment.readings.find(
                      ({ actionId }) => actionId === id,
                    );
                    return reading
                      ? [
                          <li key={id}>
                            <span>{label}</span> {describe(reading)}
                          </li>,
                        ]
                      : [];
                  })}
                </ul>
              ) : (
                <p>No camera reading at this moment.</p>
              )}
            </div>
            {recording && (
              <button
                className="btn"
                onClick={() => {
                  if (window.confirm("Delete the video and keep the results?"))
                    onDeleteRecording();
                }}
              >
                Delete video only
              </button>
            )}
          </section>

          <div className="findings">
            {GROUPS.map(({ basis, title }) => (
              <section key={basis} aria-labelledby={"group-" + basis}>
                <h2 id={"group-" + basis}>{title}</h2>
                <p>
                  <Basis basis={basis} /> {BASES[basis].note}
                </p>
                {result.criteria
                  .filter((item) => item.basis === basis)
                  .map((item) => (
                    <Finding
                      key={item.criterion.id}
                      item={item}
                      clock={clock}
                      actionLabel={actionLabel}
                      jump={jump}
                    />
                  ))}
              </section>
            ))}
            <p className="quiet-note">
              Guidance version {session.protocol.version}, scenario version{" "}
              {session.scenario.version}, assessment rules {result.rulesVersion}
              . {SEIZURE_PROTOCOL.review.note}
            </p>
          </div>
        </div>
      </main>
    </Shell>
  );
}

function Finding({
  item,
  clock,
  actionLabel,
  jump,
}: {
  item: CriterionResult;
  clock: (ms: number) => string;
  actionLabel: (id: string) => string;
  jump: (ms: number) => void;
}) {
  const { criterion, coverage, decisions, evidence, windows } = item;
  // Brief flickers stay in the evidence and the timeline. Listing them would bury the rest.
  const moments = evidence.filter(
    ({ time, state }) =>
      time.endMs - time.startMs >= 500 &&
      (state === "observed" || state === "absent"),
  );
  return (
    <details className={"finding " + item.basis}>
      <summary>
        <span>{criterion.label}</span>
        <Outcome outcome={item.outcome} />
        <ChevronDown size={18} aria-hidden="true" />
      </summary>
      <div className="finding-body">
        <p>{item.rationale}</p>
        {(decisions.length > 0 || moments.length > 0) && (
          <ul className="moments">
            {decisions.map((decision) => (
              <li key={decision.stageId + decision.actionId}>
                <button
                  className="btn"
                  onClick={() => jump(decision.time.timestampMs)}
                >
                  Go to {clock(decision.time.timestampMs)}
                </button>
                <span>
                  You chose “{actionLabel(decision.actionId)}” at story time{" "}
                  {formatTime(decision.storySec)}
                </span>
              </li>
            ))}
            {moments.map((moment) => {
              const source = moment.provenance[0];
              return (
                <li key={moment.time.startMs}>
                  <button
                    className="btn"
                    onClick={() => jump(moment.time.startMs)}
                  >
                    Go to {clock(moment.time.startMs)}
                  </button>
                  <span>
                    {describe(moment)} until {clock(moment.time.endMs)}
                    {"participantId" in moment &&
                      ", Person " + moment.participantId}
                    <small>
                      {moment.samples} frames, tracking segment{" "}
                      {moment.time.segment}
                      {source?.kind === "pose-model" &&
                        ", " +
                          source.provider +
                          " " +
                          source.model +
                          ", rules " +
                          source.ruleVersion}
                    </small>
                  </span>
                </li>
              );
            })}
          </ul>
        )}
        {!decisions.length && !moments.length && windows.length > 0 && (
          <button className="btn" onClick={() => jump(windows[0]!.startMs)}>
            Go to {clock(windows[0]!.startMs)}, where this could happen
          </button>
        )}
        <dl>
          <div>
            <dt>Coverage</dt>
            <dd>
              {coverage
                ? (coverage.readableMs / 1000).toFixed(1) +
                  " s readable of " +
                  (coverage.windowMs / 1000).toFixed(1) +
                  " s. Longest gap " +
                  (coverage.longestGapMs / 1000).toFixed(1) +
                  " s."
                : item.basis === "recorded-choice"
                  ? "Logged on screen, so camera coverage does not apply."
                  : "No supported observation."}
            </dd>
          </div>
          <div>
            <dt>Guidance</dt>
            {criterion.references.map(({ sourceId, quote }) => {
              const source = SEIZURE_PROTOCOL.sources.find(
                ({ id }) => id === sourceId,
              )!;
              return (
                <dd key={sourceId + quote}>
                  “{quote}”{" "}
                  <a href={source.url} target="_blank" rel="noreferrer">
                    {source.publisher}
                  </a>
                </dd>
              );
            })}
          </div>
        </dl>
      </div>
    </details>
  );
}
