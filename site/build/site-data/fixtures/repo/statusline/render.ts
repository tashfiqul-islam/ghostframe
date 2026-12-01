// A stand-in for statusline/render.ts: only the lines the facts read.
const toneOf = (p: number): Tone => (p < 60 ? 'calm' : p < 85 ? 'warm' : 'hot')
/** At and above this width the wide layout is drawn. */
export const WIDE_W = 140
