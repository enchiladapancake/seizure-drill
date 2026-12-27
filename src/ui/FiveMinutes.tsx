import type { ReactNode } from "react";
import { formatTime } from "./time";

const LIMIT_SEC = 300;

/** The story's clock, drawn as a five-minute rule. */
export function FiveMinutes({
  seconds,
  children,
}: {
  seconds: number;
  children?: ReactNode;
}) {
  return (
    <div className={"rule" + (seconds >= LIMIT_SEC ? " passed" : "")}>
      <div className="rule-track" aria-hidden="true">
        <span
          className="rule-fill"
          style={{ width: Math.min(1, seconds / LIMIT_SEC) * 100 + "%" }}
        />
      </div>
      <div className="rule-minutes" aria-hidden="true">
        {[0, 1, 2, 3, 4, 5].map((minute) => (
          <span key={minute}>{formatTime(minute * 60)}</span>
        ))}
      </div>
      {children}
    </div>
  );
}
