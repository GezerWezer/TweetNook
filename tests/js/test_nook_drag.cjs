'use strict';
// The Nook that can be picked up: nook/pilot.js flies it home from wherever it is let go, and
// features/nook-drag.js trades places with a page's own Nook while it is out of its spot.
const assert = require('node:assert/strict');
const path = require('node:path');
const { browserContext, loadScripts, nookIdleAnims, nookScripts, preloadNook, test, run } = require('./web_harness.cjs');

const nook = name => require(path.join(__dirname, '..', '..', 'tweetnook', 'web', 'static', 'js', 'nook', `${name}.js`));
const { Pilot } = nook('pilot');
const { COLORS, mount } = require('./nook_svg_check.cjs');
const FRAME = 1 / 60;
const ROOM = { left: 0, top: 0, right: 1000, bottom: 600 };
const HOME = { x: 700, y: 400 };

function pilotIn({ home = HOME, gear, ledge = { left: -1e4, right: 1e4 } } = {}) {
    const world = { home: () => home, bounds: () => ROOM, ledge: () => ({ ...ledge, y: home.y }) };
    if (gear) world.gear = gear;
    return new Pilot(world, { random: () => 0.5 });
}

// Picks Nook up, carries it to `to` over half a second, holds it there and throws it at `v`.
function throwFrom(pilot, to, v = { x: 0, y: 0 }) {
    const from = pilot.centre();
    pilot.grab(from);
    for (let i = 1; i <= 30; i++) {
        pilot.drag({ x: from.x + (to.x - from.x) * i / 30, y: from.y + (to.y - from.y) * i / 30 }, { x: 0, y: 0 });
        pilot.advance(FRAME);
    }
    for (let i = 0; i < 30; i++) pilot.advance(FRAME);
    pilot.release(v);
}

// Runs until Nook is home, checking every frame. Returns the seconds it took.
function flyHome(pilot, label) {
    let was = pilot.centre();
    for (let i = 1; i <= 60 * 8; i++) {
        pilot.advance(FRAME);
        const c = pilot.centre();
        const numbers = [c.x, c.y, pilot.rot, pilot.jump, ...Object.values(pilot.pose)];
        assert.ok(numbers.every(Number.isFinite), `${label}: not a number at frame ${i}`);
        // Faster than anything here can fall, so it would be a jump rather than movement.
        assert.ok(Math.hypot(c.x - was.x, c.y - was.y) < 3000 * FRAME, `${label}: jumped at frame ${i}`);
        assert.ok(c.x > ROOM.left - 1 && c.x < ROOM.right + 1 && c.y > ROOM.top - 1 && c.y < ROOM.bottom + 1, `${label}: left the window at frame ${i}`);
        was = c;
        if (pilot.isHome) return i * FRAME;
    }
    return assert.fail(`${label}: never got home`);
}

test('Nook gets home from anywhere it is thrown, without jumping or leaving the window', () => {
    const gears = new Set();
    for (const x of [40, 300, 640, 700, 760, 960]) {
        for (const y of [60, 200, 365, 560]) {
            for (const v of [{ x: 0, y: 0 }, { x: 1400, y: -400 }, { x: -1400, y: 200 }]) {
                const pilot = pilotIn();
                throwFrom(pilot, { x, y }, v);
                gears.add(pilot.gear);
                const label = `${pilot.gear} from ${x},${y} at ${v.x},${v.y}`;
                flyHome(pilot, label);
                for (let i = 0; i < 60; i++) pilot.advance(FRAME);
                assert.ok(Math.hypot(pilot.at.x - HOME.x, pilot.at.y - HOME.y) < 1, `${label}: stands ${pilot.at.x},${pilot.at.y}`);
                assert.ok(Math.abs(pilot.rot + pilot.turn) < 0.02, `${label}: stands crooked`);
                assert.deepEqual([pilot.chute, pilot.rope, pilot.sheet], [null, null, null], `${label}: put its props away`);
            }
        }
    }
    assert.deepEqual([...gears].sort(), ['hop', 'parachute', 'plane', 'roll', 'thread']);
});

test('a host can choose the roll, and a parachute hangs off the end of a short ledge', () => {
    const roller = pilotIn({ gear: 'roll' });
    throwFrom(roller, { x: 300, y: 380 });
    assert.equal(roller.gear, 'roll');
    flyHome(roller, 'roll');

    const faller = pilotIn({ gear: 'parachute', ledge: { left: HOME.x - 26, right: HOME.x + 26 } });
    throwFrom(faller, { x: 600, y: 100 });
    let lowest = 0;
    for (let i = 0; i < 60 * 8 && !faller.isHome; i++) {
        faller.advance(FRAME);
        if (faller.phase === 'landed' && faller.chute) lowest = Math.max(lowest, ...faller.chute.nodes.map(node => node.y));
    }
    assert.ok(faller.isHome);
    assert.ok(lowest > HOME.y + 10, 'the canopy hangs below the ledge');
});

test('Nook can be caught out of every way home and thrown again', () => {
    for (const gear of ['hop', 'roll', 'thread', 'plane', 'parachute']) {
        for (const wait of [2, 10, 25, 45, 80]) {
            const pilot = pilotIn({ gear });
            throwFrom(pilot, { x: 420, y: 160 });
            for (let i = 0; i < wait; i++) pilot.advance(FRAME);
            const before = pilot.centre();
            pilot.grab(before);
            const after = pilot.centre();
            assert.ok(Math.hypot(after.x - before.x, after.y - before.y) < 1, `${gear} after ${wait}: moved when caught`);
            assert.equal(pilot.phase, 'carried', `${gear} after ${wait}: flew on when caught`);
            // Towards the middle of the room, so its edges don't hold Nook back.
            const hand = { x: before.x + (before.x < 500 ? 90 : -90), y: before.y + (before.y < 300 ? 60 : -60) };
            for (let i = 1; i <= 10; i++) {
                pilot.drag({ x: before.x + (hand.x - before.x) * i / 10, y: before.y + (hand.y - before.y) * i / 10 }, { x: 0, y: 0 });
                pilot.advance(FRAME);
            }
            const carried = pilot.centre();
            // It hangs a little off the hand that holds it.
            assert.ok(Math.hypot(carried.x - hand.x, carried.y - hand.y) < 15, `${gear} after ${wait}: left behind by the hand`);
            pilot.release({ x: 0, y: 0 });
            flyHome(pilot, `${gear} caught after ${wait} frames`);
        }
    }
});

test('held still Nook only blinks, and only a hard shake shocks it', () => {
    const pilot = pilotIn();
    const middle = { x: 400, y: 250 };
    pilot.grab(pilot.centre());
    // `speed`: the fastest the hand goes, back and forth `reach` px either side.
    const shake = (speed, seconds, reach = 60) => {
        let shocked = 0;
        const rate = speed / reach;
        for (let i = 0; i < seconds / FRAME; i++) {
            const t = i * FRAME;
            pilot.drag({ x: middle.x + reach * Math.sin(rate * t), y: middle.y }, { x: speed * Math.cos(rate * t), y: 0 });
            pilot.advance(FRAME);
            if (pilot.pose.round > 0.5) shocked++;
        }
        return shocked;
    };
    shake(0, 2);
    const poses = [], blinks = [];
    // Longer than the longest wait between two blinks.
    for (let i = 0; i < 330; i++) { pilot.advance(FRAME); poses.push({ ...pilot.pose, rot: pilot.rot }); blinks.push(pilot.blink); }
    for (const name of Object.keys(poses[0])) {
        const values = poses.map(pose => pose[name]);
        assert.ok(Math.max(...values) - Math.min(...values) < 0.05, `${name} moved while held still`);
    }
    const shut = blinks.findIndex(blink => blink > 0.8);
    assert.ok(shut > 0 && blinks.slice(0, shut).includes(0) && blinks.slice(shut).includes(0), 'the eye shuts and opens again');
    assert.ok(blinks.filter(blink => blink > 0).length < 330 / 10, 'the eye is open nearly all the time');
    assert.equal(shake(400, 1.5), 0, 'an ordinary drag does not shock Nook');
    assert.ok(shake(1300, 1.5) > 45, 'a hard shake does');
});

test('a pixel Nook standing on the canvas is the sprite the page draws', () => {
    for (const theme of ['windows-95', 'steam-green']) {
        const { renderer, nodes } = mount({ theme });
        renderer.apply(nook('player').neutralMix(), COLORS);
        const [, folder, eye] = nodes().body.children;
        const flying = nook('pilot-skins').pixels(pilotIn(), nook('pixel').palette(theme));
        // The case's details sit in a group of their own, for a Nook that is turned.
        assert.equal(flying.replace(/<g transform="matrix[^>]*>(.*?)<\/g>/, '$1'), folder.innerHTML + eye.innerHTML, theme);
    }
});

test('a pixel Nook keeps every pixel and an upright grid on each way home', () => {
    const { pixels } = nook('pilot-skins'), sprites = nook('pixel').palette('windows-95');
    let tilted = 0;
    for (const gear of ['hop', 'roll', 'thread', 'plane', 'parachute']) {
        const pilot = pilotIn({ gear });
        throwFrom(pilot, { x: 300, y: 160 }, { x: 900, y: -300 });
        for (let i = 0; i < 60 * 8 && !pilot.isHome; i++) {
            pilot.advance(FRAME);
            const markup = pixels(pilot, sprites);
            assert.doesNotMatch(markup, /NaN|matrix|rotate/, `${gear} at frame ${i}`);
            if (Math.abs(Math.sin(pilot.rot + pilot.turn)) > 0.5) tilted++;
            // The grid runs from -16 to 80. Ink in its outermost cells would have been cut off.
            const runs = [...markup.matchAll(/M(-?\d+) (-?\d+)h(\d+)v1/g)];
            assert.ok(runs.length, `${gear} at frame ${i}: drew nothing`);
            for (const [, x, y, w] of runs) {
                assert.ok(+x > -16 && +x + +w < 80 && +y > -16 && +y < 79, `${gear} at frame ${i}: cut off at ${x},${y}`);
            }
        }
    }
    assert.ok(tilted > 30, 'the ways home turn Nook over');
});

// Setup's or About's Nook in a stub page, with a hand-driven clock and one tab's worth of window.
// `paints`: what the theme's stylesheet gives Nook, as [folder, eye].
async function makePage({ theme, paints = ['', ''] } = {}) {
    const ctx = browserContext();
    let clock = 0;
    let frames = [];
    const handlers = {};
    const listen = (type, handler, { signal } = {}) => {
        (handlers[type] ||= []).push(handler);
        signal?.addEventListener('abort', () => { handlers[type] = handlers[type].filter(other => other !== handler); });
    };
    const classes = () => {
        const names = new Set();
        return {
            add: (...more) => more.forEach(name => names.add(name)), remove: (...less) => less.forEach(name => names.delete(name)),
            contains: name => names.has(name), toggle(name, on) { if (on) names.add(name); else names.delete(name); },
        };
    };
    const element = (rect, more = {}) => ({
        classList: classes(), getBoundingClientRect: () => ({ right: rect.left + rect.width, bottom: rect.top + rect.height, ...rect }),
        getClientRects: () => [rect], contains(other) { return other === this || Boolean(more.children?.includes(other)); },
        closest: () => null, querySelectorAll: () => [], ...more,
    });
    // An avatar 100 px across, standing at 250,384 (27/32 of the way down its 100 px).
    const avatar = element({ left: 200, top: 300, width: 100, height: 100 });
    const body = element({ left: 180, top: 100, width: 600, height: 500 }, { children: [avatar] });
    avatar.closest = selector => (/nook-about|nook-settings-shell/.test(selector) ? body : null);
    const page = { avatar, open: true, canvas: null, layer: null };
    const paint = new Proxy({ getImageData: () => ({ data: [0, 0, 0, 255] }) }, { get: (own, key) => own[key] ?? (() => {}), set: () => true });
    ctx.innerWidth = 1000;
    ctx.innerHeight = 700;
    ctx.devicePixelRatio = 1;
    ctx.performance = { now: () => clock };
    ctx.requestAnimationFrame = fn => frames.push(fn);
    ctx.window.addEventListener = listen;
    ctx.document.documentElement.addEventListener = listen;
    ctx.document.documentElement.classList = classes();
    ctx.document.querySelector = selector => (selector === '.nook-about-avatar' && page.open ? avatar : null);
    ctx.document.createElement = () => {
        const canvas = {
            setAttribute() {}, getContext: () => paint, remove() { page.canvas = null; },
            get isConnected() { return page.canvas === canvas; }, after(layer) { page.layer = layer; },
        };
        return canvas;
    };
    ctx.document.createElementNS = (_, name) => {
        const el = {
            name, attrs: {}, children: [], style: {}, innerHTML: '',
            setAttribute(key, value) { el.attrs[key] = value; }, append(child) { el.children.push(child); },
            get isConnected() { return page.layer === el; }, remove() { if (page.layer === el) page.layer = null; },
        };
        return el;
    };
    ctx.document.body.append = canvas => { page.canvas = canvas; };
    ctx.document.documentElement.dataset = { theme };
    const own = { '--nook-ink': paints[0], '--nook-accent': paints[1] };
    ctx.getComputedStyle = () => ({ borderLeftWidth: '0px', getPropertyValue: name => own[name] ?? '#123456' });
    preloadNook(ctx);
    const loaded = loadScripts(ctx,
        [...nookScripts(nookIdleAnims()), 'features/nook-motion.js', 'features/nook-drag.js'],
        '({ NookRig, NookPlayer, NookPixel, NookPilot, NookPilotDraw, NookPilotSkins, NOOK_ANIMS, nookMotion, nookDrag })');
    Object.assign(ctx.window, loaded);
    const player = loaded.NookPlayer.create({ anims: loaded.NOOK_ANIMS, clipId: 'nook-about-player' });
    return Object.assign(page, {
        ...loaded, player,
        now: () => clock,
        setTheme(next, nextPaints = ['', '']) {
            ctx.document.documentElement.dataset.theme = next;
            [own['--nook-ink'], own['--nook-accent']] = nextPaints;
        },
        listeners: () => Object.values(handlers).flat().length,
        // Sends an event to the window's listeners; returns whether one of them claimed it.
        send(type, x, y, more = {}) {
            let claimed = false;
            const event = {
                type, clientX: x, clientY: y, pointerId: 1, pointerType: 'mouse', button: 0, timeStamp: clock, target: avatar,
                preventDefault() { claimed = true; }, stopImmediatePropagation() {}, ...more,
            };
            (handlers[type] || []).forEach(handler => handler(event));
            return claimed;
        },
        step(ms) {
            for (const end = clock + ms; clock < end;) {
                clock += 16;
                const due = frames;
                frames = [];
                due.forEach(fn => fn(clock));
            }
        },
        out: () => Boolean(page.canvas),
    });
}

test('a page is only listened to while it shows Nook', async () => {
    const page = await makePage();
    assert.equal(page.listeners(), 0);
    page.nookDrag.watch('about', page.player);
    assert.ok(page.listeners() > 0);
    page.nookDrag.unwatch('about');
    assert.equal(page.listeners(), 0);
    assert.equal(page.send('pointerdown', 250, 350), false);
});

test('dragging Nook swaps the page\'s own for the canvas until it is home again', async () => {
    const page = await makePage();
    page.nookDrag.watch('about', page.player);
    assert.equal(page.send('pointerdown', 600, 500), false, 'a press elsewhere is the page\'s');
    assert.equal(page.send('pointerdown', 250, 350), true);
    page.send('pointermove', 252, 350);
    assert.equal(page.out(), false, 'a wobble is not a drag');
    for (let x = 260; x <= 500; x += 20) { page.step(16); page.send('pointermove', x, 200); }
    assert.equal(page.out(), true);
    assert.equal(page.avatar.classList.contains('is-nook-out'), true);
    assert.equal(page.nookDrag.isOut(page.player), true);
    page.step(200);
    page.send('pointerup', 500, 200);
    assert.equal(page.send('click', 500, 200), true, 'the click that ends the drag does nothing');
    page.send('pointermove', 5, 5);
    page.step(6000);
    assert.equal(page.out(), false);
    assert.equal(page.avatar.classList.contains('is-nook-out'), false);
    assert.equal(page.nookDrag.isOut(page.player), false);
    assert.equal(page.send('click', 500, 200), false);
});

test('the desktop themes draw Nook in their own artwork over the canvas, and only while it is out', async () => {
    const GLASS = ['url(#blue)', 'url(#lime)'];
    const page = await makePage({ theme: 'windows-95' });
    page.nookDrag.watch('about', page.player);
    page.send('pointerdown', 250, 350);
    page.send('pointermove', 500, 200);
    page.step(100);
    const art = () => page.layer.children[0].innerHTML;
    assert.match(art(), /crispEdges.*#ffcf43.*#2762eb/);
    // The dock's 100 px are the tile's 32 units.
    assert.match(page.layer.children[0].attrs.transform, /scale\(3\.1250\)$/);
    assert.equal(page.layer.style.clipPath, '', 'out of its spot Nook can be anywhere in the window');

    page.setTheme('steam-green');
    page.step(16);
    assert.match(art(), /#94a77c.*#ffdd53/);
    page.setTheme('frutiger-aero', GLASS);
    page.step(16);
    assert.match(art(), /stroke="var\(--nook-ink\)".*stroke="var\(--nook-accent\)"/);
    assert.doesNotMatch(art(), /crispEdges|NaN/);
    page.setTheme('classic-light');
    page.step(16);
    assert.equal(page.layer, null, 'a plain theme needs no layer');
    page.setTheme('windows-95');
    page.step(16);
    assert.ok(page.layer);

    page.send('pointerup', 500, 200);
    page.send('pointermove', 5, 5);
    page.step(6000);
    assert.equal(page.out(), false);
    assert.equal(page.layer, null);

    // Looking up at the pointer from its spot, Nook scrolls away with the page's body, which is at
    // 180,100 and 600 by 500 in a 1000 by 700 window.
    for (let i = 0; i < 10; i++) { page.send('pointermove', 190 + i % 2, 380); page.step(16); }
    assert.equal(page.layer.style.clipPath, 'inset(100px 220px 100px 180px)');
});

test('closing the page, or choosing a still Nook, ends a flight at once', async () => {
    for (const end of [page => page.nookDrag.unwatch('about'), page => { page.open = false; page.step(16); }, page => { page.nookMotion.set('still'); page.step(16); }]) {
        const page = await makePage();
        page.nookDrag.watch('about', page.player);
        page.send('pointerdown', 250, 350);
        page.send('pointermove', 500, 200);
        page.step(100);
        assert.equal(page.out(), true);
        end(page);
        assert.equal(page.out(), false);
        assert.equal(page.avatar.classList.contains('is-nook-out'), false);
    }
    const still = await makePage();
    still.nookDrag.watch('about', still.player);
    still.nookMotion.set('still');
    assert.equal(still.send('pointerdown', 250, 350), false, 'a still Nook can\'t be picked up');
});

test('Escape puts Nook down before it can close the dialog', async () => {
    const page = await makePage();
    page.nookDrag.watch('about', page.player);
    page.send('pointerdown', 250, 350);
    page.send('pointermove', 500, 200);
    page.step(100);
    assert.equal(page.send('keydown', 0, 0, { key: 'Escape' }), true);
    page.step(6000);
    assert.equal(page.out(), false);
    assert.equal(page.send('keydown', 0, 0, { key: 'Escape' }), false, 'the next one is the dialog\'s');
});

test('Nook moves between the page\'s animations and the canvas without a jump', async () => {
    const page = await makePage();
    page.nookDrag.watch('about', page.player);
    const { player } = page;
    // Watching the pointer, Nook has turned its eye when the page starts a fidget.
    page.send('pointermove', 190, 380);
    for (let i = 0; i < 30; i++) { page.send('pointermove', 190 + i % 2, 380); page.step(16); }
    assert.equal(page.out(), true, 'Nook looks up at a pointer close by');
    player.play('idle-curious-scout', { now: page.now(), from: 'start' });
    page.nookDrag.stepAside(player);
    assert.equal(page.out(), false);
    const eye = t => page.nookDrag.frame(player, t, {}).eyes[0].arch[1];
    const first = eye(page.now());
    assert.ok(first < -0.3, `the first frame still looks left (${first})`);
    let was = first;
    for (let ms = 16; ms <= 240; ms += 16) {
        const next = eye(page.now() + ms);
        assert.ok(Math.abs(next - was) < 0.6, `the eye jumped ${next - was} at ${ms} ms`);
        was = next;
    }

    // Poked part-way through that fidget, the canvas starts from the pose the fidget had reached.
    page.step(700);
    const pose = player.frameMix(page.now(), {});
    let made = null;
    const { Pilot: Base } = page.NookPilot;
    page.NookPilot.Pilot = class extends Base { constructor(...args) { super(...args); made = this; } };
    page.send('pointerdown', 250, 350);
    page.send('pointerup', 250, 350);
    assert.ok(made, 'the poke took over');
    assert.ok(Math.abs(pose.body.tilt) + Math.abs(pose.eyes[0].arch[1]) > 0.5, 'the fidget was away from rest');
    assert.ok(Math.abs(made.rot * 180 / Math.PI - pose.body.tilt) < 0.01);
    assert.ok(Math.abs(made.pose.gazeX - pose.eyes[0].arch[1]) < 0.01);
    assert.ok(Math.abs(made.pose.ear - pose.face.ear) < 0.01);
});

run();
