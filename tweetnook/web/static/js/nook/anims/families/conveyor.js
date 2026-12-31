'use strict';
// The conveyor-sync family: icons ride a belt in from the right at V0 and Nook flicks each one
// up into its pocket. Every clip holds the BASE pose with the next item at the same belt
// position (SEAM_X = 29.90) at LOOP_START and at its loop end, so any clip can follow any other
// at a seam (features/sync-nook.js sequences them live).
(function (root, factory) {
    const node = typeof module !== 'undefined' && module.exports;
    const rig = node ? require('../../rig.js') : root.NookRig;
    rig.defineFamily('conveyor', factory(rig), root, node && module);
})(typeof globalThis !== 'undefined' ? globalThis : this, function (rig) {
    const { clamp, lerp, EASING } = rig;

    const LINE_Y = 16.5;    // belt height
    const FLICK_X = 26.4;   // where Nook flicks an item up
    const V0 = 0.014;       // belt speed in px/ms: one icon every 900ms at 12.6px spacing
    const LOOP_START = 460;
    // An item is flicked FLICK_OFFSET ms after it would cross the seam position.
    const FLICK_OFFSET = 250;
    // Where the first item starts so that it reaches SEAM_X at LOOP_START.
    const START_X0 = FLICK_X + V0 * (LOOP_START + FLICK_OFFSET); // 36.34

    // The seam pose every clip holds at LOOP_START and at its loop end.
    const BASE_BODY = [-0.14, -2.4, -0.015, 0.14, 0.5];
    const BASE_FACE = [0.75, 0.16, 0.35, 0.35, 4, 0];
    const BASE_EYE = [4.30, 1.25, 0.60, -0.08, 0.96];

    // A belt item: the context icon in accent with a background halo; the photo icon gets a
    // backing so its frame reads against Nook's strokes.
    function itemMarkup(iconName, { cx, cy, angle, opacity = 1, scaleX = 1, scaleY = 1 }, colors) {
        return rig.xdsIcon(iconName, {
            cx, cy, size: 5.9, scaleX, scaleY, angle,
            color: colors.accent, opacity, halo: colors.bg, haloWidth: 1.35,
            backingColor: iconName === 'photo' ? colors.bg : null,
        });
    }

    // Pose tracks for a clip with its own cycle rows: every clip eases from neutral onto BASE by
    // 280ms and holds it to LOOP_START, and its standalone outro, from loopEnd, catches the next
    // item and settles to neutral by `duration`.
    function poseTracks(cycle, loopEnd, duration) {
        return {
            body: [
                [0, null, 0, 0, 0, 0, 0],
                [280, 'out', ...BASE_BODY],
                [LOOP_START, 'linear', ...BASE_BODY],
                ...cycle.body,
                [loopEnd + 170, 'in', -0.48, -2.5, -0.08, -0.52, -2.1],
                [loopEnd + 278, 'snap', 0.62, -1.9, 0.08, 1.40, 4.6],
                [loopEnd + 445, 'smooth', 0.24, -2.4, 0.03, -0.12, -1.5],
                [loopEnd + 590, 'snap', -0.76, -2.2, -0.145, -0.10, -0.6],
                [loopEnd + 800, 'backOut', 0.42, -0.6, 0.038, -0.12, -1.4],
                [loopEnd + 980, 'smooth', 0.18, -0.12, 0.015, -0.04, -0.4],
                [duration, 'smooth', 0, 0, 0, 0, 0],
            ],
            face: [
                [0, null, 0, 0, 0, 0, 0, 0],
                [280, 'out', ...BASE_FACE],
                [LOOP_START, 'linear', ...BASE_FACE],
                ...cycle.face,
                [loopEnd + 180, 'in', 0.32, -0.18, 0.20, 0.30, 3, 0],
                [loopEnd + 298, 'snap', 1.15, 0.35, 1.45, 0.85, 8, 0.65],
                [loopEnd + 460, 'smooth', 1.10, 0.05, 1.85, 0.80, 8, 0],
                [loopEnd + 610, 'snap', 0.72, -0.08, 1.25, 1.15, 11, 0],
                [loopEnd + 810, 'backOut', 0.92, -0.04, 0.65, 1.32, 13, 0.25],
                [loopEnd + 990, 'smooth', 0.36, 0.0, 0.22, 0.50, 5, 0],
                [duration, 'smooth', 0, 0, 0, 0, 0, 0],
            ],
            eye: [
                [0, null, 4.0, 0, 0, 0, 1.0],
                [280, 'out', ...BASE_EYE],
                [LOOP_START, 'linear', ...BASE_EYE],
                ...cycle.eye,
                [loopEnd + 175, 'smooth', 4.35, 1.30, 0.70, -0.08, 0.96],
                [loopEnd + 292, 'snap', 4.55, 0.55, 1.45, -0.15, 0.98],
                [loopEnd + 455, 'smooth', 4.60, 0.12, 1.55, -0.12, 0.99],
                [loopEnd + 600, 'snap', 2.00, 0.05, 1.35, -0.08, 0.98],
                [loopEnd + 805, 'backOut', -1.25, 0.04, 2.85, -0.10, 0.94],
                [loopEnd + 995, 'smooth', 2.80, 0.0, 0.65, -0.02, 0.99],
                [duration, 'smooth', 4.0, 0, 0, 0, 1.0],
            ],
        };
    }

    // Where a belt item is at `elapsed`: riding the belt at rawX until tFlick, then flicked from
    // flickX in an arc of arcHeight into the slot by tCatch, spinning towards spinEnd and slipping
    // behind the pocket mask on the way down. Null while it is past the belt's right end, faded
    // out or caught.
    function flickedItem(elapsed, rawX, { tFlick, tCatch, flickX = FLICK_X, arcHeight = 8.2, spinEnd = -165 }, slotX, slotY) {
        if (elapsed >= tCatch) return null;
        if (elapsed < tFlick) return rawX > 36.2 ? null : { cx: rawX, cy: LINE_Y, angle: -5, opacity: 1, behind: false };
        const u = clamp((elapsed - tFlick) / (tCatch - tFlick), 0, 1);
        const opacity = clamp((1 - u) / 0.14, 0, 1);
        if (opacity <= 0.01) return null;
        return {
            cx: lerp(flickX, slotX, EASING.smooth(u)),
            cy: lerp(LINE_Y, slotY, u) - 4 * arcHeight * u * (1 - u),
            angle: lerp(-12, spinEnd, EASING.out(u)) * (1 - clamp((u - 0.68) / 0.32, 0, 1)),
            opacity,
            behind: u > 0.56,
        };
    }

    // Draws a placed item into `items` ({ behind, front }); `behind` items go under the pocket mask.
    function placeItem(items, iconName, item, colors) {
        if (!item) return;
        const markup = itemMarkup(iconName, item, colors);
        if (item.behind) items.behind += markup;
        else items.front += markup;
    }

    // The next item: it rides in to meet SEAM_X exactly at loopEnd, then (in the outro) is flicked
    // up into the slot.
    function nextItem(elapsed, loopEnd, slotX, slotY) {
        const tFlick = loopEnd + FLICK_OFFSET;
        if (elapsed <= loopEnd - 500) return null;
        return flickedItem(elapsed, FLICK_X + V0 * (tFlick - elapsed), { tFlick, tCatch: tFlick + 340 }, slotX, slotY);
    }

    // A seam clip from its spec: spec.tracks ({ body, face, eye }, from poseTracks) poses Nook,
    // and spec.draw(elapsed, scene, items) places the clip's own items into items ({ behind,
    // front }) and returns any overlay it draws above them. The scene holds colors, rig, the pose
    // (body, face, eye), the slot items drop into (slotX, slotY) and iconName (opts.icon, default
    // 'heart'). The item that meets the seam at the loop end, and the sparkle as the outro
    // settles, are drawn here, unless spec.drawsNextItem says the clip places that item itself.
    function beltAnim(spec) {
        const { tracks, draw } = spec;
        const [, loopEnd] = spec.loop;
        spec.render = function render(elapsed, colors, rig, { icon }) {
            const iconName = icon || 'heart';
            const { body, face, eye } = rig.poseAt(elapsed, tracks);
            const [slotX, slotY] = rig.worldPoint(body, 19.0, 9 - face.brow + 4.8);
            const items = { behind: '', front: '' };
            const drawn = draw(elapsed, { colors, rig, body, face, eye, slotX, slotY, iconName }, items) || '';
            if (!spec.drawsNextItem) placeItem(items, iconName, nextItem(elapsed, loopEnd, slotX, slotY), colors);
            const underlay = items.behind ? items.behind + rig.pocketMaskMarkup(body, face, colors) : '';
            let overlay = items.front + drawn;
            if (elapsed > loopEnd + 760 && elapsed < spec.duration - 90) {
                const u = clamp((elapsed - (loopEnd + 760)) / 310, 0, 1);
                const pulse = Math.sin(u * Math.PI);
                overlay += rig.sparkleMarkup({
                    cx: 25.8, cy: 6.4 - 0.6 * u,
                    size: 1.75 * pulse, angle: 12 + 38 * u,
                    color: colors.accent, opacity: 0.88 * pulse, halo: colors.bg,
                });
            }
            return rig.composeSvg({ colors, pose: { body, face, eye }, underlay, overlay, shadow: null });
        };
        return spec;
    }

    return {
        LINE_Y, FLICK_X, V0, LOOP_START, FLICK_OFFSET, START_X0, BASE_BODY, BASE_FACE, BASE_EYE,
        itemMarkup, poseTracks, flickedItem, placeItem, nextItem, beltAnim,
    };
});
