import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readSnippets, validCommand } from './snippets.js';

test('commands must be one non-empty line without control characters', () => {
    assert.equal(validCommand('ls -la | grep x'), true);
    for (const bad of ['', '   ', 'a\nb', 'a\rb', 'a\x1bb', 'a\u2028b', null, 3]) assert.equal(validCommand(bad), false, JSON.stringify(bad));
});

test('stored snippets are filtered, broken storage gives none', () => {
    const storage = (value) => ({ getItem: () => value });
    const good = { id: '1', name: 'n', command: 'ls' };
    assert.deepEqual(readSnippets(storage(JSON.stringify([good, { id: '2', name: 'x', command: 'a\nb' }, null])), 'k'), [good]);
    assert.deepEqual(readSnippets(storage('{'), 'k'), []);
    assert.deepEqual(readSnippets(storage(null), 'k'), []);
});
