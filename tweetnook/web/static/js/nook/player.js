'use strict';

// NookPlayer: plays Nook animation modules with loop ranges and fluid mid-animation switches.
//
// Every module builds its frame with rig.composeSvg({ pose, eyeCustom, underlay, overlay }).
// The player hands render() a rig whose composeSvg returns those arguments instead of a string.
// It can then blend two animations' poses numerically (body, folder, arch eye all morph), and
// crossfade only what can't morph: custom eyes (×, ring, heart) and props in the overlays.
(function (root, factory) {
    if (typeof module !== 'undefined' && module.exports) module.exports = factory();
    else root.NookPlayer = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
    const BODY_KEYS = ['hop', 'shiftX', 'stretch', 'lean', 'tilt', 'pivotX', 'pivotY', 'baseY'];
    const BODY_DEFAULTS = { hop: 0, shiftX: 0, stretch: 0, lean: 0, tilt: 0, pivotX: 16, pivotY: 18, baseY: 25 };
    const FACE_KEYS = ['ear', 'earShift', 'brow', 'cheek', 'smile', 'footLift', 'frown', 'spinMorph', 'spinScale'];
    const FACE_DEFAULTS = { ear: 0, earShift: 0, brow: 0, cheek: 0, smile: 0, footLift: 0, frown: 0, spinMorph: 0, spinScale: 1 };
    const EYE_NEUTRAL = [4, 0, 0, 0, 1];
    const MIN_OPACITY = 0.01;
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
        repl: [],
    });

    // Hand-tuned clip data. loop: [start, end] in the module's own ms. mode 'wrap' jumps from end
    // back to start (with a short pose crossfade, `seam`, so the ends needn't match exactly);
    // 'pingpong' plays the range forward then backward, for sweeps. marks are named entry points:
    // a number, or { at, rate, until, blend } to enter slowed down (rate) until local time `until`,
    // for when the entry lands mid-action and the original speed would read as a snap.
    // variants: optional pool of animation IDs sharing a loop seam that swap cleanly at cycle ends.
    const CLIPS = {
        'searching-detective': {
            loop: [620, 1540],
            mode: 'pingpong',
            marks: { sweep: 620, found: 1545 },
            variants: ['searching-detective', 'searching-detective-trail', 'searching-detective-closeup'],
        },
        'searching-detective-trail': { loop: [620, 2720], mode: 'wrap', seam: 0, marks: { sweep: 620, found: 2720 } },
        'searching-detective-closeup': { loop: [620, 2820], mode: 'wrap', seam: 0, marks: { sweep: 620, found: 2820 } },
        'working-turbo': { loop: [950, 1790], mode: 'wrap', seam: 0, marks: { sprint: 950, brake: 1865 } },
        // dash: enters as Bonk's lean matches a runner's, and stretches the last 30ms of the dash
        // to ~100ms so a switch from a sprint reads as a lunge rather than a teleport.
        'error-bonk': { marks: { windup: 115, dash: { at: 488, rate: 0.3, until: 518, blend: 90 }, impact: 518 } },
        'excited-zoomies': { marks: { rev: 270, launch: 665 } },
        // All three bubbles are up and bobbing at both ends; the pop comes after 1900.
        'thinking-bubbles': { loop: [1250, 1900], mode: 'wrap', seam: 150, marks: { eureka: 1900 } },
        // The icons trade places; played back and forth they trade back instead of popping.
        'thinking-puzzle': { loop: [560, 1700], mode: 'pingpong' },
        // The import loops repeat exactly (every channel is a function of the loop phase, and no
        // prop is mid-flight at either end), so they take no seam: a crossfade would stack two
        // half-opacity copies of the props and dim them while it ran.
        // Nook trots in place carrying the zip on its head; the ending tosses it up out of the
        // top of the frame, which is where importing-receive drops it from.
        'importing-upload': { loop: [650, 1850], mode: 'wrap', seam: 0, marks: { carrying: 650, toss: 1850 } },
        // Three pops (post, heart, bookmark); the ending finds the zip empty and sets it down.
        'importing-unpack': { loop: [1100, 3380], mode: 'wrap', seam: 0, marks: { unzip: 480, pops: 1100, empty: 3380 } },
        // Three items read and filed; the ending waits for one more, then a pleased squint.
        'importing-sort': { loop: [650, 3350], mode: 'wrap', seam: 0, marks: { reading: 650, done: 3350 } },
        // Setup flow loops: exact phase wraps with seam: 0 (no props mid-flight at seam).
        'setup-privacy-cover': { loop: [560, 26960], mode: 'wrap', seam: 0, marks: { cover: 560 } },
        'setup-privacy-avert': { loop: [620, 2920], mode: 'wrap', seam: 0, marks: { avert: 620 } },
        // The checkmark has folded in and finished its bounce by `checked`; the rest of the ending
        // only unfolds it back to neutral, so a hand-over to the next step can start there.
        'setup-connect-test': { loop: [500, 2180], mode: 'wrap', seam: 0, marks: { signal: 500, ok: 2180, checked: 2860 } },
        'setup-finishing': { loop: [500, 2000], mode: 'wrap', seam: 0, marks: { spin: 500 } },
        'setup-media-fetch': { loop: [600, 3120], mode: 'wrap', seam: 0, marks: { fetch: 600 } },
        'setup-desktop': { loop: [660, 4260], mode: 'wrap', seam: 0, marks: { show: 660, tuck: 4260 } },
        'setup-title-run': { loop: [680, 1520], mode: 'wrap', seam: 0, marks: { run: 680, brake: 1520 } },
        // Syncing spinner loops: exact 2-revolution wraps with seam: 0, sharing the same loop pose.
        'syncing-spinner': { loop: [710, 2350], mode: 'wrap', seam: 0, marks: { spin: 710, exit: 2350 } },
        'syncing-spinner-dizzy': { loop: [710, 2350], mode: 'wrap', seam: 0, marks: { spin: 710, exit: 2350 } },
        // Dynamic pages-sync pile: catalog/NookPlayer replays a scripted 4-page burst loop with seam: 0;
        // live app callers drive the same simulation via `NOOK_ANIMS['syncing-pages-pile'].createController()`.
        'syncing-pages-pile': { loop: [320, 3920], mode: 'wrap', seam: 0, marks: { pile: 320, done: 3920 } },
        // Conveyor loops: all 6 share one byte-identical seam (460ms), with the 3 normal variants in
        // the shuffle pool and the rejections (swat, spit) and the overwhelmed burst swappable on
        // demand at any cycle boundary. `mid` is a second seam halfway through the steady loop.
        'syncing-conveyor-loop': {
            loop: [460, 2260],
            mode: 'wrap',
            seam: 0,
            marks: { belt: 460, mid: 1360, done: 2260 },
            variants: ['syncing-conveyor-loop', 'syncing-conveyor-loop-snag', 'syncing-conveyor-loop-nolook'],
        },
        'syncing-conveyor-loop-snag': { loop: [460, 2660], mode: 'wrap', seam: 0, marks: { belt: 460, done: 2660 } },
        'syncing-conveyor-loop-nolook': { loop: [460, 2460], mode: 'wrap', seam: 0, marks: { belt: 460, done: 2460 } },
        'syncing-conveyor-reject-swat': { loop: [460, 2160], mode: 'wrap', seam: 0, marks: { belt: 460, done: 2160 } },
        'syncing-conveyor-reject-spit': { loop: [460, 2760], mode: 'wrap', seam: 0, marks: { belt: 460, done: 2760 } },
        'syncing-conveyor': { loop: [460, 9100], mode: 'wrap', seam: 0, marks: { belt: 460, done: 9100 } },
        // Thread expansion loops: all 5 bottom variants share one byte-identical seam (680ms),
        // with the 3 active-pull variants in the shuffle pool and snap (fail) / wait (rate-limit)
        // swappable on demand at any cycle boundary. Companion -top clips mirror the exact timings;
        // they have no pool of their own, since a caller keeps them in step with the clip below.
        'threads-pull': {
            loop: [680, 4440],
            mode: 'wrap',
            seam: 0,
            marks: { pull: 680, done: 4440 },
            variants: ['threads-pull', 'threads-pull-twirl', 'threads-pull-untangle'],
        },
        'threads-pull-twirl': { loop: [680, 4440], mode: 'wrap', seam: 0, marks: { pull: 680, done: 4440 } },
        'threads-pull-untangle': { loop: [680, 4640], mode: 'wrap', seam: 0, marks: { pull: 680, done: 4640 } },
        'threads-pull-snap': { loop: [680, 4540], mode: 'wrap', seam: 0, marks: { pull: 680, done: 4540 } },
        'threads-pull-wait': { loop: [680, 3080], mode: 'wrap', seam: 0, marks: { wait: 680, done: 3080 } },
        'threads-pull-top': {
            loop: [680, 4440],
            mode: 'wrap',
            seam: 0,
            marks: { pull: 680, done: 4440 },
        },
        'threads-pull-twirl-top': { loop: [680, 4440], mode: 'wrap', seam: 0, marks: { pull: 680, done: 4440 } },
        'threads-pull-untangle-top': { loop: [680, 4640], mode: 'wrap', seam: 0, marks: { pull: 680, done: 4640 } },
        'threads-pull-snap-top': { loop: [680, 4540], mode: 'wrap', seam: 0, marks: { pull: 680, done: 4540 } },
        'threads-pull-wait-top': { loop: [680, 3080], mode: 'wrap', seam: 0, marks: { wait: 680, done: 3080 } },
        // Articles refresh loops: all 5 variants share one byte-identical seam (540ms),
        // with the 3 active-read variants in the shuffle pool and rate-limit / fail
        // swappable on demand at any cycle boundary.
        'articles-unroll': {
            loop: [540, 3940],
            mode: 'wrap',
            seam: 0,
            marks: { read: 540, done: 3940 },
            variants: ['articles-unroll', 'articles-deep-read', 'articles-page-flip'],
        },
        'articles-deep-read': { loop: [540, 4240], mode: 'wrap', seam: 0, marks: { read: 540, done: 4240 } },
        'articles-page-flip': { loop: [540, 4140], mode: 'wrap', seam: 0, marks: { read: 540, done: 4140 } },
        'articles-rate-limit': { loop: [540, 3240], mode: 'wrap', seam: 0, marks: { wait: 540, done: 3240 } },
        'articles-fail': { loop: [540, 3940], mode: 'wrap', seam: 0, marks: { read: 540, done: 3940 } },
        // Unfurls (link preview refresh) loops: all 5 variants share one byte-identical seam (540ms),
        // with the 3 active-unfurl variants in the shuffle pool and wait / dead-link
        // swappable on demand at any cycle boundary.
        'unfurls-bloom': {
            loop: [540, 3940],
            mode: 'wrap',
            seam: 0,
            marks: { unfurl: 540, done: 3940 },
            variants: ['unfurls-bloom', 'unfurls-redirect', 'unfurls-globe-fetch'],
        },
        'unfurls-redirect': { loop: [540, 4240], mode: 'wrap', seam: 0, marks: { unfurl: 540, done: 4240 } },
        'unfurls-globe-fetch': { loop: [540, 4140], mode: 'wrap', seam: 0, marks: { unfurl: 540, done: 4140 } },
        'unfurls-wait': { loop: [540, 3540], mode: 'wrap', seam: 0, marks: { wait: 540, done: 3540 } },
        'unfurls-dead-link': { loop: [540, 4040], mode: 'wrap', seam: 0, marks: { unfurl: 540, done: 4040 } },
    };

    const smoothstep = x => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
    const lerp = (a, b, t) => a + (b - a) * t;

    function normBody(body) {
        if (!body) return { ...BODY_DEFAULTS };
        if (Array.isArray(body)) {
            return { ...BODY_DEFAULTS, hop: body[0] || 0, stretch: body[1] || 0, lean: body[2] || 0, tilt: body[3] || 0, shiftX: body[4] || 0 };
        }
        const out = {};
        for (const k of BODY_KEYS) out[k] = body[k] ?? BODY_DEFAULTS[k];
        return out;
    }
    function normFace(face) {
        if (!face) return { ...FACE_DEFAULTS };
        if (Array.isArray(face)) {
            return { ...FACE_DEFAULTS, ear: face[0] || 0, cheek: face[1] || 0, smile: face[2] || 0, brow: face[3] || 0, earShift: face[4] || 0, footLift: face[5] || 0, frown: face[6] || 0, spinMorph: face[7] || 0, spinScale: face[8] ?? 1 };
        }
        const out = {};
        for (const k of FACE_KEYS) out[k] = face[k] ?? FACE_DEFAULTS[k];
        return out;
    }
    function normEye(eye) {
        if (!eye) return EYE_NEUTRAL.slice();
        if (Array.isArray(eye)) return EYE_NEUTRAL.map((d, i) => (eye[i] ?? d));
        return [eye.rise ?? 4, eye.gazeX ?? 0, eye.lift ?? 0, eye.slant ?? 0, eye.widthScale ?? 1];
    }

    // A "mix" is the blendable form of one frame:
    //   body, face: numeric pose; eyes: [{arch:[5]} | {markup}] each with op;
    //   under/over/sky: [[markup, op]]; opaque: [[svg, op]] for modules that didn't return a capture.
    function captureFrame(anim, t, colors, rig) {
        let args = null;
        const repl = [];
        const capRig = Object.create(rig);
        capRig.composeSvg = a => {
            args = a || {};
            // A module that post-processes the SVG string (sad-lonely swaps the body transform)
            // gets an object that records the edit; it's applied when this frame renders unblended.
            return { replace(from, to) { repl.push([from, to]); return this; }, __nookCapture: true };
        };
        const out = anim.render(t, colors, capRig);
        if (typeof out === 'string' || !args) {
            return { body: normBody(null), face: normFace(null), eyes: [{ arch: EYE_NEUTRAL.slice(), op: 1 }], under: [], over: [], sky: [], shadow: null, opaque: [[String(out), 1]], repl: [] };
        }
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
            repl,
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
            repl: [],
        };
    }

    const wrapOp = (markup, op) => (op >= 0.999 ? markup : `<g opacity="${op.toFixed(3)}">${markup}</g>`);

    function renderMix(m, colors, rig) {
        if (m.opaque.length === 1 && m.opaque[0][1] >= 0.999 && !m.over.length && !m.under.length && !m.sky.length) return m.opaque[0][0];
        if (m.neutral) return rig.composeSvg({ colors });
        const accent = colors.accent || '#1d9bf0';
        const singleArch = m.eyes.length === 1 && m.eyes[0].arch && m.eyes[0].op >= 0.999;
        const eyeCustom = singleArch ? null : m.eyes.map(e => wrapOp(e.arch
            ? `<path fill="none" stroke="${accent}" stroke-width="4" stroke-linecap="round" d="${rig.eyeArchPath(e.arch)}"/>`
            : e.markup, Math.min(1, e.op))).join('');
        let svg = rig.composeSvg({
            colors,
            clipId: 'nook-player',
            pose: { body: m.body, face: m.face, eye: singleArch ? m.eyes[0].arch : undefined },
            eyeCustom,
            underlay: m.under.map(([s, op]) => wrapOp(s, op)).join(''),
            overlay: m.over.map(([s, op]) => wrapOp(s, op)).join(''),
            sky: m.sky.map(([s, op]) => wrapOp(s, op)).join(''),
            shadow: m.shadow,
        });
        for (const [from, to] of m.repl) svg = svg.replace(from, to);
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

    function create({ rig, anims, clips = CLIPS, defaultBlend = 180, rng = Math.random } = {}) {
        const autoClips = {};
        let voices = [];
        let lastNow = 0;

        function clipFor(id) {
            return clips[id] || autoClips[id] || {};
        }
        function loopFor(id) {
            const c = clipFor(id);
            if (c.loop) return c;
            if (!autoClips[id]) autoClips[id] = { ...(findLoop(anims[id], rig) || {}), marks: (clips[id] || {}).marks };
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

        // Swap to the next animation in a looping voice's variant pool at exact cycle boundaries,
        // preserving any sub-frame overshoot so motion stays continuous across the handoff.
        function advanceVariants(now) {
            let steps = 0;
            while (steps++ < 32) {
                const v = voices[voices.length - 1];
                if (!v || !v.loop || !v.variants || (!v.variants.choose && v.variants.pool.length <= 1)) return;
                const raw = rawTime(v, now);
                if (raw < v.cycleEnd) return;
                const overshoot = raw - v.cycleEnd;
                const choice = v.variants.choose ? v.variants.choose(v.id) : nextFromBag(v.variants.pool, v.variants.bag, v.id, rng);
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
                    blend: v.variants.blend,
                    cycleEnd: firstCycleEnd(nextLoop, nextA),
                    variants: v.variants,
                    onEnd: v.onEnd,
                    then: v.then,
                    ended: false,
                };
                if (nextVoice.blend > 0) voices.push(nextVoice);
                else voices[voices.length - 1] = nextVoice;
            }
        }

        function voiceMix(v, now, colors) {
            const vt = voiceTime(v, now);
            const m = captureFrame(v.anim, vt.t, colors, rig);
            if (vt.partner === undefined) return m;
            return mix(m, captureFrame(v.anim, vt.partner, colors, rig), vt.seamW);
        }

        function currentMix(now, colors) {
            let m = null;
            for (const v of voices) {
                const vm = voiceMix(v, now, colors);
                const w = v.blend > 0 ? smoothstep((now - v.start) / v.blend) : 1;
                m = m ? mix(m, vm, w) : vm;
            }
            return m;
        }

        function resolveFrom(id, from, now, colors) {
            const anim = anims[id];
            const c = clipFor(id);
            if (from == null || from === 'start') return 0;
            if (typeof from === 'number') return from;
            if (from === 'loop') return (loopFor(id).loop || [0])[0];
            if (c.marks && c.marks[from] != null) return typeof c.marks[from] === 'number' ? c.marks[from] : c.marks[from].at;
            if ((from === 'match' || from === 'match-any') && voices.length) {
                // The time in the new animation whose pose is closest to what's on screen now.
                // 'match' only searches the opening (up to the third keyTime) so a reaction still
                // plays its main beat; 'match-any' searches the whole animation.
                const target = poseVector(currentMix(now, colors));
                const kt = anim.keyTimes || [];
                const end = from === 'match' ? (kt[2] || anim.duration * 0.25) : (kt[7] || anim.duration * 0.85);
                let best = 0, bestD = Infinity;
                for (let t = 0; t <= end; t += 15) {
                    const d = dist2(target, poseVector(captureFrame(anim, t, colors, rig))) + t * 1e-5;
                    if (d < bestD) { bestD = d; best = t; }
                }
                return best;
            }
            return 0;
        }

        const api = {
            colors: { bg: '#ffffff', text: '#0f1419', accent: '#1d9bf0' },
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
                const mark = typeof opts.from === 'string' && (clip.marks || {})[opts.from];
                const from = resolveFrom(id, opts.from, now, api.colors);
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
            // Queue a specific variant from the active loop's pool to swap in at the next cycle seam.
            queueVariant(id) {
                const v = voices[voices.length - 1];
                if (!v || !v.variants || !v.variants.pool.includes(id)) return api;
                const idx = v.variants.bag.indexOf(id);
                if (idx !== -1) v.variants.bag.splice(idx, 1);
                v.variants.bag.unshift(id);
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
                const mark = typeof opts.until === 'string' ? (clipFor(v.id).marks || {})[opts.until] : opts.until;
                const endAt = typeof mark === 'object' && mark ? mark.at : mark;
                const lapEnd = v.loop.loop[1];
                const entry = opts.hurry > 0 && t < lapEnd ? { rate: opts.hurry, until: lapEnd } : null;
                return api.play(v.id, { now, from: t, entry, endAt, blend: opts.blend ?? 140, onEnd: opts.onEnd ?? v.onEnd, then: opts.then ?? v.then, rate: v.rate });
            },
            frameMix(now, colors = api.colors) {
                lastNow = now;
                api.colors = colors;
                if (!voices.length) return neutralMix();
                advanceVariants(now);
                // Once the newest voice is fully blended in, older ones are invisible: drop them.
                const top = voices[voices.length - 1];
                if (voices.length > 1 && now - top.start >= top.blend) voices = [top];
                const m = currentMix(now, colors);
                if (!top.loop && !top.ended && voiceTime(top, now).t >= top.endAt) {
                    top.ended = true;
                    if (top.onEnd) top.onEnd(top.id);
                    if (typeof top.then === 'string') api.play(top.then, { now, blend: 160 });
                    else if (typeof top.then === 'function') top.then(api);
                    else if (top.then && top.then.id) api.play(top.then.id, { blend: 160, ...top.then, now });
                }
                return m;
            },
            frame(now, colors = api.colors) {
                return renderMix(api.frameMix(now, colors), colors, rig);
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
                        seamIn: v.variants && Number.isFinite(v.cycleEnd) ? Math.max(0, v.cycleEnd - rawTime(v, now)) : null,
                        nextVariant: v.variants && v.variants.bag.length ? v.variants.bag[0] : null,
                    };
                });
            },
            current() { const v = voices[voices.length - 1]; return v ? v.id : null; },
            loopFor,
            clear() { voices = []; return api; },
        };
        return api;
    }

    return { create, findLoop, captureFrame, renderMix, mix, CLIPS };
});
