'use strict';

// Nook's clips draw eyes and props as SVG fragments. Sample their geometry
// synchronously so a moving prop, its halo and the handoff to another clip
// all land on the same frame as the folder.
(function (root, factory) {
    if (typeof module !== 'undefined' && module.exports) module.exports = factory();
    else root.NookPixelLayers = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
    // Encode the three roles in separate channels. This keeps even a dark
    // blue accent distinct from the outline when sampling an antialiased edge.
    // White is a second cloth or paper shade, which no blend of two roles gives.
    const ROLES = { accent: 'rgb(255,0,0)', text: 'rgb(0,255,0)', bg: 'rgb(0,0,255)', shade: 'rgb(255,255,255)' };

    function draw(ctx, node, colors, Path) {
        const tag = node.localName;
        if (tag === 'defs') return;
        const attr = name => node.getAttribute(name);
        const num = name => Number(attr(name));
        ctx.save();
        const tr = node.transform?.baseVal.consolidate()?.matrix;
        if (tr) ctx.transform(tr.a, tr.b, tr.c, tr.d, tr.e, tr.f);
        if (node.hasAttribute('opacity')) ctx.globalAlpha *= num('opacity');
        if (tag === 'g' || tag === 'svg') {
            // Thread companions have their own 32-unit tile above the main one.
            if (tag === 'svg') {
                const tile = new Path();
                tile.roundRect(0, 0, 32, 32, Number(node.querySelector('clipPath rect')?.getAttribute('rx') || 0));
                ctx.clip(tile);
            }
            for (const child of node.children) draw(ctx, child, colors, Path);
        } else {
            const path = new Path(attr('d') || '');
            if (tag === 'rect') path.roundRect(num('x'), num('y'), num('width'), num('height'), num('rx'));
            if (tag === 'circle') path.arc(num('cx'), num('cy'), num('r'), 0, 2 * Math.PI);
            if (tag === 'ellipse') path.ellipse(num('cx'), num('cy'), num('rx'), num('ry'), 0, 0, 2 * Math.PI);
            // Record the authored fade in the channel intensity as well, so
            // coverage at an edge can be separated from a dimming prop.
            const v = Math.round(255 * ctx.globalAlpha);
            const ink = value => value === colors.bg ? 'rgb(0,0,' + v + ')'
                : value === colors.text ? 'rgb(0,' + v + ',0)' : 'rgb(' + v + ',0,0)';
            const fill = attr('fill') !== 'none';
            const behind = attr('paint-order') === 'stroke';
            ctx.fillStyle = ink(attr('fill'));
            if (fill && !behind) ctx.fill(path);
            if (attr('stroke') && attr('stroke') !== 'none') {
                ctx.strokeStyle = ink(attr('stroke'));
                ctx.lineWidth = num('stroke-width') || 1;
                ctx.lineCap = attr('stroke-linecap') || 'butt';
                ctx.lineJoin = attr('stroke-linejoin') || 'miter';
                ctx.stroke(path);
            }
            if (fill && behind) ctx.fill(path);
        }
        ctx.restore();
    }

    // A full outline would swallow the thin strokes of a key or a music
    // note. Give them a lit edge and reserve the dark rim for wider shapes.
    // Returns the inks, and a cell's ink number plus how faded it is.
    function shade(data, width, height, palette, bg, expression) {
        const stride = width + 4;
        const mask = new Uint8Array(stride * (height + 4));
        const alpha = new Uint8Array(mask.length);
        for (let y = 0, j = 0; y < height; y++) {
            let i = (y + 2) * stride + 2;
            for (let x = 0; x < width; x++, i++, j += 4) {
                if (!data[j + 3]) continue;
                const r = data[j], g = data[j + 1], b = data[j + 2];
                const strength = Math.max(r, g, b);
                if (strength < 16 || data[j + 3] < strength * .45) continue;
                mask[i] = Math.min(r, g, b) > .7 * strength ? 4 : b > Math.max(r, g) ? 3 : g > r ? 2 : 1;
                alpha[i] = Math.round(strength / 32);
            }
        }
        const paints = [...palette.eye, ...palette.shell, bg, palette.shell[4]];
        function paint(i) {
            const role = mask[i];
            if (role === 4) return alpha[i] * paints.length + 13;
            if (!role || role === 3) {
                if (!expression) {
                    for (const j of [i - 1, i + 1, i - stride, i + stride]) {
                        if (mask[j] === 1 || mask[j] === 2) return alpha[j] * paints.length + (mask[j] - 1) * 6;
                    }
                }
                return role ? alpha[i] * paints.length + 12 : -1;
            }
            const base = alpha[i] * paints.length + (role - 1) * 6;
            const lit = mask[i - 1] !== role || mask[i - stride] !== role;
            const dark = mask[i + 1] !== role || mask[i + stride] !== role;
            if (expression) {
                if (lit && dark) return base + 1;
                if (lit || dark) return base;
                if (mask[i - stride - 1] !== role) return base + 5;
                if (mask[i - 2] !== role || mask[i - 2 * stride] !== role) return base + 4;
                if (mask[i + 2] !== role || mask[i + 2 * stride] !== role) return base + 2;
            } else {
                if (lit && !dark) return base + 4;
                if (dark && !lit) return base + 2;
            }
            return base + 3;
        }
        return { paints, at: (x, y) => paint((y + 2) * stride + 2 + x) };
    }

    function sprite(data, width, height, left, top, palette, bg, expression) {
        const { paints, at } = shade(data, width, height, palette, bg, expression);
        const paths = new Map();
        for (let y = 0; y < height; y++) {
            for (let x = 0; x < width;) {
                const a = x, k = at(x++, y);
                if (k < 0) continue;
                while (x < width && at(x, y) === k) x++;
                paths.set(k, (paths.get(k) || '') + `M${a - left} ${y - top}h${x - a}v1H${a - left}Z`);
            }
        }
        if (!paths.size) return '';
        let out = '<g shape-rendering="crispEdges" transform="scale(.5)">';
        for (const [key, d] of paths) {
            const level = Math.floor(key / paints.length);
            const opacity = level === 8 ? '' : ` opacity="${(level / 8).toFixed(2)}"`;
            out += `<path fill="${paints[key % paints.length]}"${opacity} d="${d}"/>`;
        }
        return out + '</g>';
    }

    function create(doc) {
        const Path = doc.defaultView?.Path2D;
        const canvas = doc.createElement?.('canvas');
        const ctx = canvas?.getContext?.('2d', { willReadFrequently: true });
        if (!ctx || !Path) return markup => markup;
        const source = doc.createElementNS('http://www.w3.org/2000/svg', 'g');
        return (markup, colors, palette, { behind = 0, ahead = 0, sky = 0, expression = false, matrix } = {}) => {
            const left = 2 * behind, top = 2 * sky;
            const width = 64 + left + 2 * ahead, height = 64 + top;
            if (canvas.width < width) canvas.width = width;
            if (canvas.height < height) canvas.height = height;
            ctx.resetTransform();
            ctx.clearRect(0, 0, width, height);
            ctx.setTransform(2, 0, 0, 2, left, top);
            if (matrix) ctx.transform(...matrix);
            if (expression) {
                // Leave a pixel of air between the heavier eye and the curl.
                ctx.translate(16, 16.5);
                ctx.scale(.94, .94);
                ctx.translate(-16, -17);
            }
            source.innerHTML = markup;
            for (const el of source.children) draw(ctx, el, colors, Path);
            return sprite(ctx.getImageData(0, 0, width, height).data, width, height, left, top, palette, colors.bg, expression);
        };
    }

    // The same for a canvas drawn in ROLES colours, painted over in place. `rgb` reads a CSS colour.
    function stamp(ctx, width, height, palette, bg, rgb) {
        const image = ctx.getImageData(0, 0, width, height), { data } = image;
        const { paints, at } = shade(data.slice(), width, height, palette, bg, false);
        const inks = paints.map(rgb);
        for (let y = 0, j = 0; y < height; y++) {
            for (let x = 0; x < width; x++, j += 4) {
                const k = at(x, y);
                data[j + 3] = k < 0 ? 0 : Math.floor(k / paints.length) / 8 * 255;
                if (k >= 0) data.set(inks[k % paints.length], j);
            }
        }
        ctx.putImageData(image, 0, 0);
    }

    return { create, stamp, ROLES };
});
