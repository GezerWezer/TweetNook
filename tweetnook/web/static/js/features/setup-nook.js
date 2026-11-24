/**
 * Nook, the mascot who keeps the Setup dialog company. One character for the whole flow:
 * a single SVG docked beside each step's title, so every reaction blends from the pose
 * Nook is in rather than restarting. Waiting states (uploading, testing the connection,
 * finishing, background jobs) loop until the work ends, then play their ending.
 *
 * The SVG reaches above Nook's square: the extra transparent space above it (NOOK_SETUP_SKY)
 * is where a thrown prop stays visible, such as the archive tossed at the end of an upload.
 *
 * The rig, player and animations (static/js/nook/, or nook.min.js when bundled) load the
 * first time Setup opens, so the rest of the app never pays for them. setupDialog() calls
 * nookSetupWatch(this) to turn its state into cues; a few user actions call nookSetupCue()
 * from the markup.
 */

const NOOK_SETUP_ANIMS = [
    'idle-snappy-blink', 'idle-head-cock', 'idle-curious-scout', 'idle-happy-giggle', 'shy-wave-simple',
    'importing-upload', 'importing-receive', 'importing-corrupt', 'importing-unpack', 'importing-sort',
    'importing-done', 'setup-skip-archive', 'setup-desktop',
    'setup-privacy-cover', 'setup-privacy-avert', 'searching-detective', 'searching-detective-trail',
    'searching-detective-closeup', 'setup-connect-test',
    'setup-cookies-rejected', 'setup-connect-offline', 'sad-lonely',
    'setup-password-lock', 'setup-password-mismatch', 'setup-password-open', 'setup-finishing',
    'setup-title-run', 'setup-title-stomp', 'setup-title-kick',
    'celebrating-groove', 'working-turbo', 'syncing-stamped', 'celebrating-proud',
    'syncing-conveyor-loop', 'syncing-conveyor-loop-snag', 'syncing-conveyor-loop-nolook',
];
// Fidgets while nothing happens; the blink is listed twice so it comes up most often.
const NOOK_SETUP_IDLE = ['idle-snappy-blink', 'idle-head-cock', 'idle-curious-scout', 'idle-happy-giggle', 'idle-snappy-blink'];
const NOOK_SETUP_PRIVACY = ['setup-privacy-cover', 'setup-privacy-avert'];
// How long Nook keeps covering its eye after focus leaves a secret field, so moving from one
// field to the next doesn't drop the pose in between.
const NOOK_SETUP_PRIVACY_GRACE = 1600;
// Loops that the step change they lead to shouldn't cut short: they play through to their ending.
// The sulk is the empty-archive frown, held until the page changes and then shrugged off.
const NOOK_SETUP_CARRIED = ['importing-unpack', 'setup-skip-archive'];
// Setup's own loop ranges, added to the player's: the sulk sways gently in the frown's deepest part.
const NOOK_SETUP_CLIPS = { 'setup-skip-archive': { loop: [1480, 2020], mode: 'pingpong' } };
// The run between the welcome page and the first step, in ms: off the right edge, a beat while
// the step appears, then back in (straight to the spot when the step's title can't start on one line).
const NOOK_SETUP_RUN_OFF = 780;
const NOOK_SETUP_OFFSTAGE = 260;
const NOOK_SETUP_RUN_IN = 860;
// Back in along the step's title instead: the run (ms), where braking begins as a fraction of the
// run, how long before it ends Nook triggers setup-title-run's heel skid, and the balance beat so
// Nook finishes righting itself before the stomp begins.
const NOOK_SETUP_ARRIVE_RUN = 1280;
const NOOK_SETUP_ARRIVE_BRAKE_AT = 0.72;
const NOOK_SETUP_ARRIVE_BRAKE_EXP = 2.5;
const NOOK_SETUP_ARRIVE_SWELL = 0.22;
const NOOK_SETUP_BRAKE_LEAD = 360;
const NOOK_SETUP_ARRIVE_SETTLE = 180;
const NOOK_SETUP_STRIDE_MS = 280;
const NOOK_SETUP_RUN_SURGE = 3.8;
// How each title word gently seesaws under Nook's feet during the run (ms, px edge travel).
const NOOK_SETUP_WORD_WAVE = { lead: 45, rebound: 105, settle: 115 };
// setup-title-stomp's take-off and impact (ms) and the jump's height (px); then how long Nook takes
// to drive the word down a line, and how long the word takes to absorb the blow.
const NOOK_SETUP_STOMP = { takeoff: 410, impact: 840, rise: 34, sink: 120, absorb: 320 };
// When the kick follows the stomp (ms after the stomp starts), then setup-title-kick's hop off the
// word and heel contact (ms), and how far above the higher of start/spot the hop peaks (px).
const NOOK_SETUP_KICK = { at: 1660, hopFrom: 190, hopTo: 510, hit: 1000, peak: 18 };
// The kicked word, in ms from heel contact: compressed against the heel, the slide (friction
// slows it evenly), and the rock back onto its base once it stops.
const NOOK_SETUP_WORD = { squash: 55, slideFrom: 70, slideTo: 620, end: 950 };
// While Nook crosses the dialog it's drawn without its frame, so no filled square hides the title
// behind it, and with room (frame units) for its speed lines behind and ahead, fading toward both
// edges. setup.css widens the image to match.
const NOOK_SETUP_TRAIL = { behind: 48, ahead: 14 };
// Wait for setup-title-run's perk-up and crouch coil (0..400ms) before Nook pushes offstage.
const NOOK_SETUP_RUN_DELAY = 400;
// Skipping the connection changes the step with the same click, so the sulk is shown on the
// next step for this long (ms from the click, long enough to reach the frown) before Nook shrugs.
const NOOK_SETUP_SULK_HOLD = 2600;
// Room above Nook's 32-unit frame, in frame units; setup.css sizes the image to match.
const NOOK_SETUP_SKY = 14;
// What Nook does while each completion stage runs, and when it finishes.
const NOOK_SETUP_STAGE_LOOP = { import: 'importing-sort', media: 'syncing-conveyor-loop', sync: 'syncing-conveyor-loop' };
// The item on the conveyor (colors.icon). The first sync stage covers enrichment too and doesn't
// say which collection it is on, so it shows posts.
const NOOK_SETUP_STAGE_ICON = { media: 'photo', sync: 'post' };
const NOOK_SETUP_STAGE_DONE = { import: 'importing-done' };

// The public demo build refuses files named like credentials, so this one is renamed.
const NOOK_SETUP_FILES = { 'setup-cookies-rejected': 'setup-auth-rejected' };

let nookSetupLoad = null;

function nookSetupLoadScripts() {
    if (!nookSetupLoad) {
        const bundle = document.querySelector('meta[name="nook-bundle"]')?.content;
        const urls = bundle
            ? [bundle]
            : ['rig', 'player', 'svg', ...NOOK_SETUP_ANIMS.map(id => `anims/${NOOK_SETUP_FILES[id] || id}`)].map(name => `/static/js/nook/${name}.js`);
        nookSetupLoad = Promise.all(urls.map(src => new Promise((resolve, reject) => {
            const script = document.createElement('script');
            script.src = src;
            script.onload = resolve;
            script.onerror = () => reject(new Error(`Nook could not load ${src}`));
            document.head.appendChild(script);
        }))).catch(error => {
            nookSetupLoad = null;
            throw error;
        });
    }
    return nookSetupLoad;
}

const nookSetup = (() => {
    let player = null;
    let svgEl = null;
    let renderer = null;
    let desktopSvgEl = null;
    let desktopRenderer = null;
    let mobileQuery = null;
    let running = false;
    let desiredActive = false;
    let rafId = 0;
    let idleTimer = 0;
    let reducedTimer = 0;
    let themeObserver = null;
    let colors = null;
    // ambient: the loop that holds while work runs (null is idle). reacting: a one-shot is playing;
    // fidget: that one-shot is only an idle fidget, which anything may interrupt.
    // sulkUntil: when a sulk that came with its own step change (skipping the connection) ends.
    // unframed: Nook is crossing the dialog, drawn without its frame (trail mask, filled folder).
    const state = { ambient: null, reacting: false, fidget: false, stages: '', celebrating: false, sulkUntil: 0, unframed: false, inCompletion: false, icon: null };
    let privacyTimer = 0;
    let sulkTimer = 0;
    const pending = [];
    let latestStages = [];
    let reducedMotion = null;
    const now = () => performance.now();

    function isDesktopRequired() {
        return Boolean(mobileQuery?.matches && !state.inCompletion && desktopSvgEl);
    }

    function readColors() {
        const target = isDesktopRequired() ? desktopSvgEl : (svgEl || desktopSvgEl);
        const style = getComputedStyle(target || document.documentElement);
        const read = name => style.getPropertyValue(name).trim();
        // Nook's frame is filled with the dialog's colour, so it blends into the dialog.
        return { bg: read('--dialog-bg') || read('--bg-primary') || '#000000', text: read('--text-primary') || '#e7e9ea', accent: read('--accent-color') || '#1d9bf0' };
    }

    function cancelIdle() {
        clearTimeout(idleTimer);
        idleTimer = 0;
    }

    function wake() {
        if (!running || !player) return;
        if (reducedMotion?.matches) {
            if (rafId && typeof cancelAnimationFrame === 'function') {
                cancelAnimationFrame(rafId);
                rafId = 0;
            }
            clearTimeout(reducedTimer);
            reducedTimer = 0;
            renderFrame(now());
            if (!reducedTimer) {
                const rem = player.remainingMs(now());
                if (rem > 0) {
                    reducedTimer = setTimeout(() => {
                        reducedTimer = 0;
                        if (running && reducedMotion?.matches) wake();
                    }, Math.ceil(rem) + 2);
                }
            }
            return;
        }
        if (!rafId && typeof requestAnimationFrame === 'function') {
            rafId = requestAnimationFrame(tick);
        }
    }

    function playVoice(id, opts) {
        cancelIdle();
        player.play(id, opts);
        wake();
    }

    function releaseVoice(opts) {
        cancelIdle();
        player.release(opts);
        wake();
    }

    // Fidgets come at uneven gaps: usually a few seconds, now and then a longer still spell.
    function scheduleIdle(min = 2400, spread = 2400) {
        cancelIdle();
        if (!running && !desiredActive) return;
        const pauseMs = Math.random() < 0.25 ? 2 + Math.random() * 2 : 1;
        idleTimer = setTimeout(() => {
            idleTimer = 0;
            if (!running || state.ambient || state.reacting) return;
            react(NOOK_SETUP_IDLE[Math.floor(Math.random() * NOOK_SETUP_IDLE.length)], { from: 'start' });
            state.fidget = true;
        }, (min + Math.random() * spread) * pauseMs);
    }

    function keepPrivacy() {
        clearTimeout(privacyTimer);
        privacyTimer = 0;
    }

    // Covering up waits for a reaction to finish (the passwords' head-shake), then holds.
    function privacy(id) {
        keepPrivacy();
        if (state.reacting && !state.fidget) state.ambient = id;
        else ambient(id, { from: 'start' });
    }

    function resume() {
        // One-shots end at rest, so a loop restarts from its own lead-in.
        if (state.ambient) playVoice(state.ambient, { now: now(), loop: true, from: 'start', blend: 200 });
        else scheduleIdle(2200, 3000);
    }

    function react(id, { from = 'match', blend, after } = {}) {
        state.reacting = true;
        state.fidget = false;
        playVoice(id, {
            now: now(), from, blend,
            onEnd: () => {
                state.reacting = false;
                after ? after() : resume();
            },
        });
    }

    function ambient(id, { from = 'match', blend = 220 } = {}) {
        if (id && state.ambient === id && !state.reacting) return;
        state.ambient = id;
        state.reacting = false;
        if (!id) {
            // The blink's opening is a rest pose, so this eases whatever is on screen to neutral.
            playVoice('idle-snappy-blink', { now: now(), from: 'match', blend: 240 });
            scheduleIdle();
            return;
        }
        playVoice(id, { now: now(), loop: true, from, blend });
    }

    // End the current loop by playing through its ending (the upload's toss, the test's tick).
    function finish(after) {
        const voices = player.state(now());
        const top = voices[voices.length - 1];
        state.ambient = null;
        if (!top?.loop) {
            after ? after() : resume();
            return;
        }
        state.reacting = true;
        releaseVoice({
            now: now(),
            onEnd: () => {
                state.reacting = false;
                after ? after() : resume();
            },
        });
    }

    // Completion stages come from nookSetupCompletion(), so Nook follows the real jobs.
    function followStages(stages) {
        if (state.celebrating) return;
        const previous = state.stages;
        state.stages = stages.map(stage => `${stage.key}:${stage.state}`).join(',');
        const was = Object.fromEntries(previous.split(',').filter(Boolean).map(part => part.split(':')));
        const finished = stages.find(stage => stage.state === 'done' && was[stage.key] === 'active');
        const failed = stages.find(stage => stage.state === 'attention' && was[stage.key] !== 'attention');
        const active = stages.find(stage => stage.state === 'active');
        const next = () => {
            if (active) {
                // Media and the first sync share the conveyor, so a new icon restarts it rather
                // than swapping the item mid-belt.
                const icon = NOOK_SETUP_STAGE_ICON[active.key] || null;
                if (icon !== state.icon) state.ambient = null;
                state.icon = icon;
                ambient(NOOK_SETUP_STAGE_LOOP[active.key] || 'working-turbo', { from: 'start' });
            }
            else if (stages.every(stage => stage.state === 'done')) react('celebrating-proud', { from: 'start' });
            else if (stages.some(stage => stage.state === 'connection')) react('idle-head-cock', { after: () => ambient(null) });
            else ambient(null);
        };
        if (failed) {
            state.ambient = null;
            react('sad-lonely', { from: 'start' });
        } else if (finished) {
            state.ambient = null;
            react(NOOK_SETUP_STAGE_DONE[finished.key] || 'syncing-stamped', { blend: 240, after: next });
        } else if (!previous || (active && (state.ambient !== NOOK_SETUP_STAGE_LOOP[active.key] || state.icon !== (NOOK_SETUP_STAGE_ICON[active.key] || null)))) {
            next();
        }
    }

    const CUES = {
        open: () => {
            state.inCompletion = false;
            if (isDesktopRequired()) ambient('setup-desktop', { from: 'start', blend: 0 });
            else { ambient(null); react('shy-wave-simple', { from: 'start' }); }
        },
        // A reaction that led to the step change (the test's tick, the skip's sigh) plays out,
        // and so does the unpacking that starting the import leads to.
        step: () => {
            state.inCompletion = false;
            if (isDesktopRequired()) { syncViewport(); return; }
            keepPrivacy();
            clearTimeout(sulkTimer);
            if (state.sulkUntil) {
                const left = state.sulkUntil - now();
                state.sulkUntil = 0;
                sulkTimer = setTimeout(() => { if (state.ambient === 'setup-skip-archive') finish(); }, Math.max(0, left));
                return;
            }
            if (NOOK_SETUP_CARRIED.includes(state.ambient) && !state.reacting) finish();
            else if (state.reacting) state.ambient = null;
            else { ambient(null); scheduleIdle(900, 900); }
        },
        'upload-start': () => ambient('importing-upload', { from: 'start' }),
        // The upload's ending tosses the zip to the top of its arc, and the catch (or the jam)
        // drops it from exactly there. No blend: a crossfade would fade the zip mid-air.
        'upload-done': () => finish(() => react('importing-receive', { from: 'start', blend: 0 })),
        'upload-failed': () => finish(() => react('importing-corrupt', { from: 'start', blend: 0 })),
        'upload-cancel': () => { state.ambient = null; react('sad-lonely'); },
        'archive-empty': () => ambient('setup-skip-archive', { from: 'start' }),
        'archive-unchosen': () => (state.ambient === 'setup-skip-archive' ? finish() : react('idle-snappy-blink')),
        'import-starting': () => ambient('importing-unpack', { from: 'start' }),
        'import-failed': () => ambient(null),
        'secret-hidden': () => privacy('setup-privacy-cover'),
        'secret-shown': () => privacy('setup-privacy-avert'),
        // Leaving the password fields while they still disagree earns the head-shake, once the
        // grace has passed; moving between them doesn't.
        'secret-left': mismatch => {
            if (privacyTimer || !NOOK_SETUP_PRIVACY.includes(state.ambient)) return;
            privacyTimer = setTimeout(() => {
                privacyTimer = 0;
                if (!NOOK_SETUP_PRIVACY.includes(state.ambient)) return;
                // A reaction still playing settles to idle when it ends instead of being cut off.
                if (state.reacting && !state.fidget) state.ambient = null;
                else if (mismatch) { state.ambient = null; react('setup-password-mismatch', { from: 'start' }); }
                else ambient(null);
            }, NOOK_SETUP_PRIVACY_GRACE);
        },
        'help-open': () => ambient('searching-detective', { from: 'start' }),
        'help-close': () => finish(),
        'auth-testing': () => ambient('setup-connect-test', { from: 'start' }),
        'auth-ok': () => finish(),
        'auth-rejected': () => { state.ambient = null; react('setup-cookies-rejected', { from: 'start' }); },
        'auth-offline': () => { state.ambient = null; react('setup-connect-offline', { from: 'start' }); },
        // The same sulk as an empty archive, shrugged off on the Schedule step it leads to.
        'auth-skip': () => { keepPrivacy(); state.sulkUntil = now() + NOOK_SETUP_SULK_HOLD; ambient('setup-skip-archive', { from: 'start' }); },
        // Finish plays the padlock before finishing starts; the no-password warning, the open one.
        'password-lock': done => { keepPrivacy(); state.ambient = null; react('setup-password-lock', { from: 'start', after: () => { done?.(); resume(); } }); },
        'password-none': () => { keepPrivacy(); state.ambient = null; react('setup-password-open', { from: 'start' }); },
        // Dedicated title-run clip: perks up and coils before launching offstage, then loops its
        // stride at a pace matched to the DOM travel until the heel skid lands on arrival.
        'run-off': () => { keepPrivacy(); state.ambient = 'setup-title-run'; state.reacting = false; playVoice('setup-title-run', { now: now(), loop: true, from: 'start', blend: 100 }); },
        // Reset offstage so the loop reaches LOOP_END (stride u=0, wisps aligned) right at brakeIn.
        'run-arrive': brakeIn => {
            keepPrivacy();
            state.ambient = 'setup-title-run';
            state.reacting = false;
            const loop = player.loopFor('setup-title-run').loop;
            const len = loop ? loop[1] - loop[0] : 0;
            const from = len ? loop[0] + (len - (Math.round(brakeIn) % len)) % len : 'run';
            playVoice('setup-title-run', { now: now(), loop: true, from, blend: 0 });
        },
        'run-in': () => {
            if (state.ambient !== 'setup-title-run') return;
            state.ambient = null;
            react('setup-title-run', { from: 'brake', blend: 90 });
        },
        // The run's heel skid, from its mark, so it lands smoothly as the run along the title stops.
        'run-brake': () => {
            if (state.ambient !== 'setup-title-run') return;
            state.ambient = null;
            react('setup-title-run', { from: 'brake', blend: 35 });
        },
        'title-stomp': () => { state.ambient = null; react('setup-title-stomp', { from: 'start', blend: 120 }); },
        'title-kick': () => { state.ambient = null; react('setup-title-kick', { from: 'start', blend: 110 }); },
        finishing: () => ambient('setup-finishing', { from: 'start' }),
        'finish-failed': () => ambient(null),
        complete: stages => {
            latestStages = stages || [];
            state.inCompletion = true;
            state.stages = '';
            state.celebrating = true;
            state.ambient = null;
            react('celebrating-groove', {
                after: () => {
                    state.celebrating = false;
                    followStages(latestStages);
                },
            });
        },
        stages: stages => { latestStages = stages; followStages(stages); },
    };

    function renderFrame(t) {
        if (!player) return;
        const desktopOnly = isDesktopRequired();
        const target = desktopOnly ? desktopSvgEl : svgEl;
        if (!target) return;
        const rig = window.NookRig;
        const unframed = !desktopOnly && state.unframed;
        const c = colors || (colors = readColors());
        // `open` lets an animation draw past the frame, such as the sprint's longer speed lines.
        const frameColors = unframed ? { ...c, open: true } : state.icon ? { ...c, icon: state.icon } : c;
        let m = player.frameMix(t, frameColors);
        if (reducedMotion?.matches) {
            // A still that reads: each animation's fourth keyframe, swapped as the state changes.
            const anim = window.NOOK_ANIMS[player.current()];
            m = anim
                ? window.NookPlayer.captureFrame(anim, anim.keyTimes[3], frameColors, rig)
                : { neutral: true, body: {}, face: {}, eyes: [{ arch: [4, 0, 0, 0, 1], op: 1 }], under: [], over: [], sky: [], shadow: null, opaque: [], repl: [] };
        }
        if (desktopOnly) {
            desktopRenderer ||= window.NookSvg.create(desktopSvgEl, {
                rig,
                sky: NOOK_SETUP_SKY,
                trail: NOOK_SETUP_TRAIL,
                idPrefix: 'nook-desktop',
            });
            desktopRenderer.apply(m, frameColors, false);
            return;
        }
        renderer ||= window.NookSvg.create(svgEl, {
            rig,
            sky: NOOK_SETUP_SKY,
            trail: NOOK_SETUP_TRAIL,
            idPrefix: 'nook-setup',
            onUnframed: flag => svgEl.parentElement?.classList.toggle('is-unframed', flag),
        });
        renderer.apply(m, frameColors, unframed);
    }

    function syncViewport() {
        if (!running || !player) return;
        colors = readColors();
        if (isDesktopRequired()) ambient('setup-desktop', { from: 'start', blend: 0 });
        else if (state.ambient === 'setup-desktop') ambient(null);
        renderFrame(now());
    }

    function ensureMobileQuery() {
        if (mobileQuery || typeof window.matchMedia !== 'function') return;
        mobileQuery = window.matchMedia('(max-width: 767px)');
        mobileQuery?.addEventListener?.('change', syncViewport);
    }

    function setUnframed(flag) {
        if (state.unframed === flag) return;
        state.unframed = flag;
        if (running && player) renderFrame(now());
    }

    function startThemeObserver() {
        colors = readColors();
        if (themeObserver || typeof MutationObserver !== 'function') return;
        themeObserver = new MutationObserver(() => {
            if (!running) return;
            const next = readColors();
            if (colors && next.bg === colors.bg && next.text === colors.text && next.accent === colors.accent) return;
            colors = next;
            if (!rafId) renderFrame(now());
        });
        themeObserver.observe(document.documentElement, {
            attributes: true,
            attributeFilter: ['style', 'class', 'data-theme'],
        });
    }

    function stopThemeObserver() {
        themeObserver?.disconnect?.();
        themeObserver = null;
    }

    function stopLoop() {
        running = false;
        if (rafId && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(rafId);
        rafId = 0;
        cancelIdle();
        clearTimeout(reducedTimer);
        reducedTimer = 0;
        stopThemeObserver();
    }

    function tick() {
        rafId = 0;
        if (!running) return;
        if (reducedMotion?.matches) {
            wake();
            return;
        }
        renderFrame(now());
        if (running && player && !player.isIdle() && typeof requestAnimationFrame === 'function') {
            rafId = requestAnimationFrame(tick);
        }
    }

    const rectOf = element => element.getBoundingClientRect();
    const shift = (x, y, more = '') => `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) ${more}`.trim();
    const settled = animation => animation.finished.catch(() => {});
    const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
    const laidOut = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const smoothstep = (a, b, x) => {
        if (x <= a) return 0;
        if (x >= b) return 1;
        const u = (x - a) / (b - a);
        return u * u * (3 - 2 * u);
    };
    // Horizontal-only stride push-off surge around each contact (integer phase = u=0) so DOM
    // pacing breathes with each stride without bouncing action lines vertically.
    const strideSurge = phase => {
        const su = phase - Math.floor(phase);
        const theta = Math.PI * 2 * su;
        return -(Math.sin(theta) + 0.18 * Math.sin(2 * theta));
    };

    async function leaveWelcome(dock, shell, openStep) {
        state.unframed = true;
        CUES['run-off']();
        renderFrame(now());
        // Far enough that the air wisps trailing behind Nook leave the dialog too, accelerating
        // smoothly with a subtle stride surge while staying level in Y.
        const trail = rectOf(dock).width * NOOK_SETUP_TRAIL.behind / 32;
        const offDist = rectOf(shell).right - rectOf(dock).left + 12 + trail;
        const offProgress = u => Math.pow(u, 1.75);
        const welcomeSurge = Math.min(4.5, offDist * 0.01);
        const off = dock.animate(sampled(u => {
            const t = u * NOOK_SETUP_RUN_OFF;
            const surgeEnv = smoothstep(0, 220, t);
            const x = Math.max(0, offDist * offProgress(u) + surgeEnv * welcomeSurge * strideSurge(t / NOOK_SETUP_STRIDE_MS));
            return [x, 0];
        }, 40), {
            duration: NOOK_SETUP_RUN_OFF, delay: NOOK_SETUP_RUN_DELAY, fill: 'forwards',
        });
        await settled(off);
        const content = shell.querySelector('.setup-modal-content');
        // The run along the title passes above the content's top edge, so the content stops
        // clipping there (setup.css). Without its scroll container it loses the scrollbar gutter,
        // which padding stands in for so nothing shifts.
        const gutter = content ? content.offsetWidth - content.clientWidth : 0;
        if (content) content.style.paddingRight = `${gutter}px`;
        // No CSS transition while offstage: Nook jumps straight to the step's spot.
        dock.classList.add('is-offstage');
        shell.classList.add('is-arriving', 'is-title-whole');
        try {
            openStep();
            // Keep Nook held offstage while step 1's entrance finishes (setup-flow-enter slides
            // 260ms) so Nook never flashes in its corner and the title is measured at rest.
            await laidOut();
            const panel = shell.querySelector('.setup-step');
            const entering = panel ? panel.getAnimations().map(settled) : [];
            await Promise.all([pause(NOOK_SETUP_OFFSTAGE), ...entering]);
            await laidOut();
            if (!running) return;
            off.cancel();
            const word = shell.querySelector('.setup-title-kicked');
            if (word?.parentElement.getClientRects().length === 1) {
                await arriveAlongTitle(dock, shell, word);
            } else {
                shell.classList.remove('is-title-whole');
                await runIn(dock, shell);
            }
        } finally {
            setUnframed(false);
            shell.classList.remove('is-arriving', 'is-title-whole');
            if (content) content.style.paddingRight = '';
            dock.getAnimations().forEach(animation => animation.cancel());
            shell.querySelectorAll('.setup-title-kicked').forEach(word => word.getAnimations().forEach(animation => animation.cancel()));
            dock.classList.remove('is-offstage');
        }
    }

    async function runIn(dock, shell) {
        // Coming back from the right, the trail would lead Nook into view, so it keeps its frame.
        setUnframed(false);
        const back = dock.animate([{ transform: `translateX(${rectOf(shell).right - rectOf(dock).left + 12}px)` }, { transform: 'none' }], {
            duration: NOOK_SETUP_RUN_IN, easing: 'cubic-bezier(0.2, 0.65, 0.35, 1)',
        });
        // Trigger the 340ms heel skid so it lands right as Nook eases into its docked spot.
        setTimeout(() => CUES['run-in'](), Math.max(0, NOOK_SETUP_RUN_IN - NOOK_SETUP_BRAKE_LEAD));
        await settled(back);
    }

    // Keyframes sampled from a path, so arcs and decelerations are exact rather than eased
    // between a few points. `sample(u)` returns [x, y, more] for u from 0 to 1.
    function sampled(sample, steps = 12) {
        return Array.from({ length: steps + 1 }, (_, i) => {
            const [x, y, more] = sample(i / steps);
            return { transform: shift(x, y, more), offset: i / steps };
        });
    }

    // A jump under constant gravity from y0 to y1 peaking at yTop: the rise and the fall take
    // time in proportion to the square root of their heights. Returns y for u from 0 to 1.
    function ballistic(y0, y1, yTop) {
        const up = Math.sqrt(Math.max(0, y0 - yTop));
        const down = Math.sqrt(Math.max(0, y1 - yTop));
        const apex = up + down ? up / (up + down) : 0.5;
        return u => (u < apex
            ? yTop + (y0 - yTop) * (1 - u / apex) ** 2
            : yTop + (y1 - yTop) * ((u - apex) / (1 - apex)) ** 2);
    }

    // The word's transform: pivoting on a point `pivot` px along its base from the centre (its
    // transform-origin is the middle of its base), squashed by sx/sy. Every keyframe uses the same
    // list of functions so the browser interpolates each one rather than a matrix.
    const wordAt = (x, y, angle = 0, pivot = 0, sx = 1, sy = 1) => ({
        transform: `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(${pivot.toFixed(1)}px, 0) `
            + `rotate(${angle.toFixed(2)}deg) translate(${(-pivot).toFixed(1)}px, 0) scale(${sx.toFixed(3)}, ${sy.toFixed(3)})`,
    });

    // Temporarily wrap the prefix words of step 1's title in inline-blocks so each word can
    // gently seesaw under Nook's weight during the crossing, compensating spacing deltas in one
    // read/write pass and restoring the original text nodes before the title wraps for the stomp.
    function splitTitleWords(word) {
        const noop = { words: [], restore() {} };
        const titleSpan = word?.parentElement;
        if (!titleSpan || typeof document.createRange !== 'function') return noop;
        const textNodes = [];
        for (let node = titleSpan.firstChild; node && node !== word; node = node.nextSibling) {
            if (node.nodeType === 3 && node.nodeValue) textNodes.push({ textNode: node, parent: titleSpan });
        }
        if (!textNodes.length) return noop;

        const range = document.createRange();
        const entries = [];
        const origPositions = [];
        for (const { textNode, parent } of textNodes) {
            const items = [];
            for (const match of textNode.nodeValue.matchAll(/\S+|\s+/g)) {
                const token = match[0];
                if (/^\s/.test(token)) {
                    items.push({ whitespace: true, text: token });
                } else {
                    range.setStart(textNode, match.index);
                    range.setEnd(textNode, match.index + token.length);
                    const rect = range.getBoundingClientRect();
                    origPositions.push({ left: rect.left, right: rect.right });
                    items.push({ whitespace: false, text: token });
                }
            }
            entries.push({ textNode, parent, items, nodes: [] });
        }
        if (!origPositions.length) return noop;

        const wordRect = rectOf(word);
        const origWordLeft = wordRect.left;
        const spans = [];
        for (const entry of entries) {
            const frag = document.createDocumentFragment();
            for (const item of entry.items) {
                if (item.whitespace) {
                    const node = document.createTextNode(item.text);
                    entry.nodes.push(node);
                    frag.appendChild(node);
                } else {
                    const span = document.createElement('span');
                    span.className = 'setup-title-word';
                    span.textContent = item.text;
                    entry.nodes.push(span);
                    frag.appendChild(span);
                    spans.push(span);
                }
            }
            entry.parent.replaceChild(frag, entry.textNode);
        }

        // One read pass followed by one margin write pass keeps word alignment identical.
        const currLefts = spans.map(span => rectOf(span).left);
        const currWordLeft = rectOf(word).left;
        const leftDelta = origPositions[0].left - currLefts[0];
        const stepDeltas = [];
        for (let k = 0; k < spans.length; k++) {
            const origStep = (k + 1 < spans.length ? origPositions[k + 1].left : origWordLeft) - origPositions[k].left;
            const currStep = (k + 1 < spans.length ? currLefts[k + 1] : currWordLeft) - currLefts[k];
            stepDeltas.push(origStep - currStep);
        }
        if (Math.abs(leftDelta) > 0.05) spans[0].style.marginLeft = `${leftDelta.toFixed(2)}px`;
        for (let k = 0; k < spans.length; k++) {
            if (Math.abs(stepDeltas[k]) > 0.05) spans[k].style.marginRight = `${stepDeltas[k].toFixed(2)}px`;
        }

        const words = spans.map((el, i) => ({
            el,
            left: origPositions[i].left,
            right: origPositions[i].right,
            isKicked: false,
        }));
        words.push({ el: word, left: origWordLeft, right: wordRect.right, isKicked: true });

        let restored = false;
        function restore(waveAnims = []) {
            if (restored) return;
            restored = true;
            for (const anim of waveAnims) anim?.cancel?.();
            for (const entry of entries) {
                const first = entry.nodes[0];
                if (first?.parentNode === entry.parent) {
                    entry.parent.insertBefore(entry.textNode, first);
                }
                for (const node of entry.nodes) node.remove();
            }
        }
        return { words, restore };
    }

    function animateTitleWords(words, { startX, travel, runProgress }) {
        const tAtX = x => {
            const target = Math.min(0.998, Math.max(0, (x - startX) / travel));
            let lo = 0;
            let hi = 1;
            for (let i = 0; i < 14; i++) {
                const mid = (lo + hi) / 2;
                if (runProgress(mid) < target) lo = mid;
                else hi = mid;
            }
            return ((lo + hi) / 2) * NOOK_SETUP_ARRIVE_RUN;
        };
        const frame = (x, y, angle) => ({
            transform: `translate(${x.toFixed(2)}px, ${y.toFixed(2)}px) rotate(${angle.toFixed(2)}deg)`,
        });
        const anims = [];
        for (const { el, left, right, isKicked } of words) {
            if (!el.animate) continue;
            const width = Math.max(1, right - left);
            const halfW = width / 2;
            const angle = Math.min(2.1, Math.max(1.15, 58 / Math.max(20, halfW)));
            const tLeft = tAtX(left + width * 0.15);
            const tMid = tAtX(left + halfW);
            const tRight = tAtX(left + width * 0.85);
            const t0 = Math.max(0, tLeft - NOOK_SETUP_WORD_WAVE.lead);

            let dur;
            let keyframes;
            if (!isKicked) {
                const t1 = Math.max(t0 + 25, tLeft + 15);
                const t2 = Math.max(t1 + 25, tMid + 15);
                const t3 = Math.max(t2 + 25, tRight + 20);
                const t4 = t3 + NOOK_SETUP_WORD_WAVE.rebound;
                const t5 = t4 + NOOK_SETUP_WORD_WAVE.settle;
                dur = t5 - t0;
                const at = t => (t - t0) / dur;
                keyframes = [
                    { ...frame(0, 0, 0), offset: 0, easing: 'ease-out' },
                    { ...frame(0, 0.9, -angle), offset: at(t1), easing: 'ease-in-out' },
                    { ...frame(0, 1.25, 0), offset: at(t2), easing: 'ease-in-out' },
                    { ...frame(-0.35, 0.9, angle * 1.1), offset: at(t3), easing: 'ease-out' },
                    { ...frame(0, -0.2, -angle * 0.25), offset: at(t4), easing: 'ease-in-out' },
                    { ...frame(0, 0, 0), offset: 1 },
                ];
            } else {
                const t1 = Math.max(t0 + 25, tLeft + 15);
                const t2 = Math.max(t1 + 35, Math.min(NOOK_SETUP_ARRIVE_RUN - 10, tMid + 65));
                const t3 = Math.max(t2 + 40, NOOK_SETUP_ARRIVE_RUN + 65);
                const t4 = Math.max(t3 + 45, NOOK_SETUP_ARRIVE_RUN + NOOK_SETUP_ARRIVE_SETTLE);
                dur = t4 - t0;
                const at = t => (t - t0) / dur;
                keyframes = [
                    { ...frame(0, 0, 0), offset: 0, easing: 'ease-out' },
                    { ...frame(0, 0.8, -1.3), offset: at(t1), easing: 'ease-in-out' },
                    { ...frame(0.6, 1.15, 1.8), offset: at(t2), easing: 'ease-out' },
                    { ...frame(0, -0.15, -0.35), offset: at(t3), easing: 'ease-in-out' },
                    { ...frame(0, 0, 0), offset: 1 },
                ];
            }
            anims.push(el.animate(keyframes, { duration: dur, delay: t0 }));
        }
        return anims;
    }

    // The title starts on one line. Nook runs in from the left along the top of it, stomps its
    // last word down to the second line, hops off into its spot and kicks the word into place.
    async function arriveAlongTitle(dock, shell, word) {
        const spot = rectOf(dock);
        const start = rectOf(word);
        const line = parseFloat(getComputedStyle(word.closest('h2')).lineHeight) || start.height;
        // Nook's feet are 27/32 of the way down its frame; it runs on the letters' cap height.
        const feet = start.height * 0.24;
        const runY = start.top + feet - (spot.top + spot.height * 27 / 32);
        const landY = runY + line;
        const overX = start.left + start.width * 0.6 - (spot.left + spot.width / 2);
        // Out of sight to the left, speed lines ahead of it included.
        const enterX = rectOf(shell).left - spot.right - 12 - spot.width * NOOK_SETUP_TRAIL.ahead / 32;
        // Cross with a C1-continuous momentum swell and light stride surge while staying level in
        // Y, then decelerate under front-loaded friction so the heel-skid bites and settles cleanly.
        const brakeAt = NOOK_SETUP_ARRIVE_BRAKE_AT;
        const brakeExp = NOOK_SETUP_ARRIVE_BRAKE_EXP;
        const swell = NOOK_SETUP_ARRIVE_SWELL;
        const totalNorm = brakeAt * (1 + (2 * swell) / Math.PI) + (1 - brakeAt) / brakeExp;
        const runProgress = u => {
            if (u <= brakeAt) {
                const s = u / brakeAt;
                return (brakeAt * (s + (swell / Math.PI) * (1 - Math.cos(Math.PI * s)))) / totalNorm;
            }
            const w = (u - brakeAt) / (1 - brakeAt);
            const brakeBase = brakeAt * (1 + (2 * swell) / Math.PI);
            return (brakeBase + ((1 - brakeAt) / brakeExp) * (1 - Math.pow(1 - w, brakeExp))) / totalNorm;
        };
        const titleWave = splitTitleWords(word);
        let waveAnims = [];
        const restore = () => titleWave.restore(waveAnims);
        try {
            const brakeIn = NOOK_SETUP_ARRIVE_RUN - NOOK_SETUP_BRAKE_LEAD;
            const travel = overX - enterX;
            const arriveSurge = Math.min(NOOK_SETUP_RUN_SURGE, travel * 0.008);
            CUES['run-arrive'](brakeIn);
            const run = dock.animate(
                sampled(u => {
                    const t = u * NOOK_SETUP_ARRIVE_RUN;
                    const baseX = enterX + travel * runProgress(u);
                    if (t >= brakeIn) return [baseX, runY];
                    const surgeEnv = 1 - smoothstep(brakeIn - 120, brakeIn, t);
                    return [baseX + surgeEnv * arriveSurge * strideSurge((t - brakeIn) / NOOK_SETUP_STRIDE_MS), runY];
                }, 64),
                { duration: NOOK_SETUP_ARRIVE_RUN, fill: 'forwards' },
            );
            waveAnims = animateTitleWords(titleWave.words, {
                startX: spot.left + spot.width / 2 + enterX,
                travel,
                runProgress,
            });
            Promise.all(waveAnims.map(settled)).then(restore);
            setTimeout(() => CUES['run-brake'](), brakeIn);
            await settled(run);
            await pause(NOOK_SETUP_ARRIVE_SETTLE);
            if (!running) return;

            // The stomp: a look down and deep coil, a high ballistic jump back onto the word, then
            // Nook drives the word down a line and rides it as it squashes under the blow and recovers.
            const stomp = NOOK_SETUP_STOMP;
            const stompEnd = stomp.impact + stomp.sink + stomp.absorb;
            const air = ballistic(runY, runY, runY - stomp.rise);
            // How the word gives under Nook's feet: [ms after it reaches the line, scaleX, scaleY, lift].
            const give = [[0, 1.08, 0.9, 0], [55, 1.26, 0.64, 0], [155, 0.94, 1.07, -2.5], [240, 1.02, 0.98, 0], [stomp.absorb, 1, 1, 0]];
            // Nook's feet sit `feet` px below the word's top, so they sink with the squashed letters.
            const dip = (sy, lift) => (1 - sy) * (start.height - feet) + lift;
            const flight = sampled(u => [overX, air(u)], 14)
                .map(frame => ({ ...frame, offset: (stomp.takeoff + frame.offset * (stomp.impact - stomp.takeoff)) / stompEnd }));
            // From the impact Nook drives the word down, speeding up, as the word does (below).
            flight.at(-1).easing = 'cubic-bezier(0.55, 0, 1, 0.45)';
            CUES['title-stomp']();
            dock.animate([
                { transform: shift(overX, runY), offset: 0 },
                ...flight,
                ...give.map(([ms, , sy, lift]) => ({
                    transform: shift(overX, landY + dip(sy, lift)), offset: (stomp.impact + stomp.sink + ms) / stompEnd, easing: 'ease-in-out',
                })),
            ], { duration: stompEnd, fill: 'forwards' });
            await pause(stomp.impact);
            if (!running) return;
            restore();
            // The impact wraps the title. The word is held where it was, then pushed down the line.
            shell.classList.remove('is-title-whole');
            const wrapped = rectOf(word);
            const dx = start.left - wrapped.left;
            const total = stomp.sink + stomp.absorb;
            word.animate([
                { ...wordAt(dx, start.top - wrapped.top), offset: 0, easing: 'cubic-bezier(0.55, 0, 1, 0.45)' },
                ...give.map(([ms, sx, sy, lift]) => ({ ...wordAt(dx, lift, 0, 0, sx, sy), offset: (stomp.sink + ms) / total, easing: 'ease-in-out' })),
            ], { duration: total, fill: 'forwards' });
            await pause(NOOK_SETUP_KICK.at - stomp.impact);
            if (!running) return;

            // The kick: a hop off the word up into Nook's spot, an arc under gravity peaking clearly
            // above both the word and the spot, followed by a subtle shift into the back-kick so the
            // heel connects cleanly with the word's edge before settling back to 0.
            const kick = NOOK_SETUP_KICK;
            const hop = ballistic(landY, 0, Math.min(landY, 0) - kick.peak);
            const kickEnd = kick.hit + 325;
            const hopFrames = sampled(u => [overX * (1 - u), hop(u)], 14)
                .map(frame => ({ ...frame, offset: (kick.hopFrom + frame.offset * (kick.hopTo - kick.hopFrom)) / kickEnd }));
            hopFrames.at(-1).easing = 'ease-out';
            CUES['title-kick']();
            dock.animate([
                { transform: shift(overX, landY), offset: 0 },
                ...hopFrames,
                { transform: shift(1.5, 0), offset: (kick.hopTo + 55) / kickEnd, easing: 'ease-in-out' },
                { transform: shift(4, 0), offset: (kick.hit - 75) / kickEnd, easing: 'cubic-bezier(0.55, 0, 0.88, 0.3)' },
                { transform: shift(-6, 0), offset: kick.hit / kickEnd, easing: 'ease-out' },
                { transform: shift(-5, 0), offset: (kick.hit + 75) / kickEnd, easing: 'ease-in-out' },
                { transform: shift(0, 0), offset: 1 },
            ], { duration: kickEnd, fill: 'forwards' });
            await pause(kick.hit);
            if (!running) return;
            await settled(word.animate(kickedWord(dx, wrapped.width), { duration: NOOK_SETUP_WORD.end, fill: 'forwards' }));
        } finally {
            restore();
        }
    }

    // The word's flight after the heel connects, with some weight to it. The kick lands on its
    // trailing edge, so it compresses against its leading one; the push, above the friction at its
    // base, tips it onto its leading corner for the slide, which friction slows evenly. When it
    // stops the tipping force goes, so it falls back flat, rocks onto its trailing corner and settles.
    function kickedWord(dx, width) {
        const t = NOOK_SETUP_WORD;
        const lead = -width / 2;
        const trail = width / 2;
        const squash = 0.84;
        const from = dx - (width / 2) * (1 - squash);
        const frames = [];
        const at = (ms, frame, easing = 'linear') => frames.push({ ...frame, offset: ms / t.end, easing });
        at(0, wordAt(dx, 0, 0, lead));
        at(t.squash, wordAt(from, 0, 0, lead, squash, 1.10));
        for (let i = 0; i <= 14; i++) {
            const u = i / 14;
            const launch = Math.min(1, u / 0.25);
            const stretch = 1 + 0.08 * Math.sin(Math.PI * launch);
            const tip = -(4.2 + 4.3 * Math.exp(-6 * u)) * Math.min(1, u / 0.06);
            at(t.slideFrom + u * (t.slideTo - t.slideFrom),
                wordAt(from * (1 - u) ** 2, -5 * Math.sin(Math.PI * launch) * (launch < 1), tip, lead, stretch, 2 - stretch));
        }
        const rock = (t.end - t.slideTo) / 5;
        frames.at(-1).easing = 'ease-in';
        at(t.slideTo + rock, wordAt(0, 0, 0, lead));
        at(t.slideTo + rock + 1, wordAt(0, 0, 0, trail), 'ease-out');
        at(t.slideTo + rock * 2, wordAt(0, 0, 2.8, trail), 'ease-in');
        at(t.slideTo + rock * 3, wordAt(0, 0, 0, trail));
        at(t.slideTo + rock * 3 + 1, wordAt(0, 0, 0, lead), 'ease-out');
        at(t.slideTo + rock * 4, wordAt(0, 0, -0.7, lead), 'ease-in-out');
        at(t.end, wordAt(0, 0, 0, lead));
        return frames;
    }

    async function load() {
        try {
            await nookSetupLoadScripts();
        } catch (error) {
            console.warn(error.message);
            return false;
        }
        if (!reducedMotion) {
            reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)');
            reducedMotion?.addEventListener?.('change', () => { if (running) wake(); });
        }
        if (!player) {
            player = window.NookPlayer.create({ rig: window.NookRig, anims: window.NOOK_ANIMS, clips: { ...window.NookPlayer.CLIPS, ...NOOK_SETUP_CLIPS } });
            pending.splice(0).forEach(([name, detail]) => CUES[name]?.(detail));
        }
        return true;
    }

    return {
        // The dialog's markup exists whenever setup status is loaded, open or not, so the
        // animations load only once the dialog is actually shown.
        mount(element, open) {
            const keepRunning = running && open;
            if (!keepRunning) stopLoop();
            svgEl = element;
            svgEl.replaceChildren?.();
            renderer = null;
            svgEl.parentElement?.classList.remove('is-unframed');
            ensureMobileQuery();
            if (keepRunning) {
                renderFrame(now());
                wake();
            } else {
                this.setActive(open);
            }
        },

        mountDesktop(element, open) {
            desktopSvgEl = element;
            desktopSvgEl.replaceChildren?.();
            desktopRenderer = null;
            ensureMobileQuery();
            if (running && open) {
                renderFrame(now());
                wake();
            } else {
                this.setActive(open);
            }
        },

        async setActive(active) {
            desiredActive = Boolean(active);
            ensureMobileQuery();
            if (!desiredActive) {
                stopLoop();
                return;
            }
            if (!(svgEl || desktopSvgEl) || !await load() || !desiredActive || running) return;
            running = true;
            startThemeObserver();
            if (isDesktopRequired() && state.ambient !== 'setup-desktop') {
                ambient('setup-desktop', { from: 'start', blend: 0 });
            }
            renderFrame(now());
            if (!player.isIdle()) wake();
            else if (!state.ambient && !state.reacting) scheduleIdle();
        },

        cue(name, detail) {
            if (!player) {
                // Cues that arrive while the animations load still play once they're in.
                if (name === 'open' || name === 'complete') pending.push([name, detail]);
                return;
            }
            CUES[name]?.(detail);
        },

        // Plays a cue whose reaction the caller waits for (Finish waits for the padlock). Resolves
        // at once when Nook isn't animating, and after `limit` ms whatever happens, so a reaction
        // cut short by another can never hold up Setup.
        wait(name, limit = 3600) {
            return new Promise(resolve => {
                if (!player || !running || reducedMotion?.matches) {
                    resolve();
                    return;
                }
                const timer = setTimeout(resolve, limit);
                CUES[name]?.(() => { clearTimeout(timer); resolve(); });
            });
        },

        // Nook runs off the right edge of the dialog, then the first step opens (openStep) and
        // Nook comes back. Without the animations, or with reduced motion, the step just opens.
        leaveWelcome(openStep) {
            const dock = svgEl?.parentElement;
            const shell = dock?.closest('.setup-modal-shell');
            if (!player || !running || reducedMotion?.matches || !dock?.animate || !shell) {
                openStep();
                return;
            }
            leaveWelcome(dock, shell, openStep).catch(error => console.warn(error));
        },

        // For the mock panel's readout.
        describe() {
            if (!player) return 'loading';
            const voices = player.state(now());
            const top = voices[voices.length - 1];
            return top ? `${top.id}${top.loop ? ' (loop)' : ''}` : 'neutral';
        },
    };
})();

function nookSetupCue(name, detail) {
    nookSetup.cue(name, detail);
}

function nookSetupWait(name) {
    return nookSetup.wait(name);
}

function nookSetupLeaveWelcome(openStep) {
    nookSetup.leaveWelcome(openStep);
}

// Nook covers its eye while a secret is typed, and looks away when it's shown in clear text.
// `mismatch`: the password fields disagree, for the head-shake when focus leaves them.
function nookSetupSecretMood(event, mismatch = false) {
    const box = event.currentTarget;
    // Wait a tick: a show/hide button flips the input's type after the click that reaches here.
    setTimeout(() => {
        // A field's show/hide button takes focus when clicked; it still counts as that field.
        const focused = document.activeElement;
        const field = focused?.closest?.('.nook-field')?.querySelector('input[data-nook-secret]');
        if (!field || !box?.contains(field)) {
            nookSetupCue('secret-left', mismatch);
            return;
        }
        nookSetupCue(field.type === 'password' ? 'secret-hidden' : 'secret-shown');
    }, 30);
}

function nookSetupWatch(dialog) {
    dialog.$watch('showSetupModal', open => {
        nookSetup.setActive(open);
        if (open && !dialog.setupCompletionVisible) nookSetupCue('open');
    });
    // A required Setup can already be open by the time the dialog starts watching.
    if (dialog.showSetupModal && !dialog.setupCompletionVisible) nookSetupCue('open');
    dialog.$watch('setupFlowStep', () => nookSetupCue('step'));
    dialog.$watch('setupUploading', uploading => {
        if (uploading) nookSetupCue('upload-start');
        else if (dialog.setupArchiveError) nookSetupCue('upload-failed');
        else if (dialog.setupData?.archive?.uploaded) nookSetupCue('upload-done');
        else nookSetupCue('upload-cancel');
    });
    dialog.$watch('setupStartingImport', starting => {
        if (starting) nookSetupCue('import-starting');
        else if (dialog.setupArchiveError) nookSetupCue('import-failed');
    });
    dialog.$watch('setupHelpOpen', open => nookSetupCue(open ? 'help-open' : 'help-close'));
    dialog.$watch('setupSavingAuth', saving => { if (saving) nookSetupCue('auth-testing'); });
    dialog.$watch('setupAuthResult', result => {
        if (!result) return;
        if (result.success) nookSetupCue('auth-ok');
        else nookSetupCue(/reach/i.test(result.message) ? 'auth-offline' : 'auth-rejected');
    });
    dialog.$watch('setupFinishing', finishing => {
        if (finishing) nookSetupCue('finishing');
        else if (!dialog.setupCompletionVisible) nookSetupCue('finish-failed');
    });
    dialog.$watch('setupCompletionVisible', visible => {
        if (visible) nookSetupCue('complete', dialog.setupCompletion.stages);
        else nookSetupCue('step');
    });
    dialog.$watch('nookSetupStageKey', () => {
        if (dialog.setupCompletionVisible) nookSetupCue('stages', dialog.setupCompletion.stages);
    });
}

function nookSetupMount(element, open) {
    nookSetup.mount(element, open);
}

function nookSetupMountDesktop(element, open) {
    nookSetup.mountDesktop(element, open);
}
