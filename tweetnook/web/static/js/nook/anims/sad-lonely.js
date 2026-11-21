'use strict';
(function (root, factory) {
    const anim = factory();
    if (typeof module !== 'undefined' && module.exports) module.exports = anim;
    if (root) (root.NOOK_ANIMS = root.NOOK_ANIMS || {})[anim.id] = anim;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
    // [t, easing, scale, pivotY]
    const ROOM_SCALE_TRACK = [
        [0, null, 1.0, 18.5],
        [920, 'smooth', 1.0, 18.5],
        [1260, 'smooth', 0.78, 18.5],
        [2120, 'smooth', 0.77, 18.5],
        [2260, 'out', 0.81, 18.5],
        [2880, 'smooth', 0.82, 18.5],
        [3120, 'backOut', 1.02, 18.5],
        [3380, 'smooth', 1.0, 18.5],
        [3650, 'smooth', 1.0, 18.5],
    ];

    // [t, easing, hop, shiftX, stretch, lean, tilt]
    const BODY_TRACK = [
        [0, null, 0, 0, 0, 0, 0],
        [95, 'in', -0.28, -0.12, -0.035, -0.18, -0.5],
        // Hopeful glance left & right across the empty room
        [240, 'backOut', 0.58, -1.15, 0.045, -1.50, -3.4],
        [455, 'smooth', 0.42, -0.95, 0.025, -1.22, -2.8],
        [540, 'in', 0.05, 0.02, -0.03, 0.08, 0.2],
        [695, 'backOut', 0.62, 1.20, 0.05, 1.55, 3.5],
        [925, 'smooth', 0.40, 0.95, 0.02, 1.18, 2.6],
        // Retreat vulnerably into the quiet corner + poignant ~860ms hold
        [1260, 'smooth', -1.38, -1.42, -0.15, -1.08, -3.8],
        [1720, 'smooth', -1.46, -1.46, -0.16, -1.15, -4.0],
        [2120, 'smooth', -1.42, -1.42, -0.155, -1.10, -3.8],
        // Timid wide-eyed peek up from the corner (~650ms hold)
        [2250, 'out', -0.82, -1.08, -0.075, 0.45, 2.6],
        [2880, 'smooth', -0.74, -1.00, -0.065, 0.52, 2.8],
        // Anticipation dip -> warm joyful brighten on feeling noticed
        [2965, 'in', -1.12, -0.45, -0.12, 0.15, 0.4],
        [3125, 'backOut', 1.22, 0.08, 0.072, 0.42, 2.4],
        [3340, 'smooth', 0.42, 0.04, 0.02, 0.20, 1.0],
        [3510, 'smooth', -0.08, 0, -0.015, 0, -0.15],
        [3650, 'smooth', 0, 0, 0, 0, 0],
    ];

    // [t, easing, ear, cheek, smile, brow, earShift, footLift]
    const FACE_TRACK = [
        [0, null, 0, 0, 0, 0, 0, 0],
        [95, 'snap', 0.80, 0.05, 1, 0.20, -0.05, 0],
        [250, 'out', 1.18, 0.48, 6, 0.62, -0.48, 0.28],
        [455, 'smooth', 0.80, 0.30, 3, 0.38, -0.30, 0.10],
        [545, 'in', 0.30, 0.10, 0, 0.15, 0.05, 0.32],
        [705, 'out', 1.24, 0.55, 7, 0.68, 0.50, 0.28],
        [925, 'smooth', 0.65, 0.22, 2, 0.30, 0.24, 0],
        // Vulnerable huddled shrink in the corner (~860ms hold)
        [1275, 'smooth', -1.85, -0.92, -15, -0.95, -0.42, 0],
        [1740, 'smooth', -1.96, -0.98, -16, -1.02, -0.46, 0],
        [2120, 'smooth', -1.88, -0.92, -15, -0.96, -0.42, 0],
        // Cautious timid peek up with hopeful lifted brow (~650ms hold)
        [2265, 'out', 0.12, 0.18, -1, 0.58, 0.14, 0.14],
        [2880, 'smooth', 0.38, 0.30, 3, 0.68, 0.20, 0.16],
        // Warm welcoming brighten + hold
        [2970, 'in', -0.45, 0.18, 0, 0.28, 0, 0],
        [3135, 'backOut', 1.48, 1.28, 17, 0.88, 0.22, 0.45],
        [3350, 'smooth', 1.12, 0.95, 12, 0.60, 0.14, 0],
        [3650, 'smooth', 0, 0, 0, 0, 0, 0],
    ];

    // [t, easing, rise, gazeX, lift, slant, widthScale]
    const EYE_TRACK = [
        [0, null, 4.0, 0, 0, 0, 1.0],
        [90, 'out', 4.22, -0.25, 0.10, -0.05, 0.99],
        [230, 'snap', 4.50, -1.60, 0.38, -0.22, 1.0],
        [455, 'smooth', 4.35, -1.50, 0.30, -0.18, 1.0],
        [535, 'in', 0.45, 0, 0.06, 0, 1.05],
        [680, 'snap', 4.52, 1.60, 0.42, 0.22, 1.0],
        [925, 'smooth', 4.30, 1.48, 0.28, 0.16, 1.0],
        // Downcast closed sigh as Nook huddles quietly in the corner
        [1250, 'smooth', -1.62, -0.22, -0.24, 0.14, 0.95],
        [1740, 'smooth', -1.72, -0.25, -0.28, 0.16, 0.94],
        [2120, 'smooth', -1.60, -0.20, -0.24, 0.14, 0.95],
        // Wide hopeful eyes peeking timidly up into the room (~650ms hold)
        [2240, 'snap', 4.92, 1.32, 0.82, 0.22, 1.04],
        [2880, 'smooth', 4.98, 1.36, 0.86, 0.24, 1.04],
        // Warm beaming eye on feeling noticed
        [2970, 'in', 1.20, 0.35, 0.15, 0.05, 1.03],
        [3125, 'backOut', 4.85, 0.08, 0.52, 0.04, 1.02],
        [3350, 'smooth', 4.50, 0.04, 0.30, 0.02, 1.01],
        [3650, 'smooth', 4.0, 0, 0, 0, 1.0],
    ];

    function echoRing(elapsed, startMs, durMs, peakOp, swStart, color, rig) {
        if (elapsed <= startMs || elapsed >= startMs + durMs) return '';
        const u = rig.clamp((elapsed - startMs) / durMs, 0, 1);
        const eased = rig.EASING.out(u);
        const env = u < 0.20
            ? u / 0.20
            : Math.pow(1 - (u - 0.20) / 0.80, 1.4);
        const opacity = rig.clamp(peakOp * env, 0, 0.22);
        if (opacity <= 0.01) return '';
        return rig.eyeRingMarkup({
            cx: 15.2,
            cy: 18.2,
            rx: 10.6 + 3.9 * eased,
            ry: 9.2 + 3.6 * eased,
            strokeWidth: rig.lerp(swStart, 0.92, eased),
            filled: false,
            color,
            opacity,
        });
    }

    return {
        id: 'sad-lonely',
        family: 'Sad',
        variant: 'Empty Archive Echo',
        order: 131,
        description: 'Nook glances across an empty archive, shrinks quietly into the corner as two soft echo rings fade out, peeks timidly up with wide hopeful eyes, and brightens warmly on feeling noticed.',
        duration: 3650,
        keyTimes: [0, 320, 780, 1460, 1880, 2360, 2760, 3150, 3650],
        render(elapsed, colors, rig) {
            if (elapsed <= 0 || elapsed >= this.duration) {
                return rig.composeSvg({ colors, clipId: 'c-' + this.id });
            }

            const roomScale = rig.trackAt(ROOM_SCALE_TRACK, elapsed) || [1, 18.5];
            const body = rig.trackAt(BODY_TRACK, elapsed) || [0, 0, 0, 0, 0];
            const face = rig.trackAt(FACE_TRACK, elapsed) || [0, 0, 0, 0, 0, 0];
            const eye = rig.trackAt(EYE_TRACK, elapsed) || [4, 0, 0, 0, 1];

            const scaleVal = roomScale[0];
            const scalePivotY = roomScale[1];
            const needScale = Math.abs(scaleVal - 1) > 0.0005;

            const bodyOpts = {
                hop: body[0] || 0,
                shiftX: body[1] || 0,
                stretch: body[2] || 0,
                lean: body[3] || 0,
                tilt: body[4] || 0,
            };
            if (needScale && !rig.bodyTransform(bodyOpts)) {
                bodyOpts.hop = 0.0001;
            }

            const faceOpts = {
                ear: face[0],
                cheek: face[1],
                smile: face[2],
                brow: face[3],
                earShift: face[4],
                footLift: face[5],
            };

            const bodyTr = rig.bodyTransform(bodyOpts);
            const scalePrefix = needScale
                ? `translate(16 ${scalePivotY.toFixed(2)}) scale(${scaleVal.toFixed(4)}) translate(-16 ${(-scalePivotY).toFixed(2)})`
                : '';
            const fullCharTransform = [scalePrefix, bodyTr].filter(Boolean).join(' ');

            const underlay = echoRing(elapsed, 1220, 680, 0.22, 1.80, colors.accent, rig)
                + echoRing(elapsed, 1440, 660, 0.18, 1.60, colors.accent, rig);

            let svg = rig.composeSvg({
                colors,
                pose: {
                    body: bodyOpts,
                    face: faceOpts,
                    eye,
                },
                underlay,
                shadow: null,
                clipId: 'c-' + this.id,
            });

            if (needScale && bodyTr) {
                svg = svg.replace(`<g transform="${bodyTr}">`, `<g transform="${fullCharTransform}">`);
            }

            return svg;
        },
    };
});
