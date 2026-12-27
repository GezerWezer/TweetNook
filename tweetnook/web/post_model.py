"""The post model behind every Web post payload: feed cards, conversations and quotes.

A model is built once from an annotated post (``annotate_web_tweets``) and holds what a
reader sees, already derived: the display text, link destinations, counts, a parsed link
card or poll and the Community Note, with quoted and reposted posts nested in the same
shape, plus every collection the post is saved in. The renderer's own hints (the
collapsed preview, the reply line, line-clamp inputs) sit in ``display``,
which the API leaves outside its stability promise. X's own tweet JSON stays behind
``/api/tweets/{id}/raw``.

The browser renders these fields as they are (``static/js/feed/render/``). The rules
below are the ones the browser used to apply to X's payload, kept exact so cards render
unchanged, quirks included: a post saved in X's flat v1.1 shape has no entities or
display range to use, and X's display ranges are applied as UTF-16 offsets, because that
is how the browser sliced its strings.
"""

from __future__ import annotations

import re
from contextlib import suppress
from datetime import UTC, date, datetime
from typing import Any
from urllib.parse import quote

from tweetnook.core.extractor import extract_verified_type
from tweetnook.storage.common import parse_created_at
from tweetnook.web.deps import API_V1

# JavaScript's \s and String.prototype.trim() set: WhiteSpace and LineTerminator. Python's
# str.isspace() differs (it counts \x1c-\x1f and \x85, and not U+FEFF).
_JS_SPACE = (
    "\t\n\x0b\x0c\r \xa0\u1680"
    + "".join(map(chr, range(0x2000, 0x200B)))
    + "\u2028\u2029\u202f\u205f\u3000\ufeff"
)
_SPACE = f"[{re.escape(_JS_SPACE)}]"
_NON_SPACE = f"[^{re.escape(_JS_SPACE)}]"
_SPACES = frozenset(_JS_SPACE)
_WORD = re.compile(f"{_NON_SPACE}+")
_LAST_SPACE_RUN = re.compile(rf"{_SPACE}+{_NON_SPACE}*\Z")
# JavaScript's \w without the u flag is ASCII.
_LEADING_MENTIONS = re.compile(rf"\A(?:@[A-Za-z0-9_]+{_SPACE}+)+")
_MENTION = re.compile(r"@([A-Za-z0-9_]+)")
_ESCAPED_ENTITY = re.compile(r"&(amp|lt|gt|quot|apos);")
_ENTITY_CHARACTERS = {"amp": "&", "lt": "<", "gt": ">", "quot": '"', "apos": "'"}
# What encodeURIComponent leaves unescaped besides letters, digits and "_.-~".
_URI_COMPONENT_SAFE = "!*'()"
_DIGITS = re.compile(r"[0-9]+")
_LEADING_INTEGER = re.compile(r"[+-]?[0-9]+")

_MONTHS = {
    name: number
    for number, name in enumerate(
        ("Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"), 1
    )
}
_X_UTC_DATE = re.compile(
    r"(Mon|Tue|Wed|Thu|Fri|Sat|Sun) (" + "|".join(_MONTHS) + r") ([0-3][0-9]) "
    r"((?:[01][0-9]|2[0-3]):[0-5][0-9]:[0-5][0-9]) \+0000 ([0-9]{4})"
)
# Past this many characters a collapsed post is cut at a word boundary, as X's web app does.
_PREVIEW_CHARACTERS = 280
_PREVIEW_MIN_WORD_CUT = 200
# A link card's picture, in the order X's web app prefers them.
_CARD_IMAGE_KEYS = (
    "thumbnail_image_original",
    "summary_photo_image_original",
    "thumbnail_image_x_large",
    "thumbnail_image_large",
    "thumbnail_image",
    "photo_image_full_size",
    "summary_photo_image",
)
# What a card, the lightbox and the players read from a media item. Variants,
# checksums, byte sizes, content types and download times are not shown.
_MEDIA_FIELDS = (
    "media_key",
    "media_id",
    "type",
    "source",
    "url",
    "thumbnail_url",
    "width",
    "height",
    "duration_millis",
    "aspect_ratio",
    "alt_text",
)
# Numbers in the API, but text in the archive's media rows.
_MEDIA_NUMBERS = ("width", "height", "duration_millis")
# Saved download fields, the API's names for them, and the suffix of the route that serves
# each (routes/media.py).
_DOWNLOAD_FIELDS = {
    "local_path": ("path", ""),
    "thumbnail_local_path": ("thumbnail_path", "/poster"),
}
# A list card shows an article's title and an excerpt; the post view carries the full body.
_ARTICLE_EXCERPT_CHARS = 600
# Collection types as the API names them, in filters and payloads alike.
_COLLECTION_NAMES = {"like": "likes", "bookmark": "bookmarks", "tweet": "tweets"}


def post_model(tweet: dict[str, Any], *, list_card: bool = False) -> dict[str, Any]:
    """The model for one annotated post, with its quoted and reposted posts.

    ``list_card`` trims an Article to the excerpt a list shows. The model never depends on
    the list that shows the post: it carries every membership, so one stored card serves
    every collection filter.
    """
    raw_json = tweet.get("raw_json")
    raw_json = raw_json if isinstance(raw_json, dict) else None
    raw = _unwrapped(raw_json)
    legacy = _legacy_view(raw)
    availability = tweet.get("availability")
    availability = availability if isinstance(availability, dict) else None
    placeholder = _truthy((availability or {}).get("placeholder"))
    tweet_id = tweet.get("tweet_id")
    media = _slim_media(tweet.get("media"), tweet_id)
    article = tweet.get("article")
    if isinstance(article, dict) and list_card:
        article = _article_excerpt(article, tweet_id)
    elif isinstance(article, dict) and "media" in article:
        article = {**article, "media": _slim_media(article["media"], tweet_id)}
    if isinstance(article, dict) and "published_at" in article:
        article = {**article, "published_at": _iso_time(article["published_at"])}
    shown_article = (
        article
        if isinstance(article, dict) and "article_results" not in article and not placeholder
        else None
    )
    urls = _url_entities(raw)
    reply_name = _reply_username(raw)
    in_reply_to_id = legacy.get("in_reply_to_status_id_str")
    is_reply = _truthy(reply_name) or _truthy(in_reply_to_id)
    bounds = _valid_range(legacy)
    text = _text_fields(tweet, raw, legacy, urls, is_reply, bounds)

    nested = {
        key: post_model(attached, list_card=list_card) if isinstance(attached, dict) else None
        for key in ("quoted_tweet", "retweeted_tweet")
        for attached in (tweet.get(key),)
    }
    memberships = tweet.get("memberships")
    # The shown copy's capture time: its object's when shown from it, else its membership's.
    synced_at = _first(tweet.get("synced_at"), (tweet.get("collection") or {}).get("synced_at"))
    return {
        "tweet_id": tweet.get("tweet_id"),
        "author": _author(tweet.get("author"), raw_json),
        "created_at": _iso_created_at(tweet.get("created_at")),
        "synced_at": _iso_time(synced_at),
        "text": text["text"],
        "links": _links(urls),
        "in_reply_to": _in_reply_to(raw, reply_name),
        "reply_to": _reply_recipients(legacy, reply_name, is_reply, bounds),
        "metrics": _metrics(raw_json),
        "media": media,
        "card": _card(raw, urls, tweet) if raw is not None else None,
        "article": article,
        "note": _note(raw) if raw is not None else None,
        **nested,
        # Nested posts are read without their memberships or hidden flag.
        "collections": _memberships(memberships) if isinstance(memberships, list) else None,
        "hidden": tweet.get("hidden"),
        "tags": tweet.get("tags"),
        "availability": (
            {"state": availability.get("state"), "reason": availability.get("reason")}
            if availability is not None
            else None
        ),
        "placeholder": placeholder,
        "display": {
            "text_preview": text["text_preview"],
            "long_text": text["long_text"],
            "has_attachment": text["has_attachment"],
            "expandable": text["expandable"],
            "text_missing": _text_missing(tweet, raw, placeholder, media, shown_article),
            "note_history": bool(tweet.get("note_history")),
        },
    }


def _memberships(memberships: list[Any]) -> list[dict[str, Any]]:
    return [
        {
            "name": _COLLECTION_NAMES.get(item.get("type", ""), item.get("type")),
            "added_at": _iso_time(item.get("added_at")),
            "synced_at": _iso_time(item.get("synced_at")),
            "folder_id": item.get("folder_id"),
        }
        for item in memberships
        if isinstance(item, dict)
    ]


# --- JavaScript semantics ---------------------------------------------------------


def _truthy(value: Any) -> bool:
    """JavaScript truthiness for JSON values: objects and arrays are true even when empty."""
    if value is None or value is False:
        return False
    if value.__class__ is str:
        return value != ""
    if isinstance(value, dict | list):
        return True
    if isinstance(value, float) and value != value:
        return False
    return bool(value)


def _first(*values: Any) -> Any:
    """``a || b || c``: the first truthy value, or the last one."""
    for value in values:
        if _truthy(value):
            return value
    return values[-1]


def _has_items(value: Any) -> bool:
    """``value?.length`` used as a condition."""
    return isinstance(value, list | str) and len(value) > 0


def _is_integer(value: Any) -> bool:
    """``Number.isInteger``: JSON numbers with no fraction, never booleans."""
    if isinstance(value, bool):
        return False
    return isinstance(value, int) or (isinstance(value, float) and value.is_integer())


def _number(value: Any) -> float:
    """A sort key for an index X may have left out: missing or non-numeric sorts as 0."""
    return value if isinstance(value, int | float) and not isinstance(value, bool) else 0


def _units(text: str) -> int:
    """A JavaScript string's ``length``: UTF-16 code units."""
    if text.isascii():
        return len(text)
    return len(text.encode("utf-16-le", "surrogatepass")) // 2


def _unit_slice(text: str, start: int, end: int | None = None) -> str:
    """``text.slice(start, end)`` with UTF-16 offsets, which can split a surrogate pair."""
    if text.isascii():
        return text[start:end]
    data = text.encode("utf-16-le", "surrogatepass")
    return data[2 * start : None if end is None else 2 * end].decode("utf-16-le", "surrogatepass")


def _unit_startswith(text: str, prefix: str) -> bool:
    if text.isascii() and prefix.isascii():
        return text.startswith(prefix)
    return text.encode("utf-16-le", "surrogatepass").startswith(
        prefix.encode("utf-16-le", "surrogatepass")
    )


def _trim(text: str) -> str:
    return text.strip(_JS_SPACE)


def _trim_end(text: str) -> str:
    return text.rstrip(_JS_SPACE)


def _decode_entities(text: str) -> str:
    """Decode the one layer of HTML entities X leaves in tweet text."""
    if "&" not in text:
        return text
    return _ESCAPED_ENTITY.sub(lambda match: _ENTITY_CHARACTERS[match.group(1)], text)


def _parse_int(value: Any) -> int | None:
    """``parseInt(value, 10)``, with None for NaN."""
    if value is None or isinstance(value, bool | dict | list):
        return None
    if isinstance(value, float) and value.is_integer():
        value = int(value)
    match = _LEADING_INTEGER.match(str(value).lstrip(_JS_SPACE))
    return int(match.group()) if match else None


# --- X's payload ------------------------------------------------------------------


def _unwrapped(raw_json: dict[str, Any] | None) -> dict[str, Any] | None:
    """The X payload the renderer read: ``raw_json``, or one nested ``raw_json`` inside it."""
    if raw_json is None:
        return None
    inner = raw_json.get("raw_json")
    if _truthy(inner):
        return inner if isinstance(inner, dict) else {}
    return raw_json


def _legacy_view(raw: dict[str, Any] | None) -> dict[str, Any]:
    """``raw.legacy || raw``: a GraphQL tweet's legacy fields, or a flat v1.1 tweet.

    Only the text survives of a flat tweet: list payloads never carried its entities,
    display range or reply ID.
    """
    if raw is None:
        return {}
    legacy = raw.get("legacy")
    if isinstance(legacy, dict):
        return legacy
    return {"full_text": raw["full_text"]} if "full_text" in raw else {}


def _note_urls(raw: dict[str, Any]) -> list[dict[str, Any]]:
    note = ((raw.get("note_tweet") or {}).get("note_tweet_results") or {}).get("result")
    entity_set = note.get("entity_set") if isinstance(note, dict) else None
    urls = entity_set.get("urls") if isinstance(entity_set, dict) else None
    return [item for item in urls if isinstance(item, dict)] if isinstance(urls, list) else []


def _url_entities(raw: dict[str, Any] | None) -> list[dict[str, Any]]:
    """The post's URL entities, then those only its long-form (note) text has."""
    if raw is None:
        return []
    legacy = raw.get("legacy")
    if not isinstance(legacy, dict):
        return []
    entities = legacy.get("entities")
    urls = entities.get("urls", []) if isinstance(entities, dict) else []
    if not isinstance(urls, list):
        return []
    items = [item for item in urls if isinstance(item, dict)]
    if note_urls := _note_urls(raw):
        known = {item.get("url") for item in items}
        items += [item for item in note_urls if item.get("url") not in known]
    return items


def _card_payload(raw: dict[str, Any]) -> dict[str, Any] | None:
    card = raw.get("card")
    return card if isinstance(card, dict) else None


def _attachment_urls(
    raw: dict[str, Any] | None, legacy: dict[str, Any], urls: list[dict[str, Any]]
) -> set[str]:
    """Links X appends for media, a quote or a card, which the post's text doesn't show."""
    found: list[Any] = []
    entities = legacy.get("entities")
    extended = legacy.get("extended_entities")
    for items in (
        entities.get("media") if isinstance(entities, dict) else None,
        extended.get("media") if isinstance(extended, dict) else None,
    ):
        if isinstance(items, list):
            found.extend(item.get("url") for item in items if isinstance(item, dict))
    permalink = legacy.get("quoted_status_permalink")
    if isinstance(permalink, dict):
        found.append(permalink.get("url"))
    card = _card_payload(raw) if raw is not None else None
    card_url = None
    if card is not None:
        card_legacy = card.get("legacy")
        card_url = _first(
            card_legacy.get("url") if isinstance(card_legacy, dict) else None, card.get("url")
        )
    found.append(card_url)
    if _truthy(card_url):
        found.extend(item.get("url") for item in urls if item.get("expanded_url") == card_url)
    # A link with a space in it is never a whole word, so it is never stripped.
    return {value for value in found if isinstance(value, str) and _WORD.fullmatch(value)}


def _visible_body(body: str, attachments: set[str]) -> str:
    """The text without the attachment links X appends, each a whole last word."""
    text = _trim_end(body)
    stripped = True
    while stripped:
        stripped = False
        for url in attachments:
            if text.endswith(url) and (len(text) == len(url) or text[-len(url) - 1] in _SPACES):
                text = _trim_end(text[: -len(url)])
                stripped = True
                break
    return _decode_entities(text)


def _cut_preview(text: str) -> str:
    """The first 280 characters, ended at a word when that keeps more than 200."""
    prefix = _unit_slice(text, 0, _PREVIEW_CHARACTERS)
    if prefix and "\ud800" <= prefix[-1] <= "\udbff":
        prefix = prefix[:-1]
    run = _LAST_SPACE_RUN.search(prefix)
    if run is not None and _units(prefix[: run.start()]) > _PREVIEW_MIN_WORD_CUT:
        return prefix[: run.start()]
    return _trim_end(prefix)


def _valid_range(legacy: dict[str, Any]) -> tuple[int, int] | None:
    text = legacy.get("full_text")
    bounds = legacy.get("display_text_range")
    if not (isinstance(bounds, list) and len(bounds) == 2 and isinstance(text, str)):
        return None
    start, end = bounds
    if not (_is_integer(start) and _is_integer(end)):
        return None
    start, end = int(start), int(end)
    if start < 0 or end < start or end > _units(text):
        return None
    return start, end


def _text_fields(
    tweet: dict[str, Any],
    raw: dict[str, Any] | None,
    legacy: dict[str, Any],
    urls: list[dict[str, Any]],
    is_reply: bool,
    bounds: tuple[int, int] | None,
) -> dict[str, Any]:
    source = _first(tweet.get("text"), legacy.get("full_text"), "")
    source = source if isinstance(source, str) else str(source)
    raw_source: Any = legacy.get("full_text")  # A string whenever there are bounds.
    if is_reply and bounds is not None:
        prefix = _unit_slice(raw_source, 0, bounds[0])
        if bounds[0] > 0 and _unit_startswith(source, prefix):
            source = _unit_slice(source, bounds[0])
    elif is_reply:
        source = _LEADING_MENTIONS.sub("", source, count=1)
    attachments = _attachment_urls(raw, legacy, urls)
    text = _visible_body(source, attachments)

    note_tweet = raw.get("note_tweet") if raw is not None else None
    expandable = note_tweet.get("is_expandable") if isinstance(note_tweet, dict) else None
    preview = None
    if expandable is not False:
        short = (
            _visible_body(
                _unit_slice(raw_source, bounds[0] if is_reply else 0, bounds[1]), attachments
            )
            if bounds is not None
            else ""
        )
        text_units = _units(text)
        if (
            short
            and _units(short) < text_units
            and (expandable is True or (raw_source != source and _unit_startswith(text, short)))
        ):
            preview = short
        elif text_units > _PREVIEW_CHARACTERS:
            preview = _cut_preview(text)

    entities = legacy.get("entities")
    has_attachment = (
        _has_items(tweet.get("media"))
        or _truthy(tweet.get("quoted_tweet"))
        or (raw is not None and _truthy(raw.get("card")))
        or _truthy(legacy.get("quoted_status_permalink"))
        or (isinstance(entities, dict) and _has_items(entities.get("media")))
    )
    return {
        "text": text,
        "text_preview": preview,
        "expandable": expandable if isinstance(expandable, bool) else None,
        "long_text": _units(source) > _PREVIEW_CHARACTERS,
        "has_attachment": bool(has_attachment),
    }


def _text_missing(
    tweet: dict[str, Any],
    raw: dict[str, Any] | None,
    placeholder: bool,
    media: Any,
    article: dict[str, Any] | None,
) -> bool:
    """Nothing to show: no text, media, link picture or Article was captured."""
    if placeholder or _has_items(media) or _has_items(tweet.get("card_media")) or article:
        return False
    graph_legacy = raw.get("legacy") if raw is not None else None
    graph_legacy = graph_legacy if isinstance(graph_legacy, dict) else {}
    for key in ("extended_entities", "entities"):
        holder = graph_legacy.get(key)
        if isinstance(holder, dict) and _has_items(holder.get("media")):
            return False
    text = _first(
        tweet.get("text"),
        graph_legacy.get("full_text"),
        raw.get("full_text") if raw is not None else None,
        "",
    )
    return _truthy(tweet.get("tweet_id")) and not _trim(str(text))


def _reply_username(raw: dict[str, Any] | None) -> Any:
    """``in_reply_to_screen_name``, from the legacy fields or a flat tweet."""
    if raw is None:
        return None
    legacy = raw.get("legacy")
    if isinstance(legacy, dict) and _truthy(legacy.get("in_reply_to_screen_name")):
        return legacy["in_reply_to_screen_name"]
    value = raw.get("in_reply_to_screen_name")
    return value if _truthy(value) else None


def _in_reply_to(raw: dict[str, Any] | None, username: Any) -> dict[str, Any] | None:
    """The post this one replies to, when X recorded it."""
    if raw is None:
        return None
    legacy = raw.get("legacy")
    tweet_id = (legacy if isinstance(legacy, dict) else raw).get("in_reply_to_status_id_str")
    tweet_id = tweet_id if isinstance(tweet_id, str) and tweet_id else None
    username = username if isinstance(username, str) else None
    return {"tweet_id": tweet_id, "username": username} if tweet_id or username else None


def _reply_recipients(
    legacy: dict[str, Any], primary: Any, is_reply: bool, bounds: tuple[int, int] | None
) -> list[str]:
    """Who a reply answers: the @handles X moved out of its text, then the replied-to author."""
    recipients: list[str] = []
    seen: set[str] = set()

    def add(name: Any) -> None:
        if isinstance(name, str) and name and name.lower() not in seen:
            seen.add(name.lower())
            recipients.append(name)

    text: Any = legacy.get("full_text")  # A string whenever there are bounds.
    if is_reply and bounds is not None and bounds[0] > 0:
        prefix_end = bounds[0]
        names_by_start: dict[int, str] = {}
        entities = legacy.get("entities")
        mentions = entities.get("user_mentions") if isinstance(entities, dict) else None
        if isinstance(mentions, list):

            def first_index(mention: Any) -> float:
                indices = mention.get("indices") if isinstance(mention, dict) else None
                return _number(indices[0] if isinstance(indices, list) and indices else None)

            for mention in sorted(mentions, key=first_index):
                indices = mention.get("indices") if isinstance(mention, dict) else None
                if not isinstance(indices, list) or len(indices) < 2:
                    continue
                start, end = indices[0], indices[1]
                if (
                    _is_integer(start)
                    and _is_integer(end)
                    and 0 <= start < end <= prefix_end
                    and _unit_slice(text, int(start), int(end)).startswith("@")
                    and isinstance(mention.get("screen_name"), str)
                ):
                    names_by_start[int(start)] = mention["screen_name"]
        prefix = _unit_slice(text, 0, prefix_end)
        for match in _MENTION.finditer(prefix):
            add(names_by_start.get(_units(prefix[: match.start()])) or match.group(1))
    elif is_reply and bounds is None and isinstance(text, str):
        if leading := _LEADING_MENTIONS.match(text):
            for handle in _MENTION.finditer(leading.group()):
                add(handle.group(1))
    if _truthy(primary):
        add(primary)
    return recipients


def _links(urls: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Each t.co link in the text with its destination and shown form, in first-seen order.

    A destination X left out falls back to the t.co link, so both are always strings.
    """
    links: list[dict[str, Any]] = []
    positions: dict[str, int] = {}
    for entity in urls:
        url = entity.get("url")
        if not isinstance(url, str) or not url:
            continue
        link = {
            "url": url,
            "expanded_url": _first(entity.get("expanded_url"), url),
            "display_url": _first(entity.get("display_url"), entity.get("expanded_url"), url),
        }
        if url in positions:
            links[positions[url]] = link
        else:
            positions[url] = len(links)
            links.append(link)
    return links


def _count(value: Any) -> int | None:
    if value.__class__ is int:
        return value
    if _is_integer(value):
        return int(value)
    if isinstance(value, str) and _DIGITS.fullmatch(value):
        return int(value)
    return None


def _metrics(raw_json: dict[str, Any] | None) -> dict[str, int | None]:
    legacy = raw_json.get("legacy") if raw_json is not None else None
    legacy = legacy if isinstance(legacy, dict) else {}
    views = raw_json.get("views") if raw_json is not None else None
    return {
        "replies": _count(legacy.get("reply_count")),
        "reposts": _count(legacy.get("retweet_count")),
        "quotes": _count(legacy.get("quote_count")),
        "likes": _count(legacy.get("favorite_count")),
        "bookmarks": _count(legacy.get("bookmark_count")),
        "views": _count(views.get("count")) if isinstance(views, dict) else None,
    }


def _author(author: Any, raw_json: dict[str, Any] | None) -> dict[str, Any]:
    """The saved author, with the profile fields the post's X payload captured."""
    author = author if isinstance(author, dict) else {}
    model = {
        "id": author.get("id"),
        "username": author.get("username"),
        "display_name": author.get("display_name"),
    }
    if raw_json is None:
        return model
    core = raw_json.get("core")
    user_results = core.get("user_results") if isinstance(core, dict) else None
    result = user_results.get("result") if isinstance(user_results, dict) else None
    profile = _first(
        result.get("legacy") if isinstance(result, dict) else None, raw_json.get("user"), {}
    )
    if isinstance(profile, dict):
        for source, field in (
            ("description", "description"),
            ("followers_count", "followers_count"),
            ("friends_count", "following_count"),
        ):
            if _truthy(value := profile.get(source)):
                model[field] = value
    verified_type = extract_verified_type(
        result if isinstance(result, dict) else {"legacy": raw_json.get("user")}
    )
    if verified_type:
        model["verified_type"] = verified_type
    return model


def _iso_created_at(value: Any) -> str | None:
    """X's date (``Wed Oct 10 20:19:24 +0000 2018``) as ISO 8601 UTC, or None when it can't be
    read: the API promises one time format."""
    if not isinstance(value, str):
        return None
    # strptime costs more than the rest of a post's model; X always writes UTC.
    if (utc := _X_UTC_DATE.fullmatch(value)) is not None:
        _, month, day, clock, year = utc.groups()
        with suppress(ValueError):  # An impossible date isn't a time.
            date(int(year), _MONTHS[month], int(day))
            return f"{year}-{_MONTHS[month]:02d}-{day}T{clock}Z"
        return None
    if (parsed := parse_created_at(value)) is not None:
        return parsed.astimezone(UTC).strftime("%Y-%m-%dT%H:%M:%SZ")
    return None


def _iso_time(value: Any) -> str | None:
    """A stored ISO timestamp (``utc_now()``'s ``...+00:00``) as UTC with Z, to the second.

    A value without a zone is UTC, as the archive writes; one that doesn't parse is None.
    """
    if not isinstance(value, str):
        return None
    if value.endswith("+00:00") and value[10:11] == "T" and value[19:20] in {".", "+"}:
        return value[:19] + "Z"
    if len(value) == 20 and value.endswith("Z") and value[10:11] == "T":
        return value
    try:
        parsed = datetime.fromisoformat(value)
    except ValueError:
        return None
    if parsed.tzinfo is None:
        parsed = parsed.replace(tzinfo=UTC)
    return parsed.astimezone(UTC).strftime("%Y-%m-%dT%H:%M:%SZ")


def _binding_values(card: dict[str, Any], card_legacy: dict[str, Any]) -> dict[str, Any]:
    values = _first(card.get("binding_values"), card_legacy.get("binding_values"), [])
    binding: dict[str, Any] = {}
    if isinstance(values, list):
        for item in values:
            if isinstance(item, dict) and isinstance(item.get("key"), str):
                binding[item["key"]] = item.get("value")
    elif isinstance(values, dict):
        binding.update(values)
    return binding


def _string_value(binding: dict[str, Any], key: str) -> Any:
    value = binding.get(key)
    return value.get("string_value") if isinstance(value, dict) else None


def _expanded_link(urls: list[dict[str, Any]], url: Any) -> Any:
    """A card's t.co link replaced by its destination from the post's URL entities."""
    if not _truthy(url):
        return None
    for entity in urls:
        if entity.get("url") == url and _truthy(entity.get("expanded_url")):
            return entity["expanded_url"]
    return url


def _local_card_image(tweet: dict[str, Any], remote: Any) -> str | None:
    """The archived copy of a card picture, from the post's link-card or own media."""
    if not _truthy(remote):
        return None
    tweet_id = tweet.get("tweet_id")
    for item in _slim_media(tweet.get("card_media"), tweet_id) + _slim_media(
        tweet.get("media"), tweet_id
    ):
        if not isinstance(item, dict):
            continue
        download = item.get("download")
        download = download if isinstance(download, dict) else {}
        if item.get("thumbnail_url") == remote and _truthy(download.get("thumbnail_path")):
            return download["thumbnail_path"]
        if item.get("url") == remote and _truthy(download.get("path")):
            return download["path"]
    return None


def _media_url(tweet_id: Any, media_key: Any, saved_path: Any, suffix: str) -> str | None:
    """Where the API serves a post's saved media file, or None until it is downloaded.

    The path names the post and media item, never the file's place in the data folder, so
    the storage layout stays the server's own.
    """
    if not (_truthy(saved_path) and _truthy(tweet_id) and _truthy(media_key)):
        return None
    post = quote(str(tweet_id), safe=_URI_COMPONENT_SAFE)
    item = quote(str(media_key), safe=_URI_COMPONENT_SAFE)
    return f"{API_V1}/tweets/{post}/media/{item}{suffix}"


def _card(
    raw: dict[str, Any], urls: list[dict[str, Any]], tweet: dict[str, Any]
) -> dict[str, Any] | None:
    """A poll or link preview the card renderer draws; other X card kinds draw nothing."""
    card = _card_payload(raw)
    if card is None:
        return None
    card_legacy = card.get("legacy")
    card_legacy = card_legacy if isinstance(card_legacy, dict) else {}
    name = _first(card.get("name"), card_legacy.get("name"), "")
    if not isinstance(name, str):
        return None
    binding = _binding_values(card, card_legacy)
    if name.startswith("poll"):
        choices = []
        for index in range(1, 5):
            label = _string_value(binding, f"choice{index}_label")
            if _truthy(label):
                votes = _parse_int(_string_value(binding, f"choice{index}_count"))
                choices.append({"label": label, "count": max(0, votes or 0)})
        if not choices:
            return None
        final = binding.get("counts_are_final")
        return {
            "type": "poll",
            "choices": choices,
            "final": isinstance(final, dict) and final.get("boolean_value") is True,
        }
    if name not in {"summary", "summary_large_image"}:
        return None
    title = _string_value(binding, "title")
    description = _string_value(binding, "description")
    domain = _string_value(binding, "vanity_url")
    image = None
    for key in _CARD_IMAGE_KEYS:
        value = binding.get(key)
        remote = (value.get("image_value") or {}).get("url") if isinstance(value, dict) else None
        if image := _local_card_image(tweet, remote):
            break
    if not (_truthy(title) or _truthy(description) or image):
        return None
    link = _expanded_link(
        urls, _first(_string_value(binding, "card_url"), card_legacy.get("url"), card.get("url"))
    )
    return {
        "type": name,
        "title": title if _truthy(title) else None,
        "description": description if _truthy(description) else None,
        "domain": domain if _truthy(domain) else None,
        "url": link if _truthy(link) else None,
        "image": image,
    }


def _note(raw: dict[str, Any]) -> dict[str, Any] | None:
    """The Community Note shown on the post, with its external links."""
    pivot = raw.get("birdwatch_pivot")
    if not isinstance(pivot, dict):
        return None
    subtitle = pivot.get("subtitle")
    if not isinstance(subtitle, dict):
        return None
    text = subtitle.get("text")
    if not _truthy(text):
        return None
    entities = subtitle.get("entities")
    links = []
    for entity in entities if isinstance(entities, list) else []:
        ref = entity.get("ref") if isinstance(entity, dict) else None
        if not isinstance(ref, dict) or ref.get("urlType") != "ExternalUrl":
            continue
        if _truthy(ref.get("url")):
            links.append(
                {
                    "start": entity.get("fromIndex"),
                    "end": entity.get("toIndex"),
                    "url": ref["url"],
                    "expanded_url": ref.get("expanded_url"),
                }
            )

    links.sort(key=lambda link: _number(link["start"]))
    return {"text": text, "links": links, "proposed": pivot.get("visualStyle") == "Tentative"}


def _slim_media(items: Any, tweet_id: Any) -> list[Any]:
    if not isinstance(items, list):
        return []
    slim = []
    for item in items:
        if not isinstance(item, dict):
            slim.append(item)
            continue
        picked = {key: item[key] for key in _MEDIA_FIELDS if key in item}
        for key in _MEDIA_NUMBERS:
            if isinstance(value := picked.get(key), str):
                picked[key] = int(value) if value.isdecimal() else None
        if isinstance(item.get("download"), dict):
            picked["download"] = {
                name: _media_url(tweet_id, item.get("media_key"), item["download"][key], suffix)
                for key, (name, suffix) in _DOWNLOAD_FIELDS.items()
                if key in item["download"]
            }
        slim.append(picked)
    return slim


def _article_excerpt(article: dict[str, Any], tweet_id: Any) -> dict[str, Any]:
    excerpt = {key: value for key, value in article.items() if key != "content_state"}
    excerpt["media"] = _slim_media(article.get("media"), tweet_id)
    text = article.get("content_text")
    if isinstance(text, str) and len(text) > _ARTICLE_EXCERPT_CHARS:
        excerpt["content_text"] = text[:_ARTICLE_EXCERPT_CHARS]
        excerpt["content_preview"] = True
    elif article.get("content_state") is not None:
        excerpt["content_preview"] = True
    return excerpt
