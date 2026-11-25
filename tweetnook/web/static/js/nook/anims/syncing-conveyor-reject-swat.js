'use strict';
(function (root, factory) {
    const node = typeof module !== 'undefined' && module.exports;
    const rig = node ? require('../rig.js') : root.NookRig;
    const conveyor = node ? require('./families/conveyor.js') : root.NookFamilies['conveyor'];
    rig.defineAnim(factory(rig, conveyor), root, node && module);
})(typeof globalThis !== 'undefined' ? globalThis : this, function (rig, conveyor) {
    // Reject Variant A — Swat / Punt Away (unhurried single-item arc: loop [460, 2160]):
    // Shares the exact relaxed conveyor seam with 2A/2B/2C/Spit/Struggle
    // (V0 = 0.014 px/ms, BASE pose & SEAM_X = 29.90 at 460ms & 2160ms).
    // Paced for unmistakable comic clarity:
    //   1. Glitch stall (460..1060ms): bad item glides in, stalls right in front of Nook's nose, and shivers erratically.
    //   2. Deadpan suspicious glare & weighty coil (620..1050ms): Nook furrows brow ("what is this?") and winds back.
    //   3. SMACK & readable punt (1060..1460ms): sharp lunge + open-sky impact rays sends it tumbling visibly up-right!
    //   4. Annoyed glare aftermath & calm re-entry (1120..2160ms): holds grumpy glare, hmph-settle, next icon meets seam.
    const { LINE_Y, V0, LOOP_START, START_X0, BASE_BODY, BASE_FACE, BASE_EYE } = conveyor;
    const LOOP_END = 2160;        // 1700ms single-item comedic rejection
    const DURATION = LOOP_END + 1160; // 3320

    // Item 0 glides to x=26.54 by T_STALL=700ms, sputters in place 700..1060ms, swatted @ 1060ms -> exits @ 1460ms!
    const T_STALL = 700;
    const STALL_X = START_X0 - V0 * T_STALL; // 26.54
    const T_SWAT = 1060;
    const T_PUNT_END = 1460; // 400ms clearly visible tumbling flight!

    // [tMs, easing, hop, shiftX, stretch, lean, tilt]
    const BODY_TRACK = [
        [0, null, 0, 0, 0, 0, 0],
        [280, 'out', ...BASE_BODY],
        [LOOP_START, 'linear', ...BASE_BODY],

        // 1. Spots glitching item stalling in front of him -> suspicious deadpan hold (640..885ms)
        [635, 'out', -0.28, -2.25, -0.045, 0.32, 1.4],
        [875, 'smooth', -0.32, -2.25, -0.050, 0.25, 1.0],
        // 2. Weighty comic coil-back left (875..1045ms)
        [1045, 'in', -0.62, -2.05, -0.095, -0.82, -3.8],
        // 3. SMACK! Lunge right into the sputtering icon!
        [1110, 'snap', 0.52, -0.75, 0.058, 2.25, 9.4],
        // 4. Lingering annoyed glare follow-through (1185..1605ms = 420ms readable hold!)
        [1230, 'out', 0.06, -1.35, 0.005, 1.20, 5.4],
        [1595, 'smooth', -0.10, -1.60, -0.015, 0.85, 3.8],
        // 5. Brisk "hmph" nod & smooth settle onto exact BASE @ 2160ms
        [1765, 'out', -0.32, -2.30, -0.040, -0.15, -0.8],
        [1955, 'smooth', -0.10, -2.4, -0.012, 0.08, 0.2],
        [LOOP_END, 'smooth', ...BASE_BODY],

        // Standalone outro: calmly catches re-entry icon & settles to neutral
        [LOOP_END + 170, 'in', -0.48, -2.5, -0.08, -0.52, -2.1],
        [LOOP_END + 278, 'snap', 0.62, -1.9, 0.08, 1.40, 4.6],
        [LOOP_END + 445, 'smooth', 0.24, -2.4, 0.03, -0.12, -1.5],
        [LOOP_END + 590, 'snap', -0.76, -2.2, -0.145, -0.10, -0.6],
        [LOOP_END + 800, 'backOut', 0.42, -0.6, 0.038, -0.12, -1.4],
        [LOOP_END + 980, 'smooth', 0.18, -0.12, 0.015, -0.04, -0.4],
        [DURATION, 'smooth', 0, 0, 0, 0, 0],
    ];

    // [tMs, easing, ear, earShift, brow, cheek, smile, footLift]
    const FACE_TRACK = [
        [0, null, 0, 0, 0, 0, 0, 0],
        [280, 'out', ...BASE_FACE],
        [LOOP_START, 'linear', ...BASE_FACE],

        // 1. Suspicious furrow & sour frown while staring down the stalled glitchy icon
        [645, 'out', -0.40, -0.18, -0.72, -0.35, -9, 0],
        [880, 'smooth', -0.52, -0.22, -0.85, -0.42, -11, 0],
        // 2. Weighty coil-back scowl
        [1050, 'in', -0.95, -0.40, -1.02, -0.52, -13, 0],
        // 3. SMACK!
        [1118, 'snap', -0.75, 0.28, -0.86, -0.48, -13, 1.28],
        // 4. Annoyed glare hold (420ms)
        [1240, 'out', -0.68, -0.24, -0.84, -0.44, -12, 0],
        [1600, 'smooth', -0.55, -0.20, -0.74, -0.38, -10, 0],
        // 5. Hmph-settle back to friendly BASE @ 2160ms
        [1775, 'out', 0.42, 0.04, 0.12, 0.12, 1, 0],
        [1965, 'smooth', 0.68, 0.12, 0.30, 0.30, 3, 0],
        [LOOP_END, 'smooth', ...BASE_FACE],

        // Standalone outro
        [LOOP_END + 180, 'in', 0.32, -0.18, 0.20, 0.30, 3, 0],
        [LOOP_END + 298, 'snap', 1.15, 0.35, 1.45, 0.85, 8, 0.65],
        [LOOP_END + 460, 'smooth', 1.10, 0.05, 1.85, 0.80, 8, 0],
        [LOOP_END + 610, 'snap', 0.72, -0.08, 1.25, 1.15, 11, 0],
        [LOOP_END + 810, 'backOut', 0.92, -0.04, 0.65, 1.32, 13, 0.25],
        [LOOP_END + 990, 'smooth', 0.36, 0.0, 0.22, 0.50, 5, 0],
        [DURATION, 'smooth', 0, 0, 0, 0, 0, 0],
    ];

    // [tMs, easing, rise, gazeX, lift, slant, widthScale]
    const EYE_TRACK = [
        [0, null, 4.0, 0, 0, 0, 1.0],
        [280, 'out', ...BASE_EYE],
        [LOOP_START, 'linear', ...BASE_EYE],

        // 1. Deadpan narrowed suspicious stare at the sputtering item
        [645, 'out', 2.30, 1.35, 0.40, 0.32, 0.96],
        [880, 'smooth', 1.95, 1.38, 0.35, 0.38, 0.95],
        // 2. Intense coil glare -> SMACK -> watches it soar up-right!
        [1050, 'in', 1.80, 1.40, 0.30, 0.40, 0.95],
        [1115, 'snap', 2.25, 1.40, 0.62, 0.32, 0.96],
        [1240, 'out', 2.10, 1.38, 0.92, 0.34, 0.96],
        [1600, 'smooth', 2.35, 1.35, 0.85, 0.28, 0.96],
        // 5. Relaxes smoothly onto friendly BASE @ 2160ms
        [1785, 'smooth', 3.70, 1.28, 0.65, 0.04, 0.96],
        [LOOP_END, 'smooth', ...BASE_EYE],

        // Standalone outro
        [LOOP_END + 175, 'smooth', 4.35, 1.30, 0.70, -0.08, 0.96],
        [LOOP_END + 292, 'snap', 4.55, 0.55, 1.45, -0.15, 0.98],
        [LOOP_END + 455, 'smooth', 4.60, 0.12, 1.55, -0.12, 0.99],
        [LOOP_END + 600, 'snap', 2.00, 0.05, 1.35, -0.08, 0.98],
        [LOOP_END + 805, 'backOut', -1.25, 0.04, 2.85, -0.10, 0.94],
        [LOOP_END + 995, 'smooth', 2.80, 0.0, 0.65, -0.02, 0.99],
        [DURATION, 'smooth', 4.0, 0, 0, 0, 1.0],
    ];

    const POSE = { body: BODY_TRACK, face: FACE_TRACK, eye: EYE_TRACK };

    return {
        id: 'syncing-conveyor-reject-swat',
        family: 'Syncing',
        variant: 'Steady Line — Reject (Swat Away)',
        order: 60,
        description: 'A glitching failed item stalls and shivers right in front of Nook; Nook gives a deadpan scowl, coils back, and smacks it tumbling cleanly off-screen before recovering for the next item.',
        duration: DURATION,
        keyTimes: [0, 460, 780, 1045, 1115, 1210, 1460, 2160, DURATION],
        loop: [LOOP_START, LOOP_END],
        marks: { belt: LOOP_START, done: LOOP_END },
        render(elapsed, colors, rig, { icon }) {
            const iconName = icon || 'heart';
            const { clamp, lerp, EASING } = rig;
            const { body, face, eye } = rig.poseAt(elapsed, POSE);

            const [slotX, slotY] = rig.worldPoint(body, 19.0, 9 - face.brow + 4.8);

            let behindItems = '';
            let frontItems = '';

            // --- Item 0: Failed item -> glides in, stalls & shivers (700..1060ms) -> swatted up-right (1060..1460ms) ---
            if (elapsed < T_PUNT_END) {
                let cx, cy, angle, sx = 1, sy = 1, opacity = 1;
                if (elapsed < T_SWAT) {
                    const baseX = elapsed < T_STALL ? START_X0 - V0 * elapsed : STALL_X;
                    if (baseX > 36.2) {
                        opacity = 0;
                    } else {
                        // Smooth ramp from 0 after LOOP_START so seam @ 460ms is bit-identical!
                        const jitter = clamp((elapsed - 490) / 110, 0, 1);
                        const w = elapsed - 490;
                        cx = baseX + jitter * Math.sin(w * 0.052) * 0.42;
                        cy = LINE_Y + jitter * Math.sin(w * 0.088) * 0.72;
                        angle = -5 + jitter * Math.sin(w * 0.058) * 20;
                        const sq = jitter * Math.sin(w * 0.075) * 0.095;
                        sx = 1 + sq;
                        sy = 1 - sq;
                        opacity = 1 - jitter * (0.20 * (0.5 + 0.5 * Math.sin(w * 0.12)));
                    }
                } else {
                    const u = clamp((elapsed - T_SWAT) / (T_PUNT_END - T_SWAT), 0, 1);
                    cx = lerp(STALL_X, 37.8, 0.72 * u + 0.28 * EASING.out(u));
                    cy = lerp(LINE_Y, 3.8, u) - 4 * 3.4 * u * (1 - u);
                    angle = -5 + 520 * u;
                    const hitSq = Math.max(0, 1 - u / 0.20);
                    sx = 1 - 0.22 * hitSq;
                    sy = 1 + 0.22 * hitSq;
                    opacity = 1;
                }
                if (opacity > 0.01) {
                    frontItems += conveyor.itemMarkup(iconName, { cx, cy, angle, opacity, scaleX: sx, scaleY: sy }, colors);
                }
            }

            // --- Calm re-entry item (meets exact SEAM_X=29.90 @ LOOP_END=2160ms; caught in standalone outro) ---
            const reentry = conveyor.reentryItem(elapsed, LOOP_END, slotX, slotY, iconName, colors);
            if (reentry) {
                if (reentry.behind) behindItems += reentry.markup;
                else frontItems += reentry.markup;
            }

            let underlay = '';
            if (behindItems) {
                underlay = behindItems + rig.pocketMaskMarkup(body, face, colors);
            }

            let overlay = frontItems;

            // Crisp impact burst cleanly in open sky outside Nook's right wall (zero brow overlap)
            const swatRays = rig.burstLines({ cx: 27.6, cy: 11.4, r0: 1.2, r1: 3.1, angles: [-78, -42, 4] });
            overlay += rig.actionLines({ lines: swatRays, elapsed, start: T_SWAT, end: T_SWAT + 145, colors, opacity: 0.90, stagger: 9 });

            // Standalone outro sparkle
            if (elapsed > LOOP_END + 760 && elapsed < DURATION - 90) {
                const u = clamp((elapsed - (LOOP_END + 760)) / 310, 0, 1);
                const pulse = Math.sin(u * Math.PI);
                overlay += rig.sparkleMarkup({
                    cx: 25.8, cy: 6.4 - 0.6 * u,
                    size: 1.75 * pulse, angle: 12 + 38 * u,
                    color: colors.accent, opacity: 0.88 * pulse, halo: colors.bg,
                });
            }

            return rig.composeSvg({
                colors,
                pose: { body, face, eye },
                underlay,
                overlay,
                shadow: null,
            });
        },
    };
});
