'use strict';
(function (root, factory) {
    const anim = factory();
    if (typeof module !== 'undefined' && module.exports) module.exports = anim;
    if (root) (root.NOOK_ANIMS = root.NOOK_ANIMS || {})[anim.id] = anim;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
    const DURATION = 3150;
    const FLICK_T = 990;
    const GONE_T = 1400;

    // [t, easing, hop, shiftX, stretch, lean, tilt]
    const BODY_TRACK = [
        [0, null, 0, 0, 0, 0, 0],
        [170, 'in', -0.35, 0, -0.045, 0, 0],
        [300, 'snap', 0.40, 0, 0.06, -0.15, -0.8],
        [460, 'out', 0.05, 0, 0.005, -0.25, -2.2],
        [760, 'smooth', 0, -0.10, 0, -0.35, -3.0],
        [950, 'in', -0.90, -0.45, -0.10, -1.30, -7.0],
        [1040, 'snap', 0.60, 0.55, 0.07, 1.60, 8.0],
        [1190, 'out', 0.20, 0.30, 0.02, 0.60, 3.0],
        [1400, 'smooth', -0.10, 0, -0.01, 0, 0],
        [1560, 'in', -0.90, 0, -0.11, 0, 0],
        [1660, 'snap', 1.00, 0, 0.065, -0.20, -1.5],
        [1760, 'out', 0.70, 0, 0.03, 0, 0],
        [1840, 'heavyIn', -0.70, 0, -0.12, 0, 0],
        [1980, 'backOut', 0.25, 0, 0.03, -0.30, -2.0],
        [2250, 'smooth', 0.15, 0, 0.02, 0.30, 2.0],
        [2500, 'smooth', 0.18, 0, 0.025, -0.20, -1.2],
        [2720, 'smooth', 0.10, 0, 0.012, 0.05, 0.3],
        [2900, 'smooth', -0.05, 0, -0.01, 0, 0],
        [DURATION, 'smooth', 0, 0, 0, 0, 0],
    ];

    // [t, easing, ear, earShift, brow, cheek, smile, footLift]
    const FACE_TRACK = [
        [0, null, 0, 0, 0, 0, 0, 0],
        [170, 'in', -0.30, 0, 0.10, 0.10, 1, 0],
        [310, 'snap', 1.05, 0.20, 0.65, 0.20, 2, 0.25],
        [480, 'out', 0.85, 0.45, 0.70, 0.10, 0, 0],
        [760, 'smooth', 0.70, 0.60, 0.60, 0.05, -1, 0],
        [950, 'in', -0.65, -0.70, -0.35, 0.20, 2, 0],
        [1050, 'snap', 0.40, 0.90, 0.30, 0.55, 6, 0.70],
        [1200, 'out', 1.20, 0.30, 0.55, 0.70, 8, 0],
        [1400, 'smooth', 0.80, 0.10, 0.40, 0.80, 9, 0],
        [1560, 'in', -0.40, -0.10, 0.05, 1.00, 12, 0],
        [1670, 'snap', 1.10, 0.20, 0.55, 1.50, 17, 1.10],
        [1840, 'heavyIn', -0.30, -0.10, 0.10, 1.40, 15, 0],
        [2000, 'backOut', 1.10, 0.10, 0.45, 1.65, 18, 0],
        [2500, 'smooth', 0.95, 0.05, 0.40, 1.55, 17, 0],
        [2760, 'smooth', 0.30, 0, 0.12, 0.60, 6, 0],
        [DURATION, 'smooth', 0, 0, 0, 0, 0, 0],
    ];

    // [t, easing, rise, gazeX, lift, slant, widthScale]
    const EYE_TRACK = [
        [0, null, 4, 0, 0, 0, 1],
        [170, 'in', 2.6, 0, 0.20, 0, 1.02],
        [320, 'snap', 4.6, 0.45, 1.30, -0.05, 0.97],
        [600, 'smooth', 4.4, 0.60, 1.20, -0.05, 0.97],
        [650, 'in', 0.8, 0.55, 0.60, 0, 1.05],
        [720, 'out', 4.2, 0.60, 1.10, -0.05, 0.98],
        [950, 'in', 2.7, -0.40, 0.70, -0.35, 1.02],
        [1050, 'snap', 4.8, 1.40, 1.50, 0.15, 0.95],
        [1250, 'smooth', 4.6, 1.80, 1.55, 0.20, 0.95],
        [1400, 'smooth', 4.3, 1.20, 1.10, 0.10, 0.97],
        [1560, 'in', -1.40, 0.40, 2.85, -0.12, 0.98],
        [1700, 'snap', -1.85, 0.30, 2.95, -0.18, 0.97],
        [2500, 'smooth', -1.70, 0.25, 2.90, -0.15, 0.97],
        [2780, 'out', 2.6, 0.05, 0.55, 0, 1.01],
        [DURATION, 'smooth', 4, 0, 0, 0, 1],
    ];

    // The emptied zip in the slot. [t, easing, localY (centre, relative to the bar), angle]
    const ZIP_TRACK = [
        [0, null, 3.6, -4],
        [150, 'linear', 3.6, -4],
        [330, 'backOut', -3.8, -10],
        [500, 'smooth', -3.5, -6],
        [FLICK_T, 'smooth', -3.5, -8],
    ];

    function poseAt(t, rig) {
        const [hop, shiftX, stretch, lean, tilt] = rig.trackAt(BODY_TRACK, t) || [0, 0, 0, 0, 0];
        const [ear, earShift, brow, cheek, smile, footLift] = rig.trackAt(FACE_TRACK, t) || [0, 0, 0, 0, 0, 0];
        return {
            body: { hop, shiftX, stretch, lean, tilt },
            face: { ear, earShift, brow, cheek, smile, footLift },
            eye: rig.trackAt(EYE_TRACK, t) || [4, 0, 0, 0, 1],
        };
    }

    // Same matrix as rig.bodyTransform, for pinning props to a point on the body.
    function worldPoint(body, x, y) {
        const { hop = 0, shiftX = 0, stretch = 0, lean = 0, tilt = 0 } = body;
        const pivotX = 16, pivotY = 18, baseY = 25;
        const scaleY = Math.max(0.4, 1 + stretch);
        const scaleX = 1 / Math.sqrt(scaleY);
        const shear = -lean / 19;
        const rad = tilt * Math.PI / 180;
        const cos = Math.cos(rad);
        const sin = Math.sin(rad);
        const dyPivot = baseY - pivotY;
        const a = cos * scaleX;
        const b = sin * scaleX;
        const c = cos * shear - sin * scaleY;
        const d = sin * shear + cos * scaleY;
        const e = pivotX + shiftX - dyPivot * sin - pivotX * a - baseY * c;
        const f = pivotY - hop + dyPivot * cos - pivotX * b - baseY * d;
        return [a * x + c * y + e, b * x + d * y + f];
    }

    // The archive .zip is the app's own zip-file icon (the one on the setup page's file row),
    // its 24-unit artwork copied verbatim and scaled so the 19-unit rounded square stands 7.6
    // tall. A background-colour backing and halo separate it from Nook's strokes, and a thin
    // accent stroke thickens it just enough to keep the teeth distinct at 78px.
    // The two paths share one element; the teeth sit wholly inside the outline's hole, so they
    // fill the same as they do apart.
    // `open` (0..1) parts it down the zipper column: the two halves are clipped copies of the
    // same icon that swing apart about the bottom centre. `crack` instead clips it along a
    // jagged line through the teeth, and gives each half its own offset and turn about the same
    // pivot (artwork units).
    const ZIP_TEETH = 'M12 16h-2v-2h2zm2-2h-2v-2h2zm-2-2h-2v-2h2zm2-2h-2V8h2zm-2-2h-2V6h2z';
    const ZIP_BODY = 'M14.1 2.5q1.65-.02 2.7.06c.74.06 1.38.18 1.97.48a5 5 0 0 1 2.19 2.19c.3.6.42 1.23.48 1.96q.08 1.06.06 2.71v4.2q.02 1.65-.06 2.7a5 5 0 0 1-.48 1.97 5 5 0 0 1-2.19 2.19c-.6.3-1.23.42-1.96.48q-1.06.08-2.71.06H9.9q-1.65.02-2.7-.06a5 5 0 0 1-1.97-.48 5 5 0 0 1-2.19-2.19c-.3-.6-.42-1.23-.48-1.96q-.07-1.06-.06-2.71V9.9q-.02-1.65.06-2.7c.06-.74.18-1.38.48-1.97a5 5 0 0 1 2.19-2.19c.6-.3 1.23-.42 1.96-.48q1.06-.07 2.71-.06zm-4.2 2c-1.14 0-1.93 0-2.55.05-.6.05-.95.14-1.21.28a3 3 0 0 0-1.31 1.3 3 3 0 0 0-.28 1.22c-.05.62-.05 1.41-.05 2.55v4.2c0 1.14 0 1.93.05 2.55.05.6.14.95.28 1.21a3 3 0 0 0 1.3 1.31c.27.14.62.23 1.22.28.62.05 1.41.05 2.55.05h4.2c1.14 0 1.93 0 2.55-.05.6-.05.95-.14 1.21-.28a3 3 0 0 0 1.31-1.3c.14-.27.23-.62.28-1.22.05-.62.05-1.41.05-2.55V9.9c0-1.14 0-1.93-.05-2.55a3 3 0 0 0-.28-1.21 3 3 0 0 0-1.3-1.31 3 3 0 0 0-1.22-.28c-.62-.05-1.41-.05-2.55-.05H14V6h-2V4.5z';
    const ZIP_SCALE = 0.4;
    const ZIP_CRACK = 'L12.9 -12L12.9 2L10.8 6.4L13.3 10.2L10.9 14.6L12.7 18.6L12.2 36';
    function zipMarkup({ cx, cy, angle = 0, sx = 1, sy = 1, open = 0, crack = null, opacity = 1 }, colors, uid) {
        if (opacity <= 0.01 || sx <= 0.02 || sy <= 0.02) return '';
        const n = v => v.toFixed(2);
        const piece = `<rect x="2.5" y="2.5" width="19" height="19" rx="5" fill="${colors.bg}" stroke="${colors.bg}" stroke-width="2.8"/>`
            + `<path fill="${colors.accent}" stroke="${colors.accent}" stroke-width="0.6" stroke-linejoin="round" d="${ZIP_BODY}${ZIP_TEETH}"/>`;
        const half = (side, tr) => `<g transform="${tr}"><g clip-path="url(#${uid}-${side})">${piece}</g></g>`;
        let inner = piece;
        if (crack) {
            inner = `<defs><clipPath id="${uid}-l"><path d="M-12 -12${ZIP_CRACK}L-12 36Z"/></clipPath>`
                + `<clipPath id="${uid}-r"><path d="M36 -12${ZIP_CRACK}L36 36Z"/></clipPath></defs>`
                + crack.map((h, i) => half(i ? 'r' : 'l', `translate(${n(h.dx)} ${n(h.dy)}) rotate(${n(h.rot)} 12 21.5)`)).join('');
        } else if (open > 0.005) {
            const a = 12 * Math.min(1, open);
            inner = `<defs><clipPath id="${uid}-l"><rect x="-12" y="-12" width="24" height="48"/></clipPath>`
                + `<clipPath id="${uid}-r"><rect x="12" y="-12" width="24" height="48"/></clipPath></defs>`
                + half('l', `rotate(${n(-a)} 12 21.5)`) + half('r', `rotate(${n(a)} 12 21.5)`);
        }
        const tr = `translate(${n(cx)} ${n(cy)})` + (angle ? ` rotate(${n(angle)})` : '')
            + ` scale(${(ZIP_SCALE * sx).toFixed(3)} ${(ZIP_SCALE * sy).toFixed(3)}) translate(-12 -12)`;
        const op = opacity < 1 ? ` opacity="${Math.min(1, opacity).toFixed(3)}"` : '';
        return `<g transform="${tr}"${op}>${inner}</g>`;
    }

    // Emptied and slack: fully unzipped and squashed short.
    const EMPTY = { sx: 1.04, sy: 0.8, open: 0.5 };

    function slotZip(t, rig) {
        const { body, face } = poseAt(t, rig);
        const [dy, angle] = rig.trackAt(ZIP_TRACK, t) || ZIP_TRACK[ZIP_TRACK.length - 1].slice(2);
        const [cx, cy] = worldPoint(body, 19.6, 9 - face.brow + dy);
        return { cx, cy, angle: body.tilt + angle, ...EMPTY };
    }

    function zipState(t, rig) {
        if (t <= 150 || t >= GONE_T) return null;
        if (t < FLICK_T) return slotZip(t, rig);
        // Flicked off up and to the right, spinning, out past the top-right corner.
        const { clamp } = rig;
        const s = slotZip(FLICK_T, rig);
        const u = (t - FLICK_T) / (GONE_T - FLICK_T);
        return {
            ...EMPTY,
            cx: s.cx + 17 * u,
            cy: s.cy - 13 * u + 8 * u * u,
            angle: s.angle + 320 * (1 - (1 - u) ** 2),
            opacity: 1 - clamp((u - 0.75) / 0.25, 0, 1),
        };
    }

    return {
        id: 'importing-done',
        family: 'Importing',
        variant: 'Tossing the Empty Zip',
        order: 183,
        description: 'With the archive saved, Nook spits the emptied .zip up out of its slot, eyes it, winds up and flicks it spinning off past the corner, then bounces up in a happy little hop and settles into a beaming, swaying squint.',
        duration: DURATION,
        keyTimes: [0, 330, 600, 950, 1060, 1250, 1660, 2250, DURATION],
        render(elapsed, colors, rig) {
            if (elapsed <= 0 || elapsed >= this.duration) {
                return rig.composeSvg({ colors, clipId: 'c-' + this.id });
            }
            const { body, face, eye } = poseAt(elapsed, rig);
            const zip = zipState(elapsed, rig);

            let underlay = '';
            let overlay = '';
            if (zip) {
                underlay = zipMarkup(zip, colors, 'zc-importing-done');
                // The folder's interior, filled with the background, hides the zip's lower half.
                const bodyTr = rig.bodyTransform(body);
                underlay += `${bodyTr ? `<g transform="${bodyTr}">` : '<g>'}`
                    + `<path fill="${colors.bg}" d="${rig.folderPath(face)}L6 ${(25 - face.footLift).toFixed(2)}Z"/></g>`;
            }
            // Whoosh lines along the throw.
            if (elapsed > FLICK_T && elapsed < 1300) {
                const s = slotZip(FLICK_T, rig);
                overlay = rig.actionLines({
                    lines: [[s.cx - 1.1, s.cy - 1.4, s.cx + 2.5, s.cy - 4.2], [s.cx + 1.1, s.cy + 1.4, s.cx + 4.7, s.cy - 1.4]],
                    elapsed, start: FLICK_T + 40, end: 1300, colors, stagger: 18,
                });
            }

            return rig.composeSvg({
                colors,
                clipId: 'c-' + this.id,
                pose: { body, face, eye },
                underlay,
                overlay,
                shadow: null,
            });
        },
    };
});
