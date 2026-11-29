# Draft issue: `claude plugin test` loads the plugin's module again for every test

A draft for the Claude Code team, for a maintainer to post. Measured on Claude Code 2.1.332, Windows 11, an idle
desktop.

---

**Title:** `claude plugin test`: load a plugin's hooks module once per test file, not once per test

## What happens

`claude plugin test` runs each test file in a child process, and within a file every test that touches `$` loads the
plugin's hooks module afresh: the first `$` call of each test pays the whole load again. That cost grows with the size
of the module's source, so a plugin of any size pays it hundreds of times per suite.

## Measured

The first `$` call of a test (a `$.ui.mount` of one site, then `unmount`), timed with `performance.now()` inside the
test, three tests per file, each file alone:

| Plugin                                                                  | Hooks source | First `$` call, per test |
| ----------------------------------------------------------------------- | -----------: | -----------------------: |
| Empty: `register` does nothing, imports nothing                         |         0 kB |                 11–19 ms |
| The empty plugin importing 10 files of trivial functions it never calls |       998 kB |               151–270 ms |
| ghostframe (this repository), 142 files                                 |       936 kB |               272–418 ms |
| ghostframe with `register`'s body emptied, every module still imported  |       936 kB |               260–344 ms |

Transpiling the same 142 files with `Bun.Transpiler` takes 26 ms in all, so the time is in the load, not the
transpile, and it is paid by loading the source, not by registering hooks: the synthetic plugin registers nothing and
runs none of its code.

In ghostframe's suite (about 900 tests, most of them touching `$`) the load is most of a typical test: one that draws
three turns and 18 rows takes 0.53 s, 0.40 s of it the first `$` call. Under `claude plugin test .`'s parallel files on
a 2–4 vCPU CI runner the same load takes several times as long, and tests under the default 5,000 ms limit time out
in whichever file meets the busiest moment.

## Reproduce

```text
emptymod/
├── .claude-plugin/plugin.json   { "name": "emptymod", "version": "0.1.0", "description": "baseline" }
├── hooks/hooks.json             { "modules": ["./register.ts"] }
├── hooks/register.ts            export const register: Register = () => {}
└── tests/base.test.ts
```

```ts
import { test } from 'claude-code/testing'

for (let i = 0; i < 3; i++) {
  test(`first $ call ${i}`, async ($, on) => {
    on('ui.render', ($, e) => $.ui.resolve(e).Text({ children: 'engine' }))
    const t = performance.now()
    await (
      await $.ui.mount({ plugin: 'emptymod', surface: 'terminal', component: 'InfoNotice', viewport: { columns: 80, rows: 20 }, props: { text: 'x' } } as never)
    ).unmount()
    console.log(`FIRST ${Math.round(performance.now() - t)} ms`)
  })
}
```

Run `claude plugin test .`, then add ten modules of about 100 kB each (for example 700 functions of one line apiece),
import them from `register.ts` without calling anything, and run it again: every test's first call grows by the
same 150–270 ms.

## Asked

Load the plugin's hooks module once per test file, and give each test a fresh instance of what a test must not
share. The module's top-level state is the plugin's own concern and a reload already resets it, so either:

- keep one loaded module per file and run `register` (and reset the engine's state, `$.state` and the store) for each
  test; or
- cache whatever the load spends its time on (reading, checking and compiling the source) per file, keyed by the
  files' contents, and reuse it for each test's load.

Either would take a few hundred milliseconds off each test that touches `$` in a plugin of this size, and with it the
time-outs that come from a busy runner rather than a slow test.

## Not asked

No change to the 5,000 ms default, and no retry of a test that timed out: both would hide a slow test as well as a
loaded runner.
