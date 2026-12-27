import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyModifiers, arrowSequence, bindTerminalInput, chunkInput, createSender } from './input.js';

test('ctrl maps one character to its control code, alt prefixes escape', () => {
    assert.equal(applyModifiers('c', { ctrl: true }), '\x03');
    assert.equal(applyModifiers('[', { ctrl: true }), '\x1b');
    assert.equal(applyModifiers('1', { ctrl: true }), '1');
    assert.equal(applyModifiers('cd', { ctrl: true }), 'cd');
    assert.equal(applyModifiers('c', { ctrl: true, alt: true }), '\x1b\x03');
    assert.equal(applyModifiers('x', {}), 'x');
});

test('arrows follow the cursor mode and modifiers', () => {
    assert.equal(arrowSequence('up', {}, false), '\x1b[A');
    assert.equal(arrowSequence('left', {}, true), '\x1bOD');
    assert.equal(arrowSequence('right', { ctrl: true }, true), '\x1b[1;5C');
});

test('chunks never split a surrogate pair', () => {
    assert.deepEqual(chunkInput('ab😀c', 3), ['ab', '😀c']);
    assert.deepEqual(chunkInput('abcd', 2), ['ab', 'cd']);
    assert.deepEqual(chunkInput(''), []);
});

test('a binding sends in order and applies the modifiers once', async () => {
    const sent = [];
    let data;
    let mods = { ctrl: true };
    const terminal = { attachCustomKeyEventHandler() {}, onData: (handler) => { data = handler; return { dispose() {} }; }, onBinary: () => ({}), onResize: () => ({}) };
    const send = createSender();
    bindTerminalInput(terminal, { input: async (text) => { await null; sent.push(text); } }, { modifiers: () => mods, used: () => { mods = {}; }, send });
    data('d');
    data('d');
    await send(() => {});
    assert.deepEqual(sent, ['\x04', 'd']);
});
