'use strict';
(function (root, factory) {
    const node = typeof module !== 'undefined' && module.exports;
    const rig = node ? require('../rig.js') : root.NookRig;
    const ocr = node ? require('./families/ocr.js') : root.NookFamilies['ocr'];
    rig.defineAnim(factory(rig, ocr), root, node && module);
})(typeof globalThis !== 'undefined' ? globalThis : this, function (rig, ocr) {
    // OCR 3 — Fine-Print Magnifier:
    // A comically tiny photo (3.65) glides into open sky. Nook smoothly leans in with a clean
    // curious squint and perplexed blink, gets an "AHA!" idea perk, dips into its brow pocket
    // to hoist a crisp magnifying glass over the tiny photo (with generous bright glass margin
    // around the 1.53x enlarged photo so it never muddies into the rim), sweeps an unhurried
    // 1060ms scan bar across the glass into bold T, tucks the glass away as [ T ] pops proudly
    // with a joyful chuckle-rock, and pockets it.
    const {
        LOOP_START, ENTER_AT, SEAM_Y, SEAM_X, SEAM_FACE, SEAM_EYE, STAGE_X, STAGE_Y, CARD_SIZE,
        OCR_CORNERS_D, OCR_T_D, PHOTO_GLIDE, ocrCardMarkup, stow,
        clamp, lerp, smoothstep,
    } = ocr;
    const PERIOD = 5600;
    const LOOP_END = LOOP_START + PERIOD; // 6140
    const DURATION = LOOP_END + 880;      // 7020

    // Open-aperture magnifying glass sized for crisp readability from 148px down to 32px:
    // top at y=0.85 (>=0.85 tile margin), bottom at y=9.95 (clear of crouched brow), and inner
    // diameter 7.10 leaving generous bright glass margin around the 5.60 magnified photo on all
    // four sides and rounded corners so the photo never fuses into the dark circular rim.
    const LENS_Y = 5.40;
    const TINY_SIZE = 3.65;
    const MAG_SIZE = 5.60;
    const MAG_RATIO = MAG_SIZE / TINY_SIZE;
    const LENS_OUTER_R = 4.55;
    const LENS_INNER_R = 3.55;
    const HANDLE_HW = 0.64;
    const HANDLE_START = LENS_OUTER_R - 0.35;
    const HANDLE_END = 8.65;
    // Single CW-outer + CCW-inner + CW-handle path (nonzero fill rule): costs 1 SVG element.
    const MAG_FRAME_D = `M${LENS_OUTER_R} 0A${LENS_OUTER_R} ${LENS_OUTER_R} 0 1 1 ${-LENS_OUTER_R} 0`
        + `A${LENS_OUTER_R} ${LENS_OUTER_R} 0 1 1 ${LENS_OUTER_R} 0Z`
        + `M${LENS_INNER_R} 0A${LENS_INNER_R} ${LENS_INNER_R} 0 1 0 ${-LENS_INNER_R} 0`
        + `A${LENS_INNER_R} ${LENS_INNER_R} 0 1 0 ${LENS_INNER_R} 0Z`
        + `M${HANDLE_START} ${-HANDLE_HW}L${HANDLE_END} ${-HANDLE_HW}`
        + `A${HANDLE_HW} ${HANDLE_HW} 0 0 1 ${HANDLE_END} ${HANDLE_HW}`
        + `L${HANDLE_START} ${HANDLE_HW}Z`;

    // Cycle clock p in [0..5600ms], paced like ocr-scan and ocr-scan-tilt with zero whiplash:
    //   0..500:     comically tiny photo (3.65) glides cleanly into open sky
    //   500..1480:  smooth lean-in fine-print squint (clean folder, frown=0) -> blink -> lean closer
    //   1480..2680: "AHA!" perk -> pocket dip -> upward hoist of magnifying glass -> delighted savor
    //   2680..2840: subtle unified focus dip directly into scan launch
    //   2840..3900: unhurried 1060ms optical scan wipe across the glass into bold accent T
    //   3900..4760: glass tucks neatly behind brow as [ T ] pops proudly + happy chuckle-rock
    //   4760..5600: [ T ] drops cleanly behind brow -> juicy crescent catch squash & seam settle
    const CYCLE = ocr.splines({
        bodyY: [
            [0, 'hold', ...SEAM_Y],
            [185, 'snap', -1.88, -0.092],
            [500, 'out', -2.18, -0.120],
            [840, null, -1.86, -0.090],      // smooth curious lean-in toward tiny photo
            [1160, null, -1.84, -0.088],     // gentle settle during perplexed blink
            [1480, null, -1.78, -0.082],     // leans a tiny bit closer ("what is that?!")
            [1760, null, -2.06, -0.108],     // "AHA!" idea perk
            [1980, 'launch', -2.54, -0.162], // crisp pocket-reach dip
            [2160, null, -1.88, -0.092],     // upward hoist impulse as glass rises!
            [2380, 'out', -2.20, -0.124],    // comfortable delighted recoil as photo enlarges
            [2680, null, -2.22, -0.125],
            [2760, 'in', -2.42, -0.148],     // subtle unified focus dip
            [2850, 'out', -2.18, -0.122],    // fires scan bar!
            [3380, null, -2.30, -0.134],
            [3885, null, -2.38, -0.144],
            [4045, 'snap', -1.70, -0.072],   // proud "TA-DA!" pop as [ T ] emerges!
            [4235, null, -1.80, -0.082],
            [4390, 'in', -2.20, -0.124],     // happy satisfied chuckle dip
            [4530, 'snap', -1.88, -0.092],
            [4745, null, -1.96, -0.100],
            [4990, 'hit', -2.38, -0.144],    // contact catch!
            [5095, 'snap', -2.76, -0.184],   // juicy squash
            [5220, null, -2.70, -0.178],     // savors crescent grin
            [5385, 'out', -1.94, -0.098],    // buoyant rebound
            [PERIOD, 'hold', ...SEAM_Y],
        ],
        bodyX: [
            [0, 'hold', ...SEAM_X],
            [195, 'snap', -0.04, 0.44, 2.2],
            [505, 'out', -0.44, -0.08, -0.4],
            [840, null, 0.16, 0.98, 5.2],    // smooth organic lean toward tiny photo
            [1160, null, 0.18, 1.04, 5.5],
            [1480, null, 0.24, 1.14, 6.0],   // cranes slightly closer
            [1760, null, -0.34, -0.24, -1.4], // smooth "AHA!" straighten
            [1980, 'launch', -0.52, -0.44, -2.4], // pocket-reach coil left
            [2165, null, -0.10, 0.34, 1.8],  // upward-rightward hoist follow-through
            [2390, 'out', -0.54, -0.38, -2.2], // leans back amazed admiring magnified photo
            [2680, null, -0.48, -0.24, -1.4],
            [2760, 'in', -0.54, -0.36, -2.0], // unified subtle dip left
            [2850, 'out', -0.24, 0.36, 1.8],  // leans forward into confident scan
            [3360, null, -0.50, -0.18, -1.0],
            [3880, null, -0.22, 0.42, 2.0],
            [4055, 'snap', -0.58, -0.50, -3.2], // proud rock left
            [4245, null, -0.52, -0.42, -2.6],
            [4525, 'snap', -0.26, 0.38, 2.2],   // happy chuckle rock right
            [4740, 'out', -0.44, 0.04, 0.2],
            [5105, null, -0.48, -0.10, -0.6],
            [5400, 'out', -0.42, 0.14, 0.8],
            [PERIOD, 'hold', ...SEAM_X],
        ],
        face: [
            [0, 'hold', ...SEAM_FACE],
            [205, 'snap', 1.16, 0.24, 0.42, 0.58, 6.5, 0.22, 0],
            [520, 'out', 0.76, 0.12, 0.20, 0.38, 4.0, 0, 0],
            [855, null, 0.42, 0.28, -0.46, -0.06, -3.0, 0, 0],   // clean curious squint (frown=0!)
            [1175, null, 0.34, 0.30, -0.52, -0.10, -4.5, 0, 0],  // perplexed after blink
            [1490, null, 0.22, 0.32, -0.62, -0.14, -6.0, 0, 0],  // closer fine-print furrow
            [1770, null, 1.22, 0.08, 0.44, 0.74, 8.5, 0.26, 0],  // "AHA!" idea perk
            [1990, 'launch', 0.64, -0.14, 0.68, 0.48, 5.5, 0, 0], // opens brow pocket to reach glass
            [2175, null, 1.32, 0.16, 0.54, 0.94, 10.5, 0.48, 0], // hoists glass up!
            [2400, 'out', 1.36, -0.10, 0.34, 1.14, 13.0, 0.24, 0], // wide delighted "OH, BIG!" grin
            [2685, null, 1.24, -0.04, 0.28, 1.08, 12.0, 0, 0],
            [2765, 'in', 0.70, -0.06, -0.32, 0.72, 8.0, 0, 0],   // unified focus dip
            [2855, 'out', 1.06, 0.16, -0.28, 0.80, 9.0, 0.14, 0], // confident scan launch
            [3380, null, 0.98, 0.12, -0.24, 0.90, 10.0, 0, 0],
            [3895, null, 1.02, 0.16, -0.16, 1.02, 11.5, 0, 0],
            [4065, 'snap', 1.38, -0.10, 0.56, 1.22, 13.5, 0.64, 0], // proud beam + kick!
            [4260, null, 1.28, -0.04, 0.50, 1.18, 13.5, 0.22, 0],
            [4535, 'snap', 1.16, 0.12, 0.48, 1.18, 13.5, 0.20, 0],  // happy chuckle beat!
            [4755, 'snap', 1.04, 0.08, 0.84, 0.98, 11.0, 0.20, 0],  // brow opens wide for drop
            [5005, null, 0.66, -0.02, 0.08, 1.12, 12.5, 0, 0],
            [5110, 'snap', 0.22, -0.10, -0.14, 1.18, 13.5, 0, 0],   // big warm catch grin
            [5235, null, 0.30, -0.08, -0.10, 1.18, 13.5, 0, 0],
            [5405, 'out', 0.98, 0.08, 0.38, 0.94, 10.5, 0.14, 0],
            [PERIOD, 'hold', ...SEAM_FACE],
        ],
        eye: [
            [0, 'hold', ...SEAM_EYE],
            [180, 'snap', 4.54, 1.44, 1.02, -0.10, 0.95],
            [495, 'out', 4.30, 0.54, 1.08, -0.04, 0.97],
            // Expressive upward fine-print squint -> quick perplexed blink -> squint closer
            [835, null, 1.68, 0.46, 0.92, 0.14, 1.04],
            [990, null, 1.56, 0.50, 0.90, 0.16, 1.05],
            [1070, 'land', -0.50, 0.48, 0.82, 0.08, 1.08], // crisp perplexed blink!
            [1130, 'hold', -0.46, 0.48, 0.82, 0.08, 1.08],
            [1220, 'snap', 1.24, 0.42, 0.88, 0.18, 1.07],  // peers even closer at fine print
            [1480, null, 1.14, 0.56, 0.86, 0.20, 1.08],
            // "AHA!" bright wide eye -> brief pocket glance -> tracks hoisted magnifier -> delighted!
            [1755, null, 4.42, 0.30, 1.08, -0.06, 0.95],
            [1975, 'launch', 3.40, 0.20, 0.88, -0.04, 0.98],
            [2160, null, 4.46, 0.28, 1.16, -0.06, 0.95],
            [2380, 'out', 4.36, 0.26, 1.12, -0.06, 0.95],
            [2680, null, 4.28, 0.26, 1.08, -0.05, 0.95],
            [2760, 'in', 2.48, 0.20, 0.96, -0.02, 1.01],   // smooth focus dip
            // Reads line-by-line calmly through the magnifying glass
            [2845, 'out', 2.86, -0.40, 1.10, -0.10, 0.99],
            [3350, null, 2.76, 0.60, 0.84, 0.09, 1.00],
            [3535, null, 2.84, -0.32, 0.72, -0.08, 1.00],
            [3885, null, 2.94, 0.56, 0.54, 0.08, 0.99],
            // Wide proud pop -> warm happy chuckle crescent -> eager brow catch -> crescent squash
            [4045, 'snap', 4.38, 0.26, 1.12, -0.06, 0.95],
            [4245, null, 4.32, 0.26, 1.10, -0.06, 0.95],
            [4495, 'snap', -0.56, 0.24, 2.10, 0.05, 0.96], // warm happy chuckle crescent!
            [4605, null, -0.48, 0.24, 2.04, 0.04, 0.96],
            [4745, 'snap', 4.32, 0.26, 1.18, -0.04, 0.96], // eager look up at drop
            [4995, null, 2.20, 0.18, 1.46, -0.05, 0.97],
            [5105, 'snap', -1.00, 0.14, 2.20, -0.06, 0.96], // deep warm crescent catch!
            [5235, null, -0.92, 0.14, 2.14, -0.05, 0.96],
            [5395, 'out', 3.74, 0.62, 0.96, -0.05, 0.97],
            [PERIOD, 'hold', ...SEAM_EYE],
        ],
    });
    const END = ocr.ending(LOOP_END, DURATION);

    // Magnifying glass track: [lx, ly, handleDeg]. Launched upward directly by Nook's pocket hoist
    // at p=1975, glides cleanly onto the tiny photo with a gentle cushion at p=2350, holds steady
    // through the scan wipe, then tucks briskly back behind Nook's brow pocket as [ T ] pops.
    const GLASS_TRACK = rig.splineTrack([
        [1975, 'launch', 16.2, 16.4, 98],
        [2220, 'out', STAGE_X + 0.22, LENS_Y - 0.26, 120],
        [2350, 'hold', STAGE_X, LENS_Y, 116],
        [3900, 'hold', STAGE_X, LENS_Y, 116],
        [4010, null, 17.5, 13.0, 106],
        [4145, 'hold', 16.0, 18.2, 98],
    ]);

    const T_POP = rig.splineTrack([
        [3900, 'launch', STAGE_X, LENS_Y, 0, 1.0, 1.0],
        [4045, 'snap', STAGE_X - 0.16, STAGE_Y - 0.82, -4.0, 1.12, 1.12],
        [4220, 'out', STAGE_X + 0.08, STAGE_Y - 0.24, 1.5, 0.98, 0.98],
        [4410, null, STAGE_X, STAGE_Y - 0.34, -0.5, 1.01, 1.01],
        [4620, 'hold', STAGE_X, STAGE_Y - 0.30, 0, 1.0, 1.0],
        [4760, 'hold', STAGE_X, STAGE_Y - 0.85, 0, 1.0, 1.0],
    ]);

    // Crisp un-thickened XDS photo icon so the mountain and sun cutouts stay wide open at tiny
    // (3.65) and magnified (5.60) sizes.
    function crispPhotoMarkup(r, colors, { cx, cy, size, angle = 0 }) {
        return r.xdsIcon('photo', { cx, cy, size, angle, color: colors.text });
    }

    function glassFrameMarkup(colors, lx, ly, handleDeg) {
        const tr = `translate(${lx.toFixed(2)} ${ly.toFixed(2)}) rotate(${handleDeg.toFixed(2)})`;
        return `<path fill="${colors.text}" transform="${tr}" d="${MAG_FRAME_D}"/>`;
    }

    function glassBackingMarkup(colors, lx, ly) {
        const x = lx.toFixed(2);
        const y = ly.toFixed(2);
        const bgR = (LENS_OUTER_R - 0.10).toFixed(2);
        const tintR = LENS_INNER_R.toFixed(2);
        return `<circle cx="${x}" cy="${y}" r="${bgR}" fill="${colors.bg}"/>`
            + `<circle cx="${x}" cy="${y}" r="${tintR}" fill="${colors.accent}" opacity="0.10"/>`;
    }

    // Bold accent T (with smoothly emerging scan corners as the magnifying glass tucks away).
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

    // Circular chord clip paths splitting the lens aperture horizontally at beamY into top & bottom.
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
        description: 'A tiny photo glides in; Nook leans in with a curious squint and blink, hoists a magnifying glass from its brow pocket to enlarge the photo cleanly inside the lens, sweeps the scan bar across the glass into [ T ] with a happy chuckle-rock, and pockets it.',
        duration: DURATION,
        keyTimes: [0, 540, 1520, 2660, 3100, 3910, 4590, 5650, DURATION],
        loop: [LOOP_START, LOOP_END],
        marks: { scan: LOOP_START, done: LOOP_END },
        cycle: CYCLE,
        end: END,
        draw(p, { colors, rig: r, body, face, clipId }) {
            let behind = '';
            let overlay = '';

            if (p > ENTER_AT && p < 1975) {
                // Tiny photo glides in and waits while Nook leans in squinting closely.
                const [px, py, ang] = p < 500 ? PHOTO_GLIDE(p) : [STAGE_X, LENS_Y, 0];
                const tinyY = p < 500 ? py + (LENS_Y - STAGE_Y) * smoothstep(260, 500, p) : LENS_Y;
                behind += crispPhotoMarkup(r, colors, { cx: px, cy: tinyY, size: TINY_SIZE, angle: ang });
            } else if (p >= 1975 && p < 2840) {
                // Magnifying glass hoists cleanly from behind Nook's brow onto the tiny photo,
                // covering it with the opaque tinted glass disc and refracting the crisp 5.60
                // enlarged photo inside the circular aperture.
                const [lx, ly, handleDeg] = GLASS_TRACK(p);
                const lensId = clipId + '-ml';
                const magX = lx + MAG_RATIO * (STAGE_X - lx);
                const magY = ly + MAG_RATIO * (LENS_Y - ly);
                // Keep tiny photo behind the rising glass until the disc fully occludes it.
                if (p < 2340) {
                    behind += crispPhotoMarkup(r, colors, { cx: STAGE_X, cy: LENS_Y, size: TINY_SIZE });
                }
                behind += `<defs><clipPath id="${lensId}"><circle cx="${lx.toFixed(2)}" cy="${ly.toFixed(2)}" r="${LENS_INNER_R.toFixed(2)}"/></clipPath></defs>`
                    + glassBackingMarkup(colors, lx, ly)
                    + `<g clip-path="url(#${lensId})">${crispPhotoMarkup(r, colors, { cx: magX, cy: magY, size: MAG_SIZE })}</g>`
                    + glassFrameMarkup(colors, lx, ly, handleDeg);
            } else if (p >= 2840 && p < 3900) {
                // Unhurried 1060ms optical scan wipe across the circular glass: enlarged photo
                // stays below beamY while the bold accent T emerges cleanly above beamY.
                const u = smoothstep(0, 1, (p - 2840) / (3900 - 2840));
                const beamOp = smoothstep(0, 0.08, u) * (1 - smoothstep(0.92, 1, u));
                const beamY = lerp(LENS_Y - LENS_INNER_R - 0.25, LENS_Y + LENS_INNER_R + 0.25, u);
                const barHalf = LENS_OUTER_R + 0.65;
                const { topD, botD } = lensChordPaths(STAGE_X, LENS_Y, LENS_INNER_R, beamY);
                const topId = clipId + '-lt';
                const botId = clipId + '-lb';
                // Glass sits in clear open sky (no prop behind it), so a single accent-tint disc
                // over the tile bg matches glassBackingMarkup identically while keeping <=12 shapes.
                behind += '<defs>'
                    + `<clipPath id="${topId}"><path d="${topD}"/></clipPath>`
                    + `<clipPath id="${botId}"><path d="${botD}"/></clipPath>`
                    + '</defs>'
                    + `<circle cx="${STAGE_X.toFixed(2)}" cy="${LENS_Y.toFixed(2)}" r="${LENS_INNER_R.toFixed(2)}" fill="${colors.accent}" opacity="0.10"/>`
                    + `<g clip-path="url(#${botId})">${crispPhotoMarkup(r, colors, { cx: STAGE_X, cy: LENS_Y, size: MAG_SIZE })}</g>`
                    + `<g clip-path="url(#${topId})">${emergingCardMarkup(colors, { cx: STAGE_X, cy: LENS_Y, cornerOp: 0 })}</g>`
                    + glassFrameMarkup(colors, STAGE_X, LENS_Y, 116);
                if (beamOp > 0.01) {
                    overlay += `<line x1="${(STAGE_X - barHalf).toFixed(2)}" y1="${beamY.toFixed(2)}" x2="${(STAGE_X + barHalf).toFixed(2)}" y2="${beamY.toFixed(2)}" stroke="${colors.accent}" stroke-width="1.65" stroke-linecap="round"${rig.opacityAttr(beamOp)}/>`;
                }
            } else if (p >= 3900 && p < 5140) {
                // Magnifying glass tucks cleanly behind Nook's brow while [ T ] pops proudly in
                // open sky (corners bloom right as the glass drops clear) and then drops inside.
                if (p < 4145) {
                    const [lx, ly, handleDeg] = GLASS_TRACK(p);
                    behind += glassBackingMarkup(colors, lx, ly)
                        + glassFrameMarkup(colors, lx, ly, handleDeg);
                }
                if (p < 4760) {
                    const [cx, cy, ang, sx, sy] = T_POP(p);
                    const cornerOp = smoothstep(3995, 4080, p);
                    overlay += emergingCardMarkup(colors, { cx, cy, angle: ang, scaleX: sx, scaleY: sy, cornerOp });
                } else {
                    const dropU = clamp((p - 4760) / (5140 - 4760), 0, 1);
                    const [tx, ty, ang] = stow(body, face, [STAGE_X, STAGE_Y - 0.85, 0], dropU);
                    behind += ocrCardMarkup(colors, { cx: tx, cy: ty, size: CARD_SIZE, angle: ang });
                }
            }

            return { behind, overlay };
        },
    });
});
