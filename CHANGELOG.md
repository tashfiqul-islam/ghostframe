# Changelog

## 1.0.0 (2026-12-01)


### Features

* **cockpit:** a background command reads in background until its notice settles it, exit 0 · 8s ([#142](https://github.com/tashfiqul-islam/ghostframe/issues/142)) ([7f867aa](https://github.com/tashfiqul-islam/ghostframe/commit/7f867aa22cb9eb1b8c9a66f237c04ef47d4a75bb))
* **cockpit:** Cockpit, the redesigned chat UI ([6a07220](https://github.com/tashfiqul-islam/ghostframe/commit/6a07220c84bb631af05cdc16d6dc0fa70c782f84))
* **cockpit:** draw the timeline as a tree, with a status column, an ends-only ruler, shipped labels ([#130](https://github.com/tashfiqul-islam/ghostframe/issues/130)) ([228e7fd](https://github.com/tashfiqul-islam/ghostframe/commit/228e7fd8ef18189d41abc5aaefdd9f1e8f2b2a0b))
* **cockpit:** let tables, code cards and diff cards use a wide left's room ([#50](https://github.com/tashfiqul-islam/ghostframe/issues/50)) ([efc94ae](https://github.com/tashfiqul-islam/ghostframe/commit/efc94aebe7b0284c50c647b41481255ff6adbe78))
* **cockpit:** preview a long paste's first lines, and keep a paste that looks secret as its label ([#63](https://github.com/tashfiqul-islam/ghostframe/issues/63)) ([53f475f](https://github.com/tashfiqul-islam/ghostframe/commit/53f475f1c36afe0fda369aa1bbbab0496e09ca80))
* **cockpit:** the live row says a running step can go to the background, in place of the pill ([#141](https://github.com/tashfiqul-islam/ghostframe/issues/141)) ([15d5239](https://github.com/tashfiqul-islam/ghostframe/commit/15d5239ca5077c04cb70e158dfbb585421d69f06))
* **release:** give the plugin its icon for Anthropic's plugin directory ([#134](https://github.com/tashfiqul-islam/ghostframe/issues/134)) ([1c0a7b2](https://github.com/tashfiqul-islam/ghostframe/commit/1c0a7b27c8e7d960f730b8423a30072d3c6da19d))
* **site:** the landing page ([#137](https://github.com/tashfiqul-islam/ghostframe/issues/137)) ([8fb538e](https://github.com/tashfiqul-islam/ghostframe/commit/8fb538e0c73cd60f1af4865a57f1a5cafe260a51))
* **site:** the website's foundation ([#76](https://github.com/tashfiqul-islam/ghostframe/issues/76)) ([45f3d98](https://github.com/tashfiqul-islam/ghostframe/commit/45f3d9891f06580e21b1c19f327f36b66ae05a6e))
* **statusline:** ship the status line prebuilt, and run it on Bun or on Node 22.3 and newer ([#125](https://github.com/tashfiqul-islam/ghostframe/issues/125)) ([5b24782](https://github.com/tashfiqul-islam/ghostframe/commit/5b24782c40106c3384835a99b899cb956dfffba2))
* **statusline:** the ghostframe status line ([6def5fb](https://github.com/tashfiqul-islam/ghostframe/commit/6def5fb0daadf29254519472f44c3505a82a1bf6))


### Fixes

* **ci:** hold each job's setup tools to the pinned tools its steps call ([#172](https://github.com/tashfiqul-islam/ghostframe/issues/172)) ([e3ef2f6](https://github.com/tashfiqul-islam/ghostframe/commit/e3ef2f6b73e92f5b08a0e557aeb23ed3881ef9ce))
* **ci:** install no tool after the setup action's own install ([#173](https://github.com/tashfiqul-islam/ghostframe/issues/173)) ([cb49db7](https://github.com/tashfiqul-islam/ghostframe/commit/cb49db716e2d1fd28860e34a3a5866c16655b107))
* **ci:** keep a failed job's command on the comment's heading ([#156](https://github.com/tashfiqul-islam/ghostframe/issues/156)) ([90be1f4](https://github.com/tashfiqul-islam/ghostframe/commit/90be1f4dbd2a2ee48aa3ffedf8cdddb0c3df6160))
* **ci:** read gh output past 1 MiB, and name a spawn error ([#175](https://github.com/tashfiqul-islam/ghostframe/issues/175)) ([bdb08c5](https://github.com/tashfiqul-islam/ghostframe/commit/bdb08c540c2b567dd5bb13da2ea7983c85e3b07d))
* **ci:** run the live checks' tests in the gate; lint draw.tsx's async presses on both types ([#180](https://github.com/tashfiqul-islam/ghostframe/issues/180)) ([c69cb23](https://github.com/tashfiqul-islam/ghostframe/commit/c69cb23592d5a0d368ccf0bba188f3702282461d))
* **ci:** trust no pull request upload in the comment and drift jobs ([#160](https://github.com/tashfiqul-islam/ghostframe/issues/160)) ([cc067f8](https://github.com/tashfiqul-islam/ghostframe/commit/cc067f82873c5fbc83de6545757c86266f0ce28a))
* **cockpit:** a passing gate fixes earlier failed checks; a test that loads no test is a failed step ([#127](https://github.com/tashfiqul-islam/ghostframe/issues/127)) ([887bf79](https://github.com/tashfiqul-islam/ghostframe/commit/887bf7971207a6f0f6e2d107438885415ea9ca31))
* **cockpit:** a slash command's turn gets its own receipt and no number ([#121](https://github.com/tashfiqul-islam/ghostframe/issues/121)) ([3228e26](https://github.com/tashfiqul-islam/ghostframe/commit/3228e264ff60ac1cb648078131ab600dbdd6a17d))
* **cockpit:** a space after a cut label, launched at for one agent, one blank row above an answer ([#120](https://github.com/tashfiqul-islam/ghostframe/issues/120)) ([80769ee](https://github.com/tashfiqul-islam/ghostframe/commit/80769eee6780d71380c841f86e8564f71a8da0c8))
* **cockpit:** answer each tool call first, and keep no copy of a large or binary file ([#49](https://github.com/tashfiqul-islam/ghostframe/issues/49)) ([5efef9e](https://github.com/tashfiqul-islam/ghostframe/commit/5efef9e1da19fbfe854b90dd8221e55505fdaa39))
* **cockpit:** copy no terminal escape or control to the clipboard ([#157](https://github.com/tashfiqul-islam/ghostframe/issues/157)) ([25845ef](https://github.com/tashfiqul-islam/ghostframe/commit/25845efbd57d124901ed95db33cc89ac1f89e69e))
* **cockpit:** count a failed step fixed when a shell step changed its file, or a wrapper hid its key ([#62](https://github.com/tashfiqul-islam/ghostframe/issues/62)) ([687c806](https://github.com/tashfiqul-islam/ghostframe/commit/687c8068d59aab0c5da65294aa19a81b4a6b1e6a))
* **cockpit:** count a turn's files from FILES, and list shell changes in another worktree ([#96](https://github.com/tashfiqul-islam/ghostframe/issues/96)) ([64d2496](https://github.com/tashfiqul-islam/ghostframe/commit/64d2496f9f1ec59a5d4cf6d7d3c1680b1c1e2b78))
* **cockpit:** draw a live turn's diamond in accent, and leave the queued hint to Claude Code ([#57](https://github.com/tashfiqul-islam/ghostframe/issues/57)) ([69167dd](https://github.com/tashfiqul-islam/ghostframe/commit/69167ddf3f0d02bba5da9be9f8d6120fc842f72a))
* **cockpit:** draw a prompt typed during a compaction as queued, never a numberless turn header ([#55](https://github.com/tashfiqul-islam/ghostframe/issues/55)) ([a6f86d9](https://github.com/tashfiqul-islam/ghostframe/commit/a6f86d989f38778525b67754b034b2068ec5a480))
* **cockpit:** draw task notices on the left's grid, wrapped and whole ([#40](https://github.com/tashfiqul-islam/ghostframe/issues/40)) ([84c894a](https://github.com/tashfiqul-islam/ghostframe/commit/84c894ae96af5ba0c0f202c89be62f9b0c48c941))
* **cockpit:** draw the Interrupted row of a call Esc cut, and read that call as interrupted ([#110](https://github.com/tashfiqul-islam/ghostframe/issues/110)) ([02d3974](https://github.com/tashfiqul-islam/ghostframe/commit/02d3974fb04226d8240c5f944d25705b6bf6a8c4))
* **cockpit:** fail a turn only when its work failed, and count other failures as failed steps ([#89](https://github.com/tashfiqul-islam/ghostframe/issues/89)) ([521171e](https://github.com/tashfiqul-islam/ghostframe/commit/521171e29b2876b98912d47299dc20036d420b0e))
* **cockpit:** give timeline titles the pane's spare width, and cut values in the middle ([#43](https://github.com/tashfiqul-islam/ghostframe/issues/43)) ([47a3777](https://github.com/tashfiqul-islam/ghostframe/commit/47a377701027e28c2b4e95f4ef8d736a0e3dad07))
* **cockpit:** keep a background agent in the pane across turns, from the turn that launched it ([#129](https://github.com/tashfiqul-islam/ghostframe/issues/129)) ([d5e80da](https://github.com/tashfiqul-islam/ghostframe/commit/d5e80daaa857b11cc6195d7951d4735e4059d6ce))
* **cockpit:** keep no secret in the plugin's store ([#158](https://github.com/tashfiqul-islam/ghostframe/issues/158)) ([d3e66e3](https://github.com/tashfiqul-islam/ghostframe/commit/d3e66e3a49d5377a61536e533bd535873d490bf2))
* **cockpit:** keep the pane fast whatever is untracked ([#46](https://github.com/tashfiqul-islam/ghostframe/issues/46)) ([9f5ebb9](https://github.com/tashfiqul-islam/ghostframe/commit/9f5ebb9eb570a6e11193a7184a7763ef5cd3497c))
* **cockpit:** keep the session's turns through a compaction, a reload and a resume ([#39](https://github.com/tashfiqul-islam/ghostframe/issues/39)) ([ce5b975](https://github.com/tashfiqul-islam/ghostframe/commit/ce5b975aaa39b72b316ba8575c4c8965c77d339d))
* **cockpit:** keep the timeline's narration group once the turn's report turns end it ([#140](https://github.com/tashfiqul-islam/ghostframe/issues/140)) ([7bfc026](https://github.com/tashfiqul-islam/ghostframe/commit/7bfc02637a5b88d945eca7d78423367d40a77622))
* **cockpit:** know every agent the session launched, and keep one row per waiting task ([#41](https://github.com/tashfiqul-islam/ghostframe/issues/41)) ([245d705](https://github.com/tashfiqul-islam/ghostframe/commit/245d70592435cbeb1551e5012894a391cadbac46))
* **cockpit:** name every Files row's file, and mark outside files instead of drawing a bar ([#51](https://github.com/tashfiqul-islam/ghostframe/issues/51)) ([58fef0a](https://github.com/tashfiqul-islam/ghostframe/commit/58fef0a536e17ec06f5ebb4c5042ea429759af4a))
* **cockpit:** say NEEDS YOU only while a person is asked, never while auto mode judges ([#44](https://github.com/tashfiqul-islam/ghostframe/issues/44)) ([0d2afa6](https://github.com/tashfiqul-islam/ghostframe/commit/0d2afa6f3631a8f2e98d1841d37a6a3f9a7fa126))
* **hooks:** draw a paste as Claude Code names it, never its wrapper tags ([#42](https://github.com/tashfiqul-islam/ghostframe/issues/42)) ([8d3ac2c](https://github.com/tashfiqul-islam/ghostframe/commit/8d3ac2c01b831ec361e4408c4157eebd42095701))
* **hooks:** draw finished replies whole and break words wider than the row ([#35](https://github.com/tashfiqul-islam/ghostframe/issues/35)) ([3f5c9db](https://github.com/tashfiqul-islam/ghostframe/commit/3f5c9db7e961494dec53ec5df89035ab609b5ac7))
* **hooks:** measure emoji at their real width and check the engine once for every first draw ([#34](https://github.com/tashfiqul-islam/ghostframe/issues/34)) ([ef8a16f](https://github.com/tashfiqul-islam/ghostframe/commit/ef8a16f133a0983834b700c46fc3f5539d123a1d))
* **hooks:** read untrusted command, file and reply text in linear time ([#154](https://github.com/tashfiqul-islam/ghostframe/issues/154)) ([1a59914](https://github.com/tashfiqul-islam/ghostframe/commit/1a5991436fbcb6e671d2f0375a37a2c8f9fd0c9d))
* **hooks:** start every program by its absolute path, and keep fsmonitor off ([#161](https://github.com/tashfiqul-islam/ghostframe/issues/161)) ([b87a9f2](https://github.com/tashfiqul-islam/ghostframe/commit/b87a9f2a19094c77b7634ef50bc5e24fab888829))
* **hooks:** strip wrapper tags until none remain ([#146](https://github.com/tashfiqul-islam/ghostframe/issues/146)) ([67d4c38](https://github.com/tashfiqul-islam/ghostframe/commit/67d4c38ec9d80026a21fd3e632f6407d60e3e260))
* **site:** read a missing CHANGELOG.md as no pending release outside CI ([#171](https://github.com/tashfiqul-islam/ghostframe/issues/171)) ([2a2ca88](https://github.com/tashfiqul-islam/ghostframe/commit/2a2ca889e1f2841999d278dd91d9fb154cb5a596))
* **site:** release notes may name the runtimes they quote ([#151](https://github.com/tashfiqul-islam/ghostframe/issues/151)) ([5202143](https://github.com/tashfiqul-islam/ghostframe/commit/52021432fdccb8b7be86d364feb49f634670a0e9))
* **site:** release notes may name the runtimes they quote, so the runtime-name rule skips them ([5202143](https://github.com/tashfiqul-islam/ghostframe/commit/52021432fdccb8b7be86d364feb49f634670a0e9))
* **site:** release notes skip every prose check; only their facts are checked ([#168](https://github.com/tashfiqul-islam/ghostframe/issues/168)) ([c435965](https://github.com/tashfiqul-islam/ghostframe/commit/c435965f3bdcb0032f82f5fdfea56a5b33eaad3d))
* **statusline:** limit states for the 5-hour and week meters: almost out, limit reached, new window ([#126](https://github.com/tashfiqul-islam/ghostframe/issues/126)) ([343c4b0](https://github.com/tashfiqul-islam/ghostframe/commit/343c4b012bfc39349252c22a5dbdd1097c1ccffe))
* **statusline:** run git by its absolute path, and read .git files small and local ([#159](https://github.com/tashfiqul-islam/ghostframe/issues/159)) ([fd19dd2](https://github.com/tashfiqul-islam/ghostframe/commit/fd19dd278b9f06af375b0f2c282adfddef0528d1))
* **statusline:** strip hostile names, shrink long names, and quote the command for the shell ([#36](https://github.com/tashfiqul-islam/ghostframe/issues/36)) ([05159fa](https://github.com/tashfiqul-islam/ghostframe/commit/05159fadba8216ae4223208238dae573be2dea79))
* **tooling:** block on a budget only when the pull request is over it, not the runner ([#61](https://github.com/tashfiqul-islam/ghostframe/issues/61)) ([e9f307d](https://github.com/tashfiqul-islam/ghostframe/commit/e9f307d6243540b156ce4f0ff2cb198c5784ff3c))
* **tooling:** build the live checks spec's screen with the divider where a pane puts it ([#176](https://github.com/tashfiqul-islam/ghostframe/issues/176)) ([e10d64b](https://github.com/tashfiqul-islam/ghostframe/commit/e10d64bf4bd5e8a09f4d9b95a420e6cfad3a7352))
* **tooling:** clear the type-aware lint's findings in the chunked state, which CI's lint skips ([#107](https://github.com/tashfiqul-islam/ghostframe/issues/107)) ([ef961a9](https://github.com/tashfiqul-islam/ghostframe/commit/ef961a9ac2190fab3c2968e020f47302792cd4bc))
* **tooling:** rate a budget main does not know yet with its report's unit, not a crash ([#98](https://github.com/tashfiqul-islam/ghostframe/issues/98)) ([c131c70](https://github.com/tashfiqul-islam/ghostframe/commit/c131c701b583b0fda9711b51f116bb219769e030))
* **tooling:** read the live checks' timeline rows from the status column ([#179](https://github.com/tashfiqul-islam/ghostframe/issues/179)) ([5b8a658](https://github.com/tashfiqul-islam/ghostframe/commit/5b8a658192e9f336d6aba508444f76cd9ba9963f))


### Performance

* **cockpit:** draw a transcript row again with a few state reads, never every kept turn ([#45](https://github.com/tashfiqul-islam/ghostframe/issues/45)) ([da91c08](https://github.com/tashfiqul-islam/ghostframe/commit/da91c08422d82cd1a378558f2467b6ba764d9d71))
* **cockpit:** keep a turn's steps, step log and details in chunks, so a call writes only its own ([#101](https://github.com/tashfiqul-islam/ghostframe/issues/101)) ([a17c7a9](https://github.com/tashfiqul-islam/ghostframe/commit/a17c7a9ccfcfa6144203e64d821f9820f262bec7))
* **cockpit:** stop copying whole lists on every call and draw, and rate every pull request's speed ([#52](https://github.com/tashfiqul-islam/ghostframe/issues/52)) ([30417d6](https://github.com/tashfiqul-islam/ghostframe/commit/30417d6240a40d7eb77d0b4d02c19c48a2fcab8c))
* **hooks:** compare file lists by path and name any hook past 1 s of its own work ([#47](https://github.com/tashfiqul-islam/ghostframe/issues/47)) ([ddbc081](https://github.com/tashfiqul-islam/ghostframe/commit/ddbc0816fb2c2d4ba4e384b9d7febb548949c4d5))
* **tooling:** benchmark a 300-call turn: tool.call at its end and turn.complete, under longTurn ([#95](https://github.com/tashfiqul-islam/ghostframe/issues/95)) ([d2ea837](https://github.com/tashfiqul-islam/ghostframe/commit/d2ea837685efad75a42ec8a009b4d21c42136bbb))
* **tooling:** measure ghostframe against its budgets: profiler, fixtures, benchmarks, report CI ([#48](https://github.com/tashfiqul-islam/ghostframe/issues/48)) ([798dcb0](https://github.com/tashfiqul-islam/ghostframe/commit/798dcb0775d5109336725cac27035f61f3acd259))


### Docs

* **ci:** say the Conventional title check never skips, and why ([#78](https://github.com/tashfiqul-islam/ghostframe/issues/78)) ([f860a89](https://github.com/tashfiqul-islam/ghostframe/commit/f860a89c38f0a5cbf1a7cbd2c86e35df4236fddf))
* **docs:** draft an upstream issue: claude plugin test loads the plugin again for every test ([#111](https://github.com/tashfiqul-islam/ghostframe/issues/111)) ([9080495](https://github.com/tashfiqul-islam/ghostframe/commit/9080495a0880b901c8c76e540cad95cf68fe2ad8))
* **docs:** draft the OpenSSF Best Practices answers, each with its evidence ([#91](https://github.com/tashfiqul-islam/ghostframe/issues/91)) ([e05dacb](https://github.com/tashfiqul-islam/ghostframe/commit/e05dacbb1373ab876862d911c90079639c12a6c8))
* **docs:** measure what an install downloads, and plan a release-built dist branch ([#99](https://github.com/tashfiqul-islam/ghostframe/issues/99)) ([e705c3c](https://github.com/tashfiqul-islam/ghostframe/commit/e705c3cf62567e2fc84d2e69af8f5740f4cc8ca9))
* **docs:** record why Branch-Protection stays below 10: one maintainer, and the admin bypass ([#94](https://github.com/tashfiqul-islam/ghostframe/issues/94)) ([e0994a9](https://github.com/tashfiqul-islam/ghostframe/commit/e0994a970ddcbe6c3721e15dfdc24487c63067a4))
* **docs:** replace the README's SPEC box with a range ruler, and say each fact once ([#93](https://github.com/tashfiqul-islam/ghostframe/issues/93)) ([6b91018](https://github.com/tashfiqul-islam/ghostframe/commit/6b910186619f6e56ca4930854106d171a8447917))
* **docs:** say when Cockpit runs git outside the project ([#170](https://github.com/tashfiqul-islam/ghostframe/issues/170)) ([0f67e12](https://github.com/tashfiqul-islam/ghostframe/commit/0f67e128ff1757075ddbc04e1d40db6f9b509ebc))
* **docs:** website stack, architecture and agentic browsing (ADRs 0013–0028 accepted) ([#59](https://github.com/tashfiqul-islam/ghostframe/issues/59)) ([7d15343](https://github.com/tashfiqul-islam/ghostframe/commit/7d15343fe9460bb75f19a02a9e8cf0b0c22b4d28))


### Internal

* **cockpit:** move the path guard into its own module, and list it, ansi.ts and bot labels ([#124](https://github.com/tashfiqul-islam/ghostframe/issues/124)) ([56e9c13](https://github.com/tashfiqul-islam/ghostframe/commit/56e9c13dc444fb618c38d5bb2f90691b7d087fd5))
* **cockpit:** read GHOSTFRAME_COCKPIT's words without the engine ([#33](https://github.com/tashfiqul-islam/ghostframe/issues/33)) ([b4f1232](https://github.com/tashfiqul-islam/ghostframe/commit/b4f1232518724d8b122b1e1b024422a6ceb348fc))
* **deps:** bump fontkit to 3.0.0 and draw the README art again ([#144](https://github.com/tashfiqul-islam/ghostframe/issues/144)) ([7a0c841](https://github.com/tashfiqul-islam/ghostframe/commit/7a0c841f7efdeb9b80a30a196ba750cc5644626a))
* **deps:** bump oxfmt to 0.79.0 and oxlint to 1.94.0 in /tools and /site ([#167](https://github.com/tashfiqul-islam/ghostframe/issues/167)) ([9b9ed0e](https://github.com/tashfiqul-islam/ghostframe/commit/9b9ed0ec3b6305f22fd0b32ad00f0555c215b74f))
* **release:** ship the hooks module as one bundled file, and run the plugin tests against it ([#123](https://github.com/tashfiqul-islam/ghostframe/issues/123)) ([a8f6f3f](https://github.com/tashfiqul-islam/ghostframe/commit/a8f6f3fd5a5385558693843953ed0f317b453c53))
* **site:** the same for lastChanged's throwaway repositories ([5202143](https://github.com/tashfiqul-islam/ghostframe/commit/52021432fdccb8b7be86d364feb49f634670a0e9))
* **statusline:** keep a git hook's GIT_DIR out of every process the specs start ([#150](https://github.com/tashfiqul-islam/ghostframe/issues/150)), and ([5202143](https://github.com/tashfiqul-islam/ghostframe/commit/52021432fdccb8b7be86d364feb49f634670a0e9))
* **tests:** check figure and table drawing without the engine ([#32](https://github.com/tashfiqul-islam/ghostframe/issues/32)) ([392ab1c](https://github.com/tashfiqul-islam/ghostframe/commit/392ab1c1b347bb867257601b5cb8ad414b05cfa0))
* **tests:** check the width fast path's reach directly, not by segmenting every BMP string 4 times ([#92](https://github.com/tashfiqul-islam/ghostframe/issues/92)) ([0c73957](https://github.com/tashfiqul-islam/ghostframe/commit/0c739578c3585a4b3651846e57d5bf3aadde1af9))
* **tests:** give two heavy Cockpit tests the 15 s limit ([#30](https://github.com/tashfiqul-islam/ghostframe/issues/30)) ([e53963e](https://github.com/tashfiqul-islam/ghostframe/commit/e53963ea741a67dadf52343772e5c5b09c4fd3ea))
* **tests:** judge the 20 calls in a 40,000-file repo by their median, and cap the slowest at 300 ms ([#128](https://github.com/tashfiqul-islam/ghostframe/issues/128)) ([c9a9648](https://github.com/tashfiqul-islam/ghostframe/commit/c9a9648c992c1519556895312b3514d8efdd0778))
* **tests:** pin six transcript tests to Cockpit off ([#31](https://github.com/tashfiqul-islam/ghostframe/issues/31)) ([4bdb79c](https://github.com/tashfiqul-islam/ghostframe/commit/4bdb79cc134a75e22f484e727d21367a402beeb3))
* **tests:** run the pane's rewind check every 50 ms in tests, not after 1.6 s of wall clock ([#97](https://github.com/tashfiqul-islam/ghostframe/issues/97)) ([86ccffa](https://github.com/tashfiqul-islam/ghostframe/commit/86ccffa2e819b40f56f56dc8a9a4967a1e585444))
* **tests:** time turn.step's own work in the 40,000-file test, not the runner's wall clock ([#54](https://github.com/tashfiqul-islam/ghostframe/issues/54)) ([1b2413e](https://github.com/tashfiqul-islam/ghostframe/commit/1b2413e0ae69fc661f6e517c9de00c81263426b3))
* **tooling:** add fast-check property tests for the code that reads text from outside ([#90](https://github.com/tashfiqul-islam/ghostframe/issues/90)) ([d65aac2](https://github.com/tashfiqul-islam/ghostframe/commit/d65aac2bc641f7b00fb8bbe8817bb72b0ccd5dec))
* **tooling:** the pre-push hook skips the specs that assert a time limit ([#162](https://github.com/tashfiqul-islam/ghostframe/issues/162)) ([714d318](https://github.com/tashfiqul-islam/ghostframe/commit/714d31882ba181e571322322af4f11c348f3a47d))
