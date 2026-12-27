# @alijvhr/ide-terminal

The xterm.js terminal tabs shared by [CodeNow](https://github.com/alijvhr/CodeNow) and [ControlNow](https://github.com/alijvhr/ControlNow). Plain ES modules, no framework; the host supplies the transport of every tab.

- Tab strip with a "+" menu of host-defined entries, tools (snippets, copy, paste, font size, clear), one xterm per tab.
- Phone key row: Esc, Tab, sticky Ctrl and Alt, arrows, copy, paste, `| ~ / -`, scroll; touch selection with handles and a Copy button; mobile IME fix.
- Theme from CSS custom properties (`--term`, `--term-ink`, `--term-red`…), remembered font size, snippets in local storage.
- Works after its element is moved into another window (call `moved()`).

## Use

Mount it as a git submodule at `packages/terminal` and depend on it with `"@alijvhr/ide-terminal": "file:packages/terminal"`, next to `@xterm/xterm` and `@xterm/addon-fit`.

```js
import { createTerminalTabs } from '@alijvhr/ide-terminal';
import '@alijvhr/ide-terminal/style.css';

const tabs = createTerminalTabs(container, {
    menu: [{ label: 'New terminal', run: () => open() }],
    clipboard: { read, write },           // optional, e.g. the Tauri clipboard plugin
    storage: { font: 'app-terminal-font', snippets: 'app-terminal-snippets' },
});
const open = () => tabs.open({
    title: 'shell',
    session: ({ terminal, emit }) => ({   // emit({ kind: 'output', data }) / 'error' / 'closed'
        start: (cols, rows) => {}, input: (text) => {}, resize: (cols, rows) => {}, close: () => {},
    }),
});
```

All options and the lower-level exports (`bindTouchSelection`, `terminalTheme`, `bindTerminalInput`, `chunkInput`…) are documented in `src/index.js`.

## Test

`npm test` here, or the host's test run (`node --test "packages/*/src/*.test.js"`).
