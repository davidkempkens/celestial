// Graphics quality. On 'auto' the app starts at full detail and, if frames keep coming too slowly,
// switches to low detail for the rest of the visit. Low detail draws the canvas at one device pixel
// per CSS pixel, with fewer background stars and without the blur behind the HUD: on an older phone
// that is most of the work of a frame.

export const QUALITIES = ['auto', 'high', 'low'];
export const DEFAULT_QUALITY = 'auto';

const WARMUP_FRAMES = 60;   // frames not measured at first, while the page loads and warms up
const WINDOW = 90;          // frames per measurement
const SLOW_FRAME_MS = 26;   // a median frame slower than this (under about 38 per second) is slow
const MAX_GAP_MS = 250;     // a longer gap is a pause, such as a tab in the background, not a slow frame

export class FrameMeter {
    slow = false;
    #skip = WARMUP_FRAMES;
    #times = [];

    // Record the milliseconds between two frames
    add(ms) {
        if (this.slow || !(ms > 0) || ms > MAX_GAP_MS) return;
        if (this.#skip > 0) {
            this.#skip--;
            return;
        }
        this.#times.push(ms);
        if (this.#times.length < WINDOW) return;
        const sorted = this.#times.sort((a, b) => a - b);
        this.slow = sorted[sorted.length >> 1] > SLOW_FRAME_MS;
        this.#times = [];
    }
}
