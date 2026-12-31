# Search

Start with a word you remember, then add an author, date, tag, or media filter to narrow the results. The same search syntax works in the browser search bar, `tweetnook search`, the HTTP API, and AI agent search.

```text
coffee from:alice
"train station" has:image
tag:recipes since:2025-01-01
```

## Words, phrases, and operators

- **Multiple words:** Every word must match (`AND` is implicit).
- **Exact phrases:** Wrap words in double quotes (`"home office"`).
- **Word prefixes:** Add a trailing `*` to match word beginnings (`garden*`).
- **Exclusions:** Prefix a word, phrase, or filter with `-` or `NOT` (`"home office" -has:video`, `coffee NOT decaf`).
- **Alternatives:** Use uppercase `OR` between two adjacent clauses (`cats OR dogs from:alice` requires either `cats` or `dogs`, and must be from Alice). `OR`, `AND`, and `NOT` must be uppercase; parentheses do not group clauses.
- **Contractions:** Unquoted contractions match with or without the apostrophe (`im` finds `"I'm"` and `don't` finds `dont`). Put a word in quotes to require the exact spelling.
- **Direct lookup:** Paste a post link (`x.com`, `twitter.com`, `fxtwitter.com`, `vxtwitter.com`, or `fixupx.com`) or a numeric post ID to jump straight to that post, followed by any posts mentioning the ID.

By default, words match a post's text, its author's name, image alt text, saved video captions, and text read from images and videos when local OCR is enabled.

## Where words match

Use `in:` to restrict which fields your search words check, or to search saved descriptions (which are not included by default):

| Query | Searches in |
| --- | --- |
| `coffee in:text` | Only the post's own text. |
| `coffee in:media` | Only alt text, video captions, and OCR text from images and videos. |
| `coffee in:description` | Only saved descriptions (including on a quoted post). |
| `coffee -in:media` | The default fields, excluding media text. |

`in:` applies to every word in the query wherever you place it, and you can combine places with a comma or by repeating it (`coffee in:text,description` or `coffee in:text in:description`). It does not affect structured filters like `from:` or `tag:`, and cannot be used inside an `OR`.

## Matching multiple values

Separate values with a comma inside a filter to match **any** of them:

| Query | Finds |
| --- | --- |
| `has:image,video` | Posts with a photo, a video, or both. |
| `from:alice,bob` | Posts by either account. |
| `tag:"home cooking,travel"` | Posts with either tag. |
| `coffee in:text,media` | `"coffee"` in post text or media text. |
| `-is:reply,quote` | Posts that are neither replies nor quote posts. |

To require **all** values instead, repeat the filter (`has:image has:video` finds posts with both). Date, numeric, and ID range filters accept one value each. If a tag itself contains a comma in its name, `tag:` still matches it.

## Filters

### People, dates, and links

| Filter | Finds |
| --- | --- |
| `from:alice` | Posts by that account (`@` is optional). |
| `to:alice` | Replies addressed to that account. |
| `mentions:alice` | Posts mentioning that account. |
| `since:2025-01-01 until:2026-01-01` | Posts published in 2025 (`since` is inclusive, `until` is exclusive; UTC dates). |
| `added_since:2026-05-01` / `added_until:...` | Posts saved to your archive in that range (accepts `YYYY-MM-DD` or UTC timestamps like `2026-05-01T12:30:00Z`). |
| `#gardening` or `hashtag:gardening` | Posts with that hashtag. |
| `url:example.com` | Posts with saved links containing that text. |
| `conversation_id:123456789` | Posts in a specific conversation. |
| `quoted_tweet_id:123456789` | Posts quoting a specific post. |

### Post types and status

| Filter | Finds |
| --- | --- |
| `has:image` | Posts with photos. |
| `has:video` | Posts with videos or GIFs. |
| `has:media` | Posts with photos, videos, or GIFs. |
| `has:links` | Posts with saved links. |
| `has:article` | Posts with an X Article. |
| `has:note` | Posts with current or past Community Notes (including on directly quoted posts). |
| `is:reply`, `is:quote`, `is:retweet` | Replies, quote posts, or reposts. |
| `is:thread` | Self-replies continuing an author's own thread. |
| `is:verified` | Posts from verified accounts (as saved when captured). |
| `is:hidden` | Posts hidden from normal browsing. |
| `is:uncaptured` | Entries whose post content has not been saved. |
| `is:missing` | Archived posts recorded as unavailable on X. |
| `is:resurrected` | Previously unavailable posts that became accessible again. |

Entries with no captured content and hidden posts are excluded from normal feeds and searches unless explicitly queried with `is:uncaptured` or `is:hidden`. `has:note` includes past Community Note versions and notes on directly quoted posts (one level deep).

### Tags and descriptions

```text
tag:travel
tag:"home cooking"
```

`tag:` matches assigned tags, including tags on a quoted post. Plain keyword searches do not check tags, so use `tag:` when searching labels, and add `in:description` to search descriptions saved alongside tags.

### Engagement and metadata

- **Counts:** `min_faves:100`, `min_retweets:20`, and `min_replies:5` filter by saved engagement counts.
- **Exact timestamps and IDs:** `since_time:` / `until_time:` accept Unix timestamps; `since_id:` / `max_id:` filter by post ID range.
- **Metadata:** `lang:en` matches X's detected language; `source:` matches the saved posting client; `card_name:` matches link-card type.
- **Legacy `filter:` aliases:** `articles`, `images`, `links`, `media`, `native_video`, `nativeretweets`, `quote`, `replies`, `self_threads`, `threads`, `verified`, and `videos`.

## Command-line search

```bash
tweetnook search 'coffee from:alice' --limit 50 --sort newest
tweetnook search 'tag:travel' --collection bookmark,like
tweetnook search 'gardening' --type post,article
```

`tweetnook search` defaults to posts, 20 results, and `relevance` order (other sorts: `newest`, `oldest`). Use `--collection` with `bookmark`, `like`, `tweet`, or a comma-separated combination. Pass `--type article` (or `post,article`) to search full saved Article text; Article search accepts plain text rather than post filters (use a normal post search with `has:article` to combine with author, date, or tag filters).

If a post you expect is missing from results, switch to **All tweets**, check active filters, or try `is:hidden`. See [Syncing](syncing.md) if you are still bringing in older history.
