/* Contract: terminal input: Ctrl/Alt modifiers from the key row, arrow sequences, ordered sending, chunking of large pastes and browser clipboard shortcuts. */
export const applyModifiers = (input, { ctrl, alt }) => {
    if (ctrl && input.length === 1) {
        const code = input.toUpperCase().charCodeAt(0);
        if (code >= 64 && code <= 95) input = String.fromCharCode(code - 64);
    }
    return alt ? `\x1b${input}` : input;
};

export const chunkInput = (input, size = 65536) => {
    const chunks = [];
    let offset = 0;
    while (offset < input.length) {
        let end = Math.min(input.length, offset + size);
        // A JavaScript chunk can end between the code units of a supplementary character.
        const next = input.charCodeAt(end);
        if (next >= 0xdc00 && next <= 0xdfff) end--;
        chunks.push(input.slice(offset, end));
        offset = end;
    }
    return chunks;
};

export const arrowSequence = (key, { ctrl, alt }, applicationCursor) => {
    const modifier = 1 + (alt ? 2 : 0) + (ctrl ? 4 : 0);
    const prefix = modifier > 1 ? `\x1b[1;${modifier}` : applicationCursor ? '\x1bO' : '\x1b[';
    return prefix + { up: 'A', down: 'B', right: 'C', left: 'D' }[key];
};

/** Runs sends one after another so chunks and resizes reach the transport in order. */
export const createSender = (onError = () => {}) => {
    let pending = Promise.resolve();
    return (send) => (pending = pending.then(send).catch(onError));
};

/**
 * Connects an xterm instance to a transport `{ input(text), binary?(bytes), resize?(cols, rows) }`.
 * `modifiers()` returns `{ ctrl, alt }`; `used()` is called after they were applied to one input.
 */
export const bindTerminalInput = (terminal, transport, { modifiers = () => ({}), used = () => {}, send = createSender() } = {}) => {
    terminal.attachCustomKeyEventHandler((event) => {
        const key = event.key.toLowerCase();
        // Leave clipboard shortcuts to the browser so xterm receives native copy and paste events.
        // Ctrl+C copies only a selection; otherwise it must reach the shell as an interrupt.
        if (!event.ctrlKey || event.altKey || event.metaKey) return true;
        return !(key === 'v' || (key === 'c' && terminal.hasSelection()));
    });
    const subscriptions = [
        terminal.onData((input) => {
            const value = applyModifiers(input, modifiers());
            used();
            for (const chunk of chunkInput(value)) send(() => transport.input(chunk));
        }),
        terminal.onBinary((input) => send(() => transport.binary?.(Array.from(input, (byte) => byte.charCodeAt(0))))),
        terminal.onResize(({ cols, rows }) => send(() => transport.resize?.(cols, rows))),
    ];
    return () => subscriptions.forEach((subscription) => subscription.dispose());
};

/** Mobile IMEs replay text left in xterm's textarea; clear it after xterm has read it. */
export const clearMobileInput = (terminal) => {
    const textarea = terminal.textarea;
    const view = textarea.ownerDocument.defaultView;
    const { userAgent, platform, maxTouchPoints } = view.navigator;
    if (!/Android|iPhone|iPad|iPod/.test(userAgent) && !(platform === 'MacIntel' && maxTouchPoints > 1)) return;
    let composing = false;
    let cleanupTimer;
    const clearAfterInput = () => {
        clearTimeout(cleanupTimer);
        if (composing) return;
        // xterm reads the textarea in a timer when the IME commits or sends key code 229.
        cleanupTimer = setTimeout(() => {
            if (!terminal.options.screenReaderMode) textarea.value = '';
        }, 0);
    };
    textarea.addEventListener('compositionstart', () => {
        composing = true;
        clearTimeout(cleanupTimer);
    });
    textarea.addEventListener('compositionend', () => {
        composing = false;
        clearAfterInput();
    });
    for (const name of ['keydown', 'keyup', 'input']) textarea.addEventListener(name, clearAfterInput, { capture: true });
};
