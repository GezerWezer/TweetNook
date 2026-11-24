'use strict';
(function (root, factory) {
    const anim = factory();
    if (typeof module !== 'undefined' && module.exports) module.exports = anim;
    if (root) (root.NOOK_ANIMS = root.NOOK_ANIMS || {})[anim.id] = anim;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
    // Unfurls 3 — Web Metadata Fetch (Link -> Globe -> Preview Card):
    // Clean, uncrowded staging (never 3 props colliding in the sky!):
    //   1. Bare link arrives left (10.4, 4.85) and XDS globe arrives right (22.6, 4.85).
    //   2. Accent ping dot zips link -> globe; globe pops in response while link clears off-left.
    //   3. Globe hands off a rich XDS preview card (cardsFill) into center-sky as globe clears right.
    //   4. Card hovers clearly and tucks full-size behind pocketMaskMarkup (zero z-pop).
    // Exact shared seam at LOOP_START = 540ms with all 5 Unfurls variants.
    const LOOP_START = 540;
    const PERIOD = 3600;
    const LOOP_END = LOOP_START + PERIOD; // 4140
    const DURATION = LOOP_END + 900;      // 5040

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

    // Local loop clock p in [0..3600ms]:
    //   0..560:    link arrives left (10.4, 4.85) & globe arrives right (22.6, 4.85)
    //   560..1240: Ping zips link -> globe; globe pops; link exits cleanly off-left
    //   1240..2560: Globe exits right while handing off fetched cardsFill to center (19.0, 4.85)
    //   2560..3600: Full-size card tucks behind pocketMask -> beaming squash -> BASE
    const CYCLE_BODY = [
        [0, null, ...BASE_BODY],
        [420, 'out', -2.06, -0.78, -0.116, -0.46, -2.4],
        [840, 'smooth', -2.00, -0.16, -0.110, 0.44, 2.2],
        [1200, 'smooth', -1.94, 0.12, -0.104, 0.58, 3.0],
        [1640, 'snap', -1.66, -0.44, -0.076, -0.18, -1.0],
        [1980, 'backOut', -1.96, -0.46, -0.106, -0.12, -0.7],
        [2480, 'smooth', -1.92, -0.44, -0.102, 0.08, 0.4],
        [2680, 'snap', -1.82, -0.42, -0.090, 0.05, 0.2],
        [3010, 'heavyIn', -2.54, -0.45, -0.168, -0.08, -0.4],
        [3270, 'backOut', -1.76, -0.44, -0.084, -0.14, -0.8],
        [PERIOD, 'smooth', ...BASE_BODY],
    ];
    const CYCLE_FACE = [
        [0, null, ...BASE_FACE],
        [435, 'out', 0.80, -0.20, 0.26, 0.34, 4, 0, 0],
        [855, 'smooth', 0.78, 0.22, 0.24, 0.38, 4, 0, 0],
        [1215, 'smooth', 0.98, 0.32, 0.38, 0.54, 6, 0.22, 0],
        [1655, 'snap', 1.24, -0.06, 0.62, 0.96, 11, 0.44, 0],
        [1995, 'backOut', 0.96, 0.08, 0.38, 1.00, 11, 0, 0],
        [2495, 'smooth', 0.86, 0.12, 0.34, 0.94, 10, 0, 0],
        [2700, 'snap', 0.98, 0.08, 0.84, 0.86, 9, 0.20, 0],
        [3030, 'heavyIn', 0.34, -0.08, -0.24, 1.32, 14, 0, 0],
        [3290, 'backOut', 0.86, 0.08, 0.34, 0.98, 10, 0, 0],
        [PERIOD, 'smooth', ...BASE_FACE],
    ];
    const CYCLE_EYE = [
        [0, null, ...BASE_EYE],
        [425, 'out', 4.30, -1.25, 1.04, -0.12, 0.96],
        [845, 'smooth', 3.45, 0.95, 1.08, 0.10, 0.97],
        [1205, 'smooth', 3.65, 1.42, 1.14, 0.14, 0.96],
        [1645, 'snap', 4.60, 0.18, 1.26, -0.06, 0.94],
        [1985, 'backOut', 4.36, 0.22, 1.16, -0.04, 0.96],
        [2485, 'smooth', 4.28, 0.32, 1.14, 0.04, 0.97],
        [2685, 'snap', 4.44, 0.28, 1.26, -0.04, 0.96],
        [3020, 'in', -0.94, 0.16, 2.22, -0.06, 0.96],
        [3275, 'backOut', 3.62, 0.60, 0.98, -0.05, 0.97],
        [PERIOD, 'smooth', ...BASE_EYE],
    ];

    const OUTRO_BODY = [
        [LOOP_END, null, ...BASE_BODY],
        [LOOP_END + 320, 'backOut', 0.32, 0, 0.042, -0.12, -0.7],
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
        [LOOP_END + 330, 'backOut', -1.30, 0.05, 2.46, -0.05, 0.95],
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
        id: 'unfurls-globe-fetch',
        family: 'Unfurls',
        variant: 'Web Metadata Fetch (Globe)',
        order: 252,
        description: 'A bare link pings a canonical XDS globe on the web, clears left as the globe pops in response, and receives a fetched preview card that glides center-stage into Nook’s pocket.',
        duration: DURATION,
        loop: [LOOP_START, LOOP_END],
        keyTimes: [0, 540, 1140, 1520, 2340, 2940, 3440, 4140, DURATION],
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
                const [slotX, slotY] = worldPoint(body, 19.0, 9 - face.brow + 6.4);

                // Bare link arrives left (55..1240ms) and exits cleanly BEFORE the card arrives
                if (p > 55 && p < 1240) {
                    let cx = 10.4, cy = 4.85, op = 1, angle = 0;
                    if (p < 500) {
                        const u = (p - 55) / 445;
                        cx = lerp(-3.8, 10.4, EASING.out(u));
                        cy = 4.85 - 0.70 * Math.sin(Math.PI * u);
                        op = clamp((p - 55) / 85, 0, 1);
                    } else if (p < 960) {
                        const nudge = p > 580 && p < 780 ? Math.sin(((p - 580) / 200) * Math.PI) : 0;
                        cx = 10.4 - 0.50 * nudge;
                        angle = -6 * nudge;
                    } else {
                        const u = (p - 960) / 280;
                        cx = lerp(10.4, -4.5, EASING.in(u));
                        op = clamp((1240 - p) / 85, 0, 1);
                    }
                    behindItems += rig.xdsIcon('link', {
                        cx, cy, size: 7.0, angle,
                        color: colors.text, thicken: 0.30, halo: colors.bg, haloWidth: 1.15, opacity: op,
                    });
                }

                // XDS Globe arrives right (80..1580ms), pops on ping hit, hands off card & exits right
                if (p > 80 && p < 1580) {
                    let cx = 22.6, cy = 4.85, angle = 0, sc = 1, op = 1;
                    if (p < 540) {
                        const u = (p - 80) / 460;
                        cx = lerp(34.8, 22.6, EASING.out(u));
                        cy = 4.85 - 0.70 * Math.sin(Math.PI * u);
                        angle = lerp(26, 0, EASING.out(u));
                        op = clamp((p - 80) / 85, 0, 1);
                    } else if (p < 1260) {
                        const hit = p > 920 && p < 1260 ? Math.sin(((p - 920) / 340) * Math.PI) : 0;
                        sc = 1 + 0.14 * hit;
                        cy = 4.85 - 0.40 * hit;
                        angle = lerp(0, 24, (p - 540) / 720);
                    } else {
                        const u = (p - 1260) / 320;
                        cx = lerp(22.6, 35.4, EASING.in(u));
                        angle = lerp(24, 52, u);
                        op = clamp((1580 - p) / 90, 0, 1);
                    }
                    behindItems += rig.xdsIcon('globe', {
                        cx, cy, size: 7.4 * sc, angle,
                        color: colors.accent, halo: colors.bg, haloWidth: 1.15, opacity: op,
                    });
                }

                // Crisp accent request ping dot zipping link -> globe (580..950ms)
                if (p > 580 && p < 950) {
                    const u = (p - 580) / 370;
                    const px = lerp(13.8, 19.2, EASING.smooth(u));
                    const py = 4.85 - 0.85 * Math.sin(Math.PI * u);
                    const r = 1.32 * Math.sin(Math.PI * clamp(u, 0.05, 0.95));
                    if (r > 0.15) {
                        overlay += `<circle cx="${px.toFixed(2)}" cy="${py.toFixed(2)}" r="${r.toFixed(2)}" fill="${colors.accent}"/>`;
                    }
                }

                // Fetched rich preview card (cardsFill) emerges cleanly once link has cleared (1250..3080ms)
                if (p > 1250 && p < 3080) {
                    let cx = 19.0, cy = 4.85, angle = 0, sx = 1, sy = 1;
                    if (p < 1710) {
                        const u = (p - 1250) / 460;
                        const e = EASING.backOut(u);
                        cx = lerp(22.6, 19.0, EASING.out(u));
                        cy = lerp(4.85, 4.85, e) - 0.90 * Math.sin(Math.PI * u);
                        sx = lerp(0.45, 1.0, e);
                        sy = lerp(0.30, 1.0, e);
                        angle = lerp(12, -2, EASING.out(u));
                    } else if (p < 2580) {
                        const u = (p - 1710) / 870;
                        cx = 19.0 + 0.28 * Math.sin(u * Math.PI * 2);
                        cy = 4.85 - 0.26 * Math.sin(u * Math.PI);
                        angle = lerp(-2, 2.5, EASING.smooth(u));
                    } else if (p < 2740) {
                        const u = (p - 2580) / 160;
                        cx = lerp(19.0, slotX, EASING.smooth(u) * 0.45);
                        cy = lerp(4.85, 3.95, EASING.out(u));
                        angle = lerp(2.5, 0, u);
                    } else {
                        const u = (p - 2740) / 340;
                        cx = lerp(19.0 + (slotX - 19.0) * 0.45, slotX, EASING.smooth(u));
                        cy = lerp(3.95, slotY, EASING.heavyIn(u));
                        angle = lerp(0, -5, u);
                    }
                    behindItems += rig.xdsIcon('cardsFill', {
                        cx, cy, size: 8.6, scaleX: sx, scaleY: sy, angle,
                        color: colors.accent, halo: colors.bg, haloWidth: 1.15,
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
