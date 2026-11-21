'use strict';
(function (root, factory) {
    const anim = factory();
    if (typeof module !== 'undefined' && module.exports) module.exports = anim;
    if (root) (root.NOOK_ANIMS = root.NOOK_ANIMS || {})[anim.id] = anim;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
    // [tMs, easing, hop, shiftX, stretch, lean, tilt]
    const BODY_TRACK = [
        [0, null, 0, 0, 0, 0, 0],
        [130, 'in', -0.85, 0.15, -0.105, -0.3, 1.4],          // Count-in bass crouch
        [260, 'backOut', 1.05, -1.55, 0.05, 0.75, -9.0],      // Beat 1: Left hip-sway
        [430, 'in', -0.65, -0.08, -0.095, 0.0, -0.4],         // Off-beat 1 bounce crouch
        [580, 'backOut', 1.15, 1.55, 0.055, -0.75, 9.0],      // Beat 2: Right hip-sway
        [750, 'in', -0.7, 0.08, -0.1, 0.0, 0.4],              // Off-beat 2 bounce crouch
        [900, 'backOut', 1.15, -1.62, 0.055, 0.85, -9.2],     // Beat 3: Left hip-sway (bigger)
        [1070, 'in', -0.75, -0.08, -0.105, 0.0, -0.4],        // Off-beat 3 bounce crouch
        [1220, 'backOut', 1.2, 1.62, 0.06, -0.85, 9.2],       // Beat 4: Right hip-sway (climax)
        [1450, 'in', -0.95, 0.2, -0.13, -0.55, 2.4],          // Finale wind-up coil
        [1585, 'backOut', 1.35, -0.55, 0.06, 1.2, -6.5],      // SNAP! Disco finale pose
        [2115, 'smooth', 1.05, -0.48, 0.035, 1.05, -5.8],     // Crisp hang-time pose hold
        [2275, 'out', -0.3, 0.08, -0.048, -0.15, 0.75],       // Cushioned landing squash
        [2395, 'smooth', 0.06, -0.02, 0.012, 0.03, -0.15],    // Soft micro-rebound
        [2500, 'smooth', 0, 0, 0, 0, 0],
    ];

    // Staggered ~40-50ms behind body for whip-and-follow ear & brow overlap: [ear, earShift, brow]
    const EAR_TRACK = [
        [0, null, 0, 0, 0],
        [95, 'out', 0.2, 0.05, 0.05],
        [165, 'in', -0.7, 0.15, -0.35],
        [300, 'backOut', 1.25, -0.45, 0.6],
        [465, 'in', -0.45, -0.05, 0.1],
        [620, 'backOut', 1.32, 0.5, 0.65],
        [785, 'in', -0.48, 0.05, 0.1],
        [940, 'backOut', 1.3, -0.5, 0.72],
        [1105, 'in', -0.52, -0.05, 0.12],
        [1260, 'backOut', 1.35, 0.55, 0.78],
        [1480, 'in', -0.82, 0.2, -0.35],
        [1615, 'backOut', 1.35, -0.38, 0.95],
        [2135, 'smooth', 1.2, -0.32, 0.85],
        [2305, 'out', -0.32, 0.08, -0.08],
        [2415, 'smooth', 0.12, -0.02, 0.04],
        [2500, 'smooth', 0, 0, 0],
    ];

    // Alternating disco footwork & hip-curl pops: [footLift, cheek, smile]
    const STEP_TRACK = [
        [0, null, 0, 0, 0],
        [130, 'in', 0.15, 0.75, -4],
        [255, 'backOut', 0.05, 2.2, -11],                     // Beat 1: Left foot plants, right hip/cheek pops
        [430, 'in', 0.35, 0.95, -5],
        [575, 'backOut', 2.85, 0.55, -6],                     // Beat 2: Left foot kicks high!
        [750, 'in', 0.2, 1.0, -5.5],
        [895, 'backOut', 0.05, 2.4, -12],                     // Beat 3: Left foot plants, bigger right cheek pop
        [1070, 'in', 0.35, 1.05, -6],
        [1215, 'backOut', 3.05, 0.6, -7],                     // Beat 4: High disco heel-kick!
        [1450, 'in', 0.0, 0.85, -4],
        [1585, 'backOut', 2.15, 2.15, -13.5],                 // Finale pose: snappy heel flair + big grin
        [2115, 'smooth', 1.8, 2.0, -12.5],
        [2270, 'out', 0.0, 0.32, -2],
        [2395, 'smooth', 0.0, 0.06, -0.4],
        [2500, 'smooth', 0, 0, 0],
    ];

    // [rise, gazeX, lift, slant, widthScale]
    const EYE_TRACK = [
        [0, null, 4, 0, 0, 0, 1],
        [130, 'in', 2.25, -0.35, 0.95, 0.1, 1.06],
        [260, 'out', 2.5, -1.0, 1.32, 0.26, 1.08],
        [430, 'in', 2.0, 0.0, 1.05, 0.0, 1.1],
        [580, 'out', 2.5, 1.0, 1.32, -0.26, 1.08],
        [750, 'in', 1.95, 0.0, 1.08, 0.0, 1.1],
        [900, 'out', 2.4, -1.05, 1.4, 0.28, 1.09],
        [1070, 'in', 1.9, 0.0, 1.1, 0.0, 1.11],
        [1220, 'out', 2.4, 1.05, 1.4, -0.28, 1.09],
        [1450, 'in', 1.75, 0.0, 0.95, 0.0, 1.12],
        [1585, 'backOut', 4.75, -0.3, 0.85, 0.22, 1.04],      // Bright proud "Ta-Da!" beaming arch
        [2120, 'smooth', 4.6, -0.25, 0.75, 0.18, 1.03],
        [2285, 'out', 3.88, 0.05, 0.08, -0.04, 1.01],
        [2500, 'smooth', 4, 0, 0, 0, 1],
    ];

    // Two floating music notes: one above the right shoulder, a smaller one in the top-left
    // corner that is gone before the finale raises the ear.
    const NOTES = [
        { start: 290, end: 1250, x0: 25.0, y0: 10.6, x1: 24.6, y1: 5.4, sway: 0.45, a0: -12, a1: 12, size: 6.4 },
        { start: 610, end: 1450, x0: 4.0, y0: 7.6, x1: 3.8, y1: 4.2, sway: -0.35, a0: 12, a1: -12, size: 5.6 },
    ];

    // Snap rays on the finale pose.
    const FINALE_LINES = [[6.4, 3.6, 4.6, 2.0], [27.5, 7.2, 29.7, 5.8], [28.8, 16.0, 31.3, 16.5]];

    function floatingNote(elapsed, spec, colors, rig) {
        const { start, end, x0, y0, x1, y1, sway, a0, a1, size } = spec;
        if (elapsed <= start || elapsed >= end) return '';
        const u = (elapsed - start) / (end - start);
        const rise = rig.EASING.out(u);
        const pop = u < 0.16 ? rig.EASING.backOut(u / 0.16) : 1;
        const fade = u < 0.12 ? u / 0.12 : (u > 0.70 ? 1 - (u - 0.70) / 0.30 : 1);
        const cx = rig.lerp(x0, x1, rise) + Math.sin(u * Math.PI * 2.2) * sway;
        const cy = rig.lerp(y0, y1, rise);
        const angle = rig.lerp(a0, a1, u) + Math.cos(u * Math.PI * 2.2) * 5;
        return rig.xdsIcon('music', {
            cx,
            cy,
            size: size * Math.max(0.05, pop),
            angle,
            color: colors.accent,
            opacity: rig.clamp(fade * 0.96, 0, 1),
            halo: colors.bg,
        });
    }

    return {
        id: 'celebrating-groove',
        family: 'Celebrating',
        variant: 'Happy Disco Groove',
        order: 61,
        description: 'Grooves through a punchy four-beat side-to-side disco dance with wide hip sways, high heel kicks, and two bold floating musical notes before holding a cheeky star finale pose.',
        duration: 2500,
        keyTimes: [0, 130, 260, 580, 900, 1220, 1450, 1610, 2500],
        render(elapsed, colors, rig) {
            if (elapsed <= 0 || elapsed >= this.duration) {
                return rig.composeSvg({ colors, clipId: 'c-' + this.id });
            }

            const [hop, shiftX, stretch, lean, tilt] = rig.trackAt(BODY_TRACK, elapsed);
            const [ear, earShift, brow] = rig.trackAt(EAR_TRACK, elapsed);
            const [footLift, cheek, smile] = rig.trackAt(STEP_TRACK, elapsed);
            const eye = rig.trackAt(EYE_TRACK, elapsed);

            let overlay = rig.actionLines({ lines: FINALE_LINES, elapsed, start: 1570, end: 1950, colors, stagger: 20 });
            for (let i = 0; i < NOTES.length; i++) {
                overlay += floatingNote(elapsed, NOTES[i], colors, rig);
            }

            return rig.composeSvg({
                colors,
                clipId: 'c-' + this.id,
                pose: {
                    body: { hop, shiftX, stretch, lean, tilt },
                    face: { ear, earShift, brow, cheek, smile, footLift },
                    eye,
                },
                overlay,
            });
        },
    };
});
