'use strict';
(function (root, factory) {
    const node = typeof module !== 'undefined' && module.exports;
    const rig = node ? require('../rig.js') : root.NookRig;
    const ocr = node ? require('./families/ocr.js') : root.NookFamilies['ocr'];
    rig.defineAnim(factory(rig, ocr), root, node && module);
})(typeof globalThis !== 'undefined' ? globalThis : this, function (rig, ocr) {
    // OCR 4 — Blank Photo (Tilt, Aggressive Shake, Retry & Toss):
    // Paced like ocr-scan with clean folder silhouettes (frown=0) and smooth character acting:
    // a scenic photo glides in, Nook runs a full unhurried scan and gets nothing, smoothly tilts
    // its head in confusion with a puzzled blink, braces low to give the photo an aggressive
    // rapid back-and-forth shake (framed by flashing curved comic shake lines), pauses hopefully
    // for a second full scan (still nothing!), drops into a dry deadpan slump, and cheerfully
    // tosses the blank photo cleanly out the right wall.
    const {
        LOOP_START, ENTER_AT, SEAM_Y, SEAM_X, SEAM_FACE, SEAM_EYE, ENTER_X, STAGE_X, STAGE_Y, CARD_SIZE,
        PHOTO_GLIDE, photoMarkup, scanWipeMarkup,
        clamp, lerp, smoothstep, EASING,
    } = ocr;
    const PERIOD = 7200;
    const LOOP_END = LOOP_START + PERIOD; // 7740
    const DURATION = LOOP_END + 880;      // 8620

    // Cycle clock p in [0..7200ms], matched to ocr-scan's velocity & beat phrasing:
    //   0..500:     scenic photo glides cleanly in; Nook snaps eagerly to meet it
    //   500..880:   register beat -> anticipation coil -> fires Scan #1 (mirrors ocr-scan)
    //   880..1940:  unhurried 1060ms Scan #1 sweeps top-to-bottom -> zero text!
    //   1940..3120: brief double-take -> smooth confused head-tilt (-9.8°..-10.4°) + puzzled blink
    //   3120..4260: braced focus crouch -> aggressive 8-whip photo-focused shake + curved (( ))
    //               back-and-forth comic lines (Nook stays planted, eyes darting with the photo)
    //   4260..4520: hopeful brighten -> unified 4-track pre-scan dip into Retry Scan #2
    //   4520..5540: unhurried 1020ms hopeful Retry Scan #2 -> STILL nothing!
    //   5540..6260: smooth dry deadpan slump (clean folder silhouette, frown=0)
    //   6260..6920: deliberate wind-up -> cheerful toss cleanly through flat right wall
    //   6920..7200: calm glide back to exact seam hold
    const CYCLE = ocr.splines({
        bodyY: [
            [0, 'hold', ...SEAM_Y],
            [185, 'snap', -1.86, -0.090],    // reactive eager perk (matches ocr-scan)
            [500, 'out', -2.18, -0.120],
            [745, 'in', -2.62, -0.172],      // crisp anticipation coil
            [875, 'snap', -2.14, -0.118],    // Scan #1 starts
            [1420, null, -2.30, -0.134],
            [1930, null, -2.36, -0.140],
            [2100, null, -2.32, -0.136],     // "...wait, nothing?" beat
            [2390, null, -2.14, -0.118],     // smooth organic confused head-tilt
            [3110, null, -2.20, -0.124],     // unhurried puzzled hold
            // Grounded, braced crouch focused straight up on the vigorously shaking photo
            [3320, null, -2.48, -0.156],
            [3545, null, -2.42, -0.150],
            [3785, null, -2.48, -0.156],
            [4020, null, -2.42, -0.150],
            [4240, 'out', -2.18, -0.122],    // hopeful brighten after shake!
            [4415, 'in', -2.42, -0.148],     // unified subtle dip for Retry Scan #2
            [4515, 'out', -2.18, -0.122],    // fires Retry Scan #2!
            [5030, null, -2.30, -0.134],
            [5530, null, -2.36, -0.140],
            // Still nothing! Smooth dry deadpan deflate hold -> deliberate coil -> cheeky toss!
            [5810, null, -2.54, -0.164],
            [6240, null, -2.60, -0.170],     // lets deadpan exasperation land cleanly
            [6425, 'launch', -2.66, -0.176], // deliberate toss wind-up
            [6645, null, -1.94, -0.098],     // cheeky toss flick off-right!
            [6915, 'out', -2.12, -0.114],    // watches it sail away
            [PERIOD, 'hold', ...SEAM_Y],
        ],
        bodyX: [
            [0, 'hold', ...SEAM_X],
            [195, 'snap', -0.02, 0.46, 2.3],
            [505, 'out', -0.44, -0.08, -0.4],
            [750, 'in', -0.62, -0.52, -2.8],
            [880, 'snap', -0.22, 0.44, 2.2],
            [1400, null, -0.48, -0.18, -1.0],
            [1930, null, -0.28, 0.30, 1.5],
            [2100, null, -0.32, 0.20, 1.0],
            // Smooth charming sideways head-tilt! (generous tile margin on left)
            [2390, null, -0.46, -0.78, -9.8],
            [3110, null, -0.50, -0.82, -10.2],
            // Grounded, braced stance with subtle focused micro-tension (keeps focus on photo!)
            [3315, null, -0.48, -0.20, -1.4],
            [3510, null, -0.54, -0.28, -1.6],
            [3700, null, -0.36, 0.14, 1.0],
            [3890, null, -0.54, -0.26, -1.5],
            [4070, null, -0.38, 0.10, 0.8],
            [4240, 'out', -0.42, 0.04, 0.2],
            // Unified subtle pre-scan dip left -> leans forward into Retry Scan #2
            [4415, 'in', -0.52, -0.30, -1.6],
            [4515, 'out', -0.24, 0.36, 1.8],
            [5030, null, -0.48, -0.16, -0.9],
            [5530, null, -0.26, 0.32, 1.6],
            // Dry deadpan slump -> smooth wind-up left -> cheerful toss follow-through right!
            [5810, null, -0.56, -0.54, -4.2],
            [6240, null, -0.60, -0.58, -4.6],
            [6425, 'launch', -0.64, -0.68, -5.4],
            [6650, null, -0.10, 0.62, 4.0],
            [6920, 'out', -0.36, 0.14, 0.8],
            [PERIOD, 'hold', ...SEAM_X],
        ],
        face: [
            [0, 'hold', ...SEAM_FACE],
            [205, 'snap', 1.18, 0.26, 0.44, 0.62, 7, 0.26, 0],
            [520, 'out', 0.82, 0.14, 0.24, 0.50, 5.5, 0, 0],
            [760, 'in', 0.18, -0.16, -0.54, 0.16, 1, 0, 0],
            [895, 'snap', 1.10, 0.20, -0.32, 0.36, 4, 0.22, 0],
            [1440, null, 0.98, 0.12, -0.24, 0.54, 6, 0, 0],
            [1940, null, 0.92, 0.14, -0.16, 0.44, 4.5, 0, 0],
            [2110, null, 0.88, 0.08, 0.04, 0.14, 1.0, 0, 0],
            // Confused head-tilt: alert curious ear, raised quizzical brow, clean folder (frown=0!)
            [2405, null, 1.10, -0.20, 0.26, -0.10, -3.5, 0, 0],
            [3115, null, 1.00, -0.22, 0.20, -0.14, -4.5, 0, 0],
            // Determined braced grit while rattling the photo aggressively!
            [3330, null, 0.50, -0.10, -0.44, -0.12, -3.0, 0, 0],
            [3675, null, 0.56, -0.14, -0.50, -0.14, -3.5, 0.14, 0],
            [4025, null, 0.48, 0.10, -0.46, -0.12, -3.0, 0.10, 0],
            // Hopeful brighten & Retry Scan #2!
            [4250, 'out', 1.10, 0.16, 0.26, 0.60, 6.8, 0, 0],
            [4420, 'in', 0.66, -0.06, -0.34, 0.42, 4.5, 0, 0],
            [4525, 'out', 1.04, 0.16, -0.26, 0.60, 6.8, 0.14, 0],
            [5040, null, 0.96, 0.14, -0.22, 0.56, 6.2, 0, 0],
            [5535, null, 0.90, 0.14, -0.20, 0.44, 4.8, 0, 0],
            // Still nothing! Dry deadpan slump (clean folder silhouette, frown=0!) -> cheeky toss!
            [5820, null, 0.06, -0.16, -0.52, -0.22, -7.5, 0, 0],
            [6250, null, 0.02, -0.18, -0.56, -0.24, -8.2, 0, 0],
            [6435, 'launch', 0.16, -0.22, -0.42, -0.06, -2.0, 0, 0],
            [6660, null, 1.22, 0.26, 0.46, 0.80, 9.2, 0.64, 0], // "welp, bye!"
            [6930, 'out', 0.86, 0.12, 0.24, 0.66, 7.2, 0, 0],
            [PERIOD, 'hold', ...SEAM_FACE],
        ],
        eye: [
            [0, 'hold', ...SEAM_EYE],
            [180, 'snap', 4.54, 1.48, 1.02, -0.10, 0.95],
            [495, 'out', 4.34, 0.54, 1.08, -0.04, 0.97],
            [740, 'in', 1.78, 0.36, 0.86, 0.08, 1.05],
            [875, 'snap', 2.86, -0.44, 1.12, -0.10, 0.99], // Scan #1 line 1
            [1380, null, 2.74, 0.60, 0.84, 0.10, 1.00],
            [1580, null, 2.82, -0.32, 0.72, -0.08, 1.00],  // Scan #1 line 2
            [1930, null, 2.94, 0.48, 0.56, 0.06, 0.99],
            [2100, null, 4.18, 0.30, 0.92, -0.04, 0.97],   // brief double-take
            // Smooth confused wide head-tilt + crisp quizzical blink!
            [2385, null, 4.38, -0.26, 0.92, -0.34, 0.96],
            [2525, null, 4.34, -0.26, 0.90, -0.34, 0.96],
            [2605, 'land', -0.56, -0.20, 0.78, -0.16, 1.06],
            [2685, 'hold', -0.52, -0.20, 0.78, -0.16, 1.06],
            [2795, 'snap', 4.32, -0.24, 0.90, -0.34, 0.96],
            [3110, null, 4.24, -0.24, 0.88, -0.34, 0.96],
            // Intense upward focused squint darting left <-> right with the aggressive photo shake!
            [3310, null, 2.18, -0.20, 0.96, -0.10, 1.02],
            [3400, null, 2.02, -0.70, 0.98, -0.20, 1.03],
            [3495, null, 2.00, 0.80, 0.98, 0.20, 1.03],
            [3590, null, 1.96, -0.76, 0.98, -0.22, 1.03],
            [3685, null, 1.96, 0.82, 0.98, 0.22, 1.03],
            [3780, null, 1.96, -0.76, 0.98, -0.22, 1.03],
            [3875, null, 1.98, 0.80, 0.98, 0.20, 1.03],
            [3970, null, 2.02, -0.66, 0.98, -0.18, 1.03],
            [4060, null, 2.08, 0.68, 0.98, 0.16, 1.03],
            // Bright hopeful pause -> unified focus dip -> Retry Scan #2!
            [4240, 'out', 4.34, 0.30, 1.12, -0.04, 0.96],
            [4415, 'in', 2.46, 0.22, 0.96, -0.02, 1.01],
            [4515, 'out', 2.88, -0.36, 1.08, -0.08, 0.99],
            [5030, null, 2.80, 0.56, 0.82, 0.08, 1.00],
            [5530, null, 2.92, 0.46, 0.56, 0.06, 0.99],
            // Still nothing! Dry deadpan half-lidded stare -> watches tossed photo sail off-right!
            [5805, null, 1.50, 0.34, 0.82, -0.16, 1.03],
            [6240, null, 1.44, 0.34, 0.80, -0.16, 1.03],
            [6425, 'launch', 2.46, 0.18, 0.86, -0.12, 1.01],
            [6645, null, 4.24, 0.90, 0.94, -0.06, 0.96],
            [6915, 'out', 4.10, 1.08, 0.86, -0.05, 0.97],
            [PERIOD, 'hold', ...SEAM_EYE],
        ],
    });
    const END = ocr.ending(LOOP_END, DURATION, { calm: true });

    // Aggressive 8-whip photo-focused shake (3240..4230ms): centered at (18.0, 5.45) so all 8
    // rapid whips (5.2-unit throw, +-27 deg, subtle motion stretch) and their mirror-symmetric
    // (( )) back-and-forth arcs clear Nook's ear, brow, and the tile's rounded corners cleanly.
    const PHOTO_SHAKE = rig.splineTrack([
        [3240, 'hold', STAGE_X, STAGE_Y, 0, 1.00, 1.00],
        [3315, 'in', 18.6, 5.38, -7, 0.98, 1.02],
        [3395, 'snap', 15.6, 5.45, -25, 1.08, 0.93],
        [3490, 'snap', 20.5, 5.40, 26, 1.09, 0.92],
        [3585, 'snap', 15.4, 5.42, -27, 1.09, 0.92],
        [3680, 'snap', 20.6, 5.38, 27, 1.09, 0.92],
        [3775, 'snap', 15.4, 5.42, -27, 1.09, 0.92],
        [3870, 'snap', 20.5, 5.40, 25, 1.08, 0.93],
        [3965, 'snap', 15.8, 5.45, -23, 1.07, 0.94],
        [4055, 'snap', 20.2, 5.42, 19, 1.05, 0.96],
        [4145, 'out', 19.0, 5.08, -4, 0.99, 1.01],
        [4230, 'hold', STAGE_X, STAGE_Y, 0, 1.00, 1.00],
    ]);

    // Eight staggered curved comic shake-bracket pulses alternating left (( <-> right )) on each
    // whip reversal; slight overlap leaves a crisp fading trail on the opposite side during peak
    // rattle so the back-and-forth vibration reads unmistakably both live and in stills.
    const SHAKE_PULSES = [
        { side: -1, start: 3345, end: 3525 },
        { side: 1, start: 3440, end: 3620 },
        { side: -1, start: 3535, end: 3715 },
        { side: 1, start: 3630, end: 3810 },
        { side: -1, start: 3725, end: 3905 },
        { side: 1, start: 3820, end: 4000 },
        { side: -1, start: 3915, end: 4095 },
        { side: 1, start: 4005, end: 4155 },
    ];
    // Mirror-symmetric inner & outer curved shake arcs around x=18.0, separated 2.45+ units
    // center-to-center so both arcs keep crisp daylight between them down to 32px.
    const SHAKE_ARCS = {
        '-1': [
            [[10.6, 2.2], [8.9, 4.6], [10.2, 7.0]],
            [[8.1, 3.4], [6.5, 5.2], [7.7, 7.0]],
        ],
        '1': [
            [[25.4, 2.2], [27.1, 4.6], [25.8, 7.0]],
            [[27.9, 3.4], [29.5, 5.2], [28.3, 7.0]],
        ],
    };

    function qSub(p0, p1, p2, t0, t1, dx) {
        const at = t => {
            const mt = 1 - t;
            return [
                mt * mt * p0[0] + 2 * mt * t * p1[0] + t * t * p2[0] + dx,
                mt * mt * p0[1] + 2 * mt * t * p1[1] + t * t * p2[1],
            ];
        };
        const a = at(t0);
        const b = at(t1);
        // Control point for sub-arc [t0, t1] of a quadratic Bezier via blossom formula.
        const mid = (t0 + t1) * 0.5;
        const m = at(mid);
        const cx = 2 * m[0] - 0.5 * (a[0] + b[0]);
        const cy = 2 * m[1] - 0.5 * (a[1] + b[1]);
        return `M${rig.pt(a[0], a[1])}Q${rig.pt(cx, cy)} ${rig.pt(b[0], b[1])}`;
    }

    function shakeLinesMarkup(p, colors) {
        let out = '';
        for (let i = 0; i < SHAKE_PULSES.length; i++) {
            const { side, start, end } = SHAKE_PULSES[i];
            if (p <= start || p >= end) continue;
            const arcs = SHAKE_ARCS[side];
            const u = (p - start) / (end - start);
            const life = end - start - 18;
            const segs = [];
            for (let j = 0; j < arcs.length; j++) {
                const v = (p - start - 18 * j) / life;
                if (v <= 0 || v >= 1) continue;
                const open = EASING.out(clamp(v / 0.26, 0, 1));
                const close = EASING.in(clamp((v - 0.56) / 0.44, 0, 1));
                const span = open * (1 - close);
                if (span < 0.08) continue;
                const half = 0.5 * span;
                // Outer arc fans slightly farther outward than inner so the pair never crowds.
                const kick = side * (0.24 + 0.16 * j) * EASING.out(clamp(u / 0.55, 0, 1));
                const [p0, p1, p2] = arcs[j];
                segs.push(qSub(p0, p1, p2, 0.5 - half, 0.5 + half, kick));
            }
            if (!segs.length) continue;
            const op = 0.94 * smoothstep(0, 0.14, u) * (1 - smoothstep(0.54, 1, u));
            if (op <= 0.02) continue;
            out += `<path fill="none" stroke="${colors.accent}" stroke-width="1.35" stroke-linecap="round"${rig.opacityAttr(op)} d="${segs.join('')}"/>`;
        }
        return out;
    }

    // Cheeky tumbling toss cleanly through the flat vertical right wall (clearing both Nook's
    // crouched brow and the tile's top-right rx=7.5 rounded corner).
    const PHOTO_TOSS = rig.splineTrack([
        [6340, 'hold', STAGE_X, STAGE_Y, 0],
        [6435, 'in', 18.7, 5.45, -11],  // crisp wind-up dip
        [6585, 'snap', 24.4, 6.45, 24], // launched right-outward, below the rx=7.5 corner arc
        [6740, null, 31.8, 10.1, 60],   // crosses the flat vertical right wall cleanly
        [6895, 'hold', ENTER_X, 12.6, 94],
    ]);

    return ocr.loopAnim({
        id: 'ocr-scan-blank',
        family: 'OCR',
        variant: 'Blank Photo (Shake, Retry & Toss)',
        order: 263,
        description: 'Nook scans a scenic photo and finds zero text, tilts its head in confusion, braces low to shake the photo aggressively back and forth with comic shake lines, retries scanning with no luck, and cheerfully tosses it aside.',
        duration: DURATION,
        keyTimes: [0, 540, 1950, 2940, 4220, 5560, 6460, 7740, DURATION],
        loop: [LOOP_START, LOOP_END],
        marks: { scan: LOOP_START, done: LOOP_END },
        cycle: CYCLE,
        end: END,
        draw(p, { colors, rig: r, clipId }) {
            let overlay = '';

            if (p > ENTER_AT && p < 880) {
                const [px, py, ang] = p < 500 ? PHOTO_GLIDE(p) : [STAGE_X, STAGE_Y, 0];
                overlay += photoMarkup(r, colors, { cx: px, cy: py, size: CARD_SIZE, angle: ang });
            } else if (p >= 880 && p < 1940) {
                // Scan #1 -> leaves photo unchanged!
                const u = smoothstep(0, 1, (p - 880) / (1940 - 880));
                const beamOp = smoothstep(0, 0.08, u) * (1 - smoothstep(0.92, 1, u));
                overlay += scanWipeMarkup({
                    clipId, cx: STAGE_X, cy: STAGE_Y, size: CARD_SIZE,
                    beamFrac: u, beamOp, blank: true, colors, rig: r,
                });
            } else if (p >= 1940 && p < 4520) {
                // Confused head-tilt hold, aggressive 8-whip photo shake, then hopeful settle!
                if (p >= 3240 && p <= 4230) {
                    const [px, py, ang, sx, sy] = PHOTO_SHAKE(p);
                    overlay += photoMarkup(r, colors, {
                        cx: px, cy: py, size: CARD_SIZE, angle: ang, scaleX: sx, scaleY: sy,
                    });
                    overlay += shakeLinesMarkup(p, colors);
                } else {
                    overlay += photoMarkup(r, colors, { cx: STAGE_X, cy: STAGE_Y, size: CARD_SIZE });
                }
            } else if (p >= 4520 && p < 5540) {
                // Hopeful Retry Scan #2 -> still unchanged!
                const u = smoothstep(0, 1, (p - 4520) / (5540 - 4520));
                const beamOp = smoothstep(0, 0.08, u) * (1 - smoothstep(0.92, 1, u));
                overlay += scanWipeMarkup({
                    clipId, cx: STAGE_X, cy: STAGE_Y, size: CARD_SIZE,
                    beamFrac: u, beamOp, blank: true, colors, rig: r,
                });
            } else if (p >= 5540 && p < 6895) {
                // Dry deadpan slump, then cheeky tumbling toss cleanly out the right wall!
                const [px, py, ang] = p < 6340 ? [STAGE_X, STAGE_Y, 0] : PHOTO_TOSS(p);
                overlay += photoMarkup(r, colors, { cx: px, cy: py, size: CARD_SIZE, angle: ang });
            }

            // Crisp toss streaks in the open sky the blank photo just left.
            if (p > 6495 && p < 6795) {
                const streaks = r.streakLines({
                    points: [[19.2, 4.1, 1.0], [20.1, 6.4, 0.80]],
                    angle: -108,
                    length: 3.8,
                });
                overlay += r.actionLines({
                    lines: streaks, elapsed: p, start: 6495, end: 6795, colors, opacity: 0.88, stagger: 18,
                });
            }

            return { behind: '', overlay };
        },
    });
});
