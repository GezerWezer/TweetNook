'use strict';
// Renders every Nook animation, the player and the pages-pile controller frame by frame and
// hashes the frames, so a change that should leave Nook's drawing alone can prove it did.
//
//   node tests/js/nook_golden.cjs --check [FILE]            compare with a recording
//   node tests/js/nook_golden.cjs --write [FILE] [--frames]  record the current output
//
// FILE defaults to tests/fixtures/nook_golden.json, which test_nook_golden.cjs checks. Rerecord
// it only for an intended change to how Nook draws, and say what changed in the commit. The
// fixture keeps one hash per sequence; --frames keeps each frame's too, for a scratch recording
// that shows where a sequence first changes.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const NOOK = path.join(__dirname, '..', '..', 'tweetnook', 'web', 'static', 'js', 'nook');
const FIXTURE = path.join(__dirname, '..', 'fixtures', 'nook_golden.json');

const PALETTES = {
    light: { bg: '#ffffff', text: '#0f1419', accent: '#1d9bf0' },
    dim: { bg: '#15202b', text: '#f7f9f9', accent: '#1d9bf0' },
};
// The live inputs hosts pass in render's opts.
const STATES = {
    remaining1: { remaining: 1 },
    remaining5: { remaining: 5 },
    transparent: { transparent: true },
    icon: { icon: 'bookmark' },
    open: { open: true },
};
const STEP = 16;
const hash = s => crypto.createHash('sha1').update(String(s)).digest('hex').slice(0, 12);
function rng(seed) {
    return () => {
        seed |= 0; seed = seed + 0x6D2B79F5 | 0;
        let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
        t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
        return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
}

// The rig, the player and every animation, as node loads them from the sources.
function sourceModules() {
    const anims = {};
    for (const file of fs.readdirSync(path.join(NOOK, 'anims')).filter(f => f.endsWith('.js')).sort()) {
        const anim = require(path.join(NOOK, 'anims', file));
        anims[anim.id] = anim;
    }
    return { rig: require(path.join(NOOK, 'rig.js')), NookPlayer: require(path.join(NOOK, 'player.js')), anims };
}

// `modules` defaults to the sources; test_nook_packs.cjs passes what the pack bundles define.
function record({ rig, NookPlayer, anims } = sourceModules()) {
    const result = {};
    const add = (key, frames) => { result[key] = { all: hash(frames.join('|')), frames: frames.map(hash) }; };

    for (const [id, anim] of Object.entries(anims)) {
        const times = new Set();
        for (let t = -10; t <= anim.duration + 10; t += 10) times.add(t);
        for (const t of anim.keyTimes) times.add(t);
        if (anim.loop) for (const t of [anim.loop[0] - 1, anim.loop[0], anim.loop[1] - 1, anim.loop[1]]) times.add(t);
        const sorted = [...times].sort((a, b) => a - b);
        for (const [name, colors] of Object.entries(PALETTES)) add(`${id}|${name}`, sorted.map(t => anim.render(t, colors, rig)));
        for (const [name, state] of Object.entries(STATES)) {
            add(`${id}|${name}`, sorted.filter((_, i) => i % 2 === 0).map(t => anim.render(t, PALETTES.light, rig, state)));
        }
    }

    // The player, as a host drives it: each loop with its variant pool, then released to its
    // ending. test_nook_svg.cjs checks that NookSvg draws a mix as renderMix does.
    const frameOf = (player, t, colors, state) => NookPlayer.renderMix(player.frameMix(t, colors, state), colors, rig);
    for (const id of Object.keys(anims).filter(id => anims[id].loop)) {
        const state = id.startsWith('threads') || id.startsWith('syncing-conveyor') ? { remaining: 3, icon: 'heart' } : {};
        const player = NookPlayer.create({ anims, rng: rng(7) });
        player.play(id, { loop: true, now: 0 });
        const frames = [];
        let t = 0;
        for (; t < 9000; t += STEP) frames.push(frameOf(player, t, PALETTES.light, state));
        player.release({ now: t });
        for (; t < 9000 + anims[id].duration + 400; t += STEP) frames.push(frameOf(player, t, PALETTES.light, state));
        add(`player|${id}`, frames);
    }

    // Blended switches between animations: marks, pose matching, a slowed entry and a hand-over.
    const player = NookPlayer.create({ anims, rng: rng(3) });
    const script = [
        [0, 'idle-curious-scout', {}],
        [520, 'error-bonk', { from: 'match' }],
        [1300, 'error-bonk', { from: 'dash' }],
        [2000, 'thinking-puzzle', { loop: true }],
        [4200, 'searching-detective', { loop: true, from: 'sweep' }],
        [7000, 'sad-lonely', { from: 'match-any' }],
        [8600, 'importing-upload', { loop: true, then: 'importing-receive' }],
        [12400, 'setup-connect-test', { loop: true, from: 'signal' }],
    ];
    const frames = [];
    for (let t = 0, i = 0; t < 15000; t += STEP) {
        while (i < script.length && script[i][0] <= t) { player.play(script[i][1], { ...script[i][2], now: t }); i++; }
        if (t === 10800 || t === 14400) player.release({ now: t });
        frames.push(frameOf(player, t, PALETTES.dim, {}));
    }
    add('player|script', frames);

    const pile = anims['syncing-pages-pile'].createController({ clipId: 'c-gold' });
    const pileFrames = [];
    for (let t = 0; t < 9000; t += STEP) {
        if (t === 32) pile.addPage();
        if (t === 400) pile.addPages(5);
        if (t === 3008) pile.addPages(12);
        pile.step(STEP);
        pileFrames.push(pile.render(PALETTES.light, rig) + JSON.stringify(pile.getState()));
    }
    add('controller|pile', pileFrames);
    return result;
}

// One line per sequence that differs from `golden`, naming the first differing frame when the
// recording kept frame hashes.
function compare(result, golden) {
    const problems = [];
    for (const [key, got] of Object.entries(result)) {
        const want = golden[key];
        if (!want) { problems.push(`new      ${key}`); continue; }
        if (want.all === got.all) continue;
        const frame = want.frames ? `, first differing frame ${got.frames.findIndex((h, i) => h !== want.frames[i])}` : '';
        problems.push(`changed  ${key}${frame}`);
    }
    for (const key of Object.keys(golden)) if (!result[key]) problems.push(`missing  ${key}`);
    return problems;
}

module.exports = { FIXTURE, record, compare };

if (require.main === module) {
    const [mode, fileArg] = process.argv.slice(2);
    const file = fileArg && !fileArg.startsWith('--') ? path.resolve(fileArg) : FIXTURE;
    if (!['--write', '--check'].includes(mode)) {
        console.error('usage: nook_golden.cjs --check|--write [FILE] [--frames]');
        process.exit(2);
    }
    const result = record();
    if (mode === '--write') {
        const frames = process.argv.includes('--frames');
        const out = Object.fromEntries(Object.entries(result).map(([k, v]) => [k, frames ? v : { all: v.all }]));
        fs.writeFileSync(file, `${JSON.stringify(out, null, frames ? 0 : 1)}\n`);
        console.log(`wrote ${Object.keys(out).length} sequences to ${file}`);
    } else {
        const problems = compare(result, JSON.parse(fs.readFileSync(file, 'utf8')));
        for (const line of problems) console.log(line);
        console.log(problems.length ? `${problems.length} sequences differ` : `all ${Object.keys(result).length} sequences identical`);
        process.exit(problems.length ? 1 : 0);
    }
}
