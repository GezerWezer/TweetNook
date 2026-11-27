'use strict';
(function (root, factory) {
    const node = typeof module !== 'undefined' && module.exports;
    const rig = node ? require('../rig.js') : root.NookRig;
    rig.defineAnim(factory(rig), root, node && module);
})(typeof globalThis !== 'undefined' ? globalThis : this, function (rig) {
    // Mobile "Continue setup on desktop": Nook ducks low-left and pops an XDS laptop up out of
    // its top folder slot, then alternates between nudging the laptop up at the viewer and
    // giving the viewer a friendly smile and blink.
    const LOOP_START = 660;
    const PERIOD = 3600;
    const LOOP_END = LOOP_START + PERIOD;
    const LOOP = [LOOP_START, LOOP_END];
    const DURATION = LOOP_END + 640;

    // [hop, shiftX, stretch, lean, tilt]
    const BASE_BODY = [-1.75, -1.35, -0.095, -0.25, -1.6];
    // [ear, earShift, brow, cheek, smile, footLift]
    const BASE_FACE = [0.72, 0.08, 0.24, 0.58, 6.5, 0];
    // [rise, gazeX, lift, slant, widthScale]
    const BASE_EYE = [4.25, 0.92, 0.72, 0.14, 0.98];

    // rig.trackAt brings every key to rest, so each channel only gets a key where it turns
    // round or holds: a key it passes through in the same direction would stall it there.
    // The eye leads each beat by about 30ms and the face trails the body by about 25ms.

    // A quick crouch that decelerates into the squat, then a spring up that overshoots the
    // loop pose and settles into it.
    const INTRO_BODY = [
        [0, null, 0, 0, 0, 0, 0],
        [190, 'out', -2.32, -1.40, -0.160, -0.20, -1.2],
        [440, 'backOut', -1.52, -1.30, -0.070, -0.18, -1.0],
        [LOOP_START, 'smooth', ...BASE_BODY],
    ];
    const INTRO_FACE = [
        [0, null, 0, 0, 0, 0, 0, 0],
        [215, 'out', -0.45, -0.12, -0.18, -0.06, -1.0, 0],
        [465, 'backOut', 0.96, 0.18, 0.42, 0.68, 7.5, 0],
        [LOOP_START, 'smooth', ...BASE_FACE],
    ];
    const INTRO_EYE = [
        [0, null, 4.0, 0, 0, 0, 1.0],
        [160, 'out', 2.40, 0, -0.15, -0.02, 0.99],
        [420, 'out', 4.38, 1.02, 0.85, 0.16, 0.98],
        [LOOP_START, 'smooth', ...BASE_EYE],
    ];

    // Three beats inside PERIOD, after a short hold on the loop pose:
    // 1 (120..1120): leans away, then pushes up toward the laptop, which pops up out of the slot
    //   a beat later and settles back with a little squash; Nook holds the look, ear perked.
    // 2 (1120..2300): eyes dart to the viewer and the head follows; a warm smile and a blink
    //   with a small happy bob.
    // 3 (2300..3600): eyes dart back, a lighter second nudge, and an unhurried settle that
    //   dips just past the loop pose so the next beat's lean-away turns cleanly at the seam.
    const CYCLE_BODY = [
        [0, null, ...BASE_BODY],
        [120, 'smooth', ...BASE_BODY],
        [310, 'smooth', -1.82, -1.42, -0.104, -0.36, -2.3],
        [540, 'smooth', -1.52, -1.12, -0.062, 0.10, 0.8],
        [820, 'smooth', -1.62, -1.18, -0.076, 0.02, 0.2],
        [1120, 'smooth', -1.59, -1.16, -0.072, 0.05, 0.4],
        [1460, 'smooth', -1.80, -1.38, -0.100, -0.24, -1.5],
        [1700, 'smooth', -1.64, -1.34, -0.080, -0.18, -1.0],
        [1950, 'smooth', -1.76, -1.40, -0.094, -0.18, -1.0],
        [2320, 'smooth', -1.76, -1.40, -0.094, -0.32, -2.0],
        [2560, 'smooth', -1.58, -1.18, -0.070, 0.04, 0.3],
        [3000, 'smooth', -1.80, -1.40, -0.104, -0.32, -2.0],
        [PERIOD, 'smooth', ...BASE_BODY],
    ];
    const CYCLE_FACE = [
        [0, null, ...BASE_FACE],
        [120, 'smooth', ...BASE_FACE],
        [335, 'smooth', 0.56, 0, 0.16, 0.54, 6.0, 0],
        [565, 'smooth', 1.12, 0.34, 0.42, 0.72, 8.2, 0.20],
        [845, 'smooth', 0.98, 0.28, 0.36, 0.68, 7.8, 0.10],
        [1145, 'smooth', 1.04, 0.30, 0.38, 0.68, 7.8, 0.12],
        [1485, 'smooth', 0.66, 0.04, 0.26, 1.04, 12.2, 0],
        [1725, 'smooth', 0.86, 0.12, 0.34, 1.04, 12.2, 0.12],
        [1975, 'smooth', 0.74, 0.08, 0.34, 1.04, 12.2, 0],
        [2345, 'smooth', 0.74, 0.02, 0.22, 0.64, 7.0, 0],
        [2585, 'smooth', 1.02, 0.28, 0.38, 0.70, 7.8, 0.14],
        [3025, 'smooth', 0.62, 0, 0.18, 0.54, 6.2, 0],
        [PERIOD, 'smooth', ...BASE_FACE],
    ];
    // The blink closes in 80ms and snaps open; the glances are quick darts with readable holds.
    const CYCLE_EYE = [
        [0, null, ...BASE_EYE],
        [120, 'smooth', ...BASE_EYE],
        [280, 'smooth', 4.32, 0.92, 0.72, 0.14, 0.99],
        [510, 'smooth', 4.20, 1.32, 0.98, 0.20, 0.97],
        [790, 'smooth', 4.34, 1.24, 0.90, 0.18, 0.97],
        [1090, 'smooth', 4.30, 1.28, 0.94, 0.19, 0.97],
        [1300, 'smooth', 4.22, 0.08, 0.40, 0.02, 1.00],
        [1620, 'smooth', 4.22, 0.08, 0.40, 0.02, 1.00],
        [1700, 'in', 0.50, 0.06, 0.86, 0, 0.95],
        [1860, 'out', 4.30, 0.12, 0.44, 0.03, 1.00],
        [2250, 'smooth', 4.26, 0.08, 0.42, 0.02, 0.99],
        [2420, 'smooth', 4.36, 1.22, 0.88, 0.17, 0.97],
        [2700, 'smooth', 4.28, 1.14, 0.82, 0.16, 0.97],
        [3000, 'smooth', 4.32, 1.20, 0.86, 0.17, 0.99],
        [PERIOD, 'smooth', ...BASE_EYE],
    ];

    const OUTRO_BODY = [
        [LOOP_END, null, ...BASE_BODY],
        [LOOP_END + 240, 'smooth', -2.10, -1.42, -0.130, -0.30, -2.0],
        [LOOP_END + 450, 'out', 0.20, 0.05, 0.024, 0.06, 0.4],
        [DURATION, 'smooth', 0, 0, 0, 0, 0],
    ];
    const OUTRO_FACE = [
        [LOOP_END, null, ...BASE_FACE],
        [LOOP_END + 260, 'smooth', -0.25, -0.05, -0.10, 0.26, 3.0, 0],
        [LOOP_END + 470, 'out', 0.34, 0, 0.18, 0.30, 3.6, 0.08],
        [DURATION, 'smooth', 0, 0, 0, 0, 0, 0],
    ];
    const OUTRO_EYE = [
        [LOOP_END, null, ...BASE_EYE],
        [LOOP_END + 220, 'smooth', 2.80, 0, 0, 0, 1.0],
        [LOOP_END + 430, 'out', 4.18, 0.04, 0.08, 0.02, 1.00],
        [DURATION, 'smooth', 4.0, 0, 0, 0, 1.0],
    ];

    // The laptop stands in the slot behind the brow, pinned to Nook's body: (SLOT_X, brow +
    // SLOT_DY) in body space, turned LAPTOP_TILT from the body. Its base sinks just behind the
    // brow, so it is always drawn under Nook and the brow line stays whole. SLOT_DEPTH lowers
    // it until it is hidden behind the brow and the pocket mask.
    const LAPTOP_SIZE = 10.4;
    const SLOT_X = 23.1;
    const SLOT_DY = -6.0;
    const SLOT_DEPTH = 9.6;
    const LAPTOP_TILT = -2.4;

    // [tMs, easing, dy, dx, angle, scaleX, scaleY] in body space, trailing the body by ~40ms:
    // sinks into the slot as Nook leans away, stretches as it pops up, squashes as it settles.
    // dx holds it back as Nook leans right, so it stays clear of the tile's corner.
    const CYCLE_LAPTOP = [
        [0, null, 0, 0, 0, 1, 1],
        [160, 'smooth', 0, 0, 0, 1, 1],
        [350, 'smooth', 0.30, 0.10, -1.2, 1.02, 0.97],
        [590, 'smooth', -0.62, -0.80, 2.4, 0.97, 1.04],
        [860, 'smooth', -0.22, -0.50, -0.8, 1.02, 0.97],
        [1140, 'smooth', -0.30, -0.60, 0.2, 1, 1],
        [1500, 'smooth', 0.10, 0, -0.3, 1, 1],
        [2200, 'smooth', -0.04, -0.04, -0.1, 1, 1],
        [2380, 'smooth', 0.22, 0.06, -1.0, 1.02, 0.97],
        [2620, 'smooth', -0.42, -0.50, 1.8, 0.98, 1.03],
        [2950, 'smooth', 0.10, 0.04, -0.6, 1.02, 0.97],
        [PERIOD, 'smooth', 0, 0, 0, 1, 1],
    ];
    // Rises from inside the slot as Nook springs up, overshooting a little before it settles.
    const INTRO_LAPTOP = [
        [200, null, SLOT_DEPTH, -1.8, 6.0, 1, 1],
        [560, 'backOut', 0, 0, 0, 1, 1],
    ];
    // Hops up as Nook crouches, then drops back into the slot.
    const OUTRO_LAPTOP = [
        [LOOP_END, null, 0, 0, 0, 1, 1],
        [LOOP_END + 90, 'smooth', -0.40, 0.04, 1.2, 0.98, 1.03],
        [LOOP_END + 250, 'in', SLOT_DEPTH, -1.8, 6.0, 1, 1],
    ];

    // Relative to the laptop's centre, so the lines leave it from wherever the pop takes it.
    const NUDGE_LINES = [[-5.7, -2.2, -7.2, -3.1], [5.1, -1.8, 6.5, -2.6], [5.8, 0.2, 7.4, -0.2]];
    const NUDGES = [[NUDGE_LINES, 450, 810], [NUDGE_LINES.slice(1), 2480, 2800]];

    function laptopState(elapsed, body, face, colors, rig) {
        let row;
        let p = -1;
        if (elapsed < LOOP_START) {
            if (elapsed <= INTRO_LAPTOP[0][0]) return null;
            row = rig.trackAt(INTRO_LAPTOP, elapsed) || INTRO_LAPTOP[INTRO_LAPTOP.length - 1].slice(2);
        } else if (elapsed < LOOP_END) {
            p = (elapsed - LOOP_START) % PERIOD;
            row = rig.trackAt(CYCLE_LAPTOP, p);
        } else {
            row = rig.trackAt(OUTRO_LAPTOP, elapsed);
            if (!row) return null;
        }
        const [dy, dx, angle, scaleX, scaleY] = row;
        const [cx, cy] = rig.worldPoint(body, SLOT_X + dx, 9 - face.brow + SLOT_DY + dy);
        const lines = p < 0 ? '' : NUDGES.map(([set, start, end]) => rig.actionLines({
            lines: set.map(([x1, y1, x2, y2]) => [cx + x1, cy + y1, cx + x2, cy + y2]),
            elapsed: p, start, end, colors, stagger: 24,
        })).join('');
        return { cx, cy, angle: body.tilt + LAPTOP_TILT + angle, scaleX, scaleY, lines };
    }

    const TRACKS = {
        body: [INTRO_BODY, CYCLE_BODY, OUTRO_BODY],
        face: [INTRO_FACE, CYCLE_FACE, OUTRO_FACE],
        eye: [INTRO_EYE, CYCLE_EYE, OUTRO_EYE],
    };

    return {
        id: 'setup-desktop',
        family: 'Setup',
        variant: 'Continue on Desktop',
        order: 216,
        description: 'Ducks low-left and pops a laptop out of its top folder slot, nudging it up at the viewer between friendly smiles and a blink.',
        duration: DURATION,
        keyTimes: [0, 260, 660, 1260, 1860, 2460, 3360, 4260, DURATION],
        loop: [LOOP_START, LOOP_END],
        marks: { show: LOOP_START, tuck: LOOP_END },
        render(elapsed, colors, rig) {
            const { body, face, eye } = rig.loopPoseAt(elapsed, LOOP, TRACKS);

            let underlay = '';
            let overlay = '';
            const laptop = laptopState(elapsed, body, face, colors, rig);
            if (laptop) {
                underlay = rig.xdsIcon('laptop', {
                    cx: laptop.cx,
                    cy: laptop.cy,
                    size: LAPTOP_SIZE,
                    scaleX: laptop.scaleX,
                    scaleY: laptop.scaleY,
                    angle: laptop.angle,
                    color: colors.accent,
                    halo: colors.bg,
                    haloWidth: 1.4,
                    thicken: 0.34,
                    backingColor: colors.bg,
                }) + rig.pocketMaskMarkup(body, face, colors);
                overlay = laptop.lines;
            }

            return rig.composeSvg({
                colors,
                pose: { body, face, eye },
                underlay,
                overlay,
                shadow: null,
            });
        },
    };
});
