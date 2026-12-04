// Simulated time: how fast it runs, whether it is paused, and which date it is.
// It starts at the current date and follows the real time until it is paused or sped up.
const MINUTE = 60;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const YEAR = 365.25 * DAY;

export const TIME_SPEEDS = [
    { label: 'Real time', seconds: 1 },
    { label: '1 minute / s', seconds: MINUTE },
    { label: '1 hour / s', seconds: HOUR },
    { label: '1 day / s', seconds: DAY },
    { label: '1 week / s', seconds: 7 * DAY },
    { label: '1 month / s', seconds: 30 * DAY },
    { label: '1 year / s', seconds: YEAR },
    { label: '1 thousand years / s', seconds: 1e3 * YEAR },
    { label: '1 million years / s', seconds: 1e6 * YEAR },
    { label: '1 billion years / s', seconds: 1e9 * YEAR },
    { label: '1 trillion years / s', seconds: 1e12 * YEAR }
];

export class SimulationClock {
    elapsed = 0;     // simulated seconds since the start
    speedIndex = 0;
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

    get speed() {
        return TIME_SPEEDS[this.speedIndex];
    }

    get isSlowest() {
        return this.speedIndex === 0;
    }

    get isFastest() {
        return this.speedIndex === TIME_SPEEDS.length - 1;
    }

    setSpeed(index) {
        this.speedIndex = Math.max(0, Math.min(TIME_SPEEDS.length - 1, index));
        if (this.speedIndex > 0) this.live = false;
    }

    faster() {
        this.setSpeed(this.speedIndex + 1);
    }

    slower() {
        this.setSpeed(this.speedIndex - 1);
    }

    // Simulated seconds per real second right now
    get rate() {
        return this.paused ? 0 : this.speed.seconds;
    }

    togglePause() {
        this.paused = !this.paused;
        this.live = false;
    }

    // Back to the current date, in real time
    goLive() {
        this.elapsed = (this.now() - this.start) / 1000;
        this.speedIndex = 0;
        this.paused = false;
        this.live = true;
    }

    // Advance by `realSeconds` of wall-clock time; returns the simulated seconds that passed.
    // While live it catches up with the real time, also after the tab was in the background.
    tick(realSeconds) {
        const dt = this.live ? Math.max(0, (this.now() - this.start) / 1000 - this.elapsed) : realSeconds * this.rate;
        this.elapsed += dt;
        return dt;
    }
}
