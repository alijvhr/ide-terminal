/* Contract: manage saved single-line commands (stored on this device) and insert them into the current terminal. */
import { h } from './dom.js';

export const validCommand = (value) => typeof value === 'string' && Boolean(value.trim()) && !/[\p{Cc}\p{Zl}\p{Zp}]/u.test(value);

export const readSnippets = (storage, key) => {
    try {
        const saved = JSON.parse(storage.getItem(key) ?? '[]');
        return Array.isArray(saved) ? saved.filter((item) =>
            typeof item?.id === 'string' && typeof item.name === 'string' && validCommand(item.command)) : [];
    } catch {
        return [];
    }
};

/** `insert(command)` returns true when the command reached a terminal. */
export const openSnippets = ({ container, key, insert, notify, openSheet, confirmDelete }) => {
    const doc = container.ownerDocument;
    const view = doc.defaultView;
    let snippets = readSnippets(view.localStorage, key);
    let editing = null;
    let sheet;
    const list = h(doc, 'div', { class: 'ide-term-snippet-list' });
    const name = h(doc, 'input', { class: 'ide-term-in', required: '', maxlength: 80, autocomplete: 'off' });
    const command = h(doc, 'input', { class: 'ide-term-in', required: '', maxlength: 4096, spellcheck: 'false', autocomplete: 'off' });
    const save = h(doc, 'button', { class: 'ide-term-button', type: 'submit' });
    const cancel = h(doc, 'button', { class: 'ide-term-button', type: 'button', onclick: () => reset() }, 'Cancel edit');
    const form = h(doc, 'form', { class: 'ide-term-form' },
        h(doc, 'label', {}, h(doc, 'span', {}, 'Name'), name),
        h(doc, 'label', {}, h(doc, 'span', {}, 'Single-line command'), command),
        h(doc, 'div', { class: 'ide-term-actions' }, save, cancel));
    const reset = () => {
        editing = null;
        form.reset();
        save.textContent = 'Add snippet';
        cancel.hidden = true;
    };
    const commit = (next) => {
        try {
            view.localStorage.setItem(key, JSON.stringify(next));
        } catch {
            notify('Could not save snippets on this device.');
            return false;
        }
        snippets = next;
        render();
        return true;
    };
    const button = (label, action) => h(doc, 'button', { class: 'ide-term-button', type: 'button', onclick: action }, label);
    const render = () => list.replaceChildren(...(snippets.length ? snippets.map((snippet) => {
        const remove = button('Delete', async () => {
            if (confirmDelete) {
                if (!await confirmDelete(snippet.name)) return;
            } else if (remove.textContent === 'Delete') {
                // A second press confirms.
                remove.textContent = 'Confirm delete';
                return;
            }
            if (commit(snippets.filter(({ id }) => id !== snippet.id)) && editing === snippet.id) reset();
        });
        return h(doc, 'div', { class: 'ide-term-snippet' },
            h(doc, 'b', {}, snippet.name), h(doc, 'code', {}, snippet.command),
            h(doc, 'div', { class: 'ide-term-actions' },
                button('Insert', () => { if (insert(snippet.command)) sheet.close(); }),
                button('Edit', () => {
                    editing = snippet.id;
                    name.value = snippet.name;
                    command.value = snippet.command;
                    save.textContent = 'Save changes';
                    cancel.hidden = false;
                    name.focus();
                }),
                remove));
    }) : [h(doc, 'p', {}, 'No snippets saved.')]));
    form.addEventListener('submit', (event) => {
        event.preventDefault();
        if (!name.value.trim() || !validCommand(command.value)) return notify('Enter a name and a single-line command.');
        const snippet = { id: editing ?? view.crypto.randomUUID?.() ?? `${Date.now()}-${Math.random()}`, name: name.value.trim(), command: command.value };
        if (commit(editing ? snippets.map((item) => item.id === editing ? snippet : item) : [...snippets, snippet])) reset();
    });
    render();
    reset();
    sheet = openSheet({ container, title: 'Terminal snippets', body: h(doc, 'div', { class: 'ide-term-snippets' }, list, form) });
};
