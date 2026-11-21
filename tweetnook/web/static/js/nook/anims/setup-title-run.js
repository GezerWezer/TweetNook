'use strict';
(function (root, factory) {
    const anim = factory();
    if (typeof module !== 'undefined' && module.exports) module.exports = anim;
    if (root) (root.NOOK_ANIMS = root.NOOK_ANIMS || {})[anim.id] = anim;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
    // Dedicated Setup crossing run: brisk 280ms bounding stride with grounded stance-to-push
    // weight transfer, organic arched foot tuck, overlapping ear lag, ground-speed-matched
    // trailing wisps and foot dust puffs, and a grounded heel-first skid recovery.
    const STRIDE = 280;
    const LOOP_START = 680;
    const LOOP_LEN = 3 * STRIDE; // 840ms: 3 exact strides, divides 280 / 420ms cleanly
    const LOOP_END = LOOP_START + LOOP_LEN; // 1520ms
    const OUT = LOOP_END;
    const DURATION = 2120; // OUT + 600ms
    const TAU = Math.PI * 2;

    // Continuous base tracks hold flat across [LOOP_START, LOOP_END] while strideEnv === 1,
    // so both loop bounds are byte-identical (seam: 0) with zero velocity corners entering or
    // leaving the loop.
    // [t, easing, hop, shiftX, stretch, lean, tilt]
    const BODY_TRACK = [
        [0, null, 0, 0, 0, 0, 0],
        // Alert perk-up and forward glance
        [105, 'out', 0.34, 0.10, 0.042, 0.20, 0.85],
        // Loaded springy crouch coiling before push-off
        [245, 'heavyIn', -0.84, -0.34, -0.142, -0.84, -3.25],
        [345, 'out', -1.04, -0.42, -0.165, -1.02, -4.0],
        [400, 'smooth', -1.06, -0.44, -0.168, -1.06, -4.1],
        // Fluid uncoil accelerating smoothly out of the crouch into the stride cadence
        [525, 'smooth', 0.28, 0.24, 0.068, 2.02, 4.85],
        [615, 'smooth', 0.08, 0.10, -0.010, 1.65, 4.00],
        [LOOP_START, 'linear', 0.08, 0.10, -0.010, 1.65, 4.00],
        [LOOP_END, 'linear', 0.08, 0.10, -0.010, 1.65, 4.00],
        // Heel-first skid: matched to strideEnv's 105ms decay for a monotonic brake entry
        [OUT + 105, 'smooth', -0.42, 0.62, -0.092, -0.92, -3.9],
        [OUT + 195, 'out', -0.44, 0.84, -0.102, -1.38, -5.8],
        [OUT + 290, 'smooth', -0.32, 0.50, -0.070, -0.80, -3.3],
        // Crisp upright recovery bounce synced to the DOM stop
        [OUT + 365, 'backOut', 0.18, -0.06, 0.030, 0.24, 1.1],
        [OUT + 485, 'smooth', -0.04, 0, -0.006, -0.03, -0.15],
        [DURATION, 'out', 0, 0, 0, 0, 0],
    ];

    // [t, easing, ear, earShift, brow, cheek, smile, footLift]
    const FACE_TRACK = [
        [0, null, 0, 0, 0, 0, 0, 0],
        [110, 'out', 0.60, -0.06, 0.14, 0.14, 2, 0.20],
        [255, 'heavyIn', 0.74, -0.26, -0.44, 0.32, -2, 0],
        [355, 'out', 0.82, -0.36, -0.54, 0.40, -4, 0],
        [410, 'smooth', 0.84, -0.38, -0.56, 0.42, -4, 0],
        [550, 'smooth', -0.40, -0.42, -0.20, 0.36, 6, 0],
        [635, 'smooth', -0.36, -0.34, -0.16, 0.34, 7, 0],
        [LOOP_START, 'linear', -0.36, -0.34, -0.16, 0.34, 7, 0],
        [LOOP_END, 'linear', -0.36, -0.34, -0.16, 0.34, 7, 0],
        [OUT + 105, 'smooth', 0.34, 0.18, 0.08, 0.48, 3, 0],
        [OUT + 200, 'out', 0.68, 0.40, 0.20, 0.56, 2, 0],
        [OUT + 295, 'smooth', 0.54, 0.28, 0.18, 0.52, 4, 0],
        [OUT + 380, 'backOut', 0.36, 0.06, 0.18, 0.46, 8, 0],
        [OUT + 495, 'smooth', -0.04, 0, -0.02, 0.06, 1, 0],
        [DURATION, 'out', 0, 0, 0, 0, 0, 0],
    ];

    // [t, easing, rise, gazeX, lift, slant, widthScale]
    const EYE_TRACK = [
        [0, null, 4.00, 0, 0, 0, 1.00],
        [110, 'out', 3.60, 0.78, 0.06, 0.08, 1.00],
        [255, 'heavyIn', 2.52, 0.94, -0.12, 0.22, 1.02],
        [355, 'out', 2.40, 0.96, -0.14, 0.24, 1.02],
        [410, 'smooth', 2.38, 0.98, -0.14, 0.24, 1.02],
        [550, 'smooth', 3.04, 0.86, 0.00, 0.16, 1.00],
        [635, 'smooth', 2.98, 0.80, 0.04, 0.12, 1.00],
        [LOOP_START, 'linear', 2.98, 0.80, 0.04, 0.12, 1.00],
        [LOOP_END, 'linear', 2.98, 0.80, 0.04, 0.12, 1.00],
        [OUT + 105, 'smooth', 3.55, 0.82, 0.08, -0.02, 1.00],
        [OUT + 195, 'out', 3.74, 0.72, 0.14, -0.08, 0.99],
        [OUT + 285, 'smooth', 3.56, 0.50, 0.10, -0.04, 0.99],
        // Crisp recovery blink finishing as Nook rebounds upright
        [OUT + 345, 'out', 0.60, 0.26, -0.06, 0, 1.03],
        [OUT + 425, 'backOut', 3.98, 0.12, 0.08, 0, 1.00],
        [OUT + 510, 'smooth', 4.00, 0.02, 0.01, 0, 1.00],
        [DURATION, 'out', 4.00, 0, 0, 0, 1.00],
    ];

    // Trailing-only air wisps matched to ~200 units/s ground speed; every period divides
    // LOOP_LEN (840ms) cleanly so loops wrap with zero jump.
    const AIR_WISPS = [
        { y: 7.8, period: 280, openPeriod: 280, offset: 0.14, len: 8.6, sw: 1.70, op: 0.38 },
        { y: 15.2, period: 420, openPeriod: 420, offset: 0.60, len: 9.2, sw: 1.55, op: 0.24 },
        { y: 22.6, period: 280, openPeriod: 280, offset: 0.48, len: 7.4, sw: 1.70, op: 0.36 },
    ];
    const OPEN_SPAN = { from: 10, to: -46 };
    const FRAMED_SPAN = { from: 22, to: -10 };

    const LAUNCH_LINES = [[4.4, 16.4, 0.8, 16.4], [4.8, 26.2, 0.8, 26.2]];
    // Placed cleanly behind and below the planted left heel so they never cross Nook's face.
    const SKID_LINES = [[7.4, 29.0, 2.2, 29.0], [5.8, 26.2, 1.8, 24.4]];

    function smoothstep(a, b, x) {
        if (x <= a) return 0;
        if (x >= b) return 1;
        const u = (x - a) / (b - a);
        return u * u * (3 - 2 * u);
    }

    function windowEnv(t, s0, s1, e0, e1) {
        return smoothstep(s0, s1, t) * (1 - smoothstep(e0, e1, t));
    }

    function renderWisp(lane, elapsed, env, color, open) {
        const period = open ? lane.openPeriod : lane.period;
        const raw = (elapsed - LOOP_START) / period + lane.offset;
        const u = raw - Math.floor(raw);
        const fade = Math.sin(u * Math.PI);
        const op = env * lane.op * fade;
        if (op <= 0.015) return '';
        const span = open ? OPEN_SPAN : FRAMED_SPAN;
        const len = lane.len * (0.48 + 0.52 * env) * (0.55 + 0.45 * fade) * (open ? 1.22 : 0.92);
        const x1 = span.from - u * (span.from - span.to);
        const x2 = x1 + len;
        const y = lane.y;
        return `<path fill="none" stroke="${color}" stroke-width="${lane.sw.toFixed(2)}" `
            + `stroke-linecap="round" opacity="${op.toFixed(3)}" d="M${x1.toFixed(2)} ${y.toFixed(2)}L${x2.toFixed(2)} ${y.toFixed(2)}"/>`;
    }

    function renderFootPuff(u, env, color, open) {
        // Brief push-off streak and trailing dust speck behind Nook's foot right after contact
        // (0.05..0.42); absent at u=0 / u=1 so the wrap seam stays exact.
        if (env <= 0.12 || u <= 0.05 || u >= 0.42) return '';
        const ku = (u - 0.05) / 0.37;
        const ease = 1 - (1 - ku) ** 3;
        const fade = Math.sin(ku * Math.PI);
        const op = 0.48 * env * fade;
        if (op <= 0.015) return '';
        const travel = open ? 11.5 : 5.4;
        const x2 = 5.4 - ease * travel;
        const len = (open ? 4.2 : 3.2) * (0.45 + 0.55 * fade);
        const y = 26.6 - 0.35 * ease;
        const speckX = x2 - len - (open ? 2.2 : 1.2) - 1.5 * ease;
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
        description: 'Perks up, coils into a springy crouch, bounds forward in a brisk elastic stride with ground-matched wisps and foot puffs, then skids heel-first to a clean stop.',
        duration: DURATION,
        keyTimes: [0, 345, 515, LOOP_START + 140, LOOP_START + 280, LOOP_START + 420, OUT + 185, OUT + 365, DURATION],
        render(elapsed, colors, rig) {
            if (elapsed <= 0 || elapsed >= this.duration) {
                return rig.composeSvg({ colors, clipId: 'c-' + this.id });
            }

            const b = rig.trackAt(BODY_TRACK, elapsed);
            const f = rig.trackAt(FACE_TRACK, elapsed);
            const e = rig.trackAt(EYE_TRACK, elapsed);

            // Freeze stride phase at OUT so braking decays smoothly from ground contact without
            // advancing into another push-off hop.
            const strideEnv = windowEnv(elapsed, 420, 620, OUT, OUT + 105);
            const phaseT = Math.min(elapsed, OUT);
            const rawPhase = (phaseT - LOOP_START) / STRIDE;
            const u = rawPhase - Math.floor(rawPhase);
            const theta = TAU * u;

            // u=0 is ground-contact cushion; u=0.22 push-off; u=0.50 buoyant hang; u=0.78 reach.
            const contact = Math.pow(0.5 + 0.5 * Math.cos(theta), 3);
            const bounce = -Math.cos(theta) - 0.24 * Math.cos(2 * theta);
            const squashStretch = -0.115 * contact + 0.072 * Math.sin(theta) * (1 - contact) + 0.018 * Math.sin(2 * theta);
            const footGate = elapsed <= OUT ? 1 : 0;
            const airU = rig.clamp((u - 0.08) / 0.82, 0, 1);
            const air = footGate * Math.pow(Math.sin(Math.PI * airU), 1.35);

            const body = {
                hop: b[0] + strideEnv * (0.46 * bounce),
                shiftX: b[1] + strideEnv * (-0.46 * Math.sin(theta - 0.15)),
                stretch: b[2] + strideEnv * squashStretch,
                lean: b[3] + strideEnv * (0.55 * Math.sin(theta - 0.25)),
                tilt: b[4] + strideEnv * (1.55 * Math.sin(theta - 0.85)),
            };

            const earTrail = -Math.sin(theta - 0.60);
            const face = {
                ear: f[0] + strideEnv * (0.42 * earTrail),
                earShift: f[1] + strideEnv * (0.20 * earTrail),
                brow: f[2] + strideEnv * (0.10 * -Math.cos(theta - 0.55)),
                cheek: f[3] + strideEnv * (0.14 * air),
                smile: f[4] + strideEnv * (1.8 * air),
                footLift: f[5] + strideEnv * (1.55 * air),
            };

            const eye = [
                e[0] + strideEnv * (0.14 * -Math.cos(theta - 0.35)),
                e[1],
                e[2] - strideEnv * (0.06 * bounce),
                e[3] + strideEnv * (0.04 * Math.sin(theta)),
                e[4],
            ];

            let underlay = '';
            let overlay = '';

            // 1. Crisp push-off ticks behind Nook as it launches out of the crouch (ends before LOOP_START).
            underlay += rig.actionLines({ lines: LAUNCH_LINES, elapsed, start: 410, end: 590, colors, opacity: 0.72, stagger: 14 });

            // 2. Level trailing air wisps and per-stride ground kick-up puff.
            const airEnv = windowEnv(elapsed, 495, 625, OUT, OUT + 100);
            if (airEnv > 0.01) {
                for (let i = 0; i < AIR_WISPS.length; i++) {
                    underlay += renderWisp(AIR_WISPS[i], elapsed, airEnv, colors.accent, colors.open);
                }
            }
            if (elapsed <= OUT) underlay += renderFootPuff(u, strideEnv, colors.accent, colors.open);

            // 3. Heel-skid friction ticks behind the planted foot during braking (starts after LOOP_END).
            overlay += rig.actionLines({ lines: SKID_LINES, elapsed, start: OUT + 55, end: OUT + 315, colors, opacity: 0.78, stagger: 16 });

            return rig.composeSvg({
                colors,
                clipId: 'c-' + this.id,
                pose: { body, face, eye },
                shadow: null,
                underlay,
                overlay,
            });
        },
    };
});
