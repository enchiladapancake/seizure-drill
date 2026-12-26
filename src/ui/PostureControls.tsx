import { DEFAULT_POSTURE } from "../recognition/posture";
import type { PostureSettings } from "../recognition/posture";

const FIELDS = [
  {
    key: "visibility",
    label: "Minimum landmark visibility",
    min: 0.1,
    max: 1,
    step: 0.01,
  },
  {
    key: "horizontal",
    label: "Minimum horizontal torso ratio",
    min: 0.7,
    max: 0.99,
    step: 0.01,
  },
  { key: "holdMs", label: "Evidence hold (ms)", min: 100, max: 3000, step: 50 },
  {
    key: "maxGapMs",
    label: "Maximum observation gap (ms)",
    min: 100,
    max: 1500,
    step: 50,
  },
  {
    key: "freshnessMs",
    label: "Freshness limit (ms)",
    min: 150,
    max: 3000,
    step: 50,
  },
] as const;

export function PostureControls({
  settings,
  apply,
  disabled,
}: {
  settings: Readonly<PostureSettings>;
  apply: (settings: Readonly<PostureSettings>) => void;
  disabled: boolean;
}) {
  return (
    <details className="posture-controls">
      <summary>Posture thresholds</summary>
      <form
        key={FIELDS.map(({ key }) => settings[key]).join("-")}
        onSubmit={(event) => {
          event.preventDefault();
          const values = new FormData(event.currentTarget);
          const next = { ...settings };
          for (const { key } of FIELDS) next[key] = Number(values.get(key));
          apply(next);
        }}
      >
        <fieldset disabled={disabled}>
          {FIELDS.map(({ key, label, min, max, step }) => (
            <label key={key}>
              {label}
              <input
                type="number"
                name={key}
                defaultValue={settings[key]}
                min={min}
                max={max}
                step={step}
                required
              />
            </label>
          ))}
          <div className="evaluation-actions">
            <button type="submit" className="button compact secondary">
              Apply thresholds
            </button>
            <button
              type="button"
              className="button compact quiet"
              onClick={() => apply(DEFAULT_POSTURE)}
            >
              Reset
            </button>
          </div>
        </fieldset>
      </form>
    </details>
  );
}
