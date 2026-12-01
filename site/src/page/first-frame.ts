// After the first frame (stack.md, render path): a script whose observers would call back while the page paints for
// the first time starts them here instead. The head script (motion/head.ts) marks the first frame in a task after it, so no observer
// callback, and so no script file, joins the work of the first paint: Lighthouse's simulation would otherwise make
// first paint wait for that file's download too. Nothing waits that a visitor sees: on a real link the scripts arrive
// after the first paint anyway. A script that loads after the first frame starts in a task of its own: a start reads
// layout, and inside the module's evaluation that read joined every other module's work in one long task (#182).

/** The event the head script fires, once, in a task after the first frame; it also sets data-painted on <html>. */
export const FIRST_FRAME = 'gf-first-frame'

export function afterFirstFrame(start: () => void): void {
  if ('painted' in document.documentElement.dataset) setTimeout(start)
  else addEventListener(FIRST_FRAME, start, { once: true })
}
