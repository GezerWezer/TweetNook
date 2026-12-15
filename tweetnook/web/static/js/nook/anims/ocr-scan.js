'use strict';
(function (root, factory) {
    const node = typeof module !== 'undefined' && module.exports;
    const rig = node ? require('../rig.js') : root.NookRig;
    const ocr = node ? require('./families/ocr.js') : root.NookFamilies['ocr'];
    rig.defineAnim(factory(rig, ocr), root, node && module);
})(typeof globalThis !== 'undefined' ? globalThis : this, function (rig, ocr) {
    // OCR 1 — Sweep & Glee Catch (Primary Loop):
    // A crisp XDS photo glides into open sky. Nook snaps eagerly to meet it, coils to fire the
    // accent scan bar, and actively reads the text emerging line-by-line as the smooth wipe turns
    // the photo into TweetNook's [ T ] OCR icon. Nook pops up with a proud beaming grin and happy
    // giggle-rock, then catches the [ T ] cleanly behind its brow with a warm crescent squash.
    const {
        LOOP_START, ENTER_AT, SEAM_Y, SEAM_X, SEAM_FACE, SEAM_EYE, STAGE_X, STAGE_Y, CARD_SIZE,
        PHOTO_GLIDE, photoMarkup, ocrCardMarkup, scanWipeMarkup, stow,
        clamp, smoothstep,
    } = ocr;
    const PERIOD = 3800;
    const LOOP_END = LOOP_START + PERIOD; // 4340
    const DURATION = LOOP_END + 880;      // 5220

    // Cycle clock p in [0..3800ms]:
    //   0..500:     photo glides cleanly in and settles; Nook snaps alert and tracks it
    //   500..880:   register beat -> crisp anticipation coil -> snap forward to fire scan bar
    //   880..1940:  unhurried smooth wipe (photo -> [ T ]); Nook actively reads emerging lines
    //   1940..2860: snappy "YES!" pop + foot kick -> happy giggle-rock -> eager brow lift
    //   2860..3500: [ T ] drops cleanly behind brow -> juicy crescent catch squash & rebound
    //   3500..3800: calm glide back to exact seam hold
    const CYCLE = ocr.splines({
        bodyY: [
            [0, 'hold', ...SEAM_Y],
            [185, 'snap', -1.86, -0.090],    // reactive eager perk!
            [500, 'out', -2.18, -0.120],
            [745, 'in', -2.62, -0.172],      // crisp anticipation coil
            [875, 'snap', -2.14, -0.118],    // fires scan beam!
            [1420, null, -2.30, -0.134],     // leans into the read
            [1925, null, -2.38, -0.144],
            [2065, 'snap', -1.68, -0.070],   // snappy "YES!" pop!
            [2280, null, -1.78, -0.080],     // lets the joy breathe
            [2445, 'in', -2.26, -0.130],     // happy giggle bounce dip
            [2600, 'snap', -1.88, -0.092],   // bouncy happy hold
            [2845, null, -1.96, -0.100],
            [3090, 'hit', -2.38, -0.144],    // contact catch!
            [3195, 'snap', -2.76, -0.184],   // juicy squash
            [3320, null, -2.70, -0.178],     // savors the crescent grin
            [3535, 'out', -1.92, -0.096],    // buoyant rebound
            [PERIOD, 'hold', ...SEAM_Y],
        ],
        bodyX: [
            [0, 'hold', ...SEAM_X],
            [195, 'snap', -0.02, 0.46, 2.3],
            [505, 'out', -0.44, -0.08, -0.4],
            [750, 'in', -0.62, -0.52, -2.8],  // coil back-left
            [880, 'snap', -0.22, 0.44, 2.2],  // snap forward to scan
            [1380, null, -0.52, -0.22, -1.2], // lively left-right read sway
            [1915, null, -0.20, 0.46, 2.2],
            [2075, 'snap', -0.60, -0.56, -3.6], // joyful rock left!
            [2290, null, -0.56, -0.50, -3.2],
            [2585, 'snap', -0.24, 0.42, 2.6],   // joyful rock right!
            [2835, 'out', -0.44, 0.04, 0.2],
            [3210, null, -0.48, -0.10, -0.6],
            [3550, 'out', -0.42, 0.14, 0.8],
            [PERIOD, 'hold', ...SEAM_X],
        ],
        face: [
            [0, 'hold', ...SEAM_FACE],
            [205, 'snap', 1.18, 0.26, 0.44, 0.62, 7, 0.26, 0],     // "ooh, photo!"
            [520, 'out', 0.82, 0.14, 0.24, 0.50, 5.5, 0, 0],
            [760, 'in', 0.18, -0.16, -0.54, 0.16, 1, 0, 0],        // keen focus coil
            [895, 'snap', 1.12, 0.20, -0.34, 0.34, 3.5, 0.24, 0],  // beam fires!
            [1440, null, 0.98, 0.10, -0.26, 0.64, 7, 0, 0],        // smile grows as T appears
            [1935, null, 1.04, 0.16, -0.16, 0.90, 10, 0, 0],
            [2085, 'snap', 1.40, -0.12, 0.56, 1.22, 13.5, 0.72, 0], // delighted beam + foot kick!
            [2310, null, 1.32, -0.08, 0.52, 1.20, 13.5, 0.26, 0],
            [2600, 'snap', 1.18, 0.14, 0.48, 1.20, 13.5, 0.24, 0],  // happy giggle beat!
            [2845, 'snap', 1.06, 0.08, 0.84, 0.98, 11, 0.20, 0],    // brow opens wide for drop
            [3105, null, 0.66, -0.02, 0.08, 1.12, 12.5, 0, 0],
            [3210, 'snap', 0.22, -0.10, -0.14, 1.18, 13.5, 0, 0],   // big warm catch grin
            [3340, null, 0.30, -0.08, -0.10, 1.18, 13.5, 0, 0],
            [3555, 'out', 0.98, 0.08, 0.38, 0.94, 10.5, 0.16, 0],
            [PERIOD, 'hold', ...SEAM_FACE],
        ],
        eye: [
            [0, 'hold', ...SEAM_EYE],
            [180, 'snap', 4.54, 1.48, 1.02, -0.10, 0.95],  // reactive eye catch
            [495, 'out', 4.34, 0.54, 1.08, -0.04, 0.97],
            [740, 'in', 1.78, 0.36, 0.86, 0.08, 1.05],     // intense laser focus squint
            [875, 'snap', 2.86, -0.44, 1.12, -0.10, 0.99], // read line 1 (left -> right)
            [1380, null, 2.74, 0.62, 0.84, 0.10, 1.00],
            [1580, null, 2.82, -0.34, 0.72, -0.08, 1.00],  // read line 2 (lower)
            [1925, null, 2.95, 0.58, 0.54, 0.08, 0.99],
            [2065, 'snap', 4.38, 0.26, 1.10, -0.06, 0.95], // wide-eyed "TA-DA!"
            [2300, null, 4.32, 0.26, 1.08, -0.06, 0.95],
            [2565, 'snap', -0.58, 0.24, 2.12, 0.06, 0.96], // joyful happy giggle squint!
            [2705, null, -0.52, 0.24, 2.08, 0.05, 0.96],
            [2835, 'snap', 4.32, 0.26, 1.18, -0.04, 0.96], // eager look up at drop
            [3095, null, 2.20, 0.18, 1.46, -0.05, 0.97],
            [3205, 'snap', -1.00, 0.14, 2.20, -0.06, 0.96], // deep warm crescent catch!
            [3340, null, -0.92, 0.14, 2.14, -0.05, 0.96],
            [3550, 'out', 3.74, 0.62, 0.96, -0.05, 0.97],
            [PERIOD, 'hold', ...SEAM_EYE],
        ],
    });
    const END = ocr.ending(LOOP_END, DURATION);

    // Celebratory bounce & unhurried hero hover of [ T ] before dropping into the pocket.
    const T_POP = rig.splineTrack([
        [1940, 'launch', STAGE_X, STAGE_Y, 0, 1.0, 1.0],
        [2070, 'snap', STAGE_X - 0.18, STAGE_Y - 0.85, -4.5, 1.12, 1.12],
        [2240, 'out', STAGE_X + 0.10, STAGE_Y - 0.24, 1.8, 0.98, 0.98],
        [2440, null, STAGE_X, STAGE_Y - 0.36, -0.6, 1.01, 1.01],
        [2700, 'hold', STAGE_X, STAGE_Y - 0.30, 0, 1.0, 1.0],
        [2860, 'hold', STAGE_X, STAGE_Y - 0.85, 0, 1.0, 1.0],
    ]);

    return ocr.loopAnim({
        id: 'ocr-scan',
        family: 'OCR',
        variant: 'Sweep & Glee Catch',
        order: 260,
        description: 'A photo glides into open sky; Nook coils to fire an accent scan bar, reads the text emerging into TweetNook’s OCR icon, celebrates with a joyful bounce and giggle, and pockets it.',
        duration: DURATION,
        keyTimes: [0, 540, 1340, 1980, 2610, 3140, 3740, 4340, DURATION],
        loop: [LOOP_START, LOOP_END],
        marks: { scan: LOOP_START, done: LOOP_END },
        variants: ['ocr-scan', 'ocr-scan-tilt', 'ocr-scan-zoom', 'ocr-scan-blank'],
        cycle: CYCLE,
        end: END,
        draw(p, { colors, rig: r, body, face, clipId }) {
            let behind = '';
            let overlay = '';

            if (p > ENTER_AT && p < 880) {
                const [px, py, ang] = p < 500 ? PHOTO_GLIDE(p) : [STAGE_X, STAGE_Y, 0];
                overlay += photoMarkup(r, colors, { cx: px, cy: py, size: CARD_SIZE, angle: ang });
            } else if (p >= 880 && p < 1940) {
                const u = smoothstep(0, 1, (p - 880) / (1940 - 880));
                const beamOp = smoothstep(0, 0.08, u) * (1 - smoothstep(0.92, 1, u));
                overlay += scanWipeMarkup({
                    clipId, cx: STAGE_X, cy: STAGE_Y, size: CARD_SIZE,
                    beamFrac: u, beamOp, colors, rig: r,
                });
            } else if (p >= 1940 && p < 3240) {
                if (p < 2860) {
                    const [cx, cy, ang, sx, sy] = T_POP(p);
                    overlay += ocrCardMarkup(colors, { cx, cy, size: CARD_SIZE, angle: ang, scaleX: sx, scaleY: sy });
                } else {
                    const dropU = clamp((p - 2860) / (3240 - 2860), 0, 1);
                    const [tx, ty, ang] = stow(body, face, [STAGE_X, STAGE_Y - 0.85, 0], dropU);
                    behind += ocrCardMarkup(colors, { cx: tx, cy: ty, size: CARD_SIZE, angle: ang });
                }
            }

            return { behind, overlay };
        },
    });
});
