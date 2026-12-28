"""Search filters that nothing in the archive can match."""

from __future__ import annotations

from typing import TYPE_CHECKING

from tweetnook.storage.common import COMMUNITY_NOTE_TWEET_IDS_SQL, HIDDEN_TWEET_IDS_SQL
from tweetnook.storage.record_types import RecordType

if TYPE_CHECKING:
    from tweetnook.storage.backend import ArchiveStore

_POSTS = f"SELECT 1 FROM archive WHERE record_type = '{RecordType.TWEET_OBJECT}'"

# What each filter needs at least one of: a feature's output, or a post in an uncommon state.
# Every archive has posts for the others, such as is:reply. The server's status reads these
# every second, so each must be answered by its first index entry whether or not there is one.
_NEEDS = {
    "tag:": "SELECT 1 FROM post_tags",
    "in:media": (
        "SELECT 1 FROM ocr_text UNION ALL SELECT 1 FROM caption_text UNION ALL "
        "SELECT 1 FROM archive INDEXED BY idx_archive_alt_text WHERE alt_text > ''"
    ),
    "in:description": "SELECT 1 FROM post_descriptions",
    "has:article": f"SELECT 1 FROM archive WHERE record_type = '{RecordType.ARTICLE}'",
    "has:note": COMMUNITY_NOTE_TWEET_IDS_SQL,
    "is:resurrected": f"{_POSTS} AND enrichment_state = 'resurrected'",
    "is:missing": f"{_POSTS} AND enrichment_state = 'terminal_unavailable'",
    # Some of these rows are posts another row holds the content of. Ruling those out could
    # read every post, so the filter counts as usable while any are left.
    "is:uncaptured": "SELECT 1 FROM archive_tweet_content WHERE has_content = 0",
    "is:hidden": HIDDEN_TWEET_IDS_SQL,
}
_SQL = "SELECT " + ", ".join(f"EXISTS ({needed})" for needed in _NEEDS.values())


def empty_filters(store: ArchiveStore) -> list[str]:
    """The filters, as typed in a search, that would find nothing."""
    found = store.pooled_reader().conn.execute(_SQL).fetchone()
    return [name for name, present in zip(_NEEDS, found, strict=True) if not present]
