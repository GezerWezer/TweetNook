'use strict';
// Checks a NookPlayer frame drawn by NookSvg against the string renderMix builds from the same
// mix, part by part. test_nook_svg.cjs runs it over every animation; test_nook_choreo.cjs over
// clips built with NookChoreo.
const assert = require('node:assert/strict');
const path = require('node:path');
const { JS_DIR } = require('./web_harness.cjs');

const NOOK = path.join(JS_DIR, 'nook');
const rig = require(path.join(NOOK, 'rig.js'));
const NookPlayer = require(path.join(NOOK, 'player.js'));
const NookSvg = require(path.join(NOOK, 'svg.js'));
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

function mount(dataset = {}) {
    const doc = { documentElement: { dataset }, createElementNS: (_, tag) => fakeElement(tag) };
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

module.exports = { COLORS, mount, checkFrame };
