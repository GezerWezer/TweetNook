'use strict';
(function (root, factory) {
    const node = typeof module !== 'undefined' && module.exports;
    const rig = node ? require('../rig.js') : root.NookRig;
    rig.defineAnim(factory(rig), root, node && module);
})(typeof globalThis !== 'undefined' ? globalThis : this, function (rig) {
    // A small counter-tilt dip, then the head cocks past -11° and eases back to the pose, the
    // brow lifting for the question. The pose keeps sinking into the tilt while Nook blinks, winds
    // a little deeper, then pops upright past centre and settles. The eye leads each move by about
    // 15ms, the ear trails the body by 30-40ms and the cheek by about 20ms.
    const { splineTrack } = rig;

    // [shiftX, lean, tilt]
    const SWAY = splineTrack([
        [0, 'hold', 0, 0, 0],
        [110, null, 0, 0.15, 1.0],
        [300, 'snap', 0, -0.74, -11.3],
        [450, null, 0, -0.62, -9.8],
        [720, null, 0, -0.64, -10.2],
        [870, null, 0, -0.70, -11.0],
        [1015, 'snap', 0, 0.12, 1.5],
        [1150, null, 0, -0.03, -0.35],
        [1450, 'hold', 0, 0, 0],
    ]);

    // [hop, stretch]
    const BOUNCE = splineTrack([
        [0, 'hold', 0, 0],
        [110, null, -0.3, -0.035],
        [300, 'snap', 0.18, 0.018],
        [450, null, 0.1, 0.01],
        [790, null, 0.08, 0.008],
        [875, null, -0.16, -0.022],
        [1010, 'snap', 0.6, 0.044],
        [1170, null, 0.12, 0.008],
        [1450, 'hold', 0, 0],
    ]);

    // [ear, brow]
    const EAR = splineTrack([
        [0, 'hold', 0, 0],
        [20, 'hold', 0, 0],
        [140, null, -0.22, -0.05],
        [340, 'snap', 1.22, 0.24],
        [480, null, 1.0, 0.2],
        [760, null, 0.9, 0.18],
        [905, null, 0.55, 0.06],
        [1045, 'snap', 1.22, 0.12],
        [1210, null, 0.5, 0.04],
        [1450, 'hold', 0, 0],
    ]);

    // [cheek, smile]
    const GRIN = splineTrack([
        [0, 'hold', 0, 0],
        [120, 'hold', 0, 0],
        [330, 'snap', 0.2, 2],
        [870, null, 0.16, 1.6],
        [1035, 'snap', 1.0, 6.4],
        [1210, null, 0.66, 4],
        [1450, 'hold', 0, 0],
    ]);

    // [rise]: a squint into the dip, wide for the question, one blink while tilted, and a bright
    // lift as Nook pops upright.
    const LID = splineTrack([
        [0, 'hold', 4],
        [100, null, 3.4],
        [290, 'snap', 4.62],
        [520, null, 4.55],
        [585, 'land', -0.5],
        [640, 'hold', -0.45],
        [745, 'snap', 4.58],
        [880, null, 4.5],
        [1005, null, 4.36],
        [1180, null, 4.2],
        [1450, 'hold', 4],
    ]);

    // [gazeX, lift, slant, widthScale]
    const GAZE = splineTrack([
        [0, 'hold', 0, 0, 0, 1],
        [95, null, 0.15, -0.15, 0, 1.02],
        [285, 'snap', -0.62, 0.36, -0.36, 0.95],
        [520, null, -0.58, 0.34, -0.34, 0.95],
        [585, null, -0.42, 0.12, -0.21, 1.04],
        [640, null, -0.4, 0.1, -0.2, 1.04],
        [745, 'snap', -0.52, 0.36, -0.3, 0.96],
        [855, null, -0.48, 0.34, -0.28, 0.96],
        [1000, 'snap', 0.04, 0.86, 0.02, 0.98],
        [1180, null, 0, 0.65, 0, 0.99],
        [1450, 'hold', 0, 0, 0, 1],
    ]);

    return {
        id: "idle-head-cock",
        family: 'Idle',
        variant: "Quizzical Head-Cock",
        order: 4,
        description: "Tilts sideways at -11°, blinks diagonally while tilted, then pops upright.",
        duration: 1450,
        keyTimes: [0,110,315,510,610,755,1025,1190,1450],
        render(elapsed, colors, rig) {
            const [shiftX, lean, tilt] = SWAY(elapsed);
            const [hop, stretch] = BOUNCE(elapsed);
            const [ear, brow] = EAR(elapsed);
            const [cheek, smile] = GRIN(elapsed);
            const [rise] = LID(elapsed);
            const [gazeX, lift, slant, width] = GAZE(elapsed);
            return rig.composeSvg({
                colors,
                pose: {
                    body: { hop, shiftX, stretch, lean, tilt },
                    face: { ear, earShift: 0, brow, cheek, smile, footLift: 0 },
                    eye: [rise, gazeX, lift, slant, width],
                },
            });
        },
    };
});
