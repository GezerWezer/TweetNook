'use strict';

// Draw the folder and eye on Nook's 32-unit grid. The player still owns timing,
// blends, props and body transforms, including the eye morphs drawn by a clip.
(function (root, factory) {
    if (typeof module !== 'undefined' && module.exports) module.exports = factory();
    else root.NookPixel = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
    // Outline, deep shade, shade, face, lit edge, glint.
    const gold = ['#251b21', '#ae5320', '#f09328', '#ffcf43', '#fff59d', '#ffffff'];
    const olive = ['#111b18', '#36412d', '#5e704e', '#94a77c', '#cedfae', '#f5ffdc'];
    const blue = ['#07103b', '#102396', '#1945c2', '#2762eb', '#76caff', '#ffffff'];
    const amber = ['#28230c', '#b2721b', '#eaa72b', '#ffdd53', '#fff48f', '#ffffff'];

    const windows = { shell: gold, eye: blue };
    const steam = { shell: olive, eye: amber };

    function palette(theme) {
        if (theme === 'windows-95') return windows;
        if (theme === 'steam-green') return steam;
        return null;
    }

    // Two cells per pose unit leave room for a bevel around the four-unit
    // strokes. The extra quarter-unit of ink keeps the sprite as heavy as the icon.
    const size = 64, center = (size - 1) / 2;
    const INK = .25, STROKE = 4;

    // `margin`: cells around the tile, for a Nook that swings and stretches out of it.
    // The padding lets the lighting sample past a lifted tab.
    function sheet(margin = 0) {
        const span = size + 2 * margin, stride = span + 6;
        return { margin, span, stride, cells: new Uint8Array(stride * stride) };
    }

    // Test cell centers against the segment before snapping. Rounding the
    // control points first leaves flat spots on arcs and uneven end caps.
    function stroke({ margin, span, stride, cells }, x0, y0, x1, y1, width = STROKE) {
        const dx = x1 - x0, dy = y1 - y0, radius = width + 2 * INK;
        const lengthSq = dx * dx + dy * dy || 1;
        const first = -margin, last = span - margin - 1;
        const left = Math.max(first, Math.ceil(Math.min(x0, x1) - radius));
        const right = Math.min(last, Math.max(x0, x1) + radius);
        const top = Math.max(first, Math.ceil(Math.min(y0, y1) - radius));
        const bottom = Math.min(last, Math.max(y0, y1) + radius);
        for (let y = top; y <= bottom; y++) {
            const row = (y + margin + 3) * stride + margin + 3;
            for (let x = left; x <= right; x++) {
                const u = x - x0, v = y - y0;
                const t = Math.min(1, Math.max(0, (u * dx + v * dy) / lengthSq));
                if ((u - t * dx) ** 2 + (v - t * dy) ** 2 <= radius ** 2) cells[row + x] = 1;
            }
        }
    }

    function project([a, b, c, d, e, f], x, y) {
        return [a * x + c * y + e, b * x + d * y + f];
    }

    function ribbon(points, colors, matrix, { details = '', width, margin } = {}) {
        const mask = sheet(margin);
        const cell = value => 2 * value - .5;
        if (matrix) {
            points = points.map(([x, y]) => project(matrix, x, y));
            if (details) {
                const [a, b, c, d, e, f] = matrix;
                details = `<g transform="matrix(${a} ${b} ${c} ${d} ${2 * e} ${2 * f})">${details}</g>`;
            }
        }
        for (let i = 1; i < points.length; i++) {
            const [x0, y0] = points[i - 1], [x1, y1] = points[i];
            stroke(mask, cell(x0), cell(y0), cell(x1), cell(y1), width);
        }
        return paint(mask, colors, details);
    }

    function paint({ margin, span, stride, cells: mask }, colors, details = '') {
        const paths = colors.map(() => '');
        function shade(i) {
            if (!mask[i]) return -1;
            if (!mask[i - 1] || !mask[i + 1] || !mask[i - stride] || !mask[i + stride]
                || !mask[i - stride - 1] || !mask[i + stride + 1]
                || !mask[i - stride + 1] || !mask[i + stride - 1]) return 0;
            if (!mask[i - 2 * stride - 2]) return 5;
            if (!mask[i + 2 * stride + 2]) return 1;
            if (!mask[i - 3 * stride] || !mask[i - 3]) return 4;
            if (!mask[i + 3 * stride] || !mask[i + 3]) return 2;
            return 3;
        }
        // Merge horizontal runs so the sprite only needs one path per ink.
        const end = span - margin;
        for (let y = -margin; y < end; y++) {
            const row = (y + margin + 3) * stride + margin + 3;
            for (let x = -margin; x < end;) {
                const a = x, k = shade(row + x++);
                if (k < 0) continue;
                while (x < end && shade(row + x) === k) x++;
                paths[k] += `M${a} ${y}h${x - a}v1H${a}Z`;
            }
        }
        const ink = paths.map((d, i) => d ? `<path fill="${colors[i]}" d="${d}"/>` : '').join('');
        return `<g transform="scale(.5)">${ink}${details}</g>`;
    }

    // Keep the circular edges and their lighting fixed. Only the gap and its
    // rounded ends move, so the rim can't shimmer between sampled angles.
    function ring(colors, metrics, angle, scale = 1) {
        const mask = sheet(), { stride, cells } = mask;
        const r = 2 * metrics.r * scale, radius = STROKE + 2 * INK;
        const mid = angle + metrics.gapMidRad;
        const dx = Math.cos(mid), dy = Math.sin(mid);
        const limit = Math.cos(metrics.arcStartRad - metrics.gapMidRad);
        for (let y = 0; y < size; y++) {
            const row = (y + 3) * stride + 3;
            for (let x = 0; x < size; x++) {
                const u = x - center, v = y - center;
                const d = Math.sqrt(u * u + v * v);
                if (Math.abs(d - r) <= radius && u * dx + v * dy <= d * limit) cells[row + x] = 1;
            }
        }
        for (const end of [metrics.arcStartRad, metrics.arcEndRad]) {
            const x = center + r * Math.cos(angle + end), y = center + r * Math.sin(angle + end);
            stroke(mask, x, y, x, y);
        }
        return paint(mask, colors);
    }

    // The folder's centre line, set out by the extra quarter-unit of ink. The stem and
    // the lowest point of the curl still land on the same baseline.
    function folderPoints(face, rig) {
        const { earRear, earTipX, earTipY, footY, topY, curlY, curlAngle } = rig.folderMetrics(face);
        const { frown = 0 } = face;
        const top = topY - INK;
        const points = [[6 - INK, footY + INK]];
        for (let i = 0; i <= 6; i++) {
            const a = i * Math.PI / 12;
            points.push([8.75 - 3 * Math.cos(a), earRear + 2.75 - 3 * Math.sin(a)]);
        }
        points.push([earTipX, earTipY - .25], [15, top]);
        for (let i = 0; i <= 6; i++) {
            const a = i * Math.PI / 12;
            points.push([23.25 + 3 * Math.sin(a), top + 3 - 3 * Math.cos(a)]);
        }
        for (let i = 0; i <= 24; i++) {
            const u = i / 24, a = (curlAngle + Math.PI / 36) * u;
            points.push([rig.lerp(20 + 6.25 * Math.cos(a), 26.25 - 12.25 * u, frown),
                curlY + rig.lerp(6.25 * Math.sin(a), 6.25 - 2.5 * Math.sin(Math.PI * u), frown)]);
        }
        return points;
    }

    // The vents and lamps on Steam Green's case, in cells.
    function details(face, colors, rig) {
        if (colors === windows) return '';
        const top = Math.round((rig.folderMetrics(face).topY - INK) * 2) - 2;
        return `<path fill="#324029" d="M34 ${top}h2v4h-2z m4 0h2v4h-2z m4 0h2v4h-2z"/>`
            + '<path fill="#ffe365" d="M10 28h3v4h-3zM10 34h3v2h-3z"/>';
    }

    const angleOf = matrix => (matrix ? Math.atan2(matrix[1], matrix[0]) : 0);

    function folder(face, colors, rig, matrix) {
        if (face.spinMorph >= .9995) return ring(colors.shell, rig.SPINNER_METRICS, angleOf(matrix), face.spinScale);
        if (face.spinMorph > .0005) return ribbon(rig.spinnerPoints(face), colors.shell, matrix);
        return ribbon(folderPoints(face, rig), colors.shell, matrix, { details: details(face, colors, rig) });
    }

    // Snap the centre so the dot keeps the same footprint and glint.
    function dot(colors, matrix, cx, cy) {
        const [u, v] = project(matrix, cx, cy);
        const x = Math.round(2 * u - .5), y = Math.round(2 * v - .5);
        const mask = sheet();
        stroke(mask, x, y, x, y);
        return paint(mask, colors.eye);
    }

    function eye({ arch, orbit }, colors, rig, matrix) {
        const { cx, baseY, halfW, rise, slant, peakShift } = orbit ? rig.spinnerEyeShape(orbit) : rig.archShape(arch);
        if (orbit && !halfW) return dot(colors, matrix, cx, baseY);
        const extra = INK * (1 - (orbit?.morph || 0));
        const points = [];
        for (let i = -12; i <= 12; i++) {
            const a = i * Math.PI / 24;
            points.push([cx + (halfW + extra) * Math.sin(a) + peakShift * Math.cos(a),
                baseY - extra - rise * Math.cos(a) + slant * Math.sin(a)]);
        }
        return ribbon(points, colors.eye, matrix);
    }

    // Rolled up in a ball: the ring and the eye in its gap, turned by `matrix`.
    function ball(colors, rig, matrix) {
        const { dotX, dotY } = rig.SPINNER_METRICS;
        return ring(colors.shell, rig.SPINNER_METRICS, angleOf(matrix)) + dot(colors, matrix, dotX, dotY);
    }

    return { palette, folder, eye, ball, folderPoints, details, ribbon, INK };
});
