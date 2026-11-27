'use strict';
(function (root, factory) {
    const node = typeof module !== 'undefined' && module.exports;
    const rig = node ? require('../rig.js') : root.NookRig;
    rig.defineAnim(factory(rig), root, node && module);
})(typeof globalThis !== 'undefined' ? globalThis : this, function (rig) {
    const DURATION = 1960;
    // Setup moves the whole tile for the jump (up from 410..840, peaking at 625, then driving the
    // word down a line from IMPACT..BOTTOM and squashing at 1015); this clip acts over that path
    // with C1-continuous velocity across takeoff, apex turnover, impact drive, and bottom-out.
    const IMPACT = 840;
    const BOTTOM = 960;

    // Smooth-attack spring and single-arc crush easings: zero velocity corners at endpoints,
    // peaking in momentum right through contact/drive before cushioning smoothly to rest.
    const springOut = u => 1 - Math.pow(1 - Math.pow(u, 1.55), 3.1);
    const crushDrive = u => 1 - Math.pow(1 - Math.pow(u, 1.55), 3.1);

    // [tMs, easing, hop, shiftX, stretch, lean, tilt]
    const BODY_TRACK = [
        [0, null, 0, 0, 0, 0, 0],
        // Spots the word beneath its feet and peers curiously over the edge
        [175, springOut, -0.22, -0.24, -0.022, -0.52, -3.6],
        // Fluid mischievous coil gathering deep onto its base right up to takeoff
        [325, 'smooth', -1.32, 0.24, -0.184, 0.68, 4.4],
        [410, 'smooth', -1.42, 0.30, -0.198, 0.78, 5.0],
        // Explosive spring-off stretching upward along the launch arc
        [530, springOut, 1.06, -0.16, 0.142, -0.60, -5.2],
        // Weightless apex tuck & forward pitch turnover over the 625ms crest
        [650, 'smooth', 0.82, 0.00, -0.062, 0.22, 2.6],
        // Power plunge reaching peak downward extension right at IMPACT (840ms)
        [IMPACT, 'smooth', 0.12, 0.08, 0.100, 0.34, 3.2],
        // Continuous crush driving the word down (840..960ms) into peak pancake squash at 1020ms
        [1025, crushDrive, -1.38, -0.22, -0.205, -0.60, -4.0],
        [1095, 'smooth', -1.16, -0.16, -0.168, -0.44, -2.8],
        // Buoyant elastic rebound with lively counter-tilt
        [1260, springOut, 0.50, 0.14, 0.068, 0.36, 2.6],
        // Cheeky tilted peek down-left to admire the flattened word, breathing subtly
        [1460, 'smooth', -0.22, -0.50, -0.016, -0.82, -5.6],
        [1705, 'smooth', -0.16, -0.44, -0.010, -0.72, -4.9],
        [1855, 'smooth', 0.04, 0.03, 0.006, 0.05, 0.35],
        [DURATION, 'smooth', 0, 0, 0, 0, 0],
    ];

    // [tMs, easing, ear, earShift, brow, cheek, smile, footLift] (ear and brow overlap the body)
    const FACE_TRACK = [
        [0, null, 0, 0, 0, 0, 0, 0],
        // Ear leads the curious peek
        [160, springOut, 0.72, -0.10, 0.18, 0.14, 2, 0],
        [340, 'smooth', -0.44, -0.24, -0.52, 0.26, 5, 0],
        [420, 'smooth', -0.52, -0.28, -0.56, 0.28, 6, 0],
        // Ear streams down behind the upward launch, then floats up over the apex while foot tucks
        [540, springOut, -0.88, -0.26, 0.32, 0.22, 5, 1.58],
        [665, 'smooth', 0.74, 0.16, 0.34, 0.24, 5, 1.82],
        // Foot drives down into contact at 840ms while ear streams upward in the plunge
        [IMPACT, 'smooth', 0.78, 0.18, 0.14, 0.16, 3.5, 0.08],
        // Foot locks flat driving the word down; ear and brow flop hard just after bottom-out
        [1050, crushDrive, -1.06, -0.32, -0.58, 0.38, 8.5, 0],
        [1120, 'smooth', -0.78, -0.22, -0.42, 0.42, 9.5, 0],
        [1285, springOut, 0.74, 0.14, 0.30, 0.50, 11.5, 0],
        [1480, 'smooth', 0.48, -0.14, 0.16, 0.52, 13, 0],
        [1720, 'smooth', 0.38, -0.10, 0.12, 0.48, 12, 0],
        [DURATION, 'smooth', 0, 0, 0, 0, 0, 0],
    ];

    // [tMs, easing, rise, gazeX, lift, slant, widthScale]
    const EYE_TRACK = [
        [0, null, 4, 0, 0, 0, 1],
        // Spots the word below
        [180, springOut, 3.62, -0.34, -0.50, -0.06, 1.00],
        // Narrowed mischievous aim during the coil
        [330, 'smooth', 2.36, -0.22, -0.46, -0.16, 1.03],
        [415, 'smooth', 2.30, -0.20, -0.48, -0.18, 1.03],
        // Wide focus locked downward from the apex through the plunge
        [540, springOut, 3.52, 0, -0.56, 0, 1.00],
        [IMPACT, 'smooth', 3.48, 0, -0.56, 0, 1.00],
        // Squeezes shut through the crush into bottom-out with clean curl clearance
        [1030, crushDrive, 0.64, 0, 0.68, 0, 1.03],
        [1115, 'smooth', 0.76, 0, 0.62, 0, 1.02],
        // Opens into a pleased peek down-left at the flattened word
        [1310, springOut, 3.58, -0.82, -0.20, -0.14, 1.00],
        [1705, 'smooth', 3.56, -0.84, -0.20, -0.14, 1.00],
        [DURATION, 'smooth', 4, 0, 0, 0, 1],
    ];

    // Crisp outward ground-shock ticks positioned cleanly outside the squashed foot and curl strokes.
    const IMPACT_LINES = [[2.5, 27.4, 0.6, 26.6], [26.4, 27.4, 28.8, 26.6]];

    const POSE = { body: BODY_TRACK, face: FACE_TRACK, eye: EYE_TRACK };

    return {
        id: 'setup-title-stomp',
        family: 'Setup',
        variant: 'Title Stomp',
        order: 214,
        description: 'Peers down, coils with weight, springs into a tucked apex turnover, plunges continuously into a heavy cushioned stomp, and leans over to admire what it flattened.',
        duration: DURATION,
        keyTimes: [0, 325, 650, BOTTOM + 70, 1115, 1260, 1480, 1710, DURATION],
        render(elapsed, colors, rig) {
            const { body, face, eye } = rig.poseAt(elapsed, POSE);
            return rig.composeSvg({
                colors,
                pose: {
                    body,
                    face,
                    eye,
                },
                overlay: rig.actionLines({ lines: IMPACT_LINES, elapsed, start: BOTTOM + 5, end: BOTTOM + 235, colors, stagger: 14 }),
                shadow: null,
            });
        },
    };
});
