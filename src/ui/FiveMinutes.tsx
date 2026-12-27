import type { ReactNode } from "react";
import { formatTime } from "../time";

const LIMIT_SEC = 300;

/** A five-minute rule that fills with the timer. The marker shows the plan's call time. */
export function FiveMinutes({
  seconds,
  callAfterMin,
  children,
}: {
  seconds: number;
  callAfterMin?: number;
  children?: ReactNode;
}) {
  return (
    <div
      className={
        "rule" +
        (callAfterMin !== undefined && seconds >= callAfterMin * 60
          ? " passed"
          : "")
      }
    >
      <div className="rule-track" aria-hidden="true">
        <span
          className="rule-fill"
          style={{ width: Math.min(1, seconds / LIMIT_SEC) * 100 + "%" }}
        />
        {callAfterMin !== undefined && (
          <span
            className="rule-mark"
            style={{ left: "min(" + callAfterMin * 20 + "%, 100% - 6px)" }}
          />
        )}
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
