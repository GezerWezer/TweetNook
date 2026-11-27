'use strict';
// The official-archive import family: the archive .zip that Nook carries, unpacks and files.
// importing-upload tosses it to TOSS_APEX above the frame, and importing-receive or
// importing-corrupt drops it back from that same point, so the flight is one unbroken arc.
(function (root, factory) {
    const node = typeof module !== 'undefined' && module.exports;
    const rig = node ? require('../../rig.js') : root.NookRig;
    rig.defineFamily('importing', factory(rig), root, node && module);
})(typeof globalThis !== 'undefined' ? globalThis : this, function (rig) {
    const ZIP_SCALE = 0.4;
    // On screen the 19-unit rounded square stands 7.6 tall.
    const ZIP_H = 7.6;

    // The left and right halves of rig.XDS_ICONS.zip's outer and inner contours, cut in the
    // straight runs of its top and bottom rims (x 9.9..14.1), so each half can be redrawn with
    // its own zipper edge.
    const LEFT_OUTER = 'H9.9q-1.65-.01-2.71.06c-.73.06-1.36.18-1.96.48a5 5 0 0 0-2.19 2.19'
        + 'c-.3.59-.42 1.23-.48 1.97q-.08 1.05-.06 2.7v4.2q-.01 1.65.06 2.71c.06.73.18 1.36.48 1.96'
        + 'a5 5 0 0 0 2.19 2.19c.59.3 1.23.42 1.97.48q1.05.08 2.7.06';
    const LEFT_INNER_ARC = 'c-1.14 0-1.93 0-2.55-.05-.6-.05-.95-.14-1.22-.28a3 3 0 0 1-1.3-1.31'
        + 'c-.14-.26-.23-.61-.28-1.21-.05-.62-.05-1.41-.05-2.55V9.9c0-1.14 0-1.93.05-2.55'
        + 'a3 3 0 0 1 .28-1.22 3 3 0 0 1 1.31-1.3c.26-.14.61-.23 1.21-.28.62-.05 1.41-.05 2.55-.05';
    const RIGHT_OUTER = 'H14.1q1.65-.02 2.7.06c.74.06 1.38.18 1.97.48a5 5 0 0 1 2.19 2.19'
        + 'c.3.6.42 1.23.48 1.96q.08 1.06.06 2.71v4.2q.02 1.65-.06 2.7a5 5 0 0 1-.48 1.97'
        + 'a5 5 0 0 1-2.19 2.19c-.6.3-1.23.42-1.96.48q-1.06.08-2.71.06';
    const RIGHT_INNER_ARC = 'c1.14 0 1.93 0 2.55-.05.6-.05.95-.14 1.21-.28a3 3 0 0 0 1.31-1.3'
        + 'c.14-.27.23-.62.28-1.22.05-.62.05-1.41.05-2.55V9.9c0-1.14 0-1.93-.05-2.55'
        + 'a3 3 0 0 0-.28-1.21 3 3 0 0 0-1.3-1.31 3 3 0 0 0-1.22-.28c-.62-.05-1.41-.05-2.55-.05';

    // The two halves of a parted or broken zip. Each is a C of the icon's frame with a thin
    // zipper tape hanging from its top rim down the split, three teeth jutting from the tape
    // into the gap, and the icon's single hollow left open below the teeth. `w` (0..1) eases
    // the tape and teeth from where the closed icon draws them (w = 0 matches the icon at the
    // seam) to their parted spacing. botOverlap is how far each half's bottom rim reaches past
    // the centre: a parted zip's halves overlap there, so the bottom rim reads as one hinge;
    // a broken zip's stop just short of it. Both backings draw before both accent paths, so
    // neither half's halo covers the other's rim where they overlap.
    function splitHalvesMarkup(w, botOverlap, trL, trR, colors) {
        const n = v => v.toFixed(2);
        const { lerp } = rig;
        const botL = 12 + botOverlap;
        const botR = 12 - botOverlap;

        // Left half: tape from spL back to the hollow's edge at inL, teeth out to tpL. The
        // teeth keep the icon's 2-unit pitch and shrink toward their tips as the zip parts.
        const inL = 10.15;
        const spL = lerp(10.35, 10.45, w);
        const tpL = 11.78;
        const topL = lerp(11.75, spL, w);
        const l1Top = lerp(6.0, 6.85, w), l1Bot = lerp(8.0, 8.45, w);
        const l2Top = lerp(10.0, 10.65, w), l2Bot = lerp(12.0, 12.25, w);
        const l3Top = lerp(14.0, 14.45, w), l3Bot = lerp(16.0, 16.05, w);

        // Right half: the icon's other three teeth, a step higher than the left's.
        const inR = 13.85;
        const spR = lerp(13.65, 13.55, w);
        const tpR = 12.22;
        const topR = lerp(12.25, spR, w);
        const r1Top = lerp(4.5, 5.75, w), r1Bot = lerp(6.0, 7.35, w);
        const r2Top = lerp(8.0, 9.55, w), r2Bot = lerp(10.0, 11.15, w);
        const r3Top = lerp(12.0, 13.35, w), r3Bot = lerp(14.0, 14.95, w);

        const leftZipEdge = `H${n(tpL)}V${n(l3Top)}H${n(spL)}V${n(l2Bot)}H${n(tpL)}V${n(l2Top)}`
            + `H${n(spL)}V${n(l1Bot)}H${n(tpL)}V${n(l1Top)}H${n(spL)}V4.5H${n(topL)}Z`;
        const leftBack = `M${n(topL)} 2.5${LEFT_OUTER}H${n(botL)}V${n(l3Bot + 0.05)}${leftZipEdge}`;
        const leftAcc = `M${n(topL)} 2.5${LEFT_OUTER}H${n(botL)}V19.5H9.9${LEFT_INNER_ARC}H${n(inL)}V${n(l3Bot)}${leftZipEdge}`;

        const rightZipEdge = `H${n(tpR)}V${n(r3Top)}H${n(spR)}V${n(r2Bot)}H${n(tpR)}V${n(r2Top)}`
            + `H${n(spR)}V${n(r1Bot)}H${n(tpR)}V${n(r1Top)}H${n(spR)}V4.5H${n(topR)}Z`;
        const rightBack = `M${n(topR)} 2.5${RIGHT_OUTER}H${n(botR)}V${n(r3Bot + 0.05)}${rightZipEdge}`;
        const rightAcc = `M${n(topR)} 2.5${RIGHT_OUTER}H${n(botR)}V19.5H14.1${RIGHT_INNER_ARC}H${n(inR)}V${n(r3Bot)}${rightZipEdge}`;

        return `<g transform="${trL}"><path fill="${colors.bg}" stroke="${colors.bg}" stroke-width="2.8" stroke-linejoin="round" d="${leftBack}"/></g>`
            + `<g transform="${trR}"><path fill="${colors.bg}" stroke="${colors.bg}" stroke-width="2.8" stroke-linejoin="round" d="${rightBack}"/></g>`
            + `<g transform="${trL}"><path fill="${colors.accent}" stroke="${colors.accent}" stroke-width="0.6" stroke-linejoin="round" d="${leftAcc}"/></g>`
            + `<g transform="${trR}"><path fill="${colors.accent}" stroke="${colors.accent}" stroke-width="0.6" stroke-linejoin="round" d="${rightAcc}"/></g>`;
    }

    // The archive .zip is the app's own zip-file icon (the one on the setup page's file row),
    // its 24-unit artwork (rig.XDS_ICONS.zip) scaled so the 19-unit rounded square stands 7.6
    // tall. A background-colour backing and halo separate it from Nook's strokes, and a thin
    // accent stroke thickens it just enough to keep the teeth distinct at 78px.
    // `open` (0..1) parts it down the zipper: the halves swing apart about the bottom centre,
    // hinged there, with the teeth on their inside edges. `crack` breaks it into the same two
    // halves and gives each its own offset and turn about that pivot (artwork units).
    function zipMarkup({ cx, cy, angle = 0, sx = 1, sy = 1, open = 0, crack = null, opacity = 1 }, colors) {
        if (opacity <= 0.01 || sx <= 0.02 || sy <= 0.02) return '';
        const n = v => v.toFixed(2);
        let inner;
        if (crack) {
            const trs = crack.map(h => `translate(${n(h.dx)} ${n(h.dy)}) rotate(${n(h.rot)} 12 20.5)`);
            inner = splitHalvesMarkup(1, -0.15, trs[0], trs[1], colors);
        } else if (open > 0.005) {
            const u = Math.min(1, open);
            const a = 12 * u;
            const w = Math.min(1, u / 0.22);
            inner = splitHalvesMarkup(w, 0.25 * u, `rotate(${n(-a)} 12 20.5)`, `rotate(${n(a)} 12 20.5)`, colors);
        } else {
            inner = `<rect x="2.5" y="2.5" width="19" height="19" rx="5" fill="${colors.bg}" stroke="${colors.bg}" stroke-width="2.8"/>`
                + `<path fill="${colors.accent}" stroke="${colors.accent}" stroke-width="0.6" stroke-linejoin="round" d="${rig.XDS_ICONS.zip.d}"/>`;
        }
        const tr = `translate(${n(cx)} ${n(cy)})` + (angle ? ` rotate(${n(angle)})` : '')
            + ` scale(${(ZIP_SCALE * sx).toFixed(3)} ${(ZIP_SCALE * sy).toFixed(3)}) translate(-12 -12)`;
        const op = opacity < 1 ? ` opacity="${Math.min(1, opacity).toFixed(3)}"` : '';
        return `<g transform="${tr}"${op}>${inner}</g>`;
    }

    // [x, y, angle]: where the upload's toss peaks, upside down.
    const TOSS_APEX = [21.2, -10, 180];

    // The zip falls from the apex for FALL_MS, matching the upload's quick rise.
    const FALL_MS = 360;

    // The zip falling from the apex, accelerating from rest and finishing its tumble, u (0..1)
    // of the way onto `end`, where it rests at contact.
    const fallingZip = (end, u) => ({
        cx: rig.lerp(TOSS_APEX[0], end.cx, u),
        cy: rig.lerp(TOSS_APEX[1], end.cy, u * u),
        angle: rig.lerp(TOSS_APEX[2], 360 + end.angle, u),
    });

    // A rig.splineTrack that repeats every `period` ms: the cycle's rows are laid out three
    // times so the slopes at p = 0 and p = period come from the same neighbours, and the value
    // and velocity match across the wrap. `rows[0]` is the pose at p = 0; .vel0 is the velocity
    // there (units per ms), for an intro or outro track to join or leave the loop at speed.
    function periodicSpline(period, rows) {
        const inner = rows.filter(([t]) => t > 0 && t < period);
        const base = rows[0].slice(2);
        const fn = rig.splineTrack([
            ...inner.map(([t, m, ...v]) => [t - period, m, ...v]),
            [0, rows[0][1], ...base],
            ...inner,
            [period, rows[0][1], ...base],
            ...inner.map(([t, m, ...v]) => [t + period, m, ...v]),
        ]);
        const p0 = fn(0), ahead = fn(0.5), behind = fn(-0.5);
        const out = p => fn(((p % period) + period) % period);
        out.base = p0;
        out.vel0 = p0.map((_, i) => ahead[i] - behind[i]);
        return out;
    }

    // Ticks and thud rays placed so their round caps stay clear of the zip's halo (the zip is
    // 7.6 wide plus a 1.1 halo each side, 13 across its corners while it tumbles; an action line
    // is 1.7 thick), so the accent strokes never merge into the accent zip. The thud fans up and
    // out, above the ear tab that fills the space left of the zip at bar height: each ray starts
    // where it has cleared the zip's side.
    const clearTicks = end => [
        [end.cx - 8.2, end.cy - 6.6, end.cx - 7.6, end.cy - 4.6],
        [end.cx + 8.2, end.cy - 6.2, end.cx + 7.6, end.cy - 4.2],
    ];
    const ZIP_CLEAR = 5.85;
    const clearThud = (cx, cy) => [-64, -46, 46, 64].map(deg => {
        const a = deg * Math.PI / 180;
        const r0 = ZIP_CLEAR / Math.abs(Math.sin(a));
        const r1 = r0 + 1.8;
        return [cx + Math.sin(a) * r0, cy - Math.cos(a) * r0, cx + Math.sin(a) * r1, cy - Math.cos(a) * r1];
    });

    return {
        ZIP_SCALE, ZIP_H, zipMarkup, TOSS_APEX, FALL_MS, fallingZip, periodicSpline, clearTicks, clearThud,
    };
});
