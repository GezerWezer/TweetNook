'use strict';
(function (root, factory) {
    const anim = factory();
    if (typeof module !== 'undefined' && module.exports) module.exports = anim;
    if (root) (root.NOOK_ANIMS = root.NOOK_ANIMS || {})[anim.id] = anim;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
    const DURATION = 3150;

    // [tMs, easing, hop, shiftX, stretch, lean, tilt]
    const BODY_TRACK = [
        [0, null, 0, 0, 0, 0, 0],
        // Lean way back with "arms crossed" waiting attitude
        [285, 'out', 0, 1.15, -0.032, -1.78, -4.4],
        [880, 'smooth', 0, 1.22, -0.030, -1.84, -4.6],
        [1560, 'smooth', 0, 1.28, -0.036, -1.92, -4.8],
        // Fed-up anticipation dip into dramatic overhead eye-roll
        [1685, 'in', -0.22, 1.10, -0.055, -1.45, -3.5],
        [1790, 'out', -0.46, 0.95, -0.080, -1.00, -2.2],
        [2040, 'smooth', 0.48, 1.55, 0.072, -2.05, -5.2],
        [2290, 'smooth', 0.16, 1.05, 0.024, -1.30, -3.0],
        // Heavy exasperated sigh droop (~600ms hold!) & unhurried reset
        [2445, 'out', -0.64, -0.18, -0.105, 0.78, 2.3],
        [2875, 'smooth', -0.48, -0.12, -0.078, 0.58, 1.7],
        [3040, 'smooth', 0.04, 0.02, 0.012, -0.06, -0.15],
        [DURATION, 'smooth', 0, 0, 0, 0, 0],
    ];

    // [tMs, easing, ear, earShift, brow, cheek, smile]
    const FACE_TRACK = [
        [0, null, 0, 0, 0, 0, 0],
        [300, 'out', -0.82, -0.40, -1.76, -0.80, -13],
        [900, 'smooth', -0.92, -0.46, -1.84, -0.90, -14.5],
        [1580, 'smooth', -1.04, -0.52, -1.92, -1.02, -16],
        [1740, 'in', -0.68, -0.32, -1.55, -1.08, -17],
        [2035, 'out', -1.12, -0.56, 1.15, -0.42, -10],
        [2185, 'smooth', -0.90, -0.44, 0.88, -0.48, -11],
        [2295, 'smooth', -0.70, -0.32, 0.25, -0.56, -12],
        // Heavy sigh droop (~600ms hold)
        [2455, 'out', -1.22, -0.46, -0.92, -0.68, -9],
        [2885, 'smooth', -0.96, -0.34, -0.72, -0.50, -7],
        [3045, 'smooth', 0.08, 0.03, -0.06, -0.04, -1],
        [DURATION, 'smooth', 0, 0, 0, 0, 0],
    ];

    // Five quick impatient foot-taps, one every ~195ms, each landing a little harder.
    const FOOT_TRACK = [
        [0, null, 0],
        [615, 'linear', 0],
        [705, 'out', 2.10],
        [765, 'heavyIn', 0],
        [810, 'linear', 0],
        [900, 'out', 2.25],
        [960, 'heavyIn', 0],
        [1005, 'linear', 0],
        [1095, 'out', 2.40],
        [1155, 'heavyIn', 0],
        [1200, 'linear', 0],
        [1290, 'out', 2.55],
        [1350, 'heavyIn', 0],
        [1395, 'linear', 0],
        [1485, 'out', 2.85],
        [1545, 'heavyIn', 0],
        [DURATION, 'linear', 0],
    ];

    // [tMs, easing, rise, gazeX, lift, slant, widthScale]
    // Between ROLL_START and ROLL_END, overridden by an endpoint-matched upper circular arc.
    const EYE_TRACK = [
        [0, null, 4, 0, 0, 0, 1],
        [285, 'out', 1.08, 1.68, -0.24, 0.30, 0.94],
        [880, 'smooth', 0.92, 1.72, -0.30, 0.34, 0.94],
        [1560, 'smooth', 0.74, 1.76, -0.36, 0.38, 0.94],
        [1685, 'in', 0.92, 0.55, -0.24, 0.16, 0.98],
        [1790, 'out', 2.45, -2.05, 0.48, -0.44, 0.88],
        [2290, 'linear', 2.33, 2.05, 0.40, 0.44, 0.88],
        [2445, 'out', 0.65, 0.92, -0.46, -0.14, 1.02],
        [2880, 'smooth', 0.88, 0.72, -0.36, -0.10, 1.01],
        [3045, 'smooth', 3.82, 0.06, -0.04, 0, 1],
        [DURATION, 'smooth', 4, 0, 0, 0, 1],
    ];

    // One fed-up cartoon anger mark popping on the 4th tap into the eye-roll
    const ANGER_TRACK = [
        [0, null, 0, 0],
        [1520, null, 1.8, 0],
        [1555, 'out', 4.2, 1],
        [1615, 'backOut', 5.25, 1],
        [1820, 'smooth', 5.3, 1],
        [2040, 'in', 4.6, 0.85],
        [2240, 'out', 1.4, 0],
        [DURATION, null, 0, 0],
    ];

    const TAP_IMPACTS = [
        { t: 765, power: 0.86 },
        { t: 960, power: 0.94 },
        { t: 1155, power: 1.02 },
        { t: 1350, power: 1.10 },
        { t: 1545, power: 1.25 },
    ];

    const ROLL_START = 1790;
    const ROLL_END = 2290;

    function rollProgress(elapsed, rig) {
        const raw = rig.clamp((elapsed - ROLL_START) / (ROLL_END - ROLL_START), 0, 1);
        return 0.22 * raw + 0.78 * rig.EASING.smooth(raw);
    }

    function rollEyeAtU(u) {
        const angle = u * Math.PI;
        const cos = Math.cos(angle);
        const sin = Math.sin(angle);
        return [
            2.45 - 0.12 * u + 0.15 * sin,
            -2.05 * cos,
            0.48 - 0.08 * u + 2.55 * sin,
            -0.44 * cos,
            0.88 - 0.02 * sin,
        ];
    }

    // Impact ticks either side of the tapping foot, which sits near x 7.6 in the leaned-back pose.
    const TAP_LINES = [[4.0, 24.4, 2.4, 23.3], [3.8, 26.9, 1.9, 27.3], [11.2, 24.4, 12.8, 23.3], [11.4, 26.9, 13.3, 27.3]];
    function renderTapLines(elapsed, colors, rig) {
        let out = '';
        for (const { t } of TAP_IMPACTS) {
            out += rig.actionLines({ lines: TAP_LINES, elapsed, start: t - 10, end: t + 170, colors, stagger: 0 });
        }
        return out;
    }

    return {
        id: 'grumpy-taptap',
        family: 'Grumpy',
        variant: 'Impatient Foot-Tap & Eye-Roll',
        order: 121,
        description: 'Leans back with impatient sideways attitude for five quick foot-taps, pops a fed-up anger vein into a wide overhead eye-roll, and holds a heavy exasperated sigh before resetting.',
        duration: DURATION,
        keyTimes: [0, 340, 570, 655, 1475, 1630, 2040, 2560, DURATION],
        render(elapsed, colors, rig) {
            if (elapsed <= 0 || elapsed >= this.duration) {
                return rig.composeSvg({ colors, clipId: 'c-' + this.id });
            }

            let [hop, shiftX, stretch, lean, tilt] = rig.trackAt(BODY_TRACK, elapsed);
            let [ear, earShift, brow, cheek, smile] = rig.trackAt(FACE_TRACK, elapsed);
            const [footLift] = rig.trackAt(FOOT_TRACK, elapsed);
            const [angerSize, angerOpacity] = rig.trackAt(ANGER_TRACK, elapsed);

            // Crisp micro-recoil through body, brow, and delayed ear on each rhythmic foot-tap strike
            for (let i = 0; i < TAP_IMPACTS.length; i++) {
                const { t, power } = TAP_IMPACTS[i];
                const dt = elapsed - t;
                if (dt >= 0 && dt < 115) {
                    const jolt = Math.sin((dt / 115) * Math.PI) * Math.exp(-dt / 48) * power;
                    hop -= 0.24 * jolt;
                    stretch -= 0.018 * jolt;
                    brow -= 0.18 * jolt;
                }
                const dtEar = elapsed - (t + 24);
                if (dtEar >= 0 && dtEar < 125) {
                    const earJolt = Math.sin((dtEar / 125) * Math.PI) * Math.exp(-dtEar / 52) * power;
                    ear -= 0.26 * earJolt;
                }
            }

            const eye = (elapsed >= ROLL_START && elapsed <= ROLL_END)
                ? rollEyeAtU(rollProgress(elapsed, rig))
                : rig.trackAt(EYE_TRACK, elapsed);

            const overlay = renderTapLines(elapsed, colors, rig) + rig.angerMarkup({
                cx: 23.6,
                cy: 7.4 - 0.35 * hop,
                size: angerSize,
                angle: -10,
                color: colors.accent,
                halo: colors.bg,
                opacity: angerOpacity,
            });

            return rig.composeSvg({
                colors,
                clipId: 'c-' + this.id,
                shadow: null,
                pose: {
                    body: { hop, shiftX, stretch, lean, tilt, pivotX: 6, pivotY: 25, baseY: 25 },
                    face: { ear, earShift, brow, cheek, smile, footLift },
                    eye,
                },
                overlay,
            });
        },
    };
});
