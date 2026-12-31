"""JSON and JSON Lines export, on its own or bundled with media files."""

from __future__ import annotations

import gzip
from collections.abc import Iterable, Iterator
from contextlib import ExitStack, contextmanager
from dataclasses import dataclass
from datetime import UTC, datetime
from hashlib import sha256
from itertools import chain
from pathlib import Path
from typing import IO, Any, BinaryIO
from zipfile import ZIP_DEFLATED, ZIP_STORED, ZipFile, ZipInfo

from tweetnook import __version__
from tweetnook.core import fastjson
from tweetnook.core.collection_names import display_collection_name, normalize_collection_name
from tweetnook.core.fileio import owned_temp, publish_file
from tweetnook.storage import ArchiveStore
from tweetnook.storage.search_query import search_posts

from .posts import export_posts, post_files

# Raise it when a field is removed or changes meaning; readers can ignore fields they don't know.
SCHEMA_VERSION = 1


@dataclass(frozen=True, slots=True)
class ExportSummary:
    posts: int
    # Media files bundled, and those the posts name that couldn't be.
    files: int = 0
    missing_files: int = 0
    # Files bundled although they no longer match the checksum saved when they were downloaded.
    changed_files: int = 0


def export_json_archive(
    store: ArchiveStore,
    *,
    collection: str,
    out_path: Path,
    query: str | None = None,
    related: bool = False,
    history: bool = False,
    raw: bool = False,
    media_from: Path | None = None,
) -> ExportSummary:
    """Write a collection's posts, or those a search finds in it.

    The file's name picks its format: ``.jsonl`` writes one post per line with nothing around
    them, and a final ``.gz`` compresses either. Posts are written as they are read, from one
    snapshot of the archive, so a large export neither fills memory nor mixes in later changes.

    ``media_from``, the data folder, writes a ZIP instead, holding the posts and the downloaded
    files they name, each at the path its post gives.
    """
    collection = normalize_collection_name(collection)
    with ExitStack() as snapshot:
        reader = snapshot.enter_context(store.read_snapshot())
        tweet_ids = _matching_ids(reader, collection, query)
        related_ids = reader.related_tweet_ids(tweet_ids) if related else []
        posts = chain(
            export_posts(reader, tweet_ids, history=history, raw=raw),
            export_posts(reader, related_ids, related=True, history=history, raw=raw),
        )
        header = {
            "format": "tweetnook",
            "schema_version": SCHEMA_VERSION,
            "tweetnook_version": __version__,
            "exported_at": datetime.now(UTC).strftime("%Y-%m-%dT%H:%M:%SZ"),
            "collection": display_collection_name(collection),
            "query": query,
        }
        name = out_path.name.lower()
        with owned_temp(out_path) as temporary:
            if media_from is None:
                lines = name.removesuffix(".gz").endswith(".jsonl")
                with _open_output(temporary, compress=name.endswith(".gz")) as handle:
                    summary = ExportSummary(_write_posts(handle, posts, None if lines else header))
            else:
                lines = name.removesuffix(".zip").endswith(".jsonl")
                files: dict[str, str | None] = {}  # Checksums by path, in the posts' order.
                with (
                    temporary.open("wb") as handle,
                    ZipFile(handle, "w", ZIP_DEFLATED) as bundle,
                ):
                    # The size isn't known until every post is written.
                    entry = "posts.jsonl" if lines else "posts.json"
                    with bundle.open(entry, "w", force_zip64=True) as member:
                        written = _write_posts(
                            member, _noting_files(posts, files), None if lines else header
                        )
                    # Copying files can take minutes, and an open snapshot keeps the
                    # database's log from being cleared.
                    snapshot.close()
                    copied = changed = 0
                    for path, expected in files.items():
                        checksum = _add_file(bundle, media_from, path)
                        if checksum is None:
                            continue
                        copied += 1
                        # One damaged photo shouldn't cost the whole export. A file imported
                        # from an X export can lack a checksum.
                        changed += bool(expected) and checksum != expected
                summary = ExportSummary(written, copied, len(files) - copied, changed)
            publish_file(temporary, out_path)
    return summary


def _write_posts(
    handle: IO[bytes] | gzip.GzipFile,
    posts: Iterable[dict[str, Any]],
    header: dict[str, Any] | None,
) -> int:
    """Write posts inside the header's object, or one per line without one."""
    written = 0
    if header is None:
        for post in posts:
            handle.write(fastjson.dumps({"schema_version": SCHEMA_VERSION, **post}) + b"\n")
            written += 1
        return written
    handle.write(fastjson.dumps(header)[:-1] + b',"posts":[')
    for post in posts:
        handle.write((b",\n" if written else b"\n") + fastjson.dumps(post))
        written += 1
    handle.write(b"\n]}\n")
    return written


def _noting_files(
    posts: Iterable[dict[str, Any]], files: dict[str, str | None]
) -> Iterator[dict[str, Any]]:
    for post in posts:
        files.update((file["path"], file["sha256"]) for file in post_files(post))
        yield post


def _add_file(bundle: ZipFile, data_dir: Path, relative: str) -> str | None:
    """Copy one media file into the bundle and return the SHA-256 of what was copied, or None
    if it is gone from disk or outside ``media/``."""
    path = (data_dir / relative).resolve()
    if not path.is_relative_to((data_dir / "media").resolve()):
        return None
    try:
        source = path.open("rb")
    except (FileNotFoundError, IsADirectoryError):
        return None
    checksum = sha256()
    with source:
        entry = ZipInfo.from_file(path, relative, strict_timestamps=False)
        # Photos and videos are compressed already.
        entry.compress_type = ZIP_STORED
        with bundle.open(entry, "w") as member:
            while chunk := source.read(1024 * 1024):
                member.write(chunk)
                checksum.update(chunk)
    return checksum.hexdigest()


def _matching_ids(store: ArchiveStore, collection: str, query: str | None) -> list[str]:
    if not query or not query.strip():
        return store.export_tweet_ids(collection)
    page = search_posts(
        store,
        query,
        collections={collection},
        sort="newest",
        # Every match: a search lists each post once.
        limit=max(1, store.count_export_rows("all")),
        hydrate=False,
    )
    return [row["tweet_id"] for row in page.rows]


@contextmanager
def _open_output(path: Path, *, compress: bool) -> Iterator[BinaryIO | gzip.GzipFile]:
    with path.open("wb") as handle:
        if not compress:
            yield handle
            return
        # An empty name, or the archive would record the temporary file's.
        with gzip.GzipFile(filename="", mode="wb", fileobj=handle) as compressed:
            yield compressed
