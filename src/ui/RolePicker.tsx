import type { ParticipantRole, ParticipantTrack } from "../contracts";
import { trackColor } from "./Overlay";

const ROLES: { role: ParticipantRole; label: string }[] = [
  { role: "simulated-person", label: "Who is playing Alex?" },
  { role: "responder", label: "Who is responding?" },
];

export function RolePicker({
  tracks,
  assign,
}: {
  tracks: readonly ParticipantTrack[];
  assign: (id: number, role: ParticipantRole) => void;
}) {
  const people = tracks.filter(
    ({ status, identity }) =>
      status === "tracking" && identity === "continuous",
  );
  return (
    <div className="roles">
      {ROLES.map(({ role, label }) => (
        <div role="group" aria-label={label} key={role}>
          <p>{label}</p>
          {people.length ? (
            people.map((track) => (
              <button
                type="button"
                className="btn"
                key={track.id}
                aria-pressed={track.role === role}
                onClick={() => assign(track.id, role)}
              >
                <span
                  className="person-dot"
                  style={{ backgroundColor: trackColor(track.id) }}
                />
                Person {track.id}
              </button>
            ))
          ) : (
            <span className="quiet-note">No one is clearly in view yet.</span>
          )}
        </div>
      ))}
      {tracks.some((track) => track.roleConfirmationRequired) && (
        <p className="notice" role="status">
          Tracking was interrupted. Choose again so the camera notes go to the
          right person.
        </p>
      )}
    </div>
  );
}
