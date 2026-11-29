# Compatibility

## Systems

| System  | Cockpit                                                                                                                 | Status line                                   |
| ------- | ----------------------------------------------------------------------------------------------------------------------- | --------------------------------------------- |
| Windows | Tested live (Windows Terminal), and in CI                                                                               | Tested live, and in CI                        |
| Linux   | In CI. Live in WSL (Ubuntu): Claude Code starts and Cockpit draws its pane; the scripted turns have not run through yet | In CI. Live in WSL: step 13 passes (44 of 44) |
| macOS   | In CI only, untested live                                                                                               | In CI only, untested live                     |

"In CI" means the plugin's tests and the status line's specs pass there, with the pinned Claude Code. They check the
rows ghostframe builds, not how a terminal draws them.

## Terminals

ghostframe runs in any terminal the `claude` CLI runs in. What to check in each:

| Where                                   | True colour                               | Nerd Font icons                      | Width         | Notes                                                                                                                  |
| --------------------------------------- | ----------------------------------------- | ------------------------------------ | ------------- | ---------------------------------------------------------------------------------------------------------------------- |
| Windows Terminal (PowerShell, cmd)      | Yes, detected (`WT_SESSION`)              | Set a Nerd Font in the profile       | Pane from 144 | Tested live. Fragments after a fast redraw: set `CLAUDE_CODE_ALT_SCREEN_FULL_REPAINT=1`.                               |
| macOS Terminal.app                      | No: the status line uses 256 colours      | Set a Nerd Font in the profile       | Pane from 144 | Untested. `Fn`-drag for a native selection.                                                                            |
| iTerm2, WezTerm, Ghostty, kitty         | Yes, detected                             | Set a Nerd Font                      | Pane from 144 | Untested. iTerm2: turn on mouse reporting; not in `tmux -CC`.                                                          |
| Linux terminals (GNOME, Konsole, foot…) | Where `COLORTERM=truecolor` is set        | Set a Nerd Font                      | Pane from 144 | Untested live, apart from the WSL checks.                                                                              |
| VS Code and Cursor integrated terminals | Yes, detected (`TERM_PROGRAM=vscode`)     | Set `terminal.integrated.fontFamily` | Pane from 144 | Untested. The editor may take `ctrl+x` (Cut) and other chords before the terminal sees them.                           |
| JetBrains IDE terminals                 | Varies; the status line falls back to 256 | Set the terminal font                | Pane from 144 | Untested. Claude Code handles this terminal's scrolling itself.                                                        |
| Terminal-hosting tools such as Orca     | Depends on the host's terminal            | Depends on the host's terminal       | Pane from 144 | Untested. They run the real `claude` binary in their own terminal panes, so ghostframe loads as it does anywhere else. |

## Other agent tools

ghostframe does not run in other agent tools such as OpenCode, Codex, Cline, OpenClaw or Goose: they have their own
interface and don't load Claude Code plugins.
