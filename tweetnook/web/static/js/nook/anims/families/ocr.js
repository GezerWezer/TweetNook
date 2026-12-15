'use strict';
// The OCR scan-beam family: an XDS photo glides into the sky above Nook's crouch, 4 chunky OCR
// scan corners snap around it, and an accent scan bar sweeps top-to-bottom to wipe the picture
// into TweetNook's bold T. Every variant starts and ends its loop on the same empty-sky seam pose
// at LOOP_START, so NookPlayer shuffles the pool at cycle ends without a crossfade.
(function (root, factory) {
    const node = typeof module !== 'undefined' && module.exports;
    const rig = node ? require('../../rig.js') : root.NookRig;
    rig.defineFamily('ocr', factory(rig), root, node && module);
})(typeof globalThis !== 'undefined' ? globalThis : this, function (rig) {
    const { splineTrack, EASING, clamp, lerp, smoothstep, opacityAttr } = rig;

    // Channels: { bodyY: [hop, stretch], bodyX: [shiftX, lean, tilt], face, eye }, each a spline.
    // Keeping vertical and sideways body motion separate lets catch squashes and trigger hops land
    // crisply without forcing leans through sharp stops.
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
    // Keep the first ~24ms after a cycle wrap prop-free so 60fps swaps have zero structural jump.
    const ENTER_AT = 24;
    // Past the Jobs panel's widened side clip (-6..38) so photos glide in and out from off-screen
    // in both the panel and a 32x32 tile.
    const ENTER_X = 43.5;
    const EXIT_X = -11.5;
    const STAGE_X = 19.6;
    const STAGE_Y = 5.4;
    const PHOTO_SIZE = 8.0;
    const T_SIZE = 7.2;

    // Shared seam pose: an alert, springy crouch that opens generous headroom above Nook's brow.
    // body: [hop, stretch] + [shiftX, lean, tilt]
    const SEAM_Y = [-2.05, -0.115];
    const SEAM_X = [-0.52, -0.14, -0.8];
    // face: [ear, earShift, brow, cheek, smile, footLift, frown]
    const SEAM_FACE = [0.62, 0.10, 0.16, 0.34, 4, 0, 0];
    // eye: [rise, gazeX, lift, slant, widthScale]
    const SEAM_EYE = [4.24, 0.92, 0.80, -0.06, 0.97];

    // Intro: crisp perk on cue, cushioned drop into the crouch, settle onto the exact seam.
    const INTRO = splines({
        bodyY: [
            [0, 'hold', 0, 0],
            [115, null, 0.36, 0.046],
            [325, null, -2.30, -0.148],
            [445, null, -1.97, -0.106],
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
            [140, null, 0.96, 0.16, 0.42, 0.24, 3, 0, 0],
            [355, null, 0.32, 0.16, 0.02, 0.38, 4, 0, 0],
            [470, null, 0.72, 0.08, 0.20, 0.34, 4, 0, 0],
            [LOOP_START, 'hold', ...SEAM_FACE],
        ],
        eye: [
            [0, 'hold', 4, 0, 0, 0, 1],
            [100, null, 4.46, 0.54, 0.46, -0.03, 0.98],
            [300, null, 3.86, 0.84, 0.62, -0.05, 0.99],
            [LOOP_START, 'hold', ...SEAM_EYE],
        ],
    });

    // Outro: push cleanly out of the crouch into a happy rise and settle back to exact neutral.
    function ending(loopEnd, duration, { calm = false } = {}) {
        const e = dt => loopEnd + dt;
        const k = calm ? 0.82 : 1;
        return splines({
            bodyY: [
                [e(0), 'hold', ...SEAM_Y],
                [e(85), 'launch', -2.18, -0.132],
                [e(320), null, 0.34 * k, 0.044 * k],
                [e(520), null, 0.08 * k, 0.010],
                [e(700), null, -0.05, -0.014],
                [duration - 35, 'hold', 0, 0],
                [duration, 'hold', 0, 0],
            ],
            bodyX: [
                [e(0), 'hold', ...SEAM_X],
                [e(330), null, 0, -0.12 * k, -0.7 * k],
                [e(620), null, 0, -0.04, -0.22],
                [duration - 35, 'hold', 0, 0, 0],
                [duration, 'hold', 0, 0, 0],
            ],
            face: [
                [e(0), 'hold', ...SEAM_FACE],
                [e(110), null, 0.34, 0.10, 0.04, 0.40, 4, 0, 0],
                calm
                    ? [e(350), null, 0.86, 0.04, 0.28, 1.06, 11, 0, 0]
                    : [e(350), null, 1.00, 0.06, 0.36, 1.38, 15, 0.22, 0],
                calm
                    ? [e(625), null, 0.46, 0.02, 0.14, 0.62, 6.5, 0, 0]
                    : [e(625), null, 0.56, 0.03, 0.16, 0.96, 10.5, 0, 0],
                [duration - 35, 'hold', 0, 0, 0, 0, 0, 0, 0],
                [duration, 'hold', 0, 0, 0, 0, 0, 0, 0],
            ],
            eye: [
                [e(0), 'hold', ...SEAM_EYE],
                [e(95), null, 3.30, 0.58, 0.88, -0.05, 0.98],
                calm
                    ? [e(330), null, -0.92, 0.04, 2.10, -0.04, 0.96]
                    : [e(325), null, -1.28, 0.05, 2.30, -0.05, 0.95],
                calm
                    ? [e(600), null, 2.34, 0.02, 0.88, -0.02, 0.98]
                    : [e(600), null, -0.96, 0.02, 2.02, -0.03, 0.96],
                [duration - 35, 'hold', 4, 0, 0, 0, 1],
                [duration, 'hold', 4, 0, 0, 0, 1],
            ],
        });
    }

    function poseAt(t, loop, cycle, end) {
        const { set, t: local } = phase(t, loop, INTRO, cycle, end);
        return pose(set, local);
    }

    // Standard photo arrival curve: [cx, cy, angle] entering through the flat right wall (clearing
    // the top-right rx=7.5 rounded corner) and curving neatly up onto STAGE.
    const PHOTO_GLIDE = splineTrack([
        [ENTER_AT, 'launch', ENTER_X, 9.6, -12],
        [270, null, 25.4, 7.6, -3],
        [410, null, 19.2, 5.25, 2.4],
        [520, 'hold', STAGE_X, STAGE_Y, 0],
    ]);

    // Canonical XDS photo icon with bg backing and halo so strokes never clash with Nook.
    function photoMarkup(r, colors, { cx = STAGE_X, cy = STAGE_Y, size = PHOTO_SIZE, angle = 0, scaleX = 1, scaleY = 1, opacity = 1 } = {}) {
        return r.xdsIcon('photo', {
            cx, cy, size, scaleX, scaleY, angle, opacity,
            color: colors.text, backingColor: colors.bg, halo: colors.bg, haloWidth: 1.15, thicken: 0.24,
        });
    }

    // Bold chunky T matching TweetNook's OCR icon, drawn as one path with a crisp bg halo.
    function ocrTMarkup(cx, cy, size, { angle = 0, scaleX = 1, scaleY = 1, color, bgColor, opacity = 1 } = {}) {
        if (opacity <= 0.01 || size <= 0.05) return '';
        const sx = (size / 12) * scaleX;
        const sy = (size / 12) * scaleY;
        if (Math.abs(sx) <= 0.002 || Math.abs(sy) <= 0.002) return '';
        const rot = Math.abs(angle) > 0.05 ? ` rotate(${angle.toFixed(1)})` : '';
        const tr = `translate(${cx.toFixed(2)} ${cy.toFixed(2)})${rot} scale(${sx.toFixed(4)} ${sy.toFixed(4)})`;
        const d = 'M-4.6 -4.6H4.6V-2.25H1.2V4.8H-1.2V-2.25H-4.6Z';
        return `<path fill="${color}" stroke="${bgColor}" stroke-width="${(1.15 / Math.max(0.1, Math.abs(sx))).toFixed(2)}" stroke-linejoin="round" paint-order="stroke"${opacityAttr(opacity)} transform="${tr}" d="${d}"/>`;
    }

    // Four chunky rounded OCR scan corners in one <path> (supports rotation around cx, cy).
    function scanCornersMarkup(cx, cy, hw, hh, arm, { angle = 0, color, opacity = 1 } = {}) {
        if (opacity <= 0.01) return '';
        const n = v => v.toFixed(2);
        const l = -hw, r = hw, t = -hh, b = hh;
        const rad = Math.min(1.15, arm * 0.55);
        const d = `M${n(l)} ${n(t + arm)}V${n(t + rad)}Q${n(l)} ${n(t)} ${n(l + rad)} ${n(t)}H${n(l + arm)}`
            + `M${n(r - arm)} ${n(t)}H${n(r - rad)}Q${n(r)} ${n(t)} ${n(r)} ${n(t + rad)}V${n(t + arm)}`
            + `M${n(r)} ${n(b - arm)}V${n(b - rad)}Q${n(r)} ${n(b)} ${n(r - rad)} ${n(b)}H${n(r - arm)}`
            + `M${n(l + arm)} ${n(b)}H${n(l + rad)}Q${n(l)} ${n(b)} ${n(l)} ${n(b - rad)}V${n(b - arm)}`;
        const rot = Math.abs(angle) > 0.05 ? ` rotate(${angle.toFixed(1)})` : '';
        const tr = `translate(${n(cx)} ${n(cy)})${rot}`;
        return `<path fill="none" stroke="${color}" stroke-width="1.62" stroke-linecap="round" stroke-linejoin="round"${opacityAttr(opacity)} transform="${tr}" d="${d}"/>`;
    }

    // Active optical scan-beam clip-wipe: photo remains below beamY, bold accent T is revealed
    // above beamY. When `blank` is true, the bar sweeps across the photo without transforming it.
    function scanWipeMarkup({
        clipId, cx = STAGE_X, cy = STAGE_Y, photoSize = PHOTO_SIZE, tSize = T_SIZE,
        beamFrac, beamOp = 1, blank = false, colors, rig: r,
    }) {
        const halfH = photoSize * 0.56 + 0.35;
        const halfW = photoSize * 0.58 + 0.45;
        const beamY = lerp(cy - halfH, cy + halfH, clamp(beamFrac, 0, 1));
        const bar = beamOp > 0.01
            ? `<line x1="${(cx - halfW).toFixed(2)}" y1="${beamY.toFixed(2)}" x2="${(cx + halfW).toFixed(2)}" y2="${beamY.toFixed(2)}" stroke="${colors.accent}" stroke-width="1.85" stroke-linecap="round"${opacityAttr(beamOp)}/>`
            : '';
        const photoSvg = photoMarkup(r, colors, { cx, cy, size: photoSize });
        if (blank) return photoSvg + bar;
        const topId = clipId + '-st';
        const botId = clipId + '-sb';
        const clipX = (cx - halfW - 3).toFixed(2);
        const clipW = (halfW * 2 + 6).toFixed(2);
        const defs = '<defs>'
            + `<clipPath id="${topId}"><rect x="${clipX}" y="0" width="${clipW}" height="${Math.max(0.05, beamY).toFixed(2)}"/></clipPath>`
            + `<clipPath id="${botId}"><rect x="${clipX}" y="${beamY.toFixed(2)}" width="${clipW}" height="${Math.max(0.05, 18 - beamY).toFixed(2)}"/></clipPath>`
            + '</defs>';
        const tSvg = ocrTMarkup(cx, cy + 0.1, tSize, { color: colors.accent, bgColor: colors.bg });
        return defs
            + `<g clip-path="url(#${botId})">${photoSvg}</g>`
            + `<g clip-path="url(#${topId})">${tSvg}</g>`
            + bar;
    }

    // Drops the extracted T cleanly into Nook's pocket behind pocketMaskMarkup.
    function stow(body, face, from, u, { slotX = STAGE_X, depth = 6.5, angle = -4 } = {}) {
        const [sx, sy] = rig.worldPoint(body, slotX, 9 - face.brow + depth);
        const g = EASING.in(clamp(u, 0, 1));
        const s = EASING.smooth(clamp(u, 0, 1));
        return [lerp(from[0], sx, s), lerp(from[1], sy, g), lerp(from[2] || 0, angle, s)];
    }

    // Builds an OCR looping clip sharing the family intro, seam, and pocket-mask wiring.
    function loopAnim(spec) {
        const { cycle, end, draw } = spec;
        const [loopStart, loopEnd] = spec.loop;
        spec.render = function render(elapsed, colors, r, opts) {
            const { body, face, eye } = poseAt(elapsed, spec.loop, cycle, end);
            let behind = '';
            let overlay = '';
            if (draw && elapsed > loopStart && elapsed < loopEnd) {
                const clipId = (opts && opts.clipId) || ('c-' + spec.id);
                ({ behind = '', overlay = '' } = draw((elapsed - loopStart) % (loopEnd - loopStart), {
                    colors, rig: r, body, face, eye, clipId,
                }));
            }
            const underlay = behind ? behind + r.pocketMaskMarkup(body, face, colors) : '';
            return r.composeSvg({ colors, pose: { body, face, eye }, underlay, overlay, shadow: null });
        };
        return spec;
    }

    return {
        LOOP_START, ENTER_AT, ENTER_X, EXIT_X, STAGE_X, STAGE_Y, PHOTO_SIZE, T_SIZE,
        SEAM_Y, SEAM_X, SEAM_FACE, SEAM_EYE, INTRO, PHOTO_GLIDE,
        splines, phase, pose, poseAt, ending, loopAnim,
        photoMarkup, ocrTMarkup, scanCornersMarkup, scanWipeMarkup, stow,
        clamp, lerp, smoothstep, EASING,
    };
});
