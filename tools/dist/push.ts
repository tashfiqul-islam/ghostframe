// Commits a built dist folder (tools/dist/build.ts) to a branch through the GitHub API, as the token's owner. A commit
// the release app creates this way, with no author or committer given, is one GitHub signs and marks Verified, which
// the dist ruleset requires (docs/development/releasing.md, "The dist branch").
//
//   GH_TOKEN=… GITHUB_REPOSITORY=owner/repo bun tools/dist/push.ts <dir> <branch> <message>
//
// The branch's previous head is the new commit's parent, so its history is one commit per release. When the folder
// holds exactly the files already on the branch, nothing is written. It prints `sha=<commit>` and `verified=<bool>`
// for $GITHUB_OUTPUT, and fails when GitHub didn't mark the commit Verified.
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'

import { isRecord } from '../../hooks/shared/calls/fields'

const [dir, branch, message] = process.argv.slice(2)
const token = process.env['GH_TOKEN']
const repo = process.env['GITHUB_REPOSITORY']

if (dir === undefined || branch === undefined || message === undefined || token === undefined || repo === undefined) {
  console.error('usage: GH_TOKEN=… GITHUB_REPOSITORY=owner/repo bun tools/dist/push.ts <dir> <branch> <message>')
  process.exit(2)
}

/**
 * One GitHub REST call.
 * @param method the HTTP method
 * @param path the path under /repos/<repo>/
 * @param body the JSON body, if any
 * @returns the status and the parsed body
 */
async function api(method: string, path: string, body?: unknown): Promise<{ status: number; json: Record<string, unknown> }> {
  const r = await fetch(`https://api.github.com/repos/${repo}/${path}`, {
    method,
    headers: { authorization: `Bearer ${token}`, accept: 'application/vnd.github+json', 'x-github-api-version': '2022-11-28' },
    body: body === undefined ? undefined : JSON.stringify(body)
  })
  const json: unknown = await r.json()

  if (r.status >= 400 && r.status !== 404) throw new Error(`${method} ${path}: ${r.status} ${JSON.stringify(json)}`)
  if (!isRecord(json)) throw new Error(`${method} ${path}: the answer is not an object`)

  return { status: r.status, json }
}

const field = (o: unknown, ...keys: string[]): string => {
  let v: unknown = o

  for (const k of keys) v = isRecord(v) ? v[k] : undefined
  if (typeof v !== 'string') throw new Error(`the API's answer has no ${keys.join('.')}`)

  return v
}

const walk = (at: string): string[] =>
  readdirSync(at).flatMap(name => (statSync(join(at, name)).isDirectory() ? walk(join(at, name)) : [relative(dir, join(at, name)).replaceAll('\\', '/')]))

const files = walk(dir).toSorted()
const ref = await api('GET', `git/ref/heads/${branch}`)
const parent = ref.status === 404 ? undefined : field(ref.json, 'object', 'sha')
const entries: { path: string; mode: string; type: string; sha: string }[] = []

for (const path of files) {
  // oxlint-disable-next-line eslint/no-await-in-loop -- one at a time: GitHub's secondary rate limits punish concurrent writes
  const blob = await api('POST', 'git/blobs', { content: readFileSync(join(dir, path)).toString('base64'), encoding: 'base64' })

  entries.push({ path, mode: '100644', type: 'blob', sha: field(blob.json, 'sha') })
}
const treeSha = field((await api('POST', 'git/trees', { tree: entries })).json, 'sha')
const verificationOf = (commit: Record<string, unknown>): { verified: boolean; reason: string } => {
  const v = commit['verification']

  return { verified: isRecord(v) && v['verified'] === true, reason: isRecord(v) && typeof v['reason'] === 'string' ? v['reason'] : 'no reason given' }
}

if (parent !== undefined) {
  const head = (await api('GET', `git/commits/${parent}`)).json

  if (field(head, 'tree', 'sha') === treeSha) {
    console.error(`dist: ${branch} already holds these ${files.length} files at ${parent}; nothing written`)
    console.log(`sha=${parent}`)
    console.log(`verified=${verificationOf(head).verified}`)
    process.exit(0)
  }
}
const commit = (await api('POST', 'git/commits', { message, tree: treeSha, parents: parent === undefined ? [] : [parent] })).json
const sha = field(commit, 'sha')
const { verified, reason } = verificationOf(commit)

console.log(`sha=${sha}`)
console.log(`verified=${verified}`)
// The branch moves only to a signed commit: an unsigned one stays unreferenced, and GitHub collects it.
if (!verified) {
  console.error(`dist: GitHub did not mark ${sha} Verified (${reason}); ${branch} is unchanged`)
  process.exit(1)
}
if (parent === undefined) await api('POST', 'git/refs', { ref: `refs/heads/${branch}`, sha })
else await api('PATCH', `git/refs/heads/${branch}`, { sha, force: false })
console.error(`dist: ${branch} is now ${sha} (${files.length} files${parent === undefined ? ', a new branch' : `, after ${parent}`}), Verified (${reason})`)
