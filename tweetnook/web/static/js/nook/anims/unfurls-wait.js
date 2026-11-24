'use strict';
(function (root, factory) {
    const anim = factory();
    if (typeof module !== 'undefined' && module.exports) module.exports = anim;
    if (root) (root.NOOK_ANIMS = root.NOOK_ANIMS || {})[anim.id] = anim;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
    // Unfurls 4 — Wait Filler (Slow Host / Waiting for Response):
    // Pending bare XDS link lives in underlay + pocketMaskMarkup for its entire life: slides
    // smoothly up from behind Nook's brow, stalls stubbornly un-unfurled while Nook cocks its
    // head curiously (-5.4 deg), blinks slowly, taps its foot twice with crisp rhythm, gives a
    // light hopeful nudge (still waiting — never fakes progress), and tucks cleanly back behind
    // the brow before LOOP_END for an exact shared seam across all 5 Unfurls variants.
    const LOOP_START = 540;
    const PERIOD = 3000;
    const LOOP_END = LOOP_START + PERIOD; // 3540
    const DURATION = LOOP_END + 900;      // 4440

    const BASE_BODY = [-2.02, -0.45, -0.112, -0.10, -0.6];
    const BASE_FACE = [0.64, 0.12, 0.16, 0.38, 4, 0, 0];
    const BASE_EYE = [4.28, 0.95, 0.80, -0.06, 0.97];

    const INTRO_BODY = [
        [0, null, 0, 0, 0, 0, 0],
        [240, 'out', -2.14, -0.30, -0.122, -0.20, -1.1],
        [LOOP_START, 'smooth', ...BASE_BODY],
    ];
    const INTRO_FACE = [
        [0, null, 0, 0, 0, 0, 0, 0, 0],
        [255, 'out', 0.82, 0.16, 0.24, 0.34, 4, 0, 0],
        [LOOP_START, 'smooth', ...BASE_FACE],
    ];
    const INTRO_EYE = [
        [0, null, 4.0, 0, 0, 0, 1.0],
        [240, 'out', 4.34, 0.72, 0.76, -0.04, 0.97],
        [LOOP_START, 'smooth', ...BASE_EYE],
    ];

    // Local loop clock p in [0..3000ms]:
    //   0..500:    pending link slides smoothly out from behind brow into open sky
    //   500..1240: curious -5.4 deg head-cock + slow patient blink waiting on slow host
    //   1240..2120: two crisp planted-foot taps + gentle hopeful upward nudge (still pending)
    //   2120..3000: pending link tucks cleanly back behind pocketMask -> exact BASE seam
    const CYCLE_BODY = [
        [0, null, ...BASE_BODY],
        [480, 'out', -2.06, -0.52, -0.116, -0.36, -2.0],
        [860, 'smooth', -2.12, -0.64, -0.122, -0.92, -5.4],
        [1240, 'smooth', -2.18, -0.56, -0.128, -0.62, -3.6],
        [1455, 'snap', -1.96, -0.48, -0.106, -0.18, -1.0],
        [1600, 'in', -2.20, -0.52, -0.130, -0.24, -1.4],
        [1755, 'snap', -1.94, -0.48, -0.104, -0.16, -0.9],
        [1920, 'in', -2.24, -0.50, -0.134, -0.18, -1.0],
        [2095, 'snap', -1.72, -0.44, -0.080, 0.20, 1.1],
        [2480, 'smooth', -2.16, -0.48, -0.126, -0.10, -0.6],
        [PERIOD, 'smooth', ...BASE_BODY],
    ];
    const CYCLE_FACE = [
        [0, null, ...BASE_FACE],
        [495, 'out', 0.80, 0.10, 0.42, 0.32, 3, 0, 0],
        [875, 'smooth', 0.28, -0.32, -0.12, 0.14, 1, 0, 0],
        [1255, 'smooth', -0.06, -0.20, -0.14, 0.10, 1, 0, 0],
        [1445, 'snap', 0.30, -0.06, 0.04, 0.18, 2, 1.76, 0],
        [1600, 'in', 0.02, -0.12, -0.04, 0.12, 1, 0, 0],
        [1745, 'snap', 0.38, -0.04, 0.14, 0.20, 2, 1.80, 0],
        [1920, 'in', 0.20, -0.06, 0.20, 0.18, 2, 0, 0],
        [2110, 'snap', 0.88, 0.14, 0.56, 0.40, 4, 0.30, 0],
        [2495, 'smooth', 0.46, 0.06, 0.36, 0.30, 3, 0, 0],
        [PERIOD, 'smooth', ...BASE_FACE],
    ];
    const CYCLE_EYE = [
        [0, null, ...BASE_EYE],
        [485, 'out', 4.32, 0.25, 1.10, -0.04, 0.97],
        [865, 'smooth', 3.40, 0.18, 1.02, -0.18, 0.98],
        [1080, 'in', 0.34, 0.15, 0.44, 0, 1.04],
        [1245, 'out', 3.35, 0.20, 0.98, -0.14, 0.98],
        [1765, 'smooth', 3.50, 0.24, 0.96, -0.08, 0.98],
        [2100, 'snap', 4.34, 0.25, 1.12, -0.04, 0.96],
        [2485, 'smooth', 4.12, 0.45, 0.98, -0.05, 0.97],
        [PERIOD, 'smooth', ...BASE_EYE],
    ];

    const OUTRO_BODY = [
        [LOOP_END, null, ...BASE_BODY],
        [LOOP_END + 320, 'backOut', 0.26, 0, 0.034, -0.10, -0.6],
        [LOOP_END + 600, 'smooth', 0.12, 0, 0.014, -0.04, -0.2],
        [DURATION, 'smooth', 0, 0, 0, 0, 0],
    ];
    const OUTRO_FACE = [
        [LOOP_END, null, ...BASE_FACE],
        [LOOP_END + 340, 'backOut', 0.86, 0.04, 0.28, 1.08, 11, 0, 0],
        [LOOP_END + 610, 'smooth', 0.50, 0.02, 0.14, 0.68, 7, 0, 0],
        [DURATION, 'smooth', 0, 0, 0, 0, 0, 0, 0],
    ];
    const OUTRO_EYE = [
        [LOOP_END, null, ...BASE_EYE],
        [LOOP_END + 330, 'backOut', -0.95, 0.04, 2.22, -0.04, 0.96],
        [LOOP_END + 610, 'smooth', 2.45, 0.02, 0.85, -0.02, 0.98],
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
        id: 'unfurls-wait',
        family: 'Unfurls',
        variant: 'Wait Filler: Slow Host Link',
        order: 253,
        description: 'A pending bare link slides up from Nook’s brow and stalls un-unfurled on a slow host. Nook cocks its head, taps its foot twice, gives a light nudge, and tucks it back cleanly.',
        duration: DURATION,
        loop: [LOOP_START, LOOP_END],
        keyTimes: [0, 540, 1080, 1440, 2000, 2300, 2650, 3540, DURATION],
        render(elapsed, colors, rig) {
            const clipId = 'c-' + this.id;
            if (elapsed <= 0 || elapsed >= this.duration) {
                return rig.composeSvg({ colors, clipId });
            }

            const { lerp, EASING } = rig;
            const [bHop, bShiftX, bStretch, bLean, bTilt] = phased(INTRO_BODY, CYCLE_BODY, OUTRO_BODY, elapsed, rig);
            const [fEar, fEarShift, fBrow, fCheek, fSmile, fFoot, fFrown] = phased(INTRO_FACE, CYCLE_FACE, OUTRO_FACE, elapsed, rig);
            const eye = phased(INTRO_EYE, CYCLE_EYE, OUTRO_EYE, elapsed, rig);
            const body = { hop: bHop, shiftX: bShiftX, stretch: bStretch, lean: bLean, tilt: bTilt };
            const face = { ear: fEar, earShift: fEarShift, brow: fBrow, cheek: fCheek, smile: fSmile, footLift: fFoot, frown: fFrown };

            let underlay = '';

            if (elapsed > LOOP_START && elapsed < LOOP_END) {
                const p = (elapsed - LOOP_START) % PERIOD;
                const [slotX, slotY] = worldPoint(body, 19.2, 9 - face.brow + 6.4);

                // Single continuous underlay + pocketMaskMarkup layer for the whole rise -> stall -> tuck cycle
                if (p > 80 && p < 2740) {
                    let cx = 19.2, cy = 4.75, angle = 0;
                    if (p < 480) {
                        const u = (p - 80) / 400;
                        cx = lerp(slotX, 19.2, EASING.out(u));
                        cy = lerp(slotY, 4.75, EASING.out(u));
                        angle = lerp(-6, 0, u);
                    } else if (p < 2360) {
                        const u = (p - 480) / 1880;
                        const nudge = p > 2040 && p < 2320 ? Math.sin(((p - 2040) / 280) * Math.PI) : 0;
                        cy = 4.75 + 0.30 * Math.sin(u * Math.PI * 3) - 0.85 * nudge;
                        angle = 3.5 * Math.sin(u * Math.PI * 2) - 5 * nudge;
                    } else {
                        const u = (p - 2360) / 380;
                        cx = lerp(19.2, slotX, EASING.smooth(u));
                        cy = lerp(4.75, slotY, EASING.in(u));
                        angle = lerp(0, -6, u);
                    }
                    const linkSvg = rig.xdsIcon('link', {
                        cx, cy, size: 8.2, angle,
                        color: colors.text, thicken: 0.34, halo: colors.bg, haloWidth: 1.15,
                    });
                    underlay = linkSvg + rig.pocketMaskMarkup(body, face, colors);
                }
            }

            return rig.composeSvg({
                colors,
                clipId,
                pose: { body, face, eye },
                underlay,
                shadow: null,
            });
        },
    };
});
