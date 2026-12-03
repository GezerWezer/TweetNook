'use strict';
(function (root, factory) {
    const node = typeof module !== 'undefined' && module.exports;
    const rig = node ? require('../rig.js') : root.NookRig;
    const threads = node ? require('./families/threads.js') : root.NookFamilies['threads'];
    rig.defineAnim(factory(rig, threads), root, node && module);
})(typeof globalThis !== 'undefined' ? globalThis : this, function (rig, threads) {
    // Companion top tile for threads-pull-untangle: the active post strains and jerks down on
    // Nook's frustrated knot tugs, pops up on the whip-snap release, then slides off right for the
    // next post.
    const { LOOP_START, SEAM_HUB, queueCycle, topAnim } = threads;
    const PERIOD = 3960;
    const LOOP_END = LOOP_START + PERIOD; // 4640
    const DURATION = LOOP_END + 660;      // 5300

    const HUB_CYCLE = [
        [0, null, ...SEAM_HUB],
        [240, 'smooth', 0.24, 0.36, 2.8, -0.028],
        [490, 'smooth', 0.16, 0.28, 2.2, -0.020],
        [560, 'snap', 0.34, 0.48, 4.2, -0.044],
        [640, 'out', 0.20, 0.32, 2.6, -0.024],
        [740, 'snap', 0.40, 0.54, 5.2, -0.056],
        [890, 'out', 0.22, 0.34, 2.8, -0.026],
        [1060, 'snap', 0.44, 0.58, 5.6, -0.062],
        [1200, 'smooth', 0.24, 0.38, 3.1, -0.030],
        [1420, 'in', 0.46, 0.58, 5.8, -0.066],
        [1610, 'backOut', -0.42, -1.85, -5.6, 0.064],
        [1880, 'smooth', -0.14, -0.48, -1.5, 0.016],
        [2240, 'smooth', 0.08, 0.14, 0.7, -0.008],
        [3040, 'smooth', 0.0, 0.0, 0.0, 0.0],
        [3680, 'linear', 0.0, 0.0, 0.0, 0.0],
        [3770, 'snap', 0.24, 0.44, 2.5, -0.028],
        [PERIOD, 'smooth', ...SEAM_HUB],
    ];

    return topAnim({
        id: 'threads-pull-untangle-top',
        family: 'Threads Top',
        variant: 'Top: Bottom-Anchored Post Queue (Untangle)',
        order: 232,
        description: 'Bottom-anchored active post jerks downward on Nook’s two frustrated knot tugs, pops cleanly upward when Nook whips the thread straight below, then advances left → right.',
        duration: DURATION,
        keyTimes: [0, 680, 1520, 2140, 2820, 3860, 4240, 4640, DURATION],
        loop: [LOOP_START, LOOP_END],
        marks: { pull: LOOP_START, done: LOOP_END },
        hubCycle: HUB_CYCLE,
        cycle: (u, hub, colors, rig, remaining) => queueCycle(u, hub, remaining, colors, rig, 3040),
    });
});
