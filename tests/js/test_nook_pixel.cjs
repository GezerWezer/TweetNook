'use strict';

const assert = require('node:assert/strict');
const path = require('node:path');
const { JS_DIR, test, run } = require('./web_harness.cjs');
const { COLORS, mount, checkFrame } = require('./nook_svg_check.cjs');
const player = require(path.join(JS_DIR, 'nook/player.js'));

test('only the two desktop themes replace the folder, including at rest and after a theme switch', () => {
    const dataset = { theme: 'classic-light' };
    const view = mount(dataset);
    const { renderer, nodes } = view;
    const rest = player.neutralMix();
    const pose = { ...rest, neutral: false };
    checkFrame(pose, 'ordinary', view);
    const vector = nodes().folder;
    for (const [key, shell, eye] of [
        ['windows-95', '#ffcf43', '#2762eb'],
        ['steam-green', '#94a77c', '#ffdd53'],
    ]) {
        dataset.theme = key;
        renderer.apply(rest, COLORS);
        const { stage, neutral, body } = nodes();
        assert.equal(neutral.attrs.display, 'none');
        assert.notEqual(stage.attrs.display, 'none');
        const [, folder, arch] = body.children;
        assert.equal(folder.attrs['shape-rendering'], 'crispEdges');
        assert.equal(arch.attrs['shape-rendering'], 'crispEdges');
        assert.ok(folder.innerHTML.includes(shell));
        assert.ok(arch.innerHTML.includes(eye));
        assert.doesNotMatch(folder.innerHTML + arch.innerHTML, /NaN|undefined|\d\.\d/);
        const open = arch.innerHTML;
        const resting = folder.innerHTML;
        renderer.apply({ ...pose, eyes: [{ arch: [0, 0, 0, 0, 1], op: 1 }] }, COLORS);
        assert.equal(folder.innerHTML, resting);
        assert.notEqual(arch.innerHTML, open);
        renderer.apply(pose, COLORS);
        assert.equal(arch.innerHTML, open);
    }
    dataset.theme = 'frutiger-aero';
    checkFrame(rest, 'restored icon', view);
    checkFrame(pose, 'restored pose', view);
    assert.equal(nodes().folder, vector);
});

// Expand the ink runs on the shared grid, including every shade of the bevel.
function pixels(markup) {
    assert.match(markup, /^<g transform="scale\(\.5\)">/);
    const grid = Array.from({ length: 64 }, () => Array(64).fill(null));
    for (const [, color, d] of markup.matchAll(/<path fill="([^"]+)" d="([^"]+)"/g)) {
        for (const [, x, y, w] of d.matchAll(/M(\d+) (\d+)h(\d+)v1H/g)) {
            grid[y].fill(color, +x, +x + +w);
        }
    }
    return grid;
}

test('both resting sprites leave room for the open eye above the upturned smile', () => {
    for (const theme of ['windows-95', 'steam-green']) {
        const { renderer, nodes } = mount({ theme });
        renderer.apply(player.neutralMix(), COLORS);
        const [, folder, eye] = nodes().body.children;
        const shell = pixels(folder.innerHTML), arch = pixels(eye.innerHTML);
        for (const [x, y] of [[19, 34], [44, 34], [32, 25], [23, 41]]) {
            assert.ok(arch[y][x], `${theme} eye at ${x},${y}`);
        }
        for (const [y, row] of arch.entries()) {
            assert.deepEqual(row.map(Boolean), row.map(Boolean).reverse(), 'symmetric eye');
            assert.ok(row.every((ink, x) => !ink || !shell[y][x]), 'eye clears the folder');
        }
        assert.ok(!arch[38][32], 'open arch');
        assert.ok(shell[42][30], 'raised tip');
        assert.ok(!shell[45][40], 'open curl');
        assert.ok(shell[54][40] && shell[54][11], 'smile and stem meet the same baseline');
        assert.ok(shell.slice(55).every(row => !row.some(Boolean)), 'nothing below the baseline');
    }
});

test('pixel poses keep animated props and mixed eyes without a permanent sheet of paper', () => {
    const { renderer, nodes } = mount({ theme: 'windows-95' });
    const frame = {
        ...player.neutralMix(), neutral: false, body: { hop: 3 },
        eyes: [{ arch: [4, 0, 0, 0, 1], op: .5 }, { markup: '<circle r="2"/>', op: .5 }],
        under: [['<rect/>', 1]], over: [['<path/>', 1]], sky: [['<line/>', 1]],
    };
    renderer.apply(frame, COLORS, true);
    const { body, under, over, sky } = nodes();
    assert.equal(under.innerHTML, '<rect/>');
    assert.equal(over.innerHTML, '<path/>');
    assert.equal(sky.innerHTML, '<line/>');
    assert.match(body.attrs.transform, / -3\.000\)$/);
    const [pocket, folder, eye] = body.children;
    assert.equal(pocket.attrs.fill, COLORS.bg);
    assert.equal(pocket.attrs.stroke, 'none');
    assert.ok(pocket.attrs.d);
    assert.match(eye.innerHTML, /<g opacity="0.500"><circle r="2"\/><\/g>/);
    assert.match(eye.innerHTML, /#2762eb/);
    const gold = ['#251b21', '#ae5320', '#f09328', '#ffcf43', '#fff59d', '#ffffff'];
    const shellColors = () => folder.innerHTML.match(/#[0-9a-f]{6}/gi);
    assert.deepEqual(shellColors(), gold);
    const shell = folder.innerHTML;
    for (const spinMorph of [.5, 1]) {
        renderer.apply({ ...frame, face: { ...frame.face, spinMorph } }, COLORS);
        assert.equal(pocket.attrs.d, '');
        assert.deepEqual(shellColors(), gold);
        assert.notEqual(folder.innerHTML, shell);
        assert.doesNotMatch(folder.innerHTML, /NaN/);
    }
});

test('the gap and eye orbit twice without rotating the pixel grid or relighting the rim', () => {
    const rig = require(path.join(JS_DIR, 'nook/rig.js'));
    const spin = require(path.join(JS_DIR, 'nook/anims/syncing-spinner.js'));
    for (const [theme, accent] of [['windows-95', '#2762eb'], ['steam-green', '#ffdd53']]) {
        const { renderer, nodes } = mount({ theme });
        const colors = { ...COLORS, pixel: true };
        function frame(t) {
            renderer.apply(player.captureFrame(spin, t, colors, rig), colors);
            const { body } = nodes();
            const [, ring, eye] = body.children;
            assert.equal(body.attrs.transform, undefined, 'no rotation of the pixel grid');
            assert.ok(!ring.innerHTML.includes(accent));
            assert.ok(eye.innerHTML.includes(accent));
            assert.doesNotMatch(eye.innerHTML, /circle|NaN/);
            return [ring.innerHTML, eye.innerHTML];
        }
        for (const t of [205, 480, 610, 2600, 2850, 3040]) {
            const mix = player.captureFrame(spin, t, COLORS, rig);
            assert.deepEqual(player.captureFrame(spin, t, colors, rig), mix, 'same choreography as the vector spinner');
            frame(t);
        }
        const start = frame(710);
        assert.deepEqual(frame(1530), start);
        assert.deepEqual(frame(2350), start);

        // The dot reaches 3 o'clock at 939 ms. During each quarter turn the
        // opposite quadrant must retain every pixel, including highlights.
        const quarters = [[51, 32], [32, 51], [12, 32], [32, 12]];
        let footprint;
        for (const [i, [x, y]] of quarters.entries()) {
            const t = 939 + i * 205;
            const [ring, eye] = frame(t).map(pixels);
            assert.equal(ring[y][x], null, 'open gap');
            assert.equal(eye[y][x], accent, 'eye in the gap');
            assert.ok(ring[63 - y][63 - x], 'solid rim opposite the gap');
            for (let dt = 0; dt < 205; dt += 25) {
                const [arc, dot] = frame(t + dt).map(pixels);
                const stamp = dot.map(row => row.filter(Boolean)).filter(row => row.length);
                footprint ??= stamp;
                assert.deepEqual(stamp, footprint, 'consistent eye and glint');
                for (let j = 0; j < 32; j++) {
                    const row = i < 2 ? j : j + 32;
                    const col = i === 0 || i === 3 ? 0 : 32;
                    assert.deepEqual(arc[row].slice(col, col + 32), ring[row].slice(col, col + 32));
                }
            }
        }
        renderer.apply(player.captureFrame(spin, spin.duration, colors, rig), colors);
        const settled = nodes().body.children.slice(1).map(n => n.innerHTML);
        renderer.apply(player.neutralMix(), colors);
        assert.deepEqual(nodes().body.children.slice(1).map(n => n.innerHTML), settled);
    }
});

run();
