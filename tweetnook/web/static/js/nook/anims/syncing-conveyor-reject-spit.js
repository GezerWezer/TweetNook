'use strict';
(function (root, factory) {
    const anim = factory();
    if (typeof module !== 'undefined' && module.exports) module.exports = anim;
    if (root) (root.NOOK_ANIMS = root.NOOK_ANIMS || {})[anim.id] = anim;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
    // Reject Variant B — Spit Out (unhurried single-item arc: loop [460, 2760]):
    // Shares the exact relaxed conveyor seam with 2A/2B/2C/Swat/Struggle
    // (V0 = 0.014 px/ms, BASE pose & SEAM_X = 29.90 at 460ms & 2760ms).
    // Atomic 1-item rejection paced with real comedic timing:
    //   1. Calm normal catch (460..1050ms): looks 100% like a normal 2A toss & swallow!
    //   2. Realization beat (1050..1260ms): happy blink pauses -> eyes pop wide ("wait... yuck!").
    //   3. Sour disgust scrunch & shudder (1260..1780ms): full 520ms tight squash + rhythmic shudders!
    //   4. PTOOOEY launch (1780..2160ms): springs upright with open-sky puff rays, spitting icon cleanly up-left!
    //   5. "Bleh!" double head-shake & calm re-entry (1920..2760ms): shakes off the taste -> next icon meets seam!
    const LINE_Y = 16.5;
    const FLICK_X = 26.4;
    const V0 = 0.014;
    const LOOP_START = 460;
    const LOOP_END = 2760;        // 2300ms single-item comedic rejection
    const DURATION = LOOP_END + 1160; // 3920

    const BASE_BODY = [-0.14, -2.4, -0.015, 0.14, 0.5];
    const BASE_FACE = [0.75, 0.16, 0.35, 0.35, 4, 0];
    const BASE_EYE = [4.30, 1.25, 0.60, -0.08, 0.96];

    const FLICK_OFFSET = 250;
    const START_X0 = FLICK_X + V0 * (LOOP_START + FLICK_OFFSET); // 36.34 (SEAM_X=29.90 @ 460ms)

    // Item 0: normal 340ms toss (710..1050ms) -> 210ms realization -> 520ms scrunch -> PTOOOEY (1780..2160ms)!
    const SPIT_FLICK = LOOP_START + FLICK_OFFSET; // 710
    const SPIT_SWALLOW = 1050;
    const SPIT_LAUNCH = 1780;
    const SPIT_EXIT = 2160; // 380ms clearly visible tumbling launch across upper-left sky!

    // Calm re-entry item (enters x=36.2 @ 2310ms -> hits exact SEAM_X=29.90 @ LOOP_END=2760ms!)
    const REENTRY_FLICK = LOOP_END + FLICK_OFFSET; // 3010
    const REENTRY_CATCH = REENTRY_FLICK + 340;     // 3350

    // [tMs, easing, hop, shiftX, stretch, lean, tilt]
    const BODY_TRACK = [
        [0, null, 0, 0, 0, 0, 0],
        [280, 'out', ...BASE_BODY],
        [LOOP_START, 'linear', ...BASE_BODY],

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

        // Standalone outro (2760..3920)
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
        id: 'syncing-conveyor-reject-spit',
        family: 'Syncing',
        variant: 'Steady Line — Reject (Spit Out)',
        order: 61,
        description: 'Nook catches icon 1 like normal, pauses in sudden realization, scrunches into a sour shudder, spits it sailing across the upper-left sky, and shakes off the taste.',
        duration: DURATION,
        loop: [LOOP_START, LOOP_END],
        keyTimes: [0, 460, 1200, 1520, 1845, 1935, 2125, 2760, DURATION],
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
            const [mouthX, mouthY] = worldPoint(body, 18.8, 9 - face.brow);

            let behindItems = '';
            let frontItems = '';

            // --- Item 0: Swallowed like normal -> hidden during realization & scrunch -> PTOOOEY launched up-left! ---
            if (elapsed < SPIT_SWALLOW) {
                const rawX = START_X0 - V0 * elapsed;
                let cx, cy, angle, opacity = 1, behind = false;
                if (elapsed < SPIT_FLICK) {
                    if (rawX > 36.2) opacity = 0;
                    else {
                        cx = rawX;
                        cy = LINE_Y;
                        angle = -5;
                    }
                } else {
                    const u = clamp((elapsed - SPIT_FLICK) / (SPIT_SWALLOW - SPIT_FLICK), 0, 1);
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
            } else if (elapsed >= SPIT_LAUNCH && elapsed < SPIT_EXIT) {
                // Emerges full-size from behind pocketMaskMarkup & sails visibly across upper-left sky (380ms flight!)
                const u = clamp((elapsed - SPIT_LAUNCH) / (SPIT_EXIT - SPIT_LAUNCH), 0, 1);
                const cx = lerp(slotX, -5.2, 0.78 * u + 0.22 * EASING.out(u));
                const cy = lerp(slotY - 0.5, -2.5, u) - 4 * 4.5 * u * (1 - u);
                const angle = -460 * u;
                const popStretch = Math.max(0, 1 - u / 0.22);
                const sx = 1 - 0.14 * popStretch;
                const sy = 1 + 0.16 * popStretch;
                const behind = u < 0.17;
                const markup = rig.xdsIcon(iconName, {
                    cx, cy, size: 5.9, scaleX: sx, scaleY: sy, angle,
                    color: colors.accent, opacity: 1, halo: colors.bg, haloWidth: 1.35,
                    backingColor: iconName === 'photo' ? colors.bg : null,
                });
                if (behind) behindItems += markup;
                else frontItems += markup;
            }

            // --- Calm re-entry item (meets exact SEAM_X=29.90 @ LOOP_END=2760ms; caught in standalone outro) ---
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

            // Crisp PTOOOEY puff rays cleanly in open sky above Nook's brow
            const puffRays = rig.burstLines({ cx: mouthX + 0.8, cy: mouthY - 3.0, r0: 1.0, r1: 2.8, angles: [-122, -88, -54] });
            overlay += rig.actionLines({ lines: puffRays, elapsed, start: SPIT_LAUNCH + 10, end: SPIT_LAUNCH + 140, colors, opacity: 0.88, stagger: 8 });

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
