'use strict';
(function (root, factory) {
    const anim = factory();
    if (typeof module !== 'undefined' && module.exports) module.exports = anim;
    if (root) (root.NOOK_ANIMS = root.NOOK_ANIMS || {})[anim.id] = anim;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
    const DURATION = 2950;

    // [t, easing, hop, shiftX, stretch, lean, tilt]
    const BODY_TRACK = [
        [0, null, 0, 0, 0, 0, 0],
        [126, 'out', 0.34, 0.10, 0.04, 0.20, 0.6],
        [300, 'backOut', -0.45, -0.35, -0.14, -0.65, -1.6],
        [600, 'smooth', -0.38, -1.30, -0.12, -2.05, -4.2],
        [888, 'smooth', -0.42, -1.40, -0.13, -2.15, -4.4],
        [1250, 'smooth', -0.30, 0.15, -0.08, 0.20, 0.4],
        [1550, 'out', -0.40, 1.40, -0.13, 2.15, 4.3],
        [1633, 'smooth', -0.42, 1.32, -0.13, 1.95, 3.9],
        [1700, 'in', -0.62, 0.80, -0.17, 1.05, 1.9],
        [1850, 'out', 1.35, -0.35, 0.05, -0.40, -2.1],
        [2059, 'smooth', 1.15, -0.25, 0.03, -0.20, -1.4],
        [2263, 'in', -0.32, -0.10, -0.10, -0.30, -0.8],
        [2550, 'smooth', 0.08, -0.45, 0.02, -0.75, -1.7],
        [2738, 'smooth', -0.04, 0.10, -0.02, 0.18, 0.45],
        [2897, 'smooth', 0, 0, 0, 0, 0],
        [2950, 'linear', 0, 0, 0, 0, 0],
    ];

    // [t, easing, ear, earShift, brow, cheek, smile, footLift]
    const FACE_TRACK = [
        [0, null, 0, 0, 0, 0, 0, 0],
        [144, 'out', 0.52, 0.10, 0.35, 0.10, 2, 0],
        [318, 'backOut', -0.48, 0.55, -1.15, 0.25, -9, 0],
        [650, 'smooth', 0.15, -0.55, -1.25, 0.20, -10, 0.35],
        [850, 'smooth', 0.25, -0.45, -1.05, 0.20, -8, 0.25],
        [1250, 'smooth', -0.22, -0.60, -0.60, 0.35, -4, 0.10],
        [1556, 'out', 0.12, 0.50, -1.15, 0.30, -8, 0.40],
        [1628, 'backOut', 1.45, 0.25, 1.05, 0.95, 8, 0.10],
        [1700, 'in', 1.22, 0.20, 0.90, 1.05, 10, 0],
        [1850, 'out', 0.78, 0.15, 0.72, 1.45, 16, 1.25],
        [2286, 'out', -0.32, -0.15, 0.35, 1.05, 12, 0],
        [2550, 'smooth', 0.28, -0.20, 0.15, 0.55, 6, 0.15],
        [2762, 'smooth', -0.06, 0.04, -0.04, 0.12, 1.5, 0],
        [2903, 'smooth', 0, 0, 0, 0, 0, 0],
        [2950, 'linear', 0, 0, 0, 0, 0, 0],
    ];

    // [t, easing, rise, gazeX, lift, slant, widthScale, strokeW]
    const EYE_TRACK = [
        [0, null, 4, 0, 0, 0, 1, 4],
        [132, 'out', 4.30, 0, 0.15, 0, 1.02, 4],
        [300, 'out', 2.10, -0.55, -0.15, 0.30, 0.76, 3.6],
        [600, 'smooth', 2.00, -2.00, -0.15, 0.55, 0.73, 3.55],
        [825, 'smooth', 2.10, -1.55, -0.10, 0.40, 0.75, 3.55],
        [1250, 'smooth', 2.20, 0.10, 0, 0, 0.76, 3.6],
        [1543, 'out', 2.00, 2.00, -0.15, -0.55, 0.73, 3.55],
        [1633, 'backOut', 5.05, 1.45, 0.45, -0.15, 1.05, 4.15],
        [1700, 'in', 4.50, 1.10, 0.25, 0, 1.02, 4.05],
        [1850, 'out', 4.85, 0.55, 0.55, -0.10, 1.04, 4.05],
        [2271, 'smooth', 3.65, 0.20, 0.15, 0, 1.02, 4.0],
        [2550, 'smooth', 4.10, -0.45, 0.05, 0.10, 1.0, 4.0],
        [2762, 'smooth', 3.96, 0.05, 0, 0, 1, 4],
        [2903, 'smooth', 4, 0, 0, 0, 1, 4],
        [2950, 'linear', 4, 0, 0, 0, 1, 4],
    ];

    // [t, easing, cx, cy, r, handleDeg, scale, opacity, magWeight]
    const LOUPE_TRACK = [
        [0, null, 10.2, 24.6, 4.6, 138, 0, 0, 0],
        [162, 'linear', 10.2, 24.6, 4.6, 138, 0, 0, 0],
        [300, 'backOut', 11.4, 18.2, 4.85, 76, 1.0, 1, 0.10],
        [600, 'out', 8.6, 18.3, 4.80, 50, 1.0, 1, 1.0],
        [900, 'smooth', 8.9, 18.1, 4.80, 53, 1.0, 1, 1.0],
        [1250, 'smooth', 16.25, 16.95, 5.80, 88, 1.0, 1, 1.0],
        [1550, 'backOut', 23.6, 18.0, 4.90, 128, 1.0, 1, 1.0],
        [1650, 'smooth', 23.7, 18.1, 4.92, 130, 1.02, 1, 0.15],
        [1850, 'out', 23.0, 20.6, 4.25, 144, 0.92, 1, 0],
        [2256, 'smooth', 21.5, 20.2, 4.30, 136, 0.93, 1, 0],
        [2550, 'in', 13.0, 22.8, 4.05, 108, 0.58, 0.85, 0],
        [2674, 'in', 9.8, 25.2, 3.55, 156, 0, 0, 0],
        [2950, 'linear', 9.8, 25.2, 3.55, 156, 0, 0, 0],
    ];

    // [t, easing, scale, opacity, yOffset]
    const EXCLAIM_TRACK = [
        [0, null, 0, 0, 1.8],
        [1606, 'linear', 0, 0, 1.8],
        [1700, 'backOut', 1.12, 1, -0.2],
        [1850, 'out', 1.0, 1, -0.6],
        [2150, 'smooth', 0.96, 0.95, -0.5],
        [2293, 'in', 0, 0, 0.8],
        [2950, 'linear', 0, 0, 0.8],
    ];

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

        // Curved specular glass highlight in the upper-left quadrant of the lens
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
            // Subtle foreground separation halo so rim & handle stay crisp across folder & eye strokes
            + `<path fill="none" stroke="${colors.bg}" stroke-width="4.6" stroke-linecap="round" opacity="0.86" `
            + `d="M${p(ux * neckStart, uy * neckStart)}L${p(ux * gripEnd, uy * gripEnd)}"/>`
            + `<circle cx="0" cy="0" r="${r.toFixed(2)}" fill="none" stroke="${colors.bg}" stroke-width="3.9" opacity="0.82"/>`
            // Subtle translucent glass lens tint
            + `<circle cx="0" cy="0" r="${innerR.toFixed(2)}" fill="${colors.bg}" opacity="0.20"/>`
            + `<circle cx="0" cy="0" r="${innerR.toFixed(2)}" fill="${colors.accent}" opacity="0.09"/>`
            // Specular glass reflection arc + dot
            + `<path fill="none" stroke="${colors.accent}" stroke-width="1.55" stroke-linecap="round" opacity="0.46" `
            + `d="M${p(gx0, gy0)}A${gr.toFixed(2)} ${gr.toFixed(2)} 0 0 1 ${p(gx1, gy1)}"/>`
            + `<path fill="none" stroke="${colors.bg}" stroke-width="1.10" stroke-linecap="round" opacity="0.68" `
            + `d="M${p(gx0, gy0)}A${gr.toFixed(2)} ${gr.toFixed(2)} 0 0 1 ${p(gx1, gy1)}"/>`
            + `<circle cx="${gdx.toFixed(2)}" cy="${gdy.toFixed(2)}" r="0.62" fill="${colors.accent}" opacity="0.45"/>`
            // Neck collar + angled detective handle
            + `<path fill="none" stroke="${colors.accent}" stroke-width="2.25" stroke-linecap="round" `
            + `d="M${p(ux * neckStart, uy * neckStart)}L${p(ux * gripStart, uy * gripStart)}"/>`
            + `<path fill="none" stroke="${colors.text}" stroke-width="3.05" stroke-linecap="round" `
            + `d="M${p(ux * gripStart, uy * gripStart)}L${p(ux * gripEnd, uy * gripEnd)}"/>`
            // Crisp circular lens frame
            + `<circle cx="0" cy="0" r="${r.toFixed(2)}" fill="none" stroke="${colors.accent}" stroke-width="2.35"/>`
            + '</g>';
    }

    return {
        id: 'searching-detective',
        family: 'Searching',
        variant: 'Detective Loupe Scan',
        order: 20,
        description: 'Nook crouches into detective mode as a magnifying glass pops up and sweeps left and right, magnifying its eye whenever the lens passes over it, then spots a sparkling clue with a perked ! hop and stows the loupe away.',
        duration: DURATION,
        keyTimes: [0, 300, 650, 1250, 1561, 1850, 2263, 2550, 2950],

        render(elapsed, colors, rig) {
            if (elapsed <= 0 || elapsed >= this.duration) {
                return rig.composeSvg({ colors, clipId: 'c-' + this.id });
            }

            const { clamp, lerp, trackAt } = rig;
            const [hop, shiftX, stretch, lean, tilt] = trackAt(BODY_TRACK, elapsed);
            const [ear, earShift, brow, cheek, smile, footLift] = trackAt(FACE_TRACK, elapsed);
            const [baseRise, baseGazeX, baseLift, baseSlant, baseWidth, baseStrokeW] = trackAt(EYE_TRACK, elapsed);
            let [lx, ly, lr, lAngle, lScale, lOpacity, magWeight] = trackAt(LOUPE_TRACK, elapsed);
            const [exScale, exOpacity, exYOff] = trackAt(EXCLAIM_TRACK, elapsed);

            // Subtle investigative micro-tilt while inspecting the left side
            if (elapsed > 564 && elapsed < 925) {
                const u = (elapsed - 564) / 361;
                const env = Math.sin(u * Math.PI);
                lAngle += Math.sin(u * Math.PI * 2) * 4.5 * env;
                ly += Math.sin(u * Math.PI * 2) * 0.35 * env;
            }

            const body = { hop, shiftX, stretch, lean, tilt };
            const face = { ear, earShift, brow, cheek, smile, footLift };

            // Compute exact eye center in world coordinates to drive optical magnification as lens passes over it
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

            // Clue sparkle inside/near the lens on the right when discovered
            let clueFx = '';
            if (elapsed > 1459 && elapsed < 2059) {
                const u = (elapsed - 1459) / 600;
                const env = Math.sin(Math.min(1, u * 1.25) * Math.PI);
                const mainOp = clamp(Math.sin(u * Math.PI) * 1.15, 0, 1);
                clueFx += rig.sparkleMarkup({
                    cx: 24.9,
                    cy: 18.1,
                    size: 1.0 + 1.45 * env,
                    angle: 15 + u * 65,
                    strokeWidth: 1.75,
                    color: colors.accent,
                    opacity: mainOp,
                });
                if (elapsed > 1550 && elapsed < 1876) {
                    const u2 = (elapsed - 1550) / 326;
                    clueFx += rig.sparkleMarkup({
                        cx: 22.2,
                        cy: 16.4,
                        size: 0.7 + 0.85 * Math.sin(u2 * Math.PI),
                        angle: 45 - u2 * 40,
                        strokeWidth: 1.45,
                        color: colors.accent,
                        opacity: 0.85 * Math.sin(u2 * Math.PI),
                    });
                }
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
                + rig.xdsIcon('exclamation', {
                    cx: 27.2,
                    cy: 6.8 + exYOff,
                    size: 7.0 * exScale,
                    angle: 11,
                    color: colors.accent,
                    opacity: exOpacity,
                    halo: colors.bg,
                    haloWidth: 1.55,
                });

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
