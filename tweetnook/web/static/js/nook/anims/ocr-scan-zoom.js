'use strict';
(function (root, factory) {
    const node = typeof module !== 'undefined' && module.exports;
    const rig = node ? require('../rig.js') : root.NookRig;
    const ocr = node ? require('./families/ocr.js') : root.NookFamilies['ocr'];
    rig.defineAnim(factory(rig, ocr), root, node && module);
})(typeof globalThis !== 'undefined' ? globalThis : this, function (rig, ocr) {
    // OCR 3 — Fine-Print Zoom:
    // A noticeably tiny photo glides into the open sky. Before scanning, Nook leans way in with a
    // deep furrowed fine-print squint, zooms the photo cleanly up to full size with a crisp
    // open-sky sparkle on lock-in, then runs a smooth scan wipe into [ T ] and pockets it.
    const {
        LOOP_START, ENTER_AT, SEAM_Y, SEAM_X, SEAM_FACE, SEAM_EYE, STAGE_X, STAGE_Y, CARD_SIZE,
        PHOTO_GLIDE, photoMarkup, ocrCardMarkup, scanWipeMarkup, stow,
        clamp, smoothstep,
    } = ocr;
    const PERIOD = 4320;
    const LOOP_END = LOOP_START + PERIOD; // 4860
    const DURATION = LOOP_END + 880;      // 5740

    // Cycle clock p in [0..4320ms]:
    //   0..540:     tiny photo (5.4) glides in and holds cleanly in open sky
    //   540..1540:  deep fine-print squint: Nook furrows brow and leans close ("what's that say?")
    //   1540..2160: clean zoom-in (5.4 -> 7.4) + wide "aha!" pop + single open-sky sparkle
    //   2160..3140: smooth optical scan wipe turns full photo cleanly into [ T ]
    //   3140..4020: [ T ] hold + pleased nod -> drops behind brow -> warm crescent catch squash
    //   4020..4320: calm return to exact seam hold
    const CYCLE = ocr.splines({
        bodyY: [
            [0, 'hold', ...SEAM_Y],
            [270, null, -2.02, -0.105],
            [540, null, -2.22, -0.125],
            [920, null, -1.68, -0.072],   // cranes closer toward the tiny photo!
            [1480, null, -1.58, -0.062],
            [1760, null, -2.02, -0.106],  // bright pullback as photo zooms clear!
            [2120, null, -2.24, -0.128],
            [2640, null, -2.32, -0.136],
            [3120, null, -2.38, -0.142],
            [3280, null, -1.92, -0.095],  // satisfied finish pop
            [3480, null, -2.02, -0.104],
            [3695, 'hit', -2.36, -0.142], // pocket catch!
            [3795, null, -2.72, -0.180],
            [4040, null, -2.04, -0.104],
            [PERIOD, 'hold', ...SEAM_Y],
        ],
        bodyX: [
            [0, 'hold', ...SEAM_X],
            [280, null, -0.10, 0.30, 1.4],
            [540, null, -0.44, -0.08, -0.5],
            [940, null, 0.24, 1.32, 5.0],    // cranes forward-right close to tiny photo
            [1480, null, 0.32, 1.44, 5.4],
            [1780, null, -0.58, -0.34, -1.8], // bright pullback on zoom lock!
            [2160, null, -0.36, 0.24, 1.2],
            [3120, null, -0.32, 0.28, 1.4],
            [3300, null, -0.48, -0.16, -0.9],
            [3490, null, -0.44, 0.04, 0.2],
            [3795, null, -0.48, -0.08, -0.4],
            [PERIOD, 'hold', ...SEAM_X],
        ],
        face: [
            [0, 'hold', ...SEAM_FACE],
            [300, null, 0.90, 0.22, 0.32, 0.38, 4, 0, 0],
            [565, null, 0.72, 0.12, 0.20, 0.38, 4, 0, 0],
            [940, null, 0.18, 0.26, -0.84, 0.04, 0, 0, 0.22], // deep furrowed fine-print squint
            [1490, null, 0.12, 0.30, -0.92, 0.02, 0, 0, 0.26],
            [1790, null, 1.38, -0.10, 0.64, 1.04, 12, 0.44, 0], // AHA! zoom clear!
            [2180, null, 0.96, 0.14, -0.22, 0.76, 8.5, 0, 0],
            [3140, null, 0.92, 0.14, -0.24, 0.82, 9, 0, 0],
            [3310, null, 1.20, 0.08, 0.48, 1.04, 12, 0.24, 0],
            [3500, null, 0.98, 0.08, 0.78, 0.88, 9.5, 0.16, 0],
            [3720, null, 0.68, -0.02, 0.10, 1.04, 11.5, 0, 0],
            [3820, null, 0.28, -0.08, -0.16, 1.20, 14, 0, 0],
            [4060, null, 0.84, 0.08, 0.30, 0.78, 8.5, 0, 0],
            [PERIOD, 'hold', ...SEAM_FACE],
        ],
        eye: [
            [0, 'hold', ...SEAM_EYE],
            [280, null, 4.36, 1.36, 0.94, -0.08, 0.96],
            [540, null, 4.26, 0.50, 1.04, -0.04, 0.97],
            // Unmistakable tight horizontal fine-print squint slit
            [920, null, 0.48, 0.40, 0.80, -0.05, 1.14],
            [1480, null, 0.42, 0.48, 0.78, 0.05, 1.15],
            // Zoom pop! Eye springs wide open
            [1770, null, 4.48, 0.36, 1.18, -0.05, 0.95],
            [2160, null, 2.80, 0.36, 1.04, -0.04, 1.00],
            [3120, null, 2.82, 0.42, 0.58, 0.03, 1.00],
            [3295, null, 4.32, 0.34, 1.16, -0.05, 0.96],
            [3490, null, 4.30, 0.28, 1.20, -0.04, 0.96],
            [3705, null, 2.40, 0.18, 1.44, -0.05, 0.97],
            [3815, null, -1.06, 0.14, 2.26, -0.06, 0.96],
            [4050, null, 3.68, 0.58, 0.94, -0.05, 0.97],
            [PERIOD, 'hold', ...SEAM_EYE],
        ],
    });
    const END = ocr.ending(LOOP_END, DURATION);

    // Clear size contrast: arrives noticeably small (5.4), then zooms crisply up to CARD_SIZE (7.4).
    const ZOOM_SIZE = rig.splineTrack([
        [0, 'hold', 5.4],
        [1520, 'hold', 5.4],
        [1790, null, 7.85],
        [1940, 'hold', CARD_SIZE],
        [PERIOD, 'hold', CARD_SIZE],
    ]);

    return ocr.loopAnim({
        id: 'ocr-scan-zoom',
        family: 'OCR',
        variant: 'Fine-Print Zoom',
        order: 262,
        description: 'A tiny photo glides into the sky; Nook leans in with a deep fine-print squint, zooms it cleanly up to full size with an open-sky sparkle, and sweeps the scan bar into [ T ].',
        duration: DURATION,
        keyTimes: [0, 540, 1740, 2340, 3180, 3680, 4260, 4860, DURATION],
        loop: [LOOP_START, LOOP_END],
        marks: { scan: LOOP_START, done: LOOP_END },
        cycle: CYCLE,
        end: END,
        draw(p, { colors, rig: r, body, face, clipId }) {
            let behind = '';
            let overlay = '';
            const curSize = ZOOM_SIZE(p)[0];

            if (p > ENTER_AT && p < 2160) {
                const [px, py, ang] = p < 540 ? PHOTO_GLIDE(p) : [STAGE_X, STAGE_Y, 0];
                overlay += photoMarkup(r, colors, { cx: px, cy: py, size: curSize, angle: ang });
            } else if (p >= 2160 && p < 3140) {
                const u = smoothstep(0, 1, (p - 2160) / (3140 - 2160));
                const beamOp = smoothstep(0, 0.09, u) * (1 - smoothstep(0.91, 1, u));
                overlay += scanWipeMarkup({
                    clipId, cx: STAGE_X, cy: STAGE_Y, size: CARD_SIZE,
                    beamFrac: u, beamOp, colors, rig: r,
                });
            } else if (p >= 3140 && p < 3860) {
                if (p < 3480) {
                    const popU = clamp((p - 3140) / 300, 0, 1);
                    const bump = 1 + 0.08 * Math.sin(popU * Math.PI);
                    const liftU = smoothstep(3320, 3480, p);
                    overlay += ocrCardMarkup(colors, {
                        cx: STAGE_X, cy: STAGE_Y - 0.65 * liftU, size: CARD_SIZE, scaleX: bump, scaleY: bump,
                    });
                } else {
                    const dropU = clamp((p - 3480) / (3860 - 3480), 0, 1);
                    const [tx, ty, ang] = stow(body, face, [STAGE_X, STAGE_Y - 0.65, 0], dropU);
                    behind += ocrCardMarkup(colors, { cx: tx, cy: ty, size: CARD_SIZE, angle: ang });
                }
            }

            // Single crisp open-sky sparkle left of the frame right as the photo snaps clear.
            if (p > 1760 && p < 2160) {
                const u = (p - 1760) / 400;
                const s = Math.sin(u * Math.PI);
                overlay += r.sparkleMarkup({
                    cx: 13.2, cy: 2.8 - 0.4 * u, size: 1.9 * s, angle: 16 * u,
                    color: colors.accent, opacity: Math.min(1, s * 1.45), halo: colors.bg,
                });
            }

            return { behind, overlay };
        },
    });
});
