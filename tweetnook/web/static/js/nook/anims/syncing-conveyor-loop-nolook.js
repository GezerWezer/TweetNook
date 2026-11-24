'use strict';
(function (root, factory) {
    const anim = factory();
    if (typeof module !== 'undefined' && module.exports) module.exports = anim;
    if (root) (root.NOOK_ANIMS = root.NOOK_ANIMS || {})[anim.id] = anim;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
    // Storyboard 2C (Normal Variant — No-Look Flick, unhurried single-item arc: loop [460, 2460]):
    // Shares the exact relaxed conveyor seam with 2A, 2B, Rejects, and Struggle
    // (V0 = 0.014 px/ms, BASE pose & SEAM_X = 29.90 at 460ms and 2460ms).
    // Paced to let the "not even looking" comedy land cleanly:
    //   1. Looking away (460..755ms): immediately swings gaze all the way LEFT as icon 0 creeps right up to his wall.
    //   2. Blind hip-bump (755..1195ms): effortless hip-pop launches a floaty 440ms overhead arc while eye STAYS left!
    //   3. Smug crescent grin (1195..1780ms): plunk catch-squash -> lingering 460ms "still got it" grin!
    //   4. Smooth turn-back & calm re-entry (1780..2460ms): eyes return right as next icon meets SEAM_X @ 2460ms.
    const LINE_Y = 16.5;
    const FLICK_X = 26.4;
    const V0 = 0.014;
    const LOOP_START = 460;
    const LOOP_END = 2460;        // 2000ms single-item comedic arc
    const DURATION = LOOP_END + 1160; // 3620

    const BASE_BODY = [-0.14, -2.4, -0.015, 0.14, 0.5];
    const BASE_FACE = [0.75, 0.16, 0.35, 0.35, 4, 0];
    const BASE_EYE = [4.30, 1.25, 0.60, -0.08, 0.96];

    const FLICK_OFFSET = 250;
    const START_X0 = FLICK_X + V0 * (LOOP_START + FLICK_OFFSET); // 36.34 (SEAM_X=29.90 @ 460ms)

    // Item 0 brushes right up to x=25.77 at tFlick=755ms so the "looking away" hold breathes!
    const NOLOOK_FLICK = 755;
    const NOLOOK_FLICK_X = START_X0 - V0 * NOLOOK_FLICK; // 25.77
    const NOLOOK_CATCH = 1195; // 440ms floaty unhurried arc!

    // Calm re-entry item (enters right edge x=36.2 @ 2010ms -> hits exact SEAM_X=29.90 @ LOOP_END=2460ms!)
    const REENTRY_FLICK = LOOP_END + FLICK_OFFSET; // 2710
    const REENTRY_CATCH = REENTRY_FLICK + 340;     // 3050

    // [tMs, easing, hop, shiftX, stretch, lean, tilt]
    const BODY_TRACK = [
        [0, null, 0, 0, 0, 0, 0],
        [280, 'out', ...BASE_BODY],
        [LOOP_START, 'linear', ...BASE_BODY],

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

        // Standalone outro (2460..3620)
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

        // Standalone outro
        [LOOP_END + 175, 'smooth', 4.35, 1.30, 0.70, -0.08, 0.96],
        [LOOP_END + 292, 'snap', 4.55, 0.55, 1.45, -0.15, 0.98],
        [LOOP_END + 455, 'smooth', 4.60, 0.12, 1.55, -0.12, 0.99],
        [LOOP_END + 600, 'snap', 2.00, 0.05, 1.35, -0.08, 0.98],
        [LOOP_END + 805, 'backOut', -1.25, 0.04, 2.85, -0.10, 0.94],
        [LOOP_END + 995, 'smooth', 2.80, 0.0, 0.65, -0.02, 0.99],
        [DURATION, 'smooth', 4.0, 0, 0, 0, 1.0],
    ];

    function worldPoint(body, x, y) {
        const { hop = 0, shiftX = 0, stretch = 0, lean = 0, tilt = 0 } = body;
        const pivotX = 16, pivotY = 18, baseY = 25;
        const scaleY = Math.max(0.4, 1 + stretch);
        const scaleX = 1 / Math.sqrt(scaleY);
        const shear = -lean / 19;
        const rad = tilt * Math.PI / 180;
        const cos = Math.cos(rad);
        const sin = Math.sin(rad);
        const dyPivot = baseY - pivotY;
        const a = cos * scaleX;
        const b = sin * scaleX;
        const c = cos * shear - sin * scaleY;
        const d = sin * shear + cos * scaleY;
        const e = pivotX + shiftX - dyPivot * sin - pivotX * a - baseY * c;
        const f = pivotY - hop + dyPivot * cos - pivotX * b - baseY * d;
        return [a * x + c * y + e, b * x + d * y + f];
    }

    return {
        id: 'syncing-conveyor-loop-nolook',
        family: 'Syncing',
        variant: 'Steady Line — No-Look Flick',
        order: 59,
        description: 'Nook turns his gaze stubbornly left as icon 1 brushes his cheek, delivers an effortless blind hip-bump into a floaty overhead arc, and lingers in a smug crescent grin.',
        duration: DURATION,
        loop: [LOOP_START, LOOP_END],
        keyTimes: [0, 460, 700, 810, 995, 1215, 1540, 2460, DURATION],
        render(elapsed, colors, rig) {
            const clipId = 'c-' + this.id;
            if (elapsed <= 0 || elapsed >= this.duration) {
                return rig.composeSvg({ colors, clipId });
            }

            const iconName = colors.icon || 'heart';
            const { clamp, lerp, EASING } = rig;
            const [bHop, bShiftX, bStretch, bLean, bTilt] = rig.trackAt(BODY_TRACK, elapsed) || [0, 0, 0, 0, 0];
            const [fEar, fEarShift, fBrow, fCheek, fSmile, fFoot] = rig.trackAt(FACE_TRACK, elapsed) || [0, 0, 0, 0, 0, 0];
            const eye = rig.trackAt(EYE_TRACK, elapsed) || [4, 0, 0, 0, 1];
            const body = { hop: bHop, shiftX: bShiftX, stretch: bStretch, lean: bLean, tilt: bTilt };
            const face = { ear: fEar, earShift: fEarShift, brow: fBrow, cheek: fCheek, smile: fSmile, footLift: fFoot };

            const [slotX, slotY] = worldPoint(body, 19.0, 9 - face.brow + 4.8);

            let behindItems = '';
            let frontItems = '';

            // --- Item 0: No-Look blind hip-bump with floaty 440ms overhead arc ---
            if (elapsed < NOLOOK_CATCH) {
                const rawX = START_X0 - V0 * elapsed;
                let cx, cy, angle, opacity = 1, behind = false;
                if (elapsed < NOLOOK_FLICK) {
                    if (rawX > 36.2) opacity = 0;
                    else {
                        cx = rawX;
                        cy = LINE_Y;
                        angle = -5;
                    }
                } else {
                    const u = clamp((elapsed - NOLOOK_FLICK) / (NOLOOK_CATCH - NOLOOK_FLICK), 0, 1);
                    cx = lerp(NOLOOK_FLICK_X, slotX, EASING.smooth(u));
                    cy = lerp(LINE_Y, slotY, u) - 4 * 9.3 * u * (1 - u);
                    angle = lerp(-12, -180, EASING.out(u)) * (1 - clamp((u - 0.68) / 0.32, 0, 1));
                    opacity = clamp((1 - u) / 0.14, 0, 1);
                    behind = u > 0.56;
                }
                if (opacity > 0.01) {
                    const markup = rig.xdsIcon(iconName, {
                        cx, cy, size: 5.9, angle,
                        color: colors.accent, opacity, halo: colors.bg, haloWidth: 1.35,
                        backingColor: iconName === 'photo' ? colors.bg : null,
                    });
                    if (behind) behindItems += markup;
                    else frontItems += markup;
                }
            }

            // --- Calm re-entry item (meets exact SEAM_X = 29.90 at LOOP_END = 2460ms) ---
            if (elapsed > LOOP_END - 500 && elapsed < REENTRY_CATCH) {
                const rawX = FLICK_X + V0 * (REENTRY_FLICK - elapsed);
                let cx, cy, angle, opacity = 1, behind = false;
                if (elapsed < REENTRY_FLICK) {
                    if (rawX > 36.2) opacity = 0;
                    else {
                        cx = rawX;
                        cy = LINE_Y;
                        angle = -5;
                    }
                } else {
                    const u = clamp((elapsed - REENTRY_FLICK) / (REENTRY_CATCH - REENTRY_FLICK), 0, 1);
                    cx = lerp(FLICK_X, slotX, EASING.smooth(u));
                    cy = lerp(LINE_Y, slotY, u) - 4 * 8.2 * u * (1 - u);
                    angle = lerp(-12, -165, EASING.out(u)) * (1 - clamp((u - 0.68) / 0.32, 0, 1));
                    opacity = clamp((1 - u) / 0.14, 0, 1);
                    behind = u > 0.56;
                }
                if (opacity > 0.01) {
                    const markup = rig.xdsIcon(iconName, {
                        cx, cy, size: 5.9, angle,
                        color: colors.accent, opacity, halo: colors.bg, haloWidth: 1.35,
                        backingColor: iconName === 'photo' ? colors.bg : null,
                    });
                    if (behind) behindItems += markup;
                    else frontItems += markup;
                }
            }

            let underlay = '';
            if (behindItems) {
                underlay = behindItems + rig.pocketMaskMarkup(body, face, colors);
            }

            let overlay = frontItems;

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
                clipId,
                pose: { body, face, eye },
                underlay,
                overlay,
                shadow: null,
            });
        },
    };
});
