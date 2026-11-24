'use strict';
(function (root, factory) {
    const anim = factory();
    if (typeof module !== 'undefined' && module.exports) module.exports = anim;
    if (root) (root.NOOK_ANIMS = root.NOOK_ANIMS || {})[anim.id] = anim;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
    // [t, easing, hop, shiftX, stretch, lean, tilt]
    const BODY_TRACK = [
        [0, null, 0, 0, 0, 0, 0],
        [115, 'out', 0.45, 0.35, 0.05, 0.5, 1.5],
        [290, 'smooth', -1.45, -4.6, -0.18, -2.9, -6.5],
        [355, 'in', -1.65, -4.95, -0.21, -3.3, -7.5],
        [518, 'in', 0.35, 5.8, -0.05, 3.4, 6.5],
        [545, 'out', -1.65, 5.9, 0.33, 0.35, 0],
        [630, 'smooth', -1.6, 5.72, 0.29, 0.2, 0],
        [760, 'smooth', -1.85, 5.66, 0.28, 0.18, 0],
        [1120, 'in', -3.85, 5.45, 0.24, 0.08, 0],
        [1235, 'in', -2.35, 3.95, 0.1, 2.55, -7],
        [1320, 'out', -0.55, 1.85, -0.13, -1.45, -4.5],
        [1455, 'smooth', -0.15, 1.75, 0.02, -0.35, -2],
        [1545, 'smooth', -0.65, 1.65, -0.09, -0.55, -2.5],
        [1665, 'out', 1.95, 0.65, 0.08, -0.75, 2.5],
        [1785, 'in', -0.45, -0.18, -0.08, 0.25, -1],
        [1900, 'out', 0.08, 0.03, 0.02, -0.05, 0.2],
        [2000, 'smooth', 0, 0, 0, 0, 0],
    ];

    // [t, easing, ear, earShift, brow, cheek, smile, footLift]
    const FACE_TRACK = [
        [0, null, 0, 0, 0, 0, 0, 0],
        [130, 'out', 1.15, 0.35, 0.85, 0.55, 6, 0],
        [305, 'smooth', 0.45, -1.15, -0.55, 1.35, 14, 0.85],
        [365, 'in', 0.25, -1.35, -0.65, 1.45, 16, 1.55],
        [515, 'out', -0.55, -1.85, 0.55, 1.55, 18, 2.25],
        [558, 'snap', -0.95, 1.35, -0.85, 1.55, -20, 2.4],
        [660, 'out', -0.65, 0.85, -0.55, 1.4, -16, 2.35],
        [780, 'smooth', -0.45, 0.7, -0.35, 1.35, -14, 2.3],
        [1135, 'in', 0.75, 0.35, 0.65, 1.15, -12, 2.2],
        [1250, 'in', -0.85, 1.1, -0.45, 0.85, -8, 1.25],
        [1345, 'out', -1.05, -0.65, -0.65, -0.55, -6, 0],
        [1475, 'smooth', -0.35, -0.2, -0.35, -0.2, 4, 0],
        [1560, 'smooth', -0.55, -0.3, -0.4, 0.35, 9, 0],
        [1680, 'out', 0.45, -0.35, 0.25, 0.55, 10, 1.05],
        [1805, 'in', -0.35, 0.15, -0.15, 0.15, 3, 0],
        [1915, 'out', 0.12, -0.04, 0.05, 0.03, 0.5, 0],
        [2000, 'smooth', 0, 0, 0, 0, 0, 0],
    ];

    // [t, easing, rise, gazeX, lift, slant, widthScale]
    const ARCH_EYE_TRACK = [
        [0, null, 4, 0, 0, 0, 1],
        [115, 'out', 4.85, 1.55, 0.35, -0.2, 1.04],
        [295, 'smooth', 4.55, 1.85, 0.1, -0.45, 1.02],
        [360, 'in', 4.75, 1.95, 0.2, -0.4, 1.03],
        [498, 'out', 5.05, 2.1, 0.45, -0.25, 1.05],
        [518, 'in', 0.15, 1.85, 0.65, 0, 0.78],
        [1345, 'linear', -0.35, 0.55, 1.05, 0.25, 0.86],
        [1420, 'out', 2.35, 0.45, 0.15, 0.4, 0.96],
        [1460, 'in', -0.45, 0.3, 0.65, 0.3, 0.9],
        [1535, 'out', 3.25, -0.25, 0.05, 0.42, 0.98],
        [1675, 'smooth', 3.65, -0.15, 0.15, 0.28, 1],
        [1820, 'out', 3.92, 0.05, -0.04, 0.06, 1],
        [2000, 'smooth', 4, 0, 0, 0, 1],
    ];

    // [t, easing, cx, cy, size, stretchX, stretchY, angle, strokeWidth]
    const X_EYE_TRACK = [
        [518, null, 17.85, 17.2, 2.85, 1.12, 0.16, -2, 3.3],
        [548, 'backOut', 17.75, 17.15, 2.9, 0.82, 1.15, -8, 3.05],
        [640, 'out', 17.65, 17.2, 2.85, 0.86, 1.06, -5.5, 3],
        [760, 'smooth', 17.62, 17.25, 2.85, 0.87, 1.05, -3.5, 3],
        [1130, 'in', 17.5, 17.48, 2.82, 0.9, 1.02, 6.5, 2.98],
        [1255, 'smooth', 16.85, 17.35, 2.8, 0.96, 1, 2.5, 3],
        [1345, 'in', 16.45, 17.55, 2.85, 1.16, 0.07, 1, 3.45],
    ];

    // Tracks are authored on a 2000ms timeline; WARP holds the stuck pose and
    // the dazed peel-off a little longer. Pairs are [shown ms, authored ms].
    const WARP = [[0, 0], [560, 560], [900, 760], [1300, 1120], [1520, 1345], [2300, 2000]];
    function authoredTime(shown) {
        for (let i = 1; i < WARP.length; i++) {
            const [s1, a1] = WARP[i];
            const [s0, a0] = WARP[i - 1];
            if (shown <= s1) return a0 + (a1 - a0) * (shown - s0) / (s1 - s0);
        }
        return WARP[WARP.length - 1][1];
    }

    // Speed streaks behind the dash, impact rays off the wall, drag lines
    // trailing up the glass as Nook slides down, and pop ticks as it peels off.
    const DASH_LINES = [[17.0, 11.2, 7.0, 11.2], [15.0, 16.8, 3.0, 16.8], [17.0, 22.4, 7.0, 22.4]];
    // Rays off the wall above, beside and below the flattened × eye.
    const IMPACT_LINES = [[31.4, 11.0, 27.4, 9.4], [31.8, 16.4, 28.6, 16.4], [31.4, 21.8, 27.4, 23.4]];
    const SLIDE_LINES = [[30.4, 9.6, 30.4, 5.2], [28.4, 8.6, 28.4, 4.8]];
    const PEEL_LINES = [[30.8, 13.4, 28.8, 11.8], [30.8, 20.0, 28.8, 21.6]];

    function buildUnderlay(elapsed, colors, rig) {
        return rig.actionLines({ lines: DASH_LINES, elapsed, start: 360, end: 600, colors, stagger: 16 });
    }

    function buildOverlay(elapsed, colors, rig, shiftX) {
        let svg = rig.actionLines({ lines: IMPACT_LINES, elapsed, start: 516, end: 800, colors, stagger: 12 })
            + rig.actionLines({ lines: SLIDE_LINES, elapsed, start: 740, end: 1180, colors, stagger: 40 })
            + rig.actionLines({ lines: PEEL_LINES, elapsed, start: 1225, end: 1420, colors, stagger: 0 });

        // Dazed twinkle near Nook's head while stuck and sliding.
        if (elapsed > 538 && elapsed < 1295) {
            const u1 = rig.clamp((elapsed - 538) / 755, 0, 1);
            const pop1 = rig.EASING.snap(rig.clamp((elapsed - 538) / 130, 0, 1));
            const fade1 = elapsed > 1155 ? 1 - rig.clamp((elapsed - 1155) / 140, 0, 1) : 1;
            const slideDrop = elapsed > 740 ? rig.clamp((elapsed - 740) / 390, 0, 1) * 1.85 : 0;
            svg += rig.sparkleMarkup({
                cx: rig.lerp(27.2, 20.5, pop1) + Math.sin(u1 * Math.PI * 3) * 0.45,
                cy: rig.lerp(9.4, 5.7, pop1) + slideDrop,
                size: (2.05 + 0.25 * Math.sin(u1 * Math.PI * 5)) * Math.min(1, pop1 * 1.2) * (0.55 + 0.45 * fade1),
                angle: (elapsed - 538) * 0.15,
                color: colors.accent,
                opacity: 0.92 * fade1,
                halo: colors.bg,
            });
        }

        // Sheepish sweat drop at the temple during the hop home.
        if (elapsed > 1435 && elapsed < 1835) {
            const u = (elapsed - 1435) / 400;
            const pop = rig.EASING.backOut(rig.clamp((elapsed - 1435) / 95, 0, 1));
            const fade = elapsed > 1715 ? 1 - rig.clamp((elapsed - 1715) / 120, 0, 1) : 1;
            const s = rig.clamp(pop, 0, 1.18) * (0.65 + 0.35 * fade);
            svg += rig.dropletMarkup({
                cx: 9.3 + shiftX * 0.85,
                cy: 7.9 + rig.EASING.in(u) * 2.1,
                size: 4.2 * s,
                color: colors.accent,
                opacity: fade,
                halo: colors.bg,
            });
        }

        return svg;
    }

    return {
        id: 'error-bonk',
        family: 'Error',
        variant: 'Wall Faceplant Bonk (×)',
        order: 43,
        description: 'Nook winds up left, dashes eagerly right, and faceplants flat into the glass wall with an impact starburst and instant × eyes—sticking and slowly sliding down before peeling off with a dazed blink and sheepishly hopping back to center.',
        duration: 2300,
        keyTimes: [0, 290, 475, 545, 900, 1287, 1520, 1882, 2300],
        render(shown, colors, rig) {
            if (shown <= 0 || shown >= this.duration) {
                return rig.composeSvg({ colors, clipId: 'c-' + this.id });
            }
            const elapsed = authoredTime(shown);

            let [hop, shiftX, stretch, lean, tilt] = rig.trackAt(BODY_TRACK, elapsed) || [0, 0, 0, 0, 0];
            const [ear, earShift, brow, cheek, smile, footLift] = rig.trackAt(FACE_TRACK, elapsed) || [0, 0, 0, 0, 0, 0];

            // Ballistic leap arc during the accelerating dash into the wall
            if (elapsed > 355 && elapsed < 518) {
                const uDash = (elapsed - 355) / (518 - 355);
                hop += Math.sin(uDash * Math.PI) * 1.75;
            }

            // High-frequency wall-splat concussion shudder right after impact
            if (elapsed > 520 && elapsed < 660) {
                const dt = (elapsed - 520) / 140;
                const decay = Math.exp(-4.2 * dt) * (1 - dt);
                const wave = Math.sin(dt * Math.PI * 5.5);
                shiftX -= Math.abs(wave) * 0.22 * decay;
                stretch += wave * 0.045 * decay;
            }

            let eyeCustom = null;
            let eye = null;
            if (elapsed >= 518 && elapsed < 1345) {
                let [cx, cy, size, stretchX, stretchY, angle, strokeWidth] = rig.trackAt(X_EYE_TRACK, elapsed)
                    || [17.6, 17.2, 2.85, 0.88, 1.05, 0, 3];
                if (elapsed > 520 && elapsed < 660) {
                    const dt = (elapsed - 520) / 140;
                    const rattle = Math.exp(-3.8 * dt) * Math.sin(dt * Math.PI * 6);
                    angle += rattle * 7.5;
                    cy += rattle * 0.25;
                }
                eyeCustom = rig.eyeXMarkup({
                    cx,
                    cy,
                    size,
                    stretchX,
                    stretchY: Math.max(0.05, stretchY),
                    angle,
                    strokeWidth,
                    color: colors.accent,
                    opacity: 1,
                });
            } else {
                eye = rig.trackAt(ARCH_EYE_TRACK, elapsed) || [4, 0, 0, 0, 1];
            }

            return rig.composeSvg({
                colors,
                clipId: 'c-' + this.id,
                pose: {
                    body: { hop, shiftX, stretch, lean, tilt },
                    face: { ear, earShift, brow, cheek, smile, footLift },
                    eye: eye || [4, 0, 0, 0, 1],
                },
                eyeCustom,
                underlay: buildUnderlay(elapsed, colors, rig),
                overlay: buildOverlay(elapsed, colors, rig, shiftX),
            });
        },
    };
});
