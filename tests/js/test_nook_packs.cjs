'use strict';
// static/js/nook/packs.json decides what each host downloads, so it has to hold every Nook
// file exactly once, run family files before their members, and give each host every
// animation its code names. The pack bundles built from it have to draw what the sources do.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { browserContext, loadScripts, test, run } = require('./web_harness.cjs');
const { FIXTURE, record, compare } = require('./nook_golden.cjs');

const JS = path.join(__dirname, '..', '..', 'tweetnook', 'web', 'static', 'js');
const NOOK = path.join(JS, 'nook');
const packs = JSON.parse(fs.readFileSync(path.join(NOOK, 'packs.json'), 'utf8'));
const hostPacks = loadScripts(browserContext(), ['features/nook-loader.js'], 'NOOK_HOST_PACKS');
const filesIn = (dir, ext) => fs.readdirSync(path.join(NOOK, dir)).filter(name => name.endsWith(ext)).map(name => name.slice(0, -ext.length)).sort();
const listed = key => Object.values(packs).flatMap(pack => pack[key] || []);

test('every Nook file is in exactly one pack', () => {
    const once = (key, onDisk) => {
        const names = listed(key);
        assert.deepEqual(names.filter((name, i) => names.indexOf(name) !== i), [], `${key} listed twice`);
        assert.deepEqual([...names].sort(), onDisk, `${key} in packs.json and on disk differ`);
    };
    once('engine', filesIn('.', '.js'));
    once('families', filesIn('anims/families', '.js'));
    once('anims', filesIn('anims', '.js'));
    assert.deepEqual(Object.keys(packs).filter(name => packs[name].engine), ['core', 'drag']);
});

test('each host loads core first and a family file before its members', () => {
    for (const [host, names] of Object.entries(hostPacks)) {
        assert.equal(names[0], 'core', host);
        for (const [i, name] of names.entries()) {
            assert.ok(packs[name], `${host} loads an unknown pack ${name}`);
            const available = new Set(names.slice(0, i + 1).flatMap(earlier => packs[earlier].families || []));
            for (const anim of packs[name].anims || []) {
                const source = fs.readFileSync(path.join(NOOK, 'anims', `${anim}.js`), 'utf8');
                for (const [, family] of source.matchAll(/families\/(\w+)\.js/g)) {
                    assert.ok(available.has(family), `${host}: ${anim} needs the ${family} family before it`);
                }
            }
        }
    }
});

test('each host loads every animation its code names', () => {
    const ids = new Set(listed('anims'));
    const named = file => {
        const source = fs.readFileSync(path.join(JS, 'features', file), 'utf8');
        return [...source.matchAll(/'([a-z]+(?:-[a-z]+)+)'/g)].map(m => m[1]).filter(id => ids.has(id));
    };
    const shared = [...named('nook-idle.js'), ...named('nook-motion.js')];
    const hostFiles = { about: 'about-nook.js', setup: 'setup-nook.js', sync: 'sync-nook.js' };
    assert.deepEqual(Object.keys(hostFiles).sort(), Object.keys(hostPacks).sort());
    for (const [host, file] of Object.entries(hostFiles)) {
        const loaded = new Set(hostPacks[host].flatMap(name => packs[name].anims || []));
        const missing = [...new Set([...shared, ...named(file)])].filter(id => !loaded.has(id));
        assert.deepEqual(missing, [], `${host} plays animations none of its packs hold`);
    }
    assert.ok(named('sync-nook.js').length > 20 && named('setup-nook.js').length > 20, 'host files name their animations as literals');
});

test('the pack bundles leave out studio labels and draw every animation as recorded', () => {
    // A page loads core first, then shared before the setup and sync packs that use its families.
    const order = ['core', 'drag', 'shared', 'setup', 'sync'];
    assert.deepEqual([...order].sort(), Object.keys(packs).sort());
    const context = vm.createContext({});
    for (const name of order) {
        const bundle = fs.readFileSync(path.join(JS, `nook-${name}.min.js`), 'utf8');
        for (const anim of packs[name].anims || []) {
            const source = fs.readFileSync(path.join(NOOK, 'anims', `${anim}.js`), 'utf8');
            for (const [, , label] of source.matchAll(/^ {8}(?:variant|description): (['"])((?:(?!\1)[^\\]|\\.)*)\1,$/gm)) {
                const text = label.replace(/\\(.)/g, '$1');
                assert.ok(!bundle.includes(text), `nook-${name}.min.js still holds ${anim}'s label ${text.slice(0, 40)}`);
            }
        }
        vm.runInContext(bundle, context, { filename: `nook-${name}.min.js` });
    }
    assert.equal(typeof context.NookPilot.Pilot, 'function');
    assert.equal(typeof context.NookPilotDraw.draw, 'function');
    const { NookRig: rig, NookPlayer, NOOK_ANIMS: anims } = context;
    for (const anim of Object.values(anims)) {
        assert.deepEqual(['family', 'variant', 'order', 'description'].filter(label => label in anim), [], anim.id);
        assert.ok(Array.isArray(anim.keyTimes), `${anim.id} keeps keyTimes`);
    }
    const problems = compare(record({ rig, NookPlayer, anims }), JSON.parse(fs.readFileSync(FIXTURE, 'utf8')));
    assert.deepEqual(problems, [], 'Rebuild the packs with: node web-tools/bundle.cjs PATH_TO_ESBUILD');
});

run();
