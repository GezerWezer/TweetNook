# Storage

The active backend is SQLite, opened through `open_archive_store`. It stores multiple record types in the `archive` table and maintains derived search structures alongside it. A database is `archive.db` under the resolved data directory; files such as media live beside it.

## Layout

`ArchiveStore` in `storage/backend.py` owns the SQLite connection and combines one mixin per storage concern. Each mixin lives in its own module and inherits the mixins it calls, so the class headers show which groups depend on which.

| Module | Owns |
| --- | --- |
| `record_types.py` | `RecordType`, the names of the record types below. |
| `common.py` | SQL fragment helpers, source names and ranks, shared hidden/uncaptured/note filters. |
| `db.py` | Serialized transactions, query helpers, cache revisions, read warming, close and optimize. |
| `schema.py` | Table layout, FTS and derived tables, `SCHEMA_VERSION`, upgrades from released schemas. |
| `records.py` | Row construction, row keys, `PageBuffer` and source-precedence merging. |
| `ownership.py` | Write modes and the fields each worker owns. |
| `sync_state.py` | Sync cursors, the archive owner and import manifests. |
| `ingestion.py` | Normalized official-import observations, membership and graph prefetch, placeholder gating and batch completion. |
| `tweets.py` | Timeline page writes: raw captures, memberships and `persist_page`. |
| `objects.py` | Canonical tweet objects and their relations, media, URLs and articles. |
| `details.py` | Tweet detail, thread, unavailable-tweet and FxTwitter writes. |
| `enrichment.py` | Media download, URL unfurl, link card and resurrection queues. |
| `checks.py` | Availability check results, context checks and Community Notes. |
| `tag_schema.py` | The tag tables and description index, and the upgrade that moves tags out of archive rows. |
| `tags.py` | Post tags and descriptions, global tag edits, hidden tweets, tagging candidates and the tagger's record. |
| `agent_tagging.py` | Agent tagging's own tables (claims, cleanups, aliases, audits and backfill decisions) and the reads its passes make. |
| `presentation.py` | Batched saved post/attachment/article/link-card observations, note observation state and archive-save history facts. |
| `conversations.py` | Directional ancestor/reply traversal, bounded thread observations, quote counts/pages and stored tweet JSON. |
| `relations.py` | Known-ID, thread-target, URL-reference and quote lookups. |
| `authors.py` | Avatar URLs, handle resolution, profile snapshots and handle search. |
| `reads.py` | Feed pagination, like order, ID fetches and row hydration. |
| `exports.py` | Which posts an export writes, those related to them, and the saved details a card leaves out. |
| `stats.py`, `report_facts.py` | Counts, the archive summary and typed database facts for requested report sections. |
| `insight_facts.py` | Facts behind the Analytics highlights: posting times, top accounts, hashtags, posts no longer on X, and the accounts most active in replies. |
| `prune.py` | Context graph projections, scoped row and media inventories, prune deletion. |
| `imports.py` | Official-archive import cleanup and rehydration from raw captures. |
| `search.py` | Full-text and structured search. |
| `facets.py` | Counts of a search's matches grouped by date, author, tag and other facets. |
| `search_query.py` | Search query parsing, filter predicates, sorts and cursors, shared by CLI search and web feeds. |
| `word_matches.py` | The posts one searched word finds in each place `in:` can name, and their relevance rank. |
| `empty_filters.py` | The search filters nothing in the archive can match, for the search box and the archive MCP to leave out. |
| `spellings.py` | The other spellings a searched word also matches: contractions and hyphenated words. |
| `ordering.py` | Logical-post membership keys and shared chronological ordering for feeds and mixed search. |
| `like_order.py` | Like order rebuilt from captured observations. |
| `ocr.py` | Text read from media, each post's merged text and its FTS index, and which media OCR reads. |
| `captions.py` | Saved subtitle tracks, each post's spoken text and its FTS index, the alt text index, and which videos to look for captions on. |
| `replay_reads.py` | Read-only queries a developer replay source answers from, outside `ArchiveStore`. |

Put a new storage operation in the module for its concern, and add a mixin base only when it calls into another group. Bases follow the order in `ArchiveStore`'s header, which keeps Python's method resolution order consistent.

## Opening the archive

`open_archive_store` in `storage/backend.py` opens SQLite archives. With `create=False`, a missing archive stays missing, which lets the web server offer Setup without creating an empty database as a side effect. Legacy LanceDB content requires an explicit migration.

Writable connections use WAL and recursive triggers. Database configuration sets the page-cache and memory-mapping allowances. Shared web connections disable CPython's prepared-statement cache; private read-only connections serve work that needs a reader confined to one thread. Close connections through the store lifecycle.

`transaction()` serializes mutations and nests helpers through savepoints. If SQLite aborts the entire transaction or savepoint rollback fails, further mutations are refused until the outer scope exits, and that scope cannot report success. The original database failure still propagates from the failing helper.

Statistics collect only the requested database facts in one bounded read snapshot, then release it before filesystem measurement and presentation. Collection-only reports avoid health graphs; owner-only access reads archive metadata directly. Overview and collections use the same valid-date bounds and ignore malformed dates. Highlights count a post saved to several collections or bookmark folders once. Their figures describe saved posts. Conversation context (post objects that aren't saved themselves) is totalled separately for words, media, video time, posting times and unavailable posts, so the page can add it on request without mixing it into the saved figures. Context posts whose conversation started elsewhere count as replies, which rank the accounts most active in replies; a reply to a conversation or post the same account wrote continues its own thread and doesn't count. Like counts, hashtags and mentions have no context totals, because they would mean parsing every context post's raw JSON. The saved count of posts no longer on X, and its reasons, match what `is:missing` finds, so they skip hidden and uncaptured posts. The overview's media, link and author counts cover the whole archive, context included. A caller with pending writes borrows its existing transaction without committing or rolling it back.

The SQL callbacks for export order and text identity register once at connection creation, before the store is shared. Reads never replace functions while another cursor is active.

The schema maintains content and Community Note flags used by search, including uncaptured placeholders and note history. Migrations backfill derived data transactionally while preserving saved content. The content flag's placeholder check can't call Python, so `saved_post_text_sql` approximates `is_placeholder_text`: it handles tab, newline, carriage return, no-break space and curly apostrophes, but not repeated spaces, other Unicode spaces or non-ASCII case. A placeholder written with those counts as content in the flag.

Schema migrations run when a writable store opens. `SCHEMA_VERSION` in `storage/schema.py` is the authoritative version. New databases receive the latest schema; migrations must preserve existing archive content and update derived structures as needed. The upgrade to schema 13 drops two manifest columns nothing read, which rewrites the table once, so the first open of a large archive afterward takes longer and needs room for the rewrite. The upgrade to schema 14 rebuilds the membership and attachment indexes with every column search reads, so search pages come from those small indexes instead of the large archive rows. The upgrade to schema 15 adds the tables the store derives for its own reads: one row per saved tag, each handle's latest saved row, the persisted like sequence and the stored feed cards. Each is built from the archive rows and kept current by triggers. Every writable open compares the feed card triggers with the ones the code defines and rebuilds them if they differ, so a change to them reaches archives already at schema 15 without a migration. The upgrade to schema 16 moves each post's tags, description and tagging record out of its `media_tag` archive row, and its `tagging_retry:` metadata row, into the tag tables below, checks the counts, deletes the old rows and drops the derived tag tables built from them. It also adds the OCR and caption tables, which start empty because no earlier release saved that text, and the `alt_text` column, which it fills from the media payloads already saved. It drops four indexes that nothing read or another index covers, and rebuilds three to hold only the rows they are read for; SQLite reuses the freed pages, and the file shrinks only when `optimize` runs.

An upgrade first checks for free disk space of `MIGRATION_SPACE_FACTOR` times the database size (`DERIVED_MIGRATION_SPACE_FACTOR` from schema 13, whose upgrade rewrites only derived tables and indexes), then runs in one transaction. Any failure other than a locked database becomes `ArchiveUpgradeError`, and the archive stays on its old schema. The Web server then records the `ARCHIVE_UPGRADE_NOTICE` notice, reports the error through `/api/setup`, and doesn't try again until it restarts, because status polls reconcile and each attempt rewrites the archive. The notice stays until an archive opens, so the installer and `tweetnook update` read it to tell whether the upgrade worked, even behind a password.

Creation and every upgrade path run the same two steps. `_create_canonical_tables` owns saved data beside the `archive` table: `community_notes`, `tweet_checks`, `tweet_check_history` and the tag, agent tagging, OCR and caption tables, so readers can rely on them. `_create_derived_structures` owns what can be rebuilt. It drops every trigger on `archive` and recreates each from its current definition, so a changed definition reaches existing archives; each table keeps its own backfill decision. `CREATE INDEX IF NOT EXISTS` keeps an old index definition, so an index whose definition changes goes in `REDEFINED_INDEXES` and one that is no longer needed in `REMOVED_INDEXES`. Upgrades drop both first.

## Record types

| Record | Purpose and identity |
| --- | --- |
| `tweet` | Collection membership, including collection/folder and timeline ordering. |
| `tweet_object` | Canonical saved content for one tweet ID. |
| `tweet_relation` | Directed reply, quote, repost, and other extracted relationships. |
| `raw_capture` | A source observation with operation, cursors, timestamp, HTTP status and raw JSON. |
| `sync_state` | Per-collection head and backfill progress. |
| `media` | Media identity, remote variants, local paths, hashes and download state. |
| `url`, `url_ref` | Shared URL metadata and each post's link references. |
| `article` | Article metadata, text, content payload and status. |
| `import_manifest` | Archive digest, owner/import counts, warnings and follow-up state. |
| `tweet_hidden` | A local visibility choice. |
| `metadata` | Durable application metadata and accounting values. |

Name record types through `RecordType` from `storage/record_types.py`, in SQL text as well as Python, so a misspelt type fails at import time instead of matching no rows. In SQL, interpolate the member as a quoted literal (`'{RecordType.MEDIA}'`) rather than binding it as a parameter: the partial indexes are declared on literal record types, and SQLite only uses one when the query's condition is the same literal.

Use the row-key helpers in `ArchiveStore`; don't invent identifiers in callers. A canonical tweet object and its memberships are different facts. Deleting or enriching context must not manufacture a bookmark, like, or authored membership.

`metadata_value(key)` reads a durable value. `reserve_metadata_counter(key, decide)` runs its read and optional replacement inside one immediate transaction and commits before returning. It refuses enclosing transactions so quota reservations cannot be lost after a request is dispatched; quota policy stays in tagging and never opens or rolls back a connection transaction itself.

## Merge rules

`flush(buffer)` owns complete-record persistence and clears the batch only after a successful commit. A nonempty flush refuses any enclosing transaction, keeping its rows available for a standalone retry. A failed flush keeps the batch available for retry; feature code does not merge or clear its dictionaries. The low-level `merge_rows` operation replaces complete records, setting omitted columns to NULL and participating in an enclosing transaction when present.

`ingest_import_batch(observations, membership=...)` owns import row construction, key prefetch, sparse-like placeholder gating and completion. Importers keep payload adaptation, chunk sizing, counts and progress. `current_objects(ids, cursor=...)` reads canonical state with pending batch visibility; checks and resurrection use storage-owned flushes.

`PageBuffer` collects related writes and tracks pending rows so a later item in a batch sees earlier writes. Source ranks prefer `live_graphql` over `fxtwitter` over `x_archive`. Merge code preserves better content, timestamps, downloaded files, and provenance when a weaker payload arrives. A batch can also look for a post that another connection saves before the batch is written. The write (`_write_buffer`) finds such rows inside its transaction and merges with them as if they had been there from the start, so the better source wins, downloaded files stay, and a video keyed differently by X and FxTwitter keeps one row.

### Field ownership

Every write is one of three modes, named in `storage/ownership.py`:

- A **provider observation** is a response just received. It may change every family, subject to source rank.
- A **saved-evidence replay** rebuilds rows from a capture already on disk, as `rehydrate` does. It follows the same content rules but keeps the row's lifecycle, because an old capture says nothing about now. A row it creates starts `pending`, with no status or check time, because no request was made.
- A **worker result** is the outcome of follow-up work on a row. `worker_changes` refuses a field outside that worker's list.

| Family | Fields | Owner |
|---|---|---|
| Content | Tweet and author text, note text, media and URL descriptions | The higher-ranked source, or the later copy at equal rank. A blank value never replaces a saved one. |
| Payload | `raw_json` | The same winner, keeping what only the losing copy has: its note, Article state and the image of a matching card. Text and payload are chosen together, so a post's long text stays with the payload it came from. |
| Provenance | `source`, `provenance_source` | The source whose copy won. An unavailable capture names the provider that answered. |
| Lifecycle | `deleted_at`, `enrichment_*` | Provider observations only. |
| Position | Media `position` | The winning source, because a weaker source's order can differ. |
| Worker results | Download fields on media; fetch fields on URLs, listed in `ownership.py` | The worker. Re-ingesting a post keeps them, and a URL hint from a post only updates a URL its worker hasn't fetched. |

`tests/storage/test_source_pairs.py` checks each family for every ordered pair of sources.

One media item keeps one row per tweet and numeric media ID, because the same video is keyed `7_` by X and `13_` by FxTwitter. A writer finds the saved row by that ID and merges into it, keeping the key that came first, since saved filenames are built from it. The upgrade to schema 13 merges rows saved before this, taking the higher-ranked row's content and any file only the other row has. A file both rows saved stays on disk, unreferenced.

Raw captures remain evidence of the source response. Normalized tweet text, author fields, media and relation rows can be rebuilt through `rehydrate`, but rebuilding isn't a new remote observation. Test quoted and nested content as well as the focal post when changing extraction.

Two tags are the same tag when their stripped, casefolded text matches (`tag_key` in `storage/common.py`). Saved tags keep their spelling. SQL reaches the same rule through the registered `tweetnook_tag_key` function for selection, grouping and counts, so nothing is stored for it. Triggers can't use registered functions, because direct SQL writes must work without them, so hashtag facts are folded with `tweetnook_casefold` when a search compares them.

Tagging coverage counts eligible saved posts and their direct quotes. Tag usage and the average tags per tagged post use the same archive-wide population, including manually tagged context and unavailable posts.

### Text read from media

Three tables in `storage/ocr.py` hold what OCR read, keyed by tweet ID. `ocr_parts` has a row per image, poster or video read, with the model and rules that read it, or its error. `ocr_readings` has the lines of each image or frame that had text, as JSON with their boxes. `ocr_text` is the post's lines merged into one text, refreshed with every part saved, and `ocr_text_fts` indexes it through triggers. The text could be read again from the media, but a large archive takes most of a day, so migrations keep these tables like any other saved data. Pruning a post removes its rows.

### Captions and alt text

`captions` in `storage/captions.py` has a row per video checked for subtitles, with the outcome (`saved`, `no_track`, `unavailable` or `failed`), the tracks and their cues as JSON, and `metadata`, which lists only each track's language and whether X generated it, so a feed page doesn't parse the cues. `caption_text` is the spoken text of all a post's videos, rewritten with every video saved, and `caption_text_fts` indexes it. Migrations keep both tables, and pruning a post removes its rows.

A media item's alt text is the `alt_text` column of its `media` row, and follows the same merge rules as the row's other content. `alt_text_fts` indexes it by the archive row's rowid, and the `alt_text` view gives searches the post each of those rows belongs to.

### Tags and descriptions

Three tables in `storage/tag_schema.py` hold what tagging saves, keyed by tweet ID:

| Table | Holds |
| --- | --- |
| `post_tags` | One row per tag, with its `position` in the post's list and its `tag_key`. A post has a tag key once. |
| `post_descriptions` | The post's description and who wrote it: `owner` for an edit in TweetNook, the tagger's name, or NULL for a description saved before authors were recorded. |
| `post_tagging` | A tagger's record: who tagged the post and when, its `state`, retry attempts and the next retry time, and an agent's unsure notes and sources, with the model, effort and rules version its result was made with (each NULL when unknown). The state is `done` for an agent's result, `gemini` for one of Gemini's, `retag` for a Gemini post queued for agents, and `failed` after a failed Gemini attempt. |

They are separate because they change separately: an owner edits tags without touching the description, a global tag edit rewrites `post_tags` rows alone, and the retry state of a post with no tags needs a home that isn't a tag. `saved_tags(ids)` reads tags and description together for cards, threads and exports. `post_description_fts` indexes descriptions through triggers on `post_descriptions`, and the feed card cache watches both content tables.

`set_post_tags` is the owner's edit, and it takes the post over: the tagger's record goes, so passes that revise a tagger's results leave the owner's tags alone. Removing labels preserves an existing description, including removal of the final label; passing an empty description explicitly clears it. `clear_post_tags` deletes a post's rows from all three tables, so automated tagging sees it as new. A global tag delete or merge changes `post_tags` only, so a tagger that already looked at a post doesn't get it back.

Agent tagging keeps its state in the archive too, in tables `create_agent_tables` makes beside the tag tables. `agent_claims` holds the posts handed to workers, so a pick and its claims commit together and a stopped worker's claims expire after ten minutes. `agent_runs` holds the model and effort a lead agent last reported, by MCP client and session; results whose client doesn't send its own take them for a day after that. An audit that replaces a result replaces all of this with its own, while a backfill or cleanup changes the tags and leaves the record. `agent_cleanup_plans` holds each cleanup's changes, with the tags every post it touched had before each one, so undoing a change can replay the rest. `agent_tag_aliases` holds the spellings a cleanup retired, and `agent_cleanup_reviewed`, `agent_audits` and `agent_backfill_reviewed` what the follow-up passes have already looked at. A cleanup leaves established tags, the owner's and any it once changed and the owner put back (`agent_undone_tags`) alone, so the change the owner undid isn't made again; `agent_cleanup_reviewed` only tells it which tags are new. Their tag keys are agent tagging's loose match keys, not `tag_key`. Pruning a post removes its rows from the per-post tables.

Agents treat the tags on a `gemini` post as the owner's: they aren't handed the post, and no audit or cleanup changes its tags. Queueing (`agent_queue_gemini_posts`) moves those posts to `retag`. The agent reads then treat the post as untagged and leave its tags out of the names to reuse, while the feed, search and `saved_tags` still show them until an agent's result replaces them. `agent_unqueue_gemini_posts` moves back the ones no agent has got to. Schema 15 and older saved Gemini's results and the owner's edits alike, so `mark_gemini_posts` decides during the upgrade: a post is Gemini's when the usage log has a successful request for it and its tags fit what Gemini saved, two to five of them, with a description for a post with media. Without the log every post stays the owner's, since retagging replaces tags for good.

Tagging uses storage-owned quote/type classification and `tagging_context(ids)` for bounded media and text inputs. A post is a candidate when it has no tags and no retry time in the future. `save_tagging_result` and `mark_tagging_failed` own the tagger's writes; the feature validates provider output and retains its batch transaction. A failed attempt never replaces saved tags or a description. A tagger replaces a description it or another tagger wrote, but never the owner's, and generated tags join a legacy description that outlived its tags instead of replacing it.

## Availability and history

Enrichment states include `pending`, `done`, `transient_failure`, `terminal_unavailable`, and `resurrected`. The unavailable reason, checked time, retry count, retry eligibility, and next retry time are separate fields. A transient transport failure must not turn into proof of deletion. Retry queues, marking, check scope and reports share one eligibility predicate: no saved deletion, an explicit eligible flag, and no permanent deletion reason. A NULL flag is ineligible; a NULL reason does not exclude an explicitly eligible row.

Checks and Community Note changes have dedicated history storage. `note_observations(ids)` distinguishes a missing entry (never observed), an observed absent note and an active note. `archive_save_observations(ids)` supplies membership save times or related-post addition times without exposing record types to event presentation. A post can have saved content and a current unavailable state at the same time. See [availability checks](availability-checks.md) for the transition rules.

## Search and ordering

Scalar indexes cover membership, ID, relation, media and queue reads. FTS5 indexes support saved post text and local descriptions. Article text is matched in Python using the shared query parser. Trigger-maintained tweet facts extract common raw-payload filters once when data changes. Cache revisions invalidate derived totals and search pages after relevant writes.

Chronological feed, filtered post search and mixed post/Article results use `storage/ordering.py`: the lowest membership row key within the requested collections supplies the normalized timestamp and numeric timeline key. Undated posts follow dated posts in both directions; timeline keys and text IDs follow the requested direction, with SQLite's native NULL order for timeline keys. Page hydration selects that same membership. Fast continuations seek indexed ranges, including a separate undated tail for oldest order. Export retains its independent legacy-date and integer-key ordering.

Like-order result, capture-page and TEMP-index caches are declared store state. TEMP paging and archive mutations use the same connection lock, while paging savepoints preserve an enclosing transaction.

Like order derives from immutable live/archive observations rather than invented timestamps. `storage/like_order.py` uses anchors shared between captures, preserves preferred observations, and places disconnected history deterministically. Its archive block repair is empirical and chooses the candidate with fewer ordering disagreements against live anchors. Rebuilding is possible without changing the captured evidence.

`completed_manifests()` selects completed imports for deferred enrichment. Rehydration exposes its membership work total through `rehydration_work_total()`; callers do not choose record predicates or count detail captures as membership progress.

`get_complete_import_like_ids()` reads immutable export manifests and Likes captures to snapshot imported membership for catch-up sync. Only completed, nonpartial exports with every declared Likes part saved and its declared count matching qualify. A later source upgrade does not change this import evidence.

## Maintenance

`db check` uses SQLite's quick check; `db check --full` uses its integrity check. `optimize` handles SQLite space/query/index maintenance. Jobs do not perform automatic mid-run or interrupt compaction. Explicit optimization and close-time planner maintenance are separate from job progress.

Prune computes a reachable context graph from saved memberships and current depth settings. It can remove manually expanded context outside that graph. Planning owns a bounded read transaction and drops its TEMP inventory before returning; applying takes the write lock, removes scoped rows/files, and vacuums. Focal-owned authenticated and FxTwitter captures are deleted with pruned context, so local rehydration cannot replay those captures. Kept captures remain source evidence. Before deleting rows, apply atomically publishes root-contained file cleanup intent in `prune-pending.json` beside the database. Failed unlinks remain in that file and are retried by `prune --apply`, including when no rows remain to prune. Each retry protects surviving media references; paths outside media or below symlinks are ignored. Partial cleanup reports committed rows and pending files and exits unsuccessfully. An invalid `prune-pending.json` stops prune, including its dry run, with an error naming the file, because silently dropping it would forget the files it lists. Test the graph and file boundaries before changing it.

Stop writers before copying a whole installation. A live database copy needs SQLite's backup protocol or the relevant WAL state; copying only the main file during writes is not a reliable backup. Keep data, media, configuration and session material private.

## Transactions and indexes

`persist_page` buffers raw capture, memberships, the canonical/secondary graph and sync state before one merge transaction. Direct membership writes take a `TimelineTweet` and an active page buffer; no separate pending-tweet staging map is needed. UPSERT preserves rowids, which matters for the derived full-text documents.

`persist_fx_replies` saves a page of replies fetched for a reader. It may run beside a job, so it never changes a row that exists: it drops a known post's records and keeps only which post that one answers. The same transaction moves the post's `FxTwitterConversation` capture, a single row that holds the next cursor, whether the end was reached and how many replies there were then.

The shared connection is a `SerializedConnection` (`connection.py`), which runs one SQLite call at a time. Without it, a Python SQL function such as `tweetnook_tag_key` deadlocks against a concurrent call on the same connection: the function needs the GIL while its statement holds SQLite's mutex, and CPython binds parameters holding the GIL. The freeze stops every Python thread, including the event loop. Private readers belong to one thread and use a plain connection.

`store.transaction()` serializes writers on the shared connection across selection, transformation and commit. Store helpers nest through savepoints and never commit the enclosing operation. An unowned transaction is rejected without rolling back its work. Passing `write=False` opens a bounded read snapshot on a private reader. Global tag edits, regeneration cleanup and card restoration each own their complete database mutation; file cleanup stays outside SQL transactions. Only writable stores that completed a write transaction run planner maintenance on close; TEMP read indexes do not make a reader a writer.

`archive_fts` is contentless FTS5 with author username, display name, text and Note Tweet text. Triggers index membership rows, not every context object. `archive_tweet_facts` is keyed by membership row key and holds structured fields extracted from raw JSON; triggers keep it aligned even for direct SQL writes. Malformed JSON yields absent facts rather than a failed write.

`archive_tweet_content` holds `has_content` and `has_note` for membership and context-object row keys. Insert/update/delete triggers maintain these indexed flags. When no membership or context object has captured content, the uncaptured filter also checks separate media and Article records by indexed tweet ID and scalar fields. Feeds and Community Note searches do not need to parse JSON on each read.

`post_description_fts` indexes `post_descriptions`, `ocr_text_fts` indexes `ocr_text` and `caption_text_fts` indexes `caption_text`, each keyed by its table's `id` and built by `create_text_index`. A table indexed this way needs that integer key, because a `VACUUM` may renumber the rows of a table without one. Ordinary text clauses also match media text, but only match descriptions when the search says `in:description`.

`idx_archive_tweet_record` leads with the tweet ID, so it serves lookups by ID alone as well as by ID and record type. The indexes for unavailable posts and raw captures hold only those rows, which are a small part of the archive. A query reaches a partial index only by naming the same record type and state as literals.

Creation and migration establish the scalar and full-text indexes. `rebuild_search_index` is the explicit rebuild path. Opening a current-schema archive does not repair missing indexes or run an integrity check.

Bounded caches use persisted revisions and bypass ordinary reuse inside an uncommitted transaction, so a rolled-back write doesn't poison later results. Like-order input revisions are narrower than general content changes. An export ranks and deduplicates membership keys first, then hydrates posts in batches from one read snapshot.

## Legacy migration

`importer/legacy_migration.py` runs the optional LanceDB reader in subprocesses and writes the current SQLite shape. Destination inserts ignore existing row keys so a rerun cannot replace newer rows. A failed source range is retried in smaller batches; unreadable rows can be skipped and reported. Inspect the final migration report, not just the exit code, and retain the source until collection/search/media checks are satisfactory.

`archive.lancedb/` remains a separate source. A current schema open is different from that explicit one-way migration. Test skipped-row/partial reporting, reruns, empty input, destination failures and full-text rebuild after import.
