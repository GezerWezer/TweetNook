'use strict';
(function (root, factory) {
    const node = typeof module !== 'undefined' && module.exports;
    const rig = node ? require('../rig.js') : root.NookRig;
    const conveyor = node ? require('./families/conveyor.js') : root.NookFamilies['conveyor'];
    rig.defineAnim(factory(rig, conveyor), root, node && module);
})(typeof globalThis !== 'undefined' ? globalThis : this, function (rig, conveyor) {
    // Reject Variant B — Spit Out (unhurried single-item arc: loop [460, 2760]):
    // Shares the exact relaxed conveyor seam with 2A/2B/2C/Swat/Struggle
    // (V0 = 0.014 px/ms, BASE pose & SEAM_X = 29.90 at 460ms & 2760ms).
    // Atomic 1-item rejection paced with real comedic timing:
    //   1. Calm normal catch (460..1050ms): looks 100% like a normal 2A toss & swallow!
    //   2. Realization beat (1050..1260ms): happy blink pauses -> eyes pop wide ("wait... yuck!").
    //   3. Sour disgust scrunch & shudder (1260..1780ms): full 520ms tight squash + rhythmic shudders!
    //   4. PTOOOEY launch (1780..2160ms): springs upright with open-sky puff rays, spitting icon cleanly up-left!
    //   5. "Bleh!" double head-shake & calm re-entry (1920..2760ms): shakes off the taste -> next icon meets seam!
    const { V0, LOOP_START, FLICK_OFFSET, START_X0, BASE_BODY, BASE_FACE, BASE_EYE } = conveyor;
    const LOOP_END = 2760;        // 2300ms single-item comedic rejection
    const DURATION = LOOP_END + 1160; // 3920

    // Item 0: normal 340ms toss (710..1050ms) -> 210ms realization -> 520ms scrunch -> PTOOOEY (1780..2160ms)!
    const SPIT_FLICK = LOOP_START + FLICK_OFFSET; // 710
    const SPIT_SWALLOW = 1050;
    const SPIT_LAUNCH = 1780;
    const SPIT_EXIT = 2160; // 380ms clearly visible tumbling launch across upper-left sky!

    // [tMs, easing, hop, shiftX, stretch, lean, tilt]
    const BODY_TRACK = [
        // 1. Exact calm 2A toss & catch setup!
        [630, 'in', -0.48, -2.5, -0.08, -0.52, -2.1],
        [738, 'snap', 0.62, -1.9, 0.08, 1.40, 4.6],
        [905, 'smooth', 0.24, -2.4, 0.03, -0.12, -1.5],
        [1055, 'snap', -0.76, -2.4, -0.145, -0.10, -0.6],
        // 2. Comedic delay / "Wait a second..." beat (1055..1260ms)
        [1175, 'out', -0.18, -2.3, -0.020, 0.05, 0.2],
        [1255, 'smooth', -0.26, -2.25, -0.035, -0.05, -0.4],
        // 3. Full-body sour disgust scrunch + slow triple shudder (1260..1765ms = 505ms!)
        [1315, 'snap', -1.16, -2.05, -0.175, -0.25, -2.2],
        [1425, 'snap', -1.20, -1.70, -0.180, 0.48, 2.8],
        [1545, 'snap', -1.22, -2.05, -0.185, -0.48, -2.8],
        [1655, 'snap', -1.25, -1.78, -0.188, 0.35, 2.0],
        [1755, 'in', -1.32, -1.95, -0.195, -0.12, -0.6],
        // 4. PTOOOEY! Springs upright with generous sky headroom for ejected icon + puff rays!
        [1845, 'snap', 0.32, -1.85, 0.068, -0.78, -5.4],
        // 5. Aftermath: comical "bleh!" double head-shake -> relieved sigh -> exact BASE @ 2760ms!
        [1995, 'out', -0.45, -2.20, -0.065, 0.78, 3.8],
        [2125, 'snap', -0.28, -2.05, -0.045, -0.72, -3.5],
        [2260, 'out', -0.22, -2.25, -0.030, 0.32, 1.5],
        [2445, 'backOut', 0.20, -2.4, 0.020, -0.06, -0.4],
        [LOOP_END, 'smooth', ...BASE_BODY],
    ];

    // [tMs, easing, ear, earShift, brow, cheek, smile, footLift]
    const FACE_TRACK = [
        // 1. Calm normal setup
        [635, 'in', 0.32, -0.18, 0.20, 0.30, 3, 0],
        [748, 'snap', 1.15, 0.35, 1.45, 0.85, 8, 0.65],
        [915, 'smooth', 1.10, 0.05, 1.85, 0.80, 8, 0],
        [1065, 'snap', 0.72, -0.10, 1.35, 1.00, 10, 0],
        // 2. "Wait a second..." realization — smile drops!
        [1185, 'out', 0.82, -0.05, 0.65, 0.05, -2, 0],
        [1260, 'smooth', 0.50, -0.12, 0.20, -0.22, -7, 0],
        // 3. Full sour disgust scrunch + shudders!
        [1325, 'snap', -1.08, -0.42, -1.05, -0.58, -15, 0],
        [1432, 'snap', -1.14, 0.20, -1.12, -0.62, -16, 0],
        [1552, 'snap', -1.16, -0.46, -1.14, -0.62, -16, 0],
        [1662, 'snap', -1.16, 0.15, -1.15, -0.62, -16, 0],
        [1762, 'in', -1.20, -0.35, -1.18, -0.64, -16, 0],
        // 4. PTOOOEY! Brow pops open while keeping clean open sky above!
        [1850, 'snap', 0.85, -0.28, 1.58, -0.38, -10, 1.05],
        // 5. "Bleh!" double head-shake -> relieved upright settle -> exact BASE @ 2760ms
        [2005, 'out', -0.68, 0.35, -0.25, -0.38, -10, 0],
        [2135, 'snap', -0.62, -0.35, -0.18, -0.32, -8, 0],
        [2270, 'out', 0.25, 0.12, 0.18, -0.08, -2, 0],
        [2460, 'backOut', 0.86, 0.08, 0.45, 0.55, 6, 0],
        [LOOP_END, 'smooth', ...BASE_FACE],
    ];

    // [tMs, easing, rise, gazeX, lift, slant, widthScale]
    const EYE_TRACK = [
        // 1. Normal track & swallow
        [630, 'smooth', 4.30, 1.30, 0.65, -0.08, 0.96],
        [742, 'snap', 4.55, 0.55, 1.40, -0.15, 0.98],
        [910, 'smooth', 4.60, 0.12, 1.50, -0.12, 0.99],
        [1060, 'snap', 2.00, 0.06, 1.30, -0.08, 0.96],
        // 2. Realization! Wide uncertain stare ("uh oh...")
        [1185, 'out', 4.45, 0.02, 0.85, 0.04, 0.99],
        [1260, 'smooth', 4.30, -0.05, 0.75, 0.12, 0.98],
        // 3. Pinched tight sour wince through full 500ms shudder!
        [1320, 'snap', 0.55, 0.05, 0.60, 0.36, 0.94],
        [1545, 'smooth', 0.45, -0.08, 0.58, 0.38, 0.94],
        [1760, 'in', 0.42, -0.10, 0.55, 0.38, 0.94],
        // 4. PTOOOEY! Eyes snap wide watching it rocket up-left!
        [1848, 'snap', 4.55, -0.60, 1.32, -0.18, 0.98],
        // 5. "Bleh!" double head-shake squint -> fresh relieved open -> exact BASE @ 2760ms
        [2005, 'out', 1.25, -0.15, 0.72, 0.22, 0.95],
        [2135, 'snap', 1.15, 0.18, 0.72, -0.18, 0.95],
        [2280, 'out', 3.45, 0.55, 0.78, -0.04, 0.97],
        [2475, 'smooth', 4.25, 1.10, 0.65, -0.08, 0.96],
        [LOOP_END, 'smooth', ...BASE_EYE],
    ];

    const POSE = conveyor.poseTracks({ body: BODY_TRACK, face: FACE_TRACK, eye: EYE_TRACK }, LOOP_END, DURATION);

    return conveyor.beltAnim({
        id: 'syncing-conveyor-reject-spit',
        family: 'Syncing',
        variant: 'Steady Line — Reject (Spit Out)',
        order: 61,
        description: 'Nook catches icon 1 like normal, pauses in sudden realization, scrunches into a sour shudder, spits it sailing across the upper-left sky, and shakes off the taste.',
        duration: DURATION,
        keyTimes: [0, 460, 1200, 1520, 1845, 1935, 2125, 2760, DURATION],
        loop: [LOOP_START, LOOP_END],
        marks: { belt: LOOP_START, done: LOOP_END },
        tracks: POSE,
        draw(elapsed, { colors, rig, body, face, slotX, slotY, iconName }, items) {
            const { clamp, lerp, EASING } = rig;
            const [mouthX, mouthY] = rig.worldPoint(body, 18.8, 9 - face.brow);

            // --- Item 0: Swallowed like normal -> hidden during realization & scrunch -> PTOOOEY launched up-left! ---
            if (elapsed < SPIT_SWALLOW) {
                const item = { tFlick: SPIT_FLICK, tCatch: SPIT_SWALLOW };
                conveyor.placeItem(items, iconName, conveyor.flickedItem(elapsed, START_X0 - V0 * elapsed, item, slotX, slotY), colors);
            } else if (elapsed >= SPIT_LAUNCH && elapsed < SPIT_EXIT) {
                // Emerges full-size from behind pocketMaskMarkup & sails visibly across upper-left sky (380ms flight!)
                const u = clamp((elapsed - SPIT_LAUNCH) / (SPIT_EXIT - SPIT_LAUNCH), 0, 1);
                const cx = lerp(slotX, -5.2, 0.78 * u + 0.22 * EASING.out(u));
                const cy = lerp(slotY - 0.5, -2.5, u) - 4 * 4.5 * u * (1 - u);
                const angle = -460 * u;
                const popStretch = Math.max(0, 1 - u / 0.22);
                const scaleX = 1 - 0.14 * popStretch;
                const scaleY = 1 + 0.16 * popStretch;
                conveyor.placeItem(items, iconName, { cx, cy, angle, scaleX, scaleY, behind: u < 0.17 }, colors);
            }

            // Crisp PTOOOEY puff rays cleanly in open sky above Nook's brow
            const puffRays = rig.burstLines({ cx: mouthX + 0.8, cy: mouthY - 3.0, r0: 1.0, r1: 2.8, angles: [-122, -88, -54] });
            return rig.actionLines({ lines: puffRays, elapsed, start: SPIT_LAUNCH + 10, end: SPIT_LAUNCH + 140, colors, opacity: 0.88, stagger: 8 });
        },
    });
});
