'use strict';
(function (root, factory) {
    const anim = factory();
    if (typeof module !== 'undefined' && module.exports) module.exports = anim;
    if (root) (root.NOOK_ANIMS = root.NOOK_ANIMS || {})[anim.id] = anim;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
    // Variant 4 (Fail State): Thread Breaks, Sways & Advances to Next Post's Spool.
    // Pure physical storytelling with zero fail icons: Nook strains until the thread snaps;
    // the broken upper cord hangs swaying while Nook's stub flops limply — then slides off-right
    // directly beneath the exiting failed post above while Nook catches the next post's thread spool!
    const LOOP_START = 680;
    const PERIOD = 3860;
    const LOOP_END = LOOP_START + PERIOD; // 4540
    const DURATION = LOOP_END + 660;      // 5200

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
        [360, 'smooth', -0.70, -1.28, -0.068, -1.02, -3.8],
        [540, 'smooth', -0.48, -1.05, -0.052, -0.76, -2.9],
        [980, 'in', -1.02, -1.48, -0.102, -1.25, -4.6],
        [1075, 'smooth', -1.04, -1.50, -0.105, -1.28, -4.7],
        [1215, 'out', 0.36, -1.52, 0.036, -1.32, -5.0],
        [1425, 'heavyIn', -1.62, -1.22, -0.138, -0.72, -2.8],
        [1760, 'smooth', -1.52, -1.10, -0.125, -0.52, -2.0],
        [2540, 'smooth', -1.58, -1.06, -0.128, -0.48, -1.8],
        [2780, 'smooth', -0.82, -0.78, -0.070, 0.48, 2.0],
        [2980, 'smooth', -0.58, -0.68, -0.048, -0.25, -1.0],
        [3400, 'smooth', -0.82, -0.18, -0.068, 0.36, 1.6],
        [3620, 'snap', -0.68, -0.35, -0.078, -0.22, -1.0],
        [PERIOD, 'smooth', ...SEAM_BODY],
    ];
    const CYCLE_FACE = [
        [0, null, ...SEAM_FACE],
        [375, 'smooth', -0.38, -0.28, -0.68, 0.04, -4, 0.22],
        [555, 'smooth', -0.20, -0.18, -0.44, 0.06, -2, 0.08],
        [995, 'in', -0.74, -0.44, -1.02, -0.08, -9, 0.42],
        [1090, 'smooth', -0.78, -0.46, -1.06, -0.10, -9, 0.45],
        [1230, 'snap', 0.92, -0.34, 0.72, -0.22, -7, 0.50],
        [1440, 'heavyIn', -0.86, -0.24, -0.38, -0.34, -11, 0],
        [1775, 'smooth', -0.78, -0.18, -0.48, -0.36, -12, 0],
        [2555, 'smooth', -0.84, -0.20, -0.52, -0.38, -12, 0],
        [2795, 'smooth', -0.18, 0.14, -0.08, -0.04, -3, 0.10],
        [2995, 'smooth', 0.36, -0.06, 0.18, 0.18, 2, 0.12],
        [3415, 'smooth', 0.94, 0.16, 0.30, 0.44, 5, 0.26],
        [3635, 'snap', 0.58, 0.06, 0.62, 0.52, 6, 0],
        [PERIOD, 'smooth', ...SEAM_FACE],
    ];
    const CYCLE_EYE = [
        [0, null, ...SEAM_EYE],
        [360, 'smooth', 2.08, 0.85, 0.46, -0.28, 0.96],
        [540, 'smooth', 2.48, 0.82, 0.52, -0.20, 0.97],
        [980, 'in', 1.66, 0.92, 0.38, -0.38, 0.95],
        [1075, 'smooth', 1.62, 0.92, 0.38, -0.40, 0.95],
        [1215, 'snap', 4.52, 0.78, 0.72, -0.10, 0.99],
        [1460, 'smooth', 1.48, 0.65, 0.56, 0.18, 0.98],
        [1780, 'smooth', 1.44, 0.82, 0.56, 0.18, 0.98],
        [1870, 'in', 0.26, 0.75, 0.44, 0.08, 1.00],
        [1960, 'linear', 0.26, 0.75, 0.44, 0.08, 1.00],
        [2080, 'out', 1.48, 0.52, 0.56, 0.18, 0.98],
        [2520, 'smooth', 1.54, 0.76, 0.56, 0.16, 0.98],
        [2780, 'smooth', 2.05, 0.25, 0.46, 0, 0.99],
        [2980, 'smooth', 3.45, 0.62, 0.68, -0.08, 0.98],
        [3400, 'smooth', 4.42, 0.88, 0.88, -0.14, 0.97],
        [3620, 'snap', 2.45, 0.82, 0.72, -0.10, 0.99],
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

    function swayingUpperCord({ topX, topY, tipX, tipY, lag, colors }) {
        const dx = tipX - topX;
        const dy = tipY - topY;
        const c1x = topX + dx * 0.32 - lag * 0.45;
        const c1y = topY + dy * 0.38;
        const c2x = topX + dx * 0.72 + lag;
        const c2y = topY + dy * 0.74;
        const pt = (x, y) => `${x.toFixed(2)} ${y.toFixed(2)}`;
        const d = `M${pt(topX, topY)}C${pt(c1x, c1y)} ${pt(c2x, c2y)} ${pt(tipX, tipY)}`;
        return `<path fill="none" stroke="${colors.accent}" stroke-width="2.10" stroke-linecap="round" d="${d}"/>`;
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
        id: 'threads-pull-snap',
        family: 'Threads',
        variant: 'Fail State: Thread Snaps & Sways',
        order: 223,
        loop: [LOOP_START, LOOP_END],
        description: 'Fail state sharing the exact same seam: Nook strains until the thread breaks and sways in mid-air while Nook’s stub flops limply — then the broken end slides off-right beneath the exiting failed post, and Nook catches the next post’s thread spool.',
        duration: DURATION,
        keyTimes: [0, 680, 1720, 2380, 2940, 3560, 4120, 4540, DURATION],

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

                if (u < 1080) {
                    let slack = 1.0;
                    let vib = 0;
                    if (u < 360) {
                        slack = lerp(1.0, 0.0, EASING.smooth(u / 360));
                    } else if (u < 540) {
                        slack = lerp(0.0, 0.42, EASING.smooth((u - 360) / 180));
                    } else if (u < 800) {
                        slack = lerp(0.42, 0.0, EASING.in((u - 540) / 260));
                    } else {
                        slack = 0.0;
                        const build = clamp((u - 800) / 280, 0, 1);
                        vib = Math.sin((u - 800) * 0.20) * (0.20 + 0.36 * build);
                    }
                    behindItems += cordMarkup({ x0: topX, y0: topY, x1: slotX, y1: slotY + 1.4, slack, vib, colors });
                } else if (u < 3140) {
                    const dt = u - 1080;
                    const recoil = dt < 220 ? Math.sin((dt / 220) * Math.PI) * 1.4 : 0;
                    const damp = Math.exp(-dt / 1500);
                    const swayRad = Math.sin(dt * 0.0056) * 0.42 * damp;
                    const hangLen = 8.4 - recoil;
                    const slideP = u > 2780 ? EASING.in(clamp((u - 2780) / 360, 0, 1)) : 0;
                    const exitDx = slideP * 15.8;
                    const trailLag = slideP * -2.6;
                    const hangTopX = topX + exitDx;
                    const hangTipX = hangTopX + Math.sin(swayRad) * hangLen + trailLag;
                    const hangTipY = topY + Math.cos(swayRad) * hangLen - slideP * 0.8;
                    const lag = Math.cos(dt * 0.0056) * 1.8 * damp + trailLag * 0.45;
                    behindItems += swayingUpperCord({ topX: hangTopX, topY, tipX: hangTipX, tipY: hangTipY, lag, colors });

                    if (u < 2840) {
                        const flopP = EASING.out(clamp(dt / 320, 0, 1));
                        const tuckP = u > 2560 ? EASING.in(clamp((u - 2560) / 280, 0, 1)) : 0;
                        const stubWobble = Math.sin(dt * 0.008) * 0.42 * Math.exp(-dt / 750);
                        const stubEndX = lerp(slotX + 0.6, slotX - 4.0 + stubWobble, flopP);
                        const stubEndY = lerp(slotY - 5.0, slotY - 2.4 + tuckP * 5.2, flopP);
                        const pt = (x, y) => `${x.toFixed(2)} ${y.toFixed(2)}`;
                        const c1x = lerp(slotX, stubEndX, 0.30);
                        const c1y = lerp(slotY + 1.0, stubEndY - 2.6 * (1 - tuckP), 0.60);
                        const stubD = `M${pt(slotX, slotY + 1.4)}Q${pt(c1x, c1y)} ${pt(stubEndX, stubEndY)}`;
                        behindItems += `<path fill="none" stroke="${colors.accent}" stroke-width="2.10" stroke-linecap="round" d="${stubD}"/>`;
                    }

                    const snapBurst = rig.burstLines({ cx: 21.8, cy: 5.4, r0: 1.4, r1: 4.0, angles: [-68, -18, 28, 72] });
                    overlay += rig.actionLines({ lines: snapBurst, elapsed: u, start: 1080, end: 1310, colors, stagger: 12 });
                } else if (hasNext) {
                    if (u >= 3240 && u < 3620) {
                        behindItems += renderSpoolDrop(u, 3240, 3620, topX, slotX, slotY, colors, rig);
                    } else if (u >= 3620) {
                        const p = EASING.smooth((u - 3620) / (PERIOD - 3620));
                        behindItems += cordMarkup({ x0: topX, y0: topY, x1: slotX, y1: slotY + 1.4, slack: lerp(0.0, 1.0, p), colors });
                    }
                    const catchBurst = rig.burstLines({ cx: 21.8, cy: 7.4, r0: 1.5, r1: 3.4, angles: [-48, 0, 46] });
                    overlay += rig.actionLines({ lines: catchBurst, elapsed: u, start: 3590, end: 3745, colors, stagger: 12 });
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
