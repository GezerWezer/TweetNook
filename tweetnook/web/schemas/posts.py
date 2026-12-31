"""The post model (``web/post_model.py``) and the payloads that carry posts."""

from __future__ import annotations

from typing import Any, Literal

from pydantic import Field

from tweetnook.web.schemas.archive import AuthorMatch, VerifiedType
from tweetnook.web.schemas.captions import CaptionMatch, CaptionMetadata
from tweetnook.web.schemas.common import ApiModel, OpenModel, Time
from tweetnook.web.schemas.ocr import OcrMatch


class Author(ApiModel):
    """Author metadata as captured with a post."""

    id: str | None = Field(description="Numeric X user ID.")
    username: str | None = Field(description="Handle without leading `@`.")
    display_name: str | None = Field(description="Display name at the time the post was captured.")
    description: str | None = Field(
        None, description="Profile bio, when included in the post capture."
    )
    followers_count: int | None = Field(
        None, description="Follower count at the time the post was captured."
    )
    following_count: int | None = Field(
        None, description="Following count at the time the post was captured."
    )
    verified_type: VerifiedType | None = Field(
        None, description="Verified badge at the time the post was captured, when there was one."
    )


class Link(ApiModel):
    """A URL embedded in a post's text."""

    url: str = Field(description="Shortened `t.co` URL as it appears in `text`.")
    expanded_url: str = Field(
        description="Destination URL; falls back to the `t.co` link if X did not expand it."
    )
    display_url: str = Field(
        description="Shortened label X displays for the link; falls back to `expanded_url`."
    )


class InReplyTo(ApiModel):
    """The post and author that a reply answers."""

    tweet_id: str | None = Field(description="Numeric X ID of the parent post.")
    username: str | None = Field(description="Handle of the parent post's author, without `@`.")


class Metrics(ApiModel):
    """Engagement counts as last reported by X; fields are `null` when absent from the capture."""

    replies: int | None = Field(description="Reply count.")
    reposts: int | None = Field(description="Repost (retweet) count.")
    quotes: int | None = Field(description="Quote post count.")
    likes: int | None = Field(description="Like count.")
    bookmarks: int | None = Field(description="Bookmark count.")
    views: int | None = Field(description="View count.")


class MediaDownload(ApiModel):
    """Local archive paths for a downloaded media item."""

    path: str | None = Field(
        None,
        description=(
            "Server path to the archived media file (`/api/v1/tweets/{id}/media/{media_key}`). "
            "`null` until the file is downloaded."
        ),
    )
    thumbnail_path: str | None = Field(
        None,
        description="Server path to a video's archived poster image (`.../poster`). "
        "`null` until the poster is downloaded.",
    )


class Media(ApiModel):
    """An image, video, or animated GIF attached to a post or Article. Uncaptured fields are
    omitted."""

    type: str | None = Field(None, description="Media kind: `photo`, `video`, or `animated_gif`.")
    source: str | None = Field(
        None,
        description="Where the media came from: `tweet_media` (post attachment), or inside an "
        "Article's `media`, `article_cover` or `article_media`. New values may appear.",
    )
    url: str | None = Field(
        None, description="Original remote URL on X's servers (may no longer resolve)."
    )
    thumbnail_url: str | None = Field(
        None, description="Original remote poster URL on X for videos and GIFs."
    )
    width: int | None = Field(None, description="Width in pixels.")
    height: int | None = Field(None, description="Height in pixels.")
    duration_millis: int | None = Field(None, description="Video duration in milliseconds.")
    aspect_ratio: list[float] | None = Field(
        None, description="Video aspect ratio as `[width, height]`."
    )
    media_key: str | None = Field(None, description="Stable media key used in media download URLs.")
    media_id: str | None = Field(None, description="Numeric X media ID.")
    captions: list[CaptionMetadata] | None = Field(
        None, description="Saved tracks in playback preference order."
    )
    alt_text: str | None = Field(None, description="Accessibility alt text provided by the author.")
    download: MediaDownload | None = Field(
        None, description="Local archive download paths, when tracked."
    )


class PollChoice(ApiModel):
    """A single option in an X poll."""

    label: str = Field(description="Choice text.")
    count: int = Field(description="Vote count as captured.")


# Card types are a closed set: a card of a type this list doesn't name is left out
# (`card` null) rather than added, since a new type needs its own fields.
class PollCard(ApiModel):
    """Poll card attached to a post."""

    type: Literal["poll"] = Field(description="Card discriminator; always `poll`.")
    choices: list[PollChoice] = Field(description="Poll choices and their captured vote counts.")
    final: bool = Field(description="Whether voting had closed when the post was captured.")


class LinkCard(ApiModel):
    """Link preview card attached to a post."""

    type: Literal["summary", "summary_large_image"] = Field(
        description="Card layout: `summary` or `summary_large_image`."
    )
    title: str | None = Field(description="Preview title.")
    description: str | None = Field(description="Preview description.")
    domain: str | None = Field(description="Hostname shown on the card.")
    url: str | None = Field(description="Destination URL the card links to.")
    image: str | None = Field(
        description=(
            "Server path to the archived card image (`/api/v1/tweets/{id}/media/{media_key}`), "
            "or `null` if not downloaded; never a remote URL."
        )
    )


class NoteLink(ApiModel):
    """A link embedded within a Community Note."""

    start: int | None = Field(description="Start UTF-16 code-unit offset in the note's `text`.")
    end: int | None = Field(description="End UTF-16 code-unit offset in the note's `text`.")
    url: str = Field(description="Link URL as stored in the note.")
    expanded_url: str | None = Field(description="Expanded destination URL, when available.")


class Note(ApiModel):
    """The current Community Note X showed on the post. Call `/notes` for all recorded versions."""

    text: str = Field(description="Community Note body text.")
    links: list[NoteLink] = Field(description="Links referenced in the note text.")
    proposed: bool = Field(
        description="`true` if the note was only visible to raters and not yet published publicly."
    )


class Availability(ApiModel):
    """Whether the post is still reachable on X. Call `/history` for the underlying checks."""

    state: str = Field(
        description="`available`, `unavailable`, `incomplete` (saved without full details), or "
        "`not_archived`. New states may appear; treat unrecognized values as `incomplete`."
    )
    reason: str | None = Field(
        description="Reason the post is unavailable or incomplete: `protected_account`, "
        "`suspended_account`, `account_missing`, `withheld`, `not_found`, "
        "`deleted_by_author`, `archive_deleted`, `unavailable_unknown`, `not_archived`, or "
        "`details_not_archived`."
    )


class PostTags(OpenModel):
    """Local tags and description saved on a post."""

    tags: list[str] = Field(description="Assigned tags.")
    description: str | None = Field(
        None, description="Local description, whether written manually or generated."
    )


class Membership(ApiModel):
    """A saved collection that contains the post."""

    name: str = Field(
        description=(
            "Collection name: `likes`, `bookmarks`, or `tweets`. New collections may appear."
        )
    )
    added_at: Time | None = Field(
        description="When the archive first recorded the post in this collection (ISO 8601 UTC)."
    )
    synced_at: Time | None = Field(
        description="When a sync last saw the post in this collection (ISO 8601 UTC)."
    )
    folder_id: str | None = Field(description="Bookmark folder ID, when provided by X.")


class Article(OpenModel):
    """An X Article attached to a post. List endpoints carry excerpts; `/thread` includes the
    full saved body when available."""

    article_id: str | None = Field(None, description="X Article identifier.")
    title: str | None = Field(None, description="Article title.")
    summary_text: str | None = Field(None, description="Short summary or preview text.")
    content_text: str | None = Field(None, description="Plain-text body or excerpt.")
    content_preview: bool | None = Field(
        None, description="`true` when `content_text` is truncated to a preview excerpt."
    )
    content_state: dict[str, Any] | None = Field(
        None,
        description="Structured Article body in X's raw format. Outside the stability contract "
        "and may change shape.",
    )
    canonical_url: str | None = Field(None, description="Canonical X URL for the Article.")
    published_at: Time | None = Field(
        None, description="When the Article was published (ISO 8601 UTC)."
    )
    status: str | None = Field(
        None,
        description="`body_present` when the archive holds the full Article body, or "
        "`preview_only` when only a preview excerpt is stored.",
    )
    media: list[Media] = Field(
        default_factory=list, description="Cover and inline media items belonging to the Article."
    )


class Post(ApiModel):
    """An archived X post."""

    tweet_id: str = Field(description="Numeric X post ID.")
    author: Author = Field(description="Author metadata as captured with the post.")
    created_at: Time | None = Field(
        description="When the post was published on X (ISO 8601 UTC), or `null` if X's timestamp "
        "could not be parsed."
    )
    synced_at: Time | None = Field(
        description="When the stored post copy was last captured (ISO 8601 UTC). Unchanged by "
        "local tag or visibility edits."
    )
    text: str = Field(
        description="Cleaned display text with HTML entities decoded and X's automatic leading "
        "reply mentions and trailing media, quote, and card URLs stripped."
    )
    links: list[Link] = Field(description="Links appearing in `text`.")
    in_reply_to: InReplyTo | None = Field(
        description="Parent post this post replies to, or `null` if not a reply."
    )
    reply_to: list[str] = Field(
        description="Handles addressed by this reply, without `@`, in display order."
    )
    metrics: Metrics = Field(description="Captured engagement counts.")
    media: list[Media] = Field(description="Attached photos, videos, and GIFs in display order.")
    card: PollCard | LinkCard | None = Field(
        discriminator="type",
        description="Attached poll or link preview card, or `null` when absent or unsupported.",
    )
    article: Article | None = Field(description="Attached X Article, if any.")
    note: Note | None = Field(description="Current Community Note shown on the post, if any.")
    quoted_tweet: Post | None = Field(description="Quoted post, if any.")
    retweeted_tweet: Post | None = Field(
        description="Original post reposted by this entry, if this is a repost."
    )
    collections: list[Membership] | None = Field(
        description="Collections containing this post (unspecified order). Empty when stored only "
        "as context outside collections; `null` on nested quoted or reposted posts where "
        "memberships were not loaded."
    )
    hidden: bool | None = Field(
        description="Whether the post is hidden from default feeds and searches; `null` on nested "
        "posts."
    )
    tags: PostTags | None = Field(
        description="Local tags and description saved on the post, or `null` if untagged."
    )
    availability: Availability | None = Field(
        description="Current availability status on X, when known."
    )
    placeholder: bool = Field(
        description="`true` when the archive has no saved copy of the post and only knows another "
        "post quoted, reposted, or replied to it. Check `availability` for the reason."
    )
    display: dict[str, Any] = Field(
        default_factory=dict,
        description="Optional web UI layout hints (such as `text_preview`). Outside the stability "
        "contract: keys may change or disappear in any release, so do not rely on them.",
    )


class TweetPage(ApiModel):
    """A page of posts returned by `GET /api/v1/tweets`."""

    tweets: list[Post] = Field(description="Posts in this page.")
    next_cursor: str | None = Field(
        description="Pass as `cursor` to fetch the next page; `null` on the final page."
    )
    total: int | None = Field(
        description="Total matching posts on the first page of non-text queries; `null` for text "
        "searches (use `GET /api/v1/tweets/count`) and on continuation pages."
    )
    highlight_terms: list[str] = Field(
        description="Search terms clients may highlight in matching post text."
    )
    caption_matches: dict[str, list[CaptionMatch]] = Field(
        default_factory=dict,
        description="Matching speech cues by the ID of the post whose media they are in: for a "
        "repost, the reposted post.",
    )
    ocr_matches: dict[str, list[OcrMatch]] = Field(
        description="For each post on this page whose media text contains a highlight term, "
        "keyed by post ID: the images and video frames with matching lines, only those lines, "
        "and which of their words matched. See `GET /api/v1/tweets/{id}/ocr`. Empty without "
        "search text, or when `in:` leaves media out."
    )
    description_terms: list[str] = Field(
        description="Words the search looked for in saved descriptions, with `in:description`. "
        "A post can match by its own description or a quoted post's, both in `tags.description`."
    )


class TweetCount(ApiModel):
    """Exact post count returned by `GET /api/v1/tweets/count`."""

    total: int = Field(description="Total number of matching posts.")


class FacetBucket(ApiModel):
    """A single grouped count returned by `GET /api/v1/tweets/facets`."""

    key: str = Field(
        description="Bucket key formatted for reuse in search: year (`2025`), month (`2025-03`), "
        "day (`2025-03-14`), or UTC hour (`09`); author user ID; tag name; lowercase hashtag or "
        "mentioned handle without `#` or `@`; linked hostname; language code; or `photo`, `video`, "
        "`animated_gif`."
    )
    count: int = Field(description="Number of matching posts in this bucket.")
    author: AuthorMatch | None = Field(
        None,
        description="Author identity for `by=author` buckets (use `author.username` with `from:`).",
    )


class TweetFacets(ApiModel):
    """Faceted post counts returned by `GET /api/v1/tweets/facets`."""

    by: str = Field(description="Facet dimension that was grouped by.")
    total: int = Field(
        description="Total posts matched by the search, including posts with no value for this "
        "facet."
    )
    buckets: list[FacetBucket] = Field(
        description="Grouped counts. Time facets include all buckets oldest first; value facets "
        "are ordered largest first up to `limit`. Posts with multiple values count once in each."
    )
    truncated: bool = Field(
        description="`true` when additional non-time buckets were omitted due to `limit`."
    )


class TweetLookup(ApiModel):
    """Batch lookup result returned by `GET /api/v1/tweets/lookup`."""

    tweets: list[Post] = Field(description="Found posts, in the order requested.")
    missing: list[str] = Field(description="Requested post IDs not present in the archive.")


class ThreadDescendant(ApiModel):
    """A nested reply beneath a direct reply in a conversation."""

    tweet: Post = Field(description="The nested reply post.")
    depth: int = Field(
        description="Nesting depth relative to the main post (`2` for a reply to a direct reply, "
        "and so on)."
    )
    parent_tweet_id: str = Field(description="Post ID that this reply directly answers.")


class ThreadReply(ApiModel):
    """A direct reply to the conversation's main post and its nested reply branch."""

    tweet: Post = Field(description="The direct reply post.")
    collapsed: bool = Field(
        False,
        description="Display hint indicating the web app initially folds this branch (for low-like "
        "mention-only replies).",
    )
    descendants: list[ThreadDescendant] = Field(
        description="Nested replies under this direct reply in depth-first order, up to the "
        "conversation limit."
    )


class Thread(ApiModel):
    """A post together with its archived ancestor chain and reply tree."""

    main: Post = Field(description="The requested focal post.")
    saved_quote_count: int = Field(
        description=(
            "Number of archived posts quoting `main`, matching `GET /api/v1/tweets/{id}/quotes`."
        )
    )
    parents: list[Post] = Field(
        description="Archived ancestor posts above `main`, oldest first (up to 50)."
    )
    replies: list[ThreadReply] = Field(
        description="Direct replies to `main`, branches with nested replies first, then by likes."
    )
    parents_truncated: bool = Field(
        description="`true` when more than 50 archived parent posts exist above `main`."
    )
    reply_tree_truncated: bool = Field(
        description="`true` when `reply_limit` left out archived replies."
    )
    more_replies: bool = Field(
        description="`true` when X may have replies that aren't archived and the web app offers "
        "to load them."
    )


class QuotePage(ApiModel):
    """A page of quoting posts returned by `GET /api/v1/tweets/{id}/quotes`."""

    tweets: list[Post] = Field(
        description="Quoting posts, newest first. Uncaptured quoting posts appear as placeholders."
    )
    next_cursor: str | None = Field(
        description="Pass as `cursor` for the next page; `null` on the final page."
    )
    total: int | None = Field(
        description="Total archived posts quoting the target on the first page; `null` on "
        "continuation pages."
    )


class HistoryStatus(ApiModel):
    """Current availability verdict summarized from a post's history."""

    state: Literal["available", "unavailable", "unknown"] = Field(
        description="`available`, `unavailable`, or `unknown` when no conclusive check or loss has "
        "been recorded."
    )
    reason: str | None = Field(
        description="Unavailable reason code, using the same values as `Post.availability.reason`."
    )
    last_checked_at: Time | None = Field(
        description="When availability was last checked (ISO 8601 UTC)."
    )
    next_login_check_at: Time | None = Field(
        description="Earliest time for the next authenticated X check (ISO 8601 UTC)."
    )


class HistoryEvent(ApiModel):
    """A single recorded event in a post's availability and capture timeline."""

    at: Time | None = Field(description="When the event occurred (ISO 8601 UTC).")
    type: str = Field(
        description="Machine-readable event type: `saved`, `saved_related`, `available`, "
        "`missing`, `restored`, `details_filled`, `protected`, `fetched`, `thread_saved`, "
        "`not_returned`, `note_added`, `note_changed`, or `note_removed`. New types may appear."
    )
    event: str = Field(
        default="",
        description="Human-readable label for `type` (display text; may change wording).",
    )
    via: str = Field(
        description="Source that recorded the event: `archive` (sync or import), `check` "
        "(availability check), `fxtwitter`, or `login` (authenticated X lookup)."
    )
    source: str = Field(
        default="", description="Human-readable label for `via` (display text; may change wording)."
    )
    collection: str | None = Field(
        description="For `saved` events, the collection name (`likes`, `bookmarks`, or `tweets`)."
    )
    status: str = Field(
        description="Event severity category: `available`, `unavailable`, `protected`, `note`, "
        "or `info`."
    )
    reason: str | None = Field(
        description="For `missing` events, the reason code matching `Post.availability.reason`, "
        "when reported by the source."
    )
    detail: str | None = Field(
        default=None,
        description="Human-readable description of `reason` (display text; may change wording).",
    )


class TweetHistory(ApiModel):
    """Availability status and event timeline returned by `GET /api/v1/tweets/{id}/history`."""

    tweet_id: str = Field(description="Numeric X post ID.")
    status: HistoryStatus = Field(description="Current availability summary.")
    events: list[HistoryEvent] = Field(description="Recorded timeline events, newest first.")


class NoteVersion(ApiModel):
    """A recorded snapshot of a post's Community Note."""

    text: str = Field(description="Community Note text in this version.")
    entities: list[dict[str, Any]] = Field(
        description="Raw X link entities for the note text. Outside the stability contract and "
        "may change shape."
    )
    first_seen_at: Time | None = Field(
        description="When this version was first observed (ISO 8601 UTC)."
    )
    last_seen_at: Time | None = Field(
        description="When this version was most recently observed (ISO 8601 UTC)."
    )
    removed_at: Time | None = Field(
        description=(
            "When the note was observed as removed, or `null` if not removed (ISO 8601 UTC)."
        )
    )
    current: bool = Field(description="`true` if this is the active version on the post.")
    via: str = Field(
        description="How this version was captured: `check` (availability check) or `archive` "
        "(saved with the post before any check)."
    )
    source: str = Field(
        default="", description="Human-readable label for `via` (display text; may change wording)."
    )


class NoteHistory(ApiModel):
    """Community Note version history returned by `GET /api/v1/tweets/{id}/notes`."""

    tweet_id: str = Field(description="Numeric X post ID.")
    versions: list[NoteVersion] = Field(description="Recorded note versions, newest first.")


class HiddenState(ApiModel):
    """Visibility state returned after hiding or unhiding a post."""

    hidden: bool = Field(description="Current hidden state of the post.")


class SavedTags(ApiModel):
    """Saved annotation returned by `PUT /api/v1/tweets/{id}/tags`."""

    tags: PostTags | None = Field(
        description="Updated tags and description, or `null` if both are now empty."
    )
