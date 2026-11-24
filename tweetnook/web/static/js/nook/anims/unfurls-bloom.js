'use strict';
(function (root, factory) {
    const anim = factory();
    if (typeof module !== 'undefined' && module.exports) module.exports = anim;
    if (root) (root.NOOK_ANIMS = root.NOOK_ANIMS || {})[anim.id] = anim;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
    // Unfurls 1 — Link to Card Unfurl (Core Loop):
    // Deep crouch opens ~11px of clean sky above Nook's brow (browTop >= 9.5 throughout sky beats).
    // A bare XDS chain link glides cleanly in, Nook coils and snaps it open so it unfurls
    // vertically into a rich XDS preview card (cardsFill), admires it, and tucks it full-size
    // behind pocketMaskMarkup (single underlay layer = zero z-pop or brow halo overlap).
    // Exact shared seam across all 5 Unfurls variants at LOOP_START = 540ms (zero props).
    const LOOP_START = 540;
    const PERIOD = 3400;
    const LOOP_END = LOOP_START + PERIOD; // 3940
    const DURATION = LOOP_END + 900;      // 4840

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

    // Local loop clock p in [0..3400ms]:
    //   0..660:    bare chain link glides cleanly in from right
    //   660..1360: Nook coils low & snaps upward -> link stretches & unfurls into rich preview card
    //   1360..2360: Nook admires the unfurled card with a proud nod
    //   2360..3400: full-size card drops cleanly behind pocketMask -> gulp-squash -> BASE
    const CYCLE_BODY = [
        [0, null, ...BASE_BODY],
        [340, 'out', -1.88, -0.08, -0.098, 0.36, 1.8],
        [670, 'smooth', -2.04, -0.42, -0.114, -0.08, -0.4],
        [870, 'in', -2.48, -0.50, -0.162, -0.42, -2.4],
        [1020, 'snap', -1.50, -0.32, -0.066, 0.64, 3.4],
        [1360, 'backOut', -1.96, -0.46, -0.106, -0.18, -1.0],
        [1820, 'smooth', -1.86, -0.54, -0.096, -0.36, -2.0],
        [2200, 'smooth', -1.98, -0.38, -0.108, 0.18, 0.9],
        [2450, 'snap', -1.84, -0.42, -0.092, 0.06, 0.3],
        [2780, 'heavyIn', -2.54, -0.45, -0.168, -0.08, -0.4],
        [3050, 'backOut', -1.76, -0.44, -0.084, -0.14, -0.8],
        [PERIOD, 'smooth', ...BASE_BODY],
    ];
    const CYCLE_FACE = [
        [0, null, ...BASE_FACE],
        [355, 'out', 0.88, 0.28, 0.28, 0.40, 4, 0, 0],
        [685, 'smooth', 0.76, 0.14, 0.22, 0.42, 5, 0, 0],
        [880, 'in', 0.18, -0.20, -0.22, 0.30, 3, 0, 0],
        [1035, 'snap', 1.26, 0.26, 0.64, 0.84, 9, 0.54, 0],
        [1380, 'backOut', 0.98, 0.12, 0.38, 0.98, 11, 0, 0],
        [1835, 'smooth', 0.88, -0.06, 0.28, 0.94, 10, 0, 0],
        [2215, 'smooth', 0.86, 0.14, 0.32, 1.00, 11, 0, 0],
        [2470, 'snap', 0.98, 0.08, 0.84, 0.86, 9, 0.22, 0],
        [2800, 'heavyIn', 0.34, -0.08, -0.24, 1.32, 14, 0, 0],
        [3070, 'backOut', 0.86, 0.08, 0.34, 0.98, 10, 0, 0],
        [PERIOD, 'smooth', ...BASE_FACE],
    ];
    const CYCLE_EYE = [
        [0, null, ...BASE_EYE],
        [345, 'out', 4.38, 1.45, 0.96, -0.10, 0.96],
        [670, 'smooth', 4.34, 0.44, 1.10, -0.04, 0.97],
        [870, 'in', 2.36, 0.28, 0.74, 0, 1.02],
        [1025, 'snap', 4.60, 0.24, 1.26, -0.08, 0.94],
        [1365, 'backOut', 4.40, -0.35, 1.16, -0.06, 0.96],
        [1825, 'smooth', 4.22, -0.62, 1.14, -0.08, 0.97],
        [2205, 'smooth', 4.24, 0.70, 1.16, 0.08, 0.97],
        [2455, 'snap', 4.44, 0.30, 1.26, -0.04, 0.96],
        [2790, 'in', -0.88, 0.16, 2.18, -0.06, 0.96],
        [3055, 'backOut', 3.64, 0.60, 0.98, -0.05, 0.97],
        [PERIOD, 'smooth', ...BASE_EYE],
    ];

    const OUTRO_BODY = [
        [LOOP_END, null, ...BASE_BODY],
        [LOOP_END + 320, 'backOut', 0.32, 0, 0.042, -0.12, -0.7],
        [LOOP_END + 600, 'smooth', 0.14, 0, 0.016, -0.05, -0.3],
        [DURATION, 'smooth', 0, 0, 0, 0, 0],
    ];
    const OUTRO_FACE = [
        [LOOP_END, null, ...BASE_FACE],
        [LOOP_END + 340, 'backOut', 0.96, 0.06, 0.32, 1.40, 15, 0.20, 0],
        [LOOP_END + 610, 'smooth', 0.58, 0.03, 0.16, 1.02, 11, 0, 0],
        [DURATION, 'smooth', 0, 0, 0, 0, 0, 0, 0],
    ];
    const OUTRO_EYE = [
        [LOOP_END, null, ...BASE_EYE],
        [LOOP_END + 330, 'backOut', -1.30, 0.05, 2.46, -0.05, 0.95],
        [LOOP_END + 610, 'smooth', -1.10, 0.02, 2.20, -0.03, 0.96],
        [DURATION, 'smooth', 4.0, 0, 0, 0, 1.0],
    ];

    function phased(intro, cycle, outro, t, rig) {
        if (t < LOOP_START) return rig.trackAt(intro, t);
        if (t < LOOP_END) return rig.trackAt(cycle, (t - LOOP_START) % PERIOD);
        return rig.trackAt(outro, t) || outro[outro.length - 1].slice(2);
    }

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
        id: 'unfurls-bloom',
        family: 'Unfurls',
        variant: 'Link → Card Unfurl',
        order: 250,
        description: 'A bare XDS chain link glides cleanly above Nook, snaps open on an energetic flick, unfurls vertically into a rich link preview card, and tucks full-size behind Nook’s brow.',
        duration: DURATION,
        loop: [LOOP_START, LOOP_END],
        keyTimes: [0, 540, 1140, 2000, 2600, 3140, 3540, 3940, DURATION],
        render(elapsed, colors, rig) {
            const clipId = 'c-' + this.id;
            if (elapsed <= 0 || elapsed >= this.duration) {
                return rig.composeSvg({ colors, clipId });
            }

            const { clamp, lerp, EASING } = rig;
            const [bHop, bShiftX, bStretch, bLean, bTilt] = phased(INTRO_BODY, CYCLE_BODY, OUTRO_BODY, elapsed, rig);
            const [fEar, fEarShift, fBrow, fCheek, fSmile, fFoot, fFrown] = phased(INTRO_FACE, CYCLE_FACE, OUTRO_FACE, elapsed, rig);
            const eye = phased(INTRO_EYE, CYCLE_EYE, OUTRO_EYE, elapsed, rig);
            const body = { hop: bHop, shiftX: bShiftX, stretch: bStretch, lean: bLean, tilt: bTilt };
            const face = { ear: fEar, earShift: fEarShift, brow: fBrow, cheek: fCheek, smile: fSmile, footLift: fFoot, frown: fFrown };

            let behindItems = '';
            let overlay = '';

            if (elapsed > LOOP_START && elapsed < LOOP_END) {
                const p = (elapsed - LOOP_START) % PERIOD;
                const [slotX, slotY] = worldPoint(body, 19.2, 9 - face.brow + 6.4);

                // Phase A: Bare XDS chain link glides in high & clear of Nook's brow (60..1050ms)
                if (p > 60 && p < 1050) {
                    let cx = 19.2, cy = 4.75, angle = 0, sx = 1, sy = 1, op = 1;
                    if (p < 650) {
                        const u = (p - 60) / 590;
                        cx = lerp(34.6, 19.2, EASING.out(u));
                        cy = 4.75 - 0.80 * Math.sin(Math.PI * u);
                        angle = lerp(-12, 0, EASING.out(u));
                        op = clamp((p - 60) / 95, 0, 1);
                    } else if (p < 890) {
                        const u = (p - 650) / 240;
                        cy = lerp(4.75, 5.45, EASING.in(u));
                        sx = lerp(1.0, 0.90, u);
                        sy = lerp(1.0, 1.08, u);
                    } else {
                        const u = (p - 890) / 160;
                        cy = lerp(5.45, 4.65, EASING.out(u));
                        sx = lerp(0.90, 1.36, EASING.out(u));
                        sy = lerp(1.08, 0.24, EASING.in(u));
                        op = 1 - EASING.in(u);
                    }
                    behindItems += rig.xdsIcon('link', {
                        cx, cy, size: 8.2, scaleX: sx, scaleY: sy, angle,
                        color: colors.text, thicken: 0.34, halo: colors.bg, haloWidth: 1.15, opacity: op,
                    });
                }

                // Clean open-sky pop rays on the unfurl snap (950..1210ms) — outside card silhouette
                if (p > 950 && p < 1220) {
                    const rays = rig.burstLines({
                        cx: 19.2, cy: 4.85, r0: 5.4, r1: 7.5,
                        angles: [-66, -38, 38, 66],
                    });
                    overlay += rig.actionLines({
                        lines: rays, elapsed: p, start: 950, end: 1210, colors, opacity: 0.9, stagger: 16,
                    });
                }

                // Phase B: Rich XDS preview card (cardsFill) unfurls in underlay + pocketMaskMarkup (zero z-pop)
                if (p > 970 && p < 2860) {
                    let cx = 19.2, cy = 4.85, angle = 0, sx = 1, sy = 1;
                    if (p < 1330) {
                        const u = (p - 970) / 360;
                        const e = EASING.backOut(u);
                        cy = lerp(5.35, 4.85, e);
                        sx = lerp(1.14, 1.0, EASING.out(u));
                        sy = lerp(0.16, 1.0, e);
                        angle = lerp(-6, -2, EASING.out(u));
                    } else if (p < 2360) {
                        const u = (p - 1330) / 1030;
                        cx = 19.2 + 0.30 * Math.sin(u * Math.PI * 2);
                        cy = 4.85 - 0.28 * Math.sin(u * Math.PI);
                        angle = lerp(-2, 2.5, EASING.smooth(u));
                    } else if (p < 2520) {
                        const u = (p - 2360) / 160;
                        cx = lerp(19.2, slotX, EASING.smooth(u) * 0.45);
                        cy = lerp(4.85, 3.95, EASING.out(u));
                        angle = lerp(2.5, 0, u);
                    } else {
                        const u = (p - 2520) / 340;
                        cx = lerp(19.2 + (slotX - 19.2) * 0.45, slotX, EASING.smooth(u));
                        cy = lerp(3.95, slotY, EASING.heavyIn(u));
                        angle = lerp(0, -5, u);
                    }
                    behindItems += rig.xdsIcon('cardsFill', {
                        cx, cy, size: 8.6, scaleX: sx, scaleY: sy, angle,
                        color: colors.accent, halo: colors.bg, haloWidth: 1.15,
                    });
                }
            }

            const underlay = behindItems ? behindItems + rig.pocketMaskMarkup(body, face, colors) : '';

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
