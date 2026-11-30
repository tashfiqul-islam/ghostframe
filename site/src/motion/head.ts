// What the page sets before its first paint. Page.astro inlines this function into <head> at build time
// (beforePaint.toString()), so it must stand alone: no imports, no outer names.
// - data-js on <html>: scripts run on this page, so a section can wait to enter (src/pages/index.astro) from the first
//   paint, never shown and then hidden; without JavaScript nothing waits.
// - The ambient motion choice.
// - The first frame: data-painted on <html> and the gf-first-frame event (src/page/first-frame.ts, FIRST_FRAME), in a
//   task after the first frame, so scripts can start their observers outside the first paint. This script is inline,
//   so its own frame callback adds no file to the first paint's work.
export function beforePaint(): void {
  document.documentElement.dataset['js'] = ''
  try {
    if (localStorage.getItem('gf-motion') === 'off') document.documentElement.dataset['motion'] = 'off'
  } catch {
    // Storage is blocked: motion stays on for the visit, the default.
  }
  requestAnimationFrame(() =>
    setTimeout(() => {
      document.documentElement.dataset['painted'] = ''
      dispatchEvent(new Event('gf-first-frame'))
    })
  )
}
