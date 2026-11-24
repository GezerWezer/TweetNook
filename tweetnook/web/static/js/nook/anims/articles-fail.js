'use strict';
(function (root, factory) {
    const anim = factory();
    if (typeof module !== 'undefined' && module.exports) module.exports = anim;
    if (root) (root.NOOK_ANIMS = root.NOOK_ANIMS || {})[anim.id] = anim;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
    // Articles 5 — Fail State (Stub Refuses to Expand / Missing Article):
    // Deep crouch keeps crisp daylight between Nook's brow and the stub throughout.
    // Preview stub arrives -> Nook flicks to unroll it -> stub stretches weakly, wobbles,
    // and flops lopsided -> Nook droops into a wry frown with sweat drop -> punchy head-flick
    // shoos the dud stub cleanly off-left with open-sky motion streaks -> blinks back to BASE.
    // Exact shared seam at LOOP_START = 540ms with all 5 Articles variants.
    const LOOP_START = 540;
    const PERIOD = 3400;
    const LOOP_END = LOOP_START + PERIOD; // 3940
    const DURATION = LOOP_END + 900;      // 4840

    const BASE_BODY = [-2.05, -0.5, -0.115, -0.15, -0.8];
    const BASE_FACE = [0.60, 0.10, 0.15, 0.35, 4, 0, 0];
    const BASE_EYE = [4.26, 0.95, 0.78, -0.06, 0.97];

    const INTRO_BODY = [
        [0, null, 0, 0, 0, 0, 0],
        [240, 'out', -2.18, -0.35, -0.125, -0.25, -1.3],
        [LOOP_START, 'smooth', ...BASE_BODY],
    ];
    const INTRO_FACE = [
        [0, null, 0, 0, 0, 0, 0, 0, 0],
        [255, 'out', 0.80, 0.16, 0.24, 0.30, 3, 0, 0],
        [LOOP_START, 'smooth', ...BASE_FACE],
    ];
    const INTRO_EYE = [
        [0, null, 4.0, 0, 0, 0, 1.0],
        [240, 'out', 4.32, 0.72, 0.75, -0.04, 0.97],
        [LOOP_START, 'smooth', ...BASE_EYE],
    ];

    // Local loop clock p in [0..3400ms]:
    //   0..680:    stub glides in cleanly from right
    //   680..1240: Nook coils & flicks -> stub stretches weakly, wobbles & flops flat!
    //   1240..2260: deflated wry frown, ear droop & sweat drop
    //   2260..3400: punchy head-flick shoos dud off-left with clean streaks -> blink reset -> BASE
    const CYCLE_BODY = [
        [0, null, ...BASE_BODY],
        [350, 'out', -1.92, -0.10, -0.102, 0.36, 1.8],
        [680, 'smooth', -2.06, -0.45, -0.118, -0.10, -0.5],
        [870, 'in', -2.48, -0.52, -0.162, -0.42, -2.4],
        [1020, 'snap', -1.56, -0.36, -0.072, 0.58, 3.0],
        [1290, 'smooth', -1.98, -0.48, -0.108, 0.08, 0.4],
        [1560, 'in', -2.44, -0.58, -0.155, -0.36, -2.6],
        [2160, 'smooth', -2.46, -0.60, -0.158, -0.38, -2.8],
        [2360, 'in', -2.24, -0.22, -0.135, 0.58, 3.0],
        [2530, 'snap', -1.72, -1.08, -0.082, -1.14, -6.0],
        [2880, 'smooth', -2.12, -0.62, -0.122, -0.28, -1.5],
        [3120, 'backOut', -1.96, -0.50, -0.106, -0.10, -0.5],
        [PERIOD, 'smooth', ...BASE_BODY],
    ];
    const CYCLE_FACE = [
        [0, null, ...BASE_FACE],
        [365, 'out', 0.86, 0.28, 0.28, 0.38, 4, 0, 0],
        [695, 'smooth', 0.74, 0.14, 0.22, 0.42, 5, 0, 0],
        [880, 'in', 0.18, -0.18, -0.22, 0.30, 3, 0, 0],
        [1035, 'snap', 1.20, 0.22, 0.58, 0.62, 7, 0.48, 0],
        [1310, 'smooth', 0.48, 0.02, 0.04, 0.12, 1, 0, 0.15],
        [1580, 'in', -0.82, -0.28, -0.54, -0.32, -5, 0, 0.84],
        [2180, 'smooth', -0.86, -0.30, -0.56, -0.35, -5, 0, 0.86],
        [2375, 'in', -0.48, 0.10, -0.34, -0.20, -3, 0, 0.66],
        [2545, 'snap', 0.32, -0.42, -0.20, -0.08, -1, 0.42, 0.45],
        [2900, 'smooth', 0.24, -0.05, -0.02, 0.12, 1, 0, 0.12],
        [3140, 'backOut', 0.68, 0.10, 0.20, 0.36, 4, 0, 0],
        [PERIOD, 'smooth', ...BASE_FACE],
    ];
    const CYCLE_EYE = [
        [0, null, ...BASE_EYE],
        [355, 'out', 4.36, 1.45, 0.95, -0.10, 0.96],
        [680, 'smooth', 4.32, 0.48, 1.08, -0.04, 0.97],
        [870, 'in', 2.40, 0.32, 0.72, 0, 1.02],
        [1025, 'snap', 4.54, 0.26, 1.22, -0.08, 0.95],
        [1295, 'smooth', 4.02, 0.18, 1.06, -0.16, 0.98],
        [1565, 'in', 1.48, 0.08, 0.56, -0.34, 1.03],
        [2165, 'smooth', 1.42, 0.05, 0.52, -0.36, 1.03],
        [2365, 'in', 2.15, 0.35, 0.66, -0.18, 1.01],
        [2535, 'snap', 3.40, -1.28, 0.98, -0.22, 0.97],
        [2885, 'in', 0.65, -0.25, 0.48, 0, 1.03],
        [3125, 'backOut', 4.32, 0.78, 0.84, -0.06, 0.97],
        [PERIOD, 'smooth', ...BASE_EYE],
    ];

    const OUTRO_BODY = [
        [LOOP_END, null, ...BASE_BODY],
        [LOOP_END + 320, 'backOut', 0.26, 0, 0.034, -0.10, -0.6],
        [LOOP_END + 600, 'smooth', 0.12, 0, 0.014, -0.04, -0.2],
        [DURATION, 'smooth', 0, 0, 0, 0, 0],
    ];
    const OUTRO_FACE = [
        [LOOP_END, null, ...BASE_FACE],
        [LOOP_END + 340, 'backOut', 0.86, 0.04, 0.28, 1.08, 11, 0, 0],
        [LOOP_END + 610, 'smooth', 0.50, 0.02, 0.14, 0.68, 7, 0, 0],
        [DURATION, 'smooth', 0, 0, 0, 0, 0, 0, 0],
    ];
    const OUTRO_EYE = [
        [LOOP_END, null, ...BASE_EYE],
        [LOOP_END + 330, 'backOut', -0.95, 0.04, 2.22, -0.04, 0.96],
        [LOOP_END + 610, 'smooth', 2.45, 0.02, 0.85, -0.02, 0.98],
        [DURATION, 'smooth', 4.0, 0, 0, 0, 1.0],
    ];

    function phased(intro, cycle, outro, t, rig) {
        if (t < LOOP_START) return rig.trackAt(intro, t);
        if (t < LOOP_END) return rig.trackAt(cycle, (t - LOOP_START) % PERIOD);
        return rig.trackAt(outro, t) || outro[outro.length - 1].slice(2);
    }

    return {
        id: 'articles-fail',
        family: 'Articles',
        variant: 'Fail State: Dud Stub & Shoo',
        order: 244,
        description: 'A preview stub resists Nook’s unroll flick — stretching weakly, wobbling, and flopping flat. Nook droops into a wry frown with a sweat drop, shoos the dud off-left, and resets.',
        duration: DURATION,
        loop: [LOOP_START, LOOP_END],
        keyTimes: [0, 540, 1140, 2240, 2660, 3060, 3440, 3940, DURATION],
        render(elapsed, colors, rig) {
            const clipId = 'c-' + this.id;
            if (elapsed <= 0 || elapsed >= this.duration) {
                return rig.composeSvg({ colors, clipId });
            }

            const { clamp, lerp, EASING } = rig;
            const [bHop, bShiftX, bStretch, bLean, bTilt] = phased(INTRO_BODY, CYCLE_BODY, OUTRO_BODY, elapsed, rig);
            const [fEar, fEarShift, fBrow, fCheek, fSmile, fFoot, fFrown] = phased(INTRO_FACE, CYCLE_FACE, OUTRO_FACE, elapsed, rig);
            const eye = phased(INTRO_EYE, CYCLE_EYE, OUTRO_EYE, elapsed, rig);
            const body = { hop: bHop, shiftX: bShiftX, stretch: bStretch, lean: bLean, tilt: bTilt };
            const face = { ear: fEar, earShift: fEarShift, brow: fBrow, cheek: fCheek, smile: fSmile, footLift: fFoot, frown: fFrown };

            let behindItems = '';
            let overlay = '';

            if (elapsed > LOOP_START && elapsed < LOOP_END) {
                const p = (elapsed - LOOP_START) % PERIOD;

                // Preview stub kept in underlay + pocketMaskMarkup for clean silhouette separation
                if (p > 60 && p < 2860) {
                    let cx = 19.4, cy = 5.05, angle = -2, sx = 1, sy = 1, op = 1;
                    if (p < 660) {
                        const u = (p - 60) / 600;
                        cx = lerp(34.6, 19.4, EASING.out(u));
                        cy = 5.05 - 0.85 * Math.sin(Math.PI * u);
                        angle = lerp(12, -2, EASING.out(u));
                        op = clamp((p - 60) / 95, 0, 1);
                    } else if (p < 900) {
                        const u = (p - 660) / 240;
                        cy = lerp(5.05, 5.75, EASING.in(u));
                        sx = lerp(1.0, 1.12, u);
                        sy = lerp(1.0, 0.80, u);
                        angle = lerp(-2, -6, u);
                    } else if (p < 1160) {
                        const u = (p - 900) / 260;
                        cy = lerp(5.75, 4.10, EASING.out(u));
                        sx = lerp(1.12, 0.86, EASING.out(u));
                        sy = lerp(0.80, 1.24, EASING.out(u));
                        angle = lerp(-6, 5, u);
                    } else if (p < 1620) {
                        const u = (p - 1160) / 460;
                        const wobble = Math.sin(u * Math.PI * 3.5) * (1 - u);
                        cx = 19.4 + 0.85 * wobble;
                        cy = lerp(4.10, 5.75, EASING.smooth(u));
                        sx = lerp(0.86, 1.16, EASING.out(u));
                        sy = lerp(1.24, 0.72, EASING.out(u));
                        angle = 18 * wobble - 14 * EASING.smooth(u);
                    } else if (p < 2450) {
                        cx = 19.4;
                        cy = 5.75;
                        sx = 1.16;
                        sy = 0.72;
                        angle = -14;
                    } else {
                        const u = (p - 2450) / 410;
                        cx = lerp(19.4, -5.0, EASING.in(u));
                        cy = 5.75 - 1.45 * Math.sin(Math.PI * u) + 0.9 * u;
                        sx = lerp(1.16, 0.96, u);
                        sy = lerp(0.72, 0.96, u);
                        angle = lerp(-14, -76, EASING.in(u));
                        op = clamp((2860 - p) / 90, 0, 1);
                    }
                    behindItems += rig.xdsIcon('post', {
                        cx, cy, size: 6.3, scaleX: sx, scaleY: sy, angle,
                        color: colors.text, halo: colors.bg, haloWidth: 1.15, opacity: op,
                    });
                }

                // Subtle comic shoo streaks in clean open right sky behind the fleeing dud stub (2480..2740ms)
                if (p > 2480 && p < 2750) {
                    const streaks = rig.streakLines({
                        points: [[20.5, 4.3, 1.0], [21.6, 6.4, 0.82]],
                        angle: 90,
                        length: 4.4,
                    });
                    overlay += rig.actionLines({
                        lines: streaks, elapsed: p, start: 2480, end: 2740, colors, opacity: 0.85, stagger: 20,
                    });
                }

                // Deflated sweat droplet in clean open upper-right sky during the frown beat (1660..2260ms)
                if (p > 1660 && p < 2260) {
                    const u = (p - 1660) / 600;
                    const op = u < 0.2 ? u / 0.2 : (u > 0.75 ? (1 - u) / 0.25 : 1);
                    overlay += rig.dropletMarkup({
                        cx: 26.8,
                        cy: lerp(4.4, 6.8, EASING.in(u)),
                        size: 2.8,
                        angle: 12,
                        color: colors.accent,
                        halo: colors.bg,
                        opacity: clamp(op, 0, 1),
                    });
                }
            }

            const underlay = behindItems ? behindItems + rig.pocketMaskMarkup(body, face, colors) : '';

            return rig.composeSvg({
                colors,
                clipId,
                pose: { body, face, eye },
                underlay,
                overlay,
                shadow: null,
            });
        },
    };
});
