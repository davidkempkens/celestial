// Simulated time: how fast it runs, whether it is paused, and how much has passed
const MINUTE = 60;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const YEAR = 365 * DAY;

export const TIME_SPEEDS = [
    { label: '1 sec / s', seconds: 1 },
    { label: '1 min / s', seconds: MINUTE },
    { label: '1 hour / s', seconds: HOUR },
    { label: '1 day / s', seconds: DAY },
    { label: '1 week / s', seconds: 7 * DAY },
    { label: '1 month / s', seconds: 30 * DAY },
    { label: '1 year / s', seconds: YEAR },
    { label: '1k years / s', seconds: 1e3 * YEAR },
    { label: '1M years / s', seconds: 1e6 * YEAR },
    { label: '1B years / s', seconds: 1e9 * YEAR },
    { label: '1T years / s', seconds: 1e12 * YEAR }
];

export class SimulationClock {
    elapsed = 0;     // simulated seconds since the start
    speedIndex = 0;
    paused = false;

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

    // Next speed, wrapping around to the slowest
    cycle() {
        this.speedIndex = (this.speedIndex + 1) % TIME_SPEEDS.length;
    }

    togglePause() {
        this.paused = !this.paused;
    }

    // Advance by `realSeconds` of wall-clock time; returns the simulated seconds that passed
    tick(realSeconds) {
        const dt = realSeconds * this.rate;
        this.elapsed += dt;
        return dt;
    }
}
