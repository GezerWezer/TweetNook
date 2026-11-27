'use strict';
(function (root, factory) {
    const node = typeof module !== 'undefined' && module.exports;
    const rig = node ? require('../rig.js') : root.NookRig;
    const importing = node ? require('./families/importing.js') : root.NookFamilies['importing'];
    rig.defineAnim(factory(rig, importing), root, node && module);
})(typeof globalThis !== 'undefined' ? globalThis : this, function (rig, importing) {
    const { splineTrack } = rig;
    const { zipMarkup } = importing;
    const DURATION = 3150;
    const FLICK_T = 990;
    const GONE_T = 1390;

    // [t, mode, hop, shiftX, stretch, lean, tilt]
    const BODY = splineTrack([
        [0, null, 0, 0, 0, 0, 0],
        [165, null, -0.36, 0, -0.046, 0, 0],
        [310, null, 0.40, 0, 0.058, -0.15, -0.8],
        [485, null, 0.05, -0.04, 0.006, -0.25, -2.2],
        [755, null, -0.04, -0.12, -0.005, -0.38, -3.1],
        // Cushioned wind-up crouch, then whips up-right through FLICK_T into follow-through.
        [935, null, -0.90, -0.46, -0.102, -1.30, -7.0],
        [1065, null, 0.60, 0.55, 0.068, 1.58, 8.0],
        [1235, null, 0.16, 0.24, 0.018, 0.52, 2.5],
        [1415, null, -0.18, 0.04, -0.022, 0.06, 0.3],
        // Squat, a hop that rises and falls like a throw, a landing squash, then a beaming sway.
        [1555, null, -0.90, 0, -0.11, 0, 0],
        [1680, null, 1.02, 0, 0.062, -0.18, -1.4],
        [1795, 'hit', 0.05, 0, 0.012, -0.04, -0.3],
        [1860, null, -0.68, 0, -0.112, 0, 0],
        [2010, null, 0.26, 0, 0.032, -0.30, -2.0],
        [2260, null, 0.15, 0, 0.020, 0.30, 2.0],
        [2510, null, 0.18, 0, 0.024, -0.20, -1.2],
        [2740, null, 0.08, 0, 0.010, 0.04, 0.25],
        [2930, null, -0.04, 0, -0.006, 0, 0],
        [DURATION, 'hold', 0, 0, 0, 0, 0],
    ]);

    // [t, mode, ear, earShift, brow, cheek, smile, footLift] — trails body by 15–25ms.
    const FACE = splineTrack([
        [0, null, 0, 0, 0, 0, 0, 0],
        [180, null, -0.30, 0, 0.10, 0.10, 1, 0],
        [330, null, 1.05, 0.20, 0.65, 0.20, 2, 0.25],
        [500, null, 0.85, 0.45, 0.70, 0.10, 0, 0],
        [770, null, 0.68, 0.58, 0.58, 0.06, -1, 0],
        [950, null, -0.65, -0.70, -0.35, 0.20, 2, 0],
        [1080, null, 0.95, 0.82, 0.48, 0.60, 6.5, 0.68],
        [1240, null, 1.16, 0.30, 0.56, 0.72, 8, 0],
        [1425, null, 0.72, 0.08, 0.38, 0.82, 9.5, 0],
        [1570, null, -0.38, -0.10, 0.22, 0.95, 11, 0],
        [1695, null, 1.12, 0.20, 0.65, 1.42, 16, 1.08],
        [1805, 'hit', 0.25, 0.02, 0.56, 1.18, 13.5, 0.10],
        // Cheek gives slightly under landing squash so the happy eye arch keeps clean clearance.
        [1872, null, -0.26, -0.10, 0.52, 0.96, 11.5, 0],
        [2030, null, 1.10, 0.10, 0.54, 1.55, 17, 0],
        [2515, null, 0.94, 0.05, 0.44, 1.48, 16, 0],
        [2790, null, 0.28, 0, 0.12, 0.56, 6, 0],
        [DURATION, 'hold', 0, 0, 0, 0, 0, 0],
    ]);

    // [t, mode, rise, gazeX, lift, slant, widthScale]
    const EYE = splineTrack([
        [0, null, 4, 0, 0, 0, 1],
        [170, null, 2.65, 0, 0.20, 0, 1.02],
        [325, null, 4.60, 0.45, 1.28, -0.05, 0.97],
        [590, null, 4.40, 0.60, 1.18, -0.05, 0.97],
        [658, null, 0.85, 0.58, 0.65, 0, 1.05],
        [735, null, 4.22, 0.60, 1.10, -0.05, 0.98],
        [945, null, 2.70, -0.40, 0.68, -0.34, 1.02],
        [1070, null, 4.80, 1.42, 1.48, 0.15, 0.95],
        [1255, null, 4.62, 1.78, 1.52, 0.19, 0.95],
        [1415, null, 4.10, 1.15, 1.08, 0.08, 0.97],
        [1575, null, 0.45, 0.42, 1.70, -0.06, 1.02],
        [1705, null, -1.72, 0.30, 2.92, -0.17, 0.97],
        [1870, null, -1.52, 0.26, 2.95, -0.14, 0.97],
        [2030, null, -1.75, 0.28, 2.92, -0.16, 0.97],
        [2510, null, -1.65, 0.24, 2.84, -0.14, 0.97],
        [2800, null, 2.65, 0.05, 0.52, 0, 1.01],
        [DURATION, 'hold', 4, 0, 0, 0, 1],
    ]);

    // The emptied zip in the slot: [t, mode, localY (centre, relative to the bar), angle]
    const ZIP_SLOT = splineTrack([
        [0, null, 4.2, -4],
        [145, 'hold', 4.2, -4],
        [335, null, -3.8, -10.5],
        [515, null, -3.45, -6.0],
        [780, null, -3.50, -6.5],
        [935, null, -3.35, -9.5],
        [1065, null, -3.65, -4.0],
    ]);

    function poseAt(t) {
        return {
            body: rig.bodyOf(BODY(t)),
            face: rig.faceOf(FACE(t)),
            eye: EYE(t),
        };
    }

    // Emptied and slack: wide open with teeth along both inside edges, squashed slightly short.
    const EMPTY = { sx: 1.04, sy: 0.80, open: 0.94 };

    function slotZip(t, rig) {
        const { body, face } = poseAt(t);
        const [dy, angle] = ZIP_SLOT(t);
        const [cx, cy] = rig.worldPoint(body, 19.6, 9 - face.brow + dy);
        return { cx, cy, angle: body.tilt + angle, ...EMPTY };
    }

    // The zip leaves the slot at the velocity it has there at FLICK_T, so the throw carries the
    // whip of Nook's head instead of starting from rest.
    const S_REL = slotZip(FLICK_T, rig);
    const S_PRE = slotZip(FLICK_T - 0.5, rig);
    const S_NXT = slotZip(FLICK_T + 0.5, rig);
    const REL_VX = S_NXT.cx - S_PRE.cx;
    const REL_VY = S_NXT.cy - S_PRE.cy;
    const REL_VA = S_NXT.angle - S_PRE.angle;

    // Cubic Hermite from p0 (slope m0) at u = 0 to p1 (slope m1) at u = 1.
    function hermite(p0, m0, p1, m1, u) {
        const u2 = u * u, u3 = u2 * u;
        return (2 * u3 - 3 * u2 + 1) * p0 + (u3 - 2 * u2 + u) * m0 + (-2 * u3 + 3 * u2) * p1 + (u3 - u2) * m1;
    }

    // Flicked off up and to the right, spinning, out past the top-right corner. It ends inside
    // the sky Setup draws above the tile (y >= -14), fading as it goes.
    function zipState(t, rig) {
        if (t <= 145 || t >= GONE_T) return null;
        if (t < FLICK_T) return slotZip(t, rig);
        const T = GONE_T - FLICK_T;
        const u = (t - FLICK_T) / T;
        const vaT = REL_VA * T;
        return {
            ...EMPTY,
            cx: hermite(S_REL.cx, REL_VX * T, 29.0, 5.0, u),
            cy: hermite(S_REL.cy, REL_VY * T, -9.2, -5.0, u),
            angle: S_REL.angle + vaT * u + (290 - vaT) * u * u * (1.4 - 0.4 * u),
            opacity: 1 - rig.smoothstep(0.62, 1.0, u),
        };
    }

    return {
        id: 'importing-done',
        family: 'Importing',
        variant: 'Tossing the Empty Zip',
        order: 183,
        description: 'With the archive saved, Nook spits the emptied .zip up out of its slot, eyes it, winds up and flicks it spinning off past the corner, then bounces up in a happy little hop and settles into a beaming, swaying squint.',
        duration: DURATION,
        keyTimes: [0, 330, 600, 950, 1065, 1255, 1680, 2260, DURATION],
        render(elapsed, colors, rig) {
            const { body, face, eye } = poseAt(elapsed);
            const zip = zipState(elapsed, rig);

            // The zip is drawn in the sky layer so the tile's edge never slices it as it flies
            // off; while it sits in the slot, the folder's interior, filled with the background,
            // hides its lower half.
            let underlay = '';
            let sky = '';
            if (zip) {
                sky += zipMarkup(zip, colors);
                if (elapsed < FLICK_T + 60) {
                    const bodyTr = rig.bodyTransform(body);
                    underlay += `${bodyTr ? `<g transform="${bodyTr}">` : '<g>'}`
                        + `<path fill="${colors.bg}" d="${rig.folderPath(face)}L6 ${(25 - face.footLift).toFixed(2)}Z"/></g>`;
                }
            }
            // Whoosh lines along the throw.
            if (elapsed > FLICK_T + 70 && elapsed < 1280) {
                sky += rig.actionLines({
                    lines: [
                        [S_REL.cx - 1.0, S_REL.cy - 3.6, S_REL.cx + 2.2, S_REL.cy - 7.0],
                        [S_REL.cx + 1.5, S_REL.cy - 2.0, S_REL.cx + 4.7, S_REL.cy - 5.4],
                    ],
                    elapsed, start: FLICK_T + 70, end: 1280, colors, stagger: 18,
                });
            }

            return rig.composeSvg({
                colors,
                pose: { body, face, eye },
                underlay,
                sky,
                shadow: null,
            });
        },
    };
});
