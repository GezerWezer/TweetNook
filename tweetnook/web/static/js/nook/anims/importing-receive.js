'use strict';
(function (root, factory) {
    const node = typeof module !== 'undefined' && module.exports;
    const rig = node ? require('../rig.js') : root.NookRig;
    const importing = node ? require('./families/importing.js') : root.NookFamilies['importing'];
    rig.defineAnim(factory(rig, importing), root, node && module);
})(typeof globalThis !== 'undefined' ? globalThis : this, function (rig, importing) {
    const { ZIP_H, zipMarkup, THUD_ANGLES, fallClock, fallingZip, landingTicks } = importing;
    const DURATION = 3200;
    const CONTACT_T = 690;
    const { shift: FALL_SHIFT, warp, unwarp } = fallClock(CONTACT_T);
    const TOSS_T0 = 1960;
    const TOSS_T1 = 2250;

    // [t, easing, hop, shiftX, stretch, lean, tilt]
    const BODY_TRACK = [
        [0, null, 0, 0, 0, 0, 0],
        [150, 'out', 0.35, 0.10, 0.045, 0.15, 0.6],
        [420, 'smooth', 0.45, 0.55, 0.055, 0.35, 1.4],
        [600, 'in', -0.55, 0.55, -0.075, 0.20, 0.6],
        [680, 'out', 0.25, 0.50, 0.05, 0.10, 0.2],
        [790, 'heavyIn', -1.55, 0.40, -0.17, 0, 0],
        [900, 'out', -0.85, 0.40, -0.09, 0, 0],
        [1010, 'smooth', -1.25, 0.40, -0.125, 0, 0],
        [1200, 'smooth', -1.05, 0.05, -0.11, -1.1, -6.0],
        [1440, 'smooth', -0.85, 0.75, -0.10, 1.2, 6.2],
        [1640, 'smooth', -1.10, 0.30, -0.115, -0.5, -2.4],
        [1820, 'smooth', -1.05, 0.35, -0.11, 0, 0],
        [1920, 'in', -1.75, 0.35, -0.18, 0, 0],
        [2010, 'snap', -0.85, 0.30, -0.07, 0, 0],
        [2160, 'out', -0.95, 0.15, -0.085, 0, 0],
        [2270, 'heavyIn', -1.30, 0.10, -0.14, 0, 0],
        [2420, 'backOut', 0.35, 0, 0.045, -0.3, -1.5],
        [2800, 'smooth', 0.22, 0, 0.03, -0.2, -1.0],
        [2990, 'smooth', -0.06, 0, -0.012, 0.05, 0.3],
        [DURATION, 'smooth', 0, 0, 0, 0, 0],
    ];

    // [t, easing, ear, earShift, brow, cheek, smile, footLift] — the ear leads every beat.
    const FACE_TRACK = [
        [0, null, 0, 0, 0, 0, 0, 0],
        [120, 'snap', 1.25, 0.15, 0.55, 0.15, 2, 0],
        [420, 'smooth', 1.05, 0.30, 0.85, 0.25, 3, 0],
        [610, 'in', 0.55, 0.10, 0.95, 0.20, 2, 0],
        [690, 'out', 0.85, 0, 1.05, 0.20, 2, 0.2],
        [800, 'heavyIn', -1.30, -0.40, -0.70, -0.30, -10, 0],
        [920, 'out', -0.55, -0.15, -0.50, -0.10, -6, 0],
        [1030, 'smooth', -0.80, -0.25, -0.65, -0.10, -7, 0],
        [1210, 'smooth', -0.35, 0.65, -0.55, 0.05, -5, 0],
        [1450, 'smooth', -0.95, -0.70, -0.60, 0.10, -4, 1.35],
        [1650, 'smooth', -0.60, 0.30, -0.65, 0, -6, 0],
        [1830, 'smooth', -0.70, 0, -0.65, 0, -6, 0],
        [1930, 'in', -1.05, -0.20, -0.90, -0.15, -9, 0],
        [2020, 'snap', 0.80, 0.10, 0.20, 0.30, 4, 0.4],
        [2170, 'out', 1.10, 0.10, 1.30, 0.50, 6, 0],
        [2280, 'heavyIn', 0.20, -0.10, -0.35, 1.05, 12, 0],
        [2440, 'backOut', 1.15, 0.10, 0.45, 1.55, 17, 0],
        [2810, 'smooth', 0.95, 0.05, 0.35, 1.40, 15, 0],
        [3000, 'smooth', 0.10, 0, 0.05, 0.25, 2, 0],
        [DURATION, 'smooth', 0, 0, 0, 0, 0, 0],
    ];

    // [t, easing, rise, gazeX, lift, slant, widthScale]
    const EYE_TRACK = [
        [0, null, 4, 0, 0, 0, 1],
        [150, 'out', 4.5, 0.35, 1.25, -0.10, 0.98],
        [420, 'smooth', 4.6, 0.65, 1.40, -0.12, 0.97],
        [600, 'in', 4.85, 0.55, 1.15, -0.10, 0.96],
        [690, 'out', 4.9, 0.50, 1.30, -0.10, 0.96],
        [790, 'snap', 0.9, 0.35, 0.55, -0.30, 1.05],
        [1010, 'smooth', 1.8, 0.20, 0.70, -0.25, 1.03],
        [1200, 'smooth', 2.6, -0.90, 1.00, -0.35, 1.0],
        [1440, 'smooth', 2.6, 1.00, 0.95, 0.35, 1.0],
        [1640, 'smooth', 2.4, 0.30, 0.90, 0, 1.0],
        [1820, 'smooth', 2.6, 0.20, 0.90, 0, 1.0],
        [1930, 'in', 1.2, 0.20, 0.60, 0, 1.04],
        [2020, 'snap', 4.3, 0.35, 0.95, 0, 0.97],
        [2180, 'smooth', 4.4, 0.40, 1.05, 0, 0.97],
        [2280, 'in', 1.0, 0.20, 0.50, 0, 1.05],
        [2420, 'backOut', -1.85, 0.30, 2.95, -0.20, 0.97],
        [2800, 'smooth', -1.75, 0.25, 2.85, -0.18, 0.97],
        [3000, 'out', 2.4, 0.05, 0.60, 0, 1.01],
        [DURATION, 'smooth', 4, 0, 0, 0, 1],
    ];

    const poseAt = t => rig.poseAt(t, { body: BODY_TRACK, face: FACE_TRACK, eye: EYE_TRACK });

    // Where the zip sits when balanced on the top bar: its base on the bar, standing along the
    // body's up direction. `slide` moves it along the bar, `bounce` lifts it off.
    function restingZip(t, rig, slide = 0, bounce = 0) {
        const { body, face } = poseAt(t);
        const [x, y] = rig.worldPoint(body, 19.4 + slide, 9 - face.brow - 1.75);
        const rad = body.tilt * Math.PI / 180;
        const lift = ZIP_H / 2 + bounce;
        return { cx: x + Math.sin(rad) * lift, cy: y - Math.cos(rad) * lift, angle: body.tilt, barX: x, barY: y };
    }

    function zipState(t, rig) {
        const { clamp, lerp, EASING } = rig;
        if (t < 0 || t >= TOSS_T1) return null;
        if (t < CONTACT_T) {
            // Falls from the apex of the upload's toss, accelerating from rest and finishing its
            // tumble, onto where the bar will be at contact.
            const u = t / CONTACT_T;
            const end = restingZip(CONTACT_T, rig);
            return {
                ...fallingZip(end, u),
                open: 0,
                falling: u,
            };
        }
        if (t < TOSS_T0) {
            // Balanced on the bar: slides downhill a beat behind each wobble, with a little hop
            // off the bar on the rebound after the catch.
            const lagTilt = poseAt(Math.max(CONTACT_T, t - 90)).body.tilt;
            const bu = clamp((t - 835) / 150, 0, 1);
            const bounce = bu > 0 && bu < 1 ? 0.85 * 4 * bu * (1 - bu) : 0;
            const r = restingZip(t, rig, lagTilt * 0.2, bounce);
            return { cx: r.cx, cy: r.cy, angle: r.angle + lagTilt * 0.6, open: 0 };
        }
        // Bounced a little off the bar, then drops straight down into the slot behind the rim.
        const u = (t - TOSS_T0) / (TOSS_T1 - TOSS_T0);
        const rest = restingZip(t, rig);
        const { body, face } = poseAt(t);
        const [tx, ty] = rig.worldPoint(body, 19.3, 9 - face.brow + ZIP_H / 2 + 0.9);
        const k = EASING.in(clamp((u - 0.3) / 0.7, 0, 1));
        const pop = 1.3 * Math.sin(Math.PI * clamp(u / 0.42, 0, 1)) * (1 - k);
        return {
            cx: lerp(rest.cx, tx, k),
            cy: lerp(rest.cy - pop, ty, k),
            angle: rest.angle - 9 * Math.sin(Math.PI * clamp(u / 0.5, 0, 1)),
            open: 0,
        };
    }

    return {
        id: 'importing-receive',
        family: 'Importing',
        variant: 'Catching the Archive',
        order: 180,
        description: 'Ear-first, Nook spots the archive .zip tumbling down from the top of its toss, braces and catches the heavy file on its head with a deep squash, wobbles to balance it on one foot, then bounces it up and gulps it into its top slot with a pleased squint.',
        duration: DURATION - FALL_SHIFT,
        keyTimes: [0, 420, 690, 800, 1200, 1440, 2060, 2440, DURATION].map(unwarp),
        // The first frame already draws the zip at the apex, so the handoff never drops it.
        drawStart: true,
        render(at, colors, rig, { clipId }) {
            const elapsed = warp(at);
            const { body, face, eye } = poseAt(elapsed);
            const zip = zipState(elapsed, rig);

            let underlay = '';
            let overlay = '';
            let sky = '';
            if (zip) {
                // While it falls it's drawn outside the frame's clip, so it's visible above it.
                const markup = zipMarkup(zip, colors, clipId + '-zip');
                if (zip.falling !== undefined) sky += markup;
                else underlay += markup;
                // The folder's interior, filled with the background, hides the zip as it drops in.
                const bodyTr = rig.bodyTransform(body);
                underlay += `${bodyTr ? `<g transform="${bodyTr}">` : '<g>'}`
                    + `<path fill="${colors.bg}" d="${rig.folderPath(face)}L6 ${(25 - face.footLift).toFixed(2)}Z"/></g>`;
                if (zip.falling !== undefined) {
                    const streaks = landingTicks(restingZip(CONTACT_T, rig));
                    sky += rig.actionLines({ lines: streaks, elapsed, start: CONTACT_T - 260, end: CONTACT_T, colors, stagger: 18 });
                }
            }
            // Thud lines off the bar where the zip lands.
            if (elapsed > CONTACT_T && elapsed < 1000) {
                const r = restingZip(elapsed, rig);
                overlay += rig.actionLines({
                    lines: rig.burstLines({ cx: r.barX, cy: r.barY - 1.2, r0: 4.1, r1: 6.4, angles: THUD_ANGLES }),
                    elapsed, start: CONTACT_T, end: 1000, colors, stagger: 12,
                });
            }
            return rig.composeSvg({
                colors,
                pose: { body, face, eye },
                underlay,
                overlay,
                sky,
                shadow: null,
            });
        },
    };
});
