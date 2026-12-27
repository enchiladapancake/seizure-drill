import { useState } from "react";
import type { DrillSession } from "../contracts";
import {
  PLAN_LIMIT_NOTE,
  SEIZURE_SCENARIO,
} from "../scenario/seizure-first-aid";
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
  const [callAfter, setCallAfter] = useState("");
  const [contact, setContact] = useState("");
  const [ready, setReady] = useState(false);

  if (ready)
    return (
      <LiveDrill
        storylineId={storyline}
        plan={{ callAfterMin: Number(callAfter), contact: contact.trim() }}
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
          <fieldset className="plan-form">
            <legend>Your action plan</legend>
            <p>
              Copy these from the plan of the person you support. The app does
              not suggest or check them.
            </p>
            <label>
              Call 911
              <select
                required
                value={callAfter}
                onChange={(event) => setCallAfter(event.target.value)}
              >
                <option value="">Choose a time</option>
                <option value="0">As soon as a seizure starts</option>
                {[1, 2, 3, 4, 5].map((minutes) => (
                  <option key={minutes} value={minutes}>
                    After {minutes} {minutes === 1 ? "minute" : "minutes"}
                  </option>
                ))}
              </select>
            </label>
            <p className="quiet-note">{PLAN_LIMIT_NOTE}</p>
            <label>
              Who to contact
              <input
                type="text"
                required
                pattern=".*\S.*"
                maxLength={40}
                autoComplete="off"
                placeholder="First name or relationship"
                value={contact}
                onChange={(event) => setContact(event.target.value)}
              />
            </label>
            <label className="check">
              <input type="checkbox" required />
              <span>I entered this plan myself and want to practice it.</span>
            </label>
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
