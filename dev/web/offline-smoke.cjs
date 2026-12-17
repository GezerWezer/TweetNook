// Optional integration check: provide Playwright and a Chromium executable.
// No real archive, credentials, provider APIs, or browser profile are used.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const vm = require('node:vm');
const { chromium } = require('playwright');
const { appScripts, pageHtml, readScripts } = require('../../tests/js/page_scripts.cjs');
const web = path.resolve(__dirname, '../../tweetnook/web');
const defaults = vm.runInNewContext(readScripts(appScripts()) + '\ntweetApp()', { window: {} });
const tweet = {
    tweet_id: '100', text: 'Offline archive fixture', created_at: '2026-09-05T00:00:00Z',
    author: { id: '42', username: 'fixture', display_name: 'Offline fixture' },
    collections: [{ name: 'bookmarks', added_at: '2026-09-05T00:00:00Z', synced_at: '2026-09-05T00:00:00Z', folder_id: null }], media: [], raw_json: { card: {
        name: 'summary_large_image', binding_values: [
            { key: 'title', value: { string_value: 'Archived link card' } },
            { key: 'card_url', value: { string_value: 'https://example.com' } },
            { key: 'thumbnail_image_original', value: { image_value: { url: 'https://example.com/remote.jpg' } } },
        ],
    } },
};
const requests = [];
const unexpected = [];
const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://localhost');
    const route = url.pathname;
    requests.push(req.url);
    let data;
    // A fresh archive has no cached Chirp files. Exercise the system font fallback.
    if (/^\/fonts\/chirp-(regular|medium|bold|heavy)\.woff$/.test(route)) {
        res.writeHead(404, { 'Cache-Control': 'no-store' }).end();
        return;
    }
    if (route === '/api/v1/events') {
        res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache' });
        res.write('event: status\ndata: {"archive":{"state":"ready","last_synced_at":null,"pending_enrichment":0},"run":null,"last_run":null,"queue":[],"schedule":{"enabled":false,"next_run_at":null}}\n\n');
        return;
    }
    if (route === '/api/v1/tweets') data = { tweets: [tweet], next_cursor: null, total: 1 };
    else if (route === '/api/v1/tweets/100/thread') data = { main: tweet, saved_quote_count: 0, parents: [], replies: [], parents_truncated: false, reply_tree_truncated: false };
    else if (route === '/api/automated-tagging') data = { installed: true, values: { ...defaults.automatedTagging, api_key: 'fixture-key' }, accounting: {} };
    else if (route === '/api/v1/tags') data = { tags: [{ tag: 'Offline', count: 1 }], next_cursor: null };
    else if (route === '/api/v1/status') data = {"archive":{"state":"ready","last_synced_at":null,"pending_enrichment":0},"run":null,"last_run":null,"queue":[],"schedule":{"enabled":false,"next_run_at":null}};
    else if (route === '/api/v1/runs') data = { runs: [], next_cursor: null };
    else if (route === '/api/jobs') data = { jobs: [], runs_this_week: 0 };
    else if (route === '/api/activity/schedule') data = { config: { enabled: false, cadence: 'daily', hour: 12, minute: 0 } };
    else if (route === '/api/config/schema') data = {};
    else if (route === '/api/config/defaults') data = {};
    else if (route === '/api/config') data = { values: {}, explicit: [] };
    else if (route === '/api/setup') data = { required: false, completed: true, web: {password_configured: true}, auth: {values: {}}, archive: {ready: true} };
    else if (route === '/api/notices') data = {notices: []};
    else if (/^\/api\/v1\/authors\/[^/]+\/avatar$/.test(route)) {
        res.writeHead(200, { 'Content-Type': 'image/svg+xml' });
        res.end('<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"/>');
        return;
    }
    if (data !== undefined) {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(data));
        return;
    }
    if (route === '/') {
        res.writeHead(200, { 'Content-Type': 'text/html', 'Cache-Control': 'no-store' });
        res.end(pageHtml(web));
        return;
    }
    const file = path.resolve(web, '.' + route);
    if (file.startsWith(web + path.sep) && fs.existsSync(file) && fs.statSync(file).isFile()) {
        const mime = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml' }[path.extname(file)];
        res.writeHead(200, { 'Content-Type': mime || 'application/octet-stream', 'Cache-Control': 'no-store' });
        fs.createReadStream(file).pipe(res);
    } else {
        if (route !== '/favicon.ico') unexpected.push(req.url);
        res.writeHead(404).end();
    }
});

(async () => {
    let browser;
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    try {
        browser = await chromium.launch({ headless: true, executablePath: process.env.CHROMIUM_EXECUTABLE_PATH || undefined });
        const context = await browser.newContext({ viewport: { width: 1280, height: 1000 }, serviceWorkers: 'block' });
        const origin = `http://127.0.0.1:${server.address().port}`;
        const external = [];
        await context.route('**/*', route => {
            if (new URL(route.request().url()).origin === origin) return route.continue();
            external.push(route.request().url());
            return route.abort();
        });
        await context.addInitScript(() => {
            window.fontQueries = 0;
            window.queryLocalFonts = async () => {
                window.fontQueries++;
                return [{ family: 'Arial' }, { family: 'Georgia' }, { family: 'Georgia' }];
            };
        });
        const page = await context.newPage();
        const errors = [];
        page.on('pageerror', error => errors.push(error.message));
        await page.goto(origin);
        await page.getByText('Offline archive fixture', { exact: true }).first().waitFor();
        assert.equal(await page.evaluate(() => getComputedStyle(document.body).display), 'flex');
        assert.equal(await page.evaluate(() => window.Alpine.version), '3.13.3');
        assert.equal(await page.evaluate(() => window.fontQueries), 0);
        assert.equal(await page.locator('img[src^="https:"]').count(), 0);
        await page.evaluate(async () => {
            const app = Alpine.$data(document.querySelector('[x-data="tweetApp()"]'));
            app.searchQuery = 'fixture';
            await app.fetchTweets();
            await app.openThread('100');
            app.settingsTab = 'appearance';
            app.showSettingsModal = true;
        });
        await page.getByRole('button', { name: 'Load local fonts', exact: true }).click();
        assert.equal(await page.evaluate(() => window.fontQueries), 1);
        await page.locator('#display-font').click();
        const option = page.getByRole('option', { name: 'Georgia', exact: true });
        await option.waitFor();
        assert.match(await option.evaluate(el => getComputedStyle(el).fontFamily), /Georgia/);
        await option.click();
        assert.equal(await page.evaluate(() => localStorage.getItem('tvx-font')), 'local:Georgia');
        assert.equal(await page.locator('#custom-font-name').count(), 0);
        await page.locator('#display-font').press('ArrowDown');
        // openFontPicker moves focus on Alpine's next tick. End belongs to the option.
        await page.waitForFunction(() => document.activeElement === document.querySelector('#font-options [role="option"]'));
        await page.keyboard.press('End');
        assert.equal(await page.evaluate(() => document.activeElement.textContent.trim()), 'Georgia');
        await page.keyboard.press('Escape');
        assert.equal(await page.locator('#display-font').getAttribute('aria-expanded'), 'false');
        if (process.env.OFFLINE_SCREENSHOT) await page.locator('#display-font').screenshot({ path: process.env.OFFLINE_SCREENSHOT });
        await page.goto(origin);
        await page.getByText('Offline archive fixture', { exact: true }).first().waitFor();
        assert.match(await page.evaluate(() => document.body.style.fontFamily), /Georgia/);
        assert.ok(requests.some(url => url.includes('q=fixture')));
        assert.ok(requests.includes('/api/v1/tweets/100/thread'));
        assert.ok(!requests.some(url => url.includes('/automated-tagging/models')));
        // A selection must recolour the checkmark along with its label.
        // An ordinary hover must never erase the selected tag's background.
        for (const key of ['windows-95', 'steam-green', 'frutiger-aero']) {
            await page.evaluate(key => Alpine.$data(document.querySelector('[x-data="tweetApp()"]')).applyTheme(key), key);
            const favicon = decodeURIComponent(await page.locator('link[rel="icon"]').getAttribute('href'));
            assert.equal(favicon.includes('crispEdges'), key !== 'frutiger-aero');
            if (key === 'frutiger-aero') {
                // A tab icon cannot resolve gradient ids from the page. Check the
                // rendered left stem and eye of the resting icon in isolation.
                const [top, bottom, eye] = await page.evaluate(async () => {
                    const image = new Image();
                    image.src = document.querySelector('link[rel="icon"]').href;
                    await image.decode();
                    const context = document.createElement('canvas').getContext('2d');
                    context.drawImage(image, 0, 0, 32, 32);
                    return [[6, 10], [6, 23], [16, 15]].map(([x, y]) => Array.from(context.getImageData(x, y, 1, 1).data));
                });
                assert.ok(top[2] > top[1] && top[1] > bottom[1] && bottom[2] > bottom[1]);
                assert.ok(eye[1] > eye[0] && eye[1] > eye[2]);
                await page.waitForFunction(() => getComputedStyle(document.body).backgroundColor === 'rgb(255, 255, 255)');
                assert.match(await page.evaluate(() => getComputedStyle(document.body).backgroundImage), /^linear-gradient\(/);
                assert.equal(await page.locator('.app-column').evaluate(el => el.offsetWidth), 600);
                const search = await page.locator('.nook-search-field').boundingBox();
                const sort = await page.locator('#feed-trigger-sort').boundingBox();
                assert.equal(search.y, sort.y);
                assert.ok(search.x + search.width < sort.x);
                const editor = page.getByRole('searchbox', { name: 'Search your archive' });
                await editor.focus();
                await page.locator('#nook-suggest').waitFor();
                await page.keyboard.press('Escape');
                await page.keyboard.press('Tab');
                assert.equal(await page.evaluate(() => document.activeElement.id), 'feed-trigger-sort');
                await page.keyboard.press('Shift+Tab');
                await page.keyboard.press('Shift+Tab');
                assert.equal(await page.evaluate(() => document.activeElement.id), 'nook-tab-likes');
                await page.locator('#nook-suggest').waitFor({ state: 'hidden' });
                const card = page.locator('.feed-card').first();
                await card.locator('.tweet-text').click();
                await page.locator('.nook-detail-panel').waitFor();
                assert.equal(await card.getAttribute('aria-current'), 'true');
                await page.locator('.nook-panel-header [aria-label="Close"]').click();
                assert.equal(await card.getAttribute('aria-current'), null);
                // The toolbar replaces the inline icons, so a missing sprite would leave blank buttons.
                const artwork = await page.evaluate(async () => {
                    const size = async selector => {
                        const image = new Image();
                        const background = getComputedStyle(document.querySelector(selector), '::before').backgroundImage;
                        image.src = background.match(/^url\("(.+)"\)$/)[1];
                        await image.decode();
                        return [image.naturalWidth, image.naturalHeight];
                    };
                    return { sky: await size('.nook-header'), icons: await size('.nook-activity-glyph') };
                });
                assert.deepEqual(artwork, { sky: [600, 90], icons: [96, 24] });
                assert.equal(await page.locator('.feed-card').first().evaluate(el => getComputedStyle(el).backgroundImage), 'none');
            }
            await page.locator('#feed-trigger-sort').press('ArrowDown');
            const checked = page.locator('#feed-menu-sort [aria-checked="true"]');
            await page.waitForSelector('#feed-menu-sort [aria-checked="true"]:focus-visible');
            const selection = await checked.evaluate(el => ({
                background: getComputedStyle(el).backgroundColor,
                label: getComputedStyle(el).color,
                tick: getComputedStyle(el.querySelector('.nook-tick')).color,
            }));
            assert.equal(selection.tick, selection.label);
            assert.notEqual(selection.tick, selection.background);
            await page.keyboard.press('Escape');
            await page.getByTitle('Settings', { exact: true }).click();
            if (key === 'frutiger-aero') {
                await page.locator('#nook-nav-schedule').click();
                const choices = page.locator('.nook-schedule-page .nook-sync-choice');
                const off = choices.filter({ hasText: 'Your tweets' });
                await off.waitFor();
                assert.equal(await off.getAttribute('aria-checked'), 'false');
                assert.ok(await off.locator('.nook-tick').isVisible());
                assert.ok(await off.locator('.nook-tick svg').isHidden());
                assert.ok(await choices.filter({ hasText: 'Bookmarks' }).locator('.nook-tick svg').isVisible());
            }
            await page.locator('#nook-nav-tags').click();
            await page.locator('.nook-tag-controls > .nook-button').click();
            const row = page.locator('.nook-tag-row');
            await row.locator('.nook-tag-main').click();
            await row.locator('[aria-checked="true"]').waitFor();
            const background = () => row.evaluate(el => getComputedStyle(el).backgroundColor);
            await page.mouse.move(0, 0);
            const selected = await background();
            assert.notEqual(selected, 'rgba(0, 0, 0, 0)');
            await row.hover();
            assert.equal(await background(), selected);
            await page.locator('.nook-settings-close').click();
        }
        // Keep the panel mounted while switching themes so both poses have to repaint in place.
        await page.locator('.nook-activity-button').click();
        const tile = page.locator('.cs-nook .nook-tile');
        const rest = page.locator('.cs-nook .nook-rest');
        await rest.waitFor({ state: 'attached' });
        assert.equal(await page.locator('#nook-aero-glass feSpecularLighting').count(), 1);
        const restingPaints = () => rest.locator('path').evaluateAll(paths =>
            paths.map(path => getComputedStyle(path).fill).join(' '));
        assert.equal(await tile.evaluate(el => getComputedStyle(el).fill), 'none');
        assert.match(await restingPaints(), /#nook-aero-blue.*#nook-aero-lime/);
        // Exercise real clip markup, including an eye without a stroke and one with a changing width.
        const paints = await page.evaluate(() => {
            const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
            document.body.append(svg);
            const colors = NookSvg.readColors(svg);
            const renderer = NookSvg.create(svg, { idPrefix: 'nook-check' });
            function draw(id, time, selector) {
                renderer.apply(NookPlayer.captureFrame(NOOK_ANIMS[id], time, colors, NookRig), colors);
                return getComputedStyle(svg.querySelector(selector));
            }
            const dot = draw('syncing-spinner', 985, '.nook-pose circle').fill;
            const check = draw('setup-connect-test', 2570, '.nook-pose g path').stroke;
            const wave = draw('shy-wave-simple', 900, '.nook-props path').stroke;
            const note = draw('celebrating-groove', 900, '.nook-props path').fill;
            const lighting = getComputedStyle(svg.querySelector('.nook-props:not(:empty)')).filter;
            svg.remove();
            return { dot, check, wave, note, lighting };
        });
        assert.match(paints.dot, /#nook-aero-lime/);
        assert.match(paints.check, /#nook-aero-lime/);
        assert.equal(paints.wave, 'rgb(0, 154, 215)');
        assert.match(paints.note, /#nook-aero-icon/);
        assert.match(paints.lighting, /#nook-aero-detail/);
        await page.evaluate(() => Alpine.$data(document.querySelector('[x-data="tweetApp()"]')).applyTheme('windows-95'));
        assert.notEqual(await tile.evaluate(el => getComputedStyle(el).fill), 'none');
        assert.equal(await page.locator('.cs-nook .nook-pose').evaluate(el => getComputedStyle(el).filter), 'none');
        const sprite = page.locator('.cs-nook .nook-pose [shape-rendering="crispEdges"]');
        await sprite.first().waitFor({ state: 'visible' });
        assert.equal(await sprite.locator('path[fill="#ffcf43"]').count(), 1);
        // Only a browser can sample the curved paths, transforms and cutouts
        // that the custom eyes, animated props and thread queue share.
        const pixelLayers = () => page.evaluate(() => {
            const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
            const colors = NookSvg.readColors(document.documentElement);
            const renderer = NookSvg.create(svg, { idPrefix: 'sprite-check' });
            function render(id, t) {
                const frame = NookPlayer.captureFrame(NOOK_ANIMS[id], t, colors, NookRig, { remaining: 3, transparent: true });
                renderer.apply(frame, colors);
                return frame;
            }
            function check(el) {
                const paths = [...el.querySelectorAll('path')];
                return paths.length > 1 && paths.every(path =>
                    path.closest('[shape-rendering="crispEdges"]') && /^(M-?\d+ -?\d+h\d+v1H-?\d+Z)+$/.test(path.getAttribute('d')));
            }
            render('setup-connect-test', 2570);
            const checkmark = check(svg.querySelector('.nook-pose > g:last-child'));
            render('celebrating-groove', 900);
            const music = [...svg.querySelectorAll('.nook-props')].some(check);
            render('syncing-spinner', 939);
            const eye = svg.querySelector('.nook-pose > g:last-child');
            const orbit = !svg.querySelector('.nook-pose').hasAttribute('transform')
                && check(svg.querySelector('.nook-pose > g:first-of-type')) && check(eye);
            render('syncing-spinner', 480);
            const launch = check(eye);
            const queue = render('threads-pull-top', 2700);
            const top = document.createElementNS(svg.namespaceURI, 'g');
            top.innerHTML = renderer.tiles(queue.opaque, colors);
            return { checkmark, music, launch, orbit, queue: check(top) };
        });
        const expectedLayers = { checkmark: true, music: true, launch: true, orbit: true, queue: true };
        assert.deepEqual(await pixelLayers(), expectedLayers);
        await page.evaluate(() => Alpine.$data(document.querySelector('[x-data="tweetApp()"]')).applyTheme('steam-green'));
        assert.equal(await sprite.locator('path[fill="#94a77c"]').count(), 1);
        assert.deepEqual(await pixelLayers(), expectedLayers);
        await page.evaluate(() => Alpine.$data(document.querySelector('[x-data="tweetApp()"]')).applyTheme('frutiger-aero'));
        assert.equal(await sprite.count(), 0);
        assert.match(await restingPaints(), /#nook-aero-blue.*#nook-aero-lime/);
        await page.keyboard.press('Escape');
        assert.match(await page.evaluate(() => getComputedStyle(document.body).backgroundImage), /^linear-gradient\(/);
        // Touch browsers can blur a menu option without focusing the tapped trigger.
        // That null relatedTarget must not close the menu before its click toggles it.
        const mobile = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
        await mobile.route('**/*', route => {
            if (new URL(route.request().url()).origin === origin) return route.continue();
            external.push(route.request().url());
            return route.abort();
        });
        const phone = await mobile.newPage();
        phone.on('pageerror', error => errors.push(error.message));
        await phone.goto(origin);
        await phone.getByText('Offline archive fixture', { exact: true }).first().waitFor();
        for (const name of ['Bookmarks', 'Likes']) {
            const tab = phone.getByRole('tab', { name, exact: true });
            await tab.tap();
            assert.equal(await tab.getAttribute('aria-selected'), 'true');
        }
        for (const kind of ['sort']) {
            const trigger = phone.locator(`#feed-trigger-${kind}`);
            const menu = phone.locator(`#feed-menu-${kind}`);
            await trigger.tap();
            await menu.waitFor({ state: 'visible' });
            await menu.locator('[role="menuitemradio"]').first().evaluate(el => {
                el.dispatchEvent(new FocusEvent('focusout', { bubbles: true, relatedTarget: null }));
            });
            assert.equal(await trigger.getAttribute('aria-expanded'), 'true');
            await trigger.tap();
            await menu.waitFor({ state: 'hidden' });
            await trigger.tap();
            await menu.waitFor({ state: 'visible' });
            await phone.getByRole('heading', { name: 'Your archive', exact: true }).tap();
            await menu.waitFor({ state: 'hidden' });
            await trigger.press('ArrowDown');
            await menu.waitFor({ state: 'visible' });
            await phone.waitForFunction(kind => document.activeElement?.closest(`[data-feed-menu="${kind}"]`), kind);
            await phone.keyboard.press('Escape');
            await menu.waitFor({ state: 'hidden' });
            assert.equal(await trigger.evaluate(el => el === document.activeElement), true);
            await trigger.tap();
            await menu.waitFor({ state: 'visible' });
            await menu.locator('[role="menuitemradio"]').first().tap();
            await menu.waitFor({ state: 'hidden' });
        }
        await phone.evaluate(() => Alpine.$data(document.querySelector('[x-data="tweetApp()"]')).applyTheme('frutiger-aero'));
        assert.equal(await phone.evaluate(() => getComputedStyle(document.body).backgroundImage), 'none');
        assert.equal(await phone.locator('.nook-header .nook-tabs').evaluate(el => el.scrollWidth <= el.clientWidth), true);
        const search = await phone.locator('.nook-search-field').boundingBox();
        const sort = await phone.locator('#feed-trigger-sort').boundingBox();
        assert.ok(sort.y >= search.y + search.height);
        assert.ok(search.height >= 44 && sort.height >= 44);
        const editor = phone.getByRole('searchbox', { name: 'Search your archive' });
        await editor.tap();
        await editor.fill('is:');
        await phone.locator('#nook-suggest .nook-suggest-key').filter({ hasText: 'uncaptured' }).waitFor();
        assert.ok(await phone.locator('#nook-suggest').evaluate(list =>
            list.scrollWidth <= list.clientWidth && [...list.querySelectorAll('.nook-suggest-desc')].every(desc =>
                desc.scrollWidth <= desc.clientWidth && desc.scrollHeight <= desc.clientHeight)));
        await phone.locator('.nook-search-field .nook-search-clear').tap();
        await phone.getByRole('tab', { name: 'Bookmarks', exact: true }).tap();
        assert.equal(await phone.locator('.nook-header [aria-selected="true"]').innerText(), 'Bookmarks');
        const text = phone.locator('.feed-card .tweet-text').first();
        await phone.evaluate(() => document.documentElement.style.setProperty('--font-size-base', '18px'));
        assert.equal(await text.evaluate(el => getComputedStyle(el).fontSize), '18px');
        const byline = phone.locator('.feed-card .tweet-byline').first();
        const name = await byline.locator('.tweet-byline-name').boundingBox();
        const handle = await byline.locator('.tweet-byline-handle').boundingBox();
        const date = await byline.locator('.roll-wrapper').boundingBox();
        assert.ok(handle.y >= name.y + name.height - 1 && handle.x === name.x);
        assert.ok(name.x + name.width < date.x && date.y < handle.y);
        await text.tap();
        const post = phone.locator('.tweet-text-detail:visible').first();
        await post.waitFor();
        assert.equal(await post.evaluate(el => getComputedStyle(el).fontSize), '20px');
        const badges = await phone.evaluate(() => {
            const app = Alpine.$data(document.querySelector('[x-data="tweetApp()"]'));
            const card = document.createElement('div');
            card.className = 'quote-card';
            card.innerHTML = app.renderNestedQuote({ quoted_tweet: {
                tweet_id: '101', media: [{ type: 'video', duration_millis: 4012000 }],
            } }) + app.renderNestedQuote({ quoted_tweet: {
                tweet_id: '102', article: { title: 'Reading list', media: [{ type: 'photo', source: 'article_cover' }] },
            } });
            document.body.append(card);
            const duration = card.querySelector('.quote-thumbnail-badge');
            const thumb = duration.closest('.quote-thumbnail').getBoundingClientRect();
            const box = duration.getBoundingClientRect();
            const articleVisible = card.querySelector('.article-badge').checkVisibility();
            card.remove();
            return {
                time: duration.textContent,
                fits: box.width > 0 && box.left >= thumb.left && box.right <= thumb.right && box.bottom <= thumb.bottom,
                articleVisible,
            };
        });
        assert.deepEqual(badges, { time: '1:06:52', fits: true, articleVisible: true });
        await mobile.close();
        assert.deepEqual(external, []);
        assert.deepEqual(unexpected, []);
        assert.deepEqual(errors, []);
        console.log('Offline browser smoke passed: cold load, styles, feed/search/thread, fonts, special theme menus, tags, Aero canvas, Nook and nested badges, collection tabs, mobile sort toggle/outside tap/selection/keyboard; zero external requests.');
    } finally {
        if (browser) await browser.close();
        await new Promise(resolve => server.close(resolve));
    }
})().catch(error => { console.error(error); process.exitCode = 1; });
