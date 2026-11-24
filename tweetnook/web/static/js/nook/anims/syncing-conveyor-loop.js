'use strict';
(function (root, factory) {
    const anim = factory();
    if (typeof module !== 'undefined' && module.exports) module.exports = anim;
    if (root) (root.NOOK_ANIMS = root.NOOK_ANIMS || {})[anim.id] = anim;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
    // Storyboard 2A (Relaxed Base Loop — Steady Toss):
    // Calm eye-height belt at V0 = 0.014 px/ms (1 icon every 900ms, spacing 12.60px).
    // Exact zero-seam loop over [LOOP_START, LOOP_END] = [460, 2260] (2 beats = 1800ms).
    // At both LOOP_START and LOOP_END:
    //   - Nook sits on BASE pose with zero velocity (C1 smooth join)
    //   - The incoming icon is at SEAM_X (29.04), y = 16.5, angle = -5 deg (cleanly clear of Nook's wall)
    //   - Zero icons mid-flight, so wrapping or switching to 2B / 2C / Struggle(460ms) is bit-identical.
    const LINE_Y = 16.5;
    const FLICK_X = 26.4;
    const V0 = 0.014;
    const PERIOD = 900;
    const SPACING = V0 * PERIOD; // 12.60 px
    const LOOP_START = 460;
    const BEATS = 2;
    const LOOP_END = LOOP_START + BEATS * PERIOD; // 2260
    const DURATION = 3420;

    // Shared loop-seam base pose (bit-identical to 2B, 2C, and Struggle @ 460ms & 9100ms)
    const BASE_BODY = [-0.14, -2.4, -0.015, 0.14, 0.5];
    const BASE_FACE = [0.75, 0.16, 0.35, 0.35, 4, 0];
    const BASE_EYE = [4.30, 1.25, 0.60, -0.08, 0.96];

    const FLICK_OFFSET = 250;
    const START_X0 = FLICK_X + V0 * (LOOP_START + FLICK_OFFSET); // 36.34

    // 2 loop icons (k=0, 1) + 1 standalone outro icon (k=2, sitting at SEAM_X at LOOP_END)
    const ITEMS = [0, 1, 2].map(k => {
        const tFlick = LOOP_START + k * PERIOD + FLICK_OFFSET;
        const flightDur = 340;
        return {
            k,
            x0: START_X0 + k * SPACING,
            tFlick,
            tCatch: tFlick + flightDur,
            arcHeight: 8.2,
            spinEnd: -165,
        };
    });

    function steadyBeat(t0, warmBlink) {
        return {
            body: [
                [t0 + 170, 'in', -0.48, -2.5, -0.08, -0.52, -2.1],
                [t0 + 278, 'snap', 0.62, -1.9, 0.08, 1.40, 4.6],
                [t0 + 445, 'smooth', 0.24, -2.4, 0.03, -0.12, -1.5],
                [t0 + 590, 'snap', -0.76, -2.4, -0.145, -0.10, -0.6],
                [t0 + 750, 'backOut', 0.16, -2.4, 0.018, 0.05, 0.2],
                [t0 + PERIOD, 'smooth', ...BASE_BODY],
            ],
            face: [
                [t0 + 175, 'in', 0.32, -0.18, 0.20, 0.30, 3, 0],
                [t0 + 288, 'snap', 1.15, 0.35, 1.45, 0.85, 8, 0.65],
                [t0 + 455, 'smooth', 1.10, 0.05, 1.85, 0.80, 8, 0],
                [t0 + 600, 'snap', 0.72, -0.10, 1.35, warmBlink ? 1.18 : 1.02, warmBlink ? 12 : 10, 0],
                [t0 + 760, 'backOut', 0.88, 0.04, 0.65, warmBlink ? 0.88 : 0.68, warmBlink ? 9 : 7, 0],
                [t0 + PERIOD, 'smooth', ...BASE_FACE],
            ],
            eye: [
                [t0 + 170, 'smooth', 4.30, 1.30, 0.65, -0.08, 0.96],
                [t0 + 282, 'snap', 4.55, 0.55, 1.40, -0.15, 0.98],
                [t0 + 450, 'smooth', 4.60, 0.12, 1.50, -0.12, 0.99],
                [t0 + 590, 'snap', warmBlink ? -0.55 : 2.00, 0.06, warmBlink ? 2.40 : 1.30, -0.08, 0.96],
                [t0 + 755, 'smooth', 3.45, 0.75, 0.90, -0.08, 0.97],
                [t0 + PERIOD, 'smooth', ...BASE_EYE],
            ],
        };
    }

    const BODY_TRACK = [
        [0, null, 0, 0, 0, 0, 0],
        [280, 'out', ...BASE_BODY],
        [LOOP_START, 'linear', ...BASE_BODY],
    ];
    const FACE_TRACK = [
        [0, null, 0, 0, 0, 0, 0, 0],
        [280, 'out', ...BASE_FACE],
        [LOOP_START, 'linear', ...BASE_FACE],
    ];
    const EYE_TRACK = [
        [0, null, 4.0, 0, 0, 0, 1.0],
        [280, 'out', ...BASE_EYE],
        [LOOP_START, 'linear', ...BASE_EYE],
    ];

    for (let k = 0; k < BEATS; k++) {
        const b = steadyBeat(LOOP_START + k * PERIOD, k === 1);
        BODY_TRACK.push(...b.body);
        FACE_TRACK.push(...b.face);
        EYE_TRACK.push(...b.eye);
    }

    // Standalone outro: calmly catches k=2, beams warmly, settles cleanly to neutral
    const tOut = LOOP_END;
    BODY_TRACK.push(
        [tOut + 170, 'in', -0.48, -2.5, -0.08, -0.52, -2.1],
        [tOut + 278, 'snap', 0.62, -1.9, 0.08, 1.40, 4.6],
        [tOut + 445, 'smooth', 0.24, -2.4, 0.03, -0.12, -1.5],
        [tOut + 590, 'snap', -0.76, -2.2, -0.145, -0.10, -0.6],
        [tOut + 800, 'backOut', 0.42, -0.6, 0.038, -0.12, -1.4],
        [tOut + 980, 'smooth', 0.18, -0.12, 0.015, -0.04, -0.4],
        [DURATION, 'smooth', 0, 0, 0, 0, 0],
    );
    FACE_TRACK.push(
        [tOut + 180, 'in', 0.32, -0.18, 0.20, 0.30, 3, 0],
        [tOut + 298, 'snap', 1.15, 0.35, 1.45, 0.85, 8, 0.65],
        [tOut + 460, 'smooth', 1.10, 0.05, 1.85, 0.80, 8, 0],
        [tOut + 610, 'snap', 0.72, -0.08, 1.25, 1.15, 11, 0],
        [tOut + 810, 'backOut', 0.92, -0.04, 0.65, 1.32, 13, 0.25],
        [tOut + 990, 'smooth', 0.36, 0.0, 0.22, 0.50, 5, 0],
        [DURATION, 'smooth', 0, 0, 0, 0, 0, 0],
    );
    EYE_TRACK.push(
        [tOut + 175, 'smooth', 4.35, 1.30, 0.70, -0.08, 0.96],
        [tOut + 292, 'snap', 4.55, 0.55, 1.45, -0.15, 0.98],
        [tOut + 455, 'smooth', 4.60, 0.12, 1.55, -0.12, 0.99],
        [tOut + 600, 'snap', 2.00, 0.05, 1.35, -0.08, 0.98],
        [tOut + 805, 'backOut', -1.25, 0.04, 2.85, -0.10, 0.94],
        [tOut + 995, 'smooth', 2.80, 0.0, 0.65, -0.02, 0.99],
        [DURATION, 'smooth', 4.0, 0, 0, 0, 1.0],
    );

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
        id: 'syncing-conveyor-loop',
        family: 'Syncing',
        variant: 'Steady Line — Relaxed Toss',
        order: 57,
        description: 'Unhurried, rhythmic base loop: Nook tracks each incoming eye-height icon, dips and flicks it gracefully up and full-size into his pocket with a warm catch-squash.',
        duration: DURATION,
        loop: [LOOP_START, LOOP_END],
        keyTimes: [0, 460, 748, 910, 1060, 1648, 1960, 2260, DURATION],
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
            for (const item of ITEMS) {
                if (elapsed >= item.tCatch) continue;
                const rawX = item.x0 - V0 * elapsed;
                let cx, cy, angle, opacity = 1, behind = false;
                if (elapsed < item.tFlick) {
                    if (rawX > 36.2) continue;
                    cx = rawX;
                    cy = LINE_Y;
                    angle = -5;
                } else {
                    const u = clamp((elapsed - item.tFlick) / (item.tCatch - item.tFlick), 0, 1);
                    cx = lerp(FLICK_X, slotX, EASING.smooth(u));
                    cy = lerp(LINE_Y, slotY, u) - 4 * item.arcHeight * u * (1 - u);
                    angle = lerp(-12, item.spinEnd, EASING.out(u)) * (1 - clamp((u - 0.68) / 0.32, 0, 1));
                    opacity = clamp((1 - u) / 0.14, 0, 1);
                    behind = u > 0.56;
                }
                if (opacity <= 0.01) continue;
                const markup = rig.xdsIcon(iconName, {
                    cx, cy, size: 5.9, angle,
                    color: colors.accent, opacity, halo: colors.bg, haloWidth: 1.35,
                    backingColor: iconName === 'photo' ? colors.bg : null,
                });
                if (behind) behindItems += markup;
                else frontItems += markup;
            }

            let underlay = '';
            if (behindItems) {
                underlay = behindItems + rig.pocketMaskMarkup(body, face, colors);
            }

            let overlay = frontItems;

            // Gentle sparkle on standalone outro finish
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
