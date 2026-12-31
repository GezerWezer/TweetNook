from __future__ import annotations

import sqlite3
import subprocess
import sys
import threading

import pytest

from tests.conftest import make_tweet_result
from tests.storage.test_field_ownership import persist_like_page
from tweetnook.storage import db, open_archive_store

# The freeze stops every Python thread, so only another process can observe it. The function holds
# the connection's SQLite mutex while it waits, which forces the interleaving that froze a server.
FREEZE_SCRIPT = """
import sys
import threading
import time
from pathlib import Path

from tweetnook.storage.backend import ArchiveStore

store = ArchiveStore(Path(sys.argv[1]), create=True)
entered = threading.Event()
release = threading.Event()


def held(value):
    entered.set()
    release.wait(10)
    return value


store.conn.create_function("held_by_test", 1, held)
# The first row comes back from execute, so the function runs in the step that reads the second.
later_row = "SELECT 1 UNION ALL SELECT held_by_test(2)"
stepping_calls = {
    "execute": lambda: store.conn.execute("SELECT held_by_test(1)").fetchall(),
    "fetchall": lambda: store.conn.execute(later_row).fetchall(),
    "fetchone": lambda: [(c := store.conn.execute(later_row)).fetchone(), c.fetchone()],
    "fetchmany": lambda: store.conn.execute(later_row).fetchmany(2),
    "iterate": lambda: list(store.conn.execute(later_row)),
}
results = {}
stepping = threading.Thread(
    target=lambda: results.update(stepped=stepping_calls[sys.argv[2]]())
)
stepping.start()
entered.wait(10)
other = threading.Thread(
    target=lambda: results.update(other=store.conn.execute("SELECT ?", (7,)).fetchone()[0])
)
other.start()
time.sleep(0.2)
# A frozen process never gets here: the other thread keeps the GIL while it waits for the mutex.
release.set()
stepping.join()
other.join()
assert results["stepped"]
assert results["other"] == 7
store.close()
print("finished")
"""


@pytest.mark.parametrize(
    "stepping_call", ["execute", "fetchall", "fetchone", "fetchmany", "iterate"]
)
def test_python_sql_function_does_not_freeze_a_concurrent_call(tmp_path, stepping_call):
    result = subprocess.run(
        [sys.executable, "-c", FREEZE_SCRIPT, str(tmp_path / "archive.db"), stepping_call],
        capture_output=True,
        text=True,
        timeout=30,
    )
    assert result.returncode == 0, result.stderr
    assert result.stdout.strip() == "finished"


@pytest.fixture
def unfinished_read(paths):
    """A connection partway through a read, after another one saved a post."""
    reading = open_archive_store(paths, create=True)
    persist_like_page(reading, *(make_tweet_result(str(tid), "saved") for tid in (100, 101)))
    other = open_archive_store(paths, create=False)
    cursor = reading.conn.execute("SELECT row_key FROM archive")
    cursor.fetchone()
    persist_like_page(other, make_tweet_result("102", "saved during the read"))
    yield reading, cursor
    cursor.close()
    other.close()
    reading.close()


def test_a_write_waits_for_a_read_that_began_before_another_connection_saved(unfinished_read):
    store, cursor = unfinished_read
    finish = threading.Timer(0.1, cursor.close)
    finish.start()
    with store.transaction():
        # The lock came once the read ended, so the post saved meanwhile is there.
        store.conn.execute("UPDATE archive SET synced_at = 'changed' WHERE tweet_id = '102'")
    finish.join()
    row = store.conn.execute("SELECT synced_at FROM archive WHERE tweet_id = '102'").fetchone()
    assert row["synced_at"] == "changed"


def test_a_write_gives_up_on_a_read_that_never_ends(unfinished_read, monkeypatch):
    store, _ = unfinished_read
    monkeypatch.setattr(db, "LOCK_WAIT_SECONDS", 0.05)
    with pytest.raises(sqlite3.OperationalError) as refused, store.transaction():
        pytest.fail("the write lock was taken over an old read")
    assert db.is_busy(refused.value)
    assert not store.conn.in_transaction


def test_a_write_waits_for_another_connection_while_a_read_is_open(paths):
    store = open_archive_store(paths, create=True)
    persist_like_page(store, *(make_tweet_result(str(tid), "saved") for tid in (100, 101)))
    holder = sqlite3.connect(store.db_path, isolation_level=None, check_same_thread=False)
    cursor = store.conn.execute("SELECT row_key FROM archive")
    cursor.fetchone()
    holder.execute("BEGIN IMMEDIATE")
    release = threading.Timer(0.1, holder.rollback)
    release.start()
    with store.transaction():
        assert not holder.in_transaction
    release.join()
    cursor.close()
    holder.close()
    store.close()
