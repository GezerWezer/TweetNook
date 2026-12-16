'use strict';
(function (root, factory) {
    const node = typeof module !== 'undefined' && module.exports;
    const rig = node ? require('../rig.js') : root.NookRig;
    const ocr = node ? require('./families/ocr.js') : root.NookFamilies['ocr'];
    rig.defineAnim(factory(rig, ocr), root, node && module);
})(typeof globalThis !== 'undefined' ? globalThis : this, function (rig, ocr) {
    // OCR 1 — Clean Sweep & Proud Catch (Primary Loop):
    // A crisp XDS photo glides into open sky and settles. Nook focuses calmly as an accent scan
    // bar sweeps top-to-bottom, transforming the photo in place into TweetNook's [ T ] OCR icon.
    // Nook beams with a warm proud nod, then catches the finished [ T ] cleanly behind its brow.
    const {
        LOOP_START, ENTER_AT, SEAM_Y, SEAM_X, SEAM_FACE, SEAM_EYE, STAGE_X, STAGE_Y, CARD_SIZE,
        PHOTO_GLIDE, photoMarkup, ocrCardMarkup, scanWipeMarkup, stow,
        clamp, smoothstep,
    } = ocr;
    const PERIOD = 3760;
    const LOOP_END = LOOP_START + PERIOD; // 4300
    const DURATION = LOOP_END + 880;      // 5180

    // Cycle clock p in [0..3760ms]:
    //   0..540:     photo glides cleanly into open sky and settles
    //   540..840:   calm register hold; Nook settles into keen focus -> scan bar ignites
    //   840..1980:  smooth top-to-bottom optical wipe (photo -> [ T ]); Nook tracks downward
    //   1980..2640: clean [ T ] reveal hold; Nook beams with a warm proud nod
    //   2640..3460: [ T ] lifts softly and drops behind Nook's brow -> warm crescent catch squash
    //   3460..3760: calm return to exact seam hold
    const CYCLE = ocr.splines({
        bodyY: [
            [0, 'hold', ...SEAM_Y],
            [270, null, -2.02, -0.105],
            [540, null, -2.22, -0.125],
            [820, null, -2.38, -0.142],    // focused scan crouch
            [1400, null, -2.34, -0.138],
            [1960, null, -2.42, -0.146],
            [2140, null, -1.86, -0.090],   // pleased pop on [ T ] reveal
            [2360, null, -2.20, -0.124],   // warm proud nod dip
            [2560, null, -2.04, -0.106],
            [2780, null, -2.00, -0.102],   // expectant rise for drop
            [3050, 'hit', -2.36, -0.142],  // contact catch!
            [3150, null, -2.72, -0.180],
            [3440, null, -2.04, -0.104],
            [PERIOD, 'hold', ...SEAM_Y],
        ],
        bodyX: [
            [0, 'hold', ...SEAM_X],
            [280, null, -0.10, 0.30, 1.4],
            [540, null, -0.44, -0.08, -0.5],
            [840, null, -0.34, 0.24, 1.2],
            [1960, null, -0.32, 0.28, 1.4],
            [2180, null, -0.48, -0.16, -0.9],
            [2580, null, -0.44, 0.04, 0.2],
            [3150, null, -0.48, -0.08, -0.4],
            [PERIOD, 'hold', ...SEAM_X],
        ],
        face: [
            [0, 'hold', ...SEAM_FACE],
            [300, null, 0.90, 0.22, 0.32, 0.38, 4, 0, 0],
            [565, null, 0.72, 0.12, 0.20, 0.40, 4.5, 0, 0],
            [840, null, 0.96, 0.14, -0.26, 0.28, 2.5, 0, 0],   // crisp attentive focus
            [1960, null, 0.90, 0.14, -0.28, 0.34, 3.5, 0, 0],
            [2170, null, 1.24, 0.10, 0.50, 1.02, 12, 0.30, 0], // warm delighted beam
            [2400, null, 0.96, 0.06, 0.38, 1.06, 12.5, 0, 0],
            [2800, null, 0.98, 0.08, 0.78, 0.88, 9.5, 0.16, 0], // brow lifts to greet drop
            [3075, null, 0.68, -0.02, 0.10, 1.04, 11.5, 0, 0],
            [3175, null, 0.28, -0.08, -0.16, 1.20, 14, 0, 0],
            [3460, null, 0.84, 0.08, 0.30, 0.78, 8.5, 0, 0],
            [PERIOD, 'hold', ...SEAM_FACE],
        ],
        eye: [
            [0, 'hold', ...SEAM_EYE],
            [280, null, 4.36, 1.38, 0.94, -0.08, 0.96],
            [540, null, 4.26, 0.50, 1.04, -0.04, 0.97],
            [840, null, 2.75, 0.36, 1.06, -0.04, 1.00],  // calm focused tracking
            [1400, null, 2.68, 0.40, 0.82, 0, 1.01],
            [1960, null, 2.75, 0.42, 0.56, 0.03, 1.00],
            [2150, null, 4.32, 0.34, 1.16, -0.05, 0.96], // delighted reveal
            [2420, null, 4.08, 0.32, 1.14, -0.04, 0.96],
            [2790, null, 4.30, 0.28, 1.20, -0.04, 0.96],
            [3060, null, 2.40, 0.18, 1.44, -0.05, 0.97],
            [3170, null, -1.06, 0.14, 2.26, -0.06, 0.96], // warm crescent catch
            [3450, null, 3.68, 0.58, 0.94, -0.05, 0.97],
            [PERIOD, 'hold', ...SEAM_EYE],
        ],
    });
    const END = ocr.ending(LOOP_END, DURATION);

    return ocr.loopAnim({
        id: 'ocr-scan',
        family: 'OCR',
        variant: 'Clean Sweep & Proud Catch',
        order: 260,
        description: 'A clean XDS photo settles in the open sky above Nook; an accent scan bar sweeps top-to-bottom wiping it directly into TweetNook’s OCR icon before Nook nods and pockets it.',
        duration: DURATION,
        keyTimes: [0, 540, 1380, 2000, 2760, 3260, 3700, 4300, DURATION],
        loop: [LOOP_START, LOOP_END],
        marks: { scan: LOOP_START, done: LOOP_END },
        variants: ['ocr-scan', 'ocr-scan-tilt', 'ocr-scan-zoom', 'ocr-scan-blank'],
        cycle: CYCLE,
        end: END,
        draw(p, { colors, rig: r, body, face, clipId }) {
            let behind = '';
            let overlay = '';

            if (p > ENTER_AT && p < 840) {
                const [px, py, ang] = p < 540 ? PHOTO_GLIDE(p) : [STAGE_X, STAGE_Y, 0];
                overlay += photoMarkup(r, colors, { cx: px, cy: py, size: CARD_SIZE, angle: ang });
            } else if (p >= 840 && p < 1980) {
                const u = smoothstep(0, 1, (p - 840) / (1980 - 840));
                const beamOp = smoothstep(0, 0.08, u) * (1 - smoothstep(0.92, 1, u));
                overlay += scanWipeMarkup({
                    clipId, cx: STAGE_X, cy: STAGE_Y, size: CARD_SIZE,
                    beamFrac: u, beamOp, colors, rig: r,
                });
            } else if (p >= 1980 && p < 3220) {
                if (p < 2800) {
                    const popU = clamp((p - 1980) / 340, 0, 1);
                    const bump = 1 + 0.08 * Math.sin(popU * Math.PI);
                    const liftU = smoothstep(2620, 2800, p);
                    overlay += ocrCardMarkup(colors, {
                        cx: STAGE_X, cy: STAGE_Y - 0.65 * liftU, size: CARD_SIZE, scaleX: bump, scaleY: bump,
                    });
                } else {
                    const dropU = clamp((p - 2800) / (3220 - 2800), 0, 1);
                    const [tx, ty, ang] = stow(body, face, [STAGE_X, STAGE_Y - 0.65, 0], dropU);
                    behind += ocrCardMarkup(colors, { cx: tx, cy: ty, size: CARD_SIZE, angle: ang });
                }
            }

            return { behind, overlay };
        },
    });
});
