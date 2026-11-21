'use strict';
(function (root, factory) {
    const anim = factory();
    if (typeof module !== 'undefined' && module.exports) module.exports = anim;
    if (root) (root.NOOK_ANIMS = root.NOOK_ANIMS || {})[anim.id] = anim;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
    const DURATION = 3050;
    const POST_SIZE = 6.8;

    // [tMs, easing, hop, stretch, lean, tilt, shiftX]
    const BODY_TRACK = [
        [0, null, 0, 0, 0, 0, 0],
        [150, 'out', -0.35, -0.045, 0.18, 0.6, 0],
        [450, 'smooth', -0.15, -0.015, 0.08, 0.3, 0],
        [595, 'out', 1.72, 0.055, -0.25, -1.4, -0.10],
        [700, 'heavyIn', -0.52, -0.110, 0.25, 0.5, 0],
        [785, 'out', 0.16, 0.018, 0, 0, 0],
        [885, 'smooth', 0.08, 0.010, 0, 0, 0],
        [1000, 'out', 1.28, 0.045, -0.18, 0.8, 0.06],
        [1100, 'heavyIn', -0.46, -0.100, 0.18, -0.3, 0],
        [1220, 'backOut', 0.08, 0.015, 0, 0, 0],
        [1465, 'smooth', 1.05, 0.075, -0.95, -4.8, -0.35],
        [1625, 'heavyIn', -0.72, -0.155, 1.55, 6.8, 0.55],
        [1785, 'backOut', 0.45, 0.042, -0.48, -2.4, 0.15],
        [2525, 'smooth', 0.30, 0.028, -0.34, -1.7, 0.10],
        [2685, 'in', -0.16, -0.025, 0.15, 0.6, 0],
        [2835, 'out', 0.10, 0.015, -0.08, -0.4, 0],
        [DURATION, 'smooth', 0, 0, 0, 0, 0],
    ];

    // [tMs, easing, ear, cheek, smile, brow, earShift, footLift]
    const FACE_TRACK = [
        [0, null, 0, 0, 0, 0, 0, 0],
        [220, 'out', 0.72, 0.18, 2, 0.55, 0.25, 0],
        [450, 'smooth', 0.68, 0.18, 2, 0.58, 0.22, 0],
        [605, 'out', 0.28, 0.10, 1, 0.62, -0.10, 0.60],
        [715, 'snap', -0.75, -0.15, -2, 0.15, -0.22, 0],
        [885, 'out', 0.45, 0.18, 2, 0.48, 0.10, 0],
        [1010, 'out', 0.42, 0.15, 2, 0.52, 0.08, 0.40],
        [1115, 'snap', -0.58, -0.05, 0, 0.10, -0.15, 0],
        [1240, 'backOut', 0.60, 0.40, 5, 0.35, 0.12, 0],
        [1480, 'smooth', 1.15, 0.22, 2, 0.80, -0.30, 0.45],
        [1640, 'snap', -0.85, 0.25, 3, -0.65, 0.55, 0],
        [1805, 'backOut', 1.30, 0.85, 9, 0.55, 0.15, 0],
        [2525, 'smooth', 1.12, 0.78, 8, 0.46, 0.10, 0],
        [2700, 'in', 0.38, 0.45, 5, 0.10, -0.05, 0],
        [2850, 'out', 0.55, 0.50, 5, 0.20, 0, 0],
        [DURATION, 'smooth', 0, 0, 0, 0, 0, 0],
    ];

    // [tMs, easing, rise, gazeX, lift, slant, widthScale]
    const EYE_TRACK = [
        [0, null, 4.0, 0, 0, 0, 1.0],
        [220, 'out', 4.45, 0.55, 1.10, -0.15, 1.02],
        [450, 'smooth', 4.45, 0.55, 1.10, -0.15, 1.02],
        [600, 'out', 4.20, 0.45, 0.90, -0.10, 1.0],
        [700, 'snap', 2.80, 0.35, 0.30, 0.10, 1.06],
        [885, 'out', 4.20, 0.35, 0.85, -0.08, 1.01],
        [1000, 'out', 4.10, 0.30, 0.75, -0.08, 1.0],
        [1100, 'snap', 2.65, 0.22, 0.30, 0.08, 1.06],
        [1235, 'backOut', 4.40, 0.18, 0.65, -0.08, 1.02],
        [1465, 'smooth', 4.65, 0, 0.60, 0, 1.04],
        [1600, 'in', -2.15, 0.15, 0.35, 0.25, 0.76],
        [2645, 'linear', -1.85, 0.08, 0.30, 0.18, 0.78],
        [2815, 'backOut', 4.25, 0, 0.15, 0, 1.01],
        [DURATION, 'smooth', 4.0, 0, 0, 0, 1.0],
    ];

    // [tMs, easing, active, scale, angle]
    // Holds the checkmark from ~1765ms to 2535ms. Sized and placed to clear the
    // smile curl's tip and the top-right corner.
    const CHECK_TRACK = [
        [0, null, 0, 0.85, 7],
        [1639, 'linear', 0, 0.70, 7],
        [1640, 'linear', 1, 0.70, 7],
        [1705, 'snap', 1, 1.04, -2.0],
        [1785, 'out', 1, 0.95, 0],
        [2535, 'smooth', 1, 0.95, 0],
        [2645, 'in', 1, 0.80, 8],
        [2646, 'linear', 0, 0.80, 8],
        [DURATION, 'linear', 0, 0.80, 8],
    ];

    // [tMs, easing, topOffset, angle, scaleX, opacity]
    // Initial topOffset = -6.80 with botOffset = 0.00 gives offsetY = -3.40 and full scaleY = 1.0!
    const POST_TRACK = [
        [0, null, -1.25, 11.0, 0.84, 0],
        [55, 'linear', -1.25, 11.0, 0.84, 0],
        [240, 'backOut', -6.80, 10.5, 1.0, 1],
        [465, 'smooth', -6.75, 10.2, 1.0, 1],
        [600, 'out', -6.45, 9.8, 1.0, 1],
        [695, 'linear', -6.45, 9.5, 1.0, 1],
        [765, 'snap', -4.25, -2.8, 0.98, 1],
        [1095, 'smooth', -4.20, -2.4, 0.98, 1],
        [1175, 'snap', -1.95, 0, 0.90, 1],
        [1235, 'in', -1.25, 0, 0.82, 0],
        [DURATION, 'linear', -1.25, 0, 0.82, 0],
    ];

    function worldPoint(body, x, y) {
        const { hop = 0, shiftX = 0, stretch = 0, lean = 0, tilt = 0 } = body;
        const pivotX = 16, pivotY = 18, baseY = 25;
        const scaleY = Math.max(0.4, 1 + stretch);
        const scaleX = 1 / Math.sqrt(scaleY);
        const shear = -lean / 19;
        const rad = (tilt * Math.PI) / 180;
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
        id: 'syncing-stamped',
        family: 'Syncing',
        variant: 'Filed & Checkmark Sealed',
        order: 53,
        description: 'Presents a fresh crooked post high in its top slot, knocks it dead-level inside with two crisp desk taps, then stamps an authoritative nod into a proud checkmark seal.',
        duration: DURATION,
        keyTimes: [0, 340, 595, 810, 1110, 1465, 1625, 2120, DURATION],
        render(elapsed, colors, rig) {
            const clipId = 'c-' + this.id;
            if (elapsed <= 0 || elapsed >= this.duration) {
                return rig.composeSvg({ colors, clipId });
            }

            const [hop, stretch, lean, tilt, shiftX] = rig.trackAt(BODY_TRACK, elapsed);
            const [ear, cheek, smile, brow, earShift, footLift] = rig.trackAt(FACE_TRACK, elapsed);
            const eye = rig.trackAt(EYE_TRACK, elapsed);
            const [checkActive, checkScale, checkAngle] = rig.trackAt(CHECK_TRACK, elapsed);
            const [topOffset, pAngle, pScaleX, pOpacity] = rig.trackAt(POST_TRACK, elapsed);

            const body = { hop, shiftX, stretch, lean, tilt };
            const face = { ear, earShift, brow, cheek, smile, footLift };

            let underlay = '';
            if (pOpacity > 0.01) {
                const [slotX, slotY] = worldPoint(body, 19.1, 9 - brow);
                const bodyScaleY = Math.max(0.4, 1 + stretch);
                const maxBotOffset = 1.20 * bodyScaleY;
                const botOffset = Math.min(topOffset + POST_SIZE, maxBotOffset);
                const cy = slotY + 0.5 * (topOffset + botOffset);
                const scaleY = rig.clamp((botOffset - topOffset) / POST_SIZE, 0.34, 1.02);
                underlay = rig.xdsIcon('post', {
                    cx: slotX,
                    cy,
                    size: POST_SIZE,
                    scaleX: pScaleX,
                    scaleY,
                    angle: body.tilt + pAngle,
                    color: colors.accent,
                    halo: colors.bg,
                    haloWidth: 1.35,
                    opacity: pOpacity,
                });
            }

            const eyeCustom = checkActive >= 0.5
                ? rig.eyeCheckMarkup({
                    cx: 16.9,
                    cy: 15.2,
                    scale: checkScale,
                    angle: checkAngle,
                    strokeWidth: 3.5,
                    color: colors.accent,
                })
                : null;

            return rig.composeSvg({
                colors,
                clipId,
                pose: { body, face, eye },
                eyeCustom,
                underlay,
                shadow: null,
            });
        },
    };
});
