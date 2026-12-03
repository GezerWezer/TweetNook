// Concatenate the scripts and stylesheets index.html lists between <!-- bundle --> and
// <!-- /bundle --> into one minified script and one stylesheet, so a cold page load makes
// two requests instead of fifty, and Nook's lazy-loaded sources into one minified script per
// pack in js/nook/packs.json, so each host downloads only the animations it plays.
// bundle.json records a digest of the sources; the server serves a bundle only while its
// digest matches, so rerun this after editing them.
// Usage: node bundle.cjs PATH_TO_ESBUILD
'use strict';
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const web = path.resolve(__dirname, '../../tweetnook/web');
const staticRoot = path.join(web, 'static');
const esbuild = process.argv[2];
if (!esbuild) throw new Error('usage: node bundle.cjs PATH_TO_ESBUILD');
const shell = fs.readFileSync(path.join(web, 'index.html'), 'utf8');
const block = /^[ \t]*<!-- bundle -->\n([\s\S]*?)^[ \t]*<!-- \/bundle -->\n/m.exec(shell);
if (!block) throw new Error('index.html has no <!-- bundle --> block');
const scripts = [...block[1].matchAll(/^[ \t]*<script src="\/static\/(js\/[^"]+)"><\/script>$/gm)].map(m => m[1]);
const styles = [...block[1].matchAll(/^[ \t]*<link rel="stylesheet" href="\/static\/(css\/[^"]+)">$/gm)].map(m => m[1]);
// Must match tweetnook.web.page.nook_packs: engine, families, then modules.
const nookManifest = JSON.parse(fs.readFileSync(path.join(staticRoot, 'js/nook/packs.json'), 'utf8'));
const nookPacks = Object.fromEntries(Object.entries(nookManifest).map(([name, pack]) => [name, [
    ...(pack.engine || []).map(file => `js/nook/${file}.js`),
    ...(pack.families || []).map(family => `js/nook/anims/families/${family}.js`),
    ...(pack.anims || []).map(anim => `js/nook/anims/${anim}.js`),
]]));
const read = name => fs.readFileSync(path.join(staticRoot, name));

// Must match tweetnook.web.page.sources_digest.
function digest(names) {
    const hash = crypto.createHash('sha256');
    for (const name of names) hash.update(Buffer.concat([Buffer.from(`${name}\0`), read(name), Buffer.from('\0')]));
    return hash.digest('hex');
}

// Fed on stdin, esbuild transforms and writes the result to stdout.
function minify(source, loader, out) {
    const args = [`--loader=${loader}`, '--minify', ...(loader === 'js' ? ['--target=es2020'] : [])];
    fs.writeFileSync(out, execFileSync(esbuild, args, { input: source, stdio: ['pipe', 'pipe', 'inherit'], maxBuffer: 1 << 28 }));
}

// An animation module's spec carries labels only the design lab shows: family, variant, order
// and description. Packs leave them out. Each is one line at the spec's indentation holding a
// single literal, and a module needs exactly one of each, so a module written another way stops
// the build instead of shipping half its labels. keyTimes stays: the player reads it.
const STUDIO_LABEL = /^ {8}(family|variant|order|description): (?:'(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*"|\d+),\n/gm;
function stripStudioLabels(name, source) {
    if (!/^js\/nook\/anims\/[^/]+\.js$/.test(name)) return source;
    const found = [];
    const stripped = source.replace(STUDIO_LABEL, (_, label) => { found.push(label); return ''; });
    if (found.sort().join() !== 'description,family,order,variant') {
        throw new Error(`${name}: expected one line each for family, variant, order and description, found ${found.join(', ') || 'none'}`);
    }
    return stripped;
}

// Each classic script ends its own statement list; a newline and semicolon keep them apart.
const joinScripts = (names, prepare = (_, source) => source) => names.map(name => `/* ${name} */\n${prepare(name, read(name).toString())}\n;`).join('\n');
minify(joinScripts(scripts), 'js', path.join(staticRoot, 'js/bundle.min.js'));
for (const [name, names] of Object.entries(nookPacks)) minify(joinScripts(names, stripStudioLabels), 'js', path.join(staticRoot, `js/nook-${name}.min.js`));
minify(styles.map(name => read(name).toString()).join('\n'), 'css', path.join(staticRoot, 'css/bundle.min.css'));
const nook = Object.fromEntries(Object.entries(nookPacks).map(([name, names]) => [name, digest(names)]));
fs.writeFileSync(path.join(staticRoot, 'bundle.json'), `${JSON.stringify({ js: digest(scripts), css: digest(styles), nook })}\n`);
const packSizes = Object.entries(nookPacks).map(([name, names]) => `${name} ${names.length}`).join(', ');
console.log(`${scripts.length} scripts, ${styles.length} stylesheets, nook packs: ${packSizes}`);
