'use strict';
(function (root, factory) {
    const node = typeof module !== 'undefined' && module.exports;
    const rig = node ? require('../rig.js') : root.NookRig;
    rig.defineAnim(factory(rig), root, node && module);
})(typeof globalThis !== 'undefined' ? globalThis : this, function (rig) {
    // Three poses, each held: listening, looking left, looking right. The ear shoots up alone and
    // Nook stands tall and still to listen. Then the eye goes left and the body follows it, and
    // both stay. One blink covers the crossing, with a dip as the weight passes through the middle,
    // and the lean out to the right is bigger and held longest, because that is the look that
    // matters. The eye leads each body move by about 100ms, so where Nook is about to go is
    // always readable; the ear drags behind by about 30ms.
    const { splineTrack } = rig;

    // [lean, tilt]
    const SWAY = splineTrack([
        [0, 'hold', 0, 0],
        [540, 'hold', 0, 0],
        [800, 'out', -1.75, -4.2],
        [1290, 'hold', -1.6, -3.9],
        [1590, 'smooth', 2.55, 3.3],
        [2220, null, 2.4, 3.05],
        [2560, 'hold', 0, 0],
    ]);

    // [stretch]
    const BOUNCE = splineTrack([
        [0, 'hold', 0],
        [60, null, -0.02],
        [250, 'out', 0.045],
        [540, null, 0.038],
        [660, null, 0.02],
        [800, null, 0.04],
        [1050, null, 0.026],
        [1290, null, 0.036],
        [1440, null, -0.05],
        [1600, null, 0.066],
        [1920, null, 0.048],
        [2220, null, 0.062],
        [2420, null, -0.02],
        [2620, 'hold', 0],
    ]);

    // [ear, earShift]
    const EAR = splineTrack([
        [0, 'hold', 0, 0],
        [50, 'hold', 0, 0],
        [200, 'out', 1.65, 0],
        [540, null, 1.52, 0],
        [680, null, 1.3, 0.22],
        [840, null, 1.45, 0.04],
        [1290, null, 1.35, 0],
        [1450, null, 0.8, -0.26],
        [1640, null, 1.35, -0.05],
        [2230, null, 1.2, 0],
        [2450, null, 0.1, 0.1],
        [2700, 'hold', 0, 0],
    ]);

    // [brow]
    const BROW = splineTrack([
        [0, 'hold', 0],
        [90, 'hold', 0],
        [240, 'out', 0.3],
        [540, null, 0.28],
        [790, null, 0.15],
        [1290, null, 0.12],
        [1410, null, -0.25],
        [1580, null, 0.75],
        [2220, null, 0.68],
        [2430, null, -0.1],
        [2660, 'hold', 0],
    ]);

    // [cheek, smile]
    const GRIN = splineTrack([
        [0, 'hold', 0, 0],
        [540, 'hold', 0, 0],
        [800, null, 0.15, 1.6],
        [1290, null, 0.15, 1.6],
        [1610, null, 0.45, 3.6],
        [2230, null, 0.42, 3.4],
        [2720, 'hold', 0, 0],
    ]);

    // [rise]
    const LID = splineTrack([
        [0, 'hold', 4],
        [80, 'hold', 4],
        [230, 'out', 4.7],
        [540, null, 4.6],
        [1240, null, 4.5],
        [1335, 'land', -0.3],
        [1385, 'hold', -0.25],
        [1510, 'snap', 4.8],
        [2210, null, 4.7],
        [2360, null, 2.4],
        [2660, 'hold', 4],
    ]);

    // [gazeX, lift, slant, widthScale]
    const GAZE = splineTrack([
        [0, 'hold', 0, 0, 0, 1],
        [80, 'hold', 0, 0, 0, 1],
        [230, 'out', 0, 0.4, 0, 0.97],
        [470, 'hold', 0, 0.38, 0, 0.97],
        [620, 'snap', -1.65, 0.35, -0.25, 1],
        [1240, null, -1.56, 0.32, -0.23, 1],
        [1335, null, -1.1, 0.1, -0.12, 1.04],
        [1385, null, 0.4, 0.2, 0, 1.02],
        [1510, null, 1.45, 0.56, 0.19, 0.98],
        [2210, null, 1.42, 0.46, 0.18, 1],
        [2380, null, 0.4, 0, 0, 1.02],
        [2680, 'hold', 0, 0, 0, 1],
    ]);

    return {
        id: "idle-curious-scout",
        family: 'Idle',
        variant: "Curious Scout",
        order: 1,
        description: "Ear perks at a sound and it listens, looks left, then blinks across to lean out and look right.",
        duration: 2800,
        keyTimes: [0,210,540,790,1250,1390,1600,2230,2800],
        render(elapsed, colors, rig) {
            const [lean, tilt] = SWAY(elapsed);
            const [stretch] = BOUNCE(elapsed);
            const [ear, earShift] = EAR(elapsed);
            const [brow] = BROW(elapsed);
            const [cheek, smile] = GRIN(elapsed);
            const [rise] = LID(elapsed);
            const [gazeX, lift, slant, width] = GAZE(elapsed);
            return rig.composeSvg({
                colors,
                pose: {
                    body: rig.plant({ stretch, lean, tilt }, cheek),
                    face: { ear, earShift, brow, cheek, smile, footLift: 0 },
                    eye: [rise, gazeX, lift, slant, width],
                },
            });
        },
    };
});
