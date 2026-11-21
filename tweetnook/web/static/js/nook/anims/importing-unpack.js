'use strict';
(function (root, factory) {
    const anim = factory();
    if (typeof module !== 'undefined' && module.exports) module.exports = anim;
    if (root) (root.NOOK_ANIMS = root.NOOK_ANIMS || {})[anim.id] = anim;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
    // Intro (zip arrives, unzip), a seamless loop of three pops (post, heart, bookmark), and an
    // outro (one last squeeze finds it empty). Every channel in the loop is a function of the
    // phase alone and starts and ends on BASE, so LOOP_END renders exactly like LOOP_START.
    const LOOP_START = 1100;
    const PERIOD = 760;
    const LOOP_END = LOOP_START + 3 * PERIOD;
    // Long enough for the pleased squint (keyed up to LOOP_END + 1320) to open and settle to rest.
    const DURATION = LOOP_END + 1640;
    const ITEMS = ['post', 'heart', 'bookmark'];
    const EMERGE = 150;
    const LAND = 600;

    // [t, easing, hop, shiftX, stretch, lean, tilt]
    const BASE_BODY = [0, -0.3, 0, 0.4, 2.0];
    // [t, easing, ear, earShift, brow, cheek, smile, footLift]
    const BASE_FACE = [0.7, 0.1, 0.45, 0.35, 4, 0];
    // [t, easing, rise, gazeX, lift, slant, widthScale]
    const BASE_EYE = [4.4, 1.1, -0.1, 0.05, 0.98];
    // [t, easing, sx, sy, angle, open]
    const BASE_ZIP = [1, 1, -4, 1];

    const INTRO_BODY = [
        [0, null, 0, 0, 0, 0, 0],
        [160, 'out', 0.25, 0.05, 0.03, 0.30, 1.0],
        [380, 'smooth', 0.20, -0.20, 0.02, 0.65, 2.6],
        [470, 'heavyIn', -0.40, -0.25, -0.055, 0.55, 2.2],
        [560, 'out', -0.05, -0.30, -0.01, 0.75, 3.4],
        [880, 'smooth', -0.20, -0.35, -0.025, 0.90, 4.2],
        [960, 'in', -0.35, -0.35, -0.045, 0.70, 3.4],
        [LOOP_START, 'backOut', ...BASE_BODY],
    ];
    const INTRO_FACE = [
        [0, null, 0, 0, 0, 0, 0, 0],
        [140, 'snap', 0.95, 0.20, 0.40, 0.15, 2, 0],
        [380, 'smooth', 0.75, 0.30, 0.35, 0.25, 3, 0],
        [480, 'heavyIn', 0.30, 0.10, 0.10, 0.20, 2, 0],
        [600, 'out', 0.55, 0.45, -0.10, 0.10, 3, 0],
        [880, 'smooth', 0.50, 0.55, -0.15, 0.10, 3, 0],
        [970, 'in', 0.35, 0.20, 0.10, 0.30, 3, 0],
        [LOOP_START, 'backOut', ...BASE_FACE],
    ];
    const INTRO_EYE = [
        [0, null, 4, 0, 0, 0, 1],
        [150, 'out', 4.4, 0.90, -0.35, 0.10, 0.98],
        [380, 'smooth', 4.3, 1.25, -0.30, 0.10, 0.98],
        [480, 'in', 2.2, 1.25, -0.40, 0.10, 1.03],
        [600, 'out', 3.3, 1.35, -0.30, 0.15, 1.0],
        [880, 'linear', 3.2, 1.30, -0.40, 0.15, 1.0],
        [970, 'in', 2.4, 1.20, -0.30, 0.10, 1.02],
        [LOOP_START, 'backOut', ...BASE_EYE],
    ];
    // [t, easing, cx, cy, sx, sy, angle, open] — rises into Nook's grip from below the frame,
    // then the pull slides down.
    const INTRO_ZIP = [
        [0, null, 0, 13.5, 1, 1, 14, 0],
        [120, 'linear', 0, 12.6, 1, 1, 14, 0],
        [380, 'backOut', 0, 0, 1, 1, -6, 0],
        [470, 'heavyIn', 0, 0, 1.08, 0.88, -3, 0],
        [560, 'out', 0, 0, 0.98, 1.03, -4, 0],
        [880, 'smooth', 0, 0, 1, 1, -5, 1],
        [960, 'in', 0, 0, 1.04, 0.94, -4, 1],
        [LOOP_START, 'backOut', 0, 0, ...BASE_ZIP],
    ];

    // One pop, in phase ms: squeeze, the item springs out (EMERGE), Nook follows its arc up and
    // over, gulps as it drops into the slot (LAND), and eases back to BASE.
    const CYCLE_BODY = [
        [0, null, ...BASE_BODY],
        [130, 'in', -0.45, -0.25, -0.06, 0.70, 3.2],
        [220, 'snap', 0.10, -0.45, 0.015, -0.30, -1.4],
        [480, 'smooth', 0, -0.40, 0, -0.35, -1.8],
        [600, 'in', -0.40, -0.30, -0.05, 0.10, 0.4],
        [PERIOD, 'smooth', ...BASE_BODY],
    ];
    const CYCLE_FACE = [
        [0, null, ...BASE_FACE],
        [130, 'in', 0.35, -0.10, 0.20, 0.30, 3, 0],
        [210, 'snap', 1.30, 0.15, 0.55, 0.45, 6, 0.35],
        [480, 'smooth', 1.05, 0.30, 0.45, 0.50, 7, 0],
        [610, 'in', 0.55, 0, -0.25, 0.95, 11, 0],
        [PERIOD, 'smooth', ...BASE_FACE],
    ];
    const CYCLE_EYE = [
        [0, null, ...BASE_EYE],
        [130, 'in', 3.1, 1.30, -0.30, 0.10, 1.01],
        [220, 'snap', 4.8, 1.00, 1.00, -0.05, 0.96],
        [420, 'smooth', 4.6, 0.55, 1.35, -0.05, 0.97],
        [560, 'smooth', 4.4, 0.20, 1.05, 0, 0.98],
        [620, 'in', 1.6, 0.30, 0.55, 0, 1.04],
        [PERIOD, 'smooth', ...BASE_EYE],
    ];
    const CYCLE_ZIP = [
        [0, null, ...BASE_ZIP],
        [130, 'in', 1.09, 0.86, -2, 1],
        [210, 'snap', 0.94, 1.12, -6, 1],
        [380, 'smooth', 1.02, 0.98, -4, 1],
        [PERIOD, 'smooth', ...BASE_ZIP],
    ];

    // One more squeeze finds nothing; the empty zip sags flat and is set down out of frame.
    const OUTRO_BODY = [
        [LOOP_END, null, ...BASE_BODY],
        [LOOP_END + 140, 'in', -0.45, -0.25, -0.06, 0.70, 3.2],
        [LOOP_END + 330, 'out', 0.30, -0.40, 0.04, 0.95, 4.4],
        [LOOP_END + 560, 'smooth', 0.25, -0.40, 0.03, 0.90, 4.0],
        [LOOP_END + 680, 'in', -0.35, -0.20, -0.05, 0.30, 1.2],
        [LOOP_END + 830, 'backOut', 0.30, 0, 0.04, -0.20, -1.2],
        [LOOP_END + 900 + 260, 'smooth', 0.18, 0, 0.025, -0.15, -0.8],
        [DURATION, 'smooth', 0, 0, 0, 0, 0],
    ];
    const OUTRO_FACE = [
        [LOOP_END, null, ...BASE_FACE],
        [LOOP_END + 140, 'in', 0.35, -0.10, 0.20, 0.30, 3, 0],
        [LOOP_END + 330, 'out', 0.95, 0.85, 1.05, 0.25, 2, 0],
        [LOOP_END + 560, 'smooth', 0.85, 0.95, 1.00, 0.20, 1, 0],
        [LOOP_END + 690, 'in', 0.20, 0.10, 0.05, 0.85, 9, 0],
        [LOOP_END + 850, 'backOut', 1.05, 0.10, 0.40, 1.45, 15, 0],
        [LOOP_END + 900 + 260, 'smooth', 0.85, 0.05, 0.30, 1.30, 13, 0],
        [DURATION, 'smooth', 0, 0, 0, 0, 0, 0],
    ];
    const OUTRO_EYE = [
        [LOOP_END, null, ...BASE_EYE],
        [LOOP_END + 140, 'in', 3.1, 1.30, -0.30, 0.10, 1.01],
        [LOOP_END + 330, 'out', 4.6, 1.40, -0.30, 0.15, 0.97],
        [LOOP_END + 560, 'smooth', 4.5, 1.35, -0.35, 0.15, 0.97],
        [LOOP_END + 690, 'in', 1.2, 0.50, 0.60, 0, 1.04],
        [LOOP_END + 850, 'backOut', -1.75, 0.25, 2.95, -0.15, 0.97],
        [LOOP_END + 900 + 260, 'smooth', -1.65, 0.20, 2.85, -0.12, 0.97],
        [LOOP_END + 900 + 420, 'out', 2.6, 0.05, 0.50, 0, 1.01],
        [DURATION, 'smooth', 4, 0, 0, 0, 1],
    ];
    const OUTRO_ZIP = [
        [LOOP_END, null, 0, 0, ...BASE_ZIP],
        [LOOP_END + 140, 'in', 0, 0, 1.09, 0.86, -2, 1],
        [LOOP_END + 330, 'out', 0, 0, 1.0, 1.0, -5, 1],
        [LOOP_END + 560, 'smooth', 0, 0, 1.0, 1.0, -5, 1],
        [LOOP_END + 700, 'in', 0, 0.9, 1.12, 0.52, 16, 1],
        [LOOP_END + 800, 'smooth', 0, 1.1, 1.12, 0.52, 14, 1],
        [LOOP_END + 1100, 'in', 0, 13.5, 1.12, 0.52, 34, 1],
    ];

    function phased(intro, cycle, outro, t, rig) {
        if (t < LOOP_START) return rig.trackAt(intro, t);
        if (t < LOOP_END) return rig.trackAt(cycle, (t - LOOP_START) % PERIOD);
        return rig.trackAt(outro, t) || outro[outro.length - 1].slice(2);
    }

    function poseAt(t, rig) {
        const [hop, shiftX, stretch, lean, tilt] = phased(INTRO_BODY, CYCLE_BODY, OUTRO_BODY, t, rig);
        const [ear, earShift, brow, cheek, smile, footLift] = phased(INTRO_FACE, CYCLE_FACE, OUTRO_FACE, t, rig);
        const eye = phased(INTRO_EYE, CYCLE_EYE, OUTRO_EYE, t, rig);
        return {
            body: { hop, shiftX, stretch, lean, tilt },
            face: { ear, earShift, brow, cheek, smile, footLift },
            eye,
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

    // Held against the cheek curl, front right. Offsets (dx, dy) are in world units on top of
    // the grip point so the zip can rise in from below and sink away again.
    function zipAt(t, body, rig) {
        const [dx, dy, sx, sy, angle, open] = t < LOOP_START
            ? rig.trackAt(INTRO_ZIP, t)
            : t < LOOP_END
                ? [0, 0, ...rig.trackAt(CYCLE_ZIP, (t - LOOP_START) % PERIOD)]
                : (rig.trackAt(OUTRO_ZIP, t) || OUTRO_ZIP[OUTRO_ZIP.length - 1].slice(2));
        const [gx, gy] = worldPoint(body, 25.0, 22.6);
        // Scale about the zip's base so a squeeze presses it down into the grip.
        const lift = 3.8 * (1 - sy);
        const rad = (body.tilt + angle) * Math.PI / 180;
        return {
            cx: gx + dx - Math.sin(rad) * lift,
            cy: gy + dy + Math.cos(rad) * lift,
            sx, sy, angle: body.tilt + angle, open,
        };
    }

    // The item from the current pop: springs out of the zip mouth, arcs over Nook and drops
    // into the slot. Drawn in front until the top of its arc, then behind the rim.
    function itemAt(t, rig) {
        if (t < LOOP_START || t >= LOOP_END) return null;
        const k = Math.floor((t - LOOP_START) / PERIOD);
        const p = (t - LOOP_START) % PERIOD;
        if (p <= EMERGE || p >= LAND) return null;
        const { clamp, lerp, EASING } = rig;
        const t0 = LOOP_START + k * PERIOD + EMERGE;
        const pose0 = poseAt(t0, rig);
        const z0 = zipAt(t0, pose0.body, rig);
        const r0 = z0.angle * Math.PI / 180;
        // Starts tucked inside the zip, hidden behind it, so it slides out rather than popping in.
        const x0 = z0.cx + Math.sin(r0) * 1.6;
        const y0 = z0.cy - Math.cos(r0) * 1.6;
        const { body, face } = poseAt(t, rig);
        const [tx, ty] = worldPoint(body, 19.3, 9 - face.brow + 3.6);
        const u = (p - EMERGE) / (LAND - EMERGE);
        const grow = EASING.backOut(clamp(u / 0.2, 0, 1));
        return {
            name: ITEMS[k % 3],
            cx: lerp(x0, tx, u),
            cy: lerp(y0, ty, u) - 14 * 4 * u * (1 - u),
            size: 5.4 * (0.5 + 0.5 * grow),
            angle: lerp(-18, 0, EASING.smooth(u)) + 14 * Math.sin(Math.PI * u),
            front: u < 0.56,
        };
    }

    return {
        id: 'importing-unpack',
        family: 'Importing',
        variant: 'Unpacking the Zip',
        order: 181,
        description: 'Nook takes the archive .zip in hand, zips it open, then squeezes out a post, a heart and a bookmark in turn, watching each one arc overhead into its top slot with a happy gulp, until a last squeeze finds the zip empty and it sags flat.',
        duration: DURATION,
        keyTimes: [0, 380, 700, LOOP_START + 130, LOOP_START + 230, LOOP_START + 470, LOOP_END + 330, LOOP_END + 850, DURATION],
        render(elapsed, colors, rig) {
            if (elapsed <= 0 || elapsed >= this.duration) {
                return rig.composeSvg({ colors, clipId: 'c-' + this.id });
            }
            const { body, face, eye } = poseAt(elapsed, rig);
            const zip = zipAt(elapsed, body, rig);
            const item = itemAt(elapsed, rig);

            const itemMarkup = item ? rig.xdsIcon(item.name, {
                cx: item.cx, cy: item.cy, size: item.size, angle: item.angle,
                color: colors.accent, halo: colors.bg, haloWidth: 1.2,
            }) : '';

            let underlay = '';
            if (item && !item.front) {
                // The folder's interior, filled with the background, hides the item as it drops in.
                const bodyTr = rig.bodyTransform(body);
                underlay = itemMarkup + `${bodyTr ? `<g transform="${bodyTr}">` : '<g>'}`
                    + `<path fill="${colors.bg}" d="${rig.folderPath(face)}L6 ${(25 - face.footLift).toFixed(2)}Z"/></g>`;
            }
            const overlay = (item && item.front ? itemMarkup : '') + zipMarkup(zip, colors, 'zc-importing-unpack');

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
