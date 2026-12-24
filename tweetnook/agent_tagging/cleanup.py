"""The cleanup pass: tidy the archive's unestablished tags.

Tagging one post at a time can't see how a name is used across the archive: whether it
comes up again, which of two spellings is established, or that one tag names what another
already does. A cleanup reads the whole tag table and merges, renames and drops tags. It
applies at once, so the server and not the agent's rules limits what it may touch: tags that
aren't established yet (few posts), on none of the owner's posts, and never undone by the
owner. Each cleanup keeps the tags its posts had, so the owner can undo any part of it.

A merge or rename leaves an alias, so later results that use the old spelling save the kept
one.
"""

from __future__ import annotations

import re
from collections.abc import Iterable
from typing import Any

from tweetnook.storage import ArchiveStore
from tweetnook.storage.common import tag_key

from .results import MAX_TAG_CHARS
from .vocabulary import Vocabulary, base_name, match_key

TABLE_PAGE = 300
# A tag on this few posts shows a sample description, so the agent can tell what it means.
SAMPLE_AT_MOST = 2
SAMPLE_CHARS = 120
MAX_GROUPS = 120
MAX_CHANGES = 400
# New tags since the last cleanup that make another worth running: often enough to catch
# duplicates early in a long run, seldom enough to be worth reading the whole tag table.
SUGGEST_AFTER_NEW_TAGS = 50
# A tag on more posts than this is established and locked from auto-cleanup (except settling
# duplicate spellings of the same name).
AUTO_MAX_POSTS = 15
# Prefix extensions beyond this usually belong to a broad franchise rather than one duplicate.
MAX_PREFIX_EXTENSIONS = 6
COOCCUR_MIN_SHARED = 2
COOCCUR_MIN_OVERLAP = 0.5
ACTIONS = ("merge", "rename", "drop")


class PlanError(ValueError):
    pass


def changeable_tags(store: ArchiveStore, vocabulary: Vocabulary) -> set[str]:
    """The match keys of unestablished tags a cleanup may change now."""
    locked = _owner_keys(store) | _undone_keys(store)
    return {
        key
        for tag, count in vocabulary.tags
        if (key := match_key(tag)) not in locked
        and (count <= AUTO_MAX_POSTS or len(vocabulary.variants[key]) > 1)
    }


def new_tags(store: ArchiveStore, vocabulary: Vocabulary) -> set[str]:
    """The match keys of changeable tags added since the last cleanup."""
    reviewed = store.agent_reviewed_tag_keys()
    return {key for key in changeable_tags(store, vocabulary) if key not in reviewed}


def tag_table(store: ArchiveStore, vocabulary: Vocabulary, page: int) -> dict[str, Any]:
    """One page of every tag by name, so spellings of one name sit together. Unestablished
    tags added since the last cleanup are marked new; established tags with multiple spellings
    are marked locked and spellings_only; established single-spelling, owner-set and undone
    tags are marked locked and can only be merged into."""
    tags = sorted(vocabulary.tags, key=lambda item: _name_order(item[0]))
    pages = max(1, -(-len(tags) // TABLE_PAGE))
    if not 1 <= page <= pages:
        raise PlanError(f"there are {pages} pages")
    changeable = changeable_tags(store, vocabulary)
    reviewed = store.agent_reviewed_tag_keys()
    new = {key for key in changeable if key not in reviewed}
    unreviewed = {match_key(tag) for tag, _count in vocabulary.tags} - reviewed
    rows = []
    for tag, count in tags[(page - 1) * TABLE_PAGE : page * TABLE_PAGE]:
        key = match_key(tag)
        row: dict[str, Any] = {"tag": tag, "count": count}
        # Spellings that differ only in case, spaces or punctuation are one entry here but
        # separate tags in the archive, until a change merges them into one.
        also = sorted(vocabulary.variants[key] - {tag})
        if also:
            row["also"] = also
        if key in new:
            row["new"] = True
            if count <= SAMPLE_AT_MOST:
                sample = " ".join(
                    store.agent_sample_description(sorted(vocabulary.variants[key])).split()
                )
                if sample:
                    row["sample"] = sample[:SAMPLE_CHARS] + (
                        "…" if len(sample) > SAMPLE_CHARS else ""
                    )
        if key not in changeable:
            row["locked"] = True
        elif count > AUTO_MAX_POSTS:
            # Above the auto-cleanup threshold: only its own spellings may be merged.
            row["locked"] = True
            row["spellings_only"] = True
        rows.append(row)
    result: dict[str, Any] = {"page": page, "pages": pages, "total": len(tags), "tags": rows}
    if page == 1:
        counts = dict(vocabulary.tags)
        # Groups need at least one tag seen for the first time (so settled pairs don't repeat)
        # and at least one changeable tag (so locked pairs aren't offered).
        groups = [
            group
            for group in likely_same(tag for tag, _count in tags)
            if any(match_key(tag) in unreviewed for tag in group)
            and any(match_key(tag) in changeable for tag in group)
        ]
        groups.extend(_cooccurring_groups(store, vocabulary, changeable, unreviewed, groups))
        result["eligible_new"] = len(new)
        result["likely_same"] = [
            [{"tag": tag, "count": counts[tag]} for tag in group] for group in groups[:MAX_GROUPS]
        ]
    return result


def likely_same(tags: Iterable[str]) -> list[list[str]]:
    """Groups of tags that may name one thing: one name under different brackets, an acronym
    beside the name it abbreviates, or a name beside a longer edition/product variant of it.
    Hints only; the agent decides."""
    by_name: dict[str, list[str]] = {}
    by_initials: dict[str, list[str]] = {}
    by_words: dict[tuple[str, ...], list[str]] = {}
    tags = list(tags)
    for tag in tags:
        name = base_name(tag)
        by_name.setdefault(match_key(name), []).append(tag)
        name_words = re.findall(r"[^\W_]+", name)
        if len(name_words) >= 2:
            by_initials.setdefault("".join(w[0] for w in name_words).casefold(), []).append(tag)
        lowered = tuple(w.casefold() for w in name_words)
        if lowered and len(name) >= 2:
            by_words.setdefault(lowered, []).append(tag)
    groups: list[list[str]] = []
    seen_sets: set[frozenset[str]] = set()

    def add(group: list[str]) -> None:
        keys = frozenset(match_key(t) for t in group)
        if len(keys) > 1 and keys not in seen_sets:
            seen_sets.add(keys)
            groups.append(group)

    for group in by_name.values():
        if len(group) > 1:
            add(group)
    for tag in tags:
        name = base_name(tag)
        if name.isupper() and 2 <= len(name) <= 6 and name.casefold() in by_initials:
            add([tag, *by_initials[name.casefold()]])
    extensions: dict[tuple[str, ...], list[str]] = {}
    for tag in tags:
        name = base_name(tag)
        lowered = tuple(w.casefold() for w in re.findall(r"[^\W_]+", name))
        for cut in range(1, len(lowered)):
            prefix = lowered[:cut]
            if prefix in by_words:
                extensions.setdefault(prefix, []).append(tag)
    for prefix, extended in extensions.items():
        base_tags = by_words[prefix]
        base_keys = {match_key(base_name(t)) for t in base_tags}
        distinct = [t for t in extended if match_key(base_name(t)) not in base_keys]
        if 1 <= len(distinct) <= MAX_PREFIX_EXTENSIONS:
            add([*base_tags, *distinct])
    return groups


def apply_new(store: ArchiveStore, changes: list[Any], client: str) -> dict[str, Any]:
    """Apply the changes that pass the checks, in order, and say why each of the others was
    skipped. No changes at all records that no cleanup changes are needed.

    Every tag left counts as reviewed, except one a skipped change named: the agent can send
    that change again, corrected.
    """
    with store.transaction():
        tags = _TagEditor(store)
        done: list[dict[str, Any]] = []
        problems: list[str] = []
        skipped = {match_key(_name(item, "tag")) for item in changes[MAX_CHANGES:]}
        for number, item in enumerate(changes[:MAX_CHANGES], start=1):
            try:
                done.append({"number": number, **tags.change(item)})
            except PlanError as exc:
                problems.append(f"Change {number}: {exc}")
                skipped.add(match_key(_name(item, "tag")))
        if len(changes) > MAX_CHANGES:
            problems.append(f"Only the first {MAX_CHANGES} changes were read.")
        if changes and not done:
            raise PlanError("no valid changes:\n" + "\n".join(problems))
        cleanup_id = store.agent_save_cleanup(
            client,
            [{key: entry[key] for key in ("action", "tag", "into", "why")} for entry in done],
            done,
        )
        _write_aliases(store, cleanup_id, done)
        store.agent_mark_tags_reviewed([key for key in tags.kept if key not in skipped], cleanup_id)
    counts = {action: sum(entry["action"] == action for entry in done) for action in ACTIONS}
    return {"id": cleanup_id, **counts, "problems": problems}


def recent_cleanups(store: ArchiveStore, limit: int = 20) -> list[dict[str, Any]]:
    """Cleanups that changed something, newest first."""
    return [_public(cleanup) for cleanup in store.agent_recent_cleanups(limit)]


def undo(store: ArchiveStore, cleanup_id: int, number: int | None = None) -> dict[str, Any]:
    """Take back one change of a cleanup, or all of them: each post gets the tags it would
    have had without them, and keeps what was added or removed since.

    An undone tag stays reviewed, so no later cleanup makes the same change again.
    """
    with store.transaction():
        cleanup = store.agent_cleanup(cleanup_id)
        if cleanup is None:
            raise LookupError(f"no cleanup {cleanup_id}")
        entries = _entries(cleanup)
        if entries is None:
            raise PlanError("This cleanup can't be undone.")
        if number is not None and all(entry["number"] != number for entry in entries):
            raise LookupError(f"cleanup {cleanup_id} has no change {number}")
        undoing = [e for e in entries if not e["undone"] and number in (None, e["number"])]
        if not undoing:
            raise PlanError("Nothing left to undo: it may have been undone already.")
        # Changes can share a post: two synonyms on it merged into one tag, or a tag renamed
        # and then merged. Replaying the changes that remain keeps what the others did.
        first: dict[str, list[str]] = {}
        for entry in entries:
            for tweet_id, tags in entry["before"].items():
                first.setdefault(tweet_id, tags)
        was = {tweet_id: _replayed(tags, entries) for tweet_id, tags in first.items()}
        for entry in undoing:
            entry["undone"] = True
        now = {tweet_id: _replayed(tags, entries) for tweet_id, tags in first.items()}
        changed = [tweet_id for tweet_id in first if now[tweet_id] != was[tweet_id]]
        saved = store.saved_tags(changed)
        # Only the posts still in the archive: one may have been pruned since.
        for tweet_id in store.agent_post_objects(changed):
            tags = (saved.get(tweet_id) or {"tags": []})["tags"]
            store.agent_rewrite_tags(tweet_id, _patched(tags, was[tweet_id], now[tweet_id]))
        _write_aliases(store, cleanup_id, entries)
        store.agent_mark_tags_reviewed([match_key(e["tag"]) for e in undoing], cleanup_id)
        cleanup["state"] = "undone" if all(e["undone"] for e in entries) else "applied"
        store.agent_update_cleanup(cleanup_id, cleanup["state"], entries)
    return _public(cleanup)


class _TagEditor:
    """The archive's tags as a cleanup's changes leave them, so each change is checked against
    what the ones before it did."""

    def __init__(self, store: ArchiveStore):
        vocabulary = Vocabulary.load(store)
        self.store = store
        self.spellings = {key: set(found) for key, found in vocabulary.variants.items()}
        self.kept = {match_key(tag): tag for tag, _count in vocabulary.tags}
        self.aliases = vocabulary.aliases
        # A cleanup never touches the owner's posts or a tag the owner took back.
        self.owned = _owner_keys(store)
        self.undone = _undone_keys(store)

    def change(self, item: Any) -> dict[str, Any]:
        """Check one change and apply it. Returns what it did, for the undo log."""
        change = self._checked(item)
        old_key, into = match_key(change["tag"]), change["into"]
        spellings = self.spellings[old_key]
        same_tag = bool(into) and match_key(into) == old_key
        posts = self.store.agent_posts_with_tags(
            [
                spelling
                for spelling in spellings
                if (spelling != into if same_tag else tag_key(spelling) != tag_key(into))
            ]
        )
        if not posts:
            raise PlanError(f"{change['tag']!r} is already spelled {into!r}")
        saved = self.store.saved_tags(posts)
        before = {tweet_id: saved[tweet_id]["tags"] for tweet_id in posts}
        for tweet_id, tags in before.items():
            self.store.agent_rewrite_tags(tweet_id, _changed(tags, change))
        del self.spellings[old_key], self.kept[old_key]
        if into:
            self.kept[match_key(into)] = into
            if same_tag:
                self.spellings[old_key] = {into}
            else:
                # Spellings that differ from the kept one only in case are the same saved tag.
                same = {s for s in spellings if tag_key(s) == tag_key(into)}
                self.spellings.setdefault(match_key(into), set()).update(same, {into})
        return {**change, "posts": len(posts), "before": before, "undone": False}

    def _checked(self, item: Any) -> dict[str, str]:
        """The change with its names as they are saved, if it is one a cleanup may make."""
        if not isinstance(item, dict):
            raise PlanError("each change is an object with action, tag, into and why")
        action = _name(item, "action").casefold()
        tag, into = _name(item, "tag"), _name(item, "into")
        if action not in ACTIONS:
            raise PlanError(f"action must be one of {', '.join(ACTIONS)}")
        old_key = match_key(tag)
        if old_key not in self.kept:
            raise PlanError(f"{tag!r} is not an existing tag")
        spellings = self.spellings[old_key]
        if tag not in spellings:
            tag = self.kept[old_key]
        if action == "drop":
            into = ""
        elif not match_key(into):
            raise PlanError(f"{action} needs an into that differs from the tag")
        else:
            into = self._saved_as(into, old_key, action=action)
            settling = action == "merge" and match_key(into) == old_key
            if settling:
                if not any(spelling != into for spelling in spellings):
                    raise PlanError(f"{action} needs an into that differs from the tag")
            elif into == tag or (action == "merge" and tag_key(into) == tag_key(tag)):
                raise PlanError(f"{action} needs an into that differs from the tag")
            if action == "merge" and match_key(into) not in self.kept:
                raise PlanError(f"{into!r} is not an existing tag; use rename")
            if len(into) > MAX_TAG_CHARS:
                raise PlanError(f"into is longer than {MAX_TAG_CHARS} characters")
        if old_key in self.owned:
            raise PlanError(f"{tag!r} is on a post the owner tagged")
        if old_key in self.undone:
            raise PlanError(f"{tag!r} was undone by the owner and cannot be changed")
        if not (action == "merge" and match_key(into) == old_key):
            posts = len(self.store.agent_posts_with_tags(sorted(spellings)))
            if posts > AUTO_MAX_POSTS:
                raise PlanError(
                    f"{tag!r} is on {posts} posts, above the {AUTO_MAX_POSTS}-post limit"
                )
        return {"action": action, "tag": tag, "into": into, "why": _name(item, "why")[:200]}

    def _saved_as(self, into: str, old_key: str, *, action: str) -> str:
        """How the archive spells the tag a change names, or the name as given for a new one."""
        key = match_key(into)
        if key == old_key:
            if action == "rename":
                # Renaming a tag's casing or punctuation keeps the spelling given.
                return into
            # One spelling of a tag chosen over the others: exact match first, else case-folded.
            if into in self.spellings[key]:
                return into
            return next(
                (s for s in sorted(self.spellings[key]) if tag_key(s) == tag_key(into)), into
            )
        # A spelling an earlier cleanup retired stands for the tag it became.
        return self.kept.get(key) or self.aliases.get(key, into)


def _changed(tags: list[str], change: dict[str, Any]) -> list[str]:
    """A post's tags after a change: every spelling of its tag goes, and what it became joins
    the end unless the post has it."""
    old_key, into = match_key(change["tag"]), change["into"]
    if into and match_key(into) == old_key:
        left = [t for t in tags if match_key(t) != old_key or t == into]
        if len(left) < len(tags) and into not in left:
            left.append(into)
        return left
    left = [t for t in tags if match_key(t) != old_key or tag_key(t) == tag_key(into)]
    if into and len(left) < len(tags) and tag_key(into) not in map(tag_key, left):
        left.append(into)
    return left


def _replayed(tags: list[str], entries: list[dict[str, Any]]) -> list[str]:
    for entry in entries:
        if not entry["undone"]:
            tags = _changed(tags, entry)
    return tags


def _patched(tags: list[str], was: list[str], now: list[str]) -> list[str]:
    """What a post's ``tags`` become when the changes left it ``now`` rather than ``was``: a tag
    removed since stays off, and one added since comes after the others."""
    current = {tag_key(tag): tag for tag in tags}
    had = {tag_key(tag): tag for tag in was}
    have = {tag_key(tag) for tag in now}
    kept: list[str] = []
    for tag in now:
        key = tag_key(tag)
        if key not in current and key in had:
            continue
        if key in current and current[key] == had.get(key) and tag != had.get(key):
            # Restores a case-only spelling change unless the post was edited since.
            kept.append(tag)
        else:
            kept.append(current.get(key, tag))
    return kept + [tag for key, tag in current.items() if key not in had and key not in have]


def _entries(cleanup: dict[str, Any]) -> list[dict[str, Any]] | None:
    """What each change of a cleanup did, or None for one recorded without the detail an undo
    needs."""
    outcome = cleanup["outcome"]
    if cleanup["state"] not in ("applied", "undone") or not isinstance(outcome, list):
        return None
    return outcome if all(isinstance(entry, dict) for entry in outcome) else None


def _public(cleanup: dict[str, Any]) -> dict[str, Any]:
    """A cleanup as Settings lists it, without the undo log's post tags."""
    entries = _entries(cleanup)
    if entries is None:
        # An outcome line per change, which says when the owner left one out.
        lines = enumerate(zip(cleanup["changes"], cleanup["outcome"] or [], strict=False), 1)
        changes = [
            {"number": number, **change, "posts": None, "undone": False}
            for number, (change, line) in lines
            if not str(line).startswith(f"{number}. skipped")
        ]
    else:
        changes = [{k: v for k, v in entry.items() if k != "before"} for entry in entries]
    return {
        **{key: cleanup[key] for key in ("id", "created_at", "client", "state")},
        "changes": changes,
        "undoable": entries is not None and any(not entry["undone"] for entry in entries),
    }


def _write_aliases(store: ArchiveStore, cleanup_id: int, entries: list[dict[str, Any]]) -> None:
    """Save the aliases a cleanup's changes leave, in place of the ones it left before."""
    aliases = {
        key: (tag, plan_id)
        for key, (tag, plan_id) in store.agent_alias_plans().items()
        if plan_id != cleanup_id
    }
    for entry in entries:
        if not entry["undone"]:
            _retarget(aliases, match_key(entry["tag"]), entry["into"] or None, cleanup_id)
    store.agent_replace_aliases(aliases)


def _retarget(
    aliases: dict[str, tuple[str, int]], old_key: str, into: str | None, plan_id: int
) -> None:
    """Keep aliases pointing at live tags across chained or reversed changes."""
    new_key = match_key(into) if into else None
    for alias, (target, _plan) in list(aliases.items()):
        if match_key(target) == old_key:
            if into is None or alias == new_key:
                del aliases[alias]
            else:
                aliases[alias] = (into, plan_id)
    if into is not None and new_key is not None:
        # The kept tag can't also be retired.
        aliases.pop(new_key, None)
        aliases[old_key] = (into, plan_id)


def _owner_keys(store: ArchiveStore) -> set[str]:
    return {match_key(tag) for tag in store.agent_tags_on_owner_posts()}


def _undone_keys(store: ArchiveStore) -> set[str]:
    return {match_key(tag) for tag in store.agent_undone_tags()}


def _bracket_key(tag: str) -> str:
    _, sep, rest = tag.partition(" (")
    if not sep or not rest.endswith(")"):
        return ""
    return match_key(rest[:-1])


def _cooccurring_groups(
    store: ArchiveStore,
    vocabulary: Vocabulary,
    changeable: set[str],
    unreviewed: set[str],
    existing: list[list[str]],
) -> list[list[str]]:
    """Pairs of small tags that frequently sit on the same posts, surfacing cross-page
    synonyms without repeating character-and-work or sibling-character pairs."""
    counts = {match_key(tag): count for tag, count in vocabulary.tags}
    canonical = {match_key(tag): tag for tag, _count in vocabulary.tags}
    existing_sets = [frozenset(match_key(tag) for tag in group) for group in existing]
    shared_by_pair: dict[tuple[str, str], int] = {}
    for first, second, shared in store.agent_tag_cooccurrences(COOCCUR_MIN_SHARED):
        k1, k2 = match_key(first), match_key(second)
        if not k1 or not k2 or k1 == k2:
            continue
        pair = (k1, k2) if k1 < k2 else (k2, k1)
        shared_by_pair[pair] = shared_by_pair.get(pair, 0) + shared
    groups: list[list[str]] = []
    for (k1, k2), shared in sorted(shared_by_pair.items(), key=lambda item: (-item[1], item[0])):
        if shared < COOCCUR_MIN_SHARED:
            continue
        if k1 not in changeable or k2 not in changeable:
            continue
        if k1 not in unreviewed and k2 not in unreviewed:
            continue
        c1, c2 = counts.get(k1, 0), counts.get(k2, 0)
        if not c1 or not c2 or c1 > AUTO_MAX_POSTS or c2 > AUTO_MAX_POSTS:
            continue
        if shared / min(c1, c2) < COOCCUR_MIN_OVERLAP:
            continue
        if any({k1, k2} <= seen for seen in existing_sets):
            continue
        t1, t2 = canonical[k1], canonical[k2]
        b1, b2 = _bracket_key(t1), _bracket_key(t2)
        if b1 and b1 == b2:
            continue
        if (b1 and b1 == match_key(base_name(t2))) or (b2 and b2 == match_key(base_name(t1))):
            continue
        existing_sets.append(frozenset((k1, k2)))
        groups.append([t1, t2])
    return groups


def _name(item: Any, field: str) -> str:
    value = item.get(field) if isinstance(item, dict) else None
    return " ".join(str(value or "").split())


def _name_order(tag: str) -> tuple[str, str]:
    name, _, bracket = tag.partition(" (")
    return match_key(name), bracket.casefold()
