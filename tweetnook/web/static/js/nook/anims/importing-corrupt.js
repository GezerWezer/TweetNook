'use strict';
(function (root, factory) {
    const anim = factory();
    if (typeof module !== 'undefined' && module.exports) module.exports = anim;
    if (root) (root.NOOK_ANIMS = root.NOOK_ANIMS || {})[anim.id] = anim;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
    // Continuation of catching the archive (importing-receive): Nook catches the falling .zip on
    // its head and steadies it, then the zipper jams, coughs a grey puff of dust, and cracks in
    // two; both broken halves tumble and bounce onto the floor while Nook looks down left, blinks
    // across to look down right, slumps into a heavy sweat-dropped sigh, and finally recovers.
    const DURATION = 4750;
    const ZIP_H = 7.6;
    const CONTACT_T = 620;
    // The tracks were keyed for a slower drop. The first CONTACT_T ms of them play in FALL_MS,
    // matching the upload's quick rise, and everything after the catch keeps its timing.
    const FALL_MS = 360;
    const FALL_SHIFT = CONTACT_T - FALL_MS;
    const warp = t => (t < FALL_MS ? t * CONTACT_T / FALL_MS : t + FALL_SHIFT);
    const unwarp = t => (t < CONTACT_T ? t * FALL_MS / CONTACT_T : t - FALL_SHIFT);
    const JAM_T = 1140;
    const PUFF_T = 1380;
    const CRACK_T = 1760;
    // [x, y, angle]: the top of importing-upload's toss, where this animation's fall begins.
    const TOSS_APEX = [21.2, -10, 180];
    const LAND_L = 2160;
    const LAND_R = 2190;
    const BOUNCE_MS = 190;
    const FADE_START = 3860;
    const FADE_END = 4240;

    // [t, easing, hop, shiftX, stretch, lean, tilt]
    const BODY_TRACK = [
        [0, null, 0, 0, 0, 0, 0],
        // Ear-first spot & brace for the falling .zip (mirrors importing-receive)
        [140, 'out', 0.32, 0.10, 0.042, 0.15, 0.6],
        [380, 'smooth', 0.42, 0.50, 0.052, 0.32, 1.3],
        [540, 'in', -0.52, 0.50, -0.072, 0.18, 0.5],
        [610, 'out', 0.22, 0.45, 0.045, 0.10, 0.2],
        // Heavy catch squash on Nook's head
        [720, 'heavyIn', -1.55, 0.35, -0.17, 0, 0],
        [840, 'out', -0.90, 0.35, -0.095, 0, 0],
        // Wobble to steady it on its head
        [1040, 'smooth', -1.18, 0.05, -0.125, -0.95, -5.0],
        [1180, 'smooth', -1.25, 0.30, -0.135, 0.35, 2.0],
        // Zip jams & coughs dust on Nook's head -> Nook winces away!
        [1360, 'smooth', -1.35, 0.20, -0.145, 0.10, 0.6],
        [1480, 'snap', -1.05, -0.50, -0.105, -1.20, -6.2],
        [1640, 'smooth', -1.15, -0.35, -0.115, -0.75, -3.8],
        // Cautious lift just before the crack...
        [1745, 'smooth', -1.22, 0.05, -0.125, 0.05, 0.4],
        // SNAP-CRACK! Startled jump as both halves split off Nook's head
        [1870, 'snap', 0.55, -0.22, 0.062, -0.40, -2.2],
        [2080, 'out', 0.04, -0.10, 0.006, 0, 0],
        // Subtle flinch as the halves clatter onto the floor
        [2210, 'snap', -0.45, -0.15, -0.050, -0.20, -1.0],
        // Beat 1: Lean & look down-left at the left broken half (readable hold)
        [2440, 'smooth', -0.35, -0.68, -0.036, -1.05, -6.8],
        [2780, 'smooth', -0.40, -0.65, -0.042, -1.00, -6.4],
        // Beat 2: Turn & look down-right at the right broken half (readable hold)
        [3010, 'smooth', -0.38, 0.58, -0.040, 1.00, 6.6],
        [3360, 'smooth', -0.44, 0.54, -0.046, 0.95, 6.2],
        // Beat 3: Return center & wilt deeply into a heavy sweat-dropped sigh
        [3640, 'smooth', -0.96, 0, -0.102, 0.28, 2.8],
        [4060, 'smooth', -1.04, 0, -0.110, 0.30, 3.2],
        // Final resigned exhale dip -> gentle recovery back to neutral
        [4250, 'in', -1.24, 0, -0.128, 0.18, 1.8],
        [4510, 'backOut', 0.18, 0, 0.025, -0.06, -0.4],
        [DURATION, 'smooth', 0, 0, 0, 0, 0],
    ];

    // [t, easing, ear, earShift, brow, cheek, smile, footLift]
    const FACE_TRACK = [
        [0, null, 0, 0, 0, 0, 0, 0],
        [115, 'snap', 1.25, 0.15, 0.55, 0.15, 2, 0],
        [380, 'smooth', 1.05, 0.28, 0.80, 0.22, 3, 0],
        [545, 'in', 0.55, 0.10, 0.90, 0.18, 2, 0],
        [620, 'out', 0.82, 0, 1.00, 0.18, 2, 0.2],
        // Catch impact
        [730, 'heavyIn', -1.28, -0.38, -0.68, -0.28, -9, 0],
        [860, 'out', -0.55, -0.15, -0.50, -0.08, -5, 0],
        [1050, 'smooth', -0.35, 0.55, -0.55, 0.05, -4, 0],
        [1200, 'smooth', -0.65, -0.25, -0.60, 0, -5, 0.55],
        // Jam & dust-puff wince
        [1370, 'smooth', -0.55, 0.15, -0.65, -0.05, -4, 0],
        [1490, 'snap', -1.10, -0.80, -0.80, -0.30, -9, 0.45],
        [1650, 'smooth', -0.85, -0.55, -0.68, -0.22, -7, 0],
        [1745, 'smooth', -0.20, 0.10, -0.45, -0.10, -4, 0],
        // Startled pop on crack
        [1880, 'snap', 1.32, -0.15, 0.85, -0.10, -4, 0.65],
        [2090, 'out', 0.50, -0.10, 0.25, -0.30, -7, 0],
        [2220, 'snap', -0.35, -0.20, -0.15, -0.45, -10, 0],
        // Look down-left at left broken piece
        [2460, 'smooth', -0.82, -0.50, -0.35, -0.55, -12, 0],
        [2790, 'smooth', -0.88, -0.52, -0.38, -0.58, -12, 0],
        // Look down-right at right broken piece
        [3025, 'smooth', -0.95, 0.40, -0.42, -0.65, -14, 0],
        [3370, 'smooth', -1.02, 0.35, -0.46, -0.70, -14, 0],
        // Deep defeated sigh & sweat drop
        [3660, 'smooth', -1.52, -0.42, -0.50, -0.94, -17, 0],
        [4080, 'smooth', -1.58, -0.46, -0.55, -0.98, -18, 0],
        [4260, 'in', -1.72, -0.52, -0.68, -1.02, -19, 0],
        [4530, 'backOut', 0.28, 0.05, 0.12, 0.12, 2, 0],
        [DURATION, 'smooth', 0, 0, 0, 0, 0, 0],
    ];

    // [t, easing, rise, gazeX, lift, slant, widthScale]
    const EYE_TRACK = [
        [0, null, 4, 0, 0, 0, 1],
        [140, 'out', 4.5, 0.35, 1.25, -0.10, 0.98],
        [380, 'smooth', 4.6, 0.60, 1.40, -0.12, 0.97],
        [540, 'in', 4.85, 0.55, 1.15, -0.10, 0.96],
        [620, 'out', 4.9, 0.50, 1.30, -0.10, 0.96],
        // Catch squint & balance glance
        [720, 'snap', 0.95, 0.35, 0.55, -0.28, 1.05],
        [870, 'smooth', 1.9, 0.20, 0.72, -0.22, 1.03],
        [1040, 'smooth', 2.6, -0.75, 1.00, -0.32, 1.0],
        [1200, 'smooth', 2.8, 0.55, 1.05, 0.18, 1.0],
        // Suspicious look up at jamming zip -> wince at dust puff
        [1365, 'smooth', 2.4, 0.50, 1.00, 0.22, 1.0],
        [1475, 'snap', 0.55, -0.25, 0.55, -0.32, 1.06],
        [1650, 'smooth', 0.80, -0.15, 0.65, -0.26, 1.05],
        [1745, 'smooth', 3.1, 0.45, 1.00, 0.10, 0.99],
        // Startled wide eye on the crack, tracking the pieces dropping
        [1870, 'snap', 5.05, 0.30, 1.05, 0, 0.94],
        [2080, 'smooth', 4.55, -0.20, 0.25, 0, 0.96],
        [2210, 'snap', 2.80, -0.60, -0.15, -0.12, 1.01],
        // Stare down-left at left broken half (held)
        [2440, 'smooth', 2.65, -1.65, -0.42, -0.22, 0.98],
        [2780, 'smooth', 2.60, -1.65, -0.45, -0.24, 0.98],
        // Crisp blink across to look down-right
        [2870, 'in', 0.35, -0.20, -0.25, 0, 1.04],
        [3010, 'out', 2.55, 1.55, -0.42, 0.22, 0.98],
        [3360, 'smooth', 2.45, 1.55, -0.45, 0.24, 0.98],
        // Turn back center & slump into heavy sad sigh
        [3650, 'smooth', 1.40, 0.25, -0.28, -0.35, 1.02],
        [4070, 'smooth', 1.20, 0.20, -0.32, -0.35, 1.02],
        [4250, 'in', -0.30, 0.10, 0.08, -0.20, 1.06],
        [4520, 'backOut', 4.22, 0, 0.10, 0, 0.99],
        [DURATION, 'smooth', 4, 0, 0, 0, 1],
    ];

    // [t, easing, sx, sy, open] — intact during the catch, then jams open, coughs, and strains to crack.
    const ZIP_SHAPE_TRACK = [
        [0, null, 1, 1, 0],
        [CONTACT_T, 'linear', 1, 1, 0],
        [710, 'heavyIn', 1.09, 0.87, 0],
        [830, 'out', 0.98, 1.03, 0],
        [JAM_T, 'smooth', 1, 1, 0],
        [1320, 'smooth', 1.02, 0.98, 0.52],
        [PUFF_T, 'linear', 1.02, 0.98, 0.52],
        [1440, 'snap', 0.90, 1.12, 0.52],
        [1560, 'out', 1.03, 0.97, 0.52],
        [1680, 'smooth', 1, 1, 0.52],
        [CRACK_T, 'in', 1.07, 0.91, 0.56],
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

    // The archive .zip is the app's own zip-file icon (24x24 scaled to 7.6 tall).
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

    // Where the zip sits when balanced on Nook's top bar (same attachment as importing-receive).
    function restingZip(t, rig, slide = 0, bounce = 0, sy = 1) {
        const { body, face } = poseAt(t, rig);
        const [x, y] = worldPoint(body, 19.4 + slide, 9 - face.brow - 1.75);
        const rad = body.tilt * Math.PI / 180;
        const lift = (ZIP_H * sy) / 2 + bounce;
        return { cx: x + Math.sin(rad) * lift, cy: y - Math.cos(rad) * lift, angle: body.tilt, barX: x, barY: y };
    }

    function zipAt(t, rig) {
        const { clamp, lerp, EASING } = rig;
        if (t < 0) return null;
        const [sx, sy, open] = rig.trackAt(ZIP_SHAPE_TRACK, t) || ZIP_SHAPE_TRACK[ZIP_SHAPE_TRACK.length - 1].slice(2);
        if (t < CONTACT_T) {
            // Falls from the apex of the upload's toss, accelerating from rest, onto the bar.
            const u = t / CONTACT_T;
            const end = restingZip(CONTACT_T, rig);
            return {
                cx: lerp(TOSS_APEX[0], end.cx, u),
                cy: lerp(TOSS_APEX[1], end.cy, u * u),
                angle: lerp(TOSS_APEX[2], 360 + end.angle, u),
                sx: 1,
                sy: 1,
                open: 0,
                falling: u,
            };
        }
        const lagTilt = poseAt(Math.max(CONTACT_T, t - 85), rig).body.tilt;
        const bu = clamp((t - 765) / 140, 0, 1);
        const bounce = bu > 0 && bu < 1 ? 0.72 * 4 * bu * (1 - bu) : 0;
        const jam = t > JAM_T && t < PUFF_T ? Math.sin(((t - JAM_T) / (PUFF_T - JAM_T)) * Math.PI) : 0;
        const strain = t > 1640 && t < CRACK_T ? Math.sin(((t - 1640) / (CRACK_T - 1640)) * Math.PI) : 0;
        const rattle = 4.2 * jam * Math.sin((t - JAM_T) * 0.22) + 2.8 * strain * Math.sin((t - 1640) * 0.28);
        const r = restingZip(t, rig, lagTilt * 0.16, bounce, sy);
        return {
            cx: r.cx,
            cy: r.cy,
            angle: r.angle + lagTilt * 0.48 + rattle,
            sx,
            sy,
            open: open - 0.05 * Math.abs(jam),
        };
    }

    // Arc each cracked half smoothly off Nook's head, bounce once on the floor, and rest flat-broken.
    function halfMotion(t, landT, { wxEnd, wyEnd, arcX, popY, rotStart, rotLand, rotRest }, rig) {
        const { clamp, lerp, EASING } = rig;
        if (t < landT) {
            const u = clamp((t - CRACK_T) / (landT - CRACK_T), 0, 1);
            const wx = lerp(0, wxEnd, EASING.out(u)) + arcX * Math.sin(Math.PI * u);
            const wy = popY * Math.sin(Math.PI * clamp(u * 1.15, 0, 1)) + wyEnd * u * u;
            const rot = lerp(rotStart, rotLand, EASING.smooth(u));
            return { wx, wy, rot };
        }
        const bu = clamp((t - landT) / BOUNCE_MS, 0, 1);
        const bounce = bu < 1 ? -1.75 * 4 * bu * (1 - bu) : 0;
        const rot = lerp(rotLand, rotRest, EASING.out(bu));
        return { wx: wxEnd, wy: wyEnd + bounce, rot };
    }

    // A grey puff coughed out of the jammed zip's mouth on Nook's head, drifting cleanly in-frame.
    function puffMarkup(t, colors, rig) {
        const u = (t - PUFF_T) / 600;
        if (u <= 0 || u >= 1) return '';
        const { EASING } = rig;
        const origin = zipAt(PUFF_T, rig);
        const rad = origin.angle * Math.PI / 180;
        const mx = origin.cx + Math.sin(rad) * 2.2;
        const my = origin.cy - Math.cos(rad) * 2.2;
        const g = EASING.out(Math.min(1, u / 0.42));
        return rig.xdsIcon('cloud', {
            cx: mx + 4.8 * EASING.out(u),
            cy: my - 2.6 * EASING.out(u),
            size: 2.4 + 4.6 * g,
            angle: 8 - 12 * u,
            color: colors.text,
            opacity: 0.46 * (1 - EASING.in(u)),
        });
    }

    function sweatMarkup(t, body, face, colors, rig) {
        if (t <= 3400 || t >= 4200) return '';
        const { clamp, EASING } = rig;
        const form = clamp((t - 3400) / 240, 0, 1);
        const slide = clamp((t - 3600) / 540, 0, 1);
        const [x, y] = worldPoint(body, 26.9, 10.4 - 0.45 * face.brow + 3.6 * EASING.in(slide));
        return rig.dropletMarkup({
            cx: x,
            cy: y,
            size: Math.max(0.3, EASING.backOut(form) * 3.6),
            angle: body.tilt * 0.5,
            color: colors.accent,
            opacity: clamp(form * 2.4, 0, 1) * (1 - clamp((t - 4040) / 160, 0, 1)),
            halo: colors.bg,
        });
    }

    const THUD_ANGLES = [-104, -78, 78, 104];
    const FLOOR_L_TICKS = [[5.6, 28.0, 3.6, 26.8], [12.4, 27.8, 14.2, 26.5]];
    const FLOOR_R_TICKS = [[19.8, 27.8, 18.0, 26.5], [26.8, 28.0, 28.8, 26.8]];

    return {
        id: 'importing-corrupt',
        family: 'Importing',
        variant: 'Broken Archive',
        order: 184,
        description: 'Continues from the upload\'s toss: Nook catches the .zip tumbling back down on its head and steadies it, only for the zipper to jam, cough dust, and crack in two; both broken halves bounce onto the floor while Nook checks left, checks right, and slumps into a sweat-dropped sigh before recovering.',
        duration: DURATION - FALL_SHIFT,
        keyTimes: [0, 720, 1480, 1880, 2560, 3140, 3780, 4420, DURATION].map(unwarp),
        render(at, colors, rig) {
            // The first frame already draws the zip at the apex, so the handoff never drops it.
            if (at < 0 || at >= this.duration) {
                return rig.composeSvg({ colors, clipId: 'c-' + this.id });
            }
            const elapsed = warp(at);
            const { body, face, eye } = poseAt(elapsed, rig);

            let underlay = '';
            let overlay = '';
            let sky = '';
            if (elapsed < CRACK_T) {
                const zip = zipAt(elapsed, rig);
                if (zip?.falling !== undefined) {
                    // While it falls it's drawn outside the frame's clip, so it's visible above it.
                    sky = zipMarkup(zip, colors, 'zc-importing-corrupt');
                    // Two quick ticks either side of the landing spot, clear of the zip itself.
                    const end = restingZip(CONTACT_T, rig);
                    const streaks = [[end.cx - 5.6, end.cy - 5.6, end.cx - 4.7, end.cy - 3.8], [end.cx + 5.6, end.cy - 5.2, end.cx + 4.7, end.cy - 3.4]];
                    sky += rig.actionLines({ lines: streaks, elapsed, start: CONTACT_T - 260, end: CONTACT_T, colors, stagger: 18 });
                } else if (zip) {
                    underlay = zipMarkup(zip, colors, 'zc-importing-corrupt');
                }
                if (elapsed > CONTACT_T && elapsed < CONTACT_T + 280) {
                    const r = restingZip(elapsed, rig);
                    overlay += rig.actionLines({
                        lines: rig.burstLines({ cx: r.barX, cy: r.barY - 1.2, r0: 4.1, r1: 6.2, angles: THUD_ANGLES }),
                        elapsed, start: CONTACT_T, end: CONTACT_T + 280, colors, stagger: 12,
                    });
                }
                overlay += puffMarkup(elapsed, colors, rig);
            } else {
                overlay += puffMarkup(elapsed, colors, rig);
                if (elapsed < FADE_END) {
                    const z = zipAt(CRACK_T, rig);
                    const relaxU = rig.clamp((elapsed - CRACK_T) / 140, 0, 1);
                    const curSx = rig.lerp(z.sx, 1, relaxU);
                    const curSy = rig.lerp(z.sy, 1, relaxU);
                    const fade = elapsed > FADE_START
                        ? 1 - rig.EASING.in(rig.clamp((elapsed - FADE_START) / (FADE_END - FADE_START), 0, 1))
                        : 1;
                    const rad = z.angle * Math.PI / 180;
                    const cos = Math.cos(rad);
                    const sin = Math.sin(rad);
                    const local = ({ wx, wy, rot }) => ({
                        dx: (cos * wx + sin * wy) / (ZIP_SCALE * curSx),
                        dy: (-sin * wx + cos * wy) / (ZIP_SCALE * curSy),
                        rot,
                    });
                    const spread = 12 * z.open;
                    const leftM = halfMotion(elapsed, LAND_L, {
                        wxEnd: -5.4, wyEnd: 17.6, arcX: -3.2, popY: -2.2,
                        rotStart: -spread, rotLand: -76, rotRest: -82,
                    }, rig);
                    const rightM = halfMotion(elapsed, LAND_R, {
                        wxEnd: 1.0, wyEnd: 17.6, arcX: 4.2, popY: -2.4,
                        rotStart: spread, rotLand: 76, rotRest: 82,
                    }, rig);
                    overlay += zipMarkup({
                        ...z,
                        sx: curSx,
                        sy: curSy,
                        open: 0,
                        opacity: fade,
                        crack: [local(leftM), local(rightM)],
                    }, colors, 'zc-importing-corrupt');
                }
                if (elapsed < CRACK_T + 300) {
                    const z = zipAt(CRACK_T, rig);
                    overlay += rig.actionLines({
                        lines: rig.burstLines({ cx: z.cx, cy: z.cy, r0: 4.2, r1: 6.2, angles: [-58, 0, 58] }),
                        elapsed, start: CRACK_T, end: CRACK_T + 300, colors, stagger: 14,
                    });
                }
                overlay += rig.actionLines({ lines: FLOOR_L_TICKS, elapsed, start: LAND_L, end: LAND_L + 220, colors, stagger: 14 });
                overlay += rig.actionLines({ lines: FLOOR_R_TICKS, elapsed, start: LAND_R, end: LAND_R + 220, colors, stagger: 14 });
                overlay += sweatMarkup(elapsed, body, face, colors, rig);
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
