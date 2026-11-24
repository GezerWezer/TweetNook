/**
 * Nook in the Jobs panel: a small copy of the mascot docked beside the panel's headline that
 * follows the run it shows. While a job runs Nook loops a pose for the step in progress
 * (connecting, catching posts, reading conversations, fetching media...), changes pose as the
 * run moves to the next step, and reacts to how the run ended: a dance for new posts, a stamp
 * when nothing was new, the rejected cookie when X refused the session, and so on.
 *
 * Nook follows state, not clicks: nookSyncPanel() calls nookSyncWatch(this), which turns the
 * activity stream (activity, lastActivity, activityStartPending) into a mood key and cues
 * Nook when it changes. The animations load the first time the panel opens, through the same
 * scripts Setup uses (static/js/nook/, or nook.min.js when bundled).
 */

const NOOK_SYNC_ANIMS = [
    'idle-snappy-blink', 'idle-head-cock', 'idle-curious-scout', 'idle-happy-giggle', 'shy-wave-simple',
    'setup-connect-test', 'syncing-pages-pile', 'syncing-spinner', 'searching-detective', 'searching-detective-trail',
    'searching-detective-closeup',
    'syncing-conveyor-loop', 'syncing-conveyor-loop-snag', 'syncing-conveyor-loop-nolook',
    'syncing-conveyor-reject-swat', 'syncing-conveyor-reject-spit', 'syncing-conveyor',
    'threads-pull', 'threads-pull-twirl', 'threads-pull-untangle', 'threads-pull-wait', 'threads-pull-snap',
    'threads-pull-top', 'threads-pull-twirl-top', 'threads-pull-untangle-top', 'threads-pull-wait-top', 'threads-pull-snap-top',
    'articles-unroll', 'articles-deep-read', 'articles-page-flip', 'articles-rate-limit', 'articles-fail',
    'unfurls-bloom', 'unfurls-redirect', 'unfurls-globe-fetch', 'unfurls-wait', 'unfurls-dead-link',
    'thinking-puzzle', 'importing-sort', 'grumpy-taptap', 'setup-skip-archive',
    'celebrating-groove', 'celebrating-proud', 'syncing-stamped', 'confused-question', 'sad-lonely',
    'setup-cookies-rejected', 'setup-connect-offline', 'error-bonk', 'error-flatline',
];
const NOOK_SYNC_FILES = { 'setup-cookies-rejected': 'setup-auth-rejected' };
const NOOK_SYNC_IDLE = ['idle-snappy-blink', 'idle-head-cock', 'idle-curious-scout', 'idle-happy-giggle', 'idle-snappy-blink'];
// The loop for each kind of step. Keys match the pipeline's step keys; a prefix ends in ':'.
const NOOK_SYNC_STEP_LOOP = {
    'archive-auth': 'setup-connect-test', 'preflight:': 'setup-connect-test',
    'sync:': 'syncing-pages-pile',
    'check:': 'searching-detective',
    resurrection: 'searching-detective-trail',
    threads: 'threads-pull', articles: 'articles-unroll',
    urls: 'unfurls-bloom',
    media: 'syncing-conveyor-loop',
    tagging: 'thinking-puzzle',
    'archive-enrich': 'syncing-conveyor-loop',
    import: 'importing-sort',
};
// Steps with a family of loops that share one seam pose, paced by the step's own progress: each
// item the step finishes earns one work loop (the next of NookPlayer.CLIPS[id].variants, shuffled,
// or the fail loop if the step's failure count rose), and Nook plays the family's wait loop while
// nothing new has finished, through a cooldown, and while the step is still finding its items.
// There is no backlog: a work loop stands for everything finished since the last one. Loops
// speed up or slow down a little to land their seam on the next item (nookSyncPace).
// Other steps foot-tap through a cooldown and don't show failures until the run ends.
// top: the family has companion tiles (id + '-top'), a queue of posts drawn above Nook that the
// thread hangs from. A second player runs them in lockstep with the same choice at each seam.
// fail: one loop, or several taken in turn.
// burst: the family has no loop for a cooldown (its wait loop still shows work arriving), so a
// cooldown plays this once, from the next seam through its ending, and Nook foot-taps after it.
// belt: motion carries across the seams, so a loop keeps the speed the last one ended on and
// eases from there instead of jumping, and seams crossfade over this long (ms), since some of
// the loops change expression sharply just after the seam.
// failAfter, failGap: a failure's fail loop starts at the failAfter-th seam after it at the
// earliest (1 is the next seam), and fail loops start at least failGap seams apart, so a step
// where failures are common keeps working between them.
const NOOK_SYNC_FAMILY = {
    'threads-pull': { wait: 'threads-pull-wait', fail: 'threads-pull-snap', top: true },
    'articles-unroll': { wait: 'articles-rate-limit', fail: 'articles-fail' },
    'unfurls-bloom': { wait: 'unfurls-wait', fail: 'unfurls-dead-link' },
    // The belt never stops, so its steady loop stands in for waiting: items keep coming and Nook
    // keeps tossing them in, faster while finished items are ready.
    'syncing-conveyor-loop': {
        wait: 'syncing-conveyor-loop',
        fail: ['syncing-conveyor-reject-swat', 'syncing-conveyor-reject-spit'],
        burst: 'syncing-conveyor',
        belt: 180,
        failAfter: 2,
        failGap: 3,
    },
};
// Every conveyor clip's id starts with this.
const NOOK_SYNC_CONVEYOR = 'syncing-conveyor';
// The item on the conveyor for each step that uses it (colors.icon); it stays the same for the
// whole step, since every conveyor clip draws the same icon across its seams.
const NOOK_SYNC_ICON = { media: 'photo', 'archive-enrich': 'post' };
// The collection steps (Likes, Bookmarks, your Tweets) share one live pile: each saved page drops
// one page onto Nook's brow, plus one for each new post it brought, and Nook taps them away. The
// pile carries over from one collection to the next, and a step that follows waits for it to
// empty, so the filing fills the time before that step's first item.
const NOOK_SYNC_PILE = 'syncing-pages-pile';
// How much faster the pile files once whatever follows it has something to show.
const NOOK_SYNC_PILE_HURRY = 2;
// How each ending looks. 'sulk' holds the frown for a moment, then shrugs it off.
const NOOK_SYNC_ENDING = {
    new: 'celebrating-groove', nothing: 'syncing-stamped', checked: 'celebrating-proud',
    issues: 'confused-question', auth: 'setup-cookies-rejected', offline: 'setup-connect-offline',
    ratelimit: 'grumpy-taptap', failed: 'error-bonk', interrupted: 'error-flatline', stopped: 'sulk',
};
// Same sulk range as Setup's: the frown's deepest part, swayed gently.
const NOOK_SYNC_CLIPS = { 'setup-skip-archive': { loop: [1480, 2020], mode: 'pingpong' } };
const NOOK_SYNC_SULK = 1800;
// How recent a run's end must be for Nook to react to it (s), so the panel opened just after a run
// still gets its reaction, but an old result, or one loaded with the page, only gets a greeting.
const NOOK_SYNC_RECENT = 120;
// Room above Nook's 32-unit frame for props that leave it (thrown posts, popped icons) and for
// the bottom of the thread queue's tile, whose posts sit 0.7 to 11.3 units above the frame.
const NOOK_SYNC_SKY = 20;
// The panel shows no tile, so Nook draws this far past its sides too (header.css sizes the SVG).
const NOOK_SYNC_SIDE = 6;
// Posts the thread queue shows before a step knows how many conversations it has.
const NOOK_SYNC_QUEUE = 3;
// How far a loop may be slowed or sped up to land its seam on the next item, and how much a
// wait loop may hurry to its seam once an item is ready.
const NOOK_SYNC_PACE = [0.75, 1.5];
const NOOK_SYNC_HURRY = 2.5;
// How long after an item is due a wait loop's seam should come (ms). An update reaches the page
// a little after the item finishes; a seam that came first would start another wait.
const NOOK_SYNC_LATE = 300;
// How often Nook rechecks its pace between progress updates (ms), so an item that runs late
// slows the loop that is waiting for it.
const NOOK_SYNC_PACE_EVERY = 250;
// The most a work loop's speed changes per recheck, so a correction reads as easing rather than a
// lurch (0.75 to 1.5 takes about a second). Only a wait loop's hurry changes at once.
const NOOK_SYNC_PACE_STEP = 0.2;
// When the step changes or the run ends, the loop on screen plays out its lap and its ending
// first if that fits in this long (ms), hurrying the lap up to NOOK_SYNC_FINISH_HURRY; otherwise
// the next animation cuts in, so Nook never lags far behind the run.
const NOOK_SYNC_FINISH = 2500;
const NOOK_SYNC_FINISH_HURRY = 2;

// The speed for the rest of a family loop. seamIn: loop time to its seam (ms at speed 1); ready:
// an item has finished that no loop has shown yet; due: ms until the next item is expected (null
// with no estimate yet, 0 or less once it is overdue); wait: the loop is a wait loop, and cycle
// its length (ms at speed 1); perItem: ms per item, once the step has been timed.
// A ready item hurries the loop to its seam, and so does a step that finishes two or more items
// per loop: one is always ready by the seam, though between updates (about one a second) the next
// item can look overdue. Otherwise a work loop aims its seam at the next
// item: within NOOK_SYNC_PACE it stretches or squeezes to meet it, a longer gap plays at normal
// speed and waits after, and an overdue item gets the slowest speed to give it time to land.
// A wait loop repeats, so it aims whichever of its coming seams needs the least change of speed
// at just after the item should arrive, and the work loop starts as the update lands.
function nookSyncPace({ seamIn, ready, due, wait, cycle, perItem = null }) {
    const [slow, fast] = NOOK_SYNC_PACE;
    if (ready) return wait ? NOOK_SYNC_HURRY : fast;
    if (!wait && perItem > 0 && cycle > 0 && perItem * 2 <= cycle) return fast;
    if (due == null || !(seamIn > 0)) return 1;
    if (wait) {
        const aim = due + NOOK_SYNC_LATE;
        if (!(cycle > 0) || aim <= 0) return 1;
        if (seamIn / aim > fast) return fast;
        const laps = Math.max(0, (aim - seamIn) / cycle);
        const rates = [Math.floor(laps), Math.ceil(laps)].map(k => (seamIn + k * cycle) / aim).filter(rate => rate >= slow && rate <= fast);
        return rates.length ? rates.reduce((a, b) => (Math.abs(b - 1) < Math.abs(a - 1) ? b : a)) : 1;
    }
    if (due <= 0) return slow;
    const rate = seamIn / due;
    if (rate > fast) return fast;
    return rate < slow ? 1 : rate;
}

function nookSyncLoadScripts() {
    if (document.querySelector('meta[name="nook-bundle"]')) return nookSetupLoadScripts();
    const base = ['rig', 'player', 'svg'].filter(name => !{ rig: window.NookRig, player: window.NookPlayer, svg: window.NookSvg }[name]);
    const anims = NOOK_SYNC_ANIMS.filter(id => !window.NOOK_ANIMS?.[id]).map(id => `anims/${NOOK_SYNC_FILES[id] || id}`);
    const load = src => new Promise((resolve, reject) => {
        const script = document.createElement('script');
        script.src = `/static/js/nook/${src}.js`;
        script.onload = resolve;
        script.onerror = () => reject(new Error(`Nook could not load ${src}`));
        document.head.appendChild(script);
    });
    // The animations register through the rig's globals, so the rig goes first.
    return Promise.all(base.map(load)).then(() => Promise.all(anims.map(load)));
}

// What a finished run comes to, for Nook's reaction and the mock panel's readout.
function nookSyncOutcome(run) {
    if (!run) return 'never';
    if (run.stopped) return 'stopped';
    const steps = run.steps || [];
    const text = [run.summary, ...steps.map(step => step.reason)].filter(Boolean).join(' ');
    if (run.success === false) {
        if (/rejected the current session|cookie|auth/i.test(text)) return 'auth';
        if (/rate limit/i.test(text)) return 'ratelimit';
        if (/connect|reach|timed? ?out|network|offline|dns/i.test(text)) return 'offline';
        return 'failed';
    }
    if (run.success !== true) return 'interrupted';
    if (steps.some(step => step.state === 'failed') || (run.issues || []).some(issue => issue.level === 'error')) return 'issues';
    const added = steps.filter(step => step.key?.startsWith('sync:')).reduce((sum, step) => sum + (Number(step.metrics?.new_tweets) || 0), 0);
    if (added) return 'new';
    return /\bcheck\b/.test(run.title || '') ? 'checked' : 'nothing';
}

// A run ended between two moods: the run changed, or the one that was running stopped. Starting
// a run that never began (the request failed) returns to the same old result. A run the app marks
// interrupted has no end time; it counts as just ended.
function nookSyncEnded(was, mood) {
    return Boolean(was && mood.phase === 'idle' && mood.run && (was.run !== mood.run || was.phase === 'running') && nookSyncRecent(mood));
}

function nookSyncRecent(mood) {
    return !mood.endedAt || Date.now() / 1000 - mood.endedAt < NOOK_SYNC_RECENT;
}

function nookSyncLoopFor(stepKey) {
    if (!stepKey) return 'syncing-spinner';
    const prefix = Object.keys(NOOK_SYNC_STEP_LOOP).find(key => key.endsWith(':') && stepKey.startsWith(key));
    return NOOK_SYNC_STEP_LOOP[stepKey] || NOOK_SYNC_STEP_LOOP[prefix] || 'syncing-spinner';
}

function nookSyncCooldownKey(mood) {
    return `${mood?.run || ''}|${mood?.step || ''}`;
}

// The loop a running step wants. Through a cooldown a family keeps its own loops (its wait loop
// is made for it), except one with a burst once the burst has played (burstFor, see
// nookSyncCooldownKey); everything else foot-taps.
function nookSyncMoodLoop(mood, burstFor) {
    const loop = nookSyncLoopFor(mood?.step);
    if (!mood?.waiting) return loop;
    const def = NOOK_SYNC_FAMILY[loop];
    return def && !(def.burst && burstFor === nookSyncCooldownKey(mood)) ? loop : 'grumpy-taptap';
}

const nookSync = (() => {
    let player = null;
    // The thread queue's tile above Nook, drawn into topLayer by its own player.
    let topPlayer = null;
    let topLayer = null;
    let topMarkup = '';
    let svgEl = null;
    let renderer = null;
    let running = false;
    let wanted = false;
    let rafId = 0;
    let idleTimer = 0;
    let reducedTimer = 0;
    let sulkTimer = 0;
    let colors = null;
    let reducedMotion = null;
    let pendingMood = null;
    // The run whose ending Nook last played, so reopening the panel doesn't play it again.
    let reactedRun = null;
    // ambient: the loop held while work runs (null is idle). reacting: a one-shot is playing;
    // fidget: that one-shot is only an idle fidget, which anything may interrupt.
    // next: the loop that the step in progress wants, for a handover that waits on a reaction.
    const state = { ambient: null, reacting: false, fidget: false, mood: null, next: null };
    // The active step's failure count when Nook last saw it, so only a rise plays the fail beat.
    let failSeen = { step: '', count: 0 };
    // The family loop on screen: its definition, the shuffled work variants still to come, a fail
    // beat waiting for the next work loop, the step's finished items (latest) and how many of them
    // loops have shown (played), when the last ones finished and the estimated time per item, the
    // posts left in the queue above Nook (held for a whole loop, so the queue moves only at seams),
    // and the top tile chosen for the next loop.
    let fam = null;
    // The family's colour options (the queue's count, the conveyor's icon) while a family loop
    // plays out its ending after Nook has left the family.
    let heldColors = null;
    // The run and step whose cooldown has had its burst, so the rest of that cooldown foot-taps.
    let burstFor = '';
    let lastPace = 0;
    // The live pile (the clip's controller), pages counted but not yet dropped (they wait for the
    // clip's lead-in), its clock, the hand-over waiting for it to empty, and the run's count
    // already turned into pages.
    let pile = null;
    let pilePending = 0;
    let pileAt = 0;
    let pileDrain = null;
    let pileSeen = { run: null, piled: 0 };
    const now = () => performance.now();

    function readColors() {
        const style = getComputedStyle(svgEl || document.documentElement);
        const read = name => style.getPropertyValue(name).trim();
        // The frame takes the panel's own colour, so Nook sits in it rather than on a tile.
        return { bg: read('--dialog-bg') || read('--bg-primary') || '#000000', text: read('--text-primary') || '#e7e9ea', accent: read('--accent-color') || '#1d9bf0' };
    }

    function render(t) {
        if (!player || !svgEl) return;
        const rig = window.NookRig;
        const c = colors || (colors = readColors());
        // A seam can move the queue on, and the clip below reads the count too, so a frame that
        // crosses one draws again with the new count.
        const queued = fam?.remaining;
        let m = player.frameMix(t, withQueue(c));
        if (fam && fam.remaining !== queued) m = player.frameMix(t, withQueue(c));
        if (reducedMotion?.matches) {
            // A still that reads: each animation's fourth keyframe, swapped as the state changes.
            const anim = window.NOOK_ANIMS[player.current()];
            if (anim) m = window.NookPlayer.captureFrame(anim, anim.keyTimes[3], withQueue(c), rig);
        }
        renderer ||= window.NookSvg.create(svgEl, { rig, sky: NOOK_SYNC_SKY, side: NOOK_SYNC_SIDE, trail: { behind: NOOK_SYNC_SIDE, ahead: NOOK_SYNC_SIDE }, idPrefix: 'nook-sync' });
        // While the queue tile is up it owns the sky: the thread clips cut their half of the
        // thread at the frame's top, where the tile's half takes over. The conveyor clips rely on
        // the frame's sides: items appear just past the right one, and the burst pushes Nook out
        // past the left. They keep that clip while they blend out, too.
        const conveyor = player.state(t).some(voice => voice.id.startsWith(NOOK_SYNC_CONVEYOR));
        renderer.setClip({ top: topPlayer.isIdle() ? NOOK_SYNC_SKY : 0, side: conveyor ? 0 : NOOK_SYNC_SIDE });
        renderer.apply(m, c, false);
        renderTop(t, c);
    }

    function familyColors() {
        if (!fam) return heldColors;
        const extra = {};
        if (fam.def.top) extra.remaining = fam.remaining;
        if (fam.icon) extra.icon = fam.icon;
        return extra;
    }

    function withQueue(c) {
        const extra = familyColors();
        return extra ? { ...c, ...extra } : c;
    }

    // The queue tile is 32 units square and sits on top of Nook's frame; the panel shows its bottom,
    // where the posts are, in the sky above Nook. Transparent, so the panel's colour shows through.
    function renderTop(t, c) {
        if (!topLayer) {
            topLayer = document.createElementNS('http://www.w3.org/2000/svg', 'g');
            topLayer.setAttribute('transform', 'translate(0 -32)');
            svgEl.insertBefore(topLayer, svgEl.firstChild);
            topMarkup = '';
        }
        const tc = { ...c, remaining: familyColors()?.remaining ?? 1, transparent: true };
        let tiles = topPlayer.frameMix(t, tc).opaque;
        if (reducedMotion?.matches) {
            const anim = window.NOOK_ANIMS[topPlayer.current()];
            tiles = anim && !topPlayer.isIdle() ? [[anim.render(anim.keyTimes[3], tc, window.NookRig), 1]] : [];
        }
        const markup = tiles.map(([tile, op]) => {
            const sized = tile.replace('<svg ', '<svg width="32" height="32" ');
            return op >= 0.999 ? sized : `<g opacity="${op.toFixed(3)}">${sized}</g>`;
        }).join('');
        if (markup !== topMarkup) {
            topLayer.innerHTML = markup;
            topMarkup = markup;
        }
    }

    function tick() {
        rafId = 0;
        if (!running) return;
        const t = now();
        // A cooldown's burst has just begun at a seam: it plays through its ending rather than
        // looping, then Nook foot-taps for the rest of the cooldown.
        if (fam?.bursting && player.current() === fam.def.burst) {
            fam.bursting = false;
            state.next = nookSyncMoodLoop(state.mood, burstFor);
            finish(() => { state.ambient = null; ambient(state.next); });
        }
        if (fam && t - lastPace >= NOOK_SYNC_PACE_EVERY) pace();
        stepPile(t);
        render(t);
        if (!reducedMotion?.matches && !(player.isIdle() && topPlayer.isIdle())) rafId = requestAnimationFrame(tick);
        else if (reducedMotion?.matches) wake();
    }

    function wake() {
        if (!running || !player) return;
        if (reducedMotion?.matches) {
            clearTimeout(reducedTimer);
            render(now());
            const rem = player.remainingMs(now());
            if (rem > 0) reducedTimer = setTimeout(() => running && wake(), Math.ceil(rem) + 2);
            return;
        }
        if (!rafId) rafId = requestAnimationFrame(tick);
    }

    function stop() {
        running = false;
        cancelAnimationFrame(rafId);
        rafId = 0;
        clearTimeout(idleTimer);
        clearTimeout(reducedTimer);
    }

    function play(id, opts) {
        clearTimeout(idleTimer);
        player.play(id, opts);
        wake();
    }

    // Start a step's loop. A family loop takes a chooser for its seams, and the queue tile above
    // Nook starts with it on the same clock, so the two cross every seam on the same frame.
    // seen: items the first loop counts as already shown (default: all the step has finished).
    function startLoop(id, { from = 'start', blend = 220, seen } = {}) {
        const def = NOOK_SYNC_FAMILY[id];
        if (!def) {
            leaveFamily();
            // The pile is still up after a hand-over that came back to it; restarting would drop it.
            if (id === NOOK_SYNC_PILE && pileShowing()) return;
            play(id, { now: now(), loop: true, from, blend });
            return;
        }
        // Items finished before Nook got here aren't shown; the first loop waits for the next one.
        const done = seen ?? (state.mood?.done || 0);
        heldColors = null;
        const step = state.mood?.step || '';
        fam = {
            def, base: id, step, icon: def.burst ? NOOK_SYNC_ICON[step] || 'post' : null, bag: [], fails: 0, failPending: false,
            seams: 0, failNotedAt: 0, failedAt: -Infinity,
            working: false, bursting: false, played: done, latest: done, lastAt: null, perItem: null, timed: false, remaining: queueLeft(0), topNext: null,
        };
        const t = now();
        play(def.wait, { now: t, loop: true, from, blend, choose: chooseNext, variantBlend: def.belt || 0 });
        if (def.top) topPlayer.play(`${def.wait}-top`, { now: t, loop: true, from, blend: 0, choose: () => fam?.topNext });
        else releaseTop();
    }

    // Called by the player at each seam of a family loop; the top tile's chooser then returns the
    // same pick. Render draws Nook before the tile, so this always runs first in a frame.
    function chooseNext(current) {
        if (!fam) return current;
        const { def } = fam;
        fam.seams += 1;
        const cooling = state.mood?.phase === 'running' && state.mood.waiting;
        if (cooling && def.burst) {
            burstFor = nookSyncCooldownKey(state.mood);
            fam.bursting = true;
            fam.working = false;
            return { id: def.burst, rate: 1 };
        }
        const work = !cooling && fam.latest > fam.played;
        let next;
        if (!work) next = def.wait;
        else if (fam.failPending && fam.seams - fam.failNotedAt >= (def.failAfter || 0) && fam.seams - fam.failedAt >= (def.failGap || 0)) {
            fam.failPending = false;
            fam.failedAt = fam.seams;
            next = Array.isArray(def.fail) ? def.fail[fam.fails++ % def.fail.length] : def.fail;
        } else {
            if (!fam.bag.length) {
                const work = window.NookPlayer.CLIPS[fam.base]?.variants || [fam.base];
                fam.bag = work.map(id => [Math.random(), id]).sort((a, b) => a[0] - b[0]).map(([, id]) => id);
                // A fresh shuffle doesn't start with the loop that just played.
                if (fam.bag.length > 1 && fam.bag[0] === current) fam.bag.push(fam.bag.shift());
            }
            next = fam.bag.shift();
        }
        if (work) fam.played = fam.latest;
        fam.working = work;
        // A work loop shows the post just finished on top of those still to go; it slides off at
        // the loop's end, so a wait shows only those still to go.
        fam.remaining = queueLeft(work ? 1 : 0);
        const loop = player.loopFor(next)?.loop;
        const cycle = loop ? loop[1] - loop[0] : 0;
        const carried = def.belt ? player.state(now()).at(-1)?.rate : null;
        const rate = cooling ? 1 : carried || nookSyncPace({ seamIn: cycle, ready: false, due: dueIn(now()), wait: !work, cycle, perItem: fam.perItem });
        fam.topNext = { id: `${next}-top`, rate };
        return { id: next, rate };
    }

    // Posts in the queue: those the step has yet to finish, plus `extra`; never empty while the
    // loop runs.
    function queueLeft(extra) {
        const left = state.mood?.left;
        return left == null ? NOOK_SYNC_QUEUE : Math.max(1, left + extra);
    }

    // When the next item is expected, in ms from now, once two have finished to time it by.
    function dueIn(t) {
        return fam?.perItem && fam.lastAt != null ? fam.lastAt + fam.perItem - t : null;
    }

    // Progress arrives with each status update, which can carry several items at once. An item
    // is timed from when the step finished it, not when the update reached the page.
    function noteProgress(mood, failedMore) {
        if (!fam) return;
        const t = Math.max(fam.lastAt ?? -Infinity, now() - (mood.age || 0));
        if (mood.done > fam.latest) {
            if (fam.lastAt != null) {
                const each = (t - fam.lastAt) / (mood.done - fam.latest);
                fam.perItem = fam.timed ? fam.perItem * 0.6 + each * 0.4 : each;
                fam.timed = true;
            }
            fam.lastAt = t;
            fam.latest = mood.done;
        }
        // Until two items have been timed here, the step's own rate gives a first estimate. The
        // first measured gap replaces it: the rate counts from the step's start, setup included.
        if (!fam.timed && mood.rate > 0) fam.perItem = 1000 / mood.rate;
        if (failedMore && !mood.waiting && !fam.failPending) {
            fam.failPending = true;
            fam.failNotedAt = fam.seams;
        }
        pace();
    }

    // Set the speed of the loop on screen, and of the queue tile with it so they stay in step.
    function pace() {
        if (!fam || !player) return;
        const t = now();
        lastPace = t;
        const top = player.state(t).at(-1);
        if (!top?.loop || top.seamIn == null) return;
        const cooling = state.mood?.phase === 'running' && state.mood.waiting;
        if (fam.bursting || top.id === fam.def.burst) return;
        const wait = !fam.working;
        const ready = fam.latest > fam.played;
        const loop = player.loopFor(top.id)?.loop;
        const paced = cooling ? 1 : nookSyncPace({ seamIn: top.seamIn, ready, due: dueIn(t), wait, cycle: loop ? loop[1] - loop[0] : 0, perItem: fam.perItem });
        // A wait loop's hurry would run a belt faster than any work loop does.
        const target = fam.def.belt ? Math.min(paced, NOOK_SYNC_PACE[1]) : paced;
        // A belt keeps moving, so its speed always eases, even for a wait loop's hurry.
        const rate = wait && ready && !fam.def.belt ? target : top.rate + Math.max(-NOOK_SYNC_PACE_STEP, Math.min(NOOK_SYNC_PACE_STEP, target - top.rate));
        if (Math.abs(rate - top.rate) < 0.02) return;
        player.setRate(rate, { now: t });
        if (fam.def.top) topPlayer.setRate(rate, { now: t });
    }

    // The queue tile plays its ending (the posts slide off) whenever Nook leaves the family loop.
    // When Nook plays out its own lap (release), the tile plays out the same lap in step with it;
    // otherwise it skips to the ending, which would leave the posts up over the next animation.
    function releaseTop(release) {
        const tile = topPlayer?.state(now()).at(-1);
        if (tile?.loop) {
            if (release) topPlayer.release({ hurry: release.hurry, now: now() });
            else topPlayer.play(tile.id, { now: now(), from: 'done', blend: 120 });
            wake();
        }
    }

    function leaveFamily(release) {
        heldColors = release ? familyColors() : null;
        fam = null;
        releaseTop(release);
    }

    // The pile clip as the player sees it: its own lead-in and ending, and the live pile between.
    function livePile() {
        const anim = window.NOOK_ANIMS[NOOK_SYNC_PILE];
        const [a, b] = anim.loop;
        return { ...anim, render: (t, c, rig) => (t >= a && t < b ? pile.render(c, rig) : anim.render(t, c, rig)) };
    }

    function pileShowing() {
        const top = player?.state(now()).at(-1);
        return Boolean(top?.loop && top.id === NOOK_SYNC_PILE);
    }

    function pileBusy() {
        if (!pile) return false;
        const { inPile, tucking } = pile.getState();
        return pilePending > 0 || inPile > 0 || tucking > 0;
    }

    function clearPile() {
        pilePending = 0;
        pile?.reset();
        pileDrain = null;
    }

    // Turn the run's collection counts into pages. The count covers finished collections too, so a
    // collection over between two status updates still adds its pages, which then fill the next
    // step's wait. A run Nook saw start counts from nothing; one already under way when the panel
    // opened counts from what it had.
    function notePages(mood, was) {
        if (pileSeen.run !== mood.run) pileSeen = { run: mood.run, piled: was?.phase === 'starting' ? 0 : mood.piled };
        const more = mood.piled - pileSeen.piled;
        if (more <= 0) return;
        pileSeen.piled = mood.piled;
        // Under reduced motion the pile never runs, so pages would only pile up in the still.
        if (!reducedMotion?.matches) pilePending += more;
    }

    // Run the pile while its clip is past the lead-in, and hand over once a drain empties it.
    function stepPile(t) {
        const dt = t - pileAt;
        pileAt = t;
        const top = player.state(t).at(-1);
        if (!pile || top?.id !== NOOK_SYNC_PILE || !top.loop || top.t < top.loop[0]) return;
        if (pilePending) {
            pile.addPages(pilePending);
            pilePending = 0;
        }
        // A step with nothing finished yet can wait; an ending or a finished item hurries the pile.
        const hurry = pileDrain && !(state.mood?.phase === 'running' && !(state.mood.done > 0));
        pile.step(dt * (hurry ? NOOK_SYNC_PILE_HURRY : 1));
        if (pileDrain && !pileBusy()) {
            const { after } = pileDrain;
            pileDrain = null;
            state.reacting = false;
            after();
        }
    }

    // File the rest of the pile, then call after. It counts as a reaction, so a step change on the
    // way only updates where the hand-over goes.
    function drainPile(after) {
        leaveFamily();
        state.reacting = true;
        state.fidget = false;
        clearTimeout(idleTimer);
        if (reducedMotion?.matches) {
            clearPile();
            state.reacting = false;
            after();
            return;
        }
        pileDrain = { after };
        if (!pileShowing()) play(NOOK_SYNC_PILE, { now: now(), loop: true, from: 'start', blend: 220 });
        wake();
    }

    // Fidgets come at uneven gaps: usually a few seconds, now and then a longer still spell.
    function scheduleIdle(min = 2600, spread = 2600) {
        clearTimeout(idleTimer);
        const pauseMs = Math.random() < 0.25 ? 2 + Math.random() * 2 : 1;
        idleTimer = setTimeout(() => {
            if (!running || state.ambient || state.reacting) return;
            react(NOOK_SYNC_IDLE[Math.floor(Math.random() * NOOK_SYNC_IDLE.length)], { from: 'start' });
            state.fidget = true;
        }, (min + Math.random() * spread) * pauseMs);
    }

    function resume() {
        // One-shots end at rest, so a loop restarts from its own lead-in.
        if (state.ambient) startLoop(state.ambient, { blend: 200 });
        else scheduleIdle(2000, 2600);
    }

    function react(id, { from = 'match', blend, after } = {}) {
        leaveFamily();
        clearPile();
        state.reacting = true;
        state.fidget = false;
        play(id, { now: now(), from, blend, onEnd: () => { state.reacting = false; after ? after() : resume(); } });
    }

    function ambient(id, { from = 'start', blend = 220, seen } = {}) {
        if (id && state.ambient === id && !state.reacting) return;
        // Leaving the pile files it first. The next step may have finished items meanwhile; its
        // first loop shows them.
        if (id !== NOOK_SYNC_PILE && pileBusy()) {
            state.ambient = id;
            drainPile(() => { const next = state.ambient; state.ambient = null; ambient(next, { seen: 0 }); });
            return;
        }
        state.ambient = id;
        state.reacting = false;
        if (!id) {
            leaveFamily();
            // The blink's opening is a rest pose, so this eases whatever is on screen to neutral.
            play('idle-snappy-blink', { now: now(), from: 'match', blend: 240 });
            scheduleIdle();
            return;
        }
        startLoop(id, { from, blend, seen });
    }

    // End the current loop by playing through its ending (the connection test's tick). `release`
    // can hurry the rest of the lap and end early at a mark (see player.release).
    function finish(after, release = {}) {
        const top = player.state(now()).at(-1);
        state.ambient = null;
        leaveFamily(top?.loop && top.id !== NOOK_SYNC_PILE ? release : undefined);
        if (!top?.loop) { after ? after() : resume(); return; }
        if (top.id === NOOK_SYNC_PILE && pileBusy()) { drainPile(() => finish(after, release)); return; }
        state.reacting = true;
        clearTimeout(idleTimer);
        const onEnd = () => { state.reacting = false; after ? after() : resume(); };
        // The pile has nothing to finish once it is empty, so it goes straight to its ending.
        if (top.id === NOOK_SYNC_PILE) play(NOOK_SYNC_PILE, { now: now(), from: 'done', blend: 160, onEnd });
        else player.release({ ...release, now: now(), onEnd });
        wake();
    }

    // How the loop on screen can play out its lap and ending within NOOK_SYNC_FINISH: release
    // options for finish, or null when it would take too long. The pile drains instead, and a
    // pingpong loop has no lap end to play to.
    function finishPlan(top) {
        if (!top?.loop || top.mode !== 'wrap' || top.id === NOOK_SYNC_PILE) return null;
        const anim = window.NOOK_ANIMS[top.id];
        const lapLeft = Math.max(0, top.loop[1] - top.t);
        const room = NOOK_SYNC_FINISH - (anim.duration - top.loop[1]);
        if (room <= 0) return null;
        const rate = top.rate || 1;
        if (lapLeft / rate <= room) return {};
        const hurry = lapLeft / room;
        return hurry <= NOOK_SYNC_FINISH_HURRY ? { hurry } : null;
    }

    // Leave the loop Nook holds by playing it out, then call after, when there is time for it.
    // Returns false (and does nothing) when the next animation should cut in now.
    function playOut(after) {
        if (reducedMotion?.matches || state.reacting || !state.ambient) return false;
        const plan = finishPlan(player.state(now()).at(-1));
        if (!plan) return false;
        finish(after, plan);
        return true;
    }

    function ending(outcome, run) {
        reactedRun = run;
        clearTimeout(sulkTimer);
        const id = NOOK_SYNC_ENDING[outcome];
        if (!id) { ambient(null); return; }
        if (id === 'sulk') {
            const sulk = () => {
                ambient('setup-skip-archive');
                sulkTimer = setTimeout(() => { if (state.ambient === 'setup-skip-archive') finish(); }, NOOK_SYNC_SULK);
            };
            if (!playOut(sulk)) sulk();
            return;
        }
        // Leaving a connection loop plays its tick first, unless the run ended on a refusal.
        const top = player.state(now()).at(-1);
        const tick = top?.loop && top.id === 'setup-connect-test' && ['new', 'nothing', 'checked'].includes(outcome);
        const go = () => { state.ambient = null; react(id, { from: 'start', blend: 200 }); };
        if (tick) finish(go);
        else if (pileShowing() && pileBusy()) drainPile(go);
        else if (!playOut(go)) go();
    }

    // A mood is { phase: 'starting' | 'running' | 'idle', run, step, waiting, failed, done, left, outcome }.
    function follow(mood, { opened = false } = {}) {
        const was = state.mood;
        state.mood = mood;
        if (!player || !running) return;
        if (mood.phase === 'starting') { ambient('setup-connect-test'); return; }
        if (mood.phase === 'running') {
            clearTimeout(sulkTimer);
            notePages(mood, was);
            if (!mood.waiting) burstFor = '';
            const loop = nookSyncMoodLoop(mood, burstFor);
            const failedMore = mood.step === failSeen.step && mood.failed > failSeen.count;
            failSeen = { step: mood.step, count: mood.failed };
            state.next = loop;
            // Two steps can share a family loop (Media and Enrich both use the conveyor), but each
            // counts its own items, so a new step restarts the family.
            const sameFamily = !fam || fam.step === mood.step;
            if (state.ambient === loop && !state.reacting && sameFamily) {
                noteProgress(mood, failedMore);
                return;
            }
            // A reaction in progress (the connection's tick, a run's ending) hands over to the loop when it ends.
            if (state.reacting && !state.fidget) { state.ambient = loop; return; }
            // The connection check ends on its tick before the next step's loop starts. The check
            // is often done within a second, so the lap hurries to the tick and the next loop
            // takes over once the checkmark shows, rather than after it unfolds.
            if (state.ambient === 'setup-connect-test' && loop !== 'setup-connect-test') {
                finish(() => { state.ambient = null; ambient(state.next); }, { hurry: NOOK_SYNC_HURRY, until: 'checked' });
                return;
            }
            // Items the next step finishes while this loop plays out are shown by its first loop.
            if (playOut(() => { state.ambient = null; ambient(state.next, { seen: 0 }); })) return;
            if (!sameFamily) state.ambient = null;
            ambient(loop);
            return;
        }
        // Idle: a run that just ended (same panel, new outcome) earns its reaction; opening the
        // panel on an old result only greets, a little glum if that result needs attention.
        if (!opened && nookSyncEnded(was, mood)) { ending(mood.outcome, mood.run); return; }
        if (opened) {
            // A run that ended while the panel was closed still gets its reaction for a while.
            if (mood.run && mood.run !== reactedRun && mood.endedAt && nookSyncRecent(mood)) {
                ending(mood.outcome, mood.run);
                return;
            }
            state.ambient = null;
            if (mood.outcome === 'never') react('shy-wave-simple', { from: 'start' });
            else if (['auth', 'offline', 'ratelimit', 'failed', 'interrupted'].includes(mood.outcome)) react('sad-lonely', { from: 'start' });
            else react('idle-snappy-blink', { from: 'start' });
            return;
        }
        if (state.ambient) finish();
    }

    async function load() {
        try {
            await nookSyncLoadScripts();
        } catch (error) {
            console.warn(error.message);
            return false;
        }
        if (!reducedMotion) {
            reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)');
            reducedMotion?.addEventListener?.('change', () => running && wake());
        }
        player ||= window.NookPlayer.create({ rig: window.NookRig, anims: { ...window.NOOK_ANIMS, [NOOK_SYNC_PILE]: livePile() }, clips: { ...window.NookPlayer.CLIPS, ...NOOK_SYNC_CLIPS } });
        topPlayer ||= window.NookPlayer.create({ rig: window.NookRig, anims: window.NOOK_ANIMS });
        pile ||= window.NOOK_ANIMS[NOOK_SYNC_PILE].createController({ id: 'nook-sync-pile' });
        return true;
    }

    return {
        mount(element) {
            svgEl = element;
            svgEl.replaceChildren();
            renderer = null;
            topLayer = null;
            colors = null;
        },

        async setActive(active) {
            wanted = Boolean(active);
            if (!wanted) { stop(); return; }
            if (!svgEl || running || !await load() || !wanted || running) return;
            running = true;
            colors = readColors();
            render(now());
            const mood = pendingMood || state.mood;
            pendingMood = null;
            if (mood) follow(mood, { opened: mood.phase === 'idle' });
            else scheduleIdle();
            wake();
        },

        follow(mood) {
            if (running) { follow(mood); return; }
            pendingMood = mood;
            state.mood = mood;
        },

        // For the mock panel's readout.
        describe() {
            if (!player) return 'loading';
            const top = player.state(now()).at(-1);
            const tile = topPlayer.isIdle() ? null : topPlayer.state(now()).at(-1);
            const queue = tile ? ` + ${tile.id}${fam?.def.top ? ` (${fam.remaining} left)` : ''}` : '';
            const speed = top && Math.abs(top.rate - 1) >= 0.02 ? ` ×${top.rate.toFixed(2)}` : '';
            const each = fam?.timed ? ` · ${Math.round(fam.perItem)}ms/item` : '';
            const piled = top?.id === NOOK_SYNC_PILE && pile ? ` · ${pile.getState().inPile + pilePending} in pile${pileDrain ? ', filing' : ''}` : '';
            const icon = fam?.icon ? ` · ${fam.icon}` : '';
            return top ? `${top.id}${top.loop ? ' (loop)' : ''}${speed}${queue}${each}${piled}${icon}` : 'neutral';
        },
    };
})();

// The mood key the panel watches: what runs and which step, or how the last run ended.
function nookSyncMood(app) {
    const live = app.activity;
    if (live) {
        const step = (live.steps || []).find(item => item.state === 'active');
        // Live progress carries failures only in the counters text ("12 expanded · 3 failed").
        const failed = Number((/([\d,]+) failed/.exec(step?.counters || '')?.[1] || '0').replace(/,/g, ''));
        // Items the step has yet to finish, once it knows its total.
        const left = step?.total ? step.total - (step.completed || 0) : null;
        // How long before this snapshot the count last moved, in ms; both stamps are the server's.
        const age = live.updated_at && step?.progress_at ? Math.max(0, (live.updated_at - step.progress_at) * 1000) : 0;
        // Pages for Nook's pile: each page the collection steps saved, plus each new post.
        const piled = (live.steps || []).filter(item => item.key?.startsWith('sync:'))
            .reduce((sum, item) => sum + (Number(item.metrics?.pages) || 0) + (Number(item.metrics?.new_tweets) || 0), 0);
        return { phase: 'running', run: live.run_id || '', step: step?.key || '', waiting: /cooling down|rate limit/i.test(step?.activity || ''), failed, done: step?.completed || 0, rate: step?.rate || null, left, age, piled, outcome: '', endedAt: null };
    }
    if (app.activityStartPending) return { phase: 'starting', run: '', step: '', waiting: false, failed: 0, done: 0, left: null, outcome: '', endedAt: null };
    const last = app.lastActivity;
    return { phase: 'idle', run: last?.run_id || '', step: '', waiting: false, failed: 0, done: 0, left: null, outcome: nookSyncOutcome(last), endedAt: last?.completed_at || null };
}

function nookSyncMoodKey(mood) {
    return `${mood.phase}|${mood.run}|${mood.step}|${mood.waiting}|${mood.failed}|${mood.done}|${mood.left}|${mood.piled}|${mood.outcome}`;
}

function nookSyncWatch(panel) {
    panel.$watch('nookSyncMoodKey', () => nookSync.follow(nookSyncMood(panel)));
    panel.$watch('activityDrawerOpen', open => nookSync.setActive(open));
    nookSync.follow(nookSyncMood(panel));
}

function nookSyncMount(element, open) {
    nookSync.mount(element);
    nookSync.setActive(open);
}
