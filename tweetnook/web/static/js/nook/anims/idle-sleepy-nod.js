'use strict';
(function (root, factory) {
    const node = typeof module !== 'undefined' && module.exports;
    const rig = node ? require('../rig.js') : root.NookRig;
    rig.defineAnim(factory(rig), root, node && module);
})(typeof globalThis !== 'undefined' ? globalThis : this, function (rig) {
    // Nook slumps into a drowsy first nod and keeps sinking, then the head drops with growing
    // speed, bumps the bottom and bobs once. The startle jolts it upright past centre, eyes wide,
    // then a recovery blink and a settle. The ear flops after each drop and perks after the
    // startle, about 35ms behind the body.
    const { splineTrack } = rig;

    // [shiftX, lean, tilt]
    const SWAY = splineTrack([
        [0, 'hold', 0, 0, 0],
        [480, null, 0, 0.55, 2],
        [650, null, 0, 0.6, 2.2],
        [950, null, 0, 0.78, 3.0],
        [1140, 'land', 0, 1.2, 5.4],
        [1225, null, 0, 1.1, 4.9],
        [1300, 'hold', 0, 1.13, 5.05],
        [1435, 'snap', 0, -0.28, -1.95],
        [1610, null, 0, 0.02, 0.15],
        [2010, 'hold', 0, 0, 0],
    ]);

    // [hop, stretch]
    const BOUNCE = splineTrack([
        [0, 'hold', 0, 0],
        [480, null, -0.55, -0.045],
        [650, null, -0.6, -0.05],
        [950, null, -0.82, -0.062],
        [1140, 'land', -1.42, -0.098],
        [1225, null, -1.25, -0.084],
        [1300, 'hold', -1.3, -0.088],
        [1435, 'snap', 0.58, 0.047],
        [1610, null, 0.14, 0.013],
        [2010, 'hold', 0, 0],
    ]);

    // [ear]
    const EAR = splineTrack([
        [0, 'hold', 0],
        [515, null, -0.55],
        [690, null, -0.6],
        [985, null, -0.76],
        [1175, null, -1.12],
        [1265, null, -0.94],
        [1330, 'hold', -1.0],
        [1475, 'snap', 1.18],
        [1640, null, 0.45],
        [2010, 'hold', 0],
    ]);

    // [cheek, smile]
    const GRIN = splineTrack([
        [0, 'hold', 0, 0],
        [495, null, -0.45, -4],
        [680, null, -0.5, -4.4],
        [1160, null, -0.85, -8],
        [1320, 'hold', -0.85, -8],
        [1460, 'snap', 0.45, 3],
        [1625, null, 0.2, 1],
        [2010, 'hold', 0, 0],
    ]);

    // [rise]: heavy lids sink shut with the drop, snap wide at the startle, then one blink.
    const LID = splineTrack([
        [0, 'hold', 4],
        [460, null, 1.45],
        [640, null, 1.35],
        [940, null, 0.8],
        [1120, 'land', -0.85],
        [1300, 'hold', -0.8],
        [1430, 'snap', 4.78],
        [1575, null, 4.62],
        [1650, 'land', -0.48],
        [1712, 'hold', -0.42],
        [1835, 'snap', 4.25],
        [2010, 'hold', 4],
    ]);

    // [gazeX, lift, slant, widthScale]
    const GAZE = splineTrack([
        [0, 'hold', 0, 0, 0, 1],
        [460, null, 0.2, -0.35, 0.15, 1.03],
        [640, null, 0.22, -0.4, 0.16, 1.03],
        [1120, null, 0.3, -0.65, 0.18, 1.05],
        [1300, 'hold', 0.3, -0.62, 0.18, 1.05],
        [1430, 'snap', 0, 0.42, 0, 0.92],
        [1575, null, 0, 0.35, 0, 0.94],
        [1650, null, 0, 0, 0, 1.04],
        [1712, null, 0, 0, 0, 1.04],
        [1835, 'snap', 0, 0.15, 0, 0.99],
        [2010, 'hold', 0, 0, 0, 1],
    ]);

    return {
        id: "idle-sleepy-nod",
        family: 'Idle',
        variant: "Sleepy Nod-Off & Startle",
        order: 6,
        description: "Slumps toward sleep in two heavy nods, then snaps upright with a recovery blink.",
        duration: 2010,
        keyTimes: [0,480,880,1180,1310,1440,1580,1685,2010],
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
