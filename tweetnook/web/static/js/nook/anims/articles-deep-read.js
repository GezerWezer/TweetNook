'use strict';
(function (root, factory) {
    const anim = factory();
    if (typeof module !== 'undefined' && module.exports) module.exports = anim;
    if (root) (root.NOOK_ANIMS = root.NOOK_ANIMS || {})[anim.id] = anim;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
    // Articles 2 — Absorbed Long-Read:
    // Full XDS article glides cleanly into upper-center sky (kept in underlay + pocketMaskMarkup
    // for zero layer pops or brow halo bites). Nook leans into bookworm focus across two
    // deliberate left->right reading scans with a snappy carriage-return blink & scroll bump,
    // reacts with a delighted ear-pop + open-sky sparkle at a standout passage, and stows it.
    // Exact shared seam at LOOP_START = 540ms with all 5 Articles variants.
    const LOOP_START = 540;
    const PERIOD = 3700;
    const LOOP_END = LOOP_START + PERIOD; // 4240
    const DURATION = LOOP_END + 900;      // 5140

    const BASE_BODY = [-2.05, -0.5, -0.115, -0.15, -0.8];
    const BASE_FACE = [0.60, 0.10, 0.15, 0.35, 4, 0, 0];
    const BASE_EYE = [4.26, 0.95, 0.78, -0.06, 0.97];

    const INTRO_BODY = [
        [0, null, 0, 0, 0, 0, 0],
        [240, 'out', -2.18, -0.35, -0.125, -0.25, -1.3],
        [LOOP_START, 'smooth', ...BASE_BODY],
    ];
    const INTRO_FACE = [
        [0, null, 0, 0, 0, 0, 0, 0, 0],
        [255, 'out', 0.80, 0.16, 0.24, 0.30, 3, 0, 0],
        [LOOP_START, 'smooth', ...BASE_FACE],
    ];
    const INTRO_EYE = [
        [0, null, 4.0, 0, 0, 0, 1.0],
        [240, 'out', 4.32, 0.72, 0.75, -0.04, 0.97],
        [LOOP_START, 'smooth', ...BASE_EYE],
    ];

    // Local loop clock p in [0..3700ms]:
    //   0..600:    article glides in from right -> centers above brow at (19.2, 4.85)
    //   600..1240: Line 1 slow scan left->right + crisp carriage-return blink & scroll bump
    //   1240..1920: Line 2 scan leaning slightly closer into the essay
    //   1920..2680: "Ooh! Good part!" delighted ear-perk, subtle bounce & clean open-sky sparkle
    //   2680..3700: full-size pocket tuck -> warm beaming crescent eye -> BASE
    const CYCLE_BODY = [
        [0, null, ...BASE_BODY],
        [320, 'out', -1.94, -0.14, -0.104, 0.30, 1.5],
        [610, 'smooth', -2.10, -0.82, -0.120, -0.48, -2.6],
        [1080, 'smooth', -2.06, -0.42, -0.116, 0.28, 1.4],
        [1230, 'snap', -2.16, -0.90, -0.126, -0.60, -3.3],
        [1760, 'smooth', -2.10, -0.38, -0.120, 0.40, 2.0],
        [1920, 'in', -2.36, -0.48, -0.148, 0.15, 0.8],
        [2080, 'backOut', -1.56, -0.46, -0.072, -0.36, -2.4],
        [2540, 'smooth', -1.78, -0.48, -0.092, -0.22, -1.4],
        [2760, 'snap', -1.88, -0.46, -0.100, 0.06, 0.3],
        [3090, 'heavyIn', -2.56, -0.48, -0.172, -0.08, -0.4],
        [3350, 'backOut', -1.78, -0.48, -0.085, -0.14, -0.8],
        [PERIOD, 'smooth', ...BASE_BODY],
    ];
    const CYCLE_FACE = [
        [0, null, ...BASE_FACE],
        [335, 'out', 0.84, 0.26, 0.28, 0.38, 4, 0, 0],
        [625, 'smooth', 0.50, -0.16, -0.22, 0.25, 2, 0, 0],
        [1095, 'smooth', 0.58, 0.18, -0.26, 0.28, 3, 0, 0],
        [1245, 'snap', 0.72, -0.22, -0.30, 0.25, 2, 0, 0],
        [1775, 'smooth', 0.62, 0.24, -0.32, 0.34, 4, 0, 0],
        [1935, 'in', 0.36, 0.08, -0.36, 0.40, 4, 0, 0],
        [2095, 'backOut', 1.38, -0.18, 0.62, 0.96, 10, 0.55, 0],
        [2555, 'smooth', 1.12, -0.10, 0.48, 0.92, 10, 0.20, 0],
        [2780, 'snap', 0.96, 0.08, 0.84, 0.88, 10, 0.18, 0],
        [3110, 'heavyIn', 0.36, -0.06, -0.22, 1.34, 14, 0, 0],
        [3370, 'backOut', 0.82, 0.06, 0.32, 0.94, 10, 0, 0],
        [PERIOD, 'smooth', ...BASE_FACE],
    ];
    const CYCLE_EYE = [
        [0, null, ...BASE_EYE],
        [320, 'out', 4.34, 1.40, 0.96, -0.10, 0.96],
        [610, 'smooth', 3.40, -1.46, 1.12, -0.18, 0.97],
        [1080, 'linear', 3.38, 1.36, 1.16, 0.16, 0.97],
        [1140, 'in', 1.25, 0.10, 0.74, 0, 1.04],
        [1225, 'out', 3.30, -1.52, 1.12, -0.20, 0.96],
        [1760, 'linear', 3.28, 1.40, 1.16, 0.18, 0.96],
        [1920, 'in', 2.30, 0.65, 0.84, 0.06, 1.01],
        [2080, 'backOut', 4.50, 0.32, 1.34, -0.06, 0.94],
        [2540, 'smooth', 4.38, 0.28, 1.24, -0.04, 0.95],
        [2765, 'snap', 4.40, 0.28, 1.24, -0.04, 0.96],
        [3100, 'in', -1.08, 0.16, 2.26, -0.06, 0.96],
        [3355, 'backOut', 3.58, 0.58, 0.94, -0.05, 0.97],
        [PERIOD, 'smooth', ...BASE_EYE],
    ];

    const OUTRO_BODY = [
        [LOOP_END, null, ...BASE_BODY],
        [LOOP_END + 320, 'backOut', 0.32, 0, 0.042, -0.12, -0.8],
        [LOOP_END + 600, 'smooth', 0.14, 0, 0.016, -0.05, -0.3],
        [DURATION, 'smooth', 0, 0, 0, 0, 0],
    ];
    const OUTRO_FACE = [
        [LOOP_END, null, ...BASE_FACE],
        [LOOP_END + 340, 'backOut', 0.96, 0.06, 0.32, 1.40, 15, 0.20, 0],
        [LOOP_END + 610, 'smooth', 0.58, 0.03, 0.16, 1.02, 11, 0, 0],
        [DURATION, 'smooth', 0, 0, 0, 0, 0, 0, 0],
    ];
    const OUTRO_EYE = [
        [LOOP_END, null, ...BASE_EYE],
        [LOOP_END + 330, 'backOut', -1.32, 0.05, 2.46, -0.05, 0.95],
        [LOOP_END + 610, 'smooth', -1.10, 0.02, 2.20, -0.03, 0.96],
        [DURATION, 'smooth', 4.0, 0, 0, 0, 1.0],
    ];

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

    return {
        id: 'articles-deep-read',
        family: 'Articles',
        variant: 'Absorbed Long-Read',
        order: 241,
        description: 'Nook leans into cozy focus across two deliberate reading lines with a carriage-return blink, perks up with a clean open-sky sparkle at a favorite passage, and stows the full article.',
        duration: DURATION,
        loop: [LOOP_START, LOOP_END],
        keyTimes: [0, 540, 1260, 2660, 3040, 3440, 3840, 4240, DURATION],
        render(elapsed, colors, rig) {
            const clipId = 'c-' + this.id;
            if (elapsed <= 0 || elapsed >= this.duration) {
                return rig.composeSvg({ colors, clipId });
            }

            const { clamp, lerp, EASING } = rig;
            const [bHop, bShiftX, bStretch, bLean, bTilt] = phased(INTRO_BODY, CYCLE_BODY, OUTRO_BODY, elapsed, rig);
            const [fEar, fEarShift, fBrow, fCheek, fSmile, fFoot, fFrown] = phased(INTRO_FACE, CYCLE_FACE, OUTRO_FACE, elapsed, rig);
            const eye = phased(INTRO_EYE, CYCLE_EYE, OUTRO_EYE, elapsed, rig);
            const body = { hop: bHop, shiftX: bShiftX, stretch: bStretch, lean: bLean, tilt: bTilt };
            const face = { ear: fEar, earShift: fEarShift, brow: fBrow, cheek: fCheek, smile: fSmile, footLift: fFoot, frown: fFrown };

            let behindItems = '';
            let overlay = '';

            if (elapsed > LOOP_START && elapsed < LOOP_END) {
                const p = (elapsed - LOOP_START) % PERIOD;
                const [slotX, slotY] = worldPoint(body, 19.2, 9 - face.brow + 6.4);

                // Article hovers at cx = 19.2 (well clear of Nook's left ear) in underlay + pocketMaskMarkup
                if (p > 55 && p < 3160) {
                    let cx = 19.2, cy = 4.85, angle = 0, sx = 1, sy = 1, op = 1;
                    if (p < 590) {
                        const u = (p - 55) / 535;
                        cx = lerp(34.8, 19.2, EASING.out(u));
                        cy = 4.85 - 0.80 * Math.sin(Math.PI * u);
                        angle = lerp(11, -3, EASING.out(u));
                        op = clamp((p - 55) / 90, 0, 1);
                    } else if (p < 1940) {
                        const u = (p - 590) / 1350;
                        const crBump = p > 1100 && p < 1280 ? -0.60 * Math.sin(((p - 1100) / 180) * Math.PI) : 0;
                        cx = 19.2 + 0.30 * Math.sin(u * Math.PI * 2);
                        cy = 4.85 + crBump;
                        angle = lerp(-3, 2.0, EASING.smooth(u));
                    } else if (p < 2680) {
                        const u = (p - 1940) / 740;
                        const lift = Math.sin(clamp(u / 0.45, 0, 1) * Math.PI) * 0.60;
                        cy = 4.85 - lift;
                        const pop = 1 + 0.08 * Math.sin(clamp(u / 0.38, 0, 1) * Math.PI);
                        sx = pop;
                        sy = pop;
                        angle = lerp(2.0, -2.5, EASING.smooth(u));
                    } else if (p < 2830) {
                        const u = (p - 2680) / 150;
                        cx = lerp(19.2, slotX, EASING.smooth(u) * 0.45);
                        cy = lerp(4.85, 3.95, EASING.out(u));
                        angle = lerp(-2.5, 0, u);
                    } else {
                        const u = (p - 2830) / 330;
                        cx = lerp(19.2 + (slotX - 19.2) * 0.45, slotX, EASING.smooth(u));
                        cy = lerp(3.95, slotY, EASING.heavyIn(u));
                        angle = lerp(0, -4, u);
                    }
                    behindItems += rig.xdsIcon('articles', {
                        cx, cy, size: 8.5, scaleX: sx, scaleY: sy, angle,
                        color: colors.accent, halo: colors.bg, haloWidth: 1.15, opacity: op,
                    });
                }

                // Clean open-sky sparkle during the "ooh! good part!" beat (2030..2560ms), clear of article
                if (p > 2030 && p < 2560) {
                    const u = (p - 2030) / 530;
                    const sEnv = u < 0.28
                        ? EASING.backOut(u / 0.28)
                        : (u < 0.72 ? 1.0 : 1 - EASING.in((u - 0.72) / 0.28));
                    overlay += rig.sparkleMarkup({
                        cx: 26.8,
                        cy: 4.10 - 0.55 * u,
                        size: 1.95 * Math.max(0.05, sEnv),
                        angle: lerp(-12, 16, u),
                        color: colors.accent,
                        halo: colors.bg,
                        opacity: clamp(sEnv, 0, 1),
                    });
                }
            }

            const underlay = behindItems ? behindItems + rig.pocketMaskMarkup(body, face, colors) : '';

            return rig.composeSvg({
                colors,
                clipId,
                pose: { body, face, eye },
                underlay,
                overlay,
                shadow: null,
            });
        },
    };
});
