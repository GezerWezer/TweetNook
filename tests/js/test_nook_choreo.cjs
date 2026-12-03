'use strict';
// NookChoreo compiles beats on named channels into the same tracks hand-written modules use, so
// a clip built with it has to draw what equivalent rows draw, and play in NookPlayer and NookSvg
// like any other module.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { JS_DIR, test, run } = require('./web_harness.cjs');
const { COLORS, mount, checkFrame } = require('./nook_svg_check.cjs');

const NOOK = path.join(JS_DIR, 'nook');
const rig = require(path.join(NOOK, 'rig.js'));
const NookPlayer = require(path.join(NOOK, 'player.js'));
const { clip } = require(path.join(NOOK, 'choreo.js'));
const snappyBlink = require(path.join(NOOK, 'anims', 'idle-snappy-blink.js'));
const curiousScout = require(path.join(NOOK, 'anims', 'idle-curious-scout.js'));

const define = (spec, build) => rig.defineAnim(clip(spec, build));
const near = (actual, expected, where) => assert.ok(Math.abs(actual - expected) < 1e-9, `${where}: ${actual} != ${expected}`);
// The arguments a frame hands composeSvg.
function captured(anim, t, opts = {}) {
    let args = null;
    const capRig = Object.create(rig);
    capRig.composeSvg = a => { args = a; return ''; };
    anim.render(t, COLORS, capRig, opts);
    return args;
}

test('sparse beats key only the channels they name, from rest and back to rest', () => {
    const anim = define({ id: 'choreo-sparse', duration: 1000 }, t => {
        t.at(300, { tilt: -11.3, ear: 1.22, brow: 0.24, gazeX: -0.62 }, { mode: 'snap' });
        t.at(600, { tilt: 4 });
        t.at(700, { gazeX: 0 }, { mode: 'hold' });
    });
    const at = ms => anim.poseAt(ms);
    assert.deepEqual(at(0), { body: { hop: 0, shiftX: 0, stretch: 0, lean: 0, tilt: 0 }, face: { ear: 0, earShift: 0, brow: 0, cheek: 0, smile: 0, footLift: 0, frown: 0 }, eye: [4, 0, 0, 0, 1] });
    const peak = at(300);
    assert.deepEqual([peak.body.tilt, peak.face.ear, peak.face.brow, peak.eye[1]], [-11.3, 1.22, 0.24, -0.62]);
    assert.equal(at(600).body.tilt, 4);
    // Channels no beat names never move.
    for (let ms = 0; ms <= 1000; ms += 25) {
        const { body, face, eye } = at(ms);
        assert.deepEqual([body.hop, body.shiftX, face.cheek, face.smile, eye[0], eye[2], eye[4]], [0, 0, 0, 0, 4, 0, 1], `at ${ms}`);
    }
    // tilt comes back to rest at the end; gazeX, whose last beat is at rest, holds there from 700.
    assert.equal(at(1000).body.tilt, 0);
    assert.ok(at(800).body.tilt > 0);
    assert.deepEqual([700, 800, 1000].map(ms => at(ms).eye[1]), [0, 0, 0]);
    assert.deepEqual(anim.keyTimes, [0, 300, 600, 700, 1000]);
    assert.throws(() => define({ id: 'choreo-typo', duration: 100 }, t => t.at(50, { tlit: 3 })), /no pose channel tlit/);
});

test('trail moves a group or one channel off the beat', () => {
    const anim = define({ id: 'choreo-trail', duration: 900 }, t => {
        t.at(300, { tilt: -6, ear: 1, brow: 0.5, gazeX: 0.8 }, { trail: { face: 30, eye: -15, brow: 60 } });
    });
    assert.equal(anim.poseAt(300).body.tilt, -6);
    assert.equal(anim.poseAt(330).face.ear, 1);
    assert.equal(anim.poseAt(360).face.brow, 0.5);
    assert.equal(anim.poseAt(285).eye[1], 0.8);
    assert.ok(anim.poseAt(300).face.ear < 1 && anim.poseAt(300).eye[1] < 0.8);
});

test('ease tracks run through trackAt, and set holds channels that do not move Nook', () => {
    const anim = define({ id: 'choreo-ease', duration: 800 }, t => {
        t.tracks('ease', 'body').set({ pivotY: 21, baseY: 24 });
        t.at(200, { hop: 1.5 }, { mode: 'out' }).at(500, { hop: -0.4 }, { mode: 'backOut' });
        t.at(400, { smile: 2 });
    });
    const hop = [[0, 'smooth', 0], [200, 'out', 1.5], [500, 'backOut', -0.4], [800, 'smooth', 0]];
    const smile = rig.splineTrack([[0, 'hold', 0], [400, null, 2], [800, 'hold', 0]]);
    for (let ms = 0; ms <= 800; ms += 7) {
        const pose = anim.poseAt(ms);
        assert.equal(pose.body.hop, (rig.trackAt(hop, ms) || [0])[0], `hop at ${ms}`);
        assert.equal(pose.face.smile, smile(ms)[0], `smile at ${ms}`);
        assert.deepEqual([pose.body.pivotY, pose.body.baseY], [21, 24]);
    }
});

test('a looping clip runs its intro into the cycle, repeats it and leaves through the outro', () => {
    const anim = define({ id: 'choreo-loop', duration: 2400, loop: [400, 2000], period: 800 }, t => {
        t.intro(i => i.at(200, { tilt: 8 }, { mode: 'snap' }));
        t.cycle(c => c.at(0, { tilt: 3, ear: 0.4 }).at(400, { tilt: -3, gazeX: 0.5 }).at(800, { tilt: 3 }).blink(500));
        t.outro(o => o.at(2200, { tilt: -2 }));
    });
    const at = ms => anim.poseAt(ms);
    assert.equal(at(200).body.tilt, 8);
    // The intro lands on the cycle's value at 0, which ear only the cycle keys arrives at too.
    assert.equal(at(400).body.tilt, 3);
    near(at(400 - 1e-6).face.ear, 0.4, 'ear into the loop');
    assert.equal(at(800).body.tilt, -3);
    for (let ms = 0; ms < 800; ms += 13) assert.deepEqual(at(1200 + ms), at(400 + ms), `cycle at ${ms}`);
    // gazeX, keyed mid-cycle only, wraps through rest.
    assert.equal(at(1200).eye[1], 0);
    // A cycle gesture repeats with it: the blink shuts the lid 75ms in.
    near(at(400 + 575).eye[0], -0.6, 'blink in the first cycle');
    near(at(1200 + 575).eye[0], -0.6, 'blink in the second cycle');
    // The outro leaves from the cycle's value at the loop end and ends at rest.
    assert.equal(at(2000).body.tilt, 3);
    assert.equal(at(2200).body.tilt, -2);
    assert.deepEqual(at(2400), at(0));
    assert.throws(() => define({ id: 'choreo-noloop', duration: 500 }, t => t.cycle(() => {})), /has no loop/);
});

test('micro-gestures act on top of the beats and leave once they finish', () => {
    const anim = define({ id: 'choreo-gestures', duration: 3000 }, t => {
        t.at(1000, { gazeX: 0.4, tilt: 5 }).at(2000, { gazeX: 0.4, tilt: 5 });
        t.blink(200, { dur: 300, hold: 50 });
        t.hop(800, { height: 2, dur: 400 });
        t.nod(1400, { depth: 1, dur: 360 });
        t.glance(2200, -1, { hold: 300, dur: 100 });
    });
    const bare = define({ id: 'choreo-bare', duration: 3000 }, t => {
        t.at(1000, { gazeX: 0.4, tilt: 5 }).at(2000, { gazeX: 0.4, tilt: 5 });
    });
    const at = ms => anim.poseAt(ms);
    // Blink: shut 30% of the way through the time it isn't held, for `hold` ms, then open.
    near(at(275).eye[0], -0.6, 'lid shut');
    near(at(325).eye[0], -0.6, 'lid held');
    assert.equal(at(500).eye[0], 4);
    // Hop: the apex at half its time, then back on the ground.
    near(at(1000).body.hop, 2 + bare.poseAt(1000).body.hop, 'hop apex');
    assert.equal(at(1200).body.hop, 0);
    // Nod: the body dips while the gaze and tilt keys go on underneath.
    assert.ok(at(1526).body.hop < -0.5);
    assert.equal(at(1526).body.tilt, bare.poseAt(1526).body.tilt);
    // Glance: holds the target gaze over the beat's, then gives the beat back.
    near(at(2300).eye[1], -1, 'glance');
    near(at(2550).eye[1], -1, 'glance held');
    for (const ms of [100, 600, 1300, 2000, 2900]) assert.deepEqual(at(ms), bare.poseAt(ms), `no gesture at ${ms}`);
});

test('eye morphs draw the rig morph on the pose, and the padlock lifts the brow', () => {
    const anim = define({ id: 'choreo-eyes', duration: 1600 }, t => {
        t.at(300, { gazeX: 0.5, lift: 0.2 }, { mode: 'hold' }).at(1200, { gazeX: 0.5, lift: 0.2 }, { mode: 'hold' });
        t.eyeMorph('x', { morph: [[0, 'hold', 0], [300, 'hold', 0], [400, 'snap', 1], [700, 'hold', 1], [800, 'hold', 0]] }, { size: 2.6 });
        t.eyeMorph('padlock', ms => ({ morph: ms >= 1000 && ms < 1400 ? 1 : 0, locked: 0.5 }), { cx: 16.2 });
    });
    assert.equal(captured(anim, 200).eyeCustom, undefined);
    const x = captured(anim, 400);
    near(x.pose.eye[1], 0.5, 'gaze');
    assert.equal(x.eyeCustom, rig.eyeMorphX({ morph: 1, size: 2.6, color: COLORS.accent, archGazeX: x.pose.eye[1], archLift: x.pose.eye[2] }));
    assert.equal(captured(anim, 900).eyeCustom, undefined);
    const lock = captured(anim, 1100);
    assert.equal(lock.eyeCustom, rig.eyeMorphPadlock({ morph: 1, locked: 0.5, cx: 16.2, color: COLORS.accent, bgColor: COLORS.bg }));
    assert.equal(lock.pose.face.brow, rig.padlockBrowLift({ morph: 1, locked: 0.5, cx: 16.2 }));
    assert.ok(lock.pose.face.brow > 0.5);
    assert.equal(captured(anim, 1500).pose.face.brow, 0);
    assert.throws(() => define({ id: 'choreo-noeye', duration: 100 }, t => t.eyeMorph('heart', () => ({}))), /no eye morph heart/);
});

test('layers and callbacks reach composeSvg in call order, with the pocket mask last under Nook', () => {
    const seen = [];
    const anim = define({ id: 'choreo-layers', duration: 1000 }, t => {
        t.at(500, { hop: 1, brow: 0.6 });
        t.sky(elapsed => (elapsed > 600 ? '<sky/>' : ''));
        t.under((elapsed, colors, pose, r, opts) => { seen.push([elapsed, colors, pose.body.hop, r.composeSvg !== rig.composeSvg, opts.clipId, opts.remaining]); return '<u1/>'; });
        t.under(() => '<u2/>').pocketMask();
        t.over(() => '<o1/>');
        t.burst(100, 200, { cx: 16, cy: 8, r0: 3, r1: 6, angles: [-40, 40], stagger: 10 });
        t.streaks(300, 200, { points: [[6, 20], [7, 23, 0.6]], angle: -90, length: 4 });
        t.shadow(elapsed => (elapsed < 800 ? { opacity: 0.2, rx: 6 } : null));
    });
    const args = captured(anim, 150, { remaining: 3 });
    assert.deepEqual(seen, [[150, COLORS, args.pose.body.hop, true, 'c-choreo-layers', 3]]);
    assert.equal(args.underlay, '<u1/><u2/>' + rig.pocketMaskMarkup(args.pose.body, args.pose.face, COLORS));
    const burst = rig.actionLines({ lines: rig.burstLines({ cx: 16, cy: 8, r0: 3, r1: 6, angles: [-40, 40] }), elapsed: 150, start: 100, end: 300, colors: COLORS, stagger: 10 });
    assert.ok(burst.length > 0);
    assert.equal(args.overlay, '<o1/>' + burst);
    assert.equal(args.sky, undefined);
    assert.deepEqual(args.shadow, { opacity: 0.2, rx: 6 });
    const streaks = rig.actionLines({ lines: rig.streakLines({ points: [[6, 20], [7, 23, 0.6]], angle: -90, length: 4 }), elapsed: 400, start: 300, end: 500, colors: COLORS });
    assert.equal(captured(anim, 400).overlay, '<o1/>' + streaks);
    const late = captured(anim, 900);
    assert.deepEqual([late.overlay, late.sky, late.shadow], ['<o1/>', '<sky/>', undefined]);
});

// idle-snappy-blink's rows as beats: each channel keyed where its row keys it, with that row's mode.
const BLINK_BEATS = t => {
    t.at(55, { rise: 3.68 }).at(92, { rise: 2.8 }).at(122, { rise: -0.68 }, { mode: 'land' })
        .at(192, { rise: -0.6 }, { mode: 'hold' }).at(305, { rise: 4.5 }, { mode: 'snap' }).at(485, { rise: 4 }, { mode: 'hold' });
    t.at(58, { lift: -0.1, widthScale: 1.02 }).at(125, { lift: 0, widthScale: 1.05 })
        .at(192, { lift: 0, widthScale: 1.05 }, { mode: 'hold' }).at(305, { lift: 0.25, widthScale: 0.96 })
        .at(470, { lift: 0, widthScale: 1 }, { mode: 'hold' });
    t.at(45, { hop: 0, stretch: 0 }, { mode: 'hold' }).at(150, { hop: -0.22, stretch: -0.028 })
        .at(315, { hop: 0.22, stretch: 0.022 }).at(475, { hop: 0, stretch: 0 }, { mode: 'hold' });
    t.at(30, { ear: 0 }, { mode: 'hold' }).at(182, { ear: -0.15 }).at(345, { ear: 0.45 }).at(485, { ear: 0 }, { mode: 'hold' });
    t.at(205, { cheek: 0, smile: 0 }, { mode: 'hold' }).at(335, { cheek: 0.2, smile: 2 }).at(485, { cheek: 0, smile: 0 }, { mode: 'hold' });
};

test('idle-snappy-blink rebuilt from its rows draws byte-identical frames', () => {
    // The same id, so the clip-path ids match too.
    const rebuilt = define({ id: snappyBlink.id, duration: snappyBlink.duration, keyTimes: snappyBlink.keyTimes }, BLINK_BEATS);
    const light = { bg: '#ffffff', text: '#0f1419', accent: '#1d9bf0' };
    let frames = 0;
    for (let ms = -10; ms <= snappyBlink.duration + 10; ms += 0.25) {
        for (const colors of [light, COLORS]) {
            assert.equal(rebuilt.render(ms, colors, rig), snappyBlink.render(ms, colors, rig), `at ${ms}`);
            frames++;
        }
    }
    assert.ok(frames > 3800);
    // And through the player, entering from another idle clip.
    const players = [{ ...snappyBlink }, rebuilt].map(anim => {
        const player = NookPlayer.create({ anims: { [anim.id]: anim, [curiousScout.id]: curiousScout } });
        player.play(curiousScout.id, { now: 0 });
        player.play(anim.id, { now: 700, from: 'match', blend: 160 });
        return player;
    });
    for (let ms = 0; ms < 1400; ms += 4) {
        const [want, got] = players.map(player => NookPlayer.renderMix(player.frameMix(ms, COLORS), COLORS, rig));
        assert.equal(got, want, `player at ${ms}`);
    }
});

test('the core pack bundle carries NookChoreo, and clips built from it draw as from the sources', () => {
    const context = vm.createContext({});
    vm.runInContext(fs.readFileSync(path.join(JS_DIR, 'nook-core.min.js'), 'utf8'), context, { filename: 'nook-core.min.js' });
    const { NookRig, NookChoreo } = context;
    const bundled = NookRig.defineAnim(NookChoreo.clip({ id: snappyBlink.id, duration: snappyBlink.duration }, BLINK_BEATS));
    for (let ms = 0; ms <= snappyBlink.duration; ms += 5) assert.equal(bundled.render(ms, COLORS, NookRig), snappyBlink.render(ms, COLORS, rig), `at ${ms}`);
});

test('clips play in NookPlayer and draw in NookSvg like any module', () => {
    const wave = define({ id: 'choreo-wave', duration: 1200, keyTimes: [0, 150, 300, 450, 600, 750, 900, 1050, 1200] }, t => {
        t.at(250, { tilt: -6, ear: 0.8 }, { trail: { face: 30 } }).at(700, { tilt: 5, smile: 2 }).hop(800, { dur: 300 });
        t.eyeMorph('arc', { morph: [[0, 'hold', 0], [400, 'snap', 1], [900, 'hold', 0]] }, { sweepDeg: 360 });
        t.burst(820, 220, { cx: 16, cy: 6, r0: 3, r1: 5.5, angles: [-50, 0, 50] }).pocketMask();
        t.shadow(() => ({ opacity: 0.16 }));
    });
    const loop = define({ id: 'choreo-spin', duration: 2600, loop: [500, 2100], marks: { spin: 500, done: 2100 } }, t => {
        t.intro(i => i.at(300, { lean: 1.2, rise: 3 }));
        t.cycle(c => c.at(0, { tilt: -4, rise: 3.5 }).at(800, { tilt: 4, rise: 3.5 }).glance(200, 0.8, { hold: 200 }));
        t.outro(o => o.at(2300, { smile: 2 }).blink(2250));
        t.over((elapsed, colors) => `<circle cx="16" cy="4" r="1" fill="${colors.accent}"/>`);
    });
    const anims = { [wave.id]: wave, [loop.id]: loop, [curiousScout.id]: curiousScout };
    const view = mount();
    const player = NookPlayer.create({ anims });
    let frames = 0;
    const script = [
        [0, curiousScout.id, {}],
        [400, wave.id, { from: 'match', blend: 300 }],
        [1500, loop.id, { loop: true, blend: 400 }],
    ];
    let released = false;
    for (let ms = 0, i = 0; ms < 9000; ms += 16) {
        while (i < script.length && script[i][0] <= ms) { player.play(script[i][1], { ...script[i][2], now: ms }); i++; }
        if (ms >= 6000 && !released) { player.release({ now: ms }); released = true; }
        const mix = player.frameMix(ms, COLORS);
        checkFrame(mix, `player at ${ms}`, view);
        frames++;
        // The loop keeps playing until released, then runs its outro to the neutral icon.
        if (ms > 2500 && ms < 6000) assert.equal(mix.neutral, false, `looping at ${ms}`);
        if (ms > 8200) assert.equal(mix.neutral, true, `ended at ${ms}`);
    }
    assert.ok(frames >= 500);
    // A capture of each clip is a pose, not an opaque string, so the player can morph it.
    const mix = NookPlayer.captureFrame(wave, 600, COLORS, rig);
    assert.deepEqual([mix.opaque, mix.neutral, mix.over.length, mix.under.length], [[], false, 0, 1]);
    assert.ok(mix.eyes[0].markup && mix.shadow.opacity === 0.16);
});

run();
