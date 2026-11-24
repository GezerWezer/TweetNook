'use strict';
(function (root, factory) {
    const anim = factory();
    if (typeof module !== 'undefined' && module.exports) module.exports = anim;
    if (root) (root.NOOK_ANIMS = root.NOOK_ANIMS || {})[anim.id] = anim;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
    // Tracks are authored on a 2200ms timeline; WARP gives each catch and the
    // proud pats a little more room. Pairs are [shown ms, authored ms].
    const WARP = [[0, 0], [600, 520], [1150, 970], [1750, 1420], [2350, 1930], [2900, 2200]];
    function authoredTime(shown) {
        for (let i = 1; i < WARP.length; i++) {
            const [s1, a1] = WARP[i];
            const [s0, a0] = WARP[i - 1];
            if (shown <= s1) return a0 + (a1 - a0) * (shown - s0) / (s1 - s0);
        }
        return WARP[WARP.length - 1][1];
    }

    // [t, easing, hop, shiftX, stretch, lean, tilt]
    const BODY_TRACK = [
        [0, null, 0, 0, 0, 0, 0],
        [95, 'smooth', -0.35, 0, -0.05, 0, 1.0],
        [210, 'out', 0.65, -0.15, 0.06, -0.25, -4.2],
        [345, 'in', 0.95, -1.65, 0.05, -1.45, -2.5],
        [465, 'out', 0.30, -2.55, 0.05, -0.75, -3.2],
        [520, 'snap', -0.68, -2.55, -0.18, -0.45, -1.4],
        [595, 'out', 0.15, -2.35, 0.02, 0.25, -2.2],
        [740, 'in', 1.05, -0.05, 0.07, 1.85, 1.2],
        [905, 'out', 0.32, 2.35, 0.05, 0.70, -3.0],
        [970, 'snap', -0.72, 2.35, -0.19, 0.40, -1.0],
        [1050, 'out', 0.18, 2.05, 0.02, -0.45, -2.0],
        [1160, 'smooth', 0.45, 0.55, 0.03, -1.15, -2.5],
        [1245, 'out', 1.02, -0.15, 0.08, -0.15, -3.8],
        [1365, 'in', 0.25, -0.15, 0.04, 0, -3.2],
        [1425, 'snap', -0.88, -0.12, -0.22, 0, -1.2],
        [1585, 'backOut', 0.95, 0, 0.07, -0.35, -4.4],
        [1675, 'in', -0.32, 0, -0.11, -0.10, -2.0],
        [1745, 'out', 0.72, 0, 0.05, -0.28, -3.8],
        [1830, 'in', -0.20, 0, -0.07, -0.08, -1.8],
        [1915, 'out', 0.28, 0, 0.02, -0.12, -2.2],
        [2060, 'smooth', -0.04, 0, -0.01, 0, -0.4],
        [2200, 'smooth', 0, 0, 0, 0, 0],
    ];

    // [t, easing, ear, earShift, brow, cheek, smile, footLift]
    const FACE_TRACK = [
        [0, null, 0, 0, 0, 0, 0, 0],
        [95, 'smooth', -0.25, 0, 0.25, 0.10, 1, 0],
        [210, 'out', 1.25, -0.10, 1.55, 0.85, 8, 0.20],
        [345, 'smooth', 1.05, 0.65, 1.40, 0.75, 7, 1.45],
        [465, 'out', 1.35, -0.35, 2.15, 1.10, 10, 0],
        [510, 'snap', 1.15, -0.20, 2.05, 1.85, 15, 0],
        [555, 'out', 0.75, 0.10, 1.55, 1.95, 16, 0],
        [635, 'out', 1.20, -0.25, 1.65, 1.10, 10, 0.45],
        [740, 'smooth', 0.95, -0.85, 1.75, 0.95, 9, 1.85],
        [905, 'out', 1.35, 0.45, 2.25, 1.15, 11, 0],
        [960, 'snap', 1.15, 0.25, 2.15, 2.05, 17, 0],
        [1010, 'out', 0.80, -0.05, 1.65, 2.10, 18, 0],
        [1135, 'smooth', 1.15, 0.55, 1.85, 1.25, 11, 1.25],
        [1245, 'out', 1.30, 0, 2.35, 1.45, 13, 1.45],
        [1365, 'in', 1.35, 0, 2.48, 1.55, 14, 0.20],
        [1415, 'snap', 1.10, -0.15, 2.25, 2.25, 19, 0],
        [1470, 'out', 0.70, 0.10, 1.75, 2.35, 20, 0],
        [1590, 'backOut', 1.45, -0.15, 1.35, 2.50, 22, 0.65],
        [1675, 'in', 1.05, 0.12, 1.05, 2.40, 21, 0],
        [1745, 'out', 1.40, -0.12, 1.25, 2.55, 23, 0.85],
        [1830, 'in', 1.05, 0.08, 0.95, 2.35, 21, 0],
        [1925, 'out', 1.20, -0.05, 0.85, 2.05, 18, 0.25],
        [2070, 'smooth', 0.30, 0, 0.22, 0.55, 5, 0],
        [2200, 'smooth', 0, 0, 0, 0, 0, 0],
    ];

    // [t, easing, rise, gazeX, lift, slant, widthScale]
    // Eye leads body shifts by ~50-70ms for lively anticipation.
    const EYE_TRACK = [
        [0, null, 4.0, 0, 0, 0, 1.0],
        [80, 'snap', 4.65, -0.55, 1.25, -0.15, 1.01],
        [210, 'out', 4.90, -1.35, 1.75, -0.25, 1.03],
        [460, 'smooth', 4.85, -1.45, 1.70, -0.20, 1.03],
        [515, 'snap', 2.45, -1.10, 1.10, -0.15, 1.10],
        [570, 'out', 3.40, -0.60, 1.30, -0.10, 1.05],
        [625, 'snap', 4.95, 1.65, 1.80, -0.30, 1.03],
        [900, 'smooth', 4.90, 1.55, 1.75, -0.25, 1.03],
        [965, 'snap', 2.35, 1.15, 1.15, -0.20, 1.11],
        [1020, 'out', 3.50, 0.70, 1.35, -0.15, 1.05],
        [1085, 'snap', 5.05, 0.15, 1.95, -0.20, 1.04],
        [1360, 'smooth', 5.00, 0.10, 1.90, -0.20, 1.04],
        [1415, 'snap', 2.10, 0.10, 1.10, -0.20, 1.13],
        [1495, 'out', 2.85, 0.25, 1.30, -0.30, 1.11],
        [1590, 'out', 2.70, 0.35, 1.40, -0.38, 1.12],
        [1880, 'smooth', 2.75, 0.30, 1.35, -0.34, 1.12],
        [2040, 'smooth', 3.75, 0.08, 0.40, -0.08, 1.03],
        [2200, 'smooth', 4.0, 0, 0, 0, 1.0],
    ];

    const CARDS = [
        {
            // Card 1: Left lane -> caught around t=510ms
            tStart: 105,
            tEntry: 468,
            tMid: 510,
            tEnd: 556,
            xStart: 14.8,
            xCatch: 16.05,
            yEntry: 6.0,
            yMid: 7.95,
            yEnd: 13.0,
            swayAmp: 0.55,
            swayPhase: 0.4,
            tiltAmp: 11,
            baseScale: 0.98,
            line2End: 1.25,
        },
        {
            // Card 2: Right lane -> caught around t=960ms
            tStart: 545,
            tEntry: 918,
            tMid: 960,
            tEnd: 1006,
            xStart: 22.7,
            xCatch: 21.85,
            yEntry: 5.9,
            yMid: 7.90,
            yEnd: 13.0,
            swayAmp: -0.60,
            swayPhase: 1.1,
            tiltAmp: -12,
            baseScale: 1.0,
            line2End: 1.75,
        },
        {
            // Card 3: Center finale lane -> caught around t=1410ms
            tStart: 995,
            tEntry: 1366,
            tMid: 1410,
            tEnd: 1460,
            xStart: 18.8,
            xCatch: 19.0,
            yEntry: 5.7,
            yMid: 8.05,
            yEnd: 13.3,
            swayAmp: 0.65,
            swayPhase: 0.2,
            tiltAmp: 13,
            baseScale: 1.06,
            line2End: 0.95,
        },
    ];

    const GULP_BURSTS = [
        { t0: 482, dur: 185, extraSparkle: false },
        { t0: 932, dur: 185, extraSparkle: false },
        { t0: 1382, dur: 215, extraSparkle: true },
    ];

    function transformPoint(body, x, y) {
        const {
            hop = 0, shiftX = 0, stretch = 0, lean = 0, tilt = 0,
            pivotX = 16, pivotY = 18, baseY = 25,
        } = body;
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

    function renderPostCard(card, elapsed, colors, rig) {
        if (elapsed <= card.tStart || elapsed >= card.tEnd) return '';
        const { clamp, lerp, EASING } = rig;

        let cx;
        let cy;
        let sx = card.baseScale;
        let sy = card.baseScale;
        let angle;
        let opacity = 1;

        if (elapsed < card.tEntry) {
            const u = clamp((elapsed - card.tStart) / (card.tEntry - card.tStart), 0, 1);
            const fallProgress = 0.22 * u + 0.78 * EASING.in(u);
            cy = lerp(-4.8, card.yEntry, fallProgress);
            const flutter = Math.sin(u * Math.PI * 2.1 + card.swayPhase) * (1 - 0.65 * u);
            cx = lerp(card.xStart, card.xCatch, EASING.smooth(u)) + card.swayAmp * flutter;
            angle = card.tiltAmp * Math.cos(u * Math.PI * 1.85 + card.swayPhase) * (1 - 0.55 * u);
            const speedStretch = 0.06 * u * u;
            sy = card.baseScale * (1 + speedStretch);
            sx = card.baseScale * (1 - 0.55 * speedStretch);
            opacity = clamp(u / 0.16, 0, 1);
        } else if (elapsed < card.tMid) {
            const u = clamp((elapsed - card.tEntry) / (card.tMid - card.tEntry), 0, 1);
            cy = lerp(card.yEntry, card.yMid, u);
            cx = card.xCatch;
            const entryAngle = card.tiltAmp * Math.cos(Math.PI * 1.85 + card.swayPhase) * 0.45;
            angle = lerp(entryAngle, entryAngle * 0.35, u);
            sy = card.baseScale * lerp(1.06, 1.0, u);
            sx = card.baseScale * lerp(0.97, 0.90, u);
        } else {
            const u = clamp((elapsed - card.tMid) / (card.tEnd - card.tMid), 0, 1);
            cy = lerp(card.yMid, card.yEnd, EASING.in(u));
            cx = card.xCatch;
            angle = 0;
            sy = card.baseScale * lerp(1.0, 0.78, u);
            sx = card.baseScale * lerp(0.90, 0.66, u);
            opacity = clamp((1 - u) / 0.28, 0, 1);
        }

        if (opacity <= 0.01) return '';

        // Fall streaks above the card, gone by the time it reaches Nook's mouth.
        const streaks = rig.streakLines({ points: [[cx - 1.9, cy - 3.8], [cx + 1.9, cy - 3.6, 0.75]], angle: 0, length: 3.0 });
        const fallSpan = card.tEntry - card.tStart;
        const trail = rig.actionLines({
            lines: streaks, elapsed, start: card.tStart + fallSpan * 0.3, end: card.tEntry, colors, stagger: 20,
        });

        return trail + rig.xdsIcon('post', {
            cx, cy, size: 6.6, scaleX: sx, scaleY: sy, angle, color: colors.accent, opacity, halo: colors.bg, haloWidth: 1.1,
        });
    }

    function renderGulpBurst(burst, elapsed, mouthX, mouthY, colors, rig) {
        const rays = rig.burstLines({ cx: mouthX, cy: mouthY - 1.9, r0: 2.0, r1: 4.8, angles: [-44, 0, 44] });
        let out = rig.actionLines({ lines: rays, elapsed, start: burst.t0, end: burst.t0 + burst.dur + 60, colors, stagger: 14 });
        const dt = elapsed - burst.t0;
        if (burst.extraSparkle && dt > 0 && dt < burst.dur) {
            const u = dt / burst.dur;
            const p = rig.EASING.out(u);
            out += rig.sparkleMarkup({
                cx: mouthX + 4.3 + 0.8 * p,
                cy: mouthY - 4.2 - 0.9 * p,
                size: 1.75 * Math.sin(u * Math.PI),
                angle: 18 + 38 * p,
                color: colors.accent,
                opacity: 0.9 * Math.sin(u * Math.PI),
            });
        }
        return out;
    }

    function renderProudPatFx(elapsed, body, colors, rig) {
        let fx = '';
        const patBeats = [
            { t0: 1635, dur: 145 },
            { t0: 1785, dur: 145 },
        ];
        const [cheekX, cheekY] = transformPoint(body, 26.2, 16.8);

        // Pat ticks off the cheek on each proud bounce.
        const ticks = rig.burstLines({ cx: cheekX + 1.2, cy: cheekY, r0: 1.4, r1: 3.6, angles: [55, 90, 125] });
        for (const beat of patBeats) {
            fx += rig.actionLines({ lines: ticks, elapsed, start: beat.t0, end: beat.t0 + beat.dur + 40, colors, stagger: 10 });
        }

        if (elapsed > 1595 && elapsed < 1920) {
            const u = rig.clamp((elapsed - 1595) / (1920 - 1595), 0, 1);
            const [sx, sy] = transformPoint(body, 26.6, 8.6);
            const pulse = Math.sin(u * Math.PI);
            fx += rig.sparkleMarkup({
                cx: sx + 1.4,
                cy: sy - 1.1 - 0.5 * u,
                size: 1.85 * pulse,
                angle: 12 + 42 * u,
                color: colors.accent,
                opacity: 0.85 * pulse,
            });
        }
        return fx;
    }

    return {
        id: 'syncing-catch',
        family: 'Syncing',
        variant: 'Catching Falling Posts',
        order: 50,
        description: 'Nook looks up eagerly, scoots left then right to gulp down three falling posts with happy raised-brow squashes, then proudly pat-bounces its full archive with a beaming smile.',
        duration: 2900,
        keyTimes: [0, 242, 588, 866, 1135, 1450, 1730, 2190, 2900],
        render(shown, colors, rig) {
            if (shown <= 0 || shown >= this.duration) {
                return rig.composeSvg({ colors, clipId: 'c-' + this.id });
            }
            const elapsed = authoredTime(shown);

            const [hop, shiftX, stretch, lean, tilt] = rig.trackAt(BODY_TRACK, elapsed);
            const [ear, earShift, brow, cheek, smile, footLift] = rig.trackAt(FACE_TRACK, elapsed);
            const eye = rig.trackAt(EYE_TRACK, elapsed);

            const body = { hop, shiftX, stretch, lean, tilt };
            const face = { ear, earShift, brow, cheek, smile, footLift };

            let cardsMarkup = '';
            for (let i = 0; i < CARDS.length; i++) {
                cardsMarkup += renderPostCard(CARDS[i], elapsed, colors, rig);
            }

            // Fill Nook's interior with colors.bg directly behind the folder stroke so
            // falling post-cards tuck seamlessly behind the raised top rim as they are gulped.
            let underlay = '';
            if (cardsMarkup) {
                const bodyTr = rig.bodyTransform(body);
                const footY = (25 - footLift).toFixed(2);
                const maskD = `${rig.folderPath(face)}L6 ${footY}Z`;
                const maskOpen = bodyTr ? `<g transform="${bodyTr}">` : '<g>';
                underlay = cardsMarkup + `${maskOpen}<path fill="${colors.bg}" d="${maskD}"/></g>`;
            }

            const [mouthX, mouthY] = transformPoint(body, 19.2, 9 - brow);
            let overlay = '';
            for (let i = 0; i < GULP_BURSTS.length; i++) {
                overlay += renderGulpBurst(GULP_BURSTS[i], elapsed, mouthX, mouthY, colors, rig);
            }
            overlay += renderProudPatFx(elapsed, body, colors, rig);

            return rig.composeSvg({
                colors,
                pose: { body, face, eye },
                underlay,
                overlay,
                clipId: 'c-' + this.id,
            });
        },
    };
});
