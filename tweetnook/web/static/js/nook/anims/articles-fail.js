'use strict';
(function (root, factory) {
    const node = typeof module !== 'undefined' && module.exports;
    const rig = node ? require('../rig.js') : root.NookRig;
    const articles = node ? require('./families/articles.js') : root.NookFamilies['articles'];
    rig.defineAnim(factory(rig, articles), root, node && module);
})(typeof globalThis !== 'undefined' ? globalThis : this, function (rig, articles) {
    // Articles 5 — Fail State (Stub Refuses to Expand / Missing Article):
    // The preview stub arrives as in the unroll and Nook flicks to unroll it, but it only strains
    // taller, wobbles and flops lopsided. Nook droops into a wry frown with a sweat drop, then a
    // head flick shoos the dud off to the left, out of the frame, and Nook blinks back to the seam.
    const { LOOP_START, SEAM_Y, SEAM_X, SEAM_FACE, SEAM_EYE, STUB } = articles;
    const PERIOD = 3400;
    const LOOP_END = LOOP_START + PERIOD; // 3940
    const LOOP = [LOOP_START, LOOP_END];
    const DURATION = LOOP_END + 900;      // 4840

    // Loop clock p in [0..3400ms]:
    //   0..700:     the stub glides in from the right, as in the unroll
    //   700..1620:  Nook coils and flicks; the stub strains taller, wobbles and flops
    //   1620..2440: a deflated wry frown, ear droop and sweat drop
    //   2440..3400: a head flick shoos the dud off left -> blink -> seam
    const CYCLE = articles.splines({
        bodyY: [
            [0, 'hold', ...SEAM_Y],
            [340, null, -1.90, -0.100],
            [690, null, -2.06, -0.118],
            [880, 'launch', -2.50, -0.165],
            [1010, null, -1.56, -0.072],
            [1290, null, -1.98, -0.108],
            [1580, null, -2.44, -0.155],
            [2170, null, -2.46, -0.158],
            [2360, null, -2.24, -0.135],
            [2530, null, -1.74, -0.084],
            [2880, null, -2.12, -0.122],
            [3120, null, -1.96, -0.106],
            [PERIOD, 'hold', ...SEAM_Y],
        ],
        bodyX: [
            [0, 'hold', ...SEAM_X],
            [360, null, -0.12, 0.36, 1.8],
            [700, null, -0.45, -0.10, -0.5],
            [890, null, -0.52, -0.42, -2.4],
            [1030, null, -0.36, 0.58, 3.0],
            [1300, null, -0.48, 0.08, 0.4],
            [1590, null, -0.58, -0.36, -2.6],
            [2180, null, -0.60, -0.38, -2.8],
            [2370, null, -0.22, 0.58, 3.0],
            [2545, null, -0.95, -1.00, -5.4],
            [2890, null, -0.62, -0.28, -1.5],
            [3130, null, -0.50, -0.10, -0.5],
            [PERIOD, 'hold', ...SEAM_X],
        ],
        face: [
            [0, 'hold', ...SEAM_FACE],
            [380, null, 0.88, 0.28, 0.30, 0.38, 4, 0, 0],
            [715, null, 0.74, 0.14, 0.22, 0.42, 5, 0, 0],
            [905, null, 0.16, -0.18, -0.24, 0.30, 3, 0, 0],
            [1040, null, 1.20, 0.22, 0.58, 0.62, 7, 0.48, 0],
            [1320, null, 0.48, 0.02, 0.04, 0.12, 1, 0, 0.15],
            [1600, null, -0.82, -0.28, -0.54, -0.32, -5, 0, 0.84],
            [2190, null, -0.86, -0.30, -0.56, -0.35, -5, 0, 0.86],
            [2385, null, -0.48, 0.10, -0.34, -0.20, -3, 0, 0.66],
            [2565, null, 0.32, -0.42, -0.20, -0.08, -1, 0.42, 0.45],
            [2910, null, 0.24, -0.05, -0.02, 0.12, 1, 0, 0.12],
            [3150, null, 0.68, 0.10, 0.20, 0.36, 4, 0, 0],
            [PERIOD, 'hold', ...SEAM_FACE],
        ],
        eye: [
            [0, 'hold', ...SEAM_EYE],
            [330, null, 4.36, 1.50, 0.95, -0.10, 0.96],
            [560, null, 4.34, 0.80, 1.05, -0.06, 0.97],
            [700, null, 4.32, 0.48, 1.10, -0.04, 0.97],
            [870, null, 2.40, 0.32, 0.72, 0, 1.02],
            [1020, null, 4.54, 0.26, 1.22, -0.08, 0.95],
            [1300, null, 4.02, 0.18, 1.06, -0.16, 0.98],
            [1580, null, 1.48, 0.08, 0.56, -0.34, 1.03],
            [2160, null, 1.42, 0.05, 0.52, -0.36, 1.03],
            [2360, null, 2.15, 0.35, 0.66, -0.18, 1.01],
            [2530, null, 3.40, -1.28, 0.98, -0.22, 0.97],
            [2730, null, 3.10, -1.45, 0.90, -0.15, 0.98],
            [2885, null, 0.65, -0.25, 0.48, 0, 1.03],
            [3125, null, 4.32, 0.78, 0.84, -0.06, 0.97],
            [PERIOD, 'hold', ...SEAM_EYE],
        ],
    });
    const END = articles.ending(LOOP_END, DURATION, { calm: true });

    // The stub: [cx, cy, angle, scaleX, scaleY]. After the shared glide and coil it strains taller,
    // wobbles, flops lopsided and lies there, sagging a little, until the head flick sends it off
    // past the left edge of the Jobs panel's clip.
    const STUB_PATH = rig.splineTrack([
        ...articles.STUB_GLIDE,
        [1060, null, 19.4, 4.05, 4, 0.86, 1.22],
        [1160, null, 19.5, 4.15, 6, 0.88, 1.20],
        [1280, null, 20.1, 4.55, 14, 0.95, 1.05],
        [1390, null, 18.9, 5.05, -12, 1.05, 0.88],
        [1490, null, 19.7, 5.45, 2, 1.12, 0.78],
        [1620, 'hold', 19.4, 5.75, -14, 1.16, 0.72],
        [2440, 'hold', 19.4, 5.80, -14.5, 1.17, 0.71],
        [2570, null, 13.2, 3.95, -36, 1.06, 0.86],
        [2800, 'hold', -10.5, 4.6, -100, 0.96, 0.96],
    ]);
    const GONE = 2800;

    return {
        id: 'articles-fail',
        family: 'Articles',
        variant: 'Fail State: Dud Stub & Shoo',
        order: 244,
        description: 'A preview stub resists Nook’s unroll flick — stretching weakly, wobbling, and flopping flat. Nook droops into a wry frown with a sweat drop, shoos the dud off-left, and resets.',
        duration: DURATION,
        keyTimes: [0, 540, 1140, 2240, 2660, 3060, 3440, 3940, DURATION],
        loop: [LOOP_START, LOOP_END],
        marks: { read: LOOP_START, done: LOOP_END },
        render(elapsed, colors, rig) {
            const { clamp, lerp, EASING } = rig;
            const { body, face, eye } = articles.poseAt(elapsed, LOOP, CYCLE, END);

            let behindItems = '';
            let overlay = '';

            if (elapsed > LOOP_START && elapsed < LOOP_END) {
                const p = (elapsed - LOOP_START) % PERIOD;

                if (p > 0 && p < GONE) behindItems += articles.icon(rig, 'post', colors, STUB_PATH(p), STUB);

                // Shoo streaks trailing the dud, in the open sky it has just left.
                if (p > 2530 && p < 2790) {
                    const streaks = rig.streakLines({
                        points: [[21.0, 4.0, 1.0], [22.0, 6.2, 0.82]],
                        angle: 90,
                        length: 4.4,
                    });
                    overlay += rig.actionLines({
                        lines: streaks, elapsed: p, start: 2530, end: 2790, colors, opacity: 0.85, stagger: 20,
                    });
                }

                // A sweat drop in the open sky upper right during the frown.
                if (p > 1660 && p < 2260) {
                    const u = (p - 1660) / 600;
                    const op = u < 0.2 ? u / 0.2 : (u > 0.75 ? (1 - u) / 0.25 : 1);
                    overlay += rig.dropletMarkup({
                        cx: 26.8,
                        cy: lerp(4.4, 6.8, EASING.in(u)),
                        size: 2.8,
                        angle: 12,
                        color: colors.accent,
                        halo: colors.bg,
                        opacity: clamp(op, 0, 1),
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
