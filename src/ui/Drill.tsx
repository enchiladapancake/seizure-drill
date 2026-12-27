import { useState } from "react";
import type { DrillSession } from "../contracts";
import { SEIZURE_SCENARIO } from "../scenario/seizure-first-aid";
import { LiveDrill } from "./LiveDrill";
import { Shell } from "./Shell";

const SAFETY = [
  "Everyone taking part is an adult who has agreed to this and can stop at any time.",
  "There is a mat on clear floor. Nobody will be pushed, pulled, lifted or held.",
  "Nobody will act out shaking, put anything in a mouth or use real medication.",
];

export function Drill({
  onSession,
}: {
  onSession: (session: DrillSession) => void;
}) {
  const [storyline, setStoryline] = useState(
    SEIZURE_SCENARIO.storylines[0]!.id,
  );
  const [record, setRecord] = useState(false);
  const [ready, setReady] = useState(false);

  if (ready)
    return (
      <LiveDrill
        storylineId={storyline}
        record={record}
        onBack={() => setReady(false)}
        onSession={onSession}
      />
    );

  return (
    <Shell>
      <main className="app-width setup">
        <h1>Set up the rehearsal</h1>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            setReady(true);
          }}
        >
          <fieldset>
            <legend>Choose a storyline</legend>
            <div className="storylines">
              {SEIZURE_SCENARIO.storylines.map(({ id, title, description }) => (
                <label key={id}>
                  <input
                    type="radio"
                    name="storyline"
                    value={id}
                    checked={storyline === id}
                    onChange={() => setStoryline(id)}
                  />
                  <span>
                    <strong>{title}</strong>
                    {description}
                  </span>
                </label>
              ))}
            </div>
          </fieldset>
          <fieldset>
            <legend>Agree on safety</legend>
            {SAFETY.map((text) => (
              <label className="check" key={text}>
                <input type="checkbox" required />
                <span>{text}</span>
              </label>
            ))}
          </fieldset>
          <fieldset>
            <legend>Video replay</legend>
            <label className="check">
              <input
                type="checkbox"
                checked={record}
                onChange={(event) => setRecord(event.target.checked)}
              />
              <span>
                <strong>Record video. Everyone in view has agreed.</strong>
                There is no sound. The video stays in this tab, is never
                uploaded, and is gone when you delete it or close the tab.
              </span>
            </label>
          </fieldset>
          <button className="btn strong" type="submit">
            Continue to camera
          </button>
        </form>
      </main>
    </Shell>
  );
}
