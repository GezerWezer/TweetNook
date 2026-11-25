'use strict';
// The detective search family: Nook sweeps a magnifying glass across the archive. The trail and
// close-up variants loop from searching-detective's pose at 620ms, so NookPlayer swaps all
// three at cycle ends.
(function (root, factory) {
    const node = typeof module !== 'undefined' && module.exports;
    const rig = node ? require('../../rig.js') : root.NookRig;
    rig.defineFamily('detective', factory(rig), root, node && module);
})(typeof globalThis !== 'undefined' ? globalThis : this, function (rig) {
    function loupeMarkup({ cx, cy, r, angle, scale, opacity, glintShift, colors, clamp }) {
        if (opacity <= 0.01 || scale <= 0.02) return '';
        const rad = angle * Math.PI / 180;
        const ux = Math.cos(rad);
        const uy = Math.sin(rad);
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
            + `d="M${rig.pt(ux * neckStart, uy * neckStart)}L${rig.pt(ux * gripEnd, uy * gripEnd)}"/>`
            + `<circle cx="0" cy="0" r="${r.toFixed(2)}" fill="none" stroke="${colors.bg}" stroke-width="3.9" opacity="0.82"/>`
            // Subtle translucent glass lens tint
            + `<circle cx="0" cy="0" r="${innerR.toFixed(2)}" fill="${colors.bg}" opacity="0.20"/>`
            + `<circle cx="0" cy="0" r="${innerR.toFixed(2)}" fill="${colors.accent}" opacity="0.09"/>`
            // Specular glass reflection arc + dot
            + `<path fill="none" stroke="${colors.accent}" stroke-width="1.55" stroke-linecap="round" opacity="0.46" `
            + `d="M${rig.pt(gx0, gy0)}A${gr.toFixed(2)} ${gr.toFixed(2)} 0 0 1 ${rig.pt(gx1, gy1)}"/>`
            + `<path fill="none" stroke="${colors.bg}" stroke-width="1.10" stroke-linecap="round" opacity="0.68" `
            + `d="M${rig.pt(gx0, gy0)}A${gr.toFixed(2)} ${gr.toFixed(2)} 0 0 1 ${rig.pt(gx1, gy1)}"/>`
            + `<circle cx="${gdx.toFixed(2)}" cy="${gdy.toFixed(2)}" r="0.62" fill="${colors.accent}" opacity="0.45"/>`
            // Neck collar + angled detective handle
            + `<path fill="none" stroke="${colors.accent}" stroke-width="2.25" stroke-linecap="round" `
            + `d="M${rig.pt(ux * neckStart, uy * neckStart)}L${rig.pt(ux * gripStart, uy * gripStart)}"/>`
            + `<path fill="none" stroke="${colors.text}" stroke-width="3.05" stroke-linecap="round" `
            + `d="M${rig.pt(ux * gripStart, uy * gripStart)}L${rig.pt(ux * gripEnd, uy * gripEnd)}"/>`
            // Crisp circular lens frame
            + `<circle cx="0" cy="0" r="${r.toFixed(2)}" fill="none" stroke="${colors.accent}" stroke-width="2.35"/>`
            + '</g>';
    }

    const LOOP_START = 620;

    // Exact seam pose from searching-detective @ 620ms
    // body:  [hop, shiftX, stretch, lean, tilt]
    const SEAM_BODY = [-0.380054, -1.300134, -0.120013, -2.050134, -4.200268];

    // face:  [ear, earShift, brow, cheek, smile, footLift]
    const SEAM_FACE = [0.148141, -0.546754, -1.249705, 0.200148, -9.997049, 0.348967];

    // eye:   [rise, gazeX, lift, slant, widthScale, strokeW]
    const SEAM_EYE = [2.000281, -1.998736, -0.149860, 0.549579, 0.730056, 3.55];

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

    // The trail and close-up variants settle from the seam pose the same way, from their own loop end.
    function outro(loopEnd, duration) {
        return {
            body: [
                [loopEnd, null, ...SEAM_BODY],
                [loopEnd + 95, 'smooth', -0.42, -1.15, -0.13, -1.75, -3.5],
                [loopEnd + 165, 'in', -0.60, -0.72, -0.16, -0.95, -1.7],
                [loopEnd + 320, 'out', 0.72, 0.25, 0.04, 0.30, 1.8],
                [loopEnd + 520, 'smooth', 0.58, 0.18, 0.025, 0.15, 1.1],
                [loopEnd + 720, 'in', -0.28, 0.08, -0.09, 0.22, 0.6],
                [loopEnd + 980, 'smooth', 0.06, 0.30, 0.015, 0.48, 1.1],
                [loopEnd + 1170, 'smooth', -0.03, -0.06, -0.015, -0.12, -0.30],
                [duration - 50, 'smooth', 0, 0, 0, 0, 0],
                [duration, 'linear', 0, 0, 0, 0, 0],
            ],
            face: [
                [loopEnd, null, ...SEAM_FACE],
                [loopEnd + 90, 'backOut', 0.95, -0.20, 0.85, 0.88, 8, 0.10],
                [loopEnd + 165, 'in', 0.85, -0.16, 0.78, 0.98, 10, 0],
                [loopEnd + 320, 'out', 0.62, -0.12, 0.65, 1.40, 15, 1.10],
                [loopEnd + 740, 'out', -0.26, 0.12, 0.32, 0.95, 10, 0],
                [loopEnd + 985, 'smooth', 0.22, 0.12, 0.12, 0.45, 4.5, 0.10],
                [loopEnd + 1185, 'smooth', -0.04, -0.03, -0.03, 0.08, 1.0, 0],
                [duration - 45, 'smooth', 0, 0, 0, 0, 0, 0],
                [duration, 'linear', 0, 0, 0, 0, 0, 0],
            ],
            eye: [
                [loopEnd, null, ...SEAM_EYE],
                [loopEnd + 95, 'backOut', 5.00, -1.35, 0.45, 0.15, 1.05, 4.15],
                [loopEnd + 165, 'in', 4.50, -1.00, 0.25, 0, 1.02, 4.05],
                [loopEnd + 320, 'out', 4.82, -0.45, 0.55, 0.08, 1.04, 4.05],
                [loopEnd + 730, 'smooth', 3.68, -0.15, 0.15, 0, 1.02, 4.0],
                [loopEnd + 985, 'smooth', 4.08, 0.35, 0.05, -0.08, 1.0, 4.0],
                [loopEnd + 1185, 'smooth', 3.96, -0.04, 0, 0, 1, 4],
                [duration - 45, 'smooth', 4, 0, 0, 0, 1, 4],
                [duration, 'linear', 4, 0, 0, 0, 1, 4],
            ],
        };
    }

    // The "!" over Nook as it spots the find after the last sweep.
    function exclaimTrack(loopEnd, duration) {
        return [
            [loopEnd, null, 0, 0, 1.8],
            [loopEnd + 65, 'linear', 0, 0, 1.8],
            [loopEnd + 165, 'backOut', 1.12, 1, -0.2],
            [loopEnd + 320, 'out', 1.0, 1, -0.6],
            [loopEnd + 620, 'smooth', 0.96, 0.95, -0.5],
            [loopEnd + 760, 'in', 0, 0, 0.8],
            [duration, 'linear', 0, 0, 0.8],
        ];
    }

    return {
        loupeMarkup, LOOP_START, SEAM_BODY, SEAM_FACE, SEAM_EYE, INTRO_BODY, INTRO_FACE, INTRO_EYE,
        outro, exclaimTrack,
    };
});
