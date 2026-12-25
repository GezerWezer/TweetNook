'use strict';

/**
 * Nook as the About page's avatar. It fidgets on the shared idle loop while About is open, and can
 * be picked up, thrown and poked (nook-drag.js). A still Nook (nookMotion) only blinks. The
 * animations load the first time About opens, like Setup's and the Jobs panel's.
 */

const nookAbout = (() => {
    let svgEl = null;
    let renderer = null;
    let player = null;
    let colors = null;
    let active = false;
    let running = false;
    let rafId = 0;
    let themeObserver = null;
    let watchingMotion = false;
    let fidgeting = false;
    const now = () => performance.now();
    const still = () => nookMotion.still();
    const blinks = nookStillBlinks(() => render(), { clipId: 'nook-about-blink', now });

    function readColors() {
        const style = getComputedStyle(svgEl || document.documentElement);
        const read = name => style.getPropertyValue(name).trim();
        return { bg: read('--bg-primary') || '#ffffff', text: read('--text-primary') || '#0f1419', accent: read('--accent-color') || '#1d9bf0' };
    }

    const idle = nookIdleLoop((id, { from = 'start', blend } = {}) => {
        if (!running || fidgeting) return false;
        fidgeting = true;
        player.play(id, { now: now(), from, blend, onEnd: () => { fidgeting = false; idle.schedule(); } });
        wake();
    }, { now });

    function render() {
        if (!player || !svgEl) return;
        colors ||= readColors();
        renderer ||= window.NookSvg.create(svgEl, { rig: window.NookRig, sky: 0, idPrefix: 'nook-about' });
        renderer.apply(still() ? blinks.mix(now(), colors) : nookDrag.frame(player, now(), colors), colors, false);
    }

    function tick() {
        rafId = 0;
        if (!running) return;
        render();
        if (!player.isIdle()) rafId = requestAnimationFrame(tick);
    }

    function wake() {
        if (!running) return;
        if (still()) render();
        else if (!rafId) rafId = requestAnimationFrame(tick);
    }

    // A fidget cut off by going still has ended by the time motion returns, so the next frame
    // fires its onEnd and the idle loop carries on from there.
    function applyMotion() {
        if (!running) return;
        if (still()) {
            idle.cancel();
            if (rafId) cancelAnimationFrame(rafId);
            rafId = 0;
            blinks.start();
            render();
            return;
        }
        blinks.stop();
        if (player.isIdle() && !fidgeting) idle.schedule();
        wake();
    }

    async function load() {
        try {
            await nookLoad('about');
        } catch (error) {
            console.warn(error.message);
            return false;
        }
        if (!watchingMotion) {
            watchingMotion = true;
            nookMotion.onChange(applyMotion);
        }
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
        nookDrag.unwatch('about');
        idle.cancel();
        blinks.stop();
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
            nookDrag.watch('about', player);
            applyMotion();
        },
    };
})();

function nookAboutMount(element) {
    nookAbout.mount(element);
}

function nookAboutActive(active) {
    nookAbout.setActive(active);
}
