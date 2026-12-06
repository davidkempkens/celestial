// Simulated time: how fast it runs, whether it is paused, and which date it is.
// It starts at the current date and follows the real time until it is paused or sped up.
import { formatRate } from './format.js';

const MINUTE = 60;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const YEAR = 365.25 * DAY;

export const TIME_SPEEDS = [
    { label: 'Real time', short: 'Real', seconds: 1 },
    { label: '1 minute / s', short: '1 min', seconds: MINUTE },
    { label: '1 hour / s', short: '1 h', seconds: HOUR },
    { label: '1 day / s', short: '1 d', seconds: DAY },
    { label: '1 week / s', short: '1 wk', seconds: 7 * DAY },
    { label: '1 month / s', short: '1 mo', seconds: 30 * DAY },
    { label: '1 year / s', short: '1 yr', seconds: YEAR },
    { label: '1 thousand years / s', short: '1 kyr', seconds: 1e3 * YEAR },
    { label: '1 million years / s', short: '1 Myr', seconds: 1e6 * YEAR },
    { label: '10 million years / s', short: '10 Myr', seconds: 1e7 * YEAR },
    { label: '100 million years / s', short: '100 Myr', seconds: 1e8 * YEAR },
    { label: '1 billion years / s', short: '1 Gyr', seconds: 1e9 * YEAR },
    { label: '1 trillion years / s', short: '1 Tyr', seconds: 1e12 * YEAR }
];

export const MIN_RATE = TIME_SPEEDS[0].seconds;
export const MAX_RATE = TIME_SPEEDS.at(-1).seconds;

// The same speed, give or take rounding
const same = (a, b) => Math.abs(a / b - 1) < 1e-9;

export class SimulationClock {
    elapsed = 0;     // simulated seconds since the start
    seconds = 1;     // simulated seconds per real second while time runs: any speed, not only TIME_SPEEDS
    paused = false;
    live = true;     // showing the current date and time

    // `now` tells the real time in ms, like Date.now
    constructor(now = Date.now) {
        this.now = now;
        this.start = now();
    }

    // The simulated date in ms, far beyond what a Date can hold at high speeds
    get date() {
        return this.start + this.elapsed * 1000;
    }

    // The fastest of TIME_SPEEDS that is no faster than the speed
    get speedIndex() {
        let index = 0;
        TIME_SPEEDS.forEach((speed, i) => {
            if (speed.seconds <= this.seconds || same(speed.seconds, this.seconds)) index = i;
        });
        return index;
    }

    // The speed as { label, seconds }: one of TIME_SPEEDS, or one in between
    get speed() {
        return TIME_SPEEDS.find(speed => same(speed.seconds, this.seconds)) ?? { label: formatRate(this.seconds), seconds: this.seconds };
    }

    get isSlowest() {
        return this.seconds <= MIN_RATE;
    }

    get isFastest() {
        return this.seconds >= MAX_RATE;
    }

    // One of TIME_SPEEDS, by index
    setSpeed(index) {
        this.setRate(TIME_SPEEDS[Math.max(0, Math.min(TIME_SPEEDS.length - 1, index))].seconds);
    }

    // Any speed from real time up, in simulated seconds per real second
    setRate(seconds) {
        this.seconds = Math.max(MIN_RATE, Math.min(MAX_RATE, seconds));
        if (this.seconds > MIN_RATE) this.live = false;
    }

    // The next of TIME_SPEEDS up, also from a speed in between
    faster() {
        const next = TIME_SPEEDS.find(speed => speed.seconds > this.seconds && !same(speed.seconds, this.seconds));
        if (next) this.setRate(next.seconds);
    }

    slower() {
        const next = TIME_SPEEDS.findLast(speed => speed.seconds < this.seconds && !same(speed.seconds, this.seconds));
        if (next) this.setRate(next.seconds);
    }

    // Simulated seconds per real second right now
    get rate() {
        return this.paused ? 0 : this.seconds;
    }

    togglePause() {
        this.paused = !this.paused;
        this.live = false;
    }

    // Jump to `elapsed` simulated seconds after the start, keeping the speed
    seek(elapsed) {
        this.elapsed = elapsed;
        this.live = false;
    }

    // Back to the current date, in real time
    goLive() {
        this.elapsed = (this.now() - this.start) / 1000;
        this.seconds = MIN_RATE;
        this.paused = false;
        this.live = true;
    }

    // Advance by `realSeconds` of wall-clock time, but by at most `cap` simulated seconds (slow motion);
    // returns the simulated seconds that passed. While live it catches up with the real time, also after
    // the tab was in the background.
    tick(realSeconds, cap = Infinity) {
        const dt = this.live ? Math.max(0, (this.now() - this.start) / 1000 - this.elapsed) : Math.min(realSeconds * this.rate, cap);
        this.elapsed += dt;
        return dt;
    }
}
