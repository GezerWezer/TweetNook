'use strict';
// The Reply Tree family, for expanding conversations: a post glides in above Nook, Nook taps it
// with its brow and it grows a tree of reply bubbles, then Nook reacts and tucks the pieces into
// its pocket. Every clip loops from the same pose with nothing in the air (LOOP_START), so the
// player can shuffle them at any cycle end without a crossfade.
(function (root, factory) {
    const node = typeof module !== 'undefined' && module.exports;
    const rig = node ? require('../../rig.js') : root.NookRig;
    rig.defineFamily('threads', factory(rig), root, node && module);
})(typeof globalThis !== 'undefined' ? globalThis : this, function (rig) {
    const { splineTrack, EASING, clamp, lerp, smoothstep, opacityAttr, placeAt, pt } = rig;

    // Split vertical and sideways body splines so catch squashes and brow-pings stay crisp.
    const splines = rows => Object.fromEntries(Object.entries(rows).map(([k, r]) => [k, splineTrack(r)]));

    function phase(t, [loopStart, loopEnd], intro, cycle, ending) {
        if (t < loopStart) return { set: intro, t };
        if (t < loopEnd) return { set: cycle, t: (t - loopStart) % (loopEnd - loopStart) };
        return { set: ending, t };
    }

    function pose(set, t) {
        const [hop, stretch] = set.bodyY(t);
        const [shiftX, lean, tilt] = set.bodyX(t);
        const [ear, earShift, brow, cheek, smile, footLift, frown] = set.face(t);
        return {
            body: { hop, shiftX, stretch, lean, tilt },
            face: { ear, earShift, brow, cheek, smile, footLift, frown },
            eye: set.eye(t),
        };
    }

    const LOOP_START = 540;
    // Prop-free wrap window so 60fps variant swaps at cycle boundaries never jump.
    const ENTER_AT = 24;
    // Past the Jobs panel's widened side clip (-6..38) so posts enter cleanly off-screen.
    const ENTER_X = 43.5;
    const STAGE_SIZE = 6.2;

    // Shared empty-sky seam pose matching the OCR family crouch discipline.
    // bodyY: [hop, stretch], bodyX: [shiftX, lean, tilt]
    const SEAM_Y = [-2.22, -0.125];
    const SEAM_X = [-0.45, -0.10, -0.6];
    // face: [ear, earShift, brow, cheek, smile, footLift, frown]
    const SEAM_FACE = [0.64, 0.10, 0.16, 0.40, 4.5, 0, 0];
    // eye: [rise, gazeX, lift, slant, widthScale]
    const SEAM_EYE = [4.28, 0.90, 0.82, -0.05, 0.97];

    // Intro: alert perk on cue, springy drop into the crouch, settle onto the exact seam.
    const INTRO = splines({
        bodyY: [
            [0, 'hold', 0, 0],
            [115, 'snap', 0.44, 0.055],
            [315, 'snap', -2.52, -0.164],
            [435, 'out', -2.10, -0.112],
            [LOOP_START, 'hold', ...SEAM_Y],
        ],
        bodyX: [
            [0, 'hold', 0, 0, 0],
            [120, 'snap', 0.10, 0.28, 1.4],
            [325, 'snap', -0.40, -0.26, -1.5],
            [LOOP_START, 'hold', ...SEAM_X],
        ],
        face: [
            [0, 'hold', 0, 0, 0, 0, 0, 0, 0],
            [135, 'snap', 1.12, 0.20, 0.46, 0.34, 4, 0.24, 0],
            [340, 'snap', 0.26, 0.16, -0.02, 0.46, 5, 0, 0],
            [455, 'out', 0.78, 0.08, 0.22, 0.42, 4.5, 0, 0],
            [LOOP_START, 'hold', ...SEAM_FACE],
        ],
        eye: [
            [0, 'hold', 4, 0, 0, 0, 1],
            [105, 'snap', 4.56, 0.62, 0.56, -0.05, 0.96],
            [305, null, 3.80, 0.84, 0.64, -0.05, 0.99],
            [LOOP_START, 'hold', ...SEAM_EYE],
        ],
    });

    // Outro: buoyant pop out of the crouch with a warm grin, then calm settle to neutral.
    function ending(loopEnd, duration) {
        const e = dt => loopEnd + dt;
        return splines({
            bodyY: [
                [e(0), 'hold', ...SEAM_Y],
                [e(90), 'in', -2.44, -0.150],
                [e(285), 'snap', 0.46, 0.056],
                [e(520), 'out', 0.10, 0.012],
                [e(690), null, -0.05, -0.014],
                [duration - 35, 'hold', 0, 0],
                [duration, 'hold', 0, 0],
            ],
            bodyX: [
                [e(0), 'hold', ...SEAM_X],
                [e(295), 'snap', 0, -0.14, -1.0],
                [e(600), 'out', 0, 0.04, 0.25],
                [duration - 35, 'hold', 0, 0, 0],
                [duration, 'hold', 0, 0, 0],
            ],
            face: [
                [e(0), 'hold', ...SEAM_FACE],
                [e(105), 'in', 0.26, 0.10, 0.02, 0.44, 5, 0, 0],
                [e(310), 'snap', 1.16, 0.08, 0.42, 1.38, 15, 0.34, 0],
                [e(610), 'out', 0.62, 0.04, 0.18, 1.00, 11, 0, 0],
                [duration - 35, 'hold', 0, 0, 0, 0, 0, 0, 0],
                [duration, 'hold', 0, 0, 0, 0, 0, 0, 0],
            ],
            eye: [
                [e(0), 'hold', ...SEAM_EYE],
                [e(95), 'in', 3.10, 0.50, 0.90, -0.04, 0.98],
                [e(290), 'snap', -1.24, 0.05, 2.28, -0.05, 0.95],
                [e(590), 'out', -0.84, 0.02, 1.98, -0.03, 0.96],
                [duration - 35, 'hold', 4, 0, 0, 0, 1],
                [duration, 'hold', 4, 0, 0, 0, 1],
            ],
        });
    }

    function poseAt(t, loop, cycle, end) {
        const { set, t: local } = phase(t, loop, INTRO, cycle, end);
        return pose(set, local);
    }

    // Canonical XDS post card with opaque bg backing behind its cutout lines so the spine and
    // unfolding reply bubbles stay cleanly occluded behind the card.
    const POST_BACK_D = 'M6.5 2A3.5 3.5 0 0 0 3 5.5v13A3.5 3.5 0 0 0 6.5 22h11a3.5 3.5 0 0 0 3.5-3.5v-13A3.5 3.5 0 0 0 17.5 2z';
    function postMarkup(r, colors, { cx, cy, size, angle = 0, scaleX = 1, scaleY = 1, opacity = 1 }) {
        if (opacity <= 0.01 || size <= 0.05) return '';
        const s = size / 20;
        const sx = s * scaleX;
        const sy = s * scaleY;
        const tr = placeAt(cx, cy, angle) + ` scale(${sx.toFixed(4)} ${sy.toFixed(4)}) translate(-12.00 -12.00)`;
        const haloSw = (1.15 / Math.max(0.05, Math.abs(s))).toFixed(2);
        return `<g transform="${tr}"${opacityAttr(opacity)}>`
            + `<path fill="${colors.bg}" stroke="${colors.bg}" stroke-width="${haloSw}" stroke-linejoin="round" d="${POST_BACK_D}"/>`
            + `<path fill="${colors.text}" d="${r.XDS_ICONS.post.d}"/>`
            + '</g>';
    }

    function replyMarkup(r, colors, { cx, cy, size, angle = 0, scale = 1, color = colors.accent, opacity = 1, haloWidth }) {
        return r.xdsIcon('replyFill', {
            cx, cy, size, scaleX: scale, scaleY: scale, angle, color, opacity,
            halo: colors.bg, haloWidth,
        });
    }

    function spineMarkup(d, colors, { width, opacity = 1 }) {
        if (!d || opacity <= 0.01) return '';
        return `<path fill="none" stroke="${colors.accent}" stroke-width="${width.toFixed(2)}" stroke-linecap="round" stroke-linejoin="round"${opacityAttr(opacity)} d="${d}"/>`;
    }

    function lerpPt(a, b, u) {
        return [lerp(a[0], b[0], u), lerp(a[1], b[1], u)];
    }

    // The first u of a quadratic curve: its control point and its end point.
    function quadSplit(p0, p1, p2, u) {
        const a = lerpPt(p0, p1, u);
        const b = lerpPt(p1, p2, u);
        return [a, lerpPt(a, b, u)];
    }

    // A reply bubble unfolding from behind its parent as raw goes 0..1: it starts at `tucked`
    // scale, small enough for the parent to hide, and lands with a small pop.
    function unfoldScaleAng(raw, tucked) {
        if (raw < 0.76) return { scale: lerp(tucked, 1.0, EASING.out(clamp(raw / 0.34, 0, 1))), ang: lerp(-8, -1.5, raw / 0.76) };
        const q = (raw - 0.76) / 0.24;
        const wave = Math.sin(q * Math.PI * 1.5) * (1 - q);
        return { scale: 1 + 0.09 * wave, ang: -1.5 * (1 - q) + 2.8 * wave };
    }

    // Arcs one piece smoothly behind Nook's brow pocket (pocketMaskMarkup).
    function stowPoint(body, face, from, u, { slotX = 19.6, depth = 6.6, angle = -3 } = {}) {
        const [sx, sy] = rig.worldPoint(body, slotX, 9 - face.brow + depth);
        const k = clamp(u, 0, 1);
        const g = EASING.in(k);
        const s = EASING.smooth(k);
        return [lerp(from[0], sx, s), lerp(from[1], sy, g), lerp(from[2] || 0, angle, s)];
    }

    function loopAnim(spec) {
        const { cycle, end, draw } = spec;
        const [loopStart, loopEnd] = spec.loop;
        spec.render = function render(elapsed, colors, r) {
            const { body, face, eye } = poseAt(elapsed, spec.loop, cycle, end);
            let behind = '';
            let overlay = '';
            let eyeCustom = null;
            if (draw && elapsed > loopStart && elapsed < loopEnd) {
                ({ behind = '', overlay = '', eyeCustom = null } = draw((elapsed - loopStart) % (loopEnd - loopStart), {
                    colors, rig: r, body, face, eye,
                }));
            }
            const underlay = behind ? behind + r.pocketMaskMarkup(body, face, colors) : '';
            return r.composeSvg({ colors, pose: { body, face, eye }, eyeCustom, underlay, overlay, shadow: null });
        };
        return spec;
    }

    return {
        LOOP_START, ENTER_AT, ENTER_X, STAGE_SIZE, SEAM_Y, SEAM_X, SEAM_FACE, SEAM_EYE,
        splines, ending, loopAnim, postMarkup, replyMarkup, spineMarkup, stowPoint,
        lerpPt, quadSplit, unfoldScaleAng, clamp, lerp, smoothstep, EASING, pt,
    };
});
