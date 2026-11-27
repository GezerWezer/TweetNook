'use strict';
(function (root, factory) {
    const node = typeof module !== 'undefined' && module.exports;
    const rig = node ? require('../rig.js') : root.NookRig;
    const articles = node ? require('./families/articles.js') : root.NookFamilies['articles'];
    rig.defineAnim(factory(rig, articles), root, node && module);
})(typeof globalThis !== 'undefined' ? globalThis : this, function (rig, articles) {
    // Articles 4 — Wait Filler (Adaptive Pacing / Rate-Limit Pause):
    // Truthful waiting state: no fake article arrives while TweetDetail pacing cools down.
    // Nook leans eagerly right to check the horizon, lets out a drooped-ear blink and sigh, taps
    // its planted foot 1-2-3 (each strike lands, and the body and ear answer it), and perks back
    // onto the shared seam.
    const { LOOP_START, SEAM_Y, SEAM_X, SEAM_FACE, SEAM_EYE } = articles;
    const PERIOD = 2700;
    const LOOP_END = LOOP_START + PERIOD; // 3240
    const LOOP = [LOOP_START, LOOP_END];
    const DURATION = LOOP_END + 900;      // 4140

    // Loop clock p in [0..2700ms]:
    //   0..650:     an eager lean right, peeking at the empty sky
    //   650..1340:  a disappointed slump with a drooped ear and a slow blink
    //   1340..2220: a 1-2-3 foot tap
    //   2220..2700: the ear perks back up onto the seam
    const CYCLE = articles.splines({
        bodyY: [
            [0, 'hold', ...SEAM_Y],
            [400, null, -1.82, -0.090],
            [650, null, -1.88, -0.096],
            [1020, null, -2.38, -0.145],
            [1340, null, -2.16, -0.126],
            [1495, null, -1.98, -0.106],
            [1630, 'land', -2.26, -0.136],
            [1780, null, -1.96, -0.104],
            [1915, 'land', -2.26, -0.136],
            [2065, null, -1.94, -0.102],
            [2220, 'land', -2.18, -0.128],
            [PERIOD, 'hold', ...SEAM_Y],
        ],
        bodyX: [
            [0, 'hold', ...SEAM_X],
            [410, null, 0.52, 0.86, 4.2],
            [660, null, 0.44, 0.74, 3.6],
            [1030, null, -0.62, -0.28, -1.6],
            [1340, null, -0.54, -0.20, -1.1],
            [1500, null, -0.48, -0.06, -0.3],
            [1635, null, -0.54, -0.22, -1.3],
            [1785, null, -0.48, -0.04, -0.2],
            [1920, null, -0.54, -0.22, -1.3],
            [2070, null, -0.46, 0.00, 0.0],
            [2225, null, -0.52, -0.18, -1.0],
            [PERIOD, 'hold', ...SEAM_X],
        ],
        face: [
            [0, 'hold', ...SEAM_FACE],
            [425, null, 1.18, 0.42, 0.52, 0.30, 3, 0, 0],
            [675, null, 1.02, 0.36, 0.44, 0.25, 2, 0, 0],
            [1050, null, -0.48, -0.18, -0.26, 0.04, 0, 0, 0.14],
            [1340, null, -0.12, -0.10, -0.12, 0.10, 1, 0, 0.06],
            [1485, null, 0.28, -0.02, 0.04, 0.18, 2, 1.85, 0],
            [1630, 'land', -0.16, -0.12, -0.14, 0.08, 1, 0, 0.05],
            [1770, null, 0.36, 0.00, 0.08, 0.20, 2, 1.88, 0],
            [1915, 'land', -0.14, -0.12, -0.14, 0.08, 1, 0, 0.04],
            [2055, null, 0.44, 0.04, 0.12, 0.24, 3, 1.92, 0],
            [2220, 'land', 0.26, 0.04, 0.06, 0.20, 2, 0, 0],
            [PERIOD, 'hold', ...SEAM_FACE],
        ],
        eye: [
            [0, 'hold', ...SEAM_EYE],
            [395, null, 4.44, 1.72, 1.00, -0.10, 0.96],
            [655, null, 4.34, 1.66, 0.96, -0.08, 0.96],
            [930, null, 0.32, 0.40, 0.30, 0, 1.04],
            [1140, null, 0.32, 0.30, 0.30, 0, 1.04],
            [1345, null, 3.40, -0.75, 0.90, 0.10, 0.98],
            [1765, null, 3.35, 0.35, 1.08, -0.04, 0.98],
            [2140, null, 3.85, 0.88, 0.92, -0.05, 0.97],
            [PERIOD, 'hold', ...SEAM_EYE],
        ],
    });
    const END = articles.ending(LOOP_END, DURATION, { calm: true });

    return {
        id: 'articles-rate-limit',
        family: 'Articles',
        variant: 'Wait Filler: Pacing Foot-Tap',
        order: 243,
        description: 'Truthful rate-limit pause: no fake article arrives while pacing cools down. Nook leans right to peek, lets out a drooped-ear blink, taps its foot 1-2-3 with rhythm, and perks back ready.',
        duration: DURATION,
        keyTimes: [0, 540, 960, 1520, 2025, 2310, 2595, 3240, DURATION],
        loop: [LOOP_START, LOOP_END],
        marks: { wait: LOOP_START, done: LOOP_END },
        render(elapsed, colors, rig) {
            const { body, face, eye } = articles.poseAt(elapsed, LOOP, CYCLE, END);

            return rig.composeSvg({
                colors,
                pose: { body, face, eye },
                shadow: null,
            });
        },
    };
});
