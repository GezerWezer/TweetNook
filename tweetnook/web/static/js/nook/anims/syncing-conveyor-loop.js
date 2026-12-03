'use strict';
(function (root, factory) {
    const node = typeof module !== 'undefined' && module.exports;
    const rig = node ? require('../rig.js') : root.NookRig;
    const conveyor = node ? require('./families/conveyor.js') : root.NookFamilies['conveyor'];
    rig.defineAnim(factory(rig, conveyor), root, node && module);
})(typeof globalThis !== 'undefined' ? globalThis : this, function (rig, conveyor) {
    // Storyboard 2A (Relaxed Base Loop — Steady Toss):
    // Calm eye-height belt at V0 = 0.014 px/ms (1 icon every 900ms, spacing 12.60px).
    // Exact zero-seam loop over [LOOP_START, LOOP_END] = [460, 2260] (2 beats = 1800ms).
    // At both LOOP_START and LOOP_END:
    //   - Nook sits on BASE pose with zero velocity (C1 smooth join)
    //   - The incoming icon is at SEAM_X (29.04), y = 16.5, angle = -5 deg (cleanly clear of Nook's wall)
    //   - Zero icons mid-flight, so wrapping or switching to 2B / 2C / Struggle(460ms) is bit-identical.
    const { V0, LOOP_START, FLICK_OFFSET, START_X0, BASE_BODY, BASE_FACE, BASE_EYE } = conveyor;
    const PERIOD = 900;
    const SPACING = V0 * PERIOD; // 12.60 px
    const BEATS = 2;
    const LOOP_END = LOOP_START + BEATS * PERIOD; // 2260
    const DURATION = 3420;

    // Two loop icons (k = 0, 1) and the standalone outro's icon (k = 2, at SEAM_X at LOOP_END).
    const ITEMS = [0, 1, 2].map(k => {
        const tFlick = LOOP_START + k * PERIOD + FLICK_OFFSET;
        return { x0: START_X0 + k * SPACING, tFlick, tCatch: tFlick + 340 };
    });

    function steadyBeat(t0, warmBlink) {
        return {
            body: [
                [t0 + 170, 'in', -0.48, -2.5, -0.08, -0.52, -2.1],
                [t0 + 278, 'snap', 0.62, -1.9, 0.08, 1.40, 4.6],
                [t0 + 445, 'smooth', 0.24, -2.4, 0.03, -0.12, -1.5],
                [t0 + 590, 'snap', -0.76, -2.4, -0.145, -0.10, -0.6],
                [t0 + 750, 'backOut', 0.16, -2.4, 0.018, 0.05, 0.2],
                [t0 + PERIOD, 'smooth', ...BASE_BODY],
            ],
            face: [
                [t0 + 175, 'in', 0.32, -0.18, 0.20, 0.30, 3, 0],
                [t0 + 288, 'snap', 1.15, 0.35, 1.45, 0.85, 8, 0.65],
                [t0 + 455, 'smooth', 1.10, 0.05, 1.85, 0.80, 8, 0],
                [t0 + 600, 'snap', 0.72, -0.10, 1.35, warmBlink ? 1.18 : 1.02, warmBlink ? 12 : 10, 0],
                [t0 + 760, 'backOut', 0.88, 0.04, 0.65, warmBlink ? 0.88 : 0.68, warmBlink ? 9 : 7, 0],
                [t0 + PERIOD, 'smooth', ...BASE_FACE],
            ],
            eye: [
                [t0 + 170, 'smooth', 4.30, 1.30, 0.65, -0.08, 0.96],
                [t0 + 282, 'snap', 4.55, 0.55, 1.40, -0.15, 0.98],
                [t0 + 450, 'smooth', 4.60, 0.12, 1.50, -0.12, 0.99],
                [t0 + 590, 'snap', warmBlink ? -0.55 : 2.00, 0.06, warmBlink ? 2.40 : 1.30, -0.08, 0.96],
                [t0 + 755, 'smooth', 3.45, 0.75, 0.90, -0.08, 0.97],
                [t0 + PERIOD, 'smooth', ...BASE_EYE],
            ],
        };
    }

    const CYCLE = { body: [], face: [], eye: [] };
    for (let k = 0; k < BEATS; k++) {
        const b = steadyBeat(LOOP_START + k * PERIOD, k === 1);
        CYCLE.body.push(...b.body);
        CYCLE.face.push(...b.face);
        CYCLE.eye.push(...b.eye);
    }
    // The standalone outro calmly catches k = 2, beams warmly and settles to neutral.
    const POSE = conveyor.poseTracks(CYCLE, LOOP_END, DURATION);

    return conveyor.beltAnim({
        id: 'syncing-conveyor-loop',
        family: 'Syncing',
        variant: 'Steady Line — Relaxed Toss',
        order: 57,
        description: 'Unhurried, rhythmic base loop: Nook tracks each incoming eye-height icon, dips and flicks it gracefully up and full-size into his pocket with a warm catch-squash.',
        duration: DURATION,
        keyTimes: [0, 460, 748, 910, 1060, 1648, 1960, 2260, DURATION],
        // Every conveyor clip shares this seam pose at LOOP_START, so the normal variants shuffle at
        // cycle ends and the rejects and the struggle can be queued in at any seam.
        loop: [LOOP_START, LOOP_END],
        marks: { belt: LOOP_START, mid: 1360, done: LOOP_END },
        variants: ['syncing-conveyor-loop', 'syncing-conveyor-loop-snag', 'syncing-conveyor-loop-nolook'],
        tracks: POSE,
        // ITEMS holds the icon that meets the seam at LOOP_END (k = 2).
        drawsNextItem: true,
        draw(elapsed, { colors, slotX, slotY, iconName }, items) {
            for (const item of ITEMS) {
                conveyor.placeItem(items, iconName, conveyor.flickedItem(elapsed, item.x0 - V0 * elapsed, item, slotX, slotY), colors);
            }
        },
    });
});
