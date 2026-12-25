'use strict';
(function (root, factory) {
    const node = typeof module !== 'undefined' && module.exports;
    const rig = node ? require('../rig.js') : root.NookRig;
    rig.defineAnim(factory(rig), root, node && module);
})(typeof globalThis !== 'undefined' ? globalThis : this, function (rig) {
    // Nook rolls onto its belly to greet, rocks along with three ear-waves, then rolls back past
    // centre onto its foot and settles. The body never stops at a pose. It is one sway that the
    // eye leads and the rest follows late: the top of the folder bends after the bottom, the cheek
    // after that, and on the way back the ear flops last.
    const { splineTrack } = rig;
    const DURATION = 1950;

    // --- The wave ---

    // Three friendly ear-waves: a modest tip swing that flicks out and back.
    // [t, easing, ear, earShift, brow]
    const WAVE_START = 365, WAVE_END = 1330;
    const WAVE = [
        [WAVE_START, null, 0.92, 0.35, 0.32],
        [505, 'out', 1.24, -1.62, 0.40],
        [670, 'smooth', 0.78, 1.44, 0.34],
        [835, 'smooth', 1.32, -1.70, 0.44],
        [1000, 'smooth', 0.76, 1.42, 0.35],
        [1165, 'smooth', 1.20, -1.54, 0.40],
        [WAVE_END, 'smooth', 0.68, 1.08, 0.26],
    ];

    // The ear folds back in the crouch and is already swinging out when the first wave takes over.
    const EAR_IN = splineTrack([
        [0, 'hold', 0, 0, 0],
        [60, 'hold', 0, 0, 0],
        [195, null, -0.55, 0.3, -0.16],
        [300, null, 0.6, 0.6, 0.22],
        [WAVE_START, { vel: [0.0069, -0.042, 0.0017] }, 0.92, 0.35, 0.32],
    ]);

    // Left behind as the body rolls back, it flops over on the landing and springs up once.
    const EAR_OUT = splineTrack([
        [WAVE_END, 'hold', 0.68, 1.08, 0.26],
        [1500, null, 0.5, 0.75, 0.2],
        [1690, null, -0.62, 0.32, -0.16],
        [1820, null, 0.24, -0.12, 0.05],
        [1940, 'hold', 0, 0, 0],
    ]);

    function earAt(t) {
        const [ear, earShift, brow] = t < WAVE_START ? EAR_IN(t) : t < WAVE_END ? rig.trackAt(WAVE, t) : EAR_OUT(t);
        return { ear, earShift, brow };
    }

    // Motion ticks off the ear tip at each end of a wave swing, drawn in body space so they
    // follow the lean.
    const WAVE_OUT_LINES = [[4.4, 4.0, 2.6, 2.8], [3.2, 6.8, 1.2, 6.6]];
    const WAVE_BACK_LINES = [[16.4, 3.4, 17.8, 2.0], [17.0, 5.6, 19.0, 5.2]];
    function ticksAt(elapsed, colors) {
        const at = lines => t => rig.actionLines({ lines, elapsed, start: t - 60, end: t + 160, colors, stagger: 18 });
        return [505, 835, 1165].map(at(WAVE_OUT_LINES)).join('') + [670, 1000, 1330].map(at(WAVE_BACK_LINES)).join('');
    }

    // --- Body ---

    // [tilt] Deepest mid-wave, and rocking against the ear: further over as the ear flicks out.
    const SWAY = splineTrack([
        [0, 'hold', 0],
        [25, 'hold', 0],
        [150, null, -2.3],
        [415, null, 6.6],
        [565, null, 5.4],
        [740, null, 6.9],
        [905, null, 5.7],
        [1070, null, 6.8],
        [1235, null, 5.2],
        [1335, null, 5.5],
        [1650, null, -1.9],
        [1800, null, 0.45],
        [1920, 'hold', 0],
    ]);
    // The top of the folder follows the bottom this much later, which bends the body.
    const BEND_LAG = 60, BEND = 0.2;

    // [stretch]
    const BOUNCE = splineTrack([
        [0, 'hold', 0],
        [20, 'hold', 0],
        [140, null, -0.07],
        [310, null, 0.06],
        [450, null, -0.008],
        [600, null, 0.018],
        [740, null, -0.006],
        [905, null, 0.02],
        [1070, null, -0.006],
        [1235, null, 0.016],
        [1345, null, -0.02],
        [1520, null, 0.045],
        [1680, null, -0.05],
        [1815, null, 0.016],
        [1930, 'hold', 0],
    ]);

    // --- Face ---

    // [cheek, smile]
    const GRIN = splineTrack([
        [0, 'hold', 0, 0],
        [170, null, -0.15, -1],
        [480, null, 0.8, 9.5],
        [650, null, 0.6, 8],
        [820, null, 0.82, 10],
        [985, null, 0.62, 8],
        [1150, null, 0.78, 9.5],
        [1400, null, 0.55, 7],
        [1720, null, -0.12, -1],
        [1900, 'hold', 0, 0],
    ]);

    // [rise] A light blink covers the roll back.
    const LID = splineTrack([
        [0, 'hold', 4],
        [115, null, 2.7],
        [290, null, 4.65],
        [560, null, 4.25],
        [900, null, 4.5],
        [1230, null, 4.25],
        [1400, null, 4.1],
        [1500, 'land', 0.2],
        [1545, 'hold', 0.25],
        [1660, 'snap', 4.3],
        [1840, 'hold', 4],
    ]);

    // [gazeX, lift, slant, widthScale]
    const GAZE = splineTrack([
        [0, 'hold', 0, 0, 0, 1],
        [115, null, 0.45, -0.15, 0, 1.04],
        [300, null, 0.85, 0.8, 0.2, 0.98],
        [600, null, 0.4, 0.68, 0.14, 1],
        [780, null, 0.6, 0.85, 0.16, 0.98],
        [945, null, 0.4, 0.7, 0.14, 1],
        [1110, null, 0.58, 0.82, 0.16, 0.98],
        [1380, null, 0.35, 0.55, 0.1, 1],
        [1545, null, -0.2, 0, 0, 1.05],
        [1690, null, -0.3, -0.12, -0.04, 1.02],
        [1880, 'hold', 0, 0, 0, 1],
    ]);

    return {
        id: 'shy-wave-simple',
        family: 'Shy',
        variant: 'Simple Ear-Wave',
        order: 153,
        description: 'Rolls into a lean and rocks along with three friendly ear-waves, then rolls back and settles.',
        duration: DURATION,
        keyTimes: [0, 145, 310, 505, 670, 835, 1165, 1520, DURATION],
        render(elapsed, colors, rig) {
            const [cheek, smile] = GRIN(elapsed);
            const [stretch] = BOUNCE(elapsed);
            const body = rig.plant({ stretch, lean: BEND * SWAY(elapsed - BEND_LAG)[0], tilt: SWAY(elapsed)[0] }, cheek);
            const ticks = ticksAt(elapsed, colors);
            return rig.composeSvg({
                colors,
                overlay: ticks ? `<g transform="${rig.bodyTransform(body)}">${ticks}</g>` : '',
                pose: { body, face: { ...earAt(elapsed), cheek, smile }, eye: [LID(elapsed)[0], ...GAZE(elapsed)] },
            });
        },
    };
});
