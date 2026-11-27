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
    const PERIOD = 2500;
    const LOOP_END = LOOP_START + PERIOD;
    const LOOP = [LOOP_START, LOOP_END];
    const DURATION = LOOP_END + 1360;
    // gazePull: how far magnification pulls the eye to the lens centre. Low while the lens is up
    // close, so the giant eye can dart inside it.
    const PULL = 0.65;
    const CLOSE_PULL = 0.05;

    // Loop cycle: lift the loupe close in front of the eye; the giant magnified eye darts left,
    // then right, with the head following each dart; lower the loupe to the chin and cock the
    // head to squint suspiciously over the rim, blink, then return to the seam.
    const CYCLE = detective.splines({
        bodyY: [
            [0, 'hold', ...SEAM_Y],
            [330, null, 0.24, 0.035],
            [450, 'hold', 0.17, 0.02],
            [1240, 'hold', 0.17, 0.02],
            [1500, null, -0.36, -0.075],
            [1820, null, -0.34, -0.07],
            [1910, null, -0.48, -0.09],
            [2060, null, -0.32, -0.065],
            [2160, null, -0.34, -0.07],
            [PERIOD, 'hold', ...SEAM_Y],
        ],
        bodyX: [
            [0, 'hold', ...SEAM_X],
            [340, null, -0.15, -0.25, -0.6],
            [560, null, -0.48, -0.80, -2.1],
            [840, 'hold', -0.45, -0.75, -2.0],
            [1080, null, 0.52, 0.85, 2.3],
            [1160, null, 0.46, 0.76, 2.05],
            [1240, 'hold', 0.45, 0.75, 2.0],
            [1520, null, 0.36, 1.12, 7.0],
            [1820, null, 0.38, 1.15, 6.7],
            [1915, null, 0.34, 1.05, 6.2],
            [2065, null, 0.36, 1.10, 6.55],
            [2160, null, 0.32, 1.00, 6.1],
            [PERIOD, 'hold', ...SEAM_X],
        ],
        face: [
            [0, 'hold', ...SEAM_FACE],
            [360, null, 0.60, -0.10, 0.25, 0.25, 0, 0.15],
            [470, null, 0.52, -0.08, 0.22, 0.24, -0.5, 0.12],
            [580, null, 0.82, -0.36, 0.22, 0.20, -2, 0.10],
            [860, null, 0.78, -0.32, 0.20, 0.20, -2, 0.10],
            [1100, null, 0.74, 0.38, 0.22, 0.22, -2, 0.10],
            [1260, null, 0.65, 0.32, 0.18, 0.20, -3, 0.10],
            [1540, null, 1.14, 0.25, -1.32, 0.05, -10, 0.25],
            [1840, null, 1.18, 0.28, -1.36, 0.05, -10, 0.25],
            [1930, null, 0.82, 0.20, -1.42, 0, -11, 0.10],
            [2085, null, 1.16, 0.26, -1.32, 0.08, -9, 0.22],
            [2175, null, 1.05, 0.20, -1.30, 0.08, -9, 0.20],
            [PERIOD, 'hold', ...SEAM_FACE],
        ],
        eye: [
            [0, 'hold', ...SEAM_EYE],
            [330, null, 2.40, -0.25, 0.05, 0.05, 0.82, 3.65],
            [430, 'hold', 2.38, -0.30, 0.05, 0.06, 0.82, 3.65],
            [520, 'hold', 2.35, -2.0, 0.05, 0.18, 0.82, 3.65],
            [800, 'hold', 2.35, -1.92, 0.05, 0.16, 0.82, 3.65],
            [950, 'hold', 2.35, 2.0, 0.05, -0.18, 0.82, 3.65],
            [1215, null, 2.30, 1.92, 0.05, -0.16, 0.82, 3.65],
            [1500, null, 1.65, 0.65, 0.56, -0.45, 0.86, 3.70],
            [1820, 'hold', 1.62, 0.68, 0.58, -0.46, 0.86, 3.70],
            // A skeptical blink while peeking over the rim
            [1890, 'hold', -0.25, 0.55, 0.35, -0.20, 0.96, 3.80],
            [1940, 'hold', -0.25, 0.55, 0.35, -0.20, 0.96, 3.80],
            [2030, null, 1.68, 0.65, 0.56, -0.45, 0.86, 3.70],
            [2150, null, 1.64, 0.60, 0.50, -0.42, 0.86, 3.70],
            [PERIOD, 'hold', ...SEAM_EYE],
        ],
        loupe: [
            [0, 'hold', ...SEAM_LOUPE, PULL],
            [330, null, 16.0, 16.3, 5.95, 113, 1, 1, 1, CLOSE_PULL],
            [440, null, 15.7, 16.55, 6.0, 108, 1, 1, 1, CLOSE_PULL],
            [540, 'hold', 15.1, 16.5, 6.0, 104, 1, 1, 1, CLOSE_PULL],
            [820, 'hold', 15.1, 16.5, 6.0, 104, 1, 1, 1, CLOSE_PULL],
            [990, null, 17.05, 16.45, 6.0, 122, 1, 1, 1, CLOSE_PULL],
            [1060, null, 16.85, 16.5, 5.97, 119, 1, 1, 1, CLOSE_PULL],
            [1240, 'hold', 16.8, 16.5, 5.95, 119, 1, 1, 1, CLOSE_PULL],
            // Dip the glass to chin level so Nook peeks right over the top rim
            [1470, null, 16.5, 23.9, 4.35, 160, 1, 1, 0, PULL],
            [1560, null, 16.5, 23.35, 4.4, 157, 1, 1, 0, PULL],
            [2140, 'hold', 16.4, 23.5, 4.4, 156, 1, 1, 0, PULL],
            [PERIOD, 'hold', ...SEAM_LOUPE, PULL],
        ],
    });
    const ENDING = detective.ending(LOOP_END, DURATION);
    const EXCLAIM_TRACK = detective.exclaimTrack(LOOP_END, DURATION);

    return {
        id: 'searching-detective-closeup',
        family: 'Searching',
        variant: 'Detective Lens Peer & Squint',
        order: 22,
        description: 'Alternative detective loop: Nook holds the magnifying glass right up to its eye—darting its huge magnified eye left and right—then dips the glass to squint skeptically over the top rim with a quick blink before returning to stance.',
        duration: DURATION,
        keyTimes: [0, 300, 1180, 2260, 2540, 3120, 3440, 4060, DURATION],
        loop: LOOP,
        marks: { sweep: LOOP_START, found: LOOP_END },

        render(elapsed, colors, rig) {
            const { set, t } = detective.phase(elapsed, LOOP, INTRO, CYCLE, ENDING);
            const pose = detective.sample(set, t);
            // The intro and ending have no gazePull channel: they use the family's default.
            const gazePull = set === CYCLE ? pose.loupe[7] : PULL;
            return detective.draw(rig, colors, {
                ...pose,
                gazePull,
                exclaim: elapsed > LOOP_END ? { values: rig.trackAt(EXCLAIM_TRACK, elapsed), cx: 25.6, cy: 7.5, size: 6.4, angle: 10 } : null,
            });
        },
    };
});
