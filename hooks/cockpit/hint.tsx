// The engine's `(ctrl+b to run in background)` pill under a running step (its `ToolProgress` site, kind
// `background_hint`): drawn at column 5, off the spine. With Cockpit on, the site draws nothing and the live area's row
// for that step carries the key instead (spec 7.11); with Cockpit off the engine draws it as it does.
import { noteOwnTime } from '../shared/budget'
import type { On } from './pane'
import { isOn } from './switch'

// The key each running call can go to the background with, by its tool_use_id, as its pill last said.
// shortcut: never pruned; one short string per call that showed the pill, a few hundred in a long session at most.
const keys = new Map<string, string>()

/**
 * The key a pill names, as the live row says it: `(ctrl+b to run in background)` reads `ctrl+b background`.
 * @param hint the pill's text, the person's own binding included
 * @returns the words, or undefined for an empty pill
 */
export function backgroundKey(hint: string): string | undefined {
  const text = hint.trim()

  if (text.length === 0) return undefined

  const m = /^\(?(.+?) to run in background\)?$/i.exec(text)

  return m === null ? text.replace(/^\(|\)$/g, '') : `${m[1] ?? ''} background`
}

/**
 * The key a running call can go to the background with, when the engine offered it.
 * @param id the call's tool_use_id
 * @returns the words (`ctrl+b background`), or undefined
 */
export const backgroundKeyOf = (id: string): string | undefined => keys.get(id)

/**
 * Adds the `ToolProgress` hook: the pill's key is noted for the live row, and the site draws nothing.
 * @param on the `on` that `register` receives
 */
export function registerBackgroundHint(on: On): void {
  on('ui.render', { component: 'ToolProgress' }, async ($, e, next) => {
    try {
      if (!isOn() || e.props.kind !== 'background_hint') return await next(e)

      const key = backgroundKey(e.props.hint)

      if (key !== undefined) keys.set(e.props.tool_use_id, key)

      return await next({ ...e, props: { ...e.props, hint: '' } })
    } finally {
      noteOwnTime($, 'ui.render ToolProgress', next.budget)
    }
  })
}
