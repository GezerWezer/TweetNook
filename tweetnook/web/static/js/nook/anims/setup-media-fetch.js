'use strict';
(function (root, factory) {
    const anim = factory();
    if (typeof module !== 'undefined' && module.exports) module.exports = anim;
    if (root) (root.NOOK_ANIMS = root.NOOK_ANIMS || {})[anim.id] = anim;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
    // Done -> Media stage: official XDS photo (backed & thickened) and playCircle icons glide in
    // calmly from left and right, pause briefly as Nook tracks them, and drop cleanly into its slot.
    const LOOP_START = 600;
    const HALF = 1260;
    const PERIOD = HALF * 2;
    const LOOP_END = LOOP_START + PERIOD;
    const DURATION = LOOP_END + 840;

    // Crouches slightly (hop: -1.15) to give incoming XDS media icons clean upper sky space.
    // [hop, shiftX, stretch, lean, tilt]
    const BASE_BODY = [-1.15, 0, -0.09, 0, 0];
    // [ear, earShift, brow, cheek, smile, footLift]
    const BASE_FACE = [0.75, 0, 0.25, 0.45, 5, 0];
    // [rise, gazeX, lift, slant, widthScale]
    const BASE_EYE = [4.35, 0, 1.00, 0, 0.97];

    const INTRO_BODY = [
        [0, null, 0, 0, 0, 0, 0],
        [260, 'out', -1.24, -0.32, -0.098, -0.28, -1.7],
        [LOOP_START, 'smooth', ...BASE_BODY],
    ];
    const INTRO_FACE = [
        [0, null, 0, 0, 0, 0, 0, 0],
        [275, 'out', 0.88, -0.14, 0.34, 0.34, 4, 0],
        [LOOP_START, 'smooth', ...BASE_FACE],
    ];
    const INTRO_EYE = [
        [0, null, 4.0, 0, 0, 0, 1.0],
        [260, 'out', 4.42, -0.80, 1.02, -0.08, 0.97],
        [LOOP_START, 'smooth', ...BASE_EYE],
    ];

    // Half 1 (0..1260ms): XDS Photo glides in from left -> track -> calm catch & gulp at 960ms
    // Half 2 (1260..2520ms): XDS PlayCircle glides in from right -> track -> calm catch & gulp at 2220ms
    const CYCLE_BODY = [
        [0, null, ...BASE_BODY],
        [340, 'out', -1.00, -1.06, -0.07, -0.66, -3.8],
        [750, 'smooth', -0.95, -0.72, -0.06, -0.32, -1.8],
        [960, 'heavyIn', -1.62, -0.52, -0.155, -0.14, -0.8],
        [HALF, 'smooth', ...BASE_BODY],
        [HALF + 340, 'out', -1.00, 1.06, -0.07, 0.66, 3.8],
        [HALF + 750, 'smooth', -0.95, 0.72, -0.06, 0.32, 1.8],
        [HALF + 960, 'heavyIn', -1.62, 0.52, -0.155, 0.14, 0.8],
        [PERIOD, 'smooth', ...BASE_BODY],
    ];
    const CYCLE_FACE = [
        [0, null, ...BASE_FACE],
        [360, 'out', 0.94, -0.24, 0.44, 0.54, 6, 0.32],
        [770, 'smooth', 0.88, -0.14, 0.54, 0.64, 7, 0.12],
        [980, 'heavyIn', 0.22, -0.04, -0.34, 1.08, 12, 0],
        [HALF, 'smooth', ...BASE_FACE],
        [HALF + 360, 'out', 0.94, 0.24, 0.44, 0.54, 6, 0.32],
        [HALF + 770, 'smooth', 0.88, 0.14, 0.54, 0.64, 7, 0.12],
        [HALF + 980, 'heavyIn', 0.22, 0.04, -0.34, 1.08, 12, 0],
        [PERIOD, 'smooth', ...BASE_FACE],
    ];
    const CYCLE_EYE = [
        [0, null, ...BASE_EYE],
        [340, 'out', 4.52, -1.38, 1.14, -0.14, 0.96],
        [750, 'smooth', 4.44, -0.42, 1.14, -0.05, 0.97],
        [960, 'in', 1.45, -0.10, 0.60, 0, 1.03],
        [HALF, 'smooth', ...BASE_EYE],
        [HALF + 340, 'out', 4.52, 1.38, 1.14, 0.14, 0.96],
        [HALF + 750, 'smooth', 4.44, 0.42, 1.14, 0.05, 0.97],
        [HALF + 960, 'in', 1.45, 0.10, 0.60, 0, 1.03],
        [PERIOD, 'smooth', ...BASE_EYE],
    ];

    const OUTRO_BODY = [
        [LOOP_END, null, ...BASE_BODY],
        [LOOP_END + 320, 'out', 0.32, 0, 0.042, -0.14, -0.8],
        [LOOP_END + 580, 'smooth', 0.16, 0, 0.018, -0.07, -0.4],
        [DURATION, 'smooth', 0, 0, 0, 0, 0],
    ];
    const OUTRO_FACE = [
        [LOOP_END, null, ...BASE_FACE],
        [LOOP_END + 340, 'out', 0.92, 0.08, 0.30, 1.42, 15, 0.22],
        [LOOP_END + 600, 'smooth', 0.68, 0.04, 0.20, 1.22, 13, 0],
        [DURATION, 'smooth', 0, 0, 0, 0, 0, 0],
    ];
    const OUTRO_EYE = [
        [LOOP_END, null, ...BASE_EYE],
        [LOOP_END + 325, 'out', -1.48, 0.08, 2.56, -0.06, 0.95],
        [LOOP_END + 600, 'smooth', -1.38, 0.05, 2.46, -0.04, 0.95],
        [DURATION, 'smooth', 4.0, 0, 0, 0, 1.0],
    ];

    function phased(intro, cycle, outro, t, rig) {
        if (t < LOOP_START) return rig.trackAt(intro, t);
        if (t < LOOP_END) return rig.trackAt(cycle, (t - LOOP_START) % PERIOD);
        return rig.trackAt(outro, t) || outro[outro.length - 1].slice(2);
    }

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

    function activeMediaItem(elapsed, body, face, rig) {
        if (elapsed < LOOP_START || elapsed >= LOOP_END) return null;
        const p = (elapsed - LOOP_START) % PERIOD;
        const isVideo = p >= HALF;
        const local = isVideo ? p - HALF : p;
        const tEnter = 80;
        const tHover = 590;
        const tDrop = 1000;
        if (local <= tEnter || local >= tDrop) return null;

        const [tx, ty] = worldPoint(body, 19.0, 9 - face.brow + 4.4);
        const startX = isVideo ? 34.5 : -2.5;
        const hoverX = isVideo ? 20.4 : 17.8;
        const hoverY = 5.4;

        let cx, cy, angle, scale;
        if (local < tHover) {
            const u = (local - tEnter) / (tHover - tEnter);
            cx = rig.lerp(startX, hoverX, rig.EASING.out(u));
            cy = rig.lerp(3.2, hoverY, rig.EASING.out(u)) - 1.5 * Math.sin(Math.PI * u);
            angle = rig.lerp(isVideo ? 18 : -16, 0, rig.EASING.out(u));
            scale = 0.78 + 0.22 * rig.EASING.backOut(rig.clamp(u / 0.45, 0, 1));
        } else {
            const u = (local - tHover) / (tDrop - tHover);
            cx = rig.lerp(hoverX, tx, rig.EASING.smooth(u));
            cy = rig.lerp(hoverY, ty, rig.EASING.heavyIn(u));
            angle = rig.lerp(0, isVideo ? -6 : 6, u);
            scale = 1 - 0.16 * rig.EASING.in(rig.clamp((u - 0.6) / 0.4, 0, 1));
        }
        return { icon: isVideo ? 'playCircle' : 'photo', cx, cy, angle, scale };
    }

    return {
        id: 'setup-media-fetch',
        family: 'Setup',
        variant: 'Downloading Media',
        order: 207,
        description: 'Official XDS photo and video play icons glide in calmly from left and right, pause briefly as Nook tracks them, and drop cleanly into Nook’s top slot in an exact seamless loop.',
        duration: DURATION,
        keyTimes: [0, 300, 960, 1280, 1580, 2240, 2560, 2860, DURATION],
        render(elapsed, colors, rig) {
            if (elapsed <= 0 || elapsed >= this.duration) {
                return rig.composeSvg({ colors, clipId: 'c-' + this.id });
            }
            const [hop, shiftX, stretch, lean, tilt] = phased(INTRO_BODY, CYCLE_BODY, OUTRO_BODY, elapsed, rig);
            const [ear, earShift, brow, cheek, smile, footLift] = phased(INTRO_FACE, CYCLE_FACE, OUTRO_FACE, elapsed, rig);
            const eye = phased(INTRO_EYE, CYCLE_EYE, OUTRO_EYE, elapsed, rig);
            const body = { hop, shiftX, stretch, lean, tilt };
            const face = { ear, earShift, brow, cheek, smile, footLift };

            let underlay = '';
            const item = activeMediaItem(elapsed, body, face, rig);
            if (item) {
                const isPhoto = item.icon === 'photo';
                const iconSvg = rig.xdsIcon(item.icon, {
                    cx: item.cx,
                    cy: item.cy,
                    size: 7.8 * item.scale,
                    angle: item.angle,
                    color: colors.accent,
                    halo: colors.bg,
                    haloWidth: 1.5,
                    thicken: isPhoto ? 0.40 : 0,
                    backingColor: isPhoto ? colors.bg : null,
                });
                const bodyTr = rig.bodyTransform(body);
                const gOpen = bodyTr ? `<g transform="${bodyTr}">` : '<g>';
                underlay = iconSvg + gOpen
                    + `<path fill="${colors.bg}" d="${rig.folderPath(face)}L6 ${(25 - face.footLift).toFixed(2)}Z"/>`
                    + '</g>';
            }

            return rig.composeSvg({
                colors,
                clipId: 'c-' + this.id,
                pose: { body, face, eye },
                underlay,
                shadow: null,
            });
        },
    };
});
