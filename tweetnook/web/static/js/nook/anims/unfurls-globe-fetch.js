'use strict';
(function (root, factory) {
    const node = typeof module !== 'undefined' && module.exports;
    const rig = node ? require('../rig.js') : root.NookRig;
    const unfurls = node ? require('./families/unfurls.js') : root.NookFamilies['unfurls'];
    rig.defineAnim(factory(rig, unfurls), root, node && module);
})(typeof globalThis !== 'undefined' ? globalThis : this, function (rig, unfurls) {
    // Unfurls 3 — Web Metadata Fetch (Link -> Globe -> Preview Card):
    // A bare link slides in on the left and the XDS globe rolls in on the right with an opaque
    // ocean backing. The link sends a request ping that vanishes cleanly behind the globe's rim;
    // the globe pops, pings back, and rolls off-screen. The link takes the answer with a jolt,
    // glides to the centre, pulls taut into a spine bar, and unfurls from that spine into the
    // preview card (cardsFill), which Nook catches on contact behind the brow.
    const { LOOP_START, SEAM_Y, SEAM_X, SEAM_FACE, SEAM_EYE, CARD, CARD_X, CARD_Y, ENTER_AT, ENTER_X, ENTER_LX } = unfurls;
    const PERIOD = 3600;
    const LOOP_END = LOOP_START + PERIOD; // 4140
    const LOOP = [LOOP_START, LOOP_END];
    const DURATION = LOOP_END + 900;      // 5040

    // Loop clock p in [0..3600ms]:
    //   0..590:     the link slides in on the left, the globe rolls in on the right
    //   590..1290:  request ping link -> globe; the globe pops; response ping globe -> link
    //   1290..1775: the link jolts with the answer, the globe rolls off, the link glides & pulls taut
    //   1775..2860: the card unfurls; Nook admires it; it lifts
    //   2860..3600: the card drops into the pocket -> contact catch & crescent grin -> seam
    const CYCLE = unfurls.splines({
        bodyY: [
            [0, 'hold', ...SEAM_Y],
            [420, null, -2.06, -0.116],
            [960, null, -1.92, -0.102],
            [1300, null, -2.04, -0.114],
            [1680, null, -2.20, -0.132],
            [1795, null, -1.58, -0.068],
            [1975, null, -2.06, -0.117],
            [2155, null, -1.94, -0.104],
            [2640, null, -1.98, -0.108],
            [2995, null, -1.80, -0.088],
            [3140, null, -2.56, -0.170],
            [3355, null, -1.80, -0.087],
            [3490, null, -2.06, -0.116],
            [PERIOD, 'hold', ...SEAM_Y],
        ],
        bodyX: [
            [0, 'hold', ...SEAM_X],
            [400, null, -0.78, -0.46, -2.4],
            [720, null, -0.36, 0.12, 0.7],
            [975, null, 0.10, 0.44, 2.0],
            [1150, null, 0.02, 0.36, 1.7],
            [1315, null, -0.52, -0.32, -1.7],
            [1560, null, -0.36, -0.06, -0.3],
            [1795, null, -0.42, 0.14, 0.8],
            [2120, null, -0.46, -0.14, -0.8],
            [2620, null, -0.42, 0.10, 0.5],
            [2880, null, -0.42, 0.04, 0.2],
            [3165, null, -0.46, -0.12, -0.6],
            [3415, null, -0.44, -0.16, -0.9],
            [PERIOD, 'hold', ...SEAM_X],
        ],
        face: [
            [0, 'hold', ...SEAM_FACE],
            [435, null, 0.78, -0.20, 0.26, 0.34, 4, 0, 0],
            [720, null, 0.72, 0.04, 0.24, 0.36, 4, 0, 0],
            [990, null, 0.78, 0.26, 0.42, 0.56, 6, 0.22, 0],
            [1070, null, 0.82, 0.30, 0.38, 0.58, 6, 0.08, 0],
            [1330, null, 0.78, -0.18, 0.28, 0.44, 5, 0, 0],
            [1685, null, 0.62, 0.04, 0.24, 0.40, 5, 0, 0],
            [1810, null, 1.04, 0.06, 0.58, 0.94, 11, 0.44, 0],
            [1895, null, 1.12, 0.12, 0.50, 1.00, 11, 0.16, 0],
            [2130, null, 0.96, 0.08, 0.38, 1.00, 11, 0, 0],
            [2640, null, 0.86, 0.12, 0.36, 0.94, 10, 0, 0],
            [2980, null, 1.00, 0.08, 0.52, 0.88, 9.5, 0.18, 0],
            [3155, null, 0.28, -0.10, -0.12, 1.18, 13.5, 0, 0],
            [3370, null, 0.90, 0.08, 0.36, 0.98, 10, 0, 0],
            [3500, null, 0.58, 0.12, 0.12, 0.42, 4.5, 0, 0],
            [PERIOD, 'hold', ...SEAM_FACE],
        ],
        eye: [
            [0, 'hold', ...SEAM_EYE],
            [240, null, 4.30, -1.25, 1.04, -0.12, 0.96],
            [560, null, 4.28, -0.90, 1.04, -0.10, 0.96],
            [700, null, 4.12, -0.20, 1.06, 0, 0.97],
            [870, null, 3.65, 1.42, 1.14, 0.14, 0.96],
            [960, null, 4.56, 1.30, 1.15, 0.10, 0.95],
            [1160, null, 4.36, 0.40, 1.10, 0, 0.96],
            [1290, null, 4.30, -1.20, 1.04, -0.10, 0.96],
            [1550, null, 4.26, -0.20, 1.00, -0.04, 0.96],
            [1680, null, 2.75, 0.10, 0.82, -0.02, 1.01],
            [1800, null, 4.60, 0.18, 1.26, -0.06, 0.94],
            [2100, null, 4.36, 0.22, 1.14, -0.04, 0.96],
            [2360, null, 4.22, -0.48, 1.12, -0.06, 0.97],
            [2630, null, 4.26, 0.48, 1.12, 0.04, 0.97],
            [2885, null, 4.42, 0.28, 1.26, -0.04, 0.96],
            [3090, null, -0.96, 0.16, 2.36, -0.06, 0.96],
            [3245, null, -0.84, 0.20, 2.28, -0.05, 0.96],
            [3445, null, 3.68, 0.62, 0.98, -0.05, 0.97],
            [PERIOD, 'hold', ...SEAM_EYE],
        ],
    });
    const END = unfurls.ending(LOOP_END, DURATION);

    // The link (size 7.0), perched cleanly above the left ear with ample daylight, recoils on
    // sending the request, jolts when the response arrives, glides smoothly to centre, and pulls
    // taut into a spine bar at SWAP.
    const SIZE = 7.0;
    const SWAP = 1775;
    const BAR = [1.06, 0.18];
    const BAR_CARD = unfurls.cardOver(...BAR, SIZE);
    const LINK_PATH = rig.splineTrack([
        [ENTER_AT, 'hold', ENTER_LX, 5.15, 12, 1, 1],
        [305, null, 4.6, 4.02, 4, 1, 1],
        [475, null, 10.75, 3.96, -2, 1, 1],
        [595, 'hold', 10.2, 4.04, 0, 1, 1],
        [680, null, 9.6, 4.10, -6, 1, 1],
        [820, 'hold', 10.2, 4.04, 0, 1, 1],
        [1280, 'hold', 10.2, 4.04, 0, 1, 1],
        [1345, null, 9.7, 4.36, -5, 1.08, 0.90],
        [1435, null, 10.6, 4.24, 1.5, 0.98, 1.02],
        [1675, null, 18.85, 4.80, 1.2, 1.04, 0.90],
        [SWAP, { vel: [0.001, 0, -0.008, 0, -0.006] }, CARD_X, CARD_Y, 0, ...BAR],
    ]);

    // The globe rolls in, rocks counterclockwise on the pop, and rolls off-screen.
    const GLOBE = 7.4;
    const GLOBE_X = 23.4;
    const GLOBE_END = 1560;
    const GLOBE_PATH = rig.splineTrack([
        [60, 'hold', ENTER_X + 1, 4.85, 310],
        [435, null, 24.4, 4.74, 16],
        [595, 'hold', GLOBE_X, 4.85, 0],
        [860, 'hold', GLOBE_X, 4.85, 0],
        [995, null, 23.65, 4.46, -15],
        [1135, null, 24.15, 4.78, 8],
        [GLOBE_END, 'hold', ENTER_X + 1, 4.55, 325],
    ]);

    // Pings travel behind both props; the globe's opaque bg backing occludes its hollow oceans so
    // each ping vanishes and emerges cleanly at the outer rim rather than showing inside.
    const PINGS = [
        [575, 885, [13.7, 4.04], [20.3, 4.80]],
        [1000, 1295, [20.3, 4.80], [13.7, 4.04]],
    ];
    const PING_R = 1.32;

    const UNFURL = rig.splineTrack([
        [SWAP, { vel: [-0.0003, 0.0068, -0.018] }, ...BAR_CARD, 0],
        [1930, null, 0.97, 1.075, -2.5],
        [2030, null, 1.01, 0.98, -1.8],
        [2120, 'hold', 1, 1, -2],
    ]);
    const HOVER = rig.splineTrack([
        [2120, 'hold', CARD_X, CARD_Y, -2],
        [2420, null, 18.95, 4.72, -0.6],
        [2710, null, 19.42, 4.96, 1.2],
        [2860, 'hold', 19.3, 4.58, 0],
    ]);
    const DROP = [2860, 3200];

    return {
        id: 'unfurls-globe-fetch',
        family: 'Unfurls',
        variant: 'Web Metadata Fetch (Globe)',
        order: 252,
        description: 'A bare link pings a canonical XDS globe on the web; the globe pops and pings back, rolls away, and the link glides to the centre and unfurls into a fetched preview card that drops into Nook’s pocket.',
        duration: DURATION,
        keyTimes: [0, 540, 1140, 1520, 2340, 2940, 3640, 4140, DURATION],
        loop: [LOOP_START, LOOP_END],
        marks: { unfurl: LOOP_START, done: LOOP_END },
        render(elapsed, colors, rig) {
            const { lerp, EASING } = rig;
            const { body, face, eye } = unfurls.poseAt(elapsed, LOOP, CYCLE, END);

            let behindItems = '';
            let overlay = '';

            if (elapsed > LOOP_START && elapsed < LOOP_END) {
                const p = (elapsed - LOOP_START) % PERIOD;

                for (const [t0, t1, [x0, y0], [x1, y1]] of PINGS) {
                    if (p <= t0 || p >= t1) continue;
                    const u = (p - t0) / (t1 - t0);
                    const s = EASING.smooth(u);
                    const arc = unfurls.bump(u);
                    const x = lerp(x0, x1, s);
                    const y = lerp(y0, y1, s) - 1.15 * arc;
                    const env = unfurls.bump(Math.min(u / 0.24, (1 - u) / 0.24, 0.5));
                    const r = PING_R * env;
                    if (r > 0.05) behindItems += `<circle cx="${x.toFixed(2)}" cy="${y.toFixed(2)}" r="${r.toFixed(2)}" fill="${colors.accent}"/>`;
                }

                if (p > ENTER_AT && p < SWAP) {
                    behindItems += unfurls.icon(rig, 'link', colors, LINK_PATH(p), SIZE);
                } else if (p >= SWAP && p < DROP[1]) {
                    let card;
                    if (p < 2120) {
                        const [sx, sy, angle] = UNFURL(p);
                        card = [CARD_X, CARD_Y, angle, sx, sy];
                    } else if (p < DROP[0]) {
                        card = [...HOVER(p), 1, 1];
                    } else {
                        card = unfurls.stow(body, face, HOVER(DROP[0]), (p - DROP[0]) / (DROP[1] - DROP[0]));
                    }
                    behindItems += unfurls.icon(rig, 'cardsFill', colors, card, CARD);
                }

                // The globe with an opaque bg disc filling its oceans so pings never show inside.
                if (p > 60 && p < GLOBE_END) {
                    const [cx, cy, angle] = GLOBE_PATH(p);
                    const pop = unfurls.bump((p - 865) / 260);
                    const gSize = GLOBE * (1 + 0.11 * pop);
                    const oceanR = gSize * 0.48;
                    behindItems += `<circle cx="${cx.toFixed(2)}" cy="${cy.toFixed(2)}" r="${oceanR.toFixed(2)}" fill="${colors.bg}"/>`;
                    behindItems += unfurls.icon(rig, 'globe', colors, [cx, cy, angle], gSize);
                }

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
