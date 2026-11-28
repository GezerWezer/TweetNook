'use strict';
(function (root, factory) {
    const node = typeof module !== 'undefined' && module.exports;
    const rig = node ? require('../rig.js') : root.NookRig;
    const spill = node ? require('./families/spill.js') : root.NookFamilies['spill'];
    rig.defineAnim(factory(rig, spill), root, node && module);
})(typeof globalThis !== 'undefined' ? globalThis : this, function (rig, spill) {
    const { CLICK_BURST, cubicPt, paperMarkup, ringEyeMarkup } = spill;
    const DURATION = 3650;

    // Vacuum Pull variant: clicking bursts three sheets onto the floor; instead of scrambling
    // side-to-side, Nook squints deadpan at the mess, puffs up for a huge deep inhale, hunkers
    // down to vacuum all three trembling sheets back into its pocket in a rapid one-two-three
    // gulp, gives a tiny satisfied hiccup bounce, and beams.
    // [tMs, easing, hop, shiftX, stretch, lean, tilt]
    const BODY_TRACK = [
        [0, null, 0, 0, 0, 0, 0],
        // Instant click slam
        [50, 'snap', -2.05, -0.25, -0.24, -0.70, -6.0],
        [105, 'linear', -1.95, -0.22, -0.22, -0.62, -5.4],
        // Rebound clear of floor papers
        [235, 'backOut', -0.25, 0.08, 0.02, 0.18, 1.2],
        [420, 'smooth', 0.42, 0, 0.03, 0, 0],
        // Deadpan unimpressed glance down at the scattered mess
        [640, 'smooth', 0.35, -0.20, 0.01, -0.35, -2.6],
        [960, 'smooth', 0.32, 0.15, 0.01, 0.25, 1.8],
        // Big cartoon deep inhale — puffs tall and leans slightly back!
        [1360, 'smooth', 0.40, 0, 0.085, -0.22, -1.8],
        [1460, 'linear', 0.38, 0, 0.080, -0.20, -1.6],
        // Hunker down into vacuum suction stance (low brow opens sky headroom for swirling sheets!)
        [1610, 'snap', -0.85, 0, -0.09, 0.18, 1.2],
        [1950, 'smooth', -0.95, 0, -0.10, -0.15, -1.0],
        // Rapid 1-2-3 gulp squashes as each sheet drops into the pocket!
        [2160, 'heavyIn', -1.45, -0.22, -0.16, -0.20, -1.4],
        [2235, 'out', -0.75, 0.12, -0.06, 0.12, 0.8],
        [2320, 'heavyIn', -1.50, 0.20, -0.17, 0.20, 1.4],
        [2400, 'out', -0.70, -0.05, -0.05, -0.08, -0.5],
        [2525, 'heavyIn', -1.75, 0, -0.21, 0, 0],
        // Cute puffed-cheeks hiccup bounce after swallowing all three!
        [2710, 'backOut', 0.35, 0, 0.06, 0.10, 1.0],
        [2845, 'in', -0.35, 0, -0.05, -0.10, -0.8],
        // Warm satisfied exhale grin & unhurried settle
        [3050, 'backOut', 0.42, 0, 0.05, -0.16, -1.5],
        [3340, 'smooth', 0.18, 0, 0.02, -0.08, -0.7],
        [DURATION, 'smooth', 0, 0, 0, 0, 0],
    ];

    // [tMs, easing, ear, earShift, brow, cheek, smile, footLift, frown]
    const FACE_TRACK = [
        [0, null, 0, 0, 0, 0, 0, 0, 0],
        [52, 'snap', -1.15, -0.35, -0.85, -0.35, -8, 0, 0],
        [108, 'linear', -1.08, -0.30, -0.80, -0.32, -8, 0, 0],
        // Startled pop -> deadpan annoyed stare
        [245, 'backOut', 0.95, 0.15, 0.30, -0.22, -5, 0.50, 0.30],
        [440, 'smooth', 0.25, -0.05, -0.25, -0.25, -6, 0, 0.62],
        [660, 'smooth', -0.30, -0.22, -0.52, -0.28, -6, 0, 0.72],
        [980, 'smooth', -0.25, 0.18, -0.48, -0.26, -6, 0, 0.68],
        // Big deep inhale — brow & ear rise wide open!
        [1375, 'smooth', 0.85, -0.08, 0.55, 0.15, 2, 0.40, 0],
        [1475, 'linear', 0.82, -0.06, 0.52, 0.15, 2, 0.35, 0],
        // Vacuum pull — pocket wide open, cheek taut
        [1625, 'snap', 0.85, 0.10, 0.62, 0.25, 3, 0, 0],
        [1965, 'smooth', 0.90, -0.08, 0.64, 0.30, 4, 0, 0],
        // 1-2-3 gulp beats
        [2175, 'heavyIn', 0.15, -0.10, -0.25, 0.78, 8, 0, 0],
        [2250, 'out', 0.68, 0.06, 0.45, 0.45, 5, 0.20, 0],
        [2335, 'heavyIn', 0.12, 0.10, -0.28, 0.84, 9, 0, 0],
        [2415, 'out', 0.72, 0, 0.48, 0.50, 6, 0.25, 0],
        [2540, 'heavyIn', -0.05, 0, -0.40, 1.05, 11, 0, 0],
        // Hiccup bounce
        [2725, 'backOut', 0.78, 0.10, 0.38, 0.95, 10, 0.45, 0],
        [2860, 'in', 0.30, -0.05, -0.10, 0.80, 9, 0, 0],
        // Warm relieved grin
        [3070, 'backOut', 0.88, 0.08, 0.30, 1.45, 15, 0.20, 0],
        [3355, 'smooth', 0.50, 0.04, 0.16, 0.92, 10, 0.06, 0],
        [DURATION, 'smooth', 0, 0, 0, 0, 0, 0, 0],
    ];

    // [tMs, easing, rise, gazeX, lift, slant, widthScale]
    // Exact eyeMorphArc boundaries:
    // - entry at 1120ms: [4.0, 0, 0.20, 0, 1.0] -> archGazeX=0, archLift=0.20
    // - exit  at 2120ms: [4.0, 0, 0.65, 0, 1.0] -> archGazeX=0, archLift=0.65
    const EYE_TRACK = [
        [0, null, 4.0, 0, 0, 0, 1.0],
        [45, 'snap', 0.50, -0.15, -0.08, -0.08, 1.05],
        [105, 'linear', 0.55, -0.10, -0.06, -0.06, 1.04],
        [240, 'out', 4.25, 0, 0.35, 0, 0.98],
        // Deadpan unimpressed flat squint looking down at the floor mess
        [635, 'smooth', 1.45, -0.75, -0.45, -0.15, 1.04],
        [960, 'smooth', 1.50, 0.70, -0.42, 0.12, 1.04],
        [1120, 'out', 4.0, 0, 0.20, 0, 1.0],
        // Wide suction O-eye runs 1120..2120ms!
        [2120, 'linear', 4.0, 0, 0.65, 0, 1.0],
        // Rapid 1-2-3 catch blinks
        [2165, 'in', 1.35, -0.15, 0.42, 0, 1.04],
        [2240, 'out', 3.90, 0.15, 0.68, 0, 0.98],
        [2325, 'in', 1.30, 0.15, 0.42, 0, 1.04],
        [2405, 'out', 4.10, 0, 0.75, 0, 0.98],
        [2525, 'in', 0.95, 0, 0.45, 0, 1.05],
        // Cute hiccup pop-open blink
        [2710, 'backOut', 4.55, 0, 0.65, 0, 0.94],
        [2845, 'in', 1.65, 0, 0.35, 0, 1.03],
        // Warm satisfied crescent grin & settle
        [3045, 'backOut', -1.68, 0.05, 2.65, -0.05, 0.90],
        [3340, 'smooth', -1.52, 0.04, 2.52, -0.04, 0.91],
        [3520, 'out', 3.40, 0, 0.26, 0, 1.00],
        [DURATION, 'smooth', 4.0, 0, 0, 0, 1.0],
    ];

    // Suction O-eye swells wide during the deep inhale and pulses softly while vacuuming!
    // [tMs, easing, morph, cx, cy, rx, ry, archGazeX, archLift]
    const RING_EYE_TRACK = [
        [1120, null, 0, 16.0, 16.6, 2.80, 3.00, 0, 0.20],
        [1360, 'smooth', 1, 16.0, 16.2, 3.15, 3.35, 0, 0.20],
        [1520, 'smooth', 1, 16.0, 16.0, 2.65, 2.85, 0, 0.20],
        [1760, 'smooth', 1, 16.0, 15.8, 2.95, 3.15, 0, 0.65],
        [1980, 'smooth', 1, 16.0, 15.9, 2.75, 2.95, 0, 0.65],
        [2120, 'smooth', 0, 16.0, 16.4, 3.15, 3.15, 0, 0.65],
    ];

    const poseAt = t => rig.poseAt(t, { body: BODY_TRACK, face: FACE_TRACK, eye: EYE_TRACK });

    // Three sheets spill out onto the floor, visibly tremble under suction (tTremble..tLift),
    // then spiral back into open sky and zip one-two-three behind pocketMaskMarkup!
    const PAPERS = [
        // 0: Left dark sheet
        {
            t0: 55, tLand: 435, tRest: 545, tTremble: 1410, tLift: 1585, tCatch: 2165,
            slotX: 17.2, catchSlotX: 18.8,
            launchP1: [16.4, -2.4], launchP2: [1.0, 5.2], launchFlipU: 0.30,
            floorX: 8.2, floorY: 27.2, skid: 0.7, bounceH: 1.4,
            rot0: -8, launchSpin: -180, floorRot: -20,
            pullP1: [2.2, 10.5], pullP2: [18.8, -5.2],
            pullFlipU: 0.56, pullSpin: 250,
            size: 6.1, accent: false, tremblePhase: 0,
        },
        // 1: Right dark sheet
        {
            t0: 74, tLand: 470, tRest: 580, tTremble: 1465, tLift: 1695, tCatch: 2325,
            slotX: 21.8, catchSlotX: 19.6,
            launchP1: [22.6, -2.5], launchP2: [31.0, 5.2], launchFlipU: 0.30,
            floorX: 23.8, floorY: 27.2, skid: -0.7, bounceH: 1.4,
            rot0: 10, launchSpin: 185, floorRot: 22,
            pullP1: [29.6, 10.5], pullP2: [20.6, -5.2],
            pullFlipU: 0.56, pullSpin: -250,
            size: 6.1, accent: false, tremblePhase: 1.7,
        },
        // 2: Hero accent sheet — spills front-center via right flank, trembles longest, sucked in last!
        {
            t0: 110, tLand: 625, tRest: 735, tTremble: 1525, tLift: 1825, tCatch: 2525,
            slotX: 19.6, catchSlotX: 19.2,
            launchP1: [20.2, -3.5], launchP2: [28.8, 8.5], launchFlipU: 0.28,
            floorX: 16.4, floorY: 27.5, skid: -0.5, bounceH: 1.35,
            rot0: 5, launchSpin: 170, floorRot: 10,
            pullP1: [29.2, 13.5], pullP2: [20.8, -5.4],
            pullFlipU: 0.58, pullSpin: -360,
            size: 6.5, accent: true, tremblePhase: 3.1,
        },
    ];

    function samplePaper(p, elapsed, body, face, rig) {
        if (elapsed <= p.t0 || elapsed >= p.tCatch) return null;
        let cx, cy, angle, sx = 1, sy = 1, behindSlot = false;

        if (elapsed < p.tLand) {
            const rawU = (elapsed - p.t0) / (p.tLand - p.t0);
            const launchPose = poseAt(p.t0);
            const p0 = rig.worldPoint(launchPose.body, p.slotX, 9 - launchPose.face.brow + 4.4);
            const p3 = [p.floorX - p.skid, p.floorY];
            const u = 0.30 * rawU + 0.70 * (1 - (1 - rawU) ** 1.45);
            [cx, cy] = cubicPt(p0, p.launchP1, p.launchP2, p3, u);
            angle = rig.lerp(p.rot0, p.floorRot + p.launchSpin, 1 - (1 - rawU) ** 1.4);
            behindSlot = rawU < p.launchFlipU;
        } else if (elapsed < p.tRest) {
            const u = (elapsed - p.tLand) / (p.tRest - p.tLand);
            cx = rig.lerp(p.floorX - p.skid, p.floorX, rig.EASING.out(u));
            cy = p.floorY - p.bounceH * Math.sin(Math.PI * u);
            angle = p.floorRot + (1 - u) * (p.floorRot < 0 ? -9 : 9);
            const slap = Math.exp(-5.5 * u) * Math.cos(u * Math.PI);
            sx = 1 + 0.14 * slap;
            sy = 1 - 0.14 * slap;
        } else if (elapsed < p.tTremble) {
            cx = p.floorX;
            cy = p.floorY;
            angle = p.floorRot;
        } else if (elapsed < p.tLift) {
            // Cartoon suction tug: sheets quiver & strain slightly upward before breaking free!
            const u = (elapsed - p.tTremble) / (p.tLift - p.tTremble);
            const vib = Math.sin(elapsed * 0.055 + p.tremblePhase) * (0.45 + 0.55 * u);
            cx = p.floorX + 0.45 * vib;
            cy = p.floorY - 0.85 * u * u + 0.25 * Math.cos(elapsed * 0.07 + p.tremblePhase);
            angle = p.floorRot + 7.5 * vib;
        } else {
            // Accelerating vacuum spiral up the outer flank and straight down into the pocket!
            const rawU = (elapsed - p.tLift) / (p.tCatch - p.tLift);
            const p0 = [p.floorX, p.floorY - 0.85];
            const p3 = rig.worldPoint(body, p.catchSlotX, 9 - face.brow + 4.8);
            const u = rig.EASING.in(rawU) * 0.35 + rawU * 0.65;
            [cx, cy] = cubicPt(p0, p.pullP1, p.pullP2, p3, u);
            const spinEnd = rig.clamp((rawU - 0.72) / 0.28, 0, 1);
            const spinAngle = rig.lerp(p.floorRot, p.floorRot + p.pullSpin, rig.EASING.out(rawU));
            angle = rig.lerp(spinAngle, p.pullSpin < 0 ? -360 : 360, rig.EASING.smooth(spinEnd));
            behindSlot = rawU >= p.pullFlipU;
        }

        return { cx, cy, angle, sx, sy, behindSlot, size: p.size, accent: p.accent };
    }

    // Converging suction pull lines in clean upper sky (drawn inward from outer sky toward brow slot)
    const SUCTION_LINES = [
        [10.2, 2.8, 15.6, 6.4],
        [19.4, 2.2, 19.4, 6.2],
        [27.8, 3.4, 23.0, 6.6],
    ];

    function renderOverlay(elapsed, colors, rig) {
        let fx = '';
        fx += rig.actionLines({ lines: CLICK_BURST, elapsed, start: 10, end: 140, colors, stagger: 5 });
        // Suction lines fire cleanly while papers are still trembling on the floor before reaching top sky
        fx += rig.actionLines({ lines: SUCTION_LINES, elapsed, start: 1470, end: 1790, colors, stagger: 18 });

        // Crisp relief sparkle on warm final grin
        if (elapsed > 3010 && elapsed < 3420) {
            const u = (elapsed - 3010) / 410;
            const pop = Math.sin(Math.PI * Math.pow(u, 0.72));
            fx += rig.sparkleMarkup({
                cx: 24.8,
                cy: 4.9 - 0.55 * u,
                size: 1.85 * pop,
                angle: rig.lerp(-14, 34, u),
                color: colors.accent,
                opacity: rig.clamp(pop * 1.1, 0, 1),
                halo: colors.bg,
            });
        }
        return fx;
    }

    return {
        id: 'clicked-spill-vacuum',
        family: 'Clicked',
        variant: 'Paper Spill · Vacuum Pull',
        order: 192,
        description: 'Clicking spills three sheets onto the floor; Nook squints deadpan at the mess, puffs up for a huge deep inhale, vacuums all three trembling sheets straight back into its pocket in one rapid gulp-gulp-gulp, hiccups, and beams.',
        duration: DURATION,
        keyTimes: [0, 50, 260, 800, 1360, 1620, 2060, 2710, DURATION],
        render(elapsed, colors, rig) {
            const { body, face, eye } = poseAt(elapsed);

            let eyeCustom = null;
            if (elapsed >= 1120 && elapsed < 2120) {
                eyeCustom = ringEyeMarkup(rig.trackAt(RING_EYE_TRACK, elapsed) || [1, 16, 16.0, 2.9, 3.1, 0, 0.2], colors);
            }

            let behindPapers = '';
            let frontPapers = '';
            for (let i = 0; i < PAPERS.length; i++) {
                const st = samplePaper(PAPERS[i], elapsed, body, face, rig);
                if (!st) continue;
                const markup = paperMarkup(st, colors);
                if (st.behindSlot) behindPapers += markup;
                else frontPapers += markup;
            }

            const underlay = behindPapers
                ? behindPapers + rig.pocketMaskMarkup(body, face, colors)
                : '';

            const overlay = frontPapers + renderOverlay(elapsed, colors, rig);

            return rig.composeSvg({
                colors,
                pose: { body, face, eye },
                eyeCustom,
                underlay,
                overlay,
                shadow: null,
            });
        },
    };
});
