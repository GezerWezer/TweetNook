'use strict';

/**
 * Nook as the About page's avatar. It fidgets on the shared idle loop while About is open, and a
 * click spills archive sheets out of its slot: one of four variants, never the same twice in a
 * row. The animations load the first time About opens, like Setup's and the Jobs panel's.
 */

const NOOK_ABOUT_SPILLS = ['clicked-spill', 'clicked-spill-juggle', 'clicked-spill-vacuum', 'clicked-spill-bonk'];

const nookAbout = (() => {
    let svgEl = null;
    let renderer = null;
    let player = null;
    let colors = null;
    let active = false;
    let running = false;
    let rafId = 0;
    let reducedMotion = null;
    let themeObserver = null;
    // spilling: a click reaction is playing, which a click or a fidget doesn't interrupt.
    // fidgeting: an idle is playing, which a click may cut short.
    let spilling = false;
    let fidgeting = false;
    let lastSpill = null;
    const now = () => performance.now();

    function readColors() {
        const style = getComputedStyle(svgEl || document.documentElement);
        const read = name => style.getPropertyValue(name).trim();
        return { bg: read('--bg-primary') || '#ffffff', text: read('--text-primary') || '#0f1419', accent: read('--accent-color') || '#1d9bf0' };
    }

    const idle = nookIdleLoop((id, { from = 'start', blend } = {}) => {
        if (!running || spilling || fidgeting) return false;
        fidgeting = true;
        play(id, { from, blend, onEnd: () => { fidgeting = false; idle.schedule(); } });
    }, { now });

    function play(id, opts) {
        player.play(id, { now: now(), ...opts });
        wake();
    }

    function render() {
        if (!player || !svgEl) return;
        colors ||= readColors();
        renderer ||= window.NookSvg.create(svgEl, { rig: window.NookRig, sky: 0, idPrefix: 'nook-about' });
        renderer.apply(reducedMotion?.matches ? player.stillMix(colors) : player.frameMix(now(), colors), colors, false);
    }

    function tick() {
        rafId = 0;
        if (!running) return;
        render();
        if (!player.isIdle()) rafId = requestAnimationFrame(tick);
    }

    function wake() {
        if (!running) return;
        if (reducedMotion?.matches) render();
        else if (!rafId) rafId = requestAnimationFrame(tick);
    }

    async function load() {
        try {
            await nookLoadScripts([...NOOK_IDLE_ANIMS, ...NOOK_ABOUT_SPILLS]);
        } catch (error) {
            console.warn(error.message);
            return false;
        }
        reducedMotion ||= window.matchMedia?.('(prefers-reduced-motion: reduce)');
        player ||= window.NookPlayer.create({ anims: window.NOOK_ANIMS, clipId: 'nook-about-player' });
        return true;
    }

    function watchTheme() {
        if (themeObserver || typeof MutationObserver !== 'function') return;
        themeObserver = new MutationObserver(() => {
            colors = readColors();
            if (!rafId) render();
        });
        themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['style', 'class', 'data-theme'] });
    }

    function stop() {
        running = false;
        idle.cancel();
        if (rafId) cancelAnimationFrame(rafId);
        rafId = 0;
        themeObserver?.disconnect?.();
        themeObserver = null;
    }

    return {
        mount(element) {
            svgEl = element;
            renderer = null;
            if (running) render();
        },

        async setActive(next) {
            active = Boolean(next);
            if (!active) {
                stop();
                return;
            }
            if (running || !svgEl || !await load() || !active || running) return;
            running = true;
            colors = readColors();
            watchTheme();
            render();
            // A still Nook under reduced motion has nothing to fidget.
            if (!reducedMotion?.matches) idle.schedule();
        },

        poke() {
            if (!running || spilling || reducedMotion?.matches) return;
            idle.cancel();
            fidgeting = false;
            spilling = true;
            const choices = NOOK_ABOUT_SPILLS.filter(id => id !== lastSpill);
            lastSpill = choices[Math.floor(Math.random() * choices.length)];
            // The spill opens on its own slam, so it cuts in from the current pose.
            play(lastSpill, { from: 'start', blend: 120, onEnd: () => { spilling = false; idle.schedule(); } });
        },
    };
})();

function nookAboutMount(element) {
    nookAbout.mount(element);
}

function nookAboutActive(active) {
    nookAbout.setActive(active);
}

function nookAboutPoke() {
    nookAbout.poke();
}
