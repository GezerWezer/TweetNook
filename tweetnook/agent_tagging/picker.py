"""The order agents tag an archive in: newest week first, oldest to newest inside each week.

A meme, a trend or an announcement usually reaches the archive first as the post that
explains it, then as posts that only allude to it. Tagging a week from its start lets the
explaining post's tags exist by the time the allusions come up, while the weeks themselves
go newest first, so the posts the owner is most likely to look for are tagged first.

Image and text posts share a batch, since a joke often spans both. A post that quotes an
untagged post comes right after it, in the same batch, so the agent sees what is quoted
before the reaction and tags each for itself.

Weeks are calendar weeks starting Monday 00:00 UTC, not counted back from the newest post,
so newly synced posts don't shift the weeks of a run in progress.

Several workers often run at once. Workers sharing a week would tag its later posts before
the tags from its earlier ones are saved, so a batch skips a week another batch is still
working, and parallel workers spread across weeks. Only when every week left is busy does a
batch share one, rather than tell a worker there is nothing left.

A batch can instead come from anywhere in the archive, at random. The newest weeks may all be
about one thing, so a first run's sample takes both, to show the owner tags from the range of
what they save before the rest is tagged.
"""

from __future__ import annotations

import random
from collections.abc import Collection
from typing import Literal

from tweetnook.storage import ArchiveStore

Order = Literal["default", "random"]
WEEK = 7 * 24 * 3600
_MONDAY = 4 * 24 * 3600  # 1970-01-01 was a Thursday


def week_start(ts: int) -> int:
    return ts - (ts - _MONDAY) % WEEK


def busy_weeks(store: ArchiveStore, working: Collection[str]) -> set[int]:
    """The weeks of saved posts other batches are working. A quoted post pulled in from
    another week leaves that week free: only its quoting post's week is being worked."""
    return {
        week_start(ts) for ts in store.agent_post_weeks(list(working)).values() if ts is not None
    }


def pick(
    store: ArchiveStore,
    count: int,
    claimed: Collection[str],
    busy: Collection[int],
    order: Order = "default",
) -> list[str]:
    """Up to ``count`` posts to tag, each untagged quoted post just before its quoter.

    A post and the post it quotes go together, so a batch can end one short of ``count``
    rather than split them.
    """
    taken = set(claimed)
    picked: list[str] = []
    posts = _at_random(store, taken) if order == "random" else _in_order(store, taken, set(busy))
    try:
        for tweet_id in posts:
            if tweet_id in taken:
                continue
            group = [tweet_id]
            quoted = store.tagging_quote_targets([tweet_id]).get(tweet_id)
            if quoted and quoted not in taken and store.agent_needs_tags([quoted]):
                group.insert(0, quoted)
            if picked and len(picked) + len(group) > count:
                break
            picked.extend(group)
            taken.update(group)
            if len(picked) >= count:
                break
    finally:
        posts.close()  # ends the archive read the stream holds open
    return picked


def _at_random(store: ArchiveStore, claimed: set[str]):
    ids = [tweet_id for tweet_id, _ts in store.agent_untagged_posts() if tweet_id not in claimed]
    random.shuffle(ids)
    yield from ids


def _in_order(store: ArchiveStore, claimed: set[str], busy: set[int]):
    """Untagged posts week by week from the newest, oldest first inside a week; busy weeks
    after all the others, and undated posts last.

    Reads the newest-first stream one week at a time, so a batch from the newest week reads
    little more than that week.
    """
    deferred: list[list[str]] = []
    week: list[tuple[int, str]] = []
    current: int | None = None
    undated: list[str] = []

    def flush():
        ordered = [tweet_id for _ts, tweet_id in sorted(week)]
        week.clear()
        return ordered

    for tweet_id, ts in store.agent_untagged_posts():
        if tweet_id in claimed:
            continue
        if ts is None:
            undated.append(tweet_id)
            continue
        start = week_start(ts)
        if current is not None and start != current:
            if current in busy:
                deferred.append(flush())
            else:
                yield from flush()
        current = start
        week.append((ts, tweet_id))
    if week:
        if current in busy:
            deferred.append(flush())
        else:
            yield from flush()
    for ordered in deferred:
        yield from ordered
    yield from sorted(undated)
