import type { Uncertainty } from "../contracts";

export const UNCERTAINTY_LABELS: Record<Uncertainty, string> = {
  "insufficient-landmarks": "Insufficient landmarks",
  "unresolved-orientation": "Orientation unresolved",
  "accumulating-evidence": "Gathering evidence",
  "identity-ambiguous": "Identity ambiguous",
  "identity-unconfirmed": "Tracking location only",
  "stale-observation": "Observation expired",
  "not-observed": "Out of view",
};
