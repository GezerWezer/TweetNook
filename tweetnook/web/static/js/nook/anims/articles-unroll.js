'use strict';
(function (root, factory) {
    const node = typeof module !== 'undefined' && module.exports;
    const rig = node ? require('../rig.js') : root.NookRig;
    const articles = node ? require('./families/articles.js') : root.NookFamilies['articles'];
    rig.defineAnim(factory(rig, articles), root, node && module);
})(typeof globalThis !== 'undefined' ? globalThis : this, function (rig, articles) {
    // Articles 1 — Stub to Full Article Unroll (Core Loop):
    // Deep crouch opens ~11px of clean upper sky (browTop >= 9.6 throughout sky beats).
    // A compact XDS preview stub glides in, Nook coils and flicks it upward so it physically
    // unrolls into a full canonical XDS article, scans left-to-right across the fresh copy,
    // and tucks it full-size behind pocketMaskMarkup (single underlay layer = zero z-pop).
    // Exact shared seam across all 5 Articles variants at LOOP_START = 540ms (zero props).
    const { LOOP_START, BASE_BODY, BASE_FACE, BASE_EYE } = articles;
    const PERIOD = 3400;
    const LOOP_END = LOOP_START + PERIOD; // 3940
    const LOOP = [LOOP_START, LOOP_END];
    const DURATION = LOOP_END + 900;      // 4840

    // Local loop clock p in [0..3400ms]:
    //   0..680:    preview stub glides in cleanly from right -> Nook tracks it
    //   680..1380: Nook coils low & gives crisp upward flick -> stub unrolls into full XDS article
    //   1380..2360: impressed left-to-right reading scan & appreciating nod
    //   2360..3400: full-size article glides behind pocketMask -> cozy catch-squash -> BASE
    const CYCLE_BODY = [
        [0, null, ...BASE_BODY],
        [350, 'out', -1.92, -0.10, -0.102, 0.36, 1.8],
        [680, 'smooth', -2.06, -0.45, -0.118, -0.10, -0.5],
        [870, 'in', -2.48, -0.52, -0.162, -0.42, -2.4],
        [1020, 'snap', -1.52, -0.36, -0.068, 0.62, 3.2],
        [1340, 'backOut', -2.02, -0.52, -0.112, -0.22, -1.2],
        [1760, 'smooth', -1.98, -0.68, -0.108, -0.45, -2.2],
        [2180, 'smooth', -1.96, -0.34, -0.105, 0.34, 1.7],
        [2440, 'snap', -1.86, -0.44, -0.095, 0.08, 0.4],
        [2780, 'heavyIn', -2.56, -0.48, -0.172, -0.08, -0.4],
        [3050, 'backOut', -1.78, -0.46, -0.085, -0.16, -0.9],
        [PERIOD, 'smooth', ...BASE_BODY],
    ];
    const CYCLE_FACE = [
        [0, null, ...BASE_FACE],
        [365, 'out', 0.86, 0.28, 0.28, 0.38, 4, 0, 0],
        [695, 'smooth', 0.74, 0.14, 0.22, 0.42, 5, 0, 0],
        [880, 'in', 0.18, -0.18, -0.22, 0.30, 3, 0, 0],
        [1035, 'snap', 1.24, 0.24, 0.62, 0.78, 9, 0.52, 0],
        [1360, 'backOut', 0.96, 0.10, 0.36, 0.86, 10, 0, 0],
        [1775, 'smooth', 0.78, -0.10, 0.22, 0.64, 7, 0, 0],
        [2195, 'smooth', 0.84, 0.20, 0.28, 0.90, 10, 0, 0],
        [2460, 'snap', 0.96, 0.08, 0.82, 0.82, 9, 0.22, 0],
        [2800, 'heavyIn', 0.34, -0.08, -0.24, 1.28, 14, 0, 0],
        [3070, 'backOut', 0.84, 0.06, 0.34, 0.98, 10, 0, 0],
        [PERIOD, 'smooth', ...BASE_FACE],
    ];
    const CYCLE_EYE = [
        [0, null, ...BASE_EYE],
        [355, 'out', 4.36, 1.45, 0.95, -0.10, 0.96],
        [680, 'smooth', 4.32, 0.48, 1.08, -0.04, 0.97],
        [870, 'in', 2.40, 0.32, 0.72, 0, 1.02],
        [1025, 'snap', 4.56, 0.26, 1.24, -0.08, 0.95],
        [1345, 'backOut', 4.34, -0.95, 1.12, -0.12, 0.97],
        [1760, 'linear', 3.60, -1.25, 1.12, -0.14, 0.98],
        [2180, 'linear', 3.60, 1.32, 1.16, 0.14, 0.98],
        [2445, 'snap', 4.40, 0.34, 1.24, -0.04, 0.96],
        [2790, 'in', -0.82, 0.16, 2.15, -0.06, 0.97],
        [3055, 'backOut', 3.62, 0.60, 0.96, -0.05, 0.97],
        [PERIOD, 'smooth', ...BASE_EYE],
    ];

    const TRACKS = articles.poseTracks(
        { body: CYCLE_BODY, face: CYCLE_FACE, eye: CYCLE_EYE },
        articles.outro(LOOP_END, DURATION),
    );

    return {
        id: 'articles-unroll',
        family: 'Articles',
        variant: 'Stub → Full Article Unroll',
        order: 240,
        description: 'A compact preview stub glides into the open sky, Nook coils and flicks it upward so it unrolls into a full XDS article page, scans the fresh lines, and tucks it full-size behind its brow.',
        duration: DURATION,
        keyTimes: [0, 540, 1140, 1980, 2580, 3140, 3540, 3940, DURATION],
        // Every articles clip shares this seam pose at LOOP_START, so the active reads shuffle at
        // cycle ends and rate-limit or fail can be queued in at any seam.
        loop: [LOOP_START, LOOP_END],
        marks: { read: LOOP_START, done: LOOP_END },
        variants: ['articles-unroll', 'articles-deep-read', 'articles-page-flip'],
        render(elapsed, colors, rig) {
            const { clamp, lerp, EASING } = rig;
            const { body, face, eye } = rig.loopPoseAt(elapsed, LOOP, TRACKS);

            let behindItems = '';
            let overlay = '';

            if (elapsed > LOOP_START && elapsed < LOOP_END) {
                const p = (elapsed - LOOP_START) % PERIOD;
                const [slotX, slotY] = rig.worldPoint(body, 19.2, 9 - face.brow + 6.4);

                // Phase A: Preview stub glides cleanly in from right (60..1040ms), coils, and unrolls upward
                if (p > 60 && p < 1040) {
                    let cx, cy, angle, sx = 1, sy = 1, op = 1;
                    if (p < 660) {
                        const u = (p - 60) / 600;
                        cx = lerp(34.6, 19.4, EASING.out(u));
                        cy = 5.05 - 0.85 * Math.sin(Math.PI * u);
                        angle = lerp(12, -2, EASING.out(u));
                        op = clamp((p - 60) / 95, 0, 1);
                    } else if (p < 900) {
                        const u = (p - 660) / 240;
                        cx = 19.4;
                        cy = lerp(5.05, 5.75, EASING.in(u));
                        angle = lerp(-2, -6, u);
                        sx = lerp(1.0, 1.14, u);
                        sy = lerp(1.0, 0.78, u);
                    } else {
                        const u = (p - 900) / 140;
                        cx = 19.4;
                        cy = lerp(5.75, 4.35, EASING.out(u));
                        angle = lerp(-6, 0, u);
                        sx = lerp(1.14, 1.24, u);
                        sy = lerp(0.78, 0.24, EASING.in(u));
                        op = 1 - EASING.in(u);
                    }
                    behindItems += rig.xdsIcon('post', {
                        cx, cy, size: 6.2, scaleX: sx, scaleY: sy, angle,
                        color: colors.text, halo: colors.bg, haloWidth: 1.15, opacity: op,
                    });
                }

                // Open-sky pop rays on the unroll snap (950..1210ms) — cleanly outside the article silhouette
                if (p > 950 && p < 1220) {
                    const rays = rig.burstLines({
                        cx: 19.4, cy: 4.9, r0: 5.3, r1: 7.5,
                        angles: [-68, -42, 42, 68],
                    });
                    overlay += rig.actionLines({
                        lines: rays, elapsed: p, start: 950, end: 1210, colors, opacity: 0.9, stagger: 16,
                    });
                }

                // Phase B: Full XDS article unrolls downward from top edge (970..2860ms) -> hovers -> tucks behind pocketMask
                // Kept in underlay + pocketMaskMarkup throughout so there is zero overlay->underlay z-pop or brow halo bite.
                if (p > 970 && p < 2860) {
                    let cx = 19.4, cy = 4.90, angle = 0, sx = 1, sy = 1;
                    if (p < 1330) {
                        const u = (p - 970) / 360;
                        const e = EASING.backOut(u);
                        sx = lerp(0.76, 1.0, EASING.out(u));
                        sy = lerp(0.22, 1.0, e);
                        // Top-anchored scroll unroll: top edge stays steady while body unrolls down
                        cy = lerp(3.4, 4.90, e);
                        angle = lerp(-7, -2.5, EASING.out(u));
                    } else if (p < 2360) {
                        const u = (p - 1330) / 1030;
                        cx = 19.4 + 0.35 * Math.sin(u * Math.PI * 2);
                        cy = 4.90 - 0.30 * Math.sin(u * Math.PI);
                        angle = lerp(-2.5, 2.5, EASING.smooth(u));
                    } else if (p < 2520) {
                        // Crisp upward anticipation lift before dropping behind Nook's brow
                        const u = (p - 2360) / 160;
                        cx = lerp(19.4, slotX, EASING.smooth(u) * 0.45);
                        cy = lerp(4.90, 3.95, EASING.out(u));
                        angle = lerp(2.5, 0, u);
                    } else {
                        const u = (p - 2520) / 340;
                        cx = lerp(19.4 + (slotX - 19.4) * 0.45, slotX, EASING.smooth(u));
                        cy = lerp(3.95, slotY, EASING.heavyIn(u));
                        angle = lerp(0, -5, u);
                    }
                    behindItems += rig.xdsIcon('articles', {
                        cx, cy, size: 8.6, scaleX: sx, scaleY: sy, angle,
                        color: colors.accent, halo: colors.bg, haloWidth: 1.15,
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
