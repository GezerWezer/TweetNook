'use strict';
(function (root, factory) {
    const node = typeof module !== 'undefined' && module.exports;
    const rig = node ? require('../rig.js') : root.NookRig;
    rig.defineAnim(factory(rig), root, node && module);
})(typeof globalThis !== 'undefined' ? globalThis : this, function (rig) {
    const DURATION = 2350;
    // Setup moves the tile along a ballistic hop arc (190..510) into Nook's spot and slides the
    // word away when the heel connects at HIT (1000ms). Landing compresses smoothly across 510ms
    // into a cushioned catch, and the back-kick whips on one C2-smooth curve peaking in velocity
    // right at HIT before decelerating into its follow-through extension.
    const HIT = 1000;

    const springOut = u => 1 - Math.pow(1 - Math.pow(u, 1.55), 3.0);
    const landCatch = u => 1 - Math.pow(1 - Math.pow(u, 1.95), 2.8);
    // Asymmetric whip curve across 900..1065ms: hits 84% extension at peak velocity right at
    // HIT (1000ms), pushes through the word's 55ms compression, and cushions cleanly to rest.
    const whipKick = u => 1 - Math.pow(1 - Math.pow(u, 1.85), 3.6);

    // [tMs, easing, hop, shiftX, stretch, lean, tilt]
    const BODY_TRACK = [
        [0, null, 0, 0, 0, 0, 0],
        // Smooth pre-hop gather leaning back-left before springing toward Nook's dock
        [130, springOut, -0.96, -0.24, -0.140, -0.62, -4.2],
        [190, 'smooth', -1.06, -0.28, -0.154, -0.70, -4.8],
        // Athletic spring up and right along the takeoff tangent
        [295, springOut, 1.02, 0.24, 0.128, 0.74, 5.2],
        // Weightless mid-air apex float & turnover
        [410, 'smooth', 0.68, 0.16, -0.020, 0.18, -1.4],
        // Smooth descent through 510ms contact into a plush post-landing cushion at 590ms
        [590, landCatch, -0.96, 0.44, -0.146, 0.66, 4.2],
        // Continuous single-arc rebound flowing into glancing back over the shoulder
        [740, 'smooth', 0.16, 0.60, 0.024, -0.60, -4.4],
        // Mischievous wind-up rocking onto the right cheek to chamber the heel
        [850, 'smooth', 0.26, 0.76, 0.042, -1.04, -7.0],
        [900, 'smooth', 0.28, 0.78, 0.046, -1.08, -7.2],
        // Single C2-continuous mule-kick whip striking at HIT (1000ms) and pushing through squash
        [1065, whipKick, 0.64, -1.08, -0.024, 1.56, 12.4],
        [1210, 'smooth', 0.30, -0.44, -0.016, 0.88, 6.6],
        // Plants back down softly and watches the word glide into place
        [1350, 'smooth', -0.24, -0.10, -0.040, -0.24, -2.0],
        [1605, 'smooth', 0.08, -0.12, 0.010, -0.26, -2.1],
        // Warm satisfied nod as the word rocks flat into place
        [1785, 'smooth', -0.44, 0.05, -0.062, 0.20, 2.1],
        [2015, springOut, 0.24, -0.02, 0.032, -0.08, -0.6],
        [2185, 'smooth', -0.04, 0, -0.006, 0.02, 0.12],
        [DURATION, 'smooth', 0, 0, 0, 0, 0],
    ];

    // [tMs, easing, ear, earShift, brow, cheek, smile, footLift] (ear and brow trail the body)
    const FACE_TRACK = [
        [0, null, 0, 0, 0, 0, 0, 0],
        [140, springOut, -0.34, -0.15, -0.24, 0.08, 2, 0],
        // Foot stays planted through the gather until takeoff at 190ms
        [190, 'smooth', -0.38, -0.18, -0.28, 0.10, 2, 0],
        [310, springOut, -0.82, -0.34, 0.30, 0.16, 4, 1.68],
        [425, 'smooth', 0.82, 0.16, 0.24, 0.18, 4, 1.38],
        // Foot reaches down to plant at 510ms while ear and brow dip into the landing cushion
        [515, 'smooth', 0.16, 0.14, -0.04, 0.18, 4, 0],
        [605, 'smooth', -0.64, 0.22, -0.28, 0.22, 4.5, 0],
        // Chambers the heel inward during the back-glance wind-up
        [750, 'smooth', 0.54, 0.14, -0.22, 0.26, 5.5, 1.15],
        [860, 'smooth', 0.46, 0.14, -0.40, 0.30, 6.5, 2.15],
        [905, 'smooth', 0.44, 0.14, -0.42, 0.32, 7, 2.30],
        // Heel drives briskly up and out through HIT into the follow-through snap
        [1075, whipKick, -0.86, -0.36, 0.34, 0.50, 12, 3.42],
        [1220, 'smooth', -0.20, -0.08, 0.28, 0.54, 12.5, 1.85],
        [1360, 'smooth', 0.54, 0.04, 0.22, 0.58, 13.5, 0],
        [1620, 'smooth', 0.48, 0.00, 0.20, 0.60, 14, 0],
        [1800, 'smooth', 0.72, 0.06, 0.30, 0.72, 16, 0],
        [2030, springOut, 0.40, 0.02, 0.18, 0.48, 11, 0],
        [2195, 'smooth', -0.04, 0, -0.02, 0.08, 2, 0],
        [DURATION, 'smooth', 0, 0, 0, 0, 0, 0],
    ];

    // [tMs, easing, rise, gazeX, lift, slant, widthScale]
    const EYE_TRACK = [
        [0, null, 4, 0, 0, 0, 1],
        // Glances up-right toward its landing spot during the hop
        [140, springOut, 3.30, 0.84, 0.16, 0.06, 1.01],
        [490, 'smooth', 3.68, 0.58, 0.14, 0.04, 1.00],
        [590, 'smooth', 3.20, 0.24, 0.10, 0.00, 1.01],
        // Snaps back left to eye the word, narrowing during the heel chamber
        [710, 'smooth', 3.35, -1.16, 0.08, -0.10, 1.00],
        [855, 'smooth', 2.66, -1.24, 0.06, -0.16, 1.00],
        [905, 'smooth', 2.62, -1.24, 0.06, -0.16, 1.00],
        // Playful effort squint timed to heel impact at HIT
        [1015, whipKick, 1.12, -0.98, 0.36, 0, 1.04],
        // Opens bright and lifted above the smiling cheek watching the word slide into place
        [1190, springOut, 3.72, -1.14, 0.38, -0.04, 1.00],
        [1560, 'smooth', 3.66, -1.08, 0.38, -0.04, 1.00],
        // Warm happy squint for the satisfied nod
        [1765, 'smooth', 1.40, -0.28, 0.52, 0, 1.03],
        [1990, 'smooth', 1.65, 0, 0.44, 0, 1.03],
        [2180, springOut, 4.08, 0, 0.06, 0, 1.00],
        [DURATION, 'smooth', 4, 0, 0, 0, 1],
    ];

    // Bracket the actual y≈19.5 kicked heel cleanly outside the leg's outer stroke.
    const KICK_LINES = [[2.1, 17.8, 0.5, 16.5], [2.2, 21.2, 0.5, 22.3]];

    const POSE = { body: BODY_TRACK, face: FACE_TRACK, eye: EYE_TRACK };

    return {
        id: 'setup-title-kick',
        family: 'Setup',
        variant: 'Title Kick',
        order: 215,
        description: 'Coils and hops into its spot with a cushioned landing, glances back to chamber its heel, whips a follow-through back-kick at impact, and watches with a satisfied nod.',
        duration: DURATION,
        keyTimes: [0, 190, 590, HIT + 20, 1085, 1350, 1605, 1800, DURATION],
        render(elapsed, colors, rig) {
            const { body, face, eye } = rig.poseAt(elapsed, POSE);
            return rig.composeSvg({
                colors,
                pose: {
                    body,
                    face,
                    eye,
                },
                overlay: rig.actionLines({ lines: KICK_LINES, elapsed, start: HIT - 12, end: HIT + 220, colors, stagger: 12 }),
                shadow: null,
            });
        },
    };
});
