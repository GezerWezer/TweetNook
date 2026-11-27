'use strict';
(function (root, factory) {
    const node = typeof module !== 'undefined' && module.exports;
    const rig = node ? require('../rig.js') : root.NookRig;
    rig.defineAnim(factory(rig), root, node && module);
})(typeof globalThis !== 'undefined' ? globalThis : this, function (rig) {
    const DURATION = 3200;

    // Step 5 -> Continue without a password (sibling of setup-password-lock). A startled hop
    // springs Nook's eye arch up into the shackle of an UNLOCKED padlock, which pops a little past
    // open and settles. Nook checks left and right with readable holds, the loose shackle
    // swinging a beat behind each look, sweats on the first look, shrugs sheepishly, and the lock
    // sinks back into the arch. Every key is a turn or a hold, since trackAt brings each to rest.
    // [tMs, easing, hop, shiftX, stretch, lean, tilt]
    const BODY_TRACK = [
        [0, null, 0, 0, 0, 0, 0],
        // Flinch, push off, and land
        [45, 'smooth', -0.12, 0, -0.026, 0, 0],
        [165, 'out', 0.62, 0, 0.060, 0, 0],
        [400, 'in', -0.14, 0, -0.030, 0, 0],
        [580, 'smooth', 0.05, 0, 0.008, 0, 0],
        // Nervous look left: arrives a touch past the mark and settles back during the hold
        [900, 'smooth', -0.26, -1.10, -0.040, -0.78, -4.6],
        [1340, 'smooth', -0.22, -1.00, -0.036, -0.70, -4.0],
        // ...and right
        [1720, 'smooth', -0.26, 1.10, -0.040, 0.78, 4.6],
        [2180, 'smooth', -0.22, 1.00, -0.036, 0.70, 4.0],
        // Sheepish shrug back to centre
        [2540, 'smooth', -0.30, 0, -0.048, 0, 0],
        [2860, 'smooth', 0.12, 0, 0.014, 0, 0],
        [DURATION, 'smooth', 0, 0, 0, 0, 0],
    ];

    // Trails the body by ~20ms. Brow values are expression on top of the room the shackle needs
    // (rig.padlockBrowLift), so the startle's brow shoots up with the shackle. The smile stays turned down,
    // which also keeps the cheek's curl clear of the lock body.
    // [tMs, easing, ear, earShift, brow, cheek, smile, footLift]
    const FACE_TRACK = [
        [0, null, 0, 0, 0, 0, 0, 0],
        [60, 'smooth', -0.22, 0, -0.10, 0, 0, 0],
        [180, 'out', 0.98, 0, 0.32, -0.20, -3, 0.50],
        [415, 'in', 0.62, 0, 0.12, -0.16, -2, 0],
        [595, 'smooth', 0.84, 0, 0.22, -0.14, -2, 0.04],
        [920, 'smooth', 0.42, -0.38, 0.08, -0.22, -4, 0],
        [1360, 'smooth', 0.50, -0.30, 0.18, -0.20, -4, 0],
        [1740, 'smooth', 0.42, 0.38, 0.08, -0.22, -4, 0],
        [2200, 'smooth', 0.50, 0.30, 0.18, -0.20, -4, 0],
        [2560, 'smooth', -0.24, 0, -0.18, -0.10, 2, 0],
        [2880, 'smooth', 0.18, 0, 0.06, -0.04, 1, 0],
        [DURATION, 'smooth', 0, 0, 0, 0, 0, 0],
    ];

    // The lock slides toward each look inside the head and tips after it.
    // [tMs, easing, morph, cx, shackleDrop, scaleX, scaleY, angle]
    const UNLOCK_TRACK = [
        [0, null, 0, 16.0, 0, 1.00, 1.00, 0],
        [30, 'smooth', 0, 16.0, 0, 1.00, 1.00, 0],
        // The shackle springs up past open with the hop, drops back, and settles
        [230, 'smooth', 1, 16.0, -0.45, 0.95, 1.06, -3],
        [430, 'smooth', 1, 16.0, 0.16, 1.03, 0.97, 1.2],
        [940, 'smooth', 1, 15.1, 0.10, 0.97, 1.01, -5.5],
        [1380, 'smooth', 1, 15.2, 0.04, 0.97, 1.01, -4.4],
        [1760, 'smooth', 1, 16.9, 0.10, 0.97, 1.01, 5.5],
        [2220, 'smooth', 1, 16.8, 0.04, 0.97, 1.01, 4.4],
        [2570, 'smooth', 1, 16.0, 0.22, 1.04, 0.96, 0],
        [DURATION, 'smooth', 0, 16.0, 0, 1.00, 1.00, 0],
    ];


    // Beside the head: above it, the shot-up brow and perked ear leave no room.
    const STARTLE_LINES = [[2.7, 11.6, 0.95, 10.5], [2.7, 14.6, 0.95, 14.9], [29.3, 11.6, 31.05, 10.5], [29.3, 14.6, 31.05, 14.9]];

    // The sweat drop pops out just off the top-right of the head on the first look and runs
    // down, pinned to the body, and is gone before the look right would carry it off the tile.
    function renderOverlay(elapsed, body, colors, rig) {
        let fx = rig.actionLines({ lines: STARTLE_LINES, elapsed, start: 60, end: 380, colors, stagger: 16 });
        if (elapsed > 940 && elapsed < 1540) {
            const pop = rig.EASING.backOut(rig.clamp((elapsed - 940) / 200, 0, 1));
            const run = rig.EASING.smooth(rig.clamp((elapsed - 1040) / 460, 0, 1));
            const fade = 1 - rig.EASING.in(rig.clamp((elapsed - 1300) / 240, 0, 1));
            const [x, y] = rig.worldPoint(body, 28.8, 3.4 + run * 1.4);
            fx += rig.dropletMarkup({
                cx: x,
                cy: y,
                size: 3.4 * rig.clamp(pop, 0.2, 1.15) * (0.75 + 0.25 * fade),
                color: colors.accent,
                opacity: fade,
                halo: colors.bg,
            });
        }
        return fx;
    }

    const POSE = { body: BODY_TRACK, face: FACE_TRACK };

    return {
        id: 'setup-password-open',
        family: 'Setup',
        variant: 'Unlocked Eye (Nervous Glance)',
        order: 210,
        description: 'Hops startled as its arch eye springs up into the shackle of an unlocked padlock, nervously checks left and right with readable holds and a sweat drop, shrugs, and the lock sinks back into the arch.',
        duration: DURATION,
        keyTimes: [0, 140, 440, 1080, 1360, 1880, 2200, 2720, DURATION],
        render(elapsed, colors, rig) {
            const { body, face } = rig.poseAt(elapsed, POSE);
            const [morph, cx, shackleDrop, scaleX, scaleY, angle] = rig.trackAt(UNLOCK_TRACK, elapsed);
            const lock = { morph, locked: 0, cx, shackleDrop, angle, scaleX, scaleY };
            face.brow += rig.padlockBrowLift(lock);

            return rig.composeSvg({
                colors,
                pose: { body, face, eye: [4, 0, 0, 0, 1] },
                eyeCustom: rig.eyeMorphPadlock({ ...lock, color: colors.accent, bgColor: colors.bg }),
                overlay: renderOverlay(elapsed, body, colors, rig),
                shadow: null,
            });
        },
    };
});
