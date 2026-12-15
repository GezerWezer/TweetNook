'use strict';
(function (root, factory) {
    const node = typeof module !== 'undefined' && module.exports;
    const rig = node ? require('../rig.js') : root.NookRig;
    const ocr = node ? require('./families/ocr.js') : root.NookFamilies['ocr'];
    rig.defineAnim(factory(rig, ocr), root, node && module);
})(typeof globalThis !== 'undefined' ? globalThis : this, function (rig, ocr) {
    // OCR 2 — Crooked Photo Nudge:
    // A visibly crooked photo tumbles in askew. Nook cocks its whole body sideways trying to read
    // it while the tilted scan corners wobble uncertainly, furrows its brow ("why am I tilting?!"),
    // coils left and springs up to bonk the photo straight with its brow, then zips a smug fast
    // scan pass into a bold T and pockets it.
    const {
        LOOP_START, ENTER_AT, SEAM_Y, SEAM_X, SEAM_FACE, SEAM_EYE, ENTER_X, STAGE_X, STAGE_Y, PHOTO_SIZE, T_SIZE,
        photoMarkup, ocrTMarkup, scanCornersMarkup, scanWipeMarkup, stow,
        clamp, lerp, smoothstep,
    } = ocr;
    const PERIOD = 3980;
    const LOOP_END = LOOP_START + PERIOD; // 4520
    const DURATION = LOOP_END + 880;      // 5400

    // Cycle clock p in [0..3980ms]:
    //   0..540:     crooked photo (+24°) tumbles in from off-right
    //   540..1300:  Nook cocks sideways trying to line up with it; tilted corners wobble; wry frown
    //   1300..1800: Nook winds left, springs up onto tiptoe & bonks photo level! (THWACK at 1530)
    //   1800..2680: smug grin + crisp fast scan bar wipes level photo into bold T
    //   2680..3680: proud nod, corners release, T drops behind brow -> crescent catch squash
    //   3680..3980: settle cleanly to exact seam hold
    const CYCLE = ocr.splines({
        bodyY: [
            [0, 'hold', ...SEAM_Y],
            [270, null, -1.84, -0.094],
            [540, null, -2.06, -0.118],
            [860, null, -2.18, -0.130],    // sideways head-cock crouch
            [1220, null, -2.28, -0.140],
            [1410, 'launch', -2.56, -0.172], // wind-up coil
            [1535, null, -1.18, -0.032],     // brisk upward brow-bonk!
            [1730, null, -2.12, -0.124],
            [1900, null, -2.06, -0.118],
            [2640, null, -2.18, -0.130],
            [2795, null, -1.68, -0.076],   // smug pop-up
            [3040, null, -1.84, -0.092],
            [3305, 'hit', -2.18, -0.132],  // pocket catch!
            [3405, null, -2.58, -0.174],
            [3680, null, -1.86, -0.092],
            [PERIOD, 'hold', ...SEAM_Y],
        ],
        bodyX: [
            [0, 'hold', ...SEAM_X],
            [290, null, -0.12, 0.36, 1.8],
            [540, null, -0.46, -0.04, -0.2],
            [860, null, 0.42, 1.18, 8.8],    // comic sideways tilt matching photo!
            [1210, null, 0.50, 1.28, 9.6],
            [1415, null, -0.82, -0.88, -5.2], // coil left
            [1545, null, 0.16, 0.72, 4.6],    // nudge follow-through right
            [1760, null, -0.44, -0.14, -0.8],
            [2280, null, -0.32, 0.42, 2.0],   // smug scan lean
            [2660, null, -0.36, 0.36, 1.7],
            [2820, null, -0.50, -0.20, -1.2],
            [3080, null, -0.46, 0.06, 0.3],
            [3410, null, -0.50, -0.10, -0.5],
            [PERIOD, 'hold', ...SEAM_X],
        ],
        face: [
            [0, 'hold', ...SEAM_FACE],
            [305, null, 0.94, 0.26, 0.36, 0.38, 4, 0, 0],
            [560, null, 0.68, 0.12, 0.18, 0.34, 3.5, 0, 0],
            [880, null, 0.42, 0.38, -0.36, 0.12, 0, 0, 0.15],  // confused sideways squint
            [1230, null, 0.12, 0.44, -0.56, -0.05, -2, 0, 0.48], // wry frown ("nope!")
            [1425, null, 0.16, -0.28, -0.42, 0.16, 1, 0, 0.20],
            [1555, null, 1.38, 0.28, 0.68, 0.92, 10, 0.88, 0],  // sassy bonk!
            [1790, null, 1.06, 0.12, 0.30, 0.96, 11, 0, 0],     // smug satisfaction
            [2260, null, 0.96, 0.18, -0.22, 0.78, 9, 0, 0],
            [2680, null, 0.94, 0.16, -0.24, 0.84, 9.5, 0, 0],
            [2830, null, 1.32, 0.10, 0.54, 1.20, 14, 0.36, 0],
            [3070, null, 1.02, 0.08, 0.84, 0.92, 10, 0.18, 0],
            [3330, null, 0.70, -0.02, 0.10, 1.06, 12, 0, 0],
            [3430, null, 0.28, -0.08, -0.18, 1.24, 14.5, 0, 0],
            [3700, null, 0.88, 0.08, 0.34, 0.84, 9, 0, 0],
            [PERIOD, 'hold', ...SEAM_FACE],
        ],
        eye: [
            [0, 'hold', ...SEAM_EYE],
            [280, null, 4.42, 1.42, 0.96, -0.09, 0.96],
            [535, null, 4.30, 0.62, 1.04, -0.04, 0.97],
            [850, null, 2.55, 0.75, 0.86, 0.34, 0.98],  // crooked squint
            [1210, null, 2.10, 0.72, 0.76, 0.38, 1.00],
            [1405, null, 2.20, 0.15, 0.70, -0.12, 1.02],
            [1535, null, 4.56, 0.45, 1.28, -0.08, 0.95], // bonk!
            [1780, null, 3.88, 0.45, 1.12, -0.06, 0.97],
            [1960, null, 2.50, 0.25, 1.10, -0.05, 1.01], // crisp fast scan
            [2640, null, 2.55, 0.52, 0.62, 0.04, 1.02],
            [2810, null, 4.48, 0.38, 1.18, -0.05, 0.95],
            [3060, null, 4.42, 0.30, 1.26, -0.04, 0.96],
            [3315, null, 2.40, 0.20, 1.48, -0.05, 0.97],
            [3425, null, -1.10, 0.14, 2.28, -0.06, 0.96],
            [3690, null, 3.66, 0.62, 0.96, -0.05, 0.97],
            [PERIOD, 'hold', ...SEAM_EYE],
        ],
    });
    const END = ocr.ending(LOOP_END, DURATION);

    // Crooked photo motion: enters through the flat right wall, hangs visibly askew (+19° at
    // cy=6.2 so even the tilted corners stay cleanly clear of y=0), and snaps upright when Nook
    // bonks it at p = 1530.
    const CROOKED_PHOTO = rig.splineTrack([
        [ENTER_AT, 'launch', ENTER_X, 9.6, 32],
        [270, null, 25.4, 7.8, 22],
        [410, null, 19.2, 6.0, 17],
        [540, 'hold', STAGE_X, 6.2, 19],
        [1520, 'hold', STAGE_X, 6.2, 19],
        [1635, null, STAGE_X + 0.45, STAGE_Y - 0.95, -6.0], // whipped upright + bounce!
        [1755, null, STAGE_X - 0.15, STAGE_Y + 0.15, 2.0],
        [1850, 'hold', STAGE_X, STAGE_Y, 0],
    ]);

    return ocr.loopAnim({
        id: 'ocr-scan-tilt',
        family: 'OCR',
        variant: 'Crooked Photo Nudge',
        order: 261,
        description: 'A crooked photo tumbles in sideways; Nook cocks its body trying to read it, gives the frame a sassy brow nudge that snaps it level, then zips a smug scan across it into a bold T.',
        duration: DURATION,
        keyTimes: [0, 540, 1460, 2080, 2760, 3260, 3860, 4520, DURATION],
        loop: [LOOP_START, LOOP_END],
        marks: { scan: LOOP_START, done: LOOP_END },
        cycle: CYCLE,
        end: END,
        draw(p, { colors, rig: r, body, face, clipId }) {
            let behind = '';
            let overlay = '';

            // 1. Crooked photo arrives -> bonked straight -> briskly scanned into T -> pocketed.
            if (p > ENTER_AT && p < 1880) {
                const [px, py, ang] = CROOKED_PHOTO(p);
                overlay += photoMarkup(r, colors, { cx: px, cy: py, size: PHOTO_SIZE, angle: ang });
            } else if (p >= 1880 && p < 2680) {
                const u = smoothstep(0, 1, (p - 1880) / (2680 - 1880));
                const beamOp = smoothstep(0, 0.10, u) * (1 - smoothstep(0.90, 1, u));
                overlay += scanWipeMarkup({
                    clipId, cx: STAGE_X, cy: STAGE_Y, photoSize: PHOTO_SIZE, tSize: T_SIZE,
                    beamFrac: u, beamOp, colors, rig: r,
                });
            } else if (p >= 2680 && p < 3500) {
                if (p < 3100) {
                    const popU = clamp((p - 2680) / 300, 0, 1);
                    const bump = 1 + 0.11 * Math.sin(popU * Math.PI);
                    const liftU = smoothstep(2930, 3100, p);
                    overlay += ocrTMarkup(STAGE_X, STAGE_Y + 0.1 - 0.72 * liftU, T_SIZE, {
                        scaleX: bump, scaleY: bump, color: colors.accent, bgColor: colors.bg,
                    });
                } else {
                    const dropU = clamp((p - 3100) / (3500 - 3100), 0, 1);
                    const [tx, ty, ang] = stow(body, face, [STAGE_X, STAGE_Y - 0.62, 0], dropU);
                    behind += ocrTMarkup(tx, ty, T_SIZE, { angle: ang, color: colors.accent, bgColor: colors.bg });
                }
            }

            // 2. Scan corners: try locking crookedly during the head-cock (740..1460), vanish on the
            //    bonk, then snap crisp and level around the straightened photo (1720..3120).
            if (p > 740 && p < 1460) {
                const fadeIn = smoothstep(740, 920, p);
                const fadeOut = 1 - smoothstep(1340, 1460, p);
                const wobble = 2.6 * Math.sin((p - 740) * 0.017);
                const cinch = lerp(1.18, 1.0, fadeIn);
                overlay += scanCornersMarkup(STAGE_X, 6.2, 4.55 * cinch, 3.85 * cinch, 1.85, {
                    angle: 19 + wobble, color: colors.text, opacity: fadeIn * fadeOut * 0.88,
                });
            } else if (p > 1720 && p < 3140) {
                let cinch = 1;
                let cOp = 1;
                if (p < 1900) {
                    const u = smoothstep(1720, 1900, p);
                    cinch = lerp(1.34, 1.0, u);
                    cOp = smoothstep(0, 0.5, u);
                } else if (p > 2920) {
                    const u = smoothstep(2920, 3140, p);
                    cinch = lerp(1.0, 1.32, u);
                    cOp = 1 - u;
                } else if (p > 2680 && p < 2920) {
                    cinch = 1 + 0.06 * Math.sin(((p - 2680) / 240) * Math.PI);
                }
                overlay += scanCornersMarkup(STAGE_X, STAGE_Y, 4.95 * cinch, 4.25 * cinch, 1.95, { color: colors.text, opacity: cOp });
            }

            // 3. Impact pop lines on the sassy brow-bonk (clean open space left of the photo).
            overlay += r.actionLines({
                lines: r.burstLines({ cx: 14.5, cy: 7.4, r0: 0.6, r1: 2.2, angles: [-150, -195, -110] }),
                elapsed: p, start: 1525, end: 1785, colors, opacity: 0.90, stagger: 16,
            });

            return { behind, overlay };
        },
    });
});
