/*
 * Contract: terminal tabs a host mounts into an element: tab strip with a "+" menu, tools, one xterm per tab and the phone
 * key row. The host supplies the transport of every tab. The component's document and window are read at use time, so the
 * host may move its element into another window and then call `moved()`.
 */
import { Terminal } from '@xterm/xterm';
import { FitAddon } from '@xterm/addon-fit';
import { h, icon, openDialog } from './dom.js';
import { arrowSequence, bindTerminalInput, clearMobileInput, createSender } from './input.js';
import { bindTouchSelection } from './selection.js';
import { openSnippets } from './snippets.js';
import { terminalTheme } from './theme.js';

export { applyModifiers, arrowSequence, bindTerminalInput, chunkInput, clearMobileInput, createSender } from './input.js';
export { bindTouchSelection, handleBox } from './selection.js';
export { openSnippets, readSnippets, validCommand } from './snippets.js';
export { terminalTheme } from './theme.js';

const minFont = 9;
const maxFont = 22;
const clampFont = (size) => Math.min(maxFont, Math.max(minFont, Math.round(size)));

const toolButtons = [
    ['snippets', 'Snippets'], ['copy', 'Copy selection', 'xdesk'], ['paste', 'Paste', 'xdesk'],
    ['smaller', 'Decrease terminal font size'], ['larger', 'Increase terminal font size'], ['clear', 'Clear'],
];
// [attribute, value, label, icon]
const keys = [
    ['key', 'escape', 'esc'], ['key', 'tab', 'tab'], ['modifier', 'ctrl', 'ctrl'], ['modifier', 'alt', 'alt'],
    ['key', 'up', 'Up arrow', 'up'], ['key', 'down', 'Down arrow', 'down'], ['key', 'left', 'Left arrow', 'left'], ['key', 'right', 'Right arrow', 'right'],
    ['tool', 'copy', 'Copy selection', 'copy'], ['tool', 'paste', 'Paste', 'paste'],
    ['text', '|', '|'], ['text', '~', '~'], ['text', '/', '/'], ['text', '-', '-'],
    ['scroll', 'up', 'Scroll up', 'pageUp'], ['scroll', 'down', 'Scroll down', 'pageDown'],
];

export const createTerminalTabs = (container, {
    menu = [], // [{ label, run(tabs) }] or a function returning it
    clipboard = {}, // { read(): Promise<string>, write(text): Promise }
    openSheet = openDialog, // ({ container, title, body, onClose }) => ({ close() })
    notify, // (message, kind?: 'error') => void
    onActivate, // (tab) => void, after a tab became the visible one
    confirmDelete, // (snippetName) => Promise<boolean>; without it a second press on Delete confirms
    storage = {}, // { font, snippets }: localStorage keys
    fontSize = 13, // used until the user picks a size
    fontFamily = 'ui-monospace, "SF Mono", Menlo, Consolas, "Roboto Mono", "Droid Sans Mono", monospace',
    keyRow = 'auto', // 'auto' (touch and narrow screens) | 'touch' (touch screens only) | 'always' | 'never'
    terminalOptions = {},
} = {}) => {
    const fontKey = storage.font ?? 'ide-terminal-font-size';
    const snippetsKey = storage.snippets ?? 'ide-terminal-snippets';
    const items = [];
    const modifiers = { ctrl: false, alt: false };
    let active = null;
    let count = 0;
    let font = clampFont(fontSize);
    try {
        const saved = Number(container.ownerDocument.defaultView.localStorage.getItem(fontKey));
        if (saved >= minFont && saved <= maxFont) font = saved;
    } catch { /* storage may be unavailable */ }

    const doc = container.ownerDocument; // only for building the tree; everything later reads root.ownerDocument
    const make = (tag, props, ...children) => h(doc, tag, props, ...children);
    const button = (props, ...children) => make('button', { type: 'button', ...props }, ...children);

    const tabList = make('div', { class: 'ide-term-tabs', role: 'tablist', 'aria-label': 'Terminal sessions' });
    const newMenu = make('div', { class: 'ide-term-menu', popover: 'auto' });
    const newButton = button({ class: 'ide-term-button', title: 'New terminal', 'aria-label': 'New terminal', 'aria-haspopup': 'true' }, icon(doc, 'plus'));
    newButton.popoverTargetElement = newMenu;
    const tools = toolButtons.map(([name, label, extra]) => button({ class: `ide-term-button${extra ? ` ide-term-${extra}` : ''}`, title: label, 'aria-label': label, 'data-tool': name }, icon(doc, name)));
    const body = make('div', { class: 'ide-term-body' });
    const keyBar = make('div', { class: 'ide-term-keys', role: 'group', 'aria-label': 'Terminal keys' }, ...keys.map(([kind, value, label, glyph]) =>
        button({ [`data-${kind}`]: value, ...(glyph ? { 'aria-label': label } : {}), ...(kind === 'modifier' ? { 'aria-pressed': 'false' } : {}) }, glyph ? icon(doc, glyph) : label)));
    const status = make('div', { class: 'ide-term-status', role: 'status', 'aria-live': 'polite' });
    const fontStatus = make('output', { class: 'ide-term-sr' });
    const root = make('div', { class: 'ide-term', 'data-keys': keyRow },
        make('div', { class: 'ide-term-bar' }, tabList, newButton, newMenu, ...tools, fontStatus), body, keyBar, status);
    container.append(root);

    let statusTimer;
    const say = notify ?? ((message) => {
        status.textContent = message;
        clearTimeout(statusTimer);
        statusTimer = setTimeout(() => { status.textContent = ''; }, 4000);
    });
    const view = () => root.ownerDocument.defaultView;
    const readClipboard = () => clipboard.read ? clipboard.read() : view().navigator.clipboard.readText();
    const writeClipboard = (text) => clipboard.write ? clipboard.write(text) : view().navigator.clipboard.writeText(text);

    const setModifiers = (ctrl = false, alt = false) => {
        Object.assign(modifiers, { ctrl, alt });
        keyBar.querySelectorAll('[data-modifier]').forEach((node) => node.setAttribute('aria-pressed', String(modifiers[node.dataset.modifier])));
    };

    const fit = () => {
        const win = view();
        const viewport = win.visualViewport;
        // Keep the key row above an on-screen keyboard that overlays the page.
        const covered = viewport && viewport.scale < 1.01 ? Math.max(0, root.getBoundingClientRect().bottom - viewport.offsetTop - viewport.height) : 0;
        root.style.paddingBlockEnd = covered > 1 ? `${covered}px` : '';
        const item = active;
        if (!item || !item.surface.clientWidth || !item.surface.clientHeight) return;
        const { terminal, surface } = item;
        if (terminal.options.fontSize !== font) terminal.options.fontSize = font;
        // xterm caches glyph widths when it opens, so open only once the surface is visible.
        if (!terminal.element) {
            terminal.open(surface);
            item.unbindSelection = bindTouchSelection(terminal, surface, () => copy(item));
            clearMobileInput(terminal);
        }
        item.addon.fit();
    };

    let observer;
    let viewport;
    let timer;
    // Deferred so a resize never re-enters the observer; a timer, because a new window may not run animation frames yet.
    const scheduleFit = () => {
        clearTimeout(timer);
        timer = setTimeout(fit);
    };
    const observe = () => {
        observer?.disconnect();
        viewport?.removeEventListener('resize', scheduleFit);
        observer = new (view().ResizeObserver)(scheduleFit);
        observer.observe(body);
        viewport = view().visualViewport;
        viewport?.addEventListener('resize', scheduleFit);
    };

    const render = () => {
        const owner = root.ownerDocument;
        tabList.replaceChildren(...items.map((item) => {
            const tab = h(owner, 'div', { class: 'ide-term-tab', 'data-active': String(item === active) },
                h(owner, 'button', { type: 'button', role: 'tab', 'aria-selected': String(item === active), title: item.title, onclick: () => activate(item) }, item.title));
            if (item.closable) tab.append(h(owner, 'button', { type: 'button', class: 'ide-term-button', 'aria-label': `Close ${item.title}`, title: `Close ${item.title}`, onclick: () => close(item) }, icon(owner, 'x')));
            return tab;
        }));
        tools.forEach((node) => { node.disabled = !active || (node.dataset.tool === 'smaller' && font === minFont) || (node.dataset.tool === 'larger' && font === maxFont); });
    };

    const activate = (item, focus = true) => {
        active = item;
        for (const other of items) other.surface.hidden = other !== item;
        setModifiers();
        render();
        fit();
        tabList.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
        if (focus) item.terminal.focus();
        onActivate?.(item);
    };

    const close = (item) => {
        const index = items.indexOf(item);
        if (index < 0) return;
        items.splice(index, 1);
        item.closed = true;
        item.send(() => item.session.close?.());
        item.unbindInput();
        item.unbindSelection?.();
        item.terminal.dispose();
        item.surface.remove();
        if (active !== item) return render();
        active = null;
        const next = items[Math.min(index, items.length - 1)];
        if (next) activate(next); else { setModifiers(); render(); }
    };

    /**
     * Opens a tab. `session({ terminal, emit })` returns `{ start?(cols, rows), input(text), binary?(bytes), resize?(cols, rows), close?(), ready?() }`;
     * snippets are refused while `ready()` is false.
     * `emit` takes `{ kind: 'output', data }` (string or bytes), `{ kind: 'error', message }` or `{ kind: 'closed' }`.
     */
    const open = ({ title = `Terminal ${count + 1}`, session, closable = true, focus = true }) => {
        const owner = root.ownerDocument;
        const terminal = new Terminal({ cursorBlink: true, cursorStyle: 'bar', scrollback: 10000, fontFamily, ...terminalOptions, fontSize: font, theme: terminalTheme(root) });
        const addon = new FitAddon();
        terminal.loadAddon(addon);
        const surface = h(owner, 'div', { class: 'ide-term-surface' });
        surface.addEventListener('paste', () => setModifiers(), { capture: true });
        body.append(surface);
        count++;
        const item = { title, closable, terminal, addon, surface, closed: false };
        const emit = (event) => {
            if (item.closed) return;
            if (event.kind === 'output') terminal.write(event.data);
            if (event.kind === 'error') terminal.write(`\r\n\x1b[31m${event.message}\x1b[0m\r\n`);
            if (event.kind === 'closed') terminal.write('\r\n\x1b[2m[process ended]\x1b[0m\r\n');
        };
        const fail = (error) => {
            const message = String(error?.message ?? error);
            emit({ kind: 'error', message });
            say(message, 'error');
        };
        item.send = createSender(fail);
        item.session = session({ terminal, emit });
        item.unbindInput = bindTerminalInput(terminal, item.session, {
            // A hidden tab's terminal answers queries on its own; that must not use up the key row's modifiers.
            modifiers: () => item === active ? modifiers : {}, used: () => { if (item === active) setModifiers(); }, send: item.send,
        });
        items.push(item);
        activate(item, focus);
        // Not queued: input typed while connecting must not wait behind a start that lasts as long as the shell.
        (async () => {
            await item.session.start?.(terminal.cols, terminal.rows);
            if (item.closed) await item.session.close?.();
        })().catch(fail);
        return item;
    };

    const setFontSize = (size) => {
        const next = clampFont(size);
        if (next === font) return;
        font = next;
        fontStatus.value = `Terminal font size ${font} pixels`;
        try { view().localStorage.setItem(fontKey, String(font)); } catch { /* applies for this session */ }
        render();
        fit();
    };

    const insert = (item, text) => {
        if (active !== item || !text) return false;
        setModifiers();
        item.terminal.paste(text);
        item.terminal.focus();
        return true;
    };
    const copy = async (item) => {
        const text = item.terminal.getSelection();
        if (!text) return say('Select text in the terminal first.');
        await writeClipboard(text).then(() => say('Copied.'), () => say('Clipboard access was denied.'));
        item.terminal.clearSelection();
    };
    const paste = async (item) => {
        const text = await Promise.resolve().then(readClipboard).catch(() => null);
        if (text != null) return insert(item, text);
        const owner = root.ownerDocument;
        const input = h(owner, 'textarea', { class: 'ide-term-in', rows: 4, autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', autofocus: '' });
        let accepted = false;
        let sheet;
        const form = h(owner, 'form', { class: 'ide-term-form' },
            h(owner, 'label', {}, h(owner, 'span', {}, 'Use your keyboard or touch menu to paste here.'), input),
            h(owner, 'div', { class: 'ide-term-actions' },
                h(owner, 'button', { type: 'button', class: 'ide-term-button', onclick: () => sheet.close() }, 'Cancel'),
                h(owner, 'button', { type: 'submit', class: 'ide-term-button' }, 'Paste')));
        form.addEventListener('submit', (event) => { event.preventDefault(); accepted = true; sheet.close(); });
        sheet = openSheet({ container: root, title: 'Paste into terminal', body: form, onClose: () => { if (accepted) insert(item, input.value); } });
    };
    const tool = (name) => {
        const item = active;
        if (!item) return;
        if (name === 'snippets') {
            const send = (command) => {
                if (item.session.ready?.() === false) { say('Open a shell before inserting a snippet.'); return false; }
                return insert(item, command);
            };
            return openSnippets({ container: root, key: snippetsKey, insert: send, notify: say, openSheet, confirmDelete });
        }
        if (name === 'copy') return copy(item);
        if (name === 'paste') return paste(item);
        if (name === 'smaller' || name === 'larger') setFontSize(font + (name === 'larger' ? 1 : -1));
        if (name === 'clear') item.terminal.clear();
        item.terminal.focus();
    };

    // The key row must not take focus from the terminal, or the on-screen keyboard closes.
    keyBar.addEventListener('pointerdown', (event) => event.preventDefault());
    root.addEventListener('click', (event) => {
        const node = event.target.closest('[data-tool], [data-key], [data-modifier], [data-text], [data-scroll]');
        if (!node || !active) return;
        const { tool: name, key, modifier, text, scroll } = node.dataset;
        const { terminal } = active;
        if (name) return tool(name);
        if (scroll) return terminal.scrollPages(scroll === 'up' ? -1 : 1);
        if (modifier) setModifiers(...['ctrl', 'alt'].map((other) => other === modifier ? !modifiers[other] : modifiers[other]));
        if (text) terminal.input(text, true);
        if (key === 'escape' || key === 'tab') terminal.input(key === 'tab' ? '\t' : '\x1b', true);
        else if (key) {
            const sequence = arrowSequence(key, modifiers, terminal.modes.applicationCursorKeysMode);
            const item = active;
            setModifiers();
            item.send(() => item.session.input(sequence));
        }
        terminal.focus();
    });

    newMenu.addEventListener('beforetoggle', (event) => {
        if (event.newState !== 'open') return;
        const owner = root.ownerDocument;
        newMenu.replaceChildren(...(typeof menu === 'function' ? menu() : menu).map((entry) =>
            h(owner, 'button', { type: 'button', onclick: () => { newMenu.hidePopover(); entry.run(api); } }, entry.label)));
        const rect = newButton.getBoundingClientRect();
        newMenu.style.top = `${rect.bottom}px`;
        newMenu.style.right = `${Math.max(4, owner.documentElement.clientWidth - rect.right)}px`;
    });

    // Two fingers zoom the terminal font.
    let pinch = null;
    const distance = ({ touches: [a, b] }) => Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
    body.addEventListener('touchstart', (event) => {
        pinch = event.touches.length === 2 ? { distance: distance(event) || 1, size: font } : null;
    }, { passive: true });
    body.addEventListener('touchmove', (event) => {
        if (!pinch || event.touches.length !== 2) return;
        event.preventDefault();
        setFontSize(pinch.size * distance(event) / pinch.distance);
    }, { passive: false });

    const api = {
        element: root,
        get tabs() { return [...items]; },
        get active() { return active; },
        get fontSize() { return font; },
        open,
        activate,
        close,
        closeAll: () => [...items].forEach(close),
        fit,
        /** Call after the element was moved into another document. */
        moved: () => {
            observe();
            for (const item of items) if (item.terminal.element) item.terminal.open(item.surface);
            api.refreshTheme();
            scheduleFit();
        },
        refreshTheme: () => {
            const theme = terminalTheme(root);
            items.forEach((item) => { item.terminal.options.theme = theme; });
        },
        setFontSize,
        setFontFamily: (family) => {
            fontFamily = family;
            items.forEach((item) => { item.terminal.options.fontFamily = family; });
            scheduleFit();
        },
        setKeyRow: (mode) => { root.dataset.keys = mode; scheduleFit(); },
        focused: () => Boolean(active && body.contains(root.ownerDocument.activeElement)),
        destroy: () => {
            api.closeAll();
            clearTimeout(timer);
            observer.disconnect();
            viewport?.removeEventListener('resize', scheduleFit);
            root.remove();
        },
    };
    observe();
    render();
    return api;
};
