'use strict';
(function (root, factory) {
    const node = typeof module !== 'undefined' && module.exports;
    const rig = node ? require('../rig.js') : root.NookRig;
    const unfurls = node ? require('./families/unfurls.js') : root.NookFamilies['unfurls'];
    rig.defineAnim(factory(rig, unfurls), root, node && module);
})(typeof globalThis !== 'undefined' ? globalThis : this, function (rig, unfurls) {
    // Unfurls 4 — Wait Filler (Slow Host / Waiting for Response):
    // A pending bare link rises smoothly out of Nook's pocket and hangs un-unfurled while the host
    // is slow. Nook cocks its head, gives a warm slow blink, taps its foot twice with crisp planted
    // floor holds, and gives a hopeful upward nudge that bumps the link up — where it settles back
    // un-unfurled for a readable beat before sinking cleanly behind the brow (pocketMaskMarkup).
    const { LOOP_START, SEAM_Y, SEAM_X, SEAM_FACE, SEAM_EYE, LINK } = unfurls;
    const PERIOD = 3000;
    const LOOP_END = LOOP_START + PERIOD; // 3540
    const LOOP = [LOOP_START, LOOP_END];
    const DURATION = LOOP_END + 900;      // 4440

    // Loop clock p in [0..3000ms]:
    //   0..460:     the pending link rises smoothly out of the pocket into the sky
    //   460..1260:  a curious head-cock and a slow, cushioned patient blink
    //   1260..1920: two crisp foot taps with planted floor holds
    //   1920..2440: a hopeful nudge bumps the link up; it settles and holds un-unfurled
    //   2440..3000: Nook relaxes and the link sinks back into the pocket -> seam
    const CYCLE = unfurls.splines({
        bodyY: [
            [0, 'hold', ...SEAM_Y],
            [460, null, -2.06, -0.116],
            [860, null, -2.12, -0.122],
            [1260, null, -2.18, -0.128],
            [1405, null, -1.98, -0.108],
            [1555, null, -2.22, -0.132],
            [1735, null, -1.96, -0.106],
            [1890, null, -2.26, -0.136],
            [2050, null, -1.70, -0.078],
            [2280, null, -1.94, -0.104],
            [2560, null, -2.16, -0.126],
            [PERIOD, 'hold', ...SEAM_Y],
        ],
        bodyX: [
            [0, 'hold', ...SEAM_X],
            [460, null, -0.52, -0.36, -2.0],
            [875, null, -0.64, -0.92, -5.4],
            [1255, null, -0.56, -0.62, -3.6],
            [1560, null, -0.50, -0.30, -1.8],
            [1890, null, -0.48, -0.16, -0.9],
            [2065, null, -0.42, 0.22, 1.2],
            [2360, null, -0.46, 0.08, 0.4],
            [2620, null, -0.48, -0.06, -0.4],
            [PERIOD, 'hold', ...SEAM_X],
        ],
        face: [
            [0, 'hold', ...SEAM_FACE],
            [480, null, 0.80, 0.10, 0.42, 0.32, 3, 0, 0],
            [890, null, 0.28, -0.32, -0.12, 0.14, 1, 0, 0],
            [1265, null, -0.04, -0.20, -0.14, 0.10, 1, 0, 0],
            [1420, null, 0.28, -0.08, 0.02, 0.18, 2, 0, 0],
            [1570, null, 0.04, -0.12, -0.04, 0.12, 1, 0, 0],
            [1750, null, 0.36, -0.04, 0.12, 0.20, 2, 0, 0],
            [1900, null, 0.18, -0.06, 0.16, 0.18, 2, 0, 0],
            [2075, null, 0.92, 0.16, 0.54, 0.42, 4.5, 0, 0],
            [2340, null, 0.86, 0.12, 0.46, 0.38, 4, 0, 0],
            [2580, null, 0.44, 0.06, 0.28, 0.28, 3, 0, 0],
            [PERIOD, 'hold', ...SEAM_FACE],
        ],
        foot: [
            [0, 'hold', 0],
            [1280, 'hold', 0],
            [1415, null, 1.84],
            [1545, 'hold', 0],
            [1625, 'hold', 0],
            [1755, null, 1.88],
            [1885, 'hold', 0],
            [1955, 'hold', 0],
            [2060, null, 0.34],
            [2200, 'hold', 0],
            [PERIOD, 'hold', 0],
        ],
        eye: [
            [0, 'hold', ...SEAM_EYE],
            [300, null, 4.30, 0.40, 1.06, -0.05, 0.97],
            [480, null, 4.32, 0.25, 1.10, -0.04, 0.97],
            [840, null, 3.45, 0.18, 1.02, -0.18, 0.98],
            [990, null, 0.34, 0.15, 0.44, 0, 1.04],
            [1100, null, 0.42, 0.16, 0.46, -0.02, 1.04],
            [1270, null, 3.38, 0.20, 0.98, -0.14, 0.98],
            [1820, null, 3.52, 0.24, 0.96, -0.08, 0.98],
            [2055, null, 4.40, 0.26, 1.18, -0.04, 0.96],
            [2380, null, 4.26, 0.30, 1.10, -0.04, 0.96],
            [2640, null, 3.88, 0.34, 0.86, -0.06, 0.97],
            [PERIOD, 'hold', ...SEAM_EYE],
        ],
    });
    const END = unfurls.ending(LOOP_END, DURATION, { calm: true });

    // The pending link: rises smoothly out of the pocket, sways gently, bobs upward as Nook nudges,
    // settles back for a clear un-unfurled hold, and sinks cleanly behind the brow.
    const RISE = [60, 460];
    const HANG = rig.splineTrack([
        [RISE[1], 'hold', 19.2, 4.72, 0],
        [900, null, 19.12, 5.00, 2.5],
        [1380, null, 19.26, 4.58, -1.4],
        [1860, null, 19.18, 4.94, 1.6],
        [1985, 'hold', 19.2, 4.86, 0.4],
        [2115, null, 19.28, 3.94, -4.2],
        [2290, 'hold', 19.22, 4.74, -1.0],
        [2440, 'hold', 19.22, 4.74, -1.0],
    ]);
    const SINK = [2440, 2810];

    return {
        id: 'unfurls-wait',
        family: 'Unfurls',
        variant: 'Wait Filler: Slow Host Link',
        order: 253,
        description: 'A pending bare link rises from Nook’s pocket and stalls un-unfurled on a slow host. Nook cocks its head, taps its foot twice, gives a hopeful nudge, and the link sinks back cleanly.',
        duration: DURATION,
        keyTimes: [0, 540, 1080, 1440, 1955, 2595, 2900, 3540, DURATION],
        loop: [LOOP_START, LOOP_END],
        marks: { wait: LOOP_START, done: LOOP_END },
        render(elapsed, colors, rig) {
            const { lerp, EASING } = rig;
            const { body, face, eye } = unfurls.poseAt(elapsed, LOOP, CYCLE, END);

            let underlay = '';

            if (elapsed > LOOP_START && elapsed < LOOP_END) {
                const p = (elapsed - LOOP_START) % PERIOD;

                if (p > RISE[0] && p < SINK[1]) {
                    let link;
                    if (p < RISE[1]) {
                        const [sx, sy] = rig.worldPoint(body, 19.2, 9 - face.brow + 6.4);
                        const u = (p - RISE[0]) / (RISE[1] - RISE[0]);
                        const s = EASING.smooth(u);
                        link = [lerp(sx, 19.2, s), lerp(sy, 4.72, s), lerp(-6, 0, s)];
                    } else if (p < SINK[0]) {
                        link = HANG(p);
                    } else {
                        link = unfurls.stow(body, face, HANG(SINK[0]), (p - SINK[0]) / (SINK[1] - SINK[0]), { angle: -6 });
                    }
                    underlay = unfurls.icon(rig, 'link', colors, link, LINK) + rig.pocketMaskMarkup(body, face, colors);
                }
            }

            return rig.composeSvg({
                colors,
                pose: { body, face, eye },
                underlay,
                shadow: null,
            });
        },
    };
});
