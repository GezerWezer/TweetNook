'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const { FIXTURE, record, compare } = require('./nook_golden.cjs');
const { test, run } = require('./web_harness.cjs');

test('every Nook animation, the player and the pile controller draw as recorded', () => {
    const problems = compare(record(), JSON.parse(fs.readFileSync(FIXTURE, 'utf8')));
    assert.deepEqual(problems, [], 'An intended drawing change rerecords with: node tests/js/nook_golden.cjs --write');
});

run();
