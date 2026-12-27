import { useEffect, useState, useSyncExternalStore } from "react";
import type { DrillSession } from "../contracts";
import { Drill } from "./Drill";
import { Home } from "./Home";
import { Lab } from "./Lab";
import { Review } from "./Review";

const TITLES: Record<string, string> = {
  "#/rehearse": "Rehearsal",
  "#/review": "Review",
  "#/lab": "Vision Lab",
};

function subscribe(onChange: () => void) {
  window.addEventListener("hashchange", onChange);
  return () => window.removeEventListener("hashchange", onChange);
}

export function App() {
  const route = useSyncExternalStore(subscribe, () => window.location.hash);
  /** Held in memory only. Reloading or closing the tab discards it. */
  const [session, setSession] = useState<DrillSession | null>(null);

  useEffect(() => {
    const title = TITLES[route];
    document.title = (title ? title + " · " : "") + "Seizure Drill";
    window.scrollTo(0, 0);
  }, [route]);

  useEffect(() => {
    if (!session) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [session]);

  if (route === "#/lab") return <Lab />;
  if (route === "#/rehearse")
    return (
      <Drill
        onSession={(next) => {
          setSession(next);
          window.location.hash = "#/review";
        }}
      />
    );
  if (route === "#/review" && session)
    return (
      <Review
        key={session.id}
        session={session}
        onDeleteRecording={() => setSession({ ...session, recording: null })}
        onDelete={() => {
          setSession(null);
          window.location.hash = "#/";
        }}
      />
    );
  return <Home session={session} />;
}
