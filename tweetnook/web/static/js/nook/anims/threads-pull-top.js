'use strict';
(function (root, factory) {
    const node = typeof module !== 'undefined' && module.exports;
    const rig = node ? require('../rig.js') : root.NookRig;
    const threads = node ? require('./families/threads.js') : root.NookFamilies['threads'];
    rig.defineAnim(factory(rig, threads), root, node && module);
})(typeof globalThis !== 'undefined' ? globalThis : this, function (rig, threads) {
    // Companion top tile for threads-pull: the post queue sits on the bottom edge of the frame
    // (y=20.7..31.3) with nothing above it, so Nook's tile below owns the thread, the spool and the
    // reply bubbles. The active post shakes on Nook's two braced tugs and recoils with it.
    const { LOOP_START, SEAM_HUB, queueCycle, topAnim } = threads;
    const PERIOD = 3760;
    const LOOP_END = LOOP_START + PERIOD; // 4440
    const DURATION = LOOP_END + 660;      // 5100

    const HUB_CYCLE = [
        [0, null, ...SEAM_HUB],
        [360, 'smooth', 0.28, 0.48, 4.2, -0.044],
        [460, 'smooth', 0.26, 0.46, 4.0, -0.042],
        [670, 'smooth', 0.08, 0.16, 1.0, -0.010],
        [960, 'in', 0.42, 0.56, 5.4, -0.064],
        [1055, 'smooth', 0.44, 0.58, 5.6, -0.068],
        [1235, 'backOut', -0.34, -1.55, -4.6, 0.054],
        [1460, 'smooth', -0.08, -0.35, -1.0, 0.012],
        [1680, 'backOut', -0.24, -0.92, -2.5, 0.028],
        [2040, 'smooth', 0.04, 0.08, 0.3, -0.005],
        [2470, 'smooth', 0.14, 0.28, 1.4, -0.016],
        [2860, 'smooth', 0.0, 0.0, 0.0, 0.0],
        [3500, 'linear', 0.0, 0.0, 0.0, 0.0],
        // Sympathetic catch-dip as Nook catches the next post's unrolled thread spool!
        [3585, 'snap', 0.24, 0.44, 2.5, -0.028],
        [PERIOD, 'smooth', ...SEAM_HUB],
    ];

    return topAnim({
        id: 'threads-pull-top',
        family: 'Threads Top',
        variant: 'Top: Bottom-Anchored Post Queue (Tug & Fold)',
        order: 230,
        description: 'Compact bottom-anchored post queue sitting flush above Nook: reacts to Nook’s braced tugs and recoil, then advances left → right when done while reflecting remaining posts.',
        duration: DURATION,
        keyTimes: [0, 680, 1060, 2000, 2700, 3680, 4050, 4440, DURATION],
        loop: [LOOP_START, LOOP_END],
        marks: { pull: LOOP_START, done: LOOP_END },
        hubCycle: HUB_CYCLE,
        cycle(u, hub, colors, rig, remaining) {
            let shakeX = 0;
            if (u >= 360 && u < 460) {
                shakeX = Math.sin((u - 360) * 0.12) * 0.18;
            } else if (u >= 960 && u < 1060) {
                shakeX = Math.sin((u - 960) * 0.15) * 0.26;
            }
            const hubDraw = shakeX ? [hub[0] + shakeX, hub[1], hub[2], hub[3]] : hub;
            return queueCycle(u, hubDraw, remaining, colors, rig, 2860);
        },
    });
});
