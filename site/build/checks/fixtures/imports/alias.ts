import { readTokens } from '#build/tokens/tokens'

export const count: number = readTokens(':root { --a: 1px; --b: 2px; }').size
