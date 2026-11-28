'use strict';
(function (root, factory) {
    const node = typeof module !== 'undefined' && module.exports;
    const rig = node ? require('../rig.js') : root.NookRig;
    const spill = node ? require('./families/spill.js') : root.NookFamilies['spill'];
    rig.defineAnim(factory(rig, spill), root, node && module);
})(typeof globalThis !== 'undefined' ? globalThis : this, function (rig, spill) {
    const { CLICK_BURST, cubicPt, paperMarkup } = spill;
    const DURATION = 3850;

    // Straggler Bonk variant: clicking spills two dark sheets onto the floor while launching the
    // bright hero accent sheet completely out of frame overhead. Nook briskly scoops the two floor
    // sheets back in and beams proudly ("all done!")—only for the straggler accent sheet to drop
    // straight from the sky and bonk onto Nook's brow! Nook winces with an X-eye, blinks sheepishly
    // up at it, taps it cleanly into its pocket, and settles with a sheepish grin.
    // [tMs, easing, hop, shiftX, stretch, lean, tilt]
    const BODY_TRACK = [
        [0, null, 0, 0, 0, 0, 0],
        // Instant click slam
        [50, 'snap', -2.05, -0.25, -0.24, -0.70, -6.0],
        [105, 'linear', -1.95, -0.22, -0.22, -0.62, -5.4],
        // Rebound & quick glance down at the 2 floor sheets (oblivious to the 3rd in orbit!)
        [235, 'backOut', -0.20, 0.08, 0.02, 0.18, 1.2],
        [435, 'smooth', 0.35, -0.25, 0.02, -0.35, -2.8],
        [595, 'smooth', 0.30, 0.20, 0.015, 0.25, 2.0],
        // Quick Scoop Left (Sheet 0)
        [755, 'snap', -1.15, -1.20, -0.14, -0.88, -7.0],
        [910, 'backOut', 0.15, -0.60, 0.04, 0.25, 2.0],
        [1175, 'heavyIn', -1.20, -0.25, -0.14, -0.12, -0.8],
        [1275, 'out', -0.35, 0.05, -0.02, 0.15, 1.0],
        // Quick Scoop Right (Sheet 1)
        [1415, 'snap', -1.15, 1.20, -0.14, 0.88, 7.0],
        [1565, 'backOut', 0.15, 0.60, 0.04, -0.25, -2.0],
        [1795, 'heavyIn', -1.25, 0.20, -0.15, 0.10, 0.6],
        // Premature proud victory pose! ("All done!")
        [2005, 'backOut', 0.45, 0, 0.055, -0.24, -2.6],
        [2385, 'smooth', 0.35, 0, 0.04, -0.18, -2.0],
        // BONK!! Straggler accent sheet slaps straight onto Nook's brow at 2495ms!
        [2510, 'snap', -1.75, 0.15, -0.22, 0.48, 4.6],
        [2690, 'out', -1.20, 0.10, -0.13, 0.28, 2.8],
        [2840, 'smooth', -1.10, 0.05, -0.11, 0.12, 1.2],
        // One crisp desk-tap hop to slide the straggler down into the pocket!
        [2975, 'out', 0.68, 0, 0.05, -0.15, -1.2],
        [3125, 'heavyIn', -1.30, 0, -0.16, 0.12, 0.8],
        // Sheepish amused recovery & calm settle
        [3345, 'backOut', 0.40, 0, 0.05, -0.28, -3.2],
        [3615, 'smooth', 0.16, 0, 0.02, -0.14, -1.6],
        [DURATION, 'smooth', 0, 0, 0, 0, 0],
    ];

    // [tMs, easing, ear, earShift, brow, cheek, smile, footLift, frown]
    const FACE_TRACK = [
        [0, null, 0, 0, 0, 0, 0, 0, 0],
        [52, 'snap', -1.15, -0.35, -0.85, -0.35, -8, 0, 0],
        [108, 'linear', -1.08, -0.30, -0.80, -0.32, -8, 0, 0],
        // Quick alert glance down
        [245, 'backOut', 0.90, 0.15, 0.30, -0.15, -4, 0.45, 0.25],
        [450, 'smooth', 0.35, -0.22, -0.15, -0.15, -3, 0, 0.35],
        [610, 'smooth', 0.30, 0.18, -0.15, -0.10, -2, 0, 0.25],
        // Quick left scoop
        [770, 'snap', -0.40, -0.30, -0.18, 0.25, 3, 0.55, 0],
        [925, 'backOut', 0.82, -0.16, 0.45, 0.50, 6, 0.70, 0],
        [1190, 'heavyIn', 0.10, -0.05, -0.30, 0.85, 9, 0, 0],
        [1290, 'out', 0.45, 0.08, 0.18, 0.42, 5, 0.25, 0],
        // Quick right scoop
        [1430, 'snap', -0.40, 0.30, -0.18, 0.25, 3, 0.55, 0],
        [1580, 'backOut', 0.82, 0.16, 0.45, 0.52, 6, 0.70, 0],
        [1810, 'heavyIn', 0.08, 0.05, -0.32, 0.92, 10, 0, 0],
        // Premature proud grin
        [2025, 'backOut', 0.95, 0.10, 0.32, 1.48, 15, 0.25, 0],
        [2395, 'smooth', 0.82, 0.06, 0.28, 1.38, 14, 0.12, 0],
        // BONK! Flattened ear & brow, startled frown!
        [2515, 'snap', -1.05, -0.25, -0.62, -0.28, -7, 0, 0.45],
        [2705, 'out', -0.35, -0.10, -0.12, -0.10, -2, 0, 0.25],
        [2855, 'smooth', 0.35, 0.05, 0.22, 0.15, 2, 0, 0],
        // Desk-tap hop to tuck straggler
        [2990, 'out', 0.42, -0.06, 0.46, 0.25, 3, 0.58, 0],
        [3140, 'heavyIn', -0.35, 0, -0.32, 0.90, 10, 0, 0],
        // Sheepish grin & settle
        [3365, 'backOut', 0.88, 0.12, 0.28, 1.38, 14, 0.20, 0],
        [3630, 'smooth', 0.45, 0.05, 0.14, 0.78, 8, 0.05, 0],
        [DURATION, 'smooth', 0, 0, 0, 0, 0, 0, 0],
    ];

    // [tMs, easing, rise, gazeX, lift, slant, widthScale]
    // Exact eyeMorphX boundaries:
    // - entry at 2450ms: [4.0, 0, 0.15, 0, 1.0] -> archGazeX=0, archLift=0.15
    // - exit  at 2835ms: [4.0, 0.25, 0.75, 0, 1.0] -> archGazeX=0.25, archLift=0.75
    const EYE_TRACK = [
        [0, null, 4.0, 0, 0, 0, 1.0],
        [45, 'snap', 0.50, -0.15, -0.08, -0.08, 1.05],
        [105, 'linear', 0.55, -0.10, -0.06, -0.06, 1.04],
        [240, 'out', 4.30, 0, 0.20, 0, 0.98],
        [445, 'smooth', 3.40, -1.05, -0.10, -0.15, 0.98],
        [600, 'smooth', 3.40, 0.95, -0.10, 0.15, 0.98],
        // Left scoop
        [755, 'snap', 3.45, -1.22, -0.08, -0.16, 0.96],
        [915, 'out', 4.35, -0.90, 0.78, -0.10, 0.96],
        [1175, 'in', 1.30, -0.12, 0.45, 0, 1.04],
        [1280, 'out', 3.65, 0.45, 0.30, 0, 0.99],
        // Right scoop
        [1415, 'snap', 3.45, 1.22, -0.08, 0.16, 0.96],
        [1570, 'out', 4.35, 0.90, 0.78, 0.10, 0.96],
        [1795, 'in', 1.20, 0.10, 0.45, 0, 1.04],
        // Premature proud crescent grin!
        [1995, 'backOut', -1.62, 0.05, 2.60, -0.05, 0.91],
        [2355, 'smooth', -1.52, 0.04, 2.50, -0.04, 0.91],
        // Snap open right before BONK so eyeMorphX enters seamlessly at 2450ms!
        [2450, 'snap', 4.0, 0, 0.15, 0, 1.0],
        // Startled X-eye bonk morph runs 2450..2835ms!
        [2835, 'linear', 4.0, 0.25, 0.75, 0, 1.0],
        // Sheepish glance up at the perched sheet, then tap-tuck blink
        [2980, 'out', 4.30, 0.28, 0.88, 0.06, 0.97],
        [3125, 'in', 1.25, 0, 0.45, 0, 1.04],
        // Sheepish amused crescent grin & settle
        [3340, 'backOut', -1.52, 0.08, 2.52, -0.12, 0.92],
        [3600, 'smooth', -1.35, 0.06, 2.38, -0.08, 0.93],
        [3735, 'out', 3.40, 0, 0.26, 0, 1.00],
        [DURATION, 'smooth', 4.0, 0, 0, 0, 1.0],
    ];

    // Continuous scissor X-eye morph for the head-bonk beat (2450..2835ms)
    // [tMs, easing, morph, cx, cy, size, angle, archGazeX, archLift]
    const BONK_EYE_TRACK = [
        [2450, null, 0, 16.0, 17.0, 2.75, 0, 0, 0.15],
        [2515, 'snap', 1, 16.0, 17.2, 2.85, 6, 0, 0.15],
        [2685, 'smooth', 1, 16.1, 17.1, 2.70, -4, 0.25, 0.75],
        [2835, 'out', 0, 16.2, 16.8, 2.70, 0, 0.25, 0.75],
    ];

    const poseAt = t => rig.poseAt(t, { body: BODY_TRACK, face: FACE_TRACK, eye: EYE_TRACK });

    // Two dark sheets spill left & right onto the floor for a brisk tidy-up
    const FLOOR_PAPERS = [
        {
            t0: 55, tLand: 410, tRest: 515, tScoop: 760, tCatch: 1180,
            slotX: 17.4, catchSlotX: 19.2,
            launchP1: [16.6, -2.2], launchP2: [1.0, 5.2], launchFlipU: 0.30,
            floorX: 8.4, floorY: 27.2, skid: 0.7, bounceH: 1.4,
            rot0: -8, launchSpin: -180, floorRot: -20,
            scoopP1: [3.2, 4.5], scoopP2: [20.0, -5.5],
            scoopFlipU: 0.56, scoopSpin: 215,
            size: 6.1,
        },
        {
            t0: 74, tLand: 445, tRest: 550, tScoop: 1420, tCatch: 1800,
            slotX: 21.8, catchSlotX: 19.6,
            launchP1: [22.6, -2.4], launchP2: [31.0, 5.2], launchFlipU: 0.30,
            floorX: 23.6, floorY: 27.2, skid: -0.7, bounceH: 1.4,
            rot0: 10, launchSpin: 185, floorRot: 22,
            scoopP1: [29.8, 10.5], scoopP2: [20.6, -7.0],
            scoopFlipU: 0.58, scoopSpin: -215,
            size: 6.1,
        },
    ];

    function sampleFloorPaper(p, elapsed, body, face, rig) {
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
        } else if (elapsed < p.tScoop) {
            cx = p.floorX;
            cy = p.floorY;
            angle = p.floorRot;
        } else {
            const rawU = (elapsed - p.tScoop) / (p.tCatch - p.tScoop);
            const p0 = [p.floorX, p.floorY];
            const p3 = rig.worldPoint(body, p.catchSlotX, 9 - face.brow + 4.8);
            const u = rig.clamp(rawU + 0.08 * Math.sin(2 * Math.PI * rawU), 0, 1);
            [cx, cy] = cubicPt(p0, p.scoopP1, p.scoopP2, p3, u);
            const spinEnd = rig.clamp((rawU - 0.70) / 0.30, 0, 1);
            const spinAngle = rig.lerp(p.floorRot, p.floorRot + p.scoopSpin, rig.EASING.out(rawU));
            angle = rig.lerp(spinAngle, p.scoopSpin < 0 ? -360 : 360, rig.EASING.smooth(spinEnd));
            behindSlot = rawU >= p.scoopFlipU;
        }

        return { cx, cy, angle, sx, sy, behindSlot, size: p.size };
    }

    // Hero accent straggler: shoots straight UP out of the tile into orbit (108..330ms), stays
    // off-screen while Nook tidies and celebrates, then plummets straight back onto Nook's brow
    // (2340..2495ms), perches crookedly during the X-eye bonk (2495..2940ms), and slides cleanly
    // into Nook's pocket behind pocketMaskMarkup on the desk-tap slam (2940..3145ms)!
    function sampleStraggler(elapsed, body, face, rig) {
        if (elapsed > 108 && elapsed < 330) {
            // Rocket straight out of the top rim
            const u = (elapsed - 108) / (330 - 108);
            const launchPose = poseAt(108);
            const [x0, y0] = rig.worldPoint(launchPose.body, 19.6, 9 - launchPose.face.brow + 4.4);
            const cx = rig.lerp(x0, 19.8, u);
            const cy = rig.lerp(y0, -8.0, 1 - (1 - u) ** 1.35);
            const angle = rig.lerp(4, 155, u);
            return { cx, cy, angle, sx: 1, sy: 1, opacity: 1 };
        }
        if (elapsed > 2340 && elapsed < 3145) {
            const browY = 9 - face.brow;
            if (elapsed < 2495) {
                // Fast vertical plummet straight from above the frame onto Nook's brow!
                const u = (elapsed - 2340) / (2495 - 2340);
                const [tx, ty] = rig.worldPoint(body, 19.8, browY - 3.35);
                const cx = rig.lerp(19.6, tx, u);
                const cy = rig.lerp(-7.5, ty, rig.EASING.heavyIn(u));
                const angle = rig.lerp(-18, 16 + body.tilt, u);
                // Fade entry slightly across y < -1 so the top halo never notches the tile rim early
                const opacity = rig.clamp((cy + 5.5) / 3.0, 0, 1);
                return { cx, cy, angle, sx: 1, sy: 1, opacity };
            }
            if (elapsed < 2945) {
                // Perched crookedly on Nook's brow with a crisp slap-squash bounce on impact
                const u = (elapsed - 2495) / (2945 - 2495);
                const [cx, cy] = rig.worldPoint(body, 19.8, browY - 3.35);
                const slap = Math.exp(-8.5 * u) * Math.cos(u * Math.PI * 2.5);
                const wobble = Math.exp(-5.0 * u) * Math.sin(u * Math.PI * 3.0) * 8;
                return {
                    cx,
                    cy,
                    angle: 16 + body.tilt + wobble,
                    sx: 1 + 0.16 * slap,
                    sy: 1 - 0.16 * slap,
                    opacity: 1,
                };
            }
            // Crisp tap-tuck: slides straight down behind pocketMaskMarkup at full size!
            const u = (elapsed - 2945) / (3145 - 2945);
            const offset = rig.lerp(-3.35, 5.2, rig.EASING.heavyIn(u));
            const [cx, cy] = rig.worldPoint(body, 19.6, browY + offset);
            const angle = rig.lerp(16 + body.tilt, body.tilt, rig.EASING.out(u));
            return { cx, cy, angle, sx: 1, sy: 1, opacity: 1 };
        }
        return null;
    }

    const BONK_BURST = rig.burstLines({ cx: 19.6, cy: 9.6, r0: 4.4, r1: 7.2, angles: [-78, -54, 54, 78] });
    function renderOverlay(elapsed, colors, rig) {
        let fx = '';
        fx += rig.actionLines({ lines: CLICK_BURST, elapsed, start: 10, end: 140, colors, stagger: 5 });
        // Outer-flank impact sparks on the head-bonk (clear of the perched accent sheet at center-brow)
        fx += rig.actionLines({ lines: BONK_BURST, elapsed, start: 2495, end: 2665, colors, stagger: 4 });

        // Sheepish relief sparkle at the end
        if (elapsed > 3300 && elapsed < 3680) {
            const u = (elapsed - 3300) / 380;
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
        id: 'clicked-spill-bonk',
        family: 'Clicked',
        variant: 'Paper Spill · Straggler Bonk',
        order: 193,
        description: 'Clicking spills two sheets onto the floor while launching the hero accent sheet straight out of frame; Nook tidies up and beams proudly—only for the straggler to drop from the sky, bonk onto its brow, and get sheepishly tapped inside.',
        duration: DURATION,
        keyTimes: [0, 50, 2120, 2515, 2760, 2975, 3125, 3360, DURATION],
        render(elapsed, colors, rig) {
            const { body, face, eye } = poseAt(elapsed);

            let eyeCustom = null;
            if (elapsed >= 2450 && elapsed < 2835) {
                const [morph, cx, cy, size, angle, archGazeX, archLift] =
                    rig.trackAt(BONK_EYE_TRACK, elapsed) || [1, 16, 17.1, 2.8, 0, 0, 0.35];
                eyeCustom = rig.eyeMorphX({
                    morph,
                    cx,
                    cy,
                    size,
                    angle,
                    strokeWidth: 3.25,
                    color: colors.accent,
                    archGazeX,
                    archLift,
                });
            }

            let behindPapers = '';
            let frontPapers = '';
            for (let i = 0; i < FLOOR_PAPERS.length; i++) {
                const st = sampleFloorPaper(FLOOR_PAPERS[i], elapsed, body, face, rig);
                if (!st) continue;
                const markup = paperMarkup(st, colors);
                if (st.behindSlot) behindPapers += markup;
                else frontPapers += markup;
            }

            const straggler = sampleStraggler(elapsed, body, face, rig);
            if (straggler) {
                behindPapers += paperMarkup({ ...straggler, size: 6.5, accent: true }, colors);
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
