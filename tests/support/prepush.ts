// The plugin's test project has no Node types; Bun, which runs the bun:test specs, provides `process`.
declare const process: { env: Record<string, string | undefined> } | undefined

/**
 * True while the pre-push hook runs the specs (hk.pkl sets GHOSTFRAME_PREPUSH). CI never sets it, so CI runs every spec in
 * full. The plugin's tests run in a sandbox with no `process`: `bun tools/dist/build.ts --test` writes this line as `true`
 * into its copy of this file when the flag is set (prepushSupport).
 */
export const IS_PREPUSH: boolean = typeof process !== 'undefined' && process.env['GHOSTFRAME_PREPUSH'] === '1'

/**
 * A spec's `test`, or one whose spec does nothing while the pre-push hook runs. Every spec that asserts a time limit
 * (a budget in ms, a linear-time guard) is written with it: a hook on a busy machine checks correctness, and the limits,
 * unchanged, are checked by CI. The spec is still registered, as a file with no spec fails the kit.
 * @param test the framework's `test`
 * @returns `test` itself, or a `test` that registers the name and an empty body
 */
export function timed<T extends (name: string, ...rest: never) => void>(test: T): T {
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the stand-in takes the same name and ignores the rest
  return IS_PREPUSH ? (((name: string) => test(name, ...([() => undefined] as never))) as unknown as T) : test
}
