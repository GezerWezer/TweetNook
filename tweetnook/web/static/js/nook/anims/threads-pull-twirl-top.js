'use strict';
(function (root, factory) {
    const node = typeof module !== 'undefined' && module.exports;
    const rig = node ? require('../rig.js') : root.NookRig;
    const threads = node ? require('./families/threads.js') : root.NookFamilies['threads'];
    rig.defineAnim(factory(rig, threads), root, node && module);
})(typeof globalThis !== 'undefined' ? globalThis : this, function (rig, threads) {
    // Companion top tile for threads-pull-twirl: the active post rocks with Nook's slack-line sway
    // and pops three times for the three-reply stream below, then slides off right as the next
    // post advances.
    const { LOOP_START, SEAM_HUB, queueCycle, topAnim } = threads;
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

    return topAnim({
        id: 'threads-pull-twirl-top',
        family: 'Threads Top',
        variant: 'Top: Bottom-Anchored Post Queue (Slack Sway)',
        order: 231,
        description: 'Bottom-anchored active post rocks in time with Nook’s slack-line sway, snaps and bounces 3 times with the rapid reply stream below, then advances left → right.',
        duration: DURATION,
        keyTimes: [0, 680, 1320, 2120, 2720, 3680, 4050, 4440, DURATION],
        loop: [LOOP_START, LOOP_END],
        marks: { pull: LOOP_START, done: LOOP_END },
        hubCycle: HUB_CYCLE,
        cycle: (u, hub, colors, rig, remaining) => queueCycle(u, hub, remaining, colors, rig, 2860),
    });
});
