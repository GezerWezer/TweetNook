'use strict';
(function (root, factory) {
    const anim = factory();
    if (typeof module !== 'undefined' && module.exports) module.exports = anim;
    if (root) (root.NOOK_ANIMS = root.NOOK_ANIMS || {})[anim.id] = anim;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
    // Shared detective seam at LOOP_START and LOOP_END matches searching-detective at 620ms
    // byte-for-byte (ignoring clipId) so NookPlayer can swap variants seamlessly mid-loop.
    const LOOP_START = 620;
    const PERIOD = 2100;
    const LOOP_END = LOOP_START + PERIOD;
    const DURATION = LOOP_END + 1360;

    // Exact seam pose from searching-detective @ 620ms
    // body:  [hop, shiftX, stretch, lean, tilt]
    const SEAM_BODY = [-0.380054, -1.300134, -0.120013, -2.050134, -4.200268];
    // face:  [ear, earShift, brow, cheek, smile, footLift]
    const SEAM_FACE = [0.148141, -0.546754, -1.249705, 0.200148, -9.997049, 0.348967];
    // eye:   [rise, gazeX, lift, slant, widthScale, strokeW]
    const SEAM_EYE = [2.000281, -1.998736, -0.149860, 0.549579, 0.730056, 3.55];
    // loupe: [cx, cy, r, handleDeg, scale, opacity, magWeight]
    const SEAM_LOUPE = [8.600356, 18.435391, 4.8, 51.747341, 1, 1, 1];

    const INTRO_BODY = [
        [0, null, 0, 0, 0, 0, 0],
        [126, 'out', 0.34, 0.10, 0.04, 0.20, 0.6],
        [300, 'backOut', -0.45, -0.35, -0.14, -0.65, -1.6],
        [LOOP_START, 'smooth', ...SEAM_BODY],
    ];
    const INTRO_FACE = [
        [0, null, 0, 0, 0, 0, 0, 0],
        [144, 'out', 0.52, 0.10, 0.35, 0.10, 2, 0],
        [318, 'backOut', -0.48, 0.55, -1.15, 0.25, -9, 0],
        [LOOP_START, 'smooth', ...SEAM_FACE],
    ];
    const INTRO_EYE = [
        [0, null, 4, 0, 0, 0, 1, 4],
        [132, 'out', 4.30, 0, 0.15, 0, 1.02, 4],
        [300, 'out', 2.10, -0.55, -0.15, 0.30, 0.76, 3.6],
        [LOOP_START, 'smooth', ...SEAM_EYE],
    ];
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

    // Outro: spots a sparkling clue in the left lens, perked ! hop, stows loupe, settles to neutral.
    const OUTRO_BODY = [
        [LOOP_END, null, ...SEAM_BODY],
        [LOOP_END + 95, 'smooth', -0.42, -1.15, -0.13, -1.75, -3.5],
        [LOOP_END + 165, 'in', -0.60, -0.72, -0.16, -0.95, -1.7],
        [LOOP_END + 320, 'out', 0.72, 0.25, 0.04, 0.30, 1.8],
        [LOOP_END + 520, 'smooth', 0.58, 0.18, 0.025, 0.15, 1.1],
        [LOOP_END + 720, 'in', -0.28, 0.08, -0.09, 0.22, 0.6],
        [LOOP_END + 980, 'smooth', 0.06, 0.30, 0.015, 0.48, 1.1],
        [LOOP_END + 1170, 'smooth', -0.03, -0.06, -0.015, -0.12, -0.30],
        [DURATION - 50, 'smooth', 0, 0, 0, 0, 0],
        [DURATION, 'linear', 0, 0, 0, 0, 0],
    ];
    const OUTRO_FACE = [
        [LOOP_END, null, ...SEAM_FACE],
        [LOOP_END + 90, 'backOut', 0.95, -0.20, 0.85, 0.88, 8, 0.10],
        [LOOP_END + 165, 'in', 0.85, -0.16, 0.78, 0.98, 10, 0],
        [LOOP_END + 320, 'out', 0.62, -0.12, 0.65, 1.40, 15, 1.10],
        [LOOP_END + 740, 'out', -0.26, 0.12, 0.32, 0.95, 10, 0],
        [LOOP_END + 985, 'smooth', 0.22, 0.12, 0.12, 0.45, 4.5, 0.10],
        [LOOP_END + 1185, 'smooth', -0.04, -0.03, -0.03, 0.08, 1.0, 0],
        [DURATION - 45, 'smooth', 0, 0, 0, 0, 0, 0],
        [DURATION, 'linear', 0, 0, 0, 0, 0, 0],
    ];
    const OUTRO_EYE = [
        [LOOP_END, null, ...SEAM_EYE],
        [LOOP_END + 95, 'backOut', 5.00, -1.35, 0.45, 0.15, 1.05, 4.15],
        [LOOP_END + 165, 'in', 4.50, -1.00, 0.25, 0, 1.02, 4.05],
        [LOOP_END + 320, 'out', 4.82, -0.45, 0.55, 0.08, 1.04, 4.05],
        [LOOP_END + 730, 'smooth', 3.68, -0.15, 0.15, 0, 1.02, 4.0],
        [LOOP_END + 985, 'smooth', 4.08, 0.35, 0.05, -0.08, 1.0, 4.0],
        [LOOP_END + 1185, 'smooth', 3.96, -0.04, 0, 0, 1, 4],
        [DURATION - 45, 'smooth', 4, 0, 0, 0, 1, 4],
        [DURATION, 'linear', 4, 0, 0, 0, 1, 4],
    ];
    const OUTRO_LOUPE = [
        [LOOP_END, null, ...SEAM_LOUPE],
        [LOOP_END + 105, 'smooth', 8.5, 18.3, 4.92, 52, 1.02, 1, 0.15],
        [LOOP_END + 320, 'out', 9.2, 20.6, 4.25, 42, 0.92, 1, 0],
        [LOOP_END + 680, 'smooth', 10.6, 20.2, 4.30, 50, 0.93, 1, 0],
        [LOOP_END + 900, 'in', 11.4, 22.8, 4.05, 96, 0.52, 0.80, 0],
        [LOOP_END + 1010, 'in', 9.8, 25.0, 3.55, 148, 0, 0, 0],
        [DURATION, 'linear', 9.8, 25.0, 3.55, 148, 0, 0, 0],
    ];
    const EXCLAIM_TRACK = [
        [LOOP_END, null, 0, 0, 1.8],
        [LOOP_END + 65, 'linear', 0, 0, 1.8],
        [LOOP_END + 165, 'backOut', 1.12, 1, -0.2],
        [LOOP_END + 320, 'out', 1.0, 1, -0.6],
        [LOOP_END + 620, 'smooth', 0.96, 0.95, -0.5],
        [LOOP_END + 760, 'in', 0, 0, 0.8],
        [DURATION, 'linear', 0, 0, 0.8],
    ];

    function phased(intro, cycle, outro, t, rig) {
        if (t < LOOP_START) return rig.trackAt(intro, t);
        if (t < LOOP_END) return rig.trackAt(cycle, t - LOOP_START);
        return rig.trackAt(outro, t) || outro[outro.length - 1].slice(2);
    }

    function worldPoint(x, y, body) {
        const scaleY = Math.max(0.4, 1 + body.stretch);
        const scaleX = 1 / Math.sqrt(scaleY);
        const shear = -body.lean / 19;
        const rad = body.tilt * Math.PI / 180;
        const cos = Math.cos(rad);
        const sin = Math.sin(rad);
        const pivotX = 16;
        const pivotY = 18;
        const baseY = 25;
        const dyPivot = baseY - pivotY;
        const a = cos * scaleX;
        const b = sin * scaleX;
        const c = cos * shear - sin * scaleY;
        const d = sin * shear + cos * scaleY;
        const e = pivotX + body.shiftX - dyPivot * sin - pivotX * a - baseY * c;
        const f = pivotY - body.hop + dyPivot * cos - pivotX * b - baseY * d;
        return [a * x + c * y + e, b * x + d * y + f];
    }

    function loupeMarkup({ cx, cy, r, angle, scale, opacity, glintShift, colors, clamp }) {
        if (opacity <= 0.01 || scale <= 0.02) return '';
        const rad = angle * Math.PI / 180;
        const ux = Math.cos(rad);
        const uy = Math.sin(rad);
        const p = (x, y) => `${x.toFixed(2)} ${y.toFixed(2)}`;
        const innerR = Math.max(0.5, r - 0.85);
        const neckStart = r + 0.15;
        const gripStart = r + 1.45;
        const gripEnd = r + 4.35;

        const gA0 = (-148 + glintShift) * Math.PI / 180;
        const gA1 = (-104 + glintShift) * Math.PI / 180;
        const gr = r * 0.66;
        const gx0 = gr * Math.cos(gA0);
        const gy0 = gr * Math.sin(gA0);
        const gx1 = gr * Math.cos(gA1);
        const gy1 = gr * Math.sin(gA1);
        const gDotA = (-84 + glintShift) * Math.PI / 180;
        const gdx = gr * Math.cos(gDotA);
        const gdy = gr * Math.sin(gDotA);

        const opAttr = opacity < 0.999 ? ` opacity="${clamp(opacity, 0, 1).toFixed(3)}"` : '';
        const tr = `translate(${cx.toFixed(2)} ${cy.toFixed(2)}) scale(${scale.toFixed(3)})`;

        return `<g transform="${tr}"${opAttr}>`
            + `<path fill="none" stroke="${colors.bg}" stroke-width="4.6" stroke-linecap="round" opacity="0.86" `
            + `d="M${p(ux * neckStart, uy * neckStart)}L${p(ux * gripEnd, uy * gripEnd)}"/>`
            + `<circle cx="0" cy="0" r="${r.toFixed(2)}" fill="none" stroke="${colors.bg}" stroke-width="3.9" opacity="0.82"/>`
            + `<circle cx="0" cy="0" r="${innerR.toFixed(2)}" fill="${colors.bg}" opacity="0.20"/>`
            + `<circle cx="0" cy="0" r="${innerR.toFixed(2)}" fill="${colors.accent}" opacity="0.09"/>`
            + `<path fill="none" stroke="${colors.accent}" stroke-width="1.55" stroke-linecap="round" opacity="0.46" `
            + `d="M${p(gx0, gy0)}A${gr.toFixed(2)} ${gr.toFixed(2)} 0 0 1 ${p(gx1, gy1)}"/>`
            + `<path fill="none" stroke="${colors.bg}" stroke-width="1.10" stroke-linecap="round" opacity="0.68" `
            + `d="M${p(gx0, gy0)}A${gr.toFixed(2)} ${gr.toFixed(2)} 0 0 1 ${p(gx1, gy1)}"/>`
            + `<circle cx="${gdx.toFixed(2)}" cy="${gdy.toFixed(2)}" r="0.62" fill="${colors.accent}" opacity="0.45"/>`
            + `<path fill="none" stroke="${colors.accent}" stroke-width="2.25" stroke-linecap="round" `
            + `d="M${p(ux * neckStart, uy * neckStart)}L${p(ux * gripStart, uy * gripStart)}"/>`
            + `<path fill="none" stroke="${colors.text}" stroke-width="3.05" stroke-linecap="round" `
            + `d="M${p(ux * gripStart, uy * gripStart)}L${p(ux * gripEnd, uy * gripEnd)}"/>`
            + `<circle cx="0" cy="0" r="${r.toFixed(2)}" fill="none" stroke="${colors.accent}" stroke-width="2.35"/>`
            + '</g>';
    }

    return {
        id: 'searching-detective-trail',
        family: 'Searching',
        variant: 'Detective High & Low Trail',
        order: 21,
        description: 'Alternative detective loop: Nook ducks low to follow a trail along the ground, stretches onto tiptoe to inspect the upper-right corner, then sweeps the loupe back across its eye into the shared detective stance.',
        duration: DURATION,
        keyTimes: [0, 300, 1020, 1840, 2410, 2720, 3040, 3660, DURATION],

        render(elapsed, colors, rig) {
            if (elapsed <= 0 || elapsed >= this.duration) {
                return rig.composeSvg({ colors, clipId: 'c-' + this.id });
            }

            const { clamp, lerp } = rig;
            const [hop, shiftX, stretch, lean, tilt] = phased(INTRO_BODY, CYCLE_BODY, OUTRO_BODY, elapsed, rig);
            const [ear, earShift, brow, cheek, smile, footLift] = phased(INTRO_FACE, CYCLE_FACE, OUTRO_FACE, elapsed, rig);
            const [baseRise, baseGazeX, baseLift, baseSlant, baseWidth, baseStrokeW] = phased(INTRO_EYE, CYCLE_EYE, OUTRO_EYE, elapsed, rig);
            let [lx, ly, lr, lAngle, lScale, lOpacity, magWeight] = phased(INTRO_LOUPE, CYCLE_LOUPE, OUTRO_LOUPE, elapsed, rig);

            // Subtle wrist micro-tilt while inspecting high in the upper-right corner
            if (elapsed > LOOP_START + 1140 && elapsed < LOOP_START + 1500) {
                const u = (elapsed - (LOOP_START + 1140)) / 360;
                const env = Math.sin(u * Math.PI);
                lAngle += Math.sin(u * Math.PI * 2) * 4.2 * env;
                ly += Math.sin(u * Math.PI * 2) * 0.30 * env;
            }

            const body = { hop, shiftX, stretch, lean, tilt };
            const face = { ear, earShift, brow, cheek, smile, footLift };

            const [eyeWorldX, eyeWorldY] = worldPoint(16 + baseGazeX, 17.0 - baseLift, body);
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
                clipId: 'c-' + this.id,
            });
        },
    };
});
