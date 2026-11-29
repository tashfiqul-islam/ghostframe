# Install

## The plugin

This repository is its own plugin marketplace, and its `dist` branch holds the released plugin alone: the Release
workflow builds it on each release. In a Claude Code session:

```text
/plugin marketplace add tashfiqul-islam/ghostframe#dist
/plugin install ghostframe@ghostframe
```

`/plugin install` opens the plugin's details in the `/plugin` panel, where you install it. From your shell instead:

```sh
claude plugin marketplace add tashfiqul-islam/ghostframe#dist
claude plugin install ghostframe@ghostframe
```

`#dist` keeps the download to about 0.37 MB (1.08 MB on disk). Without it, Claude Code clones the whole repository
(about 10 MB, and again each time `main` moves) and installs the same released plugin from `dist`.

Cockpit is on as soon as the plugin loads. [Configuration](configuration.md) says how to turn it off.

## The status line

Claude Code reads its status line only from settings, so it has its own one-time step:

```text
/ghostframe-statusline install
```

It needs [Bun](https://bun.sh) or [Node](https://nodejs.org) 22.3 or newer on your `PATH`, and takes Bun when both are
there: a status line run takes 20 to 55 ms on Bun and 40 to 100 ms on Node. With neither, it says so and changes
nothing. Otherwise it:

1. shows the change to your user `settings.json` as a diff and asks before writing;
2. on **Cancel** or `esc`, changes nothing;
3. copies the plugin's prebuilt status line, `statusline/statusline.js`, with its source map and a `package.json` that
   marks it CommonJS, into `ghostframe/` in your Claude Code config folder (`~/.claude`, or `CLAUDE_CONFIG_DIR`); it
   builds nothing on your machine;
4. backs up `settings.json` beside it (`settings.json.bak-<time>`) and changes only its `statusLine` entry.

If you had a status line before, it keeps that entry so you can go back to it.

| Command                            | Does                                                                                                                                                    |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/ghostframe-statusline install`   | Installs it, or copies it again when it is already installed.                                                                                           |
| `/ghostframe-statusline uninstall` | Restores the status line you had before, or removes the entry if you had none, and takes out the three files install copied; the settings backups stay. |
| `/ghostframe-statusline status`    | Says which status line your user settings run.                                                                                                          |

A `statusLine` in a project's `.claude/settings.json` wins over your user settings, so a project can show another
status line.

## Update

The marketplace does not update by itself unless you turn auto-update on for it under **Marketplaces** in `/plugin`.
To update by hand, fetch the newest release, then update the plugin:

```sh
claude plugin marketplace update ghostframe
claude plugin update ghostframe@ghostframe
```

`claude plugin update` alone checks only the copy of the marketplace you already have, so without the first command
it says ghostframe is up to date. After an update, run `/ghostframe-statusline install` again to rebuild the status
line from the new version.

If you added the marketplace before `#dist` existed (`tashfiqul-islam/ghostframe`), it keeps working, and from the
next version on, updates install the released build from `dist`. A copy installed from `main` before 1.0.0 already
says `1.0.0`, so Claude Code keeps it until 1.0.1. To get the released build now and download less from then on,
remove the marketplace and add it again with `#dist`. Removing it uninstalls the plugin and its options, so run
`/ghostframe-statusline uninstall` first:

```sh
claude plugin marketplace remove ghostframe
claude plugin marketplace add tashfiqul-islam/ghostframe#dist
claude plugin install ghostframe@ghostframe
```

Then run `/ghostframe-statusline install` again.

## Uninstall

Run `/ghostframe-statusline uninstall` first if you installed the status line, then:

```sh
claude plugin uninstall ghostframe@ghostframe
claude plugin marketplace remove ghostframe
```

## Requirements

| What        | Needs                                                                                                                                                         |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Claude Code | The terminal CLI, 2.1.329 up to (not including) 2.2.0. Outside that range ghostframe stays dormant ([Configuration](configuration.md#the-claude-code-range)). |
| System      | Windows is tested live; Linux in CI and WSL; macOS in CI only. [Compatibility](compatibility.md) has more.                                                    |
| Font        | A Nerd Font for the status line's icons, or turn the icons off ([Configuration](configuration.md)).                                                           |
| Width       | The pane docks from 144 columns, or from 110 after `/cockpit`. The status line needs 90 for two rows.                                                         |
| Bun or Node | For the status line only: Bun, or Node 22.3 or newer.                                                                                                         |
