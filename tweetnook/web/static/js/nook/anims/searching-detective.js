'use strict';
(function (root, factory) {
    const node = typeof module !== 'undefined' && module.exports;
    const rig = node ? require('../rig.js') : root.NookRig;
    const detective = node ? require('./families/detective.js') : root.NookFamilies['detective'];
    rig.defineAnim(factory(rig, detective), root, node && module);
})(typeof globalThis !== 'undefined' ? globalThis : this, function (rig, detective) {
    const { LOOP_START, SEAM_Y, SEAM_X, SEAM_FACE, SEAM_EYE, SEAM_LOUPE, BELOW, INTRO } = detective;
    const DURATION = 3130;
    const LOOP_END = 1720;
    const FOUND = 1725;

    // The sweep the host pingpongs: from the seam, wind the loupe back a touch, sweep right,
    // lingering as the lens passes over the eye (which it magnifies), and ease into the right
    // side. Both ends are holds, so each pingpong turn is cushioned.
    const RIGHT_Y = [-0.42, -0.13];
    const RIGHT_X = [1.0, 1.55, 3.5];
    const RIGHT_FACE = [0.12, 0.50, -1.15, 0.30, -8, 0.40];
    const RIGHT_EYE = [2.0, 1.9, -0.15, -0.55, 0.73, 3.55];
    const RIGHT_LOUPE = [23.5, 18.0, 4.85, 126, 1, 1, 1];
    const SWEEP = detective.splines({
        bodyY: [
            [LOOP_START, 'hold', ...SEAM_Y],
            [800, null, -0.62, -0.145],
            [1250, null, -0.30, -0.08],
            [LOOP_END, 'hold', ...RIGHT_Y],
        ],
        bodyX: [
            [LOOP_START, 'hold', ...SEAM_X],
            [820, null, -0.88, -1.42, -3.6],
            [1290, null, 0.15, 0.22, 0.5],
            [1530, null, 1.05, 1.62, 3.65],
            [LOOP_END, 'hold', ...RIGHT_X],
        ],
        face: [
            [LOOP_START, 'hold', ...SEAM_FACE],
            [830, null, 0.28, -0.62, -1.08, 0.20, -8, 0.22],
            [1290, null, -0.22, -0.30, -0.62, 0.35, -4, 0.10],
            [LOOP_END, 'hold', ...RIGHT_FACE],
        ],
        eye: [
            [LOOP_START, 'hold', ...SEAM_EYE],
            [780, null, 2.10, -1.60, -0.10, 0.42, 0.75, 3.55],
            [1200, null, 2.20, 0.15, 0, 0, 0.76, 3.6],
            [1450, null, 2.0, 1.95, -0.15, -0.55, 0.73, 3.55],
            [LOOP_END, 'hold', ...RIGHT_EYE],
        ],
        loupe: [
            [LOOP_START, 'hold', ...SEAM_LOUPE],
            [790, null, 9.2, 18.6, 4.8, 49, 1, 1, 1],
            [1020, null, 13.4, 17.6, 5.1, 70, 1, 1, 1],
            [1250, null, 16.3, 16.9, 5.6, 88, 1, 1, 1],
            [1440, null, 22.9, 17.7, 5.0, 122, 1, 1, 1],
            [LOOP_END, 'hold', ...RIGHT_LOUPE],
        ],
    });

    // Found: a jolt as Nook spots the clue, a squat, a hop with the "!", a cushioned
    // landing, then the loupe drops out through the bottom edge as Nook settles.
    const FIND = detective.splines({
        bodyY: [
            [LOOP_END, 'hold', ...RIGHT_Y],
            [1785, null, -0.30, -0.10],
            [1900, 'launch', -0.68, -0.175],
            [2035, null, 1.35, 0.05],
            [2180, null, 1.18, 0.035],
            [2370, 'hit', 0, 0],
            [2445, null, -0.32, -0.10],
            [2630, null, 0.10, 0.02],
            [2800, null, -0.04, -0.02],
            [3080, 'hold', 0, 0],
            [DURATION, 'hold', 0, 0],
        ],
        bodyX: [
            [LOOP_END, 'hold', ...RIGHT_X],
            [1800, null, 1.1, 1.7, 3.8],
            [2040, null, -0.35, -0.40, -2.1],
            [2445, null, -0.10, -0.30, -0.8],
            [2730, null, -0.45, -0.75, -1.7],
            [2920, null, 0.10, 0.18, 0.45],
            [3080, 'hold', 0, 0, 0],
            [DURATION, 'hold', 0, 0, 0],
        ],
        face: [
            [LOOP_END, 'hold', ...RIGHT_FACE],
            [1805, null, 1.45, 0.25, 1.05, 0.95, 8, 0.10],
            [1895, null, 1.18, 0.20, 0.88, 1.05, 10, 0],
            [2050, null, 0.78, 0.15, 0.72, 1.45, 16, 1.25],
            [2480, null, -0.32, -0.15, 0.35, 1.05, 12, 0],
            [2740, null, 0.28, -0.20, 0.15, 0.55, 6, 0.15],
            [2945, null, -0.06, 0.04, -0.04, 0.12, 1.5, 0],
            [3085, 'hold', 0, 0, 0, 0, 0, 0],
            [DURATION, 'hold', 0, 0, 0, 0, 0, 0],
        ],
        eye: [
            [LOOP_END, 'hold', ...RIGHT_EYE],
            [1790, null, 5.05, 1.45, 0.45, -0.15, 1.05, 4.15],
            [1885, null, 4.50, 1.10, 0.25, 0, 1.02, 4.05],
            [2040, null, 4.85, 0.55, 0.55, -0.10, 1.04, 4.05],
            [2455, null, 3.65, 0.20, 0.15, 0, 1.02, 4.0],
            [2720, null, 4.10, -0.45, 0.05, 0.10, 1.0, 4.0],
            [2940, null, 3.96, 0.05, 0, 0, 1, 4],
            [3085, 'hold', 4, 0, 0, 0, 1, 4],
            [DURATION, 'hold', 4, 0, 0, 0, 1, 4],
        ],
        loupe: [
            [LOOP_END, 'hold', ...RIGHT_LOUPE],
            [1800, null, 23.7, 17.6, 4.92, 130, 1, 1, 0.15],
            [2040, null, 23.0, 20.6, 4.3, 144, 1, 1, 0],
            [2436, null, 21.5, 20.2, 4.3, 136, 1, 1, 0],
            [2610, null, 16.5, 24.6, 4.25, 112, 1, 1, 0],
            [2800, 'hold', 12.5, BELOW + 2, 4.25, 96, 1, 1, 0],
            [DURATION, 'hold', 12.5, BELOW + 2, 4.25, 96, 1, 1, 0],
        ],
    });
    const EXCLAIM_TRACK = detective.exclaimTrack(FOUND, DURATION);

    return {
        id: 'searching-detective',
        family: 'Searching',
        variant: 'Detective Loupe Scan',
        order: 20,
        description: 'Nook crouches into detective mode as a magnifying glass swings up and sweeps left and right, magnifying its eye whenever the lens passes over it, then spots a clue with a perked ! hop and drops the loupe away.',
        duration: DURATION,
        keyTimes: [0, 300, 650, 1250, 1741, 2035, 2443, 2730, 3130],
        loop: [LOOP_START, LOOP_END],
        loopMode: 'pingpong',
        marks: { sweep: LOOP_START, found: FOUND },
        variants: ['searching-detective', 'searching-detective-trail', 'searching-detective-closeup'],

        render(elapsed, colors, rig) {
            const set = elapsed < LOOP_START ? INTRO : elapsed <= LOOP_END ? SWEEP : FIND;
            const pose = detective.sample(set, elapsed);
            // Small investigative wiggles of the loupe while it inspects each side; each starts and
            // ends at rest, so the seam and the pingpong turns stay still.
            if (elapsed > LOOP_START && elapsed < 860) {
                const u = (elapsed - LOOP_START) / (860 - LOOP_START);
                const env = Math.sin(u * Math.PI);
                pose.loupe[3] += Math.sin(u * Math.PI * 2) * 4.0 * env;
                pose.loupe[1] += Math.sin(u * Math.PI * 2) * 0.30 * env;
            }
            if (elapsed > 1460 && elapsed < LOOP_END) {
                const u = (elapsed - 1460) / (LOOP_END - 1460);
                const env = Math.sin(u * Math.PI);
                pose.loupe[3] -= Math.sin(u * Math.PI * 2) * 3.5 * env;
                pose.loupe[1] += Math.sin(u * Math.PI * 2) * 0.25 * env;
            }
            return detective.draw(rig, colors, {
                ...pose,
                exclaim: { values: rig.trackAt(EXCLAIM_TRACK, elapsed), cx: 27.2, cy: 6.8, size: 7.0, angle: 11 },
            });
        },
    };
});
