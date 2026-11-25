'use strict';
(function (root, factory) {
    const node = typeof module !== 'undefined' && module.exports;
    const rig = node ? require('../rig.js') : root.NookRig;
    const importing = node ? require('./families/importing.js') : root.NookFamilies['importing'];
    rig.defineAnim(factory(rig, importing), root, node && module);
})(typeof globalThis !== 'undefined' ? globalThis : this, function (rig, importing) {
    // Intro (zip arrives, unzip), a seamless loop of three pops (post, heart, bookmark), and an
    // outro (one last squeeze finds it empty). Every channel in the loop is a function of the
    // phase alone and starts and ends on BASE, so LOOP_END renders exactly like LOOP_START.
    const { zipMarkup } = importing;
    const LOOP_START = 1100;
    const PERIOD = 760;
    const LOOP_END = LOOP_START + 3 * PERIOD;
    const LOOP = [LOOP_START, LOOP_END];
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

    const TRACKS = {
        body: [INTRO_BODY, CYCLE_BODY, OUTRO_BODY],
        face: [INTRO_FACE, CYCLE_FACE, OUTRO_FACE],
        eye: [INTRO_EYE, CYCLE_EYE, OUTRO_EYE],
    };

    function poseAt(t, rig) {
        return rig.loopPoseAt(t, LOOP, TRACKS);
    }

    // Held against the cheek curl, front right. Offsets (dx, dy) are in world units on top of
    // the grip point so the zip can rise in from below and sink away again.
    function zipAt(t, body, rig) {
        const [dx, dy, sx, sy, angle, open] = t < LOOP_START
            ? rig.trackAt(INTRO_ZIP, t)
            : t < LOOP_END
                ? [0, 0, ...rig.trackAt(CYCLE_ZIP, (t - LOOP_START) % PERIOD)]
                : (rig.trackAt(OUTRO_ZIP, t) || OUTRO_ZIP[OUTRO_ZIP.length - 1].slice(2));
        const [gx, gy] = rig.worldPoint(body, 25.0, 22.6);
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
        const [tx, ty] = rig.worldPoint(body, 19.3, 9 - face.brow + 3.6);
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
        // Three pops (post, heart, bookmark); the ending finds the zip empty and sets it down.
        loop: [LOOP_START, LOOP_END],
        marks: { unzip: 480, pops: LOOP_START, empty: LOOP_END },
        render(elapsed, colors, rig, { clipId }) {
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
            const overlay = (item && item.front ? itemMarkup : '') + zipMarkup(zip, colors, clipId + '-zip');

            return rig.composeSvg({
                colors,
                pose: { body, face, eye },
                underlay,
                overlay,
                shadow: null,
            });
        },
    };
});
