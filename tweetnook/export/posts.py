"""Posts as an export writes them: the API's post model, with the saved details it leaves out.

The API's model is made for a reader who can ask for more, so it names files by URL and serves
media text, history and link previews from other endpoints. An export has to stand alone: files
are named by their place in the data folder, and each post carries the rest itself.
"""

from __future__ import annotations

from collections.abc import Iterable, Iterator
from itertools import batched
from typing import Any

from tweetnook.storage import ArchiveStore
from tweetnook.storage.common import ARCHIVE_SOURCE, FX_SOURCE, LIVE_SOURCE
from tweetnook.web.availability import annotate_web_tweets
from tweetnook.web.history import tweet_history, tweet_note_history
from tweetnook.web.post_model import media_url, post_model
from tweetnook.web.runs import iso_time

BATCH_SIZE = 200
_SOURCES = {LIVE_SOURCE: "x", FX_SOURCE: "fxtwitter", ARCHIVE_SOURCE: "x_archive"}


def export_posts(
    store: ArchiveStore,
    tweet_ids: Iterable[str],
    *,
    related: bool = False,
    history: bool = False,
    raw: bool = False,
) -> Iterator[dict[str, Any]]:
    """The listed posts the archive has a copy of, in order, read a batch at a time.

    ``related`` marks them as context for the posts asked for. ``history`` adds each post's
    availability history and Community Note versions, and ``raw`` its saved X payload.
    """
    for batch in batched(tweet_ids, BATCH_SIZE):
        rows = store.fetch_tweets_by_ids(
            list(batch),
            include_objects=True,
            include_urls=False,
            parse_raw_json=False,
            include_memberships=True,
        )
        annotate_web_tweets(store, rows, keep_payloads=raw)
        pairs = [(post_model(row), row) for row in rows]
        details = _Details(store, pairs)
        for model, row in pairs:
            post = details.complete(model, row)
            for membership, saved in zip(post["collections"], row["memberships"], strict=True):
                # The only record of the order posts were liked or bookmarked in.
                membership["sort_index"] = saved["sort_index"]
            post["related"] = related
            if history:
                recorded = tweet_history(store, post["tweet_id"])
                post["history"] = {"status": recorded["status"], "events": recorded["events"]}
                post["note_versions"] = tweet_note_history(store, post["tweet_id"])["versions"]
            if raw:
                post["raw_json"] = row["saved_payload"]
            yield post


def post_files(post: dict[str, Any]) -> Iterator[dict[str, Any]]:
    """Every downloaded file an exported post names, nested posts included."""
    items = [*post["media"], *((post["article"] or {}).get("media") or [])]
    for item in items:
        for file in (item["file"], item["thumbnail_file"]):
            if file is not None:
                yield file
    if image := (post["card"] or {}).get("image"):
        yield image
    for key in ("quoted_tweet", "retweeted_tweet"):
        if post[key] is not None:
            yield from post_files(post[key])


def _nested(model: dict[str, Any], row: dict[str, Any]) -> Iterator[tuple[dict, dict]]:
    """A post and those nested in it, each model with the annotated post it was built from."""
    yield model, row
    for key in ("quoted_tweet", "retweeted_tweet"):
        if model[key] is not None:
            yield from _nested(model[key], row[key])


class _Details:
    """The saved details of one batch of posts and the posts nested in them."""

    def __init__(self, store: ArchiveStore, pairs: list[tuple[dict, dict]]) -> None:
        ids = list(
            {
                post["tweet_id"]
                for model, row in pairs
                for post, _ in _nested(model, row)
                if post["tweet_id"]
            }
        )
        self.links = store.link_rows(ids)
        self.tag_origins = store.tag_origins(ids)
        self.ocr_texts = store.ocr_post_texts(ids)
        self.ocr_readings = store.ocr_readings(ids)
        self.captions: dict[tuple[str, str], list[dict[str, Any]]] = {}
        for tweet_id, tracks in store.caption_tracks(ids).items():
            for track in tracks:
                self.captions.setdefault((tweet_id, track["media_key"]), []).append(
                    {key: track[key] for key in ("language", "auto", "cues")}
                )
        self.media = {}
        # The model names a saved file by the URL that serves it.
        self.files: dict[str, dict[str, Any] | None] = {}
        for row in store.media_file_rows(ids):
            tweet_id, media_key = row["tweet_id"], row["media_key"]
            self.media[(tweet_id, media_key)] = row
            for prefix, suffix in (("", ""), ("thumbnail_", "/poster")):
                if url := media_url(tweet_id, media_key, row[f"{prefix}local_path"], suffix):
                    self.files[url] = _file(row, prefix)

    def complete(self, model: dict[str, Any], row: dict[str, Any]) -> dict[str, Any]:
        """The model with its own details and those of its nested posts filled in."""
        for post, saved in _nested(model, row):
            self._complete_one(post, saved)
        return model

    def _complete_one(self, post: dict[str, Any], row: dict[str, Any]) -> None:
        tweet_id = post["tweet_id"]
        del post["display"]  # Layout hints for the web app, which can change in any release.
        payload = row.get("raw_json")
        legacy = payload.get("legacy") if isinstance(payload, dict) else None
        legacy = legacy if isinstance(legacy, dict) else {}
        post["url"] = _post_url(tweet_id, post["author"]["username"])
        post["source"] = _SOURCES.get(row.get("source") or "")
        post["lang"] = legacy.get("lang")
        post["conversation_id"] = legacy.get("conversation_id_str")
        post["links"] = self._links(post)
        post["media"] = [self._media_item(tweet_id, item) for item in post["media"]]
        if article := post["article"]:
            article["media"] = [
                self._media_item(tweet_id, item) for item in article.get("media") or []
            ]
        if card := post["card"]:
            if card.get("image"):
                card["image"] = self.files.get(card["image"])
        post["tags"] = self._tags(post)
        post["ocr"] = self._ocr(tweet_id)

    def _links(self, post: dict[str, Any]) -> list[dict[str, Any]]:
        saved = {row["url"]: row for row in self.links.get(post["tweet_id"], []) if row["url"]}
        links = {link["url"]: link for link in post["links"]}
        for url, row in saved.items():
            # A post saved in X's older flat shape has its links only here.
            expanded = row["expanded_url"] or url
            links.setdefault(
                url,
                {
                    "url": url,
                    "expanded_url": expanded,
                    "display_url": row["display_url"] or expanded,
                },
            )
        return [{**link, "page": _page(saved.get(url))} for url, link in links.items()]

    def _media_item(self, tweet_id: str, item: dict[str, Any]) -> dict[str, Any]:
        media_key = str(item.get("media_key") or "")
        saved = self.media.get((tweet_id, media_key), {})
        item = {key: value for key, value in item.items() if key != "download"}
        if saved.get("variants"):
            item["variants"] = saved["variants"]
        if tracks := self.captions.get((tweet_id, media_key)):
            item["captions"] = tracks
        item["file"] = _file(saved)
        item["thumbnail_file"] = _file(saved, "thumbnail_")
        return item

    def _tags(self, post: dict[str, Any]) -> dict[str, Any] | None:
        if post["tags"] is None:
            return None
        origin = self.tag_origins.get(post["tweet_id"], {"description_by": None, "tagger": None})
        tagger = origin["tagger"]
        if tagger is not None:
            tagger = {**tagger, "tagged_at": iso_time(tagger["tagged_at"])}
        return {**post["tags"], "description_by": origin["description_by"], "tagger": tagger}

    def _ocr(self, tweet_id: str) -> dict[str, Any] | None:
        readings = self.ocr_readings.get(tweet_id)
        if not readings:
            return None
        return {
            "text": self.ocr_texts.get(tweet_id, ""),
            "readings": [
                {
                    **{key: reading[key] for key in ("media_key", "part", "time_ms")},
                    # Where each line sits in the picture is most of a reading's size, and only
                    # drawing over the picture needs it.
                    "lines": [
                        {key: line[key] for key in ("text", "span") if key in line}
                        for line in reading["lines"]
                    ],
                }
                for reading in readings
            ],
        }


def _post_url(tweet_id: str, username: str | None) -> str | None:
    if not tweet_id:
        return None
    return f"https://x.com/{username or 'i/web'}/status/{tweet_id}"


def _page(link: dict[str, Any] | None) -> dict[str, Any] | None:
    page = link["page"] if link else None
    if page is None:
        return None
    return {
        "url": page["final_url"] or page["canonical_url"],
        **{key: page[key] for key in ("canonical_url", "title", "description", "site_name")},
    }


def _file(saved: dict[str, Any], prefix: str = "") -> dict[str, Any] | None:
    """A downloaded file, by its path in the data folder; None until it is downloaded."""
    path = saved.get(f"{prefix}local_path")
    if not path:
        return None
    size = saved[f"{prefix}byte_size"]
    return {
        "path": path,
        "sha256": saved[f"{prefix}sha256"],
        "byte_size": int(size) if size else None,  # Text in the archive's media rows.
        "content_type": saved[f"{prefix}content_type"],
    }
