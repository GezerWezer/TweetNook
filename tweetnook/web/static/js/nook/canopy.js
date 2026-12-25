'use strict';

// NookCanopy is the parachute NookPilot (pilot.js) comes down under. Open, it is a dome Nook swings
// from. After touchdown it is a chain of points that falls over to one side, lies on the ledge or
// hangs off the end of it, and is swallowed back into the folder.
(function (root, factory) {
    const node = typeof module !== 'undefined' && module.exports;
    const rig = node ? require('./rig.js') : root.NookRig;
    if (node) module.exports = factory(rig);
    else root.NookCanopy = factory(rig);
})(typeof globalThis !== 'undefined' ? globalThis : this, function ({ clamp, lerp, smoothstep }) {
    const GRAVITY = 2400;     // everything that falls or jumps, so all of it weighs the same
    const HAUL = 1;      // seconds after touchdown, flopped to one side and hung there, that it starts to go down
    const GULP = .44;    // and how long that takes
    // Off the end of the ledge it has further to fall, drapes, and is drawn back up over the edge.
    const OVER = { haul: 1.14, gulp: .6 };
    const CLOTH = 9;     // points down the middle, hem to crown
    const LIMP = { w: 6.5, len: 26 };   // with no air in it: narrower, and as long as the cloth is
    const LINE_U = 25;   // Nook's mouth to the hem

    const chase = (rate, dt) => 1 - Math.exp(-rate * dt);

    class Canopy {
        constructor(pilot) {
            const spring = v => ({ v, d: 0 });
            Object.assign(this, {
                pilot, stage: 'open', clock: 0,
                x: spring(0), y: spring(-10), w: spring(3), h: spring(9), tilt: spring(pilot.rot),
                began: pilot.time, side: Math.sign(pilot.world.home().x - pilot.at.x) || 1,
                nodes: null, fed: 0,
            });
        }

        // The air goes out of it. It carries on the way Nook was drifting, crown first, unless even
        // hanging down off the end of the ledge it would be out of view there. Returns how much longer
        // than usual the landing takes.
        drop() {
            const { world, scale, curve } = this.pilot, home = world.home(), { left, right } = world.bounds();
            const drift = home.x - curve.from.x, long = (LINE_U + LIMP.w) * scale;
            const roomier = right - home.x > home.x - left ? 1 : -1, way = Math.sign(drift) || roomier;
            this.side = (way > 0 ? right - home.x : home.x - left) > long ? way : roomier;
            const ledge = world.ledge(), end = this.side > 0 ? ledge.right - home.x : home.x - ledge.left;
            this.over = end < (LINE_U + LIMP.len / 2) * scale;
            Object.assign(this, this.over ? OVER : { haul: HAUL, gulp: GULP });
            this.stage = 'drop';
            this.clock = 0;
            this.nodes.forEach((n, i) => {
                const s = i / (CLOTH - 1);
                n.vx = this.side * (150 + 420 * s);
                n.vy = 60 - 60 * s;
            });
            return this.haul + this.gulp - HAUL - GULP;
        }

        // Swallowed hem first: `fed` runs from nothing to the whole length of line and cloth. It is
        // drawn in along the line it was lying on, kept as offsets from its mouth.
        pullIn(duration) {
            const mouth = this.pilot.pocket();
            const lay = this.nodes.map(n => ({ x: n.x - mouth.x, y: n.y - mouth.y }));
            Object.assign(this, { stage: 'haul', clock: 0, duration, fed: 0, lay, slack: Math.hypot(lay[0].x, lay[0].y) });
        }

        // Returns whether it has all gone back into the folder.
        step(dt) {
            const { pilot } = this, S = pilot.scale;
            this.clock += dt;
            const open = this.stage === 'open', goal = open ? {} : { w: LIMP.w + (this.over ? 0 : 1.1 * Math.sin(this.clock * 6)), h: LIMP.len };
            if (open) {
                // The canopy is the pivot Nook swings from: it sits along its own up direction.
                const reach = 27, a = pilot.rot;
                Object.assign(goal, {
                    x: Math.sin(a) * reach - clamp(pilot.velocity.x * .012, -4, 4),
                    y: -Math.cos(a) * reach - clamp(pilot.velocity.y * .012, 0, 6),
                    w: 19 + .5 * Math.sin(pilot.time * 2.9), h: 14 - .4 * Math.sin(pilot.time * 2.9), tilt: a * 1.5,
                });
            }
            if (this.stage === 'haul') delete goal.h;
            const k = open ? 420 : 190, damp = open ? 30 : 26;
            for (const name of Object.keys(goal)) {
                const s = this[name];
                s.d += ((goal[name] - s.v) * k - s.d * damp) * dt;
                s.v += s.d * dt;
            }
            this.w.v = Math.max(2, this.w.v);
            this.h.v = Math.max(3, this.h.v);
            if (open) {
                const mid = pilot.centre(), up = [Math.sin(this.tilt.v), -Math.cos(this.tilt.v)];
                const was = this.nodes;
                this.nodes = Array.from({ length: CLOTH }, (_, i) => {
                    const l = this.h.v * i / (CLOTH - 1);
                    const x = mid.x + (this.x.v + up[0] * l) * S, y = mid.y + (this.y.v + up[1] * l) * S;
                    return { x, y, vx: was ? (x - was[i].x) / dt : 0, vy: was ? (y - was[i].y) / dt : 0, left: Infinity };
                });
                return false;
            }
            if (this.stage === 'drop' && this.clock > this.haul) this.pullIn(this.gulp);
            if (this.stage === 'haul') this.goDown(); else this.fall(dt);
            return this.stage === 'haul' && this.clock >= this.duration;
        }

        // The limp canopy: a chain that falls, holds Nook by its lines and lies on the ledge.
        fall(dt) {
            const { pilot, nodes } = this, S = pilot.scale, mouth = pilot.pocket();
            const ledge = pilot.world.ledge(), seg = this.h.v * S / (CLOTH - 1), drag = Math.exp(-(this.over ? 7.5 : 4.2) * dt);
            const was = nodes.map(({ x, y }) => ({ x, y }));
            nodes.forEach((n, i) => {
                // The lines carry the hem's weight, so the crown leads the way down.
                n.vx *= this.over && n.y > ledge.y ? Math.exp(-13 * dt) : drag;
                n.vy = n.vy * drag + GRAVITY * lerp(.3, .8, Math.min(1, i / 4)) * dt;
                n.x += n.vx * dt;
                n.y += n.vy * dt;
            });
            // The lines run straight to the hem, or bend over the end of the ledge once it is below.
            const hem = nodes[0], lip = { x: this.side > 0 ? ledge.right : ledge.left, y: ledge.y };
            const past = (hem.x - lip.x) * this.side > 0 && mouth.y + (hem.y - mouth.y) * (lip.x - mouth.x) / (hem.x - mouth.x) > lip.y;
            const from = past ? lip : mouth, dx = hem.x - from.x, dy = hem.y - from.y, d = Math.hypot(dx, dy);
            const reach = (LINE_U + (this.side < 0 ? 6 : 0)) * S;   // its mouth is right of its middle
            const line = Math.max(2 * S, reach - (past ? Math.hypot(lip.x - mouth.x, lip.y - mouth.y) : 0));
            if (d > line) { hem.x = from.x + dx / d * line; hem.y = from.y + dy / d * line; }
            if (!past) {
                // With ledge under it, it comes to rest a little way off, so the lines still show.
                const off = mouth.x + this.side * (reach - 6 * S) - hem.x;
                if (off * this.side > 0) for (const n of nodes) n.x += off * chase(14 * smoothstep(.16, .34, this.clock), dt);
            }
            for (let k = 0; k < 4; k++) {
                // Hanging, it keeps some body, so it drapes as one piece instead of rippling.
                for (let i = 2; this.over && i < CLOTH; i++) {
                    const a = nodes[i - 2], m = nodes[i - 1], b = nodes[i];
                    const ex = .1 * ((a.x + b.x) / 2 - m.x), ey = .1 * ((a.y + b.y) / 2 - m.y);
                    m.x += 2 * ex; m.y += 2 * ey; a.x -= ex; a.y -= ey; b.x -= ex; b.y -= ey;
                }
                for (let i = 1; i < CLOTH; i++) {
                    const a = nodes[i - 1], b = nodes[i];
                    const ex = b.x - a.x, ey = b.y - a.y, e = Math.hypot(ex, ey) || 1, off = (e - seg) / e * .5;
                    a.x += ex * off; a.y += ey * off; b.x -= ex * off; b.y -= ey * off;
                }
            }
            nodes.forEach((n, i) => {
                // Rests on its own thickness; past the end of the ledge it hangs down.
                // The last of the air runs down it, hem to crown, as it settles.
                const along = i / (CLOTH - 1), ripple = 4 * S * (1 - along ** 2) * Math.exp(-30 * (along - (this.clock - .42) / .4) ** 2);
                const floor = ledge.y - .55 * this.w.v * S * Math.sqrt(1 - .8 * along ** 2) - ripple;
                if (n.x > ledge.left && n.x < ledge.right && n.y > floor && was[i].y < ledge.y) {
                    n.y = Math.max(floor, was[i].y - 400 * dt);
                    n.x = lerp(n.x, was[i].x, .06);
                }
                // Below the ledge it hangs clear of the end of it.
                const out = (n.x - lip.x) * this.side, clear = .8 * this.w.v * S * clamp((n.y - lip.y) / (6 * S), 0, 1);
                if (n.y > lip.y && out < clear) {
                    // Eased off the box without being thrown off it: the push adds no speed.
                    const push = this.side * (clear - out) * (this.over ? chase(26, dt) : 1);
                    n.x += push;
                    if (this.over) was[i].x += push;
                }
                n.vx = clamp((n.x - was[i].x) / dt, -1800, 1800);
                n.vy = clamp((n.y - was[i].y) / dt, -1800, 1800);
            });
        }

        // Every point slides toward its mouth along the cloth ahead of it. The near end is lifted up
        // over its shoulder while the tail still trails, so its whole length is seen going in.
        goDown() {
            const S = this.pilot.scale, mouth = this.pilot.pocket(), seg = this.h.v * S / (CLOTH - 1);
            const u = clamp(this.clock / this.duration, 0, 1), R = (this.side > 0 ? 9 : 12) * S, cloth = seg * (CLOTH - 1);
            // The lines are gone in the first pull; the rest of the time is for the cloth.
            // Hanging, its weight comes with it, so it is slower to start.
            this.fed = this.over ? this.slack * smoothstep(0, .4, u) + cloth * Math.max(0, (u - .24) / .76) ** 1.6
                : this.slack * (1 - (1 - Math.min(1, u / .3)) ** 2) + cloth * Math.max(0, (u - .16) / .84) ** 1.75;
            const lifted = smoothstep(0, this.over ? .42 : .3, u), trailing = 1 - smoothstep(.45, .95, u);
            const lying = r => {
                if (r <= this.slack) return { x: this.lay[0].x * r / this.slack, y: this.lay[0].y * r / this.slack };
                const f = (r - this.slack) / seg, i = Math.min(CLOTH - 2, Math.floor(f)), a = this.lay[i], b = this.lay[i + 1];
                return { x: lerp(a.x, b.x, f - i), y: lerp(a.y, b.y, f - i) };
            };
            const arc = r => {
                const a = Math.min(r / R, 2.8), rest = r - a * R;
                return { x: this.side * (R * (1 - Math.cos(a)) + rest * Math.sin(a)), y: -R * Math.sin(a) - rest * Math.cos(a) };
            };
            this.nodes.forEach((n, i) => {
                const r = this.slack + seg * i - this.fed;
                n.left = Math.max(0, r);
                if (r <= 0) { n.x = mouth.x; n.y = mouth.y + Math.min(-r, 6 * S); return; }
                const a = lying(r), b = arc(r), up = lifted * (1 - trailing * smoothstep(10 * S, 36 * S, r));
                // The tail flicks as it is dragged off the ground.
                const flick = 2 * S * lifted * smoothstep(4 * S, 24 * S, r) * Math.sin(r / (6 * S) + this.clock * 26);
                n.x = mouth.x + lerp(a.x, b.x, up) + flick * .6;
                n.y = mouth.y + lerp(a.y, b.y, up) + flick;
            });
        }
    }

    return { Canopy, GRAVITY, HAUL, GULP };
});
