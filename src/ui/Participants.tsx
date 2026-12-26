import { Users, UserRound } from "lucide-react";
import type {
  ParticipantRole,
  ParticipantTrack,
  Posture,
  Uncertainty,
} from "../contracts";
import { trackColor } from "./Overlay";

const POSTURES: Record<Posture, string> = {
  standing: "Standing",
  supine: "Supine",
  "side-lying": "Side-lying",
};

const REASONS: Record<Uncertainty, string> = {
  "insufficient-landmarks": "Insufficient landmarks",
  "unresolved-orientation": "Orientation unresolved",
  "accumulating-evidence": "Gathering evidence",
  "identity-ambiguous": "Identity ambiguous",
  "identity-unconfirmed": "Tracking location only",
  "stale-observation": "Observation expired",
  "not-observed": "Out of view",
};

export function Participants({
  tracks,
  sourceTimeMs,
  assignRole,
}: {
  tracks: readonly ParticipantTrack[];
  sourceTimeMs: number;
  assignRole: (id: number, role: ParticipantRole | null) => void;
}) {
  const active = tracks.filter((track) => track.status === "tracking").length;
  return (
    <section
      className="panel participants"
      aria-labelledby="participants-title"
    >
      <div className="panel-heading">
        <Users size={17} />
        <h2 id="participants-title">Participants</h2>
        <span className="panel-count mono">{active} active</span>
      </div>
      {tracks.length ? (
        <ul className="track-list">
          {tracks.map((track) => (
            <li className="track" key={track.id}>
              <div className="track-title">
                <span
                  className="track-dot"
                  style={{ backgroundColor: trackColor(track.id) }}
                />
                <strong>Track {track.id}</strong>
                <span
                  className={
                    "track-state " +
                    (track.identity === "provisional"
                      ? "provisional"
                      : track.status)
                  }
                >
                  {track.status === "tracking"
                    ? track.identity === "continuous"
                      ? "Tracked"
                      : "Provisional"
                    : {
                        occluded: "Occluded",
                        ambiguous: "Ambiguous",
                        stale: "Stale",
                      }[track.status]}
                </span>
              </div>
              <label className="track-role">
                <span>Role</span>
                <select
                  aria-label={"Role for track " + track.id}
                  value={track.role ?? ""}
                  disabled={
                    track.status !== "tracking" ||
                    track.identity !== "continuous"
                  }
                  onChange={(event) =>
                    assignRole(
                      track.id,
                      (event.target.value || null) as ParticipantRole | null,
                    )
                  }
                >
                  <option value="">Unassigned</option>
                  <option value="simulated-person">Simulated person</option>
                  <option value="responder">Responder</option>
                </select>
              </label>
              {track.roleConfirmationRequired && (
                <p className="track-reason">Reconfirm this person’s role.</p>
              )}
              <div className="track-measure">
                <span>Last detected</span>
                <span className="mono">
                  {Math.max(
                    0,
                    (sourceTimeMs - track.lastSeenMs) / 1000,
                  ).toFixed(2)}{" "}
                  s ago
                </span>
              </div>
              <div className="track-measure">
                <span>Landmarks visible</span>
                <span className="mono">
                  {track.visibility === null
                    ? "—"
                    : Math.round(track.visibility * 100) + "%"}
                </span>
              </div>
              {track.visibility !== null && (
                <meter
                  min={0}
                  max={1}
                  value={track.visibility}
                  aria-label={"Landmarks visible for track " + track.id}
                />
              )}
              <div className="track-measure posture">
                <span>Posture estimate</span>
                <strong>
                  {track.posture.kind === "observed"
                    ? POSTURES[track.posture.posture]
                    : "Uncertain"}
                </strong>
              </div>
              {track.posture.kind === "uncertain" && (
                <p className="track-reason">{REASONS[track.posture.reason]}</p>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <div className="participants-empty">
          <UserRound size={19} aria-hidden="true" />
          <div>
            <strong>No active tracks</strong>
            <p>
              Roles and posture estimates appear when a participant is tracked.
            </p>
          </div>
        </div>
      )}
    </section>
  );
}
