'use strict';
(function (root, factory) {
    const anim = factory();
    if (typeof module !== 'undefined' && module.exports) module.exports = anim;
    if (root) (root.NOOK_ANIMS = root.NOOK_ANIMS || {})[anim.id] = anim;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
    // Intro (gets ready), a seamless loop of three items sliding in along the top bar to be read
    // and filed (post, heart, bookmark, each with its own reaction), and an outro (waits for one
    // more, then a pleased squint). Every channel in the loop is a function of the phase alone
    // and starts and ends on BASE; items are off-frame or inside the slot at the phase edges, so
    // LOOP_END renders exactly like LOOP_START.
    const LOOP_START = 650;
    const PERIOD = 900;
    const LOOP_END = LOOP_START + 3 * PERIOD;
    const DURATION = LOOP_END + 1050;
    const ITEMS = ['post', 'heart', 'bookmark'];
    const ARRIVE = 330;
    const DROP0 = 600;
    const DROP1 = 760;
    const READ_X = 19.6;

    // [hop, shiftX, stretch, lean, tilt]
    const BASE_BODY = [-0.8, -0.5, -0.06, -0.2, -1.0];
    // [ear, earShift, brow, cheek, smile, footLift]
    const BASE_FACE = [0.8, 0.15, 0.25, 0.3, 3, 0];
    // [rise, gazeX, lift, slant, widthScale] — watching the right edge for the next item.
    const BASE_EYE = [4.4, 1.6, 0.9, -0.1, 0.97];

    // One item: turns to meet it, reads it left to right, reacts, and gulps as it drops in.
    // The reaction differs per item: a crisp nod for a post, a beaming squint for a heart,
    // an ear-perked hop for a bookmark.
    const REACT_BODY = {
        post: [610, 'snap', -1.2, -0.5, -0.115, 0, 0.5],
        heart: [610, 'backOut', -0.55, -0.45, -0.025, -0.3, -2.2],
        bookmark: [610, 'snap', -0.4, -0.45, -0.01, 0, 0],
    };
    const REACT_FACE = {
        post: [610, 'snap', 0.5, 0, -0.45, 0.35, 4, 0],
        heart: [610, 'backOut', 1.2, 0.2, 0.5, 1.5, 16, 0],
        bookmark: [610, 'snap', 1.75, -0.2, 0.9, 0.5, 6, 0.9],
    };
    const REACT_EYE = {
        post: [620, 'in', 1.4, 0.6, 0.8, 0, 1.04],
        heart: [620, 'backOut', -1.6, 0.4, 2.95, -0.15, 0.97],
        bookmark: [620, 'snap', 4.9, 0.5, 1.5, 0, 0.95],
    };
    function itemKeys(name) {
        return {
            body: [
                [260, 'out', -0.7, -0.4, -0.05, 0.25, 1.4],
                [420, 'smooth', -0.75, -0.5, -0.055, 0.1, 0.4],
                [560, 'smooth', -0.8, -0.55, -0.06, -0.05, -0.2],
                REACT_BODY[name],
                [730, 'heavyIn', -1.15, -0.5, -0.11, 0, 0],
                [PERIOD, 'smooth', ...BASE_BODY],
            ],
            face: [
                [260, 'out', 1.05, 0.35, 0.45, 0.3, 3, 0],
                [420, 'smooth', 0.9, 0.3, 0.6, 0.3, 3, 0],
                [560, 'smooth', 0.85, 0.2, 0.55, 0.3, 3, 0],
                REACT_FACE[name],
                [730, 'heavyIn', 0.35, 0, -0.3, 0.7, 8, 0],
                [PERIOD, 'smooth', ...BASE_FACE],
            ],
            eye: [
                [260, 'out', 4.5, 1.2, 1.3, -0.05, 0.97],
                [380, 'smooth', 3.6, 0.1, 1.4, 0, 1.0],
                [560, 'linear', 3.6, 1.0, 1.4, 0, 1.0],
                REACT_EYE[name],
                [740, 'in', 2.2, 0.5, 0.8, 0, 1.03],
                [PERIOD, 'smooth', ...BASE_EYE],
            ],
        };
    }
    function cycleTrack(part, base) {
        const out = [[0, null, ...base]];
        ITEMS.forEach((name, k) => {
            for (const [p, easing, ...v] of itemKeys(name)[part]) out.push([k * PERIOD + p, easing, ...v]);
        });
        return out;
    }
    const CYCLE_BODY = cycleTrack('body', BASE_BODY);
    const CYCLE_FACE = cycleTrack('face', BASE_FACE);
    const CYCLE_EYE = cycleTrack('eye', BASE_EYE);

    const INTRO_BODY = [
        [0, null, 0, 0, 0, 0, 0],
        [150, 'out', 0.25, -0.10, 0.03, 0.10, 0.5],
        [380, 'smooth', -0.95, -0.45, -0.09, -0.10, -0.6],
        [LOOP_START, 'backOut', ...BASE_BODY],
    ];
    const INTRO_FACE = [
        [0, null, 0, 0, 0, 0, 0, 0],
        [130, 'snap', 1.2, 0.2, 0.5, 0.2, 2, 0],
        [380, 'smooth', 0.6, 0.1, 0.1, 0.25, 3, 0.3],
        [LOOP_START, 'backOut', ...BASE_FACE],
    ];
    const INTRO_EYE = [
        [0, null, 4, 0, 0, 0, 1],
        [140, 'out', 4.4, 0.6, 0.6, 0, 0.98],
        [380, 'in', 2.4, 1.0, 0.5, 0, 1.02],
        [LOOP_START, 'backOut', ...BASE_EYE],
    ];

    const OUTRO_BODY = [
        [LOOP_END, null, ...BASE_BODY],
        [LOOP_END + 260, 'smooth', -0.5, -0.35, -0.04, 0.35, 1.8],
        [LOOP_END + 460, 'smooth', -0.45, -0.30, -0.035, 0.40, 2.0],
        [LOOP_END + 570, 'in', -0.65, -0.2, -0.07, 0, 0],
        [LOOP_END + 730, 'backOut', 0.3, 0, 0.04, -0.2, -1.0],
        [LOOP_END + 880, 'smooth', 0.2, 0, 0.025, -0.15, -0.7],
        [DURATION, 'smooth', 0, 0, 0, 0, 0],
    ];
    const OUTRO_FACE = [
        [LOOP_END, null, ...BASE_FACE],
        [LOOP_END + 260, 'smooth', 1.0, 0.75, 0.75, 0.2, 2, 0],
        [LOOP_END + 460, 'smooth', 0.9, 0.85, 0.7, 0.2, 2, 0],
        [LOOP_END + 580, 'in', 0.3, 0, -0.1, 0.8, 9, 0],
        [LOOP_END + 740, 'backOut', 1.0, 0.1, 0.4, 1.4, 15, 0],
        [LOOP_END + 880, 'smooth', 0.85, 0.05, 0.3, 1.25, 13, 0],
        [DURATION, 'smooth', 0, 0, 0, 0, 0, 0],
    ];
    const OUTRO_EYE = [
        [LOOP_END, null, ...BASE_EYE],
        [LOOP_END + 260, 'out', 4.6, 1.9, 1.0, 0, 0.96],
        [LOOP_END + 460, 'smooth', 4.5, 1.85, 1.0, 0, 0.96],
        [LOOP_END + 580, 'in', 1.2, 0.5, 0.6, 0, 1.04],
        [LOOP_END + 740, 'backOut', -1.7, 0.2, 2.95, -0.15, 0.97],
        [LOOP_END + 880, 'smooth', -1.6, 0.15, 2.85, -0.12, 0.97],
        [DURATION, 'smooth', 4, 0, 0, 0, 1],
    ];

    function phased(intro, cycle, outro, t, rig) {
        if (t < LOOP_START) return rig.trackAt(intro, t);
        if (t < LOOP_END) return rig.trackAt(cycle, (t - LOOP_START) % (3 * PERIOD));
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

    // The current item: slides in from the right edge along the top bar, settles over the slot
    // while it's read, then drops in behind the rim.
    function itemAt(t, body, face, rig) {
        if (t < LOOP_START || t >= LOOP_END) return null;
        const k = Math.floor((t - LOOP_START) / PERIOD);
        const p = (t - LOOP_START) % PERIOD;
        if (p <= 0 || p >= DROP1) return null;
        const { clamp, lerp, EASING } = rig;
        const [, barY] = worldPoint(body, READ_X, 9 - face.brow - 2);
        const restY = barY - 3.1;
        let cx = READ_X;
        let cy = restY;
        let angle = 0;
        if (p < ARRIVE) {
            const u = p / ARRIVE;
            cx = lerp(35, READ_X, EASING.backOut(u));
            angle = -14 * (1 - EASING.out(u));
        } else if (p < DROP0) {
            const u = (p - ARRIVE) / 160;
            angle = u < 1 ? 5 * Math.sin(u * Math.PI) * (1 - u) : 0;
        } else {
            const u = (p - DROP0) / (DROP1 - DROP0);
            const [tx, ty] = worldPoint(body, 19.3, 9 - face.brow + 3.6);
            cx = lerp(READ_X, tx, u);
            cy = lerp(restY, ty, EASING.in(u));
        }
        return { name: ITEMS[k % 3], cx, cy, angle, p, start: LOOP_START + k * PERIOD };
    }

    return {
        id: 'importing-sort',
        family: 'Importing',
        variant: 'Reading & Filing Posts',
        order: 182,
        description: 'Posts, hearts and bookmarks slide in one by one along Nook\'s top bar; it reads each left to right, nods at the post, beams at the heart, perks up at the bookmark, and gulps every one into its slot, then waits for one more before a pleased squint.',
        duration: DURATION,
        keyTimes: [0, 380, LOOP_START + 260, LOOP_START + 480, LOOP_START + 620, LOOP_START + PERIOD + 640, LOOP_START + 2 * PERIOD + 620, LOOP_END + 740, DURATION],
        render(elapsed, colors, rig) {
            if (elapsed <= 0 || elapsed >= this.duration) {
                return rig.composeSvg({ colors, clipId: 'c-' + this.id });
            }
            const { body, face, eye } = poseAt(elapsed, rig);
            const item = itemAt(elapsed, body, face, rig);

            let underlay = '';
            if (item) {
                underlay = rig.xdsIcon(item.name, {
                    cx: item.cx, cy: item.cy, size: 6.0, angle: item.angle,
                    color: colors.accent, halo: colors.bg, haloWidth: 1.2,
                });
                // The folder's interior, filled with the background, hides the item as it drops in.
                const bodyTr = rig.bodyTransform(body);
                underlay += `${bodyTr ? `<g transform="${bodyTr}">` : '<g>'}`
                    + `<path fill="${colors.bg}" d="${rig.folderPath(face)}L6 ${(25 - face.footLift).toFixed(2)}Z"/></g>`;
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
