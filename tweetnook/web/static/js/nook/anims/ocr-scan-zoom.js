'use strict';
(function (root, factory) {
    const node = typeof module !== 'undefined' && module.exports;
    const rig = node ? require('../rig.js') : root.NookRig;
    const ocr = node ? require('./families/ocr.js') : root.NookFamilies['ocr'];
    rig.defineAnim(factory(rig, ocr), root, node && module);
})(typeof globalThis !== 'undefined' ? globalThis : this, function (rig, ocr) {
    // OCR 3 — Fine-Print Magnifier:
    // A comically tiny photo (3.8) glides into open sky. Nook cranes forward into an unhurried
    // fine-print squint, then gets an idea and pulls a crisp magnifying glass up from behind its
    // brow right over the tiny photo. Real circular-lens refraction magnifies the photo 2x inside
    // the glass while Nook leans back wide-eyed ("AHA!"). The accent scan bar sweeps smoothly
    // across the magnified glass into the bold T, the glass tucks neatly back into Nook's pocket
    // as the completed [ T ] card pops proudly in open sky, and Nook pockets it.
    const {
        LOOP_START, ENTER_AT, SEAM_Y, SEAM_X, SEAM_FACE, SEAM_EYE, STAGE_X, STAGE_Y, CARD_SIZE,
        OCR_CORNERS_D, OCR_T_D, PHOTO_GLIDE, photoMarkup, ocrCardMarkup, stow,
        clamp, lerp, smoothstep,
    } = ocr;
    const PERIOD = 5680;
    const LOOP_END = LOOP_START + PERIOD; // 6220
    const DURATION = LOOP_END + 880;      // 7100

    // Lens geometry positioned cleanly in open sky (top y=0.60, bottom y=9.50 well above Nook's
    // crouched brow, right x=24.05 clear of the rx=7.5 corner, handle tucked behind brow).
    const LENS_Y = 5.05;
    const TINY_SIZE = 3.8;
    const MAG_SIZE = 7.2;
    const MAG_RATIO = MAG_SIZE / TINY_SIZE;
    const LENS_OUTER_R = 4.45;
    const LENS_SCALE = LENS_OUTER_R / 9.25;
    const LENS_INNER_R = 6.75 * LENS_SCALE; // 3.25 (6.50 clear aperture)

    // Cycle clock p in [0..5680ms], matching ocr-scan's calm beat rhythm:
    //   0..520:     comically tiny photo (3.8) glides smoothly into open sky
    //   520..1580:  brief register -> cranes close into an unhurried horizontal fine-print squint
    //   1580..2220: "AHA!" perk -> pulls magnifying glass up from brow pocket; lens magnifies photo 2x
    //   2220..2800: delighted wide-eyed savor of the magnified photo -> focus coil to fire scan bar
    //   2800..3860: unhurried 1060ms accent scan wipe right across the magnifying glass into bold T
    //   3860..4740: magnifying glass tucks back into pocket while [ T ] pops & hovers heroically
    //   4740..5680: [ T ] drops cleanly behind brow -> warm crescent catch squash & calm seam settle
    const CYCLE = ocr.splines({
        bodyY: [
            [0, 'hold', ...SEAM_Y],
            [185, 'snap', -1.88, -0.092],
            [500, 'out', -2.18, -0.120],
            [680, 'snap', -1.68, -0.070],    // cranes close to tiny photo!
            [1540, null, -1.62, -0.064],     // unhurried fine-print squint hold
            [1730, 'snap', -2.10, -0.112],   // "aha!" idea perk
            [1950, null, -2.32, -0.136],     // settles crouch as glass rises
            [2220, 'snap', -2.14, -0.118],   // delighted "OH, BIG!" reaction (keeps sky gap clear!)
            [2580, null, -2.18, -0.122],     // savors magnified view
            [2705, 'in', -2.52, -0.160],     // crisp focus coil for scan
            [2810, 'snap', -2.18, -0.122],   // fires scan bar!
            [3340, null, -2.30, -0.134],
            [3840, null, -2.36, -0.140],
            [3990, 'snap', -1.72, -0.074],   // proud pop as [ T ] emerges!
            [4380, null, -1.86, -0.090],     // lets the joy breathe
            [4720, null, -1.96, -0.100],
            [4970, 'hit', -2.38, -0.144],    // contact catch!
            [5075, 'snap', -2.76, -0.184],   // juicy squash
            [5200, null, -2.70, -0.178],     // savors crescent grin
            [5415, 'out', -1.92, -0.096],    // buoyant rebound
            [PERIOD, 'hold', ...SEAM_Y],
        ],
        bodyX: [
            [0, 'hold', ...SEAM_X],
            [195, 'snap', -0.04, 0.44, 2.2],
            [505, 'out', -0.44, -0.08, -0.5],
            [690, 'snap', 0.28, 1.44, 6.0],    // cranes forward-right toward tiny photo
            [1545, null, 0.34, 1.54, 6.4],
            [1740, 'snap', -0.26, -0.18, -1.0], // perks back with idea
            [2235, 'snap', -0.66, -0.56, -3.5], // leans back amazed as glass magnifies photo!
            [2590, null, -0.58, -0.44, -2.8],
            [2815, 'snap', -0.26, 0.34, 1.7],   // leans in to scan
            [3330, null, -0.50, -0.18, -1.0],
            [3840, null, -0.24, 0.38, 1.9],
            [4000, 'snap', -0.58, -0.46, -2.8], // proud joyful rock
            [4390, null, -0.46, -0.14, -0.8],
            [4725, 'out', -0.44, 0.06, 0.3],
            [5085, null, -0.48, -0.10, -0.5],
            [5430, 'out', -0.42, 0.14, 0.8],
            [PERIOD, 'hold', ...SEAM_X],
        ],
        face: [
            [0, 'hold', ...SEAM_FACE],
            [205, 'snap', 1.14, 0.24, 0.42, 0.56, 6, 0.20, 0],
            [520, 'out', 0.72, 0.12, 0.20, 0.34, 3.5, 0, 0],
            [705, 'snap', -0.18, 0.32, -0.90, -0.10, -3, 0, 0.46],  // deep fine-print squint!
            [1555, null, -0.26, 0.34, -0.94, -0.14, -4, 0, 0.54],
            [1755, 'snap', 1.24, 0.10, 0.46, 0.70, 8, 0.30, 0],     // "aha! magnifying glass!"
            [2245, 'snap', 1.42, -0.14, 0.34, 1.18, 13.5, 0.68, 0], // wide-eyed "NOW I see it!"
            [2600, null, 1.30, -0.08, 0.30, 1.14, 12.5, 0.14, 0],
            [2715, 'in', 0.32, -0.12, -0.46, 0.34, 3.5, 0, 0],
            [2825, 'snap', 1.06, 0.16, -0.28, 0.66, 7.5, 0.18, 0],  // beam fires!
            [3345, null, 0.98, 0.12, -0.24, 0.86, 9.5, 0, 0],
            [3855, null, 1.02, 0.16, -0.16, 1.00, 11, 0, 0],
            [4010, 'snap', 1.38, -0.08, 0.56, 1.22, 13.5, 0.62, 0], // delighted pop + foot kick!
            [4400, null, 1.24, 0.04, 0.50, 1.16, 13, 0.18, 0],
            [4735, 'snap', 1.04, 0.08, 0.84, 0.98, 11, 0.20, 0],    // brow opens wide for drop
            [4985, null, 0.66, -0.02, 0.08, 1.12, 12.5, 0, 0],
            [5090, 'snap', 0.22, -0.10, -0.14, 1.18, 13.5, 0, 0],   // big warm catch grin
            [5215, null, 0.30, -0.08, -0.10, 1.18, 13.5, 0, 0],
            [5435, 'out', 0.98, 0.08, 0.38, 0.94, 10.5, 0.16, 0],
            [PERIOD, 'hold', ...SEAM_FACE],
        ],
        eye: [
            [0, 'hold', ...SEAM_EYE],
            [180, 'snap', 4.52, 1.44, 1.00, -0.10, 0.95],
            [495, 'out', 4.30, 0.52, 1.06, -0.04, 0.97],
            // Tight horizontal slit straining back-and-forth across the tiny 3.8 photo
            [675, 'snap', 0.42, 0.26, 0.78, -0.05, 1.15],
            [1100, null, 0.38, 0.62, 0.76, 0.05, 1.17],
            [1535, null, 0.36, 0.28, 0.76, -0.05, 1.18],
            // Idea perk -> tracks the magnifying glass rising over the tiny photo
            [1735, 'snap', 4.18, 0.24, 1.00, -0.04, 0.96],
            // Wide delighted "AHA!" eye as the photo magnifies inside the lens!
            [2225, 'snap', 4.40, 0.26, 1.12, -0.06, 0.95],
            [2585, null, 4.34, 0.26, 1.08, -0.05, 0.95],
            [2700, 'in', 2.00, 0.32, 0.88, 0.06, 1.04],
            // Reads line-by-line calmly through the magnifying glass
            [2815, 'snap', 2.86, -0.40, 1.10, -0.10, 0.99],
            [3320, null, 2.76, 0.58, 0.84, 0.08, 1.00],
            [3510, null, 2.84, -0.32, 0.72, -0.08, 1.00],
            [3840, null, 2.94, 0.56, 0.54, 0.08, 0.99],
            // Wide proud pop -> eager brow catch -> warm crescent squash
            [3995, 'snap', 4.38, 0.26, 1.12, -0.06, 0.95],
            [4390, null, 4.32, 0.26, 1.08, -0.05, 0.95],
            [4720, 'snap', 4.32, 0.26, 1.18, -0.04, 0.96],
            [4975, null, 2.20, 0.18, 1.46, -0.05, 0.97],
            [5085, 'snap', -1.00, 0.14, 2.20, -0.06, 0.96],
            [5215, null, -0.92, 0.14, 2.14, -0.05, 0.96],
            [5430, 'out', 3.74, 0.62, 0.96, -0.05, 0.97],
            [PERIOD, 'hold', ...SEAM_EYE],
        ],
    });
    const END = ocr.ending(LOOP_END, DURATION);

    // Magnifying glass track: [lx, ly, rotDeg] where rotDeg=72 points the handle cleanly down-left
    // into Nook's brow pocket behind pocketMaskMarkup. Rises smoothly out of the pocket onto the
    // tiny photo, holds rock-steady through the optical scan wipe, then tucks neatly back inside.
    const GLASS_TRACK = rig.splineTrack([
        [1720, 'launch', 16.4, 16.2, 54],
        [2060, 'snap', STAGE_X + 0.35, LENS_Y - 0.35, 76],
        [2220, 'hold', STAGE_X, LENS_Y, 72],
        [3860, 'hold', STAGE_X, LENS_Y, 72],
        [3975, 'snap', 17.6, 12.6, 58],
        [4110, 'hold', 16.2, 17.2, 50],
    ]);

    const T_POP = rig.splineTrack([
        [3860, 'launch', STAGE_X, LENS_Y, 0, 1.0, 1.0],
        [4005, 'snap', STAGE_X - 0.16, STAGE_Y - 0.80, -4.0, 1.12, 1.12],
        [4185, 'out', STAGE_X + 0.08, STAGE_Y - 0.26, 1.4, 0.98, 0.98],
        [4560, 'hold', STAGE_X, STAGE_Y - 0.30, 0, 1.0, 1.0],
        [4740, 'hold', STAGE_X, STAGE_Y - 0.85, 0, 1.0, 1.0],
    ]);

    // Canonical XDS search magnifying glass path centered exactly on its lens circle (10.75, 10.75).
    function glassFrameMarkup(r, colors, lx, ly, rotDeg) {
        const d = r.XDS_ICONS.search.d;
        const tr = `translate(${lx.toFixed(2)} ${ly.toFixed(2)}) rotate(${rotDeg.toFixed(2)})`
            + ` scale(${LENS_SCALE.toFixed(4)}) translate(-10.75 -10.75)`;
        return `<path fill="${colors.text}" transform="${tr}" d="${d}"/>`;
    }

    // Magnified photo inside the lens (no backing needed since the lens interior circle is colors.bg).
    function magPhotoMarkup(r, colors, cx, cy) {
        return r.xdsIcon('photo', {
            cx, cy, size: MAG_SIZE, color: colors.text, thicken: 0.22,
        });
    }

    // Bold accent T (and optionally fading scan corners) so [ T ] emerges cleanly as glass drops.
    function emergingCardMarkup(colors, { cx, cy, angle = 0, scaleX = 1, scaleY = 1, cornerOp = 1 }) {
        const s = CARD_SIZE / 20;
        const sx = s * scaleX;
        const sy = s * scaleY;
        const tr = rig.placeAt(cx, cy, angle)
            + ` scale(${sx.toFixed(4)} ${sy.toFixed(4)}) translate(-12.00 -12.00)`;
        const cornerSw = (0.24 / s).toFixed(2);
        const tSw = (0.36 / s).toFixed(2);
        const corners = cornerOp > 0.01
            ? `<path fill="${colors.text}" stroke="${colors.text}" stroke-width="${cornerSw}" stroke-linejoin="round" stroke-linecap="round"${rig.opacityAttr(cornerOp)} d="${OCR_CORNERS_D}"/>`
            : '';
        return `<g transform="${tr}">`
            + corners
            + `<path fill="${colors.accent}" stroke="${colors.accent}" stroke-width="${tSw}" stroke-linejoin="round" stroke-linecap="round" d="${OCR_T_D}"/>`
            + '</g>';
    }

    // Circular chord clip paths splitting the lens circle horizontally at beamY into top & bottom.
    function lensChordPaths(cx, cy, r, beamY) {
        const dy = clamp(beamY - cy, -r + 0.02, r - 0.02);
        const dx = Math.sqrt(Math.max(0.0001, r * r - dy * dy));
        const xL = (cx - dx).toFixed(2);
        const xR = (cx + dx).toFixed(2);
        const yB = (cy + dy).toFixed(2);
        const rr = r.toFixed(2);
        const topLarge = dy > 0 ? 1 : 0;
        const botLarge = dy < 0 ? 1 : 0;
        return {
            topD: `M${xL} ${yB}A${rr} ${rr} 0 ${topLarge} 1 ${xR} ${yB}Z`,
            botD: `M${xR} ${yB}A${rr} ${rr} 0 ${botLarge} 1 ${xL} ${yB}Z`,
        };
    }

    return ocr.loopAnim({
        id: 'ocr-scan-zoom',
        family: 'OCR',
        variant: 'Fine-Print Magnifier',
        order: 262,
        description: 'A comically tiny photo glides in; Nook squints close, pulls a magnifying glass from its brow pocket to magnify the photo 2x inside the lens, sweeps the scan bar across the glass into [ T ], and pockets it.',
        duration: DURATION,
        keyTimes: [0, 540, 1520, 2680, 3860, 4560, 5620, 6220, DURATION],
        loop: [LOOP_START, LOOP_END],
        marks: { scan: LOOP_START, done: LOOP_END },
        cycle: CYCLE,
        end: END,
        draw(p, { colors, rig: r, body, face, clipId }) {
            let behind = '';
            let overlay = '';

            if (p > ENTER_AT && p < 1720) {
                // Tiny photo glides in and waits while Nook leans in squinting closely.
                const [px, py, ang] = p < 500 ? PHOTO_GLIDE(p) : [STAGE_X, LENS_Y, 0];
                const tinyY = p < 500 ? py + (LENS_Y - STAGE_Y) * smoothstep(260, 500, p) : LENS_Y;
                overlay += photoMarkup(r, colors, { cx: px, cy: tinyY, size: TINY_SIZE, angle: ang });
            } else if (p >= 1720 && p < 2800) {
                // Magnifying glass rises smoothly from behind Nook's brow onto the tiny photo,
                // optically magnifying the portion under the circular lens 2x in real time.
                const [lx, ly, rot] = GLASS_TRACK(p);
                const lensId = clipId + '-ml';
                // Real lens refraction: virtual image sits at lens + M * (object - lens).
                const magX = lx + MAG_RATIO * (STAGE_X - lx);
                const magY = ly + MAG_RATIO * (LENS_Y - ly);
                // Once centered over the tiny photo (p >= 2200), the lens covers it completely.
                if (p < 2200) {
                    behind += photoMarkup(r, colors, { cx: STAGE_X, cy: LENS_Y, size: TINY_SIZE });
                }
                behind += `<defs><clipPath id="${lensId}"><circle cx="${lx.toFixed(2)}" cy="${ly.toFixed(2)}" r="${LENS_INNER_R.toFixed(2)}"/></clipPath></defs>`
                    + `<circle cx="${lx.toFixed(2)}" cy="${ly.toFixed(2)}" r="${(LENS_OUTER_R - 0.1).toFixed(2)}" fill="${colors.bg}"/>`
                    + `<g clip-path="url(#${lensId})">${magPhotoMarkup(r, colors, magX, magY)}</g>`
                    + glassFrameMarkup(r, colors, lx, ly, rot);
            } else if (p >= 2800 && p < 3860) {
                // Unhurried 1060ms optical scan wipe right across the magnifying glass: magnified
                // photo stays below beamY while the bold accent T emerges cleanly above beamY.
                const u = smoothstep(0, 1, (p - 2800) / (3860 - 2800));
                const beamOp = smoothstep(0, 0.08, u) * (1 - smoothstep(0.92, 1, u));
                const beamY = lerp(LENS_Y - LENS_INNER_R - 0.25, LENS_Y + LENS_INNER_R + 0.25, u);
                const barHalf = CARD_SIZE * 0.5 + 0.85;
                const { topD, botD } = lensChordPaths(STAGE_X, LENS_Y, LENS_INNER_R, beamY);
                const topId = clipId + '-lt';
                const botId = clipId + '-lb';
                behind += '<defs>'
                    + `<clipPath id="${topId}"><path d="${topD}"/></clipPath>`
                    + `<clipPath id="${botId}"><path d="${botD}"/></clipPath>`
                    + '</defs>'
                    + `<circle cx="${STAGE_X.toFixed(2)}" cy="${LENS_Y.toFixed(2)}" r="${(LENS_OUTER_R - 0.1).toFixed(2)}" fill="${colors.bg}"/>`
                    + `<g clip-path="url(#${botId})">${magPhotoMarkup(r, colors, STAGE_X, LENS_Y)}</g>`
                    + `<g clip-path="url(#${topId})">${emergingCardMarkup(colors, { cx: STAGE_X, cy: LENS_Y, cornerOp: 0 })}</g>`
                    + glassFrameMarkup(r, colors, STAGE_X, LENS_Y, 72);
                if (beamOp > 0.01) {
                    overlay += `<line x1="${(STAGE_X - barHalf).toFixed(2)}" y1="${beamY.toFixed(2)}" x2="${(STAGE_X + barHalf).toFixed(2)}" y2="${beamY.toFixed(2)}" stroke="${colors.accent}" stroke-width="1.65" stroke-linecap="round"${rig.opacityAttr(beamOp)}/>`;
                }
            } else if (p >= 3860 && p < 5120) {
                // Magnifying glass tucks cleanly back behind Nook's brow while the full [ T ] pops
                // proudly in open sky and then drops into Nook's pocket.
                if (p < 4110) {
                    const [lx, ly, rot] = GLASS_TRACK(p);
                    behind += `<circle cx="${lx.toFixed(2)}" cy="${ly.toFixed(2)}" r="${(LENS_OUTER_R - 0.1).toFixed(2)}" fill="${colors.bg}"/>`
                        + glassFrameMarkup(r, colors, lx, ly, rot);
                }
                if (p < 4740) {
                    const [cx, cy, ang, sx, sy] = T_POP(p);
                    const cornerOp = smoothstep(3995, 4125, p);
                    overlay += emergingCardMarkup(colors, { cx, cy, angle: ang, scaleX: sx, scaleY: sy, cornerOp });
                } else {
                    const dropU = clamp((p - 4740) / (5120 - 4740), 0, 1);
                    const [tx, ty, ang] = stow(body, face, [STAGE_X, STAGE_Y - 0.85, 0], dropU);
                    behind += ocrCardMarkup(colors, { cx: tx, cy: ty, size: CARD_SIZE, angle: ang });
                }
            }

            return { behind, overlay };
        },
    });
});
