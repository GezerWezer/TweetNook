'use strict';
(function (root, factory) {
    const node = typeof module !== 'undefined' && module.exports;
    const rig = node ? require('../rig.js') : root.NookRig;
    const threads = node ? require('./families/threads.js') : root.NookFamilies['threads'];
    rig.defineAnim(factory(rig, threads), root, node && module);
})(typeof globalThis !== 'undefined' ? globalThis : this, function (rig, threads) {
    // Companion Top Tile for threads-pull-twirl (Variant 2: Bottom-Anchored Post Queue).
    // Active post rocks in rhythm with Nook's slack-line sway, pops 3 times for the 3-reply stream
    // below, then slides off-right as the next post advances into place.
    const { LOOP_START, SEAM_HUB, postCardMarkup, renderQueueBehind, composeTopSvg } = threads;
    const PERIOD = 3760;
    const LOOP_END = LOOP_START + PERIOD; // 4440
    const DURATION = LOOP_END + 660;      // 5100

    const HUB_CYCLE = [
        [0, null, ...SEAM_HUB],
        [300, 'smooth', -0.32, -0.22, -2.6, 0.015],
        [600, 'smooth', 0.36, 0.26, 2.9, -0.016],
        [900, 'smooth', -0.34, -0.24, -2.8, 0.018],
        [1130, 'smooth', 0.18, 0.28, 1.5, -0.012],
        [1285, 'snap', 0.40, 0.56, 5.2, -0.056],
        [1420, 'backOut', -0.24, -1.15, -3.2, 0.040],
        [1560, 'smooth', 0.16, 0.34, 1.8, -0.024],
        [1695, 'backOut', -0.26, -1.25, -3.4, 0.042],
        [1830, 'smooth', 0.15, 0.32, 1.7, -0.022],
        [1970, 'backOut', -0.24, -1.15, -3.2, 0.038],
        [2320, 'smooth', 0.08, 0.14, 0.7, -0.008],
        [2860, 'smooth', 0.0, 0.0, 0.0, 0.0],
        [3500, 'linear', 0.0, 0.0, 0.0, 0.0],
        [3585, 'snap', 0.24, 0.44, 2.5, -0.028],
        [PERIOD, 'smooth', ...SEAM_HUB],
    ];

    return {
        id: 'threads-pull-twirl-top',
        family: 'Threads Top',
        variant: 'Top: Bottom-Anchored Post Queue (Slack Sway)',
        order: 231,
        companion: true,
        description: 'Bottom-anchored active post rocks in time with Nook’s slack-line sway, snaps and bounces 3 times with the rapid reply stream below, then advances left → right.',
        duration: DURATION,
        keyTimes: [0, 680, 1320, 2120, 2720, 3680, 4050, 4440, DURATION],
        loop: [LOOP_START, LOOP_END],
        marks: { pull: LOOP_START, done: LOOP_END },

        render(elapsed, colors, rig, { clipId, transparent, remaining: queued }) {
            const remaining = queued ?? 4;
            if (elapsed <= 0 || elapsed >= this.duration) {
                return composeTopSvg({ colors, clipId, transparent, inner: '' });
            }

            const { clamp, lerp, EASING } = rig;
            const hasNext = remaining > 1;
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

                if (u < 2860) {
                    postsLayer += renderQueueBehind(remaining, 0, colors, rig);
                    postsLayer += postCardMarkup({
                        cx: 22.8 + hub[0], cy: 26.0 + hub[1], size: 10.6,
                        tilt: hub[2], stretch: hub[3], color: colors.text,
                    });
                } else {
                    const shiftP = EASING.smooth(clamp((u - 2940) / 300, 0, 1));
                    if (u < 3280) {
                        const exitP = EASING.in(clamp((u - 2920) / 320, 0, 1));
                        postsLayer += postCardMarkup({
                            cx: lerp(22.8, 39.5, exitP), cy: 26.0 - Math.sin(exitP * Math.PI) * 0.8,
                            size: 10.6, tilt: lerp(0, 8, exitP),
                            opacity: clamp(1 - (exitP - 0.65) / 0.35, 0, 1),
                            color: colors.text,
                        });
                    }

                    postsLayer += renderQueueBehind(remaining, shiftP, colors, rig);

                    if (hasNext) {
                        const settled = u >= 3240;
                        let tremorY = 0;
                        let tremorTilt = 0;
                        if (u >= 3240 && u < 3500) {
                            const tp = (u - 3240) / 260;
                            tremorY = Math.sin(tp * Math.PI) * 0.14;
                            tremorTilt = Math.sin(tp * Math.PI * 3) * 0.6;
                        }
                        postsLayer += postCardMarkup({
                            cx: lerp(11.6, 22.8, shiftP) + (settled ? hub[0] : 0),
                            cy: lerp(26.9, 26.0, shiftP) + (settled ? hub[1] + tremorY : 0),
                            size: lerp(8.8, 10.6, shiftP),
                            tilt: (settled ? hub[2] + tremorTilt : 0),
                            stretch: settled ? hub[3] : 0,
                            opacity: lerp(0.65, 1.0, shiftP),
                            color: colors.text,
                        });
                    }
                }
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
