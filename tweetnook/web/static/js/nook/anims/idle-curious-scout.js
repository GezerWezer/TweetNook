'use strict';
(function (root, factory) {
    const node = typeof module !== 'undefined' && module.exports;
    const rig = node ? require('../rig.js') : root.NookRig;
    rig.defineAnim(factory(rig), root, node && module);
})(typeof globalThis !== 'undefined' ? globalThis : this, function (rig) {
    // The ear perks at a sound before anything else moves. The eye darts left a beat ahead of a
    // counter-leaning dip and a lean that overshoots and drifts back; the ear twitches again
    // while Nook listens. Nook blinks as the eye crosses, sways right through a slight dip at
    // centre (the weight passing over the foot), drifts, and settles with a soft half-blink.
    // Every hold keeps drifting, the ear drags behind each sway by about 30ms and the cheek by
    // about 20ms.
    const { splineTrack } = rig;

    // [ear, earShift]: the tip drags against each sway and catches up.
    const EAR = splineTrack([
        [0, 'hold', 0, 0],
        [100, 'snap', 1.38, 0],
        [175, null, 1.12, 0.14],
        [235, null, 0.94, 0.18],
        [345, 'snap', 1.32, 0.04],
        [560, null, 1.04, 0],
        [690, null, 0.86, -0.18],
        [835, null, 0.66, -0.06],
        [1080, null, 0.56, 0],
        [1450, 'hold', 0, 0],
    ]);

    // [shiftX, lean, tilt]
    const SWAY = splineTrack([
        [0, 'hold', 0, 0, 0],
        [30, 'hold', 0, 0, 0],
        [118, null, 0, 0.15, 0.6],
        [275, 'snap', 0, -1.24, -3.5],
        [400, null, 0, -1.12, -3.15],
        [580, null, 0, -1.08, -3.0],
        [815, 'smooth', 0, 1.2, 3.35],
        [1090, null, 0, 1.02, 2.8],
        [1460, 'hold', 0, 0, 0],
    ]);

    // [hop, stretch]
    const BOUNCE = splineTrack([
        [0, 'hold', 0, 0],
        [30, 'hold', 0, 0],
        [118, null, -0.35, -0.04],
        [265, 'snap', 0.32, 0.032],
        [580, null, 0.24, 0.02],
        [695, null, 0.1, 0.008],
        [820, null, 0.27, 0.026],
        [1090, null, 0.2, 0.018],
        [1460, 'hold', 0, 0],
    ]);

    // [cheek, smile]
    const GRIN = splineTrack([
        [0, 'hold', 0, 0],
        [110, 'hold', 0, 0],
        [270, null, 0.16, 2],
        [560, null, 0.22, 2.3],
        [840, null, 0.36, 3.1],
        [1090, null, 0.32, 2.8],
        [1450, 'hold', 0, 0],
    ]);

    // [rise]
    const LID = splineTrack([
        [0, 'hold', 4],
        [110, null, 4.3],
        [240, null, 4.42],
        [570, null, 4.38],
        [648, 'land', 0.5],
        [672, 'hold', 0.55],
        [770, 'snap', 4.34],
        [1065, null, 4.28],
        [1190, null, 2.25],
        [1430, 'hold', 4],
    ]);

    // [gazeX, lift, slant, widthScale]: the gaze crosses at speed under the blink.
    const GAZE = splineTrack([
        [0, 'hold', 0, 0, 0, 1],
        [100, null, 0.15, 0.1, 0, 0.98],
        [218, 'snap', -1.64, 0.36, -0.26, 1],
        [560, null, -1.56, 0.34, -0.24, 1],
        [628, null, -1.2, 0.26, -0.18, 1.02],
        [655, null, -0.1, 0.1, 0, 1.04],
        [690, null, 1.2, 0.38, 0.17, 1.02],
        [762, null, 1.54, 0.46, 0.23, 1],
        [1065, null, 1.46, 0.44, 0.21, 1],
        [1190, null, 0.3, 0.05, 0, 1.02],
        [1430, 'hold', 0, 0, 0, 1],
    ]);

    return {
        id: "idle-curious-scout",
        family: 'Idle',
        variant: "Curious Scout",
        order: 1,
        description: "Ear perks at a sound first, peeks left, blinks across to check right, then settles.",
        duration: 1460,
        keyTimes: [0,110,260,420,655,785,1080,1190,1460],
        render(elapsed, colors, rig) {
            const [ear, earShift] = EAR(elapsed);
            const [shiftX, lean, tilt] = SWAY(elapsed);
            const [hop, stretch] = BOUNCE(elapsed);
            const [cheek, smile] = GRIN(elapsed);
            const [rise] = LID(elapsed);
            const [gazeX, lift, slant, width] = GAZE(elapsed);
            return rig.composeSvg({
                colors,
                pose: {
                    body: { hop, shiftX, stretch, lean, tilt },
                    face: { ear, earShift, brow: 0, cheek, smile, footLift: 0 },
                    eye: [rise, gazeX, lift, slant, width],
                },
            });
        },
    };
});
