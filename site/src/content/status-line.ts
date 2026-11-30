// The status section's usage slider and its eyes change state at these usages (percent).
export const eyeThresholds = { busy: 60, hot: 85 }

/** The three eye states, calmest first (docs/design/brand/README.md: green, amber, red). */
export const TONES = ['calm', 'busy', 'hot'] as const
export type Tone = (typeof TONES)[number]

/** The state a usage puts the eyes, a tile and its meter in: calm under `busy`, busy under `hot`, then hot. */
export const toneOf = (value: number, { busy, hot } = eyeThresholds): Tone => (value < busy ? 'calm' : value < hot ? 'busy' : 'hot')
