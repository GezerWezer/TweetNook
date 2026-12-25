'use strict';

// NookPilot moves a Nook that can be picked up and thrown. It owns where Nook is, how the body is
// posed and the props that bring Nook home: a hop, a roll, a paperclip on a line, a paper plane or
// a parachute (canopy.js). pilot-draw.js draws that state, and features/nook-drag.js runs it over
// a page.
//
// Every pose channel is a damped spring chasing a target that depends on what Nook is doing, so a
// change of phase only moves targets. That is what lets Nook be caught mid-flight, or let go
// mid-swing, without the pose jumping.
//
// Lengths ending in `U` and prop sizes are in Nook's own 32-unit space; positions are in the
// host's units.
(function (root, factory) {
    const node = typeof module !== 'undefined' && module.exports;
    const rig = node ? require('./rig.js') : root.NookRig;
    const canopy = node ? require('./canopy.js') : root.NookCanopy;
    if (node) module.exports = factory(rig, canopy);
    else root.NookPilot = factory(rig, canopy);
})(typeof globalThis !== 'undefined' ? globalThis : this, function ({ clamp, lerp, smoothstep }, { Canopy, GRAVITY, HAUL, GULP }) {
    const HANG = 1700;        // how briskly Nook swings from the pointer
    const TAU = Math.PI * 2;
    const FOOT_U = 27;          // underside of the foot stroke
    const HALF_U = FOOT_U - 16; // centre of the body to the ground
    const POCKET_U = [18.5, 8]; // where things go in and out of the folder
    const SCRUFF_U = [15, 7];   // where Nook hangs from once picked up
    // How long each landing takes to settle, in seconds.
    const LANDING = { hop: .4, roll: .46, thread: .46, plane: .8, parachute: 1.84 };
    const PLANT = .05;   // both feet down between two skips
    const SKID = .2;     // riding the plane to a stop, before Nook kicks it up
    const SWAY = 5.4;    // rad/s, under the canopy
    const TRAIL = .7;    // how long a dash behind the plane lasts, seconds

    const chase = (rate, dt) => 1 - Math.exp(-rate * dt);
    const bez = (a, b, c, d, t) => {
        const s = 1 - t;
        return s * s * s * a + 3 * s * s * t * b + 3 * s * t * t * c + t * t * t * d;
    };

    // channel: [rest value, stiffness, damping]. The body snaps to a pose and stops; the ear and
    // lower edge are looser, so they arrive a few frames later and carry past it once. Wobble comes
    // from low damping and sluggishness from low stiffness, so both stay high.
    const CHANNELS = {
        stretch: [0, 620, 37],
        swish: [0, 240, 20],
        ear: [0, 300, 22],
        earShift: [0, 260, 22],
        brow: [0, 420, 35],
        cheek: [0, 340, 29],
        smile: [0, 300, 31],
        foot: [0, 480, 36],
        rise: [4, 800, 52],
        gazeX: [0, 380, 36],
        lift: [0, 380, 36],
        slant: [0, 420, 38],
        wide: [1, 400, 38],
        round: [0, 700, 50],
        ball: [0, 900, 58],
        grounded: [1, 500, 44],
    };

    class Pilot {
        constructor(world, { scale = 1.6, random = Math.random } = {}) {
            this.world = world;
            this.scale = scale;
            this.random = random;
            this.at = { ...world.home() };      // where its feet are
            this.velocity = { x: 0, y: 0 };
            this.phase = 'resting';
            this.gear = null;
            this.time = 0;
            this.phaseTime = 0;
            this.rot = 0;                       // radians, sprung
            this.rotV = 0;
            this.turn = 0;                      // whole turns a flight adds on top of rot
            this.jump = 0;                      // height of a hop on the spot, px
            this.leap = null;
            this.late = 0;                      // how much longer than usual this landing takes
            this.settling = 18;                 // how fast Nook closes the last few px to home
            this.pose = {};
            this.poseV = {};
            for (const [name, [rest]] of Object.entries(CHANNELS)) {
                this.pose[name] = rest;
                this.poseV[name] = 0;
            }
            this.pointer = null;
            this.grip = null;
            this.offset = { x: 0, y: 0 };
            this.alarm = 0;                     // how startled Nook is by being swung about, 0 to 1
            this.nextBlink = 1.5;
            this.poked = -10;
            this.ticks = [];                    // short impact lines
            this.trail = [];                    // the plane's dashes
            this.chute = null;
            this.rope = null;
            this.sheet = null;                  // the page that folds into the plane
        }

        get isHome() { return this.phase === 'resting'; }
        get airborne() { return this.phase === 'falling' || this.phase === 'starting' || this.phase === 'flying'; }

        // --- What the host calls ---

        // Whether a pointer position is on Nook.
        hit(p, slack = 6) {
            const c = this.centre();
            return Math.hypot(p.x - c.x, p.y - c.y) < 15 * this.scale + slack;
        }

        // Where the pointer is while Nook should watch it, or null.
        look(p) {
            this.pointer = p;
        }

        poke() {
            if (this.phase !== 'resting') return;
            this.poked = this.time;
            const c = this.centre();
            this.pokedFrom = this.pointer ? Math.sign(this.pointer.x - c.x) || 1 : 1;
            this.poseV.stretch -= 3;
        }

        grab(p) {
            const c = this.centre();
            const a = -(this.rot + this.turn);
            const dx = (p.x - c.x) / this.scale, dy = (p.y - c.y) / this.scale;
            this.settleTurn();
            this.grip = {
                x: dx * Math.cos(a) - dy * Math.sin(a),
                y: dx * Math.sin(a) + dy * Math.cos(a),
                p: { ...p }, v: { x: 0, y: 0 }, a: { x: 0, y: 0 },
            };
            this.jump = 0;
            this.leap = null;
            this.gear = null;
            this.stowProps();
            this.poseV.stretch += 6;
            this.poseV.ear -= 14;
            this.enter('carried');
            this.keepPlace(c);
        }

        drag(p, v) {
            if (!this.grip) return;
            this.grip.p = this.reach(p);
            this.grip.v = v;
        }

        release(v) {
            if (this.phase !== 'carried') return;
            const c = this.centre();
            this.at = this.inBounds({ x: c.x, y: c.y + HALF_U * this.scale });
            this.grip = null;
            const home = this.world.home();
            const ceiling = this.world.bounds().top + 72;
            const topSpeed = Math.sqrt(2 * GRAVITY * Math.max(0, this.at.y - ceiling));
            this.velocity = {
                x: clamp(v.x, -1600, 1600),
                y: clamp(v.y, -Math.min(topSpeed, 1100), 300),
            };
            this.gear = this.chooseGear(home);
            this.settling = 18;
            const starters = {
                hop: () => this.startHop(home),
                roll: () => this.startRoll(home),
                thread: () => { this.rope = { stage: 'aim', tip: this.pocket(), wave: 0, clock: 0 }; },
                plane: () => this.startPlane(home),
                parachute: () => {},
            };
            starters[this.gear]();
            this.enter({ hop: 'flying', roll: 'flying', plane: 'flying', thread: 'starting', parachute: 'falling' }[this.gear]);
            this.keepPlace(c);
        }

        // Carried and free, Nook is placed by different rules (grip, bounds). Whatever gap a switch
        // leaves is held as an offset that dies away, so nothing jumps.
        keepPlace(before) {
            this.offset = { x: 0, y: 0 };
            const c = this.centre();
            this.offset = { x: before.x - c.x, y: before.y - c.y };
        }

        // Which way home suits where Nook was let go and how hard the throw was. A host can pin one
        // with world.gear.
        chooseGear(home) {
            if (this.world.gear) return this.world.gear;
            const above = home.y - this.at.y;
            const aside = Math.abs(home.x - this.at.x);
            const ledge = this.world.ledge();
            const overLedge = this.at.x > ledge.left && this.at.x < ledge.right && above > -6;
            if (above < 64) {
                if (above > -6 && aside < 150) return 'hop';
                return overLedge ? 'roll' : 'thread';
            }
            if (Math.abs(this.velocity.x) > 650) return 'plane';
            if (aside > 3.5 * above) return overLedge ? 'roll' : 'thread';
            return 'parachute';
        }

        // --- Geometry ---

        // Where the middle of its body is drawn.
        centre() {
            if (this.phase === 'carried' && this.grip) {
                const [gx, gy] = this.turned(this.grip.x, this.grip.y);
                return { x: this.grip.p.x - gx + this.offset.x, y: this.grip.p.y - gy + this.offset.y };
            }
            return { x: this.at.x + this.offset.x, y: this.at.y - HALF_U * this.scale - this.jump + this.offset.y };
        }

        turned(ux, uy) {
            const a = this.rot + this.turn, c = Math.cos(a), s = Math.sin(a);
            return [(ux * c - uy * s) * this.scale, (ux * s + uy * c) * this.scale];
        }

        // Host position of a point on its body, squash included.
        spot([ux, uy]) {
            const c = this.centre();
            const sy = 1 + this.pose.stretch, sx = 1 / Math.sqrt(sy);
            const sink = this.pose.grounded * HALF_U * (1 - sy);
            const [dx, dy] = this.turned((ux - 16) * sx, (uy - 16) * sy + sink);
            return { x: c.x + dx, y: c.y + dy };
        }

        pocket() { return this.spot([POCKET_U[0], POCKET_U[1] - this.pose.brow]); }

        inBounds({ x, y }) {
            const { left, top, right, bottom } = this.world.bounds();
            const home = this.world.home();
            return {
                x: clamp(x, Math.min(left + 24, home.x), Math.max(right - 24, home.x)),
                y: clamp(y, Math.min(top + 44, home.y - 36), Math.max(bottom - 4, home.y)),
            };
        }

        reach(p) {
            const { left, top, right, bottom } = this.world.bounds();
            return { x: clamp(p.x, left + 16, right - 16), y: clamp(p.y, top + 10, bottom - 34) };
        }

        // --- Stepping ---

        advance(dt) {
            const n = Math.max(1, Math.ceil(dt * 120 - 1e-6));
            for (let i = 0; i < n; i++) this.step(dt / n);
        }

        step(dt) {
            this.time += dt;
            this.phaseTime += dt;
            const home = this.world.home();
            const settle = Math.exp(-11 * dt);
            this.offset = { x: this.offset.x * settle, y: this.offset.y * settle };
            if (this.phase === 'carried') this.dangle(dt);
            else if (this.phase === 'landed' || this.phase === 'resting') {
                this.velocity = { x: 0, y: 0 };
                this.at.x = lerp(this.at.x, home.x, chase(this.settling, dt));
                this.at.y = lerp(this.at.y, home.y, chase(this.settling, dt));
            } else this.fly(home, dt);
            this.stepLeap();
            if (this.phase === 'landed') this.recover();
            this.act(home, dt);
            this.stepProps(dt);
        }

        enter(phase) {
            this.phase = phase;
            this.phaseTime = 0;
        }

        // Folds a flight's whole turns into rot, so what comes next springs from the angle Nook is
        // drawn at, by the short way round.
        settleTurn() {
            let r = (this.rot + this.turn) % TAU;
            if (r > Math.PI) r -= TAU;
            if (r < -Math.PI) r += TAU;
            this.rot = r;
            this.turn = 0;
        }

        // Held: a pendulum hung from the pointer, driven by how the pointer speeds up.
        dangle(dt) {
            const g = this.grip;
            const k = chase(9, dt);
            g.x = lerp(g.x, SCRUFF_U[0] - 16, k);
            g.y = lerp(g.y, SCRUFF_U[1] - 16, k);
            // The host reports speed per pointer event and then goes quiet, so it fades here.
            const fade = Math.exp(-12 * dt);
            g.v = { x: g.v.x * fade, y: g.v.y * fade };
            const before = this.velocity;
            const f = chase(38, dt);
            this.velocity = { x: lerp(before.x, g.v.x, f), y: lerp(before.y, g.v.y, f) };
            const ax = clamp((this.velocity.x - before.x) / dt, -14000, 14000) * .24;
            const ay = clamp((this.velocity.y - before.y) / dt, -14000, 14000) * .24;
            const arm = 21;
            // Swings freely while the hand is moving and hangs quiet soon after it stops.
            const drag = lerp(8, 4.6, smoothstep(20, 160, Math.hypot(this.velocity.x, this.velocity.y)));
            this.rotV += ((ax * Math.cos(this.rot) - (HANG - ay) * Math.sin(this.rot)) / arm - drag * this.rotV) * dt;
            this.rotV = clamp(this.rotV, -14, 14);
            this.rot += this.rotV * dt;
            if (Math.abs(this.rot) > Math.PI) this.rot -= Math.sign(this.rot) * TAU;
            const c = this.centre();
            this.at = { x: c.x, y: c.y + HALF_U * this.scale };
        }

        fly(home, dt) {
            if (this.gear === 'parachute') this.flyParachute(home, dt);
            else if (this.gear === 'thread') this.flyThread(home, dt);
            else if (this.gear === 'roll') this.flyRoll(home, dt);
            else if (this.gear === 'plane') this.flyPlane(home, dt);
            else this.flyHop(home, dt);
        }

        moveTo(p, dt) {
            this.velocity = { x: (p.x - this.at.x) / dt, y: (p.y - this.at.y) / dt };
            this.at = p;
        }

        startCurve(goal, duration) {
            this.curve = {
                from: { ...this.at }, goal: { ...goal }, began: this.time, duration,
                leave: { x: 0, y: 0 }, arrive: { x: 0, y: 0 },
            };
        }

        // Home can move under Nook (a resize, a scroll), so the end of the curve eases after it.
        trackCurve(home, dt) {
            const c = this.curve;
            c.goal.x = lerp(c.goal.x, home.x, chase(8, dt));
            c.goal.y = lerp(c.goal.y, home.y, chase(8, dt));
            return clamp((this.time - c.began) / c.duration, 0, 1);
        }

        onCurve(t, c = this.curve) {
            const h0 = 2 * t ** 3 - 3 * t ** 2 + 1, h1 = t ** 3 - 2 * t ** 2 + t;
            const h2 = 3 * t ** 2 - 2 * t ** 3, h3 = t ** 3 - t ** 2;
            const axis = k => h0 * c.from[k] + h1 * c.leave[k] + h2 * c.goal[k] + h3 * c.arrive[k];
            return { x: axis('x'), y: axis('y') };
        }

        // --- Skip: drops to the ledge, then springs off it once or twice to get home ---

        startHop(home) {
            const g = GRAVITY, ledge = this.world.ledge();
            const drop = home.y - this.at.y, dx = home.x - this.at.x, far = Math.abs(dx);
            const footing = this.at.x > ledge.left + 10 && this.at.x < ledge.right - 10 && drop > -2;
            const skips = footing && far > 58 ? (far > 112 ? 2 : 1) : 0;
            const vy = drop > 16 ? clamp(this.velocity.y, -240, 160) : -Math.sqrt(2 * g * (16 + Math.max(0, -drop)));
            let first = (-vy + Math.sqrt(vy * vy + 2 * g * Math.max(0, drop))) / g;
            if (!skips) first = Math.max(first, far / 420);
            const spring = 2 * Math.sqrt(2 * 22 / g);
            const pace = dx / (first + skips * spring);
            // Each leg leaves the ground and comes back to it; between legs its feet stay put.
            const legs = [{ t: 0, dur: first, x: this.at.x, y: this.at.y, vy: (drop - .5 * g * first * first) / first }];
            for (let i = 0; i < skips; i++) {
                const was = legs[i];
                legs.push({ t: was.t + was.dur + PLANT, dur: spring, x: was.x + pace * was.dur, y: home.y, vy: -.5 * g * spring });
            }
            const last = legs[skips];
            this.hop = { legs, pace, index: 0, home: { ...home }, end: last.t + last.dur, kick: this.velocity.x };
        }

        flyHop(home, dt) {
            const h = this.hop, t = this.phaseTime, next = h.legs[h.index + 1];
            const down = h.legs[h.index].t + h.legs[h.index].dur;
            if (next && t >= down && !h.planted) {
                h.planted = true;
                this.poseV.stretch -= 9;
                this.tickOff({ x: next.x, y: home.y }, 1, .3);
            }
            if (next && t >= next.t) { h.index++; h.planted = false; this.poseV.stretch += 8; }
            const leg = h.legs[h.index], u = clamp(t - leg.t, 0, leg.dur), n = u / leg.dur;
            // The first leg starts from whatever sideways speed Nook was let go with.
            const drift = h.index ? 0 : (clamp(h.kick, -500, 500) - h.pace) * u * (1 - n) ** 2;
            const slip = smoothstep(0, h.end, t);
            this.moveTo({
                x: leg.x + h.pace * u + drift + (home.x - h.home.x) * slip,
                y: leg.y + leg.vy * u + .5 * GRAVITY * u * u + (home.y - h.home.y) * slip,
            }, dt);
            if (t >= h.end) this.land(home, 420, Math.sign(h.pace) * 2.2);
        }

        // --- Roll: curls up on the way down, lands as a wheel, rolls, and springs out of it onto its feet ---

        startRoll(home) {
            const g = GRAVITY, POP = 30;
            const drop = home.y - this.at.y;
            const dx = home.x - this.at.x, far = Math.abs(dx), dir = Math.sign(dx) || 1;
            // From below the ledge, a jump just high enough to come down on it.
            const vy = Math.min(clamp(this.velocity.y, -340, -190), -Math.sqrt(2 * g * Math.max(0, 12 - drop)));
            const first = (-vy + Math.sqrt(vy * vy + 2 * g * drop)) / g;
            const low = clamp(drop * .22, 6, 18);
            const skip = 2 * Math.sqrt(2 * low / g), pop = 2 * Math.sqrt(2 * POP / g);
            // On the ground for as long as the distance needs once the airborne parts have had theirs.
            const ground = Math.max(.12, (far - 300 * (first + skip) - 240 * pop) / 640);
            const arcs = [
                { t: 0, dur: first, y: this.at.y, vy },
                { t: first, dur: skip, y: home.y, vy: -.5 * g * skip },
                { t: first + skip, dur: ground, y: home.y, vy: 0, flat: true },
                { t: first + skip + ground, dur: pop, y: home.y, vy: -.5 * g * pop },
            ];
            const end = first + skip + ground + pop;
            this.startCurve(home, end);
            this.curve.leave.x = clamp(this.velocity.x * end * .7, -far * .5, far * 1.4);
            this.curve.arrive.x = dir * Math.min(230 * end, far * 1.2);
            this.roll = { arcs, index: 0, dir, end, pop: arcs[3].t, turns: Math.max(1, Math.round(far / (TAU * HALF_U * this.scale))) };
        }

        flyRoll(home, dt) {
            const n = this.trackCurve(home, dt);
            const t = this.time - this.curve.began;
            const { arcs, dir, turns } = this.roll;
            while (this.roll.index < 3 && t >= arcs[this.roll.index + 1].t) {
                const { t: touched } = arcs[++this.roll.index];
                // Marks where Nook came down, not where this frame finds it, and only behind: a wheel
                // rolls over anything ahead of it. Springing off at the end leaves none.
                if (this.roll.index < 3) {
                    const spot = { x: this.onCurve(touched / this.roll.end).x, y: this.curve.goal.y };
                    this.tickOff(spot, 2, this.roll.index === 1 ? .7 : 0, { from: 8, sides: [-dir] });
                }
            }
            const arc = arcs[this.roll.index], u = Math.min(t - arc.t, arc.dur);
            // Slides with home if it moves; the arcs were planned against where it was.
            const slip = this.roll.index ? this.curve.goal.y - arc.y : 0;
            const x = this.onCurve(n).x;
            this.moveTo(this.inBounds({ x, y: arc.y + slip + (arc.flat ? 0 : arc.vy * u + .5 * GRAVITY * u * u) }), dt);
            // Turned by the distance covered, so the wheel grips the ledge instead of spinning on it.
            const { from, goal } = this.curve;
            this.turn = dir * TAU * turns * clamp((x - from.x) / (goal.x - from.x || 1), -1, 1.1);
            if (n === 1) this.land(home, 480, dir * 3.4);
        }

        // --- Thread: fires a paperclip at the ledge, braces, is yanked up it and vaults over the edge ---

        flyThread(home, dt) {
            const rope = this.rope;
            if (this.phase === 'starting') {
                const keep = Math.exp(-9 * dt);
                this.velocity = { x: this.velocity.x * keep, y: this.velocity.y * keep + 300 * dt };
                this.at = this.inBounds({ x: this.at.x + this.velocity.x * dt, y: this.at.y + this.velocity.y * dt });
                const since = this.phaseTime - (rope.began || 0);
                if (rope.stage === 'aim' && this.phaseTime > .13) {
                    const from = this.pocket();
                    Object.assign(rope, {
                        stage: 'cast', from, began: this.phaseTime,
                        duration: clamp(Math.hypot(home.x - from.x, home.y - from.y) / 2100, .09, .22),
                    });
                    this.poseV.stretch += 7;
                } else if (rope.stage === 'cast' && since >= rope.duration) {
                    Object.assign(rope, { stage: 'taut', began: this.phaseTime, pluck: this.time });
                    // From the edges of the paperclip, which is longer than it is wide.
                    const hand = this.pocket(), flat = Math.abs(home.x - hand.x) / (Math.hypot(home.x - hand.x, home.y - hand.y) || 1);
                    this.tickOff(home, 3, 0, { from: lerp(5.5, 8, flat) });
                } else if (rope.stage === 'taut' && since > .12) this.startZip(home);
                return;
            }
            const z = this.zip, t = this.phaseTime;
            if (t < z.dur) {
                this.trackCurve(z.edge(home), dt);
                this.moveTo(this.inBounds(this.onCurve(t / z.dur)), dt);
                return;
            }
            if (rope && rope.stage === 'taut') { rope.stage = 'back'; rope.clock = 0; }
            const u = Math.min(t - z.dur, z.air), n = u / z.air, edge = z.edge(home);
            this.moveTo(this.inBounds({ x: edge.x + (home.x - edge.x) * n, y: edge.y + z.vy * u + .5 * GRAVITY * u * u }), dt);
            this.turn = z.dir * TAU * smoothstep(0, .86, n);
            if (n === 1) this.land(home, 520, z.dir * 2.4);
        }

        // One pull that is still quickening when it lets go of Nook, then a jump at that same speed.
        startZip(home) {
            const dx = home.x - this.at.x, away = Math.hypot(dx, home.y - this.at.y), dir = Math.sign(dx) || 1;
            const out = -dir * Math.min(30, Math.abs(dx) * .5), under = clamp(this.at.y - home.y, -8, 12), high = 50;
            const vy = -Math.sqrt(2 * GRAVITY * (high + under));
            const air = -vy / GRAVITY + Math.sqrt(2 * high / GRAVITY);
            const dur = clamp(.17 + away / 1300, .22, .62);
            const edge = h => ({ x: h.x + out, y: h.y + under });
            this.zip = { dur, air, vy, dir, edge };
            this.startCurve(edge(home), dur);
            this.curve.arrive = { x: -out / air * dur + dx * .5, y: vy * dur };
            this.poseV.stretch += 9;
            this.enter('flying');
        }

        // --- Paper plane ---

        startPlane(home) {
            const { left, top, right } = this.world.bounds();
            const v = this.velocity, ledge = this.world.ledge();
            const toward = Math.sign(home.x - this.at.x - v.x * .4) || 1;
            // Touches down short of home and skids the rest.
            const strip = { x: clamp(home.x - toward * 30, Math.min(ledge.left + 10, home.x), Math.max(ledge.right - 10, home.x)), y: home.y };
            const rise = home.y - this.at.y;
            this.startCurve(strip, 1);
            const c = this.curve;
            // Longest swoop that keeps Nook in view: shorten both tangents until the curve fits.
            for (let k = 1; k > .05; k *= .82) {
                // Thrown away from home, Nook pulls up on the way out, turns over the top and dives back.
                const pull = v.x * (home.x - this.at.x) < 0 ? .5 * Math.abs(v.x) : 0;
                c.leave = { x: v.x * 1.25 * k, y: clamp(v.y * 1.25 - pull, -1000, rise) * k };
                c.arrive = { x: toward * 420 * k, y: .8 * rise * k };
                let fits = true;
                for (let i = 0; i < 25 && fits; i++) {
                    const p = this.onCurve(i / 25);
                    fits = p.x > left + 40 && p.x < Math.max(right - 40, home.x + 1)
                        && p.y > Math.min(top + 76, this.at.y - 1) && p.y <= home.y + 1;
                }
                if (fits) break;
            }
            const facing = Math.sign(v.x) || 1;
            this.plane = {
                facing, face: facing, path: this.glidePath(home, facing, Math.abs(v.x) > 1000),
                s: 0,  speed: clamp(Math.hypot(v.x, v.y), 420, 1600), home: { ...home },
            };
            this.sheet = { stage: 'fold', clock: 0, fold: 0 };
            this.trail = [];
        }

        // The flight as points along its length, so the speed can follow from the slope rather than
        // from a clock. Each carries its unit tangent and how far round a loop it is.
        glidePath(home, dir, loop) {
            const { left, top, right } = this.world.bounds();
            const flat = Array.from({ length: 161 }, (_, i) => this.onCurve(i / 160));
            let at = -1, run = 0, R = 40;
            // Loops once the page has had time to fold under Nook, still outbound and near level.
            for (let i = 1; loop && i < 160 && at < 0; i++) {
                const p = flat[i], dx = flat[i + 1].x - p.x, dy = flat[i + 1].y - p.y;
                run += Math.hypot(p.x - flat[i - 1].x, p.y - flat[i - 1].y);
                if (run < 300 || dx * dir <= 0 || Math.abs(dy) > .7 * Math.abs(dx)) continue;
                const room = Math.min((p.y - top - 52) / 2, dir > 0 ? right - 26 - p.x : p.x - left - 26);
                if (room < 30) continue;
                R = Math.min(40, room);
                at = i;
            }
            const points = [];
            flat.forEach((p, i) => {
                points.push({ ...p, turn: at >= 0 && i > at ? 1 : 0 });
                if (i !== at) return;
                const a = Math.atan2(flat[i + 1].y - p.y, (flat[i + 1].x - p.x) * dir);
                for (let k = 1; k < 48; k++) {
                    const phi = TAU * k / 48, lx = R * Math.sin(phi), ly = -R * (1 - Math.cos(phi));
                    points.push({ x: p.x + dir * (lx * Math.cos(a) - ly * Math.sin(a)), y: p.y + lx * Math.sin(a) + ly * Math.cos(a), turn: k / 48, level: a });
                }
            });
            let s = 0;
            points.forEach((p, i) => {
                const b = points[Math.min(i + 1, points.length - 1)], a = points[Math.max(i - 1, 0)];
                if (i) s += Math.hypot(p.x - points[i - 1].x, p.y - points[i - 1].y);
                const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
                Object.assign(p, { s, tx: (b.x - a.x) / len, ty: (b.y - a.y) / len });
            });
            // The tighter the bend, the slower Nook has to take it, braking before getting there.
            points.forEach((p, i) => {
                const a = points[Math.max(i - 2, 0)], b = points[Math.min(i + 2, points.length - 1)];
                const bend = Math.abs(Math.atan2(a.tx * b.ty - a.ty * b.tx, a.tx * b.tx + a.ty * b.ty)) / (b.s - a.s || 1);
                p.cap = clamp(Math.sqrt(10500 / Math.max(bend, 1e-4)), 170, 1600);
            });
            for (let i = points.length - 2; i >= 0; i--) {
                points[i].cap = Math.min(points[i].cap, Math.sqrt(points[i + 1].cap ** 2 + 2 * 5200 * (points[i + 1].s - points[i].s)));
            }
            return { points, length: s, dir, looped: at >= 0 };
        }

        flyPlane(home, dt) {
            const f = this.plane, { points, length, dir } = f.path;
            f.i = f.i || 0;
            while (f.i < points.length - 2 && points[f.i + 1].s < f.s) f.i++;
            const a = points[f.i], b = points[f.i + 1];
            const u = clamp((f.s - a.s) / (b.s - a.s || 1), 0, 1);
            const mixed = k => lerp(a[k], b[k], u);
            const ty = mixed('ty'), tx = mixed('tx');

            // Falls into speed, climbs out of it, and air drag pulls Nook toward a cruise. Before
            // touchdown Nook flares, so it arrives slowly however hard the throw.
            f.speed += (1300 * ty - 2.6 * (f.speed - 340)) * dt;
            const flare = Math.sqrt(290 * 290 + 2 * 1500 * Math.max(0, length - f.s));
            f.speed = Math.min(clamp(f.speed, 220, flare), mixed('cap'));
            f.s += f.speed * dt;

            const n = clamp(f.s / length, 0, 1), turn = mixed('turn');
            const looping = turn > 0 && turn < 1;
            if (!looping && Math.abs(tx) > .25) f.facing = Math.sign(tx);
            f.face = lerp(f.face, f.facing, chase(17, dt));
            const pitch = looping ? (a.level ?? b.level ?? 0) : Math.atan2(ty, Math.max(Math.abs(tx), .5));
            f.pitch = clamp(pitch, -.75, .75) * f.face * (1 - smoothstep(length - 110, length - 10, f.s));
            this.turn = -dir * TAU * turn;
            this.moveTo(this.inBounds({
                x: mixed('x') + (home.x - f.home.x) * smoothstep(0, 1, n),
                y: mixed('y') + (home.y - f.home.y) * smoothstep(0, 1, n),
            }), dt);
            const last = this.trail[this.trail.length - 1];
            const tail = this.spot([16 - 15 * f.face, 28]);
            if (this.phaseTime > .22 && (!last || Math.hypot(tail.x - last.x, tail.y - last.y) > 4)) {
                this.trail.push({ ...tail, age: 0 });
            }
            if (f.s >= length) { this.settling = 10; this.land(this.at, 330); }
        }

        // --- Parachute: free fall, then the canopy bites and Nook drifts home ---

        flyParachute(home, dt) {
            if (this.phase === 'falling') {
                this.velocity.y += GRAVITY * dt;
                this.velocity.x *= Math.exp(-3 * dt);
                this.at = this.inBounds({ x: this.at.x + this.velocity.x * dt, y: this.at.y + this.velocity.y * dt });
                const drop = Math.max(1, home.y - this.at.y);
                if ((this.velocity.y > 0 && this.phaseTime > .2) || drop < 84) {
                    const aside = Math.abs(home.x - this.at.x);
                    this.startCurve(home, clamp(Math.max(drop / 145, aside / 330), .85, 2.4));
                    const d = this.curve.duration;
                    this.curve.leave = { x: .5 * this.velocity.x * d, y: clamp(this.velocity.y * d, 0, 1.2 * drop) };
                    this.curve.arrive = { x: 0, y: .8 * drop };
                    this.openChute();
                    this.enter('starting');
                }
                return;
            }
            if (this.phase === 'starting' && this.phaseTime > .2) this.enter('flying');
            const n = this.trackCurve(home, dt);
            this.moveTo(this.inBounds(this.onCurve(n)), dt);
            if (n === 1) this.land(home, 340);
        }

        openChute() {
            this.chute = new Canopy(this);
            // It yanks Nook up by the shoulders while the rest of the body is still falling.
            this.poseV.stretch += 11;
            this.poseV.foot -= 40;
        }

        // --- Touchdown and what follows ---

        // `tilt` is how far Nook's weight carries on over its feet after they stop.
        land(home, impact, tilt = 0) {
            this.settleTurn();
            this.velocity = { x: 0, y: 0 };
            this.poseV.stretch -= impact / 42;
            this.poseV.ear -= impact / 22;
            this.rotV += tilt;
            this.tickOff(home, 2, impact / 420);
            this.late = 0;
            if (this.chute) this.late = this.chute.drop();
            if (this.sheet) { this.sheet.stage = 'slide'; this.sheet.clock = 0; }
            if (this.rope) this.rope.stage = 'back';
            this.enter('landed');
        }

        // A hop on the spot. Timed by its height, like anything else that leaves the ground.
        startLeap(height) {
            height *= this.scale / 1.6;
            this.leap = { began: this.time, vy: Math.sqrt(2 * GRAVITY * height), air: 2 * Math.sqrt(2 * height / GRAVITY) };
            this.poseV.stretch += 8;
        }

        stepLeap() {
            if (!this.leap) return;
            const { began, vy, air } = this.leap, u = this.time - began;
            this.jump = Math.max(0, vy * u - .5 * GRAVITY * u * u);
            if (u < air) return;
            this.leap = null;
            this.jump = 0;
            this.poseV.stretch -= 6;
        }

        recover() {
            const rest = LANDING[this.gear] || LANDING.hop;
            if (this.phaseTime > rest + this.late && !this.chute && !this.sheet && !this.rope) {
                this.gear = null;
                this.enter('resting');
            }
        }

        // --- Acting: set the pose targets for this moment, then let the springs chase them ---

        act(home, dt) {
            const p = this.pose;
            const t = this.phaseTime, now = this.time;
            const want = {
                stretch: 0, swish: 0, ear: 0, earShift: 0, brow: 0, cheek: 0, smile: 0, foot: 0,
                rise: 4, gazeX: 0, lift: 0, slant: 0, wide: 1, round: 0, ball: 0, grounded: 0,
            };
            let rotTo = 0, rotK = 240, rotC = 25, wind = 1;
            const speed = Math.hypot(this.velocity.x, this.velocity.y);
            const toHome = clamp((home.x - this.at.x) / 90, -1.7, 1.7);

            if (this.phase === 'carried') {
                // Hangs limp and only blinks while the hand is still. Being moved gets its feet
                // paddling and its eye on where it is headed; only real speed startles it, and it stays
                // startled while a shake turns round, or the eye would flutter.
                const moving = smoothstep(40, 260, speed);
                const alarm = this.alarm = Math.max(smoothstep(480, 900, speed), this.alarm - 2.5 * dt);
                this.kick = (this.kick || 0) + lerp(5, 17, alarm) * moving * dt;
                const amp = lerp(1.1, 2.4, alarm) * moving;
                want.foot = -1.2 + amp * Math.sin(this.kick);
                want.cheek = -.3 + amp * .55 * Math.sin(this.kick + Math.PI);
                want.swish = .7 * moving * Math.sin(this.kick * .5);
                want.stretch = .05 + .05 * alarm;
                want.brow = .5 + .6 * alarm;
                // Shocked or not, never something between the two.
                this.startled = alarm > (this.startled ? .2 : .5);
                want.round = this.startled ? 1 : 0;
                want.gazeX = clamp(this.velocity.x / 260, -1.8, 1.8);
                want.lift = clamp(-this.velocity.y / 320, -1.1, 1.1);
                wind = .8;
            } else if (this.phase === 'falling') {
                Object.assign(want, { round: 1, brow: 1.4, stretch: .2, foot: 3, lift: -.8, gazeX: toHome });
                rotTo = clamp(this.velocity.x / 2600, -.3, .3);
            } else if (this.gear === 'hop' && this.airborne) {
                // Reaches off the ground, tucks over the top, reaches for the next landing.
                const { legs, index, planted, pace } = this.hop, leg = legs[index];
                const n = clamp((t - leg.t) / leg.dur, 0, 1), tuck = Math.sin(n * Math.PI) ** 2;
                Object.assign(want, { stretch: planted ? -.26 : .15 - .2 * tuck, foot: planted ? 0 : -1 + 5.5 * tuck, brow: .8, gazeX: toHome, rise: 4.5 });
                want.grounded = planted ? 1 : 0;
                rotTo = Math.sign(pace) * (planted ? .16 : lerp(.12, -.12, n));
            } else if (this.gear === 'roll' && this.airborne) {
                const popped = t > this.roll.pop + .05;
                Object.assign(want, { ball: popped ? 0 : 1, stretch: popped ? .12 : 0, foot: popped ? -1 : 0, brow: popped ? 1 : 0, ear: popped ? 1.5 : 0 });
                wind = 0;
            } else if (this.gear === 'thread' && this.airborne) {
                const aim = clamp(Math.atan2(home.x - this.at.x, this.at.y - home.y), -1.35, 1.35);
                const side = Math.sign(aim) || 1;
                if (this.phase === 'starting') {
                    const stage = this.rope ? this.rope.stage : 'aim';
                    // Winds up away from it, throws its whole length after it, then sits back on the line.
                    if (stage === 'aim') {
                        Object.assign(want, { stretch: -.24, foot: 2.4, brow: -.8, rise: 2, slant: .7 * side, ear: -1.6, swish: -2 * side });
                        rotTo = -.34 * side;
                    } else if (stage === 'cast') {
                        Object.assign(want, { stretch: .24, foot: -1.5, brow: 1.4, rise: 4.6, ear: 1.6 });
                        rotTo = aim * .5;
                    } else {
                        Object.assign(want, { stretch: -.18, foot: 3, brow: -.4, rise: 2.6, slant: .5 * side });
                        rotTo = aim * .3 - .12 * side;
                    }
                    want.gazeX = toHome;
                    want.lift = clamp((this.at.y - home.y) / 90, -1, 1.3);
                    rotK = 420; rotC = 34;
                } else if (t < this.zip.dur) {
                    Object.assign(want, { stretch: .32, foot: -2, round: 1, brow: .8, gazeX: toHome, lift: 1 });
                    rotTo = aim * .85;
                    rotK = 420; rotC = 34;
                } else {
                    // Tucks for the flip and opens out of it before the ground.
                    const open = (t - this.zip.dur) / this.zip.air > .68;
                    Object.assign(want, { stretch: open ? .14 : -.2, foot: open ? -1 : 5, cheek: open ? 0 : 2.4, brow: .5, rise: open ? 4.5 : 1 });
                    wind = .3;
                }
            } else if (this.gear === 'plane' && this.airborne) {
                // A stamp as the page arrives under Nook, then low over it like a surfer.
                const f = this.plane.face, stamp = t > .15, pitch = this.plane.pitch || 0;
                Object.assign(want, {
                    stretch: !stamp ? .16 : t < .27 ? -.24 : -.11 + .12 * clamp(-pitch * f, -.5, .8), foot: stamp ? .6 : 3.5,
                    brow: .5, round: stamp ? 0 : 1,
                    gazeX: 1.5 * f, lift: .3, earShift: -1.6 * f, rise: 4.3, ear: .6,
                });
                wind = .3;
                rotTo = pitch;
                rotK = 420; rotC = 38;
            } else if (this.gear === 'parachute' && this.airborne) {
                // The swing starts with the yank and dies away as Nook comes down.
                const c = now - this.chute.began, near = clamp((home.y - this.at.y) / 60, 0, 1);
                const swing = .5 * Math.exp(-1.25 * c) * Math.sin(SWAY * c) * this.chute.side * near;
                const yank = c < .13, reach = home.y - this.at.y < 26;
                Object.assign(want, {
                    stretch: yank ? .3 : reach ? .12 : .03, round: c < .3 ? 1 : 0, brow: c < .3 ? 1.6 : .6, cheek: c < .3 ? -1 : 0,
                    foot: yank ? -2.5 : reach ? -1.5 : 1.4, swish: -5 * swing * Math.cos(.7), ear: yank ? 2.5 : 0,
                    gazeX: toHome, lift: -.6, rise: 4.5,
                });
                rotTo = clamp(-this.velocity.x * .0005, -.2, .2) * near + swing;
                rotK = 330; rotC = 30;
                wind = .3;
            } else {
                want.grounded = 1;
                this.actGrounded(want, home, t, now);
                rotTo = want.tip || 0;
                rotK = 380; rotC = 30;
                wind = 0;
            }

            // Air drag on the loose bits: the ear and the lower edge trail behind the motion.
            if (wind) {
                const a = -(this.rot + this.turn), c = Math.cos(a), s = Math.sin(a);
                const wx = this.velocity.x * c - this.velocity.y * s, wy = this.velocity.x * s + this.velocity.y * c;
                want.ear += wind * clamp(wy / 230, -2.2, 3);
                want.earShift += wind * clamp(-wx / 260, -2.4, 1.5);
                want.cheek += wind * clamp(wy / 420, -1, 1.6);
                want.swish += wind * (clamp(-wx / 240, -2.6, 2.6) - clamp(this.rotV * .2, -1.5, 1.5));
            }
            if (this.phase !== 'carried') this.alarm = 0;

            for (const [name, [, k, c]] of Object.entries(CHANNELS)) {
                this.poseV[name] += ((want[name] - p[name]) * k - this.poseV[name] * c) * dt;
                p[name] += this.poseV[name] * dt;
            }
            p.stretch = clamp(p.stretch, -.42, .42);
            if (this.phase !== 'carried') {
                this.rotV += ((rotTo - this.rot) * rotK - this.rotV * rotC) * dt;
                this.rot += this.rotV * dt;
            }

            if (now > this.nextBlink) this.nextBlink = now + .14 + 2 + 3 * this.random();
            const until = this.nextBlink - now;
            this.blink = until < .14 ? Math.sin(until / .14 * Math.PI) : 0;
        }

        actGrounded(want, home, t, now) {
            if (this.leap) Object.assign(want, { stretch: .1, foot: 2.6 });
            if (this.phase === 'landed') {
                if (t < .07) Object.assign(want, { rise: .5, brow: -1 });
                if (this.gear === 'parachute') {
                    if (this.chute) this.actHauling(want, t);
                    // Down in one, cheeks full.
                    else if (t < HAUL + GULP + this.late + .12) Object.assign(want, { stretch: -.15, cheek: 2.4, brow: -.6, ear: -1.5, rise: 1.2 });
                }
                if (this.gear === 'plane' && this.sheet) {
                    // Leans back to stop it, stamps on the tail, and watches it come up.
                    const f = this.plane.face, slowing = t < SKID - .07;
                    if (this.sheet.stage === 'slide') {
                        want.stretch = slowing ? -.08 : -.26;
                        want.tip = -f * (slowing ? .24 : .06);
                        want.swish = 2 * f;
                    } else Object.assign(want, { gazeX: 1.2 * f, lift: 1.2, brow: 1.4 });
                }
                return;
            }
            const since = now - this.poked;
            if (since < .75) {
                // Ducks away from the finger, then springs back up, pleased.
                const duck = since < .1;
                if (!duck && this.leapt !== this.poked) { this.leapt = this.poked; this.startLeap(9); }
                if (duck) want.stretch = -.22;
                want.tip = duck ? -.2 * this.pokedFrom : 0;
                Object.assign(want, { cheek: 2, smile: 20, rise: duck ? .8 : 2.6, brow: duck ? -.6 : .8, ear: duck ? -1.5 : 1.6 });
                return;
            }
            const p = this.pointer, eye = this.centre();
            if (p) {
                const near = 1 - smoothstep(30, 120, Math.hypot(p.x - eye.x, p.y - eye.y));
                want.gazeX = clamp((p.x - eye.x) / 80, -1.9, 1.9);
                want.lift = clamp((eye.y - p.y) / 90, -1, 1.3);
                want.ear = 1.8 * near;
                want.brow = .3 * Math.max(0, want.lift) + .7 * near;
                want.cheek = .9 * near;
                want.smile = 10 * near;
                want.tip = .035 * want.gazeX;
            }
        }

        // Nook watches the canopy flop past and hang there, then takes a breath and sucks it down
        // like a noodle.
        actHauling(want, t) {
            const { side, stage, nodes } = this.chute;
            if (stage === 'haul') {
                const u = this.chute.clock / this.chute.duration;
                Object.assign(want, { stretch: .15 + .09 * u, brow: 2.4, ear: 2.6, lift: 1.2, gazeX: .9 * side * (1 - u), rise: 4.8, tip: -.07 * side });
            } else if (t > .07) {
                if (t > (this.chute.over ? .8 : .6) && !this.chute.blinked) { this.chute.blinked = true; this.nextBlink = this.time + .14; }
                const eye = this.centre(), at = nodes[nodes.length >> 1], { over, haul } = this.chute, breath = smoothstep(haul - .13, haul - .05, t);
                // Leans out to see where it went.
                const peer = over ? smoothstep(.3, .5, t) * (1 - breath) : 0;
                Object.assign(want, {
                    gazeX: clamp((at.x - eye.x) / 26, -1.7, 1.7), lift: clamp((eye.y - at.y) / 34, -1, 1.3),
                    brow: .8 + .6 * peer, ear: .8 + .6 * peer, tip: (.05 + .1 * peer) * side, stretch: .02 - .16 * breath,
                });
            }
        }

        // --- Props ---

        swallow() {
            this.poseV.stretch -= 4.5;
            this.poseV.brow -= 22;
            this.poseV.ear += 14;
        }

        // Out from both feet, unless told where else to start.
        tickOff({ x, y }, count, strength, { from = 13, sides = [-1, 1] } = {}) {
            for (const side of sides) {
                for (let i = 0; i < count; i++) {
                    const a = -.22 - .42 * i;
                    this.ticks.push({
                        x: x + side * from * this.scale, y: y - 2, dx: side * Math.cos(a), dy: Math.sin(a),
                        reach: (11 + 5 * strength) * (1 - .18 * i), age: -.02 * i, life: .28,
                    });
                }
            }
        }

        // Caught mid-flight: put everything back in the folder rather than dropping it.
        stowProps() {
            if (this.chute && this.chute.stage !== 'haul') this.chute.pullIn(.24);
            if (this.rope) { this.rope.stage = 'back'; this.rope.clock = 0; }
            if (this.sheet && this.sheet.stage !== 'stow') this.stowSheet(.2);
        }

        stowSheet(duration) {
            const s = this.sheet;
            const at = s.at || this.pocket();
            Object.assign(s, { stage: 'stow', clock: 0, duration, from: { x: at.x, y: at.y, rot: at.rot || 0, fold: s.fold, face: s.face ?? 1, size: s.size ?? 1 } });
        }

        // Up over the brow and down into the pocket.
        intoPocket(from, u) {
            const to = this.pocket(), rise = 24 * this.scale;
            return {
                x: bez(from.x, lerp(from.x, to.x, .25), to.x, to.x, u),
                y: bez(from.y, Math.min(from.y, to.y) - rise, to.y - rise, to.y + 9 * this.scale, u),
            };
        }

        stepProps(dt) {
            const S = this.scale;
            for (const k of this.ticks) k.age += dt;
            this.ticks = this.ticks.filter(k => k.age < k.life);
            for (const k of this.trail) k.age += dt;
            this.trail = this.trail.filter(k => k.age < TRAIL);
            if (this.chute && this.chute.step(dt)) {
                this.chute = null;
                this.swallow();
                this.poseV.stretch -= 5;
            }
            if (this.rope) this.stepRope(dt);
            if (this.sheet) this.stepSheet(dt);
        }

        stepRope(dt) {
            const r = this.rope, home = this.world.home(), hand = this.pocket();
            r.clock += dt;
            if (r.stage === 'aim') r.tip = hand;
            else if (r.stage === 'cast') {
                const u = clamp((this.phaseTime - r.began) / r.duration, 0, 1);
                const e = 1 - (1 - u) ** 1.3;
                r.tip = { x: lerp(r.from.x, home.x, e), y: lerp(r.from.y, home.y - 2, e) - 34 * Math.sin(e * Math.PI) };
                r.wave = 9 * (1 - u) + 2;
            } else if (r.stage === 'taut') {
                r.tip = { x: home.x, y: home.y - 2 };
                const since = this.time - r.pluck;
                r.wave = 6 * Math.exp(-16 * since) * Math.cos(since * 52);
            } else {
                const k = chase(9 + 90 * r.clock, dt);
                r.tip = { x: lerp(r.tip.x, hand.x, k), y: lerp(r.tip.y, hand.y + 3 * this.scale, k) };
                r.wave = 4 * Math.sin(r.clock * 16) * Math.exp(-5 * r.clock);
                if (Math.hypot(r.tip.x - hand.x, r.tip.y - hand.y) < 5 * this.scale && r.clock > .05 || r.clock > .15) {
                    this.rope = null;
                    this.poseV.brow += 4;
                }
            }
        }

        stepSheet(dt) {
            const s = this.sheet, S = this.scale;
            s.clock += dt;
            const under = this.spot([16, 28.5]);
            if (s.stage === 'fold') {
                // Out of the pocket, round behind Nook and under its feet, folding on the way.
                const u = smoothstep(0, .2, s.clock), f = this.plane.facing;
                const local = [bez(18.5, 18.5, 16 - 24 * f, 16, u), bez(8, -20, 12, 28.5, u)];
                s.at = { ...this.spot(local), rot: this.rot + this.turn - f * 1.4 * Math.sin(u * Math.PI) };
                s.fold = smoothstep(.07, .21, s.clock);
                s.face = this.plane.face;
                s.size = 1;
            } else if (s.stage === 'slide') {
                // Still under its feet while Nook skids; the stamp on its tail flips it up.
                s.at = { ...under, rot: this.rot };
                s.face = this.plane.face;
                if (s.clock > SKID) { this.stowSheet(.34); this.startLeap(15); }
            } else {
                const u = Math.min(1, s.clock / s.duration), e = u * u * (3 - 2 * u);
                s.at = { ...this.intoPocket(s.from, e), rot: s.from.rot - Math.sign(s.from.face) * TAU * (1 - (1 - u) ** 1.5) };
                s.fold = s.from.fold * (1 - smoothstep(.1, .7, u));
                s.face = s.from.face;
                s.size = lerp(s.from.size, .8, e);
                if (u === 1) { this.sheet = null; this.swallow(); }
            }
        }
    }

    return { Pilot, HALF_U, TRAIL };
});
