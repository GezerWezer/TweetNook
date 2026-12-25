'use strict';
(function (root, factory) {
    const node = typeof module !== 'undefined' && module.exports;
    const rig = node ? require('../rig.js') : root.NookRig;
    rig.defineAnim(factory(rig), root, node && module);
})(typeof globalThis !== 'undefined' ? globalThis : this, function (rig) {
    // A light blink that belongs to the eye. The body stays put: anything more than the brow
    // giving a hair and the ear lifting as the eye opens makes a blink look like effort.
    //
    // Hosts ease whatever is on screen into this clip's opening (from: 'match'), so its first
    // ~80ms stays close to rest: the lid starts slowly.
    const { splineTrack } = rig;

    // [rise]
    const LID = splineTrack([
        [0, 'hold', 4],
        [48, null, 3.7],
        [82, null, 2.7],
        [112, 'land', -0.6],
        [165, 'hold', -0.55],
        [262, 'snap', 4.15],
        [380, 'hold', 4],
    ]);

    // [lift, widthScale]
    const EYE = splineTrack([
        [0, 'hold', 0, 1],
        [112, null, -0.05, 1.04],
        [165, 'hold', -0.05, 1.04],
        [265, null, 0.1, 0.99],
        [380, 'hold', 0, 1],
    ]);

    // [brow, ear]
    const FACE = splineTrack([
        [0, 'hold', 0, 0],
        [50, 'hold', 0, 0],
        [135, null, -0.14, -0.05],
        [175, null, -0.12, -0.03],
        [290, null, 0.04, 0.26],
        [400, 'hold', 0, 0],
    ]);

    return {
        id: "idle-snappy-blink",
        family: 'Idle',
        variant: "Snappy Blink",
        order: 2,
        description: "Quick, light blink: only the eye moves, with the brow and ear barely following.",
        duration: 400,
        keyTimes: [0,48,82,112,140,165,262,320,400],
        render(elapsed, colors, rig) {
            const [rise] = LID(elapsed);
            const [lift, width] = EYE(elapsed);
            const [brow, ear] = FACE(elapsed);
            return rig.composeSvg({
                colors,
                pose: { face: { ear, brow }, eye: [rise, 0, lift, 0, width] },
            });
        },
    };
});
