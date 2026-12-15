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
    context.fetch = async () => ({ ok: true, json: async () => ({ values: {}, explicit: [] }) });
    const app = immediateComponent(loadScripts(context, appScripts(), 'tweetApp')());
    await app.submitConfigChanges({ 'web.avatar_cache_limit_mb': 256 });
    assert.equal(app.avatarUrl('42'), '/api/v1/authors/42/avatar?v=3', 'other settings keep cached avatars');
    await app.submitConfigChanges({ 'web.fetch_avatars': true });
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
    assert.match(page.summary(), /200,010,000 times/);
    const warmedReads = reads;
    const seen = new Set();
    for (let index = 1; index <= page.pageCount(); index++) {
        page.page = index;
        for (const tag of page.rows()) {
            seen.add(tag.tag);
            page.share(index);
            page.countOf(tag.tag);
        }
        page.summary();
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
    const page = Object.assign(nookTagsPage(), {
        globalTags: Array.from({ length: 205 }, (_, index) => ({ tag: `Tag ${String(index).padStart(3, '0')}`, count: index + 1 })),
        $watch: (key, callback) => watchers.set(key, callback),
        $el: { scrollTop: 500 },
        $refs: { tagListHeading: { focus() {} } },
        $nextTick: callback => callback(),
    });
    page.init();
    page.toggleSelect();
    page.toggle('Tag 204');
    page.changePage(1);
    assert.equal(page.currentPage(), 2);
    assert.equal(page.$el.scrollTop, 0);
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
    assert.match(page.summary(), /Tag a tweet/);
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

test('config requests update their matching UI state', async () => {
    const context = browserContext();
    context.fetch = async url => ({
        ok: true,
        async json() {
            if (url === '/api/config/schema') {
                return {
                    whitelist: ['web.host'],
                    blacklist: ['auth.auth_token'],
                    full_width: ['web.host'],
                    types: { 'web.port': 'number' },
                };
            }
            if (url === '/api/config') {
                return {
                    values: {
                        auth: { auth_token: 'masked' },
                        sync: { page_delay: 2 },
                        web: { host: '127.0.0.1', port: 8000 },
                    },
                    explicit: ['web.host'],
                };
            }
            if (url === '/api/config/defaults') return { web: { port: 8000 } };
            return {};
        },
    });
    const { tweetApp } = loadScripts(
        context,
        appScripts(),
        '({tweetApp})',
    );
    const app = immediateComponent(tweetApp());

    await app.fetchConfig();
    assert.equal(app.configData.web.port, 8000);
    assert.equal(app.configOriginal.web.port, 8000);
    assert.equal(app.configDefaults.web.port, 8000);
    assert.deepEqual(Array.from(app.configExplicit), ['web.host']);
    assert.equal(app.getFieldType('web', 'port'), 'number');
});

test('config saves only diffs and resets only eligible explicit fields', async () => {
    const context = browserContext();
    const requests = [];
    const plain = value => JSON.parse(JSON.stringify(value));
    let failNext = false;
    const effective = {
        auth: { auth_token: '********', ct0: null, user_id: '123' },
        sync: { page_delay: 2 },
        web: { host: '127.0.0.1', port: 8000, fetch_avatars: true },
        database: { cache_size_kb: 786432, mmap_size_bytes: 1073741824 },
        tagging: { api_key: '********', enabled: false },
    };
    const defaults = plain(effective);
    defaults.database.cache_size_kb = 524288;
    let explicit = ['auth.auth_token', 'sync.page_delay', 'database.cache_size_kb', 'tagging.api_key'];
    context.fetch = async (url, options = {}) => {
        if (url === '/api/config/schema') return { ok: true, async json() { return { whitelist: [], blacklist: [], full_width: [], types: {} }; } };
        if (url === '/api/config/defaults') return { ok: true, async json() { return plain(defaults); } };
        if (url === '/api/config' && !options.method) {
            return { ok: true, async json() { return { values: effective, explicit }; } };
        }
        requests.push(JSON.parse(options.body));
        if (failNext) {
            failNext = false;
            return { ok: false, async text() { return 'invalid'; } };
        }
        const changes = requests.at(-1).changes;
        for (const [field, value] of Object.entries(changes)) {
            const [section, key] = field.split('.');
            if (value === null) {
                effective[section][key] = defaults[section][key];
                explicit = explicit.filter(item => item !== field);
            } else {
                effective[section][key] = value;
                if (!explicit.includes(field)) explicit.push(field);
            }
        }
        return { ok: true, async json() { return { values: effective, explicit }; } };
    };
    const { tweetApp, nookSaveConfig, nookConfigStateAction, nookRestoreDefaults } = loadScripts(
        context, appScriptsWith('settings.js'), '({tweetApp, nookSaveConfig, nookConfigStateAction, nookRestoreDefaults})',
    );
    const app = immediateComponent(tweetApp());

    await app.fetchConfig();
    app.showAdvancedConfig = true;
    assert.deepEqual(plain(app.changedConfigValues()), {});
    await nookSaveConfig(app);
    assert.equal(requests.length, 0);

    app.configData.web.port = 9000;
    await nookSaveConfig(app);
    assert.deepEqual(plain(requests.at(-1)), { changes: { 'web.port': 9000 } });
    assert.equal(app.configOriginal.web.port, 9000);

    app.configData.database.mmap_size_bytes = 536870912;
    await nookSaveConfig(app);
    assert.deepEqual(plain(requests.at(-1)), { changes: { 'database.mmap_size_bytes': 536870912 } });
    assert.equal('database.cache_size_kb' in requests.at(-1).changes, false);

    nookConfigStateAction(app, { path: 'database.cache_size_kb', section: 'database', key: 'cache_size_kb' });
    assert.equal(app.configData.database.cache_size_kb, 524288);
    await nookSaveConfig(app);
    assert.deepEqual(plain(requests.at(-1)), { changes: { 'database.cache_size_kb': null } });

    await nookRestoreDefaults(app);
    assert.deepEqual(plain(requests.at(-1)), {
        changes: {
            'sync.page_delay': null,
            'database.mmap_size_bytes': null,
            'web.port': null,
        },
    });
    assert.equal('auth.auth_token' in requests.at(-1).changes, false);
    assert.equal('tagging.api_key' in requests.at(-1).changes, false);

    app.nookConfigSaved = false;
    app.configData.web.port = 7000;
    failNext = true;
    await nookSaveConfig(app);
    assert.equal(app.nookConfigSaved, false);
    assert.equal(app.configData.web.port, 7000);
    assert.notEqual(app.configOriginal.web.port, 7000);
});

test('config boolean controls bind actual booleans', () => {
    const html = pageHtml();
    assert.match(html, /role="switch"[^>]*:aria-checked="nookConfigOn\(\$data, field\)"[^>]*@click="nookConfigToggle\(\$data, field\)"/);
    assert.doesNotMatch(html, /<option value="(?:true|false)">/);
    const { nookConfigToggle } = loadScripts(browserContext(), ['settings.js'], '({nookConfigToggle})');
    const app = { configData: { web: { fetch_avatars: true }, sync: { reply_linked_depth: 0 } } };
    nookConfigToggle(app, { path: 'web.fetch_avatars', section: 'web', key: 'fetch_avatars', type: 'boolean' });
    assert.equal(app.configData.web.fetch_avatars, false);
    nookConfigToggle(app, { path: 'web.fetch_avatars', section: 'web', key: 'fetch_avatars', type: 'boolean' });
    assert.equal(app.configData.web.fetch_avatars, true);
    // Number fields shown as a switch keep their numeric type.
    nookConfigToggle(app, { path: 'sync.reply_linked_depth', section: 'sync', key: 'reply_linked_depth', type: 'toggle01' });
    assert.equal(app.configData.sync.reply_linked_depth, 1);
});

test('the mobile viewer requests edge-to-edge layout and restores the original viewport settings', () => {
    const context=browserContext(),meta=new FakeElement('meta',[['content','width=device-width, initial-scale=1.0, viewport-fit=contain']]);
    context.document.querySelector=selector=>selector==='meta[name="viewport"]'?meta:null;
    const app=loadScripts(context,appScripts(),'tweetApp')();
    app.setLightboxViewport(true);assert.equal(meta.getAttribute('content'),'width=device-width, initial-scale=1.0, viewport-fit=cover');
    app.setLightboxViewport(true);app.setLightboxViewport(false);
    assert.equal(meta.getAttribute('content'),'width=device-width, initial-scale=1.0, viewport-fit=contain');
});

test('schedule settings bind every control to the schedule form', () => {
    const html = pageHtml();
    const start = html.indexOf('<!-- Scheduled sync settings -->');
    const end = html.indexOf('<!-- Logs -->');
    const scheduleHtml = html.slice(start, end);

    assert.match(html, /id="save-schedule-btn"[^>]*@click="saveScheduleSettings\(\)"/);
    assert.match(scheduleHtml, /aria-label="Sync automatically" :aria-checked="scheduleForm\.enabled" @click="scheduleForm\.enabled = !scheduleForm\.enabled; scheduleFieldChanged\(\)"/);
    assert.match(scheduleHtml, /<fieldset[^>]*:disabled="!scheduleForm\.enabled"/);
    assert.match(scheduleHtml, /scheduleForm\.cadence = cadence\.key/);
    // Dropdowns are custom listboxes (nookSelect) bound to the same form fields.
    const select = field => new RegExp(`value: \\(\\) => ${field.replace('.', '\\.')}, choose: value => \\{`);
    for (const field of ['scheduleForm.every_hours', 'scheduleTimeHour', 'scheduleTimeMinute', 'scheduleForm.day_of_month', 'scheduleForm.timezone', 'scheduleForm.random_offset_min_hours', 'scheduleForm.random_offset_max_hours']) {
        assert.match(scheduleHtml, select(field), field);
    }
    assert.match(scheduleHtml, /@click="setScheduleTimePart\('period', 'AM'\)"/);
    assert.match(scheduleHtml, /@click="scheduleForm\.weekday = index; scheduleFieldChanged\(\)"/);
    assert.match(scheduleHtml, /aria-label="Vary the start time" :aria-checked="scheduleForm\.randomize_time"/);
    // What to sync mirrors the sync panel's choice (sync.collections).
    for (const key of ['bookmarks', 'likes', 'tweets']) {
        assert.match(scheduleHtml, new RegExp(`:aria-checked="nookSyncCollections\\.includes\\('${key}'\\)" @click="nookToggleSyncCollection\\(\\$data, '${key}'\\)"`));
    }
});

test('Settings hidden checkboxes stay anchored inside the modal', () => {
    const html = pageHtml();
    const settingsHtml = html.slice(
        html.indexOf('<!-- Settings Modal'),
        html.indexOf('<!-- Setup Modal -->'),
    );
    // Other Settings switches are buttons (role="switch"); these two still wrap a hidden checkbox.
    for (const model of [
        'automatedTagging.enabled',
        'automatedTagging.google_search',
    ]) {
        const inputAt = settingsHtml.indexOf(`x-model="${model}"`);
        assert.notEqual(inputAt, -1, `missing Settings checkbox for ${model}`);
        const beforeInput = settingsHtml.slice(Math.max(0, inputAt - 300), inputAt);
        const anchorAt = Math.max(beforeInput.lastIndexOf('<label'), beforeInput.lastIndexOf('<span'), beforeInput.lastIndexOf('<div'));
        const anchor = beforeInput.slice(anchorAt);
        // .nook-checkbox is positioned by controls.css.
        assert.match(anchor, /class="[^"]*\b(relative|nook-checkbox)\b[^"]*"/, `${model} needs a positioned ancestor`);
    }
    const controls = fs.readFileSync(path.join(ROOT, 'tweetnook', 'web', 'static', 'css', 'controls.css'), 'utf8');
    assert.match(controls, /\.nook-checkbox \{\s*position: relative;/);
});

test('offline fonts use local families, permission-based discovery, and no stylesheets', async () => {
    const context = browserContext();
    const { tweetApp } = loadScripts(context, appScripts(), '({ tweetApp })');
    const component = immediateComponent(tweetApp());
    await component.discoverFonts();
    assert.match(component.fontDiscoveryMessage, /unavailable/);
    context.window.isSecureContext = true;
    context.window.queryLocalFonts = async () => [
        { family: 'Zed' }, { family: 'Alpha' }, { family: 'Alpha' },
    ];
    await component.discoverFonts();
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
    assert.match(component.fontDiscoveryMessage, /not granted/);
    assert.equal(component.fontDiscoveryBusy, false);
    assert.equal(context.__state.appendedLinks.length, 0);
});

test('custom font dropdown supports keyboard focus and selection', () => {
    const context = browserContext();
    const { tweetApp } = loadScripts(context, appScripts(), '({ tweetApp })');
    const component = immediateComponent(tweetApp());
    const choices = component.fontChoices();
    const options = choices.map(() => ({ focus() { context.document.activeElement = this; } }));
    const trigger = { focus() { context.document.activeElement = this; } };
    component.$refs = { fontOptions: { querySelectorAll: () => options }, fontTrigger: trigger };
    component.openFontPicker();
    assert.equal(component.fontPickerOpen, true);
    assert.equal(context.document.activeElement, options[0]);
    component.focusFontOption(-1);
    assert.equal(context.document.activeElement, options.at(-1));
    component.focusFontOption(1);
    assert.equal(context.document.activeElement, options[0]);
    component.focusFontOption('last');
    assert.equal(context.document.activeElement, options.at(-1));
    component.selectFont(choices.at(-1).key);
    assert.equal(component.fontPickerOpen, false);
    assert.equal(context.document.activeElement, trigger);
    assert.equal(component.selectedFontChoice().key, choices.at(-1).key);
    const html = pageHtml();
    assert.match(html, /Load local fonts/);
    assert.match(html, /:style="\{ fontFamily: f.family \}"/);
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

test('Settings tabs use the requested order and Appearance is the default', () => {
    const html = pageHtml();
    const js = readScripts(pageScripts());
    const keys = ['appearance', 'schedule', 'tags', 'addons', 'notifications', 'config', 'access', 'logs', 'setup', 'about'];
    const positions = keys.map(key => html.indexOf(`id="nook-nav-${key}"`));
    assert.ok(positions.every(index => index >= 0));
    assert.deepEqual(positions, [...positions].sort((a, b) => a - b));
    for (const key of keys) assert.match(html, new RegExp(`@click="nookSettingsNavigate\\(\\$data, '${key}'\\)"`));
    assert.match(js, /settingsTab: 'appearance'/);
    assert.match(js, /rerunSetup\(\)[\s\S]*?this\.settingsTab = 'setup'/);
});

test('the extras offer opens Add-ons with its ready line, from Setup and from its notice', () => {
    const context = browserContext();
    context.fetch = async () => ({ ok: true, json: async () => ({}) });
    const { tweetApp, nookOpenExtras, nookSettingsNavigate } = loadScripts(
        context, appScriptsWith('header.js', 'settings.js'), '({tweetApp, nookOpenExtras, nookSettingsNavigate})',
    );
    const app = immediateComponent(tweetApp());
    app.showSetupModal = true;

    nookOpenExtras(app);
    assert.equal(app.showSettingsModal, true);
    assert.equal(app.showSetupModal, false);
    assert.equal(app.settingsTab, 'addons');
    assert.equal(app.nookAddonsOffer, true);
    // Any other Settings page drops the line; the notice brings it back.
    nookSettingsNavigate(app, 'schedule');
    assert.equal(app.nookAddonsOffer, false);
    app.openNotice({ id: 'extras-offer', action: 'addons' });
    assert.equal(app.settingsTab, 'addons');
    assert.equal(app.nookAddonsOffer, true);

    const html = pageHtml();
    assert.match(html, /@click="openSetupExtras\(\)"/);
    assert.match(html, /nookAddonsOffer \? 'Your archive is ready/);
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
            if (!url.includes('/log?')) return {ok: true, json: async () => ({...result})};
            const offset = Number(new URL(url, 'http://localhost').searchParams.get('offset'));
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

test('Configuration opens with general topics first and summaries that follow edits', () => {
    const { configMethods, nookConfigResults, nookConfigSummary } = loadScripts(
        browserContext(), ['features/config.js', 'settings.js'], '({configMethods, nookConfigResults, nookConfigSummary})',
    );
    const { schema, defaults } = JSON.parse(fs.readFileSync(path.join(ROOT, 'demo', 'config.json'), 'utf8'));
    const app = { ...configMethods(), configSchema: schema, configData: structuredClone(defaults) };
    const { groups } = nookConfigResults(app);
    assert.deepEqual(Array.from(groups.slice(0, 4), group => group.title),
        ['Avatars', 'Quoted and linked posts', 'Check', 'Analytics']);
    const summary = index => nookConfigSummary(app, groups[index]);
    app.configData.web.avatar_cache_limit_mb = 384;
    assert.match(summary(0), /384 MiB cache limit/);
    app.configData.web.fetch_avatars = false;
    assert.equal(summary(0), 'Saved avatars only');
    app.configData.sync.reply_linked_depth = 1;
    assert.equal(summary(1), 'Include links in replies');
    app.configData.fxtwitter.enabled = false;
    assert.equal(summary(2), 'Unavailable while FxTwitter is off');
});

test('Configuration search finds advanced settings without revealing hidden fields or saved values', () => {
    const { configMethods, nookConfigResults } = loadScripts(
        browserContext(), ['features/config.js', 'settings.js'], '({configMethods, nookConfigResults})',
    );
    const { schema, defaults } = JSON.parse(fs.readFileSync(path.join(ROOT, 'demo', 'config.json'), 'utf8'));
    const app = { ...configMethods(), configSchema: schema, configData: structuredClone(defaults), configOriginal: defaults };
    const paths = () => Array.from(nookConfigResults(app).groups.flatMap(group => group.fields), field => field.path);

    app.showAdvancedConfig = false;
    app.configSearch = '  DATABASE  cache ';
    assert.deepEqual(paths(), []);
    assert.equal(nookConfigResults(app).hidden, 1);
    app.showAdvancedConfig = true;
    assert.deepEqual(paths(), ['database.cache_size_kb']);
    assert.equal(nookConfigResults(app).hidden, 0);
    assert.ok(nookConfigResults(app).groups[0].advanced);

    app.configSearch = 'web.host';
    assert.deepEqual(paths(), []);
    app.configSearch = 'context_days';
    assert.deepEqual(paths(), []);
    app.configData.check.context_enabled = true;
    assert.deepEqual(paths(), ['check.context_days']);
    app.configData.fxtwitter.base_url = 'https://example.invalid';
    app.configSearch = 'example.invalid';
    assert.deepEqual(paths(), []);
    assert.equal(app.configSaveLabel(), 'Save (2)');
    app.configSearch = 'profile pictures';
    assert.deepEqual(paths(), ['web.fetch_avatars']);
    assert.equal(app.configData.check.context_enabled, true);
    assert.equal(app.configSaveLabel(), 'Save (2)');
});

test('Configuration page groups and formats fields from the server schema', () => {
    const context = browserContext();
    const { nookConfigSections, nookConfigFormat, nookConfigDisabled } = loadScripts(
        context, ['settings.js'], '({nookConfigSections, nookConfigFormat, nookConfigDisabled})',
    );
    const { schema, defaults } = JSON.parse(fs.readFileSync(path.join(ROOT, 'demo', 'config.json'), 'utf8'));
    const app = {
        configSchema: schema,
        configData: JSON.parse(JSON.stringify(defaults)),
        showAdvancedConfig: false,
        configSaving: false,
        getFieldType(section, key) {
            if (this.configSchema.types?.[`${section}.${key}`]) return this.configSchema.types[`${section}.${key}`];
            const value = this.configData[section][key];
            return typeof value === 'boolean' ? 'boolean' : typeof value === 'number' ? 'number' : 'text';
        },
    };
    const basic = nookConfigSections(app, 'basic');
    assert.deepEqual([...basic.map(group => group.title)], ['Avatars', 'Quoted and linked posts', 'Check']);
    assert.ok(basic.flatMap(group => group.fields).some(field => field.path === 'sync.reply_linked_depth'));
    // Frequency and the independent context toggle are basic settings.
    assert.deepEqual(basic.find(group => group.title === 'Check').fields.map(field => field.path), [
        'check.enabled', 'check.cadence', 'check.time', 'check.weekday', 'check.context_enabled',
    ]);
    assert.equal(defaults.check.cadence, 'weekly');
    assert.equal(defaults.check.context_enabled, false);
    assert.equal(defaults.check.context_days, 60);
    assert.equal(nookConfigSections(app, 'advanced').length, 0);
    // The page renders one list: with the switch off it is just the basic sections.
    assert.deepEqual(nookConfigSections(app).map(group => group.title), basic.map(group => group.title));
    assert.ok(nookConfigSections(app).every(group => !group.advanced && group.fields.every(item => !item.advanced)));

    app.showAdvancedConfig = true;
    const advanced = nookConfigSections(app, 'advanced');
    // With the switch on, advanced fields join their own sections in schema order, flagged.
    const merged = nookConfigSections(app);
    assert.deepEqual(merged.slice(0, 2).map(group => group.title), ['Avatars', 'Analytics']);
    // Settings > Access edits the address beside the passwords.
    assert.ok(merged.flatMap(group => group.fields).every(item => !['web.host', 'web.port', 'web.app_password_hash'].includes(item.path)));
    const check = merged.find(group => group.title === 'Check');
    assert.equal(check.advanced, false);
    assert.deepEqual(check.fields.map(item => [item.path, item.advanced]), [
        ['check.enabled', false], ['check.cadence', false], ['check.time', false],
        ['check.weekday', false], ['check.context_enabled', false], ['check.detail_budget', true],
    ]);
    assert.equal(merged.find(group => group.title === 'Sync speed').advanced, true);
    // A group's note comes from the schema.
    assert.match(merged.find(group => group.title === 'Sync speed').note, /^The defaults are tuned to stay under X's rate limits\./);
    assert.deepEqual(merged.flatMap(group => group.fields).map(item => item.path).sort(),
        [...basic, ...advanced].flatMap(group => group.fields).map(item => item.path).sort());
    const fields = [...basic, ...advanced].flatMap(group => group.fields);
    const paths = fields.map(field => field.path);
    // Every visible field outside the blacklist appears exactly once.
    const expected = Object.entries(defaults).flatMap(([section, values]) => Object.keys(values).map(key => `${section}.${key}`))
        .filter(item => !schema.blacklist.includes(item) && !['sync.reply_linked_limit', 'check.context_days', 'check.day_of_month'].includes(item));
    assert.deepEqual([...paths].sort(), [...expected].sort());
    assert.ok(!paths.includes('sync.collections'));

    const field = name => fields.find(item => item.path === name);
    assert.equal(field('web.analytics_refresh_time').type, 'time');
    assert.equal(field('sync.reply_linked_depth').type, 'toggle01');
    assert.ok(!paths.includes('sync.reply_linked_limit'));
    app.configData.sync.reply_linked_depth = 1;
    const replyLimit = nookConfigSections(app, 'advanced').flatMap(group => group.fields)
        .find(item => item.path === 'sync.reply_linked_limit');
    assert.equal(replyLimit.type, 'number');
    assert.equal(replyLimit.number.min, 1);
    assert.equal(replyLimit.number.step, 1);
    app.configData.sync.reply_linked_limit = 3;
    app.configData.sync.reply_linked_depth = 0;
    assert.ok(!nookConfigSections(app, 'advanced').flatMap(group => group.fields)
        .some(item => item.path === 'sync.reply_linked_limit'));
    assert.equal(app.configData.sync.reply_linked_limit, 3, 'hiding the limit preserves the saved choice');
    assert.equal(field('check.cadence').type, 'select');
    assert.equal(nookConfigFormat(field('check.cadence'), 'weekly'), 'Weekly');
    assert.deepEqual(field('check.cadence').options.map(option => option.value), ['daily', 'weekly', 'monthly']);
    assert.equal(nookConfigDisabled(app, field('check.context_enabled')), false, 'context can be configured while automatic checks are off');
    app.configData.check.context_enabled = true;
    const contextCycle = nookConfigSections(app, 'basic').flatMap(group => group.fields).find(item => item.path === 'check.context_days');
    assert.equal(contextCycle.advanced, false);
    assert.equal(nookConfigDisabled(app, contextCycle), false);
    app.configData.check.context_days = 90;
    app.configData.check.context_enabled = false;
    assert.ok(!nookConfigSections(app).flatMap(group => group.fields).some(item => item.path === 'check.context_days'));
    assert.equal(app.configData.check.context_days, 90);
    app.configData.check.cadence = 'monthly';
    const monthly = nookConfigSections(app, 'basic').flatMap(group => group.fields);
    assert.ok(monthly.some(item => item.path === 'check.day_of_month'));
    assert.ok(!monthly.some(item => item.path === 'check.weekday'));
    app.configData.check.cadence = 'daily';
    assert.ok(!nookConfigSections(app).flatMap(group => group.fields).some(item => ['check.weekday', 'check.day_of_month'].includes(item.path)));
    assert.equal(nookConfigFormat(field('database.cache_size_kb'), 524288), '512 MiB');
    assert.equal(nookConfigFormat(field('sync.page_delay'), 2), `2 ${schema.units['sync.page_delay']}`);
    // Avatar cache limits depend on fetching avatars.
    app.configData.web.fetch_avatars = false;
    assert.equal(nookConfigDisabled(app, field('web.avatar_cache_limit_mb')), true);
    app.configData.web.fetch_avatars = true;
    assert.equal(nookConfigDisabled(app, field('web.avatar_cache_limit_mb')), false);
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
