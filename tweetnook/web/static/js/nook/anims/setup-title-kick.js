'use strict';
(function (root, factory) {
    const anim = factory();
    if (typeof module !== 'undefined' && module.exports) module.exports = anim;
    if (root) (root.NOOK_ANIMS = root.NOOK_ANIMS || {})[anim.id] = anim;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
    const DURATION = 2350;
    // Setup moves the tile along a ballistic hop arc (190..510) into Nook's spot and slides the
    // word away when the heel connects at HIT.
    const HIT = 1000;

    // [tMs, easing, hop, shiftX, stretch, lean, tilt]
    const BODY_TRACK = [
        [0, null, 0, 0, 0, 0, 0],
        // Readable pre-hop coil leaning back before launching right
        [120, 'out', -1.00, -0.24, -0.145, -0.64, -4.4],
        [190, 'smooth', -1.08, -0.28, -0.155, -0.72, -4.9],
        // Elastic spring up and right into Nook's spot
        [275, 'out', 1.08, 0.26, 0.130, 0.78, 5.4],
        // Graceful mid-air apex turnover
        [395, 'smooth', 0.70, 0.14, -0.025, 0.16, -1.5],
        // Landing catch followed by brief weight absorption before rebounding
        [510, 'heavyIn', -1.04, 0.38, -0.152, 0.78, 4.8],
        [555, 'out', -0.96, 0.44, -0.138, 0.62, 3.6],
        // Continuous single-arc rebound directly into glancing back at the word
        [710, 'smooth', 0.16, 0.58, 0.024, -0.58, -4.2],
        // Mischievous wind-up rocking onto the right cheek and cocking the heel
        [850, 'smooth', 0.26, 0.74, 0.042, -1.02, -6.8],
        [925, 'smooth', 0.28, 0.78, 0.046, -1.08, -7.2],
        // Whip back-kick accelerating into exact heel contact at HIT, then crisp follow-through flick
        [HIT, 'in', 0.46, -1.08, -0.040, 1.52, 11.2],
        [1075, 'out', 0.62, -0.94, -0.028, 1.48, 12.2],
        [1195, 'smooth', 0.34, -0.44, -0.020, 0.96, 7.2],
        // Plants back down softly and watches the word slide into place
        [1325, 'smooth', -0.26, -0.08, -0.042, -0.24, -2.0],
        [1580, 'smooth', 0.06, -0.12, 0.008, -0.28, -2.2],
        // Satisfied happy nod as the word rocks flat
        [1760, 'smooth', -0.42, 0.04, -0.060, 0.18, 1.9],
        [1975, 'out', 0.24, -0.02, 0.032, -0.08, -0.6],
        [2165, 'smooth', -0.05, 0, -0.007, 0.02, 0.15],
        [DURATION, 'out', 0, 0, 0, 0, 0],
    ];

    // [tMs, easing, ear, earShift, brow, cheek, smile, footLift] (ear and brow trail the body)
    const FACE_TRACK = [
        [0, null, 0, 0, 0, 0, 0, 0],
        [135, 'out', -0.34, -0.15, -0.25, 0.08, 2, 0],
        // Foot stays firmly planted through crouch hold until takeoff
        [190, 'linear', -0.38, -0.18, -0.28, 0.10, 2, 0],
        [295, 'out', -0.80, -0.36, 0.30, 0.16, 4, 1.7],
        [415, 'smooth', 0.86, 0.16, 0.24, 0.18, 4, 1.3],
        [535, 'out', -0.62, 0.24, -0.28, 0.20, 4, 0],
        [725, 'smooth', 0.56, 0.14, -0.22, 0.26, 5, 1.1],
        [860, 'smooth', 0.46, 0.14, -0.40, 0.30, 6, 2.5],
        [930, 'smooth', 0.44, 0.14, -0.42, 0.32, 7, 2.7],
        [HIT, 'in', -0.76, -0.34, 0.30, 0.46, 11, 2.55],
        [1080, 'out', -0.84, -0.36, 0.34, 0.52, 12, 3.35],
        [1205, 'smooth', -0.26, -0.10, 0.30, 0.58, 13, 2.1],
        [1335, 'smooth', 0.52, 0.04, 0.22, 0.66, 15, 0],
        [1600, 'smooth', 0.48, 0, 0.20, 0.70, 15, 0],
        [1780, 'smooth', 0.70, 0.06, 0.30, 0.82, 17, 0],
        [1990, 'out', 0.40, 0.02, 0.18, 0.54, 12, 0],
        [2180, 'smooth', -0.05, 0, -0.03, 0.08, 2, 0],
        [DURATION, 'out', 0, 0, 0, 0, 0, 0],
    ];

    // [tMs, easing, rise, gazeX, lift, slant, widthScale]
    const EYE_TRACK = [
        [0, null, 4, 0, 0, 0, 1],
        // Glances right toward its landing spot during the hop
        [130, 'out', 3.25, 0.85, 0, 0.06, 1.01],
        [470, 'smooth', 3.65, 0.60, 0, 0.04, 1.00],
        // Snaps back left to eye the word, narrowing during the heel cock
        [690, 'smooth', 3.35, -1.20, -0.40, -0.10, 1.00],
        [855, 'smooth', 2.70, -1.28, -0.42, -0.16, 1.00],
        [925, 'smooth', 2.65, -1.28, -0.42, -0.16, 1.00],
        // Playful effort squint timed to heel impact at HIT
        [1015, 'out', 1.10, -1.02, 0.06, 0, 1.04],
        // Opens wide watching the word slide into place
        [1175, 'out', 3.75, -1.24, -0.12, 0, 1.00],
        [1520, 'smooth', 3.65, -1.16, -0.12, 0, 1.00],
        // Warm happy squint for the satisfied nod
        [1730, 'smooth', 1.55, -0.35, 0.35, 0, 1.04],
        [1960, 'smooth', 1.75, 0, 0.30, 0, 1.03],
        [2160, 'out', 4.08, 0, 0.06, 0, 1.00],
        [DURATION, 'smooth', 4, 0, 0, 0, 1],
    ];

    const KICK_LINES = [[3.0, 19.2, 0.6, 17.8], [2.8, 23.6, 0.4, 24.5]];

    return {
        id: 'setup-title-kick',
        family: 'Setup',
        variant: 'Title Kick',
        order: 215,
        description: 'Coils and hops gracefully into its spot, absorbs the landing, glances back to cock its heel, whips an accelerating back-kick at impact, and watches with a satisfied nod.',
        duration: DURATION,
        keyTimes: [0, 190, 510, HIT + 20, 1140, 1310, 1580, 1800, DURATION],
        render(elapsed, colors, rig) {
            if (elapsed <= 0 || elapsed >= this.duration) {
                return rig.composeSvg({ colors, clipId: 'c-' + this.id });
            }
            const [hop, shiftX, stretch, lean, tilt] = rig.trackAt(BODY_TRACK, elapsed);
            const [ear, earShift, brow, cheek, smile, footLift] = rig.trackAt(FACE_TRACK, elapsed);
            const eye = rig.trackAt(EYE_TRACK, elapsed);
            return rig.composeSvg({
                colors,
                clipId: 'c-' + this.id,
                pose: {
                    body: { hop, shiftX, stretch, lean, tilt },
                    face: { ear, earShift, brow, cheek, smile, footLift },
                    eye,
                },
                overlay: rig.actionLines({ lines: KICK_LINES, elapsed, start: HIT, end: HIT + 220, colors, stagger: 12 }),
                shadow: null,
            });
        },
    };
});
