'use strict';
(function (root, factory) {
    const node = typeof module !== 'undefined' && module.exports;
    const rig = node ? require('../rig.js') : root.NookRig;
    const articles = node ? require('./families/articles.js') : root.NookFamilies['articles'];
    rig.defineAnim(factory(rig, articles), root, node && module);
})(typeof globalThis !== 'undefined' ? globalThis : this, function (rig, articles) {
    // Articles 2 — Absorbed Long-Read:
    // A full article glides into the sky above Nook's crouch. Nook leans into two deliberate
    // left-to-right reading lines; between them a carriage-return blink sweeps the eye back as the
    // page scrolls up a line. At a standout passage Nook winds down, then perks up with an ear pop
    // and a sparkle while the page jumps, and finally stows it in its pocket with a catch squash.
    const { LOOP_START, SEAM_Y, SEAM_X, SEAM_FACE, SEAM_EYE, ARTICLE, ENTER_X } = articles;
    const PERIOD = 3700;
    const LOOP_END = LOOP_START + PERIOD; // 4240
    const LOOP = [LOOP_START, LOOP_END];
    const DURATION = LOOP_END + 900;      // 5140

    // Loop clock p in [0..3700ms]:
    //   0..650:     the article glides in from the right and settles above the brow
    //   650..1780:  line 1, a carriage-return blink and scroll bump, line 2
    //   1780..2700: a wind-down, then "ooh, a good part!": ear pop, page jump and a sparkle
    //   2700..3700: the page lifts, drops into the pocket -> catch squash -> seam
    const CYCLE = articles.splines({
        bodyY: [
            [0, 'hold', ...SEAM_Y],
            [330, null, -1.94, -0.104],
            [640, null, -2.10, -0.120],
            [1090, null, -2.06, -0.116],
            [1170, null, -2.18, -0.128],
            [1300, null, -2.08, -0.118],
            [1780, null, -2.10, -0.120],
            [1945, 'launch', -2.36, -0.148],
            [2110, null, -1.94, -0.106],
            [2330, null, -2.00, -0.112],
            [2560, null, -1.90, -0.101],
            [2710, null, -2.02, -0.116],
            [2850, null, -1.88, -0.098],
            [3000, 'hit', -2.15, -0.130],
            [3095, null, -2.56, -0.172],
            [3350, null, -1.80, -0.086],
            [3530, null, -2.10, -0.120],
            [PERIOD, 'hold', ...SEAM_Y],
        ],
        bodyX: [
            [0, 'hold', ...SEAM_X],
            [340, null, -0.14, 0.30, 1.5],
            [700, null, -0.82, -0.48, -2.6],
            [1110, null, -0.42, 0.28, 1.4],
            [1255, null, -0.90, -0.58, -3.2],
            [1790, null, -0.38, 0.40, 2.0],
            [1950, null, -0.48, 0.15, 0.8],
            [2125, null, -0.46, -0.36, -2.4],
            [2560, null, -0.48, -0.22, -1.4],
            [2860, null, -0.46, 0.06, 0.3],
            [3110, null, -0.48, -0.08, -0.4],
            [3370, null, -0.48, -0.15, -0.9],
            [PERIOD, 'hold', ...SEAM_X],
        ],
        face: [
            [0, 'hold', ...SEAM_FACE],
            [355, null, 0.84, 0.26, 0.28, 0.38, 4, 0, 0],
            [665, null, 0.50, -0.16, -0.22, 0.25, 2, 0, 0],
            [1115, null, 0.58, 0.18, -0.26, 0.28, 3, 0, 0],
            [1275, null, 0.72, -0.22, -0.30, 0.25, 2, 0, 0],
            [1800, null, 0.62, 0.24, -0.32, 0.34, 4, 0, 0],
            [1965, null, 0.36, 0.08, -0.36, 0.40, 4, 0, 0],
            [2135, null, 1.38, -0.18, 0.62, 0.96, 10, 0.55, 0],
            [2300, null, 1.04, -0.10, 0.50, 0.92, 10, 0.10, 0],
            [2575, null, 1.12, -0.10, 0.48, 0.92, 10, 0.20, 0],
            [2870, null, 0.96, 0.08, 0.80, 0.88, 10, 0.18, 0],
            [3025, null, 0.70, -0.02, 0.10, 1.00, 11, 0, 0],
            [3120, null, 0.32, -0.06, -0.16, 1.14, 13, 0, 0],
            [3380, null, 0.84, 0.06, 0.32, 0.94, 10, 0, 0],
            [3560, null, 0.56, 0.10, 0.12, 0.40, 4.5, 0, 0],
            [PERIOD, 'hold', ...SEAM_FACE],
        ],
        eye: [
            [0, 'hold', ...SEAM_EYE],
            [310, null, 4.34, 1.40, 0.96, -0.10, 0.96],
            [640, null, 3.40, -1.46, 1.12, -0.18, 0.97],
            [1080, null, 3.38, 1.36, 1.16, 0.16, 0.97],
            [1150, null, 1.10, 0.10, 0.80, 0, 1.04],
            [1230, null, 3.30, -1.52, 1.12, -0.20, 0.96],
            [1760, null, 3.28, 1.40, 1.16, 0.18, 0.96],
            [1930, null, 2.30, 0.65, 0.84, 0.06, 1.01],
            [2095, null, 4.50, 0.32, 1.30, -0.06, 0.94],
            [2560, null, 4.38, 0.28, 1.22, -0.04, 0.95],
            [2840, null, 4.42, 0.28, 1.26, -0.04, 0.96],
            [3015, null, 2.60, 0.22, 1.50, -0.05, 0.97],
            [3115, null, -0.95, 0.16, 2.25, -0.06, 0.96],
            [3395, null, 3.58, 0.58, 0.94, -0.05, 0.97],
            [PERIOD, 'hold', ...SEAM_EYE],
        ],
    });
    const END = articles.ending(LOOP_END, DURATION);

    // The article: [cx, cy, angle, scale]. It glides in and settles, drifts with the eye along each
    // line, bumps up a line at the carriage return, dips with Nook's wind-down and jumps at the
    // good part. It only grows downward from its top edge, so it never reaches the frame's top.
    const PAGE = rig.splineTrack([
        [0, null, ENTER_X, 5.6, 12, 1],
        [300, null, 25.4, 4.7, 2, 1],
        [520, null, 18.9, 4.80, -3.6, 1],
        [650, 'hold', 19.2, 5.0, -3, 1],
        [1090, null, 19.45, 5.02, -1.2, 1],
        [1180, null, 19.3, 4.45, -0.8, 1],
        [1290, null, 19.15, 5.02, -0.6, 1],
        [1780, null, 19.45, 5.0, 1.4, 1],
        [1940, null, 19.3, 5.14, 1.6, 0.99],
        [2120, null, 19.2, 4.62, -0.8, 1.035],
        [2400, null, 19.2, 5.0, -2.0, 1.01],
        [2700, 'hold', 19.2, 5.0, -2.5, 1],
        [2850, 'hold', 19.25, 4.55, 0, 1],
    ]);
    const DROP = [2850, 3180];

    return {
        id: 'articles-deep-read',
        family: 'Articles',
        variant: 'Absorbed Long-Read',
        order: 241,
        description: 'Nook leans into cozy focus across two deliberate reading lines with a carriage-return blink, perks up with a clean open-sky sparkle at a favorite passage, and stows the full article.',
        duration: DURATION,
        keyTimes: [0, 540, 1260, 2660, 3040, 3440, 3840, 4240, DURATION],
        loop: [LOOP_START, LOOP_END],
        marks: { read: LOOP_START, done: LOOP_END },
        render(elapsed, colors, rig) {
            const { clamp, lerp, EASING } = rig;
            const { body, face, eye } = articles.poseAt(elapsed, LOOP, CYCLE, END);

            let behindItems = '';
            let overlay = '';

            if (elapsed > LOOP_START && elapsed < LOOP_END) {
                const p = (elapsed - LOOP_START) % PERIOD;

                if (p > 0 && p < DROP[1]) {
                    let art;
                    if (p < DROP[0]) {
                        const [cx, cy, angle, s] = PAGE(p);
                        art = [cx, cy, angle, s, s];
                    } else {
                        art = articles.stow(body, face, PAGE(DROP[0]), (p - DROP[0]) / (DROP[1] - DROP[0]), { angle: -4 });
                    }
                    behindItems += articles.icon(rig, 'articles', colors, art, ARTICLE);
                }

                // A sparkle in the open sky right of the page during the good part.
                if (p > 2030 && p < 2560) {
                    const u = (p - 2030) / 530;
                    const env = u < 0.28
                        ? EASING.backOut(u / 0.28)
                        : (u < 0.72 ? 1.0 : 1 - EASING.in((u - 0.72) / 0.28));
                    overlay += rig.sparkleMarkup({
                        cx: 26.8,
                        cy: 4.10 - 0.55 * u,
                        size: 1.95 * Math.max(0.05, env),
                        angle: lerp(-12, 16, u),
                        color: colors.accent,
                        halo: colors.bg,
                        opacity: clamp(env, 0, 1),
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
