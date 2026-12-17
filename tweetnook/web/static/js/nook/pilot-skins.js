'use strict';

// NookPilotSkins draws a Pilot (pilot.js) in the desktop themes' own artwork, so Nook looks the same
// in the hand as in its spot: pixel sprites in Windows 95 and Steam Green, glass in Frutiger Aero.
//
// Safari's canvas can't use the glass filter, so the body is an SVG above the canvas, painted and
// lit by the theme's stylesheet like the page's own Nook. The props stay on the canvas under it.
(function (root, factory) {
    if (typeof module !== 'undefined' && module.exports) {
        module.exports = factory(require('./rig.js'), require('./pilot-draw.js'), require('./pixel.js'), require('./pixel-layers.js'));
    } else root.NookPilotSkins = factory(root.NookRig, root.NookPilotDraw, root.NookPixel, root.NookPixelLayers);
})(typeof globalThis !== 'undefined' ? globalThis : this, function (rig, pilotDraw, NookPixel, NookPixelLayers) {
    const SVG_NS = 'http://www.w3.org/2000/svg';
    const ROLLED = .985;    // near enough to a ball for the sprites' steady ring
    const MARGIN = 16;      // cells round the tile, for a Nook that hangs, swings and stretches
    const PLEAT = .25;      // cloth and paper tinted more than this get the sprites' second shade

    const { outline, eyePoints, bend, distances, faceOf, stance } = pilotDraw;
    const project = ([a, b, c, d, e, f]) => ([x, y]) => [a * x + c * y + e, b * x + d * y + f];

    // --- Bodies, in the 32-unit tile ---

    // Turned here rather than by a transform, so the light stays overhead while Nook tumbles.
    function glass(pilot) {
        const at = project(stance(pilot)), eye = eyePoints(pilot.pose, pilot.blink || 0);
        const path = points => 'M' + points.map(([x, y]) => `${x.toFixed(2)} ${y.toFixed(2)}`).join('L');
        const stroke = (paint, width, d, more = '') => `<path fill="none" stroke="var(${paint})" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"${more} d="${d}"/>`;
        const lids = eye.points.map(at);
        const ys = lids.map(p => p[1]);
        // The eye's gradient spans its resting place, so it is drawn there and moved into place.
        const drop = (Math.min(...ys) + Math.max(...ys)) / 2 - 17;
        return stroke('--nook-ink', 4, path(outline(pilot.pose).map(at)))
            + stroke('--nook-accent', eye.width.toFixed(2), path(lids.map(([x, y]) => [x, y - drop])), ` transform="translate(0 ${drop.toFixed(2)})"`);
    }

    // Splits the sprite's long straight walls, which have to curve once they trail or roll up.
    function divide(points) {
        const out = [points[0]];
        for (let i = 1; i < points.length; i++) {
            const [x0, y0] = points[i - 1], [x1, y1] = points[i];
            const parts = Math.ceil(Math.hypot(x1 - x0, y1 - y0) / 1.5) || 1;
            for (let k = 1; k <= parts; k++) out.push([rig.lerp(x0, x1, k / parts), rig.lerp(y0, y1, k / parts)]);
        }
        return out;
    }

    function pixels(pilot, sprites) {
        const { pose } = pilot, matrix = stance(pilot);
        if (pose.ball > ROLLED) return NookPixel.ball(sprites, rig, matrix);
        const face = faceOf(pose), points = divide(NookPixel.folderPoints(face, rig));
        const eye = eyePoints(pose, pilot.blink || 0, NookPixel.INK * (1 - rig.clamp(pose.ball, 0, 1)));
        const details = pose.ball < .02 ? NookPixel.details(face, sprites, rig) : '';
        return NookPixel.ribbon(bend(points, distances(points), pose), sprites.shell, matrix, { details, margin: MARGIN })
            + NookPixel.ribbon(eye.points, sprites.eye, matrix, { width: eye.width, margin: MARGIN });
    }

    // --- Props on the sprites' grid ---

    function pixelProps(doc) {
        const canvas = doc.createElement('canvas'), cells = canvas.getContext('2d', { willReadFrequently: true });
        const known = new Map();
        // Themes can write a colour in any CSS notation.
        function rgb(color) {
            if (!known.has(color)) {
                cells.resetTransform();
                cells.fillStyle = color;
                cells.fillRect(0, 0, 1, 1);
                known.set(color, [...cells.getImageData(0, 0, 1, 1).data].slice(0, 3));
            }
            return known.get(color);
        }
        const { ROLES } = NookPixelLayers;
        const inks = { ...ROLES, crease: .5, tint: k => (k < PLEAT ? ROLES.bg : ROLES.shade) };

        return (ctx, pilot, colors, { draw, spots, still }, sprites) => {
            const covers = spots(pilot);
            if (!covers.length) return;
            const cell = pilot.scale / 2, seen = pilot.world.bounds();
            // A prop that moves with Nook shares its grid, or its edges would crawl.
            const c = still ? { x: 0, y: 0 } : pilot.centre();
            const from = (low, k, axis) => Math.floor((Math.max(low, Math.min(...covers.map(s => s[k] - s[2]))) - c[axis]) / cell);
            const to = (high, k, axis) => Math.ceil((Math.min(high, Math.max(...covers.map(s => s[k] + s[2]))) - c[axis]) / cell);
            const left = from(seen.left, 0, 'x'), top = from(seen.top, 1, 'y');
            const width = to(seen.right, 0, 'x') - left, height = to(seen.bottom, 1, 'y') - top;
            if (width < 1 || height < 1) return;
            // In steps, since every resize makes the browser allocate the canvas again.
            if (canvas.width < width) canvas.width = Math.ceil(width / 128) * 128;
            if (canvas.height < height) canvas.height = Math.ceil(height / 128) * 128;
            cells.resetTransform();
            cells.clearRect(0, 0, width, height);
            const x = c.x + left * cell, y = c.y + top * cell;
            cells.setTransform(1 / cell, 0, 0, 1 / cell, -x / cell, -y / cell);
            cells.save();
            draw(cells, pilot, inks);
            cells.restore();
            NookPixelLayers.stamp(cells, width, height, sprites, colors.bg, rgb);
            ctx.imageSmoothingEnabled = false;
            ctx.drawImage(canvas, 0, 0, width, height, x, y, width * cell, height * cell);
        };
    }

    // --- The layer ---

    function create(doc) {
        const make = (name, parent, attrs = {}) => {
            const el = doc.createElementNS(SVG_NS, name);
            for (const key of Object.keys(attrs)) el.setAttribute(key, attrs[key]);
            parent?.append(el);
            return el;
        };
        const el = make('svg', null, { class: 'nook-flight', 'aria-hidden': 'true' });
        const body = make('g', el, { class: 'nook-pose' });
        // Holds the colours the stylesheet gives props, which the canvas can't look up itself.
        const probe = make('g', el, { class: 'nook-props' });
        make('path', probe);
        let sprites = null, props = null;

        return {
            el,

            // `next`: the theme's sprites, or null for glass.
            wear(next) {
                sprites = next;
                props ||= next && pixelProps(doc);
                this.prop = next ? (ctx, pilot, colors, item) => props(ctx, pilot, colors, item, sprites) : null;
            },

            propColors(style) {
                return { text: style(probe, '--nook-ink'), accent: style(probe, '--nook-accent') };
            },

            // `at`: the tile's top left corner on screen and the size of a unit. `clip`: the part of the
            // window Nook shows in, or null for all of it.
            show(pilot, at, clip) {
                body.innerHTML = sprites ? `<g shape-rendering="crispEdges">${pixels(pilot, sprites)}</g>` : glass(pilot);
                body.setAttribute('transform', `translate(${at.x.toFixed(2)} ${at.y.toFixed(2)}) scale(${at.unit.toFixed(4)})`);
                el.style.clipPath = clip ? `inset(${clip.map(v => `${v}px`).join(' ')})` : '';
            },
        };
    }

    return { create, glass, pixels };
});
