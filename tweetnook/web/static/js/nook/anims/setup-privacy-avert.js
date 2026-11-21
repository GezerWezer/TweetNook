'use strict';
(function (root, factory) {
    const anim = factory();
    if (typeof module !== 'undefined' && module.exports) module.exports = anim;
    if (root) (root.NOOK_ANIMS = root.NOOK_ANIMS || {})[anim.id] = anim;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
    // When the user clicks "Show" on a cookie or password, Nook flinches away to the right as its
    // 4px arch morphs continuously into a chunky slashed eye-off icon, then holds a calm polite
    // lean-away loop with an occasional "nope, not looking" head-shake before unfolding back.
    const LOOP_START = 620;
    const PERIOD = 2300;
    const LOOP_END = LOOP_START + PERIOD;
    const DURATION = LOOP_END + 640;

    // [hop, shiftX, stretch, lean, tilt]
    const BASE_BODY = [0.22, 1.05, 0.015, 1.25, 8.8];
    // [ear, earShift, brow, cheek, smile, footLift]
    const BASE_FACE = [0.55, 0.42, 0.65, 0.10, 0, 0.15];

    const INTRO_BODY = [
        [0, null, 0, 0, 0, 0, 0],
        // Startled micro-hop when the secret becomes plain text
        [110, 'snap', 0.62, 0.25, 0.055, 0.35, 2.2],
        // Polite lean-away recoil right as the eye morphs and slashes shut
        [340, 'out', 0.32, 1.22, 0.028, 1.48, 10.4],
        [490, 'out', 0.12, 1.12, 0.008, 1.32, 9.4],
        [LOOP_START, 'smooth', ...BASE_BODY],
    ];
    const INTRO_FACE = [
        [0, null, 0, 0, 0, 0, 0, 0],
        [115, 'snap', 1.15, 0.18, 0.68, 0.08, 0, 0.85],
        [350, 'out', 0.68, 0.52, 0.72, 0.12, 0, 0.28],
        [LOOP_START, 'smooth', ...BASE_FACE],
    ];

    // Calm leaned-away breathing hold -> gentle "nope, not looking" head-shake -> settle
    const CYCLE_BODY = [
        [0, null, ...BASE_BODY],
        [680, 'smooth', 0.36, 1.12, 0.026, 1.32, 9.3],
        // Polite "nope" head-shake
        [980, 'smooth', 0.16, 0.58, 0.008, 0.72, 4.8],
        [1280, 'smooth', 0.30, 1.32, 0.022, 1.52, 11.2],
        [1560, 'smooth', 0.18, 0.88, 0.010, 1.08, 7.6],
        [1880, 'smooth', 0.28, 1.10, 0.020, 1.30, 9.1],
        [PERIOD, 'smooth', ...BASE_BODY],
    ];
    const CYCLE_FACE = [
        [0, null, ...BASE_FACE],
        [695, 'smooth', 0.68, 0.46, 0.68, 0.12, 0, 0.22],
        [1000, 'smooth', 0.38, 0.18, 0.62, 0.06, 0, 0.10],
        [1300, 'smooth', 0.72, 0.58, 0.68, 0.12, 0, 0.25],
        [1580, 'smooth', 0.48, 0.34, 0.64, 0.08, 0, 0.12],
        [1900, 'smooth', 0.60, 0.44, 0.66, 0.10, 0, 0.18],
        [PERIOD, 'smooth', ...BASE_FACE],
    ];

    const OUTRO_BODY = [
        [LOOP_END, null, ...BASE_BODY],
        [LOOP_END + 340, 'backOut', 0.20, -0.06, 0.024, -0.14, -0.8],
        [DURATION, 'smooth', 0, 0, 0, 0, 0],
    ];
    const OUTRO_FACE = [
        [LOOP_END, null, ...BASE_FACE],
        [LOOP_END + 200, 'smooth', 0.48, 0.28, 0.56, 0.12, 0, 0.08],
        [LOOP_END + 440, 'backOut', 0.42, 0, 0.20, 0.36, 4, 0],
        [DURATION, 'smooth', 0, 0, 0, 0, 0, 0],
    ];

    // [t, easing, morph, slash, archGazeX, archLift, pupilX]
    const INTRO_MORPH = [
        [0, null, 0, 0, 0, 0, 0],
        [105, 'snap', 0, 0, -0.85, 0.22, -0.85],
        [325, 'out', 1, 0, 0, 0, -0.55],
        [360, 'smooth', 1, 0, 0, 0, 0],
        [525, 'snap', 1, 1, 0, 0, 0],
        [LOOP_START, 'linear', 1, 1, 0, 0, 0],
    ];
    const OUTRO_MORPH = [
        [LOOP_END, null, 1, 1, 0, 0, 0],
        [LOOP_END + 200, 'in', 1, 0, 0, 0, 0],
        [LOOP_END + 480, 'out', 0, 0, 0, 0, 0],
        [DURATION, 'linear', 0, 0, 0, 0, 0],
    ];

    function phased(intro, cycle, outro, t, rig) {
        if (t < LOOP_START) return rig.trackAt(intro, t);
        if (t < LOOP_END) return rig.trackAt(cycle, (t - LOOP_START) % PERIOD);
        return rig.trackAt(outro, t) || outro[outro.length - 1].slice(2);
    }

    const SLASH_TICKS = [[5.4, 11.0, 2.2, 10.0], [5.0, 16.0, 1.8, 16.0]];

    return {
        id: 'setup-privacy-avert',
        family: 'Setup',
        variant: 'Eye-Off (Strictly Not Looking)',
        order: 201,
        description: 'Flinches politely away when a secret is revealed in plain text, morphing its arch into a chunky slashed eye-off icon with an occasional "nope" head-shake in a calm seamless loop.',
        duration: DURATION,
        keyTimes: [0, 110, 325, 920, 1600, 1900, 2600, 3240, DURATION],
        render(elapsed, colors, rig) {
            if (elapsed <= 0 || elapsed >= this.duration) {
                return rig.composeSvg({ colors, clipId: 'c-' + this.id });
            }
            const [hop, shiftX, stretch, lean, tilt] = phased(INTRO_BODY, CYCLE_BODY, OUTRO_BODY, elapsed, rig);
            const [ear, earShift, brow, cheek, smile, footLift] = phased(INTRO_FACE, CYCLE_FACE, OUTRO_FACE, elapsed, rig);

            let morph = 1;
            let slash = 1;
            let archGazeX = 0;
            let archLift = 0;
            let pupilX = 0;
            if (elapsed < LOOP_START) {
                [morph, slash, archGazeX, archLift, pupilX] = rig.trackAt(INTRO_MORPH, elapsed);
            } else if (elapsed >= LOOP_END) {
                [morph, slash, archGazeX, archLift, pupilX] = rig.trackAt(OUTRO_MORPH, elapsed) || [0, 0, 0, 0, 0];
            }

            const eyeCustom = rig.eyeMorphEyeOff({
                morph,
                slash,
                cx: 15.6,
                cy: 16.25,
                rx: 4.65,
                ry: 3.20,
                pupilX,
                archGazeX,
                archLift,
                strokeWidth: 2.45,
                slashWidth: 2.45,
                color: colors.accent,
                halo: colors.bg,
            });

            const overlay = rig.actionLines({
                lines: SLASH_TICKS,
                elapsed,
                start: 350,
                end: 580,
                colors,
                stagger: 16,
            });

            return rig.composeSvg({
                colors,
                clipId: 'c-' + this.id,
                pose: {
                    body: { hop, shiftX, stretch, lean, tilt },
                    face: { ear, earShift, brow, cheek, smile, footLift },
                },
                eyeCustom,
                overlay,
                shadow: null,
            });
        },
    };
});
