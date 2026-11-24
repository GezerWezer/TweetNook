'use strict';
(function (root, factory) {
    const anim = factory();
    if (typeof module !== 'undefined' && module.exports) module.exports = anim;
    if (root) (root.NOOK_ANIMS = root.NOOK_ANIMS || {})[anim.id] = anim;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
    // 3-beat build-up -> launch enter (0..710ms), exact 2-revolution C-ring + dot loop
    // (710..2350ms, seam=0), and fluid C2 decelerating uncurl back to rest (2350..3360ms).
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
    const REMAINING_DEG = 360 - LOOP_BASE_DEG;
    const DECEL_ARC = 140;
    const COAST_ARC = Math.max(0, REMAINING_DEG - DECEL_ARC);
    const COAST_DUR = COAST_ARC / SPIN_OMEGA;
    const DECEL_DUR = (2 * (REMAINING_DEG - COAST_ARC)) / SPIN_OMEGA;
    const SETTLE_START = LOOP_END + COAST_DUR + DECEL_DUR;
    const DURATION = 3360;
    const SETTLE_DUR = DURATION - SETTLE_START;

    return {
        id: 'syncing-spinner',
        family: 'Syncing',
        variant: 'Loading Spinner',
        order: 54,
        description: 'Coils back into a sprinter crouch, launches clockwise as its outline morphs into a 272° ring with the eye dot orbiting in the gap, then fluidly uncurls upright.',
        duration: DURATION,
        // keyTimes[3] = 939ms places the blue dot dead-center at 3 o'clock inside the open ring.
        keyTimes: [0, 205, 480, 939, 1530, 2350, 2760, 3140, DURATION],
        render(elapsed, colors, rig) {
            if (elapsed <= 0 || elapsed >= this.duration) {
                return rig.composeSvg({ colors, clipId: 'c-' + this.id });
            }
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
            } else if (elapsed < SETTLE_START) {
                const s = (elapsed - LOOP_END - COAST_DUR) / DECEL_DUR;
                const cushion = Math.sin(clamp((s - .55) / .45, 0, 1) * Math.PI);
                const earPop = Math.sin(clamp((s - .62) / .38, 0, 1) * Math.PI) * .75;
                const eyeBloom = Math.sin(clamp((s - .66) / .34, 0, 1) * Math.PI) * .45;
                body = {
                    hop: -.42 * cushion,
                    shiftX: 0,
                    stretch: -.036 * cushion,
                    lean: .22 * cushion,
                    tilt: LOOP_BASE_DEG + COAST_ARC + spinDownDelta(s, DECEL_DUR) + 2.4 * cushion,
                    pivotX: 16,
                    pivotY: 16,
                };
                face = {
                    ear: earPop,
                    cheek: .35 * cushion,
                    smile: 3.5 * cushion,
                    spinMorph: 1 - EASING.quint(clamp(s / .86, 0, 1)),
                    spinScale: 1,
                };
                eye = [4 + eyeBloom, 0, .22 * cushion, 0, 1 - .03 * cushion];
                dotMorph = 1 - EASING.smooth(clamp((s - .08) / .82, 0, 1));
            } else {
                const ts = clamp((elapsed - SETTLE_START) / SETTLE_DUR, 0, 1);
                const rebound = Math.sin(ts * Math.PI) * (1 - ts * .35);
                body = { hop: .3 * rebound, shiftX: 0, stretch: .025 * rebound, lean: 0, tilt: -.9 * rebound, pivotX: 16, pivotY: 16 };
                face = { ear: .4 * rebound, cheek: .2 * rebound, smile: 2 * rebound, spinMorph: 0, spinScale: 1 };
                eye = [4 + .25 * rebound, 0, .12 * rebound, 0, 1 - .015 * rebound];
            }

            const eyeCustom = dotMorph > .0005
                ? rig.eyeMorphSpinnerDot({ morph: dotMorph, eye, dotOffset, color: colors.accent })
                : null;

            return rig.composeSvg({
                colors,
                clipId: 'c-' + this.id,
                pose: { body, face, eye },
                eyeCustom,
                shadow: null,
            });
        },
    };
});
