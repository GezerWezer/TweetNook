'use strict';
(function (root, factory) {
    const anim = factory();
    if (typeof module !== 'undefined' && module.exports) module.exports = anim;
    if (root) (root.NOOK_ANIMS = root.NOOK_ANIMS || {})[anim.id] = anim;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
    // Mobile "Continue setup on desktop": Nook ducks low-left and pops an XDS laptop
    // out of its top folder slot, alternating between glancing warmly up at the laptop
    // with an inviting nudge and giving the viewer a friendly blink and smile.
    const LOOP_START = 660;
    const PERIOD = 3600;
    const LOOP_END = LOOP_START + PERIOD;
    const DURATION = LOOP_END + 640;

    // [hop, shiftX, stretch, lean, tilt]
    const BASE_BODY = [-1.75, -1.35, -0.095, -0.25, -1.6];
    // [ear, earShift, brow, cheek, smile, footLift]
    const BASE_FACE = [0.72, 0.08, 0.24, 0.58, 6.5, 0];
    // [rise, gazeX, lift, slant, widthScale]
    const BASE_EYE = [4.25, 0.92, 0.72, 0.14, 0.98];

    const INTRO_BODY = [
        [0, null, 0, 0, 0, 0, 0],
        [170, 'in', -2.30, -0.82, -0.155, -0.20, -1.2],
        [430, 'backOut', -1.52, -1.42, -0.070, -0.18, -1.0],
        [LOOP_START, 'smooth', ...BASE_BODY],
    ];
    const INTRO_FACE = [
        [0, null, 0, 0, 0, 0, 0, 0],
        [185, 'in', -0.45, -0.12, -0.18, 0.18, 2.0, 0],
        [445, 'backOut', 0.96, 0.18, 0.42, 0.68, 7.5, 0],
        [LOOP_START, 'smooth', ...BASE_FACE],
    ];
    const INTRO_EYE = [
        [0, null, 4.0, 0, 0, 0, 1.0],
        [165, 'in', 2.40, 0.25, -0.15, 0.04, 0.99],
        [430, 'out', 4.38, 1.02, 0.85, 0.16, 0.98],
        [LOOP_START, 'smooth', ...BASE_EYE],
    ];

    // Three gentle beats inside PERIOD so the loop stays alive without fidgety jitter:
    // Beat 1 (0..1200): looks warmly toward the laptop & perks ear during first laptop nudge.
    // Beat 2 (1200..2250): looks toward the viewer, smiles warmly, gives a relaxed blink.
    // Beat 3 (2250..3600): glances back to the laptop for a light second nudge, then returns to BASE.
    const CYCLE_BODY = [
        [0, null, ...BASE_BODY],
        [320, 'out', -1.58, -1.16, -0.072, 0.04, 0.3],
        [600, 'smooth', -1.52, -1.10, -0.064, 0.10, 0.8],
        [1050, 'smooth', -1.78, -1.32, -0.095, -0.22, -1.4],
        [1520, 'smooth', -1.62, -1.38, -0.078, -0.18, -1.0],
        [1680, 'in', -1.86, -1.38, -0.106, -0.22, -1.3],
        [1890, 'out', -1.58, -1.36, -0.074, -0.16, -0.9],
        [2320, 'smooth', -1.76, -1.32, -0.092, -0.20, -1.3],
        [2720, 'out', -1.56, -1.14, -0.070, 0.06, 0.4],
        [3140, 'smooth', -1.70, -1.30, -0.088, -0.18, -1.1],
        [PERIOD, 'smooth', ...BASE_BODY],
    ];
    const CYCLE_FACE = [
        [0, null, ...BASE_FACE],
        [340, 'out', 1.08, 0.32, 0.38, 0.68, 7.6, 0.16],
        [620, 'smooth', 1.14, 0.36, 0.40, 0.72, 8.2, 0.18],
        [1080, 'smooth', 0.76, 0.10, 0.24, 0.66, 7.2, 0],
        [1540, 'smooth', 0.62, 0, 0.28, 0.92, 11.0, 0],
        [1700, 'in', 0.48, -0.04, 0.16, 1.04, 12.2, 0],
        [1910, 'out', 0.86, 0.08, 0.36, 0.98, 11.4, 0.14],
        [2340, 'smooth', 0.78, 0.10, 0.26, 0.64, 7.0, 0],
        [2740, 'out', 1.02, 0.28, 0.36, 0.68, 7.6, 0.14],
        [3160, 'smooth', 0.80, 0.14, 0.28, 0.62, 6.8, 0],
        [PERIOD, 'smooth', ...BASE_FACE],
    ];
    const CYCLE_EYE = [
        [0, null, ...BASE_EYE],
        [320, 'out', 4.35, 1.24, 0.92, 0.18, 0.97],
        [600, 'smooth', 4.38, 1.30, 0.96, 0.20, 0.97],
        [1140, 'smooth', 4.18, 0.20, 0.44, 0.04, 0.99],
        [1520, 'smooth', 4.24, 0.06, 0.38, 0.02, 1.00],
        [1680, 'in', 0.48, 0.04, 0.92, 0, 0.95],
        [1890, 'backOut', 4.34, 0.08, 0.42, 0.02, 1.00],
        [2320, 'smooth', 4.24, 0.96, 0.78, 0.14, 0.98],
        [2720, 'out', 4.36, 1.22, 0.92, 0.18, 0.97],
        [3140, 'smooth', 4.28, 1.02, 0.80, 0.15, 0.98],
        [PERIOD, 'smooth', ...BASE_EYE],
    ];

    const OUTRO_BODY = [
        [LOOP_END, null, ...BASE_BODY],
        [LOOP_END + 240, 'in', -2.10, -0.78, -0.130, -0.18, -1.0],
        [LOOP_END + 450, 'out', 0.20, 0.05, 0.024, 0.06, 0.4],
        [DURATION, 'smooth', 0, 0, 0, 0, 0],
    ];
    const OUTRO_FACE = [
        [LOOP_END, null, ...BASE_FACE],
        [LOOP_END + 250, 'in', -0.25, -0.05, -0.10, 0.26, 3.0, 0],
        [LOOP_END + 465, 'out', 0.34, 0, 0.18, 0.22, 2.4, 0.08],
        [DURATION, 'smooth', 0, 0, 0, 0, 0, 0],
    ];
    const OUTRO_EYE = [
        [LOOP_END, null, ...BASE_EYE],
        [LOOP_END + 240, 'in', 2.80, 0.32, 0.18, 0.04, 0.99],
        [LOOP_END + 450, 'out', 4.18, 0.04, 0.08, 0.01, 1.00],
        [DURATION, 'smooth', 4.0, 0, 0, 0, 1.0],
    ];

    // [tMs, easing, dy, dx, angle, scale] relative to BASE laptop pose (cx: 21.4, cy: 5.5, size: 10.4)
    const CYCLE_LAPTOP = [
        [0, null, 0, 0, -4, 1],
        [320, 'out', -0.58, 0.12, -1.5, 1.04],
        [600, 'smooth', -0.72, 0.16, -0.8, 1.06],
        [1050, 'smooth', -0.08, 0, -3.6, 1.0],
        [1680, 'smooth', 0.22, -0.05, -4.6, 0.99],
        [2320, 'smooth', -0.04, 0, -3.8, 1.0],
        [2720, 'out', -0.50, 0.10, -1.8, 1.04],
        [3140, 'smooth', -0.12, 0.02, -3.4, 1.01],
        [PERIOD, 'smooth', 0, 0, -4, 1],
    ];

    const NUDGE_LINES = [[15.8, 2.7, 14.3, 1.8], [26.6, 3.1, 28.0, 2.3], [27.3, 5.1, 28.9, 4.7]];

    function phased(intro, cycle, outro, t, rig) {
        if (t < LOOP_START) return rig.trackAt(intro, t);
        if (t < LOOP_END) return rig.trackAt(cycle, (t - LOOP_START) % PERIOD);
        return rig.trackAt(outro, t) || outro[outro.length - 1].slice(2);
    }

    function worldPoint(body, x, y) {
        const { hop = 0, shiftX = 0, stretch = 0, lean = 0, tilt = 0 } = body;
        const pivotX = 16, pivotY = 18, baseY = 25;
        const scaleY = Math.max(0.4, 1 + stretch);
        const scaleX = 1 / Math.sqrt(scaleY);
        const shear = -lean / 19;
        const rad = tilt * Math.PI / 180;
        const cos = Math.cos(rad);
        const sin = Math.sin(rad);
        const dyPivot = baseY - pivotY;
        const a = cos * scaleX;
        const b = sin * scaleX;
        const c = cos * shear - sin * scaleY;
        const d = sin * shear + cos * scaleY;
        const e = pivotX + shiftX - dyPivot * sin - pivotX * a - baseY * c;
        const f = pivotY - hop + dyPivot * cos - pivotX * b - baseY * d;
        return [a * x + c * y + e, b * x + d * y + f];
    }

    function laptopState(elapsed, body, face, colors, rig) {
        const baseCx = 21.4;
        const baseCy = 5.5;
        const baseSize = 10.4;
        if (elapsed < LOOP_START) {
            if (elapsed <= 120) return null;
            const [slotX, slotY] = worldPoint(body, 19.8, 9 - face.brow + 2.8);
            const u = rig.clamp((elapsed - 120) / (LOOP_START - 120), 0, 1);
            const lift = rig.EASING.backOut(u);
            return {
                layer: elapsed < 390 ? 'underlay' : 'overlay',
                cx: rig.lerp(slotX, baseCx, rig.EASING.out(u)),
                cy: rig.lerp(slotY, baseCy, lift),
                size: baseSize * rig.lerp(0.42, 1, rig.EASING.out(u)),
                angle: rig.lerp(-14, -4, rig.EASING.out(u)),
                opacity: rig.clamp(u / 0.25, 0, 1),
            };
        }
        if (elapsed < LOOP_END) {
            const p = (elapsed - LOOP_START) % PERIOD;
            const [dy, dx, angle, scale] = rig.trackAt(CYCLE_LAPTOP, p);
            return {
                layer: 'overlay',
                cx: baseCx + dx,
                cy: baseCy + dy,
                size: baseSize * scale,
                angle,
                opacity: 1,
                lines: rig.actionLines({ lines: NUDGE_LINES, elapsed: p, start: 410, end: 760, colors, stagger: 24 })
                    + rig.actionLines({ lines: NUDGE_LINES.slice(1), elapsed: p, start: 2630, end: 2950, colors, stagger: 24 }),
            };
        }
        const rem = DURATION - LOOP_END;
        const tuckDur = rem - 160;
        const local = elapsed - LOOP_END;
        if (local >= tuckDur) return null;
        const u = rig.clamp(local / tuckDur, 0, 1);
        const [slotX, slotY] = worldPoint(body, 19.6, 9 - face.brow + 2.8);
        return {
            layer: local >= 220 ? 'underlay' : 'overlay',
            cx: rig.lerp(baseCx, slotX, rig.EASING.in(u)),
            cy: rig.lerp(baseCy, slotY, rig.EASING.in(u)),
            size: baseSize * rig.lerp(1, 0.42, rig.EASING.in(u)),
            angle: rig.lerp(-4, -12, rig.EASING.smooth(u)),
            opacity: rig.clamp((1 - u) / 0.28, 0, 1),
        };
    }

    return {
        id: 'setup-desktop',
        family: 'Setup',
        variant: 'Continue on Desktop',
        order: 216,
        description: 'Ducks low-left and pops a laptop out of its top folder slot, glancing warmly between the laptop and the viewer with a friendly blink.',
        duration: DURATION,
        keyTimes: [0, 260, 660, 1260, 1860, 2460, 3360, 4260, DURATION],
        render(elapsed, colors, rig) {
            if (elapsed <= 0 || elapsed >= this.duration) {
                return rig.composeSvg({ colors, clipId: 'c-' + this.id });
            }
            const [hop, shiftX, stretch, lean, tilt] = phased(INTRO_BODY, CYCLE_BODY, OUTRO_BODY, elapsed, rig);
            const [ear, earShift, brow, cheek, smile, footLift] = phased(INTRO_FACE, CYCLE_FACE, OUTRO_FACE, elapsed, rig);
            const eye = phased(INTRO_EYE, CYCLE_EYE, OUTRO_EYE, elapsed, rig);
            const body = { hop, shiftX, stretch, lean, tilt };
            const face = { ear, earShift, brow, cheek, smile, footLift };

            let underlay = '';
            let overlay = '';
            const laptop = laptopState(elapsed, body, face, colors, rig);
            if (laptop) {
                const iconSvg = rig.xdsIcon('laptop', {
                    cx: laptop.cx,
                    cy: laptop.cy,
                    size: laptop.size,
                    angle: laptop.angle,
                    color: colors.accent,
                    halo: colors.bg,
                    haloWidth: 1.4,
                    thicken: 0.34,
                    backingColor: colors.bg,
                    opacity: laptop.opacity,
                });
                if (laptop.layer === 'underlay') {
                    const bodyTr = rig.bodyTransform(body);
                    const gOpen = bodyTr ? `<g transform="${bodyTr}">` : '<g>';
                    underlay = iconSvg + gOpen
                        + `<path fill="${colors.bg}" d="${rig.folderPath(face)}L6 ${(25 - face.footLift).toFixed(2)}Z"/>`
                        + '</g>';
                } else {
                    overlay = iconSvg + (laptop.lines || '');
                }
            }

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
