/**
 * Reading API errors. Every error the server sends is {"detail": {"code", "message"}}
 * (tweetnook/web/errors.py); a response from something else, such as a proxy's error page,
 * has no such body, and gets the caller's fallback.
 */

// A request FastAPI rejected before the handler ran lists its invalid fields under `errors`;
// that message names parameters rather than saying what went wrong, so the fallback reads better.
function apiErrorMessage(data, fallback) {
    const detail = data?.detail;
    if (!detail || Array.isArray(detail.errors)) return fallback;
    return typeof detail.message === 'string' && detail.message ? detail.message : fallback;
}

function apiErrorCode(data) {
    const code = data?.detail?.code;
    return typeof code === 'string' ? code : '';
}
