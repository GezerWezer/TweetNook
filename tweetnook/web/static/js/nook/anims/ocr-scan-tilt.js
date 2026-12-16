'use strict';
(function (root, factory) {
    const node = typeof module !== 'undefined' && module.exports;
    const rig = node ? require('../rig.js') : root.NookRig;
    const ocr = node ? require('./families/ocr.js') : root.NookFamilies['ocr'];
    rig.defineAnim(factory(rig, ocr), root, node && module);
})(typeof globalThis !== 'undefined' ? globalThis : this, function (rig, ocr) {
    // OCR 2 — Crooked Photo Bonk:
    // A visibly crooked photo (+24°) glides into open sky. After a brief register beat, Nook
    // snaps sideways into a wry head-cock with a real frown and unhurried perplexed blink,
    // decides that won't do, coils left and springs up to bonk it straight with its brow, savors
    // a smug half-lidded grin before running an unhurried scan wipe into [ T ], and pockets it.
    const {
        LOOP_START, ENTER_AT, SEAM_Y, SEAM_X, SEAM_FACE, SEAM_EYE, ENTER_X, STAGE_X, STAGE_Y, CARD_SIZE,
        photoMarkup, ocrCardMarkup, scanWipeMarkup, stow,
        clamp, smoothstep,
    } = ocr;
    const PERIOD = 5860;
    const LOOP_END = LOOP_START + PERIOD; // 6400
    const DURATION = LOOP_END + 880;      // 7280

    // Cycle clock p in [0..5860ms], paced to match ocr-scan's unhurried rhythm:
    //   0..560:     crooked photo (+24°) glides cleanly in and settles askew
    //   560..760:   brief "wait a second..." register beat before reacting
    //   760..2020:  snappy sideways head-cock + readable frown, perplexed blink & exasperated squint
    //   2020..2640: deliberate feisty coil left -> exact flush brow-bonk -> photo arcs & springs level
    //   2640..3260: smug half-lidded savor hold -> crisp focus coil to fire the scan bar
    //   3260..4320: unhurried 1060ms optical scan wipe (matching ocr-scan) turns photo into [ T ]
    //   4320..5040: proud [ T ] celebration pop & generous hero hover -> eager brow lift
    //   5040..5860: [ T ] drops cleanly behind brow -> warm crescent catch squash & calm seam settle
    const CYCLE = ocr.splines({
        bodyY: [
            [0, 'hold', ...SEAM_Y],
            [185, 'snap', -1.88, -0.092],
            [540, 'out', -2.18, -0.120],
            [760, null, -2.20, -0.122],      // brief register pause
            [925, 'snap', -2.30, -0.134],    // snappy sideways head-cock!
            [1520, null, -2.36, -0.140],
            [2000, null, -2.42, -0.148],     // sinks deeper into exasperation
            [2245, 'in', -2.74, -0.184],     // deliberate feisty wind-up coil!
            [2400, 'out', -1.92, -0.102],    // exact flush brow-bonk!
            [2620, 'out', -2.30, -0.134],    // lands into smug settle
            [3080, null, -2.24, -0.128],     // holds smug satisfaction
            [3165, 'in', -2.52, -0.160],     // crisp focus coil for scan
            [3265, 'snap', -2.18, -0.122],   // fires scan bar!
            [3820, null, -2.30, -0.134],
            [4300, null, -2.36, -0.140],
            [4455, 'snap', -1.74, -0.076],   // proud celebration pop on [ T ]!
            [4740, null, -1.86, -0.090],     // lets the pride breathe
            [5020, null, -1.96, -0.100],
            [5270, 'hit', -2.38, -0.144],    // contact catch!
            [5375, 'snap', -2.76, -0.184],   // juicy squash
            [5500, null, -2.70, -0.178],     // savors the crescent grin
            [5650, 'out', -1.94, -0.098],    // buoyant rebound
            [PERIOD, 'hold', ...SEAM_Y],
        ],
        bodyX: [
            [0, 'hold', ...SEAM_X],
            [195, 'snap', -0.04, 0.44, 2.2],
            [545, 'out', -0.44, -0.06, -0.4],
            [760, null, -0.44, -0.04, -0.2],
            [920, 'snap', 0.48, 1.38, 10.8],  // snappy comedic sideways tilt!
            [1520, null, 0.52, 1.42, 11.3],
            [2000, null, 0.56, 1.46, 11.8],   // leans even more askew ("seriously?!")
            [2245, 'in', -0.84, -0.88, -5.4], // deliberate coil left
            [2400, 'snap', -0.18, 0.28, -2.6], // exact flush brow-bonk angle!
            [2640, 'out', -0.46, -0.18, -1.1],
            [3080, null, -0.44, -0.12, -0.7],  // calm smug savor
            [3270, 'snap', -0.24, 0.36, 1.8],  // leans into smooth scan
            [3800, null, -0.48, -0.16, -0.9],
            [4300, null, -0.26, 0.34, 1.7],
            [4465, 'snap', -0.56, -0.42, -2.6], // proud rock left
            [4760, null, -0.48, -0.18, -1.0],
            [5025, 'out', -0.44, 0.06, 0.3],
            [5385, null, -0.48, -0.10, -0.5],
            [5665, 'out', -0.42, 0.12, 0.7],
            [PERIOD, 'hold', ...SEAM_X],
        ],
        face: [
            [0, 'hold', ...SEAM_FACE],
            [205, 'snap', 1.14, 0.24, 0.42, 0.58, 6.5, 0.20, 0],
            [555, 'out', 0.74, 0.12, 0.20, 0.38, 4, 0, 0],
            [770, null, 0.72, 0.12, 0.18, 0.30, 3, 0, 0],
            [940, 'snap', 0.88, 0.36, -0.08, -0.10, -3, 0, 0.48],   // quizzical frown!
            [1520, null, 0.64, 0.38, -0.22, -0.14, -3.5, 0, 0.56],
            [2010, null, -0.24, 0.42, -0.44, -0.18, -4.5, 0, 0.68], // ear drops: "nope!"
            [2255, 'in', -0.42, -0.28, -0.52, 0.04, -1, 0, 0.28],   // grit coil
            [2400, 'out', 1.42, 0.20, 0.24, 1.05, 12, 1.05, 0],     // WHACK! flush contact + foot kick!
            [2650, 'out', 1.14, 0.12, 0.26, 1.16, 13, 0, 0],        // smug "hmph, better" grin!
            [3080, null, 1.08, 0.14, 0.22, 1.14, 12.5, 0, 0],       // holds smug grin!
            [3175, 'in', 0.34, -0.10, -0.44, 0.36, 4, 0, 0],
            [3285, 'snap', 1.04, 0.16, -0.28, 0.72, 8, 0.18, 0],    // fires scan!
            [3820, null, 0.98, 0.12, -0.24, 0.88, 9.5, 0, 0],
            [4315, null, 1.00, 0.14, -0.18, 1.00, 11, 0, 0],
            [4475, 'snap', 1.36, -0.06, 0.56, 1.20, 13.5, 0.56, 0], // proud beam + kick!
            [4765, null, 1.24, 0.04, 0.50, 1.16, 13, 0.18, 0],
            [5035, 'snap', 1.04, 0.08, 0.84, 0.98, 11, 0.20, 0],    // brow opens wide for drop
            [5285, null, 0.66, -0.02, 0.08, 1.12, 12.5, 0, 0],
            [5390, 'snap', 0.22, -0.10, -0.14, 1.18, 13.5, 0, 0],   // big warm catch grin
            [5515, null, 0.30, -0.08, -0.10, 1.18, 13.5, 0, 0],
            [5665, 'out', 0.98, 0.08, 0.38, 0.94, 10.5, 0.14, 0],
            [PERIOD, 'hold', ...SEAM_FACE],
        ],
        eye: [
            [0, 'hold', ...SEAM_EYE],
            [180, 'snap', 4.52, 1.44, 1.00, -0.10, 0.95],
            [535, 'out', 4.30, 0.58, 1.06, -0.04, 0.97],
            [755, null, 4.28, 0.58, 1.06, -0.02, 0.97],
            [915, 'snap', 4.20, 0.62, 0.80, 0.38, 0.96],    // wide crooked double-take!
            [1235, null, 4.14, 0.62, 0.78, 0.38, 0.96],     // holds wide perplexed stare
            [1325, 'land', -0.58, 0.60, 0.76, 0.18, 1.07],  // unhurried perplexed blink!
            [1410, 'hold', -0.54, 0.60, 0.76, 0.18, 1.07],
            [1520, 'snap', 2.20, 0.64, 0.78, 0.40, 1.01],   // unimpressed crooked squint
            [2000, null, 2.12, 0.64, 0.78, 0.40, 1.01],     // deadpan hold before deciding
            [2240, 'in', 1.88, 0.18, 0.72, -0.14, 1.04],    // determined bonk grit
            [2400, 'snap', 4.38, 0.38, 1.12, -0.06, 0.95],  // BONK triumph!
            [2630, 'out', 1.72, 0.40, 1.04, -0.06, 1.02],   // smug half-lidded satisfaction!
            [3070, null, 1.80, 0.40, 1.04, -0.06, 1.02],    // unhurried smug savor!
            [3165, 'in', 2.04, 0.34, 0.88, 0.04, 1.03],
            [3270, 'snap', 2.86, -0.38, 1.10, -0.10, 0.99], // confident smooth scan line 1
            [3780, null, 2.78, 0.58, 0.82, 0.08, 1.00],
            [3960, null, 2.84, -0.30, 0.70, -0.08, 1.00],   // scan line 2
            [4300, null, 2.92, 0.54, 0.54, 0.08, 0.99],
            [4455, 'snap', 4.38, 0.28, 1.12, -0.06, 0.95],  // proud wide-eyed beam
            [4745, null, 4.32, 0.26, 1.10, -0.05, 0.95],
            [5020, 'snap', 4.32, 0.26, 1.18, -0.04, 0.96],  // eager look up at drop
            [5275, null, 2.20, 0.18, 1.46, -0.05, 0.97],
            [5385, 'snap', -1.00, 0.14, 2.20, -0.06, 0.96], // deep warm crescent catch!
            [5515, null, -0.92, 0.14, 2.14, -0.05, 0.96],
            [5660, 'out', 3.74, 0.62, 0.96, -0.05, 0.97],
            [PERIOD, 'hold', ...SEAM_EYE],
        ],
    });
    const END = ocr.ending(LOOP_END, DURATION);

    // Crooked photo (+24°): glides through the flat right wall with a jaunty swing, hangs
    // askew at cy=5.55 so Nook's brow kisses its lower corner flush at p = 2400, then springs
    // high and settles dead-level with plenty of open air before the scan begins at p = 3260.
    const CROOKED_PHOTO = rig.splineTrack([
        [ENTER_AT, 'launch', ENTER_X, 10.6, 34],
        [270, 'out', 24.4, 7.5, 27],
        [425, null, 19.2, 5.45, 21],
        [560, 'hold', STAGE_X, 5.55, 24],
        [2395, 'hold', STAGE_X, 5.55, 24],
        [2545, 'snap', STAGE_X + 0.36, STAGE_Y - 1.05, -6.2], // bumped high + whips past level!
        [2685, 'out', STAGE_X - 0.12, STAGE_Y + 0.14, 2.0],
        [2820, 'hold', STAGE_X, STAGE_Y, 0],
    ]);

    const T_POP = rig.splineTrack([
        [4320, 'launch', STAGE_X, STAGE_Y, 0, 1.0, 1.0],
        [4460, 'snap', STAGE_X - 0.16, STAGE_Y - 0.82, -4.0, 1.12, 1.12],
        [4630, 'out', STAGE_X + 0.08, STAGE_Y - 0.26, 1.4, 0.98, 0.98],
        [4880, 'hold', STAGE_X, STAGE_Y - 0.30, 0, 1.0, 1.0],
        [5040, 'hold', STAGE_X, STAGE_Y - 0.85, 0, 1.0, 1.0],
    ]);

    return ocr.loopAnim({
        id: 'ocr-scan-tilt',
        family: 'OCR',
        variant: 'Crooked Photo Bonk',
        order: 261,
        description: 'A crooked photo glides in sideways; Nook pauses, snaps into a wry head-cock with a perplexed blink, coils and bonks it level with its brow, savors a smug grin before the scan wipe, and pockets it.',
        duration: DURATION,
        keyTimes: [0, 540, 1620, 2940, 3540, 4440, 5200, 6400, DURATION],
        loop: [LOOP_START, LOOP_END],
        marks: { scan: LOOP_START, done: LOOP_END },
        cycle: CYCLE,
        end: END,
        draw(p, { colors, rig: r, body, face, clipId }) {
            let behind = '';
            let overlay = '';

            if (p > ENTER_AT && p < 3260) {
                const [px, py, ang] = CROOKED_PHOTO(p);
                overlay += photoMarkup(r, colors, { cx: px, cy: py, size: CARD_SIZE, angle: ang });
            } else if (p >= 3260 && p < 4320) {
                const u = smoothstep(0, 1, (p - 3260) / (4320 - 3260));
                const beamOp = smoothstep(0, 0.08, u) * (1 - smoothstep(0.92, 1, u));
                overlay += scanWipeMarkup({
                    clipId, cx: STAGE_X, cy: STAGE_Y, size: CARD_SIZE,
                    beamFrac: u, beamOp, colors, rig: r,
                });
            } else if (p >= 4320 && p < 5420) {
                if (p < 5040) {
                    const [cx, cy, ang, sx, sy] = T_POP(p);
                    overlay += ocrCardMarkup(colors, { cx, cy, size: CARD_SIZE, angle: ang, scaleX: sx, scaleY: sy });
                } else {
                    const dropU = clamp((p - 5040) / (5420 - 5040), 0, 1);
                    const [tx, ty, ang] = stow(body, face, [STAGE_X, STAGE_Y - 0.85, 0], dropU);
                    behind += ocrCardMarkup(colors, { cx: tx, cy: ty, size: CARD_SIZE, angle: ang });
                }
            }

            return { behind, overlay };
        },
    });
});
