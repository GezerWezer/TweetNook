'use strict';
(function (root, factory) {
    const anim = factory();
    if (typeof module !== 'undefined' && module.exports) module.exports = anim;
    if (root) (root.NOOK_ANIMS = root.NOOK_ANIMS || {})[anim.id] = anim;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
    const DURATION = 3200;

    // Step 5 -> Continue without a password (direct sibling of setup-password-lock):
    // Startled hop as Nook's 4px arch eye continuously morphs into a chunky UNLOCKED padlock,
    // holds clearly, then checks left and right with real idle-curious-scout holds and a sweat
    // drop before morphing smoothly back into neutral.
    // [tMs, easing, hop, shiftX, stretch, lean, tilt]
    const BODY_TRACK = [
        [0, null, 0, 0, 0, 0, 0],
        // Crisp startled "no password?!" hop
        [120, 'snap', 0.56, 0, 0.054, 0, 0],
        [380, 'out', 0.12, 0, 0.014, 0, 0],
        [580, 'smooth', 0.10, 0, 0.012, 0, 0],
        // Unhurried nervous glance left + readable 460ms hold
        [880, 'smooth', -0.24, -1.02, -0.038, -0.72, -4.2],
        [1360, 'smooth', -0.24, -1.06, -0.038, -0.76, -4.4],
        // Unhurried nervous glance right + readable 480ms hold
        [1700, 'smooth', -0.24, 1.02, -0.038, 0.72, 4.2],
        [2200, 'smooth', -0.24, 1.06, -0.038, 0.76, 4.4],
        // Sheepish little shrug back to center
        [2580, 'out', -0.30, 0, -0.048, 0, 0],
        [2880, 'out', 0.14, 0, 0.016, 0, 0],
        [DURATION, 'smooth', 0, 0, 0, 0, 0],
    ];

    // [tMs, easing, ear, earShift, brow, cheek, smile, footLift]
    const FACE_TRACK = [
        [0, null, 0, 0, 0, 0, 0, 0],
        [130, 'snap', 0.94, 0, 0.76, -0.14, -3, 0.50],
        [395, 'out', 0.84, 0, 0.74, -0.10, -2, 0],
        [595, 'smooth', 0.82, 0, 0.74, -0.10, -2, 0],
        [900, 'smooth', 0.45, -0.35, 0.66, -0.20, -4, 0],
        [1375, 'smooth', 0.40, -0.38, 0.64, -0.22, -4, 0],
        [1720, 'smooth', 0.45, 0.35, 0.66, -0.20, -4, 0],
        [2215, 'smooth', 0.40, 0.38, 0.64, -0.22, -4, 0],
        [2600, 'out', -0.24, 0, 0.24, 0.20, 2, 0],
        [2900, 'out', 0.20, 0, 0.12, 0.14, 2, 0],
        [DURATION, 'smooth', 0, 0, 0, 0, 0, 0],
    ];

    // [tMs, easing, morph, cx, cy, sx, sy, angle]
    const UNLOCK_TRACK = [
        [0, null, 0, 16.0, 16.4, 1.00, 1.00, 0],
        [280, 'out', 1, 16.0, 16.4, 0.96, 1.04, -3],
        [580, 'smooth', 1, 16.0, 16.4, 1.00, 1.00, 0],
        [880, 'smooth', 1, 15.1, 16.5, 0.96, 1.00, -5],
        [1360, 'smooth', 1, 15.0, 16.5, 0.96, 1.00, -5],
        [1700, 'smooth', 1, 16.9, 16.5, 0.96, 1.00, 5],
        [2200, 'smooth', 1, 17.0, 16.5, 0.96, 1.00, 5],
        [2480, 'smooth', 1, 16.0, 16.5, 1.00, 1.00, 0],
        [DURATION, 'smooth', 0, 16.0, 16.5, 1.00, 1.00, 0],
    ];

    const STARTLE_LINES = [[10.8, 4.8, 9.2, 2.4], [16.0, 4.0, 16.0, 1.4], [21.2, 4.8, 22.8, 2.4]];

    function renderOverlay(elapsed, shiftX, colors, rig) {
        let fx = rig.actionLines({ lines: STARTLE_LINES, elapsed, start: 40, end: 360, colors, stagger: 16 });
        if (elapsed > 920 && elapsed < 2520) {
            const u = (elapsed - 920) / 1600;
            const pop = rig.EASING.backOut(rig.clamp((elapsed - 920) / 190, 0, 1));
            const fade = elapsed > 2200 ? 1 - rig.EASING.in((elapsed - 2200) / 320) : 1;
            fx += rig.dropletMarkup({
                cx: 24.4 + shiftX * 0.55,
                cy: 7.4 + rig.EASING.in(u) * 3.0,
                size: 3.8 * rig.clamp(pop, 0.2, 1.15) * (0.7 + 0.3 * fade),
                color: colors.accent,
                opacity: fade,
                halo: colors.bg,
            });
        }
        return fx;
    }

    return {
        id: 'setup-password-open',
        family: 'Setup',
        variant: 'Unlocked Eye (Nervous Glance)',
        order: 210,
        description: 'Hops startled as its arch eye continuously morphs into a chunky unlocked padlock, nervously checks left and right with readable holds and a sweat drop, then morphs smoothly back.',
        duration: DURATION,
        keyTimes: [0, 140, 440, 1080, 1360, 1880, 2200, 2720, DURATION],
        render(elapsed, colors, rig) {
            if (elapsed <= 0 || elapsed >= this.duration) {
                return rig.composeSvg({ colors, clipId: 'c-' + this.id });
            }
            const [hop, shiftX, stretch, lean, tilt] = rig.trackAt(BODY_TRACK, elapsed);
            const [ear, earShift, brow, cheek, smile, footLift] = rig.trackAt(FACE_TRACK, elapsed);
            const [morph, cx, cy, scaleX, scaleY, angle] = rig.trackAt(UNLOCK_TRACK, elapsed);

            const eyeCustom = rig.eyeMorphPadlock({
                morph,
                locked: 0,
                cx,
                cy,
                angle,
                scaleX,
                scaleY,
                color: colors.accent,
                bgColor: colors.bg,
            });

            return rig.composeSvg({
                colors,
                clipId: 'c-' + this.id,
                pose: {
                    body: { hop, shiftX, stretch, lean, tilt },
                    face: { ear, earShift, brow, cheek, smile, footLift },
                    eye: [4, 0, 0, 0, 1],
                },
                eyeCustom,
                overlay: renderOverlay(elapsed, shiftX, colors, rig),
                shadow: null,
            });
        },
    };
});
