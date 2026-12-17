'use strict';

// NookPilotDraw draws a Pilot (pilot.js) and its props on a canvas.
//
// The folder and the eye are sampled into points rather than taken from the rig's SVG paths: the
// lower edge has to whip, the folder has to round into the spinner's ring, and the eye has to
// become a ring, all blended by any amount at any moment. At rest the points lie on the rig's icon.
//
// The desktop themes draw Nook's body in their own artwork instead, from the same points
// (pilot-skins.js).
(function (root, factory) {
    const node = typeof module !== 'undefined' && module.exports;
    const rig = node ? require('./rig.js') : root.NookRig;
    const pilot = node ? require('./pilot.js') : root.NookPilot;
    if (node) module.exports = factory(rig, pilot);
    else root.NookPilotDraw = factory(rig, pilot);
})(typeof globalThis !== 'undefined' ? globalThis : this, function ({ clamp, lerp, smoothstep, SPINNER_METRICS: RING }, { HALF_U, TRAIL }) {
    const TAU = Math.PI * 2;
    const STROKE = 4;

    // --- Folder outline ---

    // Points per segment, foot to curl: left wall, ear corner, ear top, ear slope, top bar,
    // top-right corner, right wall, curl.
    const COUNTS = [12, 8, 4, 4, 6, 8, 8, 20];

    function folderPoints({ ear, earShift, brow, cheek, smile, foot }) {
        const footY = 25 - foot;
        const rear = 6 - .65 * ear;
        const tip = [clamp(12 + .25 * ear + earShift, 8.6, 14.6), 6 - 1.15 * ear];
        const topY = 9 - brow, curlY = 19 - cheek;
        const angle = clamp(130 + smile, 80, 172) * Math.PI / 180;
        // The rig's fillet between the left wall and the ear top, tangent to both.
        const ex = tip[0] - 6, ey = tip[1] - rear, len = Math.hypot(ex, ey);
        const ux = ex / len, uy = ey / len, half = (1 - uy) / ux;
        const r = clamp(Math.min(3, len * .92 * half, Math.max(.5, footY - rear - .5) * half), .2, 3);
        const t = r / half;
        const cy = rear + t, end = [6 + t * ux, rear + t * uy];
        const a1 = Math.atan2(end[1] - cy, end[0] - 6 - r) + (end[1] > cy ? 0 : TAU);
        const segments = [
            u => [6, lerp(footY, cy, u)],
            u => { const a = lerp(Math.PI, a1, u); return [6 + r + r * Math.cos(a), cy + r * Math.sin(a)]; },
            u => [lerp(end[0], tip[0], u), lerp(end[1], tip[1], u)],
            u => [lerp(tip[0], 15, u), lerp(tip[1], topY, u)],
            u => [lerp(15, 23, u), topY],
            u => { const a = lerp(-Math.PI / 2, 0, u); return [23 + 3 * Math.cos(a), topY + 3 + 3 * Math.sin(a)]; },
            u => [26, lerp(topY + 3, curlY, u)],
            u => { const a = angle * u; return [20 + 6 * Math.cos(a), curlY + 6 * Math.sin(a)]; },
        ];
        const points = [segments[0](0)];
        segments.forEach((at, i) => { for (let k = 1; k <= COUNTS[i]; k++) points.push(at(k / COUNTS[i])); });
        return points;
    }

    const REST = { ear: 0, earShift: 0, brow: 0, cheek: 0, smile: 0, foot: 0 };
    // How far along an outline each of its points sits, from 0 to 1.
    function distances(points) {
        const sum = [0];
        for (let i = 1; i < points.length; i++) sum.push(sum[i - 1] + Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]));
        return sum.map(v => v / sum[sum.length - 1]);
    }
    // Along the resting outline, which spaces the points evenly on the ring.
    const ALONG = distances(folderPoints(REST));

    // The curl sits just under the eye, so a grin stops short of it and lifts the eye a little.
    const cheekOf = v => (v > 0 ? 1.4 * Math.tanh(v / 1.4) : Math.max(v, -4));

    // The pose as one of the rig's faces.
    function faceOf({ ear, earShift, brow, cheek, smile, foot }) {
        return { ear, earShift, brow, cheek: cheekOf(cheek), smile: Math.min(smile, 22), footLift: foot };
    }

    const outline = pose => bend(folderPoints({ ...pose, cheek: cheekOf(pose.cheek), smile: Math.min(pose.smile, 22) }), ALONG, pose);

    // Lets the lower edge of a folder outline trail, and rounds it into the ring. `along` is how far
    // along the outline each point sits.
    function bend(points, along, pose) {
        const ball = clamp(pose.ball, 0, 1);
        let turned = 0, raw = 0;
        return points.map(([x, y], i) => {
            // Everything below the brow trails sideways, more the lower it is. The free leg does
            // most of it: the curl has the eye beside it.
            const low = Math.max(0, (y - 10) / 15);
            x += pose.swish * low * low * (1 - ball) * lerp(1, .3, smoothstep(8, 18, x));
            if (ball < .001) return [x, y];
            const now = Math.atan2(y - 16, x - 16);
            if (!i) turned = now < 0 ? now + TAU : now;
            else { let d = now - raw; if (d < -Math.PI) d += TAU; if (d > Math.PI) d -= TAU; turned += d; }
            raw = now;
            const a = lerp(turned, lerp(RING.arcStartRad, RING.arcEndRad, along[i]), ball);
            const r = lerp(Math.hypot(x - 16, y - 16), RING.r, ball);
            return [16 + r * Math.cos(a), 16 + r * Math.sin(a)];
        });
    }

    // --- Eye ---

    const EYE_POINTS = 48;

    // The rig's resting arch, plus how open it is. Startled, both its feet run on down and round
    // until they meet under it as a ring. Rolled up, it is the ring spinner's dot. `ink` sets the
    // arch out for a heavier stroke.
    function eyePoints(pose, blink, ink = 0) {
        const lift = pose.lift + .7 * Math.max(0, cheekOf(pose.cheek));
        const rise = lerp(pose.rise, .5, blink);
        const cx = 16 + clamp(pose.gazeX, -1.7, 1.7);
        const base = 19 - lift - (rise < 4 ? .28 * (4 - rise) : -.1 * (rise - 4)) - ink;
        const half = 4 * (1 - .105 * Math.min(2.4, Math.abs(pose.gazeX))) * clamp(1 - .035 * (rise - 4), .88, 1.12) * pose.wide + ink;
        const round = clamp(pose.round, 0, 1.1), ball = clamp(pose.ball, 0, 1);
        const lid = 1 - .85 * blink, mid = 16.8 - clamp(lift, -.6, 1.2);
        const sweep = Math.PI * (1 + Math.min(1, round)), arch = 1 - Math.min(1, round);
        const rx = lerp(half, 3, round), ry = lerp(rise, 3.3 * lid, round);
        // Up first, clear of the curl, then closed.
        const cy = lerp(base, mid, 1 - arch * arch);
        const out = [];
        for (let i = 0; i <= EYE_POINTS; i++) {
            const u = i / EYE_POINTS, a = 1.5 * Math.PI + sweep * (u - .5);
            let x = cx + rx * Math.cos(a) + .24 * arch * pose.gazeX * Math.sin(Math.PI * u);
            let y = cy + ry * Math.sin(a) + arch * pose.slant * (2 * u - 1);
            if (ball) {
                x = lerp(x, RING.dotX, ball);
                y = lerp(y, RING.dotY, ball);
            }
            out.push([x, y]);
        }
        return { points: out, width: lerp(STROKE, 2.9, Math.min(1, round)) };
    }

    // --- Canvas helpers ---

    function trace(ctx, points) {
        ctx.beginPath();
        points.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
        // A subpath that never moves draws nothing, even with round caps.
        const [a] = points, b = points[points.length - 1];
        if (Math.hypot(a[0] - b[0], a[1] - b[1]) < .02) ctx.lineTo(a[0] + .02, a[1]);
    }

    function place(ctx, S, x, y, rot, sx = 1, sy = sx) {
        ctx.translate(x, y);
        ctx.rotate(rot);
        ctx.scale(S * sx, S * sy);
    }

    function scoped(ctx, fn) { ctx.save(); fn(); ctx.restore(); }

    // Hides what has gone below Nook's brow, so things sink into the folder at full size. Only
    // once a prop is over the pocket: on its way there it can pass beside Nook.
    function clipAbovePocket(ctx, pilot, progress) {
        if (progress < .55) return;
        const mouth = pilot.spot([18.5, 9 - pilot.pose.brow]).y;
        ctx.beginPath();
        ctx.rect(-1e4, -1e4, 2e4, 1e4 + mouth);
        ctx.clip();
    }

    // --- Nook ---

    // How the body is turned and stretched in its own 32-unit tile, as a matrix.
    function stance({ pose, rot, turn }) {
        const sy = 1 + pose.stretch, sx = 1 / Math.sqrt(sy);
        const sink = clamp(pose.grounded, 0, 1) * HALF_U * (1 - sy);
        const cos = Math.cos(rot + turn), sin = Math.sin(rot + turn);
        const a = cos * sx, b = sin * sx, c = -sin * sy, d = cos * sy;
        return [a, b, c, d, 16 - sin * sink - 16 * (a + c), 16 + cos * sink - 16 * (b + d)];
    }

    // `skinned`: something else draws the body, so this only clears the space for it.
    function drawNook(ctx, pilot, colors, skinned) {
        const { pose, scale: S } = pilot;
        const c = pilot.centre();
        const body = outline(pose);
        const eye = eyePoints(pose, pilot.blink || 0);
        scoped(ctx, () => {
            place(ctx, S, c.x, c.y, 0);
            ctx.translate(-16, -16);
            ctx.transform(...stance(pilot));
            ctx.lineCap = ctx.lineJoin = 'round';
            trace(ctx, body);
            // Rubs out the props behind Nook, so the folder shows the page under the canvas. A fill
            // would carry a patch of one background over the others.
            ctx.globalCompositeOperation = 'destination-out';
            ctx.fill();
            ctx.globalCompositeOperation = 'source-over';
            if (skinned) return;
            ctx.strokeStyle = colors.text;
            ctx.lineWidth = STROKE;
            ctx.stroke();
            trace(ctx, eye.points);
            ctx.strokeStyle = colors.accent;
            ctx.lineWidth = eye.width;
            ctx.stroke();
        });
    }

    // --- Props ---

    function drawTicks(ctx, pilot, colors) {
        ctx.lineCap = 'round';
        ctx.strokeStyle = colors.accent;
        for (const t of pilot.ticks) {
            if (t.age <= 0) continue;
            const u = t.age / t.life;
            const head = 1 - (1 - u) ** 2.4, tail = smoothstep(.12, 1, u);
            if (head - tail < .03) continue;
            ctx.lineWidth = 1.7 * pilot.scale * (1 - .5 * u);
            ctx.beginPath();
            ctx.moveTo(t.x + t.dx * t.reach * tail, t.y + t.dy * t.reach * tail);
            ctx.lineTo(t.x + t.dx * t.reach * head, t.y + t.dy * t.reach * head);
            ctx.stroke();
        }
    }

    // The dashed line paper planes leave behind them.
    function drawTrail(ctx, pilot, colors) {
        ctx.lineCap = 'round';
        ctx.strokeStyle = colors.accent;
        const t = pilot.trail;
        // Numbered once, so a dash stays put while older ones drop off the end.
        t.forEach((k, i) => { k.n = k.n ?? (i ? t[i - 1].n + 1 : 0); });
        for (let i = 0; i < t.length - 1; i++) {
            if (t[i].n % 4) continue;
            const fresh = 1 - t[i].age / TRAIL;
            ctx.globalAlpha = fresh;
            ctx.lineWidth = 1.5 * pilot.scale * (.4 + .6 * fresh);
            ctx.beginPath();
            ctx.moveTo(t[i].x, t[i].y);
            for (const k of t.slice(i + 1, i + 3)) ctx.lineTo(k.x, k.y);
            ctx.stroke();
        }
        ctx.globalAlpha = 1;
    }

    function drawRope(ctx, pilot, colors) {
        const { rope, scale: S } = pilot;
        if (!rope || rope.stage === 'aim') return;
        const a = pilot.spot([18.5, 10]), b = rope.tip;
        const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
        const nx = -(b.y - a.y) / len, ny = (b.x - a.x) / len;
        const waves = clamp(len / 60, 1, 4), amp = rope.wave * Math.min(1, len / 60);
        ctx.lineCap = ctx.lineJoin = 'round';
        ctx.strokeStyle = colors.accent;
        ctx.lineWidth = 1.7 * S;
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        for (let i = 1; i <= 40; i++) {
            const u = i / 40, w = amp * Math.sin(u * Math.PI) * Math.sin(u * waves * TAU - pilot.time * 15);
            ctx.lineTo(lerp(a.x, b.x, u) + nx * w, lerp(a.y, b.y, u) + ny * w);
        }
        ctx.stroke();
        // A paperclip for a hook, bent end first.
        scoped(ctx, () => {
            place(ctx, S, b.x, b.y, Math.atan2(b.y - a.y, b.x - a.x) + Math.PI / 2);
            const path = new Path2D('M-2.6 1.5V-3A2.6 2.6 0 0 1 2.6 -3V3.4A1.7 1.7 0 0 1 -.8 3.4V-1.6');
            ctx.strokeStyle = colors.bg;
            ctx.lineWidth = 3.6;
            ctx.stroke(path);
            ctx.strokeStyle = colors.text;
            ctx.lineWidth = 1.6;
            ctx.stroke(path);
        });
    }

    // One page as three panels, each lerping from its part of the flat sheet to its part of the
    // dart (nose to +x): far wing, near wing, keel.
    const PANELS = [
        { flat: [[7, -8.5], [-7, -8.5], [-7, 0], [7, 0]], dart: [[21, -1], [-15, -8], [-11, 0], [21, -1]], tint: .16 },
        { flat: [[7, 0], [-7, 0], [-7, 8.5], [7, 8.5]], dart: [[21, -1], [-11, 0], [-8, 6.5], [21, -1]], tint: .42 },
        { flat: [[7, 0], [-7, 0], [-7, 8.5], [7, 8.5]], dart: [[21, -1], [-19, 1.5], [-11, 3], [21, -1]], tint: 0 },
    ];

    function drawSheet(ctx, pilot, colors) {
        const { sheet } = pilot;
        if (!sheet || !sheet.at) return;
        scoped(ctx, () => {
            if (sheet.stage === 'stow') clipAbovePocket(ctx, pilot, sheet.clock / sheet.duration);
            const face = sheet.face ?? 1, flip = (face < 0 ? -1 : 1) * Math.max(.12, Math.abs(face));
            place(ctx, pilot.scale * (sheet.size ?? 1), sheet.at.x, sheet.at.y, sheet.at.rot || 0, flip, 1);
            ctx.lineJoin = ctx.lineCap = 'round';
            ctx.strokeStyle = colors.text;
            const f = sheet.fold;
            // Folded, the panels are narrow enough for a pixel outline to fill.
            ctx.lineWidth = lerp(1.7, colors.crease ?? 1.7, f);
            for (const { flat, dart, tint } of PANELS) {
                trace(ctx, flat.map((p, i) => [lerp(p[0], dart[i][0], f), lerp(p[1], dart[i][1], f)]));
                ctx.closePath();
                ctx.fillStyle = colors.tint(tint * f);
                ctx.fill();
                ctx.stroke();
            }
            if (f < .5) drawLines(ctx, colors, 1 - 2 * f);
        });
    }

    function drawLines(ctx, colors, alpha) {
        ctx.globalAlpha = alpha;
        ctx.strokeStyle = colors.accent;
        ctx.lineWidth = 1.7;
        for (const [y, w] of [[-4.4, 6], [4.2, 3]]) {
            ctx.beginPath();
            ctx.moveTo(-3.6, y);
            ctx.lineTo(-3.6 + w, y);
            ctx.stroke();
        }
        ctx.globalAlpha = 1;
    }

    const HEM = [-1, -.62, -.21, .21, .62, 1];
    const RIBS = 32;

    // The canopy is a strip of cloth either side of a line from hem to crown. Full of air that line
    // is straight and the outline a dome; empty, it bends wherever the cloth lies.
    function canopyFrame(pilot) {
        const { chute, scale: S } = pilot, { nodes } = chute, last = nodes.length - 1;
        const ledge = pilot.world.ledge(), limp = chute.stage !== 'open';
        // Smoothed rather than run through every point, which buckle a little as it collapses.
        const beyond = (a, b) => ({ x: 2 * a.x - b.x, y: 2 * a.y - b.y });
        const line = [beyond(nodes[0], nodes[1]), ...nodes, beyond(nodes[last], nodes[last - 1])];
        const mid = f => {
            const i = Math.min(last - 1, Math.floor(f)), u = f - i, v = 1 - u;
            const w = [v * v * v / 6, (3 * u * u * u - 6 * u * u + 4) / 6, (3 * v * v * v - 6 * v * v + 4) / 6, u * u * u / 6];
            const at = k => w.reduce((sum, part, n) => sum + part * line[i + n][k], 0);
            return { x: at('x'), y: at('y'), left: lerp(nodes[i].left, nodes[i + 1].left, u) };
        };
        // The wider the cloth, the less sharply it can turn without folding over itself.
        const reach = clamp(chute.w.v / 7, .35, 2.4);
        return (u, s) => {
            const f = clamp(s, 0, 1) * last, c = mid(f), a = mid(Math.max(0, f - reach)), b = mid(Math.min(last, f + reach));
            const len = Math.hypot(b.x - a.x, b.y - a.y);
            const nx = len > .01 ? -(b.y - a.y) / len : 1, ny = len > .01 ? (b.x - a.x) / len : 0;
            let w = chute.w.v * Math.sqrt(Math.max(0, 1 - s * s));
            // Bunches up to fit through its pocket.
            if (Number.isFinite(c.left)) w = Math.min(w, 2.2 + .3 * c.left / S);
            const x = c.x + nx * u * w * S;
            let y = c.y + ny * u * w * S;
            // Only where the middle of it lies on the ledge: a corner of the hem would snag on the lip.
            if (limp && c.x > ledge.left && c.x < ledge.right && c.y < ledge.y) y = Math.min(y, ledge.y);
            return [x, y];
        };
    }

    function drawChute(ctx, pilot, colors) {
        const { chute, scale: S } = pilot;
        if (!chute || !chute.nodes) return;
        const at = canopyFrame(pilot), hem = chute.nodes[0];
        const mouth = pilot.pocket(), gather = chute.stage === 'haul' ? smoothstep(0, .06, chute.clock) : 0;
        if (hem.left > 0) {
            ctx.strokeStyle = colors.text;
            ctx.lineCap = 'round';
            ctx.lineWidth = 1.05 * S;
            for (const [u, hook] of [[-.96, [7, 9]], [-.4, [11, 7]], [.4, [21, 9]], [.96, [25.5, 11]]]) {
                const on = pilot.spot(hook), to = { x: lerp(on.x, mouth.x, gather), y: lerp(on.y, mouth.y, gather) };
                const [x, y] = at(u, 0);
                // Whatever length the canopy is not using hangs as a sag.
                const slack = chute.stage === 'drop' ? Math.max(0, 25 * S - Math.hypot(x - to.x, y - to.y)) : 0;
                ctx.beginPath();
                ctx.moveTo(x, y);
                ctx.quadraticCurveTo((x + to.x) / 2, (y + to.y) / 2 + .5 * slack * smoothstep(0, .12, chute.clock), to.x, to.y);
                ctx.stroke();
            }
        }
        ctx.lineJoin = 'round';
        ctx.lineWidth = .5 * S;
        // Only what is still outside the folder.
        const length = chute.h.v * S, gone = chute.stage === 'haul' ? clamp((chute.fed - chute.slack) / length, 0, 1) : 0;
        const ribs = Array.from({ length: RIBS + 1 }, (_, i) => lerp(gone, 1, Math.sin(i / RIBS * Math.PI / 2)));
        for (let i = 0; i < HEM.length - 1; i++) {
            const dip = .16 + .05 * Math.sin(pilot.time * 5 + i * 1.7);
            const a = HEM[i], b = HEM[i + 1];
            ctx.beginPath();
            ribs.forEach((s, k) => ctx[k ? 'lineTo' : 'moveTo'](...at(a, s)));
            ribs.slice().reverse().forEach(s => ctx.lineTo(...at(b, s)));
            ctx.quadraticCurveTo(...at((a + b) / 2, gone || dip), ...at(a, gone));
            ctx.closePath();
            ctx.fillStyle = i % 2 ? colors.tint(.3) : colors.accent;
            ctx.strokeStyle = ctx.fillStyle;
            ctx.fill();
            ctx.stroke();
        }
    }

    // --- Whole picture ---

    // Colours come from the host's theme: bg, text and accent, plus tint(k), accent mixed into bg. A
    // skin can add `crease`, the paper plane's line width.
    function palette(bg, text, accent, mix) {
        return { bg, text, accent, tint: k => mix(bg, accent, k) };
    }

    // Each prop and the circles that cover it, `spots`, as [x, y, radius]. The ones that stay put on
    // the window are `still`; the rest move with Nook.
    const PROPS = {
        trail: { draw: drawTrail, still: true, spots: ({ trail, scale: S }) => (trail.length > 1 ? trail.map(k => [k.x, k.y, 2 * S]) : []) },
        rope: {
            draw: drawRope,
            spots(pilot) {
                const { rope, scale: S } = pilot;
                if (!rope || rope.stage === 'aim') return [];
                const hand = pilot.pocket(), r = Math.abs(rope.wave) + 8 * S;
                return [[hand.x, hand.y, r], [rope.tip.x, rope.tip.y, r]];
            },
        },
        sheet: {
            draw: drawSheet,
            spots: ({ sheet, scale: S }) => (sheet?.at ? [[sheet.at.x, sheet.at.y, 24 * S * Math.max(1, sheet.size ?? 1)]] : []),
        },
        chute: {
            draw: drawChute,
            spots(pilot) {
                const { chute, scale: S } = pilot, c = pilot.centre();
                if (!chute?.nodes) return [];
                return [[c.x, c.y, 16 * S], ...chute.nodes.map(node => [node.x, node.y, (chute.w.v + 4) * S])];
            },
        },
        ticks: { draw: drawTicks, still: true, spots: ({ ticks, scale: S }) => ticks.filter(t => t.age > 0).map(t => [t.x, t.y, t.reach + 2 * S]) },
    };

    // `skin` (pilot-skins.js) draws the body, and may draw the props its own way.
    function draw(ctx, pilot, colors, skin) {
        const prop = item => (skin?.prop ? skin.prop(ctx, pilot, colors, item) : item.draw(ctx, pilot, colors));
        for (const name of ['trail', 'rope', 'sheet', 'chute']) prop(PROPS[name]);
        drawNook(ctx, pilot, colors, Boolean(skin));
        prop(PROPS.ticks);
    }

    return { draw, palette, outline, eyePoints, bend, distances, faceOf, stance, PROPS };
});
