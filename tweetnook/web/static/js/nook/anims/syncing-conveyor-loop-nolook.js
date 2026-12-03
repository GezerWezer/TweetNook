'use strict';
(function (root, factory) {
    const node = typeof module !== 'undefined' && module.exports;
    const rig = node ? require('../rig.js') : root.NookRig;
    const conveyor = node ? require('./families/conveyor.js') : root.NookFamilies['conveyor'];
    rig.defineAnim(factory(rig, conveyor), root, node && module);
})(typeof globalThis !== 'undefined' ? globalThis : this, function (rig, conveyor) {
    // Storyboard 2C (Normal Variant — No-Look Flick, unhurried single-item arc: loop [460, 2460]):
    // Shares the exact relaxed conveyor seam with 2A, 2B, Rejects, and Struggle
    // (V0 = 0.014 px/ms, BASE pose & SEAM_X = 29.90 at 460ms and 2460ms).
    // Paced to let the "not even looking" comedy land cleanly:
    //   1. Looking away (460..755ms): immediately swings gaze all the way LEFT as icon 0 creeps right up to his wall.
    //   2. Blind hip-bump (755..1195ms): effortless hip-pop launches a floaty 440ms overhead arc while eye STAYS left!
    //   3. Smug crescent grin (1195..1780ms): plunk catch-squash -> lingering 460ms "still got it" grin!
    //   4. Smooth turn-back & calm re-entry (1780..2460ms): eyes return right as next icon meets SEAM_X @ 2460ms.
    const { V0, LOOP_START, START_X0, BASE_BODY, BASE_FACE, BASE_EYE } = conveyor;
    const LOOP_END = 2460;        // 2000ms single-item comedic arc
    const DURATION = LOOP_END + 1160; // 3620

    // Item 0 brushes right up to x=25.77 at tFlick=755ms so the "looking away" hold breathes!
    const NOLOOK_FLICK = 755;
    const NOLOOK_FLICK_X = START_X0 - V0 * NOLOOK_FLICK; // 25.77
    const NOLOOK_CATCH = 1195; // 440ms floaty unhurried arc!

    // [tMs, easing, hop, shiftX, stretch, lean, tilt]
    const BODY_TRACK = [
        // 1. Snaps into cool "looking left" stance and holds while icon creeps right up to his cheek
        [565, 'out', -0.22, -2.3, -0.03, -0.62, -3.2],
        [720, 'smooth', -0.28, -2.3, -0.04, -0.70, -3.5],
        // 2. Casual blind hip-bump @ 755ms -> settles coolly while floaty 440ms arc sails overhead
        [805, 'snap', 0.52, -1.45, 0.065, 1.50, 5.8],
        [990, 'smooth', 0.14, -2.3, 0.02, -0.35, -2.4],
        [1140, 'smooth', 0.08, -2.3, 0.01, -0.32, -2.2],
        // 3. Plunk! Satisfied catch-squash -> lingering 460ms smug grin rebound!
        [1205, 'snap', -0.82, -2.4, -0.150, -0.18, -1.2],
        [1365, 'backOut', 0.34, -2.3, 0.030, -0.32, -2.2],
        [1760, 'smooth', 0.24, -2.3, 0.020, -0.22, -1.5],
        // 4. Unhurried turn back to belt -> exact BASE @ 2460ms
        [2120, 'smooth', -0.04, -2.4, -0.005, 0.06, 0.1],
        [LOOP_END, 'smooth', ...BASE_BODY],
    ];

    // [tMs, easing, ear, earShift, brow, cheek, smile, footLift]
    const FACE_TRACK = [
        // 1. Cool ear-cock & smirk while looking away
        [570, 'out', 0.96, -0.34, 0.45, 0.74, 7, 0],
        [725, 'smooth', 0.94, -0.36, 0.42, 0.78, 8, 0],
        // 2. Blind hip-bump foot-lift -> calm brow open for floaty overhead arc
        [812, 'snap', 1.10, 0.25, 1.35, 0.95, 9, 1.05],
        [1005, 'smooth', 1.05, -0.25, 1.80, 0.88, 9, 0],
        [1150, 'smooth', 1.02, -0.24, 1.75, 0.88, 9, 0],
        // 3. Plunk -> lingering smug proud grin!
        [1215, 'snap', 0.85, -0.18, 1.25, 1.30, 13, 0],
        [1375, 'backOut', 1.08, -0.15, 0.72, 1.26, 13, 0.20],
        [1770, 'smooth', 0.98, -0.10, 0.58, 1.05, 11, 0],
        // 4. Smoothly returns to alert BASE @ 2460ms
        [2130, 'smooth', 0.82, 0.08, 0.42, 0.55, 6, 0],
        [LOOP_END, 'smooth', ...BASE_FACE],
    ];

    // [tMs, easing, rise, gazeX, lift, slant, widthScale]
    const EYE_TRACK = [
        // 1. Eye swings ALL the way LEFT (-1.55) and stays stubbornly glued left through the entire blind flick & arc!
        [565, 'out', 3.20, -1.52, 0.55, 0.16, 0.96],
        [725, 'smooth', 3.08, -1.55, 0.55, 0.18, 0.96],
        [810, 'snap', 3.05, -1.55, 0.65, 0.18, 0.96],
        [1020, 'smooth', 3.15, -1.42, 0.78, 0.14, 0.96],
        [1150, 'smooth', 3.25, -1.32, 0.85, 0.12, 0.96],
        // 3. Plunk -> lingering 460ms smug crescent grin ("didn't even look!")
        [1210, 'snap', -0.80, -0.25, 2.38, -0.06, 0.95],
        [1380, 'smooth', -0.85, -0.22, 2.42, -0.06, 0.95],
        [1740, 'smooth', -0.45, -0.05, 2.20, -0.06, 0.95],
        // 4. Opens smoothly and tracks the next arriving icon right onto BASE @ 2460ms
        [2080, 'smooth', 3.60, 0.88, 0.85, -0.08, 0.96],
        [LOOP_END, 'smooth', ...BASE_EYE],
    ];

    const POSE = conveyor.poseTracks({ body: BODY_TRACK, face: FACE_TRACK, eye: EYE_TRACK }, LOOP_END, DURATION);

    return conveyor.beltAnim({
        id: 'syncing-conveyor-loop-nolook',
        family: 'Syncing',
        variant: 'Steady Line — No-Look Flick',
        order: 59,
        description: 'Nook turns his gaze stubbornly left as icon 1 brushes his cheek, delivers an effortless blind hip-bump into a floaty overhead arc, and lingers in a smug crescent grin.',
        duration: DURATION,
        keyTimes: [0, 460, 700, 810, 995, 1215, 1540, 2460, DURATION],
        loop: [LOOP_START, LOOP_END],
        marks: { belt: LOOP_START, done: LOOP_END },
        tracks: POSE,
        draw(elapsed, { colors, slotX, slotY, iconName }, items) {
            // Item 0: the blind hip-bump's floaty 440ms overhead arc.
            const item = { tFlick: NOLOOK_FLICK, tCatch: NOLOOK_CATCH, flickX: NOLOOK_FLICK_X, arcHeight: 9.3, spinEnd: -180 };
            conveyor.placeItem(items, iconName, conveyor.flickedItem(elapsed, START_X0 - V0 * elapsed, item, slotX, slotY), colors);
        },
    });
});
