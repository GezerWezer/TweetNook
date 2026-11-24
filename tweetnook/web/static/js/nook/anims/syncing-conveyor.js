'use strict';
(function (root, factory) {
    const anim = factory();
    if (typeof module !== 'undefined' && module.exports) module.exports = anim;
    if (root) (root.NOOK_ANIMS = root.NOOK_ANIMS || {})[anim.id] = anim;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
    const DURATION = 10260;
    const LOOP_EXIT = 9100; // Exact bit-identical return seam to 2A/2B/2C @ 460ms!

    // Storyboard 2: Relaxed Eye-Height Line -> Accelerating Toss & Catch -> Pileup Push-Off ->
    //   Off-Screen Solo Acceleration -> Slow Heavy-Force Angled Comeback (Long Pauses Between Steps)!
    // Every icon uses the context icon (colors.icon || 'heart') driven by ONE single continuous conveyor
    // belt at eye height (LINE_Y = 16.5) with zero visual switches:
    //   Act 1 (0..3060ms): Relaxed steady eye-height line (V0 = 0.014 px/ms, 1 every 900ms) matching 2A/2B/2C;
    //     after the first calm toss, the belt smoothly accelerates and Nook works faster to keep up (items 0..4).
    //   Act 2 (3060..4270ms): Too fast — item 5 bonks Nook, incoming icons physically pile up nose-to-tail
    //     against his right side and push him skidding all the way off the left edge!
    //   Act 3 (4270..5360ms): Nook stays off-screen for >1s while ONLY the straight eye-height line is shown,
    //     continuing to accelerate faster and faster across the tile.
    //   Act 4 (5360..8020ms): Nook slowly fights back into frame pitched steeply forward (+44..+47 deg) like
    //     walking into a tremendous force, with long ~520ms trembling pauses between each heavy step — his
    //     angled top slot aligns dead-on with y = 16.5 so the speeding line pours straight inside his pocket!
    //   Act 5 (8020..9100ms): Uncoils upright into a relieved mega-gulp, beaming crescent grin, sparkles, and
    //     glides smoothly back onto the relaxed seam (LOOP_EXIT = 9100ms) as a calm icon enters.

    const LINE_Y = 16.5;
    const FLICK_X = 26.4;
    const V0 = 0.014;       // relaxed steady opening speed (px/ms -> 1 icon every 900ms, matches 2A/2B/2C)
    const PERIOD = 900;
    const SPACING = V0 * PERIOD; // 12.60 px
    const LOOP_ENTER = 460;
    const FLICK_OFFSET = 250;
    const START_X0 = FLICK_X + V0 * (LOOP_ENTER + FLICK_OFFSET); // 36.34 px (at LOOP_ENTER=460ms, k=0 is at x=29.90!)
    const VMAX = 0.108;     // full accelerated stream speed (px/ms -> 1 icon every 117ms, 7.7x steady speed!)
    const T_ACC0 = 1080;    // acceleration begins smoothly right after the first relaxed steady beat
    const T_ACC1 = 5360;    // continues accelerating all the way through off-screen solo beat

    function beltSpeed(t) {
        if (t <= T_ACC0) return V0;
        if (t >= T_ACC1) return VMAX;
        const u = (t - T_ACC0) / (T_ACC1 - T_ACC0);
        return V0 + (VMAX - V0) * (u * u * (3 - 2 * u));
    }

    function beltPos(t) {
        if (t <= T_ACC0) return V0 * t;
        const base = V0 * T_ACC0;
        const dur = T_ACC1 - T_ACC0;
        if (t <= T_ACC1) {
            const u = (t - T_ACC0) / dur;
            const intS = u * u * u - 0.5 * u * u * u * u;
            return base + V0 * (t - T_ACC0) + (VMAX - V0) * dur * intS;
        }
        return base + V0 * dur + (VMAX - V0) * dur * 0.5 + VMAX * (t - T_ACC1);
    }

    function timeForBeltPos(targetS) {
        let lo = 0, hi = DURATION + 1000;
        for (let i = 0; i < 36; i++) {
            const mid = 0.5 * (lo + hi);
            if (beltPos(mid) < targetS) lo = mid; else hi = mid;
        }
        return 0.5 * (lo + hi);
    }

    // Exact arrival times at x = FLICK_X for the first 6 icons on the continuous belt:
    //   k=0: 720ms (relaxed steady)   k=1: ~1578ms (picking up)
    //   k=2: ~2142ms (faster)         k=3: ~2522ms (fast)        k=4: ~2816ms (frantic)
    //   k=5: ~3062ms (TOO FAST -> BONK & PILEUP!)
    const TOSS_COUNT = 5;
    const TOSS_SCHEDULE = [];
    for (let k = 0; k < TOSS_COUNT; k++) {
        const tFlick = timeForBeltPos(k * SPACING + (START_X0 - FLICK_X));
        const flightDur = k === 0 ? 340 : k === 1 ? 300 : Math.max(205, 290 - (k - 1) * 32);
        TOSS_SCHEDULE.push({ k, tFlick, tCatch: tFlick + flightDur });
    }

    // Shared loop-seam base pose (bit-identical to 2A, 2B, 2C at LOOP_START=460 and LOOP_END)
    const BASE_BODY = [-0.14, -2.4, -0.015, 0.14, 0.5];
    const BASE_FACE = [0.75, 0.16, 0.35, 0.35, 4, 0];
    const BASE_EYE = [4.30, 1.25, 0.60, -0.08, 0.96];

    // [tMs, easing, hop, shiftX, stretch, lean, tilt]
    const BODY_TRACK = [
        [0, null, 0, 0, 0, 0, 0],
        // Act 1: Settle calmly left of center so incoming eye-height line has clean runway (matches seam @ 460ms!)
        [280, 'out', ...BASE_BODY],
        [LOOP_ENTER, 'linear', ...BASE_BODY],
        // Toss 0 (relaxed steady @ 710ms -> catch @ 1050ms)
        [630, 'in', -0.48, -2.5, -0.08, -0.52, -2.1],
        [738, 'snap', 0.62, -1.9, 0.08, 1.40, 4.6],
        [905, 'smooth', 0.24, -2.4, 0.03, -0.12, -1.5],
        [1050, 'snap', -0.76, -2.4, -0.145, -0.10, -0.6],
        [1260, 'out', ...BASE_BODY],
        // Toss 1 (picking up @ ~1568ms -> catch @ ~1868ms)
        [1495, 'in', -0.52, -2.8, -0.085, -0.60, -2.4],
        [1595, 'snap', 0.62, -2.2, 0.08, 1.48, 5.0],
        [1735, 'smooth', 0.22, -2.8, 0.03, -0.14, -1.6],
        [1868, 'snap', -0.80, -3.0, -0.155, -0.12, -0.7],
        // Toss 2 (faster @ ~2142ms -> catch @ ~2400ms)
        [2080, 'in', -0.55, -3.7, -0.09, -0.68, -2.6],
        [2166, 'snap', 0.65, -2.9, 0.08, 1.58, 5.4],
        [2400, 'snap', -0.84, -3.6, -0.16, -0.15, -0.8],
        // Toss 3 (fast @ ~2522ms -> catch @ ~2748ms)
        [2470, 'in', -0.52, -3.8, -0.09, -0.72, -2.8],
        [2546, 'snap', 0.65, -3.0, 0.08, 1.60, 5.6],
        [2748, 'snap', -0.86, -3.8, -0.17, -0.20, -1.0],
        // Toss 4 (frantic @ ~2816ms -> rushed catch @ ~3021ms)
        [2778, 'in', -0.50, -3.9, -0.09, -0.75, -3.0],
        [2840, 'snap', 0.58, -3.1, 0.07, 1.55, 5.4],
        [3018, 'snap', -0.82, -4.1, -0.16, -0.35, -1.6],
        // Act 2: TOO FAST! Item 5 BONKS Nook's right side @ ~3062ms; items pile up & push him back!
        [3110, 'snap', -0.78, -6.5, -0.15, -2.35, -8.5],
        [3240, 'out', -0.55, -6.2, -0.10, -1.05, -4.0],
        // Braces foot & gets nudged back in physical bumps as the pileup grows against his right side!
        [3465, 'smooth', -1.25, -8.4, -0.17, 2.50, 6.2],
        [3725, 'in', -1.38, -12.0, -0.18, 2.85, 7.4],
        // Overwhelmed — pushed COMPLETELY OFF the left edge by 4265ms!
        [4265, 'heavyIn', -0.45, -31.8, -0.06, -2.55, -13.5],
        // Act 3: OFF-SCREEN SOLO BEAT (~1095ms!) — ONLY the straight accelerating eye-height line is shown!
        [5360, 'linear', -1.35, -31.8, -0.07, 1.95, 43.0],
        // Act 4: SLOW HEAVY-FORCE COMEBACK AT AN ANGLE (+44..+47 deg), LONG ~520ms PAUSES BETWEEN EACH STEP!
        // Step 1: pushes tilted front into left frame -> LONG TENSE HELD BRACE (5600..6120ms = 520ms!)
        [5600, 'out', -1.32, -13.6, -0.08, 2.10, 44.5],
        [6120, 'smooth', -1.52, -14.1, -0.11, 2.22, 45.8],
        // Step 2: heavy slow lunge forward (6120..6390ms) -> LONG TENSE HELD BRACE (6390..6920ms = 530ms!)
        [6250, 'in', -1.62, -13.8, -0.12, 2.30, 46.8],
        [6390, 'out', -1.18, -8.8, -0.07, 2.18, 45.5],
        [6920, 'smooth', -1.52, -9.3, -0.11, 2.32, 47.0],
        // Step 3: heavy slow lunge forward (6920..7195ms) -> LONG TENSE HELD BRACE (7195..7700ms = 505ms!)
        [7055, 'in', -1.62, -9.0, -0.12, 2.32, 47.2],
        [7195, 'out', -1.18, -4.0, -0.07, 2.18, 45.5],
        [7700, 'smooth', -1.48, -4.4, -0.10, 2.25, 46.2],
        // Final Step 4: pushes to center as the final icon pours cleanly into his tilted slot!
        [7965, 'out', -1.05, -0.3, -0.08, 1.80, 36.5],
        // Breakthrough! Uncoils upright to 0 deg with a big relieved mega-gulp squash!
        [8195, 'snap', -1.15, 0.0, -0.19, -0.25, -1.8],
        // Act 5: Triumphant rebound, beaming grin, then smooth glide back into relaxed BASE seam @ LOOP_EXIT (9100ms)!
        [8395, 'backOut', 0.54, 0.0, 0.046, -0.16, -2.0],
        [8700, 'smooth', 0.34, -0.4, 0.025, -0.10, -1.2],
        [9010, 'out', ...BASE_BODY],
        [LOOP_EXIT, 'linear', ...BASE_BODY],
        // Standalone outro (9100..10260): calmly catches the relaxed re-entry icon & settles to neutral
        [LOOP_EXIT + 170, 'in', -0.48, -2.5, -0.08, -0.52, -2.1],
        [LOOP_EXIT + 278, 'snap', 0.62, -1.9, 0.08, 1.40, 4.6],
        [LOOP_EXIT + 445, 'smooth', 0.24, -2.4, 0.03, -0.12, -1.5],
        [LOOP_EXIT + 590, 'snap', -0.76, -2.2, -0.145, -0.10, -0.6],
        [LOOP_EXIT + 800, 'backOut', 0.42, -0.6, 0.038, -0.12, -1.4],
        [LOOP_EXIT + 980, 'smooth', 0.18, -0.12, 0.015, -0.04, -0.4],
        [DURATION, 'smooth', 0, 0, 0, 0, 0],
    ];

    // [tMs, easing, ear, earShift, brow, cheek, smile, footLift]
    const FACE_TRACK = [
        [0, null, 0, 0, 0, 0, 0, 0],
        [280, 'out', ...BASE_FACE],
        [LOOP_ENTER, 'linear', ...BASE_FACE],
        // Toss 0 (relaxed steady)
        [640, 'in', 0.32, -0.18, 0.20, 0.30, 3, 0],
        [758, 'snap', 1.15, 0.35, 1.45, 0.85, 8, 0.65],
        [920, 'smooth', 1.10, 0.05, 1.85, 0.80, 8, 0],
        [1070, 'snap', 0.70, -0.10, 1.35, 1.00, 10, 0],
        [1260, 'out', ...BASE_FACE],
        // Toss 1 (picking up)
        [1510, 'in', 0.35, -0.20, 0.22, 0.30, 3, 0],
        [1615, 'snap', 1.18, 0.35, 1.50, 0.85, 8, 0.65],
        [1755, 'smooth', 1.10, 0.05, 1.85, 0.80, 8, 0],
        [1888, 'snap', 0.70, -0.10, 1.40, 1.00, 10, 0],
        // Toss 2, 3, 4 (accelerating!)
        [2085, 'in', 0.40, -0.25, 0.35, 0.30, 3, 0],
        [2176, 'snap', 1.20, 0.35, 1.65, 0.85, 8, 0.70],
        [2410, 'snap', 0.70, -0.10, 1.45, 1.05, 10, 0],
        [2475, 'in', 0.40, -0.25, 0.45, 0.30, 3, 0],
        [2556, 'snap', 1.20, 0.35, 1.70, 0.85, 8, 0.75],
        [2758, 'snap', 0.65, -0.15, 1.45, 1.00, 9, 0],
        [2783, 'in', 0.35, -0.25, 0.45, 0.25, 2, 0],
        [2850, 'snap', 1.15, 0.35, 1.65, 0.75, 7, 0.65],
        [3025, 'snap', 0.45, -0.20, 1.05, 0.50, 4, 0],
        // Act 2: Bonk & piled-up push off-screen
        [3120, 'snap', -1.15, -0.65, -0.55, -0.45, -12, 0.95],
        [3255, 'out', 0.60, -0.35, 0.20, -0.50, -13, 0.15],
        [3480, 'smooth', -1.00, -0.80, -1.10, -0.55, -15, 0],
        [3740, 'in', -1.25, -0.95, -1.25, -0.60, -16, 0],
        [4275, 'heavyIn', -1.35, -1.10, 0.45, -0.65, -16, 1.90],
        // Act 3 -> 4: Heavy angled push (ear flattened back, brow wide open for y=16.5, heavy footsteps!)
        [5360, 'linear', -1.25, -1.05, 1.60, 0.35, 2, 0.45],
        // Step 1 -> Long Hold 1
        [5610, 'out', -1.20, -1.05, 1.75, 0.50, 4, 1.25],
        [5720, 'snap', -1.32, -1.15, 1.75, 0.50, 4, 0.0],
        [6120, 'smooth', -1.38, -1.22, 1.70, 0.42, 3, 0.0],
        // Step 2 (slow heavy foot lift on coil -> stomp on landing -> long brace!)
        [6260, 'out', -1.15, -1.00, 1.80, 0.55, 5, 1.65],
        [6405, 'snap', -1.32, -1.15, 1.80, 0.65, 6, 0.0],
        [6920, 'smooth', -1.38, -1.22, 1.75, 0.55, 5, 0.0],
        // Step 3 (slow heavy foot lift -> stomp -> long brace!)
        [7065, 'out', -1.15, -1.00, 1.80, 0.68, 6, 1.65],
        [7210, 'snap', -1.32, -1.15, 1.80, 0.75, 7, 0.0],
        [7700, 'smooth', -1.34, -1.18, 1.75, 0.78, 7, 0.0],
        // Final Step 4 -> Upright mega-gulp
        [7845, 'out', -1.10, -0.95, 1.75, 0.90, 8, 1.25],
        [7980, 'snap', -0.95, -0.75, 1.60, 1.00, 10, 0.0],
        [8205, 'snap', 0.60, 0.0, 1.15, 1.40, 14, 0],
        // Triumphant beaming hold -> smooth glide into BASE seam @ LOOP_EXIT (9100ms)
        [8415, 'backOut', 1.00, -0.08, 0.85, 1.48, 15, 0.40],
        [8700, 'smooth', 0.88, -0.02, 0.65, 1.32, 13, 0.08],
        [9010, 'out', ...BASE_FACE],
        [LOOP_EXIT, 'linear', ...BASE_FACE],
        // Standalone outro
        [LOOP_EXIT + 180, 'in', 0.32, -0.18, 0.20, 0.30, 3, 0],
        [LOOP_EXIT + 298, 'snap', 1.15, 0.35, 1.45, 0.85, 8, 0.65],
        [LOOP_EXIT + 460, 'smooth', 1.10, 0.05, 1.85, 0.80, 8, 0],
        [LOOP_EXIT + 610, 'snap', 0.72, -0.08, 1.25, 1.15, 11, 0],
        [LOOP_EXIT + 810, 'backOut', 0.92, -0.04, 0.65, 1.32, 13, 0.25],
        [LOOP_EXIT + 990, 'smooth', 0.36, 0.0, 0.22, 0.50, 5, 0],
        [DURATION, 'smooth', 0, 0, 0, 0, 0, 0],
    ];

    // [tMs, easing, rise, gazeX, lift, slant, widthScale]
    // Matches archBaseRef(1.2, 0.5) at t=3050ms for continuous eyeMorphArc panic ring; resumes off-screen at 5360ms!
    const EYE_TRACK = [
        [0, null, 4.0, 0, 0, 0, 1.0],
        [280, 'out', ...BASE_EYE],
        [LOOP_ENTER, 'linear', ...BASE_EYE],
        // Toss 0 (relaxed steady)
        [635, 'smooth', 4.35, 1.30, 0.70, -0.08, 0.96],
        [752, 'snap', 4.55, 0.55, 1.45, -0.15, 0.98],
        [915, 'smooth', 4.60, 0.12, 1.55, -0.12, 0.99],
        [1060, 'snap', 2.05, 0.06, 1.35, -0.08, 0.98],
        [1260, 'smooth', ...BASE_EYE],
        // Toss 1 (picking up)
        [1505, 'smooth', 4.35, 1.30, 0.75, -0.08, 0.96],
        [1610, 'snap', 4.55, 0.55, 1.45, -0.15, 0.98],
        [1750, 'smooth', 4.60, 0.12, 1.55, -0.12, 0.99],
        [1878, 'snap', 2.10, 0.06, 1.35, -0.08, 0.98],
        // Toss 2 (faster)
        [2080, 'smooth', 4.35, 1.15, 0.85, -0.10, 0.96],
        [2170, 'snap', 4.55, 0.45, 1.45, -0.14, 0.98],
        [2400, 'snap', 2.00, 0.10, 1.35, -0.08, 0.98],
        // Toss 3 (fast)
        [2470, 'smooth', 4.35, 1.15, 0.85, -0.10, 0.96],
        [2552, 'snap', 4.55, 0.45, 1.45, -0.14, 0.98],
        [2748, 'snap', 1.95, 0.10, 1.35, -0.08, 0.98],
        // Toss 4 (frantic!)
        [2778, 'smooth', 4.35, 1.10, 0.85, -0.10, 0.96],
        [2845, 'snap', 4.55, 0.45, 1.40, -0.14, 0.98],
        [3018, 'snap', 2.25, 0.50, 1.15, -0.06, 0.98],
        // Continuous panic O-eye window [3050..5360ms]
        [3050, 'smooth', 4.0, 1.20, 0.50, 0.0, 1.0],
        [5360, 'linear', 4.0, 1.35, 0.55, 0.0, 1.0],
        // Heavy straining grit squint: narrows tight during each long held brace, opens slightly on each step!
        [5600, 'out', 1.65, 1.35, 0.70, 0.28, 0.95],
        [6120, 'smooth', 1.05, 1.30, 0.75, 0.38, 0.95], // long brace 1
        [6390, 'out', 1.75, 1.35, 0.70, 0.26, 0.95],   // step 2
        [6920, 'smooth', 0.95, 1.30, 0.75, 0.40, 0.95], // long brace 2
        [7195, 'out', 1.75, 1.35, 0.70, 0.26, 0.95],   // step 3
        [7700, 'smooth', 1.05, 1.30, 0.75, 0.38, 0.95], // long brace 3
        [7965, 'out', 2.15, 0.95, 0.90, 0.14, 0.96],   // final step
        // Upright mega-gulp
        [8195, 'snap', 1.75, 0.05, 1.35, -0.10, 0.99],
        // Beaming crescent grin -> smooth alert eye tracking the calm returning line into LOOP_EXIT!
        [8405, 'backOut', -1.50, 0.05, 3.05, -0.14, 0.94],
        [8700, 'smooth', -1.35, 0.10, 2.85, -0.12, 0.94],
        [9010, 'smooth', ...BASE_EYE],
        [LOOP_EXIT, 'linear', ...BASE_EYE],
        // Standalone outro
        [LOOP_EXIT + 175, 'smooth', 4.35, 1.30, 0.70, -0.08, 0.96],
        [LOOP_EXIT + 292, 'snap', 4.55, 0.55, 1.45, -0.15, 0.98],
        [LOOP_EXIT + 455, 'smooth', 4.60, 0.12, 1.55, -0.12, 0.99],
        [LOOP_EXIT + 600, 'snap', 2.00, 0.05, 1.35, -0.08, 0.98],
        [LOOP_EXIT + 805, 'backOut', -1.25, 0.04, 2.85, -0.10, 0.94],
        [LOOP_EXIT + 995, 'smooth', 2.80, 0.0, 0.65, -0.02, 0.99],
        [DURATION, 'smooth', 4.0, 0, 0, 0, 1.0],
    ];

    // Panic O-eye morph while bonked & pushed off-screen [3050..5360ms]
    const PANIC_EYE_TRACK = [
        [3050, null, 0, 17.2, 16.5, 2.95, 3.25],
        [3135, 'backOut', 1, 17.4, 16.5, 3.00, 3.35],
        [3465, 'smooth', 1, 17.6, 16.7, 2.95, 3.25],
        [3785, 'smooth', 1, 17.8, 16.8, 2.95, 3.20],
        [5360, 'smooth', 0, 17.5, 16.8, 3.00, 3.10],
    ];

    // Physical muscle-strain tremor during pileup push-back AND during each long heavy-force brace!
    const STRAIN_TRACK = [
        [0, null, 0],
        [3225, 'linear', 0],
        [3395, 'out', 0.90],
        [3935, 'smooth', 1.15],
        [4155, 'out', 0],
        [5400, 'linear', 0],
        [5620, 'out', 0.75],
        [6120, 'smooth', 1.25],
        [6390, 'smooth', 0.60],
        [6920, 'smooth', 1.30],
        [7195, 'smooth', 0.60],
        [7700, 'smooth', 1.20],
        [7965, 'out', 0],
        [DURATION, 'linear', 0],
    ];

    function worldPoint(body, x, y) {
        const { hop = 0, shiftX = 0, stretch = 0, lean = 0, tilt = 0 } = body;
        const pivotX = 16, pivotY = 18, baseY = 25;
        const scaleY = Math.max(0.4, 1 + stretch);
        const scaleX = 1 / Math.sqrt(scaleY);
        const shear = -lean / 19;
        const rad = tilt * Math.PI / 180;
        const cos = Math.cos(rad);
        const sin = Math.sin(rad);
        const dyPivot = baseY - pivotY;
        const a = cos * scaleX;
        const b = sin * scaleX;
        const c = cos * shear - sin * scaleY;
        const d = sin * shear + cos * scaleY;
        const e = pivotX + shiftX - dyPivot * sin - pivotX * a - baseY * c;
        const f = pivotY - hop + dyPivot * cos - pivotX * b - baseY * d;
        return [a * x + c * y + e, b * x + d * y + f];
    }

    function poseAt(elapsed, rig) {
        const [bHop, bShiftX, bStretch, bLean, bTilt] = rig.trackAt(BODY_TRACK, elapsed) || [0, 0, 0, 0, 0];
        const [fEar, fEarShift, fBrow, fCheek, fSmile, fFoot] = rig.trackAt(FACE_TRACK, elapsed) || [0, 0, 0, 0, 0, 0];
        const eye = rig.trackAt(EYE_TRACK, elapsed) || [4, 0, 0, 0, 1];
        const [strain] = rig.trackAt(STRAIN_TRACK, elapsed) || [0];
        const trem = strain * (Math.sin(elapsed * 0.165) + 0.35 * Math.sin(elapsed * 0.27 + 0.7));
        return {
            body: {
                hop: bHop,
                shiftX: bShiftX + trem * 0.26,
                stretch: bStretch,
                lean: bLean,
                tilt: bTilt + trem * 1.10,
            },
            face: {
                ear: fEar + trem * 0.22,
                earShift: fEarShift,
                brow: fBrow,
                cheek: fCheek,
                smile: fSmile,
                footLift: fFoot,
            },
            eye,
        };
    }

    // --- ONE UNBROKEN CONTINUOUS CONVEYOR SIMULATION (ZERO VISUAL SWITCHES!) ---
    const SIM_DT = 10;
    const SIM_STEPS = Math.ceil(DURATION / SIM_DT) + 1;
    const ITEM_COUNT = 44;
    let SIM_CACHE = null;

    function getSim(rig) {
        if (SIM_CACHE) return SIM_CACHE;
        const xs = Array.from({ length: ITEM_COUNT }, () => new Float32Array(SIM_STEPS));
        const tMouth = new Float32Array(ITEM_COUNT).fill(-1);
        const curX = new Float64Array(ITEM_COUNT);
        for (let k = 0; k < ITEM_COUNT; k++) {
            curX[k] = START_X0 + k * SPACING;
            xs[k][0] = curX[k];
        }

        let prevLipX = -999;
        for (let step = 1; step < SIM_STEPS; step++) {
            const t = step * SIM_DT;
            const v = beltSpeed(t - SIM_DT * 0.5);
            const dx = v * SIM_DT;
            const pose = poseAt(t, rig);
            const [wallX] = worldPoint(pose.body, 26.0, LINE_Y);
            const [lipX] = worldPoint(pose.body, 19.6, 9 - pose.face.brow - 0.8);
            const blocking = t >= 3025 && t < 4265 && wallX > -5.5;
            const catching = t >= 5360 && t <= 8020;

            for (let k = 0; k < ITEM_COUNT; k++) {
                const prevX = curX[k];
                let nx = prevX - dx;

                if (k >= TOSS_COUNT) {
                    if (blocking) {
                        const floorX = k === TOSS_COUNT
                            ? wallX + 3.0
                            : curX[k - 1] + 5.6;
                        if (nx < floorX) nx = floorX;
                    }
                    if (catching && tMouth[k] < 0 && prevX >= prevLipX && nx <= lipX) {
                        const rel0 = prevX - prevLipX;
                        const rel1 = nx - lipX;
                        const denom = rel0 - rel1;
                        const frac = denom <= 0 ? 0 : Math.max(0, Math.min(1, rel0 / denom));
                        tMouth[k] = (step - 1 + frac) * SIM_DT;
                    }
                }
                curX[k] = nx;
                xs[k][step] = nx;
            }
            prevLipX = lipX;
        }
        SIM_CACHE = { xs, tMouth };
        return SIM_CACHE;
    }

    function simXAt(xs, k, elapsed) {
        const f = elapsed / SIM_DT;
        const i0 = Math.max(0, Math.min(SIM_STEPS - 2, Math.floor(f)));
        const frac = f - i0;
        return xs[k][i0] + (xs[k][i0 + 1] - xs[k][i0]) * frac;
    }

    const BONK_LINES = [[23.2, 13.0, 26.6, 11.2], [24.0, 16.5, 27.6, 16.5], [23.2, 20.0, 26.6, 21.8]];

    return {
        id: 'syncing-conveyor',
        family: 'Syncing',
        variant: 'Steady Line — Overwhelmed Struggle',
        order: 62,
        description: 'Starts at the relaxed steady pace before the eye-height line accelerates wildly, piles up to push Nook off-screen, and forces a slow heavy-step comeback at +45° straight back onto the calm seam.',
        duration: DURATION,
        loop: [LOOP_ENTER, LOOP_EXIT],
        loopEnter: LOOP_ENTER,
        loopExit: LOOP_EXIT,
        keyTimes: [0, 748, 2546, 3665, 4820, 5860, 7440, LOOP_EXIT, DURATION],
        render(elapsed, colors, rig) {
            const clipId = 'c-' + this.id;
            if (elapsed <= 0 || elapsed >= this.duration) {
                return rig.composeSvg({ colors, clipId });
            }

            const iconName = colors.icon || 'heart';
            const { clamp, lerp, EASING } = rig;
            const { body, face, eye } = poseAt(elapsed, rig);
            const { xs, tMouth } = getSim(rig);

            let eyeCustom = null;
            if (elapsed >= 3050 && elapsed < 5360) {
                const [morph, cx, cy, rx, ry] = rig.trackAt(PANIC_EYE_TRACK, elapsed) || [1, 17.5, 16.7, 2.95, 3.25];
                eyeCustom = rig.eyeMorphArc({
                    morph, cx, cy, rx, ry,
                    startDeg: 90, sweepDeg: 360,
                    strokeWidth: 3.2,
                    color: colors.accent,
                    archGazeX: 1.20, archLift: 0.50,
                });
            }

            const [slotX, slotY] = worldPoint(body, 19.0, 9 - face.brow + 4.8);
            const [lipX, lipY] = worldPoint(body, 19.6, 9 - face.brow - 0.8);
            const [inX, inY] = worldPoint(body, 18.6, 9 - face.brow + 6.4);

            let behindItems = '';
            let frontItems = '';

            for (let k = 0; k < ITEM_COUNT; k++) {
                let cx, cy, angle = 0, sx = 1, sy = 1, opacity = 1, behind = false;

                if (k < TOSS_COUNT) {
                    const sched = TOSS_SCHEDULE[k];
                    if (elapsed >= sched.tCatch) continue;
                    const rawX = simXAt(xs, k, elapsed);
                    if (elapsed < sched.tFlick) {
                        if (rawX > 36.2) continue;
                        cx = rawX;
                        cy = LINE_Y;
                        angle = -5;
                    } else {
                        const u = clamp((elapsed - sched.tFlick) / (sched.tCatch - sched.tFlick), 0, 1);
                        const arcH = k === 0 ? 8.2 : 9.0;
                        cx = lerp(FLICK_X, slotX, EASING.smooth(u));
                        cy = lerp(LINE_Y, slotY, u) - 4 * arcH * u * (1 - u);
                        angle = lerp(-12, -165, EASING.out(u)) * (1 - clamp((u - 0.68) / 0.32, 0, 1));
                        opacity = clamp((1 - u) / 0.14, 0, 1);
                        behind = u > 0.56;
                    }
                } else {
                    const tm = tMouth[k];
                    if (tm > 0 && elapsed >= tm) {
                        // Caught straight into Nook's +45 deg angled open top slot (full-size behind pocket mask!)
                        const uIn = clamp((elapsed - tm) / 105, 0, 1);
                        if (uIn >= 1) continue;
                        cx = lerp(lipX, inX, EASING.in(uIn));
                        cy = lerp(lipY, inY, EASING.in(uIn));
                        angle = body.tilt;
                        opacity = clamp((1 - uIn) / 0.18, 0, 1);
                        behind = true;
                    } else {
                        const rawX = simXAt(xs, k, elapsed);
                        if (rawX > 36.5 || rawX < -5.5) continue;
                        cx = rawX;
                        // When approaching Nook's angled slot mouth, smoothly align final 10px to exact lipY!
                        if (tm > 0 && rawX >= lipX && rawX < lipX + 12.0) {
                            const alignU = clamp(1 - (rawX - lipX) / 12.0, 0, 1);
                            cy = lerp(LINE_Y, lipY, EASING.smooth(alignU));
                            angle = lerp(-10, body.tilt - 14, EASING.in(alignU));
                            behind = true;
                        } else {
                            cy = LINE_Y;
                            angle = -10;
                            behind = false;
                        }
                    }
                }

                if (opacity <= 0.01) continue;
                const markup = rig.xdsIcon(iconName, {
                    cx, cy, size: 5.9, scaleX: sx, scaleY: sy, angle,
                    color: colors.accent, opacity, halo: colors.bg, haloWidth: 1.35,
                    backingColor: iconName === 'photo' ? colors.bg : null,
                });
                if (behind) behindItems += markup;
                else frontItems += markup;
            }

            // Calm relaxed re-entry icon gliding smoothly in after the victory grin so LOOP_EXIT (9100ms)
            // matches 2A/2B/2C @ 460ms bit-for-bit! (And is caught cleanly in standalone outro 9100..10260ms.)
            const calmFlick = LOOP_EXIT + FLICK_OFFSET; // 9360ms
            const calmCatch = calmFlick + 340; // 9700ms
            if (elapsed > 8560 && elapsed < calmCatch) {
                const rawX = FLICK_X + V0 * (calmFlick - elapsed); // 29.04 @ LOOP_EXIT=9100ms!
                let cx, cy, angle, opacity = 1, behind = false;
                if (elapsed < calmFlick) {
                    if (rawX <= 36.2) {
                        cx = rawX;
                        cy = LINE_Y;
                        angle = -5;
                    } else {
                        opacity = 0;
                    }
                } else {
                    const u = clamp((elapsed - calmFlick) / 340, 0, 1);
                    cx = lerp(FLICK_X, slotX, EASING.smooth(u));
                    cy = lerp(LINE_Y, slotY, u) - 4 * 8.2 * u * (1 - u);
                    angle = lerp(-12, -165, EASING.out(u)) * (1 - clamp((u - 0.68) / 0.32, 0, 1));
                    opacity = clamp((1 - u) / 0.14, 0, 1);
                    behind = u > 0.56;
                }
                if (opacity > 0.01) {
                    const markup = rig.xdsIcon(iconName, {
                        cx, cy, size: 5.9, angle,
                        color: colors.accent, opacity, halo: colors.bg, haloWidth: 1.35,
                        backingColor: iconName === 'photo' ? colors.bg : null,
                    });
                    if (behind) behindItems += markup;
                    else frontItems += markup;
                }
            }

            let underlay = '';
            if (behindItems) {
                underlay = behindItems + rig.pocketMaskMarkup(body, face, colors);
            }

            let overlay = frontItems;
            // Impact burst on bonk
            overlay += rig.actionLines({ lines: BONK_LINES, elapsed, start: 3060, end: 3300, colors, stagger: 10 });

            // Frantic sweat drop #1 while skidding backward against the pileup
            if (elapsed > 3295 && elapsed < 3995) {
                const u = clamp((elapsed - 3295) / 700, 0, 1);
                const pop = EASING.backOut(clamp(u / 0.18, 0, 1));
                const fade = u > 0.78 ? 1 - (u - 0.78) / 0.22 : 1;
                const [sx, sy] = worldPoint(body, 6.2, 6.8 + 2.6 * EASING.in(u));
                overlay += rig.dropletMarkup({
                    cx: sx - 1.4, cy: sy, size: 3.3 * clamp(pop, 0, 1.1),
                    angle: body.tilt * 0.45 - 12, color: colors.accent, opacity: fade, halo: colors.bg,
                });
            }

            // Straining sweat drop #2 during the long heavy-force paused braces!
            if (elapsed > 5900 && elapsed < 7440) {
                const u = clamp((elapsed - 5900) / 1540, 0, 1);
                const pop = EASING.backOut(clamp(u / 0.12, 0, 1));
                const fade = u > 0.84 ? 1 - (u - 0.84) / 0.16 : 1;
                const [sx, sy] = worldPoint(body, 7.8, 6.2 + 2.2 * EASING.in(u));
                overlay += rig.dropletMarkup({
                    cx: sx - 1.6 - u * 1.2, cy: sy, size: 3.25 * clamp(pop, 0, 1.1),
                    angle: -42, color: colors.accent, opacity: fade, halo: colors.bg,
                });
            }

            // Gulp burst when uncoiling upright after conquering the line!
            const [mouthX, mouthY] = worldPoint(body, 19.0, 9 - face.brow);
            const gulpRays = rig.burstLines({ cx: mouthX, cy: mouthY - 1.4, r0: 2.0, r1: 4.8, angles: [-40, 0, 40] });
            overlay += rig.actionLines({ lines: gulpRays, elapsed, start: 8165, end: 8385, colors, opacity: 0.88, stagger: 12 });

            // Twin celebratory sparkles on proud finish
            if (elapsed > 8380 && elapsed < 8840) {
                const u = clamp((elapsed - 8380) / 460, 0, 1);
                const pulse = Math.sin(u * Math.PI);
                overlay += rig.sparkleMarkup({
                    cx: 26.8, cy: 5.8 - 0.7 * u,
                    size: 1.95 * pulse, angle: 14 + 42 * u,
                    color: colors.accent, opacity: 0.92 * pulse, halo: colors.bg,
                });
                const u2 = clamp((elapsed - 8460) / 380, 0, 1);
                const p2 = Math.sin(u2 * Math.PI);
                if (p2 > 0.02) {
                    overlay += rig.sparkleMarkup({
                        cx: 5.4, cy: 8.6 - 0.6 * u2,
                        size: 1.35 * p2, angle: -18 - 34 * u2,
                        color: colors.accent, opacity: 0.85 * p2, halo: colors.bg,
                    });
                }
            }

            return rig.composeSvg({
                colors,
                clipId,
                pose: { body, face, eye },
                eyeCustom,
                underlay,
                overlay,
                shadow: null,
            });
        },
    };
});
