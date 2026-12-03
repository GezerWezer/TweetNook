'use strict';

// NookChoreo: writes an animation as beats on named pose channels instead of hand-built track
// tables. clip(spec, build) runs build(t) once as the module loads, compiles every keyed channel
// to a track of its own, and returns the spec with a render for defineAnim:
//
//   return clip({ id, duration: 900, ... }, t => {
//       t.at(300, { tilt: -11.3, ear: 1.22, gazeX: -0.62 }, { mode: 'snap', trail: { face: 30 } });
//       t.blink(520).over((elapsed, colors, pose, rig) => ...);
//   });
//
// Channels are the body, face and eye fields of a pose (the eye's are rise, gazeX, lift, slant
// and widthScale). One a clip never keys stays at rest. A keyed one starts from rest at 0 and,
// unless its last beat already sits at rest, comes back to rest at the clip's end. Each channel
// gets its own track, and a spline's channels never interact, so beats copied from a module's
// rows draw exactly what those rows do. A module in anims/ gets the builder the way it gets a
// family file: require('../choreo.js') in node, root.NookChoreo in a page.
(function (root, factory) {
    const node = typeof module !== 'undefined' && module.exports;
    const rig = node ? require('./rig.js') : root.NookRig;
    if (node) module.exports = factory(rig);
    else root.NookChoreo = factory(rig);
})(typeof globalThis !== 'undefined' ? globalThis : this, function (NookRig) {
    const { BODY_CHANNELS, FACE_CHANNELS, BODY_DEFAULTS, FACE_DEFAULTS, EYE_NEUTRAL, splineTrack, trackAt, lerp } = NookRig;
    const EYE_CHANNELS = ['rise', 'gazeX', 'lift', 'slant', 'widthScale'];
    const GROUP = {};
    const REST = {};
    for (const [group, defaults] of [['body', BODY_DEFAULTS], ['face', FACE_DEFAULTS]]) {
        for (const ch of Object.keys(defaults)) { GROUP[ch] = group; REST[ch] = defaults[ch]; }
    }
    EYE_CHANNELS.forEach((ch, i) => { GROUP[ch] = 'eye'; REST[ch] = EYE_NEUTRAL[i]; });
    const MORPHS = {
        x: 'eyeMorphX', arc: 'eyeMorphArc', check: 'eyeMorphCheck', signal: 'eyeMorphSignal',
        padlock: 'eyeMorphPadlock', eyeOff: 'eyeMorphEyeOff', spinnerDot: 'eyeMorphSpinnerDot',
    };

    // A 0..1 envelope through [ms, mode, value] rows, for gestures.
    const envelope = rows => { const at = splineTrack(rows); return t => at(t)[0]; };

    // Adds beats and micro-gestures to `target` for one timeline: the whole clip, or one phase of
    // a looping clip (the cycle counts from the loop start). Gestures act on top of the beats.
    function timeline(target) {
        const keys = {};
        const gestures = [];
        const gesture = (from, to, apply) => { gestures.push({ from, to, apply }); return target; };
        Object.assign(target, {
            // Keys channels at ms. mode is the row mode splineTrack or trackAt takes; trail moves
            // a group's ('body', 'face', 'eye') or a channel's key by that many ms.
            at(ms, values, { mode = null, trail = {} } = {}) {
                for (const [ch, value] of Object.entries(values)) {
                    if (!(ch in GROUP)) throw new Error(`NookChoreo: no pose channel ${ch}`);
                    (keys[ch] = keys[ch] || []).push([ms + (trail[ch] ?? trail[GROUP[ch]] ?? 0), mode, value]);
                }
                return target;
            },
            // The lid snaps shut, holds, and springs open, with a small squash of the body.
            blink(ms, { dur = 300, hold = 50, squash = 0.03 } = {}) {
                const shut = ms + (dur - hold) * 0.3;
                const e = envelope([[ms, 'hold', 0], [shut, 'land', 1], [shut + hold, 'hold', 1], [ms + dur, 'snap', 0]]);
                return gesture(ms, ms + dur, (mix, t) => {
                    const k = e(t);
                    mix('rise', v => lerp(v, -0.6, k));
                    mix('widthScale', v => v * (1 + 0.05 * k));
                    mix('stretch', v => v - squash * k);
                    mix('hop', v => v - 6 * squash * k);
                });
            },
            // A squat, a jump to `height` and a landing that gives under the weight.
            hop(ms, { height = 1.6, dur = 420, squash = 0.06 } = {}) {
                const at = f => ms + f * dur;
                const lift = envelope([[ms, 'hold', 0], [at(0.2), 'launch', -0.1 * height], [at(0.5), 'hold', height], [at(0.8), 'land', 0], [ms + dur, 'hold', 0]]);
                const give = envelope([[ms, 'hold', 0], [at(0.2), 'launch', -squash], [at(0.35), null, 0.8 * squash], [at(0.5), 'hold', 0], [at(0.8), 'land', -squash], [ms + dur, 'hold', 0]]);
                return gesture(ms, ms + dur, (mix, t) => {
                    mix('hop', v => v + lift(t));
                    mix('stretch', v => v + give(t));
                });
            },
            // A dip of the head with the eye lowered, the ear flopping a beat behind.
            nod(ms, { depth = 0.8, dur = 360 } = {}) {
                const dip = envelope([[ms, 'hold', 0], [ms + 0.35 * dur, 'land', -1], [ms + 0.7 * dur, null, 0.15], [ms + dur, 'hold', 0]]);
                const lag = 0.08 * dur;
                return gesture(ms, ms + dur + lag, (mix, t) => {
                    const k = dip(t);
                    mix('hop', v => v + 0.6 * depth * k);
                    mix('stretch', v => v + 0.04 * depth * k);
                    mix('lift', v => v + 0.3 * depth * k);
                    mix('ear', v => v - 0.25 * depth * dip(t - lag));
                });
            },
            // The gaze darts to gazeX, holds, and drifts back.
            glance(ms, gazeX, { hold = 400, dur = 110 } = {}) {
                const end = ms + 2.4 * dur + hold;
                const e = envelope([[ms, 'hold', 0], [ms + dur, 'snap', 1], [ms + dur + hold, 'hold', 1], [end, 'smooth', 0]]);
                return gesture(ms, end, (mix, t) => mix('gazeX', v => lerp(v, gazeX, e(t))));
            },
        });
        return { keys, gestures };
    }

    // Rows for one channel over [from, to], anchored at `from` to `start` and, unless the last
    // beat already holds it, at `to` to `end`. A later beat at the same ms replaces an earlier one.
    function anchored(beats, from, to, start, end, rest) {
        const rows = [];
        for (const row of [...beats].sort((a, b) => a[0] - b[0])) {
            if (rows.length && rows[rows.length - 1][0] === row[0]) rows[rows.length - 1] = row;
            else rows.push(row);
        }
        if (!rows.length || rows[0][0] > from) rows.unshift([from, rest, start]);
        if (rows[rows.length - 1][0] < to && rows[rows.length - 1][2] !== end) rows.push([to, rest, end]);
        return rows;
    }

    function clip(spec, build) {
        const { duration, loop = null } = spec;
        if (!(duration > 0)) throw new Error(`NookChoreo: ${spec.id} needs a duration`);
        const kinds = {};
        const fixed = {};
        const layers = { eye: [], sky: [], under: [], over: [], shadow: [] };
        let pocketMask = false;
        const t = { duration, loop };
        const main = loop ? null : timeline(t);
        const phases = {};
        const phase = name => fn => {
            if (!loop) throw new Error(`NookChoreo: ${spec.id} has no loop for t.${name}`);
            const target = {};
            phases[name] = timeline(target);
            fn(target);
            return t;
        };
        const layer = name => fn => { layers[name].push(fn); return t; };
        const lines = (lineSet, ms, dur, { opacity, stagger } = {}) => layer('over')((elapsed, colors, pose, rig) => rig.actionLines({
            lines: lineSet, elapsed, start: ms, end: ms + dur, colors, opacity, stagger,
        }));
        Object.assign(t, {
            intro: phase('intro'),
            cycle: phase('cycle'),
            outro: phase('outro'),
            // 'spline' (the default) or 'ease' (trackAt, where a beat's mode names its easing),
            // for every channel or for the named groups and channels.
            tracks(kind, ...names) {
                for (const name of names.length ? names : ['*']) kinds[name] = kind;
                return t;
            },
            // Constant values for channels that don't move Nook, such as pivotY, baseY and zoomY.
            set(values) { Object.assign(fixed, values); return t; },
            sky: layer('sky'),
            under: layer('under'),
            over: layer('over'),
            shadow: layer('shadow'),
            // Returns custom eye markup, or null to keep the arch; the last non-null eye wins.
            eye: layer('eye'),
            pocketMask() { pocketMask = true; return t; },
            burst(ms, dur, { cx, cy, r0, r1, angles, ...look }) {
                return lines(NookRig.burstLines({ cx, cy, r0, r1, angles }), ms, dur, look);
            },
            streaks(ms, dur, { points, angle, length, ...look }) {
                return lines(NookRig.streakLines({ points, angle, length }), ms, dur, look);
            },
            // One of the rig's eye morphs (x, arc, check, signal, padlock, eyeOff, spinnerDot),
            // drawn while its morph is above 0. `track` is elapsed => { morph, ... } or rows per
            // parameter ({ morph: [[ms, mode, value], ...] }), on top of the fixed `opts`. The arch
            // it starts from follows the pose's gaze; a padlock lifts the brow to clear its shackle.
            eyeMorph(type, track, opts = {}) {
                if (!MORPHS[type]) throw new Error(`NookChoreo: no eye morph ${type}`);
                const params = typeof track === 'function' ? track : (() => {
                    const at = Object.entries(track).map(([name, rows]) => [name, envelope(rows)]);
                    return elapsed => Object.fromEntries(at.map(([name, fn]) => [name, fn(elapsed)]));
                })();
                return layer('eye')((elapsed, colors, pose, rig) => {
                    const state = { ...opts, ...params(elapsed) };
                    if (!((state.morph ?? 1) > 0)) return null;
                    if (type === 'padlock') pose.face.brow += rig.padlockBrowLift(state);
                    return rig[MORPHS[type]]({
                        color: colors.accent, bgColor: colors.bg, eye: pose.eye, archGazeX: pose.eye[1], archLift: pose.eye[2],
                        ...state, halo: state.halo ? colors.bg : null,
                    });
                });
            },
        });
        build(t);

        const restOf = ch => (ch in fixed ? fixed[ch] : REST[ch]);
        const kindOf = ch => kinds[ch] || kinds[GROUP[ch]] || kinds['*'] || 'spline';
        const sections = loop ? ['intro', 'cycle', 'outro'].map(name => phases[name] || { keys: {}, gestures: [] }) : [main];
        const keyed = [...new Set(sections.flatMap(s => Object.keys(s.keys)))];
        const compile = (ch, beats, from, to, start, end) => {
            const ease = kindOf(ch) === 'ease';
            const rows = anchored(beats || [], from, to, start, end, ease ? 'smooth' : 'hold');
            if (ease) return ms => (trackAt(rows, ms) || rows[rows.length - 1].slice(2))[0];
            const at = splineTrack(rows);
            return ms => at(ms)[0];
        };
        // Per section: { fns: channel => (localMs => value), gestures }.
        let compiled;
        if (!loop) {
            compiled = [{ fns: Object.fromEntries(keyed.map(ch => [ch, compile(ch, main.keys[ch], 0, duration, restOf(ch), restOf(ch))])), gestures: main.gestures }];
        } else {
            // The cycle wraps on its value at 0, which the intro runs into and the outro leaves.
            const [loopStart, loopEnd] = loop;
            const [intro, cycle, outro] = sections;
            const period = spec.period || loopEnd - loopStart;
            const cycleFns = {}, introFns = {}, outroFns = {};
            for (const ch of keyed) {
                const beats = cycle.keys[ch] || [];
                const atZero = beats.find(b => b[0] === 0) || beats.find(b => b[0] === period);
                const seam = atZero ? atZero[2] : restOf(ch);
                cycleFns[ch] = compile(ch, beats, 0, period, seam, seam);
                introFns[ch] = compile(ch, intro.keys[ch], 0, loopStart, restOf(ch), seam);
                outroFns[ch] = compile(ch, outro.keys[ch], loopEnd, duration, cycleFns[ch]((loopEnd - loopStart) % period), restOf(ch));
            }
            compiled = [{ fns: introFns, gestures: intro.gestures }, { fns: cycleFns, gestures: cycle.gestures, period }, { fns: outroFns, gestures: outro.gestures }];
        }

        const extras = group => [...new Set([...keyed, ...Object.keys(fixed)])].filter(ch => GROUP[ch] === group
            && !(group === 'body' ? BODY_CHANNELS : FACE_CHANNELS).includes(ch));
        const bodyKeys = [...BODY_CHANNELS, ...extras('body')];
        const faceKeys = [...FACE_CHANNELS, ...extras('face')];
        function poseAt(elapsed) {
            let section = compiled[0], local = elapsed;
            if (loop) {
                if (elapsed >= loop[1]) section = compiled[2];
                else if (elapsed >= loop[0]) { section = compiled[1]; local = (elapsed - loop[0]) % section.period; }
            }
            const v = {};
            for (const ch in section.fns) v[ch] = section.fns[ch](local);
            const mix = (ch, fn) => { v[ch] = fn(ch in v ? v[ch] : restOf(ch)); };
            for (const g of section.gestures) if (local >= g.from && local <= g.to) g.apply(mix, local);
            const value = ch => (ch in v ? v[ch] : restOf(ch));
            return {
                body: Object.fromEntries(bodyKeys.map(ch => [ch, value(ch)])),
                face: Object.fromEntries(faceKeys.map(ch => [ch, value(ch)])),
                eye: EYE_CHANNELS.map(value),
            };
        }

        const beatTimes = sections.flatMap((s, i) => Object.values(s.keys).flat().map(([ms]) => (loop && i === 1 ? ms + loop[0] : ms)));
        return Object.assign(spec, {
            keyTimes: spec.keyTimes || [...new Set([0, ...beatTimes, duration])].filter(ms => ms >= 0 && ms <= duration).sort((a, b) => a - b),
            poseAt,
            // The eye goes first, since a padlock lifts the brow that the folder and the pocket
            // mask then draw.
            render(elapsed, colors, rig, opts) {
                const pose = poseAt(elapsed);
                const args = { colors, pose };
                const run = name => layers[name].map(fn => fn(elapsed, colors, pose, rig, opts));
                for (const eye of run('eye')) if (eye != null) args.eyeCustom = eye;
                const sky = run('sky').join('');
                const underlay = run('under').join('') + (pocketMask ? rig.pocketMaskMarkup(pose.body, pose.face, colors) : '');
                const overlay = run('over').join('');
                const shadow = run('shadow').filter(Boolean).pop();
                if (sky) args.sky = sky;
                if (underlay) args.underlay = underlay;
                if (overlay) args.overlay = overlay;
                if (shadow) args.shadow = shadow;
                return rig.composeSvg(args);
            },
        });
    }

    return { clip, EYE_CHANNELS };
});
