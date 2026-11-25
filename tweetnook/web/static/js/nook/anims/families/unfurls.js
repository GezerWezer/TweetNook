'use strict';
// The link-preview (unfurls) family. Every clip loops from the same seam pose at LOOP_START
// with no props on screen, so the active unfurls shuffle at cycle ends and wait or dead-link
// can be queued in at any seam.
(function (root, factory) {
    const node = typeof module !== 'undefined' && module.exports;
    const rig = node ? require('../../rig.js') : root.NookRig;
    rig.defineFamily('unfurls', factory(rig), root, node && module);
})(typeof globalThis !== 'undefined' ? globalThis : this, function (rig) {
    const LOOP_START = 540;

    // Shared Unfurls seam pose: deep crouch for crisp sky clearance above brow & ear.
    // [hop, shiftX, stretch, lean, tilt]
    const BASE_BODY = [-2.02, -0.45, -0.112, -0.10, -0.6];

    // [ear, earShift, brow, cheek, smile, footLift, frown]
    const BASE_FACE = [0.64, 0.12, 0.16, 0.38, 4, 0, 0];

    // [rise, gazeX, lift, slant, widthScale]
    const BASE_EYE = [4.28, 0.95, 0.80, -0.06, 0.97];

    const INTRO_BODY = [
        [0, null, 0, 0, 0, 0, 0],
        [240, 'out', -2.14, -0.30, -0.122, -0.20, -1.1],
        [LOOP_START, 'smooth', ...BASE_BODY],
    ];

    const INTRO_FACE = [
        [0, null, 0, 0, 0, 0, 0, 0, 0],
        [255, 'out', 0.82, 0.16, 0.24, 0.34, 4, 0, 0],
        [LOOP_START, 'smooth', ...BASE_FACE],
    ];

    const INTRO_EYE = [
        [0, null, 4.0, 0, 0, 0, 1.0],
        [240, 'out', 4.34, 0.72, 0.76, -0.04, 0.97],
        [LOOP_START, 'smooth', ...BASE_EYE],
    ];


    // The active unfurls settle from the seam pose back to neutral the same way, from their own loop end.
    function outro(loopEnd, duration) {
        return {
            body: [
                [loopEnd, null, ...BASE_BODY],
                [loopEnd + 320, 'backOut', 0.32, 0, 0.042, -0.12, -0.7],
                [loopEnd + 600, 'smooth', 0.14, 0, 0.016, -0.05, -0.3],
                [duration, 'smooth', 0, 0, 0, 0, 0],
            ],
            face: [
                [loopEnd, null, ...BASE_FACE],
                [loopEnd + 340, 'backOut', 0.96, 0.06, 0.32, 1.40, 15, 0.20, 0],
                [loopEnd + 610, 'smooth', 0.58, 0.03, 0.16, 1.02, 11, 0, 0],
                [duration, 'smooth', 0, 0, 0, 0, 0, 0, 0],
            ],
            eye: [
                [loopEnd, null, ...BASE_EYE],
                [loopEnd + 330, 'backOut', -1.30, 0.05, 2.46, -0.05, 0.95],
                [loopEnd + 610, 'smooth', -1.10, 0.02, 2.20, -0.03, 0.96],
                [duration, 'smooth', 4.0, 0, 0, 0, 1.0],
            ],
        };
    }

    // Wait and dead-link settle a little more gently, from their own loop end.
    function haltOutro(loopEnd, duration) {
        return {
            body: [
                [loopEnd, null, ...BASE_BODY],
                [loopEnd + 320, 'backOut', 0.26, 0, 0.034, -0.10, -0.6],
                [loopEnd + 600, 'smooth', 0.12, 0, 0.014, -0.04, -0.2],
                [duration, 'smooth', 0, 0, 0, 0, 0],
            ],
            face: [
                [loopEnd, null, ...BASE_FACE],
                [loopEnd + 340, 'backOut', 0.86, 0.04, 0.28, 1.08, 11, 0, 0],
                [loopEnd + 610, 'smooth', 0.50, 0.02, 0.14, 0.68, 7, 0, 0],
                [duration, 'smooth', 0, 0, 0, 0, 0, 0, 0],
            ],
            eye: [
                [loopEnd, null, ...BASE_EYE],
                [loopEnd + 330, 'backOut', -0.95, 0.04, 2.22, -0.04, 0.96],
                [loopEnd + 610, 'smooth', 2.45, 0.02, 0.85, -0.02, 0.98],
                [duration, 'smooth', 4.0, 0, 0, 0, 1.0],
            ],
        };
    }

    // Pose tracks for rig.loopPoseAt: the shared intro, a variant's own cycle, and an outro.
    function poseTracks(cycle, outroTracks) {
        return {
            body: [INTRO_BODY, cycle.body, outroTracks.body],
            face: [INTRO_FACE, cycle.face, outroTracks.face],
            eye: [INTRO_EYE, cycle.eye, outroTracks.eye],
        };
    }

    return {
        LOOP_START, BASE_BODY, BASE_FACE, BASE_EYE, INTRO_BODY, INTRO_FACE, INTRO_EYE,
        outro, haltOutro, poseTracks,
    };
});
