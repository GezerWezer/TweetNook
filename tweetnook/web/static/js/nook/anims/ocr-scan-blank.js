'use strict';
(function (root, factory) {
    const node = typeof module !== 'undefined' && module.exports;
    const rig = node ? require('../rig.js') : root.NookRig;
    const ocr = node ? require('./families/ocr.js') : root.NookFamilies['ocr'];
    rig.defineAnim(factory(rig, ocr), root, node && module);
})(typeof globalThis !== 'undefined' ? globalThis : this, function (rig, ocr) {
    // OCR 4 — Blank Photo (Tilt, Shake, Retry & Toss):
    // Paced like ocr-scan so every comedic beat breathes cleanly: a scenic photo glides in, Nook
    // runs a full unhurried scan and gets nothing, tilts its head in confusion with a puzzled
    // blink, gives the photo three hearty comic shakes to knock any hidden text loose, pauses
    // hopefully to try a second full scan (still nothing!), deflates in exasperation, and
    // cheerfully tosses the blank photo off-right.
    const {
        LOOP_START, ENTER_AT, SEAM_Y, SEAM_X, SEAM_FACE, SEAM_EYE, ENTER_X, STAGE_X, STAGE_Y, CARD_SIZE,
        PHOTO_GLIDE, photoMarkup, scanWipeMarkup,
        smoothstep,
    } = ocr;
    const PERIOD = 7200;
    const LOOP_END = LOOP_START + PERIOD; // 7740
    const DURATION = LOOP_END + 880;      // 8620

    // Cycle clock p in [0..7200ms], matching ocr-scan's unhurried beat phrasing:
    //   0..500:     scenic photo glides cleanly in; Nook snaps eagerly to meet it
    //   500..880:   register beat -> anticipation coil -> fires Scan #1 (mirrors ocr-scan!)
    //   880..1940:  unhurried 1060ms Scan #1 sweeps top-to-bottom -> zero text!
    //   1940..3140: double-take -> snappy confused head-tilt (-10.8°) + unhurried quizzical blink
    //   3140..4260: wind-up -> three hearty, readable comic shakes (photo & Nook rattle together!)
    //   4260..4500: settle & hopeful pause -> ready coil for Retry Scan #2
    //   4500..5520: unhurried 1020ms hopeful Retry Scan #2 -> STILL nothing!
    //   5520..6240: exasperated ear-flop & deadpan frown hold ("welp, definitely blank.")
    //   6240..6920: cheeky wind-up -> tumbling toss off-right + follow-through watch
    //   6920..7200: calm glide back to exact seam hold
    const CYCLE = ocr.splines({
        bodyY: [
            [0, 'hold', ...SEAM_Y],
            [185, 'snap', -1.86, -0.090],    // reactive eager perk (matches ocr-scan!)
            [500, 'out', -2.18, -0.120],
            [745, 'in', -2.62, -0.172],      // crisp anticipation coil
            [875, 'snap', -2.14, -0.118],    // Scan #1 starts
            [1420, null, -2.30, -0.134],
            [1930, null, -2.36, -0.140],
            [2110, null, -2.34, -0.138],     // "...wait, nothing?" beat
            [2275, 'snap', -2.08, -0.112],   // confused head-tilt!
            [3110, null, -2.18, -0.122],     // unhurried confused hold
            [3285, 'in', -2.56, -0.164],     // hearty shake wind-up!
            // Three readable comic shakes (~230ms per swing)
            [3505, 'snap', -1.94, -0.096],
            [3745, 'snap', -1.82, -0.084],
            [3975, 'snap', -1.92, -0.094],
            [4200, 'out', -2.24, -0.128],    // settles after shake
            [4395, 'in', -2.52, -0.160],     // hopeful coil for Retry Scan #2
            [4505, 'snap', -2.12, -0.116],   // fires Retry Scan #2!
            [5020, null, -2.28, -0.132],
            [5510, null, -2.36, -0.140],
            // Still nothing! Generous exasperated deflate hold -> coil -> BIG TOSS!
            [5680, 'snap', -2.56, -0.166],
            [6200, null, -2.62, -0.172],     // lets exasperation really land!
            [6390, 'in', -2.70, -0.180],     // deliberate toss wind-up
            [6545, 'snap', -1.68, -0.072],   // YEET! cheeky toss off-right!
            [6905, 'out', -2.08, -0.110],    // watches it sail away
            [PERIOD, 'hold', ...SEAM_Y],
        ],
        bodyX: [
            [0, 'hold', ...SEAM_X],
            [195, 'snap', -0.02, 0.46, 2.3],
            [505, 'out', -0.44, -0.08, -0.4],
            [750, 'in', -0.62, -0.52, -2.8],
            [880, 'snap', -0.22, 0.44, 2.2],
            [1400, null, -0.48, -0.18, -1.0],
            [1930, null, -0.28, 0.30, 1.5],
            [2110, null, -0.32, 0.22, 1.1],
            // Confused sideways head-tilt! (well inside tile margin)
            [2285, 'snap', -0.64, -0.82, -10.5],
            [3115, null, -0.68, -0.88, -11.0],
            [3290, 'in', -0.54, -0.48, -4.0],
            // Hearty 3-beat shake left <-> right!
            [3515, 'snap', -0.78, -0.78, -6.2],
            [3755, 'snap', 0.14, 0.96, 7.0],
            [3985, 'snap', -0.74, -0.76, -6.0],
            [4215, 'out', -0.36, 0.20, 1.0],
            // Hopeful Retry Scan #2
            [4510, 'snap', -0.24, 0.36, 1.8],
            [5020, null, -0.46, -0.14, -0.8],
            [5510, null, -0.26, 0.34, 1.7],
            // Exasperated deflate hold -> coil left -> cheeky toss right!
            [5690, 'snap', -0.64, -0.68, -5.2],
            [6205, null, -0.68, -0.74, -5.6],
            [6395, 'in', -0.74, -0.82, -6.2],
            [6555, 'snap', 0.12, 0.96, 5.8],   // follow-through tossing right!
            [6915, 'out', -0.34, 0.14, 0.8],
            [PERIOD, 'hold', ...SEAM_X],
        ],
        face: [
            [0, 'hold', ...SEAM_FACE],
            [205, 'snap', 1.18, 0.26, 0.44, 0.62, 7, 0.26, 0],
            [520, 'out', 0.82, 0.14, 0.24, 0.50, 5.5, 0, 0],
            [760, 'in', 0.18, -0.16, -0.54, 0.16, 1, 0, 0],
            [895, 'snap', 1.10, 0.20, -0.32, 0.36, 4, 0.22, 0],
            [1440, null, 0.98, 0.12, -0.24, 0.54, 6, 0, 0],
            [1940, null, 0.92, 0.14, -0.16, 0.44, 4.5, 0, 0],
            [2120, null, 0.88, 0.10, 0.08, 0.22, 2, 0, 0.12],
            // Confused head-tilt: ear perks high curiously, brow lifts, puzzled mouth
            [2300, 'snap', 1.24, -0.24, 0.36, 0.02, -1.5, 0, 0.36],
            [3120, null, 1.08, -0.26, 0.30, -0.04, -2.2, 0, 0.42],
            [3300, 'in', 0.10, -0.18, -0.36, 0.04, -1, 0, 0.26],
            // Determined effort while giving three hearty comic shakes!
            [3525, 'snap', -0.38, -0.26, -0.48, 0.04, -1, 0.56, 0.22],
            [3765, 'snap', 0.96, 0.30, -0.52, 0.06, -1, 0.72, 0.22],
            [3995, 'snap', -0.34, -0.26, -0.48, 0.04, -1, 0.54, 0.22],
            // Hopeful brighten & Retry Scan #2!
            [4235, 'out', 1.12, 0.18, 0.28, 0.62, 7, 0, 0],
            [4410, 'in', 0.34, -0.10, -0.40, 0.34, 3.5, 0, 0],
            [4525, 'snap', 1.04, 0.16, -0.26, 0.62, 7, 0.16, 0],
            [5040, null, 0.96, 0.14, -0.22, 0.58, 6.5, 0, 0],
            [5520, null, 0.90, 0.14, -0.20, 0.46, 5, 0, 0],
            // Still nothing! Generous exasperated ear-flop + frown hold -> cheeky toss!
            [5700, 'snap', -0.78, -0.30, -0.22, -0.20, -4.5, 0, 0.68],
            [6220, null, -0.82, -0.32, -0.26, -0.22, -4.8, 0, 0.72],
            [6405, 'in', -0.54, -0.26, -0.18, 0.02, -1, 0, 0.34],
            [6565, 'snap', 1.32, 0.32, 0.52, 0.84, 9.5, 0.92, 0], // "welp, yeet!"
            [6925, 'out', 0.86, 0.12, 0.26, 0.68, 7.5, 0, 0],
            [PERIOD, 'hold', ...SEAM_FACE],
        ],
        eye: [
            [0, 'hold', ...SEAM_EYE],
            [180, 'snap', 4.54, 1.48, 1.02, -0.10, 0.95],
            [495, 'out', 4.34, 0.54, 1.08, -0.04, 0.97],
            [740, 'in', 1.78, 0.36, 0.86, 0.08, 1.05],
            [875, 'snap', 2.86, -0.44, 1.12, -0.10, 0.99], // Scan #1 line 1
            [1380, null, 2.74, 0.60, 0.84, 0.10, 1.00],
            [1580, null, 2.82, -0.32, 0.72, -0.08, 1.00],  // Scan #1 line 2
            [1930, null, 2.94, 0.48, 0.56, 0.06, 0.99],
            [2105, null, 4.18, 0.32, 0.92, -0.04, 0.97],   // brief double-take
            // Confused wide head-tilt + unhurried quizzical blink!
            [2275, 'snap', 4.42, -0.28, 0.92, -0.34, 0.96],
            [2535, null, 4.38, -0.28, 0.90, -0.34, 0.96],
            [2625, 'land', -0.56, -0.20, 0.78, -0.16, 1.06],
            [2715, 'hold', -0.52, -0.20, 0.78, -0.16, 1.06],
            [2825, 'snap', 4.34, -0.24, 0.90, -0.34, 0.96],
            [3110, null, 4.26, -0.24, 0.88, -0.34, 0.96],
            // Determined scrunched squint through the 3 hearty shakes!
            [3285, 'in', 2.20, -0.18, 0.84, -0.14, 1.02],
            [3510, 'snap', 1.84, -0.46, 0.86, -0.20, 1.04],
            [3750, 'snap', 1.80, 0.56, 0.88, 0.20, 1.04],
            [3980, 'snap', 1.84, -0.42, 0.86, -0.18, 1.04],
            // Bright hopeful pause -> Retry Scan #2!
            [4225, 'snap', 4.36, 0.32, 1.12, -0.04, 0.96],
            [4400, 'in', 2.04, 0.32, 0.88, 0.04, 1.03],
            [4515, 'snap', 2.88, -0.36, 1.08, -0.08, 0.99],
            [5020, null, 2.80, 0.56, 0.82, 0.08, 1.00],
            [5510, null, 2.92, 0.46, 0.56, 0.06, 0.99],
            // Still nothing! Dry half-lidded stare -> watches tossed photo sail off-right!
            [5685, 'snap', 1.60, 0.32, 0.84, -0.16, 1.03],
            [6200, null, 1.54, 0.32, 0.82, -0.16, 1.03],
            [6390, 'in', 2.40, 0.18, 0.84, -0.14, 1.01],
            [6550, 'snap', 4.26, 0.86, 0.96, -0.08, 0.96],
            [6910, 'out', 4.12, 1.08, 0.86, -0.06, 0.97],
            [PERIOD, 'hold', ...SEAM_EYE],
        ],
    });
    const END = ocr.ending(LOOP_END, DURATION, { calm: true });

    // Hearty 3-beat photo shake (3280..4260ms): unhurried, readable comic rattles coupled
    // directly to Nook's shake, clear of the tile top edge and Nook's brow.
    const PHOTO_SHAKE = rig.splineTrack([
        [3280, 'hold', STAGE_X, STAGE_Y, 0],
        [3525, 'snap', STAGE_X - 2.3, STAGE_Y - 0.55, -18],
        [3765, 'snap', STAGE_X + 2.4, STAGE_Y - 0.70, 19],
        [3995, 'snap', STAGE_X - 1.9, STAGE_Y - 0.50, -15],
        [4140, 'out', STAGE_X + 0.55, STAGE_Y - 0.15, 5],
        [4260, 'hold', STAGE_X, STAGE_Y, 0],
    ]);

    // Cheeky tumbling toss off-right (clear of Nook's left ear & top-right rx=7.5 corner).
    const PHOTO_TOSS = rig.splineTrack([
        [6360, 'hold', STAGE_X, STAGE_Y, 0],
        [6445, 'in', STAGE_X - 0.9, STAGE_Y + 0.35, -10], // wind-up dip
        [6610, 'snap', 24.8, 4.85, 30],                   // launched up-right!
        [6765, null, 32.8, 8.8, 66],
        [6920, 'hold', ENTER_X, 11.6, 98],
    ]);

    return ocr.loopAnim({
        id: 'ocr-scan-blank',
        family: 'OCR',
        variant: 'Blank Photo (Shake, Retry & Toss)',
        order: 263,
        description: 'Nook scans a scenic photo and finds zero text, tilts its head in confusion, shakes the photo vigorously, tries scanning a second time with no luck, and cheerfully tosses it aside.',
        duration: DURATION,
        keyTimes: [0, 540, 1950, 2940, 4290, 5540, 6460, 7740, DURATION],
        loop: [LOOP_START, LOOP_END],
        marks: { scan: LOOP_START, done: LOOP_END },
        cycle: CYCLE,
        end: END,
        draw(p, { colors, rig: r, clipId }) {
            let overlay = '';

            if (p > ENTER_AT && p < 880) {
                const [px, py, ang] = p < 500 ? PHOTO_GLIDE(p) : [STAGE_X, STAGE_Y, 0];
                overlay += photoMarkup(r, colors, { cx: px, cy: py, size: CARD_SIZE, angle: ang });
            } else if (p >= 880 && p < 1940) {
                // Scan #1 -> leaves photo unchanged!
                const u = smoothstep(0, 1, (p - 880) / (1940 - 880));
                const beamOp = smoothstep(0, 0.08, u) * (1 - smoothstep(0.92, 1, u));
                overlay += scanWipeMarkup({
                    clipId, cx: STAGE_X, cy: STAGE_Y, size: CARD_SIZE,
                    beamFrac: u, beamOp, blank: true, colors, rig: r,
                });
            } else if (p >= 1940 && p < 4500) {
                // Confused head-tilt hold, hearty 3-beat comic rattle, then hopeful settle!
                const [px, py, ang] = (p >= 3280 && p <= 4260) ? PHOTO_SHAKE(p) : [STAGE_X, STAGE_Y, 0];
                overlay += photoMarkup(r, colors, { cx: px, cy: py, size: CARD_SIZE, angle: ang });
            } else if (p >= 4500 && p < 5520) {
                // Hopeful Retry Scan #2 -> still unchanged!
                const u = smoothstep(0, 1, (p - 4500) / (5520 - 4500));
                const beamOp = smoothstep(0, 0.08, u) * (1 - smoothstep(0.92, 1, u));
                overlay += scanWipeMarkup({
                    clipId, cx: STAGE_X, cy: STAGE_Y, size: CARD_SIZE,
                    beamFrac: u, beamOp, blank: true, colors, rig: r,
                });
            } else if (p >= 5520 && p < 6920) {
                // Exasperated deflate hold, then cheeky tumbling toss off-right!
                const [px, py, ang] = p < 6360 ? [STAGE_X, STAGE_Y, 0] : PHOTO_TOSS(p);
                overlay += photoMarkup(r, colors, { cx: px, cy: py, size: CARD_SIZE, angle: ang });
            }

            // Crisp toss streaks in the open sky the blank photo just left.
            if (p > 6515 && p < 6815) {
                const streaks = r.streakLines({
                    points: [[19.2, 3.7, 1.0], [20.2, 6.0, 0.80]],
                    angle: -98,
                    length: 3.8,
                });
                overlay += r.actionLines({
                    lines: streaks, elapsed: p, start: 6515, end: 6815, colors, opacity: 0.88, stagger: 18,
                });
            }

            return { behind: '', overlay };
        },
    });
});
