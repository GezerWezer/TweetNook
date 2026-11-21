'use strict';
(function (root, factory) {
    const anim = factory();
    if (typeof module !== 'undefined' && module.exports) module.exports = anim;
    if (root) (root.NOOK_ANIMS = root.NOOK_ANIMS || {})[anim.id] = anim;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
    // Intro: Nook perks its ear as its 4px arch eye smoothly morphs into 3 chunky signal bars.
    // Loop [500..2180] (1680ms calm pulse, exact seam=0): signal bars ripple steadily 1 -> 2 -> 3
    // with a readable full-signal hold before sweeping back.
    // Outro (played on finish()): bars fold directly into a bold checkmark eye, hold proudly, then unfold back.
    const LOOP_START = 500;
    const PERIOD = 1680;
    const LOOP_END = LOOP_START + PERIOD;
    const DURATION = LOOP_END + 1600;

    // [hop, shiftX, stretch, lean, tilt]
    const BASE_BODY = [0.05, 0, 0.008, 0.12, 0.8];
    // [ear, earShift, brow, cheek, smile, footLift]
    const BASE_FACE = [0.95, 0.18, 0.56, 0.25, 3, 0];

    const INTRO_BODY = [
        [0, null, 0, 0, 0, 0, 0],
        [185, 'in', -0.36, 0, -0.044, -0.12, -0.7],
        [355, 'out', 0.22, 0, 0.028, 0.18, 1.2],
        [LOOP_START, 'smooth', ...BASE_BODY],
    ];
    const INTRO_FACE = [
        [0, null, 0, 0, 0, 0, 0, 0],
        [195, 'in', 0.45, 0, 0.28, 0.15, 2, 0],
        [365, 'out', 1.10, 0.22, 0.62, 0.28, 3, 0.22],
        [LOOP_START, 'smooth', ...BASE_FACE],
    ];

    // Calm rhythmic signal-pulse cycle strictly inside [0..PERIOD]
    const CYCLE_BODY = [
        [0, null, ...BASE_BODY],
        [360, 'out', 0.22, -0.10, 0.022, -0.08, -0.5],
        [740, 'out', 0.38, 0.08, 0.038, 0.16, 1.0],
        [1100, 'smooth', 0.56, 0.20, 0.052, 0.30, 1.8],
        [1420, 'smooth', 0.18, 0.08, 0.018, 0.16, 1.0],
        [PERIOD, 'smooth', ...BASE_BODY],
    ];
    const CYCLE_FACE = [
        [0, null, ...BASE_FACE],
        [380, 'out', 1.04, 0.12, 0.58, 0.28, 3, 0.08],
        [760, 'out', 1.18, 0.24, 0.64, 0.34, 4, 0.22],
        [1120, 'smooth', 1.32, 0.35, 0.70, 0.45, 5, 0.36],
        [1440, 'smooth', 1.02, 0.22, 0.58, 0.30, 3, 0.06],
        [PERIOD, 'smooth', ...BASE_FACE],
    ];

    // Outro: connection worked! Full bars fold into checkmark with a proud hop, generous hold, and calm unfold.
    const OUTRO_BODY = [
        [LOOP_END, null, ...BASE_BODY],
        [LOOP_END + 180, 'in', -0.82, 0, -0.105, -0.22, -1.3],
        [LOOP_END + 420, 'out', 0.66, 0, 0.056, 0.22, 1.4],
        [LOOP_END + 650, 'out', 0.24, 0, 0.026, 0.12, 0.8],
        [LOOP_END + 1140, 'smooth', 0.16, 0, 0.018, 0.08, 0.5],
        [LOOP_END + 1380, 'smooth', -0.05, 0, -0.008, 0, 0],
        [DURATION, 'smooth', 0, 0, 0, 0, 0],
    ];
    const OUTRO_FACE = [
        [LOOP_END, null, ...BASE_FACE],
        [LOOP_END + 190, 'in', 0.35, 0, 0.16, 0.48, 5, 0],
        [LOOP_END + 435, 'out', 1.02, 0.15, 0.52, 1.35, 14, 0.78],
        [LOOP_END + 670, 'out', 0.92, 0.10, 0.48, 1.30, 14, 0.12],
        [LOOP_END + 1160, 'smooth', 0.78, 0.06, 0.40, 1.12, 12, 0],
        [LOOP_END + 1400, 'smooth', 0.18, 0, 0.10, 0.20, 2, 0],
        [DURATION, 'smooth', 0, 0, 0, 0, 0, 0],
    ];

    function phased(intro, cycle, outro, t, rig) {
        if (t < LOOP_START) return rig.trackAt(intro, t);
        if (t < LOOP_END) return rig.trackAt(cycle, (t - LOOP_START) % PERIOD);
        return rig.trackAt(outro, t) || outro[outro.length - 1].slice(2);
    }

    // Calm bar-by-bar ripple inside [0..PERIOD]:
    // Bar 1 lights at 90ms, Bar 2 at 430ms, Bar 3 at 770ms; holds full cleanly, then sweeps smoothly back.
    function barLevel(p, riseAt, fallAt, rig) {
        const up = rig.EASING.out(rig.clamp((p - riseAt) / 260, 0, 1));
        const down = 1 - rig.EASING.smooth(rig.clamp((p - fallAt) / 290, 0, 1));
        return 0.18 + 0.82 * up * down;
    }

    return {
        id: 'setup-connect-test',
        family: 'Setup',
        variant: 'Signal Bars -> Checkmark Eye',
        order: 202,
        description: 'Smoothly morphs its arch eye into three chunky signal bars that pulse calmly bar-by-bar in an exact seamless loop; on success, the bars fold directly into a bold checkmark eye before unfolding back.',
        duration: DURATION,
        keyTimes: [0, 260, 820, 1620, 1980, 2400, 2720, 3360, DURATION],
        render(elapsed, colors, rig) {
            if (elapsed <= 0 || elapsed >= this.duration) {
                return rig.composeSvg({ colors, clipId: 'c-' + this.id });
            }
            const [hop, shiftX, stretch, lean, tilt] = phased(INTRO_BODY, CYCLE_BODY, OUTRO_BODY, elapsed, rig);
            const [ear, earShift, brow, cheek, smile, footLift] = phased(INTRO_FACE, CYCLE_FACE, OUTRO_FACE, elapsed, rig);

            let eyeCustom = null;

            if (elapsed < LOOP_START) {
                const m = rig.EASING.smooth(rig.clamp(elapsed / 420, 0, 1));
                eyeCustom = rig.eyeMorphSignal({
                    morph: m,
                    cx: 16.0,
                    cy: 16.6,
                    bars: [0.18, 0.18, 0.18],
                    color: colors.accent,
                });
            } else if (elapsed < LOOP_END) {
                const p = (elapsed - LOOP_START) % PERIOD;
                const b0 = barLevel(p, 90, 1220, rig);
                const b1 = barLevel(p, 430, 1290, rig);
                const b2 = barLevel(p, 770, 1350, rig);
                const pop2 = p > 770 && p < 1120 ? 0.10 * Math.sin(((p - 770) / 350) * Math.PI) : 0;
                eyeCustom = rig.eyeMorphSignal({
                    morph: 1,
                    cx: 16.0,
                    cy: 16.6,
                    bars: [b0, b1, b2 + pop2],
                    color: colors.accent,
                });
            } else if (elapsed < LOOP_END + 460) {
                // Smooth lock-in from seam baseline -> full bars -> deliberate 3-bar fold into checkmark
                const dt = elapsed - LOOP_END;
                const fill = rig.lerp(0.18, 1.0, rig.EASING.out(rig.clamp(dt / 170, 0, 1)));
                const cm = rig.EASING.smooth(rig.clamp((dt - 160) / 300, 0, 1));
                const over = dt > 340 ? Math.sin(((dt - 340) / 120) * Math.PI) * 0.05 : 0;
                eyeCustom = rig.eyeMorphSignal({
                    morph: 1,
                    checkMorph: cm,
                    cx: 16.0,
                    cy: 16.6,
                    bars: [fill, fill, fill],
                    checkCx: 16.4,
                    checkCy: 15.9,
                    checkScale: 0.98 + over,
                    checkAngle: rig.lerp(5, 0, cm),
                    color: colors.accent,
                });
            } else if (elapsed < LOOP_END + 1180) {
                // Generous proud checkmark hold
                const dt = elapsed - (LOOP_END + 460);
                const bounce = dt < 220 ? 1 + 0.05 * Math.sin((dt / 220) * Math.PI) : 1;
                eyeCustom = rig.eyeMorphCheck({
                    morph: 1,
                    cx: 16.4,
                    cy: 15.9,
                    scale: 0.98 * bounce,
                    angle: dt < 220 ? -2.0 * Math.sin((dt / 220) * Math.PI) : 0,
                    strokeWidth: 3.5,
                    color: colors.accent,
                });
            } else {
                // Unhurried unfold from checkmark right back into Nook's neutral 4px arch
                const u = rig.clamp((elapsed - (LOOP_END + 1180)) / (DURATION - (LOOP_END + 1180)), 0, 1);
                const m = 1 - rig.EASING.smooth(u);
                eyeCustom = rig.eyeMorphCheck({
                    morph: m,
                    cx: 16.4,
                    cy: 15.9,
                    scale: 0.98,
                    angle: 0,
                    strokeWidth: 3.5,
                    color: colors.accent,
                });
            }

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
