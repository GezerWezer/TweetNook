'use strict';
(function (root, factory) {
    const node = typeof module !== 'undefined' && module.exports;
    const rig = node ? require('../rig.js') : root.NookRig;
    const unfurls = node ? require('./families/unfurls.js') : root.NookFamilies['unfurls'];
    rig.defineAnim(factory(rig, unfurls), root, node && module);
})(typeof globalThis !== 'undefined' ? globalThis : this, function (rig, unfurls) {
    // Unfurls 1 — Link to Card Unfurl (Core Loop):
    // A bare XDS chain link glides into the sky above Nook's crouch and settles. Nook coils, and
    // the link loads with it; Nook flicks, yanking the link taut into a thin spine bar, and on
    // peak yank the preview card (cardsFill) springs open from that spine. Nook admires it left
    // to right, rises expectantly to meet the drop, catches it on contact behind the brow
    // (pocketMaskMarkup), and holds a warm crescent grin.
    const { LOOP_START, SEAM_Y, SEAM_X, SEAM_FACE, SEAM_EYE, LINK, CARD, CARD_X, CARD_Y, ENTER_AT } = unfurls;
    const PERIOD = 3400;
    const LOOP_END = LOOP_START + PERIOD; // 3940
    const LOOP = [LOOP_START, LOOP_END];
    const DURATION = LOOP_END + 900;      // 4840

    // Loop clock p in [0..3400ms]:
    //   0..680:     the link glides in from the right and settles above the brow; Nook tracks it
    //   680..1350:  Nook coils, flicks the link taut, and the card blooms open out of the spine
    //   1350..2360: Nook admires the card, reading it left to right
    //   2360..3400: the card lifts, drops into the pocket -> contact catch & crescent grin -> seam
    const CYCLE = unfurls.splines({
        bodyY: [
            [0, 'hold', ...SEAM_Y],
            [340, null, -1.88, -0.098],
            [690, null, -2.06, -0.118],
            [880, null, -2.52, -0.168],
            [1005, null, -1.48, -0.064],
            [1190, null, -2.10, -0.121],
            [1410, null, -1.95, -0.105],
            [1830, null, -1.88, -0.097],
            [2300, null, -2.00, -0.110],
            [2635, null, -1.80, -0.088],
            [2785, null, -2.56, -0.170],
            [3030, null, -1.80, -0.087],
            [3220, null, -2.08, -0.118],
            [PERIOD, 'hold', ...SEAM_Y],
        ],
        bodyX: [
            [0, 'hold', ...SEAM_X],
            [355, null, -0.10, 0.36, 1.8],
            [700, null, -0.42, -0.08, -0.4],
            [890, null, -0.52, -0.44, -2.5],
            [1015, null, -0.30, 0.62, 3.3],
            [1230, null, -0.48, -0.20, -1.1],
            [1820, null, -0.58, -0.38, -2.1],
            [2250, null, -0.36, 0.20, 1.0],
            [2540, null, -0.42, 0.05, 0.25],
            [2810, null, -0.46, -0.12, -0.6],
            [3110, null, -0.44, -0.16, -0.9],
            [PERIOD, 'hold', ...SEAM_X],
        ],
        face: [
            [0, 'hold', ...SEAM_FACE],
            [380, null, 0.88, 0.28, 0.28, 0.40, 4, 0, 0],
            [715, null, 0.76, 0.14, 0.22, 0.42, 5, 0, 0],
            [900, null, 0.16, -0.20, -0.24, 0.28, 3, 0, 0],
            [1030, null, 0.98, 0.22, 0.58, 0.80, 9, 0.52, 0],
            [1115, null, 1.08, 0.30, 0.50, 0.90, 10, 0.18, 0],
            [1270, null, 0.86, 0.10, 0.34, 0.98, 11, 0, 0],
            [1430, null, 0.96, 0.12, 0.38, 1.00, 11, 0, 0],
            [1850, null, 0.84, -0.08, 0.28, 0.94, 10, 0, 0],
            [2260, null, 0.92, 0.16, 0.36, 1.02, 11, 0, 0],
            [2620, null, 1.00, 0.08, 0.52, 0.90, 9.5, 0.18, 0],
            [2800, null, 0.28, -0.10, -0.12, 1.18, 13.5, 0, 0],
            [3045, null, 0.92, 0.08, 0.36, 0.98, 10, 0, 0],
            [3230, null, 0.58, 0.12, 0.12, 0.42, 4.5, 0, 0],
            [PERIOD, 'hold', ...SEAM_FACE],
        ],
        eye: [
            [0, 'hold', ...SEAM_EYE],
            [145, null, 4.34, 1.32, 0.90, -0.09, 0.96],
            [310, null, 4.38, 1.50, 0.96, -0.10, 0.96],
            [525, null, 4.36, 0.70, 1.06, -0.05, 0.97],
            [690, null, 4.34, 0.44, 1.10, -0.04, 0.97],
            [865, null, 2.30, 0.28, 0.72, 0, 1.02],
            [995, null, 4.58, 0.24, 1.20, -0.08, 0.94],
            [1210, null, 4.40, -0.22, 1.16, -0.06, 0.96],
            [1460, null, 4.24, -0.64, 1.14, -0.08, 0.97],
            [2190, null, 4.20, 0.64, 1.10, 0.07, 0.97],
            [2525, null, 4.42, 0.28, 1.26, -0.04, 0.96],
            [2735, null, -0.96, 0.16, 2.36, -0.06, 0.96],
            [2900, null, -0.84, 0.20, 2.28, -0.05, 0.96],
            [3135, null, 3.68, 0.62, 0.98, -0.05, 0.97],
            [PERIOD, 'hold', ...SEAM_EYE],
        ],
    });
    const END = unfurls.ending(LOOP_END, DURATION);

    // The link: the shared glide and coil, then the flick yanks it smoothly into a thin spine bar
    // on the card's centre line. At SWAP, the opaque card springs open from that exact spine.
    const SWAP = 990;
    const BAR = [1.05, 0.18];
    const LINK_PATH = rig.splineTrack([
        ...unfurls.LINK_GLIDE,
        [SWAP, { vel: [0, -0.003, 0, -0.0002, -0.0055] }, CARD_X, CARD_Y, 0, ...BAR],
    ]);
    const BAR_CARD = unfurls.cardOver(...BAR);
    // The card unfurls continuously from the bar's footprint: [scaleX, scaleY, angle].
    const UNFURL = rig.splineTrack([
        [SWAP, { vel: [-0.0003, 0.0068, -0.018] }, ...BAR_CARD, 0],
        [1150, null, 0.97, 1.075, -2.5],
        [1255, null, 1.01, 0.98, -1.8],
        [1350, 'hold', 1, 1, -2],
    ]);
    // Hanging and admired: [cx, cy, angle]; gentle dip, then smooth lift before the drop.
    const HOVER = rig.splineTrack([
        [1350, 'hold', CARD_X, CARD_Y, -2],
        [1760, null, 18.95, 4.70, -0.8],
        [2180, null, 19.44, 4.80, 2.1],
        [2350, null, 19.34, 4.98, 1.2],
        [2500, 'hold', 19.3, 4.58, 0],
    ]);
    const DROP = [2500, 2840];

    return {
        id: 'unfurls-bloom',
        family: 'Unfurls',
        variant: 'Link → Card Unfurl',
        order: 250,
        description: 'A bare XDS chain link glides cleanly above Nook, snaps taut on an energetic flick, unfurls into a rich link preview card, and tucks full-size behind Nook’s brow.',
        duration: DURATION,
        keyTimes: [0, 540, 1140, 2000, 2600, 3285, 3580, 3940, DURATION],
        loop: [LOOP_START, LOOP_END],
        marks: { unfurl: LOOP_START, done: LOOP_END },
        variants: ['unfurls-bloom', 'unfurls-redirect', 'unfurls-globe-fetch'],
        render(elapsed, colors, rig) {
            const { body, face, eye } = unfurls.poseAt(elapsed, LOOP, CYCLE, END);

            let behindItems = '';
            let overlay = '';

            if (elapsed > LOOP_START && elapsed < LOOP_END) {
                const p = (elapsed - LOOP_START) % PERIOD;

                if (p > ENTER_AT && p < SWAP) {
                    behindItems += unfurls.icon(rig, 'link', colors, LINK_PATH(p), LINK);
                } else if (p >= SWAP && p < DROP[1]) {
                    let card;
                    if (p < 1350) {
                        const [sx, sy, angle] = UNFURL(p);
                        card = [CARD_X, CARD_Y, angle, sx, sy];
                    } else if (p < DROP[0]) {
                        card = [...HOVER(p), 1, 1];
                    } else {
                        card = unfurls.stow(body, face, HOVER(DROP[0]), (p - DROP[0]) / (DROP[1] - DROP[0]));
                    }
                    behindItems += unfurls.icon(rig, 'cardsFill', colors, card, CARD);
                }

                // Pop rays out to either side of the unfurling card: clear of its full width and
                // its overshoot, above the perked ear on the left and inside the tile's corner.
                if (p > SWAP + 15 && p < SWAP + 275) {
                    const rays = rig.burstLines({ cx: CARD_X, cy: 2.9, r0: 6.0, r1: 8.0, angles: [-98, -80, 80, 98] });
                    overlay += rig.actionLines({
                        lines: rays, elapsed: p, start: SWAP + 15, end: SWAP + 275, colors, opacity: 0.9, stagger: 16,
                    });
                }
            }

            const underlay = behindItems ? behindItems + rig.pocketMaskMarkup(body, face, colors) : '';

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
