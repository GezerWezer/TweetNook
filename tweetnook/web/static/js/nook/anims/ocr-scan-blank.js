'use strict';
(function (root, factory) {
    const node = typeof module !== 'undefined' && module.exports;
    const rig = node ? require('../rig.js') : root.NookRig;
    const ocr = node ? require('./families/ocr.js') : root.NookFamilies['ocr'];
    rig.defineAnim(factory(rig, ocr), root, node && module);
})(typeof globalThis !== 'undefined' ? globalThis : this, function (rig, ocr) {
    // OCR 4 — Scenic Photo (No Text Found):
    // A scenic photo settles in the open sky and Nook runs a full earnest scan bar all the way
    // down — leaving pure mountains and sun with zero text. Nook pauses expectantly, cocks its
    // head with a drooped ear and two crisp deadpan blinks, then politely flicks the photo aside.
    const {
        LOOP_START, ENTER_AT, SEAM_Y, SEAM_X, SEAM_FACE, SEAM_EYE, ENTER_X, STAGE_X, STAGE_Y, CARD_SIZE,
        PHOTO_GLIDE, photoMarkup, scanWipeMarkup,
        smoothstep,
    } = ocr;
    const PERIOD = 4060;
    const LOOP_END = LOOP_START + PERIOD; // 4600
    const DURATION = LOOP_END + 880;      // 5480

    // Cycle clock p in [0..4060ms]:
    //   0..540:     scenic photo glides cleanly in and settles
    //   540..800:   Nook settles into focus -> scan bar starts
    //   800..1840:  earnest top-to-bottom scan pass; photo stays unchanged (zero text!)
    //   1840..2860: expectant "wait, nothing?" pause -> head-cock + drooped ear + double-blink
    //   2860..3740: gentle shrug-flick glides the blank photo cleanly out through the left wall
    //   3740..4060: calm return to exact seam hold
    const CYCLE = ocr.splines({
        bodyY: [
            [0, 'hold', ...SEAM_Y],
            [270, null, -2.02, -0.105],
            [540, null, -2.22, -0.125],
            [800, null, -2.36, -0.140],
            [1840, null, -2.40, -0.144],
            [2080, null, -2.36, -0.140],    // expectant beat
            [2440, null, -2.48, -0.152],    // tiny deadpan sink
            [2840, null, -2.42, -0.146],
            [3010, 'launch', -2.56, -0.162],
            [3170, null, -1.94, -0.096],    // gentle polite flick-off
            [3460, null, -2.14, -0.116],
            [PERIOD, 'hold', ...SEAM_Y],
        ],
        bodyX: [
            [0, 'hold', ...SEAM_X],
            [280, null, -0.10, 0.30, 1.4],
            [540, null, -0.44, -0.08, -0.5],
            [820, null, -0.34, 0.24, 1.2],
            [1840, null, -0.34, 0.26, 1.3],
            [2180, null, -0.78, -0.82, -5.8], // dry deadpan head-cock left
            [2820, null, -0.82, -0.86, -6.2],
            [3020, null, -0.70, -0.52, -3.4], // slight wind left to send photo right
            [3185, null, -0.14, 0.46, 2.8],   // polite wave off-right (clear of left ear!)
            [3500, null, -0.46, -0.06, -0.4],
            [PERIOD, 'hold', ...SEAM_X],
        ],
        face: [
            [0, 'hold', ...SEAM_FACE],
            [300, null, 0.90, 0.22, 0.32, 0.38, 4, 0, 0],
            [565, null, 0.72, 0.12, 0.20, 0.40, 4.5, 0, 0],
            [820, null, 0.94, 0.14, -0.24, 0.30, 3, 0, 0],
            [1840, null, 0.88, 0.14, -0.24, 0.32, 3, 0, 0],
            [2030, null, 1.00, 0.08, 0.34, 0.30, 3, 0, 0],          // "...nothing?"
            [2220, null, -0.30, -0.22, -0.14, -0.02, -1, 0, 0.30],  // drooped ear + wry deadpan
            [2820, null, -0.36, -0.24, -0.18, -0.04, -1.5, 0, 0.34],
            [3030, null, 0.42, -0.12, 0.16, 0.32, 3.5, 0, 0.08],
            [3200, null, 1.02, 0.22, 0.40, 0.76, 8, 0.22, 0],       // friendly polite send-off right
            [3520, null, 0.74, 0.08, 0.22, 0.56, 6, 0, 0],
            [PERIOD, 'hold', ...SEAM_FACE],
        ],
        eye: [
            [0, 'hold', ...SEAM_EYE],
            [280, null, 4.36, 1.36, 0.94, -0.08, 0.96],
            [540, null, 4.26, 0.50, 1.04, -0.04, 0.97],
            [820, null, 2.75, 0.36, 1.04, -0.04, 1.00],
            [1840, null, 2.78, 0.42, 0.58, 0.03, 1.00],
            // Expectant pause, then two crisp unhurried deadpan blinks
            [2040, null, 4.24, 0.40, 1.02, -0.08, 0.97],
            [2205, 'land', -0.58, 0.34, 0.84, 0, 1.06],
            [2275, 'hold', -0.54, 0.34, 0.84, 0, 1.06],
            [2375, 'snap', 3.68, 0.34, 0.96, -0.10, 0.98],
            [2500, 'land', -0.60, 0.34, 0.84, 0, 1.06],
            [2570, 'hold', -0.56, 0.34, 0.84, 0, 1.06],
            [2680, 'snap', 3.55, 0.34, 0.94, -0.10, 0.98],
            // Follow blank photo gliding back out off-right through clear open sky
            [3180, null, 4.10, 1.18, 1.00, -0.08, 0.97],
            [3500, null, 3.95, 1.24, 0.88, -0.06, 0.97],
            [3760, null, 4.18, 0.96, 0.84, -0.05, 0.97],
            [PERIOD, 'hold', ...SEAM_EYE],
        ],
    });
    const END = ocr.ending(LOOP_END, DURATION, { calm: true });

    // Blank photo glides back out through the flat right wall (100% clear of Nook's left ear
    // and clear of the top-right rx=7.5 rounded corner).
    const PHOTO_OUT = rig.splineTrack([
        [3040, 'hold', STAGE_X, STAGE_Y, 0],
        [3180, null, 21.8, 5.4, 7],
        [3390, null, 29.0, 7.8, 14],
        [3660, 'hold', ENTER_X, 9.6, 20],
    ]);

    return ocr.loopAnim({
        id: 'ocr-scan-blank',
        family: 'OCR',
        variant: 'Scenic Photo (No Text Found)',
        order: 263,
        description: 'Nook runs a full scan bar down a scenic photo that yields zero text, pauses for a dry deadpan double-blink with a drooped ear, and politely flicks the photo aside.',
        duration: DURATION,
        keyTimes: [0, 540, 1380, 2760, 3260, 3700, 4120, 4600, DURATION],
        loop: [LOOP_START, LOOP_END],
        marks: { scan: LOOP_START, done: LOOP_END },
        cycle: CYCLE,
        end: END,
        draw(p, { colors, rig: r, clipId }) {
            let overlay = '';

            if (p > ENTER_AT && p < 800) {
                const [px, py, ang] = p < 540 ? PHOTO_GLIDE(p) : [STAGE_X, STAGE_Y, 0];
                overlay += photoMarkup(r, colors, { cx: px, cy: py, size: CARD_SIZE, angle: ang });
            } else if (p >= 800 && p < 1840) {
                const u = smoothstep(0, 1, (p - 800) / (1840 - 800));
                const beamOp = smoothstep(0, 0.08, u) * (1 - smoothstep(0.92, 1, u));
                overlay += scanWipeMarkup({
                    clipId, cx: STAGE_X, cy: STAGE_Y, size: CARD_SIZE,
                    beamFrac: u, beamOp, blank: true, colors, rig: r,
                });
            } else if (p >= 1840 && p < 3660) {
                const [px, py, ang] = p < 3040 ? [STAGE_X, STAGE_Y, 0] : PHOTO_OUT(p);
                overlay += photoMarkup(r, colors, { cx: px, cy: py, size: CARD_SIZE, angle: ang });
            }

            return { behind: '', overlay };
        },
    });
});
