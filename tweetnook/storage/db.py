"""Queries, cache revisions, read warming and maintenance on the archive connection."""

from __future__ import annotations

import sqlite3
import time
from collections.abc import Iterator, Sequence
from contextlib import contextmanager
from typing import TYPE_CHECKING, Any
from urllib.parse import quote

from .record_types import RecordType


def connect_read_only(db_path: Path) -> sqlite3.Connection:
    return sqlite3.connect(f"file:{quote(str(db_path))}?mode=ro", uri=True)


def error_code(error: sqlite3.Error) -> int:
    """SQLite's primary result code, without the extended code's detail."""
    return (getattr(error, "sqlite_errorcode", 0) or 0) & 0xFF


def is_busy(error: sqlite3.Error) -> bool:
    """Whether another connection held the database for longer than this one waits."""
    return error_code(error) in {sqlite3.SQLITE_BUSY, sqlite3.SQLITE_LOCKED}


if TYPE_CHECKING:
    import threading
    from pathlib import Path

    from tweetnook.config import AppConfig, DatabaseConfig

    from .like_order import LikeOrder, PageObservations
    from .schema import MigrationReport


# As long as sqlite3.connect waits for another connection's lock by default.
LOCK_WAIT_SECONDS = 5.0

# Pages read by browsing and search: the contentless FTS index blobs, membership
# rows, and the canonical objects that availability overlays onto them. LENGTH()
# loads TEXT values, including overflow pages; FTS blobs are fetched instead.
_WARM_READ_QUERIES = (
    "SELECT block FROM archive_fts_data",
    "SELECT SUM(LENGTH(raw_json)) FROM archive INDEXED BY idx_archive_membership "
    f"WHERE record_type = '{RecordType.TWEET}'",
    "SELECT SUM(LENGTH(object.raw_json)) "
    "FROM archive AS membership INDEXED BY idx_archive_membership "
    "JOIN archive AS object INDEXED BY idx_archive_tweet_record "
    "ON object.tweet_id = membership.tweet_id "
    f"WHERE membership.record_type = '{RecordType.TWEET}' AND object.record_type = "
    f"'{RecordType.TWEET_OBJECT}'",
)


class ConnectionMixin:
    # Set by ArchiveStore.__init__; declared here so the other storage mixins type-check.
    conn: sqlite3.Connection
    db_path: Path
    config: AppConfig | None
    migration_report: MigrationReport | None
    _closed: bool
    _warm_cancelled: bool
    _transaction_lock: threading.RLock
    _like_order_cache: tuple[int, LikeOrder] | None
    _like_capture_pages: dict[tuple[str, str | None], PageObservations | None]
    _indexed_like_order: int | None
    _transaction_depth: int
    _transaction_aborted: bool
    _read_only: bool
    _has_written: bool
    _count_cache: dict[str, tuple[int, int]]
    _search_count_cache: dict[tuple, tuple[tuple[int, int], int]]
    _search_page_cache: dict[tuple, tuple[tuple[int, int], float, list]]

    def _before_commit(self) -> None:
        """Bring derived tables up to date inside a write transaction that changed rows."""

    def _begin_write(self) -> None:
        """Take the write lock, waiting for whatever holds it.

        SQLite only waits by itself while this connection has nothing open. The Web server's
        threads share one, and with a read of any of them unfinished SQLite refuses at once, both
        when another process holds the lock and when one has saved something since that read began.
        """
        deadline = time.monotonic() + LOCK_WAIT_SECONDS
        while True:
            try:
                self.conn.execute("BEGIN IMMEDIATE")
                return
            except sqlite3.OperationalError as error:
                if not is_busy(error) or time.monotonic() >= deadline:
                    raise
            time.sleep(0.01)

    @contextmanager
    def transaction(self, *, write: bool = True, allow_nested: bool = True) -> Iterator[None]:
        """Own one serialized transaction, nesting store helpers by savepoint.

        A foreign transaction belongs to its caller: refusing it must never commit
        or roll back that caller's pending work. Operations that require a durable
        result before returning disallow nesting.
        """
        with self._transaction_lock:
            nested = self._transaction_depth > 0
            if nested and (self._transaction_aborted or not self.conn.in_transaction):
                self._transaction_aborted = True
                raise RuntimeError("Archive transaction was aborted")
            if not nested and self.conn.in_transaction:
                raise RuntimeError("Cannot enter a foreign transaction")
            if nested and not allow_nested:
                raise RuntimeError("Operation requires an outermost transaction")
            if write and self._read_only:
                raise RuntimeError("Cannot write through a read-only store")
            savepoint = f"store_{self._transaction_depth}"
            if nested:
                self.conn.execute(f"SAVEPOINT {savepoint}")
            elif write:
                self._begin_write()
            else:
                self.conn.execute("BEGIN")
            before = self.conn.total_changes
            self._transaction_depth += 1
            try:
                yield
                if self._transaction_aborted or not self.conn.in_transaction:
                    raise RuntimeError("Archive transaction was aborted")
                if nested:
                    self.conn.execute(f"RELEASE SAVEPOINT {savepoint}")
                else:
                    if self.conn.total_changes != before:
                        self._before_commit()
                    self.conn.commit()
                    if write and self.conn.total_changes != before:
                        self._has_written = True
            except BaseException:
                # SQLite can abort the whole transaction, including every savepoint.
                # A caught error must not let a sibling helper commit new work early.
                if nested and not self.conn.in_transaction:
                    self._transaction_aborted = True
                if self.conn.in_transaction:
                    try:
                        if nested:
                            self.conn.execute(f"ROLLBACK TO SAVEPOINT {savepoint}")
                            self.conn.execute(f"RELEASE SAVEPOINT {savepoint}")
                        else:
                            self.conn.rollback()
                    except sqlite3.Error:
                        self._transaction_aborted = True
                raise
            finally:
                self._transaction_depth -= 1
                if not nested:
                    self._transaction_aborted = False

    def cache_revision(self, scope: str) -> int:
        return int(
            self.conn.execute(
                "SELECT generation FROM archive_revisions WHERE scope = ?", (scope,)
            ).fetchone()[0]
        )

    def check_integrity(self, *, full: bool = False) -> list[str]:
        """Run an explicit SQLite integrity diagnostic and return every result row."""
        pragma = "integrity_check" if full else "quick_check"
        return [str(row[0]) for row in self.conn.execute(f"PRAGMA {pragma}").fetchall()]

    def _query(
        self,
        expr: str,
        params: Sequence[Any] = (),
        cols: list[str] | None = None,
        limit: int | None = None,
        order_by: str | None = None,
        offset: int | None = None,
        indexed_by: str | None = None,
    ) -> list[dict[str, Any]]:
        allowed_indexes = {
            "idx_archive_tweet_record",
            "idx_archive_target_tweet_id",
        }
        if indexed_by is not None and indexed_by not in allowed_indexes:
            raise ValueError(f"Unsupported archive query index: {indexed_by}")

        c = ", ".join(cols) if cols else "*"
        archive_source = "archive"
        if indexed_by is not None:
            archive_source += f" INDEXED BY {indexed_by}"
        q = f"SELECT {c} FROM {archive_source}"
        bound: list[Any] = []
        if expr:
            q += f" WHERE {expr}"
            bound.extend(params)

        if order_by:
            q += f" ORDER BY {order_by}"

        if limit is not None:
            q += " LIMIT ?"
            bound.append(limit)
            if offset is not None:
                q += " OFFSET ?"
                bound.append(offset)

        return [dict(row) for row in self.conn.execute(q, bound).fetchall()]

    def _count(self, filter_expr: str | None = None, params: Sequence[Any] = ()) -> int:
        if not filter_expr:
            return self.conn.execute("SELECT COUNT(*) FROM archive").fetchone()[0]
        return self.conn.execute(
            f"SELECT COUNT(*) FROM archive WHERE {filter_expr}", params
        ).fetchone()[0]

    def _delete(self, filter_expr: str, params: Sequence[Any] = ()) -> None:
        with self.transaction():
            self.conn.execute(f"DELETE FROM archive WHERE {filter_expr}", params)

    def close(self) -> None:
        if self._closed:
            return
        self.interrupt_warm_reads()
        try:
            # Read-only/current-schema opens stay cheap. Writers refresh planner
            # statistics at the end of their job, including direct SQL tag writes.
            if not self._read_only and self._has_written and not self.conn.in_transaction:
                self.conn.execute("PRAGMA optimize")
        finally:
            self._closed = True
            self.conn.close()

    def apply_config(self, config: AppConfig) -> None:
        """Apply connection tuning and use this snapshot for future private readers."""
        if self.config is None or self.config.database != config.database:
            self._apply_tuning(config.database)
        self.config = config

    def _apply_tuning(self, database: DatabaseConfig) -> None:
        self.conn.execute(f"PRAGMA cache_size = -{database.cache_size_kb}")  # negative = KiB
        self.conn.execute(f"PRAGMA mmap_size = {database.mmap_size_bytes}")

    def warm_read_cache(self) -> None:
        """Read the pages Web browsing and search use so the OS page cache holds them.

        Uses a separate read-only connection, so it never queues behind or holds the
        shared connection. interrupt_warm_reads() and close() stop it mid-query.
        """
        if self._warm_cancelled:
            return
        conn = connect_read_only(self.db_path)
        # Polled while queries run, so a stop requested at any moment takes effect.
        conn.set_progress_handler(lambda: self._warm_cancelled, 10_000)
        try:
            for sql in _WARM_READ_QUERIES:
                for _row in conn.execute(sql):
                    pass
        except sqlite3.OperationalError:
            # A stop interrupts the query; any other failure is a real problem to report.
            if not self._warm_cancelled:
                raise
        finally:
            conn.close()

    def interrupt_warm_reads(self) -> None:
        """Stop current and future warm_read_cache() and open_reader() queries promptly."""
        self._warm_cancelled = True

    def optimize(self) -> None:
        self.conn.execute("VACUUM")
        self.conn.execute("PRAGMA optimize=0x10002")
        with self.transaction():
            for index in (
                "archive_fts",
                "post_description_fts",
                "ocr_text_fts",
                "caption_text_fts",
                "alt_text_fts",
            ):
                self.conn.execute(f"INSERT INTO {index}({index}) VALUES ('optimize')")

    def checkpoint(self) -> None:
        self.conn.execute("PRAGMA wal_checkpoint(TRUNCATE)")
