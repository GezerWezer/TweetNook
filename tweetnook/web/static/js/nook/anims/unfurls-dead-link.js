'use strict';
(function (root, factory) {
    const node = typeof module !== 'undefined' && module.exports;
    const rig = node ? require('../rig.js') : root.NookRig;
    const unfurls = node ? require('./families/unfurls.js') : root.NookFamilies['unfurls'];
    rig.defineAnim(factory(rig, unfurls), root, node && module);
})(typeof globalThis !== 'undefined' ? globalThis : this, function (rig, unfurls) {
    // Unfurls 5 — Fail State (Dead Link Snaps in Two):
    // The bare link glides in and loads with Nook's coil just as in bloom, strains taut on the
    // flick, and snaps cleanly into its two XDS halves. They spring apart on one continuous spline,
    // hang drooped while Nook recoils promptly into a wry frown and checks left then right with
    // readable holds, then sag and tumble smoothly out past the sides as Nook blinks it off.
    const { LOOP_START, SEAM_Y, SEAM_X, SEAM_FACE, SEAM_EYE, LINK, ENTER_AT, ENTER_X } = unfurls;
    const PERIOD = 3500;
    const LOOP_END = LOOP_START + PERIOD; // 4040
    const LOOP = [LOOP_START, LOOP_END];
    const DURATION = LOOP_END + 900;      // 4940

    // The XDS link icon's subpaths split along its real joint: the left half keeps the centre bar
    // (M17 11v2H7v-2z), the right half is the detached right C. Drawn together at their intact
    // places they match rig.XDS_ICONS.link exactly.
    const LINK_LEFT_D = 'M1 12a7 7 0 0 1 7-7h2v2H8a5 5 0 1 0 0 10h2v2H8a7 7 0 0 1-7-7M17 11v2H7v-2z';
    const LINK_RIGHT_D = 'M21 12a5 5 0 0 0-5-5h-2V5h2a7 7 0 1 1 0 14h-2v-2h2a5 5 0 0 0 5-5';
    const LEFT_OX = 8.5;
    const RIGHT_OX = 18.5;

    function renderHalfLink(d, {
        cx, cy, ox = 12, oy = 12, size = LINK, angle = 0, scaleX = 1, scaleY = 1, color, halo,
    }) {
        const s = size / 22;
        const thickSw = (0.34 / s).toFixed(2);
        const haloSw = ((1.15 + 0.34) / s).toFixed(2);
        const tr = `translate(${cx.toFixed(2)} ${cy.toFixed(2)})`
            + (angle ? ` rotate(${angle.toFixed(2)})` : '')
            + ` scale(${(s * scaleX).toFixed(4)} ${(s * scaleY).toFixed(4)})`
            + ` translate(${(-ox).toFixed(2)} ${(-oy).toFixed(2)})`;
        const bgNode = halo
            ? `<path fill="${halo}" stroke="${halo}" stroke-width="${haloSw}" stroke-linejoin="round" stroke-linecap="round" d="${d}"/>`
            : '';
        return `<g transform="${tr}">${bgNode}<path fill="${color}" stroke="${color}" stroke-width="${thickSw}" stroke-linejoin="round" stroke-linecap="round" d="${d}"/></g>`;
    }

    // Loop clock p in [0..3500ms]:
    //   0..680:     the link glides in from the right and settles above the brow
    //   680..1005:  Nook coils and flicks; the link strains taut and cracks in two
    //   1005..2020: Nook recoils promptly into a wry frown, checking left then right with holds
    //   2020..2500: the halves sag and tumble smoothly out past the sides
    //   2500..3500: a slow cushioned blink shakes it off -> seam
    const CYCLE = unfurls.splines({
        bodyY: [
            [0, 'hold', ...SEAM_Y],
            [340, null, -1.88, -0.098],
            [690, null, -2.06, -0.118],
            [880, null, -2.52, -0.168],
            [1010, null, -1.52, -0.068],
            [1250, null, -2.40, -0.152],
            [1680, null, -2.45, -0.157],
            [2320, null, -2.42, -0.154],
            [2700, null, -2.20, -0.132],
            [3010, null, -1.92, -0.102],
            [3230, null, -2.06, -0.116],
            [PERIOD, 'hold', ...SEAM_Y],
        ],
        bodyX: [
            [0, 'hold', ...SEAM_X],
            [355, null, -0.10, 0.36, 1.8],
            [700, null, -0.42, -0.08, -0.4],
            [890, null, -0.52, -0.44, -2.5],
            [1020, null, -0.34, 0.60, 3.2],
            [1260, null, -0.68, -0.58, -3.5],
            [1760, null, -0.62, -0.44, -2.7],
            [2280, null, -0.42, -0.12, -0.8],
            [2700, null, -0.48, -0.14, -0.8],
            [3050, null, -0.44, -0.06, -0.4],
            [PERIOD, 'hold', ...SEAM_X],
        ],
        face: [
            [0, 'hold', ...SEAM_FACE],
            [380, null, 0.88, 0.28, 0.28, 0.40, 4, 0, 0],
            [715, null, 0.76, 0.14, 0.22, 0.42, 5, 0, 0],
            [900, null, 0.16, -0.20, -0.24, 0.28, 3, 0, 0],
            [1030, null, 0.82, 0.24, 0.56, 0.60, 7, 0.50, 0],
            [1160, null, 0.20, -0.22, 0.08, 0.04, 0, 0.18, 0.42],
            [1340, null, -0.84, -0.30, -0.54, -0.34, -5, 0, 0.86],
            [2340, null, -0.80, -0.26, -0.50, -0.32, -5, 0, 0.85],
            [2720, null, 0.14, -0.04, -0.06, 0.10, 1, 0, 0.20],
            [3060, null, 0.74, 0.12, 0.22, 0.40, 4, 0, 0],
            [PERIOD, 'hold', ...SEAM_FACE],
        ],
        eye: [
            [0, 'hold', ...SEAM_EYE],
            [145, null, 4.34, 1.32, 0.90, -0.09, 0.96],
            [310, null, 4.38, 1.50, 0.96, -0.10, 0.96],
            [525, null, 4.36, 0.70, 1.06, -0.05, 0.97],
            [690, null, 4.34, 0.44, 1.10, -0.04, 0.97],
            [865, null, 2.30, 0.28, 0.72, 0, 1.02],
            [995, null, 4.58, 0.24, 1.24, -0.08, 0.95],
            [1210, null, 3.60, -0.55, 0.88, -0.18, 0.97],
            [1410, null, 1.56, -0.98, 0.60, -0.30, 1.03],
            [1760, null, 1.58, -0.92, 0.60, -0.29, 1.03],
            [1960, null, 1.62, 1.00, 0.62, -0.26, 1.03],
            [2310, null, 1.58, 0.96, 0.60, -0.27, 1.03],
            [2580, null, 0.36, 0.28, 0.44, 0, 1.04],
            [2710, null, 0.42, 0.30, 0.46, -0.02, 1.04],
            [3050, null, 4.34, 0.82, 0.86, -0.06, 0.97],
            [PERIOD, 'hold', ...SEAM_EYE],
        ],
    });
    const END = unfurls.ending(LOOP_END, DURATION, { calm: true });

    // The intact link: glide, coil, then smooth taut strain up to SNAP.
    const SNAP = 1005;
    const CRACK_SX = 1.16;
    const CRACK_SY = 0.84;
    const LINK_PATH = rig.splineTrack([
        ...unfurls.LINK_GLIDE,
        [SNAP, { vel: [0, -0.004, 0, 0.0008, -0.0005] }, 19.3, 4.72, 0, CRACK_SX, CRACK_SY],
    ]);

    const S = LINK / 22;
    const halfX = (cx, ox, sx) => cx + (ox - 12) * S * sx;
    const L0 = halfX(19.3, LEFT_OX, CRACK_SX);
    const R0 = halfX(19.3, RIGHT_OX, CRACK_SX);
    const TUMBLE_END = 2500;

    // One spline carries both halves from the snap through the drooped hang, sag, and downward
    // peel past the Jobs panel's sides.
    const HALVES = rig.splineTrack([
        [SNAP, { vel: [-0.032, -0.006, 0.09, 0.030, -0.006, -0.12, -0.001, 0.001] }, L0, 4.72, 0, R0, 4.72, 0, CRACK_SX, CRACK_SY],
        [1195, null, 12.6, 3.88, 17, 23.8, 3.92, -23, 1, 1],
        [1490, null, 10.4, 4.92, 26, 25.0, 4.95, -33, 1, 1],
        [1920, null, 9.9, 5.26, 31, 25.4, 5.32, -39, 1, 1],
        [2170, null, 4.4, 5.78, 66, 31.0, 5.86, -76, 1, 1],
        [TUMBLE_END, 'hold', 32 - ENTER_X - 2.5, 7.15, 148, ENTER_X + 2.5, 7.30, -158, 1, 1],
    ]);

    return {
        id: 'unfurls-dead-link',
        family: 'Unfurls',
        variant: 'Fail State: Broken Link Snap',
        order: 254,
        description: 'A bare XDS chain link shudders taut and snaps cleanly into two broken halves on Nook’s unfurl flick, which tumble apart out of the frame while Nook recoils with a wry frown and blinks it off.',
        duration: DURATION,
        keyTimes: [0, 540, 1480, 1980, 2380, 2820, 3200, 4040, DURATION],
        loop: [LOOP_START, LOOP_END],
        marks: { unfurl: LOOP_START, done: LOOP_END },
        render(elapsed, colors, rig) {
            const { body, face, eye } = unfurls.poseAt(elapsed, LOOP, CYCLE, END);

            let behindItems = '';

            if (elapsed > LOOP_START && elapsed < LOOP_END) {
                const p = (elapsed - LOOP_START) % PERIOD;

                if (p > ENTER_AT && p < SNAP) {
                    behindItems += unfurls.icon(rig, 'link', colors, LINK_PATH(p), LINK);
                } else if (p >= SNAP && p < TUMBLE_END) {
                    const [lx, ly, lAng, rx, ry, rAng, sx, sy] = HALVES(p);
                    behindItems += renderHalfLink(LINK_LEFT_D, {
                        cx: lx, cy: ly, ox: LEFT_OX, angle: lAng, scaleX: sx, scaleY: sy, color: colors.text, halo: colors.bg,
                    });
                    behindItems += renderHalfLink(LINK_RIGHT_D, {
                        cx: rx, cy: ry, ox: RIGHT_OX, angle: rAng, scaleX: sx, scaleY: sy, color: colors.text, halo: colors.bg,
                    });
                }
            }

            const underlay = behindItems ? behindItems + rig.pocketMaskMarkup(body, face, colors) : '';

            return rig.composeSvg({
                colors,
                pose: { body, face, eye },
                underlay,
                shadow: null,
            });
        },
    };
});
