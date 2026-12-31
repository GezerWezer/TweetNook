"""Batches of posts for the tag and audit passes, the results that come back, and where a
run stands.

Workers claim the posts of a batch when it is handed out, in the same transaction as the
pick, so two workers never get the same post. A claim ends when the post's result comes
back, or after ten minutes for a worker that stopped.
"""

from __future__ import annotations

import uuid
from collections.abc import Collection
from typing import Any

from tweetnook.config import XDGPaths
from tweetnook.storage import ArchiveStore
from tweetnook.storage.agent_tagging import AUDIT_PASS, CLAIM_SECONDS, TAG_PASS

from . import backfill, cleanup
from .audit import audit_candidates
from .picker import Order, busy_weeks, pick
from .posts import PostReader
from .results import Result, ResultError, parse_result, warnings
from .vocabulary import Vocabulary, match_key

MAX_BATCH = 5
COMMON_TAGS = 25
NEARBY_TAGS = 20
NEARBY_DAYS = 3
# A first run on more posts than this starts with a sample for the owner to check: enough to
# be worth correcting before the rest, and more than the sample itself.
SAMPLE_ABOVE = 30
# The first run is still at its sample up to this many tagged posts: the 24 or so it asks for,
# the posts they quote, and a worker that took a batch more than it was told to.
SAMPLE_MOST = 40
# What follows a sample's last pass, in place of another pass.
REVIEW = "review"
_DAY = 24 * 3600


class AgentTagging:
    def __init__(self, store: ArchiveStore, paths: XDGPaths):
        self.store = store
        self.paths = paths
        self._vocabulary: Vocabulary | None = None

    @property
    def vocabulary(self) -> Vocabulary:
        if self._vocabulary is None:
            self._vocabulary = Vocabulary.load(self.store)
        return self._vocabulary

    # Handing out posts ----------------------------------------------------------------------

    def tag_batch(self, count: int, order: Order = "default") -> dict[str, Any]:
        count = max(1, min(MAX_BATCH, count))
        batch_id = uuid.uuid4().hex
        with self.store.transaction():
            live = self.store.agent_live_claims(TAG_PASS)
            claimed = {tweet_id for tweet_id, _released in live}
            working = [tweet_id for tweet_id, released in live if not released]
            ids = pick(self.store, count, claimed, busy_weeks(self.store, working), order)
            self.store.agent_claim(TAG_PASS, ids, batch_id)
        left = self.store.agent_untagged_count()
        batch: dict[str, Any] = {"pass": TAG_PASS, "batch_id": batch_id, "left": left}
        if not ids:
            batch.update(posts=[], claimed=len(claimed), claim_minutes=CLAIM_SECONDS // 60)
            if not left:
                batch["next_pass"] = self.next_pass()
            return batch
        batch.update(self._context(ids), posts=PostReader(*self._reader()).views(ids))
        if order == "random":
            # Posts from years apart have no days nearby in common.
            batch["nearby_tags"] = []
        return batch

    def audit_batch(self, count: int) -> dict[str, Any]:
        count = max(1, min(MAX_BATCH, count))
        batch_id = uuid.uuid4().hex
        picked: list[tuple[str, str]] = []
        with self.store.transaction():
            claimed = {tweet_id for tweet_id, _ in self.store.agent_live_claims(AUDIT_PASS)}
            for candidate in audit_candidates(self.store, self.vocabulary, claimed):
                picked.append(candidate)
                if len(picked) >= count:
                    break
            self.store.agent_claim(AUDIT_PASS, [tweet_id for tweet_id, _ in picked], batch_id)
        left = sum(1 for _ in audit_candidates(self.store, self.vocabulary, set()))
        batch: dict[str, Any] = {
            "pass": AUDIT_PASS,
            "batch_id": batch_id,
            "left": left,
            "audited": self.store.agent_audit_count(),
        }
        if not picked:
            batch.update(posts=[], claimed=len(claimed), claim_minutes=CLAIM_SECONDS // 60)
            if not left:
                batch["next_pass"] = self.next_pass(after_audit=True)
            return batch
        ids = [tweet_id for tweet_id, _reason in picked]
        views = PostReader(*self._reader()).views(ids)
        saved = self.store.saved_tags(ids)
        records = self.store.agent_tagging_records(ids)
        for view, (tweet_id, reason) in zip(views, picked, strict=True):
            current = saved.get(tweet_id) or {"tags": [], "description": None}
            record = records.get(tweet_id) or {}
            view["current"] = {
                **current,
                "unsure": record.get("unsure", []),
                "sources": record.get("sources", []),
            }
            view["flagged_because"] = reason
        batch.update(self._context(ids), posts=views)
        return batch

    # Taking results back --------------------------------------------------------------------

    def save_results(
        self,
        posts: list[Any],
        client: str,
        *,
        run: dict[str, str | None] | None = None,
        rules_version: str | None = None,
    ) -> dict[str, Any]:
        """Save each post's result in place of its last one; a post that fails a check is
        reported and the rest are saved. ``run`` has the model and effort they were made with,
        when known."""
        outcome = self._save(posts, client, TAG_PASS, run, rules_version)
        del outcome["saved_ids"]
        if outcome["saved"] and not outcome["problems"]:
            outcome["left"] = self.store.agent_untagged_count()
            # A warning is the agent's to act on first; pointing past it would bury it.
            if not outcome["left"] and not outcome["warnings"]:
                outcome["next_pass"] = self.next_pass()
        return outcome

    def save_audits(
        self,
        posts: list[Any],
        client: str,
        *,
        run: dict[str, str | None] | None = None,
        rules_version: str | None = None,
    ) -> dict[str, Any]:
        """Each audited post is kept as it is (``keep: true``) or saved with a new result."""
        known = self.store.agent_tagging_records([_post_id(item) for item in posts])
        kept: list[str] = []
        rewritten: list[Any] = []
        problems: list[str] = []
        for item in posts:
            tweet_id = _post_id(item)
            if (known.get(tweet_id) or {}).get("state") != "done":
                problems.append(f"Post {tweet_id!r}: not tagged by a tagger, so not audited")
            elif isinstance(item, dict) and item.get("keep"):
                if item.get("tags") or item.get("description"):
                    problems.append(
                        f"Post {tweet_id!r}: pass either keep: true alone or a replacement "
                        "result, not both"
                    )
                else:
                    kept.append(tweet_id)
            else:
                rewritten.append(item)
        with self.store.transaction():
            for tweet_id in kept:
                self.store.agent_mark_audited(tweet_id, changed=False)
            self.store.agent_finish_claims(AUDIT_PASS, kept)
            outcome = self._save(rewritten, client, AUDIT_PASS, run, rules_version)
            for tweet_id in outcome.pop("saved_ids"):
                self.store.agent_mark_audited(tweet_id, changed=True)
        outcome["problems"] = [*problems, *outcome["problems"]]
        outcome["kept"] = len(kept)
        if (kept or outcome["saved"]) and not outcome["problems"]:
            outcome["left"] = sum(1 for _ in audit_candidates(self.store, self.vocabulary, set()))
            if not outcome["left"] and not outcome["warnings"]:
                outcome["next_pass"] = self.next_pass(after_audit=True)
        return outcome

    def add_tags(self, posts: list[Any]) -> dict[str, Any]:
        """Answer backfill suggestions. While some are left the rest of the backfill is what's
        next, so only another pass is named."""
        outcome = backfill.add_tags(self.store, self.vocabulary, posts)
        self._vocabulary = None
        if not outcome["problems"]:
            next_pass = self.next_pass(after_audit=True)
            if next_pass is None or next_pass["pass"] != "backfill":
                outcome["next_pass"] = next_pass
        return outcome

    def apply_cleanup(self, changes: list[Any], client: str) -> dict[str, Any]:
        outcome = cleanup.apply_new(self.store, changes, client)
        self._vocabulary = None
        outcome["next_pass"] = self.next_pass(after_audit=True)
        return outcome

    def _save(
        self,
        posts: list[Any],
        client: str,
        pass_name: str,
        run: dict[str, str | None] | None,
        rules_version: str | None,
    ) -> dict[str, Any]:
        vocabulary = self.vocabulary
        run = run or {}
        results: list[Result] = []
        problems: list[str] = []
        for item in posts:
            try:
                results.append(parse_result(item, vocabulary))
            except ResultError as exc:
                problems.append(str(exc))
        ids = [result.post_id for result in results]
        known = self.store.agent_post_objects(ids)
        quotes = self.store.tagging_quote_targets(ids)
        quoted_tags = self.store.agent_saved_tags(list(quotes.values()))
        saved_ids: list[str] = []
        notes: list[dict[str, Any]] = []
        described: dict[str, str] = {}
        with self.store.transaction():
            for result in results:
                if result.post_id not in known:
                    problems.append(f"unknown post_id {result.post_id!r}")
                    continue
                self.store.save_tagging_result(
                    result.post_id,
                    tags=result.tags,
                    description=result.description,
                    tagger=client or "agent",
                    unsure=result.unsure,
                    sources=result.sources,
                    model=run.get("model"),
                    effort=run.get("effort"),
                    rules_version=rules_version,
                )
                # A new result starts its follow-up passes over.
                self.store.agent_forget_reviews(result.post_id)
                saved_ids.append(result.post_id)
                key = match_key(result.description)
                found = warnings(
                    result,
                    vocabulary,
                    same_description_as=described.get(key) if key else None,
                    quoted_tags=(quoted_tags.get(quotes.get(result.post_id, "")) or {}).get("tags")
                    or [],
                    tool="submit_audit" if pass_name == AUDIT_PASS else "submit",
                )
                if key:
                    described.setdefault(key, result.post_id)
                if found:
                    notes.append({"post_id": result.post_id, "warnings": found})
            self.store.agent_finish_claims(pass_name, saved_ids)
        self._vocabulary = None
        return {
            "saved": len(saved_ids),
            "saved_ids": saved_ids,
            "problems": problems,
            "warnings": notes,
        }

    # Where a run stands ---------------------------------------------------------------------

    def progress(self) -> dict[str, Any]:
        """What the Add-ons page shows. Unlike ``status`` it doesn't look for untagged posts,
        which can take seconds on a large archive that is all tagged."""
        return {
            "tagged": self.store.agent_tagged_count(),
            "claimed": self.store.agent_live_claim_count(TAG_PASS),
            "gemini": self.store.agent_gemini_posts(),
        }

    def status(self) -> dict[str, Any]:
        left = self.store.agent_untagged_count()
        tagged = self.store.agent_tagged_count()
        status = {
            "tagged": tagged,
            "left": left,
            "sample_first": not tagged and left > SAMPLE_ABOVE,
            "claimed": len(self.store.agent_live_claims(TAG_PASS)),
            "audited": self.store.agent_audit_count(),
            "new_tags_since_cleanup": len(cleanup.new_tags(self.store, self.vocabulary)),
        }
        status["next_pass"] = None if left else self.next_pass()
        if not left:
            # Otherwise an archive Gemini tagged looks finished before an agent starts.
            status["kept_from_gemini"] = self.store.agent_gemini_posts()["kept"]
        return status

    def sample(self) -> dict[str, Any]:
        """The posts a first run has tagged so far, newest first, for the owner to check, and
        the pass they still need before that. ``open`` is False once the run is past its
        sample, and for an archive too small to start with one."""
        tagged = self.store.agent_tagged_count()
        # Counting what's left reads the whole archive, so only while the answer depends on it.
        if tagged > SAMPLE_MOST or tagged + self.store.agent_untagged_count() <= SAMPLE_ABOVE:
            return {"open": False, "posts": [], "next_pass": None}
        posts = [
            {"post_id": post["tweet_id"], "unsure": post["unsure"]}
            for post in self.store.agent_tagged_posts()
        ]
        # An audit a stopped worker still holds would keep the sample from the owner for as
        # long as its claim lasts.
        held = {tweet_id for tweet_id, _ in self.store.agent_live_claims(AUDIT_PASS)}
        next_pass = self.next_pass(skip=held) if posts else None
        if next_pass and next_pass["pass"] == REVIEW:
            next_pass = None
        return {"open": True, "posts": posts[::-1], "next_pass": next_pass}

    def _sampling(self) -> bool:
        """Whether a first run is at its sample, with the rest of the archive still to tag."""
        tagged = self.store.agent_tagged_count()
        if not 0 < tagged <= SAMPLE_MOST:
            return False
        left = self.store.agent_untagged_count()
        return left > 0 and tagged + left > SAMPLE_ABOVE

    def next_pass(
        self, *, after_audit: bool = False, skip: Collection[str] = ()
    ) -> dict[str, Any] | None:
        """The follow-up pass worth running once tagging is done: an audit of posts that
        look under-researched (other than ``skip``), a cleanup once enough new tags have piled
        up, or a backfill of tags posts' words name. None when none is. Cleanup comes before
        backfill, which then suggests the names that were kept.

        A first run's sample gets them all before the owner sees it, so they judge the tags a
        finished run would leave: its cleanup doesn't wait for more tags, and once no pass is
        left, what follows is the owner's review."""
        sampling = self._sampling()
        if not after_audit:
            audits = sum(1 for _ in audit_candidates(self.store, self.vocabulary, set(skip)))
            if audits:
                found = {"pass": "audit", "posts": audits}
                return {**found, "sample": True} if sampling else found
        new_tags = len(cleanup.new_tags(self.store, self.vocabulary))
        if new_tags >= (1 if sampling else cleanup.SUGGEST_AFTER_NEW_TAGS):
            found = {"pass": "cleanup", "new_tags": new_tags}
            return {**found, "sample": True} if sampling else found
        found, _cursor = backfill.backfill_page(self.store, self.vocabulary, limit=1)
        if found:
            return {"pass": "backfill"}
        return {"pass": REVIEW} if sampling else None

    # Helpers ---------------------------------------------------------------------------------

    def _reader(self) -> tuple[ArchiveStore, XDGPaths, Vocabulary]:
        return self.store, self.paths, self.vocabulary

    def _context(self, ids: list[str]) -> dict[str, Any]:
        """The archive's themes, which a fresh worker lacks: its most used tags, and those on
        posts saved within a few days of the batch, where a burst of posts on one meme or
        event sits."""
        top = self.vocabulary.tags[:COMMON_TAGS]
        skip = {match_key(tag) for tag, _count in top}
        # Quoted posts pulled in from months earlier would stretch the span to months, and
        # only saved posts have a saved date.
        dates = [ts for ts in self.store.agent_post_weeks(ids).values() if ts is not None]
        nearby: dict[str, list] = {}
        if dates:
            span = (min(dates) - NEARBY_DAYS * _DAY, max(dates) + NEARBY_DAYS * _DAY)
            for tag, count in self.store.agent_tag_counts_between(*span):
                key = match_key(tag)
                if key and key not in skip:
                    nearby.setdefault(key, [tag, 0])[1] += count
        ranked = sorted(nearby.values(), key=lambda entry: -entry[1])[:NEARBY_TAGS]
        return {
            "common_tags": [{"tag": tag, "count": count} for tag, count in top],
            "nearby_tags": [{"tag": tag, "count": count} for tag, count in ranked],
        }


def _post_id(item: Any) -> str:
    return str(item.get("post_id") or "").strip() if isinstance(item, dict) else ""
