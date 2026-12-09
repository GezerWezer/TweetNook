// Generated assets ship in the Python package. Node is only needed by maintainers.
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const root = path.resolve(__dirname, '../../tweetnook/web/static');
const vendor = path.join(root, 'vendor');
fs.mkdirSync(vendor, { recursive: true });
for (const [pkg, name] of [
    ['alpinejs', 'alpine'],
    ['@alpinejs/intersect', 'intersect'],
    ['@alpinejs/collapse', 'collapse'],
]) {
    const base = path.join(__dirname, 'node_modules', pkg);
    fs.copyFileSync(path.join(base, 'dist/cdn.min.js'), path.join(vendor, `${name}.min.js`));
}
// Alpine's npm archives omit the license; retain the upstream v3.13.3 license.
fs.copyFileSync(path.join(__dirname, 'alpine.LICENSE.md'), path.join(vendor, 'alpine.LICENSE.md'));
fs.copyFileSync(path.join(__dirname, 'node_modules/tailwindcss/LICENSE'), path.join(vendor, 'tailwind.LICENSE'));
// Swagger UI for the API reference page (/api/docs), with its license, notice and the
// licenses of what its bundle includes.
const swagger = path.join(vendor, 'swagger-ui');
fs.mkdirSync(swagger, { recursive: true });
for (const name of ['swagger-ui-bundle.js', 'swagger-ui-bundle.js.LICENSE.txt', 'swagger-ui.css', 'LICENSE', 'NOTICE']) {
    fs.copyFileSync(path.join(__dirname, 'node_modules/swagger-ui-dist', name), path.join(swagger, name));
}
execFileSync(process.execPath, [
    require.resolve('tailwindcss/lib/cli.js'),
    '-c', path.join(__dirname, 'tailwind.config.cjs'),
    '-i', path.join(__dirname, 'input.css'),
    '-o', path.join(root, 'css/tailwind.css'), '--minify',
], { cwd: __dirname, stdio: 'inherit', env: { ...process.env, BROWSERSLIST_IGNORE_OLD_DATA: 'true' } });
