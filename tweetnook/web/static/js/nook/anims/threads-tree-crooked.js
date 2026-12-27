'use strict';
(function (root, factory) {
    const node = typeof module !== 'undefined' && module.exports;
    const rig = node ? require('../rig.js') : root.NookRig;
    const tree = node ? require('./families/threads.js') : root.NookFamilies['threads'];
    rig.defineAnim(factory(rig, tree), root, node && module);
})(typeof globalThis !== 'undefined' ? globalThis : this, function (rig, tree) {
    // Reply Tree 2 — Crooked Side-Branch:
    // A post glides into open sky and Nook brow-pings it cleanly to the upper-left root. Reply 1
    // blooms level along the upper trunk, then the lower branch sprouts visibly drooping with an
    // askew (+32 deg) reply bubble. Nook cocks its head with a perplexed blink and wry squint,
    // coils left and springs up to brow-bonk the drooping bubble dead-level, beams smugly, zips
    // the branches cleanly back in, and stows all three pieces.
    const {
        LOOP_START, ENTER_AT, ENTER_X, STAGE_SIZE,
        SEAM_Y, SEAM_X, SEAM_FACE, SEAM_EYE,
        postMarkup, replyMarkup, lerpPt, quadSplit, spineMarkup, stowPoint,
        clamp, lerp, EASING, pt,
    } = tree;
    const PERIOD = 6000;
    const LOOP_END = LOOP_START + PERIOD; // 6540
    const DURATION = LOOP_END + 880;      // 7420

    // Refined orthogonal-elbow Reply Tree coordinates matching threads-tree when level:
    //   [post] ────────── (reply1, accent)
    //   (9.6, 3.35)  │    (19.6, 3.35)
    //                ╰──────────── (reply2, accent)  <- droops to (25.5, 8.95, +32 deg) pre-bonk!
    //                              (26.2, 7.25)
    const POST_ROOT = [9.6, 3.35];
    const FORK_X = 13.7;
    const REPLY1_PT = [19.6, 3.35];
    const ELBOW_R = 2.2;
    const REPLY2_PT = [26.2, 7.25];
    const CROOKED_R2 = [25.5, 8.95];
    const CROOKED_ANG = 32;
    const POST_SIZE = 5.0;
    const REPLY_SIZE = 4.9;
    const SPINE_W = 1.12;
    const REPLY_HALO = 0.85;

    // Cycle clock p in [0..6000ms]:
    //   0..500:     post glides in through flat right wall to open sky; Nook perks & tracks it
    //   500..1070:  focused coil -> smooth brow-ping kissing post flush at p=820 -> cushioned drop
    //   1070..1880: post seats at root; reply1 blooms level; reply2 peels into a drooping arm (+32 deg)
    //   1880..2850: smooth sideways head-cock (+9.4 deg) -> perplexed blink -> wry unimpressed squint
    //   2850..3505: coil left -> upward-rightward brow-bonk kissing reply2 flush at p=3070
    //               -> reply2 & lower branch whip upward past level and spring dead-horizontal!
    //   3505..4505: generous 1000ms dead-level admire pause: calm inspect -> smug proud bounce
    //               -> happy chuckle crescent -> satisfied beat -> eager brow lift
    //   4505..4670: crisp unified branch retraction back into post (zero orphan hook!)
    //   4600..5345: pop-pop-POP stow of reply2, reply1, post behind brow with contact-synced dips
    //   5345..6000: warm crescent catch squash, buoyant rebound, calm glide back to exact seam
    const CYCLE = tree.splines({
        bodyY: [
            [0, 'hold', ...SEAM_Y],
            [185, 'snap', -1.86, -0.090],    // reactive eager perk on arrival
            [500, 'out', -2.18, -0.120],
            [735, 'launch', -2.62, -0.170],  // tight spring coil
            [885, null, -1.36, -0.044],      // smooth upward brow-ping kissing post flush @820!
            [1070, 'out', -2.40, -0.146],    // drops cleanly to open full sky for the tree
            [1480, null, -2.30, -0.136],     // attentive bounce on reply1
            [1860, null, -2.42, -0.148],     // sees crooked reply2 droop low
            [2170, null, -2.32, -0.136],     // smooth puzzled head-cock crouch
            [2560, null, -2.36, -0.140],
            [2840, null, -2.42, -0.148],
            [3030, 'launch', -2.64, -0.174], // deliberate bonk wind-up coil
            [3185, null, -1.64, -0.068],     // upward brow-bonk kissing reply2 flush @3070 (ear clears post!)
            [3415, 'out', -2.26, -0.130],    // proud cushioned landing as branch springs level
            [3690, null, -2.22, -0.126],     // calm admiring settle looking over dead-level tree
            [3875, 'snap', -1.98, -0.100],   // smug proud bounce!
            [4075, 'in', -2.28, -0.132],     // happy chuckle dip
            [4295, 'out', -2.22, -0.126],    // brief satisfied beat admiring handiwork
            [4510, 'snap', -2.06, -0.108],   // eager brow lift ready to scoop
            [4650, 'out', -2.16, -0.120],
            [4785, 'hit', -2.42, -0.148],    // contact 1 (reply2 crosses brow!)
            [4855, 'out', -2.50, -0.158],    // crisp mini-catch dip 1
            [4935, 'out', -2.24, -0.128],    // quick rebound for reply1
            [4985, 'hit', -2.46, -0.152],    // contact 2 (reply1 crosses brow!)
            [5050, 'out', -2.56, -0.164],    // crisp mini-catch dip 2
            [5140, 'out', -2.24, -0.128],    // opens up for final post catch
            [5225, 'hit', -2.48, -0.156],    // final contact (post crosses brow!)
            [5335, 'snap', -2.76, -0.184],   // juicy deep final catch squash!
            [5470, null, -2.70, -0.178],     // savors warm crescent grin
            [5685, 'out', -1.94, -0.098],    // buoyant rebound
            [PERIOD, 'hold', ...SEAM_Y],
        ],
        bodyX: [
            [0, 'hold', ...SEAM_X],
            [195, 'snap', -0.04, 0.44, 2.2],
            [505, 'out', -0.44, -0.08, -0.4],
            [735, 'launch', -0.44, -0.26, -1.5],
            [895, null, -0.22, 0.28, 1.5],   // smooth forward follow-through on brow-ping
            [1095, 'out', -0.66, -0.34, -1.9], // tracks post arcing left to root
            [1480, null, -0.36, 0.16, 0.9],    // pans right with reply1
            [1860, null, -0.20, 0.40, 2.0],    // watches drooping reply2
            [2170, null, 0.44, 1.18, 9.2],     // charming sideways head-cock matching drooping branch
            [2560, null, 0.48, 1.24, 9.6],
            [2840, null, 0.52, 1.28, 10.0],    // leans slightly more askew ("really?!")
            [3030, 'launch', -0.58, -0.58, -3.6], // focused coil left (preserves generous tile margin!)
            [3190, null, 0.26, 0.72, 4.4],     // upward-rightward bonk follow-through!
            [3425, 'out', -0.40, -0.08, -0.4],
            [3700, null, -0.34, 0.14, 0.8],    // calm admiring lean inspecting the level tree
            [3885, 'snap', -0.52, -0.38, -2.4],// smug rock left
            [4120, 'snap', -0.26, 0.34, 2.0],  // chuckle rock right
            [4350, 'out', -0.38, 0.04, 0.2],   // calm centered beat
            [4610, 'out', -0.32, 0.16, 0.8],
            [4850, null, -0.24, 0.22, 1.2],    // leans slightly right catching reply2
            [5050, null, -0.44, -0.04, -0.2],  // centers catching reply1
            [5340, null, -0.50, -0.16, -0.9],  // settles into final post catch
            [5695, 'out', -0.42, 0.12, 0.7],
            [PERIOD, 'hold', ...SEAM_X],
        ],
        face: [
            [0, 'hold', ...SEAM_FACE],
            [205, 'snap', 1.16, 0.24, 0.42, 0.60, 6.8, 0.24, 0],
            [520, 'out', 0.80, 0.12, 0.24, 0.48, 5.2, 0, 0],
            [745, 'launch', 0.24, -0.14, -0.36, 0.22, 1.8, 0, 0],   // focused coil
            [895, null, 1.16, 0.16, 0.76, 0.48, 5.8, 0.42, 0],      // flush brow-ping + follow-through!
            [1085, 'out', 0.78, -0.04, 0.14, 0.56, 6.4, 0, 0],
            [1490, null, 1.00, 0.10, 0.24, 0.78, 8.8, 0, 0],        // pleased smile on reply1
            [1870, null, 0.82, 0.14, 0.12, 0.24, 1.8, 0, 0],        // smile fades as lower arm droops
            [2185, null, 0.54, 0.34, -0.32, -0.10, -4.0, 0, 0],     // puzzled head-cock (frown=0!)
            [2570, null, 0.38, 0.38, -0.44, -0.18, -6.5, 0, 0],     // wry skepticism after blink
            [2850, null, 0.18, 0.40, -0.56, -0.24, -8.5, 0, 0],     // determined "nope!" furrow
            [3040, 'launch', 0.16, -0.24, -0.48, -0.10, -3.0, 0, 0],// feisty coil grit
            [3195, null, 0.72, 0.24, 0.74, 0.96, 11.0, 0.82, 0],    // BONK! brow high + kick (ear clears post!)
            [3430, 'out', 1.06, 0.10, 0.28, 1.06, 12.2, 0, 0],      // bright "much better!" smile
            [3700, null, 1.08, 0.12, 0.30, 1.12, 12.8, 0, 0],       // calm proud admire
            [3890, 'snap', 1.16, -0.08, 0.40, 1.20, 13.4, 0.46, 0], // smug proud beam + happy kick
            [4130, 'snap', 1.08, 0.12, 0.38, 1.20, 13.2, 0.20, 0],  // happy chuckle beat
            [4350, 'out', 1.02, 0.08, 0.32, 1.12, 12.4, 0, 0],      // warm satisfied beat
            [4565, 'snap', 1.00, 0.08, 0.78, 0.96, 10.8, 0.16, 0],  // brow opens wide to scoop
            [4855, null, 0.64, 0.04, 0.22, 1.06, 11.8, 0, 0],       // catch 1
            [4940, null, 0.84, 0.04, 0.66, 1.02, 11.4, 0, 0],       // re-open brow
            [5055, null, 0.54, 0.00, 0.16, 1.12, 12.4, 0, 0],       // catch 2
            [5145, null, 0.80, -0.02, 0.68, 1.06, 11.8, 0, 0],      // re-open wide for post
            [5235, null, 0.60, -0.04, 0.12, 1.14, 12.8, 0, 0],      // final contact!
            [5345, 'snap', 0.22, -0.10, -0.12, 1.18, 13.5, 0, 0],   // big warm final catch grin
            [5480, null, 0.30, -0.08, -0.08, 1.18, 13.5, 0, 0],
            [5695, 'out', 0.96, 0.08, 0.36, 0.92, 10.2, 0.14, 0],
            [PERIOD, 'hold', ...SEAM_FACE],
        ],
        eye: [
            [0, 'hold', ...SEAM_EYE],
            [180, 'snap', 4.52, 1.46, 1.00, -0.10, 0.95],  // reactive catch
            [495, 'out', 4.32, 0.46, 1.06, -0.04, 0.97],
            [735, 'launch', 2.25, 0.42, 0.86, 0.06, 1.04], // keen focus coil
            [890, null, 4.38, 0.34, 1.06, -0.04, 0.96],    // bright ping look
            [1090, 'out', 4.26, -0.92, 1.04, -0.08, 0.97], // tracks post arcing left
            [1480, null, 4.34, 0.44, 1.12, 0.04, 0.96],    // tracks reply1 bloom
            [1850, null, 4.26, 0.78, 1.06, 0.08, 0.96],    // spots drooping reply2
            [2165, null, 4.08, 0.62, 0.84, 0.30, 0.97],    // puzzled wide crooked look
            [2330, null, 4.04, 0.62, 0.82, 0.30, 0.97],
            [2410, 'land', -0.54, 0.60, 0.78, 0.16, 1.06], // crisp perplexed blink!
            [2475, 'hold', -0.50, 0.60, 0.78, 0.16, 1.06],
            [2560, 'snap', 2.26, 0.64, 0.80, 0.36, 1.00],  // wry unimpressed squint
            [2840, null, 2.16, 0.64, 0.78, 0.38, 1.01],
            [3025, 'launch', 1.98, 0.24, 0.74, -0.10, 1.03], // determined bonk coil
            [3180, null, 4.44, 0.48, 1.20, -0.04, 0.95],   // BONK triumph!
            [3420, 'out', 4.24, 0.46, 1.20, -0.02, 0.96],  // watches reply2 snap dead-level
            [3690, null, 4.28, 0.34, 1.18, -0.04, 0.96],   // calm proud admire across level tree
            [3880, 'snap', 4.34, 0.24, 1.12, -0.05, 0.95], // wide-eyed smug beam
            [4070, 'snap', -0.56, 0.24, 2.08, 0.05, 0.96], // happy chuckle crescent!
            [4245, null, -0.48, 0.24, 2.04, 0.04, 0.96],   // savors chuckle
            [4415, 'out', 4.26, 0.48, 1.16, 0.00, 0.96],   // opens bright eyes for final admire beat
            [4560, 'snap', 4.30, 0.62, 1.14, 0.02, 0.96],  // eager look up at reply2
            [4845, 'snap', 1.45, 0.56, 1.56, 0.04, 0.98],  // pleased catch blink 1 (synced!)
            [4935, 'out', 4.18, 0.22, 1.16, -0.02, 0.96],  // tracks reply1
            [5045, 'snap', 1.25, 0.16, 1.62, -0.02, 0.98], // pleased catch blink 2 (synced!)
            [5140, 'out', 4.16, -0.24, 1.16, -0.06, 0.96], // tracks post coming in
            [5230, null, 2.25, 0.14, 1.46, -0.05, 0.97],   // final contact blink onset
            [5335, 'snap', -1.00, 0.14, 2.20, -0.05, 0.96],// deep warm final crescent catch!
            [5475, null, -0.92, 0.14, 2.14, -0.05, 0.96],
            [5690, 'out', 3.74, 0.62, 0.96, -0.05, 0.97],
            [PERIOD, 'hold', ...SEAM_EYE],
        ],
    });
    const END = tree.ending(LOOP_END, DURATION);

    // Continuous ballistic post motion matching threads-tree: entry glide -> stage hold -> flush
    // brow-ping launch at p=820 -> root seat (holds rock-steady through the dead-level admire pause)
    // -> quick anticipation hop before stow.
    const POST_TRACK = rig.splineTrack([
        [ENTER_AT, 'launch', ENTER_X, 10.0, -10, STAGE_SIZE],
        [255, 'out', 25.0, 6.6, -3.2, STAGE_SIZE],
        [400, null, 18.8, 5.55, 1.8, STAGE_SIZE],
        [500, 'hold', 19.2, 5.65, 0, STAGE_SIZE],
        [820, 'hold', 19.2, 5.65, 0, STAGE_SIZE],         // flush contact with rising brow!
        [960, null, 14.0, 3.15, -7.5, 5.55],              // smooth apex — passes at speed!
        [1145, 'out', 9.46, 3.39, 1.6, 4.98],             // soft cushion overshoot into root
        [1255, 'hold', POST_ROOT[0], POST_ROOT[1], 0, POST_SIZE],
        [4960, 'hold', POST_ROOT[0], POST_ROOT[1], 0, POST_SIZE],
        [5040, 'hold', POST_ROOT[0] + 1.0, POST_ROOT[1] - 0.38, 3.0, POST_SIZE],
    ]);

    // Crooked reply2 droops visibly at (25.5, 8.95, +32 deg) until Nook's rising right brow
    // kisses it flush at p=3070, whipping it cleanly upward ahead of follow-through (-9 deg) and
    // springing dead-level into REPLY2_PT = [26.2, 7.25, 0 deg], where it holds rock-steady for
    // a full 1000ms admire beat before stow.
    const R2_BONK = rig.splineTrack([
        [1880, 'hold', CROOKED_R2[0], CROOKED_R2[1], CROOKED_ANG],
        [3070, 'hold', CROOKED_R2[0], CROOKED_R2[1], CROOKED_ANG],
        [3220, 'snap', 26.35, 6.20, -9.0],   // whipped upward past level ahead of brow!
        [3380, 'out', 26.14, 7.46, 2.2],     // soft spring settle
        [3505, 'hold', REPLY2_PT[0], REPLY2_PT[1], 0],
        [4520, 'hold', REPLY2_PT[0], REPLY2_PT[1], 0],
    ]);

    // G1-continuous rounded-elbow lower branch from fork (FORK_X, yTop) around vertex
    // V=(FORK_X, yElbow) out to any live tip (tipX, tipY) — smoothly flexes from drooping (+11 deg)
    // through bonk overshoot (-6 deg) to dead-horizontal (0 deg) with zero corner kink!
    function elbowGeometry(yTop, yElbow, tipX, tipY) {
        const dx = tipX - FORK_X;
        const dy = tipY - yElbow;
        const len = Math.max(0.01, Math.hypot(dx, dy));
        const r = Math.min(ELBOW_R, len * 0.45);
        return {
            p0: [FORK_X, yElbow - r],
            v: [FORK_X, yElbow],
            p2: [FORK_X + (dx / len) * r, yElbow + (dy / len) * r],
            tip: [tipX, tipY],
        };
    }

    function lowerElbowPt(yTop, yElbow, tipX, tipY, u) {
        const k = clamp(u, 0, 1);
        const { p0, v, p2, tip } = elbowGeometry(yTop, yElbow, tipX, tipY);
        if (k <= 0.18) return [FORK_X, lerp(yTop, p0[1], k / 0.18)];
        if (k <= 0.44) return quadSplit(p0, v, p2, (k - 0.18) / 0.26)[1];
        return lerpPt(p2, tip, (k - 0.44) / 0.56);
    }

    function lowerElbowD(yTop, yElbow, tipX, tipY, u) {
        const k = clamp(u, 0, 1);
        if (k <= 0.01) return '';
        const { p0, v, p2, tip } = elbowGeometry(yTop, yElbow, tipX, tipY);
        if (k <= 0.18) {
            const y = lerp(yTop, p0[1], k / 0.18);
            return `M${pt(FORK_X, yTop)}L${pt(FORK_X, y)}`;
        }
        if (k <= 0.44) {
            const [ctrl, qTip] = quadSplit(p0, v, p2, (k - 0.18) / 0.26);
            return `M${pt(FORK_X, yTop)}L${pt(p0[0], p0[1])}Q${pt(ctrl[0], ctrl[1])} ${pt(qTip[0], qTip[1])}`;
        }
        const armTip = lerpPt(p2, tip, (k - 0.44) / 0.56);
        return `M${pt(FORK_X, yTop)}L${pt(p0[0], p0[1])}Q${pt(v[0], v[1])} ${pt(p2[0], p2[1])}L${pt(armTip[0], armTip[1])}`;
    }

    // Crisp opaque unfold tucked behind post (zero gray fade-in).
    function unfoldScaleAng(raw, targetAng = 0) {
        const unfold = lerp(0.82, 1.0, EASING.out(clamp(raw / 0.34, 0, 1)));
        if (raw < 0.76) {
            const u = raw / 0.76;
            const ang = targetAng === 0 ? lerp(-8, -1.5, u) : lerp(4, targetAng - 2.5, EASING.out(u));
            return { scale: unfold, ang };
        }
        const q = (raw - 0.76) / 0.24;
        const wave = Math.sin(q * Math.PI * 1.5) * (1 - q);
        const drift = targetAng === 0 ? -1.5 : -2.5;
        return { scale: 1 + 0.09 * wave, ang: targetAng + drift * (1 - q) + 3.2 * wave };
    }

    return tree.loopAnim({
        id: 'threads-tree-crooked',
        family: 'Threads',
        variant: 'Crooked Side-Branch',
        order: 221,
        description: 'The first reply blooms cleanly, then the lower branch sprouts drooping askew; Nook cocks its head with a perplexed blink, springs up to brow-bonk it dead-level, grins smugly, and stows the tree.',
        duration: DURATION,
        keyTimes: [0, 540, 2700, 3660, 4420, 5040, 5660, 6540, DURATION],
        loop: [LOOP_START, LOOP_END],
        marks: { tree: LOOP_START, done: LOOP_END },
        cycle: CYCLE,
        end: END,
        draw(p, { colors, rig: r, body, face }) {
            let content = '';

            if (p > ENTER_AT && p < 5345) {
                const yTop = POST_ROOT[1];
                const yElbow = REPLY2_PT[1];

                // 1. Root post card pose
                let px, py, pAng, pSize;
                let showPost = true;
                if (p < 5040) {
                    [px, py, pAng, pSize] = POST_TRACK(p);
                } else if (p < 5330) {
                    const u = clamp((p - 5040) / (5330 - 5040), 0, 1);
                    [px, py, pAng] = stowPoint(body, face, [POST_ROOT[0] + 1.0, POST_ROOT[1] - 0.38, 3.0], u, {
                        slotX: 18.6, depth: 7.8, angle: -2,
                    });
                    pSize = POST_SIZE;
                } else {
                    showPost = false;
                }

                // 2. Reply 1 (accent): unfolds straight along upper trunk, then stows second
                let showR1 = false, r1x = REPLY1_PT[0], r1y = yTop, r1Ang = 0, r1Scale = 1;
                let upTipX = POST_ROOT[0];
                if (p >= 1140 && p < 5090) {
                    showR1 = true;
                    if (p < 1500) {
                        const raw = (p - 1140) / (1500 - 1140);
                        const u = EASING.out(clamp(raw, 0, 1));
                        r1x = lerp(POST_ROOT[0], REPLY1_PT[0], u);
                        r1y = yTop;
                        ({ scale: r1Scale, ang: r1Ang } = unfoldScaleAng(raw, 0));
                        upTipX = r1x;
                    } else if (p < 4760) {
                        r1x = REPLY1_PT[0];
                        r1y = yTop;
                        // Unified spine slurp: lower arm retracts 4505..4600, upper trunk follows 4565..4670.
                        if (p < 4565) upTipX = REPLY1_PT[0];
                        else if (p < 4670) upTipX = lerp(REPLY1_PT[0], POST_ROOT[0], EASING.in((p - 4565) / 105));
                        else upTipX = POST_ROOT[0];
                    } else if (p < 4820) {
                        const q = EASING.out((p - 4760) / 60);
                        r1x = REPLY1_PT[0];
                        r1y = POST_ROOT[1] - 0.36 * q;
                        r1Ang = -2.2 * q;
                    } else {
                        const u = clamp((p - 4820) / (5090 - 4820), 0, 1);
                        [r1x, r1y, r1Ang] = stowPoint(body, face, [REPLY1_PT[0], POST_ROOT[1] - 0.36, -2.2], u, {
                            slotX: 19.6, depth: 7.4, angle: -3,
                        });
                    }
                }

                // 3. Reply 2 (accent): peels into the drooping lower arm (+32 deg), gets brow-bonked
                // dead-level at p=3070, holds rock-steady for the admire pause, then pops free to stow first.
                let showR2 = false, r2x = CROOKED_R2[0], r2y = CROOKED_R2[1], r2Ang = CROOKED_ANG, r2Scale = 1;
                let loFrac = 0;
                let armTipX = CROOKED_R2[0], armTipY = CROOKED_R2[1];
                if (p >= 1460 && p < 4915) {
                    showR2 = true;
                    if (p < 1880) {
                        const raw = (p - 1460) / (1880 - 1460);
                        const u = EASING.out(clamp(raw, 0, 1));
                        if (u <= 0.22) {
                            const q = u / 0.22;
                            r2x = lerp(POST_ROOT[0] + 0.2, FORK_X, q);
                            r2y = lerp(yTop + 0.35, yElbow - ELBOW_R, q);
                            loFrac = 0.18 * q;
                        } else {
                            loFrac = lerp(0.18, 1, (u - 0.22) / 0.78);
                            [r2x, r2y] = lowerElbowPt(yTop, yElbow, CROOKED_R2[0], CROOKED_R2[1], loFrac);
                        }
                        ({ scale: r2Scale, ang: r2Ang } = unfoldScaleAng(raw, CROOKED_ANG));
                    } else if (p < 4520) {
                        const [bx, by, bang] = R2_BONK(p);
                        r2x = bx;
                        r2y = by;
                        r2Ang = bang;
                        armTipX = r2x;
                        armTipY = r2y;
                        loFrac = p < 4505 ? 1 : 1 - EASING.in((p - 4505) / 95);
                    } else if (p < 4600) {
                        r2x = REPLY2_PT[0];
                        r2y = REPLY2_PT[1];
                        r2Ang = 0;
                        armTipX = r2x;
                        armTipY = r2y;
                        loFrac = 1 - EASING.in((p - 4505) / 95);
                    } else if (p < 4655) {
                        const q = EASING.out((p - 4600) / 55);
                        r2x = REPLY2_PT[0];
                        r2y = REPLY2_PT[1] - 0.36 * q;
                        r2Ang = -2.2 * q;
                    } else {
                        const u = clamp((p - 4655) / (4915 - 4655), 0, 1);
                        [r2x, r2y, r2Ang] = stowPoint(body, face, [REPLY2_PT[0], REPLY2_PT[1] - 0.36, -2.2], u, {
                            slotX: 20.8, depth: 7.4, angle: -4,
                        });
                    }
                }

                // 4. Combined G1-smooth rounded-elbow accent spine (unified retraction, zero orphan stub!)
                let spineD = '';
                if (upTipX > POST_ROOT[0] + 0.2) {
                    const startX = showPost ? px : POST_ROOT[0];
                    const startY = showPost ? py : yTop;
                    spineD += `M${pt(startX, startY)}L${pt(upTipX, yTop)}`;
                }
                if (loFrac > 0.01) {
                    spineD += lowerElbowD(yTop, yElbow, armTipX, armTipY, loFrac);
                }
                content += spineMarkup(spineD, colors, { width: SPINE_W });

                // 5. Crisp bg-haloed accent speech bubbles (clear silhouette & high contrast at bonk!)
                if (showR2) {
                    content += replyMarkup(r, colors, {
                        cx: r2x, cy: r2y, size: REPLY_SIZE, angle: r2Ang,
                        scale: r2Scale, color: colors.accent, haloWidth: REPLY_HALO,
                    });
                }
                if (showR1) {
                    content += replyMarkup(r, colors, {
                        cx: r1x, cy: r1y, size: REPLY_SIZE, angle: r1Ang,
                        scale: r1Scale, color: colors.accent, haloWidth: REPLY_HALO,
                    });
                }

                // 6. Root post card drawn last so the spine & unfolding bubbles tuck cleanly behind it.
                if (showPost) {
                    content += postMarkup(r, colors, { cx: px, cy: py, size: pSize, angle: pAng });
                }
            }

            // Route to `behind` once stow begins (p >= 4600) while all pieces are still high above
            // Nook's brow, so each piece drops full-size behind pocketMaskMarkup with zero layer pop.
            return p < 4600 ? { behind: '', overlay: content } : { behind: content, overlay: '' };
        },
    });
});
