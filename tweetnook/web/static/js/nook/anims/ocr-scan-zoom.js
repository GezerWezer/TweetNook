'use strict';
(function (root, factory) {
    const node = typeof module !== 'undefined' && module.exports;
    const rig = node ? require('../rig.js') : root.NookRig;
    const ocr = node ? require('./families/ocr.js') : root.NookFamilies['ocr'];
    rig.defineAnim(factory(rig, ocr), root, node && module);
})(typeof globalThis !== 'undefined' ? globalThis : this, function (rig, ocr) {
    // OCR 3 — Fine-Print Squint & Focus Lock:
    // A tiny dense photo glides in. Nook snaps the scan corners on and starts the beam — only for
    // the scan bar to stall and jitter mid-way on fine print. Nook leans way in with a determined
    // laser-slit squint as the photo and corners zoom up into crisp focus, pops an open-sky
    // sparkle when focus locks, finishes the wipe into a bold T, and stows it relieved.
    const {
        LOOP_START, ENTER_AT, SEAM_Y, SEAM_X, SEAM_FACE, SEAM_EYE, STAGE_X, STAGE_Y, T_SIZE,
        PHOTO_GLIDE, photoMarkup, ocrTMarkup, scanCornersMarkup, scanWipeMarkup, stow,
        clamp, lerp, smoothstep,
    } = ocr;
    const PERIOD = 4100;
    const LOOP_END = LOOP_START + PERIOD; // 4640
    const DURATION = LOOP_END + 880;      // 5520

    // Cycle clock p in [0..4100ms]:
    //   0..520:     tiny photo (size 6.1) glides in from off-right
    //   520..800:   Nook coils & flicks scan corners on; scan starts descending
    //   800..1240:  beam reaches ~40% and stalls/jitters on fine print
    //   1240..2060: Nook furrows brow deep & squints tight -> photo zooms up (6.1 -> 8.2) -> FOCUS LOCK sparkle!
    //   2060..2820: beam zips crisply through the remaining 60% into bold T
    //   2820..3820: proud relieved nod, corners release, T drops into pocket -> crescent catch squash
    //   3820..4100: smooth settle to exact seam hold
    const CYCLE = ocr.splines({
        bodyY: [
            [0, 'hold', ...SEAM_Y],
            [270, null, -1.84, -0.094],
            [520, null, -2.06, -0.118],
            [660, 'launch', -2.48, -0.164],
            [795, null, -1.64, -0.074],
            [1020, null, -2.14, -0.126],
            [1260, null, -2.26, -0.138], // stall jolt
            [1620, null, -2.46, -0.160], // deep fine-print squint crouch!
            [1890, null, -2.50, -0.164],
            [2050, null, -1.56, -0.064], // FOCUS LOCK aha pop!
            [2260, null, -2.06, -0.118],
            [2790, null, -2.16, -0.128],
            [2950, null, -1.72, -0.080], // relieved finish bounce
            [3180, null, -1.86, -0.094],
            [3430, 'hit', -2.18, -0.132],
            [3530, null, -2.58, -0.174],
            [3800, null, -1.86, -0.092],
            [PERIOD, 'hold', ...SEAM_Y],
        ],
        bodyX: [
            [0, 'hold', ...SEAM_X],
            [290, null, -0.12, 0.36, 1.8],
            [520, null, -0.46, -0.06, -0.3],
            [670, null, -0.56, -0.42, -2.2],
            [810, null, -0.32, 0.48, 2.4],
            [1260, null, -0.38, 0.42, 2.0],
            [1580, null, -0.12, 0.96, 4.2],  // leans right up close to read fine print!
            [1890, null, -0.08, 1.04, 4.6],
            [2070, null, -0.54, -0.34, -1.9], // snaps back on focus lock!
            [2480, null, -0.36, 0.38, 1.8],
            [2960, null, -0.48, -0.14, -0.8],
            [3200, null, -0.46, 0.06, 0.3],
            [3535, null, -0.50, -0.10, -0.5],
            [PERIOD, 'hold', ...SEAM_X],
        ],
        face: [
            [0, 'hold', ...SEAM_FACE],
            [305, null, 0.94, 0.26, 0.36, 0.38, 4, 0, 0],
            [545, null, 0.72, 0.14, 0.22, 0.40, 4.5, 0, 0],
            [685, null, 0.22, -0.18, -0.24, 0.28, 2.5, 0, 0],
            [825, null, 1.24, 0.24, 0.54, 0.70, 8, 0.46, 0],
            [1280, null, 0.56, 0.06, -0.48, 0.14, 1, 0, 0.18],
            [1600, null, 0.28, 0.26, -0.76, 0.04, 0, 0, 0.24],  // deep furrowed squint!
            [1900, null, 0.24, 0.28, -0.80, 0.06, 0, 0, 0.22],
            [2080, null, 1.42, -0.12, 0.68, 1.12, 13, 0.54, 0], // AHA! focus lock!
            [2360, null, 1.04, 0.14, 0.20, 0.88, 10, 0, 0],
            [2820, null, 0.98, 0.14, 0.16, 0.96, 11, 0, 0],
            [2980, null, 1.24, 0.08, 0.50, 1.18, 13.5, 0.26, 0],
            [3210, null, 1.00, 0.08, 0.84, 0.92, 10, 0.18, 0],
            [3455, null, 0.70, -0.02, 0.10, 1.06, 12, 0, 0],
            [3555, null, 0.28, -0.08, -0.18, 1.24, 14.5, 0, 0],
            [3820, null, 0.88, 0.08, 0.34, 0.84, 9, 0, 0],
            [PERIOD, 'hold', ...SEAM_FACE],
        ],
        eye: [
            [0, 'hold', ...SEAM_EYE],
            [280, null, 4.40, 1.42, 0.96, -0.09, 0.96],
            [520, null, 4.28, 0.58, 1.06, -0.04, 0.97],
            [660, null, 2.40, 0.32, 0.76, 0, 1.02],
            [795, null, 4.50, 0.32, 1.20, -0.06, 0.95],
            [1140, null, 2.55, 0.42, 0.96, 0, 1.02],
            // Tight fine-print slit scanning back and forth
            [1420, null, 1.38, -0.08, 0.88, -0.10, 1.08],
            [1680, null, 1.30, 0.78, 0.84, 0.10, 1.09],
            [1900, null, 1.42, 0.36, 0.84, 0, 1.08],
            // FOCUS LOCK wide pop!
            [2055, null, 4.56, 0.42, 1.24, -0.06, 0.94],
            [2360, null, 3.10, 0.44, 0.92, 0, 0.99],
            [2800, null, 3.15, 0.46, 0.64, 0.04, 0.99],
            [2960, null, 4.44, 0.38, 1.16, -0.05, 0.96],
            [3190, null, 4.42, 0.30, 1.26, -0.04, 0.96],
            [3440, null, 2.40, 0.20, 1.48, -0.05, 0.97],
            [3550, null, -1.10, 0.14, 2.28, -0.06, 0.96],
            [3810, null, 3.66, 0.62, 0.96, -0.05, 0.97],
            [PERIOD, 'hold', ...SEAM_EYE],
        ],
    });
    const END = ocr.ending(LOOP_END, DURATION);

    // Photo size zooms from fine-print small (6.4) up to crisp full size (8.4) during Nook's squint.
    const ZOOM_SIZE = rig.splineTrack([
        [0, 'hold', 6.4],
        [1400, 'hold', 6.4],
        [1910, null, 8.65],
        [2040, 'hold', 8.4],
        [PERIOD, 'hold', 8.4],
    ]);

    // Scan beam fraction: starts smoothly, stalls & jitters at ~40%, then zips cleanly to 1.0.
    const BEAM_FRAC = rig.splineTrack([
        [800, 'hold', 0],
        [1180, null, 0.42],
        [1360, null, 0.34],
        [1580, null, 0.41],
        [1980, 'hold', 0.40],
        [2820, 'hold', 1.0],
    ]);

    return ocr.loopAnim({
        id: 'ocr-scan-zoom',
        family: 'OCR',
        variant: 'Fine-Print Squint & Focus Lock',
        order: 262,
        description: 'A tiny photo stalls the scan bar mid-way; Nook squints deep as the frame zooms into crisp focus, pops an open-sky sparkle on lock-in, finishes the wipe into T, and pockets it.',
        duration: DURATION,
        keyTimes: [0, 540, 1680, 2240, 2940, 3440, 4000, 4640, DURATION],
        loop: [LOOP_START, LOOP_END],
        marks: { scan: LOOP_START, done: LOOP_END },
        cycle: CYCLE,
        end: END,
        draw(p, { colors, rig: r, body, face, clipId }) {
            let behind = '';
            let overlay = '';
            const curSize = ZOOM_SIZE(p)[0];
            const ratio = curSize / 8.0;

            // 1. Small photo arrives -> stalls mid-wipe -> zooms clear -> finishes into T -> drops in pocket.
            if (p > ENTER_AT && p < 800) {
                let px = STAGE_X, py = STAGE_Y, ang = 0;
                if (p < 520) [px, py, ang] = PHOTO_GLIDE(p);
                overlay += photoMarkup(r, colors, { cx: px, cy: py, size: curSize, angle: ang });
            } else if (p >= 800 && p < 2820) {
                const frac = clamp(BEAM_FRAC(p)[0], 0, 1);
                const beamOp = smoothstep(800, 880, p) * (1 - smoothstep(2740, 2820, p));
                overlay += scanWipeMarkup({
                    clipId, cx: STAGE_X, cy: STAGE_Y, photoSize: curSize, tSize: T_SIZE * ratio,
                    beamFrac: frac, beamOp, colors, rig: r,
                });
            } else if (p >= 2820 && p < 3620) {
                if (p < 3220) {
                    const popU = clamp((p - 2820) / 300, 0, 1);
                    const bump = 1 + 0.10 * Math.sin(popU * Math.PI);
                    const liftU = smoothstep(3050, 3220, p);
                    overlay += ocrTMarkup(STAGE_X, STAGE_Y + 0.1 - 0.72 * liftU, T_SIZE * ratio, {
                        scaleX: bump, scaleY: bump, color: colors.accent, bgColor: colors.bg,
                    });
                } else {
                    const dropU = clamp((p - 3220) / (3620 - 3220), 0, 1);
                    const [tx, ty, ang] = stow(body, face, [STAGE_X, STAGE_Y - 0.62, 0], dropU);
                    behind += ocrTMarkup(tx, ty, T_SIZE * ratio, { angle: ang, color: colors.accent, bgColor: colors.bg });
                }
            }

            // 2. Scan corners track the photo's zoom dynamically and cinch tight when focus locks!
            if (p > 640 && p < 3260) {
                let cinch = 1;
                let cOp = 1;
                if (p < 820) {
                    const u = smoothstep(640, 820, p);
                    cinch = lerp(1.38, 1.0, u);
                    cOp = smoothstep(0, 0.45, u);
                } else if (p > 3040) {
                    const u = smoothstep(3040, 3260, p);
                    cinch = lerp(1.0, 1.30, u);
                    cOp = 1 - u;
                } else if (p > 1920 && p < 2160) {
                    // Crisp focus-lock squeeze pulse!
                    cinch = 1 - 0.08 * Math.sin(((p - 1920) / 240) * Math.PI);
                }
                const hw = (4.95 * ratio) * cinch;
                const hh = (4.25 * ratio) * cinch;
                const arm = Math.max(1.75, 1.95 * ratio);
                overlay += scanCornersMarkup(STAGE_X, STAGE_Y, hw, hh, arm, { color: colors.text, opacity: cOp });
            }

            // 3. Clean open-sky "AHA!" focus-lock sparkle to the left of the zoomed frame.
            if (p > 1940 && p < 2420) {
                const u = (p - 1940) / 480;
                const s = Math.sin(u * Math.PI);
                overlay += r.sparkleMarkup({
                    cx: 12.6, cy: 2.95 - 0.55 * u, size: 2.05 * s, angle: 18 * u,
                    color: colors.accent, opacity: Math.min(1, s * 1.45), halo: colors.bg,
                });
            }

            return { behind, overlay };
        },
    });
});
