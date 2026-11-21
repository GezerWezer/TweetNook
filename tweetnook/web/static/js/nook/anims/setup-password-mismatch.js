'use strict';
(function (root, factory) {
    const anim = factory();
    if (typeof module !== 'undefined' && module.exports) module.exports = anim;
    if (root) (root.NOOK_ANIMS = root.NOOK_ANIMS || {})[anim.id] = anim;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
    const DURATION = 2540;

    // Clear, readable "nope, don't match!" head-shake (idle-paced ~110ms onset & ~250ms turns)
    // while Nook's 4px arch eye continuously scissors into a bold ×, holds the frown, then scissors back.
    // [tMs, easing, hop, shiftX, stretch, lean, tilt]
    const BODY_TRACK = [
        [0, null, 0, 0, 0, 0, 0],
        // Crisp idle-paced head-shake left
        [110, 'snap', -0.42, -1.55, -0.070, -1.08, -6.0],
        // Clear turn right
        [365, 'snap', -0.38, 1.55, -0.062, 1.08, 6.0],
        // Clear turn left
        [625, 'snap', -0.34, -1.35, -0.056, -0.94, -5.2],
        // Clear turn right
        [885, 'snap', -0.28, 1.12, -0.048, 0.80, 4.5],
        // Settle center with a generous readable "nope" frown hold
        [1180, 'out', -0.24, -0.18, -0.038, -0.20, -1.4],
        [1740, 'smooth', -0.20, -0.14, -0.028, -0.16, -1.0],
        [2160, 'smooth', 0.14, 0, 0.018, 0, 0],
        [DURATION, 'smooth', 0, 0, 0, 0, 0],
    ];

    // [tMs, easing, ear, earShift, brow, cheek, smile, footLift]
    const FACE_TRACK = [
        [0, null, 0, 0, 0, 0, 0, 0],
        [118, 'snap', -0.74, -0.42, -0.48, -0.48, -9, 0],
        [375, 'snap', -0.68, 0.42, -0.54, -0.54, -10, 0],
        [635, 'snap', -0.64, -0.36, -0.52, -0.52, -10, 0],
        [895, 'snap', -0.58, 0.30, -0.48, -0.48, -9, 0],
        [1200, 'out', -0.44, -0.14, -0.38, -0.40, -8, 0],
        [1760, 'smooth', -0.38, -0.10, -0.34, -0.35, -7, 0],
        [2180, 'smooth', 0.24, 0, 0.10, 0.12, 1, 0],
        [DURATION, 'smooth', 0, 0, 0, 0, 0, 0],
    ];

    // Continuous scissor morph track: [tMs, easing, morph, cx, cy, size, angle]
    const EYE_MORPH_TRACK = [
        [0, null, 0, 16.0, 17.0, 3.00, 0],
        [145, 'snap', 1, 15.1, 16.9, 3.05, -8],
        [365, 'snap', 1, 16.9, 16.9, 3.05, 8],
        [625, 'snap', 1, 15.2, 16.9, 3.00, -7],
        [885, 'snap', 1, 16.7, 16.9, 2.98, 6],
        [1180, 'out', 1, 15.9, 16.9, 2.95, -2],
        [1760, 'smooth', 1, 15.9, 16.9, 2.95, -2],
        [2260, 'smooth', 0, 16.0, 17.0, 3.00, 0],
        [DURATION, 'linear', 0, 16.0, 17.0, 3.00, 0],
    ];

    const SHAKE_L = [[4.2, 11.4, 1.8, 10.6], [3.8, 16.4, 1.4, 16.4]];
    const SHAKE_R = [[27.8, 11.4, 30.2, 10.6], [28.2, 16.4, 30.6, 16.4]];

    return {
        id: 'setup-password-mismatch',
        family: 'Setup',
        variant: 'Mismatch Head-Shake (× Eye)',
        order: 205,
        description: 'Continuously scissors its arch eye straight into a bold × while giving a clear, readable side-to-side head-shake with a furrowed brow when passwords fail to match.',
        duration: DURATION,
        keyTimes: [0, 120, 365, 625, 885, 1320, 1720, 2120, DURATION],
        render(elapsed, colors, rig) {
            if (elapsed <= 0 || elapsed >= this.duration) {
                return rig.composeSvg({ colors, clipId: 'c-' + this.id });
            }
            const [hop, shiftX, stretch, lean, tilt] = rig.trackAt(BODY_TRACK, elapsed);
            const [ear, earShift, brow, cheek, smile, footLift] = rig.trackAt(FACE_TRACK, elapsed);
            const [morph, cx, cy, size, angle] = rig.trackAt(EYE_MORPH_TRACK, elapsed);

            const eyeCustom = rig.eyeMorphX({
                morph,
                cx,
                cy,
                size,
                angle,
                strokeWidth: 3.3,
                color: colors.accent,
            });

            const overlay = rig.actionLines({ lines: SHAKE_L, elapsed, start: 40, end: 320, colors, stagger: 14 })
                + rig.actionLines({ lines: SHAKE_R, elapsed, start: 320, end: 600, colors, stagger: 14 })
                + rig.actionLines({ lines: SHAKE_L, elapsed, start: 580, end: 860, colors, stagger: 14 });

            return rig.composeSvg({
                colors,
                clipId: 'c-' + this.id,
                pose: {
                    body: { hop, shiftX, stretch, lean, tilt },
                    face: { ear, earShift, brow, cheek, smile, footLift },
                    eye: [4, 0, 0, 0, 1],
                },
                eyeCustom,
                overlay,
                shadow: null,
            });
        },
    };
});
