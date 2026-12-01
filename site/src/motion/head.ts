// What the page sets before its first paint. Page.astro inlines this function into <head> at build time
// (beforePaint.toString()), so it must stand alone: no imports, no outer names.
// - data-js on <html>: scripts run on this page, so a section can wait to enter (src/pages/index.astro) from the first
//   paint, never shown and then hidden; without JavaScript nothing waits.
// - The ambient motion choice.
// - The first frame: data-painted on <html> and the gf-first-frame event (src/page/first-frame.ts, FIRST_FRAME), in a
//   task after the first frame, so scripts can start their observers outside the first paint. This script is inline,
//   so its own frame callback adds no file to the first paint's work.
// - data-fail-safe on <html> once a section's fail-safe has shown it (src/pages/index.astro): a page module that comes
//   that late reads this rather than the page's animations, a read that recalculates every style in its task (#182).
// - data-boot on <html>: the boot curtain plays (motion/BootCurtain.astro), on a page marked data-boot-page, once per
//   session (sessionStorage gf-boot), only wider than `bpNarrow` (the --bp-narrow token, which Page.astro passes
//   in; the curtain shows nowhere narrower, so a narrow view neither arms it nor spends gf-boot), never under reduced
//   motion or with ambient motion off; storage that throws means no curtain. Set before first paint, so a repeat view
//   never flashes the curtain.
export function beforePaint(bpNarrow: string): void {
  const root = document.documentElement
  root.dataset['js'] = ''
  addEventListener('animationend', event => {
    if (event instanceof AnimationEvent && event.animationName.endsWith('fail-safe')) root.dataset['failSafe'] = ''
  })
  try {
    if (localStorage.getItem('gf-motion') === 'off') root.dataset['motion'] = 'off'
  } catch {
    // Storage is blocked: motion stays on for the visit, the default.
  }
  try {
    if (
      'bootPage' in root.dataset &&
      matchMedia(`(width > ${bpNarrow})`).matches &&
      root.dataset['motion'] !== 'off' &&
      !matchMedia('(prefers-reduced-motion: reduce)').matches &&
      !sessionStorage.getItem('gf-boot')
    ) {
      sessionStorage.setItem('gf-boot', '1')
      root.dataset['boot'] = ''
    }
  } catch {
    // Storage is blocked: no curtain, so it can never play on every view.
  }
  requestAnimationFrame(() =>
    setTimeout(() => {
      document.documentElement.dataset['painted'] = ''
      dispatchEvent(new Event('gf-first-frame'))
    })
  )
}
