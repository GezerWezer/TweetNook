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
    const ZIP_CRACK = 'L12.9 -12L12.9 2L10.8 6.4L13.3 10.2L10.9 14.6L12.7 18.6L12.2 36';

    // The archive .zip is the app's own zip-file icon (the one on the setup page's file row),
    // its 24-unit artwork (rig.XDS_ICONS.zip) scaled so the 19-unit rounded square stands 7.6
    // tall. A background-colour backing and halo separate it from Nook's strokes, and a thin
    // accent stroke thickens it just enough to keep the teeth distinct at 78px.
    // `open` (0..1) parts it down the zipper column: the two halves are clipped copies of the
    // same icon that swing apart about the bottom centre. `crack` instead clips it along a
    // jagged line through the teeth, and gives each half its own offset and turn about the same
    // pivot (artwork units).
    function zipMarkup({ cx, cy, angle = 0, sx = 1, sy = 1, open = 0, crack = null, opacity = 1 }, colors, uid) {
        if (opacity <= 0.01 || sx <= 0.02 || sy <= 0.02) return '';
        const n = v => v.toFixed(2);
        const piece = `<rect x="2.5" y="2.5" width="19" height="19" rx="5" fill="${colors.bg}" stroke="${colors.bg}" stroke-width="2.8"/>`
            + `<path fill="${colors.accent}" stroke="${colors.accent}" stroke-width="0.6" stroke-linejoin="round" d="${rig.XDS_ICONS.zip.d}"/>`;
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

    const THUD_ANGLES = [-104, -78, 78, 104];

    // [x, y, angle]: where the upload's toss peaks, upside down.
    const TOSS_APEX = [21.2, -10, 180];

    // The catches' tracks were keyed for a slower drop. The first contactT ms of them play in
    // FALL_MS, matching the upload's quick rise, and everything after the catch keeps its timing.
    const FALL_MS = 360;
    function fallClock(contactT) {
        const shift = contactT - FALL_MS;
        return {
            shift,
            warp: t => (t < FALL_MS ? t * contactT / FALL_MS : t + shift),
            unwarp: t => (t < contactT ? t * FALL_MS / contactT : t - shift),
        };
    }

    // The zip falling from the apex, accelerating from rest and finishing its tumble, u (0..1)
    // of the way onto `end`, where it rests at contact.
    const fallingZip = (end, u) => ({
        cx: rig.lerp(TOSS_APEX[0], end.cx, u),
        cy: rig.lerp(TOSS_APEX[1], end.cy, u * u),
        angle: rig.lerp(TOSS_APEX[2], 360 + end.angle, u),
    });

    // Two quick ticks either side of where the zip lands at `end`, clear of the zip itself.
    const landingTicks = end => [
        [end.cx - 5.6, end.cy - 5.6, end.cx - 4.7, end.cy - 3.8],
        [end.cx + 5.6, end.cy - 5.2, end.cx + 4.7, end.cy - 3.4],
    ];

    return {
        ZIP_SCALE, ZIP_H, ZIP_CRACK, zipMarkup, THUD_ANGLES, TOSS_APEX, fallClock, fallingZip, landingTicks,
    };
});
