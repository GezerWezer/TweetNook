// Archive summary helpers: collection links, tag shortcuts, scrolling.
// Reads the stats snapshot and calls app actions only.
const NOOK_COLLECTION_FEEDS = { bookmark: 'bookmarks', like: 'likes', tweet: 'tweets', Bookmarks: 'bookmarks', Likes: 'likes', 'Authored Tweets': 'tweets' };

function nookCollectionLabel(row) { return row.collection === 'Authored Tweets' ? 'Your tweets' : row.collection; }
// Stats dates read "Jan 28, 2026 3:04 pm"; the range only needs the date.
function nookDateOnly(text) { return String(text || '').replace(/\s+\d{1,2}:\d{2}\s*[ap]m$/i, ''); }
function nookCollectionRange(row) {
  if (!row.oldest || row.oldest === '-') return 'Nothing saved yet';
  const first = nookDateOnly(row.oldest);
  const last = nookDateOnly(row.newest);
  return !last || last === first ? first : `${first} – ${last}`;
}
function nookCollectionBehind(row) { return ['resume older', 'incomplete'].includes(row.backfill_status); }
function nookOpenCollection(app, row) {
  const feed = NOOK_COLLECTION_FEEDS[row.raw_type] || NOOK_COLLECTION_FEEDS[row.collection];
  app.closeStatsModal();
  if (feed) app.selectFeedOption('collection', feed);
  window.scrollTo({ top: 0 });
}
function nookSearch(app, query, collection = 'all') {
  app.closeStatsModal();
  app.collectionFilter = collection;
  app.searchQuery = query;
  app.search();
}
function nookShowTag(app, name) {
  nookSearch(app, 'tag:' + (name.includes(' ') ? `"${name}"` : name));
}
function nookManageTags(app) {
  app.closeStatsModal();
  app.openSettings();
  nookSettingsNavigate(app, 'tags');
}
// "19 days of posts" / "8 months of posts" / "About 6 years of posts" from the overview dates.
function nookSpanLabel(oldest, newest) {
  const parse = text => { const time = Date.parse(String(text || '').replace(/\s+\d{1,2}:\d{2}\s*[ap]m$/i, '')); return Number.isNaN(time) ? null : time; };
  const start = parse(oldest), end = parse(newest);
  if (start === null || end === null || end < start) return '';
  const days = Math.max(1, Math.round((end - start) / 86400000));
  if (days < 60) return `${days} ${days === 1 ? 'day' : 'days'} of posts`;
  if (days < 730) return `${Math.round(days / 30.44)} months of posts`;
  return `About ${Math.round(days / 365.25)} years of posts`;
}
