import { LockKeyhole } from "lucide-react";
import type { ReactNode } from "react";

export function Shell({
  children,
  nav = true,
}: {
  children: ReactNode;
  nav?: boolean;
}) {
  return (
    <div className="app">
      <header className="app-bar">
        <div className="app-width">
          <a className="app-brand" href="#/">
            <img src="./mark.svg" width="34" height="34" alt="" />
            Seizure Drill
          </a>
          {nav && (
            <nav aria-label="Main">
              <a href="#/rehearse">Rehearse</a>
              <a href="#/lab">Vision Lab</a>
            </nav>
          )}
          <p className="app-private">
            <LockKeyhole size={15} aria-hidden="true" /> Stays on this device
          </p>
        </div>
      </header>
      {children}
      <footer className="app-width app-foot">
        <p>
          For rehearsal and education only. If someone needs help now, stop and
          call your local emergency number.
        </p>
        <p>
          This app does not certify first-aid skill and is not medical advice.
        </p>
      </footer>
    </div>
  );
}
