'use strict';

// Nook's timing and pose math: easing, tracks (eased and spline), loop phases and time warps, the
// pose channels and their normalising, and the number formatting every SVG attribute goes through.
// rig.js gathers this with icons.js and eyes.js into NookRig.
(function (root, factory) {
    if (typeof module !== 'undefined' && module.exports) module.exports = factory();
    else root.NookTracks = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
    // --- Math, easing and SVG formatting ---

    const EASING = {
        linear: t => t,
        in: t => t * t * (.35 + .65 * t),
        heavyIn: t => t * t * t,
        out: t => 1 - (1 - t) ** 3,
        snap: t => 1 - (1 - t) ** 4,
        smooth: t => t < .5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2,
        quint: t => t < .5 ? 16 * t ** 5 : 1 - (-2 * t + 2) ** 5 / 2,
        backOut: t => 1 + 2.2 * (t - 1) ** 3 + 1.2 * (t - 1) ** 2,
        elasticOut: t => t === 0 || t === 1 ? t : 2 ** (-9 * t) * Math.sin((t * 9 - .75) * (2 * Math.PI / 3)) + 1,
    };

    // Bezier handle length for a quarter circle.
    const KAPPA = .55228475;

    const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
    const lerp = (a, b, t) => a + (b - a) * t;
    const lerpPt = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t)];

    // 0 at or below e0, 1 at or above e1, eased in between.
    function smoothstep(e0, e1, x) {
        if (x <= e0) return 0;
        if (x >= e1) return 1;
        const u = (x - e0) / (e1 - e0);
        return u * u * (3 - 2 * u);
    }

    // Fades in across s0..s1 and out across e0..e1.
    const windowEnv = (t, s0, s1, e0, e1) => smoothstep(s0, s1, t) * (1 - smoothstep(e0, e1, t));

    const pt = (x, y) => `${x.toFixed(2)} ${y.toFixed(2)}`;
    const fmtPt = p => pt(p[0], p[1]);
    const opacityAttr = opacity => (opacity < 1 ? ` opacity="${clamp(opacity, 0, 1).toFixed(3)}"` : '');
    // The start of a transform that places a prop: move to (cx, cy), then turn it.
    const placeAt = (cx, cy, angle = 0) => `translate(${cx.toFixed(2)} ${cy.toFixed(2)})` + (angle ? ` rotate(${angle.toFixed(2)})` : '');
    const rotateAttr = (angle, cx, cy) => (angle ? ` transform="rotate(${angle.toFixed(2)} ${cx.toFixed(2)} ${cy.toFixed(2)})"` : '');

    // --- Tracks ---

    // A track is rows of [timeMs, easing into this row, ...values]. Returns the values at
    // `elapsed`, or null once the track has ended.
    function trackAt(track, elapsed) {
        if (!track) return null;
        for (let i = 1; i < track.length; i++) {
            const [end, easing, ...next] = track[i];
            if (elapsed >= end) continue;
            const [start, , ...previous] = track[i - 1];
            const span = end - start;
            const raw = span > 0 ? clamp((elapsed - start) / span, 0, 1) : 1;
            const fn = typeof easing === 'function' ? easing : (EASING[easing ?? 'smooth'] || EASING.smooth);
            const progress = fn(raw);
            return next.map((value, part) => previous[part] + (value - previous[part]) * progress);
        }
        return null;
    }

    // A track whose rows are passed through with continuous velocity, where trackAt's per-segment
    // easings would stop the motion dead at every key. Returns at(t), which holds the first and
    // last rows outside their times.
    // Rows are [t, mode, ...values]. With a null mode a key's slope comes from its neighbours
    // (Fritsch-Butland, so a key that is a peak or a dip comes to rest there and nothing
    // overshoots). The other modes set how fast the motion arrives and leaves, as multiples of
    // the neighbouring segment's average slope:
    //   'hold'   arrives and leaves at rest (a readable pose, a cushioned turn)
    //   'hit'    arrives and leaves at speed (an impact: a catch, a landing)
    //   'launch' arrives at rest and leaves at speed (a spring out of a squat)
    //   'land'   arrives at speed and leaves at rest (a squash that gives under a load)
    // or { vel: [...] }, explicit slopes per channel in units per ms (a hand-off to a loop).
    // An easing name ('snap', 'out', 'smooth', 'in') shapes the segment arriving at that row like
    // trackAt's easing of that name. A plain spline from rest peaks at 1.5x its average speed, a
    // snap at 4x, so a beat ported from trackAt as a spline goes soft. Two keys inside the segment
    // are sampled from the easing, with its slope there, so the motion keeps the easing's timing,
    // while the segment's ends keep the spline's slopes: a snap leaving rest ramps up over a few
    // ms instead of jumping to full speed, and an 'in' cushions into a dip.
    const SPEED = 1.6;
    const MODES = { hold: [0, 0], hit: [SPEED, SPEED], launch: [0, SPEED], land: [SPEED, 0] };
    const SHAPED_AT = { snap: [.15, .4], out: [.2, .5], smooth: [.25, .75], in: [.55, .85] };
    function shapeRows(rows) {
        const keys = [];
        rows.forEach((row, i) => {
            const at = SHAPED_AT[row[1]];
            if (!at || !i) { keys.push(row); return; }
            const prev = rows[i - 1], ease = EASING[row[1]], h = row[0] - prev[0];
            for (const f of at) {
                const p = ease(f), slope = (ease(f + 1e-4) - ease(f - 1e-4)) / 2e-4 / h;
                keys.push([lerp(prev[0], row[0], f), { vel: row.slice(2).map((v, c) => (v - prev[c + 2]) * slope) },
                    ...row.slice(2).map((v, c) => lerp(prev[c + 2], v, p))]);
            }
            keys.push([row[0], null, ...row.slice(2)]);
        });
        return keys;
    }
    function splineTrack(track) {
        const rows = shapeRows(track);
        const n = rows.length;
        const ch = rows[0].length - 2;
        // Per row, per channel: the slope arriving and the slope leaving.
        const tin = [], tout = [];
        for (let i = 0; i < n; i++) {
            tin.push([]); tout.push([]);
            const mode = rows[i][1];
            for (let c = 0; c < ch; c++) {
                const v = rows[i][c + 2];
                const dPrev = i > 0 ? (v - rows[i - 1][c + 2]) / (rows[i][0] - rows[i - 1][0]) : 0;
                const dNext = i < n - 1 ? (rows[i + 1][c + 2] - v) / (rows[i + 1][0] - rows[i][0]) : 0;
                let a, b;
                if (mode && typeof mode === 'object') {
                    a = b = mode.vel[c];
                } else if (MODES[mode]) {
                    a = MODES[mode][0] * dPrev;
                    b = MODES[mode][1] * dNext;
                } else if (i === 0 || i === n - 1 || dPrev * dNext <= 0) {
                    a = b = 0;
                } else {
                    const h0 = rows[i][0] - rows[i - 1][0], h1 = rows[i + 1][0] - rows[i][0];
                    const w1 = 2 * h1 + h0, w2 = h1 + 2 * h0;
                    a = b = (w1 + w2) / (w1 / dPrev + w2 / dNext);
                }
                tin[i].push(a); tout[i].push(b);
            }
        }
        return function at(t) {
            if (t <= rows[0][0]) return rows[0].slice(2);
            for (let i = 1; i < n; i++) {
                const t1 = rows[i][0];
                if (t > t1) continue;
                const t0 = rows[i - 1][0], h = t1 - t0, u = (t - t0) / h;
                const u2 = u * u, u3 = u2 * u;
                const h00 = 2 * u3 - 3 * u2 + 1, h10 = u3 - 2 * u2 + u, h01 = -2 * u3 + 3 * u2, h11 = u3 - u2;
                const out = [];
                for (let c = 0; c < ch; c++) {
                    out.push(h00 * rows[i - 1][c + 2] + h10 * h * tout[i - 1][c] + h01 * rows[i][c + 2] + h11 * h * tin[i][c]);
                }
                return out;
            }
            return rows[n - 1].slice(2);
        };
    }

    // A looping channel in three parts: the intro track runs on the clip's own time up to the
    // loop start, the cycle track repeats (on time since the loop start) until the loop end, and
    // the outro track runs on the clip's own time again, holding its last row once it ends.
    function phased(t, [loopStart, loopEnd], intro, cycle, outro) {
        if (t < loopStart) return trackAt(intro, t);
        if (t < loopEnd) return trackAt(cycle, (t - loopStart) % cycle[cycle.length - 1][0]);
        return trackAt(outro, t) || outro[outro.length - 1].slice(2);
    }

    // Piecewise-linear time remap through [shownMs, authoredMs] points, for playing an
    // animation's authored timeline at a different pace in places.
    function warp(points, shown) {
        for (let i = 1; i < points.length; i++) {
            const [s1, a1] = points[i];
            const [s0, a0] = points[i - 1];
            if (shown <= s1) return a0 + (a1 - a0) * (shown - s0) / (s1 - s0);
        }
        return points[points.length - 1][1];
    }

    // --- Pose ---
    //
    // A pose is { body, face, eye }. Body and face are objects; a track may also hold them as
    // arrays in the channel order below. The eye is always [rise, gazeX, lift, slant, widthScale].
    const BODY_CHANNELS = ['hop', 'shiftX', 'stretch', 'lean', 'tilt'];
    const FACE_CHANNELS = ['ear', 'earShift', 'brow', 'cheek', 'smile', 'footLift', 'frown'];
    // zoom scales the whole character around (16, zoomY), before the body transform.
    const BODY_DEFAULTS = { hop: 0, shiftX: 0, stretch: 0, lean: 0, tilt: 0, pivotX: 16, pivotY: 18, baseY: 25, zoom: 1, zoomY: 18.5 };
    const FACE_DEFAULTS = { ear: 0, earShift: 0, brow: 0, cheek: 0, smile: 0, footLift: 0, frown: 0, spinMorph: 0, spinScale: 1 };
    const EYE_NEUTRAL = [4, 0, 0, 0, 1];

    const fromChannels = (channels, values) => Object.fromEntries(channels.map((k, i) => [k, values[i]]));
    const bodyOf = v => (!v ? fromChannels(BODY_CHANNELS, [0, 0, 0, 0, 0]) : Array.isArray(v) ? fromChannels(BODY_CHANNELS, v) : v);
    const faceOf = v => (!v ? fromChannels(FACE_CHANNELS, [0, 0, 0, 0, 0, 0, 0]) : Array.isArray(v) ? fromChannels(FACE_CHANNELS, v) : v);
    const eyeOf = v => (!v ? EYE_NEUTRAL.slice()
        : Array.isArray(v) ? v
            : [v.rise ?? 4, v.gazeX ?? 0, v.lift ?? 0, v.slant ?? 0, v.widthScale ?? 1]);

    // The pose at `t` from { body, face, eye } tracks; a channel whose track has ended is neutral.
    function poseAt(t, tracks) {
        return {
            body: bodyOf(trackAt(tracks.body, t)),
            face: faceOf(trackAt(tracks.face, t)),
            eye: eyeOf(trackAt(tracks.eye, t)),
        };
    }

    // The pose at `t` for a looping clip, from { body, face, eye } each [intro, cycle, outro].
    function loopPoseAt(t, loop, tracks) {
        const channel = parts => (parts ? phased(t, loop, ...parts) : null);
        return {
            body: bodyOf(channel(tracks.body)),
            face: faceOf(channel(tracks.face)),
            eye: eyeOf(channel(tracks.eye)),
        };
    }

    return {
        EASING, KAPPA, clamp, lerp, lerpPt, smoothstep, windowEnv, pt, fmtPt, opacityAttr, placeAt,
        rotateAttr, trackAt, splineTrack, phased, warp, BODY_CHANNELS, FACE_CHANNELS, BODY_DEFAULTS,
        FACE_DEFAULTS, EYE_NEUTRAL, bodyOf, faceOf, eyeOf, poseAt, loopPoseAt,
    };
});
