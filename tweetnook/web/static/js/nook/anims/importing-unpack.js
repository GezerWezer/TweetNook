'use strict';
(function (root, factory) {
    const node = typeof module !== 'undefined' && module.exports;
    const rig = node ? require('../rig.js') : root.NookRig;
    const importing = node ? require('./families/importing.js') : root.NookFamilies['importing'];
    rig.defineAnim(factory(rig, importing), root, node && module);
})(typeof globalThis !== 'undefined' ? globalThis : this, function (rig, importing) {
    // Intro (zip rises into Nook's grip and unzips), a seamless loop of three pops (post, heart,
    // bookmark), and an outro (one last squeeze finds it empty). Every channel in the loop is a
    // periodic spline of the phase alone that starts and ends on BASE, so LOOP_END renders
    // exactly like LOOP_START and the motion carries through the seam at speed.
    const { splineTrack } = rig;
    const { zipMarkup, periodicSpline } = importing;
    const LOOP_START = 1100;
    const PERIOD = 760;
    const LOOP_END = LOOP_START + 3 * PERIOD;
    // Long enough for the pleased squint (keyed up to LOOP_END + 1440) to open and settle to rest.
    const DURATION = LOOP_END + 1640;
    const ITEMS = ['post', 'heart', 'bookmark'];
    const EMERGE = 145;
    const LAND = 600;

    // [hop, shiftX, stretch, lean, tilt]
    const BASE_BODY = [0, -0.30, 0, 0.40, 2.0];
    // [ear, earShift, brow, cheek, smile, footLift]
    const BASE_FACE = [0.70, 0.10, 0.45, 0.35, 4, 0];
    // [rise, gazeX, lift, slant, widthScale]
    const BASE_EYE = [4.35, 1.05, 0.12, 0.05, 0.98];
    // [sx, sy, angle, open]
    const BASE_ZIP = [1, 1, -4, 1];

    // One pop, in phase ms: squeeze, the item springs out (EMERGE) with the ear, brow and eye
    // trailing, Nook follows its arc up and over, gulps as it drops into the slot (LAND), and
    // settles back to BASE.
    const CYCLE_BODY = periodicSpline(PERIOD, [
        [0, null, ...BASE_BODY],
        [135, null, -0.45, -0.25, -0.058, 0.70, 3.2],
        [240, null, 0.12, -0.45, 0.018, -0.32, -1.5],
        [485, null, 0.02, -0.40, 0.002, -0.34, -1.7],
        [LAND, 'hit', -0.18, -0.34, -0.024, -0.06, -0.2],
        [655, null, -0.42, -0.30, -0.052, 0.12, 0.5],
    ]);
    const CYCLE_FACE = periodicSpline(PERIOD, [
        [0, null, ...BASE_FACE],
        [150, null, 0.35, -0.10, 0.28, 0.30, 3, 0],
        [255, null, 1.28, 0.16, 0.56, 0.45, 6, 0.32],
        [415, null, 1.12, 0.28, 0.50, 0.48, 6.5, 0],
        [505, null, 1.02, 0.26, 0.44, 0.52, 7, 0],
        [LAND + 12, 'hit', 0.72, 0.08, 0.08, 0.78, 9.5, 0],
        [668, null, 0.50, 0, -0.14, 0.92, 10.5, 0],
    ]);
    const CYCLE_EYE = periodicSpline(PERIOD, [
        [0, null, ...BASE_EYE],
        [140, null, 3.30, 1.22, 0.05, 0.08, 1.01],
        [245, null, 4.75, 0.98, 0.98, -0.05, 0.96],
        [425, null, 4.58, 0.54, 1.26, -0.04, 0.97],
        [555, null, 4.36, 0.24, 0.96, 0, 0.98],
        [LAND + 8, 'hit', 2.80, 0.28, 0.72, 0, 1.02],
        [655, null, 1.80, 0.32, 0.60, 0, 1.04],
    ]);
    const CYCLE_ZIP = periodicSpline(PERIOD, [
        [0, null, ...BASE_ZIP],
        [135, null, 1.09, 0.86, -2.0, 1],
        [225, null, 0.94, 1.12, -6.2, 1],
        [400, null, 1.01, 0.99, -4.1, 1],
    ]);

    const INTRO_BODY = splineTrack([
        [0, null, 0, 0, 0, 0, 0],
        [165, null, 0.24, 0.04, 0.03, 0.30, 1.0],
        [370, null, 0.20, -0.20, 0.02, 0.65, 2.6],
        [475, null, -0.40, -0.26, -0.055, 0.55, 2.2],
        [600, null, -0.05, -0.30, -0.008, 0.78, 3.5],
        [850, null, -0.18, -0.34, -0.022, 0.88, 4.0],
        [965, null, -0.34, -0.34, -0.044, 0.68, 3.2],
        [LOOP_START, { vel: CYCLE_BODY.vel0 }, ...BASE_BODY],
    ]);
    const INTRO_FACE = splineTrack([
        [0, null, 0, 0, 0, 0, 0, 0],
        [135, null, 0.95, 0.20, 0.40, 0.15, 2, 0],
        [380, null, 0.76, 0.30, 0.36, 0.25, 3, 0],
        [490, null, 0.30, 0.10, 0.16, 0.20, 2, 0],
        [615, null, 0.56, 0.45, -0.04, 0.12, 3, 0],
        [860, null, 0.50, 0.52, -0.08, 0.12, 3, 0],
        [980, null, 0.36, 0.20, 0.16, 0.28, 3, 0],
        [LOOP_START, { vel: CYCLE_FACE.vel0 }, ...BASE_FACE],
    ]);
    const INTRO_EYE = splineTrack([
        [0, null, 4, 0, 0, 0, 1],
        [155, null, 4.4, 0.88, -0.12, 0.10, 0.98],
        [375, null, 4.3, 1.20, -0.08, 0.10, 0.98],
        [485, null, 2.40, 1.20, -0.05, 0.10, 1.03],
        [615, null, 3.35, 1.28, -0.05, 0.14, 1.0],
        [860, null, 3.25, 1.25, -0.08, 0.14, 1.0],
        [975, null, 2.60, 1.16, 0.0, 0.10, 1.02],
        [LOOP_START, { vel: CYCLE_EYE.vel0 }, ...BASE_EYE],
    ]);
    // [t, mode, dx, dy, sx, sy, angle, open] — rises into Nook's grip from below the frame,
    // then the pull slides down.
    const INTRO_ZIP = splineTrack([
        [0, null, 0, 15.8, 1, 1, 14, 0],
        [65, 'hold', 0, 15.8, 1, 1, 14, 0],
        [375, null, 0, -0.20, 1, 1, -6.2, 0],
        [475, null, 0, 0, 1.08, 0.88, -3.0, 0],
        [590, null, 0, 0, 0.98, 1.03, -4.4, 0.40],
        [845, 'hold', 0, 0, 1, 1, -5.0, 1],
        [965, null, 0, 0, 1.04, 0.94, -4.0, 1],
        [LOOP_START, { vel: [0, 0, ...CYCLE_ZIP.vel0] }, 0, 0, ...BASE_ZIP],
    ]);

    // One more squeeze finds nothing; the empty zip sags flat and is set down out of frame.
    const OUTRO_BODY = splineTrack([
        [LOOP_END, { vel: CYCLE_BODY.vel0 }, ...BASE_BODY],
        [LOOP_END + 145, null, -0.45, -0.25, -0.058, 0.70, 3.2],
        [LOOP_END + 345, null, 0.30, -0.40, 0.04, 0.95, 4.4],
        [LOOP_END + 550, null, 0.24, -0.38, 0.03, 0.88, 3.9],
        [LOOP_END + 695, null, -0.36, -0.18, -0.05, 0.26, 1.1],
        [LOOP_END + 865, null, 0.30, 0, 0.04, -0.20, -1.2],
        [LOOP_END + 1160, null, 0.18, 0, 0.024, -0.14, -0.8],
        [LOOP_END + 1430, null, -0.03, 0, -0.005, 0.02, 0.1],
        [DURATION, 'hold', 0, 0, 0, 0, 0],
    ]);
    const OUTRO_FACE = splineTrack([
        [LOOP_END, { vel: CYCLE_FACE.vel0 }, ...BASE_FACE],
        [LOOP_END + 158, null, 0.35, -0.10, 0.26, 0.30, 3, 0],
        [LOOP_END + 360, null, 0.95, 0.85, 1.05, 0.25, 2, 0],
        [LOOP_END + 560, null, 0.85, 0.92, 0.98, 0.22, 1.5, 0],
        [LOOP_END + 710, null, 0.22, 0.10, 0.22, 0.80, 8.5, 0],
        [LOOP_END + 885, null, 1.05, 0.10, 0.52, 1.38, 14.5, 0],
        [LOOP_END + 1175, null, 0.85, 0.05, 0.42, 1.25, 12.5, 0],
        [LOOP_END + 1440, null, 0.14, 0, 0.06, 0.24, 2.5, 0],
        [DURATION, 'hold', 0, 0, 0, 0, 0, 0],
    ]);
    const OUTRO_EYE = splineTrack([
        [LOOP_END, { vel: CYCLE_EYE.vel0 }, ...BASE_EYE],
        [LOOP_END + 148, null, 3.25, 1.22, 0.05, 0.08, 1.01],
        [LOOP_END + 350, null, 4.60, 1.34, -0.08, 0.15, 0.97],
        [LOOP_END + 555, null, 4.48, 1.30, -0.10, 0.14, 0.97],
        [LOOP_END + 700, null, 1.15, 0.48, 0.72, 0, 1.04],
        [LOOP_END + 875, null, -1.68, 0.25, 2.90, -0.15, 0.97],
        [LOOP_END + 1165, null, -1.58, 0.20, 2.82, -0.12, 0.97],
        [LOOP_END + 1380, null, 2.75, 0.05, 0.48, 0, 1.01],
        [DURATION, 'hold', 4, 0, 0, 0, 1],
    ]);
    const OUTRO_ZIP = splineTrack([
        [LOOP_END, { vel: [0, 0, ...CYCLE_ZIP.vel0] }, 0, 0, ...BASE_ZIP],
        [LOOP_END + 145, null, 0, 0, 1.09, 0.86, -2.0, 1],
        [LOOP_END + 335, 'hold', 0, 0, 1.0, 1.0, -5.0, 1],
        [LOOP_END + 540, 'hold', 0, 0, 1.0, 1.0, -5.0, 1],
        [LOOP_END + 730, null, 0.2, 1.10, 1.12, 0.54, 14, 1],
        [LOOP_END + 1140, 'land', 0.8, 15.8, 1.12, 0.54, 34, 1],
    ]);

    function poseAt(t) {
        if (t >= LOOP_START && t < LOOP_END) {
            const p = t - LOOP_START;
            return {
                body: rig.bodyOf(CYCLE_BODY(p)),
                face: rig.faceOf(CYCLE_FACE(p)),
                eye: CYCLE_EYE(p),
            };
        }
        const intro = t < LOOP_START;
        return {
            body: rig.bodyOf((intro ? INTRO_BODY : OUTRO_BODY)(t)),
            face: rig.faceOf((intro ? INTRO_FACE : OUTRO_FACE)(t)),
            eye: (intro ? INTRO_EYE : OUTRO_EYE)(t),
        };
    }

    // Held against the cheek curl, front right. Offsets (dx, dy) are in world units on top of
    // the grip point so the zip can rise in from below and sink away again.
    function zipAt(t, body, rig) {
        if (t <= 60 || t >= LOOP_END + 1120) return null;
        const [dx, dy, sx, sy, angle, open] = t < LOOP_START
            ? INTRO_ZIP(t)
            : t < LOOP_END
                ? [0, 0, ...CYCLE_ZIP(t - LOOP_START)]
                : OUTRO_ZIP(t);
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
        const pose0 = poseAt(t0);
        const z0 = zipAt(t0, pose0.body, rig);
        const r0 = z0.angle * Math.PI / 180;
        const x0 = z0.cx + Math.sin(r0) * 1.5;
        const y0 = z0.cy - Math.cos(r0) * 1.5;
        const { body, face } = poseAt(t);
        const [tx, ty] = rig.worldPoint(body, 19.3, 9 - face.brow + 3.8);
        const u = (p - EMERGE) / (LAND - EMERGE);
        const grow = EASING.out(clamp(u / 0.22, 0, 1));
        return {
            name: ITEMS[k % 3],
            cx: lerp(x0, tx, u),
            cy: lerp(y0, ty, u) - 12.6 * 4 * u * (1 - u),
            size: 5.6 * (0.58 + 0.42 * grow),
            angle: lerp(-16, 0, EASING.smooth(u)) + 13 * Math.sin(Math.PI * u),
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
        keyTimes: [0, 380, 700, LOOP_START + 135, LOOP_START + 240, LOOP_START + 470, LOOP_END + 345, LOOP_END + 875, DURATION],
        loop: [LOOP_START, LOOP_END],
        marks: { unzip: 480, pops: LOOP_START, empty: LOOP_END },
        render(elapsed, colors, rig) {
            const { body, face, eye } = poseAt(elapsed);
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
            const overlay = (item && item.front ? itemMarkup : '') + (zip ? zipMarkup(zip, colors) : '');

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
