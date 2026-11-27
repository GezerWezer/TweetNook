'use strict';
(function (root, factory) {
    const node = typeof module !== 'undefined' && module.exports;
    const rig = node ? require('../rig.js') : root.NookRig;
    rig.defineAnim(factory(rig), root, node && module);
})(typeof globalThis !== 'undefined' ? globalThis : this, function (rig) {
    // A squinting crouch winds up the chuckle, then Nook rocks left and right like a pendulum:
    // lowest and fastest as it swings through centre, rising and slowing toward each side. The
    // rise out of each dip is quicker than the fall into it, so the bounce springs. After the
    // second beat it swings back past centre, rocks once more, small, and settles. The eye leads,
    // the cheek trails the body by about 15ms and the ear by about 25ms.
    const { splineTrack } = rig;

    // [shiftX, lean, tilt]
    const ROCK = splineTrack([
        [0, 'hold', 0, 0, 0],
        [10, 'hold', 0, 0, 0],
        [125, null, 0, 0.06, 0.8],
        [262, 'snap', 0, -0.36, -5.3],
        [405, 'in', 0, 0, 0],
        [548, 'snap', 0, 0.36, 5.3],
        [735, 'in', 0, 0, 0],
        [870, 'out', 0, -0.14, -1.7],
        [1030, null, 0, 0.03, 0.35],
        [1240, 'hold', 0, 0, 0],
    ]);

    // [hop, stretch]
    const BOUNCE = splineTrack([
        [0, 'hold', 0, 0],
        [10, 'hold', 0, 0],
        [125, 'in', -0.85, -0.085],
        [252, 'snap', 0.72, 0.042],
        [405, 'in', -0.38, -0.046],
        [538, 'snap', 0.66, 0.036],
        [735, 'in', -0.26, -0.026],
        [905, 'out', 0.15, 0.015],
        [1240, 'hold', 0, 0],
    ]);

    // [ear]
    const EAR = splineTrack([
        [0, 'hold', 0],
        [35, 'hold', 0],
        [150, 'in', -0.46],
        [280, 'snap', 1.02],
        [430, 'in', 0.22],
        [566, 'snap', 1.0],
        [760, 'in', 0.34],
        [935, 'out', 0.55],
        [1240, 'hold', 0],
    ]);

    // [cheek, smile]
    const GRIN = splineTrack([
        [0, 'hold', 0, 0],
        [25, 'hold', 0, 0],
        [140, 'in', -0.2, -2],
        [270, 'snap', 1.36, 7.2],
        [420, 'in', 0.62, 3],
        [556, 'snap', 1.42, 8.2],
        [752, 'out', 0.96, 5.6],
        [1240, 'hold', 0, 0],
    ]);

    // [rise]: squinting through the chuckle, opening wider as each beat lifts.
    const LID = splineTrack([
        [0, 'hold', 4],
        [120, 'in', 1.25],
        [252, 'snap', 3.25],
        [400, 'in', 1.15],
        [538, 'snap', 3.25],
        [722, null, 3.0],
        [950, 'out', 4.25],
        [1230, 'hold', 4],
    ]);

    // [gazeX, lift, slant, widthScale]
    const GAZE = splineTrack([
        [0, 'hold', 0, 0, 0, 1],
        [120, 'in', 0, -0.35, 0, 1.05],
        [252, 'snap', -0.25, 1.3, -0.15, 1.02],
        [400, 'in', 0, 0.35, 0, 1.05],
        [538, 'snap', 0.25, 1.35, 0.15, 1.02],
        [722, null, 0.15, 1.2, 0.08, 1.02],
        [950, 'out', 0, 0.2, 0, 0.98],
        [1230, 'hold', 0, 0, 0, 1],
    ]);

    return {
        id: "idle-happy-giggle",
        family: 'Idle',
        variant: "Happy Rocking Giggle",
        order: 3,
        description: "Crouches and squints, then rocks side-to-side in a two-beat chuckle.",
        duration: 1240,
        keyTimes: [0,125,265,405,550,725,860,1020,1240],
        render(elapsed, colors, rig) {
            const [shiftX, lean, tilt] = ROCK(elapsed);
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
