'use strict';
// The OCR scan-beam family: a clean XDS photo glides into generous open sky above Nook's crouch
// and an accent scan bar sweeps top-to-bottom, wiping the photo directly into TweetNook's exact
// OCR icon (scan corners + bold accent T) in the same square footprint. Every variant shares one
// empty-sky seam pose at LOOP_START so NookPlayer shuffles the pool cleanly without crossfades.
(function (root, factory) {
    const node = typeof module !== 'undefined' && module.exports;
    const rig = node ? require('../../rig.js') : root.NookRig;
    rig.defineFamily('ocr', factory(rig), root, node && module);
})(typeof globalThis !== 'undefined' ? globalThis : this, function (rig) {
    const { splineTrack, EASING, clamp, lerp, smoothstep, opacityAttr, placeAt } = rig;

    // Channels: { bodyY: [hop, stretch], bodyX: [shiftX, lean, tilt], face, eye }, each a spline.
    // Keeping vertical and sideways body motion separate lets catch squashes and brow nudges land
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
    // Keep the first 24ms after a cycle wrap prop-free so 60fps variant swaps have zero jump.
    const ENTER_AT = 24;
    // Past the Jobs panel's widened side clip (-6..38) so photos glide cleanly from off-screen.
    const ENTER_X = 43.5;
    const EXIT_X = -11.5;
    // Centered cleanly in open sky with ~2.5 units of headroom above Nook's crouched brow and
    // generous margin clear of y=0, Nook's ear, and the top-right rx=7.5 rounded corner.
    const STAGE_X = 19.6;
    const STAGE_Y = 5.0;
    const CARD_SIZE = 7.4;

    // Canonical TweetNook OCR icon paths (24x24 viewBox, outer bounds 2..22, span 20):
    // 4 rounded scan corners + bold centered T. Drawn at CARD_SIZE so its outer square footprint
    // matches XDS_ICONS.photo (span 19) seamlessly across the horizontal clip-wipe.
    const OCR_CORNERS_D = 'M2 8V5a3 3 0 0 1 3-3h3v2H5a1 1 0 0 0-1 1v3z'
        + 'm14-6h3a3 3 0 0 1 3 3v3h-2V5a1 1 0 0 0-1-1h-3z'
        + 'm6 14v3a3 3 0 0 1-3 3h-3v-2h3a1 1 0 0 0 1-1v-3z'
        + 'M8 22H5a3 3 0 0 1-3-3v-3h2v3a1 1 0 0 0 1 1h3z';
    const OCR_T_D = 'M7 7h10v2h-4v8h-2V9H7z';

    // Shared seam pose: a deep, calm crouch opening generous headroom above Nook's brow.
    // body: [hop, stretch] + [shiftX, lean, tilt]
    const SEAM_Y = [-2.22, -0.125];
    const SEAM_X = [-0.45, -0.10, -0.6];
    // face: [ear, earShift, brow, cheek, smile, footLift, frown]
    const SEAM_FACE = [0.60, 0.10, 0.14, 0.34, 4, 0, 0];
    // eye: [rise, gazeX, lift, slant, widthScale]
    const SEAM_EYE = [4.24, 0.88, 0.80, -0.05, 0.97];

    // Intro: crisp perk on cue, cushioned drop into the crouch, settle onto the exact seam.
    const INTRO = splines({
        bodyY: [
            [0, 'hold', 0, 0],
            [115, null, 0.34, 0.044],
            [325, null, -2.44, -0.154],
            [445, null, -2.14, -0.116],
            [LOOP_START, 'hold', ...SEAM_Y],
        ],
        bodyX: [
            [0, 'hold', 0, 0, 0],
            [125, null, 0.08, 0.20, 0.9],
            [330, null, -0.38, -0.22, -1.2],
            [LOOP_START, 'hold', ...SEAM_X],
        ],
        face: [
            [0, 'hold', 0, 0, 0, 0, 0, 0, 0],
            [140, null, 0.94, 0.16, 0.40, 0.24, 3, 0, 0],
            [355, null, 0.32, 0.16, 0.02, 0.38, 4, 0, 0],
            [470, null, 0.70, 0.08, 0.18, 0.34, 4, 0, 0],
            [LOOP_START, 'hold', ...SEAM_FACE],
        ],
        eye: [
            [0, 'hold', 4, 0, 0, 0, 1],
            [100, null, 4.44, 0.50, 0.44, -0.03, 0.98],
            [300, null, 3.88, 0.80, 0.62, -0.05, 0.99],
            [LOOP_START, 'hold', ...SEAM_EYE],
        ],
    });

    // Outro: push cleanly out of the crouch into a warm rise and settle back to exact neutral.
    function ending(loopEnd, duration, { calm = false } = {}) {
        const e = dt => loopEnd + dt;
        const k = calm ? 0.82 : 1;
        return splines({
            bodyY: [
                [e(0), 'hold', ...SEAM_Y],
                [e(85), 'launch', -2.36, -0.140],
                [e(320), null, 0.34 * k, 0.044 * k],
                [e(520), null, 0.08 * k, 0.010],
                [e(700), null, -0.05, -0.014],
                [duration - 35, 'hold', 0, 0],
                [duration, 'hold', 0, 0],
            ],
            bodyX: [
                [e(0), 'hold', ...SEAM_X],
                [e(330), null, 0, -0.10 * k, -0.6 * k],
                [e(620), null, 0, -0.03, -0.20],
                [duration - 35, 'hold', 0, 0, 0],
                [duration, 'hold', 0, 0, 0],
            ],
            face: [
                [e(0), 'hold', ...SEAM_FACE],
                [e(110), null, 0.34, 0.10, 0.04, 0.40, 4, 0, 0],
                calm
                    ? [e(350), null, 0.86, 0.04, 0.28, 1.04, 11, 0, 0]
                    : [e(350), null, 0.98, 0.06, 0.34, 1.36, 15, 0.20, 0],
                calm
                    ? [e(625), null, 0.46, 0.02, 0.14, 0.62, 6.5, 0, 0]
                    : [e(625), null, 0.56, 0.03, 0.16, 0.96, 10.5, 0, 0],
                [duration - 35, 'hold', 0, 0, 0, 0, 0, 0, 0],
                [duration, 'hold', 0, 0, 0, 0, 0, 0, 0],
            ],
            eye: [
                [e(0), 'hold', ...SEAM_EYE],
                [e(95), null, 3.30, 0.54, 0.88, -0.04, 0.98],
                calm
                    ? [e(330), null, -0.92, 0.04, 2.10, -0.04, 0.96]
                    : [e(325), null, -1.26, 0.05, 2.28, -0.05, 0.95],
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

    // Standard photo arrival: glides in cleanly through the flat right wall (clearing the
    // top-right rx=7.5 corner) and settles calmly at STAGE so the photo registers before scanning.
    const PHOTO_GLIDE = splineTrack([
        [ENTER_AT, 'launch', ENTER_X, 9.2, -10],
        [270, null, 25.0, 7.2, -2.5],
        [430, null, 19.3, 4.95, 1.8],
        [540, 'hold', STAGE_X, STAGE_Y, 0],
    ]);

    // Canonical XDS photo icon on bg backing, matching CARD_SIZE.
    function photoMarkup(r, colors, { cx = STAGE_X, cy = STAGE_Y, size = CARD_SIZE, angle = 0, scaleX = 1, scaleY = 1, opacity = 1 } = {}) {
        return r.xdsIcon('photo', {
            cx, cy, size, scaleX, scaleY, angle, opacity,
            color: colors.text, backingColor: colors.bg, halo: colors.bg, haloWidth: 1.0, thicken: 0.24,
        });
    }

    // TweetNook's exact [ T ] OCR icon (4 scan corners in text + bold T in accent) scaled to the
    // exact same outer footprint as photoMarkup, so the clip-wipe transforms one single square.
    function ocrCardMarkup(colors, { cx = STAGE_X, cy = STAGE_Y, size = CARD_SIZE, angle = 0, scaleX = 1, scaleY = 1, opacity = 1 } = {}) {
        if (opacity <= 0.01 || size <= 0.05) return '';
        const s = size / 20;
        const sx = s * scaleX;
        const sy = s * scaleY;
        if (Math.abs(sx) <= 0.002 || Math.abs(sy) <= 0.002) return '';
        const tr = placeAt(cx, cy, angle)
            + ` scale(${sx.toFixed(4)} ${sy.toFixed(4)})`
            + ' translate(-12.00 -12.00)';
        const op = opacityAttr(opacity);
        const cornerSw = (0.24 / Math.abs(s)).toFixed(2);
        const tSw = (0.36 / Math.abs(s)).toFixed(2);
        return `<g transform="${tr}"${op}>`
            + `<path fill="${colors.text}" stroke="${colors.text}" stroke-width="${cornerSw}" stroke-linejoin="round" stroke-linecap="round" d="${OCR_CORNERS_D}"/>`
            + `<path fill="${colors.accent}" stroke="${colors.accent}" stroke-width="${tSw}" stroke-linejoin="round" stroke-linecap="round" d="${OCR_T_D}"/>`
            + '</g>';
    }

    // Unified optical scan-beam clip-wipe across one CARD_SIZE square: photo stays intact below
    // beamY while TweetNook's [ T ] icon emerges cleanly above beamY. When `blank` is true, the
    // scan bar sweeps across the photo without transforming it.
    function scanWipeMarkup({
        clipId, cx = STAGE_X, cy = STAGE_Y, size = CARD_SIZE,
        beamFrac, beamOp = 1, blank = false, colors, rig: r,
    }) {
        const half = size * 0.5 + 0.35;
        const barHalf = size * 0.5 + 0.85;
        const beamY = lerp(cy - half, cy + half, clamp(beamFrac, 0, 1));
        const bar = beamOp > 0.01
            ? `<line x1="${(cx - barHalf).toFixed(2)}" y1="${beamY.toFixed(2)}" x2="${(cx + barHalf).toFixed(2)}" y2="${beamY.toFixed(2)}" stroke="${colors.accent}" stroke-width="1.65" stroke-linecap="round"${opacityAttr(beamOp)}/>`
            : '';
        const photoSvg = photoMarkup(r, colors, { cx, cy, size });
        if (blank) return photoSvg + bar;
        const topId = clipId + '-st';
        const botId = clipId + '-sb';
        const clipX = (cx - barHalf - 2.5).toFixed(2);
        const clipW = (barHalf * 2 + 5).toFixed(2);
        const defs = '<defs>'
            + `<clipPath id="${topId}"><rect x="${clipX}" y="0" width="${clipW}" height="${Math.max(0.05, beamY).toFixed(2)}"/></clipPath>`
            + `<clipPath id="${botId}"><rect x="${clipX}" y="${beamY.toFixed(2)}" width="${clipW}" height="${Math.max(0.05, 18 - beamY).toFixed(2)}"/></clipPath>`
            + '</defs>';
        const ocrSvg = ocrCardMarkup(colors, { cx, cy, size });
        return defs
            + `<g clip-path="url(#${botId})">${photoSvg}</g>`
            + `<g clip-path="url(#${topId})">${ocrSvg}</g>`
            + bar;
    }

    // Drops the finished [ T ] cleanly behind Nook's brow pocket (pocketMaskMarkup).
    function stow(body, face, from, u, { slotX = STAGE_X, depth = 6.5, angle = -4 } = {}) {
        const [sx, sy] = rig.worldPoint(body, slotX, 9 - face.brow + depth);
        const g = EASING.in(clamp(u, 0, 1));
        const s = EASING.smooth(clamp(u, 0, 1));
        return [lerp(from[0], sx, s), lerp(from[1], sy, g), lerp(from[2] || 0, angle, s)];
    }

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
        LOOP_START, ENTER_AT, ENTER_X, EXIT_X, STAGE_X, STAGE_Y, CARD_SIZE,
        SEAM_Y, SEAM_X, SEAM_FACE, SEAM_EYE, INTRO, PHOTO_GLIDE,
        splines, phase, pose, poseAt, ending, loopAnim,
        photoMarkup, ocrCardMarkup, scanWipeMarkup, stow,
        clamp, lerp, smoothstep, EASING,
    };
});
