/** The getting-started guide steps, in display order. Shared by the UI and the server actions. */
export const GUIDE_STEPS = ["account", "transaction", "import", "budget", "rule", "claude"] as const;
export type GuideStep = (typeof GUIDE_STEPS)[number];

export function isGuideStep(value: unknown): value is GuideStep {
  return typeof value === "string" && (GUIDE_STEPS as readonly string[]).includes(value);
}
