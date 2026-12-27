'use strict';
(function (root, factory) {
    const node = typeof module !== 'undefined' && module.exports;
    const rig = node ? require('../rig.js') : root.NookRig;
    const tree = node ? require('./families/threads.js') : root.NookFamilies['threads'];
    rig.defineAnim(factory(rig, tree), root, node && module);
})(typeof globalThis !== 'undefined' ? globalThis : this, function (rig, tree) {
    // Reply Tree 4 — Runaway Thread:
    // Nook brow-pings a post into a tidy 2-reply tree matching Branch & Stow and beams proudly —
    // then reply after reply refuses to stop blooming! As waves of crisp bg-haloed speech bubbles
    // cascade endlessly rightward, the camera pans smoothly left across three rhythmic sub-trees
    // while Nook ducks back-left in wide startled O-eye shock, darting its gaze at the torrent.
    // When the expansion finally halts, Nook blinks in disbelief, zips the visible branches into
    // its pocket, and reels the off-screen root post back in along a taut thread for a relieved catch.
    const {
        LOOP_START, ENTER_AT, ENTER_X, STAGE_SIZE,
        SEAM_Y, SEAM_X, SEAM_FACE, SEAM_EYE,
        postMarkup, replyMarkup, spineMarkup, stowPoint, quadSplit, unfoldScaleAng,
        clamp, lerp, smoothstep, EASING, pt,
    } = tree;
    const PERIOD = 6400;
    const LOOP_END = LOOP_START + PERIOD; // 6940
    const DURATION = LOOP_END + 880;      // 7820

    // World-space geometry of the runaway 2-row Reply Tree.
    // Slightly higher row placement (Y_TOP=2.75, Y_BOT=6.60) paired with Nook's startled duck
    // gives generous open-sky daylight above Nook's ear as lower-row bubbles pan past, keeps
    // >= 5.0u diagonal clearance between staggered top/bottom bubbles, and parks cleanly at
    // CAM_FINAL with zero left-edge cropped icons and all final bottom bubbles clear of Nook's ear.
    const Y_TOP = 2.75;
    const Y_BOT = 6.60;
    const ROOT_X = 8.6;
    const POST_SIZE = 4.8;
    const R_SIZE = 4.60;
    const SPINE_W = 1.12;
    const REPLY_HALO = 0.85;
    const ELBOW_R = 1.80;

    // World tree topology (3 rhythmic branching sub-trees scrolling smoothly past):
    //   post(8.6) ── r1(18.0,A) ── r3(26.8,T) ── r5(35.8,A) ── r7(45.6,T) ── r9(55.6,A) ── r11(66.8,T) ── r13(75.6,A) ── r15(84.0,T) ──>
    //       ╰(13.8)── r2(23.0,A) ── r4(31.6,T)      ╰(39.8)── r6(49.6,A)                         ╰(71.4)── r10(79.2,A) ── r12(87.2,T) ──>
    // At CAM_FINAL = 59.6:
    //   - r9 (-4.0) and r6 (-10.0) are 100% off-screen left (zero edge clipping)
    //   - On screen: top r11(7.2), r13(16.0), r15(24.4); Fork3(11.8) -> bot r10(19.6), r12(27.6)
    //   - r10 sits 7u right of Nook's upright ear when Nook lifts to slurp!
    const CAM_FINAL = 59.6;
    const TOP_NODES = [
        { x: 18.0, px: ROOT_X, start: 1120, end: 1400, tone: 'accent', stow: null },
        { x: 26.8, px: 18.0,   start: 1860, end: 2080, tone: 'text',   stow: null },
        { x: 35.8, px: 26.8,   start: 2230, end: 2430, tone: 'accent', stow: null },
        { x: 45.6, px: 35.8,   start: 2530, end: 2730, tone: 'text',   stow: null },
        { x: 55.6, px: 45.6,   start: 2830, end: 3030, tone: 'accent', stow: null },
        { x: 66.8, px: 55.6,   start: 3120, end: 3320, tone: 'text',   stow: [4790, 5045, 18.4] },
        { x: 75.6, px: 66.8,   start: 3380, end: 3580, tone: 'accent', stow: [4670, 4920, 19.4] },
        { x: 84.0, px: 75.6,   start: 3590, end: 3780, tone: 'text',   stow: [4560, 4810, 20.6] },
    ];
    const BOT_NODES = [
        { x: 23.0, forkX: 13.8, px: ROOT_X, start: 1380, end: 1660, tone: 'accent', stow: null },
        { x: 31.6, forkX: null, px: 23.0,   start: 2000, end: 2220, tone: 'text',   stow: null },
        { x: 49.6, forkX: 39.8, px: 39.8,   start: 2580, end: 2820, tone: 'accent', stow: null },
        { x: 79.2, forkX: 71.4, px: 71.4,   start: 3250, end: 3490, tone: 'accent', stow: [4500, 4750, 19.8] },
        { x: 87.2, forkX: null, px: 79.2,   start: 3530, end: 3740, tone: 'text',   stow: [4420, 4670, 21.0] },
    ];

    // Smooth leftward camera pan triggered as r4 pushes off-screen right; sweeps across all three
    // sub-trees and brakes cleanly to rest at CAM_FINAL with a subtle comedic overshoot.
    const CAM_X = rig.splineTrack([
        [0, 'hold', 0],
        [2040, 'hold', 0],
        [2440, null, 13.6],
        [2920, null, 29.8],
        [3420, null, 47.4],
        [3790, 'out', CAM_FINAL + 0.55],
        [3910, 'hold', CAM_FINAL],
        [PERIOD, 'hold', CAM_FINAL],
    ]);

    // Startled O-eye morph track: [morph, cx, cy, rx, ry].
    // Matches archBaseRef(0.90, 0.86) at O_EYE_START and archBaseRef(0.50, 0.90) at O_EYE_END.
    const O_EYE_START = 2240;
    const O_EYE_END = 4050;
    const O_EYE = rig.splineTrack([
        [O_EYE_START, 'launch', 0, 16.90, 18.14, 3.55, 3.55],
        [2370, 'snap', 1, 17.30, 16.45, 2.90, 3.10],  // WIDE startled O-eye shock!
        [2670, null,   1, 15.95, 16.40, 2.80, 3.00],  // darts left tracking scrolling branch
        [2970, null,   1, 17.35, 16.35, 2.90, 3.10],  // whips right as next wave bursts!
        [3270, null,   1, 15.90, 16.40, 2.85, 3.05],  // whips left watching the endless stream
        [3580, null,   1, 17.40, 16.30, 2.95, 3.15],  // HUGE shocked O-eye on final wave!
        [3840, 'hold', 1, 16.95, 16.35, 2.85, 3.05],  // stunned freeze as runaway stops
        [3940, 'hold', 1, 16.85, 16.40, 2.80, 2.95],
        [O_EYE_END, 'out', 0, 16.50, 18.10, 3.78, 3.78],
    ]);

    // Cycle clock p in [0..6400ms]:
    //   0..1070:    shared post entry & flush brow-ping launch to root (8.6, 2.75)
    //   1070..1860: normal r1 + r2 fake-out matching Branch & Stow -> Nook grins proudly ("done!")
    //   1860..2240: r3 + r4 burst out -> grin drops, wide startled double-take!
    //   2240..3910: IT KEEPS EXPANDING! r5..r15 + forks + stubs pan leftward; Nook ducks back-left
    //               with flattened ears (clearing lower bubbles!) and wide darting O-eye shock
    //   3910..4340: stunned pause -> O-eye unwinds -> incredulous blink -> determined brow lift
    //   4340..5325: branches retract cleanly behind r12..r11, then taut thread reels the off-screen
    //               root post straight back in from the left into Nook's pocket!
    //   5325..6400: MASSIVE relieved catch squash, blissful crescent grin, rebound, exact seam settle
    const CYCLE = tree.splines({
        bodyY: [
            [0, 'hold', ...SEAM_Y],
            [185, 'snap', -1.86, -0.090],     // reactive eager perk on arrival
            [500, 'out', -2.18, -0.120],
            [735, 'launch', -2.62, -0.170],   // tight spring coil
            [885, null, -1.36, -0.044],       // smooth upward brow-ping kissing post flush @820!
            [1070, 'out', -2.44, -0.150],     // drops cleanly for normal tree bloom
            [1420, null, -2.42, -0.148],      // attentive watch clearing r2 elbow unfold
            [1720, 'snap', -2.16, -0.120],    // fake-out satisfied perk ("all done!")
            [1960, 'snap', -2.46, -0.152],    // WAIT — r3?! startled drop!
            [2230, null, -2.54, -0.162],      // r4 too?!
            [2390, 'snap', -2.60, -0.170],    // WHOA!! startled duck (clears bubbles & tile edge!)
            [2740, null, -2.54, -0.164],      // flinches watching r5/r6 stream past
            [3080, null, -2.62, -0.172],      // ducks deeper on wave 3!
            [3480, null, -2.56, -0.166],      // flinches on final wave!
            [3860, null, -2.58, -0.168],      // stunned freeze
            [4080, 'out', -2.44, -0.150],     // relaxes slightly for incredulous blink
            [4340, 'snap', -2.06, -0.108],    // determined wide brow lift for ribbon slurp!
            [4540, null, -2.08, -0.110],      // poised wide open as r12/r15 dive in
            [4665, 'hit', -2.36, -0.142],     // gulp 1 (r12/r15)
            [4760, 'out', -2.16, -0.120],
            [4850, 'hit', -2.44, -0.150],     // gulp 2 (r10/r13)
            [4935, 'out', -2.20, -0.124],
            [4995, 'hit', -2.48, -0.154],     // gulp 3 (r11)
            [5115, 'out', -2.18, -0.122],     // opens up wide for returning root post!
            [5235, 'hit', -2.56, -0.164],     // heavy contact on root post!
            [5330, 'snap', -2.82, -0.186],    // MASSIVE exhausted-relieved catch squash!
            [5580, null, -2.74, -0.180],      // savors relieved deep crescent grin
            [5860, 'out', -1.94, -0.098],     // triumphant buoyant rebound
            [PERIOD, 'hold', ...SEAM_Y],
        ],
        bodyX: [
            [0, 'hold', ...SEAM_X],
            [195, 'snap', -0.04, 0.44, 2.2],
            [505, 'out', -0.44, -0.08, -0.4],
            [735, 'launch', -0.44, -0.26, -1.5],
            [895, null, -0.22, 0.28, 1.5],
            [1095, 'out', -0.68, -0.36, -2.0],
            [1420, null, -0.38, 0.12, 0.6],
            [1730, 'snap', -0.26, 0.34, 1.9],     // fake-out proud lean right
            [1965, 'snap', -0.50, -0.24, -1.5],   // double-take jolt back!
            [2230, null, -0.56, -0.42, -3.1],     // pulling back on r4
            [2395, 'snap', -0.54, -0.56, -4.4],   // startled recoil back-left (generous tile margin!)
            [2740, null, -0.48, -0.46, -3.6],     // startled rock watching stream
            [3080, null, -0.56, -0.58, -4.6],     // recoils deeper on wave 3!
            [3480, null, -0.50, -0.50, -3.9],     // disbelief rock on final wave
            [3860, null, -0.52, -0.54, -4.2],     // stunned hold
            [4120, 'out', -0.46, -0.24, -1.6],    // recovers during incredulous blink
            [4345, 'snap', -0.42, 0.08, 0.4],     // centers squarely under brow slot!
            [4670, null, -0.34, 0.18, 1.0],
            [4855, null, -0.44, 0.02, 0.1],
            [5000, null, -0.52, -0.14, -0.8],
            [5335, null, -0.48, -0.12, -0.7],     // grounded heavy final catch
            [5865, 'out', -0.42, 0.12, 0.7],
            [PERIOD, 'hold', ...SEAM_X],
        ],
        face: [
            [0, 'hold', ...SEAM_FACE],
            [205, 'snap', 1.16, 0.24, 0.42, 0.60, 6.8, 0.24, 0],
            [520, 'out', 0.80, 0.12, 0.24, 0.48, 5.2, 0, 0],
            [745, 'launch', 0.24, -0.14, -0.36, 0.22, 1.8, 0, 0],
            [895, null, 1.16, 0.16, 0.76, 0.48, 5.8, 0.42, 0],
            [1085, 'out', 0.72, -0.04, 0.14, 0.56, 6.4, 0, 0],
            [1430, null, 0.76, 0.08, 0.20, 0.76, 8.4, 0, 0],
            [1735, null, 1.06, 0.12, 0.26, 0.94, 10.2, 0.20, 0],   // fake-out proud grin!
            [1975, 'snap', 1.08, -0.12, 0.34, 0.14, 1.0, 0, 0],    // smile drops on r3!
            [2240, null, 0.62, -0.24, 0.32, -0.12, -4.0, 0, 0],    // startled ear pull-back
            [2400, 'snap', 0.32, -0.34, 0.34, -0.20, -6.5, 0.24, 0], // shocked duck (ears stay clear of sky!)
            [2745, null, 0.42, -0.26, 0.32, -0.18, -6.0, 0, 0],
            [3085, null, 0.28, -0.36, 0.36, -0.22, -7.0, 0.18, 0], // bigger shock wave!
            [3485, null, 0.38, -0.30, 0.34, -0.22, -7.0, 0, 0],
            [3870, null, 0.34, -0.28, 0.32, -0.20, -6.5, 0, 0],    // frozen stunned hold
            [4130, 'out', 0.68, -0.14, 0.18, -0.06, -2.0, 0, 0],   // incredulous blink recovery
            [4350, 'snap', 0.96, 0.08, 0.78, 0.62, 7.2, 0.18, 0],  // opens brow WIDE for slurp!
            [4545, null, 0.96, 0.08, 0.78, 0.72, 8.2, 0, 0],
            [4675, null, 0.64, 0.04, 0.32, 0.84, 9.4, 0, 0],       // gulp 1
            [4765, null, 0.86, 0.04, 0.72, 0.82, 9.2, 0, 0],
            [4860, null, 0.58, 0.00, 0.26, 0.94, 10.6, 0, 0],      // gulp 2
            [4940, null, 0.84, -0.02, 0.72, 0.92, 10.4, 0, 0],
            [5005, null, 0.54, -0.04, 0.22, 1.04, 11.8, 0, 0],     // gulp 3
            [5125, null, 0.84, -0.04, 0.74, 1.04, 11.8, 0, 0],
            [5245, null, 0.54, -0.06, 0.10, 1.14, 13.0, 0, 0],     // final anchor post contact!
            [5340, 'snap', 0.18, -0.10, -0.10, 1.16, 13.4, 0, 0],  // MASSIVE relieved grin!
            [5585, null, 0.28, -0.08, -0.06, 1.16, 13.2, 0, 0],
            [5870, 'out', 0.98, 0.08, 0.38, 0.94, 10.6, 0.14, 0],
            [PERIOD, 'hold', ...SEAM_FACE],
        ],
        eye: [
            [0, 'hold', ...SEAM_EYE],
            [180, 'snap', 4.52, 1.46, 1.00, -0.10, 0.95],
            [495, 'out', 4.32, 0.46, 1.06, -0.04, 0.97],
            [735, 'launch', 2.25, 0.42, 0.86, 0.06, 1.04],
            [890, null, 4.38, 0.34, 1.06, -0.04, 0.96],
            [1090, 'out', 4.26, -0.96, 1.04, -0.08, 0.97],
            [1420, null, 4.34, 0.24, 1.12, -0.02, 0.96],
            [1725, 'snap', 4.28, 0.56, 1.22, 0.02, 0.96],   // fake-out proud smile look
            [1960, 'snap', 4.56, 1.02, 1.00, 0.04, 0.93],   // startled wide double-take!
            // Pinned to exact archBaseRef(0.90, 0.86) at O_EYE_START=2240 for bit-exact O-eye morph:
            [O_EYE_START, 'hold', 4.00, 0.90, 0.86, 0, 1.00],
            // Pinned to exact archBaseRef(0.50, 0.90) at O_EYE_END=4050 when O-eye unwinds cleanly:
            [O_EYE_END, 'hold', 4.00, 0.50, 0.90, 0, 1.00],
            // Crisp incredulous blink after the runaway finally stops!
            [4130, 'land', -0.54, 0.46, 0.84, 0, 1.06],
            [4195, 'hold', -0.50, 0.46, 0.84, 0, 1.06],
            [4340, 'snap', 4.36, 0.34, 1.18, -0.04, 0.95],  // wide determined eyes for slurp!
            [4540, null, 4.32, 0.48, 1.18, -0.02, 0.96],
            [4665, 'snap', 1.80, 0.42, 1.48, 0.02, 0.98],   // gulp blink 1
            [4760, 'out', 4.24, 0.22, 1.16, -0.02, 0.96],
            [4850, 'snap', 1.60, 0.16, 1.54, 0.00, 0.98],   // gulp blink 2
            [4935, 'out', 4.22, -0.10, 1.16, -0.04, 0.96],
            [4995, 'snap', 1.45, -0.18, 1.58, -0.02, 0.98], // gulp blink 3
            [5115, 'out', 4.18, -0.36, 1.16, -0.06, 0.96],  // spots root post zipping in from left!
            [5235, null, 2.00, 0.12, 1.50, -0.05, 0.97],    // final anchor contact onset
            [5330, 'snap', -0.94, 0.14, 2.14, -0.05, 0.96], // MASSIVE relieved crescent grin (clean gap!)
            [5585, null, -0.88, 0.14, 2.10, -0.05, 0.96],
            [5865, 'out', 3.74, 0.62, 0.96, -0.05, 0.97],
            [PERIOD, 'hold', ...SEAM_EYE],
        ],
    });
    const END = tree.ending(LOOP_END, DURATION);

    // Post card track in screen space for opening entry + brow-ping launch to ROOT_X (p < 1240);
    // once seated at root, it rides the shared world camera pan off the left wall, then rockets
    // back in from the left at p=4970..5310 reeled in along the taut accent thread!
    const POST_TRACK = rig.splineTrack([
        [ENTER_AT, 'launch', ENTER_X, 10.0, -10, STAGE_SIZE],
        [255, 'out', 25.0, 6.6, -3.2, STAGE_SIZE],
        [400, null, 18.8, 5.55, 1.8, STAGE_SIZE],
        [500, 'hold', 19.2, 5.65, 0, STAGE_SIZE],
        [820, 'hold', 19.2, 5.65, 0, STAGE_SIZE],           // flush contact with rising brow!
        [955, null, 13.6, 2.85, -8.5, 5.45],                // smooth ballistic apex
        [1135, 'out', ROOT_X - 0.14, Y_TOP + 0.04, 1.8, POST_SIZE - 0.02],
        [1240, 'hold', ROOT_X, Y_TOP, 0, POST_SIZE],
    ]);

    function elbowPt(forkX, targetX, u) {
        const k = clamp(u, 0, 1);
        const cornerY0 = Y_BOT - ELBOW_R;
        const cornerX1 = forkX + ELBOW_R;
        if (k <= 0.24) return [forkX, lerp(Y_TOP, cornerY0, k / 0.24)];
        if (k <= 0.54) {
            const [, tip] = quadSplit([forkX, cornerY0], [forkX, Y_BOT], [cornerX1, Y_BOT], (k - 0.24) / 0.30);
            return tip;
        }
        return [lerp(cornerX1, targetX, (k - 0.54) / 0.46), Y_BOT];
    }

    function elbowD(forkX, targetX, u, cam) {
        const k = clamp(u, 0, 1);
        if (k <= 0.01) return '';
        const fx = forkX - cam;
        const tx = targetX - cam;
        if (tx < -4.5 || fx > 36.5) return '';
        const cornerY0 = Y_BOT - ELBOW_R;
        const cornerX1 = fx + ELBOW_R;
        if (k <= 0.24) {
            const y = lerp(Y_TOP, cornerY0, k / 0.24);
            return `M${pt(fx, Y_TOP)}L${pt(fx, y)}`;
        }
        if (k <= 0.54) {
            const [ctrl, tip] = quadSplit([fx, cornerY0], [fx, Y_BOT], [cornerX1, Y_BOT], (k - 0.24) / 0.30);
            return `M${pt(fx, Y_TOP)}L${pt(fx, cornerY0)}Q${pt(ctrl[0], ctrl[1])} ${pt(tip[0], tip[1])}`;
        }
        const x = lerp(cornerX1, tx, (k - 0.54) / 0.46);
        return `M${pt(fx, Y_TOP)}L${pt(fx, cornerY0)}Q${pt(fx, Y_BOT)} ${pt(cornerX1, Y_BOT)}L${pt(x, Y_BOT)}`;
    }

    return tree.loopAnim({
        id: 'threads-tree-runaway',
        family: 'Threads',
        variant: 'Runaway Thread',
        order: 223,
        description: 'A normal 2-reply bloom refuses to stop expanding; waves of crisp reply bubbles cascade endlessly leftward across the sky while Nook ducks back in startled O-eye shock, blinks in disbelief, and reels the whole thread into its pocket.',
        duration: DURATION,
        keyTimes: [0, 540, 1740, 2400, 3260, 4160, 4850, 5860, DURATION],
        loop: [LOOP_START, LOOP_END],
        marks: { tree: LOOP_START, done: LOOP_END },
        cycle: CYCLE,
        end: END,
        draw(p, { colors, rig: r, body, face }) {
            let content = '';
            let eyeCustom = null;

            // Continuous startled O-eye morph during the runaway expansion shock window.
            if (p > O_EYE_START && p < O_EYE_END) {
                const [morph, cx, cy, rx, ry] = O_EYE(p);
                const blend = smoothstep(O_EYE_START, O_EYE_END, p);
                eyeCustom = r.eyeMorphArc({
                    morph, cx, cy, rx, ry,
                    startDeg: 90, sweepDeg: 360, strokeWidth: 3.05,
                    color: colors.accent,
                    archGazeX: lerp(0.90, 0.50, blend),
                    archLift: lerp(0.86, 0.90, blend),
                });
            }

            if (p > ENTER_AT && p < 5320) {
                const cam = CAM_X(p)[0];
                const slurp = p >= 4340;

                // 1. Root post pose: entry/launch -> rides pan off left edge -> reeled back in last!
                let showPost = false, px = ROOT_X - cam, py = Y_TOP, pAng = 0, pSize = POST_SIZE;
                if (p < 1240) {
                    showPost = true;
                    [px, py, pAng, pSize] = POST_TRACK(p);
                } else if (p < 4340) {
                    px = ROOT_X - cam;
                    py = Y_TOP;
                    showPost = px > -3.1 && px < 35.1;
                } else if (p >= 4970 && p < 5310) {
                    showPost = true;
                    pSize = 4.9;
                    if (p < 5110) {
                        const u = EASING.out((p - 4970) / (5110 - 4970));
                        px = lerp(-3.6, 14.2, u);
                        py = lerp(Y_TOP, 3.6, u);
                        pAng = lerp(-12, 4, u);
                    } else {
                        const u = clamp((p - 5110) / (5310 - 5110), 0, 1);
                        [px, py, pAng] = stowPoint(body, face, [14.2, 3.6, 4], u, {
                            slotX: 18.6, depth: 8.1, angle: -2,
                        });
                    }
                }

                // 2. Live screen positions for visible top & bottom reply bubbles (culled tightly
                // outside [-3.0..35.0] so peak SVG element count stays <= 12 on every frame).
                const topDrawn = [];
                let topMaxScreenX = -10;
                const topMinScreenX = showPost && p < 4340 ? px : -3.5;
                let r11Live = [66.8 - cam, Y_TOP];

                for (let i = 0; i < TOP_NODES.length; i++) {
                    const n = TOP_NODES[i];
                    if (p < n.start) continue;
                    let sx = n.x - cam, sy = Y_TOP, ang = 0, scale = 1;
                    let visible = true;
                    if (p < n.end) {
                        const raw = (p - n.start) / (n.end - n.start);
                        const u = EASING.out(clamp(raw, 0, 1));
                        sx = lerp(n.px, n.x, u) - cam;
                        ({ scale, ang } = unfoldScaleAng(raw, 0.76));
                    } else if (slurp) {
                        if (!n.stow) {
                            visible = false;
                        } else {
                            const [s0, s1, slotX] = n.stow;
                            if (p >= s1) {
                                visible = false;
                            } else if (p >= s0 - 55 && p < s0) {
                                const q = EASING.out((p - (s0 - 55)) / 55);
                                sy = Y_TOP - 0.32 * q;
                                ang = -2.5 * q;
                            } else if (p >= s0) {
                                const u = clamp((p - s0) / (s1 - s0), 0, 1);
                                [sx, sy, ang] = stowPoint(body, face, [n.x - cam, Y_TOP - 0.32, -2.5], u, {
                                    slotX, depth: 8.1, angle: -4,
                                });
                            }
                        }
                    }
                    if (i === 5) r11Live = [sx, sy];
                    if (!slurp) {
                        topMaxScreenX = Math.max(topMaxScreenX, sx);
                    }
                    if (visible && sx > -3.0 && sx < 35.0) {
                        topDrawn.push({
                            cx: sx, cy: sy, angle: ang, scale,
                            color: n.tone === 'accent' ? colors.accent : colors.text,
                        });
                    }
                }

                const botDrawn = [];
                const botForkSegs = [];
                for (let i = 0; i < BOT_NODES.length; i++) {
                    const n = BOT_NODES[i];
                    if (p < n.start) continue;
                    let sx = n.x - cam, sy = Y_BOT, ang = 0, scale = 1;
                    let visible = true;
                    if (p < n.end) {
                        const raw = (p - n.start) / (n.end - n.start);
                        const u = EASING.out(clamp(raw, 0, 1));
                        if (n.forkX !== null) {
                            let loFrac;
                            if (u <= 0.28) {
                                const q = EASING.smooth(u / 0.28);
                                sx = lerp(n.forkX - 3.6, n.forkX, q) - cam;
                                sy = lerp(Y_TOP + 0.65, Y_BOT - ELBOW_R, q);
                                loFrac = 0.24 * q;
                            } else {
                                loFrac = lerp(0.24, 1, (u - 0.28) / 0.72);
                                const [wx, wy] = elbowPt(n.forkX, n.x, loFrac);
                                sx = wx - cam;
                                sy = wy;
                            }
                            botForkSegs.push(elbowD(n.forkX, n.x, loFrac, cam));
                        } else {
                            sx = lerp(n.px, n.x, u) - cam;
                            const ax = n.px - cam;
                            if (sx > -3.5 && ax < 35.5) {
                                botForkSegs.push(`M${pt(Math.max(-3.5, ax), Y_BOT)}L${pt(Math.min(35.5, sx), Y_BOT)}`);
                            }
                        }
                        ({ scale, ang } = unfoldScaleAng(raw, 0.76));
                    } else if (!slurp) {
                        if (n.forkX !== null) {
                            botForkSegs.push(elbowD(n.forkX, n.x, 1, cam));
                        } else {
                            const ax = n.px - cam;
                            if (sx > -3.5 && ax < 35.5) {
                                botForkSegs.push(`M${pt(Math.max(-3.5, ax), Y_BOT)}L${pt(Math.min(35.5, sx), Y_BOT)}`);
                            }
                        }
                    } else {
                        if (!n.stow) {
                            visible = false;
                        } else {
                            const [s0, s1, slotX] = n.stow;
                            if (p >= s1) {
                                visible = false;
                            } else if (p < s0) {
                                if (p >= s0 - 55) {
                                    const q = EASING.out((p - (s0 - 55)) / 55);
                                    sy = Y_BOT - 0.32 * q;
                                    ang = -2.5 * q;
                                }
                            } else {
                                const u = clamp((p - s0) / (s1 - s0), 0, 1);
                                [sx, sy, ang] = stowPoint(body, face, [n.x - cam, Y_BOT - 0.32, -2.5], u, {
                                    slotX, depth: 8.1, angle: -4,
                                });
                            }
                        }
                    }
                    if (visible && sx > -3.0 && sx < 35.0) {
                        botDrawn.push({
                            cx: sx, cy: sy, angle: ang, scale,
                            color: n.tone === 'accent' ? colors.accent : colors.text,
                        });
                    }
                }

                // 3. Combined orthogonal accent spine (single path).
                // During the runaway phase, trailing stubs shoot past the right edge. During slurp,
                // every branch retracts strictly behind each detaching bubble (zero floating orphans!),
                // and r11 drags the left-side thread down into Nook's pocket so it smoothly reels the
                // off-screen root post back in from the left and shrinks to zero behind the pocket mask!
                let spineD = '';
                if (!slurp) {
                    let topEnd = topMaxScreenX;
                    if (p >= 3640) {
                        const stubU = EASING.out(clamp((p - 3640) / 190, 0, 1));
                        topEnd = Math.max(topEnd, lerp(84.0 - cam, 35.2, stubU));
                    }
                    if (topEnd > topMinScreenX + 0.2) {
                        spineD += `M${pt(Math.max(-3.5, topMinScreenX), Y_TOP)}L${pt(Math.min(35.5, topEnd), Y_TOP)}`;
                    }
                    spineD += botForkSegs.join('');
                    if (p >= 3680) {
                        const stubU = EASING.out(clamp((p - 3680) / 180, 0, 1));
                        const bx0 = 87.2 - cam;
                        const bx1 = lerp(bx0, 35.2, stubU);
                        if (bx1 > bx0 + 0.2) spineD += `M${pt(bx0, Y_BOT)}L${pt(bx1, Y_BOT)}`;
                    }
                } else {
                    // Lower branch (Fork 3 at 71.4 -> r10 at 79.2 -> r12 at 87.2 -> right stub 94.8):
                    // clears bottom row FIRST right behind r12 (4420) and r10 (4500) so r15/r13 drop
                    // into 100% open sky with zero mid-air bubble overlap!
                    if (p < 4575) {
                        let botTipW;
                        let loFrac = 1;
                        if (p < 4415) {
                            botTipW = lerp(cam + 35.2, 87.2, EASING.in((p - 4340) / 75));
                        } else if (p < 4495) {
                            botTipW = lerp(87.2, 79.2, EASING.in((p - 4415) / 80));
                        } else {
                            botTipW = 79.2;
                            loFrac = 1 - EASING.in((p - 4495) / 80);
                        }
                        if (loFrac > 0.02) spineD += elbowD(71.4, botTipW, loFrac, cam);
                    }

                    // Upper trunk (-3.5 -> r11 at 7.2 -> r13 at 16.0 -> r15 at 24.4 -> right stub 35.2):
                    // retracts right behind r15 (4560) and r13 (4670), then stays tethered to r11 as
                    // it dives into the pocket and reels the root post back in from the left!
                    const r11X = 66.8 - cam;
                    const r13X = 75.6 - cam;
                    const r15X = 84.0 - cam;
                    if (p < 4790) {
                        let topEnd;
                        if (p < 4430) topEnd = lerp(35.2, r15X, EASING.in((p - 4340) / 90));
                        else if (p < 4560) topEnd = r15X;
                        else if (p < 4660) topEnd = lerp(r15X, r13X, EASING.in((p - 4560) / 100));
                        else if (p < 4670) topEnd = r13X;
                        else topEnd = lerp(r13X, r11X, EASING.in((p - 4670) / 120));
                        if (topEnd > -3.2) spineD += `M${pt(-3.5, Y_TOP)}L${pt(topEnd, Y_TOP)}`;
                    } else if (p < 5310) {
                        const leftX = p < 4970 ? -3.5 : px;
                        const leftY = p < 4970 ? Y_TOP : py;
                        const [slotX, slotY] = rig.worldPoint(body, 18.6, 9 - face.brow + 8.1);
                        const [endX, endY] = p < 5045 ? r11Live : [slotX, slotY];
                        if (Math.hypot(endX - leftX, endY - leftY) > 0.4) {
                            const ctrlX = Math.max(leftX, lerp(leftX, endX, 0.78));
                            spineD += `M${pt(leftX, leftY)}Q${pt(ctrlX, leftY)} ${pt(endX, endY)}`;
                        }
                    }
                }
                content += spineMarkup(spineD, colors, { width: SPINE_W });

                // 4. Crisp bg-haloed speech bubbles (outer drawn behind inner for opaque 0.76x unfolds).
                for (let i = botDrawn.length - 1; i >= 0; i--) {
                    const b = botDrawn[i];
                    content += replyMarkup(r, colors, {
                        cx: b.cx, cy: b.cy, size: R_SIZE, angle: b.angle,
                        scale: b.scale, color: b.color, haloWidth: REPLY_HALO,
                    });
                }
                for (let i = topDrawn.length - 1; i >= 0; i--) {
                    const b = topDrawn[i];
                    content += replyMarkup(r, colors, {
                        cx: b.cx, cy: b.cy, size: R_SIZE, angle: b.angle,
                        scale: b.scale, color: b.color, haloWidth: REPLY_HALO,
                    });
                }

                // 5. Root post drawn on top so opening spine/unfolds and returning reel-in tuck behind it.
                if (showPost) {
                    content += postMarkup(r, colors, { cx: px, cy: py, size: pSize, angle: pAng });
                }
            }

            // Route to `behind` at p=4340 while all remaining bubbles sit cleanly above Nook's brow,
            // so the entire runaway ribbon and taut reel-in thread drop behind pocketMaskMarkup cleanly.
            return p < 4340
                ? { behind: '', overlay: content, eyeCustom }
                : { behind: content, overlay: '', eyeCustom };
        },
    });
});
