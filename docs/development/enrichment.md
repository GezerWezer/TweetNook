# Enrichment

Enrichment takes content already selected for the archive and fills out its graph or local assets. Standalone jobs and sync follow-ups share configuration, the archive lock, and pipeline reporting.

## Authenticated detail passes

Thread expansion, Article refresh, archive enrichment and resurrection run through `DetailExecutor` in `enrichment/detail.py`. Each pass supplies its targets as an async generator and a function that records an outcome; the executor requests each target through `client/detail.py`, classifies the response into a typed outcome (available, unavailable, absent or failed), and owns pacing and the stop conditions. Selection stays in the pass because a pass can add targets while it runs.

Only remote failures for one target become a failed outcome. Expired auth, feature-flag drift and other run-level errors stop the run, as do local errors. `FocalAbsenceTracker` raises after three consecutive responses in a run that omit the requested post, and a saved or unavailable result resets the count. `enrichment/availability.py` owns the retry schedule and the two writers of a retryable result, `record_unavailable` and `record_transient`. The availability check's public lookups have no focal absences; its login lookups are a resurrection pass, so the same threshold applies.

Passes differ on purpose. A 410 is a failed request for threads and Articles, and evidence of unavailability for enrichment and resurrection. The check keeps its own 404 and outage policy.

## Thread expansion

`enrichment/threads.py` selects due or explicit targets, fetches TweetDetail responses, and persists extracted graph records. Explicit IDs and status URLs are normalized before deduplication. `--refresh` permits revisiting explicitly named targets that have already been expanded.

Saved posts and the author's own thread can lead to quote or linked-status discovery up to `max_linked_depth` (default 50). Other authors' replies use `reply_linked_depth`, limited to zero or one, and `reply_linked_limit`, default 1 per sync. These are graph traversal bounds, not a promise that the remote response contains every reply.

Related posts in a response are insufficient evidence that the target was captured or deleted.

## Articles

`enrichment/articles.py` extracts and refreshes archived Article bodies using TweetDetail. The normal refresh selects incomplete/preview-only Articles; `--all` also revisits complete ones. `--limit` limits automatic selection and is ignored when explicit targets are supplied. Preserve structured body content as well as searchable text, covers, inline media and links.

`web/articles.py` formats saved bodies for the browser, and `static/js/articles.js` renders them. Presentation reads the saved Article state without starting remote fetches.

## Media

`enrichment/media.py` selects pending files, resolves image/video variants, downloads into managed paths, and records hashes, sizes, content types, local paths and failures. Photos-only mode excludes videos and animated GIFs. Retry-failed mode includes previous failures rather than just untouched work.

The media step, in a sync or `tweetnook media download`, also keeps core avatars in `media/avatars/core/`, using `enrichment/avatars.py`. Core authors wrote a saved post or a post one quotes, retweets or links to (`core_author_ids`); authors seen only in conversation context are left to the on-demand cache, and `web.fetch_avatars` governs only that cache. Each run moves pictures of authors who are no longer core back to the cache, moves a cached picture of a core author in instead of downloading it, and downloads what's missing. `core-avatar-state.json` records the newest captured URL each saved picture corresponds to. X gives a changed picture a new URL, so a newer capture triggers a refresh, which tries only that URL and keeps the old file if it fails. When every candidate answers without a usable image, the newest URL is recorded as unavailable and isn't tried again until a newer capture appears; network failures are retried next run.

`core/media_metadata.py` reconciles dimensions/aspect ratios used by the browser. A downloaded file, thumbnail, poster, and remote URL are different candidates; preserve their identities and provenance. Support quoted media and Article assets as well as the focal tweet.

A row's main file and poster download independently, so one failing leaves the other saved and the row retries only what is missing. Only remote failures count against the row; local errors reach the job. Storage exhaustion is a job-level failure. Don't report a failed write as a successful download or leave a row claiming a partial file is complete. The [testing guide](testing.md) covers fixtures and file-boundary checks.

## OCR

`tweetnook ocr run` (`enrichment/ocr.py`) reads the text in saved media with RapidOCR on the CPU, using PP-OCRv6's detector and recogniser on images shrunk to at most 1280 px on their longest side. ONNX Runtime is set to treat denormal weights as zero, which x86 CPUs otherwise process tens of times slower, and to give each session a thread per CPU the process may use (`ocr_threads`, which also honours a container's CPU quota) without spin-waiting: left to itself it counts the host's cores, and the detector's threads spin on while the recogniser's run. It reads core posts only (saved posts and the posts they quote or link to); conversation context is most of an archive's media and nobody saved it. Photos, link-card images and video posters go first, newest post first, then each video and GIF is decoded in order and sampled every two seconds, skipping a sample that looks like the one before. A frame is kept when it shows a line the previous sample didn't.

`keep_line` drops clocks, counters, performance overlays, platform buttons and unsure short lines, and lines are kept in reading order. Each line keeps where its words lie as `[start, end]` fractions along its box (`word_extents`), two numbers a word rather than four corners, since a line's words share its slant and height. Words are counted as search tokenizes them, so the recogniser's pieces (CJK text comes a character at a time) are found in the line's text and merged per word; a line whose pieces don't fit its text keeps no words. Results go to a sidecar database beside the archive (`storage/ocr.py`, `ocr_text.db`) rather than the archive schema: they can be rebuilt from the media, so a file with another `SCHEMA_VERSION` is discarded instead of migrated. A run writes only that file, so it takes its own `ocr.lock` rather than the archive lock and closes the archive once it has listed its targets. Each part (image, poster or frames) is saved as soon as it is read, with its reader name (`model_reader`): the family, the model's sizes and a rules version. A part read under older rules is pending again; one read by a different model is not, so choosing a model doesn't reread the archive, and `--new-model` rereads those parts. A file that can't be read is recorded with its error until `--retry-failed`.

Models live in the data folder's `ocr-models/` (`enrichment/ocr_models.py`), never in RapidOCR's package folder, so a run never downloads anything and an upgrade keeps them. Their addresses and SHA-256 checksums come from RapidOCR's own catalog, so they match the installed version; a download is checked against its checksum and published only once whole, and a file RapidOCR ships with the package is copied instead when it matches. The tiers (`TIERS`: Balanced, Accurate, Best) are the detector's tiny, small and medium sizes, and config's `[ocr]` section holds the detector in use; every tier reads with the small recogniser. `tweetnook ocr download`, `ocr model` and the Settings page (`web/routes/ocr_settings.py`, one download at a time on a thread) all use `download_models`; a model is saved to config only once its files are complete, so OCR always has one it can run. The recogniser reads Chinese, English, Japanese and Latin scripts. RapidOCR's other scripts are PP-OCRv5 recognisers, one per script, offered as script packs: when packs are installed, every line the recogniser scores under `RETRY_BELOW` is cropped and read by each pack, and the line keeps the best-scoring reading, with its word positions placed the way RapidOCR places the recogniser's. RapidOCR's own score filter is turned off so a line in another script reaches the packs; `keep_line` still drops what stays weak. The reader name records the packs (`rapidocr-ppocrv6-tiny-small/2+korean`), but only its base decides whether a part is pending, so adding a pack doesn't reread the archive; `--new-languages` rereads the parts read without one of the installed packs. RapidOCR's Arabic recogniser isn't offered, since it needs `python-bidi` to order right-to-left text, nor its East Slavic one, whose languages the Cyrillic pack reads. Settings offers languages rather than packs: `LANGUAGES` maps each to the pack that reads it, or to none for the model's own, and languages in one script share their pack. Until the model is downloaded, the OCR page is a setup that ticks the languages of at least 10 and 1% of the core posts with media (`ocr_post_languages`, from X's language code on each post) and downloads the chosen tier's model and those packs in one go (`POST /api/ocr/setup`). The server then puts the model in use and queues the first run itself, so the run starts even when nobody is watching the page; Setup's extras page offers the same setup. The OCR job (`jobs/catalog.py`) runs `ocr run` through the job supervisor and is unavailable until the model is downloaded.

## URL unfurling

`enrichment/unfurl.py` resolves expanded/canonical URLs and saves page metadata. It doesn't download preview images. Only HTTP failures and invalid URLs mark a row failed; local errors reach the job. Page metadata comes from the standard library's HTML parser, in any attribute order. A canonical link resolves against the final response URL, and a malformed one falls back to that URL. URL rows can be shared by multiple tweet references. Community Note links are the exception: X gives them only as t.co redirects, so the extractor saves each as a URL row keyed by its t.co URL with no `url_ref`, since they aren't the post's own links, and `backfill_note_link_urls` queues the notes saved before that, once per archive. The Web adds each resolved destination to the note's link as `expanded_url`. Keep fetched metadata separate from original tweet text/entities, and don't replace a real destination with the shortened display label.

A link-card image is presentation metadata, not an attached-photo fact for `has:image`. Browser cards, searches and detail views should use that distinction consistently.

## Unavailable posts

Authenticated restoration is in `enrichment/resurrection.py`; FxTwitter/public checks are in `enrichment/check.py`. Retry policy is reason-aware, bounded, and independent from the last usable saved body. A candidate is revalidated against current state right before its request, and when an account probe moves it to the front, because an earlier result in the same run can settle it. See [availability checks](availability-checks.md).

## Extraction and rebuilds

The extractor unwraps visibility wrappers, prefers valid Note Tweet text, follows embedded quoted/reposted objects for graph extraction, and retains Community Note pivots. Linked traversal across requests is separate from that bounded embedded extraction. Tombstones remain classified results rather than fake normal tweet bodies.

Canonical HTTP(S) URLs lowercase scheme/host, remove fragments/default ports and known tracking parameters, and preserve other path/query data. The canonical hash is a storage identity, so normalization changes need compatibility analysis. Reply, quote, repost, thread-parent/child and linked-status edges have different meanings.

URL unfurling streams each response: a non-HTML answer is recorded from its status and headers without reading the body, and an HTML body is read only up to its first 500,000 bytes. The client timeout bounds each connect and read, so each URL also has an overall deadline of two client timeouts, after which it is recorded as failed. Each URL is saved as soon as it finishes, so a killed worker doesn't fetch it again. Previous failures need explicit retry selection. See [trust and security](architecture.md#trust-and-security) for remote-host and response-size limits.

Rehydration reparses membership rows in batches of 500 plus relevant saved detail captures. Malformed raw responses can fail the pass, and stale secondary rows aren't comprehensively removed. It isn't corruption repair or a live refresh.

Restoration saves recovered context and makes stale expansion state eligible for refresh. Evidence that an account has returned can prioritize its other unavailable posts within the restoration budget.
