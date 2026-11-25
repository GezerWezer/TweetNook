'use strict';
(function (root, factory) {
    const node = typeof module !== 'undefined' && module.exports;
    const rig = node ? require('../rig.js') : root.NookRig;
    const unfurls = node ? require('./families/unfurls.js') : root.NookFamilies['unfurls'];
    rig.defineAnim(factory(rig, unfurls), root, node && module);
})(typeof globalThis !== 'undefined' ? globalThis : this, function (rig, unfurls) {
    // Unfurls 2 — Redirect Chain Hop & Unfurl:
    // Classic t.co -> redirect -> final page! A tilted XDS link hops in left, squashes and
    // boings high across the sky to the right (Nook whips its gaze left -> right tracking it),
    // bounces center-sky and blooms into a canonical XDS newsCard preview card before tucking
    // smoothly behind pocketMaskMarkup (single underlay layer = zero z-pop).
    // Exact shared seam at LOOP_START = 540ms with all 5 Unfurls variants.
    const { LOOP_START, BASE_BODY, BASE_FACE, BASE_EYE } = unfurls;
    const PERIOD = 3700;
    const LOOP_END = LOOP_START + PERIOD; // 4240
    const LOOP = [LOOP_START, LOOP_END];
    const DURATION = LOOP_END + 900;      // 5140

    // Local loop clock p in [0..3700ms]:
    //   0..560:    linkTilt hops in left to (10.2, 4.9) -> Nook glances sharp left
    //   560..1180: Redirect hop 1! Link boings clear across sky to (23.8, 4.9) -> Nook whips right
    //   1180..1740: Redirect hop 2! Link lands center (19.0, 4.85) & blooms into newsCard!
    //   1740..2660: Relieved admiration hold on the canonical preview card
    //   2660..3700: Full-size pocket tuck behind pocketMask -> gulp-squash -> BASE
    const CYCLE_BODY = [
        [0, null, ...BASE_BODY],
        [440, 'snap', -1.96, -1.10, -0.104, -0.78, -4.2],
        [640, 'smooth', -2.08, -1.00, -0.116, -0.65, -3.4],
        [1080, 'snap', -1.84, 0.48, -0.090, 0.92, 4.6],
        [1280, 'smooth', -2.02, 0.36, -0.112, 0.76, 3.8],
        [1680, 'snap', -1.58, -0.44, -0.068, -0.16, -1.0],
        [1980, 'backOut', -1.96, -0.46, -0.106, -0.12, -0.7],
        [2560, 'smooth', -1.92, -0.44, -0.102, 0.10, 0.5],
        [2760, 'snap', -1.82, -0.42, -0.090, 0.05, 0.2],
        [3090, 'heavyIn', -2.54, -0.45, -0.168, -0.08, -0.4],
        [3350, 'backOut', -1.76, -0.44, -0.084, -0.14, -0.8],
        [PERIOD, 'smooth', ...BASE_BODY],
    ];
    const CYCLE_FACE = [
        [0, null, ...BASE_FACE],
        [455, 'snap', 0.72, -0.34, 0.26, 0.30, 3, 0.35, 0],
        [655, 'smooth', 0.62, -0.24, 0.20, 0.32, 3, 0, 0],
        [1095, 'snap', 1.12, 0.42, 0.42, 0.46, 5, 0.45, 0],
        [1295, 'smooth', 0.88, 0.30, 0.32, 0.48, 5, 0, 0],
        [1695, 'snap', 1.26, 0.06, 0.62, 0.98, 11, 0.48, 0],
        [1995, 'backOut', 0.96, 0.08, 0.38, 1.04, 11, 0, 0],
        [2575, 'smooth', 0.88, 0.12, 0.34, 0.96, 10, 0, 0],
        [2780, 'snap', 0.98, 0.08, 0.84, 0.86, 9, 0.20, 0],
        [3110, 'heavyIn', 0.34, -0.08, -0.24, 1.32, 14, 0, 0],
        [3370, 'backOut', 0.86, 0.08, 0.34, 0.98, 10, 0, 0],
        [PERIOD, 'smooth', ...BASE_FACE],
    ];
    const CYCLE_EYE = [
        [0, null, ...BASE_EYE],
        [445, 'snap', 4.38, -1.62, 1.10, -0.18, 0.95],
        [645, 'smooth', 4.30, -1.48, 1.04, -0.15, 0.96],
        [1085, 'snap', 4.42, 1.65, 1.14, 0.18, 0.95],
        [1285, 'smooth', 4.32, 1.52, 1.06, 0.15, 0.96],
        [1685, 'snap', 4.62, 0.20, 1.26, -0.06, 0.94],
        [1985, 'backOut', 4.36, 0.24, 1.16, -0.04, 0.96],
        [2565, 'smooth', 4.28, 0.34, 1.14, 0.04, 0.97],
        [2765, 'snap', 4.44, 0.28, 1.26, -0.04, 0.96],
        [3100, 'in', -0.92, 0.16, 2.20, -0.06, 0.96],
        [3355, 'backOut', 3.62, 0.60, 0.98, -0.05, 0.97],
        [PERIOD, 'smooth', ...BASE_EYE],
    ];

    const TRACKS = unfurls.poseTracks(
        { body: CYCLE_BODY, face: CYCLE_FACE, eye: CYCLE_EYE },
        unfurls.outro(LOOP_END, DURATION),
    );

    return {
        id: 'unfurls-redirect',
        family: 'Unfurls',
        variant: 'Redirect Hop & Unfurl',
        order: 251,
        description: 'A tilted URL link bounces across two redirect hops with crisp landing squashes while Nook whips its gaze left and right to track it, then blooms into a canonical XDS news card.',
        duration: DURATION,
        keyTimes: [0, 540, 1040, 1620, 2360, 2940, 3540, 4240, DURATION],
        loop: [LOOP_START, LOOP_END],
        marks: { unfurl: LOOP_START, done: LOOP_END },
        render(elapsed, colors, rig) {
            const { clamp, lerp, EASING } = rig;
            const { body, face, eye } = rig.loopPoseAt(elapsed, LOOP, TRACKS);

            let behindItems = '';
            let overlay = '';

            if (elapsed > LOOP_START && elapsed < LOOP_END) {
                const p = (elapsed - LOOP_START) % PERIOD;
                const [slotX, slotY] = rig.worldPoint(body, 19.0, 9 - face.brow + 6.4);

                // Phase A: Tilted link bounces across 2 clean sky hops (50..1710ms)
                if (p > 50 && p < 1710) {
                    let cx, cy, angle, sx = 1, sy = 1, op = 1;
                    if (p < 560) {
                        const u = (p - 50) / 510;
                        cx = lerp(-3.8, 10.2, EASING.out(u));
                        cy = 5.0 - 2.0 * Math.sin(Math.PI * u);
                        angle = lerp(-30, 0, u);
                        op = clamp((p - 50) / 90, 0, 1);
                    } else if (p < 700) {
                        const u = (p - 560) / 140;
                        const s = Math.sin(Math.PI * u);
                        cx = 10.2;
                        cy = 5.0 + 0.55 * s;
                        sx = 1 + 0.18 * s;
                        sy = 1 - 0.20 * s;
                        angle = 0;
                    } else if (p < 1160) {
                        const u = (p - 700) / 460;
                        cx = lerp(10.2, 23.8, EASING.smooth(u));
                        cy = 5.0 - 2.5 * Math.sin(Math.PI * u);
                        angle = lerp(0, 180, EASING.smooth(u));
                    } else if (p < 1300) {
                        const u = (p - 1160) / 140;
                        const s = Math.sin(Math.PI * u);
                        cx = 23.8;
                        cy = 5.0 + 0.55 * s;
                        sx = 1 + 0.18 * s;
                        sy = 1 - 0.20 * s;
                        angle = 180;
                    } else if (p < 1610) {
                        const u = (p - 1300) / 310;
                        cx = lerp(23.8, 19.0, EASING.out(u));
                        cy = lerp(5.0, 4.85, u) - 2.0 * Math.sin(Math.PI * u);
                        angle = lerp(180, 360, u);
                    } else {
                        const u = (p - 1610) / 100;
                        cx = 19.0;
                        cy = 4.85;
                        sx = lerp(1.0, 1.32, u);
                        sy = lerp(1.0, 0.22, u);
                        angle = 0;
                        op = 1 - u;
                    }
                    behindItems += rig.xdsIcon('linkTilt', {
                        cx, cy, size: 7.4, scaleX: sx, scaleY: sy, angle,
                        color: colors.text, thicken: 0.30, halo: colors.bg, haloWidth: 1.15, opacity: op,
                    });
                }

                // Clean open-sky arrival rays on destination reveal (1640..1905ms)
                if (p > 1640 && p < 1915) {
                    const rays = rig.burstLines({
                        cx: 19.0, cy: 4.85, r0: 5.4, r1: 7.5,
                        angles: [-65, -36, 36, 65],
                    });
                    overlay += rig.actionLines({
                        lines: rays, elapsed: p, start: 1640, end: 1905, colors, opacity: 0.9, stagger: 16,
                    });
                }

                // Phase B: Canonical newsCard unfurls in underlay + pocketMaskMarkup (zero z-pop)
                if (p > 1650 && p < 3160) {
                    let cx = 19.0, cy = 4.85, angle = 0, sx = 1, sy = 1;
                    if (p < 2000) {
                        const u = (p - 1650) / 350;
                        const e = EASING.backOut(u);
                        cy = lerp(5.35, 4.85, e);
                        sx = lerp(1.14, 1.0, EASING.out(u));
                        sy = lerp(0.18, 1.0, e);
                        angle = lerp(6, -2, EASING.out(u));
                    } else if (p < 2660) {
                        const u = (p - 2000) / 660;
                        cx = 19.0 + 0.25 * Math.sin(u * Math.PI * 2);
                        cy = 4.85 - 0.26 * Math.sin(u * Math.PI);
                        angle = lerp(-2, 2, EASING.smooth(u));
                    } else if (p < 2820) {
                        const u = (p - 2660) / 160;
                        cx = lerp(19.0, slotX, EASING.smooth(u) * 0.45);
                        cy = lerp(4.85, 3.95, EASING.out(u));
                        angle = lerp(2, 0, u);
                    } else {
                        const u = (p - 2820) / 340;
                        cx = lerp(19.0 + (slotX - 19.0) * 0.45, slotX, EASING.smooth(u));
                        cy = lerp(3.95, slotY, EASING.heavyIn(u));
                        angle = lerp(0, -5, u);
                    }
                    behindItems += rig.xdsIcon('newsCard', {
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
