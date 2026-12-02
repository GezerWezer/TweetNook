'use strict';

// Whether Nook animates, for every place that shows Nook. Appearance's choice is browser-local:
// 'system' follows the browser's reduced-motion setting, 'animate' and 'still' override it. A
// still Nook rests in its neutral pose and only blinks now and then.
const NOOK_MOTION_KEY = 'tvx-nook-motion';
const NOOK_MOTION_MODES = ['system', 'animate', 'still'];
// The pause between a still Nook's blinks, in ms.
const NOOK_STILL_BLINK_GAP = [4000, 9000];

const nookMotion = (() => {
    const listeners = new Set();
    let query = null;

    function reduced() {
        query ||= window.matchMedia?.('(prefers-reduced-motion: reduce)') || null;
        return Boolean(query?.matches);
    }

    function notify() {
        listeners.forEach(fn => fn());
    }

    function mode() {
        const saved = localStorage.getItem(NOOK_MOTION_KEY);
        return NOOK_MOTION_MODES.includes(saved) ? saved : 'system';
    }

    return {
        mode,
        reduced,
        set(next) {
            const value = NOOK_MOTION_MODES.includes(next) ? next : 'system';
            if (value === 'system') localStorage.removeItem(NOOK_MOTION_KEY);
            else localStorage.setItem(NOOK_MOTION_KEY, value);
            notify();
        },
        still() {
            const chosen = mode();
            return chosen === 'system' ? reduced() : chosen === 'still';
        },
        onChange(fn) {
            if (!listeners.size) {
                reduced();
                query?.addEventListener?.('change', notify);
                // Another tab changing the choice applies here too.
                window.addEventListener?.('storage', event => { if (event.key === NOOK_MOTION_KEY) notify(); });
            }
            listeners.add(fn);
        },
    };
})();

// A still Nook's blinks: idle-snappy-blink now and then on a player of its own, so the host's
// player keeps following state underneath and Nook picks up from there if motion comes back.
// draw() repaints the host while a blink plays; mix() is the frame to draw.
function nookStillBlinks(draw, { clipId, now = () => performance.now(), random = Math.random } = {}) {
    let player = null;
    let timer = 0;
    let rafId = 0;
    let on = false;

    function frame() {
        rafId = 0;
        if (!on) return;
        draw();
        if (!player.isIdle()) rafId = requestAnimationFrame(frame);
        else schedule();
    }

    function schedule() {
        clearTimeout(timer);
        const [min, max] = NOOK_STILL_BLINK_GAP;
        timer = setTimeout(() => {
            timer = 0;
            if (!on) return;
            player.play('idle-snappy-blink', { now: now(), from: 'start' });
            frame();
        }, min + random() * (max - min));
    }

    return {
        mix(t, colors, opts) {
            player ||= window.NookPlayer.create({ anims: window.NOOK_ANIMS, clipId });
            return player.frameMix(t, colors, opts);
        },
        start() {
            if (on) return;
            on = true;
            player ||= window.NookPlayer.create({ anims: window.NOOK_ANIMS, clipId });
            schedule();
        },
        stop() {
            on = false;
            clearTimeout(timer);
            timer = 0;
            if (rafId) cancelAnimationFrame(rafId);
            rafId = 0;
        },
    };
}

// The app's side of the choice: Appearance's radio group and the switch in the note beside
// Setup's welcome page.
function nookMotionMethods() {
    return {
        nookMotionMode: 'system',
        nookMotionReduced: false,

        watchNookMotion() {
            const sync = () => {
                this.nookMotionMode = nookMotion.mode();
                this.nookMotionReduced = nookMotion.reduced();
            };
            sync();
            nookMotion.onChange(sync);
        },

        setNookMotion(mode) {
            nookMotion.set(mode);
        },
    };
}
