'use strict';
(function (root, factory) {
    const anim = factory();
    if (typeof module !== 'undefined' && module.exports) module.exports = anim;
    if (root) (root.NOOK_ANIMS = root.NOOK_ANIMS || {})[anim.id] = anim;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
    const DURATION = 2900;

    // Step 1 -> Skip uploading an archive (Start with an empty archive):
    // Clean, pure-character disappointment built around Nook's upright forward-hanging frown:
    // 1) Brief expectant register ("huh?"), then hangs its head forward-right as its smile drains
    //    into a clear pouty frown with downcast eyes.
    // 2) Closes its eye for one slow, heavy sigh-blink that deepens the droop and frown, holding
    //    the disappointed pout so it reads cleanly.
    // 3) Looks back up with a small resigned "okay..." nod and settles calmly back to neutral.

    // [tMs, easing, hop, shiftX, stretch, lean, tilt]
    const BODY_TRACK = [
        [0, null, 0, 0, 0, 0, 0],
        // Brief responsive register
        [120, 'snap', 0.22, 0.10, 0.024, 0.14, 0.8],
        // Hangs head forward-right into the signature disappointed frown pose
        [520, 'out', -0.36, 0.48, -0.042, 0.78, 4.4],
        [920, 'smooth', -0.42, 0.52, -0.048, 0.84, 4.8],
        // Slow inhale lift during the heavy sigh-blink
        [1110, 'in', -0.26, 0.46, -0.026, 0.72, 4.0],
        // Heavy exhale droop deepening the head-hang + generous readable hold
        [1460, 'out', -0.64, 0.60, -0.072, 1.00, 6.0],
        [2020, 'smooth', -0.68, 0.62, -0.076, 1.04, 6.2],
        // Reluctant glance back up toward user ("okay...")
        [2290, 'out', -0.20, 0.16, -0.022, 0.24, 1.6],
        // Small resigned nod -> calm settle back to neutral
        [2490, 'in', -0.48, 0.28, -0.052, 0.56, 3.8],
        [2720, 'out', 0.08, 0, 0.010, -0.04, -0.2],
        [DURATION, 'smooth', 0, 0, 0, 0, 0],
    ];

    // [tMs, easing, ear, earShift, brow, cheek, smile, footLift, frown]
    // Ear stays recognizable as Nook's folder tab—just gently drooped—while the smile bends into a clean frown.
    const FACE_TRACK = [
        [0, null, 0, 0, 0, 0, 0, 0, 0],
        [130, 'snap', 0.42, 0.08, 0.22, 0.12, 2, 0, 0],
        // Smile drains straight into the clean pouty frown
        [535, 'out', -0.38, 0.18, -0.10, -0.20, -8, 0, 0.48],
        [935, 'smooth', -0.44, 0.20, -0.12, -0.22, -9, 0, 0.52],
        // Subtle breath lift during the slow blink
        [1125, 'in', -0.24, 0.14, -0.02, -0.18, -7, 0, 0.46],
        // Deepens gently on the exhale sigh + readable hold
        [1480, 'out', -0.72, 0.24, -0.24, -0.28, -11, 0, 0.58],
        [2040, 'smooth', -0.78, 0.26, -0.26, -0.30, -11, 0, 0.60],
        // Wistful lift -> resigned nod -> neutral
        [2310, 'out', -0.26, 0.08, -0.08, -0.14, -5, 0, 0.30],
        [2505, 'in', -0.52, 0.16, -0.20, -0.20, -7, 0, 0.40],
        [2735, 'out', 0.12, 0, 0.06, 0.06, 1, 0, 0],
        [DURATION, 'smooth', 0, 0, 0, 0, 0, 0, 0],
    ];

    // [tMs, easing, rise, gazeX, lift, slant, widthScale]
    // Keeps Nook's open, chunky arch eye looking downcast (never squashed into a thin flat line).
    const EYE_TRACK = [
        [0, null, 4.0, 0, 0, 0, 1.0],
        [115, 'snap', 4.24, 0.45, 0.18, 0.04, 0.99],
        // Downcast arch gaze right in the signature frown pose
        [515, 'out', 3.15, 1.06, -0.14, 0.22, 0.99],
        [915, 'smooth', 3.05, 1.12, -0.18, 0.24, 0.99],
        // Slow heavy sigh-blink
        [1105, 'in', 0.42, 0.95, -0.10, 0.12, 1.04],
        [1240, 'smooth', 0.40, 0.95, -0.12, 0.12, 1.04],
        // Reopens softly into the deeper disappointed downcast gaze
        [1455, 'out', 2.86, 1.08, 0.14, 0.28, 0.98],
        [2015, 'smooth', 2.78, 0.94, 0.08, 0.26, 0.98],
        // Glances back up toward center -> soft blink on the resigned nod -> neutral
        [2285, 'out', 3.60, 0.18, 0.06, 0.08, 0.99],
        [2480, 'in', 1.85, 0.14, -0.06, 0.06, 1.02],
        [2725, 'out', 4.14, 0, 0.06, 0, 1.00],
        [DURATION, 'smooth', 4.0, 0, 0, 0, 1.0],
    ];

    return {
        id: 'setup-skip-archive',
        family: 'Setup',
        variant: 'Archive Skipped (Disappointed)',
        order: 212,
        description: 'Hangs its head forward as its smile bends into a pouty frown with downcast eyes, takes one slow heavy sigh-blink that deepens the droop, then gives a small resigned nod back to neutral.',
        duration: DURATION,
        keyTimes: [0, 130, 540, 1560, 1880, 2290, 2490, 2720, DURATION],
        render(elapsed, colors, rig) {
            if (elapsed <= 0 || elapsed >= this.duration) {
                return rig.composeSvg({ colors, clipId: 'c-' + this.id });
            }
            const [hop, shiftX, stretch, lean, tilt] = rig.trackAt(BODY_TRACK, elapsed);
            const [ear, earShift, brow, cheek, smile, footLift, frown] = rig.trackAt(FACE_TRACK, elapsed);
            const eye = rig.trackAt(EYE_TRACK, elapsed);

            return rig.composeSvg({
                colors,
                clipId: 'c-' + this.id,
                pose: {
                    body: { hop, shiftX, stretch, lean, tilt },
                    face: { ear, earShift, brow, cheek, smile, footLift, frown },
                    eye,
                },
                shadow: null,
            });
        },
    };
});
