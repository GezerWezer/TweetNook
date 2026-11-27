'use strict';
(function (root, factory) {
    const node = typeof module !== 'undefined' && module.exports;
    const rig = node ? require('../rig.js') : root.NookRig;
    const importing = node ? require('./families/importing.js') : root.NookFamilies['importing'];
    rig.defineAnim(factory(rig, importing), root, node && module);
})(typeof globalThis !== 'undefined' ? globalThis : this, function (rig, importing) {
    // Continues from importing-upload's toss: Nook catches the falling .zip on its head and
    // steadies it, then the zipper jams, coughs a grey puff of dust, and cracks in two; both
    // broken halves tumble and bounce onto the floor while Nook looks down left, blinks across to
    // look down right, slumps into a heavy sweat-dropped sigh, and finally recovers.
    const { splineTrack } = rig;
    const { ZIP_SCALE, ZIP_H, zipMarkup, FALL_MS, fallingZip, clearTicks, clearThud } = importing;
    const DURATION = 4490;
    const CONTACT = FALL_MS;
    const JAM_T = 880;
    const PUFF_T = 1120;
    const CRACK_T = 1500;
    const LAND_L = 1900;
    const LAND_R = 1930;
    const BOUNCE_MS = 195;
    const FADE_START = 3600;
    const FADE_END = 3980;

    // [t, mode, hop, shiftX, stretch, lean, tilt]
    const BODY = splineTrack([
        [0, null, 0, 0, 0, 0, 0],
        [80, null, 0.35, 0.10, 0.045, 0.15, 0.6],
        [220, null, 0.45, 0.55, 0.055, 0.35, 1.4],
        [300, 'hold', -0.30, 0.55, -0.045, 0.20, 0.6],
        [CONTACT, 'hit', 0.05, 0.48, 0.010, 0.10, 0.2],
        [445, 'hold', -1.55, 0.40, -0.170, 0, 0],
        [565, null, -0.88, 0.38, -0.092, 0, 0],
        [765, null, -1.16, 0.06, -0.122, -0.92, -4.8],
        [925, null, -1.24, 0.30, -0.132, 0.34, 1.9],
        [PUFF_T, 'launch', -1.34, 0.20, -0.142, 0.10, 0.6],
        [1235, null, -1.04, -0.50, -0.104, -1.20, -6.2],
        [1375, null, -1.14, -0.34, -0.114, -0.72, -3.6],
        [CRACK_T, 'launch', -1.22, 0.04, -0.124, 0.04, 0.3],
        [1620, null, 0.56, -0.22, 0.062, -0.40, -2.2],
        [1820, null, 0.02, -0.12, 0.004, -0.06, -0.3],
        [1955, null, -0.45, -0.16, -0.050, -0.22, -1.1],
        [2185, null, -0.35, -0.68, -0.036, -1.05, -6.8],
        [2520, null, -0.40, -0.64, -0.042, -1.00, -6.4],
        [2760, null, -0.38, 0.58, -0.040, 1.00, 6.6],
        [3100, null, -0.44, 0.54, -0.046, 0.95, 6.2],
        [3390, null, -0.96, 0, -0.102, 0.28, 2.8],
        [3805, null, -1.04, 0, -0.110, 0.30, 3.1],
        [3995, null, -1.24, 0, -0.128, 0.18, 1.8],
        [4260, null, 0.16, 0, 0.022, -0.06, -0.4],
        [DURATION, 'hold', 0, 0, 0, 0, 0],
    ]);

    // [t, mode, ear, earShift, brow, cheek, smile, footLift] — trails body by 15–25ms.
    const FACE = splineTrack([
        [0, null, 0, 0, 0, 0, 0, 0],
        [60, null, 1.25, 0.15, 0.55, 0.15, 2, 0],
        [230, null, 1.05, 0.30, 0.85, 0.25, 3, 0],
        [315, 'hold', 0.55, 0.10, 0.95, 0.20, 2, 0],
        [CONTACT + 8, 'hit', 0.80, 0, 1.00, 0.20, 2, 0.15],
        [468, 'hold', -1.28, -0.38, -0.68, -0.28, -9, 0],
        [595, null, -0.55, -0.15, -0.50, -0.08, -5, 0],
        [790, null, -0.35, 0.55, -0.55, 0.05, -4, 0],
        [950, null, -0.65, -0.25, -0.60, 0, -5, 0.52],
        [PUFF_T + 10, 'launch', -0.55, 0.14, -0.64, -0.05, -4, 0],
        [1250, null, -1.10, -0.80, -0.80, -0.30, -9, 0.44],
        [1395, null, -0.82, -0.52, -0.66, -0.22, -7, 0],
        [CRACK_T + 8, 'launch', -0.22, 0.08, -0.45, -0.10, -4, 0],
        [1635, null, 1.32, -0.15, 0.85, -0.10, -4, 0.64],
        [1835, null, 0.45, -0.12, 0.22, -0.30, -7, 0],
        [1970, null, -0.36, -0.22, -0.16, -0.45, -10, 0],
        [2205, null, -0.82, -0.50, -0.35, -0.55, -12, 0],
        [2535, null, -0.88, -0.52, -0.38, -0.58, -12, 0],
        [2780, null, -0.95, 0.40, -0.42, -0.65, -14, 0],
        [3115, null, -1.02, 0.35, -0.46, -0.70, -14, 0],
        [3410, null, -1.52, -0.42, -0.50, -0.94, -17, 0],
        [3820, null, -1.58, -0.46, -0.55, -0.98, -18, 0],
        [4015, null, -1.72, -0.52, -0.66, -1.02, -19, 0],
        [4280, null, 0.24, 0.04, 0.10, 0.10, 2, 0],
        [DURATION, 'hold', 0, 0, 0, 0, 0, 0],
    ]);

    // [t, mode, rise, gazeX, lift, slant, widthScale]
    const EYE = splineTrack([
        [0, null, 4, 0, 0, 0, 1],
        [80, null, 4.5, 0.35, 1.25, -0.10, 0.98],
        [220, null, 4.6, 0.65, 1.40, -0.12, 0.97],
        [313, null, 4.85, 0.55, 1.15, -0.10, 0.96],
        [CONTACT, 'launch', 4.9, 0.50, 1.30, -0.10, 0.96],
        [408, 'hold', 0.92, 0.35, 0.55, -0.28, 1.05],
        [610, null, 1.90, 0.20, 0.72, -0.22, 1.03],
        [775, null, 2.60, -0.75, 1.00, -0.32, 1.0],
        [940, null, 2.80, 0.55, 1.05, 0.18, 1.0],
        [PUFF_T, 'launch', 2.42, 0.50, 1.00, 0.22, 1.0],
        [1225, null, 0.58, -0.25, 0.55, -0.32, 1.06],
        [1390, null, 0.85, -0.12, 0.65, -0.24, 1.05],
        [CRACK_T, 'launch', 3.05, 0.44, 1.00, 0.10, 0.99],
        [1620, null, 5.05, 0.30, 1.05, 0, 0.94],
        [1825, null, 4.45, -0.22, 0.24, -0.02, 0.96],
        [1955, null, 2.80, -0.62, -0.16, -0.12, 1.01],
        [2185, null, 2.65, -1.65, -0.42, -0.22, 0.98],
        [2525, null, 2.60, -1.65, -0.45, -0.24, 0.98],
        // A blink carries the gaze across from the left half to the right.
        [2615, null, 0.38, -0.05, -0.25, 0, 1.04],
        [2755, null, 2.55, 1.55, -0.42, 0.22, 0.98],
        [3105, null, 2.45, 1.55, -0.45, 0.24, 0.98],
        [3395, null, 1.40, 0.25, -0.28, -0.35, 1.02],
        [3810, null, 1.20, 0.20, -0.32, -0.35, 1.02],
        [3995, null, -0.28, 0.10, 0.10, -0.20, 1.06],
        [4265, null, 4.20, 0, 0.10, 0, 0.99],
        [DURATION, 'hold', 4, 0, 0, 0, 1],
    ]);

    // [t, mode, sx, sy, open] — intact through the catch, then jams open, coughs, and strains
    // to crack.
    const ZIP_SHAPE = splineTrack([
        [0, null, 1, 1, 0],
        [CONTACT, 'launch', 1, 1, 0],
        [445, null, 1.09, 0.87, 0],
        [570, null, 0.98, 1.03, 0],
        [JAM_T, 'hold', 1, 1, 0],
        [1065, 'hold', 1.02, 0.98, 0.54],
        [PUFF_T, 'launch', 1.02, 0.98, 0.54],
        [1190, null, 0.91, 1.11, 0.54],
        [1310, null, 1.03, 0.97, 0.54],
        [1415, null, 1.01, 0.99, 0.54],
        [CRACK_T, 'land', 1.07, 0.91, 0.58],
    ]);

    function poseAt(t) {
        return {
            body: rig.bodyOf(BODY(t)),
            face: rig.faceOf(FACE(t)),
            eye: EYE(t),
        };
    }

    // Where the zip sits when balanced on Nook's top bar (same attachment as importing-receive).
    function restingZip(t, rig, slide = 0, bounce = 0, sy = 1) {
        const { body, face } = poseAt(t);
        const [x, y] = rig.worldPoint(body, 19.4 + slide, 9 - face.brow - 1.75);
        const rad = body.tilt * Math.PI / 180;
        const lift = (ZIP_H * sy) / 2 + bounce;
        return { cx: x + Math.sin(rad) * lift, cy: y - Math.cos(rad) * lift, angle: body.tilt, barX: x, barY: y };
    }

    function sin2Env(t, t0, t1) {
        if (t <= t0 || t >= t1) return 0;
        const s = Math.sin(((t - t0) / (t1 - t0)) * Math.PI);
        return s * s;
    }

    function zipAt(t, rig) {
        const { clamp } = rig;
        if (t < 0) return null;
        if (t < CONTACT) {
            // Falls from the apex of the upload's toss, accelerating from rest, onto the bar.
            const u = t / CONTACT;
            const end = restingZip(CONTACT, rig);
            return {
                ...fallingZip(end, u),
                sx: 1,
                sy: 1,
                open: 0,
                falling: true,
            };
        }
        const [sx, sy, open] = ZIP_SHAPE(t);
        const lagTilt = poseAt(Math.max(CONTACT, t - 85)).body.tilt;
        const bu = clamp((t - 505) / 145, 0, 1);
        const bounce = bu > 0 && bu < 1 ? 0.78 * 4 * bu * (1 - bu) : 0;
        const jam = sin2Env(t, JAM_T, PUFF_T);
        const strain = sin2Env(t, 1370, CRACK_T);
        const rattle = 3.8 * jam * Math.sin((t - JAM_T) * 0.095) + 2.6 * strain * Math.sin((t - 1370) * 0.115);
        const r = restingZip(t, rig, lagTilt * 0.18, bounce, sy);
        return {
            cx: r.cx,
            cy: r.cy,
            angle: r.angle + lagTilt * 0.52 + rattle,
            sx,
            sy,
            open: Math.max(0, open - 0.04 * jam),
        };
    }

    // Arc each cracked half off Nook's head, bounce once on the floor, and rest flat-broken.
    function halfMotion(t, landT, { wxLand, bowX, skid, wyEnd, v0y, rotStart, rotLand, rotRest }, rig) {
        const { clamp, lerp, EASING } = rig;
        if (t < landT) {
            const u = clamp((t - CRACK_T) / (landT - CRACK_T), 0, 1);
            // u*(1-u)^2 bows each shard outward past Nook's eye cavity while keeping 0 slope at u = 1.
            return {
                wx: wxLand * u + bowX * 6.75 * u * (1 - u) * (1 - u),
                wy: v0y * u + (wyEnd - v0y) * u * u,
                rot: lerp(rotStart, rotLand, u),
            };
        }
        const bu = clamp((t - landT) / BOUNCE_MS, 0, 1);
        const bounce = bu < 1 ? -1.65 * 4 * bu * (1 - bu) : 0;
        return {
            wx: wxLand + skid * EASING.out(bu),
            wy: wyEnd + bounce,
            rot: lerp(rotLand, rotRest, EASING.out(bu)),
        };
    }

    // A grey puff coughed out of the jammed zip's mouth on Nook's head.
    function puffMarkup(t, colors, rig) {
        const u = (t - PUFF_T) / 600;
        if (u <= 0 || u >= 1) return '';
        const { EASING } = rig;
        const origin = zipAt(PUFF_T, rig);
        const rad = origin.angle * Math.PI / 180;
        const mx = origin.cx + Math.sin(rad) * 3.2;
        const my = origin.cy - Math.cos(rad) * 3.4;
        const g = EASING.out(Math.min(1, u / 0.42));
        return rig.xdsIcon('cloud', {
            cx: mx + 5.2 * EASING.out(u),
            cy: my - 3.6 * EASING.out(u),
            size: 2.2 + 4.4 * g,
            angle: 8 - 12 * u,
            color: colors.text,
            opacity: 0.44 * (1 - EASING.in(u)),
        });
    }

    function sweatMarkup(t, body, face, colors, rig) {
        if (t <= 3140 || t >= 3940) return '';
        const { clamp, EASING } = rig;
        const form = clamp((t - 3140) / 240, 0, 1);
        const slide = clamp((t - 3340) / 540, 0, 1);
        const [x, y] = rig.worldPoint(body, 26.9, 10.4 - 0.45 * face.brow + 3.6 * EASING.in(slide));
        return rig.dropletMarkup({
            cx: x,
            cy: y,
            size: Math.max(0.3, EASING.backOut(form) * 3.6),
            angle: body.tilt * 0.5,
            color: colors.accent,
            opacity: clamp(form * 2.4, 0, 1) * (1 - clamp((t - 3780) / 160, 0, 1)),
            halo: colors.bg,
        });
    }

    const FLOOR_L_TICKS = [[5.2, 26.2, 3.5, 24.9], [12.8, 26.0, 14.3, 24.7]];
    const FLOOR_R_TICKS = [[18.8, 26.0, 17.3, 24.7], [26.8, 26.2, 28.5, 24.9]];

    return {
        id: 'importing-corrupt',
        family: 'Importing',
        variant: 'Broken Archive',
        order: 184,
        description: 'Continues from the upload\'s toss: Nook catches the .zip tumbling back down on its head and steadies it, only for the zipper to jam, cough dust, and crack in two; both broken halves bounce onto the floor while Nook checks left, checks right, and slumps into a sweat-dropped sigh before recovering.',
        duration: DURATION,
        keyTimes: [0, 445, 1235, 1620, 2300, 2880, 3520, 4160, DURATION],
        drawStart: true,
        render(elapsed, colors, rig) {
            const { body, face, eye } = poseAt(elapsed);

            // The zip and its effects are drawn in the sky layer, outside the tile's clip, so
            // the tile's top edge never slices them while the zip rides Nook's head. The first
            // frame already draws the zip at the upload's apex, so the handoff never drops it.
            let overlay = '';
            let sky = '';
            if (elapsed < CRACK_T) {
                // The dust puff draws behind the zip so it emerges from the parted mouth.
                sky += puffMarkup(elapsed, colors, rig);
                const zip = zipAt(elapsed, rig);
                if (zip) {
                    sky += zipMarkup(zip, colors);
                    if (zip.falling) {
                        sky += rig.actionLines({
                            lines: clearTicks(restingZip(CONTACT, rig)),
                            elapsed, start: CONTACT - 140, end: CONTACT, colors, stagger: 18,
                        });
                    }
                }
                if (elapsed > CONTACT && elapsed < CONTACT + 300) {
                    const r = restingZip(elapsed, rig);
                    overlay += rig.actionLines({
                        lines: clearThud(r.barX, r.barY - 1.2),
                        elapsed, start: CONTACT, end: CONTACT + 300, colors, stagger: 12,
                    });
                }
            } else {
                sky += puffMarkup(elapsed, colors, rig);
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
                        wxLand: -4.9, bowX: -2.0, skid: -0.8, wyEnd: 16.6, v0y: -5.6,
                        rotStart: -spread, rotLand: -73, rotRest: -80,
                    }, rig);
                    const rightM = halfMotion(elapsed, LAND_R, {
                        wxLand: 0.1, bowX: 2.2, skid: 0.8, wyEnd: 16.6, v0y: -6.0,
                        rotStart: spread, rotLand: 73, rotRest: 80,
                    }, rig);
                    overlay += zipMarkup({
                        ...z,
                        sx: curSx,
                        sy: curSy,
                        open: 0,
                        opacity: fade,
                        crack: [local(leftM), local(rightM)],
                    }, colors);
                }
                if (elapsed < CRACK_T + 290) {
                    const z = zipAt(CRACK_T, rig);
                    sky += rig.actionLines({
                        lines: rig.burstLines({ cx: z.cx, cy: z.cy - 0.8, r0: 4.9, r1: 7.0, angles: [-30, 0, 30] }),
                        elapsed, start: CRACK_T, end: CRACK_T + 290, colors, stagger: 14,
                    });
                }
                overlay += rig.actionLines({ lines: FLOOR_L_TICKS, elapsed, start: LAND_L, end: LAND_L + 220, colors, stagger: 14 });
                overlay += rig.actionLines({ lines: FLOOR_R_TICKS, elapsed, start: LAND_R, end: LAND_R + 220, colors, stagger: 14 });
                overlay += sweatMarkup(elapsed, body, face, colors, rig);
            }

            return rig.composeSvg({
                colors,
                pose: { body, face, eye },
                overlay,
                sky,
                shadow: null,
            });
        },
    };
});
