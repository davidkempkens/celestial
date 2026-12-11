// The Hertzsprung–Russell diagram of the focus card: luminosity against surface temperature (hot on the
// left, as astronomers draw it), with the main sequence, the life of one star and where it is now.
import { colorOf } from '../stellar.js';
import { superscript } from '../format.js';
import { locale } from '../i18n.js';

const T_HOT = Math.log10(60000);
const T_COOL = Math.log10(2200);
const L_LOW = -5;
const L_HIGH = 6.8;
const FONT = '500 10px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
const MS_MASSES = [.1, .15, .2, .3, .45, .6, .8, 1, 1.3, 1.7, 2.2, 3, 4, 6, 9, 13, 20, 30, 50, 100];

/**
 * Draw onto `canvas` (sized here to its CSS box): `model` (for the main sequence), `track` and `age` of
 * the star in focus, and `others`, the states ({ teff, lum }) of the other stars.
 */
export function drawHrd(canvas, { model, track, age, others = [] }) {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (!w || !h) return;
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
    }
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    const left = 32;
    const right = w - 8;
    const top = 8;
    const bottom = h - 18;
    const X = teff => left + (T_HOT - Math.log10(Math.max(teff, 1))) / (T_HOT - T_COOL) * (right - left);
    const Y = lum => bottom - (Math.log10(Math.max(lum, 1e-12)) - L_LOW) / (L_HIGH - L_LOW) * (bottom - top);
    const clampX = x => Math.min(right, Math.max(left, x));
    const clampY = y => Math.min(bottom, Math.max(top, y));

    // Grid and axes
    ctx.font = FONT;
    ctx.lineWidth = 1;
    ctx.strokeStyle = 'rgba(255, 255, 255, .06)';
    ctx.fillStyle = 'rgba(154, 165, 184, .8)';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    for (const e of [-4, -2, 0, 2, 4, 6]) {
        const y = Y(10 ** e);
        ctx.beginPath();
        ctx.moveTo(left, y);
        ctx.lineTo(right, y);
        ctx.stroke();
        ctx.fillText(e === 0 ? '1' : `10${superscript(e)}`, left - 5, y);
    }
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    for (const t of [40000, 10000, 5000, 3000]) {
        const x = X(t);
        ctx.beginPath();
        ctx.moveTo(x, top);
        ctx.lineTo(x, bottom);
        ctx.stroke();
        ctx.fillText(t >= 10000 ? `${t / 1000}k K` : `${t.toLocaleString(locale())} K`, x, bottom + 4);
    }
    ctx.save();
    ctx.translate(9, (top + bottom) / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.textBaseline = 'middle';
    ctx.fillText('L☉', 0, 0);
    ctx.restore();

    // The main sequence: where stars of every mass start
    ctx.strokeStyle = 'rgba(255, 255, 255, .15)';
    ctx.lineWidth = 6;
    ctx.lineCap = 'round';
    ctx.beginPath();
    MS_MASSES.forEach((m, i) => {
        const zams = model.zams(m);
        if (i === 0) ctx.moveTo(X(zams.teff), Y(zams.lum));
        else ctx.lineTo(X(zams.teff), Y(zams.lum));
    });
    ctx.stroke();
    ctx.lineCap = 'butt';

    // The other stars
    for (const s of others) {
        if (!(s.teff > 0)) continue;
        ctx.globalAlpha = .55;
        ctx.fillStyle = colorOf(s.teff);
        ctx.beginPath();
        ctx.arc(clampX(X(s.teff)), clampY(Y(s.lum)), 2, 0, Math.PI * 2);
        ctx.fill();
    }
    ctx.globalAlpha = 1;

    // The life of this star: where it has been in color, what is to come faint
    const points = lifePoints(track, age);
    ctx.lineWidth = 1.6;
    for (let i = 1; i < points.length; i++) {
        const a = points[i - 1];
        const b = points[i];
        if (b.jump) continue;
        ctx.strokeStyle = b.past ? colorOf(b.teff) : 'rgba(255, 255, 255, .22)';
        ctx.beginPath();
        ctx.moveTo(clampX(X(a.teff)), clampY(Y(a.lum)));
        ctx.lineTo(clampX(X(b.teff)), clampY(Y(b.lum)));
        ctx.stroke();
    }
    const now = age >= 0 ? track.at(age, {}) : null;
    if (now && now.teff > 0) {
        const x = clampX(X(now.teff));
        const y = clampY(Y(now.lum));
        const glow = ctx.createRadialGradient(x, y, 0, x, y, 12);
        glow.addColorStop(0, 'rgba(255, 255, 255, .55)');
        glow.addColorStop(1, 'rgba(255, 255, 255, 0)');
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(x, y, 12, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = colorOf(now.teff);
        ctx.strokeStyle = '#fff';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(x, y, 4.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
    }
}

// The track as points { teff, lum, past, jump }, with the remnant cooling for a while after its death
function lifePoints(track, age) {
    const points = [];
    const s = {};
    let lastKw = null;
    for (let i = 0; i < track.t.length; i++) {
        track.at(track.t[i], s);
        if (!(s.teff > 0)) break;
        // A collapse jumps across the diagram: no line for it
        const jump = lastKw !== null && s.kw >= 13 && lastKw < 13;
        points.push({ teff: s.teff, lum: s.lum, past: track.t[i] <= age, jump });
        lastKw = s.kw;
    }
    if (Number.isFinite(track.lifetime) && track.remnant !== 14 && track.remnant !== 15) {
        // The remnant fades for billions of years
        for (let k = 0; k <= 24; k++) {
            const t = track.lifetime + .01 * 10 ** (k / 4);
            track.at(t, s);
            if (!(s.teff > 0)) break;
            points.push({ teff: s.teff, lum: s.lum, past: t <= age, jump: k === 0 && track.remnant >= 13 });
        }
    }
    return points;
}
