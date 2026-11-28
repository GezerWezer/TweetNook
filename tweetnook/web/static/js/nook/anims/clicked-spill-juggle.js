'use strict';
(function (root, factory) {
    const node = typeof module !== 'undefined' && module.exports;
    const rig = node ? require('../rig.js') : root.NookRig;
    const spill = node ? require('./families/spill.js') : root.NookFamilies['spill'];
    rig.defineAnim(factory(rig, spill), root, node && module);
})(typeof globalThis !== 'undefined' ? globalThis : this, function (rig, spill) {
    const { CLICK_BURST, paperMarkup, ringEyeMarkup } = spill;
    const DURATION = 3400;

    // Mid-Air Save variant: clicking pops three sheets high out of Nook's pocket, and Nook
    // refuses to let a single one hit the floor—darting left, then right to catch the first two
    // straight out of open sky, shuffling nervously beneath the lazily fluttering hero accent
    // sheet, then nabbing it with a clutch catch and a smug, proud grin.
    // [tMs, easing, hop, shiftX, stretch, lean, tilt]
    const BODY_TRACK = [
        [0, null, 0, 0, 0, 0, 0],
        // Instant click slam
        [50, 'snap', -2.05, -0.25, -0.24, -0.65, -5.8],
        [105, 'linear', -1.95, -0.22, -0.22, -0.58, -5.2],
        // Rebound low & alert—eyes locked straight UP at the erupting fountain!
        [235, 'backOut', -1.05, 0.05, -0.06, 0.15, 1.0],
        [395, 'smooth', -1.25, 0, -0.09, 0, 0],
        // Catch 1 (Left): dart left under falling Sheet 0, crisp gulp squash!
        [635, 'snap', -1.10, -1.25, -0.06, -0.78, -6.0],
        [795, 'smooth', -1.05, -1.20, -0.05, -0.58, -4.4],
        [940, 'heavyIn', -1.85, -1.10, -0.20, -0.25, -1.8],
        [1070, 'out', -1.05, -0.50, -0.06, 0.28, 2.0],
        // Catch 2 (Right): dash across right under Sheet 1, crisp gulp squash!
        [1270, 'snap', -1.10, 1.25, -0.06, 0.78, 6.0],
        [1425, 'smooth', -1.05, 1.20, -0.05, 0.58, 4.4],
        [1565, 'heavyIn', -1.85, 1.10, -0.20, 0.25, 1.8],
        [1705, 'out', -1.20, 0.45, -0.08, -0.15, -1.2],
        // Nervous shuffle tracking the slow leaf-fluttering hero accent sheet overhead!
        [1915, 'smooth', -1.35, -0.85, -0.10, -0.55, -4.0],
        [2175, 'smooth', -1.35, 0.85, -0.10, 0.55, 4.0],
        [2405, 'smooth', -1.15, -0.10, -0.07, -0.15, -1.0],
        // Clutch final catch!
        [2565, 'out', -0.65, 0, 0.01, 0, 0],
        [2720, 'heavyIn', -1.80, 0, -0.19, 0, 0],
        // Smug, proud pop & jaunty head-tilt hold ("didn't drop a single one!")
        [2925, 'backOut', 0.52, 0, 0.065, -0.30, -3.4],
        [3175, 'smooth', 0.28, 0, 0.03, -0.20, -2.4],
        [DURATION, 'smooth', 0, 0, 0, 0, 0],
    ];

    // [tMs, easing, ear, earShift, brow, cheek, smile, footLift]
    const FACE_TRACK = [
        [0, null, 0, 0, 0, 0, 0, 0],
        [52, 'snap', -1.15, -0.35, -0.85, -0.35, -8, 0],
        [108, 'linear', -1.08, -0.30, -0.80, -0.32, -8, 0],
        // Wide-open alert pocket ready to catch!
        [245, 'backOut', 1.05, 0.12, 0.48, -0.15, -4, 0.50],
        [405, 'smooth', 0.85, 0, 0.45, -0.10, -3, 0],
        // Left catch
        [650, 'snap', 0.65, -0.38, 0.50, 0.15, 2, 0.65],
        [805, 'smooth', 0.72, -0.28, 0.52, 0.25, 3, 0.30],
        [955, 'heavyIn', -0.15, -0.10, -0.32, 0.85, 9, 0],
        [1085, 'out', 0.55, 0.15, 0.32, 0.35, 4, 0.40],
        // Right catch
        [1285, 'snap', 0.65, 0.38, 0.50, 0.20, 2, 0.65],
        [1435, 'smooth', 0.72, 0.28, 0.52, 0.30, 3, 0.30],
        [1580, 'heavyIn', -0.15, 0.10, -0.32, 0.88, 9, 0],
        [1720, 'out', 0.60, 0.08, 0.42, 0.30, 4, 0.25],
        // Tracking flutter left -> right -> center
        [1930, 'smooth', 0.75, -0.30, 0.48, 0.22, 3, 0.45],
        [2190, 'smooth', 0.75, 0.30, 0.48, 0.28, 3, 0.45],
        [2420, 'smooth', 0.82, 0, 0.52, 0.45, 5, 0.20],
        // Final catch gulp
        [2580, 'out', 0.90, 0, 0.55, 0.60, 7, 0.40],
        [2735, 'heavyIn', 0.05, 0, -0.28, 1.00, 11, 0],
        // Smug proud grin
        [2945, 'backOut', 1.00, 0.14, 0.34, 1.50, 16, 0.28],
        [3190, 'smooth', 0.68, 0.08, 0.22, 1.15, 12, 0.10],
        [DURATION, 'smooth', 0, 0, 0, 0, 0, 0],
    ];

    // [tMs, easing, rise, gazeX, lift, slant, widthScale]
    // Exact eyeMorphArc boundaries:
    // - entry at 150ms: [4.0, 0, 0.35, 0, 1.0] -> archGazeX=0, archLift=0.35
    // - exit  at 530ms: [4.0, -0.95, 0.65, 0, 1.0] -> archGazeX=-0.95, archLift=0.65
    const EYE_TRACK = [
        [0, null, 4.0, 0, 0, 0, 1.0],
        [45, 'snap', 0.50, -0.15, -0.08, -0.08, 1.05],
        [105, 'linear', 0.55, -0.10, -0.06, -0.06, 1.04],
        [150, 'out', 4.0, 0, 0.35, 0, 1.0],
        // Wide startled O-eye looking UP runs 150..530ms
        [530, 'linear', 4.0, -0.95, 0.65, 0, 1.0],
        // Catch 1 (Left)
        [650, 'snap', 4.40, -1.05, 0.92, -0.12, 0.96],
        [800, 'smooth', 4.45, -0.60, 1.02, -0.06, 0.96],
        [940, 'in', 1.25, -0.25, 0.48, 0, 1.04],
        [1080, 'out', 4.10, 0.55, 0.72, 0.06, 0.97],
        // Catch 2 (Right)
        [1280, 'snap', 4.40, 1.05, 0.92, 0.12, 0.96],
        [1430, 'smooth', 4.45, 0.60, 1.02, 0.06, 0.96],
        [1565, 'in', 1.25, 0.25, 0.48, 0, 1.04],
        [1710, 'out', 4.30, 0.25, 0.88, 0, 0.96],
        // Tracking fluttering hero sheet left -> right -> center
        [1925, 'smooth', 4.40, -0.95, 0.98, -0.10, 0.96],
        [2185, 'smooth', 4.40, 0.95, 0.98, 0.10, 0.96],
        [2415, 'smooth', 4.55, 0, 1.05, 0, 0.95],
        // Final catch gulp
        [2570, 'out', 4.60, 0, 1.08, 0, 0.95],
        [2720, 'in', 0.95, 0, 0.45, 0, 1.04],
        // Smug happy crescent grin
        [2910, 'backOut', -1.68, 0.06, 2.65, -0.08, 0.90],
        [3165, 'smooth', -1.55, 0.04, 2.55, -0.06, 0.91],
        [3295, 'out', 3.45, 0, 0.25, 0, 1.00],
        [DURATION, 'smooth', 4.0, 0, 0, 0, 1.0],
    ];

    // [tMs, easing, morph, cx, cy, rx, ry, archGazeX, archLift]
    const RING_EYE_TRACK = [
        [150, null, 0, 16.0, 16.2, 2.95, 3.20, 0, 0.35],
        [255, 'out', 1, 16.0, 15.8, 2.95, 3.25, 0, 0.35],
        [410, 'smooth', 1, 15.6, 15.9, 2.90, 3.15, -0.95, 0.65],
        [530, 'smooth', 0, 15.1, 16.3, 3.15, 3.15, -0.95, 0.65],
    ];

    const poseAt = t => rig.poseAt(t, { body: BODY_TRACK, face: FACE_TRACK, eye: EYE_TRACK });

    // All three sheets stay in underlay (behind pocketMaskMarkup) for their ENTIRE flight!
    // Because they pop straight UP into open sky above Nook's brow and drop straight back DOWN
    // into Nook's pocket without ever falling to the floor, keeping them behind pocketMaskMarkup
    // guarantees 100% seamless pocket emergence and tuck with zero z-order flips or face overlap!
    const PAPERS = [
        // 0: Left dark sheet — arcs high-left, hangs briefly in open sky, drops into left-lunging Nook
        {
            t0: 55, tApex: 440, tCatch: 945,
            slotX: 17.0, catchSlotX: 19.0,
            apexX: 11.4, apexY: 4.8,
            rot0: -10, apexRot: -24, catchRot: -6,
            size: 6.1, accent: false, flutter: false,
        },
        // 1: Right dark sheet — higher hang-time on the right, caught on Nook's right dash
        {
            t0: 78, tApex: 760, tCatch: 1570,
            slotX: 21.8, catchSlotX: 19.8,
            apexX: 21.6, apexY: 4.6,
            rot0: 10, apexRot: 26, catchRot: 6,
            size: 6.1, accent: false, flutter: false,
        },
        // 2: Hero accent sheet — rockets highest, drifts slowly back-and-forth in a comic leaf-flutter
        //    across the open top sky before plunging into Nook's center pocket!
        {
            t0: 112, tApex: 620, tCatch: 2725,
            slotX: 19.6, catchSlotX: 19.2,
            apexX: 17.6, apexY: 4.6,
            rot0: 4, apexRot: 18, catchRot: 0,
            size: 6.5, accent: true, flutter: true,
        },
    ];

    function samplePaper(p, elapsed, body, face, rig) {
        if (elapsed <= p.t0 || elapsed >= p.tCatch) return null;
        const launchPose = poseAt(p.t0);
        const [x0, y0] = rig.worldPoint(launchPose.body, p.slotX, 9 - launchPose.face.brow + 4.4);
        const [tx, ty] = rig.worldPoint(body, p.catchSlotX, 9 - face.brow + 4.8);

        let cx, cy, angle;
        if (p.flutter) {
            const riseEnd = 520;
            const dropStart = 2360;
            if (elapsed < riseEnd) {
                const u = rig.EASING.out((elapsed - p.t0) / (riseEnd - p.t0));
                cx = rig.lerp(x0, 17.6, u);
                cy = rig.lerp(y0, 4.6, u);
                angle = rig.lerp(p.rot0, -24, u);
            } else if (elapsed < dropStart) {
                // Lazy buoyant S-flutter back and forth across top sky while Nook shuffles below!
                const f = (elapsed - riseEnd) / (dropStart - riseEnd);
                const wave = Math.sin(f * Math.PI * 3);
                const driftCenter = rig.lerp(17.6, 19.0, f);
                cx = driftCenter - 4.8 * wave * (1 - 0.25 * f);
                cy = rig.lerp(4.6, 6.8, rig.EASING.in(f)) - 0.85 * Math.abs(wave) * (1 - 0.35 * f);
                angle = -24 * Math.cos(f * Math.PI * 3) * (1 - 0.25 * f);
            } else {
                // Brisk final plunge straight into Nook's open pocket
                const d = (elapsed - dropStart) / (p.tCatch - dropStart);
                const easeY = rig.EASING.heavyIn(d);
                const easeX = rig.EASING.smooth(d);
                // Match exact coordinates at elapsed = dropStart (f = 1: sin(3pi)=0, cos(3pi)=-1)
                cx = rig.lerp(19.0, tx, easeX);
                cy = rig.lerp(6.8, ty, easeY);
                angle = rig.lerp(18.0, p.catchRot, easeX);
            }
        } else if (elapsed < p.tApex) {
            const u = rig.EASING.out((elapsed - p.t0) / (p.tApex - p.t0));
            cx = rig.lerp(x0, p.apexX, u);
            cy = rig.lerp(y0, p.apexY, u);
            angle = rig.lerp(p.rot0, p.apexRot, u);
        } else {
            const d = (elapsed - p.tApex) / (p.tCatch - p.tApex);
            const easeX = rig.EASING.smooth(d);
            const easeY = rig.EASING.heavyIn(d);
            cx = rig.lerp(p.apexX, tx, easeX);
            cy = rig.lerp(p.apexY, ty, easeY);
            angle = rig.lerp(p.apexRot, p.catchRot, easeX);
        }

        return { cx, cy, angle, size: p.size, accent: p.accent };
    }

    function renderOverlay(elapsed, colors, rig) {
        let fx = '';
        fx += rig.actionLines({ lines: CLICK_BURST, elapsed, start: 10, end: 140, colors, stagger: 5 });

        // Proud sparkle on smug victory hold
        if (elapsed > 2860 && elapsed < 3260) {
            const u = (elapsed - 2860) / 400;
            const pop = Math.sin(Math.PI * Math.pow(u, 0.72));
            fx += rig.sparkleMarkup({
                cx: 24.8,
                cy: 4.9 - 0.55 * u,
                size: 1.9 * pop,
                angle: rig.lerp(-14, 34, u),
                color: colors.accent,
                opacity: rig.clamp(pop * 1.1, 0, 1),
                halo: colors.bg,
            });
        }
        return fx;
    }

    return {
        id: 'clicked-spill-juggle',
        family: 'Clicked',
        variant: 'Paper Spill · Mid-Air Save',
        order: 191,
        description: 'Clicking blasts three sheets straight into the air; Nook refuses to let any drop, darting left and right to catch the first two out of open sky, shuffling under the lazily fluttering hero sheet, and beaming smugly after the final catch.',
        duration: DURATION,
        keyTimes: [0, 50, 260, 740, 1380, 1920, 2180, 2940, DURATION],
        render(elapsed, colors, rig) {
            const { body, face, eye } = poseAt(elapsed);

            let eyeCustom = null;
            if (elapsed >= 150 && elapsed < 530) {
                eyeCustom = ringEyeMarkup(rig.trackAt(RING_EYE_TRACK, elapsed) || [1, 16, 15.9, 2.95, 3.2, 0, 0.35], colors);
            }

            let behindPapers = '';
            for (let i = 0; i < PAPERS.length; i++) {
                const st = samplePaper(PAPERS[i], elapsed, body, face, rig);
                if (!st) continue;
                behindPapers += paperMarkup(st, colors);
            }

            const underlay = behindPapers
                ? behindPapers + rig.pocketMaskMarkup(body, face, colors)
                : '';

            return rig.composeSvg({
                colors,
                pose: { body, face, eye },
                eyeCustom,
                underlay,
                overlay: renderOverlay(elapsed, colors, rig),
                shadow: null,
            });
        },
    };
});
