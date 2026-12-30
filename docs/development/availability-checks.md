# Availability checks

`enrichment/check.py` checks public availability through FxTwitter, then runs bounded authenticated lookups for unavailable posts that are due. `enrichment/resurrection.py` owns the reason-aware X retry policy. The web presentation reads durable availability state alongside the last saved content.

## Public lookups

`client/fxtwitter.py` builds a cookie-free HTTP client against `fxtwitter.base_url`, and `core/fxtwitter_payloads.py` normalizes successful responses into the common graph shape, including nested quotes and Community Note information. Preserve the FxTwitter payload as source evidence and assign it the FxTwitter source rank.

FxTwitter's `/2/status` answers "unavailable", without a cause, for many posts that are still up, and can change its answer minutes later. `fetch_fx_status` asks `/2/thread` about the same post before accepting that answer, for checks and imports alike. A failed second lookup is reported as a failure, so the post stays due instead of being marked missing.

An authenticated X capture outranks FxTwitter; FxTwitter can fill an archive placeholder. Availability observations and richer canonical content are separate, so a successful public check needn't replace an already complete X body. Disabling FxTwitter disables `check`; authenticated restoration can then remain part of sync.

## Check scope

The job visits saved memberships and eligible unavailable objects on each run, except posts whose loss is final (below), then a rolling share of context when `check.context_enabled` is true. Saved posts' embedded quotes are processed either way and count toward checked context, so context selection happens after the saved pass. Batch size is approximately the context count times the cadence interval (1/7/31 days), divided by `check.context_days`, bounded by the available context. Deduplicate IDs across scopes.

Context checks are off by default, with a 60-day target cycle when enabled. The authenticated detail budget is 200. `--skip-saves`, `--skip-context`, `--skip-unavailable`, and `--detail-budget` change one invocation. These scope switches apply to public checks. Authenticated restoration runs separately against due unavailable posts; a zero detail budget disables it without disabling public checks.

## Results

Public lookups distinguish available, not found, protected, explicit tombstone, and transport/error outcomes. A generic 404 needs repeated evidence before an available post is marked unavailable, and it doesn't say why the post is gone. The run also watches for a broad 404 outage; a broken provider response must not mark an entire archive missing.

A protected response for an available post is counted and changes nothing: the check doesn't confirm it with the login, because authenticated lookups only retry unavailable posts. Transport failures remain failures. Record `suspect`/to-recheck states when evidence is insufficient, and keep detailed counters tied to the final outcome after provisional 404s settle.

### Why a post is a 404

X answers a deleted post and a post from a closed account the same way: an empty TweetDetail result, with a bare 404 from FxTwitter. Both are `unavailable_unknown` until something explains them. After a second 404 in a row, the check looks up the post's author through `/2/profile/id:{author_id}`, once per account, at the end of the run:

| Author's account | Recorded reason |
| --- | --- |
| Public | `deleted_by_author`, which is final |
| Suspended | `suspended_account` |
| Not found | `account_missing`, with its 90 days starting now |
| Private, or no clear answer | Unchanged |

A post saved only as an ID has no known author, so it stays unknown. The answers count only when the run read at least one post and FxTwitter also finds that post's author: that shows its post and account lookups are both working. A broad 404 outage discards them too. Look accounts up by ID only, because FxTwitter can answer 404 for the username of an account it finds by ID.

A saved reply to the post isn't better evidence. Its thread calls the parent "deleted" in both cases, so it can't tell a deleted post from a closed account that may return.

## Availability state

`terminal_unavailable` has a reason and retry policy; it doesn't mean every reason is permanent. Available results can turn a sparse object into `done` or a formerly unavailable object into `resurrected`. The graph and memberships remain consistent across those transitions.

`web/availability.py` shows saved text, media, and Articles with a missing marker for every unavailable reason, including author/archive deletion. Load separate media and Article records before deciding whether a saved copy exists. Use a placeholder only when there is no saved content; a relation-only target with no saved copy can be `not_archived`. Don't infer authoritative state from display text when durable object state exists.

For unavailable posts, saved canonical content takes precedence over stale embedded tombstones. Retain an embedded body when the canonical row has no saved body. These rules apply to quoted and reposted targets as well as the focal post.

`is:missing` selects objects in `terminal_unavailable`; `is:resurrected` selects restored objects. Keep those search semantics and web annotations in agreement.

## Authenticated retries

| Reason | Normal retry interval |
| --- | --- |
| `protected_account` | 7 days |
| `suspended_account` | 30 days |
| `account_missing` | 90 days, once; final if still missing then |
| `withheld` | 90 days |
| `not_found` | 180 days |
| `unavailable_unknown` | 7, 30, 90, then 180 days |
| `archive_deleted`, `deleted_by_author` | No automatic restoration retry |

X deletes a deactivated account after 30 days, so an account still missing at its 90-day retry won't return. `account_gone_for_good` measures the 90 days since the account was last seen missing, because a restored post by the same author can bring a retry forward. Final posts have `enrichment_retry_eligible = 0`: neither the public check nor the login looks them up again, though a post quoting one can still restore it.

A transport failure on an already unavailable post retries one hour later and keeps its reason and retry count, however many times it repeats, so an outage can't push a post further along its schedule. First-time enrichment of a post escalates through 1, 6, 24, then 72 hours. Account probes can prioritize related unavailable posts when evidence suggests an account returned; all work stays within bounded policy. These intervals are local retry choices, not claims about X retention.

## History

Store timestamped checks and observed Community Note changes. A first note check compares against the previously saved note, which lets removed/replaced notes be recorded. History endpoints expose observations, not a reconstructed complete edit history.

See [testing](testing.md) for the availability and history suites.
