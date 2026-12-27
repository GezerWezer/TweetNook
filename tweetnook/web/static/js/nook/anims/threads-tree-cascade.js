'use strict';
(function (root, factory) {
    const node = typeof module !== 'undefined' && module.exports;
    const rig = node ? require('../rig.js') : root.NookRig;
    const tree = node ? require('./families/threads.js') : root.NookFamilies['threads'];
    rig.defineAnim(factory(rig, tree), root, node && module);
})(typeof globalThis !== 'undefined' ? globalThis : this, function (rig, tree) {
    // Reply Tree 3 — Deep Cascade:
    // One smooth brow-ping launches the post into the upper-left root and triggers a crisp 2-tier
    // orthogonal cascade of 4 large, cleanly haloed reply icons (tier-1 accent r1/r2 -> tier-2
    // high-contrast text r3/r4!) while Nook counts all four in wide-eyed delight. The outer tier
    // zips cleanly into the inner bubbles, the stems slurp back into the post, and the tree folds
    // like an accordion into a readable post-plus-bubbles cluster that plunges behind Nook's brow
    // into an extra-heavy satisfied catch squash.
    const {
        LOOP_START, ENTER_AT, ENTER_X, STAGE_SIZE,
        SEAM_Y, SEAM_X, SEAM_FACE, SEAM_EYE,
        postMarkup, replyMarkup, spineMarkup, stowPoint, quadSplit, unfoldScaleAng,
        clamp, lerp, EASING, pt,
    } = tree;
    const PERIOD = 5200;
    const LOOP_END = LOOP_START + PERIOD; // 5740
    const DURATION = LOOP_END + 880;      // 6620

    // Crisp orthogonal 2-tier Reply Tree sized for 32px icon legibility:
    //   [post] ────────── (r1, accent) ────────── (r3, text)
    //   (8.0, 3.15)   │   (16.8, 3.15)            (24.8, 3.15)
    //                 ╰────────── (r2, accent) ────────── (r4, text)
    //                             (18.9, 7.80)            (26.7, 7.80)
    // Large 4.9u reply speech bubbles with a crisp 0.85u bg halo over a slim 1.12u accent spine
    // keep every bubble silhouette & pointer tail unmistakable at 32px, with alternating tier
    // colors so the second wave pops distinctly from the first.
    const C_POST = [8.0, 3.15];
    const FORK_X = 12.6;
    const ELBOW_R = 1.9;
    const R1 = [16.8, 3.15];
    const R3 = [24.8, 3.15];
    const R2 = [18.9, 7.80];
    const R4 = [26.7, 7.80];
    const C_POST_SIZE = 4.6;
    const R_SIZE = 4.9;
    const SPINE_W = 1.12;
    const REPLY_HALO = 0.85;

    // Accordion-folded 3-piece cluster centered squarely over Nook's flat brow pocket (x=14.4..24.2):
    // post stays left, r1 stays upper-right, r2 stays lower-right — zero path crossing and both
    // speech bubbles stay clearly separated and unmistakable as they plunge in together.
    const BUNDLE = [19.0, 4.70];
    const BUNDLE_POST_SIZE = 4.9;
    const BUNDLE_R_SIZE = 4.7;
    const BUNDLE_POST_OFF = [-2.25, -0.05];
    const BUNDLE_R1_OFF = [2.10, -1.45];
    const BUNDLE_R2_OFF = [2.60, 1.30];

    // Cycle clock p in [0..5200ms]:
    //   0..500:     post glides in through flat right wall to open sky; Nook perks & tracks it
    //   500..1070:  focused coil -> smooth brow-ping kissing post flush at p=820 -> cushioned drop
    //   1070..2400: post seats at root; tier-1 (r1, r2) blooms -> tier-2 (r3, r4) pops in contrast!
    //   2400..2900: 500ms hero hold of full 5-node cascade; Nook sweeps across & giggles proudly
    //   2900..3260: outer tier (r3->r1, r4->r2) zips inward; inner branches slurp cleanly into post
    //   3250..3750: tree accordion-folds into a crisp post+bubbles cluster; eager brow opens wide
    //   3750..4235: anticipation hop -> cluster plunges behind brow -> contact-synced heavy squash!
    //   4235..5200: savors deep blissful crescent grin, triumphant rebound, calm glide to exact seam
    const CYCLE = tree.splines({
        bodyY: [
            [0, 'hold', ...SEAM_Y],
            [185, 'snap', -1.86, -0.090],    // reactive eager perk on arrival
            [500, 'out', -2.18, -0.120],
            [735, 'launch', -2.62, -0.170],  // tight spring coil
            [885, null, -1.36, -0.044],      // smooth upward brow-ping kissing post flush @820!
            [1070, 'out', -2.42, -0.148],    // drops cleanly to open full sky for the 2-tier tree
            [1460, null, -2.36, -0.142],     // attentive bounce on r1
            [1790, null, -2.42, -0.148],     // watches r2 ("nice, two!")
            [2050, null, -2.28, -0.132],     // tier-2 r3! excited perk
            [2350, 'snap', -2.18, -0.120],   // tier-2 r4! delighted pop (clears ear & lower row!)
            [2560, 'in', -2.40, -0.146],     // joyful admiring dip
            [2740, 'snap', -2.22, -0.126],   // happy giggle bounce
            [2920, 'out', -2.38, -0.144],    // watches outer tier zip inward
            [3250, null, -2.40, -0.146],     // watches branches slurp & cluster fold
            [3580, 'snap', -1.98, -0.100],   // cluster snaps together! eager brow lift!
            [4010, null, -2.02, -0.106],     // stays poised wide open until cluster strikes brow!
            [4115, 'hit', -2.48, -0.156],    // heavy contact right as cluster plunges past brow!
            [4235, 'snap', -2.84, -0.188],   // EXTRA-HEAVY megathread catch squash!
            [4435, null, -2.76, -0.180],     // savors deep blissful crescent grin
            [4700, 'out', -1.92, -0.096],    // triumphant buoyant rebound
            [PERIOD, 'hold', ...SEAM_Y],
        ],
        bodyX: [
            [0, 'hold', ...SEAM_X],
            [195, 'snap', -0.04, 0.44, 2.2],
            [505, 'out', -0.44, -0.08, -0.4],
            [735, 'launch', -0.44, -0.26, -1.5],
            [895, null, -0.22, 0.28, 1.5],   // smooth forward follow-through on brow-ping
            [1095, 'out', -0.72, -0.42, -2.4], // tracks post arcing far left
            [1460, null, -0.46, -0.06, -0.3],  // tracks r1
            [1790, null, -0.32, 0.18, 1.0],    // tracks r2
            [2060, null, -0.16, 0.44, 2.4],    // r3 lean right
            [2360, null, -0.06, 0.56, 3.0],    // r4 wow lean further right (smooth, zero snap kink)
            [2580, 'out', -0.50, -0.34, -2.0], // smooth admiring sweep left
            [2820, null, -0.26, 0.26, 1.5],    // joyful giggle rock right
            [3250, null, -0.44, -0.08, -0.5],  // centers as cluster folds
            [3585, 'snap', -0.46, -0.18, -1.1],
            [4015, 'out', -0.44, 0.02, 0.1],
            [4240, null, -0.48, -0.12, -0.7],  // centered heavy catch
            [4705, 'out', -0.42, 0.14, 0.8],
            [PERIOD, 'hold', ...SEAM_X],
        ],
        face: [
            [0, 'hold', ...SEAM_FACE],
            [205, 'snap', 1.16, 0.24, 0.42, 0.60, 6.8, 0.24, 0],
            [520, 'out', 0.80, 0.12, 0.24, 0.48, 5.2, 0, 0],
            [745, 'launch', 0.24, -0.14, -0.36, 0.22, 1.8, 0, 0],  // focused coil
            [895, null, 1.16, 0.16, 0.76, 0.48, 5.8, 0.42, 0],     // flush brow-ping + follow-through!
            [1085, 'out', 0.78, -0.04, 0.14, 0.56, 6.4, 0, 0],
            [1470, null, 0.94, 0.06, 0.20, 0.72, 8.0, 0, 0],       // smile grows on r1
            [1800, null, 1.02, 0.14, 0.24, 0.86, 9.6, 0, 0],       // smile grows on r2
            [2065, null, 1.14, 0.18, 0.30, 1.04, 11.6, 0.26, 0],   // excited perk on r3!
            [2365, 'snap', 1.18, 0.18, 0.34, 1.18, 13.0, 0.48, 0], // thrilled beam + kick on r4!
            [2585, null, 1.12, -0.04, 0.32, 1.20, 13.2, 0.18, 0],
            [2830, null, 1.06, 0.10, 0.30, 1.16, 12.8, 0, 0],
            [3260, null, 0.94, 0.04, 0.28, 0.96, 10.6, 0, 0],      // watches collapse intently
            [3595, 'snap', 1.12, 0.08, 0.76, 1.04, 11.6, 0.22, 0], // brow opens wide for cluster!
            [4015, null, 1.02, 0.08, 0.78, 1.00, 11.2, 0.12, 0],
            [4120, null, 0.60, -0.02, 0.10, 1.12, 12.6, 0, 0],     // contact!
            [4240, 'snap', 0.18, -0.10, -0.10, 1.18, 13.6, 0, 0],  // BIG blissful megathread grin
            [4445, null, 0.26, -0.08, -0.06, 1.18, 13.6, 0, 0],
            [4710, 'out', 1.00, 0.08, 0.38, 0.94, 10.6, 0.16, 0],
            [PERIOD, 'hold', ...SEAM_FACE],
        ],
        eye: [
            [0, 'hold', ...SEAM_EYE],
            [180, 'snap', 4.52, 1.46, 1.00, -0.10, 0.95],
            [495, 'out', 4.32, 0.46, 1.06, -0.04, 0.97],
            [735, 'launch', 2.25, 0.42, 0.86, 0.06, 1.04], // keen focus coil
            [890, null, 4.38, 0.34, 1.06, -0.04, 0.96],    // bright ping look
            [1090, 'out', 4.26, -1.00, 1.04, -0.08, 0.97], // zips far left with post
            [1460, null, 4.34, 0.04, 1.14, -0.02, 0.96],   // counts r1
            [1790, null, 4.36, 0.44, 1.08, 0.02, 0.96],    // counts r2
            [2050, null, 4.44, 0.56, 1.24, 0.04, 0.95],    // wide-eyed counts r3!
            [2350, 'snap', 4.30, 0.46, 1.38, 0.04, 0.95],  // wide-eyed counts r4 (clear of cheek!)
            [2570, 'out', 4.34, -0.18, 1.12, -0.04, 0.95], // sweeps back across full tree
            [2740, 'snap', -0.56, 0.22, 2.08, 0.04, 0.96], // thrilled happy giggle squint!
            [2910, 'out', 4.28, 0.44, 1.12, 0.02, 0.96],   // watches collapse
            [3250, null, 4.26, 0.20, 1.14, -0.02, 0.96],
            [3580, 'snap', 4.38, 0.24, 1.20, -0.04, 0.95], // bright eager look up at cluster
            [4010, null, 4.30, 0.22, 1.18, -0.04, 0.96],
            [4115, null, 2.05, 0.16, 1.50, -0.05, 0.97],   // contact blink onset!
            [4235, 'snap', -1.02, 0.14, 2.22, -0.05, 0.96],// extra-deep blissful crescent catch!
            [4440, null, -0.94, 0.14, 2.14, -0.05, 0.96],
            [4705, 'out', 3.74, 0.62, 0.96, -0.05, 0.97],
            [PERIOD, 'hold', ...SEAM_EYE],
        ],
    });
    const END = tree.ending(LOOP_END, DURATION);

    const BPOST_X = BUNDLE[0] + BUNDLE_POST_OFF[0];
    const BPOST_Y = BUNDLE[1] + BUNDLE_POST_OFF[1];

    // Continuous ballistic post motion: entry glide -> stage hold -> flush brow-ping launch at
    // p=820 in one smooth arc -> root seat -> celebratory hover -> smooth glide into the left side
    // of the folded cluster -> upward anticipation hop before stowing behind brow.
    const POST_TRACK = rig.splineTrack([
        [ENTER_AT, 'launch', ENTER_X, 10.0, -10, STAGE_SIZE],
        [255, 'out', 25.0, 6.6, -3.2, STAGE_SIZE],
        [400, null, 18.8, 5.55, 1.8, STAGE_SIZE],
        [500, 'hold', 19.2, 5.65, 0, STAGE_SIZE],
        [820, 'hold', 19.2, 5.65, 0, STAGE_SIZE],           // flush contact with rising brow!
        [955, null, 13.4, 3.05, -8.5, 5.35],                // smooth apex — passes at speed!
        [1135, 'out', C_POST[0] - 0.14, C_POST[1] + 0.05, 1.8, C_POST_SIZE - 0.02],
        [1240, 'hold', C_POST[0], C_POST[1], 0, C_POST_SIZE],
        [2340, 'hold', C_POST[0], C_POST[1], 0, C_POST_SIZE],
        [2480, 'snap', C_POST[0] - 0.06, C_POST[1] - 0.16, -1.8, C_POST_SIZE + 0.06],
        [2840, 'out', C_POST[0], C_POST[1], 0.2, C_POST_SIZE],
        [3250, 'hold', C_POST[0], C_POST[1], 0, C_POST_SIZE],
        [3515, 'out', BPOST_X + 0.24, BPOST_Y - 0.10, -10.5, BUNDLE_POST_SIZE + 0.08], // cluster snap!
        [3610, 'hold', BPOST_X, BPOST_Y, -8, BUNDLE_POST_SIZE],
        [3750, 'hold', BPOST_X, BPOST_Y, -8, BUNDLE_POST_SIZE],
        [3850, 'hold', BPOST_X, BPOST_Y - 0.55, -8, BUNDLE_POST_SIZE],
    ]);

    // Gentle unified buoyancy across the full 5-node tree during hero admiration.
    const TREE_LIFT = rig.splineTrack([
        [2340, 'hold', 0],
        [2480, 'snap', -0.16],
        [2840, 'out', 0],
        [2920, 'hold', 0],
    ]);

    // Orthogonal 90-degree rounded-elbow lower branch from fork (FORK_X, yTop) to (R2[0], yBot).
    function lowerElbowPt(yTop, yBot, u) {
        const k = clamp(u, 0, 1);
        const cornerY0 = yBot - ELBOW_R;
        const cornerX1 = FORK_X + ELBOW_R;
        if (k <= 0.24) return [FORK_X, lerp(yTop, cornerY0, k / 0.24)];
        if (k <= 0.54) {
            const [, tip] = quadSplit([FORK_X, cornerY0], [FORK_X, yBot], [cornerX1, yBot], (k - 0.24) / 0.30);
            return tip;
        }
        return [lerp(cornerX1, R2[0], (k - 0.54) / 0.46), yBot];
    }

    function lowerElbowD(yTop, yBot, u) {
        const k = clamp(u, 0, 1);
        if (k <= 0.01) return '';
        const cornerY0 = yBot - ELBOW_R;
        const cornerX1 = FORK_X + ELBOW_R;
        if (k <= 0.24) {
            const y = lerp(yTop, cornerY0, k / 0.24);
            return `M${pt(FORK_X, yTop)}L${pt(FORK_X, y)}`;
        }
        if (k <= 0.54) {
            const [ctrl, tip] = quadSplit([FORK_X, cornerY0], [FORK_X, yBot], [cornerX1, yBot], (k - 0.24) / 0.30);
            return `M${pt(FORK_X, yTop)}L${pt(FORK_X, cornerY0)}Q${pt(ctrl[0], ctrl[1])} ${pt(tip[0], tip[1])}`;
        }
        const x = lerp(cornerX1, R2[0], (k - 0.54) / 0.46);
        return `M${pt(FORK_X, yTop)}L${pt(FORK_X, cornerY0)}Q${pt(FORK_X, yBot)} ${pt(cornerX1, yBot)}L${pt(x, yBot)}`;
    }

    // Quick tactile absorb pop on inner reply bubbles as outer replies dock back into them.
    function absorbScale(p, start, dur) {
        if (p < start || p >= start + dur) return 1;
        const q = (p - start) / dur;
        return 1 + 0.11 * Math.sin(q * Math.PI);
    }

    return tree.loopAnim({
        id: 'threads-tree-cascade',
        family: 'Threads',
        variant: 'Deep Cascade',
        order: 222,
        description: 'One brow-ping triggers a crisp 2-tier 4-reply cascade with high-contrast speech bubbles; Nook counts all four in delight before the tree accordion-folds into a readable cluster and drops into a heavy catch squash.',
        duration: DURATION,
        keyTimes: [0, 540, 1800, 2940, 3600, 4120, 4745, 5740, DURATION],
        loop: [LOOP_START, LOOP_END],
        marks: { tree: LOOP_START, done: LOOP_END },
        cycle: CYCLE,
        end: END,
        draw(p, { colors, rig: r, body, face }) {
            let content = '';

            if (p > ENTER_AT && p < 4240) {
                const liftY = p >= 2340 && p < 2920 ? TREE_LIFT(p)[0] : 0;
                const yTop = C_POST[1] + liftY;
                const yBot = R2[1] + liftY;

                // 1. Root post card pose (and shared cluster center trajectory during stow)
                let px, py, pAng, pSize;
                let stowU = 0;
                let bcx = BUNDLE[0], bcy = BUNDLE[1], bRot = 0;
                if (p < 3850) {
                    [px, py, pAng, pSize] = POST_TRACK(p);
                    if (p >= 3750) {
                        const lift = clamp((p - 3750) / 100, 0, 1);
                        bcy = BUNDLE[1] - 0.55 * EASING.smooth(lift);
                    }
                } else {
                    stowU = clamp((p - 3850) / (4235 - 3850), 0, 1);
                    [bcx, bcy, bRot] = stowPoint(body, face, [BUNDLE[0], BUNDLE[1] - 0.55, 0], stowU, {
                        slotX: 19.2, depth: 8.3, angle: -2.5,
                    });
                    const compact = lerp(1.0, 0.72, EASING.in(stowU));
                    px = bcx + BUNDLE_POST_OFF[0] * compact;
                    py = bcy + BUNDLE_POST_OFF[1] * compact;
                    pAng = bRot - 8 * compact;
                    pSize = BUNDLE_POST_SIZE;
                }

                // 2. Reply r1 (inner top, accent): unfolds along upper trunk -> absorbs r3 ->
                // stays upper-right in the folded cluster!
                let showR1 = false, r1x = R1[0], r1y = yTop, r1Ang = 0, r1Scale = 1, r1Size = R_SIZE;
                let upTipX = C_POST[0];
                if (p >= 1120 && p < 4240) {
                    showR1 = true;
                    if (p < 1460) {
                        const raw = (p - 1120) / (1460 - 1120);
                        const u = EASING.out(clamp(raw, 0, 1));
                        r1x = lerp(C_POST[0], R1[0], u);
                        r1y = yTop;
                        ({ scale: r1Scale, ang: r1Ang } = unfoldScaleAng(raw, 0.76));
                        upTipX = r1x;
                    } else if (p < 3250) {
                        r1x = R1[0];
                        r1y = yTop;
                        r1Scale = absorbScale(p, 3095, 115);
                        if (p < 3175) upTipX = R1[0];
                        else upTipX = lerp(R1[0], C_POST[0], EASING.in((p - 3175) / (3250 - 3175)));
                    } else if (p < 3580) {
                        const raw = (p - 3250) / (3580 - 3250);
                        const u = EASING.out(clamp(raw, 0, 1));
                        const pop = raw > 0.72 ? Math.sin(((raw - 0.72) / 0.28) * Math.PI) : 0;
                        r1x = lerp(R1[0], BUNDLE[0] + BUNDLE_R1_OFF[0], u);
                        r1y = lerp(C_POST[1], BUNDLE[1] + BUNDLE_R1_OFF[1], u);
                        r1Ang = lerp(0, 5, u) + 3 * pop;
                        r1Size = lerp(R_SIZE, BUNDLE_R_SIZE, u);
                        r1Scale = 1 + 0.06 * pop;
                    } else {
                        const compact = lerp(1.0, 0.72, EASING.in(stowU));
                        r1x = bcx + BUNDLE_R1_OFF[0] * compact;
                        r1y = bcy + BUNDLE_R1_OFF[1] * compact;
                        r1Ang = bRot + 5 * compact;
                        r1Size = BUNDLE_R_SIZE;
                    }
                }

                // 3. Reply r2 (inner bottom, accent): peels down-right into the 90-deg elbow ->
                // absorbs r4 -> stays lower-right in the folded cluster!
                let showR2 = false, r2x = R2[0], r2y = yBot, r2Ang = 0, r2Scale = 1, r2Size = R_SIZE;
                let loFrac = 0;
                if (p >= 1435 && p < 4240) {
                    showR2 = true;
                    if (p < 1815) {
                        const raw = (p - 1435) / (1815 - 1435);
                        const u = EASING.out(clamp(raw, 0, 1));
                        if (u <= 0.28) {
                            const q = EASING.smooth(u / 0.28);
                            r2x = lerp(C_POST[0] + 0.3, FORK_X, q);
                            r2y = lerp(yTop + 0.65, yBot - ELBOW_R, q);
                            loFrac = 0.24 * q;
                        } else {
                            loFrac = lerp(0.24, 1, (u - 0.28) / 0.72);
                            [r2x, r2y] = lowerElbowPt(yTop, yBot, loFrac);
                        }
                        ({ scale: r2Scale, ang: r2Ang } = unfoldScaleAng(raw, 0.76));
                    } else if (p < 3250) {
                        r2x = R2[0];
                        r2y = yBot;
                        r2Scale = absorbScale(p, 3120, 115);
                        if (p < 3125) loFrac = 1;
                        else if (p < 3205) loFrac = 1 - EASING.in((p - 3125) / 80);
                        else loFrac = 0;
                    } else if (p < 3580) {
                        const raw = (p - 3250) / (3580 - 3250);
                        const u = EASING.out(clamp(raw, 0, 1));
                        const pop = raw > 0.72 ? Math.sin(((raw - 0.72) / 0.28) * Math.PI) : 0;
                        r2x = lerp(R2[0], BUNDLE[0] + BUNDLE_R2_OFF[0], u);
                        r2y = lerp(R2[1], BUNDLE[1] + BUNDLE_R2_OFF[1], u);
                        r2Ang = lerp(0, 12, u) + 3 * pop;
                        r2Size = lerp(R_SIZE, BUNDLE_R_SIZE, u);
                        r2Scale = 1 + 0.06 * pop;
                    } else {
                        const compact = lerp(1.0, 0.72, EASING.in(stowU));
                        r2x = bcx + BUNDLE_R2_OFF[0] * compact;
                        r2y = bcy + BUNDLE_R2_OFF[1] * compact;
                        r2Ang = bRot + 12 * compact;
                        r2Size = BUNDLE_R_SIZE;
                    }
                }

                // 4. Reply r3 (outer top, high-contrast text): bursts opaque from behind r1 -> zips cleanly back inside r1
                let showR3 = false, r3x = R3[0], r3y = yTop, r3Ang = 0, r3Scale = 1;
                let r3TipX = R1[0];
                if (p >= 1840 && p < 3120) {
                    showR3 = true;
                    if (p < 2150) {
                        const raw = (p - 1840) / (2150 - 1840);
                        const u = EASING.out(clamp(raw, 0, 1));
                        r3x = lerp(R1[0], R3[0], u);
                        r3y = yTop;
                        ({ scale: r3Scale, ang: r3Ang } = unfoldScaleAng(raw, 0.76));
                        r3TipX = r3x;
                    } else if (p < 2900) {
                        r3x = R3[0];
                        r3y = yTop;
                        r3TipX = R3[0];
                    } else {
                        const raw = (p - 2900) / (3120 - 2900);
                        const u = EASING.in(clamp(raw, 0, 1));
                        r3x = lerp(R3[0], R1[0], u);
                        r3y = yTop;
                        r3Ang = lerp(0, 7, u);
                        r3Scale = lerp(1.0, 0.76, u);
                        r3TipX = r3x;
                    }
                }

                // 5. Reply r4 (outer bottom, high-contrast text): bursts opaque from behind r2 -> zips cleanly back inside r2
                let showR4 = false, r4x = R4[0], r4y = yBot, r4Ang = 0, r4Scale = 1;
                let r4TipX = R2[0];
                if (p >= 2090 && p < 3145) {
                    showR4 = true;
                    if (p < 2400) {
                        const raw = (p - 2090) / (2400 - 2090);
                        const u = EASING.out(clamp(raw, 0, 1));
                        r4x = lerp(R2[0], R4[0], u);
                        r4y = yBot;
                        ({ scale: r4Scale, ang: r4Ang } = unfoldScaleAng(raw, 0.76));
                        r4TipX = r4x;
                    } else if (p < 2925) {
                        r4x = R4[0];
                        r4y = yBot;
                        r4TipX = R4[0];
                    } else {
                        const raw = (p - 2925) / (3145 - 2925);
                        const u = EASING.in(clamp(raw, 0, 1));
                        r4x = lerp(R4[0], R2[0], u);
                        r4y = yBot;
                        r4Ang = lerp(0, 7, u);
                        r4Scale = lerp(1.0, 0.76, u);
                        r4TipX = r4x;
                    }
                }

                // 6. Combined orthogonal accent spine (every segment tip locked strictly behind its bubble!)
                let spineD = '';
                if (upTipX > C_POST[0] + 0.2) {
                    spineD += `M${pt(px, py)}L${pt(upTipX, yTop)}`;
                }
                if (loFrac > 0.01) {
                    spineD += lowerElbowD(yTop, yBot, loFrac);
                }
                if (r3TipX > R1[0] + 0.2) {
                    spineD += `M${pt(R1[0], yTop)}L${pt(r3TipX, yTop)}`;
                }
                if (r4TipX > R2[0] + 0.2) {
                    spineD += `M${pt(R2[0], yBot)}L${pt(r4TipX, yBot)}`;
                }
                content += spineMarkup(spineD, colors, { width: SPINE_W });

                // 7. Crisp bg-haloed reply speech bubbles: tier-2 (text) drawn behind tier-1 (accent)
                // so the opaque unfold/absorb stays hidden behind parent and every icon silhouette
                // reads unmistakably separate from the thread stems at 32px.
                if (showR4) {
                    content += replyMarkup(r, colors, {
                        cx: r4x, cy: r4y, size: R_SIZE, angle: r4Ang,
                        scale: r4Scale, color: colors.text, haloWidth: REPLY_HALO,
                    });
                }
                if (showR3) {
                    content += replyMarkup(r, colors, {
                        cx: r3x, cy: r3y, size: R_SIZE, angle: r3Ang,
                        scale: r3Scale, color: colors.text, haloWidth: REPLY_HALO,
                    });
                }
                if (showR2) {
                    content += replyMarkup(r, colors, {
                        cx: r2x, cy: r2y, size: r2Size, angle: r2Ang,
                        scale: r2Scale, color: colors.accent, haloWidth: REPLY_HALO,
                    });
                }
                if (showR1) {
                    content += replyMarkup(r, colors, {
                        cx: r1x, cy: r1y, size: r1Size, angle: r1Ang,
                        scale: r1Scale, color: colors.accent, haloWidth: REPLY_HALO,
                    });
                }

                // 8. Root post card drawn last on top with its opaque bg backing & crisp border halo.
                content += postMarkup(r, colors, { cx: px, cy: py, size: pSize, angle: pAng });
            }

            // Route to `behind` at p=3810 while the lifted cluster is high in open sky (+2.0u above
            // Nook's brow), so the whole folded tree drops behind pocketMaskMarkup with zero pop.
            return p < 3810 ? { behind: '', overlay: content } : { behind: content, overlay: '' };
        },
    });
});
