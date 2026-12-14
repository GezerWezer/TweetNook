"""The cleanup pass: tidy the tag vocabulary as a whole.

Tagging one post at a time can't see how a name is used across the archive: whether it
comes up again, which of two spellings is established, or that a tag coined late fits
posts tagged before it. A cleanup reads the whole tag table and proposes merges, renames
and drops. Nothing changes until the owner reviews the plan and applies it, in the browser,
so an agent can't approve its own plan. An applied merge or rename leaves an alias, so
later results that use the old spelling save the kept one.
"""

from __future__ import annotations

import re
from collections.abc import Iterable
from typing import Any

from tweetnook.storage import ArchiveStore
from tweetnook.storage.common import tag_key

from .vocabulary import Vocabulary, base_name, match_key

TABLE_PAGE = 300
# A tag on this few posts shows a sample description, so the agent can tell what it means.
SAMPLE_AT_MOST = 2
SAMPLE_CHARS = 120
MAX_GROUPS = 120
MAX_CHANGES = 400
# New tags since the last cleanup that make another worth running.
SUGGEST_AFTER_NEW_TAGS = 100
ACTIONS = ("merge", "rename", "drop")


class PlanError(ValueError):
    pass


def tag_table(store: ArchiveStore, vocabulary: Vocabulary, page: int) -> dict[str, Any]:
    """One page of every tag by name, so spellings of one name sit together."""
    tags = sorted(vocabulary.tags, key=lambda item: _name_order(item[0]))
    pages = max(1, -(-len(tags) // TABLE_PAGE))
    if not 1 <= page <= pages:
        raise PlanError(f"there are {pages} pages")
    reviewed = store.agent_reviewed_tag_keys()
    rows = []
    for tag, count in tags[(page - 1) * TABLE_PAGE : page * TABLE_PAGE]:
        row: dict[str, Any] = {"tag": tag, "count": count}
        # Spellings that differ only in case, spaces or punctuation are one entry here but
        # separate tags in the archive, until a change merges them into one.
        also = sorted(vocabulary.variants[match_key(tag)] - {tag})
        if also:
            row["also"] = also
        # A rare tag a cleanup already kept has been judged; its sample would repeat.
        if count <= SAMPLE_AT_MOST and match_key(tag) not in reviewed:
            sample = " ".join(
                store.agent_sample_description(sorted(vocabulary.variants[match_key(tag)])).split()
            )
            if sample:
                row["sample"] = sample[:SAMPLE_CHARS] + ("…" if len(sample) > SAMPLE_CHARS else "")
        rows.append(row)
    result: dict[str, Any] = {"page": page, "pages": pages, "total": len(tags), "tags": rows}
    if page == 1:
        counts = dict(vocabulary.tags)
        result["likely_same"] = [
            [{"tag": tag, "count": counts[tag]} for tag in group]
            for group in likely_same(tag for tag, _count in tags)
        ]
    return result


def likely_same(tags: Iterable[str]) -> list[list[str]]:
    """Groups of tags that may name one thing: one name under different brackets, or an
    acronym beside the name it abbreviates. Hints only; the agent decides."""
    by_name: dict[str, list[str]] = {}
    by_initials: dict[str, list[str]] = {}
    tags = list(tags)
    for tag in tags:
        name = base_name(tag)
        by_name.setdefault(match_key(name), []).append(tag)
        name_words = re.findall(r"[^\W_]+", name)
        if len(name_words) >= 2:
            by_initials.setdefault("".join(w[0] for w in name_words).casefold(), []).append(tag)
    groups = [group for group in by_name.values() if len(group) > 1]
    for tag in tags:
        name = base_name(tag)
        if name.isupper() and 2 <= len(name) <= 6 and name.casefold() in by_initials:
            groups.append([tag, *by_initials[name.casefold()]])
    return groups[:MAX_GROUPS]


def propose(
    store: ArchiveStore, vocabulary: Vocabulary, changes: list[Any], client: str
) -> dict[str, Any]:
    """Save a plan for the owner to review. An empty plan records that the vocabulary
    needs nothing, so the tags seen count as reviewed."""
    if not changes:
        with store.transaction():
            plan_id = store.agent_save_plan([], client, state="applied")
            store.agent_mark_tags_reviewed([match_key(tag) for tag, _ in vocabulary.tags], plan_id)
        return {"id": plan_id, "merge": 0, "rename": 0, "drop": 0, "problems": []}
    valid: list[dict[str, str]] = []
    problems: list[str] = []
    for number, item in enumerate(changes[:MAX_CHANGES], start=1):
        try:
            valid.append(_change(item, vocabulary))
        except PlanError as exc:
            problems.append(f"Change {number}: {exc}")
    if len(changes) > MAX_CHANGES:
        problems.append(f"Only the first {MAX_CHANGES} changes were read.")
    if not valid:
        raise PlanError("no valid changes:\n" + "\n".join(problems))
    with store.transaction():
        plan_id = store.agent_save_plan(valid, client)
    counts = {action: sum(change["action"] == action for change in valid) for action in ACTIONS}
    return {"id": plan_id, **counts, "problems": problems}


def plans(store: ArchiveStore, vocabulary: Vocabulary) -> list[dict[str, Any]]:
    """Plans newest first; a pending plan's changes show how many posts each touches now."""
    found = store.agent_plans()
    for plan in found:
        if plan["state"] != "pending":
            continue
        for change in plan["changes"]:
            variants = vocabulary.variants.get(match_key(change["tag"]), set())
            if change["into"] and match_key(change["into"]) == match_key(change["tag"]):
                # Only posts spelling it another way change.
                variants = {v for v in variants if tag_key(v) != tag_key(change["into"])}
            change["posts"] = store.agent_posts_with_tags(sorted(variants))
    return found


def apply(store: ArchiveStore, vocabulary: Vocabulary, plan_id: int, skip: set[int]) -> list[str]:
    """Apply a pending plan, leaving out the changes numbered in ``skip``; returns what each
    change did. One transaction: a failure leaves the tags and the plan as they were."""
    [plan] = store.agent_plans(plan_id) or [None]
    if plan is None:
        raise LookupError(f"no plan {plan_id}")
    if plan["state"] != "pending":
        raise PlanError(f"plan {plan_id} is already {plan['state']}")
    # Spellings as the plan's earlier changes leave them, so a later change sees the result.
    variants = {key: set(spellings) for key, spellings in vocabulary.variants.items()}
    kept = {match_key(tag): tag for tag, _count in vocabulary.tags}
    aliases = store.agent_alias_plans()
    done: list[str] = []
    with store.transaction():
        for number, change in enumerate(plan["changes"], start=1):
            if number in skip:
                done.append(f"{number}. skipped by the owner")
                continue
            old_key = match_key(change["tag"])
            spellings = sorted(variants.pop(old_key, ()))
            kept.pop(old_key, None)
            if not spellings:
                done.append(f"{number}. skipped: {change['tag']} is no longer a tag")
                continue
            if change["action"] == "drop":
                for spelling in spellings:
                    store.delete_global_tag(spelling)
                _retarget(aliases, old_key, None, plan_id)
                done.append(f"{number}. dropped {change['tag']}")
                continue
            new_key = match_key(change["into"])
            if new_key == old_key:
                # One spelling of a tag chosen over the others: the one the change names.
                into = next(
                    (s for s in spellings if tag_key(s) == tag_key(change["into"])),
                    change["into"],
                )
                kept[new_key] = into
            else:
                # A merge into an existing tag keeps its most used spelling.
                into = kept.setdefault(new_key, change["into"])
            store.merge_global_tags(into, spellings)
            variants.setdefault(new_key, set()).add(into)
            _retarget(aliases, old_key, into, plan_id)
            done.append(f"{number}. {change['action']}d {change['tag']} into {into}")
        store.agent_replace_aliases(aliases)
        store.agent_mark_tags_reviewed(list(kept), plan_id)
        if not store.agent_decide_plan(plan_id, "applied", done):
            raise PlanError(f"plan {plan_id} was decided meanwhile")
    return done


def dismiss(store: ArchiveStore, vocabulary: Vocabulary, plan_id: int) -> None:
    """Set a plan aside unapplied. Its tags count as reviewed: the owner has seen a
    cleanup of them, and the next one waits for new tags."""
    with store.transaction():
        if not store.agent_decide_plan(plan_id, "dismissed", None):
            if not store.agent_plans(plan_id):
                raise LookupError(f"no plan {plan_id}")
            raise PlanError(f"plan {plan_id} is already decided")
        store.agent_mark_tags_reviewed([match_key(tag) for tag, _ in vocabulary.tags], plan_id)


def new_tags_since_cleanup(store: ArchiveStore, vocabulary: Vocabulary) -> int:
    reviewed = store.agent_reviewed_tag_keys()
    return sum(1 for tag, _count in vocabulary.tags if match_key(tag) not in reviewed)


def has_pending_plan(store: ArchiveStore) -> int | None:
    pending = [plan["id"] for plan in store.agent_plans() if plan["state"] == "pending"]
    return pending[0] if pending else None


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


def _change(item: Any, vocabulary: Vocabulary) -> dict[str, str]:
    if not isinstance(item, dict):
        raise PlanError("each change is an object with action, tag, into and why")
    action = str(item.get("action") or "").strip().casefold()
    tag = " ".join(str(item.get("tag") or "").split())
    into = " ".join(str(item.get("into") or "").split())
    why = " ".join(str(item.get("why") or "").split())[:200]
    if action not in ACTIONS:
        raise PlanError(f"action must be one of {', '.join(ACTIONS)}")
    if not vocabulary.exists(tag):
        raise PlanError(f"{tag!r} is not an existing tag")
    if action == "drop":
        return {"action": action, "tag": tag, "into": "", "why": why}
    # Spellings of one entry that differ in the archive can be merged into one.
    if not into or tag_key(into) == tag_key(tag):
        raise PlanError(f"{action} needs an into that differs from the tag")
    if action == "merge" and not vocabulary.exists(into):
        raise PlanError(f"{into!r} is not an existing tag; use rename")
    return {"action": action, "tag": tag, "into": into, "why": why}


def _name_order(tag: str) -> tuple[str, str]:
    name, _, bracket = tag.partition(" (")
    return match_key(name), bracket.casefold()
