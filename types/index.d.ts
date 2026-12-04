/** What came right before a typed turn, named on its rule (amendment 12): a resume, a compaction, a rewind. */
export type TurnAfter = 'resume' | 'compact' | 'rewind'

/**
 * A typed prompt: when it was submitted, so its turn rule can show the time. While Cockpit is on, also the row the
 * engine draws it under (its `session.append` uuid), its turn number (the step log's, set only when its turn starts)
 * and what came right before its turn. A prompt typed while a turn ran keeps that turn's id (`over`); delivered into
 * it, it is a steer (E.20), `steerMs` the turn clock it arrived at, and takes no number.
 */
export type PromptStamp = { text: string; at: number; row?: string; turnNo?: number; after?: TurnAfter; over?: string; steerMs?: number }

/** One finished main-loop turn, for its close rule: tokens, tally, and an open browser frame to close. */
/** `turn`: the turn it closed, so each footer row claims exactly one close. */
export type TurnClose = { durationMs: number; tokens: number | null; tally: string; browser: number; turn?: string }

/** One main-loop tool call: its turn, tool, start, how long it took (null while running), and whether it succeeded. */
export type StepStamp = { id: string; turn: string | null; at: number; ms: number | null; tool?: string; ok?: boolean }

/** What a turn used before its first visible block (the capability line). */
export type CapsStamp = { skills: string[]; hooks: string[]; mcp: string[]; thoughtMs: number }

/** The capability line a turn's opener (its first text's key, or its first tool call's id) carries, with the turn it opened. */
export type OpenerCaps = { key: string; turn: string | null; caps: CapsStamp }

/** A turn's first prose block: its key, and the turn it opened (absent when seeded from history). */
export type FirstText = { key: string; turn?: string | null }

/** What a whole turn used, for the close rule's tally. */
export type TallyStamp = {
  skills: string[]
  hooks: number
  agents: number
  sources: string[]
  browser: number
  files: string[]
  tests: number
  shipped: number
}

/** One assistant block, in stored order: a text (its key) or a tool call (its id and tool). */
/** `cites`: the sources a text block adds to its turn, first-cited order (`listed`: named in a Sources list; `marked`: a drawn block carries its marker). */
/** `row`: a text block's row id, the `session.append` uuid the engine draws it under, live and after a resume. */
export type FlowStamp = {
  turn: string | null
  kind: 'text' | 'tool'
  key: string
  row?: string
  tool?: string
  /** A call that launched an agent in the background (`run_in_background`): the engine draws its list of launches under it. */
  launch?: true
  cites?: { url: string; title: string; listed?: boolean; marked?: boolean }[]
}

/** A test run's counts, by its call's id, with the turn it ran in. */
export type TestRunStamp = { id: string; turn?: string | null; runner: string; passed: number; failed: number; skipped: number }

/** What a shell call shipped, by its call's id. */
export type ShipStamp = {
  id: string
  turn?: string | null
  commit?: { sha: string; subject: string; files: number; adds: number; dels: number }
  push?: { from: string; to: string }
  pr?: { n: number; url: string; head?: string; base?: string }
}

/** The mark a settled step row carries in Cockpit's `[ STEPS ]`: none, failed, a passing check that fixed a failure, committed, published. */
export type StepMark = '' | '✕' | '✓' | '±' | '↗'

/**
 * One `[ STEPS ]` row. `clock` is the turn clock in ms: at the start while running, at the end once settled.
 * `key` is what a later step must share to fix it. An agent launch (amendment 1) lists its `calls`, counts them
 * `done` and `failed`, and keeps in `ended` the calls already counted (a report and the call's return both end one).
 */
export type LogStep = {
  id: string
  kind: string
  subject: string
  key: string
  result: string
  mark: StepMark
  isRunning: boolean
  clock: number
  calls?: string[]
  done?: number
  failed?: number
  ended?: string[]
  /**
   * A call refused before it ran (spec 13.7, 13.8): `blocked` by a system (a hook, the classifier, the sandbox, a
   * policy), `denied` by the person. Neither is a failure. `why` names who refused it and the reason, or the
   * person's words for a denial. Absent for a call that ran.
   */
  state?: 'blocked' | 'denied'
  why?: string
  /** What a commit step committed (spec 7.10): its short hash and subject, read from Git when its output had none. */
  commit?: { sha: string; subject: string }
  /** It ran a gate that passed, wherever in its chain, by the summary it printed (13.1): it fixes earlier failed checks. */
  gate?: true
  /**
   * A command run in the background: when it started, wall-clock ms. Its call returned at once, and the engine's notice
   * ends it (`endBackground`), its time from this when the notice gives none.
   */
  background?: number
  /** How long a command run in the background ran, once its notice ended it: its bar and its time in the pane. */
  ranMs?: number
  /** The files a shell step changed, from the work tree's diff before and after it, as [ FILES ] shows them (13.1). */
  changed?: string[]
}

/** How a finished turn ended, for `[ LAST ]`: its state word, the story in a few words, what waits (or ''), its time, and when it ended (wall clock, ms). */
export type LastTurn = {
  state: 'done' | 'failed' | 'interrupted'
  story: string
  wait: string
  durationMs: number
  endedAt: number | null
  /** The turn ended in an error (an API or engine error), not an interrupt: FAILED (spec 13.1). */
  isError?: true
}

/**
 * Cockpit's own slash commands as they ran (spec 7.15); `turnNo` is the turn a `/steps … all` printed, resolved when
 * it ran (`/steps all` names the live turn then, not at a later draw).
 */
export type CommandRuns = {
  runs: { id: number; command: string; text: string; isOk: boolean; turnNo?: number }[]
}

/** An interrupted turn as the next one's pane names it (screen 06). */
export type CutTurn = { turnNo: number; steps: number; files: number; startedAt: number | null }

/** The steps of the most recent earlier turn that had any, shown while a turn has none (`[ STEPS · TURN n ]`). */
export type PrevSteps = { turnNo: number; steps: LogStep[]; dropped: number }

/**
 * Cockpit's log for the current (or last) typed turn: the turn the person's prompt started, and the turns its
 * agents' reports start after it, which carry on its steps and its number (`turnNo` counts typed prompts only).
 * `turn` is the engine's id of the turn running now (or last), whose receipt this log writes. `startedAt` is the
 * typed turn's start, the steps' clock; `segmentStart`, `segmentFrom` and `segmentMs` are the engine turn's own
 * start, its first step (counting `dropped`) and its time; `workedMs`, the time of the typed turn's engine turns
 * so far. `dropped` counts the oldest steps past the cap. The head reads the rest: whether a turn runs, the last
 * thing Claude said, the spinner's mode and since when (wall clock, ms), the steps waiting on a permission
 * answer, and how the turn ended.
 */
export type StepLog = {
  turn: string | null
  startedAt: number | null
  segmentStart: number | null
  segmentFrom: number
  segmentMs: number
  workedMs: number
  steps: LogStep[]
  dropped: number
  turnNo: number
  isTurnRunning: boolean
  said: string
  mode: string | null
  modeSince: number | null
  asking: string[]
  last: LastTurn | null
  prev: PrevSteps | null
  /**
   * The typed turn before this one, when it was interrupted (spec 8.3, screen 06): its number, its steps, the files it
   * changed and its start (wall clock, ms). Known only once this turn starts: Esc sends nothing a row could draw
   * from, and an interrupted turn raises no TurnDuration. Absent when the turn before ended as it should.
   */
  cut?: CutTurn
  /**
   * The pages agents read since the last receipt (phase 11, B3), as their steps' subjects: the next receipt counts
   * them beside the main loop's own, then they clear. The files they changed are FILES' (8.5). Absent before phase 11.
   */
  agentWork?: { pages: string[] }
  /** A turn of no typed prompt shown as its own (8.2): `REPORT · Fix wave · from turn 1`, where a typed one reads `TURN n`. */
  label?: string
  /**
   * Every engine turn of the typed turn, oldest first: its own and the report turns that carried it on (#132). Its
   * narration's flow stamps are its first engine turn's. Absent in a log kept before this: `turn` alone stands.
   */
  engineTurns?: string[]
  /**
   * A notice or an agent's report came while idle: the engine is starting an engine turn that carries the typed turn
   * on, and has not yet (8.2). The pane head is LIVE from then; the turn's start, or its end, clears it.
   */
  isResuming?: boolean
}

/** A failure nothing fixed by the end of its turn: its `still failing` row above the receipt (spec E.5). */
export type OpenFailure = { kind: string; subject: string; result: string; clock: number }

/**
 * What a finished engine turn's receipt says (spec E.32, amendment 3), by the engine's turn id, so a receipt drawn
 * again later still shows its own turn (`answer`, the id of the turn's last answer row, the same after a resume,
 * finds it there: two answers with the same text never swap receipts): the state (`waiting` while background agents run on, `agents` of them),
 * its own counts (never another turn's), the last commit's short hash (or ''), the failures left open, and the
 * turn's time on Cockpit's clock.
 */
export type Receipt = {
  turn: string | null
  turnNo: number
  answer: string
  state: LastTurn['state'] | 'waiting'
  agents: number
  steps: number
  /** Failures and fixes counted by key (spec 13.1), not by attempt. */
  failures: number
  fixed: number
  /**
   * Failures left unfixed that are not checks or agents (spec 13.1): the turn's failed steps, counted in `warn`; absent
   * in a receipt kept before this rule, whose unfixed failures all count as still failing.
   */
  stray?: number
  /** The turn ended in an error, not an interrupt (spec 13.1): FAILED, `ended in an error`. */
  isError?: true
  /** Steps a system refused (spec 13.7); absent in a receipt kept before phase 12. */
  blocked?: number
  /** The turn's activity as the receipt's braille trace draws it (spec 7.12), levels 0 to 6; absent before phase 12. */
  levels?: number[]
  /** The turn's steps by kind word (spec 7.12, 7.13); absent before phase 12. */
  kinds?: Record<string, number>
  /** What left the machine, as the receipt ends (`a1f3c2e`, `PR #23`); absent before phase 12. */
  shipped?: string
  /** How many of its sources the answer cited (spec 7.12); absent before phase 12. */
  cited?: number
  files: number
  /** The agents the turn's launches started, and the pages it fetched (E.32); absent in a receipt kept before phase 9. */
  launched?: number
  sources?: number
  commit: string
  open: OpenFailure[]
  durationMs: number
  /**
   * For a turn that wrote no answer row: the id of its last call, whose row draws the receipt instead (E.3 case 3,
   * E.47). Kept with the receipt in the state and in history's store copy, so it outlives a reload and a resume.
   */
  lastCall?: string
  /**
   * The conversation compacted after this turn: its rows left the conversation for the summary, so a read after its
   * answer row finds nothing, and that is no rewind (7.1). Kept in history's store copy, so it outlives a resume.
   */
  isCompacted?: true
}

/**
 * An agent this session launched, kept for the whole session whatever the roster and history drop: what tells its
 * notices and messages apart from anyone else's (spec 8.9).
 */
export type LaunchedAgent = Pick<RosterAgent, 'id' | 'call' | 'name' | 'called'>

/** A background task's newest notice (its task id, what it says, how long it ran), for the one row its notices share. */
export type TaskNotice = { id: string; text: string; durationMs?: number }

/**
 * One agent in Cockpit's `[ AGENTS ]` (spec E.40), in launch order: its id (`agent.spawn`'s `agentId`), the Agent call
 * that launched it (`call`, '' when none did), its parent agent (null for the main loop's), its name (the call's
 * description), whether it runs in the background, its state, the kind and subject of its current step (or, once it
 * ended, the head of its report or the reason it failed), its step count, and when it started and ended (wall
 * clock, ms). The subject changes at most once a second (E.40): `subjectAt` is when it last did, and `pending` the
 * newer step it will show once that second is up.
 */
export type RosterAgent = {
  id: string
  call: string
  parent: string | null
  name: string
  /** The other names a row may give it: its own name and its type (`Explore`), as a peer's message names its sender. */
  called?: string[]
  isBackground: boolean
  /** The typed turn that launched it (8.9): a background agent can run on through later turns. Absent before this. */
  turnNo?: number
  state: 'running' | 'done' | 'failed'
  kind: string
  subject: string
  steps: number
  startedAt: number
  endedAt: number | null
  subjectAt: number
  pending: { kind: string; subject: string } | null
  /**
   * The agent's own steps (phase 11, B1): its calls as `[ STEPS ]` rows on its own clock (ms since `startedAt`), and
   * how many of its oldest went past the cap. Absent in an entry kept before phase 11, or for an agent with no call yet.
   */
  log?: LogStep[]
  logDropped?: number
}

/** One to-do item (spec E.41): its id (the task's, or its place in a TodoWrite list), its text and its state. */
export type TodoItem = { id: string; text: string; state: 'pending' | 'in_progress' | 'completed' }

/** One file the turn changed (spec E.42): its path from the project root, `new` or `del` (or ''), and its +/− lines. */
/** `isAgent`: an agent changed it (phase 11), set once and never taken back. */
export type FileChange = { path: string; tag: '' | 'new' | 'del'; adds: number; dels: number; isAgent?: true }

/** One page the turn read (spec E.43): its URL, a title (the answer's link text, a search result's, or ''), and its HTTP status ('' unknown). */
/** `isAgent`: an agent read it (phase 11), set once and never taken back. */
export type SourcePage = { url: string; title: string; status: string; isAgent?: true }

/**
 * What a typed turn worked on, for `[ TODO ]`, `[ FILES ]` and `[ SOURCES ]`: the session's to-do list (kept across
 * turns until a turn starts with every item done; `isRevised` once items were added or removed after work began),
 * the files changed and the pages read in order of first touch, and the pages the answer cites, in mark order.
 */
export type TurnWork = {
  todo: TodoItem[]
  isRevised: boolean
  files: FileChange[]
  sources: SourcePage[]
  cited: { url: string; title: string }[]
  /** New files a shell step added past the listing's 2,000, since the turn's start; `many` when not known (8.5). */
  moreUntracked?: number | 'many' | undefined
  /** The work tree's diff at the turn's start is still being worked out (8.5). */
  isReading?: true | undefined
}

/**
 * What a step's detail view (spec E.44, Enter) shows, kept apart from the step log: the call's full command or
 * subject, when it started (wall clock, ms) and how long it ran (null while running), whether it failed, its output
 * (its line count and an excerpt: the first rows of a success, the last of a failure), and, for an edit or a write,
 * its patch as unified lines (`@@` headers, `+`, `-` and ` ` rows).
 */
export type StepDetail = {
  id: string
  tool: string
  command: string
  startAt: number
  ms: number | null
  isFailed: boolean
  lines: number
  excerpt: string[]
  patch: string[]
  /** A failed command's exit code, as its outcome gave it (`Exit code 1`); absent when it gave none. */
  exit?: number
  /** The agent whose own call it is (phase 11); absent for the main loop's. */
  agent?: string
}

/** A file's diff over a whole turn: its content at the turn's start against its end, or why there is none. */
export type FileDiff = { path: string; patch: string[]; note?: string }

/**
 * One typed turn as history keeps it (spec E.45), in $.state for the session and in $.store across a resume: its
 * number, the engine turns it spanned, its time and verdict, its steps (subjects cut at 200 characters), files,
 * pages, agents and receipts (the summary rows, never trimmed while any bulky part is left), and its bulky parts,
 * the steps' details (output excerpts, patches) and the files' diffs, trimmed first, oldest turn first, to keep the
 * store under its budget (`isTrimmed` says they went).
 */
export type TurnRecord = {
  turnNo: number
  turns: string[]
  startedAt: number | null
  durationMs: number
  last: LastTurn | null
  steps: LogStep[]
  dropped: number
  files: FileChange[]
  sources: SourcePage[]
  cited: { url: string; title: string }[]
  roster: RosterAgent[]
  receipts: Receipt[]
  details: StepDetail[]
  diffs: FileDiff[]
  isTrimmed: boolean
  /**
   * The row ids of the turn's narration (text a tool call followed): a resumed transcript has no flow to tell, so these
   * stay hidden by their ids. Part of the summary, never trimmed; absent in a record kept before phase 10.
   */
  narration?: string[]
  /** The turn's label when it has no number of its own (`REPORT · Fix wave · from turn 1`); absent for a typed turn. */
  label?: string
}

/**
 * Where a list kept in chunks stands (hooks/shared/chunks.ts): the place of its first item among all it has held, and
 * how many items it holds. Its chunks are the members of a StateFamily key, by chunk number.
 */
export type ChunkIndex = { base: number; length: number }

declare module 'claude-code' {
  interface PluginState {
    ghostframe: {
      prompts: Shaped<PromptStamp[]>
      pendingAfter: Shaped<TurnAfter | null>
      closes: Shaped<TurnClose[]>
      /** The step stamps written whole, before they were kept in chunks: read once, to carry a session over. */
      steps: Shaped<StepStamp[]>
      stepsIndex: Shaped<ChunkIndex | null>
      stepsChunk: StateFamily<Shaped<StepStamp[]>>
      turn: Shaped<string | null>
      firstTexts: Shaped<FirstText[]>
      awaitingFirst: Shaped<boolean>
      firstTools: Shaped<string[]>
      asked: Shaped<string[]>
      streaming: Shaped<boolean>
      caps: Shaped<CapsStamp>
      openers: Shaped<OpenerCaps[]>
      tally: Shaped<TallyStamp>
      flow: Shaped<FlowStamp[]>
      /** Moved at each write of `flow`, `steps`, `stepLog`, `details` and `receipts`: what a draw reads to be drawn again. */
      flowTick: Shaped<number>
      stepsTick: Shaped<number>
      stepLogTick: Shaped<number>
      detailsTick: Shaped<number>
      receiptsTick: Shaped<number>
      keptNarrationTick: Shaped<number>
      historyTick: Shaped<number>
      testRuns: Shaped<TestRunStamp[]>
      ships: Shaped<ShipStamp[]>
      second: Shaped<number>
      frame: Shaped<number>
      /** The step log without its steps and the turn before's (`logStepsChunk`, `prevStepsChunk` and their indexes); whole before `stepLog-5`. */
      stepLog: Shaped<StepLog | null>
      logStepsIndex: Shaped<ChunkIndex | null>
      logStepsChunk: StateFamily<Shaped<LogStep[]>>
      prevStepsIndex: Shaped<ChunkIndex | null>
      prevStepsChunk: StateFamily<Shaped<LogStep[]>>
      running: Shaped<string | null>
      receipts: Shaped<Receipt[]>
      roster: Shaped<RosterAgent[]>
      launched: Shaped<LaunchedAgent[]>
      taskNotices: Shaped<TaskNotice[]>
      work: Shaped<TurnWork>
      /** The details written whole, before they were kept in chunks: read once, to carry a session over. */
      details: Shaped<StepDetail[]>
      detailsIndex: Shaped<ChunkIndex | null>
      detailsChunk: StateFamily<Shaped<StepDetail[]>>
      agentDetailsIndex: Shaped<ChunkIndex | null>
      agentDetailsChunk: StateFamily<Shaped<StepDetail[]>>
      viewTick: Shaped<number>
      history: Shaped<TurnRecord[]>
      keptNarration: Shaped<string[]>
      pin: Shaped<number | null>
      commandRuns: Shaped<CommandRuns>
    }
  }
}
