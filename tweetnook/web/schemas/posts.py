"""The post model (``web/post_model.py``) and the payloads that carry posts."""

from __future__ import annotations

from typing import Any, Literal

from pydantic import Field

from tweetnook.web.schemas.archive import AuthorMatch
from tweetnook.web.schemas.common import ApiModel, OpenModel, Time


class Author(ApiModel):
    id: str | None
    username: str | None = Field(description="The handle, without @.")
    display_name: str | None
    description: str | None = Field(None, description="The bio, when the post captured it.")
    followers_count: int | None = Field(None, description="When the post captured it.")
    following_count: int | None = Field(None, description="When the post captured it.")


class Link(ApiModel):
    url: str = Field(description="The t.co link as it appears in `text`.")
    expanded_url: str = Field(description="Where it leads; the t.co link when X didn't say.")
    display_url: str = Field(
        description="The shortened destination X shows in its place; falls back to `expanded_url`."
    )


class InReplyTo(ApiModel):
    tweet_id: str | None
    username: str | None


class Metrics(ApiModel):
    """Counts as X last reported them; null when the capture had none."""

    replies: int | None
    reposts: int | None
    quotes: int | None
    likes: int | None
    bookmarks: int | None
    views: int | None


class MediaDownload(ApiModel):
    path: str | None = Field(
        None,
        description="The archived file's path on this server, "
        "`/api/v1/tweets/{id}/media/{media_key}`. Null until the file is downloaded.",
    )
    thumbnail_path: str | None = Field(
        None,
        description="A video's archived poster: the file's path followed by `/poster`. Null "
        "until the poster is downloaded.",
    )


class Media(ApiModel):
    """Keys the capture didn't have are left out."""

    type: str | None = Field(None, description="`photo`, `video` or `animated_gif`.")
    source: str | None = Field(
        None,
        description="Where it came from: `tweet_media` (the post itself), or in an "
        "Article's `media`, `article_cover` or `article_media`. New values may appear.",
    )
    url: str | None = Field(None, description="The original address on X's servers.")
    thumbnail_url: str | None = None
    width: int | None = None
    height: int | None = None
    duration_millis: int | None = None
    aspect_ratio: list[float] | None = Field(None, description="A video's `[width, height]`.")
    media_key: str | None = None
    media_id: str | None = None
    alt_text: str | None = None
    download: MediaDownload | None = None


class PollChoice(ApiModel):
    label: str
    count: int


# Card types are a closed set: a card of a type this list doesn't name is left out
# (`card` null) rather than added, since a new type needs its own fields.
class PollCard(ApiModel):
    type: Literal["poll"]
    choices: list[PollChoice]
    final: bool = Field(description="Whether voting had ended when the post was captured.")


class LinkCard(ApiModel):
    type: Literal["summary", "summary_large_image"]
    title: str | None
    description: str | None
    domain: str | None
    url: str | None = Field(description="The page the card links to.")
    image: str | None = Field(
        description="The archived picture's path on this server, in the form of a media "
        "item's `download.path`; never a remote address."
    )


class NoteLink(ApiModel):
    start: int | None = Field(description="UTF-16 offset into the note's text.")
    end: int | None
    url: str
    expanded_url: str | None


class Note(ApiModel):
    """The Community Note X showed on the post. `/notes` lists every recorded version."""

    text: str
    links: list[NoteLink]
    proposed: bool = Field(description="Shown to raters only, not yet to everyone.")


class Availability(ApiModel):
    """Whether X still shows the post. `/history` lists the checks behind it."""

    state: str = Field(
        description="`available`, `unavailable`, `incomplete` (saved without its details) or "
        "`not_archived`. New states may appear: treat an unknown one as `incomplete`."
    )
    reason: str | None = Field(
        description="Why it is unavailable or incomplete: `protected_account`, "
        "`suspended_account`, `account_missing`, `withheld`, `not_found`, "
        "`deleted_by_author`, `archive_deleted`, `unavailable_unknown`, `not_archived` or "
        "`details_not_archived`."
    )


class PostTags(OpenModel):
    tags: list[str]
    description: str | None = None


class Membership(ApiModel):
    """A collection the post is saved in."""

    name: str = Field(
        description="`likes`, `bookmarks` or `tweets`, as the `collection` parameter names "
        "them. New collections may appear."
    )
    added_at: Time | None = Field(description="When the archive first saw it there.")
    synced_at: Time | None = Field(description="When a sync last saw it there.")
    folder_id: str | None = Field(description="The bookmark folder, when X said.")


class Article(OpenModel):
    """Lists carry excerpts. Conversations include the saved copy, possibly only a preview."""

    article_id: str | None = None
    title: str | None = None
    summary_text: str | None = None
    content_text: str | None = None
    content_preview: bool | None = Field(None, description="`content_text` is an excerpt.")
    content_state: dict[str, Any] | None = Field(
        None, description="X's structured body, in X's own format."
    )
    canonical_url: str | None = None
    published_at: Time | None = None
    status: str | None = Field(
        None,
        description="`body_present` when the archive has the whole body, `preview_only` "
        "when it has only the excerpt.",
    )
    media: list[Media] = Field(default_factory=list)


class Post(ApiModel):
    tweet_id: str
    author: Author
    created_at: Time | None = Field(
        description="When it was posted; null when X's date couldn't be read."
    )
    synced_at: Time | None = Field(description="When the copy shown was last captured.")
    text: str = Field(
        description="The display text: entities decoded, leading reply handles and the media, "
        "quote and card links X appends removed."
    )
    links: list[Link]
    in_reply_to: InReplyTo | None
    reply_to: list[str] = Field(
        description="Handles this reply addresses, without @, in display order."
    )
    metrics: Metrics
    media: list[Media]
    card: PollCard | LinkCard | None = Field(discriminator="type")
    article: Article | None
    note: Note | None
    quoted_tweet: Post | None
    retweeted_tweet: Post | None = Field(description="For a repost, the post it reposts.")
    collections: list[Membership] | None = Field(
        description="Every collection the post is saved in, in unspecified order. Empty "
        "for a post outside them. Null for a quoted or reposted post nested in another."
    )
    hidden: bool | None = Field(
        description="Hidden from lists and searches. Null for a nested post."
    )
    tags: PostTags | None = Field(description="The post's tags and description.")
    availability: Availability | None
    placeholder: bool = Field(
        description="The archive holds no copy of the post, only that another post quoted, "
        "reposted or answered it; show a stand-in. `availability` says why."
    )
    display: dict[str, Any] = Field(
        default_factory=dict,
        description="Layout hints the web app's renderer reads, such as `text_preview` (the "
        "collapsed text). Outside the "
        "stability promise: its keys can change or go in any release, so don't rely on them.",
    )


class TweetPage(ApiModel):
    tweets: list[Post]
    next_cursor: str | None = Field(
        description="Pass as `cursor` for the next page; null on the last."
    )
    total: int | None = Field(
        description="Matching posts, or null when only `/count` can say (text searches) and "
        "on continuation pages."
    )
    highlight_terms: list[str] = Field(description="Words a client may highlight.")


class TweetCount(ApiModel):
    total: int


class FacetBucket(ApiModel):
    key: str = Field(
        description="The value, in a form search takes back: a year `2025`, month "
        "`2025-03`, day `2025-03-14` or UTC hour `09`; an author's user ID; a tag as "
        "the tag list shows it; a hashtag or handle in lowercase without `#` or `@`; a "
        "link's host; a language code; or `photo`, `video` or `animated_gif`."
    )
    count: int = Field(description="Matching posts with this value.")
    author: AuthorMatch | None = Field(
        None, description="With `by=author`: who the user ID belongs to."
    )


class TweetFacets(ApiModel):
    by: str
    total: int = Field(description="Posts the search matches, with or without a value.")
    buckets: list[FacetBucket] = Field(
        description="Time facets: every bucket, oldest first. Others: most posts first, "
        "up to `limit`. A post with several values, such as tags, counts in each."
    )
    truncated: bool = Field(description="True when `limit` left out buckets.")


class TweetLookup(ApiModel):
    tweets: list[Post] = Field(description="The posts found, in the order asked.")
    missing: list[str] = Field(description="Listed IDs the archive has no post for.")


class ThreadDescendant(ApiModel):
    tweet: Post
    depth: int = Field(description="2 for a reply to a direct reply, and so on.")
    parent_tweet_id: str = Field(description="The post it replies to.")


class ThreadReply(ApiModel):
    """A direct reply to the conversation's post."""

    tweet: Post
    collapsed: bool = Field(
        False, description="Display hint. The web app initially folds this branch."
    )
    descendants: list[ThreadDescendant] = Field(
        description="Its own replies, depth-first, to the conversation's limit."
    )


class Thread(ApiModel):
    main: Post
    saved_quote_count: int = Field(description="Saved posts quoting it, as `/quotes` lists them.")
    parents: list[Post] = Field(description="Saved posts above it, oldest first.")
    replies: list[ThreadReply] = Field(description="Branches with replies first, then by likes.")
    parents_truncated: bool = Field(description="More than 50 parents in the saved chain.")
    reply_tree_truncated: bool = Field(description="Replies past the conversation's limit.")


class QuotePage(ApiModel):
    tweets: list[Post] = Field(
        description="Newest first. A quote whose post wasn't captured is a placeholder."
    )
    next_cursor: str | None = Field(
        description="Pass as `cursor` for the next page; null on the last."
    )
    total: int | None = Field(
        description="Saved posts quoting it, on the first page; null on continuation pages."
    )


class HistoryStatus(ApiModel):
    state: Literal["available", "unavailable", "unknown"] = Field(
        description="Availability is unknown without a conclusive check or a recorded loss."
    )
    reason: str | None = Field(
        description="Why it is unavailable, in the codes of a post's `availability.reason`."
    )
    last_checked_at: Time | None = Field(description="ISO 8601 UTC.")
    next_login_check_at: Time | None = Field(description="ISO 8601 UTC.")


class HistoryEvent(ApiModel):
    at: Time | None = Field(description="ISO 8601 UTC.")
    type: str = Field(
        description="What happened: `saved`, `saved_related`, `available`, `missing`, "
        "`restored`, `details_filled`, `protected`, `fetched`, `thread_saved`, "
        "`not_returned`, `note_added`, `note_changed` or `note_removed`. New types may appear."
    )
    event: str = Field(default="", description="`type` in words, with its details. Display-only.")
    via: str = Field(
        description="Who recorded it: `archive` (saving), `check` (the availability check), "
        "`fxtwitter` or `login` (a lookup with your X login)."
    )
    source: str = Field(default="", description="`via` in words. Display-only.")
    collection: str | None = Field(
        description="For `saved`, the collection: `likes`, `bookmarks` or `tweets`."
    )
    status: str = Field(description="`available`, `unavailable`, `protected`, `note` or `info`.")
    reason: str | None = Field(
        description="For `missing`, why, in the codes of a post's `availability.reason`, "
        "when the source said."
    )
    detail: str | None = Field(default=None, description="`reason` in words. Display-only.")


class TweetHistory(ApiModel):
    tweet_id: str
    status: HistoryStatus
    events: list[HistoryEvent] = Field(description="Newest first.")


class NoteVersion(ApiModel):
    text: str
    entities: list[dict[str, Any]] = Field(description="X's link entities for the text.")
    first_seen_at: Time | None = Field(description="ISO 8601 UTC.")
    last_seen_at: Time | None = Field(description="ISO 8601 UTC.")
    removed_at: Time | None = Field(description="ISO 8601 UTC.")
    current: bool
    via: str = Field(
        description="`check` when an availability check saw it, or `archive` when it came "
        "with the saved post before any check, as in a history event's `via`."
    )
    source: str = Field(default="", description="`via` in words. Display-only.")


class NoteHistory(ApiModel):
    tweet_id: str
    versions: list[NoteVersion] = Field(description="Newest first.")


class HiddenState(ApiModel):
    hidden: bool


class SavedTags(ApiModel):
    tags: PostTags | None = Field(description="What was saved; null once nothing is left.")
