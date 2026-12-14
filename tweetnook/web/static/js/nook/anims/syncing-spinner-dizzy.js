'use strict';
(function (root, factory) {
    const node = typeof module !== 'undefined' && module.exports;
    const rig = node ? require('../rig.js') : root.NookRig;
    rig.defineAnim(factory(rig), root, node && module);
})(typeof globalThis !== 'undefined' ? globalThis : this, function (rig) {
    // Shares the exact build-up enter (0..710ms) and 2-revolution loop (710..2350ms, seam=0)
    // with syncing-spinner, then over-spins into a grounded dizzy wobble, head-shake and blink.
    const SPIN_OMEGA = 360 / 820;
    const PERIOD = 820;
    const ENTER_COIL = 205;
    const ENTER_HOLD = 60;
    const ENTER_SURGE = 445;
    const ENTER_LAUNCH = ENTER_COIL + ENTER_HOLD;
    const LOOP_START = ENTER_LAUNCH + ENTER_SURGE; // 710
    const LOOP_END = LOOP_START + PERIOD * 2;      // 2350
    const COIL_DEG = -20;

    function spinUpDelta(u, dur) {
        const u2 = u * u, u3 = u2 * u, u4 = u3 * u, u5 = u4 * u;
        return SPIN_OMEGA * dur * ((u3 - .5 * u4) + 10.5 * (u3 / 3 - .5 * u4 + .2 * u5));
    }
    function spinDownDelta(s, dur) {
        const s3 = s * s * s;
        return SPIN_OMEGA * dur * (s - s3 + .5 * s3 * s);
    }

    const ENTER_END_DEG = COIL_DEG + spinUpDelta(1, ENTER_SURGE);
    const LOOP_BASE_DEG = ((ENTER_END_DEG % 360) + 360) % 360;
    const OVERSHOOT_DEG = 19.5;
    const DIZZY_PIVOT_Y = 20.5;
    const SHAKE_START = 1440;
    const DIZZY_DURATION = 2280;

    const TOTAL_EXIT_ARC = (360 - LOOP_BASE_DEG) + OVERSHOOT_DEG;
    const DECEL_ARC = 135;
    const COAST_ARC = Math.max(0, TOTAL_EXIT_ARC - DECEL_ARC);
    const COAST_DUR = COAST_ARC / SPIN_OMEGA;
    const DECEL_DUR = (2 * (TOTAL_EXIT_ARC - COAST_ARC)) / SPIN_OMEGA;
    const WOBBLE_START = LOOP_END + COAST_DUR + DECEL_DUR;
    const DURATION = Math.round(WOBBLE_START + DIZZY_DURATION);

    // [tMs, easing, hop, shiftX, stretch, lean, tilt]
    const DIZZY_BODY = [
        [0, null, -.58, .25, -.052, .72, OVERSHOOT_DEG],
        [155, 'out', -.66, .3, -.058, .8, 20.2],
        [305, 'in', .36, -.1, .028, -.15, -1.5],
        [475, 'out', -.78, -.25, -.072, -.82, -15.5],
        [635, 'smooth', -.62, -.22, -.055, -.74, -14.8],
        [820, 'smooth', .12, .05, .008, .1, 1.2],
        [985, 'out', -.46, .15, -.04, .52, 9.6],
        [1245, 'smooth', -.3, -.08, -.026, -.28, -4.6],
        [1365, 'smooth', -.56, 0, -.05, -.05, 0],
        [1440, 'in', -.78, 0, -.068, .04, 0],
        [1510, 'snap', -.48, .35, -.042, 1.22, 8.6],
        [1580, 'snap', -.48, -.35, -.042, -1.22, -8.6],
        [1645, 'snap', -.34, .22, -.03, .84, 5.6],
        [1705, 'snap', -.2, -.12, -.018, -.5, -3.2],
        [1765, 'out', -.1, .03, -.01, .12, .8],
        [1895, 'snap', .65, 0, .05, 0, -.4],
        [2045, 'smooth', -.16, 0, -.016, 0, 0],
        [2170, 'out', .14, 0, .012, 0, 0],
        [DIZZY_DURATION, 'smooth', 0, 0, 0, 0, 0],
    ];
    // [tMs, easing, rise, gazeX, lift, slant, widthScale]
    const DIZZY_EYE = [
        [0, null, 1.85, 0, 0, .85, 1.02],
        [155, 'out', 1.45, 0, 0, .95, 1.04],
        [315, 'snap', 3.55, 0, .25, -.35, .96],
        [490, 'in', 1.35, 0, -.15, -.95, 1.05],
        [670, 'smooth', 2.05, 0, 0, -.65, 1.02],
        [990, 'smooth', 1.55, 0, -.15, .55, 1.04],
        [1250, 'smooth', 1.15, 0, -.25, -.3, 1.05],
        [1365, 'smooth', .7, 0, -.3, -.1, 1.06],
        [1445, 'in', -.75, 0, -.12, 0, 1.08],
        [1745, null, -.75, 0, -.1, 0, 1.07],
        [1890, 'snap', 4.75, 0, .35, 0, .93],
        [1985, null, 4.55, 0, .25, 0, .95],
        [2055, 'in', -.45, 0, 0, 0, 1.05],
        [2105, null, -.45, 0, 0, 0, 1.05],
        [2195, 'snap', 4.25, 0, .15, 0, .98],
        [DIZZY_DURATION, 'out', 4, 0, 0, 0, 1],
    ];
    // [tMs, easing, ear, cheek, smile]
    const DIZZY_FACE = [
        [0, null, -.9, -.5, -6.5],
        [185, 'out', -1.2, -.72, -9],
        [350, 'snap', .55, -.18, -3],
        [525, 'out', -1.1, -.68, -8.5],
        [710, 'smooth', -.82, -.52, -6.5],
        [1025, 'smooth', -.62, -.38, -5],
        [1265, 'smooth', -.48, -.32, -4],
        [1440, 'in', -.95, -.48, -6],
        [1540, 'snap', .68, -.2, -2],
        [1610, 'snap', -.68, -.25, -3],
        [1675, 'snap', .5, -.1, -1],
        [1740, 'snap', -.32, -.1, -1],
        [1915, 'snap', 1.35, .72, 6],
        [2075, 'smooth', .55, .35, 3],
        [DIZZY_DURATION, 'smooth', 0, 0, 0],
    ];

    function vertigoAt(tw, rig) {
        if (tw >= SHAKE_START) return { gazeX: 0, lift: 0, slant: 0 };
        const fade = 1 - rig.EASING.smooth(rig.clamp((tw - 1020) / (SHAKE_START - 1020), 0, 1));
        const env = Math.exp(-tw / 1150) * fade;
        const phase = -.35 + tw * .0061;
        return {
            gazeX: 1.75 * env * Math.cos(phase),
            lift: -.92 * env * Math.sin(phase),
            slant: .25 * env * Math.cos(phase + .8),
        };
    }

    return {
        id: 'syncing-spinner-dizzy',
        family: 'Syncing',
        variant: 'Loading Spinner (Dizzy Exit)',
        order: 55,
        description: 'Launches into the same dot-in-ring spinner loop, then over-spins off balance into a grounded dizzy teeter-totter with swimming eyes before shaking it off upright.',
        duration: DURATION,
        // keyTimes[3] = 3340ms shows the signature unbalanced right-tip dizzy pose.
        keyTimes: [0, 205, 939, 3340, 3665, 4180, 4730, 5090, DURATION],
        loop: [LOOP_START, LOOP_END],
        marks: { spin: LOOP_START, exit: LOOP_END },
        render(elapsed, colors, rig) {
            const { clamp, lerp, EASING, SPINNER_METRICS } = rig;
            const gapMid = SPINNER_METRICS.gapMidRad;

            let body = { hop: 0, shiftX: 0, stretch: 0, lean: 0, tilt: 0, pivotX: 16, pivotY: 16 };
            let face = { ear: 0, cheek: 0, smile: 0, spinMorph: 0, spinScale: 1 };
            let eye = [4, 0, 0, 0, 1];
            let dotMorph = 0;
            let dotOffset = [0, 0];

            if (elapsed < ENTER_COIL) {
                const p = EASING.smooth(elapsed / ENTER_COIL);
                body = { hop: -1.15 * p, shiftX: -.65 * p, stretch: -.095 * p, lean: -1.35 * p, tilt: COIL_DEG * p, pivotX: 16, pivotY: 16 };
                face = { ear: -1.25 * p, cheek: -.45 * p, smile: -6.5 * p, spinMorph: 0, spinScale: 1 };
                eye = [lerp(4, 1.4, p), -.85 * p, -.35 * p, -.5 * p, lerp(1, 1.07, p)];
            } else if (elapsed < ENTER_LAUNCH) {
                const hp = (elapsed - ENTER_COIL) / ENTER_HOLD;
                const env = Math.sin(hp * Math.PI);
                const buzz = env * Math.sin(hp * Math.PI * 3);
                const ease = EASING.smooth(hp);
                body = { hop: -1.15 - .14 * env, shiftX: -.65 - .08 * buzz, stretch: -.095 - .012 * env, lean: -1.35, tilt: COIL_DEG + buzz * .85, pivotX: 16, pivotY: 16 };
                face = { ear: -1.25 - .1 * env, cheek: -.45, smile: -6.5, spinMorph: 0, spinScale: 1 };
                eye = [lerp(1.4, 1.15, ease), lerp(-.85, -.35, ease), -.35, lerp(-.5, -.45, ease), lerp(1.07, 1.08, ease)];
            } else if (elapsed < LOOP_START) {
                const u = clamp((elapsed - ENTER_LAUNCH) / ENTER_SURGE, 0, 1);
                const uncoil = 1 - EASING.out(clamp(u / .42, 0, 1));
                const kick = u < .52 ? Math.sin((u / .52) * Math.PI) * (1 - u * .5) : 0;
                const ringPulse = u > .44 && u < .98 ? Math.sin(((u - .44) / .54) * Math.PI) * .046 : 0;
                const dotKick = u > .54 && u < .98 ? Math.sin(((u - .54) / .44) * Math.PI) * .78 : 0;
                const eyeOpen = EASING.snap(clamp(u / .22, 0, 1));
                body = {
                    hop: -1.15 * uncoil + .72 * kick,
                    shiftX: -.65 * uncoil + .35 * kick,
                    stretch: -.095 * uncoil + .075 * kick,
                    lean: -1.35 * uncoil + .95 * kick,
                    tilt: COIL_DEG + spinUpDelta(u, ENTER_SURGE),
                    pivotX: 16,
                    pivotY: 16,
                };
                face = {
                    ear: -1.25 * uncoil + .75 * kick,
                    cheek: -.45 * uncoil + .2 * kick,
                    smile: -6.5 * uncoil + 3 * kick,
                    spinMorph: EASING.snap(clamp((u - .04) / .76, 0, 1)),
                    spinScale: 1 + ringPulse,
                };
                eye = [lerp(1.15, 4.15, eyeOpen), -.35 * uncoil, -.35 * uncoil + .28 * kick, -.45 * uncoil, lerp(1.08, .98, eyeOpen)];
                dotMorph = EASING.smooth(clamp((u - .09) / .73, 0, 1));
                dotOffset = [Math.cos(gapMid) * dotKick, Math.sin(gapMid) * dotKick];
            } else if (elapsed <= LOOP_END) {
                const phaseMs = (elapsed - LOOP_START) % PERIOD;
                const angle = (LOOP_BASE_DEG + phaseMs * SPIN_OMEGA) % 360;
                body = { hop: 0, shiftX: 0, stretch: 0, lean: 0, tilt: angle, pivotX: 16, pivotY: 16 };
                face = { ear: 0, cheek: 0, smile: 0, spinMorph: 1, spinScale: 1 };
                dotMorph = 1;
            } else if (elapsed < LOOP_END + COAST_DUR) {
                const angle = LOOP_BASE_DEG + (elapsed - LOOP_END) * SPIN_OMEGA;
                body = { hop: 0, shiftX: 0, stretch: 0, lean: 0, tilt: angle, pivotX: 16, pivotY: 16 };
                face = { ear: 0, cheek: 0, smile: 0, spinMorph: 1, spinScale: 1 };
                dotMorph = 1;
            } else if (elapsed < WOBBLE_START) {
                const s = (elapsed - LOOP_END - COAST_DUR) / DECEL_DUR;
                const d = EASING.smooth(clamp((s - .45) / .55, 0, 1));
                const v0 = vertigoAt(0, rig);
                const [h0, sx0, st0, l0] = DIZZY_BODY[0].slice(2);
                const [r0, gx0, lf0, sl0, ws0] = DIZZY_EYE[0].slice(2);
                const [e0, ch0, sm0] = DIZZY_FACE[0].slice(2);
                const sling = Math.sin(clamp((s - .16) / .78, 0, 1) * Math.PI);
                body = {
                    hop: h0 * d,
                    shiftX: sx0 * d,
                    stretch: st0 * d,
                    lean: l0 * d,
                    tilt: LOOP_BASE_DEG + COAST_ARC + spinDownDelta(s, DECEL_DUR),
                    pivotX: 16,
                    pivotY: lerp(16, DIZZY_PIVOT_Y, EASING.smooth(clamp((s - .38) / .56, 0, 1))),
                };
                face = {
                    ear: e0 * d,
                    cheek: ch0 * d,
                    smile: sm0 * d,
                    spinMorph: 1 - EASING.smooth(clamp(s / .72, 0, 1)),
                    spinScale: 1,
                };
                eye = [lerp(4, r0, d), (gx0 + v0.gazeX) * d, (lf0 + v0.lift) * d, (sl0 + v0.slant) * d, lerp(1, ws0, d)];
                dotMorph = 1 - EASING.smooth(clamp((s - .14) / .82, 0, 1));
                dotOffset = [sling * .9, -sling * .5];
            } else {
                const tw = clamp(elapsed - WOBBLE_START, 0, DIZZY_DURATION);
                const [hop, shiftX, stretch, lean, tilt] = rig.trackAt(DIZZY_BODY, tw) || [0, 0, 0, 0, 0];
                const [rise, gazeX, lift, slant, widthScale] = rig.trackAt(DIZZY_EYE, tw) || [4, 0, 0, 0, 1];
                const [ear, cheek, smile] = rig.trackAt(DIZZY_FACE, tw) || [0, 0, 0];
                const v = vertigoAt(tw, rig);
                body = {
                    hop,
                    shiftX,
                    stretch,
                    lean,
                    tilt,
                    pivotX: 16,
                    pivotY: tw < SHAKE_START ? DIZZY_PIVOT_Y : 18,
                };
                face = { ear, cheek, smile, spinMorph: 0, spinScale: 1 };
                eye = [rise, gazeX + v.gazeX, lift + v.lift, slant + v.slant, widthScale];
            }

            const eyeCustom = dotMorph > .0005
                ? rig.eyeMorphSpinnerDot({ morph: dotMorph, eye, dotOffset, color: colors.accent })
                : null;

            return rig.composeSvg({
                colors,
                pose: { body, face, eye },
                eyeCustom,
                shadow: null,
            });
        },
    };
});
