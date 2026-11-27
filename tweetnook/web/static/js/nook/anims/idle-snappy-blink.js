'use strict';
(function (root, factory) {
    const node = typeof module !== 'undefined' && module.exports;
    const rig = node ? require('../rig.js') : root.NookRig;
    rig.defineAnim(factory(rig), root, node && module);
})(typeof globalThis !== 'undefined' ? globalThis : this, function (rig) {
    // The lid speeds up as it shuts, lands with a slight squish and relaxes while closed, then
    // springs open past the arch and settles. The body bobs with it in one rounded dip and rise;
    // the ear trails the body by about 30ms and the cheek follows the eye open.
    //
    // Hosts ease whatever is on screen into this clip's opening (from: 'match'), so its first
    // ~95ms stays close to rest: the lid starts slowly and the body waits for it.
    const { splineTrack } = rig;

    // [rise]
    const LID = splineTrack([
        [0, 'hold', 4],
        [55, null, 3.68],
        [92, null, 2.8],
        [122, 'land', -0.68],
        [192, 'hold', -0.6],
        [305, 'snap', 4.5],
        [485, 'hold', 4],
    ]);

    // [gazeX, lift, slant, widthScale]
    const GAZE = splineTrack([
        [0, 'hold', 0, 0, 0, 1],
        [58, null, 0, -0.1, 0, 1.02],
        [125, null, 0, 0, 0, 1.05],
        [192, 'hold', 0, 0, 0, 1.05],
        [305, null, 0, 0.25, 0, 0.96],
        [470, 'hold', 0, 0, 0, 1],
    ]);

    // [hop, stretch]
    const BOB = splineTrack([
        [0, 'hold', 0, 0],
        [45, 'hold', 0, 0],
        [150, null, -0.22, -0.028],
        [315, null, 0.22, 0.022],
        [475, 'hold', 0, 0],
    ]);

    // [ear]
    const EAR = splineTrack([
        [0, 'hold', 0],
        [30, 'hold', 0],
        [182, null, -0.15],
        [345, null, 0.45],
        [485, 'hold', 0],
    ]);

    // [cheek, smile]
    const GRIN = splineTrack([
        [0, 'hold', 0, 0],
        [205, 'hold', 0, 0],
        [335, null, 0.2, 2],
        [485, 'hold', 0, 0],
    ]);

    return {
        id: "idle-snappy-blink",
        family: 'Idle',
        variant: "Snappy Blink",
        order: 2,
        description: "Crisp natural blink into a soft curved lid with a springy tall rebound.",
        duration: 485,
        keyTimes: [0,55,95,145,195,250,305,380,485],
        render(elapsed, colors, rig) {
            const [hop, stretch] = BOB(elapsed);
            const [ear] = EAR(elapsed);
            const [cheek, smile] = GRIN(elapsed);
            const [rise] = LID(elapsed);
            const [gazeX, lift, slant, width] = GAZE(elapsed);
            return rig.composeSvg({
                colors,
                pose: {
                    body: { hop, shiftX: 0, stretch, lean: 0, tilt: 0 },
                    face: { ear, earShift: 0, brow: 0, cheek, smile, footLift: 0 },
                    eye: [rise, gazeX, lift, slant, width],
                },
            });
        },
    };
});
