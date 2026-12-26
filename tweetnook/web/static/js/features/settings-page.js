/**
 * What every Settings page shares: info symbols and their tips, the Saved mark, and Search
 * settings. The rows themselves are plain markup (css/settings-rows.css); a row that search
 * finds, and that an info symbol can explain, names itself with data-setting.
 */

// What an info symbol says, by the heading or label it sits beside. The Advanced page's come
// from the server's schema (web/config_schema.py).
const NOOK_SETTINGS_INFO = {
    'Check saved tweets': 'Looks up every saved tweet to see if any have gone missing, or come back, since you saved them. Uses FxEmbed instead of your login, except to confirm missing ones.',
    'Random delay': 'Starts each sync a random time after the one you set, so it isn’t always the same minute.',
    'Open tweets': 'Beside the feed needs a wide window. In a narrower one, tweets open in the feed.',
    'Several photos or videos': 'By post date uses a grid for tweets from before July 10, 2026, and a carousel for newer ones.',
    'Nook': 'The TweetNook mascot. Match device keeps it still when your device is set to reduce motion.',
    'Apps and scripts': 'AI agents and scripts sign in with an app password instead of your web password.',
    'Run setup again': 'Goes through the first-time steps again. Your archive stays as it is.',
    'Languages': 'English, Chinese, Japanese and ten others are built in. Each one you add slows reading.',
    'Thinking': 'How much Gemini reasons before it tags. More is slower and uses more tokens.',
    'Processing': 'Flex costs less and takes longer.',
    'Google Search': 'Lets Gemini look up people and references it isn’t sure about.',
    'If the cost isn’t reported': 'Gemini sometimes leaves out what a request cost. Count your own estimate toward the limit, or stop tagging.',
    'If Search use isn’t reported': 'Gemini sometimes leaves out how many searches it ran. Count an estimate, or stop using Search.',
    'Subjects you often save': 'Hints for unclear tweets. They never override what a tweet shows.',
    'Test run': 'Tags one saved tweet with these settings and shows the result. Nothing is saved, but it counts toward your limits.',
};
// How long the Saved mark, and a row that search points out, stay lit.
const NOOK_SAVED_MS = 1600;
let nookSavedTimer = null;

function settingsPageState() {
    return {
        settingsSaved: false,
        settingsSearch: '',
        settingsIndex: [],
    };
}

// The symbol and its tip, for x-html: `name` is the heading or label beside it.
function nookInfo(name, text = NOOK_SETTINGS_INFO[name]) {
    if (!text) return '';
    const id = `nook-info-${name.replace(/\W+/g, '-').toLowerCase()}`;
    return String(html`<button type="button" aria-label="About ${name}" aria-describedby="${id}"><svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 11.1a.9.9 0 0 1 .9 1.02l-.37 2.73h.72v1.8H11.5a.9.9 0 0 1-.9-1.02l.37-2.73h-.72v-1.8zm0-3.7a1.2 1.2 0 1 1 0 2.4 1.2 1.2 0 0 1 0-2.4"/><path d="M12 2a10 10 0 1 1 0 20 10 10 0 0 1 0-20m0 2a8 8 0 1 0 0 16 8 8 0 0 0 0-16"/></svg></button><span class="nook-tip nook-info-tip" role="tooltip" id="${id}">${text}</span>`);
}

// Tips open upward, clear of what they explain, unless the page's top edge would cut them off.
function nookPlaceTip(button) {
    const holder = button.closest('.nook-info'), row = button.closest('.has-info');
    const page = button.closest('.nook-setting-body'), tip = holder?.querySelector('.nook-info-tip');
    if (!row || !page || !tip) return;
    tip.style.display = 'block';
    const height = tip.offsetHeight;
    tip.style.display = '';
    holder.classList.toggle('is-below', row.getBoundingClientRect().top - page.getBoundingClientRect().top < height + 8);
}

// One set of listeners on the dialog serves every row and symbol, present or drawn later.
function nookSettingsListen(shell) {
    const symbol = event => event.target.closest?.('.nook-info > button');
    const closeTips = except => shell.querySelectorAll('.nook-info.is-open').forEach(open => { if (open !== except) open.classList.remove('is-open'); });
    for (const type of ['mouseover', 'focusin']) {
        shell.addEventListener(type, event => { const button = symbol(event); if (button) nookPlaceTip(button); });
    }
    shell.addEventListener('click', event => {
        const button = symbol(event);
        const holder = button?.parentElement;
        closeTips(holder);
        if (holder) {
            nookPlaceTip(button);
            holder.classList.toggle('is-open');
            return;
        }
        // A click anywhere on an on/off row turns it, as its label would.
        if (event.target.closest('button, a, input, label, .nook-info')) return;
        const row = event.target.closest('.nook-set-row');
        const control = row?.querySelector('.nook-set-control > [role="switch"]');
        if (control && !control.disabled) control.click();
    });
    shell.addEventListener('keydown', event => {
        if (event.key !== 'Escape' || !shell.querySelector('.nook-info.is-open')) return;
        event.stopPropagation();
        closeTips();
    });
}

// Settings save as they change, so the header says when one was kept.
function nookSettingsSaved(app) {
    app.settingsSaved = true;
    clearTimeout(nookSavedTimer);
    nookSavedTimer = setTimeout(() => { app.settingsSaved = false; }, NOOK_SAVED_MS);
}

// Grows a one-line field with its text; hidden fields report 0 and keep their CSS height.
function nookFitText(field) {
    if (!field?.style) return;
    field.style.height = 'auto';
    field.style.height = field.scrollHeight ? `${field.scrollHeight}px` : '';
}

// Fits the field again once it is shown, and whenever its lines wrap at another width.
function nookFitOnResize(field) {
    let width = 0;
    new ResizeObserver(([entry]) => {
        if (entry.contentRect.width === width) return;
        width = entry.contentRect.width;
        requestAnimationFrame(() => nookFitText(field));
    }).observe(field);
}

// What went wrong saving the open page, shown under its title whatever it is scrolled to.
function nookSettingsError(app) {
    if (app.settingsTab === 'sync') return app.scheduleError || app.configError;
    if (app.settingsTab === 'advanced') return app.configError;
    if (app.settingsTab === 'addons' && app.nookAddon === 'automated-tagging') return app.automatedTaggingError;
    return '';
}

// Every named row on every page, read from the pages' own markup so that it can't fall behind.
// Pages are drawn when opened, so their rows are looked for inside the templates.
function nookSettingsIndex(app, root = document.getElementById('nook-settings-detail')) {
    const found = [], seen = new Set();
    const add = (label, page, addon, section, words = '') => {
        const key = [page, addon, label].join('|');
        if (seen.has(key) || (app.isDemo && ['access', 'addons'].includes(page))) return;
        seen.add(key);
        const where = addon ? nookAddonTitle(addon) : label === nookSettingsTitle(page) ? '' : nookSettingsTitle(page);
        const text = [label, where, section, words, NOOK_SETTINGS_INFO[label], NOOK_SETTINGS_INFO[section]];
        found.push({ label, page, addon, section, where, text: text.filter(Boolean).join(' ').toLowerCase() });
    };
    const walk = (node, page, addon, section) => {
        for (const child of node.children || []) {
            const data = child.dataset || {};
            const nextPage = data.settingsPage || page, nextAddon = data.settingsAddon || addon;
            if ((data.addon || nextAddon) === 'automated-tagging' && !app.automatedTaggingInstalled) continue;
            const nextSection = data.settingsSection || section;
            // Drawn config fields are added below, with the text the schema has for them.
            if (data.setting && nextPage && !data.settingPath) add(data.setting, nextPage, nextAddon, nextSection, data.settingWords);
            walk(child.content || child, nextPage, nextAddon, nextSection);
        }
    };
    for (const [page, title] of Object.entries(NOOK_SETTINGS_PAGES)) add(title, page, '', '');
    if (root) walk(root, '', '', '');
    for (const group of nookConfigSections(app, true)) {
        for (const field of group.fields) add(field.label, 'advanced', '', group.title, [field.path, field.help, field.info, group.info].join(' '));
    }
    const pages = Object.keys(NOOK_SETTINGS_PAGES);
    return found.sort((a, b) => pages.indexOf(a.page) - pages.indexOf(b.page));
}

function nookSettingsHits(app) {
    const words = app.settingsSearch.toLowerCase().split(/\s+/).filter(Boolean);
    if (!words.length) return [];
    const named = entry => words.every(word => entry.label.toLowerCase().includes(word));
    const hits = app.settingsIndex.filter(entry => words.every(word => entry.text.includes(word)));
    // Rows named for what was typed come before rows that only mention it.
    return [...hits.filter(named), ...hits.filter(entry => !named(entry))].slice(0, 12);
}

function nookSettingsFind(app, value) {
    if (!app.settingsSearch) app.settingsIndex = nookSettingsIndex(app);
    app.settingsSearch = value;
}

function nookSettingsOpenHit(app, hit) {
    app.settingsSearch = '';
    if (hit.addon) nookOpenAddon(app, hit.addon);
    else nookSettingsNavigate(app, hit.page);
    if (hit.where) nookSettingsPointOut(hit);
}

// Points out the row once its page has drawn it, which can wait on the server. A row that its
// section's switch hides isn't there to show, so the section's first row stands in for it.
function nookSettingsPointOut(hit, tries = 12) {
    const rows = [...document.querySelectorAll('#nook-settings-detail [data-setting]')].filter(row => row.getClientRects().length);
    const target = rows.find(row => row.dataset.setting === hit.label)
        || (!tries && rows.find(row => row.closest('[data-settings-section]')?.dataset.settingsSection === hit.section));
    if (!target) {
        if (tries) setTimeout(() => nookSettingsPointOut(hit, tries - 1), 100);
        return;
    }
    target.scrollIntoView({ block: 'center' });
    target.classList.add('is-flash');
    setTimeout(() => target.classList.remove('is-flash'), NOOK_SAVED_MS);
}
