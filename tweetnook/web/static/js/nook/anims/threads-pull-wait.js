'use strict';
(function (root, factory) {
    const anim = factory();
    if (typeof module !== 'undefined' && module.exports) module.exports = anim;
    if (root) (root.NOOK_ANIMS = root.NOOK_ANIMS || {})[anim.id] = anim;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
    // Variant 5 (Pure Wait Filler): Foot-Tap, Cord Bounce & Peek on the SAME active post.
    // Does not advance the post line; shares exact byte-identical seam, intro & spool with all variants.
    const LOOP_START = 680;
    const PERIOD = 2400;
    const LOOP_END = LOOP_START + PERIOD; // 3080
    const DURATION = LOOP_END + 660;      // 3740

    const SEAM_BODY = [-0.36, -0.75, -0.045, -0.52, -2.2];
    const SEAM_FACE = [0.35, -0.08, 0.18, 0.18, 2, 0];
    const SEAM_EYE = [3.95, 0.72, 0.72, -0.10, 0.98];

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

    const CYCLE_BODY = [
        [0, null, ...SEAM_BODY],
        [240, 'smooth', -0.24, -0.72, -0.032, -0.44, -1.8],
        [500, 'smooth', -0.40, -0.78, -0.050, -0.56, -2.4],
        [760, 'smooth', -0.24, -0.72, -0.032, -0.42, -1.7],
        [1140, 'smooth', -0.68, -1.24, -0.072, -0.96, -3.7],
        [1280, 'smooth', -0.64, -1.18, -0.068, -0.90, -3.4],
        [1640, 'backOut', -0.04, -0.52, 0.005, 0.14, 0.7],
        [1960, 'smooth', -0.14, -0.60, -0.015, -0.10, -0.4],
        [PERIOD, 'smooth', ...SEAM_BODY],
    ];
    const CYCLE_FACE = [
        [0, null, ...SEAM_FACE],
        [180, 'out', 0.28, -0.10, 0.12, 0.14, 1, 0.95],
        [310, 'heavyIn', 0.20, -0.10, 0.06, 0.12, 0, 0],
        [470, 'out', 0.24, -0.12, 0.04, 0.10, 0, 0.95],
        [600, 'heavyIn', 0.16, -0.12, -0.02, 0.08, -1, 0],
        [760, 'out', 0.24, -0.12, -0.04, 0.08, -1, 0.90],
        [890, 'heavyIn', 0.16, -0.12, -0.08, 0.06, -1, 0],
        [1155, 'smooth', -0.26, -0.24, -0.54, 0.06, -3, 0.20],
        [1295, 'smooth', -0.20, -0.20, -0.46, 0.08, -2, 0.14],
        [1655, 'backOut', 0.80, 0.08, 0.48, 0.30, 3, 0],
        [1975, 'smooth', 0.60, 0.02, 0.34, 0.24, 3, 0],
        [PERIOD, 'smooth', ...SEAM_FACE],
    ];
    const CYCLE_EYE = [
        [0, null, ...SEAM_EYE],
        [380, 'smooth', 3.48, 0.68, 0.64, -0.08, 0.98],
        [520, 'in', 0.38, 0.65, 0.52, -0.05, 1.00],
        [610, 'linear', 0.38, 0.65, 0.52, -0.05, 1.00],
        [740, 'out', 3.45, 0.72, 0.66, -0.10, 0.98],
        [1140, 'smooth', 2.35, 0.84, 0.54, -0.22, 0.96],
        [1280, 'smooth', 2.45, 0.84, 0.56, -0.20, 0.96],
        [1640, 'backOut', 4.32, 0.88, 0.82, -0.14, 0.97],
        [1960, 'smooth', 4.16, 0.82, 0.76, -0.12, 0.97],
        [PERIOD, 'smooth', ...SEAM_EYE],
    ];

    const OUTRO_BODY = [
        [LOOP_END, null, ...SEAM_BODY],
        [LOOP_END + 200, 'out', 0.34, -0.25, 0.036, 0.18, 0.9],
        [LOOP_END + 430, 'smooth', -0.07, 0.04, -0.012, -0.05, -0.25],
        [DURATION - 40, 'smooth', 0, 0, 0, 0, 0],
        [DURATION, 'linear', 0, 0, 0, 0, 0],
    ];
    const OUTRO_FACE = [
        [LOOP_END, null, ...SEAM_FACE],
        [LOOP_END + 215, 'out', 0.74, 0.06, 0.38, 0.88, 9, 0.20],
        [LOOP_END + 445, 'smooth', 0.12, 0, 0.06, 0.16, 2, 0],
        [DURATION - 35, 'smooth', 0, 0, 0, 0, 0, 0],
        [DURATION, 'linear', 0, 0, 0, 0, 0, 0],
    ];
    const OUTRO_EYE = [
        [LOOP_END, null, ...SEAM_EYE],
        [LOOP_END + 205, 'out', 2.40, 0.25, 0.42, 0, 1.01],
        [LOOP_END + 435, 'smooth', 4.04, 0.02, 0.04, 0, 1],
        [DURATION - 35, 'smooth', 4, 0, 0, 0, 1],
        [DURATION, 'linear', 4, 0, 0, 0, 1],
    ];

    function phased(intro, cycle, outro, t, rig) {
        if (t < LOOP_START) return rig.trackAt(intro, t);
        if (t < LOOP_END) return rig.trackAt(cycle, t - LOOP_START);
        return rig.trackAt(outro, t) || outro[outro.length - 1].slice(2);
    }

    function worldPoint(body, x, y) {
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

    function cordMarkup({ x0, y0, x1, y1, slack = 1, sway = 0, colors, opacity = 1 }) {
        if (opacity <= 0.01) return '';
        const dx = x1 - x0;
        const dy = y1 - y0;
        const len = Math.max(0.1, Math.hypot(dx, dy));
        const nx = -dy / len;
        const ny = dx / len;
        const bulge1 = (2.15 * slack + sway) * Math.min(1, len / 11);
        const bulge2 = (-1.55 * slack - sway * 0.65) * Math.min(1, len / 11);
        const c1x = x0 + dx * 0.34 + nx * bulge1;
        const c1y = y0 + dy * 0.34 + ny * bulge1;
        const c2x = x0 + dx * 0.68 + nx * bulge2;
        const c2y = y0 + dy * 0.68 + ny * bulge2;
        const pt = (x, y) => `${x.toFixed(2)} ${y.toFixed(2)}`;
        const d = `M${pt(x0, y0)}C${pt(c1x, c1y)} ${pt(c2x, c2y)} ${pt(x1, y1)}`;
        const opAttr = opacity < 0.999 ? ` opacity="${opacity.toFixed(3)}"` : '';
        return `<path fill="none" stroke="${colors.accent}" stroke-width="2.10" stroke-linecap="round"${opAttr} d="${d}"/>`;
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
        const pt = (x, y) => `${x.toFixed(2)} ${y.toFixed(2)}`;
        const cordD = `M${pt(topX, -1.6)}C${pt(c1x, c1y)} ${pt(c2x, c2y)} ${pt(attachX, attachY)}`;
        return `<path fill="none" stroke="${colors.accent}" stroke-width="2.10" stroke-linecap="round" d="${cordD}"/>`
            + spoolMarkup({ cx: sx, cy: sy, tilt, rollPhase, colors });
    }

    return {
        id: 'threads-pull-wait',
        family: 'Threads',
        variant: 'Wait Filler: Foot-Tap & Peek',
        order: 224,
        loop: [LOOP_START, LOOP_END],
        description: 'Pure-wait loop for long rate-limit pauses on the current post: Nook taps its foot rhythmically while lightly swaying the slack thread, tests it with a hopeful tug, peeks up the line, and settles onto the shared seam.',
        duration: DURATION,
        keyTimes: [0, 680, 1140, 1840, 2320, 2640, 2880, 3080, DURATION],

        render(elapsed, colors, rig) {
            if (elapsed <= 0 || elapsed >= this.duration) {
                return rig.composeSvg({ colors, clipId: 'c-' + this.id });
            }

            const { clamp, lerp, EASING } = rig;
            const [hop, shiftX, stretch, lean, tilt] = phased(INTRO_BODY, CYCLE_BODY, OUTRO_BODY, elapsed, rig);
            const [ear, earShift, brow, cheek, smile, footLift] = phased(INTRO_FACE, CYCLE_FACE, OUTRO_FACE, elapsed, rig);
            const [rise, gazeX, lift, slant, widthScale] = phased(INTRO_EYE, CYCLE_EYE, OUTRO_EYE, elapsed, rig);

            const body = { hop, shiftX, stretch, lean, tilt };
            const face = { ear, earShift, brow, cheek, smile, footLift };
            const eye = [rise, gazeX, lift, slant, widthScale];

            const topX = 22.8;
            const topY = -1.6;
            const [slotX, slotY] = worldPoint(body, 20.6, 9.2 - brow);

            let behindItems = '';
            let overlay = '';

            if (elapsed < LOOP_START) {
                if (elapsed >= 140 && elapsed < 520) {
                    behindItems += renderSpoolDrop(elapsed, 140, 520, topX, slotX, slotY, colors, rig);
                } else if (elapsed >= 520) {
                    const p = EASING.smooth((elapsed - 520) / (LOOP_START - 520));
                    behindItems += cordMarkup({ x0: topX, y0: topY, x1: slotX, y1: slotY + 1.4, slack: lerp(0.0, 1.0, p), colors });
                }
                const catchBurst = rig.burstLines({ cx: 21.8, cy: 7.4, r0: 1.5, r1: 3.4, angles: [-48, 0, 46] });
                overlay += rig.actionLines({ lines: catchBurst, elapsed, start: 490, end: 640, colors, stagger: 12 });
            } else if (elapsed < LOOP_END) {
                const u = elapsed - LOOP_START;
                let slack = 1.0;
                let sway = 0;
                if (u < 880) {
                    const env = Math.sin((u / 880) * Math.PI);
                    slack = 1.0 + 0.25 * env;
                    sway = Math.sin((u / 880) * Math.PI * 4) * 1.15 * env;
                } else if (u < 1180) {
                    slack = lerp(1.0, 0.12, EASING.smooth((u - 880) / 300));
                } else if (u < 1300) {
                    slack = 0.12;
                } else if (u < 1680) {
                    slack = lerp(0.12, 1.32, EASING.backOut((u - 1300) / 380));
                } else {
                    slack = lerp(1.32, 1.0, EASING.smooth((u - 1680) / (PERIOD - 1680)));
                }
                behindItems += cordMarkup({ x0: topX, y0: topY, x1: slotX, y1: slotY + 1.4, slack, sway, colors });
            } else {
                const outT = elapsed - LOOP_END;
                if (outT < 280) {
                    const p = EASING.in(clamp(outT / 280, 0, 1));
                    behindItems += cordMarkup({
                        x0: lerp(topX, slotX, p),
                        y0: lerp(topY, slotY + 1.4, p),
                        x1: slotX,
                        y1: slotY + 1.4,
                        slack: lerp(1.0, 0.15, p),
                        colors,
                        opacity: clamp(1 - (p - 0.65) / 0.35, 0, 1),
                    });
                }
            }

            const underlay = behindItems ? (behindItems + rig.pocketMaskMarkup(body, face, colors)) : '';

            return rig.composeSvg({
                colors,
                clipId: 'c-' + this.id,
                pose: { body, face, eye },
                underlay,
                overlay,
                shadow: null,
            });
        },
    };
});
