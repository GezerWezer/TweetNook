'use strict';
(function (root, factory) {
    const anim = factory();
    if (typeof module !== 'undefined' && module.exports) module.exports = anim;
    if (root) (root.NOOK_ANIMS = root.NOOK_ANIMS || {})[anim.id] = anim;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
    const DURATION = 3280;

    // Step 2 -> Twitter/X unreachable (offline): calm, deliberate pair to setup-connect-test!
    // Nook's 4px arch smoothly morphs into 3 chunky signal bars, holds briefly so you see full
    // signal, then drops dead bar-by-bar (3 -> 2 -> 1 -> 0) as its ear droops; a bold diagonal
    // slash cuts across the dead bars, holds cleanly, then retracts and morphs smoothly back.
    // [tMs, easing, hop, shiftX, stretch, lean, tilt]
    const BODY_TRACK = [
        [0, null, 0, 0, 0, 0, 0],
        [280, 'out', 0.15, 0, 0.020, 0.10, 0.6],
        [460, 'smooth', 0.14, 0, 0.018, 0.08, 0.5],
        // Progressive slump as bars drop 3 -> 2 -> 1 -> 0
        [760, 'smooth', -0.18, 0, -0.022, 0.02, 0.1],
        [1080, 'smooth', -0.46, -0.16, -0.060, -0.20, -1.2],
        [1460, 'in', -0.90, -0.35, -0.118, -0.46, -2.8],
        // Diagonal slash impact & generous sympathetic slump hold
        [1700, 'out', -0.78, -0.45, -0.100, -0.60, -3.9],
        [2580, 'smooth', -0.74, -0.42, -0.094, -0.56, -3.6],
        // Gentle recovery bounce
        [2920, 'out', 0.18, 0, 0.022, 0.06, 0.4],
        [DURATION, 'smooth', 0, 0, 0, 0, 0],
    ];

    // [tMs, easing, ear, earShift, brow, cheek, smile, footLift]
    const FACE_TRACK = [
        [0, null, 0, 0, 0, 0, 0, 0],
        [290, 'out', 0.85, 0.12, 0.56, 0.15, 2, 0],
        [470, 'smooth', 0.80, 0.10, 0.55, 0.12, 2, 0],
        // Ear droops deliberately with each dying bar
        [780, 'smooth', 0.32, 0, 0.50, -0.06, -1, 0],
        [1100, 'smooth', -0.26, -0.15, 0.44, -0.30, -5, 0],
        [1480, 'in', -0.84, -0.35, 0.38, -0.64, -10, 0],
        [1720, 'out', -1.02, -0.45, 0.46, -0.72, -11, 0],
        [2600, 'smooth', -0.94, -0.40, 0.44, -0.66, -10, 0],
        [2940, 'out', 0.22, 0, 0.14, 0.10, 1, 0],
        [DURATION, 'smooth', 0, 0, 0, 0, 0, 0],
    ];

    function dropBar(t, startDrop, rig) {
        return 1 - 0.84 * rig.EASING.in(rig.clamp((t - startDrop) / 210, 0, 1));
    }

    return {
        id: 'setup-connect-offline',
        family: 'Setup',
        variant: 'Signal Drop -> No-Signal Slash',
        order: 208,
        description: 'Smoothly morphs its eye into three chunky signal bars that drop dead one by one (3 → 2 → 1 → 0) as its ear droops, cuts a bold diagonal slash across the dead bars, holds, then morphs back.',
        duration: DURATION,
        keyTimes: [0, 360, 820, 1860, 2140, 2480, 2760, 3020, DURATION],
        render(elapsed, colors, rig) {
            if (elapsed <= 0 || elapsed >= this.duration) {
                return rig.composeSvg({ colors, clipId: 'c-' + this.id });
            }
            const [hop, shiftX, stretch, lean, tilt] = rig.trackAt(BODY_TRACK, elapsed);
            const [ear, earShift, brow, cheek, smile, footLift] = rig.trackAt(FACE_TRACK, elapsed);

            // Calm continuous morph: arch -> signal bars (0..340ms) and signal bars -> arch (2760..DURATION)
            let morph = 1;
            if (elapsed < 340) {
                morph = rig.EASING.smooth(elapsed / 340);
            } else if (elapsed > 2760) {
                morph = 1 - rig.EASING.smooth((elapsed - 2760) / (DURATION - 2760));
            }

            // Bars hold full briefly, then drop deliberately 3 -> 2 -> 1 -> 0 with a brief dying flicker
            const b2 = dropBar(elapsed, 480, rig);
            const b1 = dropBar(elapsed, 800, rig);
            const b0 = dropBar(elapsed, 1120, rig);
            const flick = elapsed > 1340 && elapsed < 1490 && Math.floor((elapsed - 1340) / 48) % 2 === 0 ? 0.48 : 0;

            // Bold diagonal "no signal" slash draws across the dead bars, holds generously, then retracts
            let slash = 0;
            if (elapsed > 1520 && elapsed < 2760) {
                if (elapsed < 1760) {
                    slash = rig.EASING.snap((elapsed - 1520) / 240);
                } else if (elapsed > 2560) {
                    slash = 1 - rig.EASING.in((elapsed - 2560) / 200);
                } else {
                    slash = 1;
                }
            }

            const eyeCustom = rig.eyeMorphSignal({
                morph,
                cx: 16.0,
                cy: 16.6,
                bars: [Math.min(1, b0 + flick), b1, b2],
                color: colors.accent,
                halo: colors.bg,
                slash,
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
                shadow: null,
            });
        },
    };
});
