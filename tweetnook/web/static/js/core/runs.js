/**
 * How the API's runs read (`/status`, `/jobs`, `/runs`): their times and their steps.
 */

// Run times are ISO 8601 to the millisecond; clocks and durations here count epoch seconds.
function runSeconds(iso) {
    const ms = iso ? Date.parse(iso) : NaN;
    return Number.isFinite(ms) ? ms / 1000 : null;
}

// How long a run took, or had run when its worker last reported.
function runElapsedSeconds(run) {
    const started = runSeconds(run?.started_at);
    const ended = runSeconds(run?.finished_at) ?? runSeconds(run?.updated_at);
    return started === null || ended === null ? null : Math.max(ended - started, 0);
}

function runSteps(run) {
    return run?.progress?.steps || [];
}
