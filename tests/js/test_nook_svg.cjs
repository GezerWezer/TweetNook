'use strict';

// NookSvg draws a player's frames by updating a persistent <svg> in place, while renderMix
// builds the same frame as a string through rig.composeSvg. The two must agree, or Setup and
// the Jobs panel draw a different Nook from the one the lab and the golden recording check.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JS_DIR, test, run } = require('./web_harness.cjs');
const { COLORS, mount, checkFrame } = require('./nook_svg_check.cjs');

const NOOK = path.join(JS_DIR, 'nook');
const NookPlayer = require(path.join(NOOK, 'player.js'));
const anims = {};
for (const file of fs.readdirSync(path.join(NOOK, 'anims')).filter(f => f.endsWith('.js'))) {
    const anim = require(path.join(NOOK, 'anims', file));
    anims[anim.id] = anim;
}

test('NookSvg draws every animation as renderMix does, through loops and endings', () => {
    let frames = 0;
    for (const [id, anim] of Object.entries(anims)) {
        const view = mount();
        const player = NookPlayer.create({ anims });
        player.play(id, { now: 0, loop: Boolean(anim.loop) });
        const opts = { remaining: 3, icon: 'heart' };
        const end = anim.loop ? anim.loop[1] + 600 : anim.duration + 50;
        for (let t = 0; t <= end; t += 23) {
            if (anim.loop && t >= anim.loop[1] && t < anim.loop[1] + 23) player.release({ now: t });
            checkFrame(player.frameMix(t, COLORS, opts), `${id} at ${t}`, view);
            frames++;
        }
    }
    assert.ok(frames > 5000);
});

test('NookSvg draws blends between animations as renderMix does', () => {
    const view = mount();
    const player = NookPlayer.create({ anims });
    const script = [
        [0, 'idle-curious-scout', {}],
        [500, 'error-bonk', { from: 'match', blend: 400 }],
        [1400, 'setup-connect-test', { loop: true, blend: 600 }],
        [3000, 'sad-lonely', { from: 'match-any', blend: 500 }],
        [4200, 'syncing-spinner', { loop: true, blend: 300 }],
        [6000, 'celebrating-groove', { blend: 450 }],
    ];
    for (let t = 0, i = 0; t < 8000; t += 16) {
        while (i < script.length && script[i][0] <= t) { player.play(script[i][1], { ...script[i][2], now: t }); i++; }
        checkFrame(player.frameMix(t, COLORS), `script at ${t}`, view);
    }
});

test('Nook keeps foreground, background and sky props separate from the eye', () => {
    const { renderer, nodes } = mount();
    const pose = NookPlayer.neutralMix();
    renderer.apply(pose, COLORS);
    const { neutral, body, sky, under, over } = nodes();
    assert.deepEqual(neutral.children.map(el => el.tag), ['path', 'path']);
    assert.deepEqual(body.children.map(el => el.tag), ['path', 'path', 'g']);
    for (const layer of [sky, under, over]) assert.equal(layer.attrs.class, 'nook-props');
    assert.equal(body.attrs.class, 'nook-pose');
});

run();
