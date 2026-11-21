'use strict';
(function (root, factory) {
    const anim = factory();
    if (typeof module !== 'undefined' && module.exports) module.exports = anim;
    if (root) (root.NOOK_ANIMS = root.NOOK_ANIMS || {})[anim.id] = anim;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
    const DURATION = 1960;
    // Setup moves the whole tile for the jump (up from 410..840, then driving the word down a
    // line from IMPACT..BOTTOM); this clip is the body acting over that path.
    const IMPACT = 840;
    const BOTTOM = 960;

    // [tMs, easing, hop, shiftX, stretch, lean, tilt]
    const BODY_TRACK = [
        [0, null, 0, 0, 0, 0, 0],
        // Spots the word beneath its feet and leans slightly over it
        [180, 'smooth', -0.24, -0.20, -0.020, -0.45, -3.2],
        // Deep mischievous coil leaning into the load, held clearly for anticipation
        [310, 'out', -1.32, 0.24, -0.185, 0.68, 4.4],
        [410, 'smooth', -1.40, 0.28, -0.198, 0.76, 4.9],
        // Explosive spring-off with dynamic counter-tilt
        [490, 'snap', 1.15, -0.18, 0.135, -0.68, -5.8],
        // Weightless apex tuck turning forward into the drop
        [635, 'out', 0.78, 0, -0.055, 0.25, 2.8],
        // Power plunge stretching down toward the word
        [825, 'in', 0.24, 0.10, 0.115, 0.35, 3.0],
        // Initial contact on line 1, bracing taut to drive the word down
        [IMPACT, 'snap', -0.35, -0.05, -0.050, -0.15, -1.2],
        [BOTTOM, 'in', -0.68, -0.12, -0.090, -0.30, -2.0],
        // Heavy bottom-out landing squash synced with the word hitting line 2
        [1015, 'heavyIn', -1.35, -0.20, -0.200, -0.58, -3.8],
        [1120, 'out', -1.18, -0.15, -0.170, -0.42, -2.6],
        // Elastic rebound with lively counter-tilt
        [1260, 'backOut', 0.46, 0.12, 0.062, 0.34, 2.4],
        // Cheeky tilted peek down at the flattened word, held long enough to read
        [1450, 'smooth', -0.24, -0.52, -0.015, -0.82, -5.6],
        [1690, 'smooth', -0.18, -0.46, -0.010, -0.72, -4.9],
        [1850, 'smooth', 0.04, 0.04, 0.006, 0.06, 0.4],
        [DURATION, 'out', 0, 0, 0, 0, 0],
    ];

    // [tMs, easing, ear, earShift, brow, cheek, smile, footLift] (ear and brow trail the body)
    const FACE_TRACK = [
        [0, null, 0, 0, 0, 0, 0, 0],
        [200, 'smooth', 0.65, -0.10, 0.16, 0.14, 2, 0],
        [335, 'out', -0.45, -0.24, -0.54, 0.26, 5, 0],
        [430, 'smooth', -0.52, -0.28, -0.58, 0.28, 6, 0],
        // Ear streams down behind the upward launch, then floats up at apex
        [515, 'snap', -0.90, -0.25, 0.34, 0.22, 5, 1.5],
        [665, 'out', 0.85, 0.16, 0.30, 0.24, 5, 1.6],
        [835, 'in', 0.96, 0.20, 0.16, 0.14, 3, 0.4],
        // Foot plants on contact; ear and brow flop hard at bottom-out
        [960, 'in', 0.55, 0.10, -0.24, 0.26, 6, 0],
        [1040, 'out', -1.04, -0.32, -0.56, 0.36, 8, 0],
        [1145, 'out', -0.74, -0.20, -0.40, 0.42, 10, 0],
        [1290, 'backOut', 0.68, 0.14, 0.28, 0.54, 12, 0],
        [1480, 'smooth', 0.46, -0.14, 0.14, 0.60, 14, 0],
        [1710, 'smooth', 0.38, -0.10, 0.10, 0.54, 12, 0],
        [DURATION, 'out', 0, 0, 0, 0, 0, 0],
    ];

    // [tMs, easing, rise, gazeX, lift, slant, widthScale]
    const EYE_TRACK = [
        [0, null, 4, 0, 0, 0, 1],
        // Spots the word below
        [185, 'smooth', 3.50, -0.30, -0.62, -0.06, 1.00],
        // Narrowed mischievous aim during the coil
        [315, 'out', 2.35, -0.22, -0.70, -0.16, 1.03],
        [415, 'smooth', 2.30, -0.20, -0.72, -0.18, 1.03],
        // Wide focus locked straight down from the apex through the plunge
        [520, 'out', 3.35, 0, -0.82, 0, 1.00],
        [825, 'smooth', 3.30, 0, -0.82, 0, 1.00],
        // Braces on contact, squeezes shut on bottom-out squash
        [950, 'in', 1.35, 0, -0.25, 0, 1.02],
        [1015, 'snap', 0.55, 0, 0.10, 0, 1.02],
        [1140, 'smooth', 0.68, 0, 0.08, 0, 1.02],
        // Opens into a pleased peek down-left at the squashed word
        [1320, 'out', 3.55, -0.86, -0.68, -0.14, 1.00],
        [1690, 'smooth', 3.55, -0.88, -0.68, -0.14, 1.00],
        [DURATION, 'smooth', 4, 0, 0, 0, 1],
    ];

    const IMPACT_LINES = [[6.2, 28.8, 3.4, 30.3], [25.8, 28.8, 28.6, 30.3]];

    return {
        id: 'setup-title-stomp',
        family: 'Setup',
        variant: 'Title Stomp',
        order: 214,
        description: 'Peers down, coils with weight, springs high into an apex tuck and drives down into a heavy stomp, then leans over to admire what it flattened.',
        duration: DURATION,
        keyTimes: [0, 310, 635, BOTTOM + 55, 1120, 1260, 1480, 1710, DURATION],
        render(elapsed, colors, rig) {
            if (elapsed <= 0 || elapsed >= this.duration) {
                return rig.composeSvg({ colors, clipId: 'c-' + this.id });
            }
            const [hop, shiftX, stretch, lean, tilt] = rig.trackAt(BODY_TRACK, elapsed);
            const [ear, earShift, brow, cheek, smile, footLift] = rig.trackAt(FACE_TRACK, elapsed);
            const eye = rig.trackAt(EYE_TRACK, elapsed);
            return rig.composeSvg({
                colors,
                clipId: 'c-' + this.id,
                pose: {
                    body: { hop, shiftX, stretch, lean, tilt },
                    face: { ear, earShift, brow, cheek, smile, footLift },
                    eye,
                },
                overlay: rig.actionLines({ lines: IMPACT_LINES, elapsed, start: BOTTOM - 5, end: BOTTOM + 225, colors, stagger: 14 }),
                shadow: null,
            });
        },
    };
});
