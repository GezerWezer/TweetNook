'use strict';
(function (root, factory) {
    const node = typeof module !== 'undefined' && module.exports;
    const rig = node ? require('../rig.js') : root.NookRig;
    const threads = node ? require('./families/threads.js') : root.NookFamilies['threads'];
    rig.defineAnim(factory(rig, threads), root, node && module);
})(typeof globalThis !== 'undefined' ? globalThis : this, function (rig, threads) {
    // Companion top tile for threads-pull-snap, the fail state: the active post strains until the
    // cord snaps below at u=1080ms and recoils up, then slides off right in lockstep with Nook's
    // broken swaying cord (exitDx = slideP * 15.8) as the next post advances.
    const { LOOP_START, SEAM_HUB, renderQueueBehind, activePost, advancingPost, topAnim } = threads;
    const PERIOD = 3860;
    const LOOP_END = LOOP_START + PERIOD; // 4540
    const DURATION = LOOP_END + 660;      // 5200

    const HUB_CYCLE = [
        [0, null, ...SEAM_HUB],
        [360, 'smooth', 0.30, 0.48, 4.4, -0.044],
        [540, 'smooth', 0.22, 0.36, 3.0, -0.030],
        [980, 'in', 0.48, 0.58, 5.8, -0.072],
        [1078, 'smooth', 0.50, 0.60, 6.0, -0.075],
        [1245, 'backOut', -0.54, -2.15, -7.6, 0.074],
        [1470, 'smooth', 0.14, 0.12, 1.5, -0.012],
        [1820, 'smooth', -0.10, -0.35, -1.6, 0.012],
        [2780, 'smooth', -0.06, -0.28, -1.3, 0.010],
        [3560, 'linear', 0.0, 0.0, 0.0, 0.0],
        [3650, 'snap', 0.24, 0.44, 2.5, -0.028],
        [PERIOD, 'smooth', ...SEAM_HUB],
    ];

    return topAnim({
        id: 'threads-pull-snap-top',
        family: 'Threads Top',
        variant: 'Top: Fail — Bottom-Anchored Post Recoils & Exits',
        order: 233,
        description: 'Bottom-anchored active post strains until the thread snaps below, recoils upward, then slides off-right in lockstep with Nook’s swaying broken cord as the next post moves in.',
        duration: DURATION,
        keyTimes: [0, 680, 1720, 2380, 2940, 3560, 4120, 4540, DURATION],
        loop: [LOOP_START, LOOP_END],
        marks: { pull: LOOP_START, done: LOOP_END },
        hubCycle: HUB_CYCLE,
        cycle(u, hub, colors, rig, remaining) {
            const { clamp, EASING } = rig;
            if (u < 1080) {
                let shakeX = 0;
                if (u >= 800) {
                    const build = clamp((u - 800) / 280, 0, 1);
                    shakeX = Math.sin((u - 800) * 0.20) * (0.18 + 0.30 * build);
                }
                const hubDraw = shakeX ? [hub[0] + shakeX, hub[1], hub[2], hub[3]] : hub;
                return renderQueueBehind(remaining, 0, colors, rig) + activePost(hubDraw, colors);
            }
            let out = '';
            if (u < 3140) {
                const slideP = u > 2780 ? EASING.in(clamp((u - 2780) / 360, 0, 1)) : 0;
                const exitDx = slideP * 15.8;
                const failHub = u > 2780
                    ? [hub[0] + exitDx, hub[1] - Math.sin(slideP * Math.PI) * 0.6, hub[2] + slideP * 7, hub[3]]
                    : hub;
                out += activePost(failHub, colors, clamp(1 - (slideP - 0.65) / 0.35, 0, 1));
            }
            if (u < 2940) return out + renderQueueBehind(remaining, 0, colors, rig);
            const shiftP = EASING.smooth(clamp((u - 2940) / 320, 0, 1));
            out += renderQueueBehind(remaining, shiftP, colors, rig);
            if (remaining > 1) out += advancingPost(u, shiftP, 3260, 300, hub, colors, rig);
            return out;
        },
    });
});
