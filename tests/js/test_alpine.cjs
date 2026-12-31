'use strict';

// core/alpine.js against a stand-in for Alpine's teardown: cleanups run in the order they were
// added, and a template's own directive takes what it drew out before the walk reaches it.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { JS_DIR } = require('./page_scripts.cjs');

function startAlpine() {
    const listeners = new Map();
    const inits = [];
    const cleanups = new Map();
    const ended = [];
    const onAttributeRemoved = (element, name, callback) => {
        if (!cleanups.has(element)) cleanups.set(element, new Map());
        cleanups.get(element).set(name, callback);
    };
    const Alpine = {
        interceptInit: callback => inits.push(callback),
        onAttributeRemoved,
        destroyTree(element) {
            ended.push(element);
            cleanups.get(element)?.forEach(callback => callback());
            (element.children || []).forEach(child => Alpine.destroyTree(child));
        },
    };
    const context = { Alpine, document: { addEventListener: (type, listener) => listeners.set(type, listener) } };
    vm.runInNewContext(fs.readFileSync(path.join(JS_DIR, 'core', 'alpine.js'), 'utf8'), context);
    listeners.get('alpine:init')();
    // Like x-if and x-for: drawing goes beside the template, and cleaning up removes it again.
    const init = (element, directive) => {
        inits.forEach(callback => callback(element));
        if (directive) onAttributeRemoved(element, directive, () => {
            delete element._x_currentIfEl;
            delete element._x_lookup;
        });
        return element;
    };
    return { Alpine, ended, init };
}

const { Alpine, ended, init } = startAlpine();
const button = { tagName: 'BUTTON' };
const nestedIf = init({ tagName: 'TEMPLATE', _x_currentIfEl: button }, 'x-if');
const batch = { tagName: 'DIV', children: [nestedIf] };
const other = { tagName: 'DIV' };
const batches = init({ tagName: 'TEMPLATE', _x_lookup: { 'regular:0:30': batch, 'regular:30:60': other } }, 'x-for');
const closedIf = init({ tagName: 'TEMPLATE' }, 'x-if');
const plain = init({ tagName: 'DIV', _x_currentIfEl: { tagName: 'P' } });
const conversation = { tagName: 'DIV', children: [batches, closedIf, plain] };

Alpine.destroyTree(conversation);
assert.deepEqual(new Set(ended), new Set([conversation, batches, batch, nestedIf, button, other, closedIf, plain]));
console.log('ok - closing an element ends what its nested templates drew');
