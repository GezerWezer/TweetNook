'use strict';
(function (root, factory) {
    const node = typeof module !== 'undefined' && module.exports;
    const rig = node ? require('../rig.js') : root.NookRig;
    const threads = node ? require('./families/threads.js') : root.NookFamilies['threads'];
    rig.defineAnim(factory(rig, threads), root, node && module);
})(typeof globalThis !== 'undefined' ? globalThis : this, function (rig, threads) {
    // Companion top tile for threads-pull-wait, the pure wait filler: the queue does not advance
    // while Nook waits on the current post, which bobs with its foot taps and dips on the test tug.
    const { LOOP_START, SEAM_HUB, renderQueueBehind, activePost, topAnim } = threads;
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

    return topAnim({
        id: 'threads-pull-wait-top',
        family: 'Threads Top',
        variant: 'Top: Wait Filler (Post Holds in Queue)',
        order: 234,
        description: 'Pure-wait bottom-anchored post queue: the current post stays in the active slot (queue does not advance), bobs calmly with Nook’s foot taps, dips lightly on the test tug, and glides back onto the shared seam.',
        duration: DURATION,
        keyTimes: [0, 680, 1140, 1840, 2320, 2640, 2880, 3080, DURATION],
        loop: [LOOP_START, LOOP_END],
        marks: { wait: LOOP_START, done: LOOP_END },
        hubCycle: HUB_CYCLE,
        cycle: (u, hub, colors, rig, remaining) => renderQueueBehind(remaining, 0, colors, rig) + activePost(hub, colors),
    });
});
