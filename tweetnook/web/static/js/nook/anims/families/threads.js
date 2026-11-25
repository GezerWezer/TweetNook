'use strict';
// The thread-expansion family: Nook's tile (threads-pull*) and the post-queue tile above it
// (threads-pull*-top). Every clip loops from the same seam pose at LOOP_START, so variants swap
// at any cycle end and each -top companion stays in step with its bottom clip.
(function (root, factory) {
    const node = typeof module !== 'undefined' && module.exports;
    const rig = node ? require('../../rig.js') : root.NookRig;
    rig.defineFamily('threads', factory(rig), root, node && module);
})(typeof globalThis !== 'undefined' ? globalThis : this, function (rig) {
    const LOOP_START = 680;

    // Exact shared waiting seam pose across all threads-pull-* variants.
    const SEAM_BODY = [-0.36, -0.75, -0.045, -0.52, -2.2];

    const SEAM_FACE = [0.35, -0.08, 0.18, 0.18, 2, 0];

    const SEAM_EYE = [3.95, 0.72, 0.72, -0.10, 0.98];

    // Intro (0..680ms): Nook crouches eagerly watching the wooden-flange thread spool unroll
    // straight down from beneath the first post into clear sky, then catches it behind its brow.
    const INTRO_BODY = [
        [0, null, 0, 0, 0, 0, 0],
        [170, 'out', -0.45, -0.12, -0.042, 0.22, 1.0],
        [380, 'smooth', -0.82, -0.18, -0.068, 0.36, 1.6],
        [525, 'snap', -0.68, -0.35, -0.078, -0.22, -1.0],
        [LOOP_START, 'smooth', ...SEAM_BODY],
    ];

    const INTRO_FACE = [
        [0, null, 0, 0, 0, 0, 0, 0],
        [180, 'out', 0.78, 0.12, 0.26, 0.28, 3, 0],
        [390, 'smooth', 0.96, 0.18, 0.30, 0.45, 5, 0.28],
        [535, 'snap', 0.58, 0.06, 0.62, 0.52, 6, 0],
        [LOOP_START, 'smooth', ...SEAM_FACE],
    ];

    const INTRO_EYE = [
        [0, null, 4, 0, 0, 0, 1],
        [170, 'out', 4.34, 0.72, 0.80, -0.12, 0.98],
        [380, 'smooth', 4.44, 0.88, 0.88, -0.14, 0.97],
        [525, 'snap', 2.45, 0.82, 0.72, -0.10, 0.99],
        [LOOP_START, 'smooth', ...SEAM_EYE],
    ];

    // The thread: an accent stroke as thick as Nook's own lines.
    function threadPath(d, colors, opacity = 1) {
        const opAttr = opacity < 0.999 ? ` opacity="${opacity.toFixed(3)}"` : '';
        return `<path fill="none" stroke="${colors.accent}" stroke-width="2.10" stroke-linecap="round"${opAttr} d="${d}"/>`;
    }

    // Control points of the thread from (x0, y0) to (x1, y1): an S-curve whose two bulges grow with
    // slack and a sideways push (the far bulge moves back by pushBack), easing off on short spans.
    function cordControls(x0, y0, x1, y1, slack, push = 0, pushBack = 0) {
        const dx = x1 - x0;
        const dy = y1 - y0;
        const len = Math.max(0.1, Math.hypot(dx, dy));
        const nx = -dy / len;
        const ny = dx / len;
        const bulge1 = (2.15 * slack + push) * Math.min(1, len / 11);
        const bulge2 = (-1.55 * slack - pushBack) * Math.min(1, len / 11);
        return [
            x0 + dx * 0.34 + nx * bulge1,
            y0 + dy * 0.34 + ny * bulge1,
            x0 + dx * 0.68 + nx * bulge2,
            y0 + dy * 0.68 + ny * bulge2,
        ];
    }

    function cordMarkup({ x0, y0, x1, y1, slack = 1, push = 0, pushBack = 0, colors, opacity = 1 }) {
        if (opacity <= 0.01) return '';
        const [c1x, c1y, c2x, c2y] = cordControls(x0, y0, x1, y1, slack, push, pushBack);
        return threadPath(`M${rig.pt(x0, y0)}C${rig.pt(c1x, c1y)} ${rig.pt(c2x, c2y)} ${rig.pt(x1, y1)}`, colors, opacity);
    }

    // The point at s (0..1, or a little past either end) along the thread with no push.
    function cordPoint(x0, y0, x1, y1, slack, s) {
        const [c1x, c1y, c2x, c2y] = cordControls(x0, y0, x1, y1, slack);
        const mt = 1 - s;
        return [
            mt * mt * mt * x0 + 3 * mt * mt * s * c1x + 3 * mt * s * s * c2x + s * s * s * x1,
            mt * mt * mt * y0 + 3 * mt * mt * s * c1y + 3 * mt * s * s * c2y + s * s * s * y1,
        ];
    }

    // Classic upright wooden-flange thread spool (bobbin) with scrolling wound-thread wraps
    // so it reads unmistakably as a spool of thread at both 116px and 28px.
    function spoolMarkup({ cx, cy, tilt = 0, rollPhase = 0, colors }) {
        const tr = `translate(${cx.toFixed(2)} ${cy.toFixed(2)})` + (tilt ? ` rotate(${tilt.toFixed(1)})` : '');
        const phase = ((rollPhase % 1) + 1) % 1;
        const wrapParts = [];
        for (let i = 0; i < 3; i++) {
            const wy = -2.25 + ((i + phase) / 3) * 4.50;
            wrapParts.push(`M-2.10 ${(wy + 0.30).toFixed(2)}L2.10 ${(wy - 0.30).toFixed(2)}`);
        }
        const flangesD = 'M-3.15 -3.28L3.15 -3.28Q3.65 -3.28 3.65 -2.78L3.65 -2.42Q3.65 -1.96 2.75 -1.92L-2.75 -1.92Q-3.65 -1.96 -3.65 -2.42L-3.65 -2.78Q-3.65 -3.28 -3.15 -3.28Z'
            + 'M-2.75 1.92L2.75 1.92Q3.65 1.96 3.65 2.42L3.65 2.78Q3.65 3.28 3.15 3.28L-3.15 3.28Q-3.65 3.28 -3.65 2.78L-3.65 2.42Q-3.65 1.96 -2.75 1.92Z';
        return `<g transform="${tr}">`
            + `<rect x="-2.48" y="-2.22" width="4.96" height="4.44" rx="0.40" fill="${colors.accent}" stroke="${colors.bg}" stroke-width="1.45" paint-order="stroke"/>`
            + `<path fill="none" stroke="${colors.bg}" stroke-width="0.62" stroke-linecap="round" d="${wrapParts.join('')}"/>`
            + `<path fill="${colors.text}" stroke="${colors.bg}" stroke-width="0.80" stroke-linejoin="round" paint-order="stroke" d="${flangesD}"/>`
            + '</g>';
    }

    function renderSpoolDrop(t, t0, t1, topX, slotX, slotY, colors, rig) {
        const { clamp, lerp, EASING } = rig;
        const p = clamp((t - t0) / (t1 - t0), 0, 1);
        let sx, sy, tilt, rollPhase, catchQ = 0;
        if (p < 0.72) {
            const q = EASING.out(p / 0.72);
            sx = lerp(topX - 0.5, 20.8, q);
            sy = lerp(-3.0, 4.4, q);
            tilt = Math.sin(q * Math.PI * 1.6) * 11 - 7;
            rollPhase = q * 2.4;
        } else {
            catchQ = EASING.in((p - 0.72) / 0.28);
            sx = lerp(20.8, slotX, catchQ);
            sy = lerp(4.4, slotY + 5.2, catchQ);
            tilt = lerp(-7, 0, catchQ);
            rollPhase = 2.4 + catchQ * 1.1;
        }
        const attachX = sx + 2.10 * (1 - catchQ);
        const attachY = sy - 0.35 * (1 - catchQ);
        const c1x = topX + 0.15;
        const c1y = lerp(-1.6, attachY, 0.42);
        const c2x = attachX + 0.40 * (1 - catchQ);
        const c2y = lerp(-1.6, attachY, 0.76);
        const cordD = `M${rig.pt(topX, -1.6)}C${rig.pt(c1x, c1y)} ${rig.pt(c2x, c2y)} ${rig.pt(attachX, attachY)}`;
        return threadPath(cordD, colors)
            + spoolMarkup({ cx: sx, cy: sy, tilt, rollPhase, colors });
    }

    const POST_D = 'M6.5 2A3.5 3.5 0 0 0 3 5.5v13A3.5 3.5 0 0 0 6.5 22h11a3.5 3.5 0 0 0 3.5-3.5v-13A3.5 3.5 0 0 0 17.5 2zM16 14H8v-2h8zm0-4H8V8h8z';

    // Active post pose around Slot 0 (cx=22.8, cy=26.0, size=10.6 -> bottom y=31.3): [dx, dy, tiltDeg, stretch]
    // Downward dy stays <= 0.58 so the bottom edge kisses y=32 without clipping.
    const SEAM_HUB = [0.10, 0.22, 1.3, -0.014];

    function postCardMarkup({ cx, cy, size = 10.6, tilt = 0, stretch = 0, opacity = 1, color }) {
        if (opacity <= 0.01 || cx < -9 || cx > 41) return '';
        const s = size / 20;
        const sy = Math.max(0.5, 1 + stretch);
        const sx = 1 / Math.sqrt(sy);
        const tr = `translate(${cx.toFixed(2)} ${cy.toFixed(2)})`
            + (tilt ? ` rotate(${tilt.toFixed(2)})` : '')
            + (stretch ? ` scale(${sx.toFixed(3)} ${sy.toFixed(3)})` : '');
        const iconTr = `scale(${s.toFixed(4)}) translate(-12 -12)`;
        const opAttr = opacity < 0.999 ? ` opacity="${Math.max(0, Math.min(1, opacity)).toFixed(3)}"` : '';
        return `<g transform="${tr}"${opAttr}><path fill="${color}" transform="${iconTr}" d="${POST_D}"/></g>`;
    }

    // Renders bottom-aligned queued posts behind Slot 0 (baseline y=31.3) according to `remaining`.
    function renderQueueBehind(remaining, shiftP, colors, rig) {
        const { lerp } = rig;
        let out = '';
        if (shiftP <= 0.001) {
            if (remaining >= 3) {
                out += postCardMarkup({ cx: 2.0, cy: 27.2, size: 8.2, opacity: 0.44, color: colors.text });
            }
            if (remaining >= 2) {
                out += postCardMarkup({ cx: 11.6, cy: 26.9, size: 8.8, opacity: 0.65, color: colors.text });
            }
            return out;
        }
        if (remaining >= 4) {
            out += postCardMarkup({
                cx: lerp(-7.6, 2.0, shiftP), cy: 27.2, size: 8.2,
                opacity: lerp(0.0, 0.44, shiftP), color: colors.text,
            });
        }
        if (remaining >= 3) {
            out += postCardMarkup({
                cx: lerp(2.0, 11.6, shiftP), cy: lerp(27.2, 26.9, shiftP), size: lerp(8.2, 8.8, shiftP),
                opacity: lerp(0.44, 0.65, shiftP), color: colors.text,
            });
        }
        return out;
    }

    // A top tile: no Nook, just its posts layer, on the tile background unless `transparent`
    // (the host layers it over another tile).
    function composeTopSvg({ colors, clipId, transparent = false, inner }) {
        const bg = colors.bg;
        const bgRect = transparent ? '' : `<rect width="32" height="32" rx="7.5" fill="${bg}"/>`;
        const clipRect = transparent
            ? '<rect width="32" height="32"/>'
            : '<rect width="32" height="32" rx="7.5"/>';
        return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">'
            + `<defs><clipPath id="${clipId}">${clipRect}</clipPath></defs>`
            + bgRect
            + `<g clip-path="url(#${clipId})">${inner}</g></svg>`;
    }


    // Every variant settles from the seam pose back to neutral the same way, from its own loop end.
    function outro(loopEnd, duration) {
        return {
            body: [
                [loopEnd, null, ...SEAM_BODY],
                [loopEnd + 200, 'out', 0.34, -0.25, 0.036, 0.18, 0.9],
                [loopEnd + 430, 'smooth', -0.07, 0.04, -0.012, -0.05, -0.25],
                [duration - 40, 'smooth', 0, 0, 0, 0, 0],
                [duration, 'linear', 0, 0, 0, 0, 0],
            ],
            face: [
                [loopEnd, null, ...SEAM_FACE],
                [loopEnd + 215, 'out', 0.74, 0.06, 0.38, 0.88, 9, 0.20],
                [loopEnd + 445, 'smooth', 0.12, 0, 0.06, 0.16, 2, 0],
                [duration - 35, 'smooth', 0, 0, 0, 0, 0, 0],
                [duration, 'linear', 0, 0, 0, 0, 0, 0],
            ],
            eye: [
                [loopEnd, null, ...SEAM_EYE],
                [loopEnd + 205, 'out', 2.40, 0.25, 0.42, 0, 1.01],
                [loopEnd + 435, 'smooth', 4.04, 0.02, 0.04, 0, 1],
                [duration - 35, 'smooth', 4, 0, 0, 0, 1],
                [duration, 'linear', 4, 0, 0, 0, 1],
            ],
        };
    }

    // Pose tracks for rig.loopPoseAt: the shared intro, a variant's own cycle, and an outro.
    function poseTracks(cycle, outroTracks) {
        return {
            body: [INTRO_BODY, cycle.body, outroTracks.body],
            face: [INTRO_FACE, cycle.face, outroTracks.face],
            eye: [INTRO_EYE, cycle.eye, outroTracks.eye],
        };
    }

    return {
        threadPath, cordControls, cordMarkup, cordPoint,
        LOOP_START, SEAM_BODY, SEAM_FACE, SEAM_EYE, INTRO_BODY, INTRO_FACE, INTRO_EYE, spoolMarkup,
        renderSpoolDrop, POST_D, SEAM_HUB, postCardMarkup, renderQueueBehind, composeTopSvg,
        outro, poseTracks,
    };
});
