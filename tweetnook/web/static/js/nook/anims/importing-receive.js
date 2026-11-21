'use strict';
(function (root, factory) {
    const anim = factory();
    if (typeof module !== 'undefined' && module.exports) module.exports = anim;
    if (root) (root.NOOK_ANIMS = root.NOOK_ANIMS || {})[anim.id] = anim;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
    const DURATION = 3200;
    const ZIP_H = 7.6;
    const CONTACT_T = 690;
    // The tracks were keyed for a slower drop. The first CONTACT_T ms of them play in FALL_MS,
    // matching the upload's quick rise, and everything after the catch keeps its timing.
    const FALL_MS = 360;
    const FALL_SHIFT = CONTACT_T - FALL_MS;
    const warp = t => (t < FALL_MS ? t * CONTACT_T / FALL_MS : t + FALL_SHIFT);
    const unwarp = t => (t < CONTACT_T ? t * FALL_MS / CONTACT_T : t - FALL_SHIFT);
    const TOSS_T0 = 1960;
    const TOSS_T1 = 2250;
    // [x, y, angle]: the top of importing-upload's toss, where this animation's fall begins, so
    // the zip's flight continues unbroken from the upload.
    const TOSS_APEX = [21.2, -10, 180];

    // [t, easing, hop, shiftX, stretch, lean, tilt]
    const BODY_TRACK = [
        [0, null, 0, 0, 0, 0, 0],
        [150, 'out', 0.35, 0.10, 0.045, 0.15, 0.6],
        [420, 'smooth', 0.45, 0.55, 0.055, 0.35, 1.4],
        [600, 'in', -0.55, 0.55, -0.075, 0.20, 0.6],
        [680, 'out', 0.25, 0.50, 0.05, 0.10, 0.2],
        [790, 'heavyIn', -1.55, 0.40, -0.17, 0, 0],
        [900, 'out', -0.85, 0.40, -0.09, 0, 0],
        [1010, 'smooth', -1.25, 0.40, -0.125, 0, 0],
        [1200, 'smooth', -1.05, 0.05, -0.11, -1.1, -6.0],
        [1440, 'smooth', -0.85, 0.75, -0.10, 1.2, 6.2],
        [1640, 'smooth', -1.10, 0.30, -0.115, -0.5, -2.4],
        [1820, 'smooth', -1.05, 0.35, -0.11, 0, 0],
        [1920, 'in', -1.75, 0.35, -0.18, 0, 0],
        [2010, 'snap', -0.85, 0.30, -0.07, 0, 0],
        [2160, 'out', -0.95, 0.15, -0.085, 0, 0],
        [2270, 'heavyIn', -1.30, 0.10, -0.14, 0, 0],
        [2420, 'backOut', 0.35, 0, 0.045, -0.3, -1.5],
        [2800, 'smooth', 0.22, 0, 0.03, -0.2, -1.0],
        [2990, 'smooth', -0.06, 0, -0.012, 0.05, 0.3],
        [DURATION, 'smooth', 0, 0, 0, 0, 0],
    ];

    // [t, easing, ear, earShift, brow, cheek, smile, footLift] — the ear leads every beat.
    const FACE_TRACK = [
        [0, null, 0, 0, 0, 0, 0, 0],
        [120, 'snap', 1.25, 0.15, 0.55, 0.15, 2, 0],
        [420, 'smooth', 1.05, 0.30, 0.85, 0.25, 3, 0],
        [610, 'in', 0.55, 0.10, 0.95, 0.20, 2, 0],
        [690, 'out', 0.85, 0, 1.05, 0.20, 2, 0.2],
        [800, 'heavyIn', -1.30, -0.40, -0.70, -0.30, -10, 0],
        [920, 'out', -0.55, -0.15, -0.50, -0.10, -6, 0],
        [1030, 'smooth', -0.80, -0.25, -0.65, -0.10, -7, 0],
        [1210, 'smooth', -0.35, 0.65, -0.55, 0.05, -5, 0],
        [1450, 'smooth', -0.95, -0.70, -0.60, 0.10, -4, 1.35],
        [1650, 'smooth', -0.60, 0.30, -0.65, 0, -6, 0],
        [1830, 'smooth', -0.70, 0, -0.65, 0, -6, 0],
        [1930, 'in', -1.05, -0.20, -0.90, -0.15, -9, 0],
        [2020, 'snap', 0.80, 0.10, 0.20, 0.30, 4, 0.4],
        [2170, 'out', 1.10, 0.10, 1.30, 0.50, 6, 0],
        [2280, 'heavyIn', 0.20, -0.10, -0.35, 1.05, 12, 0],
        [2440, 'backOut', 1.15, 0.10, 0.45, 1.55, 17, 0],
        [2810, 'smooth', 0.95, 0.05, 0.35, 1.40, 15, 0],
        [3000, 'smooth', 0.10, 0, 0.05, 0.25, 2, 0],
        [DURATION, 'smooth', 0, 0, 0, 0, 0, 0],
    ];

    // [t, easing, rise, gazeX, lift, slant, widthScale]
    const EYE_TRACK = [
        [0, null, 4, 0, 0, 0, 1],
        [150, 'out', 4.5, 0.35, 1.25, -0.10, 0.98],
        [420, 'smooth', 4.6, 0.65, 1.40, -0.12, 0.97],
        [600, 'in', 4.85, 0.55, 1.15, -0.10, 0.96],
        [690, 'out', 4.9, 0.50, 1.30, -0.10, 0.96],
        [790, 'snap', 0.9, 0.35, 0.55, -0.30, 1.05],
        [1010, 'smooth', 1.8, 0.20, 0.70, -0.25, 1.03],
        [1200, 'smooth', 2.6, -0.90, 1.00, -0.35, 1.0],
        [1440, 'smooth', 2.6, 1.00, 0.95, 0.35, 1.0],
        [1640, 'smooth', 2.4, 0.30, 0.90, 0, 1.0],
        [1820, 'smooth', 2.6, 0.20, 0.90, 0, 1.0],
        [1930, 'in', 1.2, 0.20, 0.60, 0, 1.04],
        [2020, 'snap', 4.3, 0.35, 0.95, 0, 0.97],
        [2180, 'smooth', 4.4, 0.40, 1.05, 0, 0.97],
        [2280, 'in', 1.0, 0.20, 0.50, 0, 1.05],
        [2420, 'backOut', -1.85, 0.30, 2.95, -0.20, 0.97],
        [2800, 'smooth', -1.75, 0.25, 2.85, -0.18, 0.97],
        [3000, 'out', 2.4, 0.05, 0.60, 0, 1.01],
        [DURATION, 'smooth', 4, 0, 0, 0, 1],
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

    // Where the zip sits when balanced on the top bar: its base on the bar, standing along the
    // body's up direction. `slide` moves it along the bar, `bounce` lifts it off.
    function restingZip(t, rig, slide = 0, bounce = 0) {
        const { body, face } = poseAt(t, rig);
        const [x, y] = worldPoint(body, 19.4 + slide, 9 - face.brow - 1.75);
        const rad = body.tilt * Math.PI / 180;
        const lift = ZIP_H / 2 + bounce;
        return { cx: x + Math.sin(rad) * lift, cy: y - Math.cos(rad) * lift, angle: body.tilt, barX: x, barY: y };
    }

    function zipState(t, rig) {
        const { clamp, lerp, EASING } = rig;
        if (t < 0 || t >= TOSS_T1) return null;
        if (t < CONTACT_T) {
            // Falls from the apex of the upload's toss, accelerating from rest and finishing its
            // tumble, onto where the bar will be at contact.
            const u = t / CONTACT_T;
            const end = restingZip(CONTACT_T, rig);
            return {
                cx: lerp(TOSS_APEX[0], end.cx, u),
                cy: lerp(TOSS_APEX[1], end.cy, u * u),
                angle: lerp(TOSS_APEX[2], 360 + end.angle, u),
                open: 0,
                falling: u,
            };
        }
        if (t < TOSS_T0) {
            // Balanced on the bar: slides downhill a beat behind each wobble, with a little hop
            // off the bar on the rebound after the catch.
            const lagTilt = poseAt(Math.max(CONTACT_T, t - 90), rig).body.tilt;
            const bu = clamp((t - 835) / 150, 0, 1);
            const bounce = bu > 0 && bu < 1 ? 0.85 * 4 * bu * (1 - bu) : 0;
            const r = restingZip(t, rig, lagTilt * 0.2, bounce);
            return { cx: r.cx, cy: r.cy, angle: r.angle + lagTilt * 0.6, open: 0 };
        }
        // Bounced a little off the bar, then drops straight down into the slot behind the rim.
        const u = (t - TOSS_T0) / (TOSS_T1 - TOSS_T0);
        const rest = restingZip(t, rig);
        const { body, face } = poseAt(t, rig);
        const [tx, ty] = worldPoint(body, 19.3, 9 - face.brow + ZIP_H / 2 + 0.9);
        const k = EASING.in(clamp((u - 0.3) / 0.7, 0, 1));
        const pop = 1.3 * Math.sin(Math.PI * clamp(u / 0.42, 0, 1)) * (1 - k);
        return {
            cx: lerp(rest.cx, tx, k),
            cy: lerp(rest.cy - pop, ty, k),
            angle: rest.angle - 9 * Math.sin(Math.PI * clamp(u / 0.5, 0, 1)),
            open: 0,
        };
    }

    const THUD_ANGLES = [-104, -78, 78, 104];

    return {
        id: 'importing-receive',
        family: 'Importing',
        variant: 'Catching the Archive',
        order: 180,
        description: 'Ear-first, Nook spots the archive .zip tumbling down from the top of its toss, braces and catches the heavy file on its head with a deep squash, wobbles to balance it on one foot, then bounces it up and gulps it into its top slot with a pleased squint.',
        duration: DURATION - FALL_SHIFT,
        keyTimes: [0, 420, 690, 800, 1200, 1440, 2060, 2440, DURATION].map(unwarp),
        render(at, colors, rig) {
            // The first frame already draws the zip at the apex, so the handoff never drops it.
            if (at < 0 || at >= this.duration) {
                return rig.composeSvg({ colors, clipId: 'c-' + this.id });
            }
            const elapsed = warp(at);
            const { body, face, eye } = poseAt(elapsed, rig);
            const zip = zipState(elapsed, rig);

            let underlay = '';
            let overlay = '';
            let sky = '';
            if (zip) {
                // While it falls it's drawn outside the frame's clip, so it's visible above it.
                const markup = zipMarkup(zip, colors, 'zc-importing-receive');
                if (zip.falling !== undefined) sky += markup;
                else underlay += markup;
                // The folder's interior, filled with the background, hides the zip as it drops in.
                const bodyTr = rig.bodyTransform(body);
                underlay += `${bodyTr ? `<g transform="${bodyTr}">` : '<g>'}`
                    + `<path fill="${colors.bg}" d="${rig.folderPath(face)}L6 ${(25 - face.footLift).toFixed(2)}Z"/></g>`;
                if (zip.falling !== undefined) {
                    // Two quick ticks either side of the landing spot, clear of the zip itself.
                    const end = restingZip(CONTACT_T, rig);
                    const streaks = [[end.cx - 5.6, end.cy - 5.6, end.cx - 4.7, end.cy - 3.8], [end.cx + 5.6, end.cy - 5.2, end.cx + 4.7, end.cy - 3.4]];
                    sky += rig.actionLines({ lines: streaks, elapsed, start: CONTACT_T - 260, end: CONTACT_T, colors, stagger: 18 });
                }
            }
            // Thud lines off the bar where the zip lands.
            if (elapsed > CONTACT_T && elapsed < 1000) {
                const r = restingZip(elapsed, rig);
                overlay += rig.actionLines({
                    lines: rig.burstLines({ cx: r.barX, cy: r.barY - 1.2, r0: 4.1, r1: 6.4, angles: THUD_ANGLES }),
                    elapsed, start: CONTACT_T, end: 1000, colors, stagger: 12,
                });
            }
            return rig.composeSvg({
                colors,
                clipId: 'c-' + this.id,
                pose: { body, face, eye },
                underlay,
                overlay,
                sky,
                shadow: null,
            });
        },
    };
});
