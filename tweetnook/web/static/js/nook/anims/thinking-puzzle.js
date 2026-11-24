'use strict';
(function (root, factory) {
    const anim = factory();
    if (typeof module !== 'undefined' && module.exports) module.exports = anim;
    if (root) (root.NOOK_ANIMS = root.NOOK_ANIMS || {})[anim.id] = anim;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
    const DURATION = 3550;
    const S0 = 9.2;
    const S1 = 16.0;
    const S2 = 22.8;
    const ROW_Y = 4.75;
    const ICON_SIZE = 5.8;

    // [t, easing, hop, shiftX, stretch, lean, tilt] — deeper crouch for bold size=5.8 stage & ±6° tracking
    const BODY_TRACK = [
        [0, null, 0, 0, 0, 0, 0],
        [200, 'out', -0.85, -0.14, -0.065, -0.35, -1.6],
        [520, 'smooth', -1.68, -0.45, -0.130, -1.10, -5.2],
        [635, 'in', -1.75, -0.52, -0.138, -1.25, -5.8],
        [1245, 'smooth', -1.62, 0.50, -0.125, 1.32, 6.0],
        [1435, 'snap', -1.72, -0.38, -0.135, -1.05, -5.2],
        [1760, 'smooth', -1.76, -0.42, -0.138, -1.12, -5.4],
        [2045, 'out', -1.58, 0.08, -0.115, 0.22, 1.2],
        [2260, 'out', -1.42, -0.12, -0.055, -0.65, -5.4],
        // Decisive nod & ~750ms proud aligned-row hold (2280ms..3040ms)
        [2385, 'snap', -1.85, 0.24, -0.162, 1.38, 6.5],
        [2540, 'out', -1.48, 0.14, -0.082, 0.80, 3.4],
        [3040, 'smooth', -1.42, 0.08, -0.072, 0.55, 2.2],
        [3320, 'backOut', 0.22, -0.04, 0.038, -0.14, -0.8],
        [DURATION, 'smooth', 0, 0, 0, 0, 0],
    ];

    // [t, easing, ear, earShift, brow, cheek, smile, footLift]
    const FACE_TRACK = [
        [0, null, 0, 0, 0, 0, 0, 0],
        [220, 'out', 0.42, -0.10, 0.25, 0.08, 0, 0],
        [540, 'smooth', -0.65, -0.45, -1.10, -0.32, -5, 0],
        [1265, 'smooth', -0.35, 0.58, -1.10, -0.28, -5, 0],
        [1420, 'snap', 0.15, -0.15, -1.20, -0.24, -4, 0],
        [1540, 'out', -0.62, -0.42, -1.28, -0.32, -6, 0],
        [2055, 'smooth', -0.48, 0.06, -1.05, -0.12, -3, 0],
        [2270, 'out', -0.35, -0.22, 0.48, 0.95, 9, 0.24],
        [2405, 'snap', -0.25, 0.65, -0.12, 1.58, 16, 0],
        [2565, 'out', -0.10, 0.26, 0.32, 1.48, 15, 0],
        [3045, 'smooth', -0.08, 0.16, 0.28, 1.38, 14, 0],
        [3335, 'out', 0.24, -0.05, 0.10, 0.28, 3, 0],
        [DURATION, 'smooth', 0, 0, 0, 0, 0, 0],
    ];

    // [t, easing, rise, gazeX, lift, slant, widthScale]
    const EYE_TRACK = [
        [0, null, 4, 0, 0, 0, 1],
        [210, 'out', 3.45, -0.38, 0.75, 0.10, 0.98],
        [530, 'smooth', 1.62, -1.72, 1.25, 0.34, 0.94],
        [645, 'in', 1.52, -1.78, 1.30, 0.36, 0.93],
        [1255, 'smooth', 1.62, 1.86, 1.25, -0.36, 0.94],
        [1330, 'linear', 1.54, 1.80, 1.25, -0.34, 0.94],
        [1450, 'snap', 1.38, -1.52, 1.30, 0.30, 0.92],
        [1770, 'smooth', 1.48, -1.65, 1.34, 0.32, 0.93],
        [2045, 'out', 1.68, 0.15, 1.25, -0.04, 0.95],
        [2260, 'out', 4.58, 0.05, 0.85, -0.05, 1.04],
        [2375, 'snap', 2.15, 0.15, 0.88, -0.16, 1.02],
        [2545, 'backOut', 4.10, 0.08, 0.82, -0.06, 1.01],
        [3045, 'smooth', 4.05, 0.04, 0.78, -0.02, 1.01],
        [3340, 'smooth', 3.98, 0, 0.06, 0, 1],
        [DURATION, 'smooth', 4, 0, 0, 0, 1],
    ];

    // Individual archive-icon tracks: [t, easing, x, y, angle, scale, opacity]
    // Star starts at S0 (left), arcs OVER to S2 (right) in Swap 1, then clicks aligned at S2.
    const STAR_TRACK = [
        [0, null, S0, 5.25, -16, 0, 0],
        [140, null, S0, 5.25, -16, 0, 0],
        [250, 'out', S0, 4.95, -14, 0.88, 1],
        [365, 'backOut', S0, 4.85, -12, 1.00, 1],
        [585, 'smooth', S0, 4.85, -12, 1.00, 1],
        [635, 'in', 8.95, 5.00, -15, 0.96, 1],
        [1245, 'smooth', 23.00, 5.05, 9, 1.02, 1],
        [1335, 'out', S2, 5.00, 7, 1.00, 1],
        [2040, 'smooth', S2, 5.00, 6, 1.00, 1],
        [2275, 'out', 22.90, 4.80, 3, 0.96, 1],
        [2335, 'in', 22.85, 4.85, 2, 0.97, 1],
        [2425, 'backOut', S2, ROW_Y, 0, 1.15, 1],
        [2520, 'out', S2, ROW_Y, 0, 1.00, 1],
        [3040, 'linear', S2, ROW_Y, 0, 1.00, 1],
        [3290, 'in', S2, 3.95, 0, 0.72, 0],
        [DURATION, null, S2, 3.95, 0, 0.72, 0],
    ];

    // Bookmark starts at S1 (mid), ducks aside in Swap 1, arcs OVER to S0 (left) in Swap 2, clicks aligned at S0.
    const BOOKMARK_TRACK = [
        [0, null, S1, 5.55, 13, 0, 0],
        [220, null, S1, 5.55, 13, 0, 0],
        [330, 'out', S1, 5.28, 11, 0.88, 1],
        [445, 'backOut', S1, 5.18, 9, 1.00, 1],
        [635, 'smooth', S1, 5.18, 9, 1.00, 1],
        [940, 'smooth', 15.55, 4.92, 6, 0.97, 1],
        [1255, 'smooth', S1, 5.12, 8, 1.00, 1],
        [1415, 'smooth', S1, 5.08, 8, 1.00, 1],
        [1465, 'in', 16.22, 4.98, 10, 0.96, 1],
        [2035, 'smooth', 9.02, 4.95, -6, 1.02, 1],
        [2115, 'out', S0, 5.00, -5, 1.00, 1],
        [2275, 'out', 9.10, 4.80, -3, 0.96, 1],
        [2375, 'backOut', S0, ROW_Y, 0, 1.15, 1],
        [2470, 'out', S0, ROW_Y, 0, 1.00, 1],
        [3040, 'linear', S0, ROW_Y, 0, 1.00, 1],
        [3290, 'in', S0, 3.95, 0, 0.72, 0],
        [DURATION, null, S0, 3.95, 0, 0.72, 0],
    ];

    // Heart starts at S2 (right), swoops UNDER to S0 (left) in Swap 1, slides UNDER to S1 (mid) in Swap 2, clicks aligned at S1.
    const HEART_TRACK = [
        [0, null, S2, 5.30, 16, 0, 0],
        [300, null, S2, 5.30, 16, 0, 0],
        [410, 'out', S2, 5.00, 14, 0.88, 1],
        [525, 'backOut', S2, 4.90, 12, 1.00, 1],
        [585, 'smooth', S2, 4.90, 12, 1.00, 1],
        [635, 'in', 23.02, 4.82, 15, 0.96, 1],
        [1245, 'smooth', 9.02, 5.05, -10, 1.01, 1],
        [1335, 'out', S0, 5.00, -8, 1.00, 1],
        [1415, 'smooth', S0, 5.00, -8, 1.00, 1],
        [1465, 'in', 9.00, 5.12, -11, 0.96, 1],
        [2035, 'smooth', 16.18, 5.08, -6, 1.01, 1],
        [2115, 'out', S1, 5.02, -4, 1.00, 1],
        [2275, 'out', S1, 4.82, -2, 0.96, 1],
        [2305, 'in', S1, 4.86, -1, 0.97, 1],
        [2400, 'backOut', S1, ROW_Y, 0, 1.15, 1],
        [2495, 'out', S1, ROW_Y, 0, 1.00, 1],
        [3040, 'linear', S1, ROW_Y, 0, 1.00, 1],
        [3290, 'in', S1, 3.95, 0, 0.72, 0],
        [DURATION, null, S1, 3.95, 0, 0.72, 0],
    ];

    function arcProgress(elapsed, t0, t1, rig) {
        if (elapsed <= t0 || elapsed >= t1) return 0;
        return rig.clamp((elapsed - t0) / (t1 - t0), 0, 1);
    }

    return {
        id: 'thinking-puzzle',
        family: 'Thinking',
        variant: 'Sorting Archive Icons',
        order: 74,
        description: 'Three bold archive icons (bookmark, heart, star) hover over a crouched Nook and unhurriedly trade places twice as Nook\'s tilted gaze tracks them, then click into a proud aligned row.',
        duration: DURATION,
        keyTimes: [0, 540, 940, 1435, 1750, 2260, 2415, 2820, DURATION],
        render(elapsed, colors, rig) {
            if (elapsed <= 0 || elapsed >= this.duration) {
                return rig.composeSvg({ colors, clipId: 'c-' + this.id });
            }

            const [hop, shiftX, stretch, lean, tilt] = rig.trackAt(BODY_TRACK, elapsed) || [0, 0, 0, 0, 0];
            const [ear, earShift, brow, cheek, smile, footLift] = rig.trackAt(FACE_TRACK, elapsed) || [0, 0, 0, 0, 0, 0];
            const eye = rig.trackAt(EYE_TRACK, elapsed) || [4, 0, 0, 0, 1];

            // Gentle float wobble while unsorted; damps cleanly to 0 right before snap-lock
            const wobbleEnv = elapsed < 2200
                ? rig.clamp((elapsed - 180) / 240, 0, 1)
                : 1 - rig.clamp((elapsed - 2200) / 95, 0, 1);

            const sSwap1 = Math.sin(Math.PI * arcProgress(elapsed, 635, 1245, rig));
            const sSwap2 = Math.sin(Math.PI * arcProgress(elapsed, 1465, 2035, rig));

            const [starX, starY, starAng, starSc, starOp] = rig.trackAt(STAR_TRACK, elapsed) || [S2, 3.95, 0, 0, 0];
            const [bmkX, bmkY, bmkAng, bmkSc, bmkOp] = rig.trackAt(BOOKMARK_TRACK, elapsed) || [S0, 3.95, 0, 0, 0];
            const [hrtX, hrtY, hrtAng, hrtSc, hrtOp] = rig.trackAt(HEART_TRACK, elapsed) || [S1, 3.95, 0, 0, 0];

            const items = [
                {
                    name: 'star',
                    z: sSwap1 > 0 ? sSwap1 : 0,
                    cx: starX,
                    cy: starY - 1.35 * sSwap1 + wobbleEnv * 0.20 * Math.sin(elapsed * 0.0072 + 0.4),
                    angle: starAng + 14 * sSwap1,
                    size: ICON_SIZE * starSc * (1 + 0.08 * sSwap1),
                    scaleX: 1 + 0.05 * sSwap1,
                    scaleY: 1 - 0.04 * sSwap1,
                    opacity: starOp,
                },
                {
                    name: 'bookmark',
                    z: sSwap2 > 0 ? sSwap2 : 0,
                    cx: bmkX,
                    cy: bmkY - 1.35 * sSwap2 + wobbleEnv * 0.20 * Math.sin(elapsed * 0.0072 + 2.3),
                    angle: bmkAng + 10 * sSwap2,
                    size: ICON_SIZE * bmkSc * (1 + 0.08 * sSwap2),
                    scaleX: 1 + 0.05 * sSwap2,
                    scaleY: 1 - 0.04 * sSwap2,
                    opacity: bmkOp,
                },
                {
                    name: 'heart',
                    z: -(sSwap1 + sSwap2),
                    cx: hrtX,
                    cy: hrtY + 1.25 * sSwap1 + 1.15 * sSwap2 + wobbleEnv * 0.20 * Math.sin(elapsed * 0.0072 + 4.4),
                    angle: hrtAng - 12 * sSwap1 + 10 * sSwap2,
                    size: ICON_SIZE * hrtSc * (1 - 0.05 * sSwap1 - 0.04 * sSwap2),
                    scaleX: 1 + 0.04 * (sSwap1 + sSwap2),
                    scaleY: 1 - 0.03 * (sSwap1 + sSwap2),
                    opacity: hrtOp,
                },
            ];

            items.sort((a, b) => a.z - b.z);

            const overlay = items.map(it => rig.xdsIcon(it.name, {
                cx: it.cx,
                cy: it.cy,
                size: it.size,
                scaleX: it.scaleX,
                scaleY: it.scaleY,
                angle: it.angle,
                color: colors.accent,
                opacity: it.opacity,
                halo: colors.bg,
                haloWidth: 1.35,
            })).join('');

            return rig.composeSvg({
                colors,
                clipId: 'c-' + this.id,
                pose: {
                    body: { hop, shiftX, stretch, lean, tilt },
                    face: { ear, earShift, brow, cheek, smile, footLift },
                    eye,
                },
                overlay,
            });
        },
    };
});
