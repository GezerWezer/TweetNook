'use strict';
(function (root, factory) {
    const node = typeof module !== 'undefined' && module.exports;
    const rig = node ? require('../rig.js') : root.NookRig;
    const ocr = node ? require('./families/ocr.js') : root.NookFamilies['ocr'];
    rig.defineAnim(factory(rig, ocr), root, node && module);
})(typeof globalThis !== 'undefined' ? globalThis : this, function (rig, ocr) {
    // OCR 2 — Crooked Photo Nudge:
    // A visibly crooked photo glides in askew. Nook cocks its whole body sideways to try reading
    // it with a perplexed blink, decides that's absurd, springs up to nudge the frame straight
    // with its brow, then runs a crisp, smug scan wipe into [ T ] and pockets it.
    const {
        LOOP_START, ENTER_AT, SEAM_Y, SEAM_X, SEAM_FACE, SEAM_EYE, ENTER_X, STAGE_X, STAGE_Y, CARD_SIZE,
        photoMarkup, ocrCardMarkup, scanWipeMarkup, stow,
        clamp, smoothstep,
    } = ocr;
    const PERIOD = 4200;
    const LOOP_END = LOOP_START + PERIOD; // 4740
    const DURATION = LOOP_END + 880;      // 5620

    // Cycle clock p in [0..4200ms]:
    //   0..580:     crooked photo (+24°) glides in and settles askew
    //   580..1460:  clean head-cock beat: Nook tilts sideways to match it + perplexed blink
    //   1460..2020: coil left -> crisp upward brow-bonk snaps photo level -> smug settle
    //   2020..2980: brisk optical scan wipe turns level photo cleanly into [ T ]
    //   2980..3900: [ T ] hold -> drops behind brow -> warm crescent catch squash
    //   3900..4200: calm return to exact seam hold
    const CYCLE = ocr.splines({
        bodyY: [
            [0, 'hold', ...SEAM_Y],
            [270, null, -2.02, -0.105],
            [580, null, -2.22, -0.125],
            [900, null, -2.32, -0.136],     // sideways head-cock crouch
            [1380, null, -2.38, -0.142],
            [1540, 'launch', -2.68, -0.176], // wind-up coil
            [1665, null, -1.78, -0.088],     // upward brow-nudge making flush contact!
            [1870, null, -2.26, -0.130],
            [2040, null, -2.22, -0.125],
            [2950, null, -2.36, -0.140],
            [3120, null, -1.92, -0.095],    // smug pop on [ T ]
            [3320, null, -2.02, -0.104],
            [3555, 'hit', -2.36, -0.142],   // pocket catch!
            [3655, null, -2.72, -0.180],
            [3920, null, -2.04, -0.104],
            [PERIOD, 'hold', ...SEAM_Y],
        ],
        bodyX: [
            [0, 'hold', ...SEAM_X],
            [280, null, -0.10, 0.30, 1.4],
            [580, null, -0.44, -0.06, -0.4],
            [900, null, 0.44, 1.24, 9.6],    // pure comedic sideways head-cock!
            [1380, null, 0.48, 1.30, 10.0],
            [1545, null, -0.78, -0.78, -4.6], // coil left
            [1665, null, -0.18, 0.28, -2.6],  // tilt counter-clockwise so right brow lifts cleanly into corner!
            [1900, null, -0.42, -0.10, -0.6],
            [2480, null, -0.32, 0.28, 1.4],
            [2980, null, -0.34, 0.24, 1.2],
            [3140, null, -0.48, -0.16, -0.9],
            [3340, null, -0.44, 0.04, 0.2],
            [3655, null, -0.48, -0.08, -0.4],
            [PERIOD, 'hold', ...SEAM_X],
        ],
        face: [
            [0, 'hold', ...SEAM_FACE],
            [300, null, 0.90, 0.22, 0.32, 0.38, 4, 0, 0],
            [600, null, 0.70, 0.12, 0.20, 0.34, 3.5, 0, 0],
            [920, null, 0.36, 0.36, -0.34, 0.10, 0, 0, 0.18],   // puzzled tilt
            [1390, null, 0.16, 0.40, -0.46, 0.00, -1, 0, 0.34], // wry "nope!"
            [1555, null, 0.20, -0.24, -0.36, 0.18, 1.5, 0, 0.12],
            [1670, null, 1.32, 0.18, 0.42, 0.90, 10, 0.85, 0],  // crisp flush nudge!
            [1920, null, 1.02, 0.12, 0.28, 0.94, 10.5, 0, 0],   // smug settle
            [2460, null, 0.94, 0.14, -0.22, 0.72, 8, 0, 0],
            [2980, null, 0.92, 0.14, -0.24, 0.80, 9, 0, 0],
            [3150, null, 1.22, 0.10, 0.48, 1.06, 12.5, 0.26, 0],
            [3350, null, 0.98, 0.08, 0.78, 0.88, 9.5, 0.16, 0],
            [3580, null, 0.68, -0.02, 0.10, 1.04, 11.5, 0, 0],
            [3680, null, 0.28, -0.08, -0.16, 1.20, 14, 0, 0],
            [3940, null, 0.84, 0.08, 0.30, 0.78, 8.5, 0, 0],
            [PERIOD, 'hold', ...SEAM_FACE],
        ],
        eye: [
            [0, 'hold', ...SEAM_EYE],
            [280, null, 4.36, 1.36, 0.94, -0.08, 0.96],
            [580, null, 4.26, 0.56, 1.04, -0.04, 0.97],
            [890, null, 2.70, 0.70, 0.86, 0.34, 0.98],  // crooked reading squint
            [1060, null, 2.65, 0.70, 0.84, 0.34, 0.98],
            [1150, 'land', -0.48, 0.66, 0.78, 0.14, 1.06], // perplexed blink mid-tilt
            [1205, 'hold', -0.44, 0.66, 0.78, 0.14, 1.06],
            [1300, 'snap', 2.40, 0.68, 0.80, 0.36, 0.99],
            [1535, null, 2.35, 0.18, 0.72, -0.10, 1.01],
            [1665, null, 4.46, 0.42, 1.22, -0.06, 0.95], // bonk!
            [1920, null, 3.85, 0.40, 1.08, -0.05, 0.97],
            [2120, null, 2.72, 0.34, 1.04, -0.04, 1.00], // brisk clean scan
            [2950, null, 2.78, 0.44, 0.58, 0.03, 1.00],
            [3135, null, 4.32, 0.34, 1.16, -0.05, 0.96],
            [3340, null, 4.30, 0.28, 1.20, -0.04, 0.96],
            [3565, null, 2.40, 0.18, 1.44, -0.05, 0.97],
            [3675, null, -1.06, 0.14, 2.26, -0.06, 0.96],
            [3930, null, 3.68, 0.58, 0.94, -0.05, 0.97],
            [PERIOD, 'hold', ...SEAM_EYE],
        ],
    });
    const END = ocr.ending(LOOP_END, DURATION);

    // Crooked photo (+24°): glides cleanly through the flat right wall, hangs visibly askew at
    // cy=5.55 so Nook's brow kisses the tilted lower corner cleanly at p = 1665, then hops level.
    const CROOKED_PHOTO = rig.splineTrack([
        [ENTER_AT, 'launch', ENTER_X, 9.2, 34],
        [270, null, 25.0, 7.5, 26],
        [430, null, 19.3, 5.45, 22],
        [580, 'hold', STAGE_X, 5.55, 24],
        [1655, 'hold', STAGE_X, 5.55, 24],
        [1780, null, STAGE_X + 0.30, STAGE_Y - 0.95, -4.8], // bumped upright + light hop
        [1895, null, STAGE_X - 0.10, STAGE_Y + 0.10, 1.4],
        [1990, 'hold', STAGE_X, STAGE_Y, 0],
    ]);

    return ocr.loopAnim({
        id: 'ocr-scan-tilt',
        family: 'OCR',
        variant: 'Crooked Photo Nudge',
        order: 261,
        description: 'A crooked photo hangs sideways; Nook cocks its body to read it with a puzzled blink, nudges the frame straight with its brow, then wipes it cleanly into TweetNook’s OCR icon.',
        duration: DURATION,
        keyTimes: [0, 540, 1520, 2200, 2960, 3440, 4120, 4740, DURATION],
        loop: [LOOP_START, LOOP_END],
        marks: { scan: LOOP_START, done: LOOP_END },
        cycle: CYCLE,
        end: END,
        draw(p, { colors, rig: r, body, face, clipId }) {
            let behind = '';
            let overlay = '';

            if (p > ENTER_AT && p < 2020) {
                const [px, py, ang] = CROOKED_PHOTO(p);
                overlay += photoMarkup(r, colors, { cx: px, cy: py, size: CARD_SIZE, angle: ang });
            } else if (p >= 2020 && p < 2980) {
                const u = smoothstep(0, 1, (p - 2020) / (2980 - 2020));
                const beamOp = smoothstep(0, 0.10, u) * (1 - smoothstep(0.90, 1, u));
                overlay += scanWipeMarkup({
                    clipId, cx: STAGE_X, cy: STAGE_Y, size: CARD_SIZE,
                    beamFrac: u, beamOp, colors, rig: r,
                });
            } else if (p >= 2980 && p < 3720) {
                if (p < 3340) {
                    const popU = clamp((p - 2980) / 300, 0, 1);
                    const bump = 1 + 0.08 * Math.sin(popU * Math.PI);
                    const liftU = smoothstep(3180, 3340, p);
                    overlay += ocrCardMarkup(colors, {
                        cx: STAGE_X, cy: STAGE_Y - 0.65 * liftU, size: CARD_SIZE, scaleX: bump, scaleY: bump,
                    });
                } else {
                    const dropU = clamp((p - 3340) / (3720 - 3340), 0, 1);
                    const [tx, ty, ang] = stow(body, face, [STAGE_X, STAGE_Y - 0.65, 0], dropU);
                    behind += ocrCardMarkup(colors, { cx: tx, cy: ty, size: CARD_SIZE, angle: ang });
                }
            }

            return { behind, overlay };
        },
    });
});
