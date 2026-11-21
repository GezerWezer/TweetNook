'use strict';
(function (root, factory) {
    const anim = factory();
    if (typeof module !== 'undefined' && module.exports) module.exports = anim;
    if (root) (root.NOOK_ANIMS = root.NOOK_ANIMS || {})[anim.id] = anim;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
    const DURATION = 1950;

    // [t, easing, hop, shiftX, stretch, lean, tilt]
    // Warm lean-in (+6.2 deg, shiftX +1.05) -> 3 clear unhurried ear-waves ->
    // clean, unhurried settle back to neutral with no bashful follow-up.
    const BODY_TRACK = [
        [0, null, 0, 0, 0, 0, 0],
        [180, 'out', -0.38, -0.28, -0.048, -0.26, -1.8],
        [410, 'backOut', 0.18, 1.02, 0.026, 0.86, 6.0],
        [575, 'smooth', 0.04, 0.94, 0.005, 0.78, 5.5],
        [740, 'smooth', 0.22, 1.08, 0.030, 0.92, 6.3],
        [905, 'smooth', 0.05, 0.96, 0.006, 0.80, 5.6],
        [1070, 'smooth', 0.20, 1.06, 0.028, 0.90, 6.2],
        [1235, 'smooth', 0.04, 0.92, 0.004, 0.76, 5.4],
        [1390, 'smooth', 0.14, 0.82, 0.018, 0.68, 4.9],
        [1520, 'smooth', 0.08, 0.66, 0.010, 0.54, 3.8],
        [1785, 'smooth', -0.07, -0.06, -0.010, -0.07, -0.5],
        [DURATION, 'out', 0, 0, 0, 0, 0],
    ];

    // Three friendly ear-waves: a modest tip swing that flicks out and back,
    // then eases smoothly back to rest: [t, easing, ear, earShift, brow]
    const EAR_BROW_TRACK = [
        [0, null, 0, 0, 0],
        [195, 'out', -0.42, -0.28, -0.12],
        [365, 'out', 0.92, 0.35, 0.32],
        [505, 'out', 1.24, -1.62, 0.40],
        [670, 'smooth', 0.78, 1.44, 0.34],
        [835, 'smooth', 1.32, -1.70, 0.44],
        [1000, 'smooth', 0.76, 1.42, 0.35],
        [1165, 'smooth', 1.20, -1.54, 0.40],
        [1330, 'smooth', 0.68, 1.08, 0.26],
        [1510, 'smooth', 0.48, 0.18, 0.18],
        [1805, 'smooth', -0.09, -0.07, -0.04],
        [DURATION, 'out', 0, 0, 0],
    ];

    // Motion ticks off the ear tip at each end of a wave swing, drawn in body space so they
    // follow the lean.
    const WAVE_OUT_LINES = [[4.4, 4.0, 2.6, 2.8], [3.2, 6.8, 1.2, 6.6]];
    const WAVE_BACK_LINES = [[16.4, 3.4, 17.8, 2.0], [17.0, 5.6, 19.0, 5.2]];
    function renderWaveLines(elapsed, colors, rig) {
        let out = '';
        for (const t of [505, 835, 1165]) {
            out += rig.actionLines({ lines: WAVE_OUT_LINES, elapsed, start: t - 60, end: t + 160, colors, stagger: 18 });
        }
        for (const t of [670, 1000, 1330]) {
            out += rig.actionLines({ lines: WAVE_BACK_LINES, elapsed, start: t - 60, end: t + 160, colors, stagger: 18 });
        }
        return out;
    }

    // Warm welcoming smile held through the wave, then relaxing cleanly to neutral:
    // [t, easing, cheek, smile, footLift]
    const SMILE_FOOT_TRACK = [
        [0, null, 0, 0, 0],
        [185, 'out', 0.14, 1.8, 0],
        [420, 'out', 0.78, 9.8, 0.26],
        [840, 'smooth', 0.92, 11.8, 0.34],
        [1360, 'smooth', 0.86, 10.8, 0.20],
        [1515, 'smooth', 0.70, 8.8, 0.10],
        [1795, 'smooth', 0.06, 0.8, 0],
        [DURATION, 'out', 0, 0, 0],
    ];

    // Friendly gaze during the 3 waves, staying open and warm as Nook settles back:
    // [t, easing, rise, gazeX, lift, slant, widthScale]
    const EYE_TRACK = [
        [0, null, 4, 0, 0, 0, 1],
        [130, 'in', 1.35, 0.14, 0.35, -0.05, 1.00],
        [360, 'out', 4.38, 0.65, 0.65, 0.22, 1.02],
        [505, 'smooth', 4.44, 0.54, 0.70, 0.24, 1.02],
        [670, 'smooth', 4.30, 0.70, 0.66, 0.22, 1.01],
        [835, 'smooth', 4.48, 0.52, 0.72, 0.26, 1.03],
        [1000, 'smooth', 4.30, 0.68, 0.66, 0.22, 1.01],
        [1165, 'smooth', 4.42, 0.54, 0.70, 0.24, 1.02],
        [1365, 'smooth', 4.26, 0.48, 0.62, 0.18, 1.01],
        [1510, 'smooth', 4.18, 0.34, 0.46, 0.12, 1.00],
        [1780, 'smooth', 4.02, -0.03, 0.03, -0.01, 1.00],
        [DURATION, 'out', 4, 0, 0, 0, 1],
    ];

    return {
        id: 'shy-wave-simple',
        family: 'Shy',
        variant: 'Simple Ear-Wave',
        order: 153,
        description: 'Leans in warmly to give three friendly ear-waves with little motion ticks, then settles cleanly back to neutral.',
        duration: DURATION,
        keyTimes: [0, 180, 505, 835, 1000, 1165, 1330, 1630, DURATION],
        render(elapsed, colors, rig) {
            if (elapsed <= 0 || elapsed >= this.duration) {
                return rig.composeSvg({ colors, clipId: 'c-' + this.id });
            }

            const [hop, shiftX, stretch, lean, tilt] = rig.trackAt(BODY_TRACK, elapsed);
            const [ear, earShift, brow] = rig.trackAt(EAR_BROW_TRACK, elapsed);
            const [cheek, smile, footLift] = rig.trackAt(SMILE_FOOT_TRACK, elapsed);
            const [rise, gazeX, lift, slant, widthScale] = rig.trackAt(EYE_TRACK, elapsed);

            const body = { hop, shiftX, stretch, lean, tilt, pivotX: 16, pivotY: 21, baseY: 25 };
            const lines = renderWaveLines(elapsed, colors, rig);
            const overlay = lines ? `<g transform="${rig.bodyTransform(body)}">${lines}</g>` : '';

            return rig.composeSvg({
                colors,
                clipId: 'c-' + this.id,
                overlay,
                pose: {
                    body,
                    face: { ear, earShift, brow, cheek, smile, footLift },
                    eye: [rise, gazeX, lift, slant, widthScale],
                },
            });
        },
    };
});
