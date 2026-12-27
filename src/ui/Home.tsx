import type { DrillSession, EvidenceBasis } from "../contracts";
import { SEIZURE_PROTOCOL } from "../scenario/protocol";
import { SEIZURE_SCENARIO } from "../scenario/seizure-first-aid";
import { FiveMinutes } from "./FiveMinutes";
import { BASES, Basis } from "./Outcome";
import { Shell } from "./Shell";

export function Home({ session }: { session: DrillSession | null }) {
  const { review, sources } = SEIZURE_PROTOCOL;
  return (
    <Shell>
      <main>
        <section className="hero">
          <div className="app-width">
            <h1>Practice the first five minutes of a seizure</h1>
            <p>
              Two people, a clear floor and a camera. Make each decision as the
              story unfolds, then watch it back with the reason behind every
              result.
            </p>
            <FiveMinutes seconds={0}>
              <ol className="rule-marks">
                <li>
                  <strong>0:00 The seizure starts</strong> Stay, start timing,
                  clear the space
                </li>
                <li>
                  <strong>0:40 On the floor</strong> Turn them on their side,
                  cushion their head
                </li>
                <li>
                  <strong>5:00 Five minutes</strong> Still going? Call 911
                </li>
              </ol>
            </FiveMinutes>
          </div>
        </section>

        <div className="app-width home">
          {session && (
            <section className="resume">
              <div>
                <h2>Your last rehearsal is still open</h2>
                <p>It is kept in this tab only and goes when you close it.</p>
              </div>
              <a className="btn" href="#/review">
                Open review
              </a>
            </section>
          )}

          <section className="scenario" aria-labelledby="scenario-title">
            <div>
              <h2 id="scenario-title">{SEIZURE_SCENARIO.title}</h2>
              <p>{SEIZURE_SCENARIO.summary}</p>
              <a className="btn strong" href="#/rehearse">
                Set up this rehearsal
              </a>
            </div>
            <dl>
              <div>
                <dt>People</dt>
                <dd>
                  One plays Alex, one responds. A third at the screen helps.
                </dd>
              </div>
              <div>
                <dt>Storylines</dt>
                <dd>
                  {SEIZURE_SCENARIO.storylines
                    .map(({ title }) => title)
                    .join(". ")}
                  .
                </dd>
              </div>
              <div>
                <dt>You need</dt>
                <dd>
                  A mat, open floor space, a camera that sees it all, and the
                  call time and contact from an action plan.
                </dd>
              </div>
            </dl>
          </section>

          <section aria-labelledby="limits-title">
            <h2 id="limits-title">What a result can tell you</h2>
            <dl className="limits">
              {(Object.keys(BASES) as EvidenceBasis[]).map((basis) => (
                <div key={basis}>
                  <dt>
                    <Basis basis={basis} />
                  </dt>
                  <dd>{BASES[basis].note}</dd>
                </div>
              ))}
            </dl>
          </section>

          <section aria-labelledby="sources-title">
            <h2 id="sources-title">Where the guidance comes from</h2>
            <p>
              Protocol version {SEIZURE_PROTOCOL.version}, checked against its
              sources on {review.sourcesCheckedOn}. {review.note}
            </p>
            <ul className="sources">
              {sources.map((source) => (
                <li key={source.id}>
                  <a href={source.url} target="_blank" rel="noreferrer">
                    {source.title}
                  </a>
                  <span>
                    {source.publisher}. {source.published}.{" "}
                    {source.access === "full-text"
                      ? "Read directly."
                      : "Needs a manual check."}{" "}
                    {source.accessNote}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        </div>
      </main>
    </Shell>
  );
}
