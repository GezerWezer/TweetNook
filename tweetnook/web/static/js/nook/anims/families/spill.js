'use strict';
// The paper-spill family: a click pops archive sheets out of Nook's slot and Nook gathers them
// back. Members share the click burst, the sheet drawing, the shocked ring eye and the cubic
// paths the sheets fly along.
(function (root, factory) {
    const node = typeof module !== 'undefined' && module.exports;
    const rig = node ? require('../../rig.js') : root.NookRig;
    rig.defineFamily('spill', factory(rig), root, node && module);
})(typeof globalThis !== 'undefined' ? globalThis : this, function (rig) {
    // Action lines on the outer sky flanks, finishing before any sheet clears the slot.
    const CLICK_BURST = rig.burstLines({ cx: 17.5, cy: 10.2, r0: 3.6, r1: 6.4, angles: [-74, -48, 48, 74] });

    // A point on the cubic Bezier p0..p3 at t.
    function cubicPt(p0, p1, p2, p3, t) {
        const u = 1 - t;
        const u2 = u * u;
        const t2 = t * t;
        const w0 = u2 * u;
        const w1 = 3 * u2 * t;
        const w2 = 3 * u * t2;
        const w3 = t2 * t;
        return [
            w0 * p0[0] + w1 * p1[0] + w2 * p2[0] + w3 * p3[0],
            w0 * p0[1] + w1 * p1[1] + w2 * p2[1] + w3 * p3[1],
        ];
    }

    // An archive sheet: the post icon, in accent for the hero sheet, with a background halo so
    // it reads against Nook's strokes.
    function paperMarkup({ cx, cy, size, sx, sy, angle, accent = false, opacity }, colors) {
        return rig.xdsIcon('post', {
            cx, cy, size, scaleX: sx, scaleY: sy, angle,
            color: accent ? colors.accent : colors.text, opacity,
            halo: colors.bg, haloWidth: 1.35,
        });
    }

    // The shocked O-eye from a [morph, cx, cy, rx, ry, archGazeX, archLift] track row: a full
    // ring at morph 1, unfolding into the arch at morph 0.
    function ringEyeMarkup([morph, cx, cy, rx, ry, archGazeX, archLift], colors) {
        return rig.eyeMorphArc({
            morph, cx, cy, rx, ry, startDeg: 90, sweepDeg: 360, strokeWidth: 3.25,
            color: colors.accent, archGazeX, archLift,
        });
    }

    // Where a spilled sheet is after p.t0: popped out of the slot (at p.slotX on Nook's pose at
    // launch) along a cubic through launchP1 and launchP2 to the floor by p.tLand, slap-bouncing
    // to rest at (floorX, floorY) by p.tRest, then lying still. `launch`, when given, replaces
    // the flight to the floor: (rawU, p0, p3) => { cx, cy, angle, behindSlot }.
    function spilledSheet(p, elapsed, poseAt, rig, launch = null) {
        let cx, cy, angle, sx = 1, sy = 1, behindSlot = false;
        if (elapsed < p.tLand) {
            const rawU = (elapsed - p.t0) / (p.tLand - p.t0);
            const launchPose = poseAt(p.t0);
            const p0 = rig.worldPoint(launchPose.body, p.slotX, 9 - launchPose.face.brow + 4.4);
            const p3 = [p.floorX - p.skid, p.floorY];
            if (launch) {
                ({ cx, cy, angle, behindSlot } = launch(rawU, p0, p3));
            } else {
                // A brisk ballistic pop out of the slot and a wide arc outside Nook to the floor.
                const u = 0.30 * rawU + 0.70 * (1 - (1 - rawU) ** 1.45);
                [cx, cy] = cubicPt(p0, p.launchP1, p.launchP2, p3, u);
                angle = rig.lerp(p.rot0, p.floorRot + p.launchSpin, 1 - (1 - rawU) ** 1.4);
                behindSlot = rawU < p.launchFlipU;
            }
        } else if (elapsed < p.tRest) {
            // A crisp slap-bounce on the floor with a brief contact squash.
            const u = (elapsed - p.tLand) / (p.tRest - p.tLand);
            cx = rig.lerp(p.floorX - p.skid, p.floorX, rig.EASING.out(u));
            cy = p.floorY - p.bounceH * Math.sin(Math.PI * u);
            angle = p.floorRot + (1 - u) * (p.floorRot < 0 ? -9 : 9);
            const slap = Math.exp(-5.5 * u) * Math.cos(u * Math.PI);
            sx = 1 + 0.14 * slap;
            sy = 1 - 0.14 * slap;
        } else {
            cx = p.floorX;
            cy = p.floorY;
            angle = p.floorRot;
        }
        return { cx, cy, angle, sx, sy, behindSlot, size: p.size, accent: p.accent };
    }

    // A sheet scooped off the floor from p.tScoop into the slot (at p.catchSlotX, pinned to the
    // body) by p.tCatch: a brisk takeoff, a brief hang at the apex in open sky through scoopP1 and
    // scoopP2, then a swift plunge, slipping behind the pocket mask from scoopFlipU.
    function scoopedSheet(p, elapsed, body, face, rig) {
        const rawU = (elapsed - p.tScoop) / (p.tCatch - p.tScoop);
        const p0 = [p.floorX, p.floorY];
        const p3 = rig.worldPoint(body, p.catchSlotX, 9 - face.brow + 4.8);
        const u = rig.clamp(rawU + 0.08 * Math.sin(2 * Math.PI * rawU), 0, 1);
        const [cx, cy] = cubicPt(p0, p.scoopP1, p.scoopP2, p3, u);
        const spinEnd = rig.clamp((rawU - 0.70) / 0.30, 0, 1);
        const spinAngle = rig.lerp(p.floorRot, p.floorRot + p.scoopSpin, rig.EASING.out(rawU));
        const angle = rig.lerp(spinAngle, p.scoopSpin < 0 ? -360 : 360, rig.EASING.smooth(spinEnd));
        return { cx, cy, angle, sx: 1, sy: 1, behindSlot: rawU >= p.scoopFlipU, size: p.size, accent: p.accent };
    }

    // Draws sampled sheets (null where a sheet is off stage): { behind, front }, where `behind`
    // sheets go under the pocket mask.
    function drawSheets(sheets, colors) {
        let behind = '';
        let front = '';
        for (const st of sheets) {
            if (!st) continue;
            const markup = paperMarkup(st, colors);
            if (st.behindSlot) behind += markup;
            else front += markup;
        }
        return { behind, front };
    }

    return { CLICK_BURST, cubicPt, paperMarkup, ringEyeMarkup, spilledSheet, scoopedSheet, drawSheets };
});
