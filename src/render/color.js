// Colors for text on the dark sky: a body's color, lightened until it is easy to read.

const NAMED = {
    black: '#000000', white: '#ffffff', grey: '#808080', gray: '#808080', silver: '#c0c0c0',
    red: '#ff0000', green: '#008000', blue: '#0000ff', yellow: '#ffff00', orange: '#ffa500'
};

// Relative luminance text needs for a contrast of about 4.5 : 1 on the near-black background
const MIN_LUMINANCE = .2;

// [r, g, b] from 0 to 255, or null for a color it doesn't know
export function parseColor(color) {
    const value = NAMED[color.trim().toLowerCase()] ?? color.trim();
    let hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(value)?.[1];
    if (hex) {
        if (hex.length === 3) hex = [...hex].map(digit => digit + digit).join('');
        return [0, 2, 4].map(i => parseInt(hex.slice(i, i + 2), 16));
    }
    const rgb = /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i.exec(value);
    return rgb ? rgb.slice(1, 4).map(Number) : null;
}

// WCAG relative luminance, from 0 (black) to 1 (white)
export function luminance([r, g, b]) {
    const linear = channel => {
        const c = channel / 255;
        return c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4;
    };
    return .2126 * linear(r) + .7152 * linear(g) + .0722 * linear(b);
}

// The color mixed with white by `amount` (0 to 1)
export function lighten(rgb, amount) {
    return rgb.map(channel => Math.round(channel + (255 - channel) * amount));
}

const cache = new Map();

// The color itself if it is light enough to read, otherwise the least lightened version that is
export function labelColor(color) {
    let readable = cache.get(color);
    if (readable) return readable;
    const rgb = parseColor(color);
    readable = color;
    if (rgb && luminance(rgb) < MIN_LUMINANCE) {
        let amount = 0;
        while (luminance(lighten(rgb, amount)) < MIN_LUMINANCE) amount += .05;
        readable = `rgb(${lighten(rgb, amount).join(', ')})`;
    }
    cache.set(color, readable);
    return readable;
}
