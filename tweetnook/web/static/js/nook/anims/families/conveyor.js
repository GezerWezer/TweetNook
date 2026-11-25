'use strict';
// The conveyor-sync family: icons ride a belt in from the right at V0 and Nook flicks each one
// up into its pocket. Every clip holds the BASE pose with the next item at the same belt
// position (SEAM_X = 29.90) at LOOP_START and at its loop end, so any clip can follow any other
// at a seam (nook_conveyor.js sequences them live).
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

    // The next item: it rides in to meet SEAM_X exactly at loopEnd, then (in the outro) is
    // flicked up into the slot. Returns { markup, behind } while visible, else null; `behind`
    // items go under the pocket mask.
    function reentryItem(elapsed, loopEnd, slotX, slotY, iconName, colors) {
        const flick = loopEnd + FLICK_OFFSET;
        const caught = flick + 340;
        if (elapsed <= loopEnd - 500 || elapsed >= caught) return null;
        let cx, cy, angle, opacity = 1, behind = false;
        if (elapsed < flick) {
            const rawX = FLICK_X + V0 * (flick - elapsed);
            if (rawX > 36.2) return null;
            cx = rawX;
            cy = LINE_Y;
            angle = -5;
        } else {
            const u = clamp((elapsed - flick) / (caught - flick), 0, 1);
            cx = lerp(FLICK_X, slotX, EASING.smooth(u));
            cy = lerp(LINE_Y, slotY, u) - 4 * 8.2 * u * (1 - u);
            angle = lerp(-12, -165, EASING.out(u)) * (1 - clamp((u - 0.68) / 0.32, 0, 1));
            opacity = clamp((1 - u) / 0.14, 0, 1);
            behind = u > 0.56;
        }
        if (opacity <= 0.01) return null;
        return { markup: itemMarkup(iconName, { cx, cy, angle, opacity }, colors), behind };
    }

    return {
        LINE_Y, FLICK_X, V0, LOOP_START, FLICK_OFFSET, START_X0, BASE_BODY, BASE_FACE, BASE_EYE,
        itemMarkup, reentryItem,
    };
});
