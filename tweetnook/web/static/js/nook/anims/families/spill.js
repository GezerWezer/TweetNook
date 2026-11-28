'use strict';
// The paper-spill family: a click pops archive sheets out of Nook's slot and Nook gathers them
// back. Members share the click burst, the sheet drawing, the shocked ring eye and the cubic
// paths the sheets fly along.
(function (root, factory) {
    const node = typeof module !== 'undefined' && module.exports;
    const rig = node ? require('../../rig.js') : root.NookRig;
    rig.defineFamily('spill', factory(rig), root, node && module);
})(typeof globalThis !== 'undefined' ? globalThis : this, function (rig) {
    // Action lines on the outer sky flanks, finishing before any sheet clears the slot.
    const CLICK_BURST = rig.burstLines({ cx: 17.5, cy: 10.2, r0: 3.6, r1: 6.4, angles: [-74, -48, 48, 74] });

    // A point on the cubic Bezier p0..p3 at t.
    function cubicPt(p0, p1, p2, p3, t) {
        const u = 1 - t;
        const u2 = u * u;
        const t2 = t * t;
        const w0 = u2 * u;
        const w1 = 3 * u2 * t;
        const w2 = 3 * u * t2;
        const w3 = t2 * t;
        return [
            w0 * p0[0] + w1 * p1[0] + w2 * p2[0] + w3 * p3[0],
            w0 * p0[1] + w1 * p1[1] + w2 * p2[1] + w3 * p3[1],
        ];
    }

    // An archive sheet: the post icon, in accent for the hero sheet, with a background halo so
    // it reads against Nook's strokes.
    function paperMarkup({ cx, cy, size, sx, sy, angle, accent = false, opacity }, colors) {
        return rig.xdsIcon('post', {
            cx, cy, size, scaleX: sx, scaleY: sy, angle,
            color: accent ? colors.accent : colors.text, opacity,
            halo: colors.bg, haloWidth: 1.35,
        });
    }

    // The shocked O-eye from a [morph, cx, cy, rx, ry, archGazeX, archLift] track row: a full
    // ring at morph 1, unfolding into the arch at morph 0.
    function ringEyeMarkup([morph, cx, cy, rx, ry, archGazeX, archLift], colors) {
        return rig.eyeMorphArc({
            morph, cx, cy, rx, ry, startDeg: 90, sweepDeg: 360, strokeWidth: 3.25,
            color: colors.accent, archGazeX, archLift,
        });
    }

    return { CLICK_BURST, cubicPt, paperMarkup, ringEyeMarkup };
});
