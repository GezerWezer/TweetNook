# Search

Start with a word you remember. Add an author, date, or type of media when the results need narrowing down. The same search language works in the browser and from `tweetnook search`.

```text
coffee from:alice
"train station" has:image
tag:recipes since:2025-01-01
```

## Search basics

Separate words mean that each word must match. Put a phrase in double quotes to keep its words together. A trailing `*` matches the beginning of a word, as in `garden*`. Use a leading minus or `NOT` to exclude a clause.

Contractions match with or without the apostrophe, so `im` also finds "I'm" and `don't` also finds "dont". Put a word in quotes to match only that spelling.

Words match a post's text and its author's name. They also match text in its images and videos, such as a meme's caption or a screenshot's text, once [`tweetnook ocr run`](cli-reference.md#post-details-and-checks) has read them. Use [`in:`](#where-words-are-looked-for) to look in fewer places, or in descriptions.

```text
"home office" -has:video
cats OR dogs from:alice
coffee NOT decaf
```

`OR` joins the two clauses beside it. In `cats OR dogs from:alice`, the result needs either cats or dogs and must be from Alice. `AND` is optional between the other clauses. Use uppercase for `OR`, `AND`, and `NOT`; parentheses aren't a grouping feature.

To find a post you have a link to, paste the link (an x.com or twitter.com post link) or the post's numeric ID. That post comes first, followed by any posts whose text contains the number.

## Where words are looked for

| Search | Looks in |
| --- | --- |
| `coffee in:text` | Only the post's own text. |
| `coffee in:media` | Only text read from its images and videos. |
| `coffee in:description` | Only its saved description, or that of a post it quotes. |
| `coffee -in:media` | The usual places, without text in images and videos. |

`in:` applies to every word in the search, wherever you put it, and two of them look in both places: `coffee in:text in:description`. It doesn't change filters such as `from:` or `tag:`, and it can't be one side of an `OR`.

## Several values in one filter

Put a comma between values to match any of them:

| Search | Finds |
| --- | --- |
| `has:image,video` | Posts with a photo, a video, or both. |
| `from:alice,bob` | Posts by either account. |
| `tag:"home cooking,travel"` | Posts with either tag. |
| `coffee in:text,media` | "coffee" in a post's own text or in its images and videos. |
| `-is:reply,quote` | Posts that are neither replies nor quote posts. |

To need every value, repeat the filter: `has:image has:video` finds posts with both.

Date, number, and post ID range filters take one value. If you have a tag with a comma in its name, `tag:` finds that tag.

## People, dates, and links

| Search | Finds |
| --- | --- |
| `from:alice` | Posts by that account; an `@` before the name is optional. |
| `to:alice` | Replies addressed to that account. |
| `mentions:alice` | Posts mentioning the account. |
| `since:2025-01-01 until:2026-01-01` | Posts in 2025. The start is included; the end is excluded. Dates use UTC. |
| `#gardening` or `hashtag:gardening` | That hashtag. |
| `url:example.com` | Saved links matching that text. |
| `conversation_id:123456789` | A particular conversation. |
| `quoted_tweet_id:123456789` | Posts quoting a particular post. |

Dates refer to when the post was published, not when you saved it. To search by when your archive saved a post, use `added_since:` and `added_until:`. They take a date or a UTC time such as `added_since:2026-05-01T12:30:00Z`, and match a post added to any of the collections you're searching in that range.

## Post types

| Search | Finds |
| --- | --- |
| `has:image` | Posts with photos. |
| `has:video` | Posts with videos or animated GIFs. |
| `has:media` | Posts with attached photos, videos, or GIFs. |
| `has:links` | Posts with saved links. |
| `has:article` | Posts with an Article. |
| `has:note` | Current or past Community Notes on the post or a directly quoted post. |
| `is:reply`, `is:quote`, `is:retweet` | Replies, quote posts, or reposts. |
| `is:thread` | Replies to the same author, such as continuations of their thread. |
| `is:verified` | Posts with saved verified-account information. |
| `is:hidden` | Posts you've hidden from normal browsing. |
| `is:uncaptured` | Entries whose post content has not been saved. |
| `is:missing` | Posts recorded as unavailable on X, but preserved by your archive. |
| `is:resurrected` | Posts that became available again after being unavailable. |


Entries without captured content are hidden from feeds and searches by default. Use `is:uncaptured` to find them, or `recipe OR is:uncaptured` to include them alongside another search. `-is:uncaptured` excludes them explicitly.

`has:note` includes saved note history, even removed notes, and notes on directly quoted posts outside your collections. It does not follow further levels of quotes. Use `-has:note` to exclude the same posts.

## Tags

```text
tag:travel
tag:"home cooking"
```

`tag:` matches an assigned tag, including tags on a quoted post. An ordinary word doesn't look at tags, so use it when the word isn't in the post itself. To search the descriptions saved with tags, whether you wrote them or they were generated, add [`in:description`](#where-words-are-looked-for).

## Advanced filters

`min_faves:100`, `min_retweets:20`, and `min_replies:5` use the engagement counts saved with the post. `since_time:` and `until_time:` accept Unix timestamps. `since_id:` and `max_id:` filter post IDs. `source:` searches saved posting-client information, `card_name:` matches a saved card type, and `lang:` matches the language X detected, such as `lang:en`.

The older `filter:` forms also work: `articles`, `images`, `links`, `media`, `native_video`, `nativeretweets`, `quote`, `replies`, `self_threads`, `threads`, `verified`, and `videos`.

## Command-line search

```bash
tweetnook search 'coffee from:alice' --limit 50 --sort newest
tweetnook search 'tag:travel' --collection bookmark,like
tweetnook search 'gardening' --type post,article
```

Terminal search defaults to posts, twenty results, and relevance order. Choose `--type article` to search saved Article text, or `--type post,article` for both. Article searches accept text rather than post filters; use a normal search with `has:article` for author, date, and other post filters. Available terminal sorts are `relevance`, `newest`, and `oldest`.

If you don't find a post, try All collections, remove a filter, or look for `is:hidden`. A post that hasn't been imported or synced yet won't appear. See [syncing](syncing.md) if you're still bringing in older history.
