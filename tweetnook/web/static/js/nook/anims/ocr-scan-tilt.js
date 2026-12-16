'use strict';
(function (root, factory) {
    const node = typeof module !== 'undefined' && module.exports;
    const rig = node ? require('../rig.js') : root.NookRig;
    const ocr = node ? require('./families/ocr.js') : root.NookFamilies['ocr'];
    rig.defineAnim(factory(rig, ocr), root, node && module);
})(typeof globalThis !== 'undefined' ? globalThis : this, function (rig, ocr) {
    // OCR 2 — Crooked Photo Bonk:
    // A visibly crooked photo (+22°) glides into open sky. Nook smoothly cocks sideways to try
    // reading it, gives a perplexed blink and wry squint, coils left and springs up into a big
    // upward-rightward brow-bonk (with crisp open-sky impact rays) that whips the photo level,
    // settles with a proud grin straight into an unhurried scan wipe into [ T ], and pockets it.
    const {
        LOOP_START, ENTER_AT, SEAM_Y, SEAM_X, SEAM_FACE, SEAM_EYE, ENTER_X, STAGE_X, STAGE_Y, CARD_SIZE,
        photoMarkup, ocrCardMarkup, scanWipeMarkup, stow,
        clamp, smoothstep,
    } = ocr;
    const PERIOD = 5080;
    const LOOP_END = LOOP_START + PERIOD; // 5620
    const DURATION = LOOP_END + 880;      // 6500

    // Cycle clock p in [0..5080ms], paced cleanly like ocr-scan with zero dead holds:
    //   0..520:     crooked photo (+22°) glides cleanly in and settles askew
    //   520..1480:  smooth organic head-cock (+9.6°..+10.4°) -> perplexed blink -> wry squint
    //   1480..2260: coil left -> full-body upward brow-bonk at p=1835 with high follow-through &
    //               impact pop -> photo arcs & springs level -> bright proud landing
    //   2260..2400: subtle unified focus dip directly into scan launch
    //   2400..3460: unhurried 1060ms optical scan wipe (matching ocr-scan) turns photo into [ T ]
    //   3460..4240: proud [ T ] celebration pop + happy chuckle-rock -> eager brow lift
    //   4240..5080: [ T ] drops cleanly behind brow -> warm crescent catch squash & calm seam settle
    const CYCLE = ocr.splines({
        bodyY: [
            [0, 'hold', ...SEAM_Y],
            [185, 'snap', -1.86, -0.090],
            [520, 'out', -2.18, -0.120],
            [820, null, -2.28, -0.132],      // smooth organic head-cock crouch
            [1220, null, -2.32, -0.136],
            [1480, null, -2.36, -0.142],
            [1720, 'launch', -2.64, -0.174], // deliberate wind-up coil
            [1885, null, -1.30, -0.042],     // BIG upward brow-bonk follow-through!
            [2110, 'out', -2.26, -0.130],    // proud cushioned landing as photo levels
            [2260, null, -2.22, -0.125],
            [2350, 'in', -2.42, -0.148],     // smooth subtle dip to fire scan
            [2440, 'out', -2.18, -0.122],    // fires scan bar!
            [2960, null, -2.30, -0.134],
            [3445, null, -2.38, -0.144],
            [3590, 'snap', -1.70, -0.072],   // proud "TA-DA!" pop on [ T ]!
            [3780, null, -1.80, -0.082],
            [3925, 'in', -2.20, -0.124],     // happy satisfied chuckle dip
            [4060, 'snap', -1.88, -0.092],
            [4230, null, -1.96, -0.100],
            [4470, 'hit', -2.38, -0.144],    // contact catch!
            [4575, 'snap', -2.76, -0.184],   // juicy squash
            [4700, null, -2.70, -0.178],     // savors crescent grin
            [4865, 'out', -1.94, -0.098],    // buoyant rebound
            [PERIOD, 'hold', ...SEAM_Y],
        ],
        bodyX: [
            [0, 'hold', ...SEAM_X],
            [195, 'snap', -0.02, 0.44, 2.2],
            [520, 'out', -0.44, -0.06, -0.4],
            [820, null, 0.46, 1.24, 9.6],    // charming smooth sideways head-cock!
            [1220, null, 0.50, 1.30, 10.1],
            [1480, null, 0.54, 1.34, 10.5],  // leans slightly more askew ("really?!")
            [1720, 'launch', -0.82, -0.86, -5.2], // deliberate coil left
            [1890, null, 0.10, 0.64, 4.0],   // full rightward brow-bonk follow-through!
            [2130, 'out', -0.44, -0.14, -0.8],
            [2260, null, -0.44, -0.08, -0.5],
            [2350, 'in', -0.52, -0.28, -1.5], // unified subtle dip left
            [2440, 'out', -0.24, 0.36, 1.8],  // leans forward into confident scan
            [2930, null, -0.50, -0.18, -1.0],
            [3440, null, -0.22, 0.42, 2.0],
            [3600, 'snap', -0.58, -0.50, -3.2], // proud rock left
            [3790, null, -0.52, -0.42, -2.6],
            [4055, 'snap', -0.26, 0.38, 2.2],   // happy chuckle rock right
            [4225, 'out', -0.44, 0.04, 0.2],
            [4585, null, -0.48, -0.10, -0.6],
            [4880, 'out', -0.42, 0.14, 0.8],
            [PERIOD, 'hold', ...SEAM_X],
        ],
        face: [
            [0, 'hold', ...SEAM_FACE],
            [205, 'snap', 1.16, 0.24, 0.42, 0.60, 6.8, 0.22, 0],
            [535, 'out', 0.78, 0.12, 0.20, 0.42, 4.5, 0, 0],
            [835, null, 0.56, 0.34, -0.32, -0.10, -4, 0, 0],     // puzzled head-cock (clean folder!)
            [1230, null, 0.40, 0.38, -0.44, -0.18, -6.5, 0, 0],  // wry skepticism after blink
            [1490, null, 0.18, 0.40, -0.56, -0.24, -8.5, 0, 0],  // determined "nope!" furrow
            [1730, 'launch', 0.14, -0.26, -0.52, -0.10, -3, 0, 0], // feisty coil grit
            [1895, null, 1.38, 0.24, 0.58, 1.00, 11.5, 0.92, 0], // BONK! brow high + big foot kick!
            [2130, 'out', 1.12, 0.12, 0.28, 1.08, 12.5, 0, 0],   // bright proud "much better!" grin
            [2265, null, 1.06, 0.12, 0.22, 1.04, 12.0, 0, 0],
            [2355, 'in', 0.68, -0.04, -0.34, 0.72, 8.0, 0, 0],   // unified focus dip
            [2445, 'out', 1.06, 0.16, -0.28, 0.80, 9.0, 0.14, 0], // confident scan launch
            [2960, null, 0.98, 0.12, -0.24, 0.90, 10, 0, 0],
            [3455, null, 1.02, 0.16, -0.16, 1.02, 11.5, 0, 0],
            [3610, 'snap', 1.38, -0.10, 0.56, 1.22, 13.5, 0.64, 0], // proud beam + kick!
            [3805, null, 1.28, -0.04, 0.50, 1.18, 13.5, 0.22, 0],
            [4065, 'snap', 1.16, 0.12, 0.48, 1.18, 13.5, 0.20, 0],  // happy chuckle beat!
            [4235, 'snap', 1.04, 0.08, 0.84, 0.98, 11, 0.20, 0],    // brow opens wide for drop
            [4485, null, 0.66, -0.02, 0.08, 1.12, 12.5, 0, 0],
            [4590, 'snap', 0.22, -0.10, -0.14, 1.18, 13.5, 0, 0],   // big warm catch grin
            [4715, null, 0.30, -0.08, -0.10, 1.18, 13.5, 0, 0],
            [4885, 'out', 0.98, 0.08, 0.38, 0.94, 10.5, 0.14, 0],
            [PERIOD, 'hold', ...SEAM_FACE],
        ],
        eye: [
            [0, 'hold', ...SEAM_EYE],
            [180, 'snap', 4.54, 1.46, 1.02, -0.10, 0.95],
            [515, 'out', 4.32, 0.56, 1.08, -0.04, 0.97],
            [815, null, 4.10, 0.66, 0.84, 0.32, 0.97],     // puzzled wide crooked look
            [1020, null, 4.04, 0.66, 0.82, 0.32, 0.97],    // holds puzzled look
            [1100, 'land', -0.56, 0.64, 0.78, 0.16, 1.07], // crisp perplexed blink!
            [1160, 'hold', -0.52, 0.64, 0.78, 0.16, 1.07],
            [1245, 'snap', 2.28, 0.68, 0.80, 0.38, 1.00],  // wry unimpressed squint
            [1480, null, 2.18, 0.68, 0.78, 0.40, 1.01],
            [1715, 'launch', 1.98, 0.18, 0.72, -0.12, 1.03], // determined bonk coil
            [1880, null, 4.48, 0.42, 1.20, -0.06, 0.95],   // BONK triumph!
            [2120, 'out', 4.18, 0.42, 1.12, -0.06, 0.96],  // bright pleased watch as it levels!
            [2260, null, 4.14, 0.40, 1.10, -0.05, 0.96],
            [2350, 'in', 2.46, 0.20, 0.96, -0.02, 1.01],   // smooth focus dip
            [2435, 'out', 2.86, -0.40, 1.10, -0.10, 0.99], // confident reading line 1
            [2930, null, 2.76, 0.60, 0.84, 0.09, 1.00],
            [3110, null, 2.84, -0.32, 0.72, -0.08, 1.00],  // reading line 2
            [3445, null, 2.94, 0.56, 0.54, 0.08, 0.99],
            [3590, 'snap', 4.38, 0.26, 1.12, -0.06, 0.95], // wide-eyed "TA-DA!"
            [3790, null, 4.32, 0.26, 1.10, -0.06, 0.95],
            [4025, 'snap', -0.56, 0.24, 2.10, 0.05, 0.96], // warm happy chuckle crescent!
            [4130, null, -0.48, 0.24, 2.04, 0.04, 0.96],
            [4225, 'snap', 4.32, 0.26, 1.18, -0.04, 0.96], // eager look up at drop
            [4475, null, 2.20, 0.18, 1.46, -0.05, 0.97],
            [4585, 'snap', -1.00, 0.14, 2.20, -0.06, 0.96], // deep warm crescent catch!
            [4715, null, -0.92, 0.14, 2.14, -0.05, 0.96],
            [4875, 'out', 3.74, 0.62, 0.96, -0.05, 0.97],
            [PERIOD, 'hold', ...SEAM_EYE],
        ],
    });
    const END = ocr.ending(LOOP_END, DURATION);

    // Crooked photo (+22°): glides through the flat right wall with a jaunty swing, hangs
    // visibly askew at cy=5.65 until Nook's rising brow kisses its lower-right corner flush at
    // p = 1790, then whips cleanly upward ahead of Nook's follow-through and springs dead-level.
    const CROOKED_PHOTO = rig.splineTrack([
        [ENTER_AT, 'launch', ENTER_X, 10.6, 32],
        [255, 'out', 24.4, 7.4, 25],
        [400, null, 19.2, 5.55, 20],
        [520, 'hold', STAGE_X, 5.65, 22],
        [1790, 'hold', STAGE_X, 5.65, 22],
        [1935, 'snap', STAGE_X + 0.34, 4.42, -5.0], // whipped up & past level right ahead of brow!
        [2085, 'out', STAGE_X - 0.10, STAGE_Y + 0.14, 1.6],
        [2220, 'hold', STAGE_X, STAGE_Y, 0],
    ]);

    const T_POP = rig.splineTrack([
        [3460, 'launch', STAGE_X, STAGE_Y, 0, 1.0, 1.0],
        [3595, 'snap', STAGE_X - 0.16, STAGE_Y - 0.82, -4.0, 1.12, 1.12],
        [3765, 'out', STAGE_X + 0.08, STAGE_Y - 0.24, 1.5, 0.98, 0.98],
        [3940, null, STAGE_X, STAGE_Y - 0.34, -0.5, 1.01, 1.01],
        [4100, 'hold', STAGE_X, STAGE_Y - 0.30, 0, 1.0, 1.0],
        [4240, 'hold', STAGE_X, STAGE_Y - 0.85, 0, 1.0, 1.0],
    ]);

    return ocr.loopAnim({
        id: 'ocr-scan-tilt',
        family: 'OCR',
        variant: 'Crooked Photo Bonk',
        order: 261,
        description: 'A crooked photo glides in sideways; Nook cocks its head with a perplexed blink, coils and bonks it level with a big upward brow nudge and impact pop, then sweeps it cleanly into [ T ] and pockets it.',
        duration: DURATION,
        keyTimes: [0, 540, 1500, 2425, 2940, 3540, 4240, 5620, DURATION],
        loop: [LOOP_START, LOOP_END],
        marks: { scan: LOOP_START, done: LOOP_END },
        cycle: CYCLE,
        end: END,
        draw(p, { colors, rig: r, body, face, clipId }) {
            let behind = '';
            let overlay = '';

            if (p > ENTER_AT && p < 2400) {
                const [px, py, ang] = CROOKED_PHOTO(p);
                overlay += photoMarkup(r, colors, { cx: px, cy: py, size: CARD_SIZE, angle: ang });
            } else if (p >= 2400 && p < 3460) {
                const u = smoothstep(0, 1, (p - 2400) / (3460 - 2400));
                const beamOp = smoothstep(0, 0.08, u) * (1 - smoothstep(0.92, 1, u));
                overlay += scanWipeMarkup({
                    clipId, cx: STAGE_X, cy: STAGE_Y, size: CARD_SIZE,
                    beamFrac: u, beamOp, colors, rig: r,
                });
            } else if (p >= 3460 && p < 4620) {
                if (p < 4240) {
                    const [cx, cy, ang, sx, sy] = T_POP(p);
                    overlay += ocrCardMarkup(colors, { cx, cy, size: CARD_SIZE, angle: ang, scaleX: sx, scaleY: sy });
                } else {
                    const dropU = clamp((p - 4240) / (4620 - 4240), 0, 1);
                    const [tx, ty, ang] = stow(body, face, [STAGE_X, STAGE_Y - 0.85, 0], dropU);
                    behind += ocrCardMarkup(colors, { cx: tx, cy: ty, size: CARD_SIZE, angle: ang });
                }
            }

            // Two crisp, well-separated impact rays in open right-side sky as the crooked
            // corner snaps level (burstLines angles are degrees clockwise from straight up).
            overlay += r.actionLines({
                lines: r.burstLines({ cx: STAGE_X, cy: 5.6, r0: 5.6, r1: 7.7, angles: [66, 102] }),
                elapsed: p, start: 1790, end: 1995, colors, opacity: 0.92, stagger: 14,
            });

            return { behind, overlay };
        },
    });
});
