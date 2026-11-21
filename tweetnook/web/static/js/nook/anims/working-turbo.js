'use strict';
(function (root, factory) {
    const anim = factory();
    if (typeof module !== 'undefined' && module.exports) module.exports = anim;
    if (root) (root.NOOK_ANIMS = root.NOOK_ANIMS || {})[anim.id] = anim;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
    const DURATION = 2800;
    const LOOP_START = 950;
    const LOOP_END = 1790;
    const STRIDE_PERIOD = 210; // 4 exact strides across the 840ms loop

    // [t, easing, hop, shiftX, stretch, lean, tilt]
    const BODY_TRACK = [
        [0, 'smooth', 0, 0, 0, 0, 0],
        // Tall, poised inhale & brief gravity hang before dropping
        [185, 'out', 0.62, 0.14, 0.080, 0.22, 0.9],
        [235, 'smooth', 0.64, 0.12, 0.082, 0.16, 0.6],
        // Heavy gravity drop slamming onto the floor
        [385, 'heavyIn', -0.86, -0.34, -0.150, -1.08, -3.6],
        // Deep weighted follow-through compression absorbing the mass
        [570, 'out', -1.24, -0.44, -0.220, -1.48, -5.0],
        // Rock-solid loaded hold at peak compression before detonation
        [710, 'smooth', -1.28, -0.46, -0.226, -1.52, -5.1],
        // Explosive launch lunge
        [800, 'snap', 0.58, 0.72, -0.055, 3.25, 8.2],
        // Settle cleanly into steady overdrive loop [950..1790]
        [LOOP_START, 'smooth', 0.14, 0.44, -0.095, 3.05, 7.8],
        [LOOP_END, 'linear', 0.14, 0.44, -0.095, 3.05, 7.8],
        // Slight, controlled heel skid to a stop
        [1865, 'in', 0.08, 0.66, -0.080, 2.45, 6.2],
        [1955, 'out', -0.06, 1.02, 0.010, -0.85, -3.8],
        [2035, 'out', -0.26, 1.08, -0.055, -1.18, -5.2],
        [2180, 'smooth', -0.24, 0.64, -0.050, -0.68, -3.0],
        // Recovery blink & proud nod
        [2275, 'in', -0.14, 0.22, -0.028, -0.18, -0.7],
        [2390, 'backOut', 0.56, -0.05, 0.062, 0.40, 1.7],
        [2540, 'smooth', -0.12, 0.02, -0.018, 0.18, 0.7],
        [2675, 'smooth', 0.02, 0, 0.005, -0.03, -0.1],
        [DURATION, 'out', 0, 0, 0, 0, 0],
    ];

    // [t, easing, ear, earShift, brow, cheek, smile, footLift]
    const FACE_TRACK = [
        [0, 'smooth', 0, 0, 0, 0, 0, 0],
        [185, 'out', 0.72, -0.12, -0.28, 0.16, -3, 0.55],
        [235, 'smooth', 0.74, -0.15, -0.34, 0.18, -4, 0.58],
        // Foot plants flat on impact while ear & brow compress down
        [385, 'heavyIn', 0.80, -0.38, -0.92, 0.48, -9, 0.0],
        [570, 'out', 1.02, -0.62, -1.24, 0.66, -12, 0.0],
        [710, 'smooth', 1.06, -0.66, -1.28, 0.68, -13, 0.0],
        // Ear whips straight back into the slipstream on launch
        [800, 'snap', -1.36, -1.06, -1.28, 0.68, 5, 0.28],
        [LOOP_START, 'smooth', -1.44, -1.14, -1.32, 0.72, 8, 0],
        [LOOP_END, 'linear', -1.44, -1.14, -1.32, 0.72, 8, 0],
        // Composed slight skid follow-through
        [1865, 'in', -1.12, -0.84, -1.08, 0.70, 6, 0],
        [1960, 'out', 0.22, 0.16, 0.10, 0.74, 0, 0],
        [2045, 'out', 0.58, 0.42, 0.28, 0.78, -2, 0],
        [2190, 'smooth', 0.40, 0.24, 0.16, 0.72, 2, 0],
        [2280, 'in', 0.34, 0.12, 0.14, 0.72, 6, 0.10],
        [2390, 'backOut', 0.84, 0.18, 0.44, 0.76, 12, 0.28],
        [2545, 'smooth', 0.32, 0.08, 0.16, 0.54, 7, 0],
        [2680, 'smooth', -0.05, -0.02, -0.03, 0.10, 1, 0],
        [DURATION, 'out', 0, 0, 0, 0, 0, 0],
    ];

    // [t, easing, rise, gazeX, lift, slant, widthScale]
    const EYE_TRACK = [
        [0, 'smooth', 4.00, 0.00, 0.00, 0.00, 1.00],
        [185, 'out', 2.55, 0.62, -0.10, 0.22, 1.02],
        [235, 'smooth', 2.45, 0.68, -0.12, 0.24, 1.02],
        [385, 'heavyIn', 1.78, 0.96, -0.24, 0.38, 1.02],
        [570, 'out', 1.42, 1.14, -0.22, 0.44, 1.02],
        [710, 'smooth', 1.36, 1.18, -0.24, 0.46, 1.02],
        [800, 'snap', 1.82, 1.24, -0.06, 0.46, 1.00],
        [LOOP_START, 'smooth', 1.76, 1.24, -0.06, 0.46, 1.00],
        [LOOP_END, 'linear', 1.76, 1.24, -0.06, 0.46, 1.00],
        [1865, 'in', 2.05, 1.12, -0.04, 0.34, 1.00],
        [1955, 'out', 3.45, 0.84, 0.12, -0.08, 0.98],
        [2035, 'out', 3.85, 0.72, 0.16, -0.12, 0.97],
        [2170, 'in', 3.60, 0.56, 0.10, -0.06, 0.99],
        [2245, 'out', 0.42, 0.40, -0.10, 0.00, 1.03],
        [2320, 'out', 3.55, 0.36, 0.16, -0.06, 1.00],
        [2390, 'backOut', 4.22, 0.30, 0.24, -0.06, 0.98],
        [2545, 'smooth', 3.60, 0.18, 0.28, 0.02, 1.00],
        [2680, 'smooth', 3.98, 0.03, 0.02, 0.00, 1.00],
        [DURATION, 'out', 4.00, 0.00, 0.00, 0.00, 1.00],
    ];

    // Multi-lane speed lines matching the old version's rushing speed-tunnel feel.
    // Every lane period divides the 840ms loop (105, 120, 140, 168) so the loop
    // wraps seamlessly with zero jump. Lanes in each tier batch into one <path>
    // so peak SVG element count stays well under 12 while streaks enter/exit off-tile.
    const UNDERLAY_FAINT_LANES = [
        { y: 8.6, period: 120, offset: 0.46, len: 12.2, dual: true },
        { y: 13.2, period: 140, offset: 0.22, len: 10.8, dual: false },
        { y: 18.0, period: 120, offset: 0.71, len: 13.0, dual: true },
    ];
    const UNDERLAY_BOLD_LANES = [
        { y: 4.5, period: 140, offset: 0.08, len: 10.6, dual: false },
        { y: 22.8, period: 168, offset: 0.34, len: 11.4, dual: false },
        { y: 27.3, period: 120, offset: 0.85, len: 12.0, dual: true },
    ];
    // When the host draws Nook without its frame (colors.open), the streaks have room to come in
    // from further ahead and trail further behind; the host fades them out at both ends. They
    // travel further in each pass, so their periods lengthen to keep the speed, still dividing the loop.
    const OPEN_SPAN = { from: 46, to: -68, period: { 105: 168, 120: 210, 140: 280, 168: 280 } };
    const OVERLAY_LANES = [
        { y: 5.4, period: 105, offset: 0.16, len: 10.5, dual: false },
        { y: 23.6, period: 105, offset: 0.61, len: 11.5, dual: false },
        { y: 27.1, period: 105, offset: 0.37, len: 9.5, dual: false },
    ];

    // Ground-impact ticks as the heavy drop lands, horizontal launch burst streaks off Nook's back,
    // and clean non-overlapping skid marks beneath/ahead of the braking heel.
    const PLANT_LINES = [[8.8, 29.2, 11.8, 29.5], [22.8, 28.8, 25.4, 29.4]];
    const LAUNCH_LINES = [[7.4, 6.8, 1.4, 6.8], [5.8, 16.4, 0.8, 16.4], [6.8, 24.4, 1.8, 24.4]];
    const SKID_LINES = [[8.6, 29.55, 4.6, 29.55], [10.8, 26.8, 13.3, 25.1]];

    function smoothstep(a, b, x) {
        if (x <= a) return 0;
        if (x >= b) return 1;
        const u = (x - a) / (b - a);
        return u * u * (3 - 2 * u);
    }

    function windowEnv(t, s0, s1, e0, e1) {
        return smoothstep(s0, s1, t) * (1 - smoothstep(e0, e1, t));
    }

    function renderLaneTier(lanes, elapsed, env, color, sw, baseOp, open) {
        const op = env * baseOp;
        if (op <= 0.015) return '';
        let d = '';
        for (let i = 0; i < lanes.length; i++) {
            const lane = lanes[i];
            const passes = lane.dual ? 2 : 1;
            for (let p = 0; p < passes; p++) {
                const period = open ? OPEN_SPAN.period[lane.period] : lane.period;
                const raw = (elapsed - LOOP_START) / period + lane.offset + p * 0.5;
                const u = raw - Math.floor(raw);
                const arch = Math.sin(u * Math.PI);
                const len = lane.len * (0.50 + 0.50 * env) * (0.68 + 0.45 * arch) * (open ? 1.5 : 1);
                // Streaks start beyond x=32 (off right edge) and exit past x=0 (off left edge)
                // so clip-path handles entry/exit smoothly and segment count stays constant.
                const x1 = open ? OPEN_SPAN.from - u * (OPEN_SPAN.from - OPEN_SPAN.to) : 34.2 - u * 48.8;
                const x2 = x1 + len;
                d += `M${x1.toFixed(2)} ${lane.y.toFixed(2)}L${x2.toFixed(2)} ${lane.y.toFixed(2)}`;
            }
        }
        return `<path fill="none" stroke="${color}" stroke-width="${sw.toFixed(2)}" `
            + `stroke-linecap="round" opacity="${op.toFixed(3)}" d="${d}"/>`;
    }

    function fourPointStarMarkup(cx, cy, size, angle, color, opacity) {
        if (opacity <= 0.01 || size <= 0.05) return '';
        const s = size.toFixed(2);
        const tr = `translate(${cx.toFixed(2)} ${cy.toFixed(2)}) rotate(${angle.toFixed(2)})`;
        const d = `M0 -${s}Q0 0 ${s} 0Q0 0 0 ${s}Q0 0 -${s} 0Q0 0 0 -${s}Z`;
        return `<path fill="${color}" stroke="${color}" stroke-width="1.20" stroke-linecap="round" `
            + `stroke-linejoin="round" opacity="${opacity.toFixed(3)}" transform="${tr}" d="${d}"/>`;
    }

    return {
        id: 'working-turbo',
        family: 'Working',
        variant: 'Hyper-Focus Overdrive',
        order: 112,
        description: 'Rises and slams into a heavy crouched drop before exploding through layered streaking speed-lines, then eases into a slight heel skid, proud nod, and finish ping.',
        duration: DURATION,
        keyTimes: [0, 210, 570, 825, 1160, 1580, 2035, 2390, DURATION],
        render(elapsed, colors, rig) {
            if (elapsed <= 0 || elapsed >= this.duration) {
                return rig.composeSvg({ colors, clipId: 'c-' + this.id });
            }

            const b = rig.trackAt(BODY_TRACK, elapsed);
            const f = rig.trackAt(FACE_TRACK, elapsed);
            const e = rig.trackAt(EYE_TRACK, elapsed);

            // Pumping overdrive stride harmonics (210ms/stride, 4 exact cycles across [950..1790]).
            const sprintEnv = windowEnv(elapsed, 760, 865, 1810, 1915);
            const theta = ((elapsed - LOOP_START) / STRIDE_PERIOD) * Math.PI * 2;

            const hop = b[0] + sprintEnv * (0.86 * Math.sin(theta) + 0.15 * Math.sin(2 * theta - 0.6));
            const shiftX = b[1] + sprintEnv * (0.32 * Math.sin(theta + 0.85));
            const stretch = b[2] + sprintEnv * (0.050 * Math.sin(theta + 0.35) - 0.014);
            const lean = b[3] + sprintEnv * (0.30 * Math.sin(theta - 0.45));
            const tilt = b[4] + sprintEnv * (1.20 * Math.sin(theta - 0.60));

            const ear = f[0] + sprintEnv * (0.36 * Math.sin(theta - 1.05));
            const earShift = f[1] + sprintEnv * (0.22 * Math.sin(theta - 1.05));
            const brow = f[2] + sprintEnv * (0.14 * Math.sin(theta));
            const cheek = f[3] + sprintEnv * (0.12 * Math.sin(theta - 0.3));
            const smile = f[4];
            const footLift = f[5] + sprintEnv * Math.max(0, 1.85 * Math.sin(theta + 0.15));

            // Laser-stabilized gaze counteracts sprint bob for hyper-focus intensity.
            const eye = [
                e[0],
                e[1],
                e[2] - sprintEnv * 0.12 * Math.sin(theta),
                e[3] + sprintEnv * 0.04 * Math.sin(theta),
                e[4],
            ];

            let underlay = '';
            let overlay = '';

            // 1. Heavy drop ground-plant impact ticks (375..555ms).
            overlay += rig.actionLines({ lines: PLANT_LINES, elapsed, start: 375, end: 555, colors, opacity: 0.85, stagger: 12 });

            // 2. Sonic launch slipstream ring & horizontal burst streaks (710..940ms, ends before LOOP_START).
            if (elapsed > 710 && elapsed < 940) {
                const u = (elapsed - 710) / 230;
                const ease = rig.EASING.out(u);
                const ringOp = Math.pow(1 - u, 0.72) * 0.88;
                underlay += rig.eyeRingMarkup({
                    cx: 12.4 - ease * 8.6,
                    cy: 16.4,
                    rx: 2.1 + ease * 1.1,
                    ry: 4.8 + ease * 6.4,
                    strokeWidth: 2.65 - ease * 1.35,
                    filled: false,
                    color: colors.accent,
                    opacity: ringOp,
                });
            }
            overlay += rig.actionLines({ lines: LAUNCH_LINES, elapsed, start: 710, end: 935, colors, opacity: 0.92, stagger: 12 });

            // 3. Multi-lane horizontal speed-lines & attached slipstream wake (715..1935ms).
            const speedEnv = windowEnv(elapsed, 715, 815, 1820, 1935);
            if (speedEnv > 0.01) {
                underlay += renderLaneTier(UNDERLAY_FAINT_LANES, elapsed, speedEnv, colors.accent, 1.80, 0.34, colors.open);
                underlay += renderLaneTier(UNDERLAY_BOLD_LANES, elapsed, speedEnv, colors.accent, 1.95, 0.62, colors.open);
                overlay += renderLaneTier(OVERLAY_LANES, elapsed, speedEnv, colors.accent, 1.90, 0.82, colors.open);

                // Attached aerodynamic slipstream wakes trailing off the ear and heel.
                // 1.5 * theta completes 6 exact integer cycles across the 4-stride loop.
                const wakePulse = 0.5 + 0.5 * Math.sin(theta * 1.5);
                const topLen = 3.8 + 2.4 * wakePulse;
                const botLen = 4.2 + 2.6 * (1 - wakePulse);
                const earX = 8.2 + shiftX + lean * 0.55;
                const earY = 8.2 - hop * 0.7;
                const heelX = 5.4 + shiftX;
                const wakeOp = (0.50 * speedEnv).toFixed(3);
                underlay += `<path fill="none" stroke="${colors.accent}" stroke-width="1.85" stroke-linecap="round" `
                    + `opacity="${wakeOp}" d="M${(earX - topLen).toFixed(2)} ${earY.toFixed(2)}L${earX.toFixed(2)} ${earY.toFixed(2)}`
                    + `M${(heelX - botLen).toFixed(2)} 24.60L${heelX.toFixed(2)} 24.60"/>`;
            }

            // 4. Slight, crisp heel skid streak & light friction flick (1890..2175ms),
            // positioned cleanly outside the foot stroke with no overlap.
            overlay += rig.actionLines({ lines: SKID_LINES, elapsed, start: 1890, end: 2175, colors, opacity: 0.86, stagger: 16 });

            // 5. Crisp finish sparkle ping & companion glint (2290..2680ms).
            if (elapsed > 2290 && elapsed < 2680) {
                if (elapsed < 2490) {
                    const ru = (elapsed - 2290) / 200;
                    const r = 0.9 + rig.EASING.out(ru) * 3.1;
                    const rOp = (1 - ru) * 0.62;
                    overlay += rig.eyeRingMarkup({
                        cx: 26.8, cy: 6.4, rx: r, ry: r, strokeWidth: 1.6,
                        filled: false, color: colors.accent, opacity: rOp,
                    });
                }

                const su = (elapsed - 2290) / 340;
                if (su > 0 && su < 1) {
                    const pop = su < 0.34
                        ? rig.EASING.backOut(su / 0.34)
                        : 1 - smoothstep(0.34, 1.0, su);
                    const sOp = rig.clamp(su < 0.2 ? su / 0.2 : 1 - smoothstep(0.50, 1.0, su), 0, 1);
                    const angle = -16 + su * 46;
                    overlay += fourPointStarMarkup(26.8, 6.4, 2.85 * Math.max(0, pop), angle, colors.accent, sOp);
                }

                const tu = (elapsed - 2355) / 290;
                if (tu > 0 && tu < 1) {
                    const tPop = Math.sin(tu * Math.PI);
                    overlay += rig.sparkleMarkup({
                        cx: 21.8, cy: 4.3, size: 1.65 * tPop, angle: 18 + tu * 32,
                        strokeWidth: 1.8, color: colors.accent, opacity: 0.85 * tPop,
                    });
                }
            }

            return rig.composeSvg({
                colors,
                clipId: 'c-' + this.id,
                pose: {
                    body: { hop, shiftX, stretch, lean, tilt },
                    face: { ear, earShift, brow, cheek, smile, footLift },
                    eye,
                },
                shadow: null,
                underlay,
                overlay,
            });
        },
    };
});
