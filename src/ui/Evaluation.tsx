import { ClipboardCheck, Download, Play, Plus, Square, X } from "lucide-react";
import { useRef, useState } from "react";
import {
  matchesRecording,
  parseAnnotations,
  saveCheckpoint,
  SUBJECTS,
  TRUTH_POSTURES,
} from "../evaluation/annotations";
import type {
  Annotations,
  Checkpoint,
  ImagePoint,
  RecordingMetadata,
  Subject,
  TruthPosture,
} from "../evaluation/annotations";
import { benchmarkCsv } from "../evaluation/metrics";
import type { BenchmarkReport } from "../evaluation/metrics";

const LABEL: Record<TruthPosture, string> = {
  standing: "Standing",
  supine: "Supine",
  "side-lying": "Side-lying",
  other: "Other posture",
  unknown: "Unknown posture",
};

function timestamp(ms: number) {
  const sec = Math.floor(ms / 1000);
  return (
    Math.floor(sec / 60) +
    ":" +
    (sec % 60).toString().padStart(2, "0") +
    "." +
    (ms % 1000).toString().padStart(3, "0")
  );
}

function download(name: string, body: string, type: string) {
  const url = URL.createObjectURL(new Blob([body], { type }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function number(value: number | null, digits = 0) {
  return value === null ? "—" : value.toFixed(digits);
}
function percent(value: number | null) {
  return value === null ? "—" : (value * 100).toFixed(0) + "%";
}

interface EvaluationProps {
  recording: RecordingMetadata | null;
  timeMs: number;
  checkpoints: readonly Checkpoint[];
  setCheckpoints: (checkpoints: readonly Checkpoint[]) => void;
  draft: Checkpoint | null;
  setDraft: (draft: Checkpoint | null) => void;
  point: Partial<ImagePoint>;
  setPoint: (point: Partial<ImagePoint>) => void;
  captureTime: () => number | null;
  seek: (seconds: number) => void;
  run: (annotations: Annotations) => void;
  cancel: () => void;
  running: boolean;
  reports: readonly BenchmarkReport[];
}

export function Evaluation({
  recording,
  timeMs,
  checkpoints,
  setCheckpoints,
  draft,
  setDraft,
  point,
  setPoint,
  captureTime,
  seek,
  run,
  cancel,
  running,
  reports,
}: EvaluationProps) {
  const [subject, setSubject] = useState<Subject>("A");
  const [posture, setPosture] = useState<TruthPosture>("standing");
  const [error, setError] = useState<string | null>(null);
  const importRef = useRef<HTMLInputElement>(null);
  const last = reports.at(-1);
  const annotations: Annotations | null = recording
    ? { version: 1, recording, checkpoints }
    : null;

  function startDraft(checkpoint?: Checkpoint) {
    const sourceTime = captureTime();
    if (sourceTime === null) {
      setError("Wait for the preview to finish seeking, then try again.");
      return;
    }
    if (checkpoint) seek(checkpoint.timeMs / 1000);
    setDraft(
      checkpoint ??
        checkpoints.find(({ timeMs }) => timeMs === sourceTime) ?? {
          timeMs: sourceTime,
          people: [],
        },
    );
    setPoint({});
    setSubject("A");
    setError(null);
  }

  function addPerson() {
    if (!draft || point.x === undefined || point.y === undefined) return;
    const people = draft.people.filter((person) => person.subject !== subject);
    setDraft({
      ...draft,
      people: [...people, { subject, posture, x: point.x, y: point.y }],
    });
    setPoint({});
    setSubject(
      SUBJECTS.find(
        (id) =>
          id !== subject && !people.some((person) => person.subject === id),
      ) ?? subject,
    );
    setError(null);
  }

  return (
    <section className="panel evaluation" aria-labelledby="evaluation-title">
      <div className="panel-heading">
        <ClipboardCheck size={17} />
        <h2 id="evaluation-title">Recording evaluation</h2>
      </div>
      {!recording ? (
        <div className="evaluation-body">
          <p className="field-hint">
            Open a local MP4 or WebM with a known duration to annotate and
            evaluate it.
          </p>
        </div>
      ) : (
        <div className="evaluation-body">
          <div className="evaluation-toolbar">
            <div>
              <h3>Ground truth</h3>
              <p className="field-hint">
                Label each visible person with a consistent letter. Predictions
                stay hidden while you annotate.
              </p>
            </div>
            <strong className="mono">{timestamp(timeMs)}</strong>
          </div>
          <div className="evaluation-actions">
            <button
              className="button compact secondary"
              disabled={running || !!draft}
              onClick={() => startDraft()}
            >
              <Plus size={14} /> New checkpoint
            </button>
            <button
              className="button compact quiet"
              disabled={running || !!draft}
              onClick={() => importRef.current?.click()}
            >
              Import labels
            </button>
            <button
              className="button compact quiet"
              disabled={!checkpoints.length}
              onClick={() =>
                download(
                  "vision-annotations.private.json",
                  JSON.stringify(annotations, null, 2),
                  "application/json",
                )
              }
            >
              <Download size={14} /> Save private labels
            </button>
          </div>
          <input
            type="file"
            aria-label="Annotation JSON"
            className="sr-only"
            tabIndex={-1}
            accept=".json,application/json"
            ref={importRef}
            onChange={async (event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (!file || !annotations || running || draft) return;
              try {
                if (file.size > 2_000_000)
                  throw new Error("Annotation JSON must be under 2 MB.");
                const imported = parseAnnotations(await file.text());
                if (!matchesRecording(imported.recording, recording))
                  throw new Error(
                    "The labels belong to a different recording.",
                  );
                setCheckpoints(imported.checkpoints);
                setError(null);
              } catch (failure) {
                setError(
                  failure instanceof Error
                    ? failure.message
                    : "Could not import labels.",
                );
              }
            }}
          />
          {draft && (
            <div className="annotation-draft">
              <div className="evaluation-toolbar">
                <h3>
                  Checkpoint at{" "}
                  <span className="mono">{timestamp(draft.timeMs)}</span>
                </h3>
                <button
                  className="button compact quiet"
                  onClick={() => {
                    setDraft(null);
                    setPoint({});
                    setError(null);
                  }}
                >
                  <X size={14} /> Discard edits
                </button>
              </div>
              <p className="field-hint">
                Click the center of the person’s visible torso in the preview,
                or enter image coordinates.
              </p>
              <div className="annotation-fields">
                <label>
                  Participant
                  <select
                    value={subject}
                    onChange={(event) =>
                      setSubject(event.target.value as Subject)
                    }
                  >
                    {SUBJECTS.map((id) => (
                      <option key={id}>{id}</option>
                    ))}
                  </select>
                </label>
                <label>
                  Ground-truth posture
                  <select
                    value={posture}
                    onChange={(event) =>
                      setPosture(event.target.value as TruthPosture)
                    }
                  >
                    {TRUTH_POSTURES.map((value) => (
                      <option value={value} key={value}>
                        {LABEL[value]}
                      </option>
                    ))}
                  </select>
                </label>
                {(["x", "y"] as const).map((axis) => (
                  <label key={axis}>
                    {axis.toUpperCase()} (%)
                    <input
                      id={"annotation-position-" + axis}
                      type="number"
                      min={0}
                      max={100}
                      step="any"
                      value={
                        point[axis] === undefined
                          ? ""
                          : Number((point[axis] * 100).toFixed(2))
                      }
                      onChange={(event) => {
                        const value = event.currentTarget.valueAsNumber;
                        setPoint({
                          ...point,
                          [axis]:
                            Number.isFinite(value) && value >= 0 && value <= 100
                              ? value / 100
                              : undefined,
                        });
                      }}
                    />
                  </label>
                ))}
                <button
                  className="button compact secondary"
                  disabled={point.x === undefined || point.y === undefined}
                  onClick={addPerson}
                >
                  Set participant
                </button>
              </div>
              {!!draft.people.length && (
                <ul className="annotation-people">
                  {draft.people.map((person) => (
                    <li key={person.subject}>
                      <span>
                        <strong>{person.subject}</strong> ·{" "}
                        {LABEL[person.posture]}
                      </span>
                      <button
                        className="button compact quiet"
                        aria-label={"Remove participant " + person.subject}
                        onClick={() =>
                          setDraft({
                            ...draft,
                            people: draft.people.filter(
                              (item) => item !== person,
                            ),
                          })
                        }
                      >
                        <X size={14} />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              <div className="evaluation-actions">
                <button
                  className="button compact primary"
                  disabled={point.x !== undefined || point.y !== undefined}
                  onClick={() => {
                    try {
                      setCheckpoints(saveCheckpoint(checkpoints, draft));
                      setDraft(null);
                      setPoint({});
                      setError(null);
                    } catch (failure) {
                      setError(
                        failure instanceof Error
                          ? failure.message
                          : "Could not save checkpoint.",
                      );
                    }
                  }}
                >
                  {draft.people.length
                    ? "Save checkpoint"
                    : "Save as no visible people"}
                </button>
              </div>
            </div>
          )}
          {error && (
            <p className="validation-error" role="alert">
              {error}
            </p>
          )}
          {!!checkpoints.length && (
            <ul className="checkpoint-list" aria-label="Saved checkpoints">
              {checkpoints.map((checkpoint) => (
                <li key={checkpoint.timeMs}>
                  <button
                    className="button compact quiet mono"
                    disabled={running || !!draft}
                    onClick={() => startDraft(checkpoint)}
                  >
                    {timestamp(checkpoint.timeMs)}
                  </button>
                  <span>
                    {checkpoint.people.length
                      ? checkpoint.people
                          .map(
                            ({ subject, posture }) =>
                              subject + " · " + LABEL[posture],
                          )
                          .join(" / ")
                      : "No visible people"}
                  </span>
                  <button
                    className="button compact quiet"
                    aria-label={
                      "Remove checkpoint at " + timestamp(checkpoint.timeMs)
                    }
                    disabled={running || !!draft}
                    onClick={() =>
                      setCheckpoints(
                        checkpoints.filter((item) => item !== checkpoint),
                      )
                    }
                  >
                    <X size={14} />
                  </button>
                </li>
              ))}
            </ul>
          )}
          <div className="benchmark-controls">
            <div className="evaluation-toolbar">
              <div>
                <h3>Full recording pass</h3>
                <p className="field-hint">
                  The selected model runs from the first frame to the end at
                  normal playback speed.
                </p>
              </div>
              {running ? (
                <button className="button compact secondary" onClick={cancel}>
                  <Square size={14} /> Cancel pass
                </button>
              ) : (
                <button
                  className="button compact primary"
                  disabled={!checkpoints.length || !!draft}
                  onClick={() => {
                    if (annotations) run(annotations);
                  }}
                >
                  <Play size={14} /> Run benchmark
                </button>
              )}
            </div>
            {running && (
              <progress
                aria-label="Benchmark progress"
                max={recording.durationMs}
                value={Math.min(timeMs, recording.durationMs)}
              />
            )}
          </div>
          {last && (
            <div className="benchmark-results">
              <div className="evaluation-toolbar">
                <h3>Completed passes</h3>
                <div className="evaluation-actions">
                  <button
                    className="button compact secondary"
                    onClick={() =>
                      download(
                        "vision-benchmark.json",
                        JSON.stringify(reports, null, 2),
                        "application/json",
                      )
                    }
                  >
                    Export JSON
                  </button>
                  <button
                    className="button compact secondary"
                    onClick={() =>
                      download(
                        "vision-benchmark.csv",
                        benchmarkCsv(reports),
                        "text/csv",
                      )
                    }
                  >
                    Export CSV
                  </button>
                </div>
              </div>
              <div className="evaluation-table">
                <table>
                  <thead>
                    <tr>
                      <th scope="col">Model / backend</th>
                      <th scope="col">Aligned</th>
                      <th scope="col">Misses</th>
                      <th scope="col">ID switches</th>
                      <th scope="col">Posture coverage</th>
                      <th scope="col">False confirmation</th>
                      <th scope="col">FPS</th>
                      <th scope="col">p95 pipeline</th>
                    </tr>
                  </thead>
                  <tbody>
                    {reports.map((report, index) => (
                      <tr key={index}>
                        <th scope="row">
                          {report.settings.model} ·{" "}
                          {report.settings.detectionProfile} ·{" "}
                          {report.backend.delegate}/{report.backend.execution}
                        </th>
                        <td>
                          {report.scores.alignedCheckpoints}/
                          {report.scores.checkpoints}
                        </td>
                        <td>
                          {report.scores.detectionMisses}/
                          {report.scores.visibleWithFrame}
                        </td>
                        <td>{report.scores.identitySwitches}</td>
                        <td>{percent(report.scores.postureCoverage)}</td>
                        <td>
                          {report.scores.falseConfirmations}/
                          {report.scores.scoredConfirmations}
                        </td>
                        <td>{number(report.performance.fps, 1)}</td>
                        <td>{number(report.performance.pipeline.p95Ms)} ms</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="field-hint">
                Latest pass · mean alignment error{" "}
                {number(last.scores.meanTimestampErrorMs, 1)} ms · mean
                inference {number(last.performance.inference.meanMs, 1)} ms ·
                {last.scores.reacquisitionIdChanges} ID changes after a gap ·
                {last.scores.ambiguousMatches} ambiguous matches
              </p>
              <div className="evaluation-table">
                <table>
                  <caption>Latest pass posture scores</caption>
                  <thead>
                    <tr>
                      <th scope="col">Posture</th>
                      <th scope="col">Precision</th>
                      <th scope="col">Recall</th>
                      <th scope="col">TP / FP / FN</th>
                    </tr>
                  </thead>
                  <tbody>
                    {Object.entries(last.scores.postures).map(
                      ([key, value]) => (
                        <tr key={key}>
                          <th scope="row">{LABEL[key as TruthPosture]}</th>
                          <td>{percent(value.precision)}</td>
                          <td>{percent(value.recall)}</td>
                          <td>
                            {value.tp} / {value.fp} / {value.fn}
                          </td>
                        </tr>
                      ),
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
