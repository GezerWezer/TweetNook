/* Session-only Jobs playback. Counts follow representative runs; no workers are started. */
(function installDemoJobs(global) {
    'use strict';
    const copy = value => JSON.parse(JSON.stringify(value));
    const notice = 'DEMO REPLAY: representative sample runs at their recorded timing. No Twitter/X or model requests.';
    const command = key => `tweetnook ${key}`;
    const MiB = 1048576;
    const countText = (metrics, names = {}) => Object.entries(metrics).map(([key, value]) =>
        `${value.toLocaleString('en-US')} ${names[key] || {still_available: 'still on X', still_unavailable: 'still unavailable', retry_later: 'to recheck', already_known: 'skipped', remaining_due: 'still due'}[key] || key.replaceAll('_', ' ')}`).join(' · ');

    // A step is a list of timed frames on the run's elapsed clock. Each frame changes some
    // of the step's activity, total, count and metrics; later polls see the latest frame,
    // and the log lists every frame up to now, so a short transition is never lost. A
    // frame's note goes to the log only, where the panel won't read it as a count.
    function step(key, title, start, end, unit, frames, extra = {}) {
        return {key, title, start, end, unit, frames, ...extra};
    }
    function frameAt(step, elapsed) {
        const state = {activity: '', total: 0, completed: 0, metrics: {}};
        for (const [at, {note, ...change}] of step.frames) if (at <= elapsed) Object.assign(state, change);
        return state;
    }
    // When the count last changed, like the server's progress_at, on the run's elapsed clock.
    function progressAt(step, elapsed) {
        let completed = 0, moved = null;
        for (const [at, change] of step.frames) {
            if (at > elapsed) continue;
            if (change.completed !== undefined && change.completed !== completed) [completed, moved] = [change.completed, at];
        }
        return moved;
    }

    // Items finish one at a time. Between two recorded (elapsed, count) readings each item
    // lands at its own evenly spaced moment, so a count never jumps by a chunk.
    function arrivals(readings) {
        const times = [];
        for (let i = 1; i < readings.length; i++) {
            const [t0, c0] = readings[i - 1], [t1, c1] = readings[i];
            for (let k = c0 + 1; k <= c1; k++) times.push(t0 + (t1 - t0) * (k - c0) / (c1 - c0));
        }
        return times;
    }
    // Outcomes in a fixed pseudo-random order, so every replay mixes them the same way.
    function shuffled(counts, seed) {
        const list = Object.entries(counts).flatMap(([key, n]) => Array(n).fill(key));
        for (let i = list.length - 1, state = seed; i > 0; i--) {
            state = (state * 1103515245 + 12345) % 2147483648;
            const j = state % (i + 1);
            [list[i], list[j]] = [list[j], list[i]];
        }
        return list;
    }

    const syncSteps = () => {
        const collection = (key, title, start, saving, end, added) => step(`sync:${key}:head`, title, start, end, 'tweets', [
            [start, {activity: 'Fetching page 1', total: 20}],
            [saving, {activity: 'Saving 20 tweets from page 1', completed: 20, metrics: {pages: 1, tweets_seen: 20, new_tweets: added}}],
        ], {total: 20, progress: false, summary: `1 page · 20 seen · ${added} new · reached saved history`,
            counters: state => `${state.completed ? 1 : 0} pages · ${state.completed} tweets saved`});
        const expanded = (at, count, failed = 0) => [at, {completed: count, metrics: {expanded: count - failed, already_known: 15936, failed}}];
        // 33 media items, three of which fail, then two avatars. Sizes vary per item.
        const mediaTimes = arrivals([[35.67, 0], [36.11, 4], [36.22, 7], [36.68, 11], [36.82, 14], [37.03, 18], [37.17, 21],
            [37.41, 25], [37.73, 28], [37.89, 32], [37.95, 33], [38.01, 35]]);
        const MEDIA_FAILS = new Set([9, 20, 27]);
        const rawSizes = shuffled({a: 11, b: 11, c: 11}, 7).map((size, index) => ({a: 0.25, b: 0.6, c: 1.25}[size] * (1 + (index % 5) / 10)));
        const scale = 21.4 * MiB / rawSizes.reduce((sum, size, index) => sum + (MEDIA_FAILS.has(index + 1) ? 0 : size), 0);
        const mediaSizes = rawSizes.map(size => size * scale);
        const mediaFrames = [], tally = {downloaded: 0, avatars: 0, downloaded_bytes: 0, failed: 0};
        mediaTimes.forEach((at, index) => {
            const item = index + 1;
            if (item > 33) tally.avatars += 1;
            else if (MEDIA_FAILS.has(item)) tally.failed += 1;
            else { tally.downloaded += 1; tally.downloaded_bytes += Math.round(mediaSizes[index]); }
            const change = {completed: item, metrics: {...tally}};
            if (item === 33) change.activity = 'Downloading avatars';
            if (MEDIA_FAILS.has(item)) change.note = `Media item ${item}/35 failed · HTTP 404 from media host`;
            mediaFrames.push([at, change]);
        });
        const mediaMiB = (tally.downloaded_bytes / MiB).toFixed(1);
        return [
            step('preflight:bookmarks,likes', 'Prepare', 0, 0.61, 'checks', [
                [0, {activity: 'Connecting to X', total: 5}],
                [0.003, {activity: 'Checking archive ownership'}],
                [0.007, {activity: 'Preparing X requests'}],
                [0.01, {activity: 'Checking Bookmarks', completed: 3}],
                [0.38, {activity: 'Checking Likes', completed: 4, note: '1/2 collections ready'}],
            ], {total: 5, summary: 'Connected · 2/2 collections ready'}),
            collection('bookmarks', 'Bookmarks', 0.62, 1.20, 1.37, 0),
            collection('likes', 'Likes', 1.39, 1.70, 1.92, 4),
            step('threads', 'Threads', 1.925, 29.89, 'candidates', [
                [1.925, {activity: 'Loading archived thread expansion state'}],
                [3.58, {activity: 'Scanning saved tweets for expansion candidates'}],
                [4.89, {activity: 'Loading known tweet IDs'}],
                [5.23, {activity: 'Loading archived URL references'}],
                [5.58, {activity: 'Walking saved conversations and quote links'}],
                [8.08, {activity: 'Resolving TweetDetail query ID', total: 7, metrics: {expanded: 0, already_known: 0, failed: 0}, note: '0/7 candidates · 4 saved tweets · 3 quotes'}],
                [8.73, {activity: 'Expanding conversations'}],
                expanded(8.73, 1), expanded(12.18, 2), expanded(15.94, 3), expanded(19.44, 4),
                [22.88, {...expanded(22.88, 5, 1)[1], note: 'Conversation 5/7 failed · TweetDetail returned no thread'}],
                expanded(26.33, 6, 1), expanded(29.88, 7, 1),
            ], {total: 7, rateFrom: 8.08, issues: true, summary: '6 expanded · 15,936 skipped · 1 failed',
                counters: state => state.total ? countText(state.metrics) : ''}),
            step('articles', 'Articles', 29.89, 29.99, 'articles', [[29.89, {activity: 'Checking for articles to refresh'}]],
                {skip: 'no article rows requiring refresh'}),
            step('media', 'Media', 29.99, 38.02, 'items', [
                [29.99, {activity: 'Checking saved link-card images'}],
                [31.88, {activity: 'Loading pending media'}],
                [33.78, {activity: 'Checking avatars for saved and quoted posts'}],
                [35.67, {activity: 'Downloading media', total: 35, metrics: {downloaded: 0, avatars: 0, downloaded_bytes: 0, failed: 0}}],
                ...mediaFrames,
            ], {total: 35, rateFrom: 35.67, issues: true, summary: `${tally.downloaded} downloaded · ${tally.failed} failed · ${tally.avatars} avatars · ${mediaMiB} MiB`,
                logAt: [35.67, 36.11, 36.22, 36.68, 36.82, 37.03, 37.17, 37.41, 37.73, 37.89, 37.95, 38.01],
                counters: state => state.total ? `${state.metrics.downloaded} downloaded · ${state.metrics.failed} failed · ${(state.metrics.downloaded_bytes / MiB).toFixed(1)} MiB` : ''}),
            step('urls', 'Link previews', 38.13, 41.11, 'URLs', [
                [38.13, {activity: 'Fetching link previews', total: 3, metrics: {updated: 0, failed: 0}}],
                ...[38.49, 40.19, 41.10].map((at, index) => [at, {completed: index + 1, metrics: {updated: index + 1, failed: 0}}]),
            ], {total: 3, rateFrom: 38.13, summary: '3 updated · 0 failed'}),
        ];
    };

    // FxTwitter results arrive concurrently, one at a time, at these recorded readings of
    // the count; the outcomes come in a fixed mixed order.
    const FX_READINGS = [[0.29, 0], [0.56, 1], [2.8, 25], [5.3, 50], [7.7, 75], [10.0, 100], [11.43, 116]];
    const FX_OUTCOMES = {still_available: 92, restored: 2, unavailable: 10, retry_later: 1, protected: 4, failed: 7};
    function fxFrames() {
        const order = shuffled(FX_OUTCOMES, 11), metrics = Object.fromEntries(Object.keys(FX_OUTCOMES).map(key => [key, 0]));
        return arrivals(FX_READINGS).map((at, index) => {
            metrics[order[index]] += 1;
            const change = {completed: index + 1, metrics: {...metrics}};
            if (order[index] === 'failed') change.note = `Tweet ${index + 1}/116 failed · FxTwitter returned HTTP 500`;
            return [at, change];
        });
    }

    // The FxTwitter pass covers saved and unavailable tweets together, under the saves
    // step's key, which the panel's run caption reads its missing and restored counts from.
    const checkSteps = () => [
        step('check:prepare', 'Prepare', 0, 0.29, 'tweets', [[0, {activity: 'Opening archive and selecting tweets to check'}]],
            {progress: false, summary: '113 saved · 3 unavailable selected'}),
        step('check:saves', 'FxTwitter', 0.29, 11.43, 'tweets', [[0.29, {activity: 'Checking through FxTwitter', total: 116, metrics: Object.fromEntries(Object.keys(FX_OUTCOMES).map(key => [key, 0]))}], ...fxFrames()],
            {total: 116, rateFrom: 0.29, issues: true, logAt: FX_READINGS.map(([t]) => t),
                summary: `116 checked · ${countText(FX_OUTCOMES)}`,
                counters: state => `${state.completed} checked · ${countText(state.metrics)}`}),
        step('resurrection', 'X login', 11.43, 14.90, 'tweets', [
            [11.43, {activity: 'Finalizing FxTwitter results'}],
            [11.47, {activity: 'Preparing X login lookups', note: '2 due selected'}],
            [11.51, {activity: 'Checking an unavailable tweet', total: 2, metrics: {restored: 0, still_unavailable: 0, retry_later: 0}}],
            [11.83, {activity: 'Waiting for the next X lookup', completed: 1, metrics: {restored: 0, still_unavailable: 1, retry_later: 0}}],
            [14.52, {activity: 'Checking an unavailable tweet'}],
            [14.90, {completed: 2, metrics: {restored: 0, still_unavailable: 2, retry_later: 0, remaining_due: 1}}],
        ], {total: 2, summary: '2 checked · 0 restored · 2 still unavailable · 0 retry later · 1 still due',
            counters: state => (state.total ? `${state.completed} checked · ${countText(state.metrics, {retry_later: 'retry later'})}` : '')}),
    ];
    const RUNS = {
        sync: {steps: syncSteps, summary: '4 new likes · 6 threads expanded · 32 items downloaded · 3 link previews updated'},
        check: {steps: checkSteps, summary: '116 checked through FxTwitter · 2 restored · X login: 2 checked, 0 restored'},
    };
    const durations = Object.fromEntries(Object.entries(RUNS).map(([key, run]) => [key, run.steps().at(-1).end]));

    function createReplay({now, specs, schedule, seedLastActivity = false}) {
        let active = null, lastActivity = null, serial = 0;
        const queue = [], history = [], made = new Map();
        const specFor = key => specs.find(job => job.key === key);

        function makeRun(key, startedAt, runId) {
            const phases = RUNS[key].steps();
            const run = {key, runId, startedAt, phases, duration: phases.at(-1).end, stoppedAt: null};
            made.set(runId, run);
            return run;
        }
        const elapsedOf = (run, at) => Math.max(0, Math.min(run.duration, (run.stoppedAt ?? at) - run.startedAt));

        function snapshot(run, at) {
            const elapsed = elapsedOf(run, at);
            const stopped = run.stoppedAt !== null;
            const complete = elapsed >= run.duration || stopped;
            const steps = run.phases.map(step => {
                const began = elapsed >= step.start, ended = elapsed >= step.end;
                const state = !began ? (stopped ? 'skipped' : 'pending')
                    : step.skip && (ended || complete) ? 'skipped'
                    : ended ? 'complete' : stopped ? 'failed' : 'active';
                const seconds = Math.max(0, Math.min(step.end - step.start, elapsed - step.start));
                const frame = frameAt(step, elapsed);
                const done = state === 'complete', idle = ['pending', 'skipped'].includes(state);
                const total = done ? step.total || 0 : idle ? 0 : frame.total;
                const completed = done ? total : idle ? 0 : frame.completed;
                const moved = idle ? null : progressAt(step, elapsed);
                const metrics = idle ? {} : copy(done ? frameAt(step, step.end).metrics : frame.metrics);
                // Rate counts from when items started finishing, not from the step's setup.
                const counting = elapsed - (step.rateFrom ?? step.start);
                const rate = state === 'active' && completed > 0 && counting > 0 && step.progress !== false ? completed / counting : null;
                const counters = step.counters ? step.counters(frame) : countText(frame.metrics);
                const skipReason = step.skip && began ? step.skip : 'an earlier failure stopped the command';
                return {
                    key: step.key, title: step.title, state, completed, total, unit: step.unit,
                    activity: state === 'active' ? frame.activity : '',
                    summary: done ? step.summary : state === 'failed' ? 'Stopped by user'
                        : state === 'skipped' ? `skipped due to ${skipReason}` : '',
                    metrics, counters: state === 'active' ? counters : '',
                    reason: state === 'skipped' ? skipReason : null,
                    detail: 'Demo replay · representative sample run',
                    elapsed_seconds: seconds, rate, rate_unit: `${step.unit}/s`,
                    eta_seconds: rate && total ? Math.max(0, (total - completed) / rate) : null,
                    progress_at: moved === null ? null : run.startedAt + moved,
                    show_progress: step.progress !== false, paused: false,
                };
            });
            const failedStep = steps.find(step => step.state === 'failed');
            return {
                version: 1, run_id: run.runId, origin: 'demo', pid: 1, title: command(run.key),
                running: !complete, success: complete ? !stopped : null, stopped,
                summary: stopped ? 'Stopped by user' : complete ? RUNS[run.key].summary : '',
                started_at: run.startedAt, updated_at: run.startedAt + elapsed,
                completed_at: complete ? run.startedAt + elapsed : null, elapsed_seconds: elapsed,
                active_step: steps.find(step => step.state === 'active')?.key || null, steps,
                issues: [
                    ...run.phases.map((phase, index) => [phase, steps[index].metrics.failed]).filter(([phase, failed]) => phase.issues && failed > 0)
                        .map(([phase, failed]) => ({level: 'warning', message: `${phase.title}: ${failed} failed`, count: failed, step: phase.key})),
                    ...stopped ? [{level: 'error', message: 'Stopped by user', count: 1, step: failedStep?.key || null}] : [],
                ],
            };
        }

        // The API's runs, mapped from these snapshots as tweetnook/web/runs.py maps a worker's.
        const iso = seconds => seconds == null ? null : new Date(seconds * 1000).toISOString();
        function runSummary(snapshot) {
            return {run_id: snapshot.run_id, job: made.get(snapshot.run_id).key, command: snapshot.title, origin: 'demo',
                state: snapshot.running ? 'running' : snapshot.stopped ? 'stopped' : 'succeeded',
                outcome: snapshot.running ? null : snapshot.stopped ? 'stopped' : 'succeeded',
                started_at: iso(snapshot.started_at), finished_at: iso(snapshot.completed_at), summary: snapshot.summary};
        }
        function runModel(snapshot) {
            return {...runSummary(snapshot), updated_at: iso(snapshot.updated_at), progress: {
                active_step: snapshot.active_step,
                steps: snapshot.steps.map(step => ({...copy(step), recoverable: false, progress_at: iso(step.progress_at)})),
                issues: snapshot.issues.map(issue => ({latest: null, ...issue})),
            }};
        }

        // The log is rebuilt from the timeline on each read. Entries only ever join at the
        // end as the clock moves, so a reader's byte offset stays valid.
        function log(run, at) {
            const elapsed = elapsedOf(run, at), stopped = run.stoppedAt !== null;
            const stamp = t => `[${t.toFixed(2).padStart(6)}s]`;
            const lines = [notice, `${stamp(0)} ${command(run.key)}: started`];
            for (const step of run.phases) {
                if (step.start > elapsed) { if (stopped) lines.push(`${stamp(elapsed)} ${step.title}: skipped due to an earlier failure stopped the command`); continue; }
                lines.push(`${stamp(step.start)} ${step.title}: starting`);
                let last = '';
                const noted = step.frames.filter(([, change]) => change.note).map(([t]) => t);
                const points = [...new Set([...(step.logAt ? step.frames.filter(([t]) => t < step.logAt[0] + 1e-9).map(([t]) => t).concat(step.logAt) : step.frames.map(([t]) => t)), ...noted])]
                    .sort((a, b) => a - b).filter(t => t <= elapsed && t < step.end);
                for (const t of points) {
                    const frame = frameAt(step, t), counters = step.counters ? step.counters(frame) : countText(frame.metrics);
                    const line = [frame.activity, frame.total ? `${frame.completed}/${frame.total} ${step.unit}` : '', counters].filter(Boolean).join(' · ');
                    if (line !== last) lines.push(`${stamp(t)} ${step.title}: ${line}`);
                    last = line;
                    for (const [at, change] of step.frames) if (at === t && change.note) lines.push(`${stamp(t)} ${step.title}: ${change.note}`);
                }
                if (elapsed >= step.end) lines.push(`${stamp(step.end)} ${step.title}: ${step.skip ? `skipped due to ${step.skip}` : `complete · ${step.summary}`}`);
                else if (stopped) lines.push(`${stamp(elapsed)} ${step.title}: Stopped by user`);
            }
            if (elapsed >= run.duration || stopped) lines.push(`${stamp(elapsed)} ${command(run.key)}: ${stopped ? 'stopped' : `complete · ${RUNS[run.key].summary}`}`);
            return lines.join('\n') + '\n';
        }

        // Every visible state is derived from the same clock, including delayed/background polls.
        function advance() {
            while (active) {
                const current = snapshot(active, now());
                if (current.running) return current;
                history.unshift(current); lastActivity = current; active = null;
                if (queue.length) {
                    const next = queue.shift();
                    active = makeRun(next.job, current.completed_at, next.run_id);
                }
            }
            return null;
        }

        const seedEnd = now() - 600;
        const syncSeed = snapshot(makeRun('sync', seedEnd - durations.sync, 'demo-archive-replay'), now());
        const checkSeed = snapshot(makeRun('check', seedEnd - durations.sync - 600 - durations.check, 'demo-check-replay'), now());
        history.push(syncSeed, checkSeed);
        if (seedLastActivity) lastActivity = syncSeed;

        function queuedJob(entry, index) {
            return {...entry, position: index + 1};
        }

        function status() {
            const current = advance();
            const last = current ? null : lastActivity;
            return {
                run: current && runModel(current), last_run: last && runModel(last),
                queue: queue.map(queuedJob),
            };
        }

        function jobs() {
            const current = advance(), syncSchedule = schedule();
            return {
                jobs: specs.filter(job => job.key !== 'tagging').map(({sync_step: syncStep, ...spec}) => {
                    const saved = history.find(run => run.title === spec.command) || null;
                    const available = ['sync', 'check'].includes(spec.key);
                    const position = queue.findIndex(entry => entry.job === spec.key);
                    const inSync = active?.key === 'sync' && current?.steps.some(step => step.key === syncStep && step.state === 'active');
                    return {...copy(spec), state: active?.key === spec.key ? 'running' : position >= 0 ? 'queued' : inSync ? 'in_sync' : saved ? runModel(saved).state : 'never',
                        available, unavailable_reason: available ? null : 'Demo replay is available for Sync and Availability check',
                        last_run: saved ? runModel(saved) : null,
                        next_run_at: spec.key === 'sync' && syncSchedule.enabled ? iso(syncSchedule.next_run_at) : null,
                        with_sync: Boolean(syncStep),
                        queue: position >= 0 ? queuedJob(queue[position], position) : null};
                }),
                runs_this_week: history.filter(run => run.started_at >= now() - 7 * 86400).length + (current ? 1 : 0),
            };
        }

        function start(key, options = {}) {
            advance();
            if (!specFor(key)) return {error: 'Unknown job.', status: 404};
            if (!['sync', 'check'].includes(key)) return {error: 'Only Sync and Availability check have demo replays.', status: 409};
            if (!options || typeof options !== 'object' || Array.isArray(options) || Object.keys(options).length) return {error: 'This replay does not accept run options.', status: 422, code: 'invalid_options'};
            if (active?.key === key) return {error: 'That job is already running.', status: 409, code: 'already_running'};
            if (queue.some(entry => entry.job === key)) return {error: 'That job is already queued.', status: 409, code: 'already_queued'};
            const runId = 'demo-' + (++serial) + '-' + now();
            if (active) {
                const entry = {job: key, run_id: runId, origin: 'web', queued_at: iso(now()), retry_at: null, removable: true};
                queue.push(entry);
                return {run: null, queue: queuedJob(entry, queue.length - 1)};
            }
            active = makeRun(key, now(), runId);
            return {run: runSummary(snapshot(active, now())), queue: null};
        }

        function stop(runId) {
            advance();
            if (!active || active.runId !== runId) return {error: 'That run has finished.', status: 409, code: 'not_running'};
            active.stoppedAt = now(); advance();
            // A replay stops at once; a real worker stays running until it saves its progress.
            return {run: runSummary(history.find(run => run.run_id === runId))};
        }

        function unqueue(key, runId) {
            advance();
            if (!specFor(key)) return {error: 'Unknown job.', status: 404};
            const index = queue.findIndex(entry => entry.job === key && entry.run_id === runId);
            if (index < 0) return {error: "That job isn't waiting.", status: 409, code: 'not_queued'};
            queue.splice(index, 1); return {};
        }

        function runs() {
            const current = advance();
            return [...(current ? [current] : []), ...history].map(runSummary);
        }

        function findRun(runId) {
            const current = advance();
            const waiting = queue.find(entry => entry.run_id === runId);
            if (waiting) return {run: {
                run_id: runId, job: waiting.job, command: command(waiting.job), origin: waiting.origin,
                state: 'queued', outcome: null, started_at: null, finished_at: null, updated_at: null, summary: '',
                progress: {active_step: null, steps: [], issues: []},
            }};
            const found = current?.run_id === runId ? current : history.find(run => run.run_id === runId);
            return found ? {run: runModel(found), log: log(made.get(runId), now())} : null;
        }

        return {status, jobs, start, stop, unqueue, runs, findRun};
    }
    global.TweetNookDemoJobs = {createReplay};
})(window);
