'use strict';
(function (root, factory) {
    const node = typeof module !== 'undefined' && module.exports;
    const rig = node ? require('../rig.js') : root.NookRig;
    const ocr = node ? require('./families/ocr.js') : root.NookFamilies['ocr'];
    rig.defineAnim(factory(rig, ocr), root, node && module);
})(typeof globalThis !== 'undefined' ? globalThis : this, function (rig, ocr) {
    // OCR 3 — Fine-Print Double-Zoom:
    // A comically tiny photo (4.0) glides into open sky. Nook cranes forward into a tight
    // fine-print squint, then ratchets the photo bigger in two readable zoom-in clicks (4.0 ->
    // 5.7 -> 7.4) with crisp outward expand rays. Springing back wide-eyed ("AHA!"), Nook runs
    // an eager scan wipe into [ T ] and pockets it with a warm crescent grin.
    const {
        LOOP_START, ENTER_AT, SEAM_Y, SEAM_X, SEAM_FACE, SEAM_EYE, STAGE_X, STAGE_Y, CARD_SIZE,
        PHOTO_GLIDE, photoMarkup, ocrCardMarkup, scanWipeMarkup, stow,
        clamp, smoothstep,
    } = ocr;
    const PERIOD = 4460;
    const LOOP_END = LOOP_START + PERIOD; // 5000
    const DURATION = LOOP_END + 880;      // 5880

    // Cycle clock p in [0..4460ms]:
    //   0..500:     comically tiny photo (4.0) glides cleanly into open sky
    //   500..1240:  cranes forward into an unhurried tight horizontal fine-print squint
    //   1240..1760: ZOOM CLICK 1: snappy flick -> photo pops 4.0 -> 5.7 (holds so size registers!)
    //   1760..2420: ZOOM CLICK 2: bigger flick -> photo pops 5.7 -> 7.4 + 4 rays + "AHA!" hold
    //   2420..3380: smooth optical scan wipe turns full-size photo cleanly into [ T ]
    //   3380..4200: [ T ] pop & hold -> drop behind brow -> warm crescent catch squash & rebound
    //   4200..4460: calm glide back to exact seam hold
    const CYCLE = ocr.splines({
        bodyY: [
            [0, 'hold', ...SEAM_Y],
            [185, 'snap', -1.88, -0.092],
            [500, 'out', -2.18, -0.120],
            [670, 'snap', -1.62, -0.064],    // cranes close to tiny stamp!
            [1215, null, -1.56, -0.058],     // holds fine-print squint
            [1335, 'in', -2.42, -0.148],     // wind-up for Zoom Click 1
            [1460, 'snap', -1.94, -0.096],   // CLICK 1! (4.0 -> 5.7)
            [1730, null, -2.02, -0.104],     // registers medium size
            [1860, 'in', -2.54, -0.162],     // deeper wind-up for Zoom Click 2
            [1995, 'snap', -1.94, -0.098],   // CLICK 2! (5.7 -> 7.4) wide-eyed pullback!
            [2240, null, -2.02, -0.106],     // savors eureka!
            [2420, 'out', -2.26, -0.130],
            [3360, null, -2.36, -0.140],
            [3495, 'snap', -1.78, -0.080],   // satisfied finish pop
            [3730, null, -1.96, -0.100],
            [3945, 'hit', -2.38, -0.144],    // pocket catch!
            [4045, 'snap', -2.76, -0.184],
            [4145, null, -2.70, -0.178],
            [4275, 'out', -1.94, -0.098],
            [PERIOD, 'hold', ...SEAM_Y],
        ],
        bodyX: [
            [0, 'hold', ...SEAM_X],
            [195, 'snap', -0.04, 0.44, 2.2],
            [505, 'out', -0.44, -0.08, -0.5],
            [680, 'snap', 0.28, 1.44, 6.0],    // cranes forward-right toward tiny photo
            [1220, null, 0.34, 1.54, 6.4],
            [1340, 'in', 0.08, 0.65, 2.4],
            [1470, 'snap', -0.22, -0.05, -0.4], // Click 1 recoil ("oh, bigger!")
            [1735, null, -0.20, 0.05, 0.2],
            [1870, 'in', -0.16, 0.42, 1.8],
            [2010, 'snap', -0.68, -0.60, -3.8], // Click 2 eureka lean-back!
            [2250, null, -0.62, -0.50, -3.2],
            [2430, 'out', -0.32, 0.28, 1.4],
            [2900, null, -0.48, -0.16, -0.9],
            [3360, null, -0.24, 0.38, 1.9],
            [3505, 'snap', -0.54, -0.36, -2.2],
            [3735, 'out', -0.44, 0.06, 0.3],
            [4055, null, -0.48, -0.10, -0.5],
            [PERIOD, 'hold', ...SEAM_X],
        ],
        face: [
            [0, 'hold', ...SEAM_FACE],
            [205, 'snap', 1.14, 0.24, 0.42, 0.56, 6, 0.20, 0],
            [520, 'out', 0.72, 0.12, 0.20, 0.34, 3.5, 0, 0],
            [695, 'snap', -0.18, 0.32, -0.90, -0.10, -3, 0, 0.46],  // deep fine-print squint!
            [1230, null, -0.26, 0.34, -0.94, -0.14, -4, 0, 0.52],
            [1350, 'in', 0.08, 0.12, -0.55, 0.12, 1, 0, 0.15],
            [1480, 'snap', 1.04, 0.08, 0.30, 0.72, 8, 0.32, 0],     // Click 1: "ooh, closer!"
            [1745, null, 0.96, 0.06, 0.26, 0.74, 8, 0, 0],
            [1880, 'in', 0.34, 0.02, -0.26, 0.58, 6.5, 0, 0],
            [2020, 'snap', 1.44, -0.16, 0.58, 1.18, 13.5, 0.76, 0], // Click 2: "AHA! BIG!"
            [2265, null, 1.32, -0.10, 0.52, 1.16, 13, 0.18, 0],
            [2445, 'out', 1.02, 0.14, -0.22, 0.88, 9.5, 0, 0],
            [3380, null, 0.98, 0.14, -0.18, 0.98, 11, 0, 0],
            [3515, 'snap', 1.32, 0.08, 0.54, 1.18, 13.5, 0.42, 0],
            [3745, 'snap', 1.04, 0.08, 0.82, 0.98, 11, 0.20, 0],
            [3960, null, 0.66, -0.02, 0.08, 1.12, 12.5, 0, 0],
            [4060, 'snap', 0.22, -0.10, -0.14, 1.18, 13.5, 0, 0],
            [4165, null, 0.30, -0.08, -0.10, 1.18, 13.5, 0, 0],
            [4290, 'out', 0.96, 0.08, 0.36, 0.92, 10, 0, 0],
            [PERIOD, 'hold', ...SEAM_FACE],
        ],
        eye: [
            [0, 'hold', ...SEAM_EYE],
            [180, 'snap', 4.52, 1.44, 1.00, -0.10, 0.95],
            [495, 'out', 4.30, 0.52, 1.06, -0.04, 0.97],
            // Tight horizontal slit straining at the tiny 4.0 photo
            [665, 'snap', 0.42, 0.30, 0.78, -0.05, 1.15],
            [950, null, 0.38, 0.60, 0.76, 0.05, 1.17],
            [1215, null, 0.36, 0.30, 0.76, -0.05, 1.18],
            // Click 1: eye pops halfway open in bright surprise!
            [1465, 'snap', 3.45, 0.42, 1.04, -0.04, 0.98],
            [1730, null, 3.40, 0.42, 1.02, -0.04, 0.98],
            [1855, 'in', 2.40, 0.34, 0.92, 0.02, 1.02],
            // Click 2: eye springs wide open in pure delight!
            [2000, 'snap', 4.40, 0.26, 1.10, -0.06, 0.95],
            [2250, null, 4.34, 0.26, 1.08, -0.05, 0.95],
            [2435, 'out', 2.86, -0.34, 1.08, -0.08, 0.99],
            [2900, null, 2.80, 0.58, 0.80, 0.08, 1.00],
            [3360, null, 2.88, 0.44, 0.56, 0.06, 0.99],
            [3500, 'snap', 4.38, 0.28, 1.12, -0.06, 0.95],
            [3730, 'snap', 4.32, 0.26, 1.18, -0.04, 0.96],
            [3950, null, 2.20, 0.18, 1.46, -0.05, 0.97],
            [4055, 'snap', -1.00, 0.14, 2.20, -0.06, 0.96],
            [4165, null, -0.92, 0.14, 2.14, -0.05, 0.96],
            [4285, 'out', 3.74, 0.62, 0.96, -0.05, 0.97],
            [PERIOD, 'hold', ...SEAM_EYE],
        ],
    });
    const END = ocr.ending(LOOP_END, DURATION);

    // Unmistakable two-step ratchet zoom: [size, cyOffset].
    // Tiny (4.0) -> Click 1 pops to 5.7 (holds cleanly) -> Click 2 pops to full CARD_SIZE (7.4).
    const ZOOM_STEPS = rig.splineTrack([
        [0, 'hold', 4.0, 0],
        [1345, 'hold', 4.0, 0],
        [1465, 'snap', 6.05, -0.25],  // Click 1 overshoot
        [1580, 'hold', 5.7, 0],
        [1870, 'hold', 5.7, 0],
        [2005, 'snap', 7.95, -0.45],  // Click 2 overshoot (lifts cleanly above beaming brow!)
        [2165, 'out', 7.26, 0.06],
        [2310, 'hold', CARD_SIZE, 0],
        [PERIOD, 'hold', CARD_SIZE, 0],
    ]);

    const T_POP = rig.splineTrack([
        [3380, 'launch', STAGE_X, STAGE_Y, 0, 1.0, 1.0],
        [3505, 'snap', STAGE_X - 0.14, STAGE_Y - 0.78, -3.5, 1.11, 1.11],
        [3640, 'out', STAGE_X, STAGE_Y - 0.32, 0, 1.0, 1.0],
        [3740, 'hold', STAGE_X, STAGE_Y - 0.85, 0, 1.0, 1.0],
    ]);

    return ocr.loopAnim({
        id: 'ocr-scan-zoom',
        family: 'OCR',
        variant: 'Fine-Print Double-Zoom',
        order: 262,
        description: 'A comically tiny photo glides in; Nook squints close, ratchets it up in two crisp zoom-in clicks with outward expand rays, springs back delighted, and sweeps the scan bar into [ T ].',
        duration: DURATION,
        keyTimes: [0, 540, 1480, 2005, 2550, 3440, 4040, 5000, DURATION],
        loop: [LOOP_START, LOOP_END],
        marks: { scan: LOOP_START, done: LOOP_END },
        cycle: CYCLE,
        end: END,
        draw(p, { colors, rig: r, body, face, clipId }) {
            let behind = '';
            let overlay = '';
            const [curSize, cyOff] = ZOOM_STEPS(p);

            if (p > ENTER_AT && p < 2420) {
                const [px, py, ang] = p < 500 ? PHOTO_GLIDE(p) : [STAGE_X, STAGE_Y + cyOff, 0];
                overlay += photoMarkup(r, colors, { cx: px, cy: py, size: curSize, angle: ang });
            } else if (p >= 2420 && p < 3380) {
                const u = smoothstep(0, 1, (p - 2420) / (3380 - 2420));
                const beamOp = smoothstep(0, 0.09, u) * (1 - smoothstep(0.91, 1, u));
                overlay += scanWipeMarkup({
                    clipId, cx: STAGE_X, cy: STAGE_Y, size: CARD_SIZE,
                    beamFrac: u, beamOp, colors, rig: r,
                });
            } else if (p >= 3380 && p < 4080) {
                if (p < 3740) {
                    const [cx, cy, ang, sx, sy] = T_POP(p);
                    overlay += ocrCardMarkup(colors, { cx, cy, size: CARD_SIZE, angle: ang, scaleX: sx, scaleY: sy });
                } else {
                    const dropU = clamp((p - 3740) / (4080 - 3740), 0, 1);
                    const [tx, ty, ang] = stow(body, face, [STAGE_X, STAGE_Y - 0.85, 0], dropU);
                    behind += ocrCardMarkup(colors, { cx: tx, cy: ty, size: CARD_SIZE, angle: ang });
                }
            }

            // Crisp outward expand rays on Click 1 (pair) and Click 2 (4 side rays in clean open sky)
            // so each zoom ratchet reads unmistakably as scaling outward.
            if (p > 1375 && p < 1635) {
                const rays = r.burstLines({ cx: STAGE_X, cy: STAGE_Y - 0.15, r0: 3.4, r1: 5.0, angles: [-90, 90] });
                overlay += r.actionLines({ lines: rays, elapsed: p, start: 1375, end: 1635, colors, opacity: 0.92, stagger: 0 });
            }
            if (p > 1915 && p < 2215) {
                const rays = r.burstLines({ cx: STAGE_X, cy: STAGE_Y - 0.35, r0: 4.8, r1: 6.5, angles: [-102, -74, 74, 102] });
                overlay += r.actionLines({ lines: rays, elapsed: p, start: 1915, end: 2215, colors, opacity: 0.95, stagger: 12 });
            }

            return { behind, overlay };
        },
    });
});
