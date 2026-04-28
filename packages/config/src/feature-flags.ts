export type FeatureFlag = 'realtimeCollab' | 'flightLinkout'

const defaults: Record<FeatureFlag, boolean> = {
  realtimeCollab: false,
  flightLinkout: false,
}

export function isEnabled(
  flag: FeatureFlag,
  overrides: Partial<Record<FeatureFlag, boolean>> = {},
): boolean {
  return overrides[flag] ?? defaults[flag]
}
