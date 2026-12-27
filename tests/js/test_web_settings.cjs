'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { appScripts, appScriptsWith, pageHtml, pageScripts, readScripts } = require('./page_scripts.cjs');
const {
    FakeElement,
    ROOT,
    browserContext,
    immediateComponent,
    loadScripts,
    test,
    run,
} = require('./web_harness.cjs');

test('a listbox menu marks a row only once the keyboard or mouse is on one', () => {
    const context = browserContext();
    context.innerHeight = 800;
    const { nookSelect } = loadScripts(context, ['settings.js'], '({nookSelect})');
    let chosen = 'es';
    const menu = nookSelect({ label: 'Language', options: () => [{ value: 'en', label: 'English' }, { value: 'es', label: 'Spanish' }], value: () => chosen, choose: value => { chosen = value; } });
    const trigger = { focus() {}, getBoundingClientRect: () => ({ top: 100, bottom: 130 }) };
    Object.assign(menu, { $el: { closest: () => null }, $refs: { trigger }, $nextTick() {} });
    const press = key => menu.key({ key, preventDefault() {}, stopPropagation() {} });

    menu.toggle(false);
    assert.deepEqual([menu.open, menu.active, menu.moved], [true, 1, false], 'the chosen row has its check mark');
    press('ArrowUp');
    assert.deepEqual([menu.active, menu.moved], [0, true]);
    press('Enter');
    assert.deepEqual([menu.open, chosen], [false, 'en']);
    menu.toggle(false);
    assert.equal(menu.moved, false, 'opening it again starts afresh');
    menu.toggle();
    menu.toggle(true);
    assert.deepEqual([menu.open, menu.moved], [true, true], 'opened from the keyboard');
});

test('theme color helpers and catalog generate complete deterministic themes', () => {
    const context = browserContext();
    const exported = loadScripts(
        context,
        ['themes.js'],
        '({_hexToRgb, _rgbToHex, _rgbToHsl, _hslToRgb, _adjustL, _mix, _rgba, _surface, _generateTheme, THEME_SEEDS, THEMES})',
    );

    assert.deepEqual(Array.from(exported._hexToRgb('#1d9bf0')), [29, 155, 240]);
    assert.equal(exported._rgbToHex(29, 155, 240), '#1d9bf0');
    const hsl = exported._rgbToHsl(29, 155, 240);
    const rgb = exported._hslToRgb(...hsl);
    assert.equal(exported._rgbToHex(...rgb), '#1d9bf0');
    assert.equal(exported._mix('#000000', '#ffffff', 0.5), '#808080');
    assert.equal(exported._rgba('#010203', 0.5), 'rgba(1,2,3,0.5)');
    assert.match(exported._adjustL('#000000', 10), /^#[0-9a-f]{6}$/);
    assert.match(exported._surface('#000000', '#71767b', 8), /^#[0-9a-f]{6}$/);

    const themeKeys = Object.keys(exported.THEMES);
    assert.ok(themeKeys.length >= 15);
    assert.deepEqual(themeKeys, Object.keys(exported.THEME_SEEDS));
    for (const theme of Object.values(exported.THEMES)) {
        for (const key of [
            '--bg-primary',
            '--bg-secondary',
            '--text-primary',
            '--text-secondary',
            '--border-color',
            '--accent-color',
            '--danger-color',
            '--destructive-color',
        ]) {
            assert.ok(theme[key], `missing ${key}`);
        }
    }
    assert.ok(exported.THEMES['classic-dark']._accents.length >= 6);
    // Classic danger is the like pink, so Delete uses X's red; other themes reuse their danger red.
    assert.equal(exported.THEMES['classic-dark']['--destructive-color'], '#f4212e');
    assert.equal(exported.THEMES['classic-light']['--destructive-color'], '#f4212e');
    assert.equal(exported.THEMES['classic-light']['--danger-color'], '#f91880');
    assert.equal(exported.THEMES.dracula['--destructive-color'], exported.THEMES.dracula['--danger-color']);
});

test('demo follows system appearance until an explicit theme is chosen', () => {
    for (const dark of [false, true]) {
        const context = browserContext();
        context.window.TWEETNOOK_DEMO = true;
        let onChange;
        const scheme = {
            matches: dark,
            addEventListener(name, callback) {
                assert.equal(name, 'change');
                onChange = callback;
            },
        };
        context.window.matchMedia = query => {
            // Startup also asks whether this is a touch screen (zoom blocking).
            if (query === '(pointer: coarse)') return { matches: false };
            // And whether Nook should keep still.
            if (query === '(prefers-reduced-motion: reduce)') return { matches: false, addEventListener() {} };
            assert.equal(query, '(prefers-color-scheme: dark)');
            return scheme;
        };
        const { tweetApp } = loadScripts(context, appScripts(), '({tweetApp})');
        const start = () => {
            const app = immediateComponent(tweetApp());
            app.fetchSetup = async () => {};
            app.fetchNotices = async () => {};
            app.fetchActivityStatus = async () => {};
            app.fetchTweets = async () => {};
            app.fetchAutomatedTagging = async () => {};
            app.initApp();
            return app;
        };
        const app = start();
        assert.equal(app.currentTheme, dark ? 'classic-dark' : 'classic-light');
        assert.equal(app.darkMode, dark);
        assert.equal(context.__state.cssProperties.get('color-scheme'), dark ? 'dark' : 'light');
        assert.equal(context.__state.themeColor.content, dark ? '#000000' : '#ffffff');
        assert.equal(context.__state.rootClasses.has('light'), !dark);
        assert.equal(context.localStorage.getItem('tvx-theme'), null);
        assert.equal(app.splitPanel, true);
        assert.equal(app.shouldUseSplitPanel(), true);
        context.window.innerWidth = 390;
        assert.equal(app.shouldUseSplitPanel(), false);

        scheme.matches = !dark;
        onChange();
        assert.equal(app.currentTheme, dark ? 'classic-light' : 'classic-dark');
        assert.equal(context.__state.cssProperties.get('color-scheme'), dark ? 'light' : 'dark');
        assert.equal(context.__state.themeColor.content, dark ? '#ffffff' : '#000000');
        assert.equal(context.localStorage.getItem('tvx-theme'), null);
        assert.equal(start().currentTheme, app.currentTheme);

        app.applyTheme('classic-light');
        assert.equal(context.localStorage.getItem('tvx-theme'), 'classic-light');
        scheme.matches = true;
        onChange();
        assert.equal(app.currentTheme, 'classic-light');
        assert.equal(start().currentTheme, 'classic-light');
    }
});

test('desktop split-panel defaults respect saved layout and theme choices in demos and local archives', () => {
    for (const isDemo of [false, true]) {
        for (const savedSplit of [null, 'false', 'true']) {
            const context = browserContext();
            context.window.TWEETNOOK_DEMO = isDemo;
            context.localStorage.setItem('tvx-theme', 'classic-dark');
            if (savedSplit !== null) context.localStorage.setItem('tvx-split-panel', savedSplit);
            const { tweetApp } = loadScripts(context, appScripts(), '({tweetApp})');
            const app = immediateComponent(tweetApp());
            app.fetchSetup = async () => {};
            app.fetchNotices = async () => {};
            app.fetchActivityStatus = async () => {};
            app.fetchTweets = async () => {};
            app.fetchAutomatedTagging = async () => {};
            app.initApp();
            assert.equal(app.currentTheme, 'classic-dark');
            assert.equal(context.__state.cssProperties.get('color-scheme'), 'dark');
            assert.equal(context.__state.themeColor.content, '#000000');
            assert.equal(app.splitPanel, savedSplit === null ? true : savedSplit === 'true');
        }
    }
});

test('tweet app starts with coherent list, panel, modal, and theme state', () => {
    const context = browserContext();
    const { tweetApp, statsDialog } = loadScripts(
        context,
        appScripts(),
        '({tweetApp, statsDialog})',
    );
    const app = immediateComponent(tweetApp());
    assert.equal(app.viewMode, 'list');
    assert.equal(app.nextCursor, null);
    assert.equal(app.collectionFilter, 'likes');
    assert.equal(app.sortOrder, 'liked_latest');
    assert.equal(app.panelMode, null);
    assert.deepEqual(Array.from(app.panelStack), []);
    assert.equal(vm.runInContext('tagDialog()', context).tagModalOpen, false);
    assert.equal(app.currentTheme, 'classic-light');
    assert.equal(app.showStatsModal, false);
    const stats = statsDialog();
    assert.equal(stats.showEmptyUnavailableReasons, false);
    assert.equal(stats.statsGeneratedAt, null);
    assert.equal(stats.statsRefreshing, false);
    assert.ok(Object.keys(app.THEMES).length >= 15);
    assert.equal(app.avatarUrl('user/42'), '/api/v1/authors/user%2F42/avatar?v=3');
});

test('saving the avatar download setting changes avatar URLs, here and after reloads', async () => {
    const context = browserContext();
    const values = { sync: { collections: ['likes'] }, web: { fetch_avatars: false, avatar_cache_limit_mb: 512 } };
    context.fetch = async () => ({ ok: true, json: async () => ({ values, explicit: [] }) });
    const app = immediateComponent(loadScripts(context, appScriptsWith('settings.js'), 'tweetApp')());
    await app.changeConfig({ 'web.avatar_cache_limit_mb': 256 });
    assert.equal(app.avatarUrl('42'), '/api/v1/authors/42/avatar?v=3', 'other settings keep cached avatars');
    await app.changeConfig({ 'web.fetch_avatars': true });
    const revision = context.localStorage.getItem('tweetnook.avatar-revision');
    assert.ok(revision);
    assert.equal(app.avatarUrl('42'), `/api/v1/authors/42/avatar?v=3&r=${revision}`);
    const reload = browserContext();
    reload.localStorage.setItem('tweetnook.avatar-revision', revision);
    const reloaded = immediateComponent(loadScripts(reload, appScripts(), 'tweetApp')());
    assert.equal(reloaded.avatarUrl('42'), `/api/v1/authors/42/avatar?v=3&r=${revision}`);
});

test('themes, accents, fonts, sizes, and split panel persist preferences', () => {
    const context = browserContext();
    const { tweetApp } = loadScripts(
        context,
        appScripts(),
        '({tweetApp})',
    );
    const app = immediateComponent(tweetApp());

    app.applyTheme('dracula');
    assert.equal(context.__state.themeColor.content, '#282a36');
    assert.equal(context.__state.cssProperties.get('color-scheme'), 'dark');
    app.applyTheme('classic-light');
    assert.equal(app.currentTheme, 'classic-light');
    assert.equal(context.__state.cssProperties.get('--bg-primary'), '#ffffff');
    assert.ok(context.__state.rootClasses.has('light'));
    assert.equal(context.localStorage.getItem('tvx-theme'), 'classic-light');
    assert.equal(context.__state.themeColor.content, '#ffffff');
    assert.equal(context.__state.cssProperties.get('color-scheme'), 'light');

    const accent = app.THEMES['classic-light']._accents[1];
    app.setAccent(accent);
    assert.equal(context.__state.cssProperties.get('--accent-color'), accent.color);
    app.setFont('inter', '"Inter", sans-serif');
    assert.equal(context.__state.appendedLinks.length, 0);
    app.setFontSize('large', '18px');
    assert.equal(context.__state.cssProperties.get('--font-size-base'), '18px');
    assert.equal(app.setTweetDensity, undefined);

    app.panelStack = [{ type: 'thread' }];
    app.panelMode = 'thread';
    app.toggleSplitPanel(false);
    assert.deepEqual(Array.from(app.panelStack), []);
    assert.equal(app.panelMode, null);
});

test('tag settings bound rendered rows and reuse archive-wide counts for large catalogs', () => {
    const { nookTagsPage } = loadScripts(browserContext(), ['settings.js'], '({nookTagsPage})');
    const page = nookTagsPage();
    let reads = 0;
    page.globalTags = Array.from({ length: 20000 }, (_, index) => ({
        tag: `Tag ${String(index).padStart(5, '0')}`,
        get count() { reads++; return index + 1; },
    }));
    assert.equal(page.rows().length, 100);
    assert.equal(page.rows()[0].tag, 'Tag 19999');
    assert.equal(page.pageCount(), 200);
    assert.equal(page.pageLabel(), '1–100 of 20,000 tags');
    assert.equal(page.share(20000), 100);
    assert.equal(page.share(1), 4);
    assert.equal(page.countOf('Tag 19999'), 20000);
    const warmedReads = reads;
    const seen = new Set();
    for (let index = 1; index <= page.pageCount(); index++) {
        page.page = index;
        for (const tag of page.rows()) {
            seen.add(tag.tag);
            page.share(index);
            page.countOf(tag.tag);
        }
    }
    assert.equal(seen.size, 20000);
    assert.equal(reads, warmedReads, 'paging and row bars must not rescan the catalog');
    assert.equal(page.globalTags[0].tag, 'Tag 00000', 'sorting must preserve the source array');

    // More tags than can be spread into Math.max() arguments.
    page.globalTags = Array.from({ length: 150000 }, (_, index) => ({ tag: `New ${index}`, count: index + 1 }));
    assert.equal(page.share(150000), 100);
    assert.equal(page.countOf('Tag 19999'), 0);
    assert.equal(page.countOf('New 149999'), 150000);
});

test('tag settings search all pages and preserve merge selection through paging and refreshes', async () => {
    const context = browserContext();
    const requests = [];
    context.fetch = async (url, options) => { requests.push([url, options]); return { ok: true }; };
    const { nookTagsPage } = loadScripts(context, ['settings.js'], '({nookTagsPage})');
    const watchers = new Map();
    let listFocused = 0;
    const page = Object.assign(nookTagsPage(), {
        globalTags: Array.from({ length: 205 }, (_, index) => ({ tag: `Tag ${String(index).padStart(3, '0')}`, count: index + 1 })),
        $watch: (key, callback) => watchers.set(key, callback),
        $root: { scrollTop: 500 },
        $refs: { tagList: { focus() { listFocused++; } } },
        $nextTick: callback => callback(),
    });
    page.init();
    page.toggleSelect();
    page.toggle('Tag 204');
    page.changePage(1);
    assert.equal(page.currentPage(), 2);
    assert.equal(page.$root.scrollTop, 0);
    assert.equal(listFocused, 1);
    page.toggle(page.rows()[0].tag);
    page.changePage(1);
    assert.equal(page.rows().length, 5);
    assert.equal(page.pageLabel(), '201–205 of 205 tags');
    page.query = 'TAG 000';
    watchers.get('query')();
    assert.equal(page.currentPage(), 1);
    assert.equal(page.rows().length, 1);
    assert.equal(page.rows()[0].tag, 'Tag 000');
    assert.equal(page.selected.length, 2);
    page.query = '';
    watchers.get('query')();
    page.sort = 'name';
    watchers.get('sort')();
    assert.equal(page.rows()[0].tag, 'Tag 000');
    page.changePage(1);
    page.changePage(1);
    page.globalTags = page.globalTags.slice(0, 100);
    assert.equal(page.rows().length, 100, 'a shrinking result set must not leave a blank page');
    watchers.get('globalTags')();
    assert.equal(page.page, 1);
    page.globalTags = [{ tag: 'Tag 204', count: 205 }, { tag: 'Tag 104', count: 105 }];
    watchers.get('globalTags')();
    page.keep = 'Tag 204';
    page.fetchGlobalTags = async () => { page.globalTags = [{ tag: 'Tag 204', count: 310 }]; };
    await page.submitMerge();
    assert.equal(requests[0][0], '/api/tags/merge');
    assert.deepEqual(JSON.parse(requests[0][1].body), { primary_tag: 'Tag 204', merge_tags: ['Tag 104'] });
    assert.equal(page.countOf('Tag 204'), 310);
    assert.equal(page.selected.length, 0);
    page.confirmDelete = 'Tag 204';
    await page.deleteTag();
    assert.equal(page.rows().length, 0);
    assert.equal(page.countOf('Tag 204'), 0);
    assert.equal(page.globalTags.length, 0);
});

test('tag settings only mount when open and expose accessible bounded page controls', () => {
    const html = pageHtml();
    assert.match(html, /<template x-if="showSettingsModal && settingsTab === 'tags'">/);
    assert.match(html, /<template x-for="tag in rows\(\)"/);
    assert.match(html, /aria-label="Tag pages" x-show="filteredRows\(\).length > pageSize"/);
    assert.match(html, /:disabled="currentPage\(\) <= 1" @click="changePage\(-1\)"/);
    assert.match(html, /:disabled="currentPage\(\) >= pageCount\(\)" @click="changePage\(1\)"/);
});

test('global tag deletion encodes slashes and reserved characters in the submitted label', async () => {
    const context = browserContext();
    const requests = [];
    context.fetch = async (url, options) => { requests.push([url, options.method]); return { ok: true }; };
    const { nookTagsPage } = loadScripts(context, ['settings.js'], '({nookTagsPage})');
    const page = Object.assign(nookTagsPage(), { $nextTick: callback => callback() });
    page.globalTags = [{ tag: 'UI/UX ?#%', count: 2 }, { tag: 'Keep', count: 1 }];
    page.confirmDelete = 'UI/UX ?#%';

    await page.deleteTag();

    assert.deepEqual(requests, [['/api/tags/UI%2FUX%20%3F%23%25', 'DELETE']]);
    assert.deepEqual(Array.from(page.globalTags, tag => tag.tag), ['Keep']);
    assert.equal(page.confirmDelete, null);
    assert.equal(page.busy, false);
});

// config.toml as the server keeps it. Requests are recorded, and wait for `answered` when it's set.
async function configApp(names = '{}', url = '/') {
    const context = browserContext(url);
    const loaded = loadScripts(context, appScriptsWith('settings.js'), `({tweetApp, ...${names}})`);
    const app = immediateComponent(loaded.tweetApp());
    const defaults = {
        auth: { auth_token: null },
        sync: { page_delay: 2, reply_linked_depth: 0, collections: ['bookmarks', 'likes'] },
        check: { enabled: true, cadence: 'weekly', time: '04:00', weekday: 0, day_of_month: 1 },
        web: { host: '127.0.0.1', port: 8000, fetch_avatars: true, password_hash: null },
        database: { cache_size_kb: 524288 },
        tagging: { api_key: null, enabled: false },
        agent_tagging: { instructions: '' },
    };
    const server = { values: plain(defaults), explicit: [], sent: [], refuse: '', routes: {} };
    const reply = (ok, body) => ({ ok, json: async () => plain(body) });
    context.fetch = async (url, options = {}) => {
        if (url === '/api/config/schema') return reply(true, { blacklist: [], groups: [], labels: {} });
        if (url === '/api/config/defaults') return reply(true, defaults);
        if (url in server.routes) return reply(true, server.routes[url]);
        if (url !== '/api/config') return reply(false, {});
        if (options.method === 'POST') {
            const { changes } = JSON.parse(options.body);
            server.sent.push(changes);
            await server.answered;
            if (server.refuse) return reply(false, { detail: { message: server.refuse } });
            for (const [path, value] of Object.entries(changes)) {
                const [section, key] = path.split('.');
                server.values[section][key] = value ?? defaults[section][key];
                server.explicit = server.explicit.filter(item => item !== path);
                if (value !== null) server.explicit.push(path);
            }
        }
        return reply(true, { values: server.values, explicit: server.explicit });
    };
    await app.fetchConfig();
    return { app, server, context, ...loaded };
}
const plain = value => JSON.parse(JSON.stringify(value));
const immediate = () => new Promise(resolve => setImmediate(resolve));

test('a setting saves as it changes, one request at a time and only what changed', async () => {
    const { app, server } = await configApp();
    assert.equal(app.configData.web.port, 8000);
    assert.deepEqual(plain(app.nookSyncCollections), ['bookmarks', 'likes']);
    // Each request waits for the promise that stands when it is sent.
    const held = () => { let answer; server.answered = new Promise(resolve => { answer = resolve; }); return answer; };
    const answerFirst = held();

    const saving = app.changeConfig({ 'web.port': 9000 });
    app.changeConfig({ 'sync.page_delay': 3 });
    app.changeConfig({ 'sync.page_delay': 4 });
    assert.deepEqual(server.sent, [{ 'web.port': 9000 }]);
    assert.equal(app.configData.sync.page_delay, 4, 'the page shows the choice at once');
    assert.equal(app.settingsSaved, false);
    const answerSecond = held();
    answerFirst();
    await immediate();
    assert.deepEqual(server.sent, [{ 'web.port': 9000 }, { 'sync.page_delay': 4 }]);
    assert.equal(app.configData.sync.page_delay, 4, 'the first answer must not bring back the old value');
    answerSecond();
    await saving;
    assert.equal(app.configData.sync.page_delay, 4);
    assert.equal(app.configSaving, false);
    assert.equal(app.settingsSaved, true);
});

test('a refused setting goes back to the saved one, and says why on its page', async () => {
    const { app, server, nookSettingsError } = await configApp('{nookSettingsError}');
    server.refuse = 'The disk is full';
    await app.changeConfig({ 'web.port': 7000 });
    assert.equal(app.configData.web.port, 8000);
    assert.equal(app.settingsSaved, false);
    app.settingsTab = 'advanced';
    assert.equal(nookSettingsError(app), 'The disk is full');
    app.settingsTab = 'tags';
    assert.equal(nookSettingsError(app), '');

    server.refuse = '';
    await app.changeConfig({ 'web.port': 7000 });
    assert.equal(app.configError, '');
    assert.equal(server.values.web.port, 7000);
});

test('fields save when left, in the unit stored, and an unusable one goes back', async () => {
    const { app, server, nookConfigTyped, nookConfigReset, nookConfigChanged } = await configApp('{nookConfigTyped, nookConfigReset, nookConfigChanged}');
    const cache = { path: 'database.cache_size_kb', type: 'number', scale: 1024 };
    const typed = (value, valid = true) => ({ value, checkValidity: () => valid });
    for (const input of [typed(''), typed('-1', false), typed('512')]) {
        nookConfigTyped(app, cache, input);
        assert.equal(input.value, 512);
    }
    assert.deepEqual(server.sent, []);

    nookConfigTyped(app, cache, typed('768'));
    await immediate();
    assert.deepEqual(server.sent, [{ 'database.cache_size_kb': 786432 }]);
    assert.equal(nookConfigChanged(app, cache), true);
    await nookConfigReset(app, cache);
    assert.deepEqual(server.sent.at(-1), { 'database.cache_size_kb': null });
    assert.equal(app.configData.database.cache_size_kb, 524288);
    assert.equal(nookConfigChanged(app, cache), false);

    nookConfigTyped(app, { path: 'web.host', type: 'text', scale: 1 }, typed(' 0.0.0.0 '));
    await immediate();
    assert.deepEqual(server.sent.at(-1), { 'web.host': '0.0.0.0' });
});

test('restoring defaults leaves logins, passwords, keys and agent rules alone', async () => {
    const { app, server, nookRestoreDefaults } = await configApp('{nookRestoreDefaults}');
    server.explicit = [
        'auth.auth_token', 'web.password_hash', 'web.app_password', 'web.read_only_app_password',
        'tagging.api_key', 'agent_tagging.instructions', 'tagging.enabled', 'sync.page_delay', 'web.port',
    ];
    await app.fetchConfig();
    // The pages that keep their own copies, before and after the restore.
    const copies = (cadence, enabled) => {
        server.routes['/api/activity/schedule'] = { config: { enabled: true, cadence } };
        server.routes['/api/automated-tagging'] = { installed: true, accounting: {}, values: { enabled, api_mode: 'free' } };
    };
    copies('monthly', true);
    await Promise.all([app.fetchScheduleSettings(), app.fetchAutomatedTagging()]);
    copies('daily', false);
    await nookRestoreDefaults(app);
    await immediate();
    assert.deepEqual([app.scheduleForm.cadence, app.automatedTagging.enabled], ['daily', false], 'every page shows the defaults');
    assert.deepEqual(server.sent, [{ 'tagging.enabled': null, 'sync.page_delay': null, 'web.port': null }]);
});

test('switches save booleans, or 0 and 1 for a number behind a switch', async () => {
    const { app, server, nookConfigToggle } = await configApp('{nookConfigToggle}');
    assert.match(pageHtml(), /role="switch"[^>]*:aria-checked="nookConfigOn\(\$data, field\)"[^>]*@click="nookConfigToggle\(\$data, field\)"/);
    await nookConfigToggle(app, { path: 'web.fetch_avatars' });
    await nookConfigToggle(app, { path: 'web.fetch_avatars' });
    await nookConfigToggle(app, { path: 'sync.reply_linked_depth' });
    await nookConfigToggle(app, { path: 'sync.reply_linked_depth' });
    assert.deepEqual(server.sent, [
        { 'web.fetch_avatars': false }, { 'web.fetch_avatars': true },
        { 'sync.reply_linked_depth': 1 }, { 'sync.reply_linked_depth': 0 },
    ]);
});

test('the mobile viewer requests edge-to-edge layout and restores the original viewport settings', () => {
    const context=browserContext(),meta=new FakeElement('meta',[['content','width=device-width, initial-scale=1.0, viewport-fit=contain']]);
    context.document.querySelector=selector=>selector==='meta[name="viewport"]'?meta:null;
    const app=loadScripts(context,appScripts(),'tweetApp')();
    app.setLightboxViewport(true);assert.equal(meta.getAttribute('content'),'width=device-width, initial-scale=1.0, viewport-fit=cover');
    app.setLightboxViewport(true);app.setLightboxViewport(false);
    assert.equal(meta.getAttribute('content'),'width=device-width, initial-scale=1.0, viewport-fit=contain');
});

test('syncs and checks share their schedule rows, each saving to its own place', async () => {
    const { app, server, context, nookSyncPlan, nookCheckPlan } = await configApp('{nookSyncPlan, nookCheckPlan}');
    const check = nookCheckPlan(app), sync = nookSyncPlan(app);
    assert.deepEqual(plain(sync.cadences.map(cadence => cadence.value)), ['hours', 'daily', 'weekly', 'monthly']);
    assert.deepEqual(plain(check.cadences.map(cadence => cadence.value)), ['daily', 'weekly', 'monthly'], 'a check is never hourly');
    assert.equal(check.get('time'), '04:00');
    check.set({ cadence: 'monthly' });
    assert.deepEqual(server.sent, [{ 'check.cadence': 'monthly' }]);

    let saved = { enabled: true, cadence: 'daily', time: '03:00', randomize_time: true, random_offset_min_hours: 0, random_offset_max_hours: 2 };
    let refuse = false;
    const puts = [];
    context.fetch = async (url, options = {}) => {
        assert.equal(url, '/api/activity/schedule');
        if (options.method === 'PUT') {
            puts.push(JSON.parse(options.body));
            if (refuse) return { ok: false, json: async () => ({ detail: { message: 'The disk is full' } }) };
            saved = puts.at(-1);
        }
        return { ok: true, json: async () => ({ config: saved }) };
    };
    await app.fetchScheduleSettings();
    await sync.set({ cadence: 'weekly', weekday: 4 });
    assert.deepEqual([puts.length, puts[0].cadence, puts[0].weekday], [1, 'weekly', 4]);
    assert.equal(sync.get('cadence'), 'weekly');

    // A delay window the wrong way round waits on the page until its other end is put right.
    await sync.set({ random_offset_min_hours: 5 });
    assert.equal(puts.length, 1);
    assert.equal(sync.get('random_offset_min_hours'), 5);
    await sync.set({ random_offset_max_hours: 6 });
    assert.deepEqual([puts.length, puts[1].random_offset_min_hours, puts[1].random_offset_max_hours], [2, 5, 6]);

    refuse = true;
    await sync.set({ time: '09:00' });
    assert.equal(sync.get('time'), '03:00');
    assert.equal(app.scheduleError, 'The disk is full');
});

test('What to sync is a list of check boxes, and the last one stays on', () => {
    const html = pageHtml();
    for (const key of ['bookmarks', 'likes', 'tweets']) {
        const row = html.split('\n').find(line => line.includes('nook-set-choice') && line.includes(`nookToggleSyncCollection($data, '${key}')`));
        assert.ok(row, key);
        assert.ok(row.includes('role="checkbox"'));
        assert.ok(row.includes(`:aria-checked="nookSyncCollections.includes('${key}')"`));
        assert.ok(row.includes(`:disabled="nookSyncCollections.length === 1 && nookSyncCollections[0] === '${key}'"`));
    }
});

test('Settings uses its own controls, never native check boxes or selects', () => {
    const dir = path.join(ROOT, 'tweetnook', 'web', 'fragments', 'settings');
    for (const name of fs.readdirSync(dir)) {
        const markup = fs.readFileSync(path.join(dir, name), 'utf8');
        // A visually hidden native check box also scrolls the dialog when it's focused.
        assert.doesNotMatch(markup, /type="checkbox"|<select\b/, name);
    }
});

test('offline fonts use local families, permission-based discovery, and no stylesheets', async () => {
    const context = browserContext();
    const { tweetApp } = loadScripts(context, appScripts(), '({ tweetApp })');
    const component = immediateComponent(tweetApp());
    assert.ok(!component.canDiscoverFonts());
    assert.ok(!component.fontOptions().some(option => option.value === 'load'));
    context.window.isSecureContext = true;
    context.window.queryLocalFonts = async () => [
        { family: 'Zed' }, { family: 'Alpha' }, { family: 'Alpha' },
    ];
    assert.equal(component.fontOptions().at(-1).value, 'load');
    await component.selectFont('load');
    assert.equal(component.fontFamily, 'system', 'loading the list picks nothing');
    assert.equal(component.installedFonts.length, 2);
    assert.equal(component.fontDiscoveryBusy, false);
    component.selectFont('local:Alpha');
    assert.equal(context.document.body.style.fontFamily, '"Alpha", sans-serif');
    assert.equal(context.__state.stored.get('tvx-font'), 'local:Alpha');
    component.setFont('local:My "Font"', component.localFontFamily('My "Font"'));
    assert.equal(component.fontFamily, 'local:My "Font"');
    assert.match(context.document.body.style.fontFamily, /\\22 /);
    assert.ok(component.fontChoices().some(font => font.key === component.fontFamily));
    context.window.queryLocalFonts = async () => { throw { name: 'NotAllowedError' }; };
    await component.discoverFonts();
    assert.match(component.fontDiscoveryMessage, /wasn’t allowed/);
    assert.equal(component.fontDiscoveryBusy, false);
    assert.equal(context.__state.appendedLinks.length, 0);
});

test('the font dropdown shows each name in its own font and saves the one picked', () => {
    const context = browserContext();
    const { tweetApp } = loadScripts(context, appScripts(), '({ tweetApp })');
    const component = immediateComponent(tweetApp());
    const options = component.fontOptions();
    assert.equal(options[0].label, 'Theme Default (Chirp)');
    assert.ok(options.every(option => option.font));
    component.selectFont('serif');
    assert.equal(component.fontFamily, 'serif');
    assert.equal(context.document.body.style.fontFamily, options.find(option => option.value === 'serif').font);
    assert.equal(context.localStorage.getItem('tvx-font'), 'serif');
    assert.equal(context.localStorage.getItem('tvx-font-family'), context.document.body.style.fontFamily);
    assert.equal(component.settingsSaved, true);
    component.selectFont('missing');
    assert.equal(component.fontFamily, 'serif');
});

test('settings for later menus are requested after the first feed page', async () => {
    const context = browserContext();
    const requests = [];
    let answerFeed;
    context.fetch = url => {
        requests.push(url);
        if (url.startsWith('/api/v1/tweets?')) return new Promise(resolve => { answerFeed = resolve; });
        return new Promise(() => {});
    };
    const { tweetApp, nookLoadSyncCollections } = loadScripts(
        context, appScriptsWith('header.js'), '({tweetApp, nookLoadSyncCollections})',
    );
    const app = immediateComponent(tweetApp());
    app.fetchNotices = async () => {};
    app.fetchActivityStatus = async () => {};
    app.initApp();
    const html = pageHtml();
    assert.ok(html.includes('afterStartupFeed(() => nookLoadSyncCollections($data))'));
    app.afterStartupFeed(() => nookLoadSyncCollections(app));
    await new Promise(resolve => setImmediate(resolve));
    assert.ok(!requests.includes('/api/config'));
    answerFeed({ ok: false, status: 409, json: async () => ({}) });
    await new Promise(resolve => setImmediate(resolve));
    assert.ok(requests.includes('/api/config'), 'a refused first page still releases them');
});

test('Settings opens on Sync, its pages are in order, and links to pages that moved still work', async () => {
    const html = pageHtml();
    const keys = ['sync', 'tags', 'addons', 'appearance', 'access', 'notifications', 'logs', 'advanced', 'about'];
    const context = browserContext();
    const loaded = loadScripts(context, appScriptsWith('settings.js'), '({tweetApp, NOOK_SETTINGS_PAGES, NOOK_SETTINGS_MOVED})');
    assert.deepEqual(Object.keys(loaded.NOOK_SETTINGS_PAGES), keys);
    const positions = keys.map(key => html.indexOf(`id="nook-nav-${key}"`));
    assert.ok(positions.every(index => index >= 0));
    assert.deepEqual(positions, [...positions].sort((a, b) => a - b));
    for (const key of keys) {
        assert.match(html, new RegExp(`@click="nookSettingsNavigate\\(\\$data, '${key}'\\)"`));
        assert.ok(html.includes(`data-settings-page="${key}"`), key);
    }
    assert.equal(loaded.tweetApp().settingsTab, 'sync');

    // Opens the page a link names; a link that names none leaves Settings closed.
    const opened = async search => {
        const { app, context, nookSettingsInit } = await configApp('{nookSettingsInit}', `/${search}`);
        context.window.matchMedia = () => ({ matches: false });
        app.fetchSetup = async () => {};
        nookSettingsInit(app);
        return app.showSettingsModal && [app.settingsTab, app.nookSettingsDetail, app.nookAddonRequested || ''];
    };
    for (const [old, page] of [['schedule', 'sync'], ['config', 'advanced'], ['setup', 'access'], ['tags', 'tags']]) {
        assert.deepEqual(await opened(`?settings=${old}`), [page, true, ''], old);
    }
    assert.deepEqual(await opened('?settings=automated-tagging'), ['addons', true, 'automated-tagging']);
    assert.equal(await opened(''), false);
});

test('restored Settings logs catch up, resume a single poll and show results finished while closed', async () => {
    for (const state of ['failed', 'succeeded']) {
        const context = browserContext();
        const timers = new Map(), watchers = {};
        let nextTimer = 0, output = 'Likes: progress · 61 pages\n', result = {state: 'running'};
        const offsets = [];
        context.setTimeout = callback => { timers.set(++nextTimer, callback); return nextTimer; };
        context.clearTimeout = timer => timers.delete(timer);
        context.fetch = async url => {
            const { pathname, searchParams } = new URL(url, 'http://localhost');
            if (pathname === '/api/v1/runs/first-sync') return {ok: true, json: async () => ({...result})};
            if (pathname !== '/api/activity/runs/first-sync/log') return {ok: false, status: 404};
            const offset = Number(searchParams.get('offset'));
            offsets.push(offset);
            return {ok: true, text: async () => output.slice(offset), headers: {get: () => String(output.length)}};
        };
        const page = immediateComponent(loadScripts(context, ['settings.js'], 'nookLogsPage')());
        Object.assign(page, {showSettingsModal: true, settingsTab: 'logs', activityRuns: []});
        page.$watch = (key, callback) => { watchers[key] = callback; };
        page.init();
        await page.open({run_id: 'first-sync', state: 'running'});
        assert.equal(timers.size, 1);
        assert.equal(page.nookLogLines.length, 1);
        page.openFolds = [0];
        page.showSettingsModal = false;
        await watchers.showSettingsModal();
        assert.equal(timers.size, 0);
        output += 'Likes: progress · 173 pages\n';
        page.showSettingsModal = true;
        await watchers.showSettingsModal();
        assert.equal(page.nookLogLines.length, 2);
        assert.deepEqual([...page.openFolds], [0]);
        assert.equal(timers.size, 1);
        assert.ok(offsets[1] > 0); // Resume by offset without duplicating the restored log.
        const readsBeforeSameRun = offsets.length;
        await watchers['nookLogRun?.run_id']('first-sync', 'first-sync');
        assert.equal(offsets.length, readsBeforeSameRun); // Replacing metadata must not trigger a polling loop.
        assert.equal(timers.size, 1);
        const [timer, poll] = [...timers][0];
        timers.delete(timer);
        output += 'Media: progress · 10 files\n';
        await poll();
        assert.equal(page.nookLogLines.length, 3);
        assert.equal(timers.size, 1);
        page.showSettingsModal = false;
        await watchers.showSettingsModal();
        result = {state, finished_at: '2026-12-09T03:16:40.000Z',
            summary: state === 'failed' ? 'Storage is full. Free disk space, then resume.' : 'Complete'};
        output += result.summary + '\n';
        page.showSettingsModal = true;
        await watchers.showSettingsModal();
        assert.equal(page.nookLogRun.state, state);
        assert.equal(page.nookLogRun.finished_at, '2026-12-09T03:16:40.000Z');
        assert.equal(page.nookLogRun.summary, result.summary);
        assert.match(page.nookLogLines.at(-1).raw, new RegExp(result.summary));
        assert.equal(timers.size, 0);
        // Returning to the log tab also refreshes the restored view.
        page.settingsTab = 'appearance';
        await watchers.settingsTab();
        const reads = offsets.length;
        page.settingsTab = 'logs';
        await watchers.settingsTab();
        assert.equal(offsets.length, reads + 1);
        assert.equal(timers.size, 0);
    }
});

// A drawn page, as nookSettingsIndex walks it.
const node = (dataset, ...children) => ({ dataset, children });

test('Search settings finds rows by name first, then by what explains them', () => {
    const context = browserContext();
    const { tweetApp, nookSettingsFind, nookSettingsHits, nookSettingsOpenHit } = loadScripts(
        context, appScriptsWith('settings.js'), '({tweetApp, nookSettingsFind, nookSettingsHits, nookSettingsOpenHit})',
    );
    const { schema, defaults } = JSON.parse(fs.readFileSync(path.join(ROOT, 'demo', 'config.json'), 'utf8'));
    const root = node({},
        node({ settingsPage: 'sync' },
            node({ settingsSection: 'Schedule' },
                node({ setting: 'Repeat' }),
                // Pages are drawn when opened, so rows can still be inside a template.
                { dataset: {}, children: [], content: node({}, node({ setting: 'Time zone' }), node({ setting: 'Random delay' })) })),
        node({ settingsPage: 'addons' },
            node({ addon: 'automated-tagging', setting: 'Automated tagging', settingWords: 'gemini' }),
            node({ addon: 'ocr', setting: 'OCR', settingWords: 'read text images' })),
        node({ settingsPage: 'addons', settingsAddon: 'automated-tagging' }, node({ setting: 'Model' })),
        node({ settingsPage: 'access' }, node({ setting: 'Web password' })));
    context.document.getElementById = id => (id === 'nook-settings-detail' ? root : null);
    const search = (value, options = {}) => {
        const app = { configSchema: schema, configData: structuredClone(defaults), settingsSearch: '', automatedTaggingInstalled: false, ...options };
        nookSettingsFind(app, value);
        return Array.from(nookSettingsHits(app), hit => [hit.label, hit.where]);
    };
    assert.deepEqual(search('time zone'), [['Time zone', 'Sync']]);
    // "minute" is only in the tip beside Random delay.
    assert.deepEqual(search('minute'), [['Random delay', 'Sync']]);
    // A section's name finds its rows, and a page's name the page itself.
    assert.deepEqual(search('schedule'), [['Repeat', 'Sync'], ['Time zone', 'Sync'], ['Random delay', 'Sync']]);
    assert.deepEqual(search('sync')[0], ['Sync', '']);
    // Advanced comes from the schema, including rows another setting hides, and by config.toml name.
    assert.deepEqual(search('sync.reply_linked_limit'), [['Reply links per sync', 'Advanced']]);
    assert.deepEqual(search('memory-mapped'), [['Memory-mapped reads', 'Advanced']]);
    // Saved values and hidden fields never show up.
    assert.deepEqual(search('web.host'), []);
    assert.deepEqual(search('127.0.0.1'), []);

    assert.deepEqual(search('gemini'), []);
    assert.deepEqual(search('gemini', { automatedTaggingInstalled: true }), [['Automated tagging', 'Add-ons']]);
    const named = options => search('web password', options).map(([label]) => label);
    assert.ok(named().includes('Web password'));
    assert.ok(!named({ isDemo: true }).includes('Web password'), 'the demo has no Access page');
    assert.deepEqual(search('images'), [['OCR', 'Add-ons']]);
    assert.deepEqual(search('images', { isDemo: true }), [], 'nor add-ons, which need a server');
    assert.deepEqual(search('   '), []);

    // Picking a result closes the search and opens where it is.
    const pick = value => {
        const app = immediateComponent(tweetApp());
        Object.assign(app, { configSchema: schema, configData: structuredClone(defaults), automatedTaggingInstalled: true });
        for (const fetches of ['fetchSetup', 'fetchScheduleSettings', 'fetchConfig', 'fetchAccess']) app[fetches] = async () => {};
        nookSettingsFind(app, value);
        nookSettingsOpenHit(app, nookSettingsHits(app)[0]);
        return [app.settingsSearch, app.settingsTab, app.nookAddonRequested || ''];
    };
    assert.deepEqual(pick('time zone'), ['', 'sync', '']);
    assert.deepEqual(pick('web password'), ['', 'access', '']);
    assert.deepEqual(pick('gemini'), ['', 'addons', ''], "an add-on's own row is in the list");
    assert.deepEqual(pick('model'), ['', 'addons', 'automated-tagging'], 'a row on its page opens that page');
});

test('every info symbol has its text, and every text its symbol', () => {
    const { NOOK_SETTINGS_INFO, nookInfo } = loadScripts(browserContext(), appScripts(), '({NOOK_SETTINGS_INFO, nookInfo})');
    const used = new Set(Array.from(pageHtml().matchAll(/nookInfo\((['"])(.+?)\1\)/g), match => match[2]));
    assert.deepEqual([...used].sort(), Object.keys(NOOK_SETTINGS_INFO).sort());
    assert.equal(nookInfo('Page cache', ''), '');
    assert.match(nookInfo('Speed', 'Fast & slow'), /aria-label="About Speed"[\s\S]*Fast &amp; slow/);
    assert.doesNotMatch(pageHtml(), /<h2[^>]*>[^<]*<span class="nook-info"/, 'page titles carry no info symbol');
});

test('Advanced lists the fields no other page edits, in the schema\'s sections and units', () => {
    const { nookConfigSections, nookConfigFormat, nookConfigDisabled, nookConfigShown } = loadScripts(
        browserContext(), ['settings.js'], '({nookConfigSections, nookConfigFormat, nookConfigDisabled, nookConfigShown})',
    );
    const { schema, defaults } = JSON.parse(fs.readFileSync(path.join(ROOT, 'demo', 'config.json'), 'utf8'));
    const app = { configSchema: schema, configData: structuredClone(defaults) };
    const titles = () => Array.from(nookConfigSections(app), group => group.title);
    const fields = everything => Array.from(nookConfigSections(app, everything).flatMap(group => group.fields));
    const paths = everything => fields(everything).map(field => field.path);
    const field = name => fields(true).find(item => item.path === name);
    assert.deepEqual(titles(), ['Speed', 'When X limits requests', 'Linked posts', 'Checks', 'FxEmbed', 'Avatars', 'Database', 'Developer']);

    const editable = Object.entries(defaults).flatMap(([section, values]) => Object.keys(values).map(key => `${section}.${key}`))
        .filter(item => !schema.blacklist.includes(item));
    assert.deepEqual([...paths(true)].sort(), [...editable].sort());
    // Rows that only matter once another setting is on wait for it, and keep their value.
    assert.deepEqual(editable.filter(item => !paths().includes(item)).sort(), ['check.context_days', 'sync.reply_linked_limit']);
    app.configData.sync.reply_linked_limit = 3;
    app.configData.sync.reply_linked_depth = 1;
    app.configData.check.context_enabled = true;
    assert.deepEqual([...paths()].sort(), [...editable].sort());
    assert.equal(nookConfigShown(app, field('sync.reply_linked_limit')), 3);
    app.configData.fxtwitter.enabled = false;
    assert.ok(!paths().includes('check.context_days') && !paths().includes('fxtwitter.base_url'));
    assert.equal(nookConfigDisabled(app, field('check.detail_budget')), true);
    assert.equal(nookConfigDisabled(app, field('sync.page_delay')), false);

    assert.equal(field('web.analytics_refresh_time').type, 'time');
    assert.equal(nookConfigFormat(field('web.analytics_refresh_time'), '17:30'), '5:30 PM');
    assert.equal(field('sync.reply_linked_depth').type, 'switch');
    assert.deepEqual(plain(field('sync.reply_linked_limit').number), { min: 1, step: 1 });
    assert.equal(nookConfigShown(app, field('database.mmap_size_bytes')), 1024);
    assert.equal(nookConfigFormat(field('database.cache_size_kb'), 524288), '512 MiB');
    assert.equal(nookConfigFormat(field('sync.page_delay'), 2), '2 sec');

    // A field the schema doesn't know yet still shows, under its config.toml section.
    app.configData.web.new_option = true;
    const added = nookConfigSections(app).at(-1);
    assert.deepEqual([added.title, added.fields[0].label, added.fields[0].type], ['Web', 'New option', 'switch']);
});

test('all media layout preferences restore after initialization, with a safe default', () => {
    for (const saved of ['grid', 'carousel', 'date', 'invalid', null]) {
        const context = browserContext();
        if (saved !== null) context.localStorage.setItem('tvx-media-gallery', saved);
        const app = immediateComponent(loadScripts(context, appScripts(), 'tweetApp')());
        for (const method of ['fetchSetup', 'fetchNotices', 'fetchActivityStatus', 'fetchTweets', 'fetchAutomatedTagging']) app[method] = async () => {};
        app.initApp();
        assert.equal(app.mediaGallery, ['grid', 'carousel', 'date'].includes(saved) ? saved : 'date');
    }
});

test('verified badges show unless Appearance turned them off, and the choice is kept', () => {
    const start = saved => {
        const context = browserContext();
        if (saved !== null) context.localStorage.setItem('tvx-verified-badges', saved);
        const app = immediateComponent(loadScripts(context, appScripts(), 'tweetApp')());
        for (const method of ['fetchSetup', 'fetchNotices', 'fetchActivityStatus', 'fetchTweets', 'fetchAutomatedTagging']) app[method] = async () => {};
        app.initApp();
        const hidden = () => context.document.documentElement.classList.contains('hide-verified-badges');
        return { app, context, hidden };
    };
    for (const saved of [null, 'on', 'invalid']) {
        const { app, hidden } = start(saved);
        assert.equal(app.verifiedBadges, true, `saved ${saved}`);
        assert.equal(hidden(), false, `saved ${saved}`);
    }
    const { app, context, hidden } = start('off');
    assert.equal(app.verifiedBadges, false);
    assert.equal(hidden(), true);
    app.setVerifiedBadges(true);
    assert.equal(hidden(), false);
    assert.equal(context.localStorage.getItem('tvx-verified-badges'), 'on');
    app.setVerifiedBadges(false);
    assert.equal(hidden(), true);
    assert.equal(context.localStorage.getItem('tvx-verified-badges'), 'off');
});

test('blue badges take the accent color unless Appearance turned it off, and the choice is kept', () => {
    const start = saved => {
        const context = browserContext();
        if (saved !== null) context.localStorage.setItem('tvx-tint-verified-badges', saved);
        const app = immediateComponent(loadScripts(context, appScripts(), 'tweetApp')());
        for (const method of ['fetchSetup', 'fetchNotices', 'fetchActivityStatus', 'fetchTweets', 'fetchAutomatedTagging']) app[method] = async () => {};
        app.initApp();
        const has = name => context.document.documentElement.classList.contains(name);
        return { app, context, has };
    };
    for (const saved of [null, 'on', 'invalid']) {
        const { app, has } = start(saved);
        assert.equal(app.tintVerifiedBadges, true, `saved ${saved}`);
        assert.equal(has('untinted-verified-badges'), false, `saved ${saved}`);
    }
    const { app, context, has } = start('off');
    assert.equal(app.tintVerifiedBadges, false);
    assert.equal(has('untinted-verified-badges'), true);
    assert.equal(has('hide-verified-badges'), false);
    app.setTintVerifiedBadges(true);
    assert.equal(has('untinted-verified-badges'), false);
    assert.equal(context.localStorage.getItem('tvx-tint-verified-badges'), 'on');
    app.setTintVerifiedBadges(false);
    assert.equal(has('untinted-verified-badges'), true);
    assert.equal(context.localStorage.getItem('tvx-tint-verified-badges'), 'off');
});

test('About loads the version once and reports a failed request', async () => {
    const html = pageHtml();
    assert.match(html, /x-show="settingsTab === 'about'"/);
    assert.match(html, /aboutData\.version/);
    assert.doesNotMatch(html, /Copy details/);
    assert.doesNotMatch(html, /rrika/);

    const context = browserContext();
    const requests = [];
    let reply = { ok: false, status: 500, json: async () => ({}) };
    context.fetch = async url => { requests.push(url); return reply; };
    const { aboutMethods, nookAboutSince } = loadScripts(context, ['features/about.js'], '({aboutMethods, nookAboutSince})');
    const about = aboutMethods();

    await about.fetchAbout();
    assert.equal(about.aboutError, true);
    assert.equal(about.aboutData, null);

    reply = { ok: true, json: async () => ({ version: '1.5.0', python: '3.12.13' }) };
    await about.fetchAbout();
    await about.fetchAbout();
    assert.equal(about.aboutError, false);
    assert.equal(about.aboutData.version, '1.5.0');
    assert.deepEqual(requests.filter(url => url === '/api/about'), ['/api/about', '/api/about']);

    // The archive counts load until a snapshot arrives, then stay.
    reply = { ok: true, json: async () => ({ summary: { unique_posts: 3, oldest_post: 'Mar 05, 2009' } }) };
    await about.fetchAboutSummary();
    assert.equal(about.aboutSummary.unique_posts, 3);
    about.aboutCollage = '<div></div>';
    requests.length = 0;
    await about.fetchAbout();
    assert.deepEqual(requests, []);

    // The banner asks for random tweets from every collection and lays them out as one
    // strip; three cards make a single column holding every card, in order.
    context.nookAboutDecorativeCard = markup => markup;
    reply = { ok: true, json: async () => ({ tweets: [{ tweet_id: 'a' }, { tweet_id: 'b' }, { tweet_id: 'c' }] }) };
    about.renderFeedCard = tweet => `[${tweet.tweet_id}]`;
    about.aboutCollage = '';
    requests.length = 0;
    await about.fetchAboutCollage();
    assert.match(requests[0], /^\/api\/v1\/tweets\?collection=all&sort=random&random_seed=\d+&limit=30$/);
    assert.equal(about.aboutCollage.split('<div class="nook-about-strip">').length - 1, 1);
    assert.equal(about.aboutCollage.split('<div class="nook-about-column"').length - 1, 1);
    assert.deepEqual([...about.aboutCollage.matchAll(/\[(\w)\]/g)].map(match => match[1]), ['a', 'b', 'c']);
    assert.equal(about.aboutCollageEmpty, false);

    // Cards are dealt round-robin into ceil(n / 3) columns. Column widths come from random():
    // 3 + floor(r * 3) units of 92px plus 8px gaps, scaled from the 560px card.
    // r = 0 → 3 units (292px, 292/560); r = 0.99 → 5 units (492px, 492/560).
    const { nookAboutStrip } = loadScripts(browserContext(), ['features/about.js'], '({nookAboutStrip})');
    const narrow = nookAboutStrip(['p', 'q', 'r', 's'], () => 0);
    const columns = narrow.split('<div class="nook-about-column"').slice(1);
    assert.equal(columns.length, 2);
    assert.match(columns[0], /^ style="width:292px;--about-scale:0\.5214">/);
    assert.deepEqual(columns.map(column => [...column.matchAll(/tile-card">(\w)</g)].map(match => match[1])), [['p', 'r'], ['q', 's']]);
    assert.match(nookAboutStrip(['x'], () => 0.99), /width:492px;--about-scale:0\.8786/);

    // A short column is topped up with copies of the pool's cards until its tiles reach the
    // strip's height, and both strips get the same copies so the loop stays seamless. Here a
    // 100px strip has one 30px tile; copies of the 20px and then the 30px tile follow, with
    // 8px gaps: 38 + 28 + 38 = 104 ≥ 100.
    const tile = (name, offsetHeight) => ({ name, offsetHeight, cloneNode: () => tile(name, offsetHeight) });
    const column = () => {
        const children = [];
        return { children, get lastElementChild() { return children.at(-1); }, appendChild: child => children.push(child) };
    };
    const strip = () => {
        const only = column();
        only.appendChild(tile('one', 30));
        return { clientHeight: 100, children: [only], querySelectorAll: () => [tile('one', 30), tile('two', 20)] };
    };
    const track = { children: [strip(), strip()] };
    about.aboutTopUpStrips(track);
    for (const copy of track.children) {
        assert.deepEqual(copy.children[0].children.map(child => child.name), ['one', 'two', 'one']);
    }

    // No archive (Setup unfinished) or an archive without tweets makes the cover an accent banner.
    reply = { ok: false, status: 409, json: async () => ({}) };
    about.aboutCollage = '';
    await about.fetchAboutCollage();
    assert.equal(about.aboutCollage, '');
    assert.equal(about.aboutCollageEmpty, true);
    reply = { ok: true, json: async () => ({ tweets: [] }) };
    about.aboutCollageEmpty = false;
    await about.fetchAboutCollage();
    assert.equal(about.aboutCollage, '');
    assert.equal(about.aboutCollageEmpty, true);
    assert.match(html, /'is-empty': aboutCollageEmpty/);
    assert.match(fs.readFileSync(path.join(__dirname, '..', '..', 'tweetnook', 'web', 'static', 'css', 'settings.css'), 'utf8'), /\.nook-about-cover\.is-empty \{ background:var\(--accent-color\); \}/);

    // The month and year are read in UTC, so a late-evening timestamp keeps its UTC month.
    assert.equal(nookAboutSince('2026-03-05T12:00:00+00:00'), 'March 2026');
    assert.equal(nookAboutSince('2015-12-31T23:59:59.123456+00:00'), 'December 2015');
    assert.equal(nookAboutSince('not a date'), '');
    assert.equal(nookAboutSince(null), '');
    assert.match(html, /nookAboutSince\(aboutData\?\.archiving_since\)/);

    const { nookSettingsNavigate } = loadScripts(context, ['settings.js'], '({nookSettingsNavigate})');
    let fetched = 0;
    const app = { fetchAbout: () => { fetched += 1; }, $nextTick: () => {} };
    nookSettingsNavigate(app, 'about');
    assert.equal(app.settingsTab, 'about');
    assert.equal(fetched, 1);
});

run();
