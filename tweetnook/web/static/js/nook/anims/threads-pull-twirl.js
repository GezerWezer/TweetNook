'use strict';
(function (root, factory) {
    const anim = factory();
    if (typeof module !== 'undefined' && module.exports) module.exports = anim;
    if (root) (root.NOOK_ANIMS = root.NOOK_ANIMS || {})[anim.id] = anim;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
    // Variant 2: Slack-Line Twirl, Rapid 3-Reply Reel & Next-Thread Spool Catch.
    // Shares byte-identical seam pose, intro, outro & thread spool with all threads-pull-* variants.
    const LOOP_START = 680;
    const PERIOD = 3760;
    const LOOP_END = LOOP_START + PERIOD; // 4440
    const DURATION = LOOP_END + 660;      // 5100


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
        [300, 'smooth', 0.10, -0.45, 0.015, 0.48, 2.1],
        [600, 'smooth', -0.42, -0.98, -0.045, -0.68, -2.8],
        [900, 'smooth', 0.12, -0.42, 0.018, 0.54, 2.3],
        [1130, 'smooth', -0.28, -0.78, -0.035, -0.42, -1.7],
        [1300, 'backOut', 0.28, -1.12, 0.038, -0.82, -3.4],
        [1580, 'smooth', -1.85, -0.65, -0.142, -0.35, -1.5],
        [1860, 'smooth', -2.04, -0.22, -0.152, 0.28, 1.2],
        [2120, 'smooth', -1.96, -0.46, -0.148, -0.26, -1.1],
        [2350, 'snap', -2.18, -0.24, -0.168, 0.10, 0.4],
        [2580, 'snap', -1.96, -0.16, -0.156, -0.06, -0.3],
        [2800, 'snap', -1.76, -0.08, -0.145, 0.04, 0.2],
        [3010, 'backOut', 0.42, 0.02, 0.042, -0.12, -0.8],
        [3340, 'smooth', -0.82, -0.18, -0.068, 0.36, 1.6],
        [3560, 'snap', -0.68, -0.35, -0.078, -0.22, -1.0],
        [PERIOD, 'smooth', ...SEAM_BODY],
    ];
    const CYCLE_FACE = [
        [0, null, ...SEAM_FACE],
        [315, 'smooth', 0.65, 0.10, 0.30, 0.62, 6, 0.28],
        [615, 'smooth', 0.24, -0.12, 0.16, 0.50, 5, 0],
        [915, 'smooth', 0.70, 0.12, 0.34, 0.68, 7, 0.32],
        [1145, 'smooth', 0.34, -0.06, 0.20, 0.40, 4, 0],
        [1315, 'backOut', 1.18, -0.14, 0.72, 0.48, 5, 0.30],
        [1595, 'smooth', 0.80, -0.08, 0.26, 0.52, 5, 0],
        [1875, 'smooth', 0.92, 0.06, 0.22, 0.56, 6, 0],
        [2135, 'smooth', 0.84, -0.06, 0.24, 0.56, 6, 0],
        [2365, 'snap', 0.46, 0.02, 0.48, 0.60, 6, 0],
        [2595, 'snap', 0.56, 0, 0.46, 0.64, 7, 0],
        [2815, 'snap', 0.38, 0, 0.38, 0.68, 7, 0],
        [3025, 'backOut', 1.06, 0.05, 0.58, 1.32, 14, 0.38],
        [3355, 'smooth', 0.94, 0.16, 0.30, 0.44, 5, 0.26],
        [3575, 'snap', 0.58, 0.06, 0.62, 0.52, 6, 0],
        [PERIOD, 'smooth', ...SEAM_FACE],
    ];
    const CYCLE_EYE = [
        [0, null, ...SEAM_EYE],
        [300, 'smooth', 2.48, 0.52, 0.58, -0.06, 1.01],
        [600, 'smooth', 3.12, 0.70, 0.64, -0.08, 0.99],
        [900, 'smooth', 2.38, 0.48, 0.56, -0.06, 1.01],
        [1130, 'smooth', 3.45, 0.72, 0.68, -0.10, 0.98],
        [1300, 'backOut', 4.46, 0.78, 0.72, -0.12, 0.99],
        [1580, 'smooth', 4.30, 0.46, 0.66, -0.06, 0.99],
        [1860, 'smooth', 4.36, 0.24, 0.68, -0.03, 1.00],
        [2120, 'smooth', 4.32, 0.22, 0.66, -0.03, 1.00],
        [2350, 'snap', 2.42, 0.16, 0.64, 0, 1.01],
        [2580, 'snap', 3.22, 0.14, 0.66, 0, 1.01],
        [2800, 'snap', 1.98, 0.10, 0.64, 0, 1.02],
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
        const bulge2 = (-1.55 * slack + sway * 1.15) * Math.min(1, len / 11);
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
        id: 'threads-pull-twirl',
        family: 'Threads',
        variant: 'Slack-Line Twirl & Rapid Reel',
        order: 221,
        loop: [LOOP_START, LOOP_END],
        description: 'While waiting, Nook playfully sways the slack thread while humming — then the line snaps taut, reels a continuous 3-reply stream behind its brow, finishes the thread, and catches the next post’s thread spool.',
        duration: DURATION,
        keyTimes: [0, 680, 1320, 2720, 3100, 3680, 4050, 4440, DURATION],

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
                    let sway = 0;
                    if (u < 1150) {
                        const env = Math.sin(clamp(u / 1150, 0, 1) * Math.PI);
                        slack = 1.0 + 0.85 * env;
                        sway = Math.sin((u / 1150) * Math.PI * 3) * 3.4 * env;
                    } else if (u < 1310) {
                        slack = lerp(1.0, 0.0, EASING.snap((u - 1150) / 160));
                    } else if (u < 1760) {
                        slack = lerp(0.0, 0.42, EASING.smooth((u - 1310) / 450));
                    } else {
                        slack = 0.42;
                    }

                    behindItems += cordMarkup({ x0: topX, y0: topY, x1: slotX, y1: slotY + 1.4, slack, sway, colors });

                    if (u > 180 && u < 1100) {
                        const mU = (u - 180) / 920;
                        const env = Math.sin(mU * Math.PI);
                        overlay += rig.xdsIcon('music', {
                            cx: 13.8 + Math.sin(mU * Math.PI * 2) * 0.9,
                            cy: 5.8 - mU * 1.4,
                            size: 5.4 * clamp(env * 1.35, 0, 1),
                            angle: -8 + Math.sin(mU * Math.PI * 2) * 10,
                            color: colors.accent,
                            halo: colors.bg,
                            haloWidth: 1.45,
                            opacity: clamp(env * 1.25, 0, 1),
                        });
                    }

                    const snapRays = rig.burstLines({ cx: 22.8, cy: 5.6, r0: 1.5, r1: 3.6, angles: [-42, 8, 52] });
                    overlay += rig.actionLines({ lines: snapRays, elapsed: u, start: 1175, end: 1365, colors, stagger: 14 });

                    const stream = [
                        { t0: 1360, tMid: 1860, tEnd: 2370, size: 5.7, color: colors.accent, ang: -4 },
                        { t0: 1620, tMid: 2110, tEnd: 2600, size: 5.5, color: colors.text,   ang: 4 },
                        { t0: 1880, tMid: 2350, tEnd: 2820, size: 5.4, color: colors.accent, ang: -3 },
                    ];

                    for (const b of stream) {
                        if (u < b.t0 || u > b.tEnd) continue;
                        let bx, by, bang;
                        if (u < b.tMid) {
                            const p = EASING.out((u - b.t0) / (b.tMid - b.t0));
                            [bx, by] = evalCord(topX, topY, slotX, slotY + 1.4, slack, lerp(-0.18, 0.66, p));
                            bang = lerp(b.ang * 1.8, b.ang, p);
                        } else {
                            const p = EASING.in((u - b.tMid) / (b.tEnd - b.tMid));
                            const [sx, sy] = evalCord(topX, topY, slotX, slotY + 1.4, slack, 0.66);
                            bx = lerp(sx, slotX, p);
                            by = lerp(sy, slotY + 5.2, p);
                            bang = lerp(b.ang, 0, p);
                        }
                        behindItems += rig.xdsIcon('replyFill', { haloWidth: 2.25,
                            cx: bx, cy: by, size: b.size, angle: bang,
                            color: b.color, halo: colors.bg,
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
                        angle: 14 + spU * 38,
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
