'use strict';
(function (root, factory) {
    const node = typeof module !== 'undefined' && module.exports;
    const rig = node ? require('../rig.js') : root.NookRig;
    const ocr = node ? require('./families/ocr.js') : root.NookFamilies['ocr'];
    rig.defineAnim(factory(rig, ocr), root, node && module);
})(typeof globalThis !== 'undefined' ? globalThis : this, function (rig, ocr) {
    // OCR 4 — Scenic Photo (No Text Found):
    // Nook eagerly triggers a full scan across a scenic photo — only for the beam to pass all the
    // way down leaving pure mountains and sun with zero text. Nook freezes, fires a dry deadpan
    // double-blink with a head-cock and drooped ear, then shrugs and politely flicks the blank
    // photo off-left, ready for the next picture.
    const {
        LOOP_START, ENTER_AT, SEAM_Y, SEAM_X, SEAM_FACE, SEAM_EYE, EXIT_X, STAGE_X, STAGE_Y, PHOTO_SIZE,
        PHOTO_GLIDE, photoMarkup, scanCornersMarkup, scanWipeMarkup,
        lerp, smoothstep,
    } = ocr;
    const PERIOD = 3860;
    const LOOP_END = LOOP_START + PERIOD; // 4400
    const DURATION = LOOP_END + 880;      // 5280

    // Cycle clock p in [0..3860ms]:
    //   0..520:     scenic photo glides in; Nook tracks it eagerly
    //   520..820:   Nook coils & flicks scan corners on -> launches scan bar
    //   820..1820:  full top-to-bottom scan pass; photo stays pure mountains (zero text!)
    //   1820..2680: deadpan freeze -> dry double-blink + head-cock + drooped ear; corners fade out
    //   2680..3540: polite wry shrug-flick sends blank photo gliding off-left; cheerful reset
    //   3540..3860: exact seam hold
    const CYCLE = ocr.splines({
        bodyY: [
            [0, 'hold', ...SEAM_Y],
            [270, null, -1.84, -0.094],
            [520, null, -2.06, -0.118],
            [670, 'launch', -2.50, -0.166],
            [805, null, -1.58, -0.070],
            [1020, null, -2.14, -0.126],
            [1800, null, -2.20, -0.132],
            [2040, null, -2.24, -0.136], // deadpan pause
            [2240, null, -2.32, -0.144], // tiny double-blink sink
            [2580, null, -2.24, -0.136],
            [2780, 'launch', -2.42, -0.156], // shrug wind-up
            [2955, null, -1.72, -0.080],     // polite flick-off!
            [3240, null, -1.94, -0.104],
            [3560, null, -2.08, -0.118],
            [PERIOD, 'hold', ...SEAM_Y],
        ],
        bodyX: [
            [0, 'hold', ...SEAM_X],
            [290, null, -0.12, 0.36, 1.8],
            [520, null, -0.46, -0.06, -0.3],
            [680, null, -0.56, -0.44, -2.4],
            [820, null, -0.32, 0.52, 2.6],
            [1780, null, -0.36, 0.38, 1.8],
            [2080, null, -0.78, -0.82, -5.8], // dry deadpan head-cock left!
            [2600, null, -0.82, -0.88, -6.2],
            [2820, null, -0.26, 0.44, 2.8],   // wind right to flick left
            [2975, null, -0.72, -0.68, -4.2], // polite flick off-left!
            [3280, null, -0.42, 0.14, 0.8],
            [PERIOD, 'hold', ...SEAM_X],
        ],
        face: [
            [0, 'hold', ...SEAM_FACE],
            [305, null, 0.94, 0.26, 0.36, 0.38, 4, 0, 0],
            [545, null, 0.72, 0.14, 0.22, 0.40, 4.5, 0, 0],
            [695, null, 0.18, -0.20, -0.26, 0.28, 2.5, 0, 0],
            [835, null, 1.28, 0.26, 0.56, 0.74, 8.5, 0.48, 0],
            [1100, null, 0.88, 0.14, -0.28, 0.34, 3.5, 0, 0],
            [1810, null, 0.84, 0.14, -0.26, 0.32, 3, 0, 0],
            [1960, null, 1.02, 0.08, 0.36, 0.30, 3, 0, 0],          // expectant "wait, nothing?" beat
            [2110, null, -0.24, -0.24, -0.14, -0.04, -1, 0, 0.34], // drooped ear + wry deadpan!
            [2600, null, -0.32, -0.26, -0.18, -0.06, -1.5, 0, 0.38],
            [2830, null, 0.56, 0.16, 0.22, 0.38, 4, 0, 0.08],
            [2990, null, 1.04, -0.24, 0.42, 0.78, 8.5, 0.28, 0],   // cheerful polite send-off
            [3320, null, 0.76, 0.06, 0.24, 0.64, 7, 0, 0],
            [PERIOD, 'hold', ...SEAM_FACE],
        ],
        eye: [
            [0, 'hold', ...SEAM_EYE],
            [280, null, 4.40, 1.42, 0.96, -0.09, 0.96],
            [520, null, 4.28, 0.58, 1.06, -0.04, 0.97],
            [670, null, 2.38, 0.32, 0.76, 0, 1.02],
            [805, null, 4.52, 0.32, 1.20, -0.06, 0.95],
            [1040, null, 2.45, 0.22, 1.10, -0.06, 1.01],
            [1800, null, 2.55, 0.48, 0.62, 0.04, 1.02],
            // Deadpan realization + crisp double-blink (2060..2540)
            [2000, null, 4.18, 0.42, 1.02, -0.12, 0.97],
            [2110, 'land', -0.58, 0.36, 0.85, 0, 1.06],
            [2170, 'hold', -0.54, 0.36, 0.85, 0, 1.06],
            [2265, 'snap', 3.72, 0.34, 0.98, -0.12, 0.98],
            [2365, 'land', -0.60, 0.34, 0.84, 0, 1.06],
            [2425, 'hold', -0.56, 0.34, 0.84, 0, 1.06],
            [2530, 'snap', 3.55, 0.36, 0.96, -0.10, 0.98],
            // Polite send-off gaze follows blank photo off-left, then resets right
            [2940, null, 4.10, -0.95, 1.08, 0.08, 0.97],
            [3260, null, 3.85, -0.35, 0.96, 0.02, 0.98],
            [3560, null, 4.18, 0.68, 0.86, -0.04, 0.97],
            [PERIOD, 'hold', ...SEAM_EYE],
        ],
    });
    const END = ocr.ending(LOOP_END, DURATION, { calm: true });

    // Blank scenic photo arcs cleanly out through the flat left wall (clearing the top-left
    // rx=7.5 rounded corner) on Nook's shrug-flick (2840..3440).
    const PHOTO_OUT = rig.splineTrack([
        [2840, 'hold', STAGE_X, STAGE_Y, 0],
        [2970, null, 17.6, 5.6, -8],
        [3180, null, 5.2, 8.6, -18],
        [3440, 'hold', EXIT_X, 10.6, -26],
    ]);

    return ocr.loopAnim({
        id: 'ocr-scan-blank',
        family: 'OCR',
        variant: 'Scenic Photo (No Text Found)',
        order: 263,
        description: 'Nook eagerly runs a full scan bar down a scenic photo only to find no text, pauses for a dry deadpan double-blink with a drooped ear, and politely flicks the photo aside.',
        duration: DURATION,
        keyTimes: [0, 540, 1340, 2660, 3040, 3440, 3900, 4400, DURATION],
        loop: [LOOP_START, LOOP_END],
        marks: { scan: LOOP_START, done: LOOP_END },
        cycle: CYCLE,
        end: END,
        draw(p, { colors, rig: r, clipId }) {
            let overlay = '';

            // 1. Photo glides in -> full blank scan bar sweep -> deadpan hold -> flicked off-left.
            if (p > ENTER_AT && p < 820) {
                let px = STAGE_X, py = STAGE_Y, ang = 0;
                if (p < 520) [px, py, ang] = PHOTO_GLIDE(p);
                overlay += photoMarkup(r, colors, { cx: px, cy: py, size: PHOTO_SIZE, angle: ang });
            } else if (p >= 820 && p < 1820) {
                const u = smoothstep(0, 1, (p - 820) / (1820 - 820));
                const beamOp = smoothstep(0, 0.08, u) * (1 - smoothstep(0.92, 1, u));
                overlay += scanWipeMarkup({
                    clipId, cx: STAGE_X, cy: STAGE_Y, photoSize: PHOTO_SIZE,
                    beamFrac: u, beamOp, blank: true, colors, rig: r,
                });
            } else if (p >= 1820 && p < 3440) {
                const [px, py, ang] = p < 2840 ? [STAGE_X, STAGE_Y, 0] : PHOTO_OUT(p);
                overlay += photoMarkup(r, colors, { cx: px, cy: py, size: PHOTO_SIZE, angle: ang });
            }

            // 2. Scan corners snap in eagerly on trigger flick, then quietly open and fade after the double-blink.
            if (p > 660 && p < 2680) {
                let cinch = 1;
                let cOp = 1;
                if (p < 850) {
                    const u = smoothstep(660, 850, p);
                    cinch = lerp(1.38, 1.0, u);
                    cOp = smoothstep(0, 0.45, u);
                } else if (p > 2400) {
                    const u = smoothstep(2400, 2680, p);
                    cinch = lerp(1.0, 1.28, u);
                    cOp = 1 - u;
                }
                overlay += scanCornersMarkup(STAGE_X, STAGE_Y, 4.95 * cinch, 4.25 * cinch, 1.95, { color: colors.text, opacity: cOp });
            }

            return { behind: '', overlay };
        },
    });
});
