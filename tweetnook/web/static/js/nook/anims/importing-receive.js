'use strict';
(function (root, factory) {
    const node = typeof module !== 'undefined' && module.exports;
    const rig = node ? require('../rig.js') : root.NookRig;
    const importing = node ? require('./families/importing.js') : root.NookFamilies['importing'];
    rig.defineAnim(factory(rig, importing), root, node && module);
})(typeof globalThis !== 'undefined' ? globalThis : this, function (rig, importing) {
    const { splineTrack } = rig;
    const { ZIP_H, zipMarkup, FALL_MS, fallingZip, clearTicks, clearThud } = importing;
    // The zip falls for FALL_MS, matching the upload's rise, and lands on the bar at CONTACT.
    const CONTACT = FALL_MS;
    const DURATION = 2870;
    const TOSS_T0 = 1630;
    const TOSS_T1 = 1920;
    // The bounce before the slot: how high, and how far into the toss it peaks.
    const POP = 1.3;
    const POP_U = 0.22;

    // [t, mode, hop, shiftX, stretch, lean, tilt] — see splineTrack for the modes.
    const BODY = splineTrack([
        [0, null, 0, 0, 0, 0, 0],
        [80, null, 0.35, 0.10, 0.045, 0.15, 0.6],
        [220, null, 0.45, 0.55, 0.055, 0.35, 1.4],
        // Braces, then rises a little to meet it, so the catch hits a head moving up.
        [300, 'hold', -0.3, 0.55, -0.045, 0.2, 0.6],
        [CONTACT, 'hit', 0.05, 0.48, 0.01, 0.1, 0.2],
        [440, 'hold', -1.55, 0.40, -0.17, 0, 0],
        [560, null, -0.85, 0.40, -0.09, 0, 0],
        [680, null, -1.25, 0.40, -0.125, 0, 0],
        // Wobbles to balance it.
        [870, null, -1.05, 0.05, -0.11, -1.1, -6.0],
        [1110, null, -0.85, 0.75, -0.10, 1.2, 6.2],
        [1310, null, -1.10, 0.30, -0.115, -0.5, -2.4],
        [1490, null, -1.05, 0.35, -0.11, 0, 0],
        // Squats and bounces it up, then gives as it drops into the slot.
        [1590, 'launch', -1.75, 0.35, -0.18, 0, 0],
        [1680, null, -0.85, 0.30, -0.07, 0, 0],
        [1830, null, -0.95, 0.15, -0.085, 0, 0],
        [TOSS_T1, 'hit', -1.05, 0.12, -0.10, 0, 0],
        [1975, 'hold', -1.30, 0.10, -0.14, 0, 0],
        // Springs up pleased, breathes, and settles.
        [2095, 'hold', 0.40, 0, 0.048, -0.3, -1.5],
        [2210, null, 0.22, 0, 0.03, -0.22, -1.1],
        [2470, null, 0.26, 0, 0.033, -0.2, -1.0],
        [2660, null, -0.06, 0, -0.012, 0.05, 0.3],
        [DURATION, 'hold', 0, 0, 0, 0, 0],
    ]);

    // [t, mode, ear, earShift, brow, cheek, smile, footLift] — the ear leads the look, then
    // trails each move of the body by a beat.
    const FACE = splineTrack([
        [0, null, 0, 0, 0, 0, 0, 0],
        [60, null, 1.25, 0.15, 0.55, 0.15, 2, 0],
        [230, null, 1.05, 0.30, 0.85, 0.25, 3, 0],
        [315, 'hold', 0.55, 0.10, 0.95, 0.20, 2, 0],
        [CONTACT + 8, 'hit', 0.8, 0, 1.0, 0.20, 2, 0.15],
        [465, 'hold', -1.30, -0.40, -0.70, -0.30, -10, 0],
        [590, null, -0.55, -0.15, -0.50, -0.10, -6, 0],
        [705, null, -0.80, -0.25, -0.65, -0.10, -7, 0],
        [905, null, -0.35, 0.65, -0.55, 0.05, -5, 0],
        [1145, null, -0.95, -0.70, -0.60, 0.10, -4, 1.35],
        [1345, null, -0.60, 0.30, -0.65, 0, -6, 0],
        [1520, null, -0.70, 0, -0.65, 0, -6, 0],
        [1605, 'launch', -1.05, -0.20, -0.90, -0.15, -9, 0],
        [1695, null, 0.80, 0.10, 0.20, 0.30, 4, 0.4],
        [1840, null, 1.10, 0.10, 1.30, 0.50, 6, 0],
        [TOSS_T1 + 10, 'hit', 0.9, 0, 1.0, 0.65, 8, 0],
        [1985, null, 0.20, -0.10, -0.2, 0.55, 8, 0],
        [2115, 'hold', 1.15, 0.10, 0.45, 1.55, 17, 0],
        [2480, null, 0.95, 0.05, 0.35, 1.40, 15, 0],
        [2670, null, 0.10, 0, 0.05, 0.25, 2, 0],
        [DURATION, 'hold', 0, 0, 0, 0, 0, 0],
    ]);

    // [t, mode, rise, gazeX, lift, slant, widthScale]
    const EYE = splineTrack([
        [0, null, 4, 0, 0, 0, 1],
        [80, null, 4.5, 0.35, 1.25, -0.10, 0.98],
        [220, null, 4.6, 0.65, 1.40, -0.12, 0.97],
        [313, null, 4.85, 0.55, 1.15, -0.10, 0.96],
        // Eyes on it until it lands, then a hard wince.
        [CONTACT, 'launch', 4.9, 0.50, 1.30, -0.10, 0.96],
        [405, 'hold', 0.9, 0.35, 0.55, -0.30, 1.05],
        [680, null, 1.8, 0.20, 0.70, -0.25, 1.03],
        [870, null, 2.6, -0.90, 1.00, -0.35, 1.0],
        [1110, null, 2.6, 1.00, 0.95, 0.35, 1.0],
        [1310, null, 2.4, 0.30, 0.90, 0, 1.0],
        [1490, null, 2.6, 0.20, 0.90, 0, 1.0],
        [1600, 'launch', 1.2, 0.20, 0.60, 0, 1.04],
        [1690, null, 4.3, 0.35, 0.95, 0, 0.97],
        [1850, 'hold', 4.4, 0.40, 1.05, 0, 0.97],
        [1985, null, 0.6, 0.20, 0.75, 0, 1.04],
        [2040, null, -0.9, 0.26, 1.6, -0.10, 1.0],
        [2115, 'hold', -1.85, 0.30, 2.95, -0.20, 0.97],
        [2470, null, -1.75, 0.25, 2.85, -0.18, 0.97],
        [2670, null, 2.4, 0.05, 0.60, 0, 1.01],
        [DURATION, 'hold', 4, 0, 0, 0, 1],
    ]);

    function poseAt(t) {
        const [hop, shiftX, stretch, lean, tilt] = BODY(t);
        const [ear, earShift, brow, cheek, smile, footLift] = FACE(t);
        return { body: { hop, shiftX, stretch, lean, tilt }, face: { ear, earShift, brow, cheek, smile, footLift }, eye: EYE(t) };
    }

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
        if (t < CONTACT) {
            // Falls from the apex of the upload's toss, accelerating from rest and finishing its
            // tumble, onto where the bar will be at contact.
            return { ...fallingZip(restingZip(CONTACT, rig), t / CONTACT), open: 0, falling: true };
        }
        if (t < TOSS_T0) {
            // Balanced on the bar: slides downhill a beat behind each wobble, with a little hop
            // off the bar on the rebound after the catch.
            const lagTilt = poseAt(Math.max(CONTACT, t - 90)).body.tilt;
            const bu = clamp((t - 505) / 150, 0, 1);
            const bounce = bu > 0 && bu < 1 ? 0.85 * 4 * bu * (1 - bu) : 0;
            const r = restingZip(t, rig, lagTilt * 0.2, bounce);
            return { cx: r.cx, cy: r.cy, angle: r.angle + lagTilt * 0.6, open: 0 };
        }
        // Bounced a little off the bar to the top of a short hop, then falls from there, gathering
        // speed, straight down into the slot behind the rim.
        const span = TOSS_T1 - TOSS_T0;
        const u = (t - TOSS_T0) / span;
        const rest = restingZip(t, rig);
        const angle = rest.angle - 4.5 * (1 - Math.cos(2 * Math.PI * clamp(u / 0.5, 0, 1)));
        if (u < POP_U) return { cx: rest.cx, cy: rest.cy - POP * Math.sin(Math.PI / 2 * u / POP_U), angle, open: 0 };
        const { body, face } = poseAt(t);
        const [tx, ty] = rig.worldPoint(body, 19.3, 9 - face.brow + ZIP_H / 2 + 0.9);
        const top = restingZip(TOSS_T0 + POP_U * span, rig);
        const k = ((u - POP_U) / (1 - POP_U)) ** 2;
        return { cx: lerp(top.cx, tx, k), cy: lerp(top.cy - POP, ty, k), angle, open: 0 };
    }

    return {
        id: 'importing-receive',
        family: 'Importing',
        variant: 'Catching the Archive',
        order: 180,
        description: 'Ear-first, Nook spots the archive .zip tumbling down from the top of its toss, braces and catches the heavy file on its head with a deep squash, wobbles to balance it on one foot, then bounces it up and gulps it into its top slot with a pleased squint.',
        duration: DURATION,
        keyTimes: [0, 220, CONTACT, 440, 870, 1110, 1730, 2115, DURATION],
        // The first frame already draws the zip at the apex, so the handoff never drops it.
        drawStart: true,
        render(elapsed, colors, rig) {
            const { body, face, eye } = poseAt(elapsed);
            const zip = zipState(elapsed, rig);

            let underlay = '';
            let overlay = '';
            let sky = '';
            if (zip) {
                // Drawn outside the frame's clip, so it's whole above the tile as it falls and
                // when the bounce lifts it past the tile's top edge.
                sky += zipMarkup(zip, colors);
                // The folder's interior, filled with the background, hides the zip as it drops in.
                const bodyTr = rig.bodyTransform(body);
                underlay += `${bodyTr ? `<g transform="${bodyTr}">` : '<g>'}`
                    + `<path fill="${colors.bg}" d="${rig.folderPath(face)}L6 ${(25 - face.footLift).toFixed(2)}Z"/></g>`;
                if (zip.falling) {
                    sky += rig.actionLines({ lines: clearTicks(restingZip(CONTACT, rig)), elapsed, start: CONTACT - 140, end: CONTACT, colors, stagger: 18 });
                }
            }
            // Thud lines off the bar where the zip lands.
            if (elapsed > CONTACT && elapsed < CONTACT + 310) {
                const r = restingZip(elapsed, rig);
                overlay += rig.actionLines({
                    lines: clearThud(r.barX, r.barY - 1.2),
                    elapsed, start: CONTACT, end: CONTACT + 310, colors, stagger: 12,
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
