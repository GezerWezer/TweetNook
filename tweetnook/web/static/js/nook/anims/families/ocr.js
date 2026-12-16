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

    // Shared seam pose: an eager, springy crouch opening generous headroom above Nook's brow.
    // body: [hop, stretch] + [shiftX, lean, tilt]
    const SEAM_Y = [-2.22, -0.125];
    const SEAM_X = [-0.45, -0.10, -0.6];
    // face: [ear, earShift, brow, cheek, smile, footLift, frown]
    const SEAM_FACE = [0.64, 0.10, 0.16, 0.40, 4.5, 0, 0];
    // eye: [rise, gazeX, lift, slant, widthScale]
    const SEAM_EYE = [4.28, 0.90, 0.82, -0.05, 0.97];

    // Intro: snappy alert perk on cue, springy drop into the crouch, settle onto the exact seam.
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

    // Outro: buoyant pop out of the crouch with a generous warm grin, then calm settle to neutral.
    function ending(loopEnd, duration, { calm = false } = {}) {
        const e = dt => loopEnd + dt;
        const k = calm ? 0.84 : 1;
        return splines({
            bodyY: [
                [e(0), 'hold', ...SEAM_Y],
                [e(90), 'in', -2.44, -0.150],
                [e(285), 'snap', 0.46 * k, 0.056 * k],
                [e(520), 'out', 0.10 * k, 0.012],
                [e(690), null, -0.05, -0.014],
                [duration - 35, 'hold', 0, 0],
                [duration, 'hold', 0, 0],
            ],
            bodyX: [
                [e(0), 'hold', ...SEAM_X],
                [e(295), 'snap', 0, -0.14 * k, -1.0 * k],
                [e(600), 'out', 0, 0.04, 0.25],
                [duration - 35, 'hold', 0, 0, 0],
                [duration, 'hold', 0, 0, 0],
            ],
            face: [
                [e(0), 'hold', ...SEAM_FACE],
                [e(105), 'in', 0.26, 0.10, 0.02, 0.44, 5, 0, 0],
                calm
                    ? [e(310), 'snap', 0.96, 0.06, 0.34, 1.10, 12, 0.18, 0]
                    : [e(310), 'snap', 1.16, 0.08, 0.42, 1.38, 15, 0.34, 0],
                calm
                    ? [e(610), 'out', 0.48, 0.02, 0.14, 0.64, 6.5, 0, 0]
                    : [e(610), 'out', 0.62, 0.04, 0.18, 1.00, 11, 0, 0],
                [duration - 35, 'hold', 0, 0, 0, 0, 0, 0, 0],
                [duration, 'hold', 0, 0, 0, 0, 0, 0, 0],
            ],
            eye: [
                [e(0), 'hold', ...SEAM_EYE],
                [e(95), 'in', 3.10, 0.50, 0.90, -0.04, 0.98],
                calm
                    ? [e(295), 'snap', -0.96, 0.04, 2.14, -0.04, 0.96]
                    : [e(290), 'snap', -1.24, 0.05, 2.28, -0.05, 0.95],
                calm
                    ? [e(590), 'out', 2.40, 0.02, 0.84, -0.02, 0.98]
                    : [e(590), 'out', -0.84, 0.02, 1.98, -0.03, 0.96],
                [duration - 35, 'hold', 4, 0, 0, 0, 1],
                [duration, 'hold', 4, 0, 0, 0, 1],
            ],
        });
    }

    function poseAt(t, loop, cycle, end) {
        const { set, t: local } = phase(t, loop, INTRO, cycle, end);
        return pose(set, local);
    }

    // Readable photo arrival: glides smoothly through the flat right wall (clearing the top-right
    // rx=7.5 corner) and settles cleanly with a subtle cushion overshoot at STAGE.
    const PHOTO_GLIDE = splineTrack([
        [ENTER_AT, 'launch', ENTER_X, 10.6, -10],
        [255, 'out', 24.4, 7.2, -2.8],
        [400, null, 19.15, 4.90, 2.0],
        [500, 'hold', STAGE_X, STAGE_Y, 0],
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
        OCR_CORNERS_D, OCR_T_D,
        SEAM_Y, SEAM_X, SEAM_FACE, SEAM_EYE, INTRO, PHOTO_GLIDE,
        splines, phase, pose, poseAt, ending, loopAnim,
        photoMarkup, ocrCardMarkup, scanWipeMarkup, stow,
        clamp, lerp, smoothstep, EASING,
    };
});
