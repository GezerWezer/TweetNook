'use strict';
(function (root, factory) {
    const anim = factory();
    if (typeof module !== 'undefined' && module.exports) module.exports = anim;
    if (root) (root.NOOK_ANIMS = root.NOOK_ANIMS || {})[anim.id] = anim;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
    // Intro (calmly pulls brow & ear down to cover its eye), exact seamless loop (holds covered,
    // slowly sneaks one guilty micro-peek with a readable hold, snaps shut!), and gentle outro.
    // The loop is four peek cycles, each after a different, long hold, so the peeks are rare and
    // don't come on a steady beat.
    const LOOP_START = 560;
    const PERIOD = 2300;
    const HOLDS = [1800, 5200, 3400, 6800];
    const LOOP_LEN = HOLDS.reduce((sum, hold) => sum + hold + PERIOD, 0);
    const LOOP_END = LOOP_START + LOOP_LEN;
    const DURATION = LOOP_END + 620;

    // Loop time to [time within a peek cycle, or null while holding; hold progress 0..1].
    function cycleTime(p) {
        for (const hold of HOLDS) {
            if (p < hold) return [null, p / hold];
            p -= hold;
            if (p < PERIOD) return [p, 0];
            p -= PERIOD;
        }
        return [0, 0];
    }

    // [hop, shiftX, stretch, lean, tilt]
    const BASE_BODY = [-0.85, 0.35, -0.10, 0.45, 2.6];
    // [ear, earShift, brow, cheek, smile, footLift]
    const BASE_FACE = [-1.25, 1.05, -1.55, 0.35, 4, 0];
    // [rise, gazeX, lift, slant, widthScale]
    const BASE_EYE = [-1.05, 0.10, 0.90, 0.06, 0.96];

    const INTRO_BODY = [
        [0, null, 0, 0, 0, 0, 0],
        [110, 'snap', 0.32, 0.22, 0.036, 0.32, 1.8],
        [350, 'out', -1.02, 0.44, -0.125, 0.62, 3.5],
        [LOOP_START, 'smooth', ...BASE_BODY],
    ];
    const INTRO_FACE = [
        [0, null, 0, 0, 0, 0, 0, 0],
        [115, 'snap', 0.72, 0.14, 0.28, 0.15, 2, 0.35],
        [360, 'out', -1.42, 1.22, -1.58, 0.44, 5, 0],
        [LOOP_START, 'smooth', ...BASE_FACE],
    ];
    const INTRO_EYE = [
        [0, null, 4.0, 0, 0, 0, 1.0],
        [105, 'snap', 4.50, -0.50, 0.25, -0.08, 0.98],
        [330, 'in', -1.18, 0.10, 0.92, 0.08, 0.95],
        [LOOP_START, 'smooth', ...BASE_EYE],
    ];

    // One calm loop cycle: covered hold -> slow guilty peek + readable hold -> snappy slam shut -> settle
    const CYCLE_BODY = [
        [0, null, ...BASE_BODY],
        [720, 'smooth', -0.94, 0.40, -0.11, 0.48, 2.8],
        // Tentative guilty peek!
        [1040, 'smooth', -0.52, -0.25, -0.05, -0.35, -2.0],
        [1380, 'smooth', -0.50, -0.30, -0.05, -0.40, -2.2],
        // Caught itself — snaps tightly shut again!
        [1520, 'snap', -1.22, 0.62, -0.145, 0.82, 4.6],
        [1820, 'out', -0.92, 0.42, -0.11, 0.52, 3.0],
        [PERIOD, 'smooth', ...BASE_BODY],
    ];
    const CYCLE_FACE = [
        [0, null, ...BASE_FACE],
        [720, 'smooth', -1.30, 1.10, -1.60, 0.38, 4, 0],
        // Slowly lifts brow/ear for a tiny peek
        [1055, 'smooth', -0.45, 0.20, -0.85, 0.60, 7, 0],
        [1390, 'smooth', -0.40, 0.15, -0.80, 0.65, 7, 0],
        // Snaps back down tight!
        [1535, 'snap', -1.48, 1.28, -1.66, 0.20, 2, 0.32],
        [1840, 'out', -1.30, 1.12, -1.62, 0.35, 4, 0],
        [PERIOD, 'smooth', ...BASE_FACE],
    ];
    const CYCLE_EYE = [
        [0, null, ...BASE_EYE],
        [720, 'smooth', -1.10, 0.12, 0.62, 0.06, 0.96],
        // Narrow sly peek left toward the input field
        [1050, 'out', 1.65, -1.35, 0.25, -0.22, 0.94],
        [1380, 'smooth', 1.75, -1.45, 0.28, -0.24, 0.94],
        // Slam shut!
        [1505, 'snap', -1.32, 0.25, 0.55, 0.12, 0.95],
        [1820, 'out', -1.10, 0.12, 0.62, 0.06, 0.96],
        [PERIOD, 'smooth', ...BASE_EYE],
    ];

    const OUTRO_BODY = [
        [LOOP_END, null, ...BASE_BODY],
        [LOOP_END + 300, 'backOut', 0.22, 0, 0.032, -0.14, -0.8],
        [DURATION, 'smooth', 0, 0, 0, 0, 0],
    ];
    const OUTRO_FACE = [
        [LOOP_END, null, ...BASE_FACE],
        [LOOP_END + 315, 'backOut', 0.52, 0, 0.24, 0.60, 7, 0.12],
        [DURATION, 'smooth', 0, 0, 0, 0, 0, 0],
    ];
    const OUTRO_EYE = [
        [LOOP_END, null, ...BASE_EYE],
        [LOOP_END + 290, 'backOut', 4.25, 0, 0.18, 0, 1.0],
        [DURATION, 'smooth', 4.0, 0, 0, 0, 1.0],
    ];

    function phased(intro, cycle, outro, t, rig) {
        if (t < LOOP_START) return rig.trackAt(intro, t);
        if (t < LOOP_END) {
            const [p] = cycleTime(t - LOOP_START);
            return p === null ? cycle[0].slice(2) : rig.trackAt(cycle, p);
        }
        return rig.trackAt(outro, t) || outro[outro.length - 1].slice(2);
    }

    const SNAP_LINES = [[10.2, 7.6, 8.2, 5.2], [15.8, 6.8, 16.0, 4.0]];

    function renderOverlay(elapsed, colors, rig) {
        if (elapsed < LOOP_START || elapsed >= LOOP_END) return '';
        const [p] = cycleTime(elapsed - LOOP_START);
        if (p === null) return '';
        return rig.actionLines({ lines: SNAP_LINES, elapsed: p, start: 1460, end: 1740, colors, stagger: 18 });
    }

    return {
        id: 'setup-privacy-cover',
        family: 'Setup',
        variant: 'Covering Eyes (No Peeking)',
        order: 200,
        description: 'Politely tucks its ear and brow down over its tightly shut eye while you enter a secret; sneaks a tiny guilty micro-peek, after a different wait each time, before snapping right back shut in a calm seamless loop.',
        duration: DURATION,
        keyTimes: [0, 110, 350, 920, ...[1780, 2060, 2440, 3140].map(t => t + HOLDS[0]), DURATION],
        render(elapsed, colors, rig) {
            if (elapsed <= 0 || elapsed >= this.duration) {
                return rig.composeSvg({ colors, clipId: 'c-' + this.id });
            }
            let [hop, shiftX, stretch, lean, tilt] = phased(INTRO_BODY, CYCLE_BODY, OUTRO_BODY, elapsed, rig);
            const [ear, earShift, brow, cheek, smile, footLift] = phased(INTRO_FACE, CYCLE_FACE, OUTRO_FACE, elapsed, rig);
            const eye = phased(INTRO_EYE, CYCLE_EYE, OUTRO_EYE, elapsed, rig);
            // A slow breath while it holds covered, so a long hold doesn't read as frozen.
            if (elapsed >= LOOP_START && elapsed < LOOP_END) {
                const [p, held] = cycleTime(elapsed - LOOP_START);
                if (p === null) {
                    const breath = Math.sin(Math.PI * held);
                    hop -= 0.12 * breath;
                    stretch -= 0.015 * breath;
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
                overlay: renderOverlay(elapsed, colors, rig),
                shadow: null,
            });
        },
    };
});
