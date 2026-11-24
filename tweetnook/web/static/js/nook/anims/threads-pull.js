'use strict';
(function (root, factory) {
    const anim = factory();
    if (typeof module !== 'undefined' && module.exports) module.exports = anim;
    if (root) (root.NOOK_ANIMS = root.NOOK_ANIMS || {})[anim.id] = anim;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
    // Variant 1 (Core): Tug, Slide, Fold & Next-Thread Spool Catch.
    // Nook's tile has full control over the thread, wooden-flanged spool unroll, and reply bubbles
    // emerging directly from y=0 beneath the bottom-anchored post queue above. Reply bubbles and
    // incoming spools render behind pocketMaskMarkup so they tuck cleanly behind Nook's brow line
    // without shrinking or bleeding inside Nook.
    const LOOP_START = 680;
    const PERIOD = 3760;
    const LOOP_END = LOOP_START + PERIOD; // 4440
    const DURATION = LOOP_END + 660;      // 5100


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

    const CYCLE_BODY = [
        [0, null, ...SEAM_BODY],
        [360, 'smooth', -0.72, -1.35, -0.072, -1.08, -4.1],
        [460, 'smooth', -0.70, -1.30, -0.070, -1.04, -3.9],
        [670, 'smooth', -0.32, -0.68, -0.038, -0.42, -1.7],
        [960, 'in', -0.92, -1.48, -0.095, -1.24, -4.6],
        [1055, 'smooth', -0.94, -1.50, -0.098, -1.26, -4.7],
        [1230, 'backOut', 0.22, -0.60, 0.032, -0.15, -0.5],
        [1560, 'smooth', -1.45, -0.52, -0.125, -0.32, -1.4],
        [1880, 'backOut', -2.02, -0.25, -0.148, 0.14, 0.6],
        [2240, 'smooth', -2.06, -0.22, -0.150, 0.12, 0.5],
        [2470, 'snap', -2.28, -0.18, -0.172, 0.08, 0.3],
        [2610, 'out', -1.35, -0.12, -0.105, 0.04, 0.2],
        [2790, 'snap', -1.85, -0.08, -0.152, 0.02, 0.1],
        [3010, 'backOut', 0.42, 0.02, 0.042, -0.12, -0.8],
        // Eager catch-ready crouch giving open sky as the fresh thread spool unrolls down!
        [3340, 'smooth', -0.82, -0.18, -0.068, 0.36, 1.6],
        [3560, 'snap', -0.68, -0.35, -0.078, -0.22, -1.0],
        [PERIOD, 'smooth', ...SEAM_BODY],
    ];
    const CYCLE_FACE = [
        [0, null, ...SEAM_FACE],
        [375, 'smooth', -0.40, -0.30, -0.68, 0.04, -5, 0.24],
        [475, 'smooth', -0.38, -0.28, -0.64, 0.04, -4, 0.20],
        [685, 'smooth', 0.44, -0.05, -0.10, 0.14, 0, 0],
        [975, 'in', -0.66, -0.42, -0.95, -0.06, -8, 0.42],
        [1070, 'smooth', -0.70, -0.44, -0.98, -0.08, -8, 0.44],
        [1245, 'backOut', 1.12, 0.14, 0.72, 0.55, 6, 0.22],
        [1575, 'smooth', 0.88, -0.06, 0.32, 0.52, 5, 0],
        [1895, 'backOut', 0.96, 0.04, 0.22, 0.58, 6, 0],
        [2255, 'smooth', 0.92, 0.04, 0.20, 0.58, 6, 0],
        [2485, 'snap', 0.45, 0.02, 0.52, 0.62, 6, 0],
        [2625, 'out', 0.78, 0.02, 0.48, 0.62, 6, 0],
        [2805, 'snap', 0.38, 0.02, 0.38, 0.68, 7, 0],
        [3025, 'backOut', 1.06, 0.05, 0.58, 1.32, 14, 0.38],
        [3355, 'smooth', 0.94, 0.16, 0.30, 0.44, 5, 0.26],
        [3575, 'snap', 0.58, 0.06, 0.62, 0.52, 6, 0],
        [PERIOD, 'smooth', ...SEAM_FACE],
    ];
    const CYCLE_EYE = [
        [0, null, ...SEAM_EYE],
        [360, 'smooth', 2.08, 0.88, 0.46, -0.28, 0.96],
        [460, 'smooth', 2.15, 0.88, 0.48, -0.26, 0.96],
        [550, 'in', 0.42, 0.82, 0.42, -0.10, 1.00],
        [605, 'linear', 0.42, 0.82, 0.42, -0.10, 1.00],
        [690, 'snap', 3.68, 0.92, 0.82, -0.14, 0.97],
        [960, 'in', 1.72, 0.95, 0.38, -0.36, 0.95],
        [1055, 'smooth', 1.68, 0.95, 0.38, -0.38, 0.95],
        [1230, 'backOut', 4.42, 0.78, 0.72, -0.10, 0.99],
        [1560, 'smooth', 4.30, 0.48, 0.68, -0.06, 0.99],
        [1880, 'backOut', 4.38, 0.24, 0.68, -0.03, 1.00],
        [2240, 'smooth', 4.34, 0.22, 0.66, -0.03, 1.00],
        [2470, 'snap', 2.28, 0.16, 0.64, 0, 1.01],
        [2610, 'out', 4.18, 0.14, 0.68, 0, 1.01],
        [2790, 'snap', 1.98, 0.10, 0.64, 0, 1.02],
        [3010, 'backOut', 1.74, 0.12, 0.86, 0, 1.03],
        [3340, 'smooth', 4.42, 0.88, 0.88, -0.14, 0.97],
        [3560, 'snap', 2.45, 0.82, 0.72, -0.10, 0.99],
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

    function cordMarkup({ x0, y0, x1, y1, slack = 1, vib = 0, colors, opacity = 1 }) {
        if (opacity <= 0.01) return '';
        const dx = x1 - x0;
        const dy = y1 - y0;
        const len = Math.max(0.1, Math.hypot(dx, dy));
        const nx = -dy / len;
        const ny = dx / len;
        const bulge1 = (2.15 * slack + vib) * Math.min(1, len / 11);
        const bulge2 = (-1.55 * slack - vib * 0.85) * Math.min(1, len / 11);
        const c1x = x0 + dx * 0.34 + nx * bulge1;
        const c1y = y0 + dy * 0.34 + ny * bulge1;
        const c2x = x0 + dx * 0.68 + nx * bulge2;
        const c2y = y0 + dy * 0.68 + ny * bulge2;
        const pt = (x, y) => `${x.toFixed(2)} ${y.toFixed(2)}`;
        const d = `M${pt(x0, y0)}C${pt(c1x, c1y)} ${pt(c2x, c2y)} ${pt(x1, y1)}`;
        const opAttr = opacity < 0.999 ? ` opacity="${opacity.toFixed(3)}"` : '';
        return `<path fill="none" stroke="${colors.accent}" stroke-width="2.10" stroke-linecap="round"${opAttr} d="${d}"/>`;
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
        const mt = 1 - s;
        return [
            mt * mt * mt * x0 + 3 * mt * mt * s * c1x + 3 * mt * s * s * c2x + s * s * s * x1,
            mt * mt * mt * y0 + 3 * mt * mt * s * c1y + 3 * mt * s * s * c2y + s * s * s * y1,
        ];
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
        id: 'threads-pull',
        family: 'Threads',
        variant: 'Tug, Slide & Fold',
        order: 220,
        loop: [LOOP_START, LOOP_END],
        description: 'Nook catches a wooden-flanged thread spool unrolling from beneath the active post above, tests the thread with two braced tugs while waiting, reels down two full-size reply bubbles cleanly behind its brow, then lets the finished thread slip away and catches the next post’s spool.',
        duration: DURATION,
        keyTimes: [0, 680, 1060, 2700, 3150, 3680, 4050, 4440, DURATION],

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

                if (u < 2860) {
                    let slack = 1.0;
                    let vib = 0;
                    if (u < 360) {
                        slack = lerp(1.0, 0.0, EASING.smooth(u / 360));
                    } else if (u < 460) {
                        slack = 0.0;
                        vib = Math.sin((u - 360) * 0.12) * 0.24;
                    } else if (u < 670) {
                        slack = lerp(0.0, 1.08, EASING.smooth((u - 460) / 210));
                    } else if (u < 960) {
                        slack = lerp(1.08, 0.0, EASING.in((u - 670) / 290));
                    } else if (u < 1060) {
                        slack = 0.0;
                        vib = Math.sin((u - 960) * 0.15) * 0.36;
                    } else if (u < 1260) {
                        slack = lerp(0.0, 1.38, EASING.backOut((u - 1060) / 200));
                    } else if (u < 1880) {
                        slack = lerp(1.38, 0.42, EASING.smooth((u - 1260) / 620));
                    } else {
                        slack = 0.42;
                    }

                    behindItems += cordMarkup({ x0: topX, y0: topY, x1: slotX, y1: slotY + 1.4, slack, vib, colors });

                    const giveRays = rig.burstLines({ cx: 22.8, cy: 5.4, r0: 1.5, r1: 3.7, angles: [-42, 6, 48] });
                    overlay += rig.actionLines({ lines: giveRays, elapsed: u, start: 1075, end: 1300, colors, stagger: 16 });

                    if (u >= 1240 && u <= 2580) {
                        let b1x, b1y, b1ang = 0;
                        if (u < 1580) {
                            const p = EASING.out((u - 1240) / 340);
                            [b1x, b1y] = evalCord(topX, topY, slotX, slotY + 1.4, slack, lerp(-0.18, 0.46, p));
                            b1ang = lerp(-10, 4, p);
                        } else if (u < 1900) {
                            const p = EASING.backOut((u - 1580) / 320);
                            [b1x, b1y] = evalCord(topX, topY, slotX, slotY + 1.4, slack, lerp(0.46, 0.72, clamp(p, 0, 1.03)));
                            b1ang = lerp(4, -3, clamp(p, 0, 1));
                        } else if (u < 2260) {
                            const holdU = (u - 1900) / 360;
                            [b1x, b1y] = evalCord(topX, topY, slotX, slotY + 1.4, slack, 0.72);
                            b1y += Math.sin(holdU * Math.PI * 2) * 0.20;
                            b1ang = -3 + Math.sin(holdU * Math.PI * 2) * 1.8;
                        } else {
                            const p = EASING.in((u - 2260) / 320);
                            const [sx, sy] = evalCord(topX, topY, slotX, slotY + 1.4, slack, 0.72);
                            b1x = lerp(sx, slotX, p);
                            b1y = lerp(sy, slotY + 5.2, p);
                            b1ang = lerp(-3, 0, p);
                        }
                        behindItems += rig.xdsIcon('replyFill', { haloWidth: 2.25,
                            cx: b1x, cy: b1y, size: 5.8, angle: b1ang,
                            color: colors.accent, halo: colors.bg,
                        });
                    }

                    if (u >= 1560 && u <= 2840) {
                        let b2x, b2y, b2ang = 0;
                        if (u < 1900) {
                            const p = EASING.backOut((u - 1560) / 340);
                            [b2x, b2y] = evalCord(topX, topY, slotX, slotY + 1.4, slack, lerp(-0.16, 0.42, clamp(p, 0, 1.03)));
                            b2ang = lerp(8, 3, clamp(p, 0, 1));
                        } else if (u < 2260) {
                            const holdU = (u - 1900) / 360;
                            [b2x, b2y] = evalCord(topX, topY, slotX, slotY + 1.4, slack, 0.42);
                            b2y += Math.sin(holdU * Math.PI * 2 + 0.8) * 0.20;
                            b2ang = 3 + Math.cos(holdU * Math.PI * 2) * 1.6;
                        } else if (u < 2540) {
                            const p = EASING.smooth((u - 2260) / 280);
                            [b2x, b2y] = evalCord(topX, topY, slotX, slotY + 1.4, slack, lerp(0.42, 0.72, p));
                            b2ang = lerp(3, 0, p);
                        } else {
                            const p = EASING.in((u - 2540) / 300);
                            const [sx, sy] = evalCord(topX, topY, slotX, slotY + 1.4, slack, 0.72);
                            b2x = lerp(sx, slotX, p);
                            b2y = lerp(sy, slotY + 5.2, p);
                            b2ang = 0;
                        }
                        behindItems += rig.xdsIcon('replyFill', { haloWidth: 2.25,
                            cx: b2x, cy: b2y, size: 5.5, angle: b2ang,
                            color: colors.text, halo: colors.bg,
                        });
                    }
                } else if (u < 3080) {
                    const p = EASING.in((u - 2860) / 220);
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
                    if (u >= 3180 && u < 3560) {
                        behindItems += renderSpoolDrop(u, 3180, 3560, topX, slotX, slotY, colors, rig);
                    } else if (u >= 3560) {
                        const p = EASING.smooth((u - 3560) / (PERIOD - 3560));
                        behindItems += cordMarkup({ x0: topX, y0: topY, x1: slotX, y1: slotY + 1.4, slack: lerp(0.0, 1.0, p), colors });
                    }
                    const catchBurst = rig.burstLines({ cx: 21.8, cy: 7.4, r0: 1.5, r1: 3.4, angles: [-48, 0, 46] });
                    overlay += rig.actionLines({ lines: catchBurst, elapsed: u, start: 3530, end: 3685, colors, stagger: 12 });
                }

                if (u > 2860 && u < 3220) {
                    const spU = (u - 2860) / 360;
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
