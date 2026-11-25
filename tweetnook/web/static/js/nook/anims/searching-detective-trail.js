'use strict';
(function (root, factory) {
    const node = typeof module !== 'undefined' && module.exports;
    const rig = node ? require('../rig.js') : root.NookRig;
    const detective = node ? require('./families/detective.js') : root.NookFamilies['detective'];
    rig.defineAnim(factory(rig, detective), root, node && module);
})(typeof globalThis !== 'undefined' ? globalThis : this, function (rig, detective) {
    // Shared detective seam at LOOP_START and LOOP_END matches searching-detective at 620ms
    // byte-for-byte (ignoring clipId) so NookPlayer can swap variants seamlessly mid-loop.
    const {
        LOOP_START, SEAM_BODY, SEAM_FACE, SEAM_EYE, INTRO_BODY, INTRO_FACE, INTRO_EYE, loupeMarkup,
    } = detective;
    const PERIOD = 2100;
    const LOOP_END = LOOP_START + PERIOD;
    const LOOP = [LOOP_START, LOOP_END];
    const DURATION = LOOP_END + 1360;

    // loupe: [cx, cy, r, handleDeg, scale, opacity, magWeight]
    const SEAM_LOUPE = [8.600356, 18.435391, 4.8, 51.747341, 1, 1, 1];

    const INTRO_LOUPE = [
        [0, null, 10.2, 24.6, 4.6, 138, 0, 0, 0],
        [162, 'linear', 10.2, 24.6, 4.6, 138, 0, 0, 0],
        [300, 'backOut', 11.4, 18.2, 4.85, 76, 1.0, 1, 0.10],
        [LOOP_START, 'out', ...SEAM_LOUPE],
    ];

    // Loop cycle: dip low to follow a floor trail -> rise tall on tiptoe to inspect upper-right
    // -> diagonal sweep back across the eye (magnifying it) -> settle into SEAM.
    const CYCLE_BODY = [
        [0, null, ...SEAM_BODY],
        [370, 'smooth', -0.95, -0.55, -0.15, -0.80, -2.1],
        [740, 'smooth', -1.00, 0.60, -0.15, 0.95, 2.6],
        [1140, 'backOut', 0.36, 0.85, 0.045, 1.15, 3.2],
        [1480, 'smooth', 0.32, 0.80, 0.04, 1.05, 2.9],
        [1790, 'smooth', -0.28, -0.05, -0.09, -0.10, -0.4],
        [PERIOD, 'smooth', ...SEAM_BODY],
    ];
    const CYCLE_FACE = [
        [0, null, ...SEAM_FACE],
        [390, 'smooth', -0.30, -0.40, -1.30, 0.10, -11, 0.45],
        [760, 'smooth', -0.15, 0.25, -1.20, 0.18, -9, 0.50],
        [1160, 'backOut', 0.82, 0.30, 0.65, 0.45, 5, 0.85],
        [1495, 'smooth', 0.68, 0.22, 0.50, 0.35, 3, 0.70],
        [1805, 'smooth', -0.15, -0.35, -0.75, 0.25, -5, 0.20],
        [PERIOD, 'smooth', ...SEAM_FACE],
    ];
    const CYCLE_EYE = [
        [0, null, ...SEAM_EYE],
        [370, 'smooth', 1.95, -0.55, -0.68, 0.28, 0.78, 3.55],
        [740, 'smooth', 2.00, 0.95, -0.62, -0.28, 0.78, 3.55],
        [1140, 'out', 3.55, 1.65, 1.05, -0.42, 0.88, 3.75],
        [1470, 'smooth', 2.65, 1.55, 0.95, -0.48, 0.82, 3.65],
        [1790, 'smooth', 2.25, -0.10, 0.05, 0.05, 0.78, 3.60],
        [PERIOD, 'smooth', ...SEAM_EYE],
    ];
    const CYCLE_LOUPE = [
        [0, null, ...SEAM_LOUPE],
        [360, 'smooth', 12.6, 20.5, 4.75, 42, 1.0, 1, 0.90],
        [550, 'smooth', 15.8, 19.8, 4.75, 88, 1.0, 1, 0.90],
        [740, 'smooth', 19.0, 20.4, 4.80, 134, 1.0, 1, 0.90],
        [1140, 'backOut', 22.4, 11.8, 4.90, 138, 1.0, 1, 0.90],
        [1480, 'smooth', 22.1, 12.0, 4.88, 134, 1.0, 1, 0.90],
        [1790, 'smooth', 15.8, 16.7, 5.65, 92, 1.0, 1, 1.0],
        [PERIOD, 'smooth', ...SEAM_LOUPE],
    ];

    const OUTRO = detective.outro(LOOP_END, DURATION);
    const OUTRO_LOUPE = [
        [LOOP_END, null, ...SEAM_LOUPE],
        [LOOP_END + 105, 'smooth', 8.5, 18.3, 4.92, 52, 1.02, 1, 0.15],
        [LOOP_END + 320, 'out', 9.2, 20.6, 4.25, 42, 0.92, 1, 0],
        [LOOP_END + 680, 'smooth', 10.6, 20.2, 4.30, 50, 0.93, 1, 0],
        [LOOP_END + 900, 'in', 11.4, 22.8, 4.05, 96, 0.52, 0.80, 0],
        [LOOP_END + 1010, 'in', 9.8, 25.0, 3.55, 148, 0, 0, 0],
        [DURATION, 'linear', 9.8, 25.0, 3.55, 148, 0, 0, 0],
    ];
    const EXCLAIM_TRACK = detective.exclaimTrack(LOOP_END, DURATION);

    const TRACKS = {
        body: [INTRO_BODY, CYCLE_BODY, OUTRO.body],
        face: [INTRO_FACE, CYCLE_FACE, OUTRO.face],
    };

    return {
        id: 'searching-detective-trail',
        family: 'Searching',
        variant: 'Detective High & Low Trail',
        order: 21,
        description: 'Alternative detective loop: Nook ducks low to follow a trail along the ground, stretches onto tiptoe to inspect the upper-right corner, then sweeps the loupe back across its eye into the shared detective stance.',
        duration: DURATION,
        keyTimes: [0, 300, 1020, 1840, 2410, 2720, 3040, 3660, DURATION],
        loop: [LOOP_START, LOOP_END],
        marks: { sweep: LOOP_START, found: LOOP_END },

        render(elapsed, colors, rig) {
            const { clamp, lerp } = rig;
            const { body, face } = rig.loopPoseAt(elapsed, LOOP, TRACKS);
            const { tilt } = body;
            const [baseRise, baseGazeX, baseLift, baseSlant, baseWidth, baseStrokeW] = rig.phased(elapsed, LOOP, INTRO_EYE, CYCLE_EYE, OUTRO.eye);
            let [lx, ly, lr, lAngle, lScale, lOpacity, magWeight] = rig.phased(elapsed, LOOP, INTRO_LOUPE, CYCLE_LOUPE, OUTRO_LOUPE);

            // Subtle wrist micro-tilt while inspecting high in the upper-right corner
            if (elapsed > LOOP_START + 1140 && elapsed < LOOP_START + 1500) {
                const u = (elapsed - (LOOP_START + 1140)) / 360;
                const env = Math.sin(u * Math.PI);
                lAngle += Math.sin(u * Math.PI * 2) * 4.2 * env;
                ly += Math.sin(u * Math.PI * 2) * 0.30 * env;
            }

            const [eyeWorldX, eyeWorldY] = rig.worldPoint(body, 16 + baseGazeX, 17.0 - baseLift);
            const distToEye = Math.hypot(lx - eyeWorldX, ly - eyeWorldY);
            const prox = clamp(1 - distToEye / 4.5, 0, 1);
            const mag = prox * prox * (3 - 2 * prox) * lOpacity * magWeight;

            const eyeRise = lerp(baseRise, 5.55, mag);
            const eyeGazeX = lerp(baseGazeX, 0.08, mag * 0.65);
            const eyeLift = baseLift + 0.65 * mag;
            const eyeSlant = baseSlant * (1 - 0.85 * mag);
            const eyeWidth = lerp(baseWidth, 0.98, mag);
            const eyeStrokeW = lerp(baseStrokeW, 4.85, mag);
            lr += 0.35 * mag;

            const eyeCustom = `<path fill="none" stroke="${colors.accent}" stroke-width="${eyeStrokeW.toFixed(2)}" `
                + `stroke-linecap="round" d="${rig.eyeArchPath([eyeRise, eyeGazeX, eyeLift, eyeSlant, eyeWidth])}"/>`;

            let clueFx = '';
            let exclaim = '';
            if (elapsed > LOOP_END) {
                const outT = elapsed - LOOP_END;
                if (outT > 15 && outT < 540) {
                    const u = (outT - 15) / 525;
                    const env = Math.sin(Math.min(1, u * 1.25) * Math.PI);
                    const mainOp = clamp(Math.sin(u * Math.PI) * 1.15, 0, 1);
                    clueFx += rig.sparkleMarkup({
                        cx: 7.4,
                        cy: 18.2,
                        size: 1.0 + 1.45 * env,
                        angle: 15 + u * 65,
                        strokeWidth: 1.75,
                        color: colors.accent,
                        opacity: mainOp,
                    });
                    if (outT > 85 && outT < 395) {
                        const u2 = (outT - 85) / 310;
                        clueFx += rig.sparkleMarkup({
                            cx: 10.2,
                            cy: 16.4,
                            size: 0.7 + 0.85 * Math.sin(u2 * Math.PI),
                            angle: 45 - u2 * 40,
                            strokeWidth: 1.45,
                            color: colors.accent,
                            opacity: 0.85 * Math.sin(u2 * Math.PI),
                        });
                    }
                }
                const [exScale, exOpacity, exYOff] = rig.trackAt(EXCLAIM_TRACK, elapsed) || [0, 0, 0.8];
                exclaim = rig.xdsIcon('exclamation', {
                    cx: 25.6,
                    cy: 7.5 + exYOff,
                    size: 6.4 * exScale,
                    angle: 10,
                    color: colors.accent,
                    opacity: exOpacity,
                    halo: colors.bg,
                    haloWidth: 1.55,
                });
            }

            const glintShift = clamp((lx - 16) * 2.2, -18, 18);
            const overlay = clueFx
                + loupeMarkup({
                    cx: lx,
                    cy: ly,
                    r: lr,
                    angle: lAngle,
                    scale: lScale,
                    opacity: lOpacity,
                    glintShift,
                    colors,
                    clamp,
                })
                + exclaim;

            return rig.composeSvg({
                colors,
                pose: { body, face },
                eyeCustom,
                overlay,
            });
        },
    };
});
