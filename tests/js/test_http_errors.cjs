'use strict';

// core/http.js reads the server's one error shape, {"detail": {"code", "message"}}.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { JS_DIR } = require('./page_scripts.cjs');

const context = {};
vm.createContext(context);
vm.runInContext(fs.readFileSync(path.join(JS_DIR, 'core', 'http.js'), 'utf8'), context);
const { apiErrorMessage, apiErrorCode } = vm.runInContext('({ apiErrorMessage, apiErrorCode })', context);

const tests = [];
function test(name, fn) {
    tests.push({ name, fn });
}

test('the message of an API error is shown', () => {
    const data = { detail: { code: 'conflict', message: 'No Web or scheduled task is running.' } };
    assert.equal(apiErrorMessage(data, 'Could not stop task'), 'No Web or scheduled task is running.');
    assert.equal(apiErrorCode(data), 'conflict');
});

test('a rejected request falls back: its message names parameters', () => {
    const data = { detail: { code: 'invalid_request', message: 'body.schedule: Field required', errors: [{ loc: ['body', 'schedule'] }] } };
    assert.equal(apiErrorMessage(data, 'Could not save schedule'), 'Could not save schedule');
    assert.equal(apiErrorCode(data), 'invalid_request');
});

test('a body that is not an API error falls back', () => {
    for (const data of [{}, null, undefined, { detail: 'proxy said no' }, { detail: { code: 'x', message: '' } }]) {
        assert.equal(apiErrorMessage(data, 'Fallback'), 'Fallback');
    }
    assert.equal(apiErrorCode({ detail: 'proxy said no' }), '');
});

let failures = 0;
for (const { name, fn } of tests) {
    try {
        fn();
        process.stdout.write(`ok - ${name}\n`);
    } catch (error) {
        failures += 1;
        process.stderr.write(`not ok - ${name}\n${error.stack}\n`);
    }
}
process.stdout.write(`\n${tests.length - failures}/${tests.length} API error tests passed\n`);
if (failures) process.exitCode = 1;
