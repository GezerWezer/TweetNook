'use strict';
(function (root, factory) {
    const node = typeof module !== 'undefined' && module.exports;
    const rig = node ? require('../rig.js') : root.NookRig;
    const spill = node ? require('./families/spill.js') : root.NookFamilies['spill'];
    rig.defineAnim(factory(rig, spill), root, node && module);
})(typeof globalThis !== 'undefined' ? globalThis : this, function (rig, spill) {
    const { CLICK_BURST, cubicPt, paperMarkup, ringEyeMarkup } = spill;
    const DURATION = 3700;

    // Instant click slam (50ms) pops three archive sheets out of Nook's top slot: two dark sheets
    // arc wide onto the left and right floor while the bright hero sheet hangs high and flutters
    // down front-center. Nook stares down in horrified disbelief, scoops each side sheet up in an
    // exterior arc into its pocket, flicks the last accent sheet high for a center leap catch,
    // and puffs up with a relieved exhale grin.
    // [tMs, easing, hop, shiftX, stretch, lean, tilt]
    const BODY_TRACK = [
        [0, null, 0, 0, 0, 0, 0],
        // Instant tactile click slam
        [50, 'snap', -2.05, -0.30, -0.24, -0.75, -6.2],
        [105, 'linear', -1.95, -0.25, -0.22, -0.68, -5.6],
        // Spring open (staying slightly low so the erupting sheets have clean sky headroom)
        [225, 'backOut', -0.45, 0.08, 0.02, 0.22, 1.4],
        [370, 'smooth', 0.35, 0.04, 0.03, 0.08, 0.5],
        // Rise slightly clear of the floor papers; horrified double-take left, then right
        [520, 'snap', 0.45, -0.50, 0.02, -0.72, -5.0],
        [780, 'smooth', 0.40, -0.48, 0.015, -0.66, -4.6],
        [930, 'snap', 0.45, 0.50, 0.02, 0.72, 5.0],
        [1155, 'smooth', 0.38, 0.44, 0.015, 0.64, 4.4],
        // Beat 3 — Scoop Left (Sheet 0): dip & shovel left, flick upward, crouch-gulp
        [1395, 'snap', -1.15, -1.20, -0.14, -0.90, -7.2],
        [1555, 'backOut', 0.15, -0.65, 0.04, 0.25, 2.2],
        [1715, 'smooth', -0.25, -0.40, 0.01, -0.10, -0.8],
        [1870, 'heavyIn', -1.20, -0.25, -0.14, -0.12, -0.8],
        [1975, 'out', -0.40, -0.08, -0.02, 0.12, 0.8],
        // Beat 4 — Scoop Right (Sheet 1): zip right, flick upward, crouch-gulp
        [2105, 'snap', -1.15, 1.20, -0.14, 0.90, 7.2],
        [2265, 'backOut', 0.15, 0.65, 0.04, -0.25, -2.2],
        [2415, 'smooth', -0.25, 0.40, 0.01, 0.10, 0.8],
        [2550, 'heavyIn', -1.10, 0.20, -0.13, 0.08, 0.6],
        // Beat 5 — Flick Hero Accent Sheet (Sheet 2) high, stay low to open sky headroom, deep gulp
        [2665, 'snap', -1.00, -0.70, -0.12, -0.60, -5.4],
        [2815, 'backOut', -0.25, 0.05, 0.02, 0.16, 1.4],
        [2955, 'smooth', -0.10, 0, 0.03, 0, 0],
        [3125, 'heavyIn', -1.65, 0, -0.19, 0, 0],
        // Beat 6 — Relieved exhale puff, warm hold, unhurried settle
        [3295, 'backOut', 0.48, 0, 0.06, -0.16, -1.6],
        [3490, 'smooth', 0.22, 0, 0.025, -0.08, -0.8],
        [DURATION, 'smooth', 0, 0, 0, 0, 0],
    ];

    // [tMs, easing, ear, earShift, brow, cheek, smile, footLift, frown]
    const FACE_TRACK = [
        [0, null, 0, 0, 0, 0, 0, 0, 0],
        [52, 'snap', -1.15, -0.38, -0.85, -0.35, -8, 0, 0],
        [108, 'linear', -1.08, -0.34, -0.80, -0.32, -8, 0, 0],
        // Horrified spring open
        [235, 'backOut', 1.05, 0.18, 0.35, -0.25, -6, 0.65, 0.35],
        [385, 'smooth', 0.80, 0.05, 0.18, -0.25, -6, 0, 0.55],
        // Staring down left, then down right at the floor mess
        [535, 'snap', 0.55, -0.35, -0.15, -0.28, -6, 0, 0.72],
        [795, 'smooth', 0.50, -0.32, -0.15, -0.28, -6, 0, 0.72],
        [945, 'snap', 0.55, 0.35, -0.15, -0.28, -6, 0, 0.78],
        [1170, 'smooth', 0.45, 0.28, -0.18, -0.25, -5, 0, 0.68],
        // Determined scoop left
        [1280, 'out', 0.15, -0.18, -0.22, 0.10, 1, 0.20, 0],
        [1410, 'snap', -0.40, -0.32, -0.18, 0.25, 3, 0.55, 0],
        [1570, 'backOut', 0.85, -0.18, 0.45, 0.50, 6, 0.75, 0],
        [1730, 'smooth', 0.72, -0.08, 0.48, 0.48, 6, 0.20, 0],
        [1885, 'heavyIn', 0.10, -0.05, -0.30, 0.85, 9, 0, 0],
        [1990, 'out', 0.45, 0.08, 0.18, 0.42, 5, 0.25, 0],
        // Determined scoop right
        [2120, 'snap', -0.40, 0.32, -0.18, 0.25, 3, 0.55, 0],
        [2280, 'backOut', 0.85, 0.18, 0.45, 0.55, 6, 0.75, 0],
        [2430, 'smooth', 0.72, 0.08, 0.48, 0.52, 6, 0.20, 0],
        [2565, 'heavyIn', 0.10, 0.05, -0.35, 0.85, 9, 0, 0],
        // Flick hero accent sheet & center leap catch
        [2680, 'snap', -0.25, -0.25, -0.20, 0.40, 5, 1.25, 0],
        [2830, 'backOut', 0.90, 0.08, 0.50, 0.65, 7, 0.50, 0],
        [2970, 'smooth', 0.85, 0, 0.52, 0.60, 7, 0.35, 0],
        [3140, 'heavyIn', 0.05, 0, -0.38, 1.00, 11, 0, 0],
        // Relieved beaming exhale
        [3335, 'backOut', 0.92, 0.08, 0.32, 1.45, 15, 0.22, 0],
        [3520, 'smooth', 0.55, 0.04, 0.18, 0.95, 10, 0.08, 0],
        [DURATION, 'smooth', 0, 0, 0, 0, 0, 0, 0],
    ];

    // [tMs, easing, rise, gazeX, lift, slant, widthScale]
    // Exact boundary matches with eyeMorphArc:
    // - entry at 155ms: [4.0, 0, 0.25, 0, 1.0] -> archGazeX=0, archLift=0.25
    // - exit  at 1265ms: [4.0, -1.25, 0, 0, 1.0] -> archGazeX=-1.25, archLift=0
    const EYE_TRACK = [
        [0, null, 4.0, 0, 0, 0, 1.0],
        [45, 'snap', 0.50, -0.15, -0.08, -0.08, 1.05],
        [105, 'linear', 0.55, -0.12, -0.06, -0.06, 1.04],
        [155, 'out', 4.0, 0, 0.25, 0, 1.0],
        // Shocked O-ring eye morph runs 155..1265ms
        [1265, 'linear', 4.0, -1.15, 0, 0, 1.0],
        // Left scoop: focus down-left, track flung sheet up into slot, gulp blink
        [1395, 'snap', 3.45, -1.22, -0.08, -0.16, 0.96],
        [1555, 'out', 4.35, -0.95, 0.78, -0.10, 0.96],
        [1715, 'smooth', 4.35, -0.28, 0.88, -0.04, 0.97],
        [1870, 'in', 1.35, -0.12, 0.45, 0, 1.04],
        [1985, 'out', 3.65, 0.40, 0.28, 0, 0.99],
        // Right scoop: focus down-right, track flung sheet up into slot, gulp blink
        [2105, 'snap', 3.45, 1.22, -0.08, 0.16, 0.96],
        [2265, 'out', 4.35, 0.95, 0.78, 0.10, 0.96],
        [2415, 'smooth', 4.40, 0.30, 0.92, 0.04, 0.97],
        [2550, 'in', 1.40, 0.12, 0.45, 0, 1.04],
        // Flick hero accent sheet: glance down-center, look high up to catch, deep gulp blink
        [2665, 'snap', 3.45, 0.35, -0.05, 0.10, 0.98],
        [2825, 'out', 4.55, 0.55, 0.95, 0.06, 0.96],
        [2960, 'smooth', 4.55, 0.08, 1.02, 0, 0.96],
        [3125, 'in', 0.85, 0, 0.48, 0, 1.04],
        // Warm, curved relieved crescent grin & snappy blink-back to neutral
        [3270, 'backOut', -1.72, 0.05, 2.68, -0.05, 0.90],
        [3475, 'smooth', -1.60, 0.04, 2.58, -0.04, 0.91],
        [3595, 'out', 3.45, 0, 0.25, 0, 1.00],
        [DURATION, 'smooth', 4.0, 0, 0, 0, 1.0],
    ];

    // Wide shocked O-eye morphing continuously out of the arch at 155ms, looking down-left
    // then down-right at the scattered papers, and unfolding cleanly back into the arch at 1265ms.
    // [tMs, easing, morph, cx, cy, rx, ry, archGazeX, archLift]
    const RING_EYE_TRACK = [
        [155, null, 0, 16.0, 16.5, 2.95, 3.25, 0, 0.25],
        [265, 'out', 1, 16.0, 16.3, 2.95, 3.25, 0, 0.25],
        [385, 'smooth', 1, 16.1, 16.6, 2.90, 3.15, 0, 0.25],
        // Snap down-left at Sheet 0
        [525, 'snap', 1, 13.9, 17.8, 2.80, 3.00, 0, 0.25],
        [785, 'smooth', 1, 14.0, 17.9, 2.80, 3.00, 0, 0.25],
        // Snap down-right at Sheet 2 & Sheet 1
        [935, 'snap', 1, 17.9, 17.8, 2.80, 3.00, -1.15, 0],
        [1155, 'smooth', 1, 17.6, 17.8, 2.80, 2.95, -1.15, 0],
        // Unfold directly into left-looking arch [4.0, -1.15, 0, 0, 1.0]
        [1265, 'smooth', 0, 15.2, 17.8, 3.15, 3.15, -1.15, 0],
    ];

    const poseAt = t => rig.poseAt(t, { body: BODY_TRACK, face: FACE_TRACK, eye: EYE_TRACK });

    // Three chunky, unmistakable archive sheets:
    // - Launch curves emerge vertically out of the top slot behind pocketMaskMarkup, flip to
    //   foreground ONLY while cleanly above Nook's brow in open sky, and sweep around the outer
    //   flanks so no sheet crosses Nook's eye.
    // - Floor rest positions stay inside the flat bottom span [8.2..23.8] with zero rx=7.5 corner clip.
    // - Scoop curves sweep up outside Nook's walls into open sky, flip behindSlot invisibly above
    //   the brow, and plunge full-size behind pocketMaskMarkup into the pocket.
    const PAPERS = [
        // 0: Left dark sheet
        {
            t0: 55, tLand: 455, tRest: 575, tScoop: 1405, tCatch: 1860,
            slotX: 17.4, catchSlotX: 19.2,
            launchP1: [16.6, -2.4], launchP2: [1.0, 5.0],
            launchFlipU: 0.30,
            floorX: 8.2, floorY: 27.2, skid: 0.7, bounceH: 1.5,
            rot0: -8, launchSpin: -185, floorRot: -20,
            scoopP1: [3.2, 4.5], scoopP2: [20.0, -5.5],
            scoopFlipU: 0.56, scoopSpin: 215,
            size: 6.1, accent: false, flutter: false,
        },
        // 1: Right dark sheet
        {
            t0: 74, tLand: 500, tRest: 620, tScoop: 2105, tCatch: 2545,
            slotX: 21.8, catchSlotX: 19.6,
            launchP1: [22.6, -2.6], launchP2: [31.0, 5.0],
            launchFlipU: 0.30,
            floorX: 23.8, floorY: 27.2, skid: -0.7, bounceH: 1.5,
            rot0: 10, launchSpin: 195, floorRot: 22,
            scoopP1: [29.8, 10.5], scoopP2: [20.6, -7.5],
            scoopFlipU: 0.58, scoopSpin: -215,
            size: 6.1, accent: false, flutter: false,
        },
        // 2: Hero accent sheet — pops highest into open sky after burst clears, flutters down
        //    along the right flank to land front-center, then arcs cleanly over center into pocket!
        {
            t0: 112, tLand: 760, tRest: 875, tScoop: 2655, tCatch: 3125,
            slotX: 19.6, catchSlotX: 19.4,
            launchP1: [19.8, -4.5], launchP2: [29.4, 7.0],
            launchFlipU: 0.24,
            floorX: 16.4, floorY: 27.5, skid: -0.5, bounceH: 1.35,
            rot0: 4, launchSpin: 0, floorRot: 9,
            scoopP1: [28.8, 13.0], scoopP2: [20.6, -4.8],
            scoopFlipU: 0.58, scoopSpin: -360,
            size: 6.5, accent: true, flutter: true,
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

            if (p.flutter) {
                // Fast pop straight into open sky (0..0.34), then buoyant paper-leaf flutter down
                // along the right flank so it stays completely clear of Nook's shocked eye!
                const riseEnd = 0.30;
                if (rawU < riseEnd) {
                    const r = rig.EASING.out(rawU / riseEnd);
                    cx = rig.lerp(p0[0], 20.6, r);
                    cy = rig.lerp(p0[1], 4.2, r);
                    angle = rig.lerp(p.rot0, 22, r);
                    behindSlot = rawU < p.launchFlipU;
                } else {
                    const f = (rawU - riseEnd) / (1 - riseEnd);
                    const easeF = 0.35 * f + 0.65 * rig.EASING.smooth(f);
                    const [bx, by] = cubicPt([20.6, 4.2], [28.4, 7.5], [27.2, 23.0], p3, easeF);
                    const sway = Math.sin(f * Math.PI * 2.2) * (1 - f);
                    cx = bx + 1.35 * sway;
                    cy = by - 0.85 * Math.abs(sway);
                    angle = rig.lerp(22, p.floorRot, f) + 26 * Math.sin(f * Math.PI * 2.2) * (1 - 0.55 * f);
                    behindSlot = false;
                }
            } else {
                // Brisk ballistic pop out of slot and wide exterior arc to the floor
                const u = 0.30 * rawU + 0.70 * (1 - (1 - rawU) ** 1.45);
                [cx, cy] = cubicPt(p0, p.launchP1, p.launchP2, p3, u);
                angle = rig.lerp(p.rot0, p.floorRot + p.launchSpin, 1 - (1 - rawU) ** 1.4);
                behindSlot = rawU < p.launchFlipU;
            }
        } else if (elapsed < p.tRest) {
            // Crisp floor slap-bounce with brief contact squash
            const u = (elapsed - p.tLand) / (p.tRest - p.tLand);
            cx = rig.lerp(p.floorX - p.skid, p.floorX, rig.EASING.out(u));
            cy = p.floorY - p.bounceH * Math.sin(Math.PI * u);
            angle = p.floorRot + (1 - u) * (p.floorRot < 0 ? -9 : 9);
            const slap = Math.exp(-5.5 * u) * Math.cos(u * Math.PI);
            sx = 1 + 0.14 * slap;
            sy = 1 - 0.14 * slap;
        } else if (elapsed < p.tScoop) {
            // Sitting cleanly on the floor around Nook's feet
            cx = p.floorX;
            cy = p.floorY;
            angle = p.floorRot;
        } else {
            // Shoveled off the floor along a wide exterior arc into open sky, flipping behindSlot
            // invisibly at the apex before plunging full-size behind pocketMaskMarkup.
            const rawU = (elapsed - p.tScoop) / (p.tCatch - p.tScoop);
            const p0 = [p.floorX, p.floorY];
            const p3 = rig.worldPoint(body, p.catchSlotX, 9 - face.brow + 4.8);
            // Brisk ballistic takeoff from the floor, brief hang near the open-sky apex, swift plunge
            const u = rig.clamp(rawU + 0.08 * Math.sin(2 * Math.PI * rawU), 0, 1);
            [cx, cy] = cubicPt(p0, p.scoopP1, p.scoopP2, p3, u);
            const spinEnd = rig.clamp((rawU - 0.70) / 0.30, 0, 1);
            const spinAngle = rig.lerp(p.floorRot, p.floorRot + p.scoopSpin, rig.EASING.out(rawU));
            angle = rig.lerp(spinAngle, p.scoopSpin < 0 ? -360 : 360, rig.EASING.smooth(spinEnd));
            behindSlot = rawU >= p.scoopFlipU;
        }

        return { cx, cy, angle, sx, sy, behindSlot, size: p.size, accent: p.accent };
    }

    function renderOverlay(elapsed, body, face, colors, rig) {
        let fx = '';
        fx += rig.actionLines({ lines: CLICK_BURST, elapsed, start: 10, end: 140, colors, stagger: 5 });

        // Startled sweat drop pinned in clean upper-right open sky, fading cleanly before brow corner
        if (elapsed > 500 && elapsed < 1055) {
            const u = (elapsed - 500) / 555;
            const pop = rig.EASING.backOut(rig.clamp(u / 0.18, 0, 1));
            const fade = u > 0.72 ? 1 - (u - 0.72) / 0.28 : 1;
            const [sx, sy] = rig.worldPoint(body, 25.0, 4.9 - 0.25 * face.brow + 1.55 * rig.EASING.in(u));
            fx += rig.dropletMarkup({
                cx: sx,
                cy: sy,
                size: 3.15 * rig.clamp(pop, 0, 1.12),
                angle: body.tilt * 0.35,
                color: colors.accent,
                opacity: fade,
                halo: colors.bg,
            });
        }

        // Crisp relief sparkle cleanly clear of the top-right rounded corner
        if (elapsed > 3190 && elapsed < 3555) {
            const u = (elapsed - 3190) / 365;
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
        id: 'clicked-spill',
        family: 'Clicked',
        variant: 'Paper Spill & Scramble',
        order: 190,
        description: 'Clicking slams Nook and bursts three archive sheets out of its slot—two slap onto the floor while the bright hero sheet flutters down front-center; Nook stares in horror, scoops each sheet back into its pocket in wide exterior arcs, catches the last one mid-leap, and exhales with a relieved grin.',
        duration: DURATION,
        keyTimes: [0, 50, 260, 740, 1410, 1870, 2115, 2945, DURATION],
        render(elapsed, colors, rig) {
            const { body, face, eye } = poseAt(elapsed);

            let eyeCustom = null;
            if (elapsed >= 155 && elapsed < 1265) {
                eyeCustom = ringEyeMarkup(rig.trackAt(RING_EYE_TRACK, elapsed) || [1, 16, 17.2, 2.85, 3.05, 0, 0], colors);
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

            const overlay = frontPapers + renderOverlay(elapsed, body, face, colors, rig);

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
