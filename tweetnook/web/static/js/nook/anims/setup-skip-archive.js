'use strict';
(function (root, factory) {
    const node = typeof module !== 'undefined' && module.exports;
    const rig = node ? require('../rig.js') : root.NookRig;
    rig.defineAnim(factory(rig), root, node && module);
})(typeof globalThis !== 'undefined' ? globalThis : this, function (rig) {
    const DURATION = 3260;
    // The sulk a host holds: one slow breath, out at the start and in at the end, played back and
    // forth. Every channel crosses it in a single rest-to-rest segment, so both turnarounds are
    // smooth and the pose a release leaves from is always moving gently.
    const SULK = [1600, 2200];

    // Step 1 -> Skip uploading an archive (Start with an empty archive):
    // 1) A quick expectant "huh?" lift that hangs for a beat, then Nook deflates forward-right as
    //    its smile drains into a pouty frown with downcast eyes, sagging slightly past the pose.
    // 2) One slow sigh: breathes in, closes its eye at the top, and droops deeper on the exhale.
    // 3) The sulk, breathing slowly while a host holds it.
    // 4) Eyes lead a wistful look back up ("okay..."), a small resigned nod with a soft blink,
    //    and an unhurried settle to neutral.
    // The ear trails the body by 30-50ms and the face by about 20ms; the eye leads look changes.

    // [tMs, easing, hop, shiftX, stretch, lean, tilt]
    const BODY_TRACK = [
        [0, null, 0, 0, 0, 0, 0],
        // "Huh?": snaps up, and the long tail of the snap is the hang
        [190, 'snap', 0.26, 0.10, 0.028, 0.12, 0.6],
        // Deflates forward-right, sags a little past the frown pose, then rebounds into it
        [640, 'smooth', -0.46, 0.52, -0.052, 0.86, 4.9],
        [820, 'smooth', -0.37, 0.48, -0.043, 0.78, 4.4],
        [960, 'smooth', -0.40, 0.50, -0.046, 0.80, 4.6],
        // The sigh: in, then out into the deepest droop
        [1220, 'smooth', -0.20, 0.44, -0.016, 0.68, 3.7],
        [SULK[0], 'smooth', -0.70, 0.60, -0.076, 1.02, 6.0],
        [SULK[1], 'smooth', -0.42, 0.55, -0.046, 0.86, 4.9],
        // Looks back up, a beat, the resigned nod, then past neutral and settle
        [2460, 'smooth', -0.18, 0.16, -0.020, 0.24, 1.6],
        [2560, 'smooth', -0.21, 0.16, -0.023, 0.26, 1.8],
        [2760, 'smooth', -0.50, 0.26, -0.054, 0.54, 3.6],
        [2980, 'smooth', 0.10, 0, 0.012, -0.05, -0.3],
        [DURATION, 'smooth', 0, 0, 0, 0, 0],
    ];

    // [tMs, easing, brow, cheek, smile, frown]
    const FACE_TRACK = [
        [0, null, 0, 0, 0, 0],
        [150, 'snap', 0.22, 0.12, 2, 0],
        [660, 'smooth', -0.12, -0.22, -9, 0.52],
        [840, 'smooth', -0.10, -0.20, -8, 0.48],
        [980, 'smooth', -0.11, -0.21, -8.5, 0.50],
        [1240, 'smooth', -0.02, -0.18, -7, 0.44],
        [SULK[0], 'smooth', -0.24, -0.28, -11, 0.58],
        [SULK[1], 'smooth', -0.15, -0.24, -9.5, 0.53],
        [2480, 'smooth', -0.08, -0.14, -5, 0.30],
        [2580, 'smooth', -0.09, -0.15, -5.5, 0.32],
        [2780, 'smooth', -0.20, -0.20, -7, 0.40],
        [3000, 'smooth', 0.06, 0.06, 1, 0],
        [DURATION, 'smooth', 0, 0, 0, 0],
    ];

    // [tMs, easing, ear, earShift]
    // The folder tab stays recognisable, just drooped; it drags behind each body move.
    const EAR_TRACK = [
        [0, null, 0, 0],
        [170, 'snap', 0.42, 0.08],
        [700, 'smooth', -0.48, 0.20],
        [880, 'smooth', -0.40, 0.18],
        [1000, 'smooth', -0.42, 0.19],
        [1260, 'smooth', -0.22, 0.14],
        [SULK[0], 'smooth', -0.74, 0.24],
        [SULK[1], 'smooth', -0.56, 0.21],
        [2510, 'smooth', -0.26, 0.08],
        [2610, 'smooth', -0.28, 0.09],
        [2810, 'smooth', -0.54, 0.16],
        [3030, 'smooth', 0.14, 0],
        [DURATION, 'smooth', 0, 0],
    ];

    // [tMs, easing, rise, gazeX, lift, slant, widthScale]
    // An open, chunky downcast arch (never a thin flat line). Gaze stays under 0.9 to the right
    // so the eye keeps clear of the frown's corner at 28px.
    const EYE_TRACK = [
        [0, null, 4.0, 0, 0, 0, 1.0],
        [170, 'snap', 4.26, 0.40, 0.18, 0.04, 0.99],
        [600, 'smooth', 3.10, 0.84, 0.16, 0.12, 0.99],
        [960, 'smooth', 3.04, 0.88, 0.14, 0.14, 0.99],
        // A slow, heavy blink: closes as the breath peaks, opens on the exhale
        [1070, 'smooth', 3.00, 0.88, 0.16, 0.12, 0.99],
        [1260, 'smooth', 0.42, 0.86, 0.10, 0.08, 1.04],
        [1360, 'smooth', 0.40, 0.86, 0.10, 0.08, 1.04],
        [SULK[0], 'smooth', 2.88, 0.86, 0.42, 0.16, 0.98],
        [SULK[1], 'smooth', 2.98, 0.66, 0.36, 0.14, 0.98],
        // Leads the look up, holds it, half-blinks on the nod
        [2430, 'smooth', 3.62, 0.16, 0.06, 0.08, 0.99],
        [2560, 'smooth', 3.58, 0.14, 0.04, 0.06, 0.99],
        [2720, 'smooth', 1.90, 0.12, -0.06, 0.06, 1.02],
        [2960, 'smooth', 4.12, 0, 0.05, 0, 1.00],
        [DURATION, 'smooth', 4.0, 0, 0, 0, 1.0],
    ];

    return {
        id: 'setup-skip-archive',
        family: 'Setup',
        variant: 'Archive Skipped (Disappointed)',
        order: 212,
        description: 'Deflates forward as its smile bends into a pouty frown with downcast eyes, sighs with one slow heavy blink that deepens the droop, then looks back up with a small resigned nod and settles to neutral.',
        duration: DURATION,
        keyTimes: [0, 190, 640, SULK[0], 1900, SULK[1], 2460, 2760, DURATION],
        loop: SULK,
        loopMode: 'pingpong',
        render(elapsed, colors, rig) {
            const at = (track, fallback) => rig.trackAt(track, elapsed) || fallback;
            const [brow, cheek, smile, frown] = at(FACE_TRACK, [0, 0, 0, 0]);
            const [ear, earShift] = at(EAR_TRACK, [0, 0]);
            return rig.composeSvg({
                colors,
                pose: {
                    body: rig.bodyOf(at(BODY_TRACK, [0, 0, 0, 0, 0])),
                    face: rig.faceOf([ear, earShift, brow, cheek, smile, 0, frown]),
                    eye: rig.eyeOf(at(EYE_TRACK, rig.EYE_NEUTRAL)),
                },
                shadow: null,
            });
        },
    };
});
