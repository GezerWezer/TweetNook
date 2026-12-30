'use strict';

const assert = require('node:assert/strict');
const { browserContext, loadScripts, nookIdleAnims, nookScripts, preloadNook, test, run } = require('./web_harness.cjs');

const ARTICLES = ['articles-unroll', 'articles-page-flip', 'articles-deep-read', 'articles-rate-limit', 'articles-fail'];
const THREADS = ['threads-tree', 'threads-tree-crooked', 'threads-tree-cascade', 'threads-tree-runaway'];
const CONVEYOR = ['syncing-conveyor-loop', 'syncing-conveyor-loop-snag', 'syncing-conveyor-loop-nolook', 'syncing-conveyor-reject-swat', 'syncing-conveyor-reject-spit', 'syncing-conveyor'];
const OCR = ['ocr-scan', 'ocr-scan-tilt', 'ocr-scan-zoom', 'ocr-scan-blank'];

function articlesPlayer() {
    const { NookRig, NookPlayer, NOOK_ANIMS } = loadScripts(browserContext(), nookScripts(ARTICLES), '({ NookRig, NookPlayer, NOOK_ANIMS })');
    return NookPlayer.create({ rig: NookRig, anims: NOOK_ANIMS });
}

// Step a 16ms clock, drawing each frame, and note each change of animation with the time it
// happened and the local time it entered at.
function watch(player, until) {
    const swaps = [];
    let last = player.state(0).at(-1).id;
    for (let t = 0; t <= until; t += 16) {
        player.frameMix(t);
        const top = player.state(t).at(-1);
        if (top.id !== last) swaps.push([t, top.id, top.t]);
        last = top.id;
    }
    return swaps;
}

test('a chooser picks each loop at the seam', () => {
    const player = articlesPlayer();
    const picks = ['articles-rate-limit', 'articles-rate-limit', 'articles-fail', 'articles-page-flip'];
    player.play('articles-unroll', { now: 0, loop: true, from: 'start', blend: 0, choose: () => picks.shift() || 'articles-unroll' });
    const swaps = watch(player, 16000);
    // Loop ranges from the clips: articles-unroll 540..3940 (3400ms), rate-limit 540..3240
    // (2700ms), fail 540..3940 (3400ms). Seams fall at 3940, then two waits (6640, 9340), then the
    // fail (12740). The second wait continues the same loop, so it shows as no change.
    assert.deepEqual(swaps.map(([, id]) => id), ['articles-rate-limit', 'articles-fail', 'articles-page-flip']);
    const expected = [3940, 9340, 12740];
    swaps.forEach(([at], index) => assert.ok(at >= expected[index] && at < expected[index] + 16, `swap ${index} at ${at}`));
    for (const [, , local] of swaps) assert.ok(local >= 540 && local < 540 + 16, `entered at local ${local}`);
});

test('a chooser that returns something other than a loop keeps the current one', () => {
    const player = articlesPlayer();
    let calls = 0;
    player.play('articles-unroll', { now: 0, loop: true, from: 'start', blend: 0, choose: () => { calls += 1; return undefined; } });
    assert.equal(watch(player, 9000).length, 0);
    // One call per seam (3940 and 7340), not one per frame after the first.
    assert.equal(calls, 2);
});

test('setRate changes speed from the current pose, and a chooser can set the next loop speed', () => {
    const player = articlesPlayer();
    let picks = 0;
    player.play('articles-rate-limit', { now: 0, loop: true, from: 'start', blend: 0, choose: () => (++picks === 1 ? { id: 'articles-unroll', rate: 2 } : 'articles-unroll') });
    player.frameMix(1000);
    const before = player.state(1000).at(-1);
    // articles-rate-limit loops 540..3240, so at 1000ms it is 2240ms short of its first seam.
    assert.equal(before.t, 1000);
    assert.equal(before.seamIn, 2240);
    player.setRate(2, { now: 1000 });
    assert.equal(player.state(1000).at(-1).t, 1000, 'no jump when the speed changes');
    assert.equal(player.state(1500).at(-1).t, 2000);
    // At double speed the remaining 2240ms of loop take 1120ms: the seam lands at 2120.
    const swaps = watch(player, 2200);
    assert.equal(swaps.length, 1);
    assert.ok(swaps[0][0] >= 2120 && swaps[0][0] < 2120 + 16, `seam at ${swaps[0][0]}`);
    const next = player.state(2200).at(-1);
    assert.equal(next.id, 'articles-unroll');
    assert.equal(next.rate, 2);
});

test('family loops speed up or slow down only within their pace range', () => {
    const { nookSyncPace } = loadScripts(browserContext(), ['features/nook-motion.js', 'features/nook-idle.js', 'features/sync-nook.js'], '({ nookSyncPace })');
    // A 3760ms loop meeting an item due in 3200ms plays at 3760 / 3200.
    assert.equal(nookSyncPace({ seamIn: 3760, ready: false, due: 3200, wait: false }), 3760 / 3200);
    assert.equal(nookSyncPace({ seamIn: 3760, ready: false, due: 4500, wait: false }), 3760 / 4500);
    // Due sooner than 1.5x can reach: as fast as allowed. Much later than 0.75x can stretch to:
    // normal speed, then a wait.
    assert.equal(nookSyncPace({ seamIn: 3760, ready: false, due: 1000, wait: false }), 1.5);
    assert.equal(nookSyncPace({ seamIn: 3760, ready: false, due: 9000, wait: false }), 1);
    // Overdue: the slowest speed, to give it time. No estimate yet: normal speed.
    assert.equal(nookSyncPace({ seamIn: 3760, ready: false, due: -200, wait: false }), 0.75);
    assert.equal(nookSyncPace({ seamIn: 3760, ready: false, due: null, wait: false }), 1);
    // An item already finished hurries the loop to its seam; a wait loop hurries more.
    assert.equal(nookSyncPace({ seamIn: 3760, ready: true, due: null, wait: false }), 1.5);
    assert.equal(nookSyncPace({ seamIn: 2400, ready: true, due: null, wait: true }), 2.5);
    // Items every 335ms against an 1800ms loop: overdue between updates, but one is always ready
    // by the seam, so the loop runs fast. At 900ms (exactly two per loop) too; at 1000ms an
    // overdue item still slows it.
    assert.equal(nookSyncPace({ seamIn: 1200, ready: false, due: -300, wait: false, cycle: 1800, perItem: 335 }), 1.5);
    assert.equal(nookSyncPace({ seamIn: 1200, ready: false, due: -300, wait: false, cycle: 1800, perItem: 900 }), 1.5);
    assert.equal(nookSyncPace({ seamIn: 1200, ready: false, due: -300, wait: false, cycle: 1800, perItem: 1000 }), 0.75);
    // A wait loop is still paced to the next item.
    assert.equal(nookSyncPace({ seamIn: 1200, ready: false, due: -300, wait: true, cycle: 1800, perItem: 335 }), 1);
});

test('a wait loop aims the seam nearest normal speed at just after the next item', () => {
    const { nookSyncPace } = loadScripts(browserContext(), ['features/nook-motion.js', 'features/nook-idle.js', 'features/sync-nook.js'], '({ nookSyncPace })');
    const wait = (seamIn, due) => nookSyncPace({ seamIn, ready: false, due, wait: true, cycle: 2400 });
    // Due in 2000ms, so the seam should come at 2300ms: this seam, 2400ms away, plays a little fast.
    assert.equal(wait(2400, 2000), 2400 / 2300);
    // Due in 5000ms (seam at 5300ms): the seams come at 1000, 3400 and 5800ms. 3400 would need
    // 0.64x, below the range; 5800 needs 5800 / 5300.
    assert.equal(wait(1000, 5000), 5800 / 5300);
    // Seams at 100 and 2500ms against 1300ms: neither is reachable, so normal speed.
    assert.equal(wait(100, 1000), 1);
    // This seam can't come soon enough: as fast as allowed.
    assert.equal(wait(2400, 500), 1.5);
    // Seams at 2395 and 4795ms against 3200ms need 0.748x and 1.498x: the second is in range.
    assert.equal(wait(2395, 2900), 4795 / 3200);
    // Seams at 2100 and 4500ms against 2900ms need 0.724x and 1.552x, both just out of range. At
    // 0.75x the first lands at 2800ms, still after the item due at 2600ms.
    assert.equal(wait(2100, 2600), 0.75);
    // Seams at 1500 and 3900ms against 2400ms: 0.75x lands at 2000ms, before the item due at
    // 2100ms, and 1.5x at 2600ms, 200ms past the aim.
    assert.equal(wait(1500, 2100), 1.5);
    // Overdue, or no estimate yet: normal speed.
    assert.equal(wait(2400, -400), 1);
    assert.equal(wait(2400, null), 1);
});

// The Jobs panel's Nook on a simulated clock: frames run every 16ms, and the step's progress
// arrives as moods at chosen times, the way status updates would. `starting` opens on the
// connection check instead of the articles step; `opening` opens on any other mood.
// `shuffle` fixes the order the work loops play in: for each time they are shuffled, the place
// each of the step's variants takes.
async function pacedNook({ starting = false, opening = null, shuffle = null } = {}) {
    const ctx = browserContext();
    if (shuffle) {
        const draws = shuffle.flat().map(place => place / 10);
        ctx.Math = Object.create(Math, { random: { value: () => draws.shift() ?? 0.5 } });
    }
    let clock = 0;
    let frame = null;
    const node = tag => ({
        tag, attributes: {}, children: [],
        setAttribute(k, v) { this.attributes[k] = v; },
        removeAttribute(k) { delete this.attributes[k]; },
        appendChild(c) { this.children.push(c); return c; },
        append(...cs) { this.children.push(...cs); },
        set innerHTML(v) { this._html = v; },
    });
    const svg = { ...node('svg'), ownerDocument: ctx.document, replaceChildren(...cs) { this.children = cs; }, };
    ctx.performance = { now: () => clock };
    ctx.requestAnimationFrame = ctx.window.requestAnimationFrame = cb => { frame = cb; return 1; };
    ctx.cancelAnimationFrame = ctx.window.cancelAnimationFrame = () => { frame = null; };
    ctx.getComputedStyle = () => ({ getPropertyValue: () => '' });
    ctx.document.createElementNS = (_, tag) => node(tag);
    preloadNook(ctx);
    const loaded = loadScripts(
        ctx,
        [...nookScripts([...ARTICLES, ...THREADS, ...nookIdleAnims(), 'setup-connect-test', 'syncing-pages-pile', 'syncing-spinner', 'celebrating-groove', ...CONVEYOR, ...OCR, 'grumpy-taptap']), 'features/nook-loader.js', 'features/nook-motion.js', 'features/nook-idle.js', 'features/nook-drag.js', 'features/setup-nook.js', 'features/sync-nook.js'],
        '({ NookRig, NookPlayer, NookSvg, NOOK_ANIMS, nookSync })',
    );
    Object.assign(ctx.window, { NookRig: loaded.NookRig, NookPlayer: loaded.NookPlayer, NookSvg: loaded.NookSvg, NOOK_ANIMS: loaded.NOOK_ANIMS });
    const { nookSync } = loaded;
    const mood = (done, extra = {}) => ({ phase: 'running', run: 'r1', step: 'articles', waiting: false, failed: 0, done, rate: null, left: 20 - done, outcome: '', endedAt: null, ...extra });
    nookSync.mount(svg);
    nookSync.follow(opening || (starting ? { phase: 'starting', run: 'r1' } : mood(0, { left: null })));
    await nookSync.setActive(true);
    // Run frames until `until`, delivering each [time, mood] on its frame, and record each loop
    // that starts: [time, id, speed], and the pages on the pile at each frame.
    const loops = [];
    const piles = [];
    const frames = [];
    let last = '';
    const runTo = (until, moods = []) => {
        const pending = [...moods];
        while (clock < until) {
            clock += 16;
            while (pending.length && pending[0][0] <= clock) nookSync.follow(pending.shift()[1]);
            const cb = frame;
            frame = null;
            cb?.(clock);
            const text = nookSync.describe();
            frames.push([clock, text]);
            const [, id, speed = '1'] = /^(\S+) \(loop\)(?: ×([\d.]+))?/.exec(text) || [];
            if (id && id !== last) loops.push([clock, id, Number(speed)]);
            const piled = / (\d+) in pile(, filing)?/.exec(text);
            if (piled) piles.push([clock, Number(piled[1]), Boolean(piled[2])]);
            last = id || last;
        }
    };
    // The clip on Nook's stage, from the SVG the renderer built.
    const clipLeft = () => {
        const find = n => (n.tag === 'clipPath' ? n : n.children?.map(find).find(Boolean));
        return find(svg)?.children[0].attributes.x;
    };
    return { runTo, mood, loops, piles, frames, clipLeft, perItem: () => Number(/ (\d+)ms\/item/.exec(nookSync.describe())?.[1]) };
}

test('family loops wait for progress, play one loop per update, and pace to the next item', async () => {
    const { runTo, mood, loops } = await pacedNook();
    // Nothing finished yet, so only the wait loop plays.
    runTo(6000);
    assert.ok(loops.every(([, id]) => id === 'articles-rate-limit'), JSON.stringify(loops));
    // Items finish every 3200ms from 6000. The wait hurries to its seam, then each item gets a work loop.
    const steady = [6000, 9200, 12400, 15600, 18800, 22000].map((t, i) => [t, mood(i + 1)]);
    loops.length = 0;
    runTo(24500, steady);
    const work = loops.filter(([, id]) => id !== 'articles-rate-limit');
    assert.ok(work.length >= 5 && work.length <= 6, JSON.stringify(loops));
    assert.ok(work[0][0] - 6000 < 1400, `first work loop ${work[0][0] - 6000}ms after the first item`);
    for (const [, , speed] of loops) assert.ok(speed >= 0.75 && speed <= 2.5, `speed ${speed}`);
    // Once the pace is learned (from the second gap on), 3400 to 3700ms loops meet 3200ms items by
    // playing a little fast, so the work loops run back to back without a wait between.
    const settled = loops.filter(([t]) => t > 12900);
    assert.ok(settled.every(([, id]) => id !== 'articles-rate-limit'), JSON.stringify(settled));
    assert.ok(settled.some(([, , speed]) => speed > 1 && speed < 1.5), JSON.stringify(settled));
});

test('the connection check hurries to its tick and hands over once the checkmark shows', async () => {
    const { runTo, mood, loops } = await pacedNook({ starting: true });
    // The check finishes 800ms in. Its loop (500..2180ms) plays the remaining 1380ms at 2.5x
    // (552ms), then the ending up to the settled checkmark at 2860ms (680ms): the articles step
    // takes over at about 2032ms. At normal speed through the whole ending it would be 3780ms.
    runTo(5000, [[800, mood(0, { left: null })]]);
    const start = loops.find(([, id]) => id === 'articles-rate-limit')?.[0];
    assert.ok(start >= 2032 - 16 && start <= 2032 + 32, `articles step started at ${start}`);
});

test('a wait loop between slow items hands over soon after each one arrives', async () => {
    // The work loops differ in length, so their order decides how long each wait has to last. In
    // the second order the last wait needs almost exactly the slowest speed.
    const orders = { 'as shuffled': null, 'last wait at the slowest speed': [[0, 2, 1], [1, 2, 0], [1, 2, 0]] };
    for (const [name, shuffle] of Object.entries(orders)) {
        const { runTo, mood, loops } = await pacedNook({ shuffle });
        runTo(4000);
        // Items arrive every 7000ms, slower than any loop, so Nook waits between them.
        const arrivals = Array.from({ length: 8 }, (_, i) => 6000 + 7000 * i);
        runTo(arrivals.at(-1) + 4000, arrivals.map((t, i) => [t, mood(i + 1)]));
        // Once the pace is learned (two gaps), each work loop starts within 400ms of its item, where
        // a wait loop at normal speed reaches its seam up to its whole 2700ms later.
        for (const t of arrivals.slice(3)) {
            const start = loops.find(([at, id]) => at >= t && id !== 'articles-rate-limit')?.[0];
            assert.ok(start - t < 400, `${name}: work loop ${start - t}ms after the item at ${t}`);
        }
    }
});

test('items are timed from when the step finished them, not when the update arrived', async () => {
    const { runTo, mood, perItem } = await pacedNook();
    runTo(6000);
    // Items finish every 3500ms, but updates reach the page up to a second late. Each carries how
    // long ago its item finished, so every measured gap is exactly 3500ms.
    const late = [0, 1000, 200, 900, 0, 1000, 300, 800];
    const updates = late.map((delay, i) => [6000 + 3500 * i + delay, mood(i + 1, { age: delay })]);
    runTo(updates[0][0] + 16, [updates[0]]);
    for (const update of updates.slice(1)) {
        runTo(update[0] + 16, [update]);
        // Frames land every 16ms, so an update is seen up to 16ms after it was sent.
        assert.ok(Math.abs(perItem() - 3500) <= 16, `${perItem()}ms per item after item ${update[1].done}`);
    }
});

test('a burst of items plays one loop, and a long gap falls back to waiting', async () => {
    const { runTo, mood, loops } = await pacedNook();
    runTo(3000);
    loops.length = 0;
    // Three items in one update: one work loop, not three.
    runTo(12000, [[3000, mood(3)]]);
    const work = loops.filter(([, id]) => id !== 'articles-rate-limit');
    assert.equal(work.length, 1, JSON.stringify(loops));
    assert.equal(loops.at(-1)[1], 'articles-rate-limit', 'waits once that loop ends');
    // A failure in the next update plays the fail loop.
    loops.length = 0;
    runTo(20000, [[12000, mood(4, { failed: 1 })]]);
    assert.ok(loops.some(([, id]) => id === 'articles-fail'), JSON.stringify(loops));
});

test('a loop plays out its lap and ending before the next step or the run\'s ending, when that fits', async () => {
    const { runTo, mood, frames } = await pacedNook();
    runTo(3000);
    runTo(4000, [[3000, mood(1)]]);
    const working = frames.at(-1)[1];
    assert.match(working, /^articles-\S+ \(loop\)/);
    // The run moves to a step with a loop of its own partway through the articles loop's lap.
    frames.length = 0;
    runTo(9000, [[4000, mood(1, { step: 'other', left: null })]]);
    const spinner = frames.find(([, text]) => text.startsWith('syncing-spinner'))?.[0];
    const out = frames.filter(([t]) => t < spinner);
    // Until then the articles loop plays out (no longer looping): the rest of the lap plus its
    // 900ms ending fits in the 2500ms allowed.
    assert.ok(out.length && out.every(([, text]) => /^articles-/.test(text) && !text.includes('(loop)')), JSON.stringify(out.slice(0, 3)));
    assert.ok(spinner - 4000 > 900 && spinner - 4000 <= 2500 + 32, `next loop ${spinner - 4000}ms after the step changed`);
    // The run then ends: the spinner plays out its lap (1640ms at most) and 1010ms ending at up
    // to 2x before the celebration.
    frames.length = 0;
    const ended = { phase: 'idle', run: 'r1', step: '', waiting: false, failed: 0, done: 0, left: null, outcome: 'new', endedAt: null };
    runTo(14000, [[10000, ended]]);
    const groove = frames.find(([, text]) => text.startsWith('celebrating-groove'))?.[0];
    assert.ok(frames.filter(([t]) => t > 10000 && t < groove).every(([, text]) => text.startsWith('syncing-spinner') && !text.includes('(loop)')));
    assert.ok(groove - 10000 > 1010 && groove - 10000 <= 2500 + 32, `celebration ${groove - 10000}ms after the run ended`);
});

test('the conveyor tosses in finished media, rejects each failure in turn, and keeps one icon per step', async () => {
    const { runTo, mood, loops, frames, clipLeft } = await pacedNook();
    const media = (done, extra = {}) => mood(done, { step: 'media', left: 60 - done, ...extra });
    runTo(4000, [[100, media(0)]]);
    // Three items finish each second, faster than any loop, though updates come once a second,
    // so work loops follow one another.
    const updates = Array.from({ length: 12 }, (_, i) => [4000 + 1000 * i, media(3 * (i + 1))]);
    loops.length = 0;
    runTo(16000, updates);
    const ids = loops.map(([, id]) => id);
    assert.ok(ids.every(id => CONVEYOR.slice(0, 3).includes(id)), JSON.stringify(ids));
    // Once timed, the belt runs at its fastest: there is always another item by the seam.
    assert.ok(loops.filter(([t]) => t > 6000).every(([, , speed]) => speed === 1.5), JSON.stringify(loops));
    // The belt's speed eases, even across seams, rather than jumping from one loop to the next.
    const speeds = frames.filter(([, text]) => text.startsWith('syncing-conveyor-loop')).map(([t, text]) => [t, Number(/ ×([\d.]+)/.exec(text)?.[1] || 1)]);
    const jumps = speeds.slice(1).filter(([, v], i) => Math.abs(v - speeds[i][1]) > 0.21);
    assert.deepEqual(jumps, [], 'speed jumps');
    assert.ok(new Set(ids).size > 1, 'the work loops are shuffled');
    assert.ok(frames.filter(([t]) => t > 4100).every(([, text]) => text.endsWith(' · photo')), frames.at(-1)[1]);
    // Items appear just past the frame's right side, so the stage is clipped there.
    assert.equal(clipLeft(), '0');
    // Two failures while items keep coming: a swat, then a spit, but neither at once. A failure
    // waits a loop, and a rejection has two work loops after it before the next. (Failures that
    // come before the rejection shows count as one, like items before a work loop.)
    loops.length = 0;
    const failing = Array.from({ length: 10 }, (_, i) => [16000 + 1000 * i, media(39 + 3 * i, { failed: i < 4 ? 1 : 2 })]);
    runTo(26000, failing);
    const after = loops.filter(([t]) => t > 16000).map(([, id]) => id);
    const rejectAt = after.map((id, i) => (id.includes('reject') ? i : -1)).filter(i => i >= 0);
    assert.deepEqual(rejectAt.map(i => after[i]), ['syncing-conveyor-reject-swat', 'syncing-conveyor-reject-spit'], JSON.stringify(after));
    assert.ok(rejectAt[0] >= 1, `first rejection is loop ${rejectAt[0]} after the failure`);
    assert.ok(rejectAt[1] - rejectAt[0] >= 3, `rejections ${rejectAt[1] - rejectAt[0]} loops apart`);
    // Enrich uses the same belt for posts: the new step starts its own conveyor.
    loops.length = 0;
    frames.length = 0;
    runTo(32000, [[26000, mood(0, { step: 'archive-enrich', left: 40 })], [28000, mood(1, { step: 'archive-enrich', left: 39 })]]);
    assert.ok(frames.at(-1)[1].endsWith(' · post'), frames.at(-1)[1]);
    assert.ok(loops.some(([, id]) => id === 'syncing-conveyor-loop'), JSON.stringify(loops));
});

test('a cooldown on the conveyor plays the overwhelmed burst once, then foot-taps until it ends', async () => {
    const { runTo, mood, loops, frames, clipLeft } = await pacedNook();
    const media = (done, extra = {}) => mood(done, { step: 'media', left: 60 - done, ...extra });
    const nookShows = id => frames.at(-1)[1].split(' ')[0] === id;
    // Items finish fast and one fails, so the belt runs hurried with a rejection in it when the
    // cooldown starts.
    runTo(5000, [[100, media(0)], ...Array.from({ length: 12 }, (_, i) => [1000 + 300 * i, media(i + 1, { failed: i > 6 ? 1 : 0 })])]);
    loops.length = 0;
    frames.length = 0;
    const cooling = { activity: 'rate limited repeatedly, cooling down for 60.0s', waiting: true };
    // The burst pushes Nook out of the frame's side, where it vanishes.
    runTo(12000, [[5000, media(12, { ...cooling, failed: 1 })]]);
    assert.ok(nookShows('syncing-conveyor'), frames.at(-1)[1]);
    assert.equal(clipLeft(), '0');
    runTo(30000, [[15000, media(12, { ...cooling, failed: 1 })], [25000, media(12, { ...cooling, failed: 1 })]]);
    // The burst starts at the next seam, within a lap (at most 2660ms at the slowest pace).
    const burst = frames.find(([, text]) => text.startsWith('syncing-conveyor ') || text.startsWith('syncing-conveyor ('))?.[0];
    assert.ok(burst && burst - 5000 <= 2660 / 0.75 + 32, `burst at ${burst}`);
    assert.equal(clipLeft(), '-6', 'Nook may draw past the frame\'s sides while foot-tapping');
    // It plays through its 9.8s once rather than looping, then Nook foot-taps for the rest.
    const tap = frames.find(([, text]) => text.startsWith('grumpy-taptap'))?.[0];
    assert.ok(tap - burst > 9000 && tap - burst < 10300, `foot-tap ${tap - burst}ms after the burst began`);
    assert.equal(frames.filter(([t, text]) => t > tap && text.startsWith('syncing-conveyor')).length, 0);
    // The cooldown ends: the belt starts again.
    loops.length = 0;
    runTo(36000, [[30000, media(13, { failed: 1 })]]);
    assert.equal(clipLeft(), '0', 'the belt is clipped at the frame\'s sides again');
    assert.ok(loops.some(([, id]) => id.startsWith('syncing-conveyor-loop')), JSON.stringify(loops));
});

// A collection step's mood, with the run's pages for the pile so far (saved pages plus new posts).
const collecting = (step, piled, extra = {}) => ({ phase: 'running', run: 'r1', step, waiting: false, failed: 0, done: 0, rate: null, left: null, piled, outcome: '', endedAt: null, ...extra });
const threadsMood = (done, piled) => ({ phase: 'running', run: 'r1', step: 'threads', waiting: false, failed: 0, done, rate: null, left: 20 - done, piled, outcome: '', endedAt: null });

test('pages drop onto the pile as the run counts them, and the pile carries over between collections', async () => {
    const { runTo, loops, piles } = await pacedNook({ opening: collecting('sync:likes:head', 0) });
    // Likes saves a page with 4 new posts (5 pages), then Bookmarks saves a page with nothing new.
    runTo(3000, [
        [1000, collecting('sync:likes:head', 5)],
        [1100, collecting('sync:bookmarks:head', 5)],
        [1150, collecting('sync:bookmarks:head', 6)],
    ]);
    assert.equal(Math.max(...piles.map(([, n]) => n)), 6, JSON.stringify(piles.filter(([t]) => t >= 1000 && t <= 1300)));
    assert.deepEqual(loops.map(([, id]) => id), ['syncing-pages-pile'], 'one pile for both collections');
    // Pages already counted aren't counted again by a repeated update.
    const before = piles.at(-1)[1];
    runTo(3100, [[3050, collecting('sync:bookmarks:head', 6)]]);
    assert.ok(piles.at(-1)[1] <= before);
});

test('a panel opened partway through the collections counts only the pages after', async () => {
    const { runTo, piles } = await pacedNook({ opening: collecting('sync:bookmarks:head', 40) });
    runTo(1500, [[1000, collecting('sync:bookmarks:head', 42)]]);
    assert.equal(Math.max(...piles.map(([, n]) => n)), 2);
});

test('pages from a collection that finished between updates still fill the next step\'s wait', async () => {
    // The connection check sees no collection step at all: the next update already shows the
    // threads step, with Likes' 5 pages counted.
    const { runTo, loops, piles } = await pacedNook({ starting: true });
    runTo(9000, [[800, threadsMood(0, 5)]]);
    assert.deepEqual(loops.map(([, id]) => id), ['setup-connect-test', 'syncing-pages-pile', 'threads-tree'], JSON.stringify(loops));
    assert.equal(Math.max(...piles.map(([, n]) => n)), 5);
});

test('the step after the collections waits for the pile to empty, sooner once it has an item', async () => {
    const handOver = async threads => {
        const { runTo, loops, piles } = await pacedNook({ opening: collecting('sync:likes:head', 0) });
        runTo(16000, [[500, collecting('sync:likes:head', 6)], [800, threads]]);
        const start = loops.find(([, id]) => id.startsWith('threads-tree'))?.[0];
        const emptied = piles.find(([t, n]) => t > 800 && n === 0)?.[0];
        assert.ok(start && emptied, JSON.stringify({ loops, start, emptied }));
        // The pile files while the step waits: no thread loop until it is empty.
        assert.ok(piles.filter(([t]) => t > 800 && t < start).every(([, , filing]) => filing));
        assert.ok(start >= emptied, `threads started at ${start}, pile empty at ${emptied}`);
        return start;
    };
    const waiting = await handOver(threadsMood(0, 6));
    const ready = await handOver(threadsMood(1, 6));
    // Six pages take a few seconds to file at normal speed; a finished item doubles the pace.
    assert.ok(waiting > 2500, `waiting hand-over at ${waiting}`);
    assert.ok(waiting - 800 > 1.6 * (ready - 800), `hand-over ${waiting} while waiting vs ${ready} with an item ready`);
});

test('the Jobs panel mood reads the active step, its cooldown and its live failure count', () => {
    const { nookSyncMood, nookSyncLoopFor } = loadScripts(browserContext(), ['core/runs.js', 'features/nook-motion.js', 'features/nook-idle.js', 'features/sync-nook.js'], '({ nookSyncMood, nookSyncLoopFor })');
    const steps = [
        { key: 'preflight:auth', state: 'complete' },
        { key: 'urls', state: 'active', activity: 'Fetching link preview', counters: '1,204 updated · 1,031 failed' },
    ];
    const app = { activity: { run_id: 'r1', state: 'running', progress: { active_step: 'urls', steps, issues: [] } } };
    const mood = nookSyncMood(app);
    assert.equal(mood.step, 'urls');
    assert.equal(mood.failed, 1031);
    assert.equal(mood.done, 0);
    assert.equal(mood.left, null);
    steps[1].total = 7;
    steps[1].completed = 5;
    assert.equal(nookSyncMood(app).left, 2);
    assert.equal(nookSyncMood(app).done, 5);
    assert.equal(nookSyncMood(app).age, 0);
    // The count last moved a quarter second before the worker reported.
    app.activity.updated_at = '2026-12-09T03:00:10.750Z';
    steps[1].progress_at = '2026-12-09T03:00:10.500Z';
    assert.equal(nookSyncMood(app).age, 250);
    assert.equal(mood.waiting, false);
    steps[1].activity = 'rate limited repeatedly, cooling down for 60.0s';
    assert.equal(nookSyncMood(app).waiting, true);
    steps[1].counters = '';
    assert.equal(nookSyncMood(app).failed, 0);
    // The pile's count: pages plus new posts over every collection step, finished ones included.
    assert.equal(mood.piled, 0);
    steps.push(
        { key: 'sync:likes:head', state: 'complete', metrics: { pages: 3, new_tweets: 41, tweets_seen: 60 } },
        { key: 'sync:bookmarks:head', state: 'active', metrics: { pages: 1, new_tweets: 0, tweets_seen: 20 } },
        { key: 'media', state: 'pending', metrics: { downloaded: 9 } },
    );
    assert.equal(nookSyncMood(app).piled, 45);

    assert.equal(nookSyncLoopFor('threads'), 'threads-tree');
    assert.equal(nookSyncLoopFor('articles'), 'articles-unroll');
    assert.equal(nookSyncLoopFor('urls'), 'unfurls-bloom');
    assert.equal(nookSyncLoopFor('ocr'), 'ocr-scan');
    assert.equal(nookSyncLoopFor('sync:likes:head'), 'syncing-pages-pile');
    assert.equal(nookSyncLoopFor('something-new'), 'syncing-spinner');
});

test('the threads and ocr steps loop freely through their variants without pacing to progress', async () => {
    for (const [step, variants] of [['threads', THREADS], ['ocr', OCR]]) {
        const at = (done, extra = {}) => ({
            phase: 'running', run: 'r1', step, waiting: false, failed: 0,
            done, rate: null, left: 20 - done, outcome: '', endedAt: null, ...extra,
        });
        const { runTo, loops } = await pacedNook({ opening: at(0) });
        // With no progress and rising failures, the step still shuffles its variants at normal
        // speed. Two laps of the longest set (threads, 21.6s a lap) show every one.
        runTo(44000, [[5000, at(0, { failed: 3 })], [12000, at(10, { rate: 4 })]]);
        assert.equal(loops[0][1], variants[0]);
        assert.deepEqual([...new Set(loops.map(([, id]) => id))].sort(), [...variants].sort(), step);
        assert.ok(loops.every(([, , speed]) => speed === 1), JSON.stringify(loops));
    }
});

test('the idle loop starts on a random idle, pauses at random and rests each idle after it plays', () => {
    const ctx = browserContext();
    const timers = [];
    ctx.setTimeout = (fn, ms) => { timers.push({ fn, ms }); return timers.length; };
    ctx.clearTimeout = () => {};
    const { nookIdleLoop, NOOK_IDLE_ANIMS } = loadScripts(ctx, ['features/nook-idle.js'], '({ nookIdleLoop, NOOK_IDLE_ANIMS })');
    assert.deepEqual([...NOOK_IDLE_ANIMS].sort(), ['idle-curious-scout', 'idle-snappy-blink']);

    // The first pick follows the random draw, not a fixed opener.
    const firstPicks = [0, 0.49, 0.5, 0.99].map(r => {
        const picked = [];
        nookIdleLoop(id => { picked.push(id); }, { now: () => 0, random: () => r }).start();
        return picked[0];
    });
    assert.deepEqual(firstPicks, [NOOK_IDLE_ANIMS[0], NOOK_IDLE_ANIMS[0], NOOK_IDLE_ANIMS[1], NOOK_IDLE_ANIMS[1]]);

    // Gaps fall in 5-11s, or 14-22s for an occasional long still spell (a draw under 0.2).
    const gaps = [[0.5, 0.0, 5000], [0.5, 1.0, 11000], [0.1, 0.0, 14000], [0.1, 1.0, 22000]].map(([long, spread, want]) => {
        const draws = [long, spread];
        timers.length = 0;
        nookIdleLoop(() => {}, { now: () => 0, random: () => draws.shift() }).schedule();
        return [timers[0].ms, want];
    });
    gaps.forEach(([got, want]) => assert.equal(got, want));

    // Always drawing the first ready idle walks the list while the cooldown holds each one out,
    // then the earliest comes back once 30s have passed since it played.
    let clock = 0;
    const played = [];
    const loop = nookIdleLoop(id => { played.push([clock, id]); }, { now: () => clock, random: () => 0 });
    for (let i = 0; i < 2; i += 1) { loop.start(); clock += 5000; }
    assert.deepEqual(played.map(([, id]) => id), [...NOOK_IDLE_ANIMS]);
    // At 30s the first idle (played at 0) is ready again; the second (played at 5s) is not.
    clock = 30000;
    loop.start();
    assert.equal(played.at(-1)[1], NOOK_IDLE_ANIMS[0]);
    // Fidgets faster than the cooldown allows fall back to whichever played longest ago.
    clock += 100;
    const before = played.length;
    for (let i = 0; i < 3; i += 1) { loop.start(); clock += 100; }
    assert.deepEqual(played.slice(before).map(([, id]) => id), [NOOK_IDLE_ANIMS[1], NOOK_IDLE_ANIMS[0], NOOK_IDLE_ANIMS[1]]);

    // A turn the host declines (Nook busy) doesn't put that idle on cooldown.
    const offered = [];
    let busy = true;
    const host = nookIdleLoop(id => { offered.push(id); return busy ? false : undefined; }, { now: () => 0, random: () => 0 });
    host.start();
    busy = false;
    host.start();
    assert.deepEqual(offered, [NOOK_IDLE_ANIMS[0], NOOK_IDLE_ANIMS[0]]);
});

run();
