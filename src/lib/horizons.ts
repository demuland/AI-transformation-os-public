export type HorizonKey = "30" | "90" | "365";

export const HORIZON_META: Record<
  HorizonKey,
  {
    label: string;        // short, UI-friendly
    display: string;      // headers, PDFs
    days: number;         // internal / reference
    description: string; // optional explanatory copy
  }
> = {
  "30": {
    label: "Foundation",
    display: "Foundation Phase",
    days: 30,
    description:
      "Establish baseline readiness, define guardrails, and address the highest-leverage gaps required to safely move forward.",
  },
  "90": {
    label: "Implement",
    display: "Implementation Phase",
    days: 90,
    description:
      "Execute prioritized initiatives, deploy core workflows, and embed changes into day-to-day operations.",
  },
  "365": {
    label: "Scale",
    display: "Scale Phase",
    days: 365,
    description:
      "Expand successful systems, optimize performance, and scale adoption across teams, functions, and use cases.",
  },
};

export function getHorizonMeta(h: string) {
  return HORIZON_META[h as HorizonKey];
}

export function getHorizonLabel(h: string) {
  return getHorizonMeta(h)?.label ?? h;
}

export function getHorizonDisplay(h: string) {
  return getHorizonMeta(h)?.display ?? h;
}

export function getHorizonDescription(h: string) {
  return getHorizonMeta(h)?.description ?? "";
}
