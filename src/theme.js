/* Contract: xterm palette from the CSS custom properties (`--term`, `--term-ink`, `--term-red`, …) that apply to an element. */
const palette = {
    background: ['', '#1a1e26'], foreground: ['-ink', '#c9d1dd'], cursor: ['-cursor', '#8fb3e6'], cursorAccent: ['', '#1a1e26'], selectionBackground: ['-selection', '#34405a'],
    black: ['-black', '#2b313c'], red: ['-red', '#df8e93'], green: ['-green', '#9ecb92'], yellow: ['-yellow', '#e2c58f'],
    blue: ['-blue', '#88a9df'], magenta: ['-magenta', '#bf9ed6'], cyan: ['-cyan', '#82c0c8'], white: ['-white', '#c2c9d4'],
    brightBlack: ['-bright-black', '#6c7689'], brightRed: ['-bright-red', '#e9a3a7'], brightGreen: ['-bright-green', '#b3d8a6'], brightYellow: ['-bright-yellow', '#ebd3a5'],
    brightBlue: ['-bright-blue', '#a1bde9'], brightMagenta: ['-bright-magenta', '#cfb3e2'], brightCyan: ['-bright-cyan', '#9dd0d6'], brightWhite: ['-bright-white', '#e3e7ee'],
    // xterm 6 draws its own scrollbar from these; xterm 5 ignores them.
    scrollbarSliderBackground: ['-scroll-thumb', '#3a4252'], scrollbarSliderHoverBackground: ['-scroll-hover', '#4e5869'], scrollbarSliderActiveBackground: ['-scroll-hover', '#4e5869'],
};

export const terminalTheme = (element) => {
    const doc = element?.ownerDocument ?? document;
    const css = doc.defaultView.getComputedStyle(element ?? doc.documentElement);
    return Object.fromEntries(Object.entries(palette).map(([name, [suffix, fallback]]) =>
        [name, css.getPropertyValue(`--term${suffix}`).trim() || fallback]));
};
