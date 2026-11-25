'use strict';
(function (root, factory) {
    const node = typeof module !== 'undefined' && module.exports;
    const rig = node ? require('../rig.js') : root.NookRig;
    const articles = node ? require('./families/articles.js') : root.NookFamilies['articles'];
    rig.defineAnim(factory(rig, articles), root, node && module);
})(typeof globalThis !== 'undefined' ? globalThis : this, function (rig, articles) {
    // Articles 3 — Multi-Page Flip & Stack:
    // A chunky accent XDS article cover hovers upper-right while two high-contrast text-colored
    // pages arch gracefully left with a 3D flip (scaleX) and tuck behind Nook's brow pocket
    // (single underlay + pocketMaskMarkup layer = zero z-pop and clear figure-ground contrast).
    // Then the main article cover centers proudly and shelves with a cozy bounce.
    // Exact shared seam at LOOP_START = 540ms with all 5 Articles variants.
    const { LOOP_START, BASE_BODY, BASE_FACE, BASE_EYE } = articles;
    const PERIOD = 3600;
    const LOOP_END = LOOP_START + PERIOD; // 4140
    const LOOP = [LOOP_START, LOOP_END];
    const DURATION = LOOP_END + 900;      // 5040

    // Local loop clock p in [0..3600ms]:
    //   0..520:    accent article cover glides in upper-right at (22.0, 4.9)
    //   520..1240: Page 1 (colors.text) arches left with 3D flip & tucks behind brow
    //   1240..1980: Page 2 (colors.text) arches left with 3D flip & cheerful heel-kick bounce
    //   1980..2540: Main accent article cover slides to center for clean hero hold
    //   2540..3600: Main cover tucks full-size behind pocketMask -> proud chest-puff -> BASE
    const CYCLE_BODY = [
        [0, null, ...BASE_BODY],
        [280, 'out', -1.94, -0.12, -0.104, 0.35, 1.8],
        [540, 'smooth', -2.05, -0.35, -0.115, 0.15, 0.8],
        [820, 'out', -1.80, -0.62, -0.090, -0.48, -2.6],
        [1080, 'heavyIn', -2.42, -0.58, -0.155, -0.22, -1.2],
        [1300, 'backOut', -1.90, -0.35, -0.098, 0.25, 1.4],
        [1560, 'out', -1.76, -0.68, -0.086, -0.56, -3.0],
        [1820, 'heavyIn', -2.44, -0.55, -0.158, -0.20, -1.0],
        [2120, 'backOut', -1.88, -0.45, -0.096, 0.08, 0.4],
        [2540, 'smooth', -1.94, -0.46, -0.104, 0.02, 0.1],
        [2920, 'heavyIn', -2.56, -0.48, -0.172, -0.08, -0.4],
        [3240, 'backOut', -1.62, -0.45, -0.068, -0.18, -1.1],
        [PERIOD, 'smooth', ...BASE_BODY],
    ];
    const CYCLE_FACE = [
        [0, null, ...BASE_FACE],
        [295, 'out', 0.84, 0.26, 0.28, 0.38, 4, 0, 0],
        [555, 'smooth', 0.78, 0.18, 0.34, 0.46, 5, 0, 0],
        [835, 'out', 1.04, -0.18, 0.62, 0.65, 7, 0.50, 0],
        [1095, 'heavyIn', 0.40, -0.12, 0.02, 1.00, 10, 0, 0],
        [1315, 'backOut', 0.90, 0.22, 0.42, 0.68, 7, 0, 0],
        [1575, 'out', 1.10, -0.22, 0.66, 0.78, 9, 0.58, 0],
        [1835, 'heavyIn', 0.40, -0.10, 0.02, 1.08, 11, 0, 0],
        [2135, 'backOut', 0.94, 0.10, 0.46, 0.88, 10, 0.18, 0],
        [2560, 'snap', 0.98, 0.10, 0.84, 0.84, 9, 0.22, 0],
        [2940, 'heavyIn', 0.34, -0.08, -0.24, 1.34, 14, 0, 0],
        [3260, 'backOut', 0.94, 0.08, 0.42, 1.18, 12, 0.28, 0],
        [PERIOD, 'smooth', ...BASE_FACE],
    ];
    const CYCLE_EYE = [
        [0, null, ...BASE_EYE],
        [285, 'out', 4.34, 1.42, 0.96, -0.10, 0.96],
        [545, 'smooth', 4.34, 0.95, 1.10, -0.08, 0.97],
        [825, 'out', 4.38, -0.82, 1.18, -0.14, 0.96],
        [1085, 'in', 1.75, -0.25, 0.92, -0.04, 1.02],
        [1305, 'backOut', 4.34, 0.90, 1.12, 0.08, 0.97],
        [1565, 'out', 4.42, -0.88, 1.20, -0.14, 0.96],
        [1825, 'in', 1.65, -0.20, 0.92, -0.04, 1.02],
        [2125, 'backOut', 4.38, 0.30, 1.14, -0.04, 0.97],
        [2545, 'snap', 4.44, 0.26, 1.24, -0.04, 0.96],
        [2930, 'in', -1.00, 0.15, 2.22, -0.06, 0.96],
        [3245, 'backOut', 3.45, 0.55, 1.02, -0.05, 0.97],
        [PERIOD, 'smooth', ...BASE_EYE],
    ];

    const TRACKS = articles.poseTracks(
        { body: CYCLE_BODY, face: CYCLE_FACE, eye: CYCLE_EYE },
        articles.outro(LOOP_END, DURATION),
    );

    return {
        id: 'articles-page-flip',
        family: 'Articles',
        variant: 'Multi-Page Flip & Stack',
        order: 242,
        description: 'Two crisp text-contrast pages arch off an XDS article cover with 3D turns and tuck behind Nook’s brow in rhythm, then the full cover centers and shelves with a proud bounce.',
        duration: DURATION,
        keyTimes: [0, 540, 1340, 2080, 2740, 3260, 3680, 4140, DURATION],
        loop: [LOOP_START, LOOP_END],
        marks: { read: LOOP_START, done: LOOP_END },
        render(elapsed, colors, rig) {
            const { clamp, lerp, EASING } = rig;
            const { body, face, eye } = rig.loopPoseAt(elapsed, LOOP, TRACKS);

            let behindItems = '';

            if (elapsed > LOOP_START && elapsed < LOOP_END) {
                const p = (elapsed - LOOP_START) % PERIOD;
                const [slotX, slotY] = rig.worldPoint(body, 19.0, 9 - face.brow + 6.4);

                // Hero XDS article cover drawn first in underlay so flipping pages arch cleanly in front of it
                if (p > 55 && p < 2980) {
                    let cx = 22.0, cy = 4.90, angle = 0, op = 1;
                    if (p < 490) {
                        const u = (p - 55) / 435;
                        cx = lerp(34.8, 22.0, EASING.out(u));
                        cy = 4.90 - 0.75 * Math.sin(Math.PI * u);
                        angle = lerp(11, 3, EASING.out(u));
                        op = clamp((p - 55) / 85, 0, 1);
                    } else if (p < 1940) {
                        const n1 = p > 540 && p < 760 ? Math.sin(((p - 540) / 220) * Math.PI) : 0;
                        const n2 = p > 1280 && p < 1500 ? Math.sin(((p - 1280) / 220) * Math.PI) : 0;
                        cx = 22.0 + 0.50 * (n1 + n2);
                        cy = 4.90 - 0.30 * (n1 + n2);
                        angle = 3 + 4 * (n1 + n2);
                    } else if (p < 2520) {
                        const u = clamp((p - 1940) / 360, 0, 1);
                        cx = lerp(22.0, 19.0, EASING.backOut(u));
                        cy = 4.90 - 0.25 * Math.sin(u * Math.PI);
                        angle = lerp(3, -2, EASING.smooth(u));
                    } else if (p < 2670) {
                        const u = (p - 2520) / 150;
                        cx = lerp(19.0, slotX, EASING.smooth(u) * 0.45);
                        cy = lerp(4.90, 3.95, EASING.out(u));
                        angle = lerp(-2, 0, u);
                    } else {
                        const u = (p - 2670) / 310;
                        cx = lerp(19.0 + (slotX - 19.0) * 0.45, slotX, EASING.smooth(u));
                        cy = lerp(3.95, slotY, EASING.heavyIn(u));
                        angle = lerp(0, -4, u);
                    }
                    behindItems += rig.xdsIcon('articles', {
                        cx, cy, size: 8.4, angle,
                        color: colors.accent, halo: colors.bg, haloWidth: 1.15, opacity: op,
                    });
                }

                // Two crisp high-contrast pages (colors.text) arching off the accent cover and tucking behind brow
                const pages = [
                    { t0: 540, tDrop: 845, tEnd: 1135 },
                    { t0: 1280, tDrop: 1585, tEnd: 1875 },
                ];
                for (const pg of pages) {
                    if (p <= pg.t0 || p >= pg.tEnd) continue;
                    let cx, cy, angle, sx;
                    if (p < pg.tDrop) {
                        const u = (p - pg.t0) / (pg.tDrop - pg.t0);
                        cx = lerp(21.2, 14.8, EASING.smooth(u));
                        cy = 4.85 - 1.50 * Math.sin(Math.PI * u);
                        const flip = Math.cos(u * Math.PI);
                        sx = Math.sign(flip || 1) * Math.max(0.16, Math.abs(flip));
                        angle = lerp(8, -12, u);
                    } else {
                        const u = (p - pg.tDrop) / (pg.tEnd - pg.tDrop);
                        cx = lerp(14.8, slotX - 0.8, EASING.smooth(u));
                        cy = lerp(4.85, slotY, EASING.heavyIn(u));
                        sx = -1;
                        angle = lerp(-12, -4, u);
                    }
                    behindItems += rig.xdsIcon('post', {
                        cx, cy, size: 6.2, scaleX: sx, scaleY: 1, angle,
                        color: colors.text, halo: colors.bg, haloWidth: 1.15,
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
