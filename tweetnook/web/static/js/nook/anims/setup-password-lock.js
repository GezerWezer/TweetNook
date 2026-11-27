'use strict';
(function (root, factory) {
    const node = typeof module !== 'undefined' && module.exports;
    const rig = node ? require('../rig.js') : root.NookRig;
    rig.defineAnim(factory(rig), root, node && module);
})(typeof globalThis !== 'undefined' ? globalThis : this, function (rig) {
    const DURATION = 2920;

    // Passwords match. Nook's eye arch becomes the padlock's shackle: it rises under a lifted brow
    // while the lock body grows from its feet, holds open, and the brow stamps down to click the
    // shackle shut. Nook rebounds proudly, nods, and the lock sinks back into the plain arch.
    // Every key is a turn or a hold, since trackAt brings each key to rest.
    // [tMs, easing, hop, shiftX, stretch, lean, tilt]
    const BODY_TRACK = [
        [0, null, 0, 0, 0, 0, 0],
        // A small gather before the lock forms, then a proud rise while it does
        [110, 'smooth', -0.16, 0, -0.024, 0.05, 0.4],
        [470, 'smooth', 0.46, 0, 0.042, -0.14, -1.1],
        // Holding it open, Nook keeps drifting up into the wind-up
        [730, 'smooth', 0.66, 0, 0.058, -0.24, -1.8],
        // CLICK: accelerates into the stamp, then springs back
        [830, 'heavyIn', -0.86, 0, -0.130, 0.30, 1.9],
        [1090, 'backOut', 0.30, 0, 0.030, -0.08, -0.7],
        // Proud hold that keeps breathing up, then a cushioned nod
        [1640, 'smooth', 0.40, 0, 0.038, -0.12, -0.9],
        [1910, 'smooth', -0.26, 0, -0.036, 0.20, 1.3],
        [2190, 'smooth', 0.20, 0, 0.022, -0.05, -0.4],
        [2620, 'smooth', -0.06, 0, -0.008, 0.02, 0.1],
        [DURATION, 'smooth', 0, 0, 0, 0, 0],
    ];

    // The face trails the body by ~25ms. Brow values here are expression on top of the room the
    // shackle needs (rig.padlockBrowLift): it lifts as the shackle rises under it, and the negative key at
    // the click presses it onto the shackle, so the brow is what stamps the lock shut. The cheek's
    // curl dips a little so the smile can lift without its tip touching the lock body.
    // [tMs, easing, ear, earShift, brow, cheek, smile, footLift]
    const FACE_TRACK = [
        [0, null, 0, 0, 0, 0, 0, 0],
        [130, 'smooth', -0.18, 0, -0.20, 0, 0, 0],
        [430, 'smooth', 0.86, -0.08, 0.10, -0.20, 0, 0.16],
        [745, 'smooth', 1.00, -0.12, 0.30, -0.20, 0, 0.24],
        // The brow stamps the shackle down
        [835, 'heavyIn', -0.34, 0.14, -0.40, -0.30, 2, 0],
        [1110, 'backOut', 1.02, 0.10, -0.10, -0.45, 7, 0.40],
        [1660, 'smooth', 0.90, 0.05, 0.18, -0.45, 7, 0.08],
        [1935, 'smooth', 0.52, 0.12, 0.05, -0.40, 6, 0],
        [2215, 'smooth', 0.86, 0.06, 0.24, -0.45, 7, 0.06],
        [2780, 'smooth', 0.10, 0, -0.12, 0.04, 0, 0],
        [DURATION, 'smooth', 0, 0, 0, 0, 0, 0],
    ];


    // [tMs, easing, morph, locked, lift, shackleDrop, scaleX, scaleY, angle]
    const LOCK_TRACK = [
        [0, null, 0, 0, 0, 0, 1, 1, 0],
        [60, 'smooth', 0, 0, 0, 0, 1, 1, 0],
        [470, 'smooth', 1, 0, 0, 0, 0.97, 1.04, -3],
        [610, 'smooth', 1, 0, 0, 0, 1.015, 0.985, -1.5],
        // Wind-up: the shackle rises a hair before it's stamped shut
        [740, 'smooth', 1, 0, 0, -0.30, 1.00, 1.00, -3],
        [830, 'heavyIn', 1, 1, 0, 0, 1.11, 0.88, 2],
        [1080, 'backOut', 1, 1, 0, 0, 0.97, 1.03, -1.2],
        [1320, 'smooth', 1, 1, 0, 0, 1.00, 1.00, 0],
        // The lock follows the nod a beat late
        [1950, 'smooth', 1, 1, 0, 0, 1.00, 1.00, 2.2],
        [2240, 'smooth', 1, 1, 0, 0, 1.00, 1.00, -0.8],
        [DURATION, 'smooth', 0, 1, 0, 0, 1.00, 1.00, 0],
    ];

    // Over the right leg, where the shackle seats, and above the lifted brow.
    const CLICK_LINES = [
        [15.6, 2.6, 14.9, 0.9],
        [18.4, 2.4, 18.4, 0.6],
        [21.2, 2.6, 21.9, 0.9],
    ];

    const POSE = { body: BODY_TRACK, face: FACE_TRACK };

    return {
        id: 'setup-password-lock',
        family: 'Setup',
        variant: 'Lock Eye Click (Locked)',
        order: 204,
        description: 'Its arch eye tightens into the shackle of the app padlock icon as the body grows beneath it, holds open, then its brow stamps the shackle shut with click ticks; a proud nod, and the lock sinks back into the arch.',
        duration: DURATION,
        keyTimes: [0, 220, 520, 1180, 1520, 1860, 2220, 2580, DURATION],
        render(elapsed, colors, rig) {
            const { body, face } = rig.poseAt(elapsed, POSE);
            const [morph, locked, lift, shackleDrop, scaleX, scaleY, angle] = rig.trackAt(LOCK_TRACK, elapsed);

            const lock = { morph, locked, lift, shackleDrop, angle, scaleX, scaleY };
            face.brow += rig.padlockBrowLift(lock);
            const eyeCustom = rig.eyeMorphPadlock({ ...lock, color: colors.accent, bgColor: colors.bg });

            return rig.composeSvg({
                colors,
                pose: { body, face, eye: [4, 0, 0, 0, 1] },
                eyeCustom,
                overlay: rig.actionLines({ lines: CLICK_LINES, elapsed, start: 815, end: 1090, colors, stagger: 16 }),
                shadow: null,
            });
        },
    };
});
