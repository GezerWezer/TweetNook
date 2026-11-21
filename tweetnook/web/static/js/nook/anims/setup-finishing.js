'use strict';
(function (root, factory) {
    const anim = factory();
    if (typeof module !== 'undefined' && module.exports) module.exports = anim;
    if (root) (root.NOOK_ANIMS = root.NOOK_ANIMS || {})[anim.id] = anim;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
    // Finishing setup: calm, steady continuous arc morph (zero thin spokes, zero shrink-and-swap)!
    // Nook's 4px arch eye smoothly curls into a chunky 3.45px loading arc that rotates steadily
    // once every 1.5s with a single gentle breathing sway per turn (exact seam=0), then uncurls back.
    const LOOP_START = 500;
    const PERIOD = 1500;
    const LOOP_END = LOOP_START + PERIOD;
    const DURATION = LOOP_END + 640;

    // [hop, shiftX, stretch, lean, tilt]
    const BASE_BODY = [0.05, 0, 0.008, -0.10, -0.6];
    // [ear, earShift, brow, cheek, smile, footLift]
    const BASE_FACE = [0.75, 0, 0.56, 0.65, 7, 0];

    const INTRO_BODY = [
        [0, null, 0, 0, 0, 0, 0],
        [200, 'in', -0.32, 0, -0.038, 0, 0],
        [360, 'out', 0.20, 0, 0.025, -0.12, -0.8],
        [LOOP_START, 'smooth', ...BASE_BODY],
    ];
    const INTRO_FACE = [
        [0, null, 0, 0, 0, 0, 0, 0],
        [210, 'in', 0.35, 0, 0.28, 0.35, 4, 0],
        [370, 'out', 0.86, 0, 0.64, 0.70, 8, 0.16],
        [LOOP_START, 'smooth', ...BASE_FACE],
    ];

    // One calm, gentle breathing sway per full 360-degree spinner revolution
    const CYCLE_BODY = [
        [0, null, ...BASE_BODY],
        [375, 'smooth', 0.32, 0.14, 0.032, 0.18, 1.1],
        [750, 'smooth', 0.02, 0, 0.004, -0.08, -0.5],
        [1125, 'smooth', 0.32, -0.14, 0.032, -0.18, -1.1],
        [PERIOD, 'smooth', ...BASE_BODY],
    ];
    const CYCLE_FACE = [
        [0, null, ...BASE_FACE],
        [395, 'smooth', 0.90, 0.12, 0.64, 0.80, 9, 0.24],
        [770, 'smooth', 0.72, 0, 0.54, 0.62, 7, 0],
        [1145, 'smooth', 0.90, -0.12, 0.64, 0.80, 9, 0.24],
        [PERIOD, 'smooth', ...BASE_FACE],
    ];

    const OUTRO_BODY = [
        [LOOP_END, null, ...BASE_BODY],
        [LOOP_END + 220, 'in', -0.30, 0, -0.036, 0, 0],
        [LOOP_END + 440, 'out', 0.24, 0, 0.028, 0, 0],
        [DURATION, 'smooth', 0, 0, 0, 0, 0],
    ];
    const OUTRO_FACE = [
        [LOOP_END, null, ...BASE_FACE],
        [LOOP_END + 230, 'in', 0.36, 0, 0.26, 0.42, 5, 0],
        [LOOP_END + 455, 'out', 0.52, 0, 0.20, 0.58, 7, 0.10],
        [DURATION, 'smooth', 0, 0, 0, 0, 0, 0],
    ];

    function phased(intro, cycle, outro, t, rig) {
        if (t < LOOP_START) return rig.trackAt(intro, t);
        if (t < LOOP_END) return rig.trackAt(cycle, (t - LOOP_START) % PERIOD);
        return rig.trackAt(outro, t) || outro[outro.length - 1].slice(2);
    }

    return {
        id: 'setup-finishing',
        family: 'Setup',
        variant: 'Spinning Arc Eye (Saving)',
        order: 206,
        description: 'Smoothly curls its 4px eye arch into a chunky loading arc that rotates steadily 360° inside its face with a calm breathing sway in an exact seamless loop, then uncurls back to neutral.',
        duration: DURATION,
        keyTimes: [0, 220, 500, 875, 1250, 1625, 2000, 2340, DURATION],
        render(elapsed, colors, rig) {
            if (elapsed <= 0 || elapsed >= this.duration) {
                return rig.composeSvg({ colors, clipId: 'c-' + this.id });
            }
            const [hop, shiftX, stretch, lean, tilt] = phased(INTRO_BODY, CYCLE_BODY, OUTRO_BODY, elapsed, rig);
            const [ear, earShift, brow, cheek, smile, footLift] = phased(INTRO_FACE, CYCLE_FACE, OUTRO_FACE, elapsed, rig);

            let eyeCustom = null;
            if (elapsed < LOOP_START) {
                const u = elapsed / LOOP_START;
                const m = rig.EASING.smooth(u);
                eyeCustom = rig.eyeMorphArc({
                    morph: m,
                    cx: 16.0,
                    cy: 16.4,
                    rx: 3.45,
                    ry: 3.45,
                    startDeg: 360,
                    sweepDeg: 245,
                    strokeWidth: 3.45,
                    color: colors.accent,
                });
            } else if (elapsed < LOOP_END) {
                const p = (elapsed - LOOP_START) % PERIOD;
                const u = p / PERIOD;
                const angle = u * 360;
                const sweep = 245 + 24 * Math.sin(u * Math.PI * 2);
                eyeCustom = rig.eyeMorphArc({
                    morph: 1,
                    cx: 16.0,
                    cy: 16.4,
                    rx: 3.45,
                    ry: 3.45,
                    startDeg: angle,
                    sweepDeg: sweep,
                    strokeWidth: 3.45,
                    color: colors.accent,
                });
            } else {
                const u = (elapsed - LOOP_END) / (DURATION - LOOP_END);
                const m = 1 - rig.EASING.smooth(u);
                eyeCustom = rig.eyeMorphArc({
                    morph: m,
                    cx: 16.0,
                    cy: 16.4,
                    rx: 3.45,
                    ry: 3.45,
                    startDeg: 0,
                    sweepDeg: 245,
                    strokeWidth: 3.45,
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
