'use strict';

// NookPlayer: plays Nook animation modules with loop ranges and fluid mid-animation switches.
//
// Every module builds its frame with rig.composeSvg({ pose, eyeCustom, underlay, overlay }).
// The player hands render() a rig whose composeSvg returns those arguments instead of a string.
// It can then blend two animations' poses numerically (body, folder, arch eye all morph), and
// crossfade only what can't morph: custom eyes (×, ring, heart) and props in the overlays.
(function (root, factory) {
    const node = typeof module !== 'undefined' && module.exports;
    const rig = node ? require('./rig.js') : root.NookRig;
    if (node) module.exports = factory(rig);
    else root.NookPlayer = factory(rig);
})(typeof globalThis !== 'undefined' ? globalThis : this, function (NookRig) {
    const { BODY_DEFAULTS, FACE_DEFAULTS, EYE_NEUTRAL, lerp } = NookRig;
    const BODY_KEYS = Object.keys(BODY_DEFAULTS);
    const FACE_KEYS = Object.keys(FACE_DEFAULTS);
    const MIN_OPACITY = 0.01;

    // A module's clip data, from its own fields. loop: [start, end] in the module's ms. loopMode
    // 'wrap' (the default) jumps from end back to start, with a pose crossfade of `seam` ms when
    // the ends don't match exactly; a loop whose every channel is a function of the loop phase
    // takes seam 0 (the default), since a crossfade would stack two half-opacity copies of its
    // props. 'pingpong' plays the range forward then backward, for sweeps. marks are named entry
    // points: a number, or { at, rate, until, blend } to enter slowed down (rate) until local time
    // `until`, for when the entry lands mid-action and the original speed would read as a snap.
    // variants: animation IDs sharing the loop's seam pose, shuffled at cycle ends.
    function clipOf(anim) {
        return {
            loop: anim.loop || null,
            mode: anim.loopMode || 'wrap',
            seam: anim.seam ?? 0,
            marks: anim.marks || {},
            variants: anim.variants || null,
        };
    }

    const smoothstep = x => NookRig.smoothstep(0, 1, x);

    // Every channel filled in, so any two frames blend key by key.
    const fill = (defaults, v) => Object.fromEntries(Object.keys(defaults).map(k => [k, v[k] ?? defaults[k]]));
    const normBody = body => fill(BODY_DEFAULTS, NookRig.bodyOf(body));
    const normFace = face => fill(FACE_DEFAULTS, NookRig.faceOf(face));
    const normEye = eye => {
        const e = NookRig.eyeOf(eye);
        return EYE_NEUTRAL.map((d, i) => e[i] ?? d);
    };
    // The frame of an empty player, or of a module at rest.
    const neutralMix = () => ({
        body: normBody(null),
        face: normFace(null),
        eyes: [{ arch: EYE_NEUTRAL.slice(), op: 1 }],
        under: [],
        over: [],
        sky: [],
        shadow: null,
        opaque: [],
        neutral: true,
    });
    // What the capture rig's composeSvg returns, so a module that returns it is told apart from
    // one that built its own SVG string.
    const CAPTURED = Object.freeze({ captured: true });

    // A "mix" is the blendable form of one frame:
    //   body, face: numeric pose; eyes: [{arch:[5]} | {markup}] each with op;
    //   under/over/sky: [[markup, op]]; opaque: [[svg, op]] for modules that didn't return a capture.
    function captureFrame(anim, t, colors, rig, opts = {}) {
        let args = null;
        const capRig = Object.create(rig);
        capRig.composeSvg = a => {
            args = a || {};
            return CAPTURED;
        };
        const out = anim.render(t, colors, capRig, opts);
        if (out !== CAPTURED || !args) return { ...neutralMix(), neutral: false, opaque: [[String(out), 1]] };
        const pose = args.pose || null;
        const s = args.shadow;
        const neutral = !pose && args.eyeCustom == null && !args.underlay && !args.overlay && !args.sky && !(s && s.opacity > .005);
        const eyes = args.eyeCustom != null
            ? [{ markup: args.eyeCustom, op: 1 }]
            : [{ arch: normEye(pose && pose.eye), op: 1 }];
        return {
            body: normBody(pose && pose.body),
            face: normFace(pose && pose.face),
            eyes,
            under: args.underlay ? [[args.underlay, 1]] : [],
            over: args.overlay ? [[args.overlay, 1]] : [],
            sky: args.sky ? [[args.sky, 1]] : [],
            shadow: s && s.opacity > .005 ? { cx: s.cx ?? 16, cy: s.cy ?? 28.2, rx: s.rx ?? 7.5, ry: s.ry ?? 1.2, opacity: s.opacity } : null,
            opaque: [],
            neutral,
        };
    }

    function scaleLayers(list, k) {
        return list.map(([m, op]) => [m, op * k]).filter(([, op]) => op > MIN_OPACITY);
    }
    function mergeEyes(eyes) {
        // All arch eyes morph into one arch, weighted by opacity; custom eyes crossfade.
        const arches = eyes.filter(e => e.arch && e.op > MIN_OPACITY);
        const customs = eyes.filter(e => e.markup != null && e.op > MIN_OPACITY);
        if (!arches.length) return customs;
        const total = arches.reduce((s, e) => s + e.op, 0);
        const arch = EYE_NEUTRAL.map((_, i) => arches.reduce((s, e) => s + e.arch[i] * e.op, 0) / total);
        return [{ arch, op: Math.min(1, total) }, ...customs];
    }
    function mixShadow(a, b, w) {
        if (!a && !b) return null;
        const base = a || { ...b, opacity: 0 };
        const next = b || { ...a, opacity: 0 };
        const out = {};
        for (const k of ['cx', 'cy', 'rx', 'ry', 'opacity']) out[k] = lerp(base[k], next[k], w);
        return out;
    }
    function mix(a, b, w) {
        if (w >= 1) return b;
        if (w <= 0) return a;
        const body = {};
        for (const k of BODY_KEYS) body[k] = lerp(a.body[k], b.body[k], w);
        const face = {};
        for (const k of FACE_KEYS) face[k] = lerp(a.face[k], b.face[k], w);
        return {
            body,
            face,
            eyes: mergeEyes([...a.eyes.map(e => ({ ...e, op: e.op * (1 - w) })), ...b.eyes.map(e => ({ ...e, op: e.op * w }))]),
            under: [...scaleLayers(a.under, 1 - w), ...scaleLayers(b.under, w)],
            over: [...scaleLayers(a.over, 1 - w), ...scaleLayers(b.over, w)],
            sky: [...scaleLayers(a.sky, 1 - w), ...scaleLayers(b.sky, w)],
            shadow: mixShadow(a.shadow, b.shadow, w),
            opaque: [...scaleLayers(a.opaque, 1 - w), ...scaleLayers(b.opaque, w)],
        };
    }

    const wrapOp = (markup, op) => (op >= 0.999 ? markup : `<g opacity="${op.toFixed(3)}">${markup}</g>`);

    function renderMix(m, colors, rig, clipId = 'nook-player') {
        if (m.opaque.length === 1 && m.opaque[0][1] >= 0.999 && !m.over.length && !m.under.length && !m.sky.length) return m.opaque[0][0];
        if (m.neutral) return rig.composeSvg({ colors });
        const singleArch = m.eyes.length === 1 && m.eyes[0].arch && m.eyes[0].op >= 0.999;
        const eyeCustom = singleArch ? null : m.eyes
            .map(e => wrapOp(e.arch ? rig.archEyeMarkup(e.arch, colors.accent || '#1d9bf0') : e.markup, Math.min(1, e.op)))
            .join('');
        let svg = rig.composeSvg({
            colors,
            clipId,
            pose: { body: m.body, face: m.face, eye: singleArch ? m.eyes[0].arch : undefined },
            eyeCustom,
            underlay: m.under.map(([s, op]) => wrapOp(s, op)).join(''),
            overlay: m.over.map(([s, op]) => wrapOp(s, op)).join(''),
            sky: m.sky.map(([s, op]) => wrapOp(s, op)).join(''),
            shadow: m.shadow,
        });
        if (m.opaque.length) {
            const nested = m.opaque.map(([s, op]) => wrapOp(s.replace('<svg ', '<svg width="32" height="32" '), op)).join('');
            svg = svg.replace(/<\/svg>$/, nested + '</svg>');
        }
        return svg;
    }

    // Distance between two frames' poses, for 'match' entry and loop finding.
    function poseVector(m) {
        const arch = (mergeEyes(m.eyes).find(e => e.arch) || { arch: EYE_NEUTRAL }).arch;
        return [
            m.body.hop, m.body.shiftX * 0.8, m.body.stretch * 8, m.body.lean * 0.6, m.body.tilt / 3,
            m.face.ear, m.face.earShift, m.face.brow, m.face.cheek, m.face.smile / 6, m.face.footLift, m.face.frown * 3,
            arch[0] * 0.6, arch[1], arch[2], arch[3], arch[4] * 3,
        ];
    }
    function dist2(u, v) { let s = 0; for (let i = 0; i < u.length; i++) s += (u[i] - v[i]) ** 2; return s; }

    // Props (overlay/underlay markup) can't be compared as poses, but the same props drawn in
    // the same places produce the same markup with nearby numbers. Different structure (a prop
    // missing at one end) costs a fixed penalty, since it would pop across the seam.
    function propNumbers(m) {
        const src = m.under.map(l => l[0]).join('') + m.over.map(l => l[0]).join('') + m.eyes.map(e => e.markup || '').join('');
        return (src.match(/-?\d+(?:\.\d+)?/g) || []).map(Number);
    }
    function propDistance(u, v) {
        if (u.length !== v.length) return 3 + 0.02 * Math.abs(u.length - v.length);
        let s = 0;
        for (let i = 0; i < u.length; i++) s += Math.min(4, (u[i] - v[i]) ** 2);
        return Math.min(3, 0.04 * s);
    }

    // Finds a loop range whose ends match in pose, velocity and props, inside the animation's
    // action (between its second and second-to-last keyTimes, so a near-neutral rest never wins).
    function findLoop(anim, rig, { minLen = 500, step = 10, colors = {}, within = null } = {}) {
        const kt = anim.keyTimes || [0, anim.duration];
        const lo = within ? within[0] : (kt[1] || 0);
        const hi = within ? within[1] : (kt[kt.length - 2] || anim.duration);
        const times = [];
        for (let t = Math.max(lo, step); t <= hi; t += step) times.push(t);
        const frames = times.map(t => captureFrame(anim, t, colors, rig));
        const vec = frames.map(poseVector);
        const props = frames.map(propNumbers);
        const vel = vec.map((v, i) => (i === 0 || i === vec.length - 1 ? v.map(() => 0) : v.map((x, k) => (vec[i + 1][k] - vec[i - 1][k]))));
        let best = null;
        for (let i = 0; i < times.length; i++) {
            for (let j = i + Math.ceil(minLen / step); j < times.length; j++) {
                let motion = 0;
                for (let k = i + 1; k <= j; k += 3) motion += Math.sqrt(dist2(vec[k], vec[k - 1]));
                if (motion < 1.5) continue; // a still hold isn't a loop
                const score = dist2(vec[i], vec[j]) + 25 * dist2(vel[i], vel[j]) + propDistance(props[i], props[j]) - 0.0004 * (times[j] - times[i]);
                if (!best || score < best.score) best = { start: times[i], end: times[j], score };
            }
        }
        // A high score means props differ at the seam, so give it a longer, softer crossfade.
        return best ? { loop: [best.start, best.end], mode: 'wrap', seam: best.score > 2 ? 220 : 120, auto: true, score: best.score } : null;
    }

    function shuffle(list, rng) {
        const out = list.slice();
        for (let i = out.length - 1; i > 0; i--) {
            const j = Math.floor(rng() * (i + 1));
            [out[i], out[j]] = [out[j], out[i]];
        }
        return out;
    }
    function nextFromBag(pool, bag, currentId, rng) {
        if (!bag.length) {
            const fresh = shuffle(pool, rng);
            // Avoid repeating the same variant back-to-back across bag refills.
            if (fresh.length > 1 && fresh[0] === currentId) {
                const swap = 1 + Math.floor(rng() * (fresh.length - 1));
                [fresh[0], fresh[swap]] = [fresh[swap], fresh[0]];
            }
            bag.push(...fresh);
        }
        return bag.shift();
    }
    function cycleLength(loop) {
        if (!loop || !loop.loop) return 0;
        const len = loop.loop[1] - loop.loop[0];
        return loop.mode === 'pingpong' ? 2 * len : len;
    }
    function firstCycleEnd(loop, from) {
        const cyc = cycleLength(loop);
        if (cyc <= 0) return Infinity;
        const a = loop.loop[0];
        if (from <= a) return a + cyc;
        return a + Math.max(1, Math.ceil((from - a) / cyc)) * cyc;
    }

    // clips: optional per-ID overrides of the modules' own clip fields, for trying out timings.
    // clipId: the clip-path id of the player's frames, and the base of the ids its modules give
    // their own clip paths; unique per player on a page.
    function create({ rig = NookRig, anims, clips = {}, clipId = 'nook-player', defaultBlend = 180, rng = Math.random } = {}) {
        const autoClips = {};
        let voices = [];
        let lastNow = 0;

        function clipFor(id) {
            return { ...clipOf(anims[id]), ...clips[id] };
        }
        // The clip with a loop range: the module's own, or one found from its poses.
        function loopFor(id) {
            const c = clipFor(id);
            if (c.loop) return c;
            if (!autoClips[id]) autoClips[id] = { ...c, ...findLoop(anims[id], rig) };
            return autoClips[id];
        }

        // Local time of a voice, plus the seam partner time while a wrap loop crosses its seam.
        function rawTime(v, now) {
            const e = Math.max(0, now - v.start);
            if (!v.entry) return v.from + e * v.rate;
            const slow = (v.entry.until - v.from) / v.entry.rate;
            return e < slow ? v.from + e * v.entry.rate : v.entry.until + (e - slow) * v.rate;
        }
        function voiceTime(v, now) {
            const raw = rawTime(v, now);
            const dur = v.anim.duration;
            if (!v.loop || !v.loop.loop) return { t: Math.min(raw, dur) };
            const [a, b] = v.loop.loop;
            const len = b - a;
            if (raw < b) return { t: raw };
            if (v.loop.mode === 'pingpong') {
                const k = (raw - a) % (2 * len);
                return { t: k <= len ? a + k : b - (k - len), dir: k <= len ? 1 : -1 };
            }
            const t = a + ((raw - a) % len);
            const seam = Math.min(v.loop.seam ?? 0, a, len / 2);
            if (seam > 0 && t > b - seam) return { t, partner: t - len, seamW: smoothstep((t - (b - seam)) / seam) };
            return { t };
        }

        // At each cycle end of a looping voice, swap in the queued clip or the next variant from
        // the pool, preserving any sub-frame overshoot so motion stays continuous across the seam.
        function advanceVariants(now) {
            let steps = 0;
            while (steps++ < 32) {
                const v = voices[voices.length - 1];
                if (!v || !v.loop || (!v.queued && !(v.variants && (v.variants.choose || v.variants.pool.length > 1)))) return;
                const raw = rawTime(v, now);
                if (raw < v.cycleEnd) return;
                const overshoot = raw - v.cycleEnd;
                const choice = v.queued || (v.variants.choose ? v.variants.choose(v.id) : nextFromBag(v.variants.pool, v.variants.bag, v.id, rng));
                const picked = typeof choice === 'object' && choice ? choice.id : choice;
                const rate = typeof choice === 'object' && choice?.rate > 0 ? choice.rate : v.rate;
                // A choice that isn't a loop keeps the current one, so the seam still moves on.
                const nextId = anims[picked] && loopFor(picked)?.loop ? picked : v.id;
                const nextAnim = anims[nextId];
                const nextLoop = loopFor(nextId);
                if (!nextAnim || !nextLoop || !nextLoop.loop) return;
                const nextA = nextLoop.loop[0];
                const nextVoice = {
                    id: nextId,
                    anim: nextAnim,
                    loop: nextLoop,
                    from: nextA,
                    entry: null,
                    // The overshoot is real time since the seam, which the new rate then plays on from.
                    start: now - overshoot / v.rate,
                    rate,
                    blend: v.variants ? v.variants.blend : 0,
                    cycleEnd: firstCycleEnd(nextLoop, nextA),
                    variants: v.variants,
                    queued: null,
                    onEnd: v.onEnd,
                    then: v.then,
                    ended: false,
                };
                if (nextVoice.blend > 0) voices.push(nextVoice);
                else voices[voices.length - 1] = nextVoice;
            }
        }

        // Modules name their own clip paths (a zip's halves, a companion tile) after opts.clipId,
        // so the player's id goes to them too and two players on one page stay apart.
        const capture = (anim, t, colors, opts) => captureFrame(anim, t, colors, rig, { ...opts, clipId });

        function voiceMix(v, now, colors, opts) {
            const vt = voiceTime(v, now);
            const m = capture(v.anim, vt.t, colors, opts);
            if (vt.partner === undefined) return m;
            return mix(m, capture(v.anim, vt.partner, colors, opts), vt.seamW);
        }

        function currentMix(now, colors, opts) {
            let m = null;
            for (const v of voices) {
                const vm = voiceMix(v, now, colors, opts);
                const w = v.blend > 0 ? smoothstep((now - v.start) / v.blend) : 1;
                m = m ? mix(m, vm, w) : vm;
            }
            return m;
        }

        function resolveFrom(id, from, now, colors, opts) {
            const anim = anims[id];
            const { marks } = clipFor(id);
            if (from == null || from === 'start') return 0;
            if (typeof from === 'number') return from;
            if (from === 'loop') return (loopFor(id).loop || [0])[0];
            if (marks[from] != null) return typeof marks[from] === 'number' ? marks[from] : marks[from].at;
            if ((from === 'match' || from === 'match-any') && voices.length) {
                // The time in the new animation whose pose is closest to what's on screen now.
                // 'match' only searches the opening (up to the third keyTime) so a reaction still
                // plays its main beat; 'match-any' searches the whole animation.
                const target = poseVector(currentMix(now, colors, opts));
                const kt = anim.keyTimes || [];
                const end = from === 'match' ? (kt[2] || anim.duration * 0.25) : (kt[7] || anim.duration * 0.85);
                let best = 0, bestD = Infinity;
                for (let t = 0; t <= end; t += 15) {
                    const d = dist2(target, poseVector(capture(anim, t, colors, opts))) + t * 1e-5;
                    if (d < bestD) { bestD = d; best = t; }
                }
                return best;
            }
            return 0;
        }

        const api = {
            colors: { bg: '#ffffff', text: '#0f1419', accent: '#1d9bf0' },
            // Live inputs handed to every module's render (see the rig's defineAnim): remaining,
            // transparent, icon, open.
            opts: {},
            // Switch to `id`. Options: loop (true, or {loop:[a,b], mode, seam}), from (ms, mark
            // name, 'loop', 'match'), blend (ms of pose crossfade), rate, variants (array or false),
            // variantBlend (ms, default 0 for exact seams), choose (fn), onEnd, then (id or fn).
            // choose(currentId) replaces the shuffle: it is called at each cycle seam and returns the
            // loop to play next, or { id, rate } to also set its speed, for a caller that picks
            // variants itself (or drives two players in lockstep, as the Jobs panel does for the
            // thread queue above Nook).
            play(id, opts = {}) {
                const now = opts.now ?? lastNow;
                const anim = anims[id];
                if (!anim) throw new Error(`NookPlayer: unknown animation ${id}`);
                const clip = clipFor(id);
                const loop = opts.loop === true ? loopFor(id) : (opts.loop && opts.loop.loop ? opts.loop : null);
                const mark = typeof opts.from === 'string' && clip.marks[opts.from];
                const from = resolveFrom(id, opts.from, now, api.colors, api.opts);
                const entered = opts.entry || (mark && typeof mark === 'object' && mark.rate ? mark : null);
                const entry = entered && entered.until > from ? { rate: entered.rate, until: entered.until } : null;
                let rawPool = null;
                if (loop && opts.variants !== false && opts.variants !== null) {
                    if (Array.isArray(opts.variants)) rawPool = opts.variants;
                    else if (opts.loop === true && Array.isArray(clip.variants)) rawPool = clip.variants;
                    else if (opts.loop && Array.isArray(opts.loop.variants)) rawPool = opts.loop.variants;
                }
                const pool = rawPool ? [...new Set(rawPool)].filter(vid => anims[vid] && loopFor(vid)?.loop) : [];
                const variants = loop && opts.choose ? {
                    pool: [id],
                    bag: [],
                    blend: opts.variantBlend ?? clip.variantBlend ?? 0,
                    choose: opts.choose,
                } : pool.length > 1 ? {
                    pool,
                    bag: shuffle(pool.filter(vid => vid !== id), rng),
                    blend: opts.variantBlend ?? clip.variantBlend ?? 0,
                } : null;
                const voice = {
                    id, anim, loop, from, entry,
                    start: now,
                    rate: opts.rate ?? 1,
                    blend: voices.length ? (opts.blend ?? (mark && mark.blend) ?? defaultBlend) : 0,
                    cycleEnd: variants ? firstCycleEnd(loop, from) : Infinity,
                    variants,
                    queued: null,
                    onEnd: opts.onEnd, then: opts.then, ended: false,
                    endAt: Math.min(opts.endAt ?? anim.duration, anim.duration),
                };
                voices.push(voice);
                return api;
            },
            // Change the newest voice's speed from now on. Its pose carries on from where it is, so a
            // loop can be hurried or held back towards its seam without a jump.
            setRate(rate, opts = {}) {
                const now = opts.now ?? lastNow;
                const v = voices[voices.length - 1];
                if (!v || !(rate > 0)) return api;
                // Fold the time so far into `from` rather than moving `start`, which also times the
                // voice's blend in.
                const raw = rawTime(v, now);
                v.entry = null;
                v.rate = rate;
                v.from = raw - Math.max(0, now - v.start) * rate;
                return api;
            },
            // Swap `id` in at the active loop's next cycle end, from its loop start. The swap cuts
            // without a blend, so `id` should start on the pose this loop ends on: one of its
            // variants, or a family's reject or rate-limit clip. The player doesn't check. The
            // variant shuffle carries on after it.
            queueVariant(id, opts = {}) {
                const v = voices[voices.length - 1];
                if (!v || !v.loop || !anims[id] || !loopFor(id).loop) return api;
                // cycleEnd only moves when a variant swaps in, so a loop that has been repeating
                // on its own is past it; without this the queued clip would cut in at once.
                v.cycleEnd = firstCycleEnd(v.loop, rawTime(v, opts.now ?? lastNow));
                v.queued = id;
                if (v.variants) v.variants.bag = v.variants.bag.filter(vid => vid !== id);
                return api;
            },
            // End the current loop: play on from the current pose through the rest of the animation.
            // `hurry` plays the rest of the current lap at that speed; `until` (a mark or a local
            // time) ends the animation early there, firing onEnd while the pose holds.
            release(opts = {}) {
                const now = opts.now ?? lastNow;
                const v = voices[voices.length - 1];
                if (!v || !v.loop) return api;
                const { t } = voiceTime(v, now);
                const mark = typeof opts.until === 'string' ? clipFor(v.id).marks[opts.until] : opts.until;
                const endAt = typeof mark === 'object' && mark ? mark.at : mark;
                const lapEnd = v.loop.loop[1];
                const entry = opts.hurry > 0 && t < lapEnd ? { rate: opts.hurry, until: lapEnd } : null;
                return api.play(v.id, { now, from: t, entry, endAt, blend: opts.blend ?? 140, onEnd: opts.onEnd ?? v.onEnd, then: opts.then ?? v.then, rate: v.rate });
            },
            frameMix(now, colors = api.colors, opts = api.opts) {
                lastNow = now;
                api.colors = colors;
                api.opts = opts;
                if (!voices.length) return neutralMix();
                advanceVariants(now);
                // Once the newest voice is fully blended in, older ones are invisible: drop them.
                const top = voices[voices.length - 1];
                if (voices.length > 1 && now - top.start >= top.blend) voices = [top];
                const m = currentMix(now, colors, opts);
                if (!top.loop && !top.ended && voiceTime(top, now).t >= top.endAt) {
                    top.ended = true;
                    if (top.onEnd) top.onEnd(top.id);
                    if (typeof top.then === 'string') api.play(top.then, { now, blend: 160 });
                    else if (typeof top.then === 'function') top.then(api);
                    else if (top.then && top.then.id) api.play(top.then.id, { blend: 160, ...top.then, now });
                }
                return m;
            },
            // A still that reads, for reduced motion: the current animation's fourth keyframe (each
            // module keys a characteristic pose there), or neutral while nothing plays. `anim`
            // stands in for the current module, for a host that plays a live variant of it.
            stillMix(colors = api.colors, opts = api.opts, anim = voices.length ? voices[voices.length - 1].anim : null) {
                return anim ? capture(anim, anim.keyTimes[3], colors, opts) : neutralMix();
            },
            frame(now, colors = api.colors, opts = api.opts) {
                return renderMix(api.frameMix(now, colors, opts), colors, rig, clipId);
            },
            isIdle() {
                return !voices.length || (voices.length === 1 && !voices[0].loop && voices[0].ended);
            },
            remainingMs(now = lastNow) {
                const top = voices[voices.length - 1];
                if (!top || top.loop || top.ended) return 0;
                return Math.max(0, (top.endAt - voiceTime(top, now).t) / (top.rate || 1));
            },
            state(now = lastNow) {
                return voices.map(v => {
                    const vt = voiceTime(v, now);
                    return {
                        id: v.id,
                        t: Math.round(vt.t),
                        weight: v.blend > 0 ? smoothstep((now - v.start) / v.blend) : 1,
                        loop: v.loop && v.loop.loop,
                        mode: v.loop && v.loop.mode,
                        dir: vt.dir,
                        variants: v.variants ? v.variants.pool.slice() : null,
                        rate: v.rate,
                        // Loop time (ms at speed 1) left before the voice's next seam, if it swaps there.
                        seamIn: (v.variants || v.queued) && Number.isFinite(v.cycleEnd) ? Math.max(0, v.cycleEnd - rawTime(v, now)) : null,
                        nextVariant: v.queued || (v.variants && v.variants.bag.length ? v.variants.bag[0] : null),
                    };
                });
            },
            current() { const v = voices[voices.length - 1]; return v ? v.id : null; },
            clipFor,
            loopFor,
            clear() { voices = []; return api; },
        };
        return api;
    }

    return { create, clipOf, findLoop, captureFrame, renderMix, mix, neutralMix };
});
