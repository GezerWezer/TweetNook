'use strict';
(function (root, factory) {
    const node = typeof module !== 'undefined' && module.exports;
    const rig = node ? require('../rig.js') : root.NookRig;
    const ocr = node ? require('./families/ocr.js') : root.NookFamilies['ocr'];
    rig.defineAnim(factory(rig, ocr), root, node && module);
})(typeof globalThis !== 'undefined' ? globalThis : this, function (rig, ocr) {
    // OCR 4 — Blank Photo (Tilt, Shake, Retry & Toss):
    // A scenic photo glides in; Nook runs an eager scan bar all the way down and gets nothing.
    // Nook snaps into a confused head-tilt with an unhurried puzzled blink, shakes the photo
    // vigorously to knock any hidden text loose, tries a hopeful second scan (still nothing!),
    // flops its ear in exasperation, and cheerfully tosses the blank photo off-right.
    const {
        LOOP_START, ENTER_AT, SEAM_Y, SEAM_X, SEAM_FACE, SEAM_EYE, ENTER_X, STAGE_X, STAGE_Y, CARD_SIZE,
        PHOTO_GLIDE, photoMarkup, scanWipeMarkup,
        smoothstep,
    } = ocr;
    const PERIOD = 4960;
    const LOOP_END = LOOP_START + PERIOD; // 5500
    const DURATION = LOOP_END + 880;      // 6380

    // Cycle clock p in [0..4960ms]:
    //   0..480:     scenic photo glides cleanly in; Nook snaps eagerly to meet it
    //   480..680:   quick eager coil -> fires Scan #1
    //   680..1500:  Scan #1 sweeps top-to-bottom -> zero text!
    //   1500..2260: snappy confused head-tilt (-10.8°) + unhurried quizzical blink ("huh?!")
    //   2260..3080: vigorous 3-beat photo shake! Nook & photo rattle side-to-side together
    //   3080..3840: hopeful Retry Scan #2 sweeps down -> STILL nothing!
    //   3840..4260: exasperated ear-flop & wry frown hold ("welp, definitely blank.")
    //   4260..4760: cheeky wind-up & high-arc tumbling toss off-right!
    //   4760..4960: calm return to exact seam hold
    const CYCLE = ocr.splines({
        bodyY: [
            [0, 'hold', ...SEAM_Y],
            [185, 'snap', -1.88, -0.092],    // reactive eager perk
            [480, 'out', -2.18, -0.120],
            [595, 'in', -2.54, -0.162],      // eager coil
            [695, 'snap', -2.16, -0.120],    // Scan #1 starts
            [1490, null, -2.32, -0.136],
            [1640, 'snap', -2.08, -0.112],   // confused head-tilt!
            [2220, null, -2.18, -0.122],     // holds confused beat
            // Vigorous 3-beat readable rattle shake!
            [2365, 'snap', -1.94, -0.096],
            [2535, 'snap', -1.82, -0.084],
            [2705, 'snap', -1.92, -0.094],
            [2865, 'snap', -1.88, -0.090],
            [3040, 'out', -2.24, -0.128],    // settle for Retry Scan #2!
            [3165, 'snap', -2.12, -0.116],   // hopeful Retry Scan #2
            [3820, null, -2.34, -0.138],
            // Still nothing! Exasperated deflate hold -> coil -> BIG TOSS!
            [3980, 'snap', -2.54, -0.164],
            [4200, null, -2.60, -0.170],     // lets exasperation land!
            [4345, 'in', -2.68, -0.178],     // wind-up for toss
            [4480, 'snap', -1.68, -0.072],   // YEET! cheeky toss off-right!
            [4740, 'out', -2.10, -0.112],
            [PERIOD, 'hold', ...SEAM_Y],
        ],
        bodyX: [
            [0, 'hold', ...SEAM_X],
            [195, 'snap', -0.04, 0.44, 2.2],
            [485, 'out', -0.44, -0.08, -0.4],
            [600, 'in', -0.58, -0.44, -2.4],
            [700, 'snap', -0.24, 0.36, 1.8],
            [1490, null, -0.32, 0.26, 1.3],
            // Confused sideways head-tilt! (stays well inside tile margin)
            [1650, 'snap', -0.64, -0.82, -10.5],
            [2220, null, -0.68, -0.88, -11.0],
            // 3-beat vigorous shake left <-> right!
            [2375, 'snap', -0.78, -0.78, -6.2],
            [2545, 'snap', 0.14, 0.96, 7.0],
            [2715, 'snap', -0.74, -0.76, -6.0],
            [2875, 'snap', 0.04, 0.78, 5.4],
            [3050, 'out', -0.34, 0.24, 1.2],
            // Hopeful Scan #2
            [3820, null, -0.26, 0.36, 1.8],
            // Deflate hold -> coil left -> cheeky toss right!
            [3990, 'snap', -0.64, -0.68, -5.2],
            [4205, null, -0.68, -0.74, -5.6],
            [4350, 'in', -0.74, -0.82, -6.2],
            [4490, 'snap', 0.12, 0.96, 5.8],   // follow-through tossing right!
            [4755, 'out', -0.44, -0.02, -0.1],
            [PERIOD, 'hold', ...SEAM_X],
        ],
        face: [
            [0, 'hold', ...SEAM_FACE],
            [205, 'snap', 1.16, 0.24, 0.42, 0.60, 6.5, 0.22, 0],
            [495, 'out', 0.78, 0.14, 0.22, 0.46, 5, 0, 0],
            [610, 'in', 0.22, -0.14, -0.48, 0.20, 2, 0, 0],
            [715, 'snap', 1.06, 0.18, -0.30, 0.36, 4, 0.16, 0],
            [1500, null, 0.94, 0.14, -0.20, 0.56, 6, 0, 0],
            // Confused head-tilt: ear perks high curiously, brow lifts, puzzled mouth
            [1665, 'snap', 1.22, -0.24, 0.34, 0.04, -1, 0, 0.34],
            [2225, null, 1.08, -0.26, 0.30, -0.02, -2, 0, 0.40],
            // Shaking the image with determined effort!
            [2385, 'snap', -0.38, -0.26, -0.48, 0.04, -1, 0.52, 0.22],
            [2555, 'snap', 0.94, 0.30, -0.52, 0.06, -1, 0.68, 0.22],
            [2725, 'snap', -0.34, -0.26, -0.48, 0.04, -1, 0.52, 0.22],
            [2885, 'snap', 0.88, 0.24, -0.40, 0.12, 0.5, 0.40, 0.14],
            // Hopeful Scan #2!
            [3075, 'out', 1.08, 0.18, 0.24, 0.58, 6.5, 0, 0],
            [3195, 'snap', 1.02, 0.16, -0.26, 0.62, 7, 0, 0],
            [3830, null, 0.94, 0.14, -0.22, 0.50, 5.5, 0, 0],
            // Still nothing! Exasperated ear-flop + frown hold -> cheeky toss grin + foot kick!
            [4000, 'snap', -0.78, -0.30, -0.22, -0.20, -4.5, 0, 0.68],
            [4215, null, -0.82, -0.32, -0.26, -0.22, -4.8, 0, 0.72],
            [4360, 'in', -0.54, -0.26, -0.18, 0.02, -1, 0, 0.34],
            [4500, 'snap', 1.32, 0.32, 0.52, 0.84, 9.5, 0.92, 0], // "welp, yeet!"
            [4770, 'out', 0.84, 0.10, 0.26, 0.66, 7, 0, 0],
            [PERIOD, 'hold', ...SEAM_FACE],
        ],
        eye: [
            [0, 'hold', ...SEAM_EYE],
            [180, 'snap', 4.52, 1.46, 1.00, -0.10, 0.95],
            [475, 'out', 4.32, 0.54, 1.06, -0.04, 0.97],
            [590, 'in', 1.96, 0.36, 0.86, 0.06, 1.04],
            [695, 'snap', 2.86, -0.32, 1.10, -0.08, 0.99],
            [1490, null, 2.88, 0.44, 0.56, 0.04, 0.99],
            // Confused wide head-tilt + unhurried quizzical blink!
            [1640, 'snap', 4.42, -0.28, 0.92, -0.34, 0.96],
            [1805, null, 4.38, -0.28, 0.90, -0.34, 0.96],
            [1885, 'land', -0.56, -0.20, 0.78, -0.16, 1.06],
            [1955, 'hold', -0.52, -0.20, 0.78, -0.16, 1.06],
            [2050, 'snap', 4.32, -0.24, 0.90, -0.34, 0.96],
            [2215, null, 4.26, -0.24, 0.88, -0.34, 0.96],
            // Determined scrunched squint while shaking the photo!
            [2370, 'snap', 1.84, -0.45, 0.86, -0.20, 1.04],
            [2540, 'snap', 1.80, 0.55, 0.88, 0.20, 1.04],
            [2710, 'snap', 1.84, -0.42, 0.86, -0.18, 1.04],
            [2870, 'snap', 2.05, 0.45, 0.88, 0.14, 1.03],
            // Hopeful bright retry Scan #2!
            [3070, 'snap', 4.36, 0.32, 1.12, -0.04, 0.96],
            [3195, 'snap', 2.88, -0.34, 1.08, -0.08, 0.99],
            [3820, null, 2.92, 0.46, 0.56, 0.06, 0.99],
            // Still nothing! Dry half-lidded stare -> watches tossed photo sail off-right!
            [3985, 'snap', 1.60, 0.32, 0.84, -0.16, 1.03],
            [4200, null, 1.54, 0.32, 0.82, -0.16, 1.03],
            [4345, 'in', 2.40, 0.18, 0.84, -0.14, 1.01],
            [4485, 'snap', 4.26, 0.86, 0.96, -0.08, 0.96],
            [4745, 'out', 4.10, 1.08, 0.86, -0.06, 0.97],
            [PERIOD, 'hold', ...SEAM_EYE],
        ],
    });
    const END = ocr.ending(LOOP_END, DURATION, { calm: true });

    // Photo rattle during the 3-beat shake (2260..3080ms): vigorous readable side-to-side jolt &
    // tilt coupled directly to Nook's shake, clear of the tile top edge and Nook's brow.
    const PHOTO_SHAKE = rig.splineTrack([
        [2260, 'hold', STAGE_X, STAGE_Y, 0],
        [2385, 'snap', STAGE_X - 2.3, STAGE_Y - 0.55, -18],
        [2555, 'snap', STAGE_X + 2.4, STAGE_Y - 0.70, 19],
        [2725, 'snap', STAGE_X - 2.0, STAGE_Y - 0.50, -15],
        [2885, 'snap', STAGE_X + 1.4, STAGE_Y - 0.35, 11],
        [3025, 'out', STAGE_X, STAGE_Y, 0],
        [3080, 'hold', STAGE_X, STAGE_Y, 0],
    ]);

    // Cheeky tumbling toss off-right (clear of Nook's left ear & top-right rx=7.5 corner).
    const PHOTO_TOSS = rig.splineTrack([
        [4330, 'hold', STAGE_X, STAGE_Y, 0],
        [4405, 'in', STAGE_X - 0.9, STAGE_Y + 0.35, -10], // tiny toss wind-up dip
        [4545, 'snap', 24.8, 4.85, 30],                   // launched up-right!
        [4675, null, 32.8, 8.8, 66],
        [4810, 'hold', ENTER_X, 11.6, 98],
    ]);

    return ocr.loopAnim({
        id: 'ocr-scan-blank',
        family: 'OCR',
        variant: 'Blank Photo (Shake, Retry & Toss)',
        order: 263,
        description: 'Nook scans a scenic photo and finds zero text, tilts its head in confusion, shakes the photo vigorously, tries scanning a second time with no luck, and cheerfully tosses it aside.',
        duration: DURATION,
        keyTimes: [0, 540, 1520, 2320, 3095, 4040, 4640, 5500, DURATION],
        loop: [LOOP_START, LOOP_END],
        marks: { scan: LOOP_START, done: LOOP_END },
        cycle: CYCLE,
        end: END,
        draw(p, { colors, rig: r, clipId }) {
            let overlay = '';

            if (p > ENTER_AT && p < 680) {
                const [px, py, ang] = p < 480 ? PHOTO_GLIDE(p) : [STAGE_X, STAGE_Y, 0];
                overlay += photoMarkup(r, colors, { cx: px, cy: py, size: CARD_SIZE, angle: ang });
            } else if (p >= 680 && p < 1500) {
                // Scan #1 -> leaves photo unchanged!
                const u = smoothstep(0, 1, (p - 680) / (1500 - 680));
                const beamOp = smoothstep(0, 0.09, u) * (1 - smoothstep(0.91, 1, u));
                overlay += scanWipeMarkup({
                    clipId, cx: STAGE_X, cy: STAGE_Y, size: CARD_SIZE,
                    beamFrac: u, beamOp, blank: true, colors, rig: r,
                });
            } else if (p >= 1500 && p < 3140) {
                // Confused head-tilt hold, then vigorous 3-beat photo rattle!
                const [px, py, ang] = (p >= 2260 && p <= 3080) ? PHOTO_SHAKE(p) : [STAGE_X, STAGE_Y, 0];
                overlay += photoMarkup(r, colors, { cx: px, cy: py, size: CARD_SIZE, angle: ang });
            } else if (p >= 3140 && p < 3820) {
                // Retry Scan #2 -> still unchanged!
                const u = smoothstep(0, 1, (p - 3140) / (3820 - 3140));
                const beamOp = smoothstep(0, 0.10, u) * (1 - smoothstep(0.90, 1, u));
                overlay += scanWipeMarkup({
                    clipId, cx: STAGE_X, cy: STAGE_Y, size: CARD_SIZE,
                    beamFrac: u, beamOp, blank: true, colors, rig: r,
                });
            } else if (p >= 3820 && p < 4810) {
                // Exasperated beat, then cheeky tumbling toss off-right!
                const [px, py, ang] = p < 4330 ? [STAGE_X, STAGE_Y, 0] : PHOTO_TOSS(p);
                overlay += photoMarkup(r, colors, { cx: px, cy: py, size: CARD_SIZE, angle: ang });
            }

            // Crisp toss streaks in the open sky the blank photo just left.
            if (p > 4455 && p < 4715) {
                const streaks = r.streakLines({
                    points: [[19.2, 3.7, 1.0], [20.2, 6.0, 0.80]],
                    angle: -98,
                    length: 3.8,
                });
                overlay += r.actionLines({
                    lines: streaks, elapsed: p, start: 4455, end: 4715, colors, opacity: 0.88, stagger: 18,
                });
            }

            return { behind: '', overlay };
        },
    });
});
