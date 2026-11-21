'use strict';
(function (root, factory) {
    const anim = factory();
    if (typeof module !== 'undefined' && module.exports) module.exports = anim;
    if (root) (root.NOOK_ANIMS = root.NOOK_ANIMS || {})[anim.id] = anim;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
    const DURATION = 2920;

    // Passwords match! Calm, unhurried continuous morph:
    // Nook's 4px eye arch tightens smoothly into a chunky unlocked padlock shackle & body,
    // holds open briefly so it reads clearly, CLICKS SHUT with a juicy squash-rebound & click
    // ticks, holds proudly with a calm reassuring nod, then morphs smoothly back into the arch.
    // [tMs, easing, hop, shiftX, stretch, lean, tilt]
    const BODY_TRACK = [
        [0, null, 0, 0, 0, 0, 0],
        // Calm lift as arch morphs into the open padlock and holds so you see the open shackle
        [340, 'out', 0.34, 0, 0.038, -0.16, -1.1],
        [680, 'smooth', 0.50, 0, 0.050, -0.22, -1.4],
        // CLICK SHUT! Crisp squash-stamp as shackle slams into the lock body
        [810, 'snap', -0.90, 0, -0.135, 0.30, 1.9],
        // Juicy proud rebound & generous locked hold
        [1060, 'backOut', 0.60, 0, 0.054, -0.18, -1.2],
        [1520, 'smooth', 0.24, 0, 0.024, -0.08, -0.5],
        // Calm reassuring proud nod
        [1780, 'in', -0.26, 0, -0.036, 0.22, 1.4],
        [2080, 'out', 0.24, 0, 0.026, -0.06, -0.4],
        [2440, 'smooth', 0.10, 0, 0.012, 0, 0],
        [2700, 'smooth', -0.04, 0, -0.006, 0, 0],
        [DURATION, 'smooth', 0, 0, 0, 0, 0],
    ];

    // [tMs, easing, ear, earShift, brow, cheek, smile, footLift]
    const FACE_TRACK = [
        [0, null, 0, 0, 0, 0, 0, 0],
        [355, 'out', 0.84, -0.08, 0.72, 0.20, 2, 0.14],
        [695, 'smooth', 0.94, -0.10, 0.78, 0.24, 3, 0.22],
        // Lock click squash
        [825, 'snap', -0.34, 0.14, 0.36, 0.54, 6, 0],
        [1085, 'backOut', 1.04, 0.10, 0.72, 0.92, 11, 0.42],
        [1540, 'smooth', 0.88, 0.05, 0.68, 0.82, 10, 0.06],
        [1800, 'in', 0.54, 0.12, 0.50, 0.72, 9, 0],
        [2100, 'out', 0.84, 0.06, 0.65, 0.82, 10, 0.06],
        [2460, 'smooth', 0.42, 0, 0.34, 0.48, 6, 0],
        [2720, 'smooth', 0.10, 0, 0.06, 0.12, 2, 0],
        [DURATION, 'smooth', 0, 0, 0, 0, 0, 0],
    ];

    // [tMs, easing, morph, locked, scaleX, scaleY, angle]
    const LOCK_TRACK = [
        [0, null, 0, 0, 1.00, 1.00, 0],
        [340, 'smooth', 1, 0, 1.00, 1.00, -4],
        [720, 'smooth', 1, 0, 1.00, 1.00, -3],
        // Shackle slams shut!
        [805, 'snap', 1, 1, 1.14, 0.86, 2],
        [1040, 'backOut', 1, 1, 0.96, 1.04, -1.5],
        [1260, 'out', 1, 1, 1.00, 1.00, 0],
        [2240, 'smooth', 1, 1, 1.00, 1.00, 0],
        [DURATION, 'smooth', 0, 1, 1.00, 1.00, 0],
    ];

    const CLICK_LINES = [
        [12.4, 5.2, 10.6, 3.0],
        [16.2, 4.4, 16.2, 1.8],
        [20.0, 5.2, 21.8, 3.0],
    ];

    return {
        id: 'setup-password-lock',
        family: 'Setup',
        variant: 'Lock Eye Click (Locked)',
        order: 204,
        description: 'Smoothly morphs its arch eye into a chunky open padlock, holds so it reads, clicks the shackle shut with click ticks and a calm reassuring nod, then morphs back into the arch.',
        duration: DURATION,
        keyTimes: [0, 220, 520, 1180, 1520, 1860, 2220, 2580, DURATION],
        render(elapsed, colors, rig) {
            if (elapsed <= 0 || elapsed >= this.duration) {
                return rig.composeSvg({ colors, clipId: 'c-' + this.id });
            }
            const [hop, shiftX, stretch, lean, tilt] = rig.trackAt(BODY_TRACK, elapsed);
            const [ear, earShift, brow, cheek, smile, footLift] = rig.trackAt(FACE_TRACK, elapsed);
            const [morph, locked, scaleX, scaleY, angle] = rig.trackAt(LOCK_TRACK, elapsed);

            const eyeCustom = rig.eyeMorphPadlock({
                morph,
                locked,
                cx: 16.0,
                cy: 16.4,
                angle,
                scaleX,
                scaleY,
                color: colors.accent,
                bgColor: colors.bg,
            });

            return rig.composeSvg({
                colors,
                clipId: 'c-' + this.id,
                pose: {
                    body: { hop, shiftX, stretch, lean, tilt },
                    face: { ear, earShift, brow, cheek, smile, footLift },
                    eye: [4, 0, 0, 0, 1],
                },
                eyeCustom,
                overlay: rig.actionLines({ lines: CLICK_LINES, elapsed, start: 775, end: 1120, colors, stagger: 16 }),
                shadow: null,
            });
        },
    };
});
