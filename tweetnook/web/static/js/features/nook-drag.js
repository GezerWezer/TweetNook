'use strict';

/**
 * Lets Nook be picked up, thrown and poked in Setup and on the About page. Each page's own Nook, an
 * SVG playing that page's animations, stays in charge while Nook stands in its spot. While it is
 * held, on its way back, poked or watching the pointer, a Pilot (nook/pilot.js) draws it on a canvas
 * over the whole window, so it can leave the dialog. The desktop themes add a layer over the canvas
 * for Nook in their own artwork (nook/pilot-skins.js).
 *
 * The dock is where the page keeps Nook. The pilot lives in a space whose origin is the dock's foot
 * point, at one fixed scale, and the canvas transform maps that space to the dock. So Nook follows
 * the dock when it moves or resizes, and weighs the same at every size.
 *
 * A page calls watch() with its player while its Nook is on show and unwatch() when it isn't, takes
 * its frames through frame(), and calls stepAside() once it has started an animation.
 */
const nookDrag = (() => {
    const SCALE = 1.6;
    const FEET = 27 / 32;         // the ground, as a fraction of the dock's height
    const DOCK_U = 32 * SCALE;    // the dock's width in the pilot's space
    const BODY = { y: -11 * SCALE, r: 15 * SCALE };   // Nook standing in its spot
    const SLACK = 4;              // px a press may wander and still be a poke
    const PLANE_AT = 900;         // px/s across, however large Nook is drawn
    const HOP_TO = 70;            // as far as Nook hops where it could roll, pilot units
    const NOTICE = 95;            // how near the pointer comes before Nook looks up, pilot units
    const WATCH = 1500;           // ms Nook goes on watching a pointer that has stopped
    const REGAIN = 500;           // ms back home before the pointer can draw Nook's eye again
    const BLEND = 220;            // ms from the canvas pose into an animation the page starts
    const WIDE = { left: -1e4, right: 1e4, y: 0 };
    const CONTROLS = 'button, a, input, textarea, label, summary, [role="button"]';
    const shown = element => Boolean(element?.getClientRects().length);

    // find() returns null while the page's Nook isn't on screen.
    const PAGES = {
        // Setup can open over Settings, so it comes first.
        setup: {
            player: null,
            find() {
                const dock = document.querySelector('.setup-nook');
                if (!shown(dock)) return null;
                const shell = dock.closest('.setup-modal-shell');
                const has = (element, ...names) => names.some(name => element.classList.contains(name));
                return {
                    dock, shell, svg: dock.querySelector('svg'), content: dock.closest('.setup-modal-content'),
                    box: dock.getBoundingClientRect(),
                    title: has(shell, 'is-welcome') ? shell.querySelector('#setup-welcome-title') : null,
                    // Between the welcome page and the first step, setup-nook.js moves the dock.
                    busy: has(dock, 'is-unframed', 'is-offstage') || has(shell, 'is-arriving'),
                    covered: [...shell.querySelectorAll('.setup-confirm')].some(shown),
                };
            },
        },
        about: {
            player: null,
            // The avatar's frame stays on the page, empty, while Nook is out of it.
            find() {
                const dock = document.querySelector('.nook-about-avatar');
                if (!shown(dock)) return null;
                const r = dock.getBoundingClientRect(), edge = parseFloat(getComputedStyle(dock).borderLeftWidth) || 0;
                return {
                    dock, shell: dock.closest('.nook-settings-shell'), svg: dock, content: dock.closest('.nook-about'),
                    box: { left: r.left + edge, top: r.top + edge, width: r.width - 2 * edge, height: r.height - 2 * edge },
                    title: null, busy: false, covered: false,
                };
            },
        },
    };

    let pilot = null;
    let page = null;              // the page the pilot belongs to
    let view = null;              // where the dock is on screen, and the pilot's scale there
    let canvas = null, ctx = null, colors = null;
    let skins = null, skin = null;   // the desktop themes' layer, and whether this theme uses it
    let hidden = null;            // the SVG the canvas stands in for
    let press = null;             // the pointer that is down on Nook, held once it has moved
    let pointer = null;
    let near = -Infinity;         // when the pointer last moved close by
    let awayAt = -Infinity;       // when Nook was last out of its spot
    let last = 0, rafId = 0;
    let swallow = false;          // the click that ends a press is still to come
    let leaving = null;           // the canvas pose a page's animation is blending out of
    let listening = null;
    const now = () => performance.now();

    // --- Where Nook lives ---

    function measure() {
        for (const candidate of Object.values(PAGES)) {
            const at = candidate.player && candidate.find();
            if (!at) continue;
            const { left, top, width, height } = at.box;
            return { ...at, page: candidate, x: left + width / 2, y: top + height * FEET, k: width / DOCK_U };
        }
        return null;
    }

    const local = p => ({ x: (p.x - view.x) / view.k, y: (p.y - view.y) / view.k });
    const fromBody = p => Math.hypot(p.x, p.y - BODY.y);

    const world = {
        gear: null,
        home: () => ({ x: 0, y: 0 }),
        bounds: () => ({
            left: -view.x / view.k, top: -view.y / view.k,
            right: (innerWidth - view.x) / view.k, bottom: (innerHeight - view.y) / view.k,
        }),
        // On the welcome page Nook stands on the title. Elsewhere there is nothing underneath, so
        // the ledge is its own spot, except that a canopy or a paper plane needs floor to lie on.
        ledge() {
            if (pilot?.chute || pilot?.gear === 'parachute' || pilot?.gear === 'plane') return WIDE;
            if (!view.title) return { left: -DOCK_U / 2, right: DOCK_U / 2, y: 0 };
            const range = document.createRange();
            range.selectNodeContents(view.title);
            const r = range.getBoundingClientRect();
            return { left: (r.left - view.x) / view.k, right: (r.right - view.x) / view.k, y: 0 };
        },
    };

    // --- Trading places with the page's Nook ---

    // What the page's Nook is doing: standing at rest, holding a loop, or part-way through a clip.
    function playing(player = page?.player) {
        if (!player || player.isIdle()) return 'rest';
        return player.state(now()).at(-1).loop ? 'loop' : 'clip';
    }

    const away = () => Boolean((pilot && !pilot.isHome) || press);

    function takeOver() {
        if (pilot) return;
        page = view.page;
        pilot = new window.NookPilot.Pilot(world, { scale: SCALE });
        if (!canvas) {
            canvas = document.createElement('canvas');
            canvas.className = 'nook-flight';
            canvas.setAttribute('aria-hidden', 'true');
            ctx = canvas.getContext('2d');
        }
        readColors();
        assume(frame(page.player, now(), colors));
        document.body.append(canvas);
        last = now();
        paint();
        hide(view.svg);
        rafId ||= requestAnimationFrame(tick);
    }

    function hide(svg) {
        if (hidden === svg) return;
        hidden?.classList.remove('is-nook-out');
        hidden = svg;
        svg?.classList.add('is-nook-out');
    }

    // Starts the pilot from the player's frame, so an idle animation caught part-way eases to rest.
    function assume({ body, face, eyes }) {
        const { pose } = pilot;
        pilot.at = { x: body.shiftX * SCALE, y: -body.hop * SCALE };
        pilot.rot = body.tilt * Math.PI / 180;
        Object.assign(pose, {
            stretch: body.stretch, ear: face.ear, earShift: face.earShift, brow: face.brow,
            cheek: face.cheek, smile: face.smile, foot: face.footLift,
        });
        // Anything other than the arch (a cross, a heart) has no counterpart on the canvas.
        if (eyes.length === 1 && eyes[0].arch) [pose.rise, pose.gazeX, pose.lift, pose.slant, pose.wide] = eyes[0].arch;
    }

    // The pilot standing in its spot, as one of the player's frames.
    function standing() {
        const p = pilot.pose, cheek = p.cheek > 0 ? 1.4 * Math.tanh(p.cheek / 1.4) : Math.max(p.cheek, -4);
        const rest = window.NookPlayer.neutralMix();
        return {
            ...rest, neutral: false,
            body: { ...rest.body, hop: pilot.jump / SCALE, stretch: p.stretch, tilt: pilot.rot * 180 / Math.PI, baseY: 27, pivotY: 16 },
            face: { ...rest.face, ear: p.ear, earShift: p.earShift, brow: p.brow, cheek, smile: Math.min(p.smile, 22), footLift: p.foot },
            eyes: [{ arch: [p.rise * (1 - pilot.blink) + 0.5 * pilot.blink, p.gazeX, p.lift + 0.7 * Math.max(0, cheek), p.slant, p.wide], op: 1 }],
        };
    }

    // `started`: the page has just begun something, so Nook goes into it from however it stands.
    function handBack(started = false) {
        if (!pilot) return;
        const { player } = page;
        if (player && playing() !== 'rest') {
            leaving = { player, at: now(), mix: standing() };
            // A loop that was already running opens from its start rather than mid-pose.
            const voice = player.state(now()).at(-1);
            if (voice.loop && !started) player.play(voice.id, { now: now(), loop: true, from: 'start', blend: 0 });
        }
        pilot = null;
        canvas.remove();
        skins?.el.remove();
        hide(null);
    }

    function drop() {
        press = null;
        setCursor('');
        handBack();
    }

    // Standing still, in the pose the SVG rests in.
    function settled() {
        const p = pilot.pose;
        return pilot.isHome && !pilot.leap && pilot.time - pilot.poked > 1
            && Math.abs(p.gazeX) < 0.12 && Math.abs(p.lift) < 0.1 && Math.abs(p.ear) < 0.15 && Math.abs(p.smile) < 1
            && Math.abs(p.brow) < 0.12 && Math.abs(pilot.rot) < 0.012 && Math.hypot(pilot.at.x, pilot.at.y) < 0.4;
    }

    function frame(player, t, palette, opts) {
        const next = player.frameMix(t, palette, opts);
        if (leaving?.player !== player) return next;
        const u = (t - leaving.at) / BLEND;
        if (u < 1) return window.NookPlayer.mix(leaving.mix, next, window.NookRig.smoothstep(0, 1, u));
        leaving = null;
        return next;
    }

    // --- Drawing ---

    // Mixed by painting both colours, since a theme can write them in any CSS notation.
    function mixer() {
        const probe = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
        const rgb = color => {
            probe.fillStyle = color;
            probe.fillRect(0, 0, 1, 1);
            return [...probe.getImageData(0, 0, 1, 1).data].slice(0, 3);
        };
        const mixed = new Map();
        return (a, b, t) => {
            if (!mixed.has(t)) {
                const from = rgb(a), to = rgb(b);
                mixed.set(t, `rgb(${from.map((v, i) => Math.round(v + (to[i] - v) * t)).join(' ')})`);
            }
            return mixed.get(t);
        };
    }

    function readColors() {
        const read = (element, name) => getComputedStyle(element).getPropertyValue(name).trim();
        const sprites = window.NookPixel.palette(document.documentElement.dataset?.theme), glass = read(view.dock, '--nook-ink');
        if (sprites || glass) {
            skins ||= window.NookPilotSkins.create(document);
            skins.wear(sprites);
            if (canvas.isConnected && !skins.el.isConnected) canvas.after(skins.el);
        } else skins?.el.remove();
        skin = sprites || glass ? skins : null;
        const bg = read(view.dock, '--dialog-bg') || read(view.dock, '--bg-primary');
        const props = glass && skin.el.isConnected ? skin.propColors(read) : null;
        const text = props?.text || read(view.dock, '--text-primary'), accent = props?.accent || read(view.dock, '--accent-color');
        if (colors?.bg === bg && colors.text === text && colors.accent === accent) return;
        colors = window.NookPilotDraw.palette(bg, text, accent, mixer());
    }

    function paint() {
        const d = devicePixelRatio, w = Math.round(innerWidth * d), h = Math.round(innerHeight * d);
        if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
        readColors();
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.clearRect(0, 0, w, h);
        ctx.save();
        // In its spot Nook scrolls away under the dialog's header like the rest of the page.
        const r = pilot.isHome ? view.content.getBoundingClientRect() : null;
        if (r) {
            ctx.beginPath();
            ctx.rect(r.left * d, r.top * d, r.width * d, r.height * d);
            ctx.clip();
        }
        ctx.setTransform(d * view.k, 0, 0, d * view.k, view.x * d, view.y * d);
        window.NookPilotDraw.draw(ctx, pilot, colors, skin);
        ctx.restore();
        if (!skin) return;
        const c = pilot.centre(), half = DOCK_U / 2;
        skin.show(pilot, { x: view.x + (c.x - half) * view.k, y: view.y + (c.y - half) * view.k, unit: SCALE * view.k },
            r && [r.top, innerWidth - r.right, innerHeight - r.bottom, r.left]);
    }

    function tick(t) {
        rafId = 0;
        if (!pilot) return;
        view = measure();
        if (view?.page !== page || nookMotion.still()) { drop(); return; }
        hide(view.svg);
        const dt = Math.min(0.05, (t - last) / 1000);
        last = t;
        // The dock can move under a hand that is holding still.
        if (press?.held) pilot.grip.p = pilot.reach(local(press.at));
        if (away()) awayAt = t;
        const watching = pointer && t - near < WATCH && !view.covered;
        pilot.look(watching ? local(pointer) : null);
        if (dt > 0) pilot.advance(dt);
        // The page also starts things on its own timers, such as the bonk after a password mismatch.
        const voice = page.player.state(t).at(-1);
        if (!away() && voice && voice.t < 80 && playing() !== 'rest' && !voice.id.startsWith('idle-')) {
            handBack(true);
            return;
        }
        if (!press && !watching && settled() && (view.covered || playing() !== 'clip')) {
            handBack();
            return;
        }
        paint();
        rafId = requestAnimationFrame(tick);
    }

    // --- The hand ---

    function setCursor(name) {
        document.documentElement.classList.toggle('is-nook-grab', name === 'grab');
        document.documentElement.classList.toggle('is-nook-grabbing', name === 'grabbing');
    }

    // Whether this event is on Nook. In its spot, the page's controls and anything on top win.
    function onNook(e) {
        view = measure();
        if (!view || view.busy || nookMotion.still()) return false;
        const slack = (e.pointerType === 'touch' ? 14 : 4) / view.k, p = local({ x: e.clientX, y: e.clientY });
        if (pilot && !pilot.isHome) return pilot.hit(p, slack);
        if (!view.content?.contains(e.target) || view.covered || e.target.closest(CONTROLS)) return false;
        return fromBody(p) < BODY.r + slack;
    }

    // The pointer's speed over the last moments of the press, in the pilot's space.
    function throwSpeed(t) {
        press.path = press.path.filter(point => t - point.t < 90);
        const a = press.path[0], b = press.path.at(-1);
        if (!a || a === b) return { x: 0, y: 0 };
        const dt = Math.max(16, b.t - a.t) / 1000 * view.k;
        return { x: (b.x - a.x) / dt, y: (b.y - a.y) / dt };
    }

    function pickUp(p) {
        takeOver();
        press.held = true;
        near = -Infinity;
        pilot.grab(local(p));
        setCursor('grabbing');
    }

    // Level with its spot Nook hops home from close by. From further off it rolls, but only along
    // the dialog and never on the welcome page. Null leaves the choice to the pilot.
    function gearFor(v) {
        const above = -pilot.at.y, aside = Math.abs(pilot.at.x);
        if (above >= 64) return Math.abs(v.x) * view.k > PLANE_AT ? 'plane' : null;
        // Held by the scruff Nook hangs lower than it stands, so barely lifted still counts as level.
        if (above <= -26) return null;
        const c = pilot.centre(), x = view.x + c.x * view.k, y = view.y + c.y * view.k, r = view.shell.getBoundingClientRect();
        const inside = x > r.left && x < r.right && y > r.top && y < r.bottom;
        if (inside && !view.title) return aside < HOP_TO ? 'hop' : 'roll';
        return aside < 150 ? 'hop' : null;
    }

    function letGo(v) {
        const { held } = press;
        press = null;
        setCursor('');
        if (held) {
            world.gear = gearFor(v);
            pilot.release(v);
            return;
        }
        takeOver();
        near = now();
        pilot.look(pointer && local(pointer));
        pilot.poke();
    }

    function own(e) {
        e.preventDefault();
        e.stopImmediatePropagation();
    }

    function onDown(e) {
        swallow = false;
        if (press) { own(e); return; }
        if (e.button !== 0 || !onNook(e)) return;
        own(e);
        const at = { x: e.clientX, y: e.clientY };
        pointer = at;
        press = { id: e.pointerId, start: at, at, held: false, path: [{ ...at, t: e.timeStamp }] };
        // Throws for a pointer that is already gone; the press then ends with its next event.
        try { document.documentElement.setPointerCapture(e.pointerId); } catch { /* not capturable */ }
        if (pilot && !pilot.isHome) pickUp(at);
    }

    function onMove(e) {
        const at = { x: e.clientX, y: e.clientY };
        pointer = e.pointerType === 'touch' ? null : at;
        if (!press) {
            setCursor(onNook(e) ? 'grab' : '');
            if (!pointer || !view || view.busy || view.covered || nookMotion.still() || fromBody(local(at)) > NOTICE) return;
            // Only a move made once Nook is home and steady counts, or it would land and glance
            // after a pointer that has already left.
            if (away() || now() - awayAt < REGAIN) return;
            near = now();
            // Nook looks up from rest, never out of the middle of something the page asked for.
            if (!pilot && playing(view.page.player) === 'rest' && view.content?.contains(e.target)) takeOver();
            return;
        }
        if (e.pointerId !== press.id) return;
        own(e);
        press.at = at;
        view = measure();
        if (!view) { drop(); return; }
        if (!press.held) {
            if (Math.hypot(at.x - press.start.x, at.y - press.start.y) < SLACK) return;
            if (view.busy) { press = null; return; }
            pickUp(press.start);
        }
        press.path.push({ ...at, t: e.timeStamp });
        pilot.drag(local(at), throwSpeed(e.timeStamp));
    }

    // `cancelled`: the browser took the pointer away, so Nook is let go without a throw.
    function onUp(e, cancelled) {
        if (!press || e.pointerId !== press.id) return;
        own(e);
        // The click that follows would land on whatever is under Nook, or close the dialog.
        swallow = true;
        setTimeout(() => { swallow = false; }, 60);
        view = measure();
        if (!view || (view.busy && !press.held)) { drop(); return; }
        if (cancelled && !press.held) { press = null; return; }
        letGo(cancelled ? { x: 0, y: 0 } : throwSpeed(e.timeStamp));
    }

    function onClick(e) {
        if (!swallow && !(away() && view?.svg?.contains(e.target))) return;
        swallow = false;
        own(e);
    }

    // Escape puts Nook down before it closes anything.
    function onKey(e) {
        if (e.key !== 'Escape' || !press) return;
        own(e);
        if (press.held) letGo({ x: 0, y: 0 });
        else press = null;
    }

    // Only while a page shows Nook: a touch listener that may cancel the touch slows the feed's scrolling.
    function listen() {
        if (listening) return;
        listening = new AbortController();
        const on = (type, handler, target = window) => target.addEventListener(type, handler, { capture: true, passive: false, signal: listening.signal });
        on('pointerdown', onDown);
        on('pointermove', onMove);
        on('pointerup', e => onUp(e, false));
        on('pointercancel', e => onUp(e, true));
        // Keeps focus in the field being typed in, and the drag from selecting text or scrolling.
        on('mousedown', e => { if (press) own(e); });
        on('touchstart', e => { if (press) e.preventDefault(); });
        on('click', onClick);
        on('keydown', onKey);
        on('blur', e => { if (e.target === window && press?.held) letGo({ x: 0, y: 0 }); });
        on('pointerleave', e => { if (e.target === document.documentElement && !press) pointer = null; }, document.documentElement);
    }

    return {
        watch(name, player) {
            PAGES[name].player = player;
            listen();
        },

        unwatch(name) {
            if (!PAGES[name].player) return;
            if (page === PAGES[name] || view?.page === PAGES[name]) drop();
            PAGES[name].player = null;
            if (Object.values(PAGES).some(other => other.player)) return;
            listening.abort();
            listening = null;
            setCursor('');
        },

        // The player's frame at `t`, eased out of the pose Nook had on the canvas.
        frame,

        // Whether this player's Nook is out of its spot or under a hand.
        isOut(player) {
            return away() && (pilot ? page : view?.page)?.player === player;
        },

        // The page has started an animation, so its own Nook goes on from the canvas's pose. A Nook
        // that is out of its spot finds its way back first.
        stepAside(player) {
            if (pilot && page.player === player && !away() && playing() !== 'rest') handBack(true);
        },
    };
})();
