'use strict';
(function (root, factory) {
    const anim = factory();
    if (typeof module !== 'undefined' && module.exports) module.exports = anim;
    if (root) (root.NOOK_ANIMS = root.NOOK_ANIMS || {})[anim.id] = anim;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
    // [t, easing, hop, shiftX, stretch, lean, tilt]
    const BODY_TRACK = [
        [0, null, 0, 0, 0, 0, 0],
        [320, 'smooth', -0.46, -0.32, -0.095, 0.88, 2.5],
        [650, 'backOut', 0.56, 0.84, 0.148, -2.06, -3.9],
        [940, 'smooth', 0.44, 0.74, 0.128, -1.88, -3.4],
        [1240, 'smooth', 0.52, 0.80, 0.142, -2.02, -3.7],
        [1540, 'smooth', 0.46, 0.76, 0.132, -1.90, -3.5],
        [2020, 'smooth', -0.18, -0.10, -0.045, 0.36, 0.95],
        [2600, 'out', 0, 0, 0, 0, 0],
    ];

    // [t, easing, ear, earShift, brow, cheek, smile, footLift]
    const FACE_TRACK = [
        [0, null, 0, 0, 0, 0, 0, 0],
        [345, 'smooth', -0.58, -0.25, -0.45, -0.30, -5.0, 0],
        [490, 'in', 0.10, 0.15, 0.55, 1.15, 8.0, 0.45],
        [695, 'backOut', 0.22, 0.38, 1.12, 1.92, 16.0, 0.15],
        [980, 'smooth', 0.18, 0.34, 1.02, 1.80, 14.8, 0],
        [1260, 'smooth', 0.24, 0.36, 1.10, 1.90, 15.8, 0.10],
        [1560, 'smooth', 0.20, 0.32, 1.04, 1.82, 15.0, 0],
        [2050, 'smooth', -0.18, -0.06, -0.12, 0.24, 1.8, 0],
        [2600, 'out', 0, 0, 0, 0, 0, 0],
    ];

    // [t, easing, rise, gazeX, lift, slant, widthScale]
    const EYE_TRACK = [
        [0, null, 4, 0, 0, 0, 1],
        [240, 'in', 2.2, -0.14, -0.15, 0.08, 1.02],
        [410, 'out', -1.1, 0.20, 1.35, -0.16, 1.02],
        [640, 'backOut', -1.85, 0.55, 3.10, -0.38, 0.97],
        [960, 'smooth', -1.75, 0.52, 3.00, -0.34, 0.97],
        [1260, 'smooth', -1.92, 0.58, 3.16, -0.40, 0.98],
        [1540, 'smooth', -1.80, 0.52, 3.04, -0.35, 0.97],
        [1790, 'in', 0.20, 0.22, 1.15, -0.12, 1.03],
        [2060, 'out', 4.18, 0.06, 0.15, -0.03, 1.0],
        [2600, 'smooth', 4, 0, 0, 0, 1],
    ];

    // [t, easing, size, angle, opacity, cx, cy]
    const SPARKLE_TRACK = [
        [0, null, 0, -22, 0, 25.9, 6.4],
        [580, null, 0, -22, 0, 25.9, 6.4],
        [735, 'backOut', 6.8, 10, 1, 26.2, 6.0],
        [980, 'out', 5.8, 28, 0.95, 26.3, 5.9],
        [1240, 'smooth', 6.6, 46, 1, 26.3, 5.8],
        [1480, 'in', 4.2, 60, 0.72, 26.4, 5.7],
        [1650, 'out', 0, 72, 0, 26.4, 5.7],
        [2600, null, 0, 72, 0, 26.4, 5.7],
    ];

    return {
        id: 'celebrating-proud',
        family: 'Celebrating',
        variant: 'Proud Chest-Puff & Gleam',
        order: 63,
        description: 'Takes a deep breath and draws up tall into a noble chest-out pose with a beaming proud grin and content arch eye while a bold sparkle gleams off its upper-right corner before exhaling to rest.',
        duration: 2600,
        keyTimes: [0, 320, 650, 860, 1180, 1500, 1790, 2060, 2600],
        render(elapsed, colors, rig) {
            if (elapsed <= 0 || elapsed >= this.duration) {
                return rig.composeSvg({ colors, clipId: 'c-' + this.id });
            }

            const [hop, shiftX, stretch, lean, tilt] = rig.trackAt(BODY_TRACK, elapsed);
            const [ear, earShift, brow, cheek, smile, footLift] = rig.trackAt(FACE_TRACK, elapsed);
            const eye = rig.trackAt(EYE_TRACK, elapsed);
            const [spSize, spAngle, spOp, spX, spY] = rig.trackAt(SPARKLE_TRACK, elapsed);

            const holdEnv = elapsed > 640 && elapsed < 1560
                ? Math.sin(((elapsed - 640) / 920) * Math.PI)
                : 0;
            const microEar = holdEnv * 0.06 * Math.sin((elapsed - 640) * 0.010);

            const overlay = spOp > 0.01 && spSize > 0.05
                ? rig.xdsIcon('sparkle', {
                    cx: spX,
                    cy: spY,
                    size: spSize,
                    angle: spAngle,
                    color: colors.accent,
                    opacity: spOp,
                    halo: colors.bg,
                })
                : '';

            return rig.composeSvg({
                colors,
                clipId: 'c-' + this.id,
                pose: {
                    body: { hop, shiftX, stretch, lean, tilt },
                    face: { ear: ear + microEar, earShift, brow, cheek, smile, footLift },
                    eye,
                },
                overlay,
            });
        },
    };
});
