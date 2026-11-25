'use strict';
(function (root, factory) {
    const node = typeof module !== 'undefined' && module.exports;
    const rig = node ? require('../rig.js') : root.NookRig;
    const threads = node ? require('./families/threads.js') : root.NookFamilies['threads'];
    rig.defineAnim(factory(rig, threads), root, node && module);
})(typeof globalThis !== 'undefined' ? globalThis : this, function (rig, threads) {
    // Variant 5 (Pure Wait Filler): Foot-Tap, Cord Bounce & Peek on the SAME active post.
    // Does not advance the post line; shares exact byte-identical seam, intro & spool with all variants.
    const { LOOP_START, SEAM_BODY, SEAM_FACE, SEAM_EYE, renderSpoolDrop } = threads;
    const PERIOD = 2400;
    const LOOP_END = LOOP_START + PERIOD; // 3080
    const LOOP = [LOOP_START, LOOP_END];
    const DURATION = LOOP_END + 660;      // 3740

    const CYCLE_BODY = [
        [0, null, ...SEAM_BODY],
        [240, 'smooth', -0.24, -0.72, -0.032, -0.44, -1.8],
        [500, 'smooth', -0.40, -0.78, -0.050, -0.56, -2.4],
        [760, 'smooth', -0.24, -0.72, -0.032, -0.42, -1.7],
        [1140, 'smooth', -0.68, -1.24, -0.072, -0.96, -3.7],
        [1280, 'smooth', -0.64, -1.18, -0.068, -0.90, -3.4],
        [1640, 'backOut', -0.04, -0.52, 0.005, 0.14, 0.7],
        [1960, 'smooth', -0.14, -0.60, -0.015, -0.10, -0.4],
        [PERIOD, 'smooth', ...SEAM_BODY],
    ];
    const CYCLE_FACE = [
        [0, null, ...SEAM_FACE],
        [180, 'out', 0.28, -0.10, 0.12, 0.14, 1, 0.95],
        [310, 'heavyIn', 0.20, -0.10, 0.06, 0.12, 0, 0],
        [470, 'out', 0.24, -0.12, 0.04, 0.10, 0, 0.95],
        [600, 'heavyIn', 0.16, -0.12, -0.02, 0.08, -1, 0],
        [760, 'out', 0.24, -0.12, -0.04, 0.08, -1, 0.90],
        [890, 'heavyIn', 0.16, -0.12, -0.08, 0.06, -1, 0],
        [1155, 'smooth', -0.26, -0.24, -0.54, 0.06, -3, 0.20],
        [1295, 'smooth', -0.20, -0.20, -0.46, 0.08, -2, 0.14],
        [1655, 'backOut', 0.80, 0.08, 0.48, 0.30, 3, 0],
        [1975, 'smooth', 0.60, 0.02, 0.34, 0.24, 3, 0],
        [PERIOD, 'smooth', ...SEAM_FACE],
    ];
    const CYCLE_EYE = [
        [0, null, ...SEAM_EYE],
        [380, 'smooth', 3.48, 0.68, 0.64, -0.08, 0.98],
        [520, 'in', 0.38, 0.65, 0.52, -0.05, 1.00],
        [610, 'linear', 0.38, 0.65, 0.52, -0.05, 1.00],
        [740, 'out', 3.45, 0.72, 0.66, -0.10, 0.98],
        [1140, 'smooth', 2.35, 0.84, 0.54, -0.22, 0.96],
        [1280, 'smooth', 2.45, 0.84, 0.56, -0.20, 0.96],
        [1640, 'backOut', 4.32, 0.88, 0.82, -0.14, 0.97],
        [1960, 'smooth', 4.16, 0.82, 0.76, -0.12, 0.97],
        [PERIOD, 'smooth', ...SEAM_EYE],
    ];

// A foot-tap sways the thread; the far bulge swings back by about two thirds.
    const cordMarkup = ({ sway = 0, ...cord }) => threads.cordMarkup({ ...cord, push: sway, pushBack: sway * 0.65 });

    const TRACKS = threads.poseTracks(
        { body: CYCLE_BODY, face: CYCLE_FACE, eye: CYCLE_EYE },
        threads.outro(LOOP_END, DURATION),
    );

    return {
        id: 'threads-pull-wait',
        family: 'Threads',
        variant: 'Wait Filler: Foot-Tap & Peek',
        order: 224,
        description: 'Pure-wait loop for long rate-limit pauses on the current post: Nook taps its foot rhythmically while lightly swaying the slack thread, tests it with a hopeful tug, peeks up the line, and settles onto the shared seam.',
        duration: DURATION,
        keyTimes: [0, 680, 1140, 1840, 2320, 2640, 2880, 3080, DURATION],
        loop: [LOOP_START, LOOP_END],
        marks: { wait: LOOP_START, done: LOOP_END },

        render(elapsed, colors, rig) {
            const { clamp, lerp, EASING } = rig;
            const { body, face, eye } = rig.loopPoseAt(elapsed, LOOP, TRACKS);
            const { brow } = face;

            const topX = 22.8;
            const topY = -1.6;
            const [slotX, slotY] = rig.worldPoint(body, 20.6, 9.2 - brow);

            let behindItems = '';
            let overlay = '';

            if (elapsed < LOOP_START) {
                if (elapsed >= 140 && elapsed < 520) {
                    behindItems += renderSpoolDrop(elapsed, 140, 520, topX, slotX, slotY, colors, rig);
                } else if (elapsed >= 520) {
                    const p = EASING.smooth((elapsed - 520) / (LOOP_START - 520));
                    behindItems += cordMarkup({ x0: topX, y0: topY, x1: slotX, y1: slotY + 1.4, slack: lerp(0.0, 1.0, p), colors });
                }
                const catchBurst = rig.burstLines({ cx: 21.8, cy: 7.4, r0: 1.5, r1: 3.4, angles: [-48, 0, 46] });
                overlay += rig.actionLines({ lines: catchBurst, elapsed, start: 490, end: 640, colors, stagger: 12 });
            } else if (elapsed < LOOP_END) {
                const u = elapsed - LOOP_START;
                let slack = 1.0;
                let sway = 0;
                if (u < 880) {
                    const env = Math.sin((u / 880) * Math.PI);
                    slack = 1.0 + 0.25 * env;
                    sway = Math.sin((u / 880) * Math.PI * 4) * 1.15 * env;
                } else if (u < 1180) {
                    slack = lerp(1.0, 0.12, EASING.smooth((u - 880) / 300));
                } else if (u < 1300) {
                    slack = 0.12;
                } else if (u < 1680) {
                    slack = lerp(0.12, 1.32, EASING.backOut((u - 1300) / 380));
                } else {
                    slack = lerp(1.32, 1.0, EASING.smooth((u - 1680) / (PERIOD - 1680)));
                }
                behindItems += cordMarkup({ x0: topX, y0: topY, x1: slotX, y1: slotY + 1.4, slack, sway, colors });
            } else {
                const outT = elapsed - LOOP_END;
                if (outT < 280) {
                    const p = EASING.in(clamp(outT / 280, 0, 1));
                    behindItems += cordMarkup({
                        x0: lerp(topX, slotX, p),
                        y0: lerp(topY, slotY + 1.4, p),
                        x1: slotX,
                        y1: slotY + 1.4,
                        slack: lerp(1.0, 0.15, p),
                        colors,
                        opacity: clamp(1 - (p - 0.65) / 0.35, 0, 1),
                    });
                }
            }

            const underlay = behindItems ? (behindItems + rig.pocketMaskMarkup(body, face, colors)) : '';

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
