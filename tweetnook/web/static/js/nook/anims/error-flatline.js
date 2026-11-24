'use strict';
(function (root, factory) {
    const anim = factory();
    if (typeof module !== 'undefined' && module.exports) module.exports = anim;
    if (root) (root.NOOK_ANIMS = root.NOOK_ANIMS || {})[anim.id] = anim;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
    const DURATION = 3300;

    // [tMs, easing, hop, stretch, lean, tilt, shiftX]
    const BODY_TRACK = [
        [0, null,          0.00,  0.000,  0.00,  0.00,  0.00],
        // Act 1: Startled short-out hitch
        [95, 'out',        0.90,  0.060, -0.45, -2.40, -0.40],
        [215, 'in',        0.22,  0.010,  0.20,  1.15,  0.26],
        // Act 2: Deep gooey pancake power-down melt
        [580, 'smooth',   -0.85, -0.215, -0.30,  1.45,  0.12],
        [980, 'out',      -1.45, -0.345, -0.42,  0.90,  0.04],
        [1370, 'smooth',  -1.65, -0.380, -0.35,  0.55,  0.00],
        // Act 3: Genuine dead-still ~770ms powered-off flatline silence (1370..2145ms)
        [2145, 'linear',  -1.65, -0.380, -0.35,  0.55,  0.00],
        // Act 4: Pre-boot charge squash -> elastic inflation pop -> warm blink & settle
        [2240, 'in',      -1.76, -0.390, -0.10,  0.20,  0.00],
        [2445, 'out',      1.42,  0.155,  0.38, -2.05,  0.00],
        [2650, 'in',      -0.32, -0.080, -0.20,  0.85,  0.00],
        [2845, 'out',      0.24,  0.032,  0.08, -0.32,  0.00],
        [3060, 'smooth',  -0.04, -0.008,  0.00,  0.06,  0.00],
        [3300, 'smooth',   0.00,  0.000,  0.00,  0.00,  0.00],
    ];

    // [tMs, easing, ear, cheek, smile, brow, earShift, footLift]
    const FACE_TRACK = [
        [0, null,          0.00,  0.00,   0,  0.00,  0.00, 0.00],
        [90, 'out',        0.65,  0.25,   4,  0.42,  0.15, 0.25],
        [195, 'in',        0.15, -0.10,  -2,  0.05,  0.05, 0.00],
        [540, 'smooth',   -0.92, -0.55,  -8, -0.52, -0.48, 0.15],
        [940, 'out',      -1.25, -0.92, -13, -0.75, -0.68, 0.28],
        [1370, 'smooth',  -1.35, -1.05, -16, -0.82, -0.74, 0.35],
        // Dead-still hold (1370..2145ms)
        [2145, 'linear',  -1.35, -1.05, -16, -0.82, -0.74, 0.35],
        [2240, 'in',      -1.42, -1.12, -17, -0.88, -0.78, 0.40],
        [2445, 'out',     -0.35,  0.80,   9,  0.55,  0.10, 0.90],
        [2575, 'backOut',  1.15,  0.90,  11,  0.50,  0.28, 0.25],
        [2685, 'in',      -0.20,  0.25,   4, -0.05, -0.05, 0.00],
        [2855, 'out',      0.42,  0.55,   7,  0.22,  0.08, 0.00],
        [3080, 'smooth',   0.08,  0.08,   1,  0.03,  0.02, 0.00],
        [3300, 'smooth',   0.00,  0.00,   0,  0.00,  0.00, 0.00],
    ];

    // Pre-power-loss arch eye [tMs, easing, rise, gazeX, lift, slant, widthScale]
    const EYE_OPEN_START = [
        [0, null,    4.00, 0,  0.00, 0, 1.00],
        [50, 'out',  4.55, 0,  0.25, 0, 0.96],
        [95, 'in',   0.08, 0, -0.30, 0, 0.88],
    ];

    // Reboot arch eye + warm relieved blink [tMs, easing, rise, gazeX, lift, slant, widthScale]
    const EYE_REBOOT_END = [
        [2245, null,      0.10, 0, -0.32, 0, 1.06],
        [2435, 'backOut', 4.82, 0,  0.42, 0, 0.95],
        [2645, 'smooth',  3.95, 0,  0.05, 0, 1.01],
        [2735, 'in',      0.25, 0,  0.20, 0, 1.05],
        [2855, 'out',     4.25, 0,  0.22, 0, 0.99],
        [3080, 'smooth',  4.04, 0,  0.04, 0, 1.00],
        [3300, 'smooth',  4.00, 0,  0.00, 0, 1.00],
    ];

    // Dimming X-eye track [tMs, easing, cy, size, stretchX, stretchY, opacity, strokeWidth]
    const EYE_X_TRACK = [
        [95, null,       17.75, 2.85, 1.24, 0.10, 1.00, 3.10],
        [165, 'backOut', 17.28, 2.95, 0.95, 1.12, 1.00, 3.05],
        [280, 'smooth',  17.38, 2.90, 1.00, 1.00, 0.94, 3.00],
        [640, 'in',      17.58, 2.84, 1.04, 0.94, 0.52, 2.95],
        [750, 'out',     17.64, 2.84, 1.06, 0.92, 0.76, 2.95],
        [900, 'in',      17.72, 2.80, 1.08, 0.89, 0.36, 2.90],
        [1370, 'out',    17.85, 2.76, 1.12, 0.84, 0.22, 2.85],
        // Genuine dead-still flatline pause (1370..2145ms)
        [2145, 'linear', 17.85, 2.76, 1.12, 0.84, 0.22, 2.85],
        [2195, 'snap',   17.70, 2.92, 1.10, 0.92, 1.00, 3.15],
        [2245, 'in',     17.55, 2.85, 1.24, 0.10, 1.00, 3.10],
    ];

    return {
        id: 'error-flatline',
        family: 'Error',
        variant: 'Power-Down Melt & Reboot',
        order: 42,
        description: 'Nook shorts out to dimming × eyes, slowly melts into a deep gooey pancake puddle for a long dead-still flatline silence, then reboots with an expanding pulse ring, elastic inflation, and a warm blink.',
        duration: DURATION,
        keyTimes: [0, 105, 280, 820, 1760, 2200, 2445, 2735, 3300],
        render(elapsed, colors, rig) {
            if (elapsed <= 0 || elapsed >= this.duration) {
                return rig.composeSvg({ colors, clipId: 'c-' + this.id });
            }

            const { clamp, lerp, trackAt } = rig;
            const [hop, stretch, lean, tilt, baseShiftX] = trackAt(BODY_TRACK, elapsed);
            const [ear, cheek, smile, brow, earShift, footLift] = trackAt(FACE_TRACK, elapsed);

            // Decaying electric short-circuit buzz right as power cuts out
            let buzzX = 0;
            if (elapsed > 80 && elapsed < 285) {
                const u = (elapsed - 80) / 205;
                buzzX = Math.sin(u * Math.PI * 8) * (1 - u) ** 1.6 * 0.78;
            }

            let eye = null;
            let eyeCustom = null;
            if (elapsed < 95) {
                eye = trackAt(EYE_OPEN_START, elapsed);
            } else if (elapsed < 2245) {
                const [cy, size, stretchX, stretchY, opacity, strokeWidth] = trackAt(EYE_X_TRACK, elapsed);
                eyeCustom = rig.eyeXMarkup({
                    cx: 16,
                    cy,
                    size,
                    stretchX,
                    stretchY,
                    strokeWidth,
                    color: colors.accent,
                    opacity: clamp(opacity, 0, 1),
                });
            } else {
                eye = trackAt(EYE_REBOOT_END, elapsed);
            }

            // Clean expanding reboot pulse ring via rig.eyeRingMarkup as Nook re-inflates
            let overlay = '';
            if (elapsed > 2205 && elapsed < 2760) {
                const u = (elapsed - 2205) / 555;
                const p = 1 - (1 - u) ** 2.3;
                const r = lerp(3.4, 14.2, p);
                const op = clamp((u < 0.10 ? u / 0.10 : 1) * (1 - u) ** 1.6 * 0.88, 0, 1);
                overlay = rig.eyeRingMarkup({
                    cx: 16,
                    cy: lerp(18.5, 16.2, p),
                    rx: r,
                    ry: r,
                    strokeWidth: lerp(2.8, 0.9, p),
                    filled: false,
                    color: colors.accent,
                    opacity: op,
                });
            }

            return rig.composeSvg({
                colors,
                clipId: 'c-' + this.id,
                pose: {
                    body: { hop, stretch, lean, tilt, shiftX: baseShiftX + buzzX },
                    face: { ear, cheek, smile, brow, earShift, footLift },
                    eye: eye || [],
                },
                eyeCustom,
                overlay,
                shadow: null,
            });
        },
    };
});
