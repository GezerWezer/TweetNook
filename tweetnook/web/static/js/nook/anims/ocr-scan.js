'use strict';
(function (root, factory) {
    const node = typeof module !== 'undefined' && module.exports;
    const rig = node ? require('../rig.js') : root.NookRig;
    const ocr = node ? require('./families/ocr.js') : root.NookFamilies['ocr'];
    rig.defineAnim(factory(rig, ocr), root, node && module);
})(typeof globalThis !== 'undefined' ? globalThis : this, function (rig, ocr) {
    // OCR 1 — Clean Sweep & Proud Catch (Primary Loop):
    // A photo glides into the sky above Nook's crouch. Nook coils and flicks upward to snap
    // TweetNook's 4 scan corners around it and fire the accent scan bar. Nook leans in actively
    // tracking the beam as it wipes the picture into a bold T, pops up with a delighted
    // double-nod and open-sky burst, then catches the T behind its brow with a warm crescent grin.
    const {
        LOOP_START, ENTER_AT, SEAM_Y, SEAM_X, SEAM_FACE, SEAM_EYE, STAGE_X, STAGE_Y, PHOTO_SIZE, T_SIZE,
        PHOTO_GLIDE, photoMarkup, ocrTMarkup, scanCornersMarkup, scanWipeMarkup, stow,
        clamp, lerp, smoothstep,
    } = ocr;
    const PERIOD = 3560;
    const LOOP_END = LOOP_START + PERIOD; // 4100
    const DURATION = LOOP_END + 880;      // 4980

    // Cycle clock p in [0..3560ms]:
    //   0..520:     photo glides in from off-right; Nook tracks it eagerly
    //   520..820:   Nook coils and flicks upward onto tiptoe -> scan corners snap tight & beam ignites
    //   820..1900:  active scan-beam wipe (photo -> bold T); Nook leans in tracking the sweep
    //   1900..2540: [ T ] pops with burst; Nook springs up with a beaming proud double-nod
    //   2540..3280: corners release, T lifts and plunges into pocket -> juicy crescent catch squash
    //   3280..3560: smooth settle to exact seam hold
    const CYCLE = ocr.splines({
        bodyY: [
            [0, 'hold', ...SEAM_Y],
            [270, null, -1.82, -0.092],
            [520, null, -2.06, -0.118],
            [670, 'launch', -2.52, -0.168], // coil down to fire scan
            [805, null, -1.56, -0.068],     // snappy upward trigger flick
            [1010, null, -2.14, -0.126],
            [1380, null, -2.04, -0.116],
            [1840, null, -2.26, -0.140],    // lean into scan finish
            [1995, null, -1.58, -0.068],    // delighted pop-up!
            [2155, null, -1.96, -0.106],    // proud nod #1
            [2285, null, -1.72, -0.080],
            [2420, null, -2.00, -0.110],    // proud nod #2
            [2640, null, -1.82, -0.090],    // rise expectantly for drop
            [2895, 'hit', -2.18, -0.132],   // contact catch!
            [2995, null, -2.58, -0.174],
            [3260, null, -1.84, -0.090],
            [PERIOD, 'hold', ...SEAM_Y],
        ],
        bodyX: [
            [0, 'hold', ...SEAM_X],
            [290, null, -0.10, 0.38, 1.9],
            [520, null, -0.46, -0.06, -0.3],
            [680, null, -0.58, -0.46, -2.5],
            [820, null, -0.30, 0.56, 2.9],
            [1060, null, -0.42, 0.30, 1.4],
            [1440, null, -0.28, 0.58, 2.6],
            [1860, null, -0.34, 0.44, 2.0],
            [2020, null, -0.50, -0.26, -1.5],
            [2290, null, -0.38, 0.22, 1.2],
            [2640, null, -0.46, 0.06, 0.3],
            [2995, null, -0.50, -0.10, -0.5],
            [3290, null, -0.48, -0.16, -0.9],
            [PERIOD, 'hold', ...SEAM_X],
        ],
        face: [
            [0, 'hold', ...SEAM_FACE],
            [305, null, 0.96, 0.28, 0.36, 0.40, 4.5, 0, 0],
            [545, null, 0.72, 0.14, 0.22, 0.42, 5, 0, 0],
            [695, null, 0.18, -0.20, -0.28, 0.28, 2.5, 0, 0],
            [835, null, 1.30, 0.28, 0.58, 0.76, 8.5, 0.52, 0], // trigger flick!
            [1060, null, 0.86, 0.12, -0.32, 0.30, 3, 0, 0],
            [1390, null, 1.12, 0.24, -0.34, 0.36, 3.5, 0, 0],  // attentive ear perk mid-scan
            [1860, null, 0.88, 0.16, -0.36, 0.38, 4, 0, 0],
            [2025, null, 1.38, 0.10, 0.64, 1.02, 12, 0.48, 0], // delighted beam!
            [2180, null, 1.04, 0.04, 0.48, 0.98, 11.5, 0, 0],
            [2315, null, 1.26, 0.14, 0.56, 1.04, 12.5, 0.20, 0],
            [2665, null, 1.02, 0.08, 0.84, 0.90, 10, 0.18, 0], // brow lifts to greet drop
            [2920, null, 0.70, -0.02, 0.10, 1.06, 12, 0, 0],
            [3020, null, 0.28, -0.08, -0.18, 1.24, 14.5, 0, 0],
            [3290, null, 0.88, 0.08, 0.34, 0.84, 9, 0, 0],
            [PERIOD, 'hold', ...SEAM_FACE],
        ],
        eye: [
            [0, 'hold', ...SEAM_EYE],
            [280, null, 4.42, 1.44, 0.96, -0.09, 0.96],
            [520, null, 4.30, 0.58, 1.06, -0.04, 0.97],
            [670, null, 2.35, 0.32, 0.76, 0, 1.02],
            [805, null, 4.54, 0.32, 1.22, -0.06, 0.95],
            [1020, null, 2.35, -0.18, 1.12, -0.10, 1.02], // tracking left-to-right down the wipe
            [1440, null, 2.28, 0.82, 0.88, 0.08, 1.03],
            [1850, null, 2.42, 0.36, 0.58, 0.02, 1.02],
            [2000, null, 4.30, 0.30, 1.22, -0.06, 0.95],  // wide delighted reveal
            [2290, null, 4.02, 0.30, 1.18, -0.04, 0.96],
            [2640, null, 4.30, 0.28, 1.22, -0.04, 0.96],
            [2905, null, 2.40, 0.20, 1.48, -0.05, 0.97],
            [3015, null, -1.10, 0.14, 2.28, -0.06, 0.96], // warm crescent catch grin
            [3280, null, 3.66, 0.62, 0.96, -0.05, 0.97],
            [PERIOD, 'hold', ...SEAM_EYE],
        ],
    });
    const END = ocr.ending(LOOP_END, DURATION);

    return ocr.loopAnim({
        id: 'ocr-scan',
        family: 'OCR',
        variant: 'Clean Sweep & Proud Catch',
        order: 260,
        description: 'Nook coils and flicks TweetNook’s scan corners around an incoming photo, leans in tracking the accent scan bar as it wipes the picture into a bold T, cheers with a double-nod, and pockets it.',
        duration: DURATION,
        keyTimes: [0, 540, 1340, 1980, 2600, 3120, 3560, 4100, DURATION],
        loop: [LOOP_START, LOOP_END],
        marks: { scan: LOOP_START, done: LOOP_END },
        variants: ['ocr-scan', 'ocr-scan-tilt', 'ocr-scan-zoom', 'ocr-scan-blank'],
        cycle: CYCLE,
        end: END,
        draw(p, { colors, rig: r, body, face, clipId }) {
            let behind = '';
            let overlay = '';

            // 1. Photo arrives (ENTER_AT..820), gets wiped into bold T (820..1900), bounces proudly, then drops behind brow.
            if (p > ENTER_AT && p < 820) {
                let px = STAGE_X, py = STAGE_Y, ang = 0, sx = 1, sy = 1;
                if (p < 520) {
                    [px, py, ang] = PHOTO_GLIDE(p);
                } else {
                    // Subtle sympathetic dip with Nook's coil, then perk on trigger flick.
                    const dip = smoothstep(520, 670, p) * (1 - smoothstep(670, 810, p));
                    py = STAGE_Y + 0.42 * dip;
                    sx = 1 + 0.04 * dip;
                    sy = 1 - 0.04 * dip;
                }
                overlay += photoMarkup(r, colors, { cx: px, cy: py, size: PHOTO_SIZE, angle: ang, scaleX: sx, scaleY: sy });
            } else if (p >= 820 && p < 1900) {
                const u = smoothstep(0, 1, (p - 820) / (1900 - 820));
                const beamOp = smoothstep(0, 0.08, u) * (1 - smoothstep(0.92, 1, u));
                overlay += scanWipeMarkup({
                    clipId, cx: STAGE_X, cy: STAGE_Y, photoSize: PHOTO_SIZE, tSize: T_SIZE,
                    beamFrac: u, beamOp, colors, rig: r,
                });
            } else if (p >= 1900 && p < 3080) {
                if (p < 2680) {
                    const popU = clamp((p - 1900) / 340, 0, 1);
                    const bump = 1 + 0.12 * Math.sin(popU * Math.PI);
                    const nodBob = p > 2100 && p < 2520 ? -0.26 * Math.sin(((p - 2100) / 210) * Math.PI) : 0;
                    const liftU = smoothstep(2500, 2680, p);
                    const ty = STAGE_Y + 0.1 + nodBob - 0.72 * liftU;
                    overlay += ocrTMarkup(STAGE_X, ty, T_SIZE, { scaleX: bump, scaleY: bump, color: colors.accent, bgColor: colors.bg });
                } else {
                    const dropU = clamp((p - 2680) / (3080 - 2680), 0, 1);
                    const [tx, ty, ang] = stow(body, face, [STAGE_X, STAGE_Y - 0.62, 0], dropU);
                    behind += ocrTMarkup(tx, ty, T_SIZE, { angle: ang, color: colors.accent, bgColor: colors.bg });
                }
            }

            // 2. Four chunky OCR scan corners snap in on Nook's trigger flick and release before the drop.
            if (p > 660 && p < 2720) {
                let cinch = 1;
                let cOp = 1;
                if (p < 850) {
                    const u = smoothstep(660, 850, p);
                    cinch = lerp(1.38, 1.0, u);
                    cOp = smoothstep(0, 0.45, u);
                } else if (p > 2480) {
                    const u = smoothstep(2480, 2720, p);
                    cinch = lerp(1.0, 1.32, u);
                    cOp = 1 - u;
                } else if (p > 1900 && p < 2180) {
                    cinch = 1 + 0.065 * Math.sin(((p - 1900) / 280) * Math.PI);
                }
                overlay += scanCornersMarkup(STAGE_X, STAGE_Y, 4.95 * cinch, 4.25 * cinch, 1.95, { color: colors.text, opacity: cOp });
            }

            // 3. Clean open-sky confirmation burst to the left of the frame once the T emerges.
            overlay += r.actionLines({
                lines: r.burstLines({ cx: 12.8, cy: 3.0, r0: 0.7, r1: 2.35, angles: [-155, -110, -205] }),
                elapsed: p, start: 1920, end: 2220, colors, opacity: 0.88, stagger: 18,
            });

            return { behind, overlay };
        },
    });
});
