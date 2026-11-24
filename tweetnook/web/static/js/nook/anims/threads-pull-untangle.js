'use strict';
(function (root, factory) {
    const anim = factory();
    if (typeof module !== 'undefined' && module.exports) module.exports = anim;
    if (root) (root.NOOK_ANIMS = root.NOOK_ANIMS || {})[anim.id] = anim;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
    // Variant 3: Kinked Thread Snap-Straight & Next-Thread Spool Catch.
    // Shares byte-identical seam pose, intro, outro & thread spool with all threads-pull-* variants.
    const LOOP_START = 680;
    const PERIOD = 3960;
    const LOOP_END = LOOP_START + PERIOD; // 4640
    const DURATION = LOOP_END + 660;      // 5300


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
        [260, 'smooth', -0.78, -1.12, -0.072, -0.82, -3.2],
        [560, 'backOut', -1.86, -0.72, -0.135, 0.45, 2.8],
        [740, 'snap', -2.14, -1.08, -0.158, -0.58, -2.4],
        [890, 'out', -1.84, -0.72, -0.134, 0.40, 2.5],
        [1060, 'snap', -2.18, -1.12, -0.162, -0.68, -2.8],
        [1200, 'smooth', -1.92, -0.82, -0.140, 0.12, 0.8],
        [1420, 'in', -2.26, -1.25, -0.175, -0.95, -4.0],
        [1535, 'snap', -1.55, -0.35, -0.105, 0.88, 3.4],
        [1650, 'backOut', 0.28, -0.30, 0.042, 0.55, 2.8],
        [1960, 'backOut', -2.02, -0.25, -0.148, 0.14, 0.6],
        [2360, 'smooth', -2.06, -0.22, -0.150, 0.12, 0.5],
        [2600, 'snap', -2.28, -0.18, -0.172, 0.08, 0.3],
        [2740, 'out', -1.35, -0.12, -0.105, 0.04, 0.2],
        [2940, 'snap', -1.85, -0.08, -0.152, 0.02, 0.1],
        [3180, 'backOut', 0.42, 0.02, 0.042, -0.12, -0.8],
        [3520, 'smooth', -0.82, -0.18, -0.068, 0.36, 1.6],
        [3750, 'snap', -0.68, -0.35, -0.078, -0.22, -1.0],
        [PERIOD, 'smooth', ...SEAM_BODY],
    ];
    const CYCLE_FACE = [
        [0, null, ...SEAM_FACE],
        [275, 'smooth', -0.28, -0.22, -0.38, 0.08, -2, 0.15],
        [575, 'backOut', 0.92, 0.12, -0.45, 0.04, -5, 0],
        [755, 'snap', -0.45, -0.32, -0.68, -0.06, -7, 0],
        [905, 'out', 0.88, 0.10, -0.48, 0.02, -5, 0],
        [1075, 'snap', -0.52, -0.36, -0.74, -0.08, -8, 0],
        [1215, 'smooth', 0.52, 0.04, -0.42, 0.02, -4, 0],
        [1435, 'in', -0.68, -0.36, -0.72, 0.08, -4, 0],
        [1550, 'snap', 0.82, 0.14, 0.15, 0.52, 5, 0.18],
        [1665, 'backOut', 1.15, 0.18, 0.78, 0.78, 8, 0.45],
        [1975, 'backOut', 0.96, 0.04, 0.22, 0.58, 6, 0],
        [2375, 'smooth', 0.92, 0.04, 0.20, 0.58, 6, 0],
        [2615, 'snap', 0.45, 0.02, 0.52, 0.62, 6, 0],
        [2755, 'out', 0.78, 0.02, 0.48, 0.62, 6, 0],
        [2955, 'snap', 0.38, 0.02, 0.38, 0.68, 7, 0],
        [3195, 'backOut', 1.06, 0.05, 0.58, 1.32, 14, 0.38],
        [3535, 'smooth', 0.94, 0.16, 0.30, 0.44, 5, 0.26],
        [3765, 'snap', 0.58, 0.06, 0.62, 0.52, 6, 0],
        [PERIOD, 'smooth', ...SEAM_FACE],
    ];
    const CYCLE_EYE = [
        [0, null, ...SEAM_EYE],
        [260, 'smooth', 2.45, 0.80, 0.55, -0.20, 0.96],
        [560, 'backOut', 1.98, 0.42, 0.52, -0.26, 0.94],
        [740, 'snap', 1.68, 0.52, 0.44, -0.34, 0.94],
        [890, 'out', 2.02, 0.40, 0.52, -0.24, 0.94],
        [1060, 'snap', 1.62, 0.52, 0.42, -0.36, 0.94],
        [1200, 'smooth', 2.05, 0.45, 0.50, -0.22, 0.95],
        [1420, 'in', 1.72, 0.65, 0.40, -0.34, 0.94],
        [1535, 'snap', 3.95, 0.62, 0.64, -0.14, 0.98],
        [1650, 'backOut', 4.46, 0.54, 0.72, -0.08, 0.99],
        [1960, 'backOut', 4.38, 0.24, 0.68, -0.03, 1.00],
        [2360, 'smooth', 4.34, 0.22, 0.66, -0.03, 1.00],
        [2600, 'snap', 2.28, 0.16, 0.64, 0, 1.01],
        [2740, 'out', 4.18, 0.14, 0.68, 0, 1.01],
        [2940, 'snap', 1.98, 0.10, 0.64, 0, 1.02],
        [3180, 'backOut', 1.74, 0.12, 0.86, 0, 1.03],
        [3520, 'smooth', 4.42, 0.88, 0.88, -0.14, 0.97],
        [3750, 'snap', 2.45, 0.82, 0.72, -0.10, 0.99],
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

    function evalCord(x0, y0, x1, y1, slack, s) {
        const dx = x1 - x0;
        const dy = y1 - y0;
        const len = Math.max(0.1, Math.hypot(dx, dy));
        const nx = -dy / len;
        const ny = dx / len;
        const bulge1 = 2.15 * slack * Math.min(1, len / 11);
        const bulge2 = -1.55 * slack * Math.min(1, len / 11);
        const c1x = x0 + dx * 0.34 + nx * bulge1;
        const c1y = y0 + dy * 0.34 + ny * bulge1;
        const c2x = x0 + dx * 0.68 + nx * bulge2;
        const c2y = y0 + dy * 0.68 + ny * bulge2;
        if (s < 0) {
            return [
                x0 + 3 * (c1x - x0) * s,
                y0 + 3 * (c1y - y0) * s,
            ];
        }
        const mt = 1 - s;
        return [
            mt * mt * mt * x0 + 3 * mt * mt * s * c1x + 3 * mt * s * s * c2x + s * s * s * x1,
            mt * mt * mt * y0 + 3 * mt * mt * s * c1y + 3 * mt * s * s * c2y + s * s * s * y1,
        ];
    }

    function solveCrossingU(halfSpan, AT) {
        if (AT * Math.PI <= halfSpan) return 0;
        let lo = 0.001;
        let hi = 0.999;
        for (let k = 0; k < 18; k++) {
            const mid = (lo + hi) * 0.5;
            const E = 0.5 * (1 + Math.cos(Math.PI * mid));
            const y = halfSpan * mid - AT * Math.sin(Math.PI * mid) * Math.pow(E, 0.85);
            if (y < 0) lo = mid;
            else hi = mid;
        }
        return (lo + hi) * 0.5;
    }

    function cordMarkup({ x0, y0, x1, y1, slack = 1, knot = null, twang = 0, colors, opacity = 1 }) {
        if (opacity <= 0.01) return '';
        const pt = (x, y) => `${x.toFixed(2)} ${y.toFixed(2)}`;
        const opAttr = opacity < 0.999 ? ` opacity="${opacity.toFixed(3)}"` : '';
        const hasKnot = knot && (Math.abs(knot.AN) > 0.02 || Math.abs(knot.AT) > 0.02);
        if (!hasKnot && Math.abs(twang) <= 0.01) {
            const dx = x1 - x0;
            const dy = y1 - y0;
            const len = Math.max(0.1, Math.hypot(dx, dy));
            const nx = -dy / len;
            const ny = dx / len;
            const bulge1 = 2.15 * slack * Math.min(1, len / 11);
            const bulge2 = -1.55 * slack * Math.min(1, len / 11);
            const c1x = x0 + dx * 0.34 + nx * bulge1;
            const c1y = y0 + dy * 0.34 + ny * bulge1;
            const c2x = x0 + dx * 0.68 + nx * bulge2;
            const c2y = y0 + dy * 0.68 + ny * bulge2;
            const d = `M${pt(x0, y0)}C${pt(c1x, c1y)} ${pt(c2x, c2y)} ${pt(x1, y1)}`;
            return `<path fill="none" stroke="${colors.accent}" stroke-width="2.10" stroke-linecap="round"${opAttr} d="${d}"/>`;
        }

        const dx = x1 - x0;
        const dy = y1 - y0;
        const len = Math.max(0.1, Math.hypot(dx, dy));
        const tx = dx / len;
        const ty = dy / len;
        const nx = -ty;
        const ny = tx;

        const dCenter = hasKnot ? knot.dCenter : len * 0.5;
        const halfSpan = hasKnot ? knot.halfSpan : 3.0;
        const AN = hasKnot ? knot.AN : 0;
        const AT = hasKnot ? knot.AT : 0;
        const tremor = hasKnot ? (knot.tremor || 0) : 0;

        function evalPointAtD(d) {
            const s = d / len;
            let [px, py] = evalCord(x0, y0, x1, y1, slack, s);
            if (hasKnot) {
                const v = (d - dCenter) / halfSpan;
                if (v > -1 && v < 1) {
                    const E = 0.5 * (1 + Math.cos(Math.PI * v));
                    const dN = AN * Math.pow(E, 1.35) + tremor * E;
                    const dT = -AT * Math.sin(Math.PI * v) * Math.pow(E, 0.85);
                    px += nx * dN + tx * dT;
                    py += ny * dN + ty * dT;
                }
            }
            if (Math.abs(twang) > 0.01 && s > 0 && s < 1) {
                px += nx * twang * Math.sin(s * Math.PI);
                py += ny * twang * Math.sin(s * Math.PI);
            }
            return [px, py];
        }

        const dSamples = [];
        if (hasKnot) {
            const dLo = dCenter - halfSpan;
            const dHi = dCenter + halfSpan;
            const dStart = Math.min(0, dLo - 0.6);
            if (dLo > dStart + 0.05) {
                const nPre = 6;
                for (let i = 0; i < nPre; i++) {
                    dSamples.push(dStart + (dLo - dStart) * (i / nPre));
                }
            }
            const nLoop = 38;
            for (let i = 0; i <= nLoop; i++) {
                dSamples.push(dLo + (dHi - dLo) * (i / nLoop));
            }
            if (len > dHi + 0.05) {
                const nPost = 8;
                for (let i = 1; i <= nPost; i++) {
                    dSamples.push(dHi + (len - dHi) * (i / nPost));
                }
            }
        } else {
            const segs = 28;
            for (let i = 0; i <= segs; i++) {
                dSamples.push(len * (i / segs));
            }
        }

        const parts = [];
        for (let i = 0; i < dSamples.length; i++) {
            const [px, py] = evalPointAtD(dSamples[i]);
            parts.push((i === 0 ? 'M' : 'L') + pt(px, py));
        }
        let out = `<path fill="none" stroke="${colors.accent}" stroke-width="2.10" stroke-linecap="round" stroke-linejoin="round"${opAttr} d="${parts.join('')}"/>`;

        if (hasKnot && AT > 0.1) {
            const uStar = solveCrossingU(halfSpan, AT);
            if (uStar > 0.16) {
                const bridgeFactor = Math.max(0, Math.min(1, (uStar - 0.16) / 0.18));
                const haloHalf = Math.min(0.15, uStar * 0.40) * bridgeFactor;
                const overHalf = Math.min(0.19, uStar * 0.48) * bridgeFactor;
                const haloParts = [];
                const overParts = [];
                const nBridge = 8;
                for (let i = 0; i <= nBridge; i++) {
                    const f = i / nBridge;
                    const vh = (uStar - haloHalf) + 2 * haloHalf * f;
                    const [hx, hy] = evalPointAtD(dCenter + vh * halfSpan);
                    haloParts.push((i === 0 ? 'M' : 'L') + pt(hx, hy));
                    const vo = (uStar - overHalf) + 2 * overHalf * f;
                    const [ox, oy] = evalPointAtD(dCenter + vo * halfSpan);
                    overParts.push((i === 0 ? 'M' : 'L') + pt(ox, oy));
                }
                const haloW = (2.10 + 1.55 * bridgeFactor).toFixed(2);
                out += `<path fill="none" stroke="${colors.bg}" stroke-width="${haloW}" stroke-linecap="butt" stroke-linejoin="round"${opAttr} d="${haloParts.join('')}"/>`;
                out += `<path fill="none" stroke="${colors.accent}" stroke-width="2.10" stroke-linecap="round" stroke-linejoin="round"${opAttr} d="${overParts.join('')}"/>`;
            }
        }
        return out;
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
        id: 'threads-pull-untangle',
        family: 'Threads',
        variant: 'Kinked Thread Snap-Straight',
        order: 222,
        loop: [LOOP_START, LOOP_END],
        description: 'Slack thread curls and cinches into a tight overhand knot; two frustrated tugs cinch it tighter until Nook whip-flicks it open into a snapping wave, tucks both full-size replies behind its brow, and catches the next post’s thread spool.',
        duration: DURATION,
        keyTimes: [0, 680, 1020, 1520, 2170, 2820, 3860, 4640, DURATION],

        render(elapsed, colors, rig) {
            if (elapsed <= 0 || elapsed >= this.duration) {
                return rig.composeSvg({ colors, clipId: 'c-' + this.id });
            }

            const { clamp, lerp, EASING } = rig;
            const remaining = colors.remaining == null ? 4 : colors.remaining;
            const hasNext = remaining > 1;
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

                if (u < 3040) {
                    const cordLen = Math.hypot(slotX - topX, (slotY + 1.4) - topY);
                    const midD = cordLen * 0.50;
                    let slack = 1.0;
                    let knot = null;
                    let twang = 0;

                    if (u < 170) {
                        const p = EASING.smooth(u / 170);
                        slack = lerp(1.0, 0.14, p);
                        const maxS = Math.max(2.2, midD - 0.6);
                        knot = {
                            dCenter: midD,
                            halfSpan: Math.min(4.3, maxS),
                            AT: 0,
                            AN: lerp(0, 5.4, p),
                            tremor: 0,
                        };
                    } else if (u < 480) {
                        const p = EASING.smooth((u - 170) / 310);
                        slack = lerp(0.14, 0.08, p);
                        const maxS = Math.max(2.2, midD - 0.6);
                        knot = {
                            dCenter: midD,
                            halfSpan: Math.min(maxS, lerp(4.3, 2.90, p)),
                            AT: lerp(0, 4.75, p),
                            AN: lerp(5.4, 5.80, p) + Math.sin(p * Math.PI) * 0.65,
                            tremor: 0,
                        };
                    } else if (u < 590) {
                        const p = (u - 480) / 110;
                        const snag = Math.sin(p * Math.PI);
                        slack = 0.08 * (1 - 0.65 * snag);
                        const sc = 1.0 - 0.09 * snag;
                        knot = {
                            dCenter: midD + 0.36 * snag,
                            halfSpan: 2.90 * sc,
                            AT: 4.75 * sc,
                            AN: 5.80 * sc,
                            tremor: Math.sin(p * Math.PI * 3) * 0.16 * snag,
                        };
                    } else if (u < 1220) {
                        slack = 0.08;
                        let sc = 1.0;
                        let dPull = 0;
                        let tremor = 0;
                        if (u >= 640 && u < 900) {
                            const tp = (u - 640) / 260;
                            const tug = Math.sin(tp * Math.PI);
                            sc = 1.0 - 0.23 * tug;
                            dPull = 0.68 * tug;
                            slack = 0.08 * (1 - tug);
                            tremor = Math.sin((u - 640) * 0.14) * 0.26 * tug * tug;
                        } else if (u >= 950 && u < 1210) {
                            const tp = (u - 950) / 260;
                            const tug = Math.sin(tp * Math.PI);
                            sc = 1.0 - 0.28 * tug;
                            dPull = 0.88 * tug;
                            slack = 0.08 * (1 - tug);
                            tremor = Math.sin((u - 950) * 0.16) * 0.34 * tug * tug;
                        }
                        knot = {
                            dCenter: midD + dPull,
                            halfSpan: 2.90 * sc,
                            AT: 4.75 * sc,
                            AN: 5.80 * sc,
                            tremor,
                        };
                    } else if (u < 1420) {
                        const w = EASING.smooth((u - 1220) / 200);
                        slack = lerp(0.08, 0.22, w);
                        const sc = lerp(1.00, 1.08, w);
                        knot = {
                            dCenter: midD + lerp(0, 0.25, w),
                            halfSpan: 2.90 * sc,
                            AT: 4.75 * sc,
                            AN: 5.80 * sc,
                            tremor: 0,
                        };
                    } else if (u < 1535) {
                        const p = (u - 1420) / 115;
                        const pe = EASING.smooth(p);
                        slack = lerp(0.22, 0.0, pe);
                        const dc = midD + lerp(0.25, -0.45, pe);
                        const maxS = Math.max(2.2, Math.min(dc - 0.45, cordLen - dc - 0.45));
                        knot = {
                            dCenter: dc,
                            halfSpan: Math.min(maxS, lerp(2.90 * 1.08, 4.6, pe)),
                            AT: lerp(4.75 * 1.08, 0.0, EASING.out(p)),
                            AN: lerp(5.80 * 1.08, 4.9, pe) + Math.sin(p * Math.PI) * 0.85,
                            tremor: 0,
                        };
                    } else if (u < 1750) {
                        const q = (u - 1535) / 215;
                        const qe = EASING.out(q);
                        slack = q > 0.62 ? lerp(0.0, 0.16, EASING.smooth((q - 0.62) / 0.38)) : 0.0;
                        const dc = midD + lerp(-0.45, 0, qe);
                        const maxS = Math.max(2.2, Math.min(dc - 0.4, cordLen - dc - 0.4));
                        knot = {
                            dCenter: dc,
                            halfSpan: Math.min(maxS, lerp(4.6, 5.8, qe)),
                            AT: 0,
                            AN: 4.9 * Math.cos(q * Math.PI * 3.5) * Math.pow(1 - q, 1.50),
                            tremor: 0,
                        };
                    } else if (u < 1960) {
                        slack = lerp(0.16, 0.42, EASING.smooth((u - 1750) / 210));
                    } else {
                        slack = 0.42;
                    }

                    behindItems += cordMarkup({
                        x0: topX, y0: topY, x1: slotX, y1: slotY + 1.4,
                        slack, knot, twang, colors,
                    });

                    const snapPop = rig.burstLines({ cx: 13.4, cy: 4.8, r0: 1.3, r1: 2.9, angles: [-115, -78, -40] });
                    overlay += rig.actionLines({ lines: snapPop, elapsed: u, start: 1475, end: 1605, colors, stagger: 12 });

                    if (u >= 1700 && u <= 2720) {
                        let b1x, b1y, b1ang = 0;
                        if (u < 2000) {
                            const p = EASING.backOut((u - 1700) / 300);
                            [b1x, b1y] = evalCord(topX, topY, slotX, slotY + 1.4, slack, lerp(-0.20, 0.72, clamp(p, 0, 1.03)));
                            b1ang = lerp(-10, -3, clamp(p, 0, 1));
                        } else if (u < 2380) {
                            const holdU = (u - 2000) / 380;
                            [b1x, b1y] = evalCord(topX, topY, slotX, slotY + 1.4, slack, 0.72);
                            b1y += Math.sin(holdU * Math.PI * 2) * 0.20;
                            b1ang = -3 + Math.sin(holdU * Math.PI * 2) * 1.8;
                        } else {
                            const p = EASING.in((u - 2380) / 340);
                            const [sx, sy] = evalCord(topX, topY, slotX, slotY + 1.4, slack, 0.72);
                            b1x = lerp(sx, slotX, p);
                            b1y = lerp(sy, slotY + 5.2, p);
                            b1ang = lerp(-3, 0, p);
                        }
                        const b1op = b1y < -0.5 ? clamp((b1y + 1.9) / 1.4, 0, 1) : 1;
                        behindItems += rig.xdsIcon('replyFill', { haloWidth: 2.25,
                            cx: b1x, cy: b1y, size: 5.8, angle: b1ang,
                            color: colors.accent, halo: colors.bg, opacity: b1op,
                        });
                    }

                    if (u >= 1800 && u <= 2980) {
                        let b2x, b2y, b2ang = 0;
                        if (u < 2070) {
                            const p = EASING.backOut((u - 1800) / 270);
                            [b2x, b2y] = evalCord(topX, topY, slotX, slotY + 1.4, slack, lerp(-0.18, 0.42, clamp(p, 0, 1.03)));
                            b2ang = lerp(8, 3, clamp(p, 0, 1));
                        } else if (u < 2380) {
                            const holdU = (u - 2070) / 310;
                            [b2x, b2y] = evalCord(topX, topY, slotX, slotY + 1.4, slack, 0.42);
                            b2y += Math.sin(holdU * Math.PI * 2 + 0.8) * 0.20;
                            b2ang = 3 + Math.cos(holdU * Math.PI * 2) * 1.6;
                        } else if (u < 2680) {
                            const p = EASING.smooth((u - 2380) / 300);
                            [b2x, b2y] = evalCord(topX, topY, slotX, slotY + 1.4, slack, lerp(0.42, 0.72, p));
                            b2ang = lerp(3, 0, p);
                        } else {
                            const p = EASING.in((u - 2680) / 300);
                            const [sx, sy] = evalCord(topX, topY, slotX, slotY + 1.4, slack, 0.72);
                            b2x = lerp(sx, slotX, p);
                            b2y = lerp(sy, slotY + 5.2, p);
                            b2ang = 0;
                        }
                        const b2op = b2y < -0.5 ? clamp((b2y + 1.9) / 1.4, 0, 1) : 1;
                        behindItems += rig.xdsIcon('replyFill', { haloWidth: 2.25,
                            cx: b2x, cy: b2y, size: 5.5, angle: b2ang,
                            color: colors.text, halo: colors.bg, opacity: b2op,
                        });
                    }
                } else if (u < 3260) {
                    const p = EASING.in((u - 3040) / 220);
                    behindItems += cordMarkup({
                        x0: lerp(topX, slotX, p),
                        y0: lerp(topY, slotY + 1.4, p),
                        x1: slotX,
                        y1: slotY + 1.4,
                        slack: lerp(0.42, 0.08, p),
                        colors,
                        opacity: clamp(1 - (p - 0.68) / 0.32, 0, 1),
                    });
                } else if (hasNext) {
                    if (u >= 3360 && u < 3740) {
                        behindItems += renderSpoolDrop(u, 3360, 3740, topX, slotX, slotY, colors, rig);
                    } else if (u >= 3740) {
                        const p = EASING.smooth((u - 3740) / (PERIOD - 3740));
                        behindItems += cordMarkup({ x0: topX, y0: topY, x1: slotX, y1: slotY + 1.4, slack: lerp(0.0, 1.0, p), colors });
                    }
                    const catchBurst = rig.burstLines({ cx: 21.8, cy: 7.4, r0: 1.5, r1: 3.4, angles: [-48, 0, 46] });
                    overlay += rig.actionLines({ lines: catchBurst, elapsed: u, start: 3710, end: 3865, colors, stagger: 12 });
                }

                if (u > 3040 && u < 3400) {
                    const spU = (u - 3040) / 360;
                    const env = Math.sin(spU * Math.PI);
                    overlay += rig.sparkleMarkup({
                        cx: 26.2,
                        cy: 6.2 - spU * 0.7,
                        size: 0.70 + 1.35 * env,
                        angle: 12 + spU * 38,
                        color: colors.accent,
                        halo: colors.bg,
                        opacity: clamp(env * 1.15, 0, 1),
                    });
                }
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
