'use strict';

// Loads Nook's animation scripts on demand for the features that show Nook (Setup, the sync
// panel and About): the bundle while it's current (the page's nook-bundle meta), else the engine,
// every family file and the requested modules. Each script loads once.
const NOOK_ENGINE = ['rig', 'player', 'svg'];
// Modules read their family file from NookFamilies as they run, so every family loads first.
const NOOK_FAMILIES = ['articles', 'conveyor', 'detective', 'importing', 'spill', 'threads', 'unfurls'];
const nookScriptLoads = new Map();

function nookLoadScript(src) {
    if (!nookScriptLoads.has(src)) {
        nookScriptLoads.set(src, new Promise((resolve, reject) => {
            const script = document.createElement('script');
            script.src = src;
            // An inserted script runs as soon as it arrives unless async is off, and a module
            // needs the rig and its family file to have run before it.
            script.async = false;
            script.onload = resolve;
            script.onerror = () => {
                nookScriptLoads.delete(src);
                reject(new Error(`Nook could not load ${src}`));
            };
            document.head.appendChild(script);
        }));
    }
    return nookScriptLoads.get(src);
}

function nookLoadScripts(ids) {
    const bundle = document.querySelector('meta[name="nook-bundle"]')?.content;
    if (bundle) return nookLoadScript(bundle);
    const names = [...NOOK_ENGINE, ...NOOK_FAMILIES.map(name => `anims/families/${name}`), ...ids.map(id => `anims/${id}`)];
    return Promise.all(names.map(name => nookLoadScript(`/static/js/nook/${name}.js`)));
}
