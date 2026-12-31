"""What an export reads beyond a post's card: which posts to write, and the saved details a
card leaves out."""

from __future__ import annotations

import json
from collections.abc import Iterable
from typing import Any

from .common import clause_in, position_order
from .reads import ReadsMixin
from .record_types import RecordType
from .tag_schema import QUEUED_FOR_RETAG, TAGGED_BY_GEMINI

# Relations that lead from a post to others, as (those it records, those recorded on the others).
_PARENTS = (("reply_to", "thread_parent"), ("thread_child",))
_REPLIES = (("thread_child",), ("reply_to", "thread_parent"))
_CITED = (("quote_of", "retweet_of", "links_to_status"), ())

_MEDIA_FILE_COLUMNS = [
    "tweet_id",
    "media_key",
    "variants_json",
    "local_path",
    "sha256",
    "byte_size",
    "content_type",
    "thumbnail_local_path",
    "thumbnail_sha256",
    "thumbnail_byte_size",
    "thumbnail_content_type",
]


def _json_list(value: str | None) -> list[Any]:
    return json.loads(value) if value else []


class ExportsMixin(ReadsMixin):
    def export_tweet_ids(self, collection: str) -> list[str]:
        """Every post in a collection, hidden ones included, newest first."""
        return [row["tweet_id"] for row in self._export_keys(collection)]

    def related_tweet_ids(self, tweet_ids: Iterable[str]) -> list[str]:
        """Posts the given ones lead to, newest first and without the given ones: the posts
        above and below them in their conversations, as a post's page shows them, and
        everything any of those quote, repost or link to. Some may have no saved copy."""
        given = set(tweet_ids)
        conversation = given | self._reachable(given, _PARENTS) | self._reachable(given, _REPLIES)
        related = conversation | self._reachable(conversation, _CITED)
        # X's IDs grow with time.
        return sorted(related - given, key=lambda value: (len(value), value), reverse=True)

    def _reachable(
        self, start: set[str], relations: tuple[tuple[str, ...], tuple[str, ...]]
    ) -> set[str]:
        outgoing, incoming = relations
        seen = set(start)
        frontier = seen
        while frontier:
            found = {
                row["target_tweet_id"]
                for row in self._rows_for_values(
                    RecordType.TWEET_RELATION,
                    "tweet_id",
                    list(frontier),
                    columns=["target_tweet_id"],
                    where={"relation_type": outgoing},
                )
            } | {
                row["tweet_id"]
                for row in self._rows_for_values(
                    RecordType.TWEET_RELATION,
                    "target_tweet_id",
                    list(frontier),
                    columns=["tweet_id"],
                    where={"relation_type": incoming},
                )
            }
            frontier = {value for value in found if value} - seen
            seen |= frontier
        return seen

    def media_file_rows(self, tweet_ids: list[str]) -> list[dict[str, Any]]:
        """The saved files of posts' media, link-card images included, and the versions of each
        video X offered."""
        rows = self._rows_for_values(
            RecordType.MEDIA, "tweet_id", tweet_ids, columns=_MEDIA_FILE_COLUMNS
        )
        for row in rows:
            row["variants"] = _json_list(row.pop("variants_json"))
        return rows

    def link_rows(self, tweet_ids: list[str]) -> dict[str, list[dict[str, Any]]]:
        """The links in each post's text, in order, with the page the link-preview step found
        behind each under ``page``."""
        references = self._rows_for_values(
            RecordType.URL_REF,
            "tweet_id",
            tweet_ids,
            columns=["tweet_id", "url_hash", "url", "expanded_url", "display_url", "position"],
        )
        pages = {
            row["url_hash"]: row
            for row in self._rows_for_values(
                RecordType.URL,
                "url_hash",
                [row["url_hash"] for row in references if row.get("url_hash")],
                columns=[
                    "url_hash",
                    "canonical_url",
                    "final_url",
                    "title",
                    "description",
                    "site_name",
                ],
            )
        }
        links: dict[str, list[dict[str, Any]]] = {}
        for row in sorted(references, key=position_order):
            links.setdefault(row["tweet_id"], []).append(
                {**row, "page": pages.get(row["url_hash"])}
            )
        return links

    def tag_origins(self, tweet_ids: list[str]) -> dict[str, dict[str, Any]]:
        """Who wrote each post's description, and the tagger behind its tags.

        ``tagger`` is None for tags the owner wrote, since an edit takes a post over, and for
        those saved before taggers were recorded.
        """
        ids = clause_in("tweet_id", tweet_ids)
        origins = {
            row["tweet_id"]: {"description_by": row["written_by"], "tagger": None}
            for row in self.conn.execute(
                f"SELECT tweet_id, written_by FROM post_descriptions WHERE {ids.sql}", ids.params
            )
        }
        for row in self.conn.execute(
            "SELECT tweet_id, tagger, model, effort, rules_version, tagged_at, unsure, sources "
            f"FROM post_tagging WHERE state IN ('done', '{TAGGED_BY_GEMINI}', "
            f"'{QUEUED_FOR_RETAG}') AND {ids.sql}",
            ids.params,
        ):
            tagger = dict(row)
            origin = origins.setdefault(
                tagger.pop("tweet_id"), {"description_by": None, "tagger": None}
            )
            tagger["name"] = tagger.pop("tagger")
            tagger["unsure"] = _json_list(tagger["unsure"])
            tagger["sources"] = _json_list(tagger["sources"])
            origin["tagger"] = tagger
        return origins
