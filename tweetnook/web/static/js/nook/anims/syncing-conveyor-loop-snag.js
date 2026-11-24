'use strict';
(function (root, factory) {
    const anim = factory();
    if (typeof module !== 'undefined' && module.exports) module.exports = anim;
    if (root) (root.NOOK_ANIMS = root.NOOK_ANIMS || {})[anim.id] = anim;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
    // Storyboard 2B (Normal Variant — Snag & Shake, unhurried single-item arc: loop [460, 2660]):
    // Shares the exact relaxed conveyor seam with 2A, 2C, Rejects, and Struggle
    // (V0 = 0.014 px/ms, BASE pose & SEAM_X = 29.90 at 460ms and 2660ms).
    // Paced to let every comedic beat breathe:
    //   1. Calm toss (460..1010ms): icon arcs onto brow lip and wedges crookedly (+28 deg).
    //   2. "Huh, it's stuck?" hold (1010..1430ms): Nook crouches for bold sky headroom and looks straight up.
    //   3. Attempt #1 fails (1430..1690ms): small test-wiggle rocks it (-16 deg) but it stays wedged -> determined coil.
    //   4. Big shimmy-hop pop (1690..2090ms): snappy hop-shake pops it full-size behind pocketMask -> relieved gulp!
    //   5. Proud aftermath & calm re-entry (2090..2660ms): warm grin as next icon glides smoothly to SEAM_X @ 2660ms.
    const LINE_Y = 16.5;
    const FLICK_X = 26.4;
    const V0 = 0.014;
    const LOOP_START = 460;
    const LOOP_END = 2660;        // 2200ms single-item comedic arc
    const DURATION = LOOP_END + 1160; // 3820

    const BASE_BODY = [-0.14, -2.4, -0.015, 0.14, 0.5];
    const BASE_FACE = [0.75, 0.16, 0.35, 0.35, 4, 0];
    const BASE_EYE = [4.30, 1.25, 0.60, -0.08, 0.96];

    const FLICK_OFFSET = 250;
    const START_X0 = FLICK_X + V0 * (LOOP_START + FLICK_OFFSET); // 36.34 (SEAM_X=29.90 @ 460ms)

    // Item 0 (Snag & Shake)
    const SNAG_FLICK = LOOP_START + FLICK_OFFSET; // 710
    const SNAG_LAND = 1010;
    const SNAG_WIGGLE0 = 1430;
    const SNAG_WIGGLE1 = 1550;
    const SNAG_DROP0 = 1775;
    const SNAG_DROP1 = 1935;

    // Calm re-entry item (enters right edge x=36.2 @ 2210ms -> hits exact SEAM_X=29.90 @ LOOP_END=2660ms!)
    const REENTRY_FLICK = LOOP_END + FLICK_OFFSET; // 2910
    const REENTRY_CATCH = REENTRY_FLICK + 340;     // 3250

    // [tMs, easing, hop, shiftX, stretch, lean, tilt]
    const BODY_TRACK = [
        [0, null, 0, 0, 0, 0, 0],
        [280, 'out', ...BASE_BODY],
        [LOOP_START, 'linear', ...BASE_BODY],

        // 1. Calm toss onto brow lip
        [630, 'in', -0.48, -2.5, -0.08, -0.52, -2.1],
        [740, 'snap', 0.62, -1.9, 0.08, 1.40, 4.6],
        [890, 'smooth', 0.16, -2.4, 0.02, -0.10, -1.2],
        // 2. Wedged landing @ 1010ms -> crouches low for generous sky headroom & holds perplexed look (420ms!)
        [1030, 'snap', -1.55, -2.2, -0.120, 0.10, 1.6],
        [1140, 'out', -1.50, -2.2, -0.095, -0.22, -2.4],
        [1425, 'smooth', -1.54, -2.2, -0.100, -0.26, -2.6],
        // 3. Attempt #1: quick test wiggle left -> still stuck -> coils low with determination!
        [1515, 'snap', -0.78, -1.9, -0.025, -0.95, -5.2],
        [1595, 'out', -1.45, -2.2, -0.090, 0.15, 0.8],
        [1695, 'in', -1.78, -2.1, -0.135, -0.45, -2.2],
        // 4. Attempt #2: big snappy right shimmy-hop -> POP! Drops full-size behind pocketMask!
        [1815, 'snap', 0.34, -1.9, 0.055, 1.15, 5.8],
        [1955, 'snap', -0.88, -2.3, -0.155, -0.10, -0.8],
        // 5. Unhurried proud aftermath -> glides seamlessly onto exact BASE @ 2660ms
        [2140, 'backOut', 0.30, -2.4, 0.028, -0.08, -1.0],
        [2390, 'smooth', 0.12, -2.4, 0.012, 0.04, -0.2],
        [LOOP_END, 'smooth', ...BASE_BODY],

        // Standalone outro (2660..3820)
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

        // 1. Calm toss
        [635, 'in', 0.32, -0.18, 0.20, 0.30, 3, 0],
        [750, 'snap', 1.15, 0.35, 1.45, 0.85, 8, 0.65],
        [900, 'smooth', 1.10, 0.05, 1.65, 0.70, 7, 0],
        // 2. Wedged! Perplexed curious perk (420ms readable hold)
        [1040, 'snap', 0.72, -0.12, 0.28, 0.25, 2, 0],
        [1150, 'out', 1.02, -0.22, 0.32, 0.08, 0, 0],
        [1430, 'smooth', 0.98, -0.25, 0.28, 0.05, -1, 0],
        // 3. Test wiggle -> still stuck -> determined brow dip & coil
        [1522, 'snap', -0.50, -0.35, 0.55, 0.25, 2, 0.80],
        [1605, 'out', 0.40, -0.12, 0.30, 0.05, -1, 0],
        [1705, 'in', -0.65, -0.35, 0.18, 0.15, 0, 0],
        // 4. Big pop-hop! Brow opens wide -> happy relieved gulp!
        [1822, 'snap', 1.05, 0.35, 1.78, 0.82, 8, 1.15],
        [1965, 'snap', 0.80, -0.08, 1.25, 1.24, 12, 0],
        // 5. Proud aftermath -> exact BASE @ 2660ms
        [2150, 'backOut', 1.02, -0.04, 0.68, 1.08, 11, 0.22],
        [2400, 'smooth', 0.88, 0.06, 0.48, 0.68, 7, 0],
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

        // 1. Track arc
        [630, 'smooth', 4.30, 1.30, 0.65, -0.08, 0.96],
        [745, 'snap', 4.55, 0.55, 1.35, -0.15, 0.98],
        [895, 'smooth', 4.55, 0.15, 1.40, -0.10, 0.99],
        // 2. Stare straight up perplexed at wedged icon (with a funny tiny blink beat)
        [1035, 'snap', 3.60, 0.20, 1.10, 0.04, 0.99],
        [1150, 'out', 4.50, 0.22, 1.25, -0.06, 0.98],
        [1425, 'smooth', 4.45, 0.20, 1.22, 0.04, 0.98],
        // 3. Test wiggle -> determined focus squint on coil
        [1520, 'snap', 2.65, 0.12, 1.05, 0.16, 0.98],
        [1605, 'out', 3.70, 0.18, 1.15, 0.08, 0.98],
        [1700, 'in', 2.25, 0.15, 0.95, 0.22, 0.97],
        // 4. Pop-hop -> happy relieved crescent gulp!
        [1818, 'snap', 3.85, 0.18, 1.38, -0.10, 0.98],
        [1960, 'snap', -0.55, 0.10, 2.38, -0.08, 0.95],
        // 5. Proud blink aftermath -> turns calmly back to belt @ 2660ms
        [2180, 'smooth', 1.60, 0.35, 1.45, -0.08, 0.96],
        [2400, 'smooth', 3.85, 0.95, 0.78, -0.08, 0.97],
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
        id: 'syncing-conveyor-loop-snag',
        family: 'Syncing',
        variant: 'Steady Line — Snag & Shake',
        order: 58,
        description: 'Icon 1 wedges crookedly in Nook’s brow slot; Nook pauses to look straight up, tries a small wiggle that fails, then coils into a snappy shimmy-hop to pop it cleanly inside.',
        duration: DURATION,
        loop: [LOOP_START, LOOP_END],
        keyTimes: [0, 460, 740, 1220, 1515, 1815, 1965, 2660, DURATION],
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
            const [lipX, lipY] = worldPoint(body, 19.6, 9 - face.brow - 3.35);
            const [midX, midY] = worldPoint(body, 19.3, 9 - face.brow - 2.35);

            let behindItems = '';
            let frontItems = '';

            // --- Item 0: Snag -> Perplexed Hold -> Test Wiggle (still stuck!) -> Big Shimmy Pop! ---
            if (elapsed < SNAG_DROP1) {
                const rawX = START_X0 - V0 * elapsed;
                let cx, cy, angle, opacity = 1, behind = false;
                if (elapsed < SNAG_FLICK) {
                    if (rawX <= 36.2) {
                        cx = rawX;
                        cy = LINE_Y;
                        angle = -5;
                    } else {
                        opacity = 0;
                    }
                } else if (elapsed < SNAG_LAND) {
                    const u = clamp((elapsed - SNAG_FLICK) / (SNAG_LAND - SNAG_FLICK), 0, 1);
                    cx = lerp(FLICK_X, lipX, EASING.smooth(u));
                    cy = lerp(LINE_Y, lipY, u) - 4 * 5.8 * u * (1 - u);
                    angle = lerp(-12, 28, EASING.out(u));
                    behind = u > 0.65;
                } else if (elapsed < SNAG_WIGGLE0) {
                    // Perched boldly crooked on the brow during the full 420ms "huh, stuck!" beat
                    const u = clamp((elapsed - SNAG_LAND) / 110, 0, 1);
                    const settle = Math.sin(u * Math.PI) * 0.45 * (1 - u);
                    cx = lipX;
                    cy = lipY + settle;
                    angle = body.tilt + 28 - settle * 4;
                    behind = true;
                } else if (elapsed < SNAG_WIGGLE1) {
                    // Attempt #1 wiggle rocks it from +28 to -18 deg and slips slightly lower
                    const u = clamp((elapsed - SNAG_WIGGLE0) / (SNAG_WIGGLE1 - SNAG_WIGGLE0), 0, 1);
                    cx = lerp(lipX, midX, EASING.smooth(u));
                    cy = lerp(lipY, midY, EASING.smooth(u));
                    angle = body.tilt + lerp(28, -18, EASING.out(u));
                    behind = true;
                } else if (elapsed < SNAG_DROP0) {
                    // Still stuck at -18 deg while Nook coils down for Attempt #2!
                    const u = clamp((elapsed - SNAG_WIGGLE1) / 90, 0, 1);
                    const wobble = Math.sin(u * Math.PI) * 3.5 * (1 - u);
                    cx = midX;
                    cy = midY;
                    angle = body.tilt - 18 + wobble;
                    behind = true;
                } else {
                    // Attempt #2 pops it cleanly full-size behind pocketMaskMarkup!
                    const u = clamp((elapsed - SNAG_DROP0) / (SNAG_DROP1 - SNAG_DROP0), 0, 1);
                    cx = lerp(midX, slotX, EASING.in(u));
                    cy = lerp(midY, slotY + 0.6, EASING.in(u));
                    angle = body.tilt + lerp(-18, 0, EASING.out(u));
                    opacity = clamp((1 - u) / 0.16, 0, 1);
                    behind = true;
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

            // --- Calm re-entry item (meets exact SEAM_X = 29.90 at LOOP_END = 2660ms; caught in standalone outro) ---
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
