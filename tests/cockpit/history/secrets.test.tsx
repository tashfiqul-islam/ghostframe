import { expect, test } from 'claude-code/testing'

import { ON, T0 } from '../../support/cockpit'
import type { On } from '../../support/engine'
import { aTurn, answerSessionEnd, endSession } from '../../support/history'
import { use } from '../../support/docked'
import { respond } from '../../support/respond'
import { holdTimers } from '../../support/clock'

// Nothing secret reaches the plugin's store file: a shell step that prints an environment dump or a private key, a
// write of a long line, and a store a version before this one kept. Every value below is fake, and each fake key is
// built from pieces at run time: secret scanners read the source text and block a whole key-shaped literal.
type Store = Map<string, unknown>

const fake = (...pieces: string[]) => pieces.join('')
const SECRETS = {
  githubPat: fake('github', '_pat_', '11FAKE', '0'.repeat(16), '_abcdefghijklmnopqrstuvwxyz'),
  ghp: fake('ghp', '_', 'FAKEabcdefghijklmnopqrstuvwxyz0123'),
  anthropic: fake('sk-', 'ant-', 'api03-', 'FAKE', '0'.repeat(28)),
  openai: fake('sk-', 'proj-', 'FAKEabcdefghijklmnopqrstuvwx0123'),
  aws: fake('AKIA', 'FAKE0000EXAMPLE1'),
  slack: fake('xox', 'b-', '0'.repeat(10), '-', 'FAKE'.repeat(4)),
  password: 'hunter2hunter2',
  clientSecret: 'plain-client-secret-value',
  auth: 'user:FAKEpassword',
  keyBody: fake('MIIEFAKE', 'b3BlbnNzaC1rZXktdjEAAAAA', 'FAKE')
}
const ENV_DUMP = [
  `GITHUB_PERSONAL_ACCESS_TOKEN=${SECRETS.githubPat}`,
  `GH_TOKEN=${SECRETS.ghp}`,
  `ANTHROPIC_API_KEY=${SECRETS.anthropic}`,
  `OPENAI_API_KEY=${SECRETS.openai}`,
  `AWS_ACCESS_KEY_ID=${SECRETS.aws}`,
  `SLACK_BOT_TOKEN=${SECRETS.slack}`,
  `DB_PASSWORD=${SECRETS.password}`,
  `CLIENT_SECRET=${SECRETS.clientSecret}`,
  `BASIC_AUTH=${SECRETS.auth}`,
  'HOME=/home/someone'
].join('\n')
const PRIVATE_KEY = [fake('-----BEGIN OPENSSH ', 'PRIVATE KEY', '-----'), SECRETS.keyBody, fake('-----END OPENSSH ', 'PRIVATE KEY', '-----')].join('\n')
const LONG_LINE = `const data = '${'x'.repeat(5_000)}'`

/** The secrets found anywhere in what the store holds, by name. */
const leaked = (store: Store): string[] => {
  const all = JSON.stringify([...store])

  return Object.entries(SECRETS).flatMap(([name, value]) => (all.includes(value) ? [name] : []))
}

function engine(on: On, clock: { now: number }, store: Store, outputs: Record<string, string>, sets: string[] = []) {
  answerSessionEnd(on)
  on('ui.log', () => ({ value: undefined }))
  on('clock.now', () => ({ value: clock.now }))
  holdTimers(on)
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('ui.close', () => ({ value: undefined }))
  on('ui.panes', () => ({ value: [] }))
  on('session.id', () => ({ value: 'live' }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('session.messages', () => ({ value: [] }))
  on('command.register', (_, e) => ({ value: { command: e.name } }))
  on('store.keys', () => ({ value: [...store.keys()] }))
  on('store.get', (_, e) => ({ value: store.get(e.key) as never }))
  on('store.set', (_, e) => {
    sets.push(e.key)
    store.set(e.key, JSON.parse(JSON.stringify(e.value)))

    return { value: undefined }
  })
  on('store.delete', (_, e) => {
    store.delete(e.key)

    return { value: undefined }
  })
  on('prompt.submit', (_, e) => ({ text: e.text }))
  on('turn.start', (_, e) => ({ turnId: e.turnId }))
  on('turn.complete', (_, e) => ({ text: e.answer }))
  on('agent.list', () => ({ value: [] as never }))
  on('tool.call', (_, e) => {
    clock.now += 1_000
    const out = outputs[String((e as { tool_use_id?: string }).tool_use_id)] ?? ''

    return { result: { stdout: out, stderr: '' }, text: out }
  })
  on('ui.render', ($, e) => $.ui.resolve(e).Text({ children: 'engine' }))
}

test('an environment dump and a private key printed by shell steps leave no secret in the store; a long line is kept cut', ON, async ($, on) => {
  const clock = { now: T0 }
  const store: Store = new Map()
  engine(on, clock, store, { c1: ENV_DUMP, c2: PRIVATE_KEY })
  await $.session.start({ cwd: '/repo', surface: 'terminal', isInteractive: false })
  await $.prompt.submit({ text: 'go', wait: false, origin: { kind: 'composer' } })
  await $.turn.start({ text: 'go', turnId: 'e1' })
  await $.session.append(
    respond(
      [
        use('c1', 'Bash', { command: 'env' }),
        use('c2', 'Bash', { command: 'cat ~/.ssh/id_ed25519' }),
        use('c3', 'Write', { file_path: '/repo/data.ts', content: LONG_LINE })
      ],
      'row-1'
    )
  )
  await $.tool.call({ tool: 'Bash', command: 'env', tool_use_id: 'c1' } as never)
  await $.tool.call({ tool: 'Bash', command: 'cat ~/.ssh/id_ed25519', tool_use_id: 'c2' } as never)
  await $.tool.call({ tool: 'Write', file_path: '/repo/data.ts', content: LONG_LINE, tool_use_id: 'c3' } as never)
  await $.turn.complete({ answer: 'done', durationMs: 3_000, isAborted: false, turnId: 'e1', reason: 'answer' })
  await endSession($)

  const kept = store.get('history:live') as { turns: { details: { command: string; excerpt: string[]; patch: string[] }[] }[] }
  const details = kept.turns.flatMap(t => t.details)

  expect(leaked(store)).toEqual([])
  // The steps are kept, their secrets replaced: the names and the safe line stay.
  expect(details.find(d => d.command === 'env')?.excerpt).toEqual([
    'GITHUB_PERSONAL_ACCESS_TOKEN=[redacted]',
    'GH_TOKEN=[redacted]',
    'ANTHROPIC_API_KEY=[redacted]',
    'OPENAI_API_KEY=[redacted]',
    'AWS_ACCESS_KEY_ID=[redacted]',
    'SLACK_BOT_TOKEN=[redacted]',
    'DB_PASSWORD=[redacted]',
    'CLIENT_SECRET=[redacted]',
    'BASIC_AUTH=[redacted]',
    'HOME=/home/someone'
  ])
  expect(details.find(d => d.command.startsWith('cat'))?.excerpt).toEqual(['[redacted]', '[redacted]', '[redacted]'])
  // A row past what the pane draws is not kept whole.
  expect(Math.max(...details.flatMap(d => [...d.excerpt, ...d.patch]).map(r => r.length))).toBeLessThanOrEqual(300)
})

test('a store an earlier version kept, with secrets in it, is redacted as it is read and written back once', ON, async ($, on) => {
  const clock = { now: T0 + 999_000 }
  const old = aTurn(1, T0)
  const first = old.details[0]
  const withSecret = {
    ...old,
    details: first === undefined ? old.details : [{ ...first, excerpt: [`GITHUB_PERSONAL_ACCESS_TOKEN=${SECRETS.githubPat}`, ...first.excerpt] }],
    diffs: [{ path: '.env', patch: [`+DB_PASSWORD=${SECRETS.password}`] }]
  }
  const store: Store = new Map<string, unknown>([
    ['history:other', { savedAt: T0, turns: [withSecret] }],
    ['prompts:other', [{ text: `use ${SECRETS.ghp} for the push`, at: T0 }]]
  ])
  const sets: string[] = []
  engine(on, clock, store, {}, sets)

  expect(leaked(store)).toEqual(['githubPat', 'ghp', 'password'])
  await $.session.start({ cwd: '/repo', surface: 'terminal', isInteractive: false })

  expect(leaked(store)).toEqual([])
  expect(sets.toSorted()).toEqual(['history:other', 'prompts:other'])
  expect((store.get('prompts:other') as { text: string }[])[0]?.text).toBe('use [redacted] for the push')
})
