'use strict';
(function (root, factory) {
    const node = typeof module !== 'undefined' && module.exports;
    const rig = node ? require('../rig.js') : root.NookRig;
    const threads = node ? require('./families/threads.js') : root.NookFamilies['threads'];
    rig.defineAnim(factory(rig, threads), root, node && module);
})(typeof globalThis !== 'undefined' ? globalThis : this, function (rig, threads) {
    // Companion Top Tile for threads-pull-wait (Variant 5 Pure Wait Filler: Same Post Holds in Queue).
    // Posts sit right at the bottom edge (y=20.7..31.3) with nothing above them; queue does NOT advance
    // while waiting on the current post, and seams byte-identically with all other top variants.
    const { LOOP_START, SEAM_HUB, postCardMarkup, composeTopSvg } = threads;
    const PERIOD = 2400;
    const LOOP_END = LOOP_START + PERIOD; // 3080
    const DURATION = LOOP_END + 660;      // 3740

    const HUB_CYCLE = [
        [0, null, ...SEAM_HUB],
        [300, 'smooth', 0.04, 0.08, 0.4, 0.004],
        [600, 'smooth', 0.14, 0.26, 1.7, -0.016],
        [860, 'smooth', 0.06, 0.14, 0.7, 0.002],
        [1160, 'smooth', 0.30, 0.46, 3.6, -0.036],
        [1300, 'smooth', 0.26, 0.42, 3.3, -0.032],
        [1680, 'backOut', -0.05, -0.22, -0.6, 0.012],
        [2020, 'smooth', 0.06, 0.14, 0.7, -0.006],
        [PERIOD, 'smooth', ...SEAM_HUB],
    ];

    return {
        id: 'threads-pull-wait-top',
        family: 'Threads Top',
        variant: 'Top: Wait Filler (Post Holds in Queue)',
        order: 234,
        companion: true,
        description: 'Pure-wait bottom-anchored post queue: the current post stays in the active slot (queue does not advance), bobs calmly with Nook’s foot taps, dips lightly on the test tug, and glides back onto the shared seam.',
        duration: DURATION,
        keyTimes: [0, 680, 1140, 1840, 2320, 2640, 2880, 3080, DURATION],
        loop: [LOOP_START, LOOP_END],
        marks: { wait: LOOP_START, done: LOOP_END },

        render(elapsed, colors, rig, { clipId, transparent, remaining: queued }) {
            const remaining = queued ?? 4;
            if (elapsed <= 0 || elapsed >= this.duration) {
                return composeTopSvg({ colors, clipId, transparent, inner: '' });
            }

            const { clamp, lerp, EASING } = rig;
            let postsLayer = '';

            if (elapsed < LOOP_START) {
                const enterP = EASING.backOut(clamp(elapsed / 220, 0, 1));
                const enterDx = lerp(-24.0, 0, enterP);
                let hub = [0, 0, 0, 0];
                if (elapsed >= 220 && elapsed < 520) {
                    const p = (elapsed - 220) / 300;
                    hub = [0, Math.sin(p * Math.PI) * 0.14, Math.sin(p * Math.PI * 3) * 0.6, 0];
                } else if (elapsed >= 520) {
                    const cp = (elapsed - 520) / (LOOP_START - 520);
                    const dip = Math.sin(clamp(cp * 2, 0, 1) * Math.PI);
                    hub = [
                        lerp(0, SEAM_HUB[0], cp) + 0.12 * dip,
                        lerp(0, SEAM_HUB[1], cp) + 0.24 * dip,
                        lerp(0, SEAM_HUB[2], cp) + 1.3 * dip,
                        lerp(0, SEAM_HUB[3], cp) - 0.016 * dip,
                    ];
                }

                if (remaining >= 3) {
                    postsLayer += postCardMarkup({ cx: 2.0 + enterDx, cy: 27.2, size: 8.2, opacity: 0.44, color: colors.text });
                }
                if (remaining >= 2) {
                    postsLayer += postCardMarkup({ cx: 11.6 + enterDx, cy: 26.9, size: 8.8, opacity: 0.65, color: colors.text });
                }
                postsLayer += postCardMarkup({
                    cx: 22.8 + enterDx + hub[0], cy: 26.0 + hub[1], size: 10.6,
                    tilt: hub[2], stretch: hub[3], color: colors.text,
                });
            } else if (elapsed < LOOP_END) {
                const u = elapsed - LOOP_START;
                const hub = rig.trackAt(HUB_CYCLE, u);

                if (remaining >= 3) {
                    postsLayer += postCardMarkup({ cx: 2.0, cy: 27.2, size: 8.2, opacity: 0.44, color: colors.text });
                }
                if (remaining >= 2) {
                    postsLayer += postCardMarkup({ cx: 11.6, cy: 26.9, size: 8.8, opacity: 0.65, color: colors.text });
                }
                postsLayer += postCardMarkup({
                    cx: 22.8 + hub[0], cy: 26.0 + hub[1], size: 10.6,
                    tilt: hub[2], stretch: hub[3], color: colors.text,
                });
            } else {
                const outT = elapsed - LOOP_END;
                const exitP = EASING.in(clamp((outT - 120) / 360, 0, 1));
                const hub = [
                    lerp(SEAM_HUB[0], 0, clamp(outT / 140, 0, 1)),
                    lerp(SEAM_HUB[1], 0, clamp(outT / 140, 0, 1)),
                    lerp(SEAM_HUB[2], 0, clamp(outT / 140, 0, 1)),
                    lerp(SEAM_HUB[3], 0, clamp(outT / 140, 0, 1)),
                ];

                if (exitP < 0.99) {
                    const fadeOp = clamp(1 - (exitP - 0.65) / 0.35, 0, 1);
                    if (remaining >= 3) {
                        postsLayer += postCardMarkup({
                            cx: lerp(2.0, -10.0, exitP), cy: 27.2, size: 8.2,
                            opacity: 0.44 * fadeOp, color: colors.text,
                        });
                    }
                    if (remaining >= 2) {
                        postsLayer += postCardMarkup({
                            cx: lerp(11.6, -10.0, exitP), cy: 26.9, size: 8.8,
                            opacity: 0.65 * fadeOp, color: colors.text,
                        });
                    }
                    postsLayer += postCardMarkup({
                        cx: lerp(22.8 + hub[0], 39.5, exitP), cy: 26.0 + hub[1], size: 10.6,
                        tilt: hub[2] + exitP * 8, stretch: hub[3],
                        opacity: fadeOp, color: colors.text,
                    });
                }
            }

            return composeTopSvg({ colors, clipId, transparent, inner: postsLayer });
        },
    };
});
