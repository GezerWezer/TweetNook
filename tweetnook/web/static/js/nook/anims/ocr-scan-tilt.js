'use strict';
(function (root, factory) {
    const node = typeof module !== 'undefined' && module.exports;
    const rig = node ? require('../rig.js') : root.NookRig;
    const ocr = node ? require('./families/ocr.js') : root.NookFamilies['ocr'];
    rig.defineAnim(factory(rig, ocr), root, node && module);
})(typeof globalThis !== 'undefined' ? globalThis : this, function (rig, ocr) {
    // OCR 2 — Crooked Photo Bonk:
    // A visibly crooked photo (+24°) glides into open sky. Nook snaps sideways into a wry
    // head-cock with a real frown and unhurried perplexed blink, decides that's absurd, coils left
    // and springs up to bonk it straight with its brow, savors a smug grin through the wipe into
    // [ T ], and pockets it.
    const {
        LOOP_START, ENTER_AT, SEAM_Y, SEAM_X, SEAM_FACE, SEAM_EYE, ENTER_X, STAGE_X, STAGE_Y, CARD_SIZE,
        photoMarkup, ocrCardMarkup, scanWipeMarkup, stow,
        clamp, smoothstep,
    } = ocr;
    const PERIOD = 4320;
    const LOOP_END = LOOP_START + PERIOD; // 4860
    const DURATION = LOOP_END + 880;      // 5740

    // Cycle clock p in [0..4320ms]:
    //   0..540:     crooked photo (+24°) glides cleanly in and settles askew
    //   540..1460:  snappy sideways head-cock + readable frown & unhurried perplexed blink
    //   1460..2160: feisty coil left -> exact flush brow-bonk snaps photo level -> smug grin hold
    //   2160..3120: smooth confident scan wipe turns level photo cleanly into [ T ]
    //   3120..4040: [ T ] pop & hold -> drop behind brow -> warm crescent catch squash & rebound
    //   4040..4320: calm glide back to exact seam hold
    const CYCLE = ocr.splines({
        bodyY: [
            [0, 'hold', ...SEAM_Y],
            [185, 'snap', -1.88, -0.092],
            [540, 'out', -2.18, -0.120],
            [690, 'snap', -2.30, -0.134],    // snappy sideways head-cock!
            [1440, null, -2.40, -0.145],     // sinks deeper into exasperation
            [1625, 'in', -2.74, -0.184],     // feisty wind-up coil!
            [1760, 'out', -1.92, -0.102],    // exact flush brow-bonk!
            [1940, 'out', -2.30, -0.134],    // smug settle
            [2180, null, -2.22, -0.125],
            [3100, null, -2.36, -0.140],
            [3240, 'snap', -1.78, -0.080],   // smug proud pop on [ T ]!
            [3530, null, -1.96, -0.100],
            [3755, 'hit', -2.38, -0.144],    // contact catch!
            [3855, 'snap', -2.76, -0.184],
            [3965, null, -2.70, -0.178],     // savors crescent catch
            [4120, 'out', -1.94, -0.098],
            [PERIOD, 'hold', ...SEAM_Y],
        ],
        bodyX: [
            [0, 'hold', ...SEAM_X],
            [195, 'snap', -0.04, 0.44, 2.2],
            [540, 'out', -0.44, -0.06, -0.4],
            [685, 'snap', 0.48, 1.38, 10.8],  // snappy comedic tilt!
            [1440, null, 0.56, 1.46, 11.8],   // leans even more askew ("seriously?!")
            [1625, 'in', -0.84, -0.88, -5.4], // feisty coil left
            [1760, 'snap', -0.18, 0.28, -2.6], // exact flush brow-bonk angle!
            [1960, 'out', -0.46, -0.16, -1.0],
            [2620, null, -0.26, 0.36, 1.8],
            [3110, null, -0.32, 0.28, 1.4],
            [3250, 'snap', -0.54, -0.36, -2.2],
            [3535, 'out', -0.44, 0.06, 0.3],
            [3865, null, -0.48, -0.10, -0.5],
            [PERIOD, 'hold', ...SEAM_X],
        ],
        face: [
            [0, 'hold', ...SEAM_FACE],
            [205, 'snap', 1.14, 0.24, 0.42, 0.58, 6.5, 0.20, 0],
            [555, 'out', 0.72, 0.12, 0.20, 0.36, 4, 0, 0],
            [705, 'snap', 0.86, 0.36, -0.08, -0.10, -3, 0, 0.48],   // quizzical frown!
            [1140, null, 0.62, 0.38, -0.22, -0.14, -3.5, 0, 0.56],
            [1450, null, -0.22, 0.42, -0.44, -0.18, -4.5, 0, 0.68], // ear drops: "nope!"
            [1635, 'in', -0.42, -0.28, -0.52, 0.04, -1, 0, 0.28],   // grit coil
            [1760, 'out', 1.42, 0.20, 0.24, 1.05, 12, 1.05, 0],     // WHACK! flush contact + foot kick!
            [1970, 'out', 1.12, 0.12, 0.26, 1.16, 13, 0, 0],        // smug "hmph, better" grin!
            [2170, null, 1.08, 0.14, 0.22, 1.14, 12.5, 0, 0],       // holds smug grin!
            [2620, null, 0.98, 0.16, -0.22, 0.94, 10.5, 0, 0],
            [3120, null, 0.96, 0.14, -0.20, 0.98, 11, 0, 0],
            [3260, 'snap', 1.32, 0.08, 0.56, 1.20, 13.5, 0.44, 0],
            [3545, 'snap', 1.04, 0.08, 0.84, 0.98, 11, 0.20, 0],
            [3770, null, 0.66, -0.02, 0.08, 1.12, 12.5, 0, 0],
            [3870, 'snap', 0.22, -0.10, -0.14, 1.18, 13.5, 0, 0],
            [3985, null, 0.30, -0.08, -0.10, 1.18, 13.5, 0, 0],
            [4135, 'out', 0.96, 0.08, 0.36, 0.92, 10, 0, 0],
            [PERIOD, 'hold', ...SEAM_FACE],
        ],
        eye: [
            [0, 'hold', ...SEAM_EYE],
            [180, 'snap', 4.52, 1.44, 1.00, -0.10, 0.95],
            [535, 'out', 4.30, 0.58, 1.06, -0.04, 0.97],
            [680, 'snap', 4.18, 0.62, 0.80, 0.38, 0.96],   // wide crooked double-take!
            [935, null, 4.12, 0.62, 0.78, 0.38, 0.96],
            [1020, 'land', -0.58, 0.60, 0.76, 0.18, 1.07], // unhurried perplexed blink!
            [1090, 'hold', -0.54, 0.60, 0.76, 0.18, 1.07],
            [1185, 'snap', 2.20, 0.64, 0.78, 0.40, 1.01],  // unimpressed crooked squint
            [1440, null, 2.15, 0.64, 0.78, 0.40, 1.01],
            [1620, 'in', 1.88, 0.18, 0.72, -0.14, 1.04],   // determined bonk grit
            [1760, 'snap', 4.38, 0.38, 1.12, -0.06, 0.95], // BONK triumph!
            [1960, 'out', 1.72, 0.40, 1.04, -0.06, 1.02],  // smug half-lidded satisfaction!
            [2160, null, 1.80, 0.40, 1.04, -0.06, 1.02],   // holds smug look!
            [2290, 'snap', 2.86, -0.32, 1.08, -0.08, 0.99], // confident smooth scan
            [3100, null, 2.88, 0.54, 0.56, 0.08, 0.99],
            [3250, 'snap', 4.38, 0.28, 1.12, -0.06, 0.95],
            [3530, 'snap', 4.32, 0.26, 1.18, -0.04, 0.96],
            [3760, null, 2.20, 0.18, 1.46, -0.05, 0.97],
            [3865, 'snap', -1.00, 0.14, 2.20, -0.06, 0.96],
            [3985, null, -0.92, 0.14, 2.14, -0.05, 0.96],
            [4130, 'out', 3.74, 0.62, 0.96, -0.05, 0.97],
            [PERIOD, 'hold', ...SEAM_EYE],
        ],
    });
    const END = ocr.ending(LOOP_END, DURATION);

    // Crooked photo (+24°): glides through the flat right wall with a jaunty swing, hangs
    // askew at cy=5.55 so Nook's brow kisses its lower corner flush at p = 1760, then springs level.
    const CROOKED_PHOTO = rig.splineTrack([
        [ENTER_AT, 'launch', ENTER_X, 10.6, 34],
        [255, 'out', 24.4, 7.5, 27],
        [410, null, 19.2, 5.45, 21],
        [540, 'hold', STAGE_X, 5.55, 24],
        [1755, 'hold', STAGE_X, 5.55, 24],
        [1885, 'snap', STAGE_X + 0.36, STAGE_Y - 1.05, -6.2], // bumped high + whips past level!
        [2005, 'out', STAGE_X - 0.12, STAGE_Y + 0.14, 2.0],
        [2110, 'hold', STAGE_X, STAGE_Y, 0],
    ]);

    const T_POP = rig.splineTrack([
        [3120, 'launch', STAGE_X, STAGE_Y, 0, 1.0, 1.0],
        [3250, 'snap', STAGE_X - 0.14, STAGE_Y - 0.78, -3.5, 1.11, 1.11],
        [3420, 'out', STAGE_X, STAGE_Y - 0.32, 0, 1.0, 1.0],
        [3540, 'hold', STAGE_X, STAGE_Y - 0.85, 0, 1.0, 1.0],
    ]);

    return ocr.loopAnim({
        id: 'ocr-scan-tilt',
        family: 'OCR',
        variant: 'Crooked Photo Bonk',
        order: 261,
        description: 'A crooked photo glides in sideways; Nook snaps into a wry head-cock with a perplexed blink, coils and bonks it level with its brow, grins smugly through the scan wipe, and pockets it.',
        duration: DURATION,
        keyTimes: [0, 540, 1480, 2300, 3160, 3780, 4400, 4860, DURATION],
        loop: [LOOP_START, LOOP_END],
        marks: { scan: LOOP_START, done: LOOP_END },
        cycle: CYCLE,
        end: END,
        draw(p, { colors, rig: r, body, face, clipId }) {
            let behind = '';
            let overlay = '';

            if (p > ENTER_AT && p < 2160) {
                const [px, py, ang] = CROOKED_PHOTO(p);
                overlay += photoMarkup(r, colors, { cx: px, cy: py, size: CARD_SIZE, angle: ang });
            } else if (p >= 2160 && p < 3120) {
                const u = smoothstep(0, 1, (p - 2160) / (3120 - 2160));
                const beamOp = smoothstep(0, 0.09, u) * (1 - smoothstep(0.91, 1, u));
                overlay += scanWipeMarkup({
                    clipId, cx: STAGE_X, cy: STAGE_Y, size: CARD_SIZE,
                    beamFrac: u, beamOp, colors, rig: r,
                });
            } else if (p >= 3120 && p < 3900) {
                if (p < 3540) {
                    const [cx, cy, ang, sx, sy] = T_POP(p);
                    overlay += ocrCardMarkup(colors, { cx, cy, size: CARD_SIZE, angle: ang, scaleX: sx, scaleY: sy });
                } else {
                    const dropU = clamp((p - 3540) / (3900 - 3540), 0, 1);
                    const [tx, ty, ang] = stow(body, face, [STAGE_X, STAGE_Y - 0.85, 0], dropU);
                    behind += ocrCardMarkup(colors, { cx: tx, cy: ty, size: CARD_SIZE, angle: ang });
                }
            }

            return { behind, overlay };
        },
    });
});
