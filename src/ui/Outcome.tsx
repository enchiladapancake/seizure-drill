import { Check, CircleHelp, Undo2 } from "lucide-react";
import type { CriterionResult, EvidenceBasis } from "../contracts";

const OUTCOMES = {
  confirmed: { label: "Confirmed", Icon: Check },
  missed: { label: "Missed", Icon: Undo2 },
  "unable-to-verify": { label: "Unable to verify", Icon: CircleHelp },
} as const;

export const BASES: Record<EvidenceBasis, { label: string; note: string }> = {
  "recorded-choice": {
    label: "Recorded choice",
    note: "The app logged this directly from the screen. It shows what you decided, not how it was carried out.",
  },
  experimental: {
    label: "Experimental camera reading",
    note: "An estimate from body position. It has not been validated on staged recordings and can be wrong.",
  },
  unverified: {
    label: "Not verified",
    note: "The app has no reliable way to check this, so it never marks it as done or missed.",
  },
};

export function Outcome({ outcome }: Pick<CriterionResult, "outcome">) {
  const { label, Icon } = OUTCOMES[outcome];
  return (
    <span className={"outcome " + outcome}>
      <Icon size={16} aria-hidden="true" /> {label}
    </span>
  );
}

export function Basis({ basis }: { basis: EvidenceBasis }) {
  return <span className={"basis " + basis}>{BASES[basis].label}</span>;
}
