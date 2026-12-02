'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { browserContext, loadScripts, nookIdleAnims, nookScripts, test, run } = require('./web_harness.cjs');

const SPILLS = ['clicked-spill', 'clicked-spill-juggle', 'clicked-spill-vacuum', 'clicked-spill-bonk'];
const ABOUT_HTML = fs.readFileSync(path.join(__dirname, '..', '..', 'tweetnook', 'web', 'fragments', 'settings', 'about.html'), 'utf8');
const flush = () => new Promise(resolve => setImmediate(resolve));

// The About Nook in a stub DOM with a hand-driven clock: frames run only when step() is called,
// and timers fire only when fireTimers() is.
function makeAboutNook({ reduced = false, motion = null, random = () => 0 } = {}) {
    const ctx = browserContext();
    if (motion) ctx.localStorage.setItem('tvx-nook-motion', motion);
    let clock = 0;
    let frames = [];
    let timers = [];
    ctx.performance = { now: () => clock };
    ctx.requestAnimationFrame = fn => { frames.push(fn); return frames.length; };
    ctx.cancelAnimationFrame = () => { frames = []; };
    ctx.setTimeout = (fn, ms) => { timers.push({ fn, at: clock + ms }); return timers.length; };
    ctx.clearTimeout = () => {};
    ctx.Math = Object.create(Math, { random: { value: random } });
    ctx.getComputedStyle = () => ({ getPropertyValue: name => ({ '--text-primary': '#0f1419', '--bg-primary': '#ffffff', '--accent-color': '#1d9bf0' }[name] || '') });
    ctx.window.matchMedia = () => ({ matches: reduced, addEventListener() {} });
    const svgNode = tag => ({
        tag, attributes: {}, children: [],
        setAttribute(k, v) { this.attributes[k] = v; },
        removeAttribute(k) { delete this.attributes[k]; },
        appendChild(c) { this.children.push(c); return c; },
        append(...cs) { this.children.push(...cs); },
        set innerHTML(v) { this._html = v; },
    });
    ctx.document.createElementNS = (_, tag) => svgNode(tag);
    ctx.document.head.appendChild = node => node.onload();
    const loaded = loadScripts(
        ctx,
        [...nookScripts([...nookIdleAnims(), ...SPILLS]), 'features/nook-loader.js', 'features/nook-motion.js', 'features/nook-idle.js', 'features/about-nook.js'],
        '({ NookRig, NookPlayer, NookSvg, NOOK_ANIMS, nookMotion, nookAboutMount, nookAboutActive, nookAboutPoke })',
    );
    const players = {};
    Object.assign(ctx.window, {
        NookRig: loaded.NookRig,
        NookSvg: loaded.NookSvg,
        NOOK_ANIMS: loaded.NOOK_ANIMS,
        NookPlayer: { ...loaded.NookPlayer, create: opts => (players[opts.clipId] = loaded.NookPlayer.create(opts)) },
    });
    const svg = { attributes: {}, ownerDocument: ctx.document, setAttribute(k, v) { this.attributes[k] = v; }, replaceChildren(...c) { this.children = c; } };
    return {
        ...loaded,
        svg,
        playing: () => players['nook-about-player']?.state(clock).at(-1)?.id ?? null,
        // The still Nook's blinks run on a player of their own.
        blinking: () => players['nook-about-blink']?.state(clock).at(-1)?.id ?? null,
        // Advance the clock in 16ms frames, running whatever frame the host asked for.
        step(ms) {
            for (const end = clock + ms; clock < end;) {
                clock += 16;
                const due = frames;
                frames = [];
                due.forEach(fn => fn(clock));
            }
        },
        fireTimers() {
            const due = timers;
            timers = [];
            for (const timer of due) {
                clock = Math.max(clock, timer.at);
                timer.fn();
            }
        },
    };
}

test('About shows Nook as its avatar, live only while the About tab is open', () => {
    assert.match(ABOUT_HTML, /<svg class="nook-about-avatar"[^>]*x-init="nookAboutMount\(\$el\)"/);
    assert.match(ABOUT_HTML, /x-effect="nookAboutActive\(showSettingsModal && settingsTab === 'about'\)"/);
    assert.match(ABOUT_HTML, /@click="nookAboutPoke\(\)"/);
});

test('a click spills sheets, ignores clicks until the spill ends, and never repeats a variant', async () => {
    const view = makeAboutNook();
    view.nookAboutMount(view.svg);
    view.nookAboutActive(true);
    await flush();
    assert.equal(view.playing(), null, 'Nook rests until the first fidget or click');

    view.nookAboutPoke();
    // random() is 0, so the first choice is the first spill.
    assert.equal(view.playing(), 'clicked-spill');
    view.step(1000);
    view.nookAboutPoke();
    assert.equal(view.playing(), 'clicked-spill', 'a click mid-spill does not restart it');

    // clicked-spill runs 3700ms; play it out.
    view.step(3000);
    view.nookAboutPoke();
    assert.equal(view.playing(), 'clicked-spill-juggle', 'the spill just played sits out the next pick');
});

test('Nook fidgets on the shared idle loop, after a spill and when nothing happens', async () => {
    const view = makeAboutNook();
    view.nookAboutMount(view.svg);
    view.nookAboutActive(true);
    await flush();
    view.fireTimers();
    assert.ok(nookIdleAnims().includes(view.playing()), `fidget was ${view.playing()}`);

    // A click cuts a fidget short, and the idle loop resumes once the spill is over.
    view.step(200);
    view.nookAboutPoke();
    assert.equal(view.playing(), 'clicked-spill');
    view.step(4000);
    view.fireTimers();
    assert.ok(nookIdleAnims().includes(view.playing()), `fidget after the spill was ${view.playing()}`);
});

test('leaving About stops Nook, and reduced motion keeps it still but blinking', async () => {
    const view = makeAboutNook();
    view.nookAboutMount(view.svg);
    view.nookAboutActive(true);
    await flush();
    view.nookAboutPoke();
    view.nookAboutActive(false);
    view.step(100);
    assert.equal(view.blinking(), null, 'a moving Nook never starts the blinks');

    const still = makeAboutNook({ reduced: true });
    still.nookAboutMount(still.svg);
    still.nookAboutActive(true);
    await flush();
    still.nookAboutPoke();
    still.fireTimers();
    assert.equal(still.playing(), null, 'no spill and no fidget');
    assert.equal(still.blinking(), 'idle-snappy-blink');
});

test('Appearance overrides reduced motion either way', async () => {
    const animated = makeAboutNook({ reduced: true, motion: 'animate' });
    animated.nookAboutMount(animated.svg);
    animated.nookAboutActive(true);
    await flush();
    animated.nookAboutPoke();
    assert.equal(animated.playing(), 'clicked-spill');

    const still = makeAboutNook({ motion: 'still' });
    still.nookAboutMount(still.svg);
    still.nookAboutActive(true);
    await flush();
    still.nookAboutPoke();
    still.fireTimers();
    assert.equal(still.playing(), null);
    assert.equal(still.blinking(), 'idle-snappy-blink');
});

test('changing the choice while About is open stills Nook and brings it back', async () => {
    const view = makeAboutNook();
    view.nookAboutMount(view.svg);
    view.nookAboutActive(true);
    await flush();
    view.nookAboutPoke();
    view.step(200);
    view.nookMotion.set('still');
    view.nookAboutPoke();
    view.fireTimers();
    assert.equal(view.blinking(), 'idle-snappy-blink', 'a still Nook blinks');

    // The spill cut off by going still has ended by now; its end hands back to the idle loop.
    view.nookMotion.set('system');
    view.step(16);
    view.fireTimers();
    assert.ok(nookIdleAnims().includes(view.playing()), `fidget after motion returned was ${view.playing()}`);
    view.nookAboutPoke();
    assert.equal(view.playing(), 'clicked-spill-juggle', 'clicks spill again');
});

run();
