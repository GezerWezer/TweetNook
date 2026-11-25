'use strict';

// NookSvg draws a player's frames by updating a persistent <svg> in place, while renderMix
// builds the same frame as a string through rig.composeSvg. The two must agree, or Setup and
// the Jobs panel draw a different Nook from the one the lab and the golden recording check.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JS_DIR, test, run } = require('./web_harness.cjs');

const NOOK = path.join(JS_DIR, 'nook');
const rig = require(path.join(NOOK, 'rig.js'));
const NookPlayer = require(path.join(NOOK, 'player.js'));
const NookSvg = require(path.join(NOOK, 'svg.js'));
const anims = {};
for (const file of fs.readdirSync(path.join(NOOK, 'anims')).filter(f => f.endsWith('.js'))) {
    const anim = require(path.join(NOOK, 'anims', file));
    anims[anim.id] = anim;
}
const COLORS = { bg: '#15202b', text: '#f7f9f9', accent: '#1d9bf0' };

function fakeElement(tag) {
    return {
        tag,
        attrs: {},
        children: [],
        innerHTML: '',
        setAttribute(name, value) { this.attrs[name] = String(value); },
        removeAttribute(name) { delete this.attrs[name]; },
        appendChild(child) { this.children.push(child); },
        append(...children) { this.children.push(...children); },
        replaceChildren(...children) { this.children = children; },
    };
}

function mount() {
    const doc = { createElementNS: (_, tag) => fakeElement(tag) };
    const svg = fakeElement('svg');
    svg.ownerDocument = doc;
    const renderer = NookSvg.create(svg, { rig, idPrefix: 'parity' });
    // The tree NookSvg builds: defs, bg, sky, stage (shadow, under, body, over), neutral, opaque.
    const nodes = () => {
        const [, bg, sky, stage, neutral, opaque] = svg.children;
        const [shadow, under, body, over] = stage.children;
        const [folder, eyePath, eyeCustom] = body.children;
        return { bg, sky, stage, shadow, under, body, folder, eyePath, eyeCustom, over, neutral, opaque };
    };
    return { renderer, nodes };
}

const shown = el => el.attrs.display !== 'none';

// Checks one frame part by part against the string renderMix draws.
function checkFrame(mix, where, view) {
    const want = NookPlayer.renderMix(mix, COLORS, rig, 'parity-clip');
    view.renderer.apply(mix, COLORS, false);
    const n = view.nodes();
    if (mix.opaque.length === 1 && mix.opaque[0][1] >= 0.999 && !mix.over.length && !mix.under.length && !mix.sky.length) {
        assert.equal(shown(n.stage), false, where);
        assert.equal(n.opaque.innerHTML, want.replace('<svg ', '<svg width="32" height="32" '), where);
        return;
    }
    if (mix.neutral) {
        assert.equal(shown(n.neutral), true, where);
        assert.equal(shown(n.stage), false, where);
        assert.equal(want, rig.composeSvg({ colors: COLORS }), where);
        const [folder, eye] = n.neutral.children;
        assert.ok(want.includes(`<path fill="${folder.attrs.fill}" d="${folder.attrs.d}"/>`), `${where}: neutral folder`);
        assert.ok(want.includes(`<path fill="${eye.attrs.fill}" d="${eye.attrs.d}"/>`), `${where}: neutral eye`);
        return;
    }
    assert.equal(shown(n.stage), true, where);
    // The layers, put back where renderMix draws them.
    const marked = NookPlayer.renderMix({ ...mix, sky: [['<!--S-->', 1]], under: [['<!--U-->', 1]], over: [['<!--O-->', 1]] }, COLORS, rig, 'parity-clip');
    const layered = marked.replace('<!--S-->', n.sky.innerHTML).replace('<!--U-->', n.under.innerHTML).replace('<!--O-->', n.over.innerHTML);
    if (!mix.opaque.length) assert.equal(layered, want, `${where}: layers`);
    // Nook itself: the body transform, the folder, and the arch or custom eye.
    const transform = n.body.attrs.transform;
    const eye = shown(n.eyePath)
        ? `<path fill="none" stroke="${n.eyePath.attrs.stroke}" stroke-width="4" stroke-linecap="round" d="${n.eyePath.attrs.d}"/>`
        : n.eyeCustom.innerHTML;
    const nook = (transform ? `<g transform="${transform}">` : '<g>')
        + `<path fill="none" stroke="${n.folder.attrs.stroke}" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" d="${n.folder.attrs.d}"/>`
        + eye + '</g>';
    assert.ok(want.includes(nook), `${where}: Nook's body`);
    if (shown(n.shadow)) {
        const s = n.shadow.attrs;
        assert.ok(want.includes(`<ellipse cx="${s.cx}" cy="${s.cy}" rx="${s.rx}" ry="${s.ry}" fill="${s.fill}" opacity="${s.opacity}"/>`), `${where}: shadow`);
    } else {
        // The ground shadow is the one ellipse filled with the text colour; props draw others.
        assert.ok(!new RegExp(`<ellipse [^>]*fill="${COLORS.text}" opacity=`).test(want), `${where}: no shadow`);
    }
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

run();
