'use strict';
(function (root, factory) {
    const node = typeof module !== 'undefined' && module.exports;
    const rig = node ? require('../rig.js') : root.NookRig;
    const unfurls = node ? require('./families/unfurls.js') : root.NookFamilies['unfurls'];
    rig.defineAnim(factory(rig, unfurls), root, node && module);
})(typeof globalThis !== 'undefined' ? globalThis : this, function (rig, unfurls) {
    // Unfurls 2 — Redirect Chain Hop & Unfurl:
    // t.co -> redirect -> final page. A tilted link tumbles in from the left and perches above
    // Nook's ear, which flattens out of its way. It hops across the sky to the right (redirect
    // one; Nook whips its gaze after it), then arcs back to the centre (redirect two), landing
    // level at 360°; the landing pulls it taut into a spine bar and the news card (newsCard)
    // springs open from that spine. Nook admires it, rises to meet the drop, and catches it.
    const { LOOP_START, SEAM_Y, SEAM_X, SEAM_FACE, SEAM_EYE, CARD, CARD_X, CARD_Y, ENTER_AT, ENTER_LX } = unfurls;
    const PERIOD = 3700;
    const LOOP_END = LOOP_START + PERIOD; // 4240
    const LOOP = [LOOP_START, LOOP_END];
    const DURATION = LOOP_END + 900;      // 5140

    // Loop clock p in [0..3700ms]:
    //   0..590:     the link tumbles in from the left and perches above the ear -> Nook glances left
    //   590..1160:  redirect one: it hops across to the right -> Nook whips right
    //   1160..1650: redirect two: it hops back to the centre, lands level and pulls taut
    //   1650..2000: the news card unfurls from the taut spine
    //   2000..2800: Nook admires the card; the card lifts
    //   2800..3700: the card drops into the pocket -> contact catch & crescent grin -> seam
    const CYCLE = unfurls.splines({
        bodyY: [
            [0, 'hold', ...SEAM_Y],
            [430, null, -1.96, -0.104],
            [635, null, -2.10, -0.118],
            [1060, null, -1.86, -0.092],
            [1260, null, -2.04, -0.114],
            [1555, null, -2.18, -0.130],
            [1685, null, -1.56, -0.066],
            [1870, null, -2.06, -0.117],
            [2060, null, -1.94, -0.104],
            [2580, null, -1.98, -0.108],
            [2940, null, -1.80, -0.088],
            [3085, null, -2.56, -0.170],
            [3330, null, -1.80, -0.087],
            [3520, null, -2.08, -0.118],
            [PERIOD, 'hold', ...SEAM_Y],
        ],
        bodyX: [
            [0, 'hold', ...SEAM_X],
            [440, null, -1.10, -0.78, -4.2],
            [660, null, -1.00, -0.62, -3.3],
            [860, null, -0.84, -0.46, -2.4],
            [1085, null, 0.56, 1.00, 5.0],
            [1255, null, 0.36, 0.72, 3.6],
            [1590, null, -0.42, -0.18, -1.1],
            [1700, null, -0.34, 0.10, 0.6],
            [2010, null, -0.46, -0.14, -0.8],
            [2560, null, -0.42, 0.12, 0.6],
            [2840, null, -0.42, 0.04, 0.2],
            [3110, null, -0.46, -0.12, -0.6],
            [3410, null, -0.44, -0.16, -0.9],
            [PERIOD, 'hold', ...SEAM_X],
        ],
        face: [
            [0, 'hold', ...SEAM_FACE],
            [200, null, 0.74, -0.24, 0.28, 0.30, 3, 0, 0],
            [425, null, -0.34, -0.42, 0.14, 0.28, 3, 0.30, 0],
            [570, null, -0.26, -0.40, 0.16, 0.30, 3, 0, 0],
            [790, null, 0.72, -0.08, 0.26, 0.36, 4, 0, 0],
            [1100, null, 1.12, 0.42, 0.42, 0.46, 5, 0.46, 0],
            [1185, null, 1.20, 0.50, 0.40, 0.48, 5, 0.18, 0],
            [1320, null, 0.88, 0.30, 0.32, 0.48, 5, 0, 0],
            [1575, null, 0.66, 0.08, 0.20, 0.40, 5, 0, 0],
            [1705, null, 1.04, 0.06, 0.58, 0.94, 11, 0.48, 0],
            [1790, null, 1.12, 0.12, 0.50, 1.00, 11, 0.18, 0],
            [2010, null, 0.96, 0.08, 0.38, 1.04, 11, 0, 0],
            [2580, null, 0.88, 0.12, 0.36, 0.96, 10, 0, 0],
            [2925, null, 1.00, 0.08, 0.52, 0.90, 9.5, 0.18, 0],
            [3100, null, 0.28, -0.10, -0.12, 1.18, 13.5, 0, 0],
            [3345, null, 0.92, 0.08, 0.36, 0.98, 10, 0, 0],
            [3530, null, 0.58, 0.12, 0.12, 0.42, 4.5, 0, 0],
            [PERIOD, 'hold', ...SEAM_FACE],
        ],
        eye: [
            [0, 'hold', ...SEAM_EYE],
            [250, null, 4.38, -1.50, 1.08, -0.17, 0.95],
            [480, null, 3.55, -1.62, 1.00, -0.18, 0.96],
            [640, null, 4.30, -1.48, 1.04, -0.15, 0.96],
            [820, null, 4.36, 0.10, 1.10, 0, 0.96],
            [1025, null, 4.42, 1.65, 1.14, 0.18, 0.95],
            [1250, null, 4.32, 1.52, 1.06, 0.15, 0.96],
            [1400, null, 4.34, 0.80, 1.10, 0.06, 0.96],
            [1565, null, 3.10, 0.22, 0.86, -0.02, 1.00],
            [1695, null, 4.62, 0.20, 1.26, -0.06, 0.94],
            [1990, null, 4.36, 0.24, 1.16, -0.04, 0.96],
            [2240, null, 4.24, -0.52, 1.12, -0.06, 0.97],
            [2560, null, 4.26, 0.54, 1.12, 0.04, 0.97],
            [2825, null, 4.42, 0.28, 1.26, -0.04, 0.96],
            [3035, null, -0.96, 0.16, 2.36, -0.06, 0.96],
            [3200, null, -0.84, 0.20, 2.28, -0.05, 0.96],
            [3435, null, 3.68, 0.62, 0.98, -0.05, 0.97],
            [PERIOD, 'hold', ...SEAM_EYE],
        ],
    });
    const END = unfurls.ending(LOOP_END, DURATION);

    // The hopping link (size 6.8) on splines so every bounce, landing squash, takeoff stretch and
    // half-somersault (-215 -> -35 -> 145 -> 360) carries smoothly through one continuous angle.
    const SIZE = 6.8;
    const SWAP = 1650;
    const BAR = [1.06, 0.18];
    const BAR_CARD = unfurls.cardOver(...BAR, SIZE, 0.90);

    const LINK_X_ANG = rig.splineTrack([
        [ENTER_AT, 'hold', ENTER_LX, -215],
        [475, 'hold', 11.2, -35],
        [585, 'hold', 11.35, -33],
        [1045, 'hold', 24.1, 145],
        [1155, 'hold', 23.9, 148],
        [1565, 'hold', CARD_X, 360],
        [SWAP, 'hold', CARD_X, 360],
    ]);
    const LINK_Y = rig.splineTrack([
        [ENTER_AT, 'hold', 5.25],
        [255, null, 3.98],
        [475, null, 4.38],
        [530, null, 4.68],
        [585, null, 4.34],
        [815, null, 3.94],
        [1045, null, 5.05],
        [1100, null, 5.38],
        [1155, null, 5.00],
        [1365, null, 3.95],
        [SWAP, { vel: [0.002] }, CARD_Y],
    ]);
    const LINK_SCALE = rig.splineTrack([
        [ENTER_AT, 'hold', 1, 1],
        [455, 'hold', 1, 1],
        [530, null, 1.15, 0.82],
        [635, null, 0.92, 1.10],
        [780, 'hold', 1, 1],
        [1025, 'hold', 1, 1],
        [1100, null, 1.15, 0.82],
        [1205, null, 0.92, 1.10],
        [1350, 'hold', 1, 1],
        [1485, 'hold', 1, 1],
        [SWAP, { vel: [-0.0002, -0.005] }, ...BAR],
    ]);
    function linkAt(p) {
        const [cx, angle] = LINK_X_ANG(p);
        const [cy] = LINK_Y(p);
        const [sx, sy] = LINK_SCALE(p);
        return [cx, cy, angle, sx, sy];
    }

    const UNFURL = rig.splineTrack([
        [SWAP, { vel: [-0.0003, 0.0068, 0.018] }, ...BAR_CARD, 0],
        [1810, null, 0.97, 1.075, 2.5],
        [1910, null, 1.01, 0.98, 1.6],
        [2000, 'hold', 1, 1, 2],
    ]);
    const HOVER = rig.splineTrack([
        [2000, 'hold', CARD_X, CARD_Y, 2],
        [2330, null, 19.45, 4.72, 0.6],
        [2650, null, 19.02, 4.96, -1.2],
        [2800, 'hold', 19.1, 4.58, 0],
    ]);
    const DROP = [2800, 3140];

    return {
        id: 'unfurls-redirect',
        family: 'Unfurls',
        variant: 'Redirect Hop & Unfurl',
        order: 251,
        description: 'A tilted URL link bounces across two redirect hops with crisp landing squashes while Nook whips its gaze left and right to track it, then lands level and unfurls into a canonical XDS news card.',
        duration: DURATION,
        keyTimes: [0, 540, 1040, 2560, 2940, 3585, 3880, 4240, DURATION],
        loop: [LOOP_START, LOOP_END],
        marks: { unfurl: LOOP_START, done: LOOP_END },
        render(elapsed, colors, rig) {
            const { body, face, eye } = unfurls.poseAt(elapsed, LOOP, CYCLE, END);

            let behindItems = '';
            let overlay = '';

            if (elapsed > LOOP_START && elapsed < LOOP_END) {
                const p = (elapsed - LOOP_START) % PERIOD;

                if (p > ENTER_AT && p < SWAP) {
                    behindItems += unfurls.icon(rig, 'link', colors, linkAt(p), SIZE);
                } else if (p >= SWAP && p < DROP[1]) {
                    let card;
                    if (p < 2000) {
                        const [sx, sy, angle] = UNFURL(p);
                        card = [CARD_X, CARD_Y, angle, sx, sy];
                    } else if (p < DROP[0]) {
                        card = [...HOVER(p), 1, 1];
                    } else {
                        card = unfurls.stow(body, face, HOVER(DROP[0]), (p - DROP[0]) / (DROP[1] - DROP[0]), { angle: 5 });
                    }
                    behindItems += unfurls.icon(rig, 'newsCard', colors, card, CARD);
                }

                // Arrival rays out to either side of the unfurling card, clear of it, the ear and
                // the tile's corner.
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
