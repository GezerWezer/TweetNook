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
    const PERIOD = 2200;
    const LOOP_END = LOOP_START + PERIOD;
    const LOOP = [LOOP_START, LOOP_END];
    const DURATION = LOOP_END + 1360;

    // loupe: [cx, cy, r, handleDeg, scale, opacity, magWeight, gazePull]
    const SEAM_LOUPE = [8.600356, 18.435391, 4.8, 51.747341, 1, 1, 1, 0.65];

    const INTRO_LOUPE = [
        [0, null, 10.2, 24.6, 4.6, 138, 0, 0, 0, 0.65],
        [162, 'linear', 10.2, 24.6, 4.6, 138, 0, 0, 0, 0.65],
        [300, 'backOut', 11.4, 18.2, 4.85, 76, 1.0, 1, 0.10, 0.65],
        [LOOP_START, 'out', ...SEAM_LOUPE],
    ];

    // Loop cycle: lift loupe close in front of eye -> giant magnified eye darts left, then right
    // -> lower loupe to chin level and cock head to squint suspiciously over the rim + skeptical blink
    // -> settle back into SEAM.
    const CYCLE_BODY = [
        [0, null, ...SEAM_BODY],
        [340, 'backOut', 0.22, -0.15, 0.03, -0.25, -0.6],
        [540, 'smooth', 0.18, -0.45, 0.02, -0.75, -2.0],
        [660, 'smooth', 0.18, -0.45, 0.02, -0.75, -2.0],
        [840, 'snap', 0.18, 0.48, 0.02, 0.80, 2.2],
        [1020, 'smooth', 0.16, 0.45, 0.02, 0.75, 2.0],
        // Dip glass & cock head to peek suspiciously over the rim
        [1310, 'backOut', -0.34, 0.35, -0.07, 1.10, 6.6],
        [1520, 'smooth', -0.36, 0.38, -0.07, 1.15, 6.8],
        [1610, 'in', -0.48, 0.34, -0.09, 1.05, 6.2],
        [1760, 'out', -0.34, 0.36, -0.07, 1.10, 6.5],
        [1850, 'smooth', -0.34, 0.32, -0.07, 1.00, 6.0],
        [PERIOD, 'smooth', ...SEAM_BODY],
    ];
    const CYCLE_FACE = [
        [0, null, ...SEAM_FACE],
        [360, 'out', 0.58, -0.10, 0.25, 0.25, 0, 0.15],
        [560, 'smooth', 0.82, -0.35, 0.22, 0.20, -2, 0.10],
        [670, 'smooth', 0.80, -0.32, 0.20, 0.20, -2, 0.10],
        [855, 'snap', 0.72, 0.35, 0.22, 0.22, -2, 0.10],
        [1030, 'smooth', 0.65, 0.32, 0.18, 0.20, -3, 0.10],
        // Skeptical perked ear + deeply furrowed brow peeking over the glass
        [1330, 'backOut', 1.12, 0.25, -1.32, 0.05, -10, 0.25],
        [1540, 'smooth', 1.18, 0.28, -1.36, 0.05, -10, 0.25],
        [1630, 'in', 0.82, 0.20, -1.42, 0.00, -11, 0.10],
        [1780, 'out', 1.16, 0.26, -1.32, 0.08, -9, 0.22],
        [1870, 'smooth', 1.05, 0.20, -1.30, 0.08, -9, 0.20],
        [PERIOD, 'smooth', ...SEAM_FACE],
    ];
    const CYCLE_EYE = [
        [0, null, ...SEAM_EYE],
        [340, 'out', 2.40, -0.25, 0.05, 0.05, 0.82, 3.65],
        // Giant magnified eye darts left, holds, then snaps right
        [530, 'snap', 2.35, -1.45, 0.05, 0.18, 0.82, 3.65],
        [660, 'smooth', 2.35, -1.40, 0.05, 0.16, 0.82, 3.65],
        [830, 'snap', 2.35, 1.50, 0.05, -0.18, 0.82, 3.65],
        [1015, 'smooth', 2.30, 1.45, 0.05, -0.16, 0.82, 3.65],
        // Lower glass: sharp suspicious squint over the top rim
        [1300, 'out', 1.65, 0.65, 0.56, -0.45, 0.86, 3.70],
        [1520, 'smooth', 1.62, 0.68, 0.58, -0.46, 0.86, 3.70],
        // Quick skeptical blink while peeking over the rim
        [1595, 'in', -0.25, 0.55, 0.35, -0.20, 0.96, 3.80],
        [1645, 'linear', -0.25, 0.55, 0.35, -0.20, 0.96, 3.80],
        [1745, 'snap', 1.68, 0.65, 0.56, -0.45, 0.86, 3.70],
        [1850, 'smooth', 1.64, 0.60, 0.50, -0.42, 0.86, 3.70],
        [PERIOD, 'smooth', ...SEAM_EYE],
    ];
    const CYCLE_LOUPE = [
        [0, null, ...SEAM_LOUPE],
        [350, 'backOut', 15.8, 16.5, 5.95, 112, 1.0, 1, 1.0, 0.14],
        [540, 'smooth', 15.1, 16.5, 6.00, 104, 1.0, 1, 1.0, 0.14],
        [660, 'smooth', 15.1, 16.5, 6.00, 104, 1.0, 1, 1.0, 0.14],
        [840, 'snap', 16.9, 16.5, 6.00, 120, 1.0, 1, 1.0, 0.14],
        [1020, 'smooth', 16.8, 16.5, 5.95, 119, 1.0, 1, 1.0, 0.14],
        // Dip glass to chin level so Nook peeks right over the top rim
        [1310, 'backOut', 16.5, 23.4, 4.40, 158, 1.0, 1, 0.0, 0.65],
        [1840, 'smooth', 16.4, 23.5, 4.40, 156, 1.0, 1, 0.0, 0.65],
        [PERIOD, 'smooth', ...SEAM_LOUPE],
    ];

    const OUTRO = detective.outro(LOOP_END, DURATION);
    const OUTRO_LOUPE = [
        [LOOP_END, null, ...SEAM_LOUPE],
        [LOOP_END + 105, 'smooth', 8.5, 18.3, 4.92, 52, 1.02, 1, 0.15, 0.65],
        [LOOP_END + 320, 'out', 9.2, 20.6, 4.25, 42, 0.92, 1, 0, 0.65],
        [LOOP_END + 680, 'smooth', 10.6, 20.2, 4.30, 50, 0.93, 1, 0, 0.65],
        [LOOP_END + 900, 'in', 11.4, 22.8, 4.05, 96, 0.52, 0.80, 0, 0.65],
        [LOOP_END + 1010, 'in', 9.8, 25.0, 3.55, 148, 0, 0, 0, 0.65],
        [DURATION, 'linear', 9.8, 25.0, 3.55, 148, 0, 0, 0, 0.65],
    ];
    const EXCLAIM_TRACK = detective.exclaimTrack(LOOP_END, DURATION);

    const TRACKS = {
        body: [INTRO_BODY, CYCLE_BODY, OUTRO.body],
        face: [INTRO_FACE, CYCLE_FACE, OUTRO.face],
    };

    return {
        id: 'searching-detective-closeup',
        family: 'Searching',
        variant: 'Detective Lens Peer & Squint',
        order: 22,
        description: 'Alternative detective loop: Nook holds the magnifying glass right up to its eye—darting its huge magnified eye left and right—then dips the glass to squint skeptically over the top rim with a quick blink before returning to stance.',
        duration: DURATION,
        keyTimes: [0, 300, 1180, 2040, 2240, 2820, 3140, 3760, DURATION],
        loop: [LOOP_START, LOOP_END],
        marks: { sweep: LOOP_START, found: LOOP_END },

        render(elapsed, colors, rig) {
            const { clamp, lerp } = rig;
            const { body, face } = rig.loopPoseAt(elapsed, LOOP, TRACKS);
            const [baseRise, baseGazeX, baseLift, baseSlant, baseWidth, baseStrokeW] = rig.phased(elapsed, LOOP, INTRO_EYE, CYCLE_EYE, OUTRO.eye);
            let [lx, ly, lr, lAngle, lScale, lOpacity, magWeight, gazePull] = rig.phased(elapsed, LOOP, INTRO_LOUPE, CYCLE_LOUPE, OUTRO_LOUPE);

            const [eyeWorldX, eyeWorldY] = rig.worldPoint(body, 16 + baseGazeX, 17.0 - baseLift);
            const distToEye = Math.hypot(lx - eyeWorldX, ly - eyeWorldY);
            const prox = clamp(1 - distToEye / 4.5, 0, 1);
            const mag = prox * prox * (3 - 2 * prox) * lOpacity * magWeight;

            const eyeRise = lerp(baseRise, 5.55, mag);
            const eyeGazeX = lerp(baseGazeX, 0.08, mag * gazePull);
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
