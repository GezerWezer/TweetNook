'use strict';
(function (root, factory) {
    const node = typeof module !== 'undefined' && module.exports;
    const rig = node ? require('../rig.js') : root.NookRig;
    rig.defineAnim(factory(rig), root, node && module);
})(typeof globalThis !== 'undefined' ? globalThis : this, function (rig) {
    // Dedicated Setup crossing run: alert perk-up, fluid single-arc crouch coil, 280ms launch
    // bound aligned in phase with the 3-stride loop, organic stance-push-hang-reach stride
    // mechanics, trailing-only wisps and foot puffs, and a C2-smooth heel-skid recovery.
    const STRIDE = 280;
    const LAUNCH = 400; // LAUNCH..LOOP_START is exactly 1 STRIDE (280ms), matching u=0 -> u=1
    const LOOP_START = 680;
    const LOOP_LEN = 3 * STRIDE; // 840ms: 3 exact strides, divides 280 / 420ms cleanly
    const LOOP_END = LOOP_START + LOOP_LEN; // 1520ms
    const OUT = LOOP_END;
    const DURATION = 2120; // OUT + 600ms
    const TAU = Math.PI * 2;

    // Smooth-attack asymmetric easings (zero velocity corner at u=0 and u=1, crisp front-loaded impulse).
    const springOut = u => 1 - Math.pow(1 - Math.pow(u, 1.55), 3.0);
    const skidOut = u => 1 - Math.pow(1 - Math.pow(u, 1.50), 3.2);

    // Continuous base tracks hold flat across [LOOP_START, LOOP_END] while strideEnv === 1,
    // so both loop bounds are byte-identical (seam: 0) with C1 continuity entering and leaving.
    // [t, easing, hop, shiftX, stretch, lean, tilt]
    const BODY_TRACK = [
        [0, null, 0, 0, 0, 0, 0],
        // Snappy alert perk-up and forward glance
        [120, springOut, 0.38, 0.12, 0.048, 0.24, 1.05],
        // Fluid single-arc gather coiling onto the heel before push-off at 400ms
        [315, 'smooth', -0.96, -0.38, -0.156, -0.96, -3.75],
        [LAUNCH, 'smooth', -1.08, -0.46, -0.172, -1.12, -4.35],
        // Smooth uncoil across the first 280ms bound into steady cruise posture
        [545, springOut, 0.18, 0.14, 0.022, 1.82, 4.35],
        [645, 'smooth', 0.12, 0.08, -0.008, 1.62, 3.90],
        [LOOP_START, 'linear', 0.12, 0.08, -0.008, 1.62, 3.90],
        [LOOP_END, 'linear', 0.12, 0.08, -0.008, 1.62, 3.90],
        // Continuous heel-first skid: progressive friction bite decelerating into a cushioned lean-back
        [OUT + 195, skidOut, -0.46, 0.86, -0.106, -1.42, -5.90],
        [OUT + 260, 'smooth', -0.38, 0.68, -0.086, -1.10, -4.55],
        // Elastic upright rebound synced to the DOM stop, then calm exhale to rest
        [OUT + 395, springOut, 0.22, -0.06, 0.034, 0.24, 1.05],
        [OUT + 510, 'smooth', -0.04, 0.01, -0.007, -0.04, -0.16],
        [DURATION, 'smooth', 0, 0, 0, 0, 0],
    ];

    // [t, easing, ear, earShift, brow, cheek, smile, footLift]
    const FACE_TRACK = [
        [0, null, 0, 0, 0, 0, 0, 0],
        // Ear leads the perk-up
        [105, springOut, 0.86, -0.04, 0.18, 0.16, 2, 0.22],
        [325, 'smooth', 0.78, -0.32, -0.48, 0.34, -2, 0],
        [410, 'smooth', 0.82, -0.38, -0.54, 0.38, -3, 0],
        // Ear streams back into the slipstream as Nook bounds into cruise
        [560, 'smooth', -0.42, -0.40, -0.18, 0.36, 6, 0],
        [650, 'smooth', -0.34, -0.32, -0.14, 0.34, 6.5, 0],
        [LOOP_START, 'linear', -0.34, -0.32, -0.14, 0.34, 6.5, 0],
        [LOOP_END, 'linear', -0.34, -0.32, -0.14, 0.34, 6.5, 0],
        // Momentum whips the ear forward during the heel skid
        [OUT + 205, skidOut, 0.72, 0.42, 0.22, 0.50, 3, 0],
        [OUT + 275, 'smooth', 0.58, 0.30, 0.20, 0.48, 4, 0],
        [OUT + 410, springOut, 0.42, 0.08, 0.20, 0.44, 7.5, 0],
        [OUT + 515, 'smooth', -0.04, 0, -0.02, 0.06, 1, 0],
        [DURATION, 'smooth', 0, 0, 0, 0, 0, 0],
    ];

    // [t, easing, rise, gazeX, lift, slant, widthScale]
    const EYE_TRACK = [
        [0, null, 4.00, 0, 0, 0, 1.00],
        [115, springOut, 4.14, 0.72, 0.20, 0.08, 0.99],
        [320, 'smooth', 2.48, 0.90, 0.16, 0.22, 1.02],
        [410, 'smooth', 2.42, 0.92, 0.16, 0.24, 1.02],
        // Bright forward gaze lifted cleanly with the smiling cheek
        [555, 'smooth', 3.12, 0.78, 0.34, 0.14, 1.00],
        [645, 'smooth', 3.06, 0.74, 0.34, 0.12, 1.00],
        [LOOP_START, 'linear', 3.06, 0.74, 0.34, 0.12, 1.00],
        [LOOP_END, 'linear', 3.06, 0.74, 0.34, 0.12, 1.00],
        [OUT + 195, skidOut, 3.76, 0.68, 0.26, -0.08, 0.99],
        [OUT + 265, 'smooth', 3.48, 0.48, 0.20, -0.04, 1.00],
        // Crisp recovery blink as Nook rebounds upright
        [OUT + 335, 'smooth', 0.55, 0.28, 0.08, 0, 1.03],
        [OUT + 425, springOut, 4.08, 0.12, 0.12, 0, 0.99],
        [OUT + 515, 'smooth', 4.01, 0.02, 0.02, 0, 1.00],
        [DURATION, 'smooth', 4.00, 0, 0, 0, 1.00],
    ];

    // Trailing-only air wisps matched to ~200 units/s ground speed; every period divides
    // LOOP_LEN (840ms) cleanly so loops wrap with zero jump, and spans stay behind Nook's
    // left wall so wisps never slice across Nook's hollow interior in framed mode.
    const AIR_WISPS = [
        { y: 8.2, period: 280, openPeriod: 280, offset: 0.14, len: 8.4, sw: 1.70, op: 0.38 },
        { y: 15.6, period: 420, openPeriod: 420, offset: 0.60, len: 9.0, sw: 1.55, op: 0.25 },
        { y: 22.4, period: 280, openPeriod: 280, offset: 0.48, len: 7.2, sw: 1.70, op: 0.36 },
    ];
    const OPEN_SPAN = { from: 6.4, to: -44 };
    const FRAMED_SPAN = { from: 5.2, to: -8.6 };

    const LAUNCH_LINES = [[4.4, 15.8, 0.9, 15.8], [4.6, 23.8, 0.9, 23.8]];
    // Ground-level friction streak at the y=27 foot plane plus a crisp heel kick-up tick,
    // anchored cleanly behind the braking heel so they never paint over the foot stroke.
    const SKID_LINES = [[4.6, 27.2, 0.9, 27.2], [4.4, 25.2, 1.2, 23.4]];

    function renderWisp(lane, elapsed, env, color, open) {
        const period = open ? lane.openPeriod : lane.period;
        const raw = (elapsed - LOOP_START) / period + lane.offset;
        const u = raw - Math.floor(raw);
        const fade = Math.sin(u * Math.PI);
        const op = env * lane.op * fade;
        if (op <= 0.015) return '';
        const span = open ? OPEN_SPAN : FRAMED_SPAN;
        const len = lane.len * (0.48 + 0.52 * env) * (0.55 + 0.45 * fade) * (open ? 1.24 : 0.56);
        const x2 = span.from - u * (span.from - span.to);
        const x1 = x2 - len;
        if (!open && x2 <= 0.2) return '';
        const y = lane.y;
        return `<path fill="none" stroke="${color}" stroke-width="${lane.sw.toFixed(2)}" `
            + `stroke-linecap="round" opacity="${op.toFixed(3)}" d="M${x1.toFixed(2)} ${y.toFixed(2)}L${x2.toFixed(2)} ${y.toFixed(2)}"/>`;
    }

    function renderFootPuff(u, env, color, open) {
        // Push-off streak and trailing dust speck right after toe-off (0.08..0.44);
        // absent at u=0 / u=1 so the wrap seam stays byte-identical.
        if (env <= 0.12 || u <= 0.08 || u >= 0.44) return '';
        const ku = (u - 0.08) / 0.36;
        const ease = 1 - (1 - ku) ** 3;
        const fade = Math.sin(ku * Math.PI);
        const op = 0.48 * env * fade;
        if (op <= 0.015) return '';
        const travel = open ? 11.2 : 4.2;
        const x2 = 5.2 - ease * travel;
        const len = (open ? 4.2 : 2.6) * (0.45 + 0.55 * fade);
        const y = 26.6 - 0.35 * ease;
        const speckX = x2 - len - (open ? 2.1 : 1.0) - 1.4 * ease;
        const speckY = y - 0.85 * fade;
        return `<path fill="none" stroke="${color}" stroke-width="1.65" stroke-linecap="round" `
            + `opacity="${op.toFixed(3)}" d="M${(x2 - len).toFixed(2)} ${y.toFixed(2)}L${x2.toFixed(2)} ${y.toFixed(2)}`
            + `M${speckX.toFixed(2)} ${speckY.toFixed(2)}L${(speckX + 0.08).toFixed(2)} ${speckY.toFixed(2)}"/>`;
    }

    return {
        id: 'setup-title-run',
        family: 'Setup',
        variant: 'Title Run',
        order: 213,
        description: 'Perks up, coils into a springy crouch, bounds forward in an elastic stride with ground-matched wisps and foot puffs, then skids heel-first to a clean stop.',
        duration: DURATION,
        keyTimes: [0, 345, 515, LOOP_START + 130, LOOP_START + 280, LOOP_START + 420, OUT + 195, OUT + 395, DURATION],
        loop: [LOOP_START, LOOP_END],
        marks: { run: LOOP_START, brake: LOOP_END },
        render(elapsed, colors, rig, { open }) {
            const b = rig.trackAt(BODY_TRACK, elapsed);
            const f = rig.trackAt(FACE_TRACK, elapsed);
            const e = rig.trackAt(EYE_TRACK, elapsed);

            // Smoothly coast the stride phase to a stop over 75ms after OUT while strideEnv tapers,
            // preserving C1 velocity continuity across LOOP_END into the heel skid.
            const strideEnv = rig.windowEnv(elapsed, LAUNCH, 635, OUT, OUT + 125);
            const phaseT = elapsed <= OUT
                ? elapsed
                : OUT + 75 * (1 - Math.exp(-(elapsed - OUT) / 75));
            const rawPhase = (phaseT - LOOP_START) / STRIDE;
            const u = rawPhase - Math.floor(rawPhase);
            const theta = TAU * u;

            // Biomechanical C-infinity stride harmonics:
            // u=0.02 cushioned stance, u=0.25 explosive push-off stretch & forward surge,
            // u=0.48 buoyant hang, u=0.84 pre-contact reach (never pre-squashing in mid-air).
            const stance = Math.pow(0.5 + 0.5 * Math.cos(theta - 0.16), 4);
            const push = Math.pow(0.5 + 0.5 * Math.cos(theta - 1.65), 3);
            const reach = Math.pow(0.5 + 0.5 * Math.cos(theta - 5.25), 4);
            const bounce = -Math.cos(theta) - 0.20 * Math.cos(2 * theta) + 0.08 * Math.sin(theta);
            const squashStretch = -0.138 * stance + 0.094 * push + 0.026 * reach;

            // Asymmetric foot tuck: grounded flat across u in [0.93..1.0, 0.0..0.10], snaps up
            // briskly on toe-off (peaking near u=0.41), then extends down early to meet the floor.
            const footGate = 1 - rig.smoothstep(OUT, OUT + 45, elapsed);
            const airU = rig.clamp((u - 0.10) / 0.83, 0, 1);
            const skewedAir = Math.pow(airU, 0.76);
            const air = footGate * Math.pow(Math.sin(Math.PI * skewedAir), 1.55);

            const body = {
                hop: b[0] + strideEnv * (0.50 * bounce),
                shiftX: b[1] + strideEnv * (0.42 * Math.sin(theta - 0.35)),
                stretch: b[2] + strideEnv * squashStretch,
                lean: b[3] + strideEnv * (0.58 * Math.sin(theta - 0.22)),
                tilt: b[4] + strideEnv * (1.65 * Math.sin(theta - 0.72)),
            };

            // Ear lags vertical motion by ~45ms so it whips down on push-off and floats over the crest.
            const earTrail = -Math.sin(theta - 0.95) - 0.22 * Math.sin(2 * theta - 1.2);
            const face = {
                ear: f[0] + strideEnv * (0.46 * earTrail),
                earShift: f[1] + strideEnv * (0.22 * earTrail),
                brow: f[2] + strideEnv * (0.12 * -Math.cos(theta - 0.65)),
                cheek: f[3] + strideEnv * (0.14 * air),
                smile: f[4] + strideEnv * (1.8 * air),
                footLift: f[5] + strideEnv * (1.72 * air),
            };

            // Stabilized horizon gaze with gentle counter-bob.
            const eye = [
                e[0] + strideEnv * (0.14 * -Math.cos(theta - 0.40)),
                e[1],
                e[2] - strideEnv * (0.07 * bounce),
                e[3] + strideEnv * (0.04 * Math.sin(theta - 0.20)),
                e[4],
            ];

            let underlay = '';
            let overlay = '';

            // 1. Crisp push-off ticks behind Nook as it launches out of the crouch (ends before LOOP_START).
            underlay += rig.actionLines({ lines: LAUNCH_LINES, elapsed, start: 405, end: 585, colors, opacity: 0.74, stagger: 14 });

            // 2. Trailing air wisps and per-stride ground kick-up puff.
            const airEnv = rig.windowEnv(elapsed, 485, 625, OUT, OUT + 105);
            if (airEnv > 0.01) {
                for (let i = 0; i < AIR_WISPS.length; i++) {
                    underlay += renderWisp(AIR_WISPS[i], elapsed, airEnv, colors.accent, open);
                }
            }
            if (elapsed <= OUT) underlay += renderFootPuff(u, strideEnv, colors.accent, open);

            // 3. Heel-skid friction ticks behind the planted foot during braking (starts after LOOP_END).
            underlay += rig.actionLines({ lines: SKID_LINES, elapsed, start: OUT + 40, end: OUT + 305, colors, opacity: 0.82, stagger: 16 });

            return rig.composeSvg({
                colors,
                pose: { body, face, eye },
                shadow: null,
                underlay,
                overlay,
            });
        },
    };
});
