'use strict';

// Nook's eye: the arch and its resting shape, the static custom eyes, and the continuous morphs
// that grow other shapes out of the arch. rig.js gathers this into NookRig.
(function (root, factory) {
    if (typeof module !== 'undefined' && module.exports) module.exports = factory(require('./tracks.js'));
    else root.NookEyes = factory(root.NookTracks);
})(typeof globalThis !== 'undefined' ? globalThis : this, function (NookTracks) {
    const { EASING, KAPPA, clamp, lerp, lerpPt, pt, fmtPt, opacityAttr, placeAt, rotateAttr, eyeOf } = NookTracks;

    // --- Eye arch ---

    // Side glances slide the eye across the cavity and narrow it, as if seen at an angle.
    const foreshorten = gazeX => 1 - .105 * Math.min(2.4, Math.abs(gazeX));

    // The arch as two cubic curves from its left foot over the peak to its right foot.
    function archCurve({ cx, baseY, halfW, rise, slant, peakShift }) {
        const leftX = cx - halfW;
        const rightX = cx + halfW;
        const leftY = baseY - slant;
        const rightY = baseY + slant;
        const peakX = cx + peakShift;
        const peakY = .5 * (leftY + rightY) - rise;
        const leftSpan = peakX - leftX;
        const rightSpan = rightX - peakX;
        const inward = .33 * Math.max(0, 1 - Math.abs(rise) / 4);
        return `M${pt(leftX, leftY)}`
            + `C${pt(leftX + inward * leftSpan, leftY + (peakY - leftY) * KAPPA)} `
            + `${pt(peakX - leftSpan * KAPPA, peakY)} ${pt(peakX, peakY)}`
            + `C${pt(peakX + rightSpan * KAPPA, peakY)} `
            + `${pt(rightX - inward * rightSpan, rightY + (peakY - rightY) * KAPPA)} ${pt(rightX, rightY)}`;
    }

    // The arch's resting shape for an eye pose: the closing lid tucks the feet toward the
    // eye-line and widens slightly; a raised arch narrows.
    function archShape(eye) {
        const [rise = 4, gazeX = 0, lift = 0, slant = 0, widthScale = 1] = eyeOf(eye);
        const autoWidth = clamp(1 - .035 * (rise - 4), .88, 1.12);
        const tuck = rise < 4 ? .28 * (4 - rise) : -.1 * (rise - 4);
        return {
            cx: 16 + gazeX,
            baseY: 19 - lift - tuck,
            halfW: 4 * foreshorten(gazeX) * autoWidth * widthScale,
            rise,
            slant,
            peakShift: .24 * gazeX,
        };
    }

    const eyeArchPath = eye => archCurve(archShape(eye));
    const strokedEye = (d, color) => `<path fill="none" stroke="${color}" stroke-width="4" stroke-linecap="round" d="${d}"/>`;
    const archEyeMarkup = (eye, color) => strokedEye(eyeArchPath(eye), color);

    // The arch as a circle for the morph helpers, which start from it.
    function archBaseRef(gazeX = 0, lift = 0) {
        return { acx: 16 + gazeX, acy: 19 - lift, ar: 4 * foreshorten(gazeX) };
    }

    // The resting arch's seven Bezier points (two quarter circles).
    function archPoints(gazeX, lift) {
        const { acx, acy, ar } = archBaseRef(gazeX, lift);
        return [
            [acx - ar, acy], [acx - ar, acy - ar * KAPPA], [acx - ar * KAPPA, acy - ar],
            [acx, acy - ar],
            [acx + ar * KAPPA, acy - ar], [acx + ar, acy - ar * KAPPA], [acx + ar, acy],
        ];
    }

    // The three corners of the checkmark glyph, turned by `angle` and scaled about (cx, cy).
    const CHECK_POINTS = [[-3.5, .2], [-1.0, 2.7], [3.8, -2.5]];
    const CHECK_PATH = 'M-3.5 .2L-1.0 2.7L3.8 -2.5';
    function checkPoints(cx, cy, scale, angle) {
        const rad = angle * Math.PI / 180;
        const cos = Math.cos(rad);
        const sin = Math.sin(rad);
        return CHECK_POINTS.map(([dx, dy]) => [cx + (dx * cos - dy * sin) * scale, cy + (dx * sin + dy * cos) * scale]);
    }

    // A diagonal knockout slash that draws from `from` toward `to` as progress goes 0 -> 1,
    // over a wider halo so it reads across whatever it crosses.
    function slashMarkup({ from: [x0, y0], to: [x1, y1], progress, width, haloWidth, color, halo }) {
        const d = `M${pt(x0, y0)}L${pt(lerp(x0, x1, progress), lerp(y0, y1, progress))}`;
        return (halo ? `<path fill="none" stroke="${halo}" stroke-width="${haloWidth.toFixed(2)}" stroke-linecap="round" d="${d}"/>` : '')
            + `<path fill="none" stroke="${color}" stroke-width="${width.toFixed(2)}" stroke-linecap="round" d="${d}"/>`;
    }

    // --- Static custom eyes (prefer the eyeMorph* helpers for new work) ---

    function eyeXMarkup({
        cx = 16, cy = 17.2, size = 2.85, stretchX = 1, stretchY = 1,
        angle = 0, strokeWidth = 3.1, color, opacity = 1,
    } = {}) {
        if (opacity <= .01 || size <= .05) return '';
        const dx = size * stretchX;
        const dy = size * stretchY;
        return `<path fill="none" stroke="${color}" stroke-width="${strokeWidth.toFixed(2)}" stroke-linecap="round"${opacityAttr(opacity)}${rotateAttr(angle, cx, cy)} `
            + `d="M${pt(cx - dx, cy - dy)}L${pt(cx + dx, cy + dy)}M${pt(cx + dx, cy - dy)}L${pt(cx - dx, cy + dy)}"/>`;
    }

    function eyeRingMarkup({
        cx = 16, cy = 17.0, rx = 3.0, ry = 3.0,
        strokeWidth = 3.1, filled = false, color, opacity = 1, angle = 0,
    } = {}) {
        if (opacity <= .01 || rx <= .02 || ry <= .02) return '';
        const shape = `<ellipse cx="${cx.toFixed(2)}" cy="${cy.toFixed(2)}" rx="${rx.toFixed(2)}" ry="${ry.toFixed(2)}"`;
        const tail = `${opacityAttr(opacity)}${rotateAttr(angle, cx, cy)}/>`;
        return filled
            ? `${shape} fill="${color}"${tail}`
            : `${shape} fill="none" stroke="${color}" stroke-width="${strokeWidth.toFixed(2)}"${tail}`;
    }

    function eyeCheckMarkup({
        cx = 16, cy = 17.2, scale = 1, angle = 0, strokeWidth = 3.3, color, opacity = 1,
    } = {}) {
        if (opacity <= .01 || scale <= .05) return '';
        const tr = placeAt(cx, cy, angle) + ` scale(${scale.toFixed(3)})`;
        return `<path fill="none" stroke="${color}" stroke-width="${strokeWidth.toFixed(2)}" stroke-linecap="round" stroke-linejoin="round"${opacityAttr(opacity)} transform="${tr}" d="${CHECK_PATH}"/>`;
    }

    function eyeSpiralMarkup({
        cx = 16, cy = 17.2, radius = 3.9, turns = 1.6, angle = 0,
        strokeWidth = 2.4, color, opacity = 1,
    } = {}) {
        if (opacity <= .01 || radius <= .1) return '';
        const steps = 28;
        const pts = [];
        const baseRad = angle * Math.PI / 180;
        for (let i = 0; i <= steps; i++) {
            const u = i / steps;
            const r = .35 + (radius - .35) * u;
            const a = baseRad + u * turns * Math.PI * 2;
            pts.push(`${i === 0 ? 'M' : 'L'}${pt(cx + r * Math.cos(a), cy + r * Math.sin(a))}`);
        }
        return `<path fill="none" stroke="${color}" stroke-width="${strokeWidth.toFixed(2)}" stroke-linecap="round" stroke-linejoin="round"${opacityAttr(opacity)} d="${pts.join('')}"/>`;
    }

    // --- Continuous eye morphs: each starts on Nook's exact 4px arch at morph = 0 ---

    // Scissor morph: the arch splits at its crown and crosses into a bold ×.
    function eyeMorphX({
        morph = 1, cx = 16, cy = 16.9, size = 3.0, angle = 0,
        strokeWidth = 3.3, color, opacity = 1,
        archGazeX = 0, archLift = 0,
    } = {}) {
        if (opacity <= .01) return '';
        const m = clamp(morph, 0, 1);
        const arch = archPoints(archGazeX, archLift);
        const a1 = arch.slice(0, 4);
        const a2 = arch.slice(3);
        const rad = angle * Math.PI / 180;
        const cos = Math.cos(rad);
        const sin = Math.sin(rad);
        const rot = (dx, dy) => [cx + dx * cos - dy * sin, cy + dx * sin + dy * cos];
        const line = (p, q) => [p, lerpPt(p, q, 1 / 3), lerpPt(p, q, 2 / 3), q];
        const t1 = line(rot(-size, size), rot(size, -size));
        const t2 = line(rot(-size, -size), rot(size, size));
        const c1 = a1.map((p, i) => lerpPt(p, t1[i], m));
        const c2 = a2.map((p, i) => lerpPt(p, t2[i], m));
        const sw = lerp(4, strokeWidth, m);
        return `<path fill="none" stroke="${color}" stroke-width="${sw.toFixed(2)}" stroke-linecap="round"${opacityAttr(opacity)} `
            + `d="M${fmtPt(c1[0])}C${fmtPt(c1[1])} ${fmtPt(c1[2])} ${fmtPt(c1[3])}`
            + `M${fmtPt(c2[0])}C${fmtPt(c2[1])} ${fmtPt(c2[2])} ${fmtPt(c2[3])}"/>`;
    }

    // Arc morph: the 180deg arch curls into a full O ring (sweepDeg 360), a spinning loader arc,
    // or unzips symmetrically into a crescent grin.
    function eyeMorphArc({
        morph = 1, cx = 16, cy = 16.8, rx = 3.2, ry = 3.2,
        startDeg = 90, sweepDeg = 360, strokeWidth = 3.35,
        color, opacity = 1, archGazeX = 0, archLift = 0,
    } = {}) {
        if (opacity <= .01) return '';
        const m = clamp(morph, 0, 1);
        const { acx, acy, ar } = archBaseRef(archGazeX, archLift);
        const x = lerp(acx, cx, m);
        const y = lerp(acy, cy, m);
        const rX = Math.max(.08, lerp(ar, rx, m));
        const rY = Math.max(.08, lerp(ar, ry, m));
        const st = lerp(180, startDeg, m);
        const swp = clamp(lerp(180, sweepDeg, m), 2, 360);
        const sw = lerp(4, strokeWidth, m);
        const half = swp * .5;
        const at = deg => {
            const a = deg * Math.PI / 180;
            return pt(x + rX * Math.cos(a), y + rY * Math.sin(a));
        };
        const rStr = `${rX.toFixed(2)} ${rY.toFixed(2)}`;
        return `<path fill="none" stroke="${color}" stroke-width="${sw.toFixed(2)}" stroke-linecap="round"${opacityAttr(opacity)} `
            + `d="M${at(st)}A${rStr} 0 0 1 ${at(st + half)}A${rStr} 0 0 1 ${at(st + swp)}"/>`;
    }

    // Check morph: the arch crown dips into a checkmark valley while the right end whips upward.
    function eyeMorphCheck({
        morph = 1, cx = 16.4, cy = 15.9, scale = 1, angle = 0,
        strokeWidth = 3.5, color, opacity = 1,
        archGazeX = 0, archLift = 0,
    } = {}) {
        if (opacity <= .01) return '';
        const m = clamp(morph, 0, 1);
        const [q0, q1, q2] = checkPoints(cx, cy, scale, angle);
        const cPts = [
            q0, lerpPt(q0, q1, 1 / 3), lerpPt(q0, q1, 2 / 3),
            q1,
            lerpPt(q1, q2, 1 / 3), lerpPt(q1, q2, 2 / 3), q2,
        ];
        const p = archPoints(archGazeX, archLift).map((point, i) => lerpPt(point, cPts[i], m));
        const sw = lerp(4, strokeWidth, m);
        return `<path fill="none" stroke="${color}" stroke-width="${sw.toFixed(2)}" stroke-linecap="round" stroke-linejoin="round"${opacityAttr(opacity)} `
            + `d="M${fmtPt(p[0])}C${fmtPt(p[1])} ${fmtPt(p[2])} ${fmtPt(p[3])}C${fmtPt(p[4])} ${fmtPt(p[5])} ${fmtPt(p[6])}"/>`;
    }

    // Signal morph: the arch splits into 3 chunky ascending bars (morph), can fold them straight
    // into a bold checkmark (checkMorph), or cut a knockout slash across them (slash).
    function eyeMorphSignal({
        morph = 1, checkMorph = 0, cx = 16, cy = 16.6, bars = [1, 1, 1],
        strokeWidth = 2.85, color, halo = null, slash = 0, opacity = 1,
        checkCx = 16.4, checkCy = 15.9, checkScale = 1, checkAngle = 0,
    } = {}) {
        if (opacity <= .01) return '';
        const m = clamp(morph, 0, 1);
        const cm = clamp(checkMorph, 0, 1);
        const k60 = .357266;
        const arcSeg = (aDeg, bDeg) => {
            const a = aDeg * Math.PI / 180;
            const b = bDeg * Math.PI / 180;
            const dir = b > a ? 1 : -1;
            const p0 = [16 + 4 * Math.cos(a), 19 + 4 * Math.sin(a)];
            const p3 = [16 + 4 * Math.cos(b), 19 + 4 * Math.sin(b)];
            const p1 = [p0[0] - dir * 4 * k60 * Math.sin(a), p0[1] + dir * 4 * k60 * Math.cos(a)];
            const p2 = [p3[0] + dir * 4 * k60 * Math.sin(b), p3[1] - dir * 4 * k60 * Math.cos(b)];
            return [p0, p1, p2, p3];
        };
        const archSegs = [arcSeg(180, 240), arcSeg(240, 300), arcSeg(360, 300)];
        const xs = [-3.65, 0, 3.65];
        const maxH = [1.4, 3.3, 5.2];
        const baseY = cy + 2.55;
        const lineSeg = (p0, p3) => [p0, lerpPt(p0, p3, 1 / 3), lerpPt(p0, p3, 2 / 3), p3];

        let checkSegs = null;
        if (cm > .001) {
            const [q0, q1, q2] = checkPoints(checkCx, checkCy, checkScale, checkAngle);
            const qm = lerpPt(q1, q2, .5);
            checkSegs = [lineSeg(q1, q0), lineSeg(q1, qm), lineSeg(qm, q2)];
        }

        const sw = lerp(lerp(4, strokeWidth, m), 3.5, cm);
        let inner = '';
        for (let i = 0; i < 3; i++) {
            const lvl = clamp(bars[i] ?? 0, 0, 1.25);
            const h = Math.max(.18, maxH[i] * Math.max(.16, lvl));
            const barSeg = lineSeg([cx + xs[i], baseY], [cx + xs[i], baseY - h]);
            let cur = archSegs[i].map((p, j) => lerpPt(p, barSeg[j], m));
            if (checkSegs) {
                cur = cur.map((p, j) => lerpPt(p, checkSegs[i][j], cm));
            }
            const targetOp = lvl < .08 ? .25 : clamp(.28 + .72 * lvl, .25, 1);
            const segOp = lerp(lerp(1, targetOp, m), 1, cm);
            const bOp = segOp < .99 ? ` opacity="${segOp.toFixed(3)}"` : '';
            inner += `<path fill="none" stroke="${color}" stroke-width="${sw.toFixed(2)}" stroke-linecap="round"${bOp} `
                + `d="M${fmtPt(cur[0])}C${fmtPt(cur[1])} ${fmtPt(cur[2])} ${fmtPt(cur[3])}"/>`;
        }
        if (slash > .02) {
            inner += slashMarkup({
                from: [cx - 4.35, cy - 3.3], to: [cx + 4.35, cy + 3.55], progress: clamp(slash, 0, 1),
                width: strokeWidth, haloWidth: strokeWidth + 1.9, color, halo,
            });
        }
        return `<g${opacityAttr(opacity)}>${inner}</g>`;
    }

    // Padlock morph: the arch tightens into the shackle of the app's lock icon while the body grows
    // out from under its feet; `locked` (0..1) clicks it shut. The proportions come from the XDS
    // icon-lock-locked-fill and icon-lock-unlocked-fill: shackle r 4 centred 0.5 above a 17 x 14.5
    // body with r 5 corners, a slot 5 wide when shut and 4.5 tall when open, and an open arch that
    // stops about 40deg short. Scaled to fit under a raised brow, with the shackle thickened to
    // Nook's weight; opening also lifts it a little so the click has somewhere to fall.
    const PADLOCK = { r: 2.11, sw: 2.4, cy: 13.16, leg: .26, open: .5, openEnd: 322, bw: 8.95, bh: 7.63, br: 2.63, keyOpen: .66, keyShut: .79, keyW: 1.25 };

    // Where the padlock's parts sit, in Nook-local units before its own squash and turn. The arch
    // rises and slims on the morph's own easing, so its top moves one way and never overshoots
    // where it settles; the body's top follows the arch's feet up.
    function padlockGeom({ morph = 1, locked = 1, cx = 16, lift = 0, shackleDrop = 0 } = {}) {
        const m = clamp(morph, 0, 1);
        const lk = clamp(locked, 0, 1);
        const openRise = (1 - lk) * PADLOCK.open - shackleDrop;
        const bodyTop = lerp(19.4, PADLOCK.cy + PADLOCK.leg - lift, m);
        return {
            m, lk, openRise, bodyTop,
            shCx: lerp(16, cx, m),
            shCy: lerp(19, PADLOCK.cy - lift - openRise, m),
            r: lerp(4, PADLOCK.r, m),
            sw: lerp(4, PADLOCK.sw, m),
            pivotY: bodyTop + PADLOCK.bh * .5,
        };
    }

    // The y of the shackle's top edge after the padlock's squash and turn.
    function padlockTop({ angle = 0, scaleY = 1, ...state } = {}) {
        const g = padlockGeom(state);
        const cy = g.pivotY + (g.shCy - g.pivotY) * scaleY * Math.cos(angle * Math.PI / 180);
        return cy - (g.r + g.sw / 2) * scaleY;
    }

    // How far the brow (inner edge at y = 11 - brow) must lift for the padlock's shackle to clear
    // it by 0.6, given the same state as eyeMorphPadlock. A clip adds this to its brow, so its brow
    // keys are expression on top. A soft max, faded in over the first third of the morph, keeps
    // the brow from kinking where the need starts.
    function padlockBrowLift(state) {
        const x = 11.6 - padlockTop(state);
        return (x + Math.sqrt(x * x + .36)) * .5 * EASING.smooth(clamp((state.morph ?? 1) / .3, 0, 1));
    }

    function eyeMorphPadlock({
        morph = 1, locked = 1, cx = 16, lift = 0, shackleDrop = 0, angle = 0,
        scaleX = 1, scaleY = 1, color, bgColor, opacity = 1,
    } = {}) {
        if (opacity <= .01) return '';
        const { m, lk, openRise, bodyTop, shCx, shCy, r, sw, pivotY } = padlockGeom({ morph, locked, cx, lift, shackleDrop });

        // The left leg always reaches into the body. Open, the arch's right end stops short so it
        // clears the body; shutting closes the arch, then seats the right leg.
        const sink = 1.4;
        const leftLen = m * (PADLOCK.leg + sink + openRise);
        const close = clamp(lk / .4, 0, 1);
        const seat = clamp((lk - .4) / .6, 0, 1);
        const endDeg = lerp(360, lerp(PADLOCK.openEnd, 360, close), m);
        const rightLen = m * seat * (PADLOCK.leg + sink);
        const at = deg => pt(shCx + r * Math.cos(deg * Math.PI / 180), shCy + r * Math.sin(deg * Math.PI / 180));
        const rStr = `${r.toFixed(2)} ${r.toFixed(2)}`;
        let d = (leftLen > .04 ? `M${pt(shCx - r, shCy + leftLen)}L` : 'M') + pt(shCx - r, shCy)
            + `A${rStr} 0 0 1 ${at((180 + endDeg) / 2)}A${rStr} 0 0 1 ${at(endDeg)}`;
        if (rightLen > .04) d += `L${pt(shCx + r, shCy + rightLen)}`;
        let inner = `<path fill="none" stroke="${color}" stroke-width="${sw.toFixed(2)}" stroke-linecap="round" stroke-linejoin="round" d="${d}"/>`;

        // The body grows linearly across morph .15..1, so its bottom edge only moves up toward where
        // it settles and never dips onto the cheek's curl on the way.
        const bu = clamp((m - .15) / .85, 0, 1);
        if (bu > .02) {
            const bw = lerp(2 * r + sw * .6, PADLOCK.bw, bu);
            const bh = lerp(.8, PADLOCK.bh, bu);
            const br = Math.min(PADLOCK.br, bh * .45, bw * .45);
            inner += `<rect x="${(shCx - bw / 2).toFixed(2)}" y="${bodyTop.toFixed(2)}" width="${bw.toFixed(2)}" height="${bh.toFixed(2)}" rx="${br.toFixed(2)}" fill="${color}"/>`;
            // The icons' slot: upright while open, turning flat as the lock shuts.
            const ku = clamp((bu - .45) / .55, 0, 1);
            if (ku > .05) {
                const ky = bodyTop + bh * lerp(.52, .48, lk);
                const half = lerp(PADLOCK.keyOpen, PADLOCK.keyShut, lk) * ku;
                const dx = Math.sin(lk * Math.PI / 2) * half;
                const dy = Math.cos(lk * Math.PI / 2) * half;
                inner += `<path fill="none" stroke="${bgColor}" stroke-width="${(PADLOCK.keyW * ku).toFixed(2)}" stroke-linecap="round" d="M${pt(shCx - dx, ky - dy)}L${pt(shCx + dx, ky + dy)}"/>`;
            }
        }
        const trAttr = angle || scaleX !== 1 || scaleY !== 1
            ? ` transform="translate(${shCx.toFixed(2)} ${pivotY.toFixed(2)}) rotate(${angle.toFixed(2)}) scale(${scaleX.toFixed(3)} ${scaleY.toFixed(3)}) translate(${(-shCx).toFixed(2)} ${(-pivotY).toFixed(2)})"`
            : '';
        return `<g${trAttr}${opacityAttr(opacity)}>${inner}</g>`;
    }

    // Eye-off morph: the arch opens downward into a chunky almond eye with a pupil, then a bold
    // diagonal knockout slash sweeps top-left -> bottom-right.
    function eyeMorphEyeOff({
        morph = 1, slash = 1, cx = 15.6, cy = 16.25, rx = 4.65, ry = 3.20,
        pupilX = 0, pupilY = 0, archGazeX = 0, archLift = 0,
        strokeWidth = 2.45, slashWidth = 2.45, color, halo = null, opacity = 1,
    } = {}) {
        if (opacity <= .01) return '';
        const m = clamp(morph, 0, 1);
        const sl = clamp(slash, 0, 1);
        const { acx: aCx, acy: aBy, ar: halfW } = archBaseRef(archGazeX, archLift);
        const aLx = aCx - halfW;
        const aRx = aCx + halfW;
        const aPx = aCx + .24 * archGazeX;
        const aPy = aBy - 4;
        const aLS = aPx - aLx;
        const aRS = aRx - aPx;

        // Upper lid from the arch, and once opening, the lower lid back to the start.
        const lid = sign => [
            [lerp(aLx, cx - rx + .34 * rx, m), lerp(aBy - 4 * KAPPA, cy + sign * .62 * ry, m)],
            [lerp(aPx - aLS * KAPPA, cx - .46 * rx, m), lerp(aPy, cy + sign * ry, m)],
            [lerp(aPx, cx, m), lerp(aPy, cy + sign * ry, m)],
            [lerp(aPx + aRS * KAPPA, cx + .46 * rx, m), lerp(aPy, cy + sign * ry, m)],
            [lerp(aRx, cx + rx - .34 * rx, m), lerp(aBy - 4 * KAPPA, cy + sign * .62 * ry, m)],
        ];
        const lx = lerp(aLx, cx - rx, m);
        const rxEnd = lerp(aRx, cx + rx, m);
        const midY = lerp(aBy, cy, m);
        const [u1, u2, uP, u3, u4] = lid(-1);
        let eyeD = `M${pt(lx, midY)}C${fmtPt(u1)} ${fmtPt(u2)} ${fmtPt(uP)}`
            + `C${fmtPt(u3)} ${fmtPt(u4)} ${pt(rxEnd, midY)}`;
        if (m > .01) {
            const [b1, b2, bP, b3, b4] = lid(1);
            eyeD += `C${fmtPt(b4)} ${fmtPt(b3)} ${fmtPt(bP)}`
                + `C${fmtPt(b2)} ${fmtPt(b1)} ${pt(lx, midY)}Z`;
        }

        const sw = lerp(4.0, strokeWidth, m);
        let inner = `<path fill="none" stroke="${color}" stroke-width="${sw.toFixed(2)}" stroke-linecap="round" stroke-linejoin="round" d="${eyeD}"/>`;
        const pU = clamp((m - .38) / .62, 0, 1);
        if (pU > .05) {
            inner += `<circle cx="${(cx + pupilX * pU).toFixed(2)}" cy="${(cy + pupilY * pU).toFixed(2)}" r="${(1.25 * pU).toFixed(2)}" fill="${color}"/>`;
        }
        if (sl > .02) {
            inner += slashMarkup({
                from: [cx - 3.70, cy - 3.55], to: [cx + 3.70, cy + 3.55], progress: sl,
                width: slashWidth, haloWidth: slashWidth + 1.75, color, halo,
            });
        }
        return `<g${opacityAttr(opacity)}>${inner}</g>`;
    }

    return {
        archCurve, archShape, strokedEye, eyeArchPath, archEyeMarkup,
        eyeXMarkup, eyeRingMarkup, eyeCheckMarkup, eyeSpiralMarkup,
        eyeMorphX, eyeMorphArc, eyeMorphCheck, eyeMorphSignal, eyeMorphPadlock, padlockBrowLift, eyeMorphEyeOff,
    };
});
