'use strict';
(function (root, factory) {
    const anim = factory();
    if (typeof module !== 'undefined' && module.exports) module.exports = anim;
    if (root) (root.NOOK_ANIMS = root.NOOK_ANIMS || {})[anim.id] = anim;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
    // Articles 4 — Wait Filler (Adaptive Pacing / Rate-Limit Pause):
    // Truthful waiting state: no fake article arrives while TweetDetail pacing cools down.
    // Nook leans eagerly right to check the horizon, lets out an expressive drooped-ear blink
    // & sigh, taps its planted foot 1-2-3 with synchronized ear/body rhythm readable at 28px,
    // and perks right back onto the exact shared Articles BASE seam.
    const LOOP_START = 540;
    const PERIOD = 2700;
    const LOOP_END = LOOP_START + PERIOD; // 3240
    const DURATION = LOOP_END + 900;      // 4140

    const BASE_BODY = [-2.05, -0.5, -0.115, -0.15, -0.8];
    const BASE_FACE = [0.60, 0.10, 0.15, 0.35, 4, 0, 0];
    const BASE_EYE = [4.26, 0.95, 0.78, -0.06, 0.97];

    const INTRO_BODY = [
        [0, null, 0, 0, 0, 0, 0],
        [240, 'out', -2.18, -0.35, -0.125, -0.25, -1.3],
        [LOOP_START, 'smooth', ...BASE_BODY],
    ];
    const INTRO_FACE = [
        [0, null, 0, 0, 0, 0, 0, 0, 0],
        [255, 'out', 0.80, 0.16, 0.24, 0.30, 3, 0, 0],
        [LOOP_START, 'smooth', ...BASE_FACE],
    ];
    const INTRO_EYE = [
        [0, null, 4.0, 0, 0, 0, 1.0],
        [240, 'out', 4.32, 0.72, 0.75, -0.04, 0.97],
        [LOOP_START, 'smooth', ...BASE_EYE],
    ];

    // Local loop clock p in [0..2700ms]:
    //   0..640:    eager lean-right peek checking empty sky
    //   640..1240: disappointed exhale-slump with drooped ear & slow patient blink
    //   1240..2160: unmistakable 1-2-3 planted-foot tap with crisp counter-nods & ear beats
    //   2160..2700: ear perks right back up onto exact shared BASE seam
    const CYCLE_BODY = [
        [0, null, ...BASE_BODY],
        [400, 'out', -1.82, 0.52, -0.090, 0.86, 4.2],
        [650, 'smooth', -1.88, 0.44, -0.096, 0.74, 3.6],
        [1020, 'smooth', -2.38, -0.62, -0.145, -0.28, -1.6],
        [1340, 'smooth', -2.16, -0.54, -0.126, -0.20, -1.1],
        [1495, 'snap', -1.98, -0.48, -0.106, -0.06, -0.3],
        [1630, 'in', -2.26, -0.54, -0.136, -0.22, -1.3],
        [1780, 'snap', -1.96, -0.48, -0.104, -0.04, -0.2],
        [1915, 'in', -2.26, -0.54, -0.136, -0.22, -1.3],
        [2065, 'snap', -1.94, -0.46, -0.102, 0.00, 0.0],
        [2220, 'smooth', -2.18, -0.52, -0.128, -0.18, -1.0],
        [PERIOD, 'smooth', ...BASE_BODY],
    ];
    const CYCLE_FACE = [
        [0, null, ...BASE_FACE],
        [415, 'out', 1.18, 0.42, 0.52, 0.30, 3, 0, 0],
        [665, 'smooth', 1.02, 0.36, 0.44, 0.25, 2, 0, 0],
        [1040, 'smooth', -0.48, -0.18, -0.26, 0.04, 0, 0, 0.14],
        [1340, 'smooth', -0.12, -0.10, -0.12, 0.10, 1, 0, 0.06],
        [1485, 'snap', 0.28, -0.02, 0.04, 0.18, 2, 1.85, 0],
        [1630, 'in', -0.16, -0.12, -0.14, 0.08, 1, 0, 0.05],
        [1770, 'snap', 0.36, 0.00, 0.08, 0.20, 2, 1.88, 0],
        [1915, 'in', -0.14, -0.12, -0.14, 0.08, 1, 0, 0.04],
        [2055, 'snap', 0.44, 0.04, 0.12, 0.24, 3, 1.92, 0],
        [2210, 'in', 0.26, 0.04, 0.06, 0.20, 2, 0, 0],
        [PERIOD, 'smooth', ...BASE_FACE],
    ];
    const CYCLE_EYE = [
        [0, null, ...BASE_EYE],
        [405, 'out', 4.44, 1.72, 1.00, -0.10, 0.96],
        [655, 'smooth', 4.34, 1.66, 0.96, -0.08, 0.96],
        [930, 'in', 0.32, 0.40, 0.30, 0, 1.04],
        [1140, 'smooth', 0.32, 0.30, 0.30, 0, 1.04],
        [1345, 'out', 3.40, -0.75, 0.90, 0.10, 0.98],
        [1765, 'smooth', 3.35, 0.35, 1.08, -0.04, 0.98],
        [2140, 'smooth', 3.85, 0.88, 0.92, -0.05, 0.97],
        [PERIOD, 'smooth', ...BASE_EYE],
    ];

    const OUTRO_BODY = [
        [LOOP_END, null, ...BASE_BODY],
        [LOOP_END + 320, 'backOut', 0.26, 0, 0.034, -0.10, -0.6],
        [LOOP_END + 600, 'smooth', 0.12, 0, 0.014, -0.04, -0.2],
        [DURATION, 'smooth', 0, 0, 0, 0, 0],
    ];
    const OUTRO_FACE = [
        [LOOP_END, null, ...BASE_FACE],
        [LOOP_END + 340, 'backOut', 0.86, 0.04, 0.28, 1.10, 12, 0, 0],
        [LOOP_END + 610, 'smooth', 0.50, 0.02, 0.14, 0.70, 8, 0, 0],
        [DURATION, 'smooth', 0, 0, 0, 0, 0, 0, 0],
    ];
    const OUTRO_EYE = [
        [LOOP_END, null, ...BASE_EYE],
        [LOOP_END + 330, 'backOut', -0.95, 0.04, 2.22, -0.04, 0.96],
        [LOOP_END + 610, 'smooth', 2.45, 0.02, 0.85, -0.02, 0.98],
        [DURATION, 'smooth', 4.0, 0, 0, 0, 1.0],
    ];

    function phased(intro, cycle, outro, t, rig) {
        if (t < LOOP_START) return rig.trackAt(intro, t);
        if (t < LOOP_END) return rig.trackAt(cycle, (t - LOOP_START) % PERIOD);
        return rig.trackAt(outro, t) || outro[outro.length - 1].slice(2);
    }

    return {
        id: 'articles-rate-limit',
        family: 'Articles',
        variant: 'Wait Filler: Pacing Foot-Tap',
        order: 243,
        description: 'Truthful rate-limit pause: no fake article arrives while pacing cools down. Nook leans right to peek, lets out a drooped-ear blink, taps its foot 1-2-3 with rhythm, and perks back ready.',
        duration: DURATION,
        loop: [LOOP_START, LOOP_END],
        keyTimes: [0, 540, 960, 1520, 2025, 2310, 2595, 3240, DURATION],
        render(elapsed, colors, rig) {
            const clipId = 'c-' + this.id;
            if (elapsed <= 0 || elapsed >= this.duration) {
                return rig.composeSvg({ colors, clipId });
            }

            const [bHop, bShiftX, bStretch, bLean, bTilt] = phased(INTRO_BODY, CYCLE_BODY, OUTRO_BODY, elapsed, rig);
            const [fEar, fEarShift, fBrow, fCheek, fSmile, fFoot, fFrown] = phased(INTRO_FACE, CYCLE_FACE, OUTRO_FACE, elapsed, rig);
            const eye = phased(INTRO_EYE, CYCLE_EYE, OUTRO_EYE, elapsed, rig);
            const body = { hop: bHop, shiftX: bShiftX, stretch: bStretch, lean: bLean, tilt: bTilt };
            const face = { ear: fEar, earShift: fEarShift, brow: fBrow, cheek: fCheek, smile: fSmile, footLift: fFoot, frown: fFrown };

            return rig.composeSvg({
                colors,
                clipId,
                pose: { body, face, eye },
                shadow: null,
            });
        },
    };
});
