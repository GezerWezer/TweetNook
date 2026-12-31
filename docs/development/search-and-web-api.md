# Search and API

`storage/search_query.py` is shared by CLI search and web feeds. Routes handle HTTP validation/authentication and presentation; query parsing and result semantics belong in the shared search layer.

## Query syntax

The parser tokenizes words, quoted phrases, negated clauses and recognized filters. Clauses are implicitly ANDed. Uppercase `OR` groups adjacent alternatives; uppercase `NOT` negates the next clause. Parentheses don't create groups. For example, `cats OR dogs from:alice` means an animal alternative combined with the author filter.

Validate filter keys, enum values, numeric inputs and date forms before querying. Quote user text in generated predicates and full-text expressions; a user's filter value isn't SQL or an invitation to inject FTS operators. Description searches match every supplied word with optional suffix-prefix markers.

`in:` is parsed with the filters but isn't one: it sets `ParsedSearchQuery.places`, where every text clause is looked for, and never becomes a clause. Several add up and a negated one is taken from the rest, which is why it can't join an `OR`. The default is post text, author names and media text. Descriptions are left out because the card doesn't show them, so a match there would look like a mistake; `description_terms` in the response lets the card show the description when a search did look there. Highlight terms and `ocr_matches` cover only the places searched.

A text clause's `spellings` are the term as written and the other ways `storage/spellings.py` knows to write it, such as `im` for `i'm`. They become one FTS expression joined by `OR`, and highlight terms list each of them, so clients mark whichever a post uses. FTS5 splits words at apostrophes, so the index holds "i'm" as two words; the expansion happens in the query because joining them in the index would stop `alice` finding "Alice's".

The [user search guide](../search.md) lists supported operators. Hidden posts are excluded by default and `is:hidden` explicitly selects them. `is:missing` and `is:resurrected` use canonical object state. Tag/description filters can find a saved post through its quoted target's tags.

Posts without captured content are excluded from list/count results unless any clause names `is:uncaptured`. The write-maintained `archive_tweet_content` flags cover memberships and context objects. Separate saved media and Article records also count, even when post text and raw media metadata are absent. An ID is uncaptured only when none of these records has content. Tombstones, system text and metadata-only post rows do not count on their own. Feed totals subtract the union of hidden and uncaptured members once; detail/raw/quote routes retain access to placeholders.

Speech and alt text use separate indexes, `caption_text_fts` and `alt_text_fts`. Each matches the media owner's post. The feed response includes `caption_matches`: each matching cue with its times and, in `matched`, the indexes of its matching words. The feed marks them on the video's seek bar, gives them a CC button that seeks to the next one, and highlights the matched words when the caption shows. The captions endpoint returns ordered tracks, the transcript and on-screen text with repeated speech filtered out. The media route serves WebVTT by zero-based track index.

A text clause also matches the text OCR read from a post's media. `ocr_text_fts` uses the archive index's tokenizer, so the clause's prepared FTS query runs against both, and search folds the posts it finds there into the clause's matches: each word can match the post's text or its media. `GET /api/v1/tweets` returns, in `ocr_matches`, the lines on that page's posts that contain a highlight term, matched word by word as the index tokenizes, with the indexes of the matching words in `matched`. The feed draws them over the picture they were read from (`static/js/media/text-match.js`): a box over each run of matched words on a photo, a link card's image or a video's poster, and for a video the boxes of each matching line while it is on screen (its `span`; lines read before OCR followed captions show for a second from just before their frame), marks on its seek bar and a button that seeks to just after the next match comes on. Each line is saved with the detector's box, which leaves room around the letters, and the recogniser's place for each word. The feed trims that room by shares measured on real pictures and then keeps the outline a fixed distance from the letters in screen pixels. Words with no space between them (`end-to-end`) are saved with one shared place, so `storage/ocr.py` estimates each one's part from its letters when it reads the line. The boxes take `--media-text-match`, which defaults to the theme's accent, inside a line of `--media-text-match-text`, the colour that contrasts with it.

`has:note` matches captured Community Note text or any `community_notes` version, including removed notes. It also includes direct `quote_of` sources using indexed relations, including quoted targets outside collections. It does not follow deeper quotes.

## Results and pagination

Search can return posts and Articles, with collection filtering and relevance/newest/oldest CLI sorts. Web feeds also support random, most-liked, liked-order and added-order modes. Added order (`added_latest`, `added_earliest`) sorts by the earliest `added_at` among a post's memberships in the searched collections, and `added_since:`/`added_until:` test each membership's `added_at` on its own. Both compare `added_at` as text, which works because every writer stores `datetime.isoformat()` in UTC; neither has an index, and on 100,000 posts each costs about as much as another full-scan filter. Post results deduplicate membership observations at the post boundary; collection filters still refer to actual memberships.

Chronological results use the normalized timestamp and numeric timeline key from the lowest membership row key in the selected collections. Unknown timestamps come last in both directions; timeline keys and text IDs break ties in the requested direction. Hydration preserves this order and uses the same membership. Mixed post/Article search uses these same keys. Export has its own legacy-date ordering contract.

Relevance adds up what each word matches, as a share of that word's best match in the same index; `storage/word_matches.py` holds the scale. BM25 can't be compared between indexes, because each scores a word by how rare it is there: a word common in posts and rare in images would otherwise put every image first. For one word, where it was found decides: the post's own text, then its author's name, text read from its media and its description. For several, neighbouring words found side by side add as much as a word's best match, words within four of each other half that, and place only settles near ties. An `OR` group counts its best alternative. A pasted post ID or link leads whatever else matches.

`search_fts()` owns mixed post/Article projection and merging for read consumers, including the CLI. Relevance puts both kinds on one scale, with an Article's words counting as its own text and words together counting as they do in a post, before applying the final limit. Post-only CLI search preserves the shared post page's SQL order and total rather than sorting its hydrated rows again. Structured post filters remain unavailable when Article results are requested.

Indexes and derived facts support normal reads without reparsing each raw payload. Count work can be requested independently from the first result page. Keep exact totals distinct from absent/deferred totals; `next_cursor`, null on the last page, lets a client continue without inventing a page count.

Cursors bind query context, ordering mode and position. Like-order cursors also carry a derived revision so a changed order can return an explicit expired-cursor error instead of silently skipping posts. Invalid search/cursor inputs return 400; an order revision conflict returns 409.

## Feed and post routes

`GET /api/v1/tweets` accepts `q`, `collection`, `sort`, `limit`, `random_seed`, and `cursor`. Limit is 1 through 100. It pages only by cursor: no cursor, or an empty one, is the first page. It returns `tweets`, `next_cursor`, `total` (counted on the first page of a list without text terms, else null) and the words to mark, for text, media and descriptions. `GET /api/v1/tweets/count` provides the matching count separately. `GET /api/v1/tweets/lookup` takes up to 100 comma-separated IDs and returns each post's stored card, building the rest as `/tweets/{tweet_id}` does, with unknown IDs listed in `missing`. `GET /api/v1/tweets/facets` counts the same matches by one facet (`by`): `FacetsMixin.facet_counts` reuses the search's `matches` set from `_search_matches`, so collection scope and the hidden and uncaptured exclusions agree with the list. Time facets group `created_at_ts` in SQL and return every bucket. Value facets read one row per post and value (memberships for author and language, facts for hashtags and mentions, `post_tags` for tags, attachments for link hosts and media types) and count distinct posts in Python, most first, cut to `limit`. On 100,000 posts a facet takes 60 to 250 ms with a warm cache. Both lookup and facets are declared before `/tweets/{tweet_id}`, which would otherwise take their names as IDs.

`GET /api/v1/tweets/{tweet_id}` returns one post as the feed shows it: a saved post's stored card, or for a post outside every collection a card built from its stored object; an Article in it is the list excerpt. The conversation route below carries the full post.

Detail routes collect saved parents, focal content, author-thread rows and other replies through indexed relationships. Quote pages, raw capture views, availability/history and Community Notes have separate resources. Use the shared availability/card/Article formatters so a quote and a focal tweet follow the same contract.

List, detail and quote payloads carry posts in the post model below; X's own JSON is available through its own route. Direct browser document paths serve the app shell, including `/search?q=…`, `/post/ID` and quote views, so refresh/back/forward remains usable. A search URL names its `collection` and `sort` only when they differ from every tweet in that collection's usual order.

## Post model

`web/post_model.py` turns each annotated post (`annotate_web_tweets`) into the model every post payload carries: feed pages, the stored feed cards, conversations (`main`, `parents`, and each reply in `replies` with its `descendants`) and quote pages. The browser draws its fields as they are and never reads X's JSON, which only `/api/tweets/{tweet_id}/raw` returns.

| Field | Contents |
| --- | --- |
| `tweet_id`, `created_at`, `synced_at` | ISO 8601 UTC with `Z`, to the second; a date that can't be read is null (X's string stays in `/raw`). `synced_at` is when the copy shown was captured: the post's object when it shows that, else its first membership. |
| `author` | `id`, `username`, `display_name`, and the captured `description`, follower counts and `verified_type` (`blue`, `business` or `government`) when the payload has them. A business or government type counts even when X left the verified flags false. |
| `text` | The display text: entities decoded once, leading reply handles and the media, quote and card links X appends removed. Renderers only escape it. |
| `links` | `{url, expanded_url, display_url}` for each t.co link: the short link, its destination and the text X shows for it. Without the last two, they repeat the link. |
| `reply_to` | Handles the reply addresses, in display order. |
| `in_reply_to` | `{tweet_id, username}` of the post it replies to. |
| `metrics` | `replies`, `reposts`, `quotes`, `likes`, `bookmarks`, `views`, each a number or null. |
| `media`, `article` | Media with only the fields the page draws; a list card limits Article text to 600 characters and omits `content_state`. The thread returns the saved body, which may itself be a preview. |
| `card` | A poll (`type`, `choices` of `{label, count}`, `final`), a link preview (`type` `summary` or `summary_large_image`, `title`, `description`, `domain`, `url`, `image`), or null. `image` is an archived picture's media path (below), never a remote picture. |
| `note` | The Community Note: `text`, `links` as `{start, end, url, expanded_url}` UTF-16 offsets into the text, and `proposed`. |
| `quoted_tweet`, `retweeted_tweet` | The quoted and reposted posts in the same model, or null. |
| `collections` | Every collection the post is saved in, whichever list it appears in, as `{name, added_at, synced_at, folder_id}` in row-key order (`fetch_tweets_by_ids(include_memberships=True)`). Null on a quoted or reposted post, which is read without its memberships. |
| `hidden` | Whether the owner hid the post; null on a nested post. |
| `tags` | The post's saved tags and description from `saved_tags`, or null when it has neither. |
| `availability` | `{state, reason}`. The browser words each reason itself: `UNAVAILABLE_MESSAGES` in `feed/render/cards.js`, which a test keeps equal to the server's messages. |
| `placeholder` | The archive holds no copy of the post, only a relation naming it; the card shows a notice in its place. |
| `display` | How the page lays the post out, outside the API's stability promise. `text_preview`, `long_text`, `has_attachment` and `expandable` collapse it: `text_preview` is a string only when the collapsed post shows less than `text` (X's display range, or a cut at a word near 280 characters), and the flags choose the clamp and Show more. `text_missing` means nothing was captured to show (no text, media, link-card picture or Article), and `note_history` that its Community Note changed. The reference documents `display` as an open object, so these keys can change without a new API version. |

The model reproduces how the page read X's payload, quirks included, so cards render unchanged: display ranges are UTF-16 offsets, whitespace and truthiness follow JavaScript, and a post saved in X's flat v1.1 shape has no entities or display range to apply. `tests/fixtures/web_raw_tweets.json` holds annotated posts (`full`), their models (`model`) and the markup recorded for them (`markup`); `tests/web/test_post_model.py` checks the models and `tests/js/test_web_feed_render.cjs` checks that the renderer draws that markup from them.

Stored feed cards (`web/card_cache.py`) are serialized models, kept until something they show changes. Triggers on `archive`, `community_notes` and `tweet_checks` advance a generation and record, in `tweetnook_web_card_changes`, the generation at which each row's post last changed, or for a URL row its URL. Each card is stored with the generation it was built at and with the other posts and URLs it shows (`tweetnook_web_card_sources`): the posts nested in it, and the URLs of its Community Note links, whose destinations come from URL rows that name no post. A card is served only while neither its own post nor any of those has changed since. The generation is read before a missing card is built, so a write that lands during the build retires the card. A post has one card, whichever list shows it, stored under `CARD_FORMAT`. A change to the model's shape needs a new format name: cards stored under any other name are then never served, and the first cards a process stores delete them.

Fetches for the Web leave each post's stored JSON as text (`parse_raw_json=False`), and `annotate_web_tweets` parses only the copy a post shows. Most posts show their enriched object, so the copy saved with the membership is never parsed. The one exception is a post with a video or GIF: the fetch parses its payload for the playback geometry.

## Route groups

- Tweet, thread, quote, author and search routes are in `routes/tweets.py`.
- Loading more of a post's replies from FxTwitter, and the media of the posts that brings, is in `routes/replies.py`, over `web/more_replies.py`.
- Tags, both a post's and the archive's tag list, are in `routes/tags.py`.
- Text read from a post's media by OCR is in `routes/ocr.py`.
- Setup, credentials, import staging and replay connection are in `routes/setup.py`.
- Worker/job options and run/start/queue controls are in `routes/jobs.py`; runs, their logs and stopping one are in `routes/activity.py`.
- `/status` and the `/events` stream are in `routes/status.py`, over `web/status.py` (see [Web and jobs](web-and-jobs.md#logs)).
- Runtime configuration, schedule and Gemini controls have dedicated route modules.
- `routes/agent_tagging.py` serves the tagging MCP: batches of posts and their results, the tag table and cleanups, backfill pages, and the JPEGs an agent looks at (downscaled photos, contact sheets, video frame grids), and a video's file for an agent that can watch it. It also reads and saves the owner's tagging preferences, which the MCP adds after the rules of each pass; an app password may save them, while only the browser session undoes a cleanup or queues Gemini's posts for retagging. The lead agent of a run reports its model and effort through `status` (`PUT /run`), and results saved from that MCP session, or from another session of the same client, are recorded with them. Codex attaches both to every tool call, a subagent's own to its calls, so those values are recorded instead and its lead isn't asked. Workers are never asked, and the rules and batches they get don't mention it. The server adds the version of the rules itself (`rules_version` in `mcp/rules.py`). Its shapes follow the MCP's tools, so it stays internal.
- `routes/mcp.py` serves the MCP servers, the archive's at `/mcp/archive` and tagging's at `/mcp/tagging`, over Streamable HTTP: one JSON-RPC message per POST, answered as JSON, with no event stream. They are siblings so a reverse proxy can expose `/mcp/archive` by prefix without tagging. A tool works through the routes above and `/api/v1`, called in-process with the agent's app password. Each endpoint checks the app password itself (`verify_archive_mcp_credentials`, `verify_tagging_mcp_credentials` in `deps.py`): it never accepts the session cookie, and it asks for the password even when no web password is set. The archive takes either app password and has no tools that write; it tells an agent only about what the archive has, leaving `list_tags`, `media_text` and the filters in `/api/v1/status`'s `empty_filters` out of its instructions and tool list while nothing can match them, though they still answer if called; tagging takes only the read-and-edit one, since every MCP message is a POST and the method can't tell its reads from its writes. The session ID an initialize returns carries the client's name, which tagging results are saved under, so a session holds no server state; it also carries whether the client said it shows MCP Apps views, which decides whether archive's `show_posts`, `post_pictures`, `play_video` and card instructions are exposed, whether tagging's `show_sample` draws a first run's sample as cards or returns it as text for the agent to put in a table, and whether the app-only tools its cards call are listed. All of them are listed only until the run is past its sample, so later sessions don't carry them. `show_sample` refuses while the sample still needs a pass, and names it. Each request answered also records the agent as connected (`web/agent_connections.py`), which `/api/access` reports; an `X-TweetNook-Client` header names the client instead, for a proxy such as `mcp-proxy`, which initializes under its SDK's generic name. The archive MCP's `show_posts` takes a list of posts and shows them in one card with arrows to step through them; it answers with their text and one TweetNook link to them for the agent, a search for their IDs whose `title` parameter the search box shows in place of the query, and with the posts in its result's `_meta` for the `ui://tweetnook/cards` view a client that supports MCP Apps frames in its chat, which draws it with the app's card renderers; the frame can't reach the server, so the result carries the first post's pictures inline, and the other posts' pictures and a video the user clicks arrive as data: URIs from `post_pictures` and `play_video`, tools only the view can call.
- `routes/mcp_setup.py` serves the setup guides an agent follows to connect a client, `/setup/mcp-archive.md` and `/setup/mcp-tagging.md`, without a login and before Setup is complete. Connecting a client is the same for both, so each is the shared `mcp/guides/setup.md` followed by that server's own rules and check (`archive.md`, `tagging.md`); `mcp/setup.py` joins them and fills in the address the request came to, each server's connection name, its tool names and the pinned `mcp-proxy` release (`MCP_PROXY_VERSION`), so they match the installed release.
- Settings > Access (the login password, both app passwords, the web server address) is in `routes/access.py`. Its answer also carries each MCP server's connection details and the server's address on the network, which the Agent search and Agent tagging add-ons and Setup's two agent pages build their setup from. Opening one of those pages makes its app password if there is none, and the page regenerates it; Access links to them.
- Analytics, storage totals, notices and avatars are separate read/control resources.
- `routes/api_docs.py` serves the OpenAPI document and the RapiDoc page.
- `routes/fonts.py` serves the Chirp font the server downloads as the themes' default font. Like `/static/`, it needs no login and works before Setup.

The page and internal routes require `verify_credentials`, and `/api/v1` requires `verify_api_credentials` (no web password). App passwords can use the public API, the MCP endpoints and the agent tagging routes the tagging MCP's tools call, and nothing else. Undoing a cleanup still takes the browser session: a cleanup never changes an undone tag again, and only the owner settles a tag that way. So does queueing Gemini's posts for retagging, which replaces their tags for good. Read-only passwords cannot edit posts. Archive-dependent reads also require `require_store`. Setup/status/configuration remain usable before a store exists. Keep masked secrets out of serialized responses and validate run IDs and managed paths before returning logs/files.

## Endpoints

Routes are defined in `web/routes/`. `tests/web/test_api_contract.py` compares these tables with the registered methods and paths, including router prefixes and replay methods.

The public API is versioned under `/api/v1` (`API_V1` in `web/deps.py`) and changes only additively. The browser uses the same endpoints as any other client. Archived files are addressed by post and media key, `/api/v1/tweets/{tweet_id}/media/{media_key}` and its `/poster`, never by where the file sits in the data folder, so the storage layout can change without breaking a saved path. The post model builds these paths for `download.path`, `download.thumbnail_path` and a link card's `image` (`_media_url`) once the row has a `local_path`. `routes/media.py` looks the row up by post and key, then serves its file only if it resolves inside the media folder.

| Method | Path | Module |
| --- | --- | --- |
| GET | `/api/v1/tweets` | `tweets.py` |
| GET | `/api/v1/tweets/count` | `tweets.py` |
| GET | `/api/v1/tweets/facets` | `tweets.py` |
| GET | `/api/v1/tweets/lookup` | `tweets.py` |
| GET | `/api/v1/tweets/{tweet_id}` | `tweets.py` |
| GET | `/api/v1/tweets/{tweet_id}/thread` | `tweets.py` |
| GET | `/api/v1/tweets/{tweet_id}/quotes` | `tweets.py` |
| GET | `/api/v1/tweets/{tweet_id}/history` | `tweets.py` |
| GET | `/api/v1/tweets/{tweet_id}/notes` | `tweets.py` |
| GET | `/api/v1/tweets/{tweet_id}/captions` | `media.py` |
| GET | `/api/v1/tweets/{tweet_id}/ocr` | `ocr.py` |
| PUT | `/api/v1/tweets/{tweet_id}/hidden` | `tweets.py` |
| DELETE | `/api/v1/tweets/{tweet_id}/hidden` | `tweets.py` |
| GET | `/api/v1/authors` | `tweets.py` |
| GET | `/api/v1/authors/{user_id}` | `tweets.py` |
| DELETE | `/api/v1/tweets/{tweet_id}/tags` | `tags.py` |
| PUT | `/api/v1/tweets/{tweet_id}/tags` | `tags.py` |
| GET | `/api/v1/tags` | `tags.py` |
| GET | `/api/v1/authors/{user_id}/avatar` | `avatars.py` |
| GET | `/api/v1/tweets/{tweet_id}/media/{media_key}` | `media.py` |
| GET | `/api/v1/tweets/{tweet_id}/media/{media_key}/captions` | `media.py` |
| GET | `/api/v1/tweets/{tweet_id}/media/{media_key}/poster` | `media.py` |
| GET | `/api/v1/status` | `status.py` |
| GET | `/api/v1/events` | `status.py` |
| GET | `/api/v1/runs` | `activity.py` |
| GET | `/api/v1/runs/{run_id}` | `activity.py` |
| GET | `/api/v1/openapi.json` | `api_docs.py` |

Internal routes serve the app's screens, job controls, raw payloads and global tag operations. They stay under `/api/` and may change in any release.

| Method | Path | Module |
| --- | --- | --- |
| GET | `/api/activity/runs/{run_id}/log` | `activity.py` |
| GET | `/api/about` | `about.py` |
| GET | `/api/jobs` | `jobs.py` |
| GET | `/api/tweets/{tweet_id}/raw` | `tweets.py` |
| POST | `/api/tweets/{tweet_id}/replies` | `replies.py` |
| POST | `/api/tweets/{tweet_id}/media` | `replies.py` |
| DELETE | `/api/tags/{tag:path}` | `tags.py` |
| POST | `/api/tags/merge` | `tags.py` |
| POST | `/api/activity/runs/{run_id}/stop` | `activity.py` |
| POST | `/api/jobs/{key}/run` | `jobs.py` |
| DELETE | `/api/jobs/{key}/queue` | `jobs.py` |
| GET | `/api/docs` | `api_docs.py` |
| GET | `/api/config` | `config.py` |
| GET | `/api/config/defaults` | `config.py` |
| GET | `/api/config/schema` | `config.py` |
| POST | `/api/config` | `config.py` |
| GET | `/api/access` | `access.py` |
| POST | `/api/access/app-password` | `access.py` |
| POST | `/api/access/password` | `access.py` |
| POST | `/api/access/sign-out-others` | `access.py` |
| GET | `/api/stats` | `stats.py` |
| GET | `/api/stats/status` | `stats.py` |
| POST | `/api/stats/refresh` | `stats.py` |
| GET | `/api/notices` | `notices.py` |
| POST | `/api/notices/dismiss-all` | `notices.py` |
| DELETE | `/api/notices/dismissed` | `notices.py` |
| POST | `/api/notices/dismiss` | `notices.py` |
| GET | `/api/activity/server-log` | `activity.py` |
| GET | `/api/activity/schedule` | `activity.py` |
| PUT | `/api/activity/schedule` | `activity.py` |
| GET | `/api/setup` | `setup.py` |
| PUT | `/api/setup/replay` | `setup.py` |
| PUT | `/api/setup/replay/placeholder-media` | `setup.py` |
| PUT | `/api/setup/replay/skip-quote-expansion` | `setup.py` |
| PUT | `/api/setup/replay/skip-link-previews` | `setup.py` |
| DELETE | `/api/setup/replay` | `setup.py` |
| PUT | `/api/setup/auth` | `setup.py` |
| PUT | `/api/setup/archive` | `setup.py` |
| DELETE | `/api/setup/archive` | `setup.py` |
| POST | `/api/setup/archive/import` | `setup.py` |
| POST | `/api/setup/archive/empty` | `setup.py` |
| POST | `/api/setup/migrate` | `setup.py` |
| GET | `/api/setup/schedule` | `setup.py` |
| PUT | `/api/setup/schedule` | `setup.py` |
| POST | `/api/setup/complete` | `setup.py` |
| POST | `/api/setup/extras/done` | `setup.py` |
| POST | `/api/setup/addons/{addon}/done` | `setup.py` |
| GET | `/api/dev/replay/status` | `dev_replay.py` |
| GET | `/api/dev/replay/x/{host}/{path:path}` | `dev_replay.py` |
| HEAD | `/api/dev/replay/x/{host}/{path:path}` | `dev_replay.py` |
| POST | `/api/dev/replay/x/{host}/{path:path}` | `dev_replay.py` |
| GET | `/fonts/chirp-{weight}.woff` | `fonts.py` |
| GET | `/api/automated-tagging` | `automated_tagging.py` |
| PUT | `/api/automated-tagging` | `automated_tagging.py` |
| GET | `/api/automated-tagging/tweets` | `automated_tagging.py` |
| POST | `/api/automated-tagging/test` | `automated_tagging.py` |
| POST | `/api/automated-tagging/models` | `automated_tagging.py` |
| GET | `/api/ocr` | `ocr_settings.py` |
| POST | `/api/ocr/model` | `ocr_settings.py` |
| POST | `/api/ocr/setup` | `ocr_settings.py` |
| GET | `/api/ocr/languages` | `ocr_settings.py` |
| POST | `/api/ocr/models/{key}` | `ocr_settings.py` |
| DELETE | `/api/ocr/models/{key}` | `ocr_settings.py` |
| DELETE | `/api/ocr/unused` | `ocr_settings.py` |
| GET | `/api/agent-tagging/status` | `agent_tagging.py` |
| PUT | `/api/agent-tagging/run` | `agent_tagging.py` |
| GET | `/api/agent-tagging/progress` | `agent_tagging.py` |
| PUT | `/api/agent-tagging/gemini-posts` | `agent_tagging.py` |
| GET | `/api/agent-tagging/sample` | `agent_tagging.py` |
| GET | `/api/agent-tagging/preferences` | `agent_tagging.py` |
| PUT | `/api/agent-tagging/preferences` | `agent_tagging.py` |
| POST | `/api/agent-tagging/batches` | `agent_tagging.py` |
| POST | `/api/agent-tagging/results` | `agent_tagging.py` |
| GET | `/api/agent-tagging/vocabulary` | `agent_tagging.py` |
| GET | `/api/agent-tagging/tags` | `agent_tagging.py` |
| GET | `/api/agent-tagging/cleanups` | `agent_tagging.py` |
| POST | `/api/agent-tagging/cleanups` | `agent_tagging.py` |
| POST | `/api/agent-tagging/cleanups/{cleanup_id}/undo` | `agent_tagging.py` |
| GET | `/api/agent-tagging/backfill` | `agent_tagging.py` |
| POST | `/api/agent-tagging/backfill` | `agent_tagging.py` |
| GET | `/api/agent-tagging/posts/{tweet_id}/media/{number}/image` | `agent_tagging.py` |
| GET | `/api/agent-tagging/posts/{tweet_id}/sheet` | `agent_tagging.py` |
| GET | `/api/agent-tagging/posts/{tweet_id}/media/{number}/frames` | `agent_tagging.py` |
| GET | `/api/agent-tagging/posts/{tweet_id}/media/{number}/file` | `agent_tagging.py` |
| POST | `/mcp/archive` | `mcp.py` |
| GET | `/mcp/archive` | `mcp.py` |
| POST | `/mcp/tagging` | `mcp.py` |
| GET | `/mcp/tagging` | `mcp.py` |
| GET | `/setup/{guide}` | `mcp_setup.py` |

## OpenAPI document

The OpenAPI document lists the public API; every other router sets `include_in_schema=False`. It's served at `/api/v1/openapi.json`, and RapiDoc shows it at `/api/docs` (`routes/api_docs.py` and `api_docs_page.py`), both behind the login. `scripts/build_pages_demo.py` reuses `api_docs_page.py` with `docs/openapi-v1.json` to publish a static read-only reference at `/api/docs/` alongside the GitHub Pages demo (`allow-try="false"`). FastAPI's own `/docs`, `/redoc` and `/openapi.json` are turned off because they would be served without a login. Public routes depend on `verify_api_credentials`, which declares the `AppPassword` bearer scheme (`app_password_scheme`) and accepts it or the session cookie, never HTTP Basic; `tests/web/test_api_contract.py` checks that each operation lists it. RapiDoc is vendored from the `rapidoc` package by `web-tools/build.cjs`. The page shows only Classic Light and Classic Dark: it loads `themes.js` and `static/js/api-docs.js`, which paints the classic theme on the same side as the app's theme (or the one last picked with the page's toggle, saved as `tvx-api-docs-scheme`), and `static/css/api-docs.css` maps the painted variables onto RapiDoc's tokens. RapiDoc's `color-scheme="auto"` follows the `color-scheme` that painting sets on `<html>`. RapiDoc's own icons are hard-coded in its shadow DOM, so `static/css/api-docs-rapidoc.css`, which RapiDoc copies in through its `css-file` attribute, masks them with the app's XDS icons and, in RapiDoc's wide layout, starts its two scroll areas below the page's header, which floats over them as the app's glass, and gives the sidebar's sticky filter strip the same glass so the two read as one surface; it also stacks each request parameter into one column inside RapiDoc's card and gives each response's Example and Schema tabs the same card, reaching the request and response components' own shadow roots through the parts they export; and draws RapiDoc's search popup as the app's dialogs. RapiDoc jumps to a section with `scrollTo({ top })`, which ignores scroll padding, so `api-docs.js` wraps its main column's `scrollTo` to stop each jump the header's height short; each rule starts with `:host` to outrank RapiDoc's adopted stylesheets. The server picker is hidden: the document lists no servers, so Try uses the page's origin.

Starlette returns plain text for media range errors (400 and 416). JSON errors have one shape, `{"detail": {"code", "message"}}`: `web/errors.py` gives an `HTTPException` raised with a plain message its status's code (`not_found`, `conflict`, ...), keeps a code the raiser chose (`setup_required`, `cursor_expired`, `not_queued`, ...), turns FastAPI's validation errors into `invalid_request` with the issues under `errors`, and answers any other exception with a generic `internal_error` 500, after which Starlette re-raises it so the traceback is logged. A public route raises a condition a client must tell apart with its own code: `search_error` and `invalid_cursor` in `web/errors.py` map search and cursor failures, and internal job routes distinguish supervisor conflicts from invalid options. `ErrorDetail.code` in `schemas/common.py` lists every code, and `errors(..., codes=...)` names each operation's own in the reference. The UI reads them with `apiErrorMessage` and `apiErrorCode` from `core/http.js`.

Response models in `web/schemas/` only document responses. Handlers return `json_response` (`web/responses.py`), which serializes with orjson, or stored card bytes. FastAPI validates and re-encodes any other return value against `response_model`, which would cost time on every feed page and turn a model mismatch into a 500. The tests check the models instead: `tests/web/test_api_contract.py` validates real responses from a seeded archive and the recorded post models, and fails on a field the models don't list. Models whose keys vary (`OpenModel`, such as an Article's content) are exempt from that check.

`docs/openapi-v1.json` is the committed contract. The contract test compares it with the generated description. With `TWEETNOOK_V1_BASELINE` set to the path of a previously released document it also checks compatibility against that version, even after regeneration. It checks operation names, authentication, parameters and defaults, request bodies, response codes and formats, required fields, types and closed enums. For compatible changes regenerate the file with `uv run python scripts/export_openapi.py`. Explicit `operation_id`s keep generated client method names stable when a handler is renamed.

## Response details

The stats report (`tweetnook.stats.build_stats_report`) is a list of ordered sections with `id`, `title`, `data`, `columns` and `rows`. Section data supplies the values; table columns describe collection rows. The CLI and `/api/stats` own their labels and grouping. Collections appear once in `rows`, with an empty `data` object. The `insights` section feeds the Analytics highlights; the CLI doesn't draw it, so `tweetnook stats` doesn't collect it. Its posting times are UTC, and the browser shifts the week grid into local time.

Chronological feed cursors seek through indexed date/sort/ID boundaries; liked-order cursors seek sequence positions and carry an input revision. Other complex search cursors can retain offsets, so deep paging isn't universally constant-time. Treat cursor data as opaque and retain query, collection, sort and seed between requests. Random order without a `random_seed` draws a new seed for each first page and stores it in the cursor, so later pages continue that order. An empty `cursor=` starts cursor paging.

Text results return a null total while `/api/v1/tweets/count` computes exact deduplicated matches on a private reader. Filter-only/feed totals can be returned immediately. A continuation page (a non-empty `cursor`) returns a null total; the first page's count stands for the whole list. Positive text drives relevance by default; filter-only queries default to newest. Hidden exclusion is relaxed when any `is:hidden` clause is present, then the compiler evaluates its positive/negative/OR predicate normally.

Numeric query filters validate once during parsing. ID and engagement bounds must fit SQLite's signed 64-bit integer domain. Unix timestamp bounds must be finite and retain fractional seconds in comparisons. Invalid numeric clauses produce `SearchQueryError` and HTTP 400 for both list and count endpoints.

Quoted text must contain a non-whitespace character. Empty phrases, including negated and OR alternatives, are rejected during parsing with `SearchQueryError` and HTTP 400 instead of reaching full-text execution.

CLI `search` and `view` require positive limits, and `view` accepts only `newest` or `oldest` sorting. Invalid options fail during CLI parsing before archive opening or upgrades. Storage export readers retain their separate zero-limit contract for direct callers.

Article search uses the shared query parser and matches saved Article text in Python. It rejects structured post filters, selects collection memberships and excludes hidden posts before limiting results. Article dates and relevance are sorted across matching candidates before the result limit is applied.

Storage resolves one ancestor chain in directional lookup order, and detail assembly loads and renders that same chain. It walks up to fifty parents with cycle protection and every descendant reply with indexed breadth-first frontier reads, or the first `reply_limit` of them; the archive MCP asks for 250, about as much as an agent can use. The response marks omitted parents and replies with `parents_truncated` and `reply_tree_truncated`. Each direct reply in `replies` includes `tweet` and a flat `descendants` list of `{tweet, depth, parent_tweet_id}` in display order. The web app puts branches marked `collapsed` behind Show other replies. `saved_quote_count` counts the saved posts that quote the focal post.

`more_replies` says whether to offer Load more replies: X counted more replies than are saved, or the count was read within a week of posting, while most replies are still to come. Once FxTwitter's list has been read to its end, only a higher count brings the offer back. There is none for a post X no longer has, with FxTwitter off, or on an install that replays another server. `POST /api/tweets/{tweet_id}/replies` answers with only the new direct replies, in the same shape, so the browser adds them after the ones on screen instead of reordering the conversation. It then asks for each new post's media with its own request, so the text doesn't wait for the pictures. New replies' links wait for the next sync's link step, which fills in what search and exports use rather than anything a reply shows.

The public lists that page (posts, quotes, tags and runs) return `{<items>, next_cursor}` with a bounded `limit` and an opaque `cursor`; an empty cursor is the first page. Author search and an author's snapshots each return a bounded list. Post cursors come from the search compiler (above) and are bound to their query, collection, sort and seed, so a cursor from another search is a 400. `web/cursors.py` encodes the list name, selector and last sort key in URL-safe base64 JSON for quotes, tags and runs. A different target post ID, tag query or job filter returns 400. Page size can change. Counts and ordering reflect live data. Quote lists (`/tweets/{tweet_id}/quotes`) run in descending post ID order, include canonical context objects outside collections, and keep a placeholder for each uncaptured source; like the post list, they count `total` only on the first page. The tag list (`GET /api/v1/tags`) matches every `q` fragment literally and case-insensitively, most-used first with ties in descending key order, up to 1,000 a page; Settings → Tags walks every page. Author search is local, 10 matches by default and up to 50. `GET /api/v1/authors/{user_id}` takes the handle and name from the author's newest capture of any post (404 when there is none) and lists distinct captured profile states by fetch time, not post time, with a limit from 1 through 100. The handler reads one extra state to set `snapshots_truncated`.

Author search selects one saved row per case-insensitive handle (`tweetnook_authors`) using the newest post date and a known author ID. ID, spelling and display name come from that row. Exact handles rank before prefixes and substrings, and SQL wildcard characters in the query are literal text. `username` keeps only the handle's row, so the profile card resolves a mention's handle to an ID before it asks for the author.

Tag deletion (`DELETE /api/tags/{tag}`) captures the remaining path, including slashes inside a label. Clients encode the complete label once with `encodeURIComponent`; the server uses the decoded value without another decoding pass.

The Web conversation-expansion job selects due archive targets. Its options omit `--refresh`, which the CLI reserves for explicit post targets. Unsupported run options are rejected before a job is queued.

Highlight terms come from submitted positive text/hashtag clauses and are applied before safe HTML escaping, including quote text and Show more.
