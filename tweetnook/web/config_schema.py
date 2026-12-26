"""How the Settings > Advanced page presents config.toml."""

from __future__ import annotations

from typing import Any

from tweetnook.config import AgentTaggingConfig, OcrConfig, ReplayConfig, TaggingConfig


def get_config_ui_schema() -> dict[str, Any]:
    """Describe how the Settings > Advanced page presents config.toml.

    ``groups`` are the page's sections in order, and ``infos`` the text behind an info symbol.
    A field added later still renders from its value type, under its config.toml section, until
    it is grouped and labelled here. ``blacklist`` holds the fields other pages edit, or that
    no page does.
    """
    return {
        "blacklist": [
            "auth.auth_token",
            "auth.ct0",
            "auth.user_id",
            "web.password_hash",
            "web.app_password",
            "web.read_only_app_password",
            # Settings > Access edits the address, beside the passwords.
            "web.host",
            "web.port",
            # Settings > Sync edits what syncs, and when syncs and checks run.
            "sync.collections",
            "schedule.enabled",
            "schedule.cadence",
            "schedule.every_hours",
            "schedule.time",
            "schedule.randomize_time",
            "schedule.random_offset_min_hours",
            "schedule.random_offset_max_hours",
            "schedule.weekday",
            "schedule.day_of_month",
            "schedule.timezone",
            "check.enabled",
            "check.cadence",
            "check.time",
            "check.weekday",
            "check.day_of_month",
            "activity.max_runs",
            "activity.retention_days",
            *[f"tagging.{field}" for field in TaggingConfig.model_fields],
            *[f"replay.{field}" for field in ReplayConfig.model_fields],
            # Settings > Add-ons > Agent tagging edits the preferences.
            *[f"agent_tagging.{field}" for field in AgentTaggingConfig.model_fields],
            # Settings > Add-ons > OCR chooses the model, and downloads it first.
            *[f"ocr.{field}" for field in OcrConfig.model_fields],
        ],
        "groups": [
            {
                "title": "Speed",
                "fields": ["sync.page_delay", "sync.detail_delay", "sync.timeout"],
            },
            {
                "title": "When X limits requests",
                "fields": [
                    "sync.max_retries",
                    "sync.backoff_base",
                    "sync.detail_max_retries",
                    "sync.detail_backoff_base",
                    "sync.cooldown_threshold",
                    "sync.cooldown_duration",
                ],
            },
            {
                "title": "Linked posts",
                "fields": [
                    "sync.max_linked_depth",
                    "sync.reply_linked_depth",
                    "sync.reply_linked_limit",
                ],
            },
            {
                "title": "Checks",
                "fields": ["check.context_enabled", "check.context_days", "check.detail_budget"],
            },
            {
                "title": "FxEmbed",
                "fields": [
                    "fxtwitter.enabled",
                    "fxtwitter.base_url",
                    "fxtwitter.concurrency",
                    "fxtwitter.timeout",
                ],
            },
            {
                "title": "Avatars",
                "fields": [
                    "web.fetch_avatars",
                    "web.avatar_cache_limit_enabled",
                    "web.avatar_cache_limit_mb",
                ],
            },
            {
                "title": "Database",
                "fields": [
                    "web.analytics_refresh_time",
                    "database.cache_size_kb",
                    "database.mmap_size_bytes",
                ],
            },
            {"title": "Developer", "fields": ["web.dev_replay_source"]},
        ],
        "infos": {
            "Speed": (
                "How fast TweetNook asks X for tweets. Too fast, and X refuses requests for a "
                "while."
            ),
            "When X limits requests": (
                "X refuses requests for a while after too many. These set how often to try "
                "again, and when to take a longer break."
            ),
            "Linked posts": (
                "Posts that your saved tweets quote or link to, and the posts those link to. "
                "One hop is one link away."
            ),
            "Checks": (
                "For the check on the Sync page. Your X login is used only to confirm missing "
                "tweets."
            ),
            "FxEmbed": (
                "A public service, also called FxTwitter, that looks up tweets without your X "
                "login. Checks need it."
            ),
            "Database": "How much memory the database can use to read faster.",
            "web.avatar_cache_limit_enabled": (
                "Removes the least used avatars each week. Avatars of saved tweets are kept."
            ),
            "web.dev_replay_source": (
                "For developing TweetNook. A test install reads this archive's saved X "
                "responses instead of contacting X."
            ),
        },
        "units": {
            "web.avatar_cache_limit_mb": "MiB",
            "sync.page_delay": "sec",
            "sync.detail_delay": "sec",
            "sync.max_retries": "tries",
            "sync.detail_max_retries": "tries",
            "sync.timeout": "sec",
            "sync.backoff_base": "sec",
            "sync.detail_backoff_base": "sec",
            "sync.cooldown_threshold": "errors",
            "sync.cooldown_duration": "sec",
            "sync.max_linked_depth": "hops",
            "sync.reply_linked_limit": "posts",
            "check.context_days": "days",
            "check.detail_budget": "per check",
            "fxtwitter.timeout": "sec",
            "database.cache_size_kb": "MiB",
            "database.mmap_size_bytes": "MiB",
        },
        # How many of the stored unit make one of the unit shown.
        "scales": {"database.cache_size_kb": 1024, "database.mmap_size_bytes": 1024 * 1024},
        "controls": {
            "web.analytics_refresh_time": "time",
            "sync.reply_linked_depth": "switch",
        },
        "requires": {
            "web.avatar_cache_limit_enabled": ["web.fetch_avatars"],
            "check.context_enabled": ["fxtwitter.enabled"],
            "check.detail_budget": ["fxtwitter.enabled"],
        },
        "visible_when": {
            "sync.reply_linked_limit": ["sync.reply_linked_depth"],
            "check.context_days": ["fxtwitter.enabled", "check.context_enabled"],
            "fxtwitter.base_url": ["fxtwitter.enabled"],
            "fxtwitter.concurrency": ["fxtwitter.enabled"],
            "fxtwitter.timeout": ["fxtwitter.enabled"],
            "web.avatar_cache_limit_mb": ["web.fetch_avatars", "web.avatar_cache_limit_enabled"],
        },
        "number_constraints": {
            "sync.reply_linked_limit": {"min": 1, "step": 1},
            "check.context_days": {"min": 1, "max": 365, "step": 1},
        },
        "labels": {
            "sync.page_delay": "Wait between pages",
            "sync.detail_delay": "Wait between tweets",
            "sync.timeout": "Give up on a request after",
            "sync.max_retries": "Retries for a page",
            "sync.backoff_base": "Wait before retrying a page",
            "sync.detail_max_retries": "Retries for a tweet",
            "sync.detail_backoff_base": "Wait before retrying a tweet",
            "sync.cooldown_threshold": "Pause everything after",
            "sync.cooldown_duration": "Pause for",
            "sync.max_linked_depth": "Follow quotes and links",
            "sync.reply_linked_depth": "Follow links in other people's replies",
            "sync.reply_linked_limit": "Reply links per sync",
            "check.context_enabled": "Check quotes and threads too",
            "check.context_days": "Check each one every",
            "check.detail_budget": "Lookups with your X login",
            "fxtwitter.enabled": "Use FxEmbed",
            "fxtwitter.base_url": "Address",
            "fxtwitter.concurrency": "Lookups at once",
            "fxtwitter.timeout": "Give up on a lookup after",
            "web.fetch_avatars": "Download missing avatars",
            "web.avatar_cache_limit_enabled": "Limit the avatar cache",
            "web.avatar_cache_limit_mb": "Cache limit",
            "web.analytics_refresh_time": "Rebuild Analytics at",
            "web.dev_replay_source": "Let a test install replay this archive",
            "database.cache_size_kb": "Page cache",
            "database.mmap_size_bytes": "Memory-mapped reads",
        },
        # Only where the row would be misread without it.
        "descriptions": {
            "sync.backoff_base": "Doubles each time.",
            "sync.detail_backoff_base": "Doubles each time.",
            "sync.max_linked_depth": "0 turns this off.",
            "check.detail_budget": "0 turns this off.",
            "web.dev_replay_source": "Needs a web password.",
        },
    }
