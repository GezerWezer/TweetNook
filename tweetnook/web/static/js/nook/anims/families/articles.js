'use strict';
// The articles-refresh family. Every clip loops from the same seam pose at LOOP_START with no
// props on screen, so the active reads shuffle at cycle ends and rate-limit or fail can be
// queued in at any seam. Every track is a spline (rig.splineTrack), so motion carries through
// keys and comes to rest only where a channel turns or holds; the seam is a hold in every clip,
// which the swaps at cycle ends need.
(function (root, factory) {
    const node = typeof module !== 'undefined' && module.exports;
    const rig = node ? require('../../rig.js') : root.NookRig;
    rig.defineFamily('articles', factory(rig), root, node && module);
})(typeof globalThis !== 'undefined' ? globalThis : this, function (rig) {
    const { splineTrack, EASING, lerp } = rig;

    // A clip's channels: { bodyY: [hop, stretch], bodyX: [shiftX, lean, tilt], face, eye }, each a
    // list of spline rows. Hop and stretch have their own rows so a catch can land at speed ('hit')
    // without dragging the sideways channels through the same key at speed.
    const splines = rows => Object.fromEntries(Object.entries(rows).map(([k, r]) => [k, splineTrack(r)]));

    // The channel set and its local time at clip time t: the intro on clip time up to the loop
    // start, the cycle on time since the loop start, and the ending on clip time.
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

    // Shared seam pose: a deep comfortable crouch that opens the sky above the brow.
    // body: [hop, stretch] + [shiftX, lean, tilt]
    const SEAM_Y = [-2.05, -0.115];
    const SEAM_X = [-0.5, -0.15, -0.8];
    // face: [ear, earShift, brow, cheek, smile, footLift, frown]
    const SEAM_FACE = [0.60, 0.10, 0.15, 0.35, 4, 0, 0];
    // eye: [rise, gazeX, lift, slant, widthScale]
    const SEAM_EYE = [4.26, 0.95, 0.78, -0.06, 0.97];

    // A quick perk at the cue (eye first, the ear trailing), then a drop into the crouch that
    // sinks a little past the seam and eases back up onto it.
    const INTRO = splines({
        bodyY: [
            [0, 'hold', 0, 0],
            [115, null, 0.34, 0.045],
            [325, null, -2.30, -0.148],
            [445, null, -1.98, -0.108],
            [LOOP_START, 'hold', ...SEAM_Y],
        ],
        bodyX: [
            [0, 'hold', 0, 0, 0],
            [125, null, 0.10, 0.22, 1.0],
            [330, null, -0.44, -0.26, -1.35],
            [LOOP_START, 'hold', ...SEAM_X],
        ],
        face: [
            [0, 'hold', 0, 0, 0, 0, 0, 0, 0],
            [145, null, 0.95, 0.16, 0.42, 0.22, 3, 0, 0],
            [355, null, 0.32, 0.18, 0.02, 0.38, 4, 0, 0],
            [470, null, 0.72, 0.08, 0.20, 0.34, 4, 0, 0],
            [LOOP_START, 'hold', ...SEAM_FACE],
        ],
        eye: [
            [0, 'hold', 4, 0, 0, 0, 1],
            [100, null, 4.45, 0.55, 0.45, -0.03, 0.98],
            [300, null, 3.85, 0.85, 0.60, -0.05, 1.0],
            [LOOP_START, 'hold', ...SEAM_EYE],
        ],
    });

    // The ending from a loop end: a push off the crouch into a rise that settles to neutral. The
    // active reads beam (a crescent eye and a lifted cheek); the wait and the fail are calmer.
    function ending(loopEnd, duration, { calm = false } = {}) {
        const e = dt => loopEnd + dt;
        const k = calm ? 0.8 : 1;
        return splines({
            bodyY: [
                [e(0), 'hold', ...SEAM_Y],
                [e(85), 'launch', -2.18, -0.132],
                [e(320), null, 0.32 * k, 0.042 * k],
                [e(520), null, 0.08 * k, 0.010],
                [e(700), null, -0.05, -0.014],
                [duration - 40, 'hold', 0, 0],
                [duration, 'hold', 0, 0],
            ],
            bodyX: [
                [e(0), 'hold', ...SEAM_X],
                [e(330), null, 0, -0.12 * k, -0.8 * k],
                [e(620), null, 0, -0.04, -0.25],
                [duration - 40, 'hold', 0, 0, 0],
                [duration, 'hold', 0, 0, 0],
            ],
            face: [
                [e(0), 'hold', ...SEAM_FACE],
                [e(110), null, 0.34, 0.10, 0.04, 0.40, 4, 0, 0],
                calm
                    ? [e(350), null, 0.86, 0.04, 0.28, 1.08, 11, 0, 0]
                    : [e(350), null, 0.98, 0.06, 0.34, 1.40, 15, 0.20, 0],
                calm
                    ? [e(630), null, 0.46, 0.02, 0.13, 0.64, 7, 0, 0]
                    : [e(630), null, 0.55, 0.03, 0.15, 1.00, 11, 0, 0],
                [duration - 35, 'hold', 0, 0, 0, 0, 0, 0, 0],
                [duration, 'hold', 0, 0, 0, 0, 0, 0, 0],
            ],
            eye: [
                [e(0), 'hold', ...SEAM_EYE],
                [e(95), null, 3.35, 0.60, 0.88, -0.05, 0.98],
                calm
                    ? [e(330), null, -0.95, 0.04, 2.10, -0.04, 0.96]
                    : [e(330), null, -1.30, 0.05, 2.30, -0.05, 0.95],
                calm
                    ? [e(600), null, 2.30, 0.02, 0.90, -0.02, 0.98]
                    : [e(600), null, -1.02, 0.02, 2.05, -0.03, 0.96],
                [duration - 35, 'hold', 4, 0, 0, 0, 1],
                [duration, 'hold', 4, 0, 0, 0, 1],
            ],
        });
    }

    // The pose at clip time t for a clip with this loop, cycle and ending.
    function poseAt(t, loop, cycle, end) {
        const { set, t: local } = phase(t, loop, INTRO, cycle, end);
        return pose(set, local);
    }

    // Props: an article page (accent) and a preview stub or loose page (text colour). Both hide
    // behind the brow with rig.pocketMaskMarkup, so they stay in the underlay the whole time.
    const ARTICLE = 8.6;
    const STUB = 6.2;
    // Half the article icon's height and width per unit of size, and the post icon's width, so
    // the stub and the article can share one footprint at the hand-off.
    const HALF_H = 0.5;
    const ARTICLE_W = 0.93;
    const STUB_W = 0.90;
    // Props enter and leave past the Jobs panel's clip (6 units beyond the tile's sides), so they
    // slide in from outside in the panel as well as in the tile, rather than fading in mid-air.
    const ENTER_X = 43.5;

    // The preview stub's glide in, shared by the unroll and the fail: [cx, cy, angle, scaleX,
    // scaleY]. It overshoots a touch and settles above the brow, then rolls flat as Nook coils.
    const STUB_GLIDE = [
        [0, null, ENTER_X, 5.9, 14, 1, 1],
        [290, null, 26.0, 4.25, 5, 1, 1],
        [520, null, 19.0, 4.85, -3.5, 1, 1],
        [680, 'hold', 19.4, 5.05, -2, 1, 1],
        [880, null, 19.4, 5.55, -5, 1.13, 0.64],
    ];

    // Drawn with the rig render() is given (r), as every other part of a frame is.
    const icon = (r, name, colors, [cx, cy, angle, scaleX = 1, scaleY = 1], size, opacity = 1) => r.xdsIcon(name, {
        cx, cy, size, scaleX, scaleY, angle,
        color: name === 'articles' ? colors.accent : colors.text, halo: colors.bg, haloWidth: 1.15, opacity,
    });

    // A prop dropping from `from` ([cx, cy, angle]) into Nook's pocket. The slot is pinned to the
    // body, so it follows the catch squash, and gravity speeds the fall: u runs 0..1 over the
    // drop, and the prop is fully behind the brow by u = 1.
    function stow(body, face, from, u, { slotX = 19.2, depth = 6.4, angle = -5 } = {}) {
        const [sx, sy] = rig.worldPoint(body, slotX, 9 - face.brow + depth);
        const g = EASING.in(u);
        return [lerp(from[0], sx, EASING.smooth(u)), lerp(from[1], sy, g), lerp(from[2], angle, EASING.smooth(u))];
    }

    // A clip from its spec: spec.cycle (from splines) poses the loop and spec.end (from ending)
    // the ending. spec.draw(p, scene), when given, draws the props during the loop from p, the
    // time into the cycle, and returns { behind, overlay }: props behind the pocket mask (they
    // can drop behind the brow full-size) and lines above Nook. The scene holds colors, rig and
    // the pose (body, face, eye).
    function loopAnim(spec) {
        const { cycle, end, draw } = spec;
        const [loopStart, loopEnd] = spec.loop;
        spec.render = function render(elapsed, colors, rig) {
            const { body, face, eye } = poseAt(elapsed, spec.loop, cycle, end);
            let behind = '';
            let overlay = '';
            if (draw && elapsed > loopStart && elapsed < loopEnd) {
                ({ behind = '', overlay = '' } = draw((elapsed - loopStart) % (loopEnd - loopStart), { colors, rig, body, face, eye }));
            }
            const underlay = behind ? behind + rig.pocketMaskMarkup(body, face, colors) : '';
            return rig.composeSvg({ colors, pose: { body, face, eye }, underlay, overlay, shadow: null });
        };
        return spec;
    }

    // A smooth 0 → 1 → 0 bump over u in [0, 1] that starts and ends at rest.
    const bump = u => (u <= 0 || u >= 1 ? 0 : Math.sin(Math.PI * u) ** 2);

    return {
        LOOP_START, SEAM_Y, SEAM_X, SEAM_FACE, SEAM_EYE, INTRO,
        splines, phase, pose, poseAt, ending, loopAnim,
        ARTICLE, STUB, HALF_H, ARTICLE_W, STUB_W, ENTER_X, STUB_GLIDE, icon, stow, bump,
    };
});
