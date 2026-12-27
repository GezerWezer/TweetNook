'use strict';
(function (root, factory) {
    const node = typeof module !== 'undefined' && module.exports;
    const rig = node ? require('../rig.js') : root.NookRig;
    const tree = node ? require('./families/threads.js') : root.NookFamilies['threads'];
    rig.defineAnim(factory(rig, tree), root, node && module);
})(typeof globalThis !== 'undefined' ? globalThis : this, function (rig, tree) {
    // Reply Tree 1 — Branch & Stow (Primary Loop):
    // A crisp post glides into open sky above Nook's brow. Nook coils and springs smoothly up to
    // brow-ping its bottom edge flush, launching the post in one continuous arc to the upper-left
    // root. A sleek orthogonal accent thread spine shoots out behind two unfolding accent reply
    // bubbles (level upper reply + rounded-elbow lower-right reply), forming a clean conversation
    // tree. Nook beams and giggles proudly, zips the branches cleanly back into the post, and
    // scoops all three pieces behind its brow pocket (pop-pop-POP) synced to each landing.
    const {
        LOOP_START, ENTER_AT, ENTER_X, STAGE_SIZE,
        SEAM_Y, SEAM_X, SEAM_FACE, SEAM_EYE,
        postMarkup, replyMarkup, spineMarkup, stowPoint, quadSplit, unfoldScaleAng,
        clamp, lerp, EASING, pt,
    } = tree;
    const PERIOD = 4000;
    const LOOP_END = LOOP_START + PERIOD; // 4540
    const DURATION = LOOP_END + 880;      // 5420

    // Crisp orthogonal-elbow Reply Tree coordinates in generous open sky:
    //   [post] ────────── (reply1, accent)
    //   (9.6, 3.35)  │    (19.6, 3.35)
    //                ╰──────────── (reply2, accent)
    //                              (26.2, 7.25)
    // Keeps >=1.0u daylight above Nook's ear, >=0.7u daylight between reply1's tail and the lower
    // branch, >=0.75u above Nook's brow during celebration, and 2.7u separation between replies.
    const POST_ROOT = [9.6, 3.35];
    const FORK_X = 13.7;
    const REPLY1_PT = [19.6, 3.35];
    const ELBOW_R = 2.2;
    const REPLY2_PT = [26.2, 7.25];
    const POST_SIZE = 5.0;
    const REPLY_SIZE = 4.9;
    const SPINE_W = 1.12;
    const REPLY_HALO = 0.85;

    // Cycle clock p in [0..4000ms]:
    //   0..500:     post glides in through flat right wall to open sky; Nook perks & tracks it
    //   500..1070:  focused coil -> smooth brow-ping kissing post flush at p=820 -> cushioned drop
    //   1070..1880: post settles at root; reply1 pulls level upper stem; reply2 unfolds out of
    //               post's lower-right into the 90-deg rounded fork (zero bowtie over top bar!)
    //   1880..2540: generous 660ms hero hold — joyful pop, happy giggle-rock, eager brow lift
    //   2540..2705: crisp unified branch retraction back into post (no orphan hook!)
    //   2640..3360: pop-pop-POP stow of reply2, reply1, post behind brow with contact-synced dips
    //   3360..4000: deep warm crescent grin, buoyant rebound, calm glide back to exact seam
    const CYCLE = tree.splines({
        bodyY: [
            [0, 'hold', ...SEAM_Y],
            [185, 'snap', -1.86, -0.090],    // reactive eager perk on arrival
            [500, 'out', -2.18, -0.120],
            [735, 'launch', -2.62, -0.170],  // tight spring coil
            [885, null, -1.36, -0.044],      // smooth upward brow-ping kissing post flush @825!
            [1070, 'out', -2.38, -0.144],    // drops cleanly to open full sky for the tree
            [1490, null, -2.28, -0.134],     // attentive bounce as reply1 lands
            [1860, null, -2.36, -0.142],     // watches reply2 land
            [2030, 'snap', -1.96, -0.098],   // joyful "YES!" pop (clears ear & brow cleanly!)
            [2205, 'in', -2.28, -0.132],     // happy giggle bounce dip
            [2360, 'snap', -2.04, -0.106],   // bouncy happy hold
            [2550, 'out', -2.14, -0.118],    // eager lift ready to scoop
            [2825, 'hit', -2.42, -0.148],    // contact 1 (reply2 crosses brow!)
            [2890, 'out', -2.50, -0.158],    // crisp mini-catch dip 1
            [2965, 'out', -2.24, -0.128],    // quick rebound for reply1
            [3015, 'hit', -2.46, -0.152],    // contact 2 (reply1 crosses brow!)
            [3075, 'out', -2.56, -0.164],    // crisp mini-catch dip 2
            [3155, 'out', -2.24, -0.128],    // opens up for final post catch
            [3235, 'hit', -2.48, -0.156],    // final contact (post crosses brow!)
            [3335, 'snap', -2.76, -0.184],   // juicy deep final catch squash!
            [3465, null, -2.70, -0.178],     // savors warm crescent grin
            [3680, 'out', -1.94, -0.098],    // buoyant rebound
            [PERIOD, 'hold', ...SEAM_Y],
        ],
        bodyX: [
            [0, 'hold', ...SEAM_X],
            [195, 'snap', -0.04, 0.44, 2.2],
            [505, 'out', -0.44, -0.08, -0.4],
            [735, 'launch', -0.44, -0.26, -1.5],
            [895, null, -0.22, 0.28, 1.5],   // smooth forward follow-through on brow-ping
            [1095, 'out', -0.66, -0.34, -1.9], // tracks post arcing left to root
            [1490, null, -0.36, 0.16, 0.9],    // pans right with reply1
            [1860, null, -0.18, 0.42, 2.1],    // pans right with reply2
            [2040, 'snap', -0.52, -0.38, -2.4],// proud celebration rock left
            [2275, 'snap', -0.26, 0.34, 2.0],  // happy giggle rock right
            [2545, 'out', -0.32, 0.16, 0.8],
            [2885, null, -0.24, 0.22, 1.2],    // leans slightly right catching reply2
            [3075, null, -0.44, -0.04, -0.2],  // centers catching reply1
            [3340, null, -0.50, -0.16, -0.9],  // settles into final post catch
            [3690, 'out', -0.42, 0.12, 0.7],
            [PERIOD, 'hold', ...SEAM_X],
        ],
        face: [
            [0, 'hold', ...SEAM_FACE],
            [205, 'snap', 1.16, 0.24, 0.42, 0.60, 6.8, 0.24, 0],
            [520, 'out', 0.80, 0.12, 0.24, 0.48, 5.2, 0, 0],
            [745, 'launch', 0.24, -0.14, -0.36, 0.22, 1.8, 0, 0],  // focused coil
            [895, null, 1.16, 0.16, 0.76, 0.48, 5.8, 0.42, 0],     // flush brow-ping + follow-through!
            [1085, 'out', 0.78, -0.04, 0.14, 0.56, 6.4, 0, 0],
            [1500, null, 1.00, 0.10, 0.24, 0.78, 8.8, 0, 0],       // smile grows on reply1
            [1870, null, 1.12, 0.16, 0.30, 0.98, 11.0, 0, 0],      // bigger beam on reply2
            [2045, 'snap', 1.16, -0.08, 0.42, 1.20, 13.2, 0.54, 0],// proud beam + foot kick!
            [2265, 'snap', 1.08, 0.12, 0.40, 1.20, 13.2, 0.20, 0], // giggle beat
            [2550, 'snap', 1.00, 0.08, 0.78, 0.96, 10.8, 0.16, 0], // brow opens wide to scoop
            [2890, null, 0.64, 0.04, 0.22, 1.06, 11.8, 0, 0],      // catch 1
            [2970, null, 0.84, 0.04, 0.66, 1.02, 11.4, 0, 0],      // re-open brow
            [3080, null, 0.54, 0.00, 0.16, 1.12, 12.4, 0, 0],      // catch 2
            [3160, null, 0.80, -0.02, 0.68, 1.06, 11.8, 0, 0],     // re-open wide for post
            [3245, null, 0.60, -0.04, 0.12, 1.14, 12.8, 0, 0],     // final contact!
            [3345, 'snap', 0.22, -0.10, -0.12, 1.18, 13.5, 0, 0],  // big warm final catch grin
            [3475, null, 0.30, -0.08, -0.08, 1.18, 13.5, 0, 0],
            [3695, 'out', 0.96, 0.08, 0.36, 0.92, 10.2, 0.14, 0],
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
            [1850, null, 4.28, 0.78, 1.16, 0.06, 0.96],    // tracks reply2 bloom
            [2025, 'snap', 4.34, 0.22, 1.08, -0.05, 0.95], // wide-eyed "TA-DA!"
            [2225, 'snap', -0.58, 0.24, 2.08, 0.05, 0.96], // joyful giggle squint!
            [2365, null, -0.48, 0.24, 2.04, 0.04, 0.96],
            [2545, 'snap', 4.30, 0.62, 1.14, 0.02, 0.96],  // eager look up at reply2
            [2880, 'snap', 1.45, 0.56, 1.56, 0.04, 0.98],  // pleased catch blink 1 (synced!)
            [2965, 'out', 4.18, 0.22, 1.16, -0.02, 0.96],  // tracks reply1
            [3070, 'snap', 1.25, 0.16, 1.62, -0.02, 0.98], // pleased catch blink 2 (synced!)
            [3155, 'out', 4.16, -0.24, 1.16, -0.06, 0.96], // tracks post coming in
            [3240, null, 2.25, 0.14, 1.46, -0.05, 0.97],   // final contact blink onset
            [3335, 'snap', -1.00, 0.14, 2.20, -0.05, 0.96],// deep warm final crescent catch!
            [3475, null, -0.92, 0.14, 2.14, -0.05, 0.96],
            [3690, 'out', 3.74, 0.62, 0.96, -0.05, 0.97],
            [PERIOD, 'hold', ...SEAM_EYE],
        ],
    });
    const END = tree.ending(LOOP_END, DURATION);

    // Continuous ballistic post motion: entry glide -> stage hold -> flush brow-ping launch at
    // p=820 in one smooth arc (zero mid-air brake!) -> root seat -> celebratory hover -> quick
    // upward-right anticipation hop before stowing cleanly behind Nook's brow.
    const POST_TRACK = rig.splineTrack([
        [ENTER_AT, 'launch', ENTER_X, 10.0, -10, STAGE_SIZE],
        [255, 'out', 25.0, 6.6, -3.2, STAGE_SIZE],
        [400, null, 18.8, 5.55, 1.8, STAGE_SIZE],
        [500, 'hold', 19.2, 5.65, 0, STAGE_SIZE],
        [820, 'hold', 19.2, 5.65, 0, STAGE_SIZE],         // flush contact with rising brow!
        [960, null, 14.0, 3.15, -7.5, 5.55],              // smooth apex — passes at speed!
        [1145, 'out', 9.46, 3.39, 1.6, 4.98],             // soft cushion overshoot into root
        [1255, 'hold', POST_ROOT[0], POST_ROOT[1], 0, POST_SIZE],
        [1880, 'hold', POST_ROOT[0], POST_ROOT[1], 0, POST_SIZE],
        [2035, 'snap', POST_ROOT[0] - 0.08, POST_ROOT[1] - 0.22, -2.2, POST_SIZE + 0.08],
        [2360, 'out', POST_ROOT[0], POST_ROOT[1], 0.3, POST_SIZE],
        [2975, 'hold', POST_ROOT[0], POST_ROOT[1], 0, POST_SIZE],
        [3055, 'hold', POST_ROOT[0] + 1.0, POST_ROOT[1] - 0.38, 3.0, POST_SIZE],
    ]);

    // Gentle unified celebration buoyancy shared by the reply bubbles and spine.
    const TREE_LIFT = rig.splineTrack([
        [1880, 'hold', 0],
        [2035, 'snap', -0.22],
        [2360, 'out', 0],
        [2540, 'hold', 0],
    ]);

    // Orthogonal 90-degree rounded-elbow lower branch from fork (FORK_X, yTop) to (REPLY2_PT[0], yBot):
    //   vertical stem (0..0.18) -> quadratic 90-deg corner (0.18..0.44) -> horizontal bar (0.44..1.0)
    // Monotonic in both X and Y so there is zero backward S-kink at any extension fraction.
    function lowerElbowPt(yTop, yBot, u) {
        const k = clamp(u, 0, 1);
        const cornerY0 = yBot - ELBOW_R;
        const cornerX1 = FORK_X + ELBOW_R;
        if (k <= 0.18) return [FORK_X, lerp(yTop, cornerY0, k / 0.18)];
        if (k <= 0.44) {
            const [, tip] = quadSplit([FORK_X, cornerY0], [FORK_X, yBot], [cornerX1, yBot], (k - 0.18) / 0.26);
            return tip;
        }
        return [lerp(cornerX1, REPLY2_PT[0], (k - 0.44) / 0.56), yBot];
    }

    function lowerElbowD(yTop, yBot, u) {
        const k = clamp(u, 0, 1);
        if (k <= 0.01) return '';
        const cornerY0 = yBot - ELBOW_R;
        const cornerX1 = FORK_X + ELBOW_R;
        if (k <= 0.18) {
            const y = lerp(yTop, cornerY0, k / 0.18);
            return `M${pt(FORK_X, yTop)}L${pt(FORK_X, y)}`;
        }
        if (k <= 0.44) {
            const [ctrl, tip] = quadSplit([FORK_X, cornerY0], [FORK_X, yBot], [cornerX1, yBot], (k - 0.18) / 0.26);
            return `M${pt(FORK_X, yTop)}L${pt(FORK_X, cornerY0)}Q${pt(ctrl[0], ctrl[1])} ${pt(tip[0], tip[1])}`;
        }
        const x = lerp(cornerX1, REPLY2_PT[0], (k - 0.44) / 0.56);
        return `M${pt(FORK_X, yTop)}L${pt(FORK_X, cornerY0)}Q${pt(FORK_X, yBot)} ${pt(cornerX1, yBot)}L${pt(x, yBot)}`;
    }

    return tree.loopAnim({
        id: 'threads-tree',
        family: 'Threads',
        variant: 'Branch & Stow',
        order: 220,
        description: 'A post glides into open sky; Nook coils and brow-pings it, blooming a branching accent reply tree of speech bubbles, beams proudly, and scoops all three into its pocket.',
        duration: DURATION,
        keyTimes: [0, 540, 1360, 2575, 2940, 3365, 3875, 4540, DURATION],
        loop: [LOOP_START, LOOP_END],
        marks: { tree: LOOP_START, done: LOOP_END },
        variants: ['threads-tree', 'threads-tree-crooked', 'threads-tree-cascade', 'threads-tree-runaway'],
        cycle: CYCLE,
        end: END,
        draw(p, { colors, rig: r, body, face }) {
            let content = '';

            if (p > ENTER_AT && p < 3360) {
                const liftY = p >= 1880 && p < 2540 ? TREE_LIFT(p)[0] : 0;
                const yTop = POST_ROOT[1] + liftY;
                const yBot = REPLY2_PT[1] + liftY;

                // 1. Root post card pose
                let px, py, pAng, pSize;
                let showPost = true;
                if (p < 3055) {
                    [px, py, pAng, pSize] = POST_TRACK(p);
                } else if (p < 3345) {
                    const u = clamp((p - 3055) / (3345 - 3055), 0, 1);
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
                if (p >= 1140 && p < 3115) {
                    showR1 = true;
                    if (p < 1500) {
                        const raw = (p - 1140) / (1500 - 1140);
                        const u = EASING.out(clamp(raw, 0, 1));
                        r1x = lerp(POST_ROOT[0], REPLY1_PT[0], u);
                        r1y = yTop;
                        ({ scale: r1Scale, ang: r1Ang } = unfoldScaleAng(raw, 0.82));
                        upTipX = r1x;
                    } else if (p < 2790) {
                        r1x = REPLY1_PT[0];
                        r1y = yTop;
                        // Unified spine slurp: lower arm retracts 2540..2635, upper trunk follows 2600..2705.
                        if (p < 2600) upTipX = REPLY1_PT[0];
                        else if (p < 2705) upTipX = lerp(REPLY1_PT[0], POST_ROOT[0], EASING.in((p - 2600) / 105));
                        else upTipX = POST_ROOT[0];
                    } else if (p < 2850) {
                        const q = EASING.out((p - 2790) / 60);
                        r1x = REPLY1_PT[0];
                        r1y = POST_ROOT[1] - 0.36 * q;
                        r1Ang = -2.2 * q;
                    } else {
                        const u = clamp((p - 2850) / (3115 - 2850), 0, 1);
                        [r1x, r1y, r1Ang] = stowPoint(body, face, [REPLY1_PT[0], POST_ROOT[1] - 0.36, -2.2], u, {
                            slotX: 19.6, depth: 7.4, angle: -3,
                        });
                    }
                }

                // 3. Reply 2 (accent): peels out from post's lower-right directly into the elbow
                // (never riding across the top bar beside reply1!), pulls the 90-deg fork behind it,
                // and pops free the moment the lower arm zips back into the fork.
                let showR2 = false, r2x = REPLY2_PT[0], r2y = yBot, r2Ang = 0, r2Scale = 1;
                let loFrac = 0;
                if (p >= 1460 && p < 2945) {
                    showR2 = true;
                    if (p < 1880) {
                        const raw = (p - 1460) / (1880 - 1460);
                        const u = EASING.out(clamp(raw, 0, 1));
                        if (u <= 0.22) {
                            // Peel out diagonally downward from behind post toward the elbow bend,
                            // staying cleanly below yTop so reply2 never touches reply1 or top bar.
                            const q = u / 0.22;
                            r2x = lerp(POST_ROOT[0] + 0.2, FORK_X, q);
                            r2y = lerp(yTop + 0.35, yBot - ELBOW_R, q);
                            loFrac = 0.18 * q;
                        } else {
                            loFrac = lerp(0.18, 1, (u - 0.22) / 0.78);
                            [r2x, r2y] = lowerElbowPt(yTop, yBot, loFrac);
                        }
                        ({ scale: r2Scale, ang: r2Ang } = unfoldScaleAng(raw, 0.82));
                    } else if (p < 2635) {
                        r2x = REPLY2_PT[0];
                        r2y = yBot;
                        loFrac = p < 2540 ? 1 : 1 - EASING.in((p - 2540) / 95);
                    } else if (p < 2690) {
                        const q = EASING.out((p - 2635) / 55);
                        r2x = REPLY2_PT[0];
                        r2y = REPLY2_PT[1] - 0.36 * q;
                        r2Ang = -2.2 * q;
                    } else {
                        const u = clamp((p - 2690) / (2945 - 2690), 0, 1);
                        [r2x, r2y, r2Ang] = stowPoint(body, face, [REPLY2_PT[0], REPLY2_PT[1] - 0.36, -2.2], u, {
                            slotX: 20.8, depth: 7.4, angle: -4,
                        });
                    }
                }

                // 4. Combined orthogonal accent spine (unified slurp retraction, zero protruding tips)
                let spineD = '';
                if (upTipX > POST_ROOT[0] + 0.2) {
                    const startX = showPost ? px : POST_ROOT[0];
                    const startY = showPost ? py : yTop;
                    spineD += `M${pt(startX, startY)}L${pt(upTipX, yTop)}`;
                }
                if (loFrac > 0.01) {
                    spineD += lowerElbowD(yTop, yBot, loFrac);
                }
                content += spineMarkup(spineD, colors, { width: SPINE_W });

                // 5. Crisp bg-haloed accent reply bubbles separate cleanly from the slim accent
                // spine at 32px (stow renders in `behind`, so Nook's brow clips them cleanly).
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

            // Route to `behind` once stow begins (p >= 2635) while all pieces are still high above
            // Nook's brow, so each piece drops full-size behind pocketMaskMarkup with zero layer pop.
            return p < 2635 ? { behind: '', overlay: content } : { behind: content, overlay: '' };
        },
    });
});
