'use strict';
(function (root, factory) {
    const node = typeof module !== 'undefined' && module.exports;
    const rig = node ? require('../rig.js') : root.NookRig;
    const importing = node ? require('./families/importing.js') : root.NookFamilies['importing'];
    rig.defineAnim(factory(rig, importing), root, node && module);
})(typeof globalThis !== 'undefined' ? globalThis : this, function (rig, importing) {
    const { zipMarkup } = importing;
    const DURATION = 3150;
    const FLICK_T = 990;
    const GONE_T = 1400;

    // [t, easing, hop, shiftX, stretch, lean, tilt]
    const BODY_TRACK = [
        [0, null, 0, 0, 0, 0, 0],
        [170, 'in', -0.35, 0, -0.045, 0, 0],
        [300, 'snap', 0.40, 0, 0.06, -0.15, -0.8],
        [460, 'out', 0.05, 0, 0.005, -0.25, -2.2],
        [760, 'smooth', 0, -0.10, 0, -0.35, -3.0],
        [950, 'in', -0.90, -0.45, -0.10, -1.30, -7.0],
        [1040, 'snap', 0.60, 0.55, 0.07, 1.60, 8.0],
        [1190, 'out', 0.20, 0.30, 0.02, 0.60, 3.0],
        [1400, 'smooth', -0.10, 0, -0.01, 0, 0],
        [1560, 'in', -0.90, 0, -0.11, 0, 0],
        [1660, 'snap', 1.00, 0, 0.065, -0.20, -1.5],
        [1760, 'out', 0.70, 0, 0.03, 0, 0],
        [1840, 'heavyIn', -0.70, 0, -0.12, 0, 0],
        [1980, 'backOut', 0.25, 0, 0.03, -0.30, -2.0],
        [2250, 'smooth', 0.15, 0, 0.02, 0.30, 2.0],
        [2500, 'smooth', 0.18, 0, 0.025, -0.20, -1.2],
        [2720, 'smooth', 0.10, 0, 0.012, 0.05, 0.3],
        [2900, 'smooth', -0.05, 0, -0.01, 0, 0],
        [DURATION, 'smooth', 0, 0, 0, 0, 0],
    ];

    // [t, easing, ear, earShift, brow, cheek, smile, footLift]
    const FACE_TRACK = [
        [0, null, 0, 0, 0, 0, 0, 0],
        [170, 'in', -0.30, 0, 0.10, 0.10, 1, 0],
        [310, 'snap', 1.05, 0.20, 0.65, 0.20, 2, 0.25],
        [480, 'out', 0.85, 0.45, 0.70, 0.10, 0, 0],
        [760, 'smooth', 0.70, 0.60, 0.60, 0.05, -1, 0],
        [950, 'in', -0.65, -0.70, -0.35, 0.20, 2, 0],
        [1050, 'snap', 0.40, 0.90, 0.30, 0.55, 6, 0.70],
        [1200, 'out', 1.20, 0.30, 0.55, 0.70, 8, 0],
        [1400, 'smooth', 0.80, 0.10, 0.40, 0.80, 9, 0],
        [1560, 'in', -0.40, -0.10, 0.05, 1.00, 12, 0],
        [1670, 'snap', 1.10, 0.20, 0.55, 1.50, 17, 1.10],
        [1840, 'heavyIn', -0.30, -0.10, 0.10, 1.40, 15, 0],
        [2000, 'backOut', 1.10, 0.10, 0.45, 1.65, 18, 0],
        [2500, 'smooth', 0.95, 0.05, 0.40, 1.55, 17, 0],
        [2760, 'smooth', 0.30, 0, 0.12, 0.60, 6, 0],
        [DURATION, 'smooth', 0, 0, 0, 0, 0, 0],
    ];

    // [t, easing, rise, gazeX, lift, slant, widthScale]
    const EYE_TRACK = [
        [0, null, 4, 0, 0, 0, 1],
        [170, 'in', 2.6, 0, 0.20, 0, 1.02],
        [320, 'snap', 4.6, 0.45, 1.30, -0.05, 0.97],
        [600, 'smooth', 4.4, 0.60, 1.20, -0.05, 0.97],
        [650, 'in', 0.8, 0.55, 0.60, 0, 1.05],
        [720, 'out', 4.2, 0.60, 1.10, -0.05, 0.98],
        [950, 'in', 2.7, -0.40, 0.70, -0.35, 1.02],
        [1050, 'snap', 4.8, 1.40, 1.50, 0.15, 0.95],
        [1250, 'smooth', 4.6, 1.80, 1.55, 0.20, 0.95],
        [1400, 'smooth', 4.3, 1.20, 1.10, 0.10, 0.97],
        [1560, 'in', -1.40, 0.40, 2.85, -0.12, 0.98],
        [1700, 'snap', -1.85, 0.30, 2.95, -0.18, 0.97],
        [2500, 'smooth', -1.70, 0.25, 2.90, -0.15, 0.97],
        [2780, 'out', 2.6, 0.05, 0.55, 0, 1.01],
        [DURATION, 'smooth', 4, 0, 0, 0, 1],
    ];

    // The emptied zip in the slot. [t, easing, localY (centre, relative to the bar), angle]
    const ZIP_TRACK = [
        [0, null, 3.6, -4],
        [150, 'linear', 3.6, -4],
        [330, 'backOut', -3.8, -10],
        [500, 'smooth', -3.5, -6],
        [FLICK_T, 'smooth', -3.5, -8],
    ];

    const poseAt = t => rig.poseAt(t, { body: BODY_TRACK, face: FACE_TRACK, eye: EYE_TRACK });

    // Emptied and slack: fully unzipped and squashed short.
    const EMPTY = { sx: 1.04, sy: 0.8, open: 0.5 };

    function slotZip(t, rig) {
        const { body, face } = poseAt(t);
        const [dy, angle] = rig.trackAt(ZIP_TRACK, t) || ZIP_TRACK[ZIP_TRACK.length - 1].slice(2);
        const [cx, cy] = rig.worldPoint(body, 19.6, 9 - face.brow + dy);
        return { cx, cy, angle: body.tilt + angle, ...EMPTY };
    }

    function zipState(t, rig) {
        if (t <= 150 || t >= GONE_T) return null;
        if (t < FLICK_T) return slotZip(t, rig);
        // Flicked off up and to the right, spinning, out past the top-right corner.
        const { clamp } = rig;
        const s = slotZip(FLICK_T, rig);
        const u = (t - FLICK_T) / (GONE_T - FLICK_T);
        return {
            ...EMPTY,
            cx: s.cx + 17 * u,
            cy: s.cy - 13 * u + 8 * u * u,
            angle: s.angle + 320 * (1 - (1 - u) ** 2),
            opacity: 1 - clamp((u - 0.75) / 0.25, 0, 1),
        };
    }

    return {
        id: 'importing-done',
        family: 'Importing',
        variant: 'Tossing the Empty Zip',
        order: 183,
        description: 'With the archive saved, Nook spits the emptied .zip up out of its slot, eyes it, winds up and flicks it spinning off past the corner, then bounces up in a happy little hop and settles into a beaming, swaying squint.',
        duration: DURATION,
        keyTimes: [0, 330, 600, 950, 1060, 1250, 1660, 2250, DURATION],
        render(elapsed, colors, rig, { clipId }) {
            const { body, face, eye } = poseAt(elapsed);
            const zip = zipState(elapsed, rig);

            let underlay = '';
            let overlay = '';
            if (zip) {
                underlay = zipMarkup(zip, colors, clipId + '-zip');
                // The folder's interior, filled with the background, hides the zip's lower half.
                const bodyTr = rig.bodyTransform(body);
                underlay += `${bodyTr ? `<g transform="${bodyTr}">` : '<g>'}`
                    + `<path fill="${colors.bg}" d="${rig.folderPath(face)}L6 ${(25 - face.footLift).toFixed(2)}Z"/></g>`;
            }
            // Whoosh lines along the throw.
            if (elapsed > FLICK_T && elapsed < 1300) {
                const s = slotZip(FLICK_T, rig);
                overlay = rig.actionLines({
                    lines: [[s.cx - 1.1, s.cy - 1.4, s.cx + 2.5, s.cy - 4.2], [s.cx + 1.1, s.cy + 1.4, s.cx + 4.7, s.cy - 1.4]],
                    elapsed, start: FLICK_T + 40, end: 1300, colors, stagger: 18,
                });
            }

            return rig.composeSvg({
                colors,
                pose: { body, face, eye },
                underlay,
                overlay,
                shadow: null,
            });
        },
    };
});
