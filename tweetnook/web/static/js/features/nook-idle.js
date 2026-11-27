'use strict';

// Nook's idle loop, shared by every place Nook waits with nothing to do (Setup, the Jobs
// panel). It only chooses what plays and when; the host plays it and decides whether Nook is
// free to fidget.
const NOOK_IDLE_ANIMS = [
    'idle-snappy-blink', 'idle-head-cock', 'idle-curious-scout',
    'idle-happy-giggle', 'idle-double-take', 'idle-sleepy-nod',
];
// The pause between fidgets, in ms: an even spread, and now and then a longer still spell so the
// rhythm never settles into a beat.
const NOOK_IDLE_GAP = [5000, 11000];
const NOOK_IDLE_LONG_GAP = [14000, 22000];
const NOOK_IDLE_LONG_CHANCE = 0.2;
// An animation that played this recently sits out. With six animations and the gaps above,
// this keeps out roughly the last three.
const NOOK_IDLE_COOLDOWN = 30000;

// play(id) shows a fidget and returns false when Nook is busy, so a skipped turn doesn't count
// against that animation's cooldown. start() fidgets at once (the way into idle); schedule()
// fidgets after a pause, and is what the host calls each time a fidget ends.
function nookIdleLoop(play, { now = () => performance.now(), random = Math.random } = {}) {
    let timer = 0;
    const playedAt = new Map();
    const between = ([min, max]) => min + random() * (max - min);

    function next() {
        const at = now();
        const ready = NOOK_IDLE_ANIMS.filter(id => !playedAt.has(id) || at - playedAt.get(id) >= NOOK_IDLE_COOLDOWN);
        // Everything is cooling down only if fidgets came faster than the gaps allow; the one
        // that played longest ago is then the least repetitive choice.
        if (!ready.length) return NOOK_IDLE_ANIMS.reduce((a, b) => (playedAt.get(a) <= playedAt.get(b) ? a : b));
        return ready[Math.floor(random() * ready.length)];
    }

    function fidget(opts) {
        const id = next();
        if (play(id, opts) !== false) playedAt.set(id, now());
    }

    function cancel() {
        clearTimeout(timer);
        timer = 0;
    }

    return {
        start(opts) {
            cancel();
            fidget(opts);
        },
        schedule() {
            cancel();
            const gap = between(random() < NOOK_IDLE_LONG_CHANCE ? NOOK_IDLE_LONG_GAP : NOOK_IDLE_GAP);
            timer = setTimeout(() => {
                timer = 0;
                fidget();
            }, gap);
        },
        cancel,
    };
}
