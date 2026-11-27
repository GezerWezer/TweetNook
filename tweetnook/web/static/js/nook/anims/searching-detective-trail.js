'use strict';
(function (root, factory) {
    const node = typeof module !== 'undefined' && module.exports;
    const rig = node ? require('../rig.js') : root.NookRig;
    const detective = node ? require('./families/detective.js') : root.NookFamilies['detective'];
    rig.defineAnim(factory(rig, detective), root, node && module);
})(typeof globalThis !== 'undefined' ? globalThis : this, function (rig, detective) {
    // Starts and ends each cycle on the family's seam (a hold), so NookPlayer can swap it with
    // the other detective loops at cycle ends.
    const { LOOP_START, SEAM_Y, SEAM_X, SEAM_FACE, SEAM_EYE, SEAM_LOUPE, INTRO } = detective;
    const PERIOD = 2100;
    const LOOP_END = LOOP_START + PERIOD;
    const LOOP = [LOOP_START, LOOP_END];
    const DURATION = LOOP_END + 1360;

    // Loop cycle: duck low and follow a trail along the floor, squat, spring onto tiptoe to
    // inspect the upper-right corner, then sweep the loupe diagonally back across the eye
    // (magnifying it) into the seam.
    const CYCLE = detective.splines({
        bodyY: [
            [0, 'hold', ...SEAM_Y],
            [380, null, -1.00, -0.16],
            [760, null, -0.92, -0.15],
            [900, 'launch', -1.10, -0.17],
            [1130, null, 0.42, 0.05],
            [1600, null, 0.30, 0.04],
            [1880, null, -0.30, -0.09],
            [PERIOD, 'hold', ...SEAM_Y],
        ],
        bodyX: [
            [0, 'hold', ...SEAM_X],
            [380, null, -0.45, -0.70, -2.0],
            [760, null, 0.55, 0.90, 2.4],
            [1140, null, 0.85, 1.15, 3.2],
            [1600, null, 0.80, 1.05, 2.9],
            [1880, null, -0.10, -0.15, -0.6],
            [PERIOD, 'hold', ...SEAM_X],
        ],
        face: [
            [0, 'hold', ...SEAM_FACE],
            [400, null, -0.30, -0.40, -1.30, 0.10, -11, 0.45],
            [780, null, -0.15, 0.25, -1.20, 0.18, -9, 0.50],
            [925, null, -0.28, 0.30, -1.32, 0.15, -10, 0.30],
            [1165, null, 0.82, 0.30, 0.65, 0.45, 5, 0.85],
            [1620, null, 0.68, 0.22, 0.50, 0.35, 3, 0.70],
            [1890, null, -0.15, -0.35, -0.75, 0.25, -5, 0.20],
            [PERIOD, 'hold', ...SEAM_FACE],
        ],
        eye: [
            [0, 'hold', ...SEAM_EYE],
            [360, null, 1.95, -0.55, -0.68, 0.28, 0.78, 3.55],
            [730, null, 2.00, 0.95, -0.62, -0.28, 0.78, 3.55],
            [1110, null, 3.55, 1.65, 1.05, -0.42, 0.88, 3.75],
            [1590, null, 2.65, 1.55, 0.95, -0.48, 0.82, 3.65],
            [1860, null, 2.25, -0.10, 0.05, 0.05, 0.78, 3.60],
            [PERIOD, 'hold', ...SEAM_EYE],
        ],
        loupe: [
            [0, 'hold', ...SEAM_LOUPE],
            [360, null, 12.6, 21.6, 4.75, 44, 1, 1, 0.9],
            [560, null, 15.8, 22.2, 4.75, 88, 1, 1, 0.9],
            [760, null, 19.2, 21.6, 4.8, 132, 1, 1, 0.9],
            [900, null, 20.0, 22.6, 4.8, 136, 1, 1, 0.9],
            [1140, null, 22.4, 11.8, 4.9, 139, 1, 1, 0.9],
            [1270, null, 22.2, 12.4, 4.88, 135, 1, 1, 0.9],
            [1600, null, 22.0, 12.2, 4.88, 134, 1, 1, 0.9],
            [1880, null, 15.8, 16.7, 5.65, 92, 1, 1, 1.0],
            [PERIOD, 'hold', ...SEAM_LOUPE],
        ],
    });
    const ENDING = detective.ending(LOOP_END, DURATION);
    const EXCLAIM_TRACK = detective.exclaimTrack(LOOP_END, DURATION);

    return {
        id: 'searching-detective-trail',
        family: 'Searching',
        variant: 'Detective High & Low Trail',
        order: 21,
        description: 'Alternative detective loop: Nook ducks low to follow a trail along the ground, springs onto tiptoe to inspect the upper-right corner, then sweeps the loupe back across its eye into the shared detective stance.',
        duration: DURATION,
        keyTimes: [0, 300, 1020, 1840, 2410, 2720, 3040, 3660, DURATION],
        loop: LOOP,
        marks: { sweep: LOOP_START, found: LOOP_END },

        render(elapsed, colors, rig) {
            const { set, t } = detective.phase(elapsed, LOOP, INTRO, CYCLE, ENDING);
            const pose = detective.sample(set, t);
            // A wrist wiggle while inspecting high in the upper-right corner, at rest at both ends.
            const w = elapsed - LOOP_START - 1140;
            if (elapsed < LOOP_END && w > 0 && w < 460) {
                const u = w / 460;
                const env = Math.sin(u * Math.PI);
                pose.loupe[3] += Math.sin(u * Math.PI * 2) * 4.2 * env;
                pose.loupe[1] += Math.sin(u * Math.PI * 2) * 0.30 * env;
            }
            return detective.draw(rig, colors, {
                ...pose,
                exclaim: elapsed > LOOP_END ? { values: rig.trackAt(EXCLAIM_TRACK, elapsed), cx: 25.6, cy: 7.5, size: 6.4, angle: 10 } : null,
            });
        },
    };
});
