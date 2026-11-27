'use strict';
(function (root, factory) {
    const node = typeof module !== 'undefined' && module.exports;
    const rig = node ? require('../rig.js') : root.NookRig;
    rig.defineAnim(factory(rig), root, node && module);
})(typeof globalThis !== 'undefined' ? globalThis : this, function (rig) {
    // The eye widens a beat before a mild pullback, then two quick blinks while the body drifts
    // back toward centre, and Nook warms into a cheek-lifted smile, leaning right. The ear trails
    // the body by about 20ms and the cheek by about 15ms.
    const { splineTrack } = rig;

    // [shiftX, lean, tilt]
    const SWAY = splineTrack([
        [0, 'hold', 0, 0, 0],
        [15, 'hold', 0, 0, 0],
        [122, 'snap', 0, -0.68, -2.3],
        [300, null, 0, -0.5, -1.7],
        [500, null, 0, -0.25, -0.8],
        [650, 'snap', 0, 0.48, 2.15],
        [850, null, 0, 0.34, 1.45],
        [1140, 'hold', 0, 0, 0],
    ]);

    // [hop, stretch]
    const BOUNCE = splineTrack([
        [0, 'hold', 0, 0],
        [15, 'hold', 0, 0],
        [120, 'snap', 0.22, 0.036],
        [500, null, -0.2, -0.025],
        [645, 'snap', 0.42, 0.031],
        [850, null, 0.24, 0.014],
        [1140, 'hold', 0, 0],
    ]);

    // [ear]
    const EAR = splineTrack([
        [0, 'hold', 0],
        [35, 'hold', 0],
        [140, 'snap', 0.98],
        [300, null, 0.55],
        [512, null, 0.18],
        [668, 'snap', 1.04],
        [870, null, 0.6],
        [1140, 'hold', 0],
    ]);

    // [cheek, smile]
    const GRIN = splineTrack([
        [0, 'hold', 0, 0],
        [30, 'hold', 0, 0],
        [130, 'snap', -0.1, -1],
        [510, null, 0, 0],
        [660, 'snap', 1.28, 7.2],
        [860, null, 1.0, 5],
        [1140, 'hold', 0, 0],
    ]);

    // [rise]: a wide startle, then two blinks; each lid lands shut and springs back open.
    const LID = splineTrack([
        [0, 'hold', 4],
        [100, 'snap', 4.68],
        [182, 'land', -0.62],
        [250, 'hold', -0.55],
        [345, 'snap', 3.6],
        [418, 'land', -0.66],
        [490, 'hold', -0.6],
        [625, 'snap', 3.2],
        [830, null, 3.25],
        [1130, 'hold', 4],
    ]);

    // [gazeX, lift, slant, widthScale]
    const GAZE = splineTrack([
        [0, 'hold', 0, 0, 0, 1],
        [100, 'snap', -0.3, 0.25, 0, 0.94],
        [182, null, -0.2, 0, 0, 1.05],
        [250, null, -0.2, 0, 0, 1.05],
        [345, 'snap', -0.1, 0.15, 0, 1],
        [418, null, 0, 0, 0, 1.06],
        [490, null, 0, 0, 0, 1.06],
        [625, 'snap', 0.35, 1.2, 0.12, 1.02],
        [830, null, 0.25, 1.05, 0.08, 1.01],
        [1130, 'hold', 0, 0, 0, 1],
    ]);

    return {
        id: "idle-double-take",
        family: 'Idle',
        variant: "Surprised Double-Blink",
        order: 5,
        description: "Mild pullback and rapid double-blink, warming into a cheek-lifted smile.",
        duration: 1140,
        keyTimes: [0,115,220,350,460,640,840,990,1140],
        render(elapsed, colors, rig) {
            const [shiftX, lean, tilt] = SWAY(elapsed);
            const [hop, stretch] = BOUNCE(elapsed);
            const [ear] = EAR(elapsed);
            const [cheek, smile] = GRIN(elapsed);
            const [rise] = LID(elapsed);
            const [gazeX, lift, slant, width] = GAZE(elapsed);
            return rig.composeSvg({
                colors,
                pose: {
                    body: { hop, shiftX, stretch, lean, tilt },
                    face: { ear, earShift: 0, brow: 0, cheek, smile, footLift: 0 },
                    eye: [rise, gazeX, lift, slant, width],
                },
            });
        },
    };
});
