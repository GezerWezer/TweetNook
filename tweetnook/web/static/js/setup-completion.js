// Trusted, unchanged icons.md glyphs used by the setup completion page.

// This page describes existing jobs; opening it never starts a job.
function nookSetupCompletion(app) {
    const archive = app.setupData?.archive || {};
    const needsConnection = !app.setupData?.auth?.verified;
    // The import job downloads media last; by then the archive itself is saved.
    const importing = archive.initialization_state === 'running' && archive.media_state !== 'running';
    const importFailed = ['failed', 'interrupted'].includes(archive.initialization_state);
    const migration = archive.initialization_mode === 'migration';
    const imported = !migration && (archive.initialization_mode === 'import' || archive.imported);
    const scheduled = !!(app.setupData?.schedule?.enabled ?? app.scheduleForm?.enabled);
    const collectionLabels = { bookmarks: 'bookmarks', likes: 'likes', tweets: 'authored posts' };
    const collections = (app.setupData?.schedule?.collections || app.nookSyncCollections || ['bookmarks', 'likes'])
        .map(key => collectionLabels[key]).filter(Boolean);
    const savedItems = collections.length > 1
        ? collections.slice(0, -1).join(', ') + ' and ' + collections.at(-1)
        : collections[0] || 'posts';
    const run = app.activity || app.lastActivity;
    // Import includes enrichment; media then downloads without an account; the first sync needs one.
    const mediaState = imported ? archive.media_state || 'not_started' : 'not_applicable';
    const mediaRunning = mediaState === 'running';
    const mediaWaiting = ['waiting_for_import', 'queued'].includes(mediaState);
    const mediaFailed = ['failed', 'stopped'].includes(mediaState);
    const mediaSettled = !imported || !(mediaRunning || mediaWaiting);
    const syncRun = !importing && !importFailed && mediaSettled
        && run && (run.job === 'sync' || run.job === 'enrich');
    const syncDone = archive.followup_state === 'complete' || (!!syncRun && run.state === 'succeeded');
    const syncFailed = !syncDone && (archive.followup_state === 'failed' || (!!syncRun && (run.state === 'failed' || run.state === 'stopped' || (!app.activity && run.state !== 'succeeded'))));
    const syncRunning = !syncDone && !syncFailed && (archive.followup_state === 'running' || (!!syncRun && !!app.activity));
    const stages = [];
    const stage = (key, title, description, state, label, icon) => {
        stages.push({ key, title, description, state, label, icon: SETUP_COMPLETION_ICONS[icon] });
    };
    if (imported || migration) {
        stage('import', migration ? 'Migration' : 'Import', migration
            ? 'Bring the posts and history from your TweetXVault archive into TweetNook.'
            : 'Bring the posts in your downloaded X archive into TweetNook, then fill in missing text, authors, and other details.',
        importFailed ? 'attention' : importing ? 'active' : 'done',
        importFailed ? 'Needs attention' : importing ? 'Running' : 'Saved', 'download');
    }
    if (imported) {
        const state = importFailed || mediaFailed ? 'attention' : mediaRunning ? 'active'
            : mediaState === 'complete' ? 'done' : 'queued';
        stage('media', 'Media', 'Download the photos, GIFs, and videos in your imported posts.',
            state, { attention: 'Needs attention', active: 'Running', done: 'Done', queued: mediaWaiting ? 'Up next' : 'Not started' }[state], 'photo');
    }
    const waiting = importing || !mediaSettled;
    const syncState = importFailed || syncFailed ? 'attention' : syncDone ? 'done'
        : needsConnection ? 'connection' : syncRunning ? 'active' : 'queued';
    const syncLabel = { attention: 'Needs attention', done: 'Done', connection: 'Needs connection', active: 'Running', queued: waiting || imported ? 'Up next' : scheduled ? 'Scheduled' : 'Not started' }[syncState];
    stage('sync', 'First sync', imported
        ? `Catch up on your ${savedItems}, finish details only your account can fetch, then save threads and linked content where available.`
        : `Save your ${savedItems} from X, then fetch threads, media, and linked content where available. Older history may be incomplete without an archive import.`,
    syncState, syncLabel, 'refresh');
    let intro = 'You’re all set. TweetNook will keep working in the background to turn your X archive into a richer, searchable collection.';
    if (needsConnection && importing) intro = 'Your import is running locally and filling in post details. Connect X when you’re ready for your first sync.';
    else if (needsConnection) intro = imported
        ? 'Your imported posts are ready to browse, and media downloads without an account. Connect X to start your first sync.'
        : migration
            ? 'Connect X to start your first sync. You can browse your migrated posts while it waits.'
            : 'Setup is complete. You chose an empty archive and skipped connecting to X, so there are no posts to browse yet.';
    else if (!imported) intro = scheduled
        ? 'Your first scheduled sync will begin building your archive from X.'
        : 'Scheduled syncs are off. Start your first sync from Activity when you’re ready.';
    if (importFailed || mediaFailed || syncFailed) intro = 'Your setup choices and saved posts are available. A preparation step needs attention.';
    else if (syncDone) intro = 'Your first sync is complete. Your saved posts are ready to browse and search.';
    else if (syncRunning) intro = `Your first sync is running. TweetNook is saving your ${savedItems} from X.`;
    let note = '';
    const afterMedia = needsConnection ? 'the first sync starts once you connect X.' : 'the first sync follows automatically.';
    if (importFailed || syncFailed) note = archive.warnings?.[0] || 'A preparation step needs attention. Open Activity to review what stopped; already saved data is kept.';
    else if (mediaFailed) note = 'Media download did not finish. Downloaded files are kept; run Download media again from Activity.';
    else if (syncDone) note = 'Your first sync is complete. Your saved posts are ready to browse and search.';
    else if (syncRunning) note = 'Your first sync is catching up with X. Activity shows the current step and any rate-limit waits.';
    else if (importing) note = `Your ${migration ? 'migration' : 'import'} is still running. You can close this popup while the local work continues.`;
    else if (mediaRunning) note = `Your import is finished. Media is downloading; ${afterMedia}`;
    else if (mediaWaiting) note = `Your import is finished. Media downloads when the current task finishes; ${afterMedia}`;
    else if (imported && !needsConnection) note = archive.followup_state === 'waiting_for_worker'
        ? 'The first sync starts when the current task finishes.'
        : 'Open Activity to start your first sync when you’re ready.';
    else if (!needsConnection) note = scheduled
        ? 'Import is skipped. Sync starts at the next scheduled run.'
        : `Nothing is running yet. Open Activity to start a sync for your ${savedItems}.`;
    const timeSubject = 'The first sync';
    // Optional add-ons; each works on the posts, so it does most once they're in.
    const extras = syncDone
        ? 'Your posts are in. Read the text in their images, or tag them automatically, in Settings → Add-ons.'
        : 'Read the text in images, or tag posts automatically. They do most once your posts are in, and stay in Settings → Add-ons.';
    return {
        stages, needsConnection, intro, note, extras,
        title: 'The first sync can take days',
        time: `${needsConnection ? 'Once you connect, ' + timeSubject.toLowerCase() : timeSubject} can take hours or potentially days. X limits how many requests TweetNook can make, so TweetNook may spend long periods waiting before continuing.`,
        usability: syncDone ? 'Future syncs keep your archive up to date as new posts are saved.'
            : 'Your archive may have little to browse, missing details, or incomplete search results until the first sync finishes.',
        keep: needsConnection
            ? imported || migration
                ? 'Your imported data and settings stay saved locally. Connect to X in Setup when you’re ready to sync.'
                : 'Your settings stay saved locally. Connect to X when you’re ready to start collecting posts.'
            : 'Keep TweetNook running on its computer or server. You can close this tab; check Activity whenever you want to see progress.',
        schedule: needsConnection ? 'Scheduled syncs cannot run until you connect to X.' : scheduled
            ? `After this, scheduled syncs keep your ${savedItems} up to date.`
            : 'Scheduled syncs are off. You can enable them in Settings → Schedule.',
    };
}
const SETUP_COMPLETION_ICONS = {
  "download": "<svg data-icon=\"download\" xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 24 24\" width=\"24\" height=\"24\" fill=\"currentColor\" aria-hidden=\"true\" focusable=\"false\"> <path d=\"M5 16c0 .72 0 1.2.03 1.56s.08.52.13.62q.23.43.66.66c.1.05.26.1.62.13.37.03.84.03 1.56.03h8c.72 0 1.2 0 1.56-.03s.52-.08.62-.13q.43-.23.66-.66c.05-.1.1-.26.13-.62.03-.37.03-.84.03-1.56v-2h2v2q.01 1.02-.04 1.72a4 4 0 0 1-.34 1.37 3.5 3.5 0 0 1-1.53 1.53c-.43.22-.89.3-1.37.34q-.7.05-1.72.04H8q-1.03.01-1.72-.04a4 4 0 0 1-1.37-.34 3.5 3.5 0 0 1-1.53-1.53 4 4 0 0 1-.34-1.37Q2.99 17.02 3 16v-2h2z\" /><path d=\"m13 12.34 3.3-3.3 1.4 1.42-5.7 5.7-5.7-5.7 1.4-1.42 3.3 3.3V3h2z\" /> </svg>",
  "photo": "<svg data-icon=\"photo\" aria-hidden=\"true\" focusable=\"false\" xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 24 24\" fill=\"currentColor\"><path d=\"M15 7a2 2 0 1 1 0 4 2 2 0 0 1 0-4\"/><path d=\"M14.1 2.5q1.65-.02 2.7.06c.74.06 1.38.18 1.97.48a5 5 0 0 1 2.19 2.19c.3.6.42 1.23.48 1.96q.08 1.06.06 2.71v4.2q.02 1.65-.06 2.7a5 5 0 0 1-.48 1.97 5 5 0 0 1-2.19 2.19c-.6.3-1.23.42-1.96.48q-1.06.08-2.71.06H9.9q-1.65.02-2.7-.06a5 5 0 0 1-1.97-.48 5 5 0 0 1-2.19-2.19c-.3-.6-.42-1.23-.48-1.96q-.07-1.06-.06-2.71V9.9q-.02-1.65.06-2.7c.06-.74.18-1.38.48-1.97a5 5 0 0 1 2.19-2.19c.6-.3 1.23-.42 1.96-.48q1.06-.07 2.71-.06zM4.5 15.44q.01.7.05 1.2c.05.61.14.96.28 1.22a3 3 0 0 0 1.3 1.31c.27.14.62.23 1.22.28.62.05 1.41.05 2.55.05h5.18l-7.12-7.13zM9.9 4.5c-1.14 0-1.93 0-2.55.05-.6.05-.95.14-1.21.28a3 3 0 0 0-1.31 1.3 3 3 0 0 0-.28 1.22c-.05.62-.05 1.41-.05 2.55v2.87l3.54-3.14 9.63 9.63.2-.09a3 3 0 0 0 1.3-1.3c.14-.27.23-.62.28-1.22.05-.62.05-1.41.05-2.55V9.9c0-1.14 0-1.93-.05-2.55a3 3 0 0 0-.28-1.21 3 3 0 0 0-1.3-1.31 3 3 0 0 0-1.22-.28c-.62-.05-1.41-.05-2.55-.05z\"/></svg>",
  "refresh": "<svg data-icon=\"refresh\" aria-hidden=\"true\" focusable=\"false\" xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 24 24\" fill=\"currentColor\"><path d=\"M21.45 13A9.5 9.5 0 0 1 5 18.42V21H3v-5.96L2.99 15H9v2H6.41a7.5 7.5 0 0 0 13.02-4zM12 2.5a9.5 9.5 0 0 1 7 3.08V3h2v5.96l.01.04H15V7h2.59a7.5 7.5 0 0 0-13.02 4H2.55A9.5 9.5 0 0 1 12 2.5\"/></svg>",
};
