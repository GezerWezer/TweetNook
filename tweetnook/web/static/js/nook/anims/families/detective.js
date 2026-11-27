'use strict';
// The detective search family: Nook sweeps a magnifying glass across the archive. The trail and
// close-up variants loop from searching-detective's pose at LOOP_START, so NookPlayer swaps all
// three at cycle ends. Every track is a spline (rig.splineTrack) so motion carries through keys and
// only comes to rest where a channel turns or holds; the seam is a hold in every clip, which the
// main clip's pingpong turn and the variant swaps both need.
(function (root, factory) {
    const node = typeof module !== 'undefined' && module.exports;
    const rig = node ? require('../../rig.js') : root.NookRig;
    rig.defineFamily('detective', factory(rig), root, node && module);
})(typeof globalThis !== 'undefined' ? globalThis : this, function (rig) {
    const { splineTrack } = rig;

    // A clip's channels: { bodyY: [hop, stretch], bodyX: [shiftX, lean, tilt], face, eye, loupe },
    // each a list of spline rows. Hop and stretch have their own rows so a landing can arrive at
    // speed ('hit') without forcing the sideways channels through the same key at speed.
    const splines = rows => Object.fromEntries(Object.entries(rows).map(([k, r]) => [k, splineTrack(r)]));

    // The channels at time t of a looping clip: the intro on clip time up to the loop start, the
    // cycle on time since the loop start, and the ending on clip time.
    function phase(t, [loopStart, loopEnd], intro, cycle, ending) {
        if (t < loopStart) return { set: intro, t };
        if (t < loopEnd) return { set: cycle, t: (t - loopStart) % (loopEnd - loopStart) };
        return { set: ending, t };
    }
    function sample(set, t) {
        const [hop, stretch] = set.bodyY(t);
        const [shiftX, lean, tilt] = set.bodyX(t);
        const [ear, earShift, brow, cheek, smile, footLift] = set.face(t);
        return {
            body: { hop, shiftX, stretch, lean, tilt },
            face: { ear, earShift, brow, cheek, smile, footLift },
            eye: set.eye(t),
            loupe: set.loupe(t),
        };
    }

    const LOOP_START = 620;

    // The shared seam: Nook crouched and leaning left into the loupe, which inspects the left of
    // the tile just outside its eye. The lean stays clear of the tile edge (the ear's wall keeps
    // about 1 unit of margin).
    // body: [hop, stretch] + [shiftX, lean, tilt]
    const SEAM_Y = [-0.55, -0.13];
    const SEAM_X = [-0.75, -1.25, -3.2];
    // face: [ear, earShift, brow, cheek, smile, footLift]
    const SEAM_FACE = [0.15, -0.55, -1.25, 0.20, -10, 0.35];
    // eye: [rise, gazeX, lift, slant, widthScale, strokeW]
    const SEAM_EYE = [2.0, -1.85, -0.15, 0.55, 0.73, 3.55];
    // loupe: [cx, cy, r, handleDeg, scale, opacity, magWeight]
    const SEAM_LOUPE = [9.6, 18.4, 4.8, 52, 1, 1, 1];

    // The loupe arrives and leaves at full size through the bottom edge, never inflating.
    const BELOW = 39;

    // Perk, drop into the crouch with a cushioned squash, then settle onto the seam while the
    // loupe swings up from below, overshoots and settles beside the eye. The face trails the
    // body by ~25ms and the eye leads it.
    const INTRO = splines({
        bodyY: [
            [0, null, 0, 0],
            [110, null, 0.40, 0.05],
            [235, null, -0.30, -0.10],
            [330, null, -0.78, -0.17],
            [460, null, -0.46, -0.12],
            [LOOP_START, 'hold', ...SEAM_Y],
        ],
        bodyX: [
            [0, null, 0, 0, 0],
            [110, null, 0.12, 0.25, 0.8],
            [300, null, -0.55, -0.90, -2.4],
            [440, null, -0.82, -1.38, -3.5],
            [LOOP_START, 'hold', ...SEAM_X],
        ],
        face: [
            [0, null, 0, 0, 0, 0, 0, 0],
            [135, null, 0.55, 0.10, 0.40, 0.12, 2, 0],
            [325, null, -0.45, 0.45, -1.30, 0.25, -9, 0],
            [455, null, 0.32, -0.40, -1.18, 0.20, -10.5, 0.45],
            [LOOP_START, 'hold', ...SEAM_FACE],
        ],
        eye: [
            [0, null, 4, 0, 0, 0, 1, 4],
            [100, null, 4.35, 0.10, 0.18, 0, 1.03, 4],
            [255, null, 2.15, -1.05, -0.14, 0.35, 0.77, 3.6],
            [400, null, 1.95, -2.05, -0.16, 0.58, 0.72, 3.55],
            [LOOP_START, 'hold', ...SEAM_EYE],
        ],
        loupe: [
            [0, null, 11.8, BELOW, 4.8, 92, 1, 1, 0],
            [120, 'hold', 11.8, BELOW, 4.8, 92, 1, 1, 0],
            [300, null, 10.4, 16.9, 4.85, 64, 1, 1, 0.15],
            [420, null, 9.4, 18.9, 4.8, 49, 1, 1, 0.75],
            [LOOP_START, 'hold', ...SEAM_LOUPE],
        ],
    });

    // The "found" reaction the variants play from their loop end (searching-detective has its
    // own): a jolt as Nook spots the clue, a squat, a hop with the "!", a cushioned
    // landing and a settle, while the loupe lowers and then drops out through the bottom edge.
    function ending(loopEnd, duration) {
        const e = dt => loopEnd + dt;
        return splines({
            bodyY: [
                [e(0), 'hold', ...SEAM_Y],
                [e(80), null, -0.40, -0.11],
                [e(175), 'launch', -0.74, -0.18],
                [e(340), null, 0.70, 0.05],
                [e(470), null, 0.62, 0.035],
                [e(640), 'hit', 0, 0],
                [e(725), null, -0.28, -0.09],
                [e(960), null, 0.06, 0.015],
                [e(1170), null, -0.03, -0.015],
                [duration - 40, 'hold', 0, 0],
                [duration, 'hold', 0, 0],
            ],
            bodyX: [
                [e(0), 'hold', ...SEAM_X],
                [e(90), null, -0.70, -1.15, -2.9],
                [e(200), null, -0.55, -0.85, -1.8],
                [e(380), null, 0.25, 0.30, 1.8],
                [e(560), null, 0.16, 0.12, 0.9],
                [e(760), null, 0.08, 0.22, 0.6],
                [e(980), null, 0.30, 0.48, 1.1],
                [e(1180), null, -0.06, -0.12, -0.30],
                [duration - 40, 'hold', 0, 0, 0],
                [duration, 'hold', 0, 0, 0],
            ],
            face: [
                [e(0), 'hold', ...SEAM_FACE],
                [e(95), null, 0.95, -0.20, 0.85, 0.88, 8, 0.10],
                [e(200), null, 0.82, -0.16, 0.76, 0.98, 10, 0],
                [e(380), null, 0.62, -0.12, 0.65, 1.40, 15, 1.10],
                [e(760), null, -0.26, 0.12, 0.32, 0.95, 10, 0],
                [e(990), null, 0.22, 0.12, 0.12, 0.45, 4.5, 0.10],
                [e(1190), null, -0.04, -0.03, -0.03, 0.08, 1.0, 0],
                [duration - 35, 'hold', 0, 0, 0, 0, 0, 0],
                [duration, 'hold', 0, 0, 0, 0, 0, 0],
            ],
            eye: [
                [e(0), 'hold', ...SEAM_EYE],
                [e(75), null, 5.00, -1.35, 0.45, 0.15, 1.05, 4.15],
                [e(180), null, 4.50, -1.00, 0.25, 0, 1.02, 4.05],
                [e(360), null, 4.82, -0.45, 0.55, 0.08, 1.04, 4.05],
                [e(740), null, 3.68, -0.15, 0.15, 0, 1.02, 4.0],
                [e(985), null, 4.08, 0.35, 0.05, -0.08, 1.0, 4.0],
                [e(1185), null, 3.96, -0.04, 0, 0, 1, 4],
                [duration - 35, 'hold', 4, 0, 0, 0, 1, 4],
                [duration, 'hold', 4, 0, 0, 0, 1, 4],
            ],
            loupe: [
                [e(0), 'hold', ...SEAM_LOUPE],
                [e(90), null, 9.5, 17.9, 4.92, 55, 1, 1, 0.15],
                [e(360), null, 9.8, 20.8, 4.4, 44, 1, 1, 0],
                [e(700), null, 10.9, 20.4, 4.35, 52, 1, 1, 0],
                [e(880), null, 12.6, 25.6, 4.3, 78, 1, 1, 0],
                [e(1060), 'hold', 13.6, BELOW + 2, 4.3, 92, 1, 1, 0],
                [duration, 'hold', 13.6, BELOW + 2, 4.3, 92, 1, 1, 0],
            ],
        });
    }

    // The "!" over Nook as it spots the find. [t, easing, scale, opacity, yOffset] for rig.trackAt:
    // a symbol pops rather than travels.
    function exclaimTrack(at, duration) {
        return [
            [0, null, 0, 0, 1.8],
            [at + 60, 'linear', 0, 0, 1.8],
            [at + 160, 'backOut', 1.12, 1, -0.2],
            [at + 320, 'out', 1.0, 1, -0.6],
            [at + 620, 'smooth', 0.96, 0.95, -0.5],
            [at + 760, 'in', 0, 0, 0.8],
            [duration, 'linear', 0, 0, 0.8],
        ];
    }

    function loupeMarkup({ cx, cy, r, angle, scale, frost = 0, colors }) {
        const { clamp } = rig;
        if (scale <= 0.02) return '';
        const rad = angle * Math.PI / 180;
        const ux = Math.cos(rad);
        const uy = Math.sin(rad);
        const innerR = Math.max(0.5, r - 0.85);
        const neckStart = r + 0.15;
        const gripStart = r + 1.45;
        const gripEnd = r + 4.35;
        // Nothing to draw while the loupe waits below the tile.
        if (cy + scale * Math.min(-r - 2, uy * gripEnd - 2.3) > 32.5) return '';

        // Curved specular highlight in the upper left of the lens; it slides with the lens.
        const glintShift = clamp((cx - 16) * 2.2, -18, 18);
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

        // The glass: clear while the eye is under it, frosted elsewhere so a fragment of the
        // folder's outline under it reads as a pale glare rather than a grey smudge.
        const glass = 0.18 + 0.72 * clamp(frost, 0, 1);
        return `<g transform="translate(${cx.toFixed(2)} ${cy.toFixed(2)}) scale(${scale.toFixed(3)})">`
            // Background halo so the rim and handle stay crisp across the folder and eye strokes
            + `<path fill="none" stroke="${colors.bg}" stroke-width="4.6" stroke-linecap="round" opacity="0.86" `
            + `d="M${rig.pt(ux * neckStart, uy * neckStart)}L${rig.pt(ux * gripEnd, uy * gripEnd)}"/>`
            + `<circle cx="0" cy="0" r="${r.toFixed(2)}" fill="none" stroke="${colors.bg}" stroke-width="3.9" opacity="0.82"/>`
            + `<circle cx="0" cy="0" r="${innerR.toFixed(2)}" fill="${colors.bg}" opacity="${glass.toFixed(3)}"/>`
            + `<circle cx="0" cy="0" r="${innerR.toFixed(2)}" fill="${colors.accent}" opacity="0.09"/>`
            + `<path fill="none" stroke="${colors.accent}" stroke-width="1.55" stroke-linecap="round" opacity="0.46" `
            + `d="M${rig.pt(gx0, gy0)}A${gr.toFixed(2)} ${gr.toFixed(2)} 0 0 1 ${rig.pt(gx1, gy1)}"/>`
            + `<path fill="none" stroke="${colors.bg}" stroke-width="1.10" stroke-linecap="round" opacity="0.68" `
            + `d="M${rig.pt(gx0, gy0)}A${gr.toFixed(2)} ${gr.toFixed(2)} 0 0 1 ${rig.pt(gx1, gy1)}"/>`
            + `<circle cx="${gdx.toFixed(2)}" cy="${gdy.toFixed(2)}" r="0.62" fill="${colors.accent}" opacity="0.45"/>`
            // Neck collar and angled handle
            + `<path fill="none" stroke="${colors.accent}" stroke-width="2.25" stroke-linecap="round" `
            + `d="M${rig.pt(ux * neckStart, uy * neckStart)}L${rig.pt(ux * gripStart, uy * gripStart)}"/>`
            + `<path fill="none" stroke="${colors.text}" stroke-width="3.05" stroke-linecap="round" `
            + `d="M${rig.pt(ux * gripStart, uy * gripStart)}L${rig.pt(ux * gripEnd, uy * gripEnd)}"/>`
            + `<circle cx="0" cy="0" r="${r.toFixed(2)}" fill="none" stroke="${colors.accent}" stroke-width="2.35"/>`
            + '</g>';
    }

    // One frame: Nook with its eye magnified by however much of the lens covers it, the loupe
    // and the "!". gazePull is how far magnification pulls the eye to the lens centre (the
    // close-up keeps its darting gaze).
    function draw(r, colors, { body, face, eye, loupe, gazePull = 0.65, exclaim = null }) {
        const { clamp, lerp } = r;
        const [baseRise, baseGazeX, baseLift, baseSlant, baseWidth, baseStrokeW] = eye;
        let [lx, ly, lr, lAngle, lScale, lOpacity, magWeight] = loupe;
        const [eyeWorldX, eyeWorldY] = r.worldPoint(body, 16 + baseGazeX, 17.0 - baseLift);
        const dist = Math.hypot(lx - eyeWorldX, ly - eyeWorldY);
        const prox = clamp(1 - dist / 4.5, 0, 1);
        const mag = prox * prox * (3 - 2 * prox) * lOpacity * magWeight;
        lr += 0.35 * mag;

        const arch = [lerp(baseRise, 5.55, mag), lerp(baseGazeX, 0.08, mag * gazePull), baseLift + 0.65 * mag,
            baseSlant * (1 - 0.85 * mag), lerp(baseWidth, 0.98, mag)];
        const eyeCustom = `<path fill="none" stroke="${colors.accent}" stroke-width="${lerp(baseStrokeW, 4.85, mag).toFixed(2)}" `
            + `stroke-linecap="round" d="${r.eyeArchPath(arch)}"/>`;

        let overlay = loupeMarkup({ cx: lx, cy: ly, r: lr, angle: lAngle, scale: lScale, frost: 1 - clamp((1 - dist / 6.5) * 1.5, 0, 1), colors });
        if (exclaim) {
            const [exScale, exOpacity, exYOff] = exclaim.values || [0, 0, 0.8];
            overlay += r.xdsIcon('exclamation', {
                cx: exclaim.cx, cy: exclaim.cy + exYOff, size: exclaim.size * exScale, angle: exclaim.angle,
                color: colors.accent, opacity: exOpacity, halo: colors.bg, haloWidth: 1.55,
            });
        }
        return r.composeSvg({ colors, pose: { body, face }, eyeCustom, overlay });
    }

    return {
        splines, phase, sample, draw, loupeMarkup, exclaimTrack,
        LOOP_START, SEAM_Y, SEAM_X, SEAM_FACE, SEAM_EYE, SEAM_LOUPE, BELOW, INTRO, ending,
    };
});
