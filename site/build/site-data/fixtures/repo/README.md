# ghostframe

```text
/plugin marketplace add tashfiqul-islam/ghostframe
/plugin install ghostframe@ghostframe
```

Then run `/ghostframe-statusline install`. The third command adds the status line; it needs
[Bun](https://bun.sh), nothing else does.

> [!NOTE]
> **Private by design.** ghostframe runs inside your own Claude Code session, makes no network requests, and never
> reads, stores or sends your credentials. [The threat model →](SECURITY.md#threat-model)

To uninstall, run `/ghostframe-statusline uninstall`
first, which restores the status line you had.

| Requirement | Detail                                                                                                    |
| ----------- | --------------------------------------------------------------------------------------------------------- |
| Terminal    | True colour is best; the status line falls back to 256 colours and honours `NO_COLOR`.                    |
| Width       | The pane docks from 144 columns, or from 110 after `/cockpit`. The status line draws two rows from 90.    |
| Font        | A [Nerd Font](https://www.nerdfonts.com/) for the status line's icons, or turn **Status line icons** off. |
