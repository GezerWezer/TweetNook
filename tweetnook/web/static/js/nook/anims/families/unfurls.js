'use strict';
// The link-preview (unfurls) family. Every clip loops from the same seam pose at LOOP_START
// with no props on screen, so the active unfurls shuffle at cycle ends and wait or dead-link
// can be queued in at any seam. Every track is a spline (rig.splineTrack), so motion carries
// through keys and comes to rest only where a channel turns or holds; the seam is a hold in
// every clip, which the swaps at cycle ends need.
(function (root, factory) {
    const node = typeof module !== 'undefined' && module.exports;
    const rig = node ? require('../../rig.js') : root.NookRig;
    rig.defineFamily('unfurls', factory(rig), root, node && module);
})(typeof globalThis !== 'undefined' ? globalThis : this, function (rig) {
    const { splineTrack, EASING, lerp } = rig;

    // A clip's channels: { bodyY: [hop, stretch], bodyX: [shiftX, lean, tilt], face, foot?, eye },
    // each a list of spline rows. Hop/stretch and optional footLift have their own rows so coils,
    // catches and floor taps never drag sideways or facial channels into sharp stops.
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
        const [ear, earShift, brow, cheek, smile, faceFoot, frown] = set.face(t);
        const footLift = set.foot ? set.foot(t)[0] : faceFoot;
        return {
            body: { hop, shiftX, stretch, lean, tilt },
            face: { ear, earShift, brow, cheek, smile, footLift, frown },
            eye: set.eye(t),
        };
    }

    const LOOP_START = 540;

    // Shared seam pose: a deep crouch that opens the sky above the brow and ear.
    // body: [hop, stretch] + [shiftX, lean, tilt]
    const SEAM_Y = [-2.02, -0.112];
    const SEAM_X = [-0.45, -0.10, -0.6];
    // face: [ear, earShift, brow, cheek, smile, footLift, frown]
    const SEAM_FACE = [0.64, 0.12, 0.16, 0.38, 4, 0, 0];
    // eye: [rise, gazeX, lift, slant, widthScale]
    const SEAM_EYE = [4.28, 0.95, 0.80, -0.06, 0.97];

    // A quick perk at the cue (eye first, the ear trailing), then a drop into the crouch that
    // sinks a little past the seam and eases back up onto it.
    const INTRO = splines({
        bodyY: [
            [0, 'hold', 0, 0],
            [115, null, 0.34, 0.044],
            [325, null, -2.26, -0.142],
            [445, null, -1.96, -0.106],
            [LOOP_START, 'hold', ...SEAM_Y],
        ],
        bodyX: [
            [0, 'hold', 0, 0, 0],
            [125, null, 0.10, 0.20, 0.9],
            [330, null, -0.36, -0.22, -1.2],
            [LOOP_START, 'hold', ...SEAM_X],
        ],
        face: [
            [0, 'hold', 0, 0, 0, 0, 0, 0, 0],
            [145, null, 0.96, 0.18, 0.40, 0.24, 3, 0, 0],
            [350, null, 0.36, 0.18, 0.04, 0.38, 4, 0, 0],
            [465, null, 0.76, 0.10, 0.20, 0.36, 4, 0, 0],
            [LOOP_START, 'hold', ...SEAM_FACE],
        ],
        eye: [
            [0, 'hold', 4, 0, 0, 0, 1],
            [100, null, 4.44, 0.54, 0.46, -0.03, 0.98],
            [300, null, 3.90, 0.82, 0.62, -0.05, 0.99],
            [LOOP_START, 'hold', ...SEAM_EYE],
        ],
    });

    // The ending from a loop end: a cushioned push off the crouch into a rise that settles to
    // neutral with continuous velocity. Active unfurls beam with a held crescent eye; wait and
    // dead-link are calmer.
    function ending(loopEnd, duration, { calm = false } = {}) {
        const e = dt => loopEnd + dt;
        const k = calm ? 0.82 : 1;
        return splines({
            bodyY: [
                [e(0), 'hold', ...SEAM_Y],
                [e(95), null, -2.20, -0.132],
                [e(335), null, 0.34 * k, 0.044 * k],
                [e(540), null, 0.07 * k, 0.009],
                [e(715), null, -0.05, -0.014],
                [duration - 40, 'hold', 0, 0],
                [duration, 'hold', 0, 0],
            ],
            bodyX: [
                [e(0), 'hold', ...SEAM_X],
                [e(335), null, 0, -0.12 * k, -0.7 * k],
                [e(625), null, 0, -0.04, -0.25],
                [duration - 40, 'hold', 0, 0, 0],
                [duration, 'hold', 0, 0, 0],
            ],
            face: [
                [e(0), 'hold', ...SEAM_FACE],
                [e(110), null, 0.36, 0.10, 0.06, 0.40, 4, 0, 0],
                calm
                    ? [e(350), null, 0.86, 0.04, 0.28, 1.08, 11, 0, 0]
                    : [e(350), null, 0.98, 0.06, 0.34, 1.40, 15, 0.22, 0],
                calm
                    ? [e(630), null, 0.48, 0.02, 0.14, 0.66, 7, 0, 0]
                    : [e(630), null, 0.56, 0.03, 0.16, 1.00, 11, 0, 0],
                [duration - 35, 'hold', 0, 0, 0, 0, 0, 0, 0],
                [duration, 'hold', 0, 0, 0, 0, 0, 0, 0],
            ],
            eye: [
                [e(0), 'hold', ...SEAM_EYE],
                [e(105), null, 3.15, 0.56, 0.98, -0.05, 0.98],
                calm
                    ? [e(320), null, -0.92, 0.05, 2.12, -0.04, 0.96]
                    : [e(315), null, -1.28, 0.06, 2.34, -0.05, 0.95],
                calm
                    ? [e(525), null, -0.76, 0.03, 1.98, -0.03, 0.96]
                    : [e(560), null, -1.08, 0.03, 2.16, -0.03, 0.96],
                [e(735), null, 2.85, 0.01, 0.52, -0.01, 0.99],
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

    // Props: the bare link (text colour) and the preview card or globe (accent). Everything stays
    // in the underlay with rig.pocketMaskMarkup, so a prop can drop behind the brow full-size.
    const LINK = 8.2;
    const CARD = 8.6;
    // The link icon's height per unit of size and the card icons' height, so the taut link bar and
    // the opening card share one footprint at the single-frame spine hand-off.
    const LINK_H = 14 / 22;
    const LINK_THICKEN = 0.34;
    // Where the preview card hangs: its centre (its top edge then sits 0.87 below the tile's).
    const CARD_X = 19.2;
    const CARD_Y = 4.85;
    // Props begin drawing after a 24ms clear beat past LOOP_START so 60fps cycle-boundary swaps
    // never cross from an empty underlay into a populated one on the swap frame, and enter/leave
    // past the Jobs panel's clip (6 units beyond the tile's sides).
    const ENTER_AT = 24;
    const ENTER_X = 43.5;
    const ENTER_LX = 32 - ENTER_X;

    // The bare link's glide in from the right, shared by bloom and dead-link: [cx, cy, angle,
    // scaleX, scaleY]. It overshoots a touch, settles above the brow, then loads like a spring
    // (a little wider, a little lower) into Nook's coil trough at 880ms.
    const LINK_GLIDE = [
        [ENTER_AT, 'hold', ENTER_X, 5.65, -14, 1, 1],
        [305, null, 25.8, 4.30, -4.5, 1, 1],
        [525, null, 18.88, 4.86, 2.8, 1, 1],
        [680, 'hold', 19.3, 4.95, 0, 1, 1],
        [880, 'hold', 19.3, 5.42, 0, 1.07, 0.89],
    ];

    // Drawn with the rig render() is given (r), as every other part of a frame is.
    function icon(r, name, colors, [cx, cy, angle, scaleX = 1, scaleY = 1], size, opacity = 1) {
        const link = name === 'link' || name === 'linkTilt';
        return r.xdsIcon(name, {
            cx, cy, size, scaleX, scaleY, angle,
            color: link ? colors.text : colors.accent,
            thicken: link ? LINK_THICKEN * (size / LINK) : 0,
            halo: colors.bg, haloWidth: 1.15, opacity,
        });
    }

    // The card's scale [scaleX, scaleY] that matches the footprint of a link squeezed to
    // [linkSX, linkSY] (ink and thicken included), so the card takes over from the taut spine in a
    // single frame without dark ink showing through. cardH is the card icon's height per unit of size.
    function cardOver(linkSX, linkSY, size = LINK, cardH = 0.926) {
        const t = LINK_THICKEN * (size / LINK);
        return [(size * linkSX + t) / CARD, (size * LINK_H * linkSY + t) / (CARD * cardH)];
    }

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

    // A smooth 0 -> 1 -> 0 bump over u in [0, 1] that starts and ends at rest.
    const bump = u => (u <= 0 || u >= 1 ? 0 : Math.sin(Math.PI * u) ** 2);

    return {
        LOOP_START, SEAM_Y, SEAM_X, SEAM_FACE, SEAM_EYE, INTRO,
        splines, phase, pose, poseAt, ending, loopAnim,
        LINK, CARD, LINK_H, CARD_X, CARD_Y, ENTER_AT, ENTER_X, ENTER_LX, LINK_GLIDE, icon, cardOver, stow, bump,
    };
});
