/* Contract: element builder, icons and the default <dialog> sheet, always in the given element's current document. */
export const h = (doc, tag, props = {}, ...children) => {
    const node = doc.createElement(tag);
    for (const [name, value] of Object.entries(props)) {
        if (name.startsWith('on')) node.addEventListener(name.slice(2), value);
        else node.setAttribute(name, value);
    }
    node.append(...children);
    return node;
};

// Lucide outlines.
const paths = {
    plus: 'M5 12h14M12 5v14',
    x: 'M18 6 6 18M6 6l12 12',
    snippets: 'm19 21-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z',
    copy: 'M10 8h10a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H10a2 2 0 0 1-2-2V10a2 2 0 0 1 2-2M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2',
    paste: 'M11 14h10M16 4h2a2 2 0 0 1 2 2v1.3M9 2h6a1 1 0 0 1 1 1v2a1 1 0 0 1-1 1H9a1 1 0 0 1-1-1V3a1 1 0 0 1 1-1M8 4H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 1.8-1.1M17 10l4 4-4 4',
    smaller: 'm14 12 4 4 4-4M18 16V7M2 16l4.04-9.69a.5.5 0 0 1 .92 0L11 16M3.3 13h6.4',
    larger: 'm14 11 4-4 4 4M18 16V7M2 16l4.04-9.69a.5.5 0 0 1 .92 0L11 16M3.3 13h6.4',
    clear: 'M21 21H8a2 2 0 0 1-1.4-.6l-3-3a2 2 0 0 1 0-2.8l10-10a2 2 0 0 1 2.8 0l4 4a2 2 0 0 1 0 2.8L12.8 19M5.1 11 14 20',
    up: 'm5 12 7-7 7 7M12 19V5',
    down: 'M12 5v14M19 12l-7 7-7-7',
    left: 'm12 19-7-7 7-7M19 12H5',
    right: 'M5 12h14M12 5l7 7-7 7',
    pageUp: 'm18 9-6-6-6 6M12 3v14M5 21h14',
    pageDown: 'M12 17V3M6 11l6 6 6-6M19 21H5',
};

export const icon = (doc, name) => {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = doc.createElementNS(ns, 'svg');
    for (const [key, value] of Object.entries({ class: 'ide-term-icon', viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': '2', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' })) svg.setAttribute(key, value);
    const path = doc.createElementNS(ns, 'path');
    path.setAttribute('d', paths[name]);
    svg.append(path);
    return svg;
};

/** Default sheet: a modal <dialog> inside `container`. `onClose` runs once, however it closes. */
export const openDialog = ({ container, title, body, onClose }) => {
    const doc = container.ownerDocument;
    const dialog = h(doc, 'dialog', { class: 'ide-term-dialog', 'aria-label': title });
    const close = () => dialog.close();
    dialog.append(h(doc, 'header', {}, h(doc, 'strong', {}, title),
        h(doc, 'button', { type: 'button', class: 'ide-term-button', 'aria-label': 'Close', onclick: close }, icon(doc, 'x'))), body);
    dialog.addEventListener('close', () => { dialog.remove(); onClose?.(); }, { once: true });
    container.append(dialog);
    dialog.showModal();
    return { close };
};
