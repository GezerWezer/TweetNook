'use strict';

// Loads Nook on demand for the features that show it (Setup, the Jobs panel and About). Nook
// comes in packs (static/js/nook/packs.json): core holds the engine and the idle animations
// every host plays, drag what lets Nook be picked up, and each host adds the packs for its own
// animations. While the bundles are current the page advertises one minified script per pack
// (meta nook-pack-NAME); without them each pack's sources load one by one. Each script loads once.
const NOOK_HOST_PACKS = {
    about: ['core', 'drag'],
    setup: ['core', 'drag', 'shared', 'setup'],
    sync: ['core', 'shared', 'sync'],
};
const nookScriptLoads = new Map();
let nookManifest = null;

function nookLoadScript(src) {
    if (!nookScriptLoads.has(src)) {
        nookScriptLoads.set(src, new Promise((resolve, reject) => {
            const script = document.createElement('script');
            script.src = src;
            // An inserted script runs as soon as it arrives unless async is off, and a pack or
            // module needs the rig and its family file to have run before it.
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

function nookPackManifest() {
    nookManifest ||= fetch('/static/js/nook/packs.json').then(response => {
        if (!response.ok) throw new Error(`Nook could not load packs.json (HTTP ${response.status})`);
        return response.json();
    }).catch(error => {
        nookManifest = null;
        throw error;
    });
    return nookManifest;
}

// The engine, family files and modules of each pack, in the order a pack bundle runs them.
async function nookLoadSources(packs) {
    const manifest = await nookPackManifest();
    const names = packs.flatMap(name => {
        const pack = manifest[name];
        return [
            ...(pack.engine || []),
            ...(pack.families || []).map(family => `anims/families/${family}`),
            ...(pack.anims || []).map(anim => `anims/${anim}`),
        ];
    });
    await Promise.all(names.map(name => nookLoadScript(`/static/js/nook/${name}.js`)));
}

function nookLoad(host) {
    const packs = NOOK_HOST_PACKS[host];
    const bundles = packs.map(name => document.querySelector(`meta[name="nook-pack-${name}"]`)?.content);
    if (bundles.every(Boolean)) return Promise.all(bundles.map(nookLoadScript));
    return nookLoadSources(packs);
}
