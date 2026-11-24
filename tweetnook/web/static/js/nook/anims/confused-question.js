'use strict';
(function (root, factory) {
    const anim = factory();
    if (typeof module !== 'undefined' && module.exports) module.exports = anim;
    if (root) (root.NOOK_ANIMS = root.NOOK_ANIMS || {})[anim.id] = anim;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
    const DURATION = 2950;

    // [t, easing, hop, shiftX, stretch, lean, tilt]
    const BODY_TRACK = [
        [0, null, 0, 0, 0, 0, 0],
        [160, 'smooth', -0.55, -0.36, -0.048, 0.28, 2.8],
        // Beat 1: Deeper -16° skeptical left cock & ~550ms readable hold
        [390, 'backOut', -0.15, 1.38, 0.032, -1.18, -16.8],
        [520, 'out', -0.26, 1.28, 0.0, -1.04, -15.8],
        [940, 'smooth', -0.38, 1.32, -0.018, -1.08, -16.2],
        // Quick crouch-whip across center
        [1080, 'in', -2.20, -0.20, -0.105, 0.12, 1.6],
        // Beat 2: Deeper +18° baffled right cock + ~800ms ? hold
        [1240, 'out', -1.85, -1.42, 0.038, 1.36, 19.6],
        [1370, 'smooth', -1.96, -1.36, -0.032, 1.20, 17.6],
        [1560, 'smooth', -1.92, -1.34, -0.024, 1.24, 18.3],
        [2040, 'smooth', -1.88, -1.30, -0.022, 1.18, 18.0],
        // Beat 3: Deep coil & fuller helpless shrug-hop (hopSpan ~ 3.9)
        [2165, 'in', -2.28, -0.96, -0.095, 0.72, 12.0],
        [2330, 'out', 1.56, -0.14, 0.074, -0.20, -2.6],
        [2525, 'in', -0.58, 0.08, -0.058, 0.08, 1.2],
        [2710, 'out', 0.12, 0.0, 0.016, 0.0, -0.3],
        [DURATION, 'smooth', 0, 0, 0, 0, 0],
    ];

    // [t, easing, ear, cheek, smile, brow, earShift, footLift]
    const FACE_TRACK = [
        [0, null, 0, 0, 0, 0, 0, 0],
        [175, 'smooth', 0.46, -0.16, -4, -0.42, -0.12, 0.15],
        [425, 'backOut', 0.92, -0.58, -13, -1.06, -0.48, 0.98],
        [950, 'smooth', 0.68, -0.68, -15, -1.16, -0.38, 0.95],
        [1100, 'in', -0.96, -0.92, -18, -1.08, -0.55, 0.65],
        [1285, 'elasticOut', -0.38, -0.88, -17, -0.72, 0.58, 0.75],
        [2050, 'smooth', -0.56, -0.82, -16, -0.65, 0.44, 0.70],
        [2180, 'in', -0.74, -0.66, -12, -0.50, 0.22, 0.45],
        [2355, 'out', 0.55, 0.62, -4, 0.78, -0.38, 0.88],
        [2550, 'in', -0.35, -0.15, -2, 0.10, 0.10, 0.0],
        [2735, 'out', 0.10, 0.05, 0, -0.05, 0.0, 0.0],
        [DURATION, 'smooth', 0, 0, 0, 0, 0, 0],
    ];

    // [t, easing, rise, gazeX, lift, slant, widthScale]
    const EYE_TRACK = [
        [0, null, 4, 0, 0, 0, 1],
        [160, 'smooth', 2.25, -0.28, -0.15, 0.35, 1.02],
        [405, 'out', 2.45, -1.00, -0.20, 1.40, 1.04],
        [940, 'smooth', 2.12, -1.08, -0.25, 1.48, 1.04],
        [1070, 'in', -0.50, 0.0, -0.34, 0.0, 1.07],
        [1260, 'backOut', 3.48, 1.15, 0.28, -1.36, 1.03],
        [1580, 'smooth', 3.68, 1.26, 0.58, -1.22, 1.02],
        [2045, 'smooth', 3.45, 1.12, 0.44, -1.16, 1.02],
        [2175, 'in', 2.55, 0.55, 0.05, -0.60, 1.05],
        [2340, 'out', 4.50, 0.15, 0.36, -0.24, 1.05],
        [2540, 'smooth', 3.92, 0.05, 0.0, -0.05, 1.0],
        [2640, 'in', -0.80, 0.0, -0.20, 0.0, 1.06],
        [2775, 'out', 4.16, 0.0, 0.04, 0.0, 1.0],
        [DURATION, 'smooth', 4, 0, 0, 0, 1],
    ];

    function questionOverlay(elapsed, colors, rig) {
        if (elapsed <= 1115 || elapsed >= 2390) return '';
        const uIn = rig.clamp((elapsed - 1115) / 185, 0, 1);
        const pop = rig.EASING.backOut(uIn);
        let cx = rig.lerp(20.8, 22.3, rig.clamp(pop, 0, 1.12));
        let cy = rig.lerp(9.3, 6.35, pop);

        if (elapsed > 1300 && elapsed < 2065) {
            cy += Math.sin((elapsed - 1300) * 0.0075) * 0.32;
        }

        const dt = Math.max(0, (elapsed - 1130) / 1000);
        const wobble = 18 * Math.exp(-4.6 * dt) * Math.sin(dt * 19.5 + 0.35);
        let angle = 14 + wobble;

        let scaleY = uIn < 1 ? Math.max(0.22, pop) : 1;
        let scaleX = uIn < 1 ? 1 / Math.sqrt(Math.max(0.55, scaleY)) : 1;
        let opacity = rig.clamp((elapsed - 1115) / 60, 0, 1);

        if (elapsed > 2065) {
            const uOut = rig.clamp((elapsed - 2065) / 325, 0, 1);
            const swell = uOut < 0.34
                ? 1 + 0.16 * Math.sin((uOut / 0.34) * Math.PI * 0.5)
                : rig.lerp(1.16, 0.32, rig.EASING.in((uOut - 0.34) / 0.66));
            scaleX *= swell;
            scaleY *= swell;
            opacity *= 1 - rig.EASING.in(rig.clamp((uOut - 0.15) / 0.85, 0, 1));
            cy -= 1.35 * rig.EASING.out(uOut);
            cx += 0.30 * rig.EASING.out(uOut);
            angle = rig.lerp(angle, 4, rig.EASING.smooth(uOut));
        }

        return rig.xdsIcon('question', {
            cx,
            cy,
            size: 7.6,
            scaleX,
            scaleY,
            angle,
            color: colors.accent,
            opacity,
            halo: colors.bg,
            haloWidth: 1.55,
        });
    }

    return {
        id: 'confused-question',
        family: 'Confused',
        variant: 'Baffled Question Mark (?)',
        order: 30,
        description: 'Nook cocks its head skeptically left with a slanted squint and furrowed brow, whips deeper to the right as a bold question mark springs up overhead, then gives a helpless shrug-hop and blinks back to neutral.',
        duration: DURATION,
        keyTimes: [0, 420, 820, 1080, 1340, 1750, 2325, 2640, DURATION],
        render(elapsed, colors, rig) {
            if (elapsed <= 0 || elapsed >= this.duration) {
                return rig.composeSvg({ colors, clipId: 'c-' + this.id });
            }

            const [hop, shiftX, stretch, lean, tilt] = rig.trackAt(BODY_TRACK, elapsed);
            const [ear, cheek, smile, brow, earShift, footLift] = rig.trackAt(FACE_TRACK, elapsed);
            const eye = rig.trackAt(EYE_TRACK, elapsed);

            return rig.composeSvg({
                colors,
                clipId: 'c-' + this.id,
                pose: {
                    body: { hop, shiftX, stretch, lean, tilt },
                    face: { ear, cheek, smile, brow, earShift, footLift },
                    eye,
                },
                overlay: questionOverlay(elapsed, colors, rig),
            });
        },
    };
});
