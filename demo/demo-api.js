/* TweetNook's static demo backend. All mutable state lives in this page session. */
(function installTweetNookDemo(global) {
    'use strict';

    const nativeFetch = typeof global.fetch === 'function' ? global.fetch.bind(global) : null;
    const {parseQuery, searchableText, matchesQuery, search} = global.TweetNookDemoSearch;
    function clone(value) {
        return JSON.parse(JSON.stringify(value));
    }

    function jsonResponse(value, status = 200) {
        return new Response(JSON.stringify(value), {
            status,
            headers: {'Content-Type': 'application/json; charset=utf-8'},
        });
    }

    // Lists page by cursor. The demo's cursor is the next item's index; the server's is
    // opaque too, so the app never reads it.
    function cursorPage(items, params, defaultLimit, maxLimit) {
        const limit = Math.min(maxLimit, Math.max(1, Number(params.get('limit')) || defaultLimit));
        const from = Math.max(0, Number(params.get('cursor')) || 0);
        const more = items.length > from + limit;
        return {page: items.slice(from, from + limit), next_cursor: more ? String(from + limit) : null};
    }

    function textResponse(text, headers = {}) {
        return new Response(text, {status: 200, headers: {'Content-Type': 'text/plain; charset=utf-8', ...headers}});
    }

    // The server's error shape (tweetnook/web/errors.py), with the code it gives each status.
    const ERROR_CODES = {400: 'bad_request', 404: 'not_found', 409: 'conflict', 422: 'invalid_request', 503: 'unavailable'};
    function errorResponse(message, status = 400, code = null) {
        return jsonResponse({detail: {code: code || ERROR_CODES[status] || 'error', message}}, status);
    }

    function fixtureDate(value) {
        const timestamp = Date.parse(value);
        return Number.isFinite(timestamp) ? timestamp / 1000 : null;
    }

    function authorRaw(author) {
        return {
            is_blue_verified: Boolean(author.verified),
            legacy: {
                verified: Boolean(author.verified),
                name: author.display_name,
                screen_name: author.username,
                description: author.description || '',
                followers_count: author.followers_count || 0,
                friends_count: author.following_count || 0,
            },
            rest_id: author.id,
        };
    }

    function cardRaw(card, cardName) {
        if (!card || !cardName) return null;
        return {
            name: cardName,
            binding_values: {
                title: {string_value: card.title},
                description: {string_value: card.description},
                vanity_url: {string_value: card.vanity_url},
                card_url: {string_value: card.card_url},
            },
        };
    }

    // The server derives a post's display fields from X's payload (tweetnook/web/post_model.py).
    // The demo derives them by the same rules from the GraphQL-shaped payload hydrate builds,
    // which has no flat v1.1 posts, note tweets or captured card pictures.
    const ENTITY_CHARACTERS = {amp: '&', lt: '<', gt: '>', quot: '"', apos: "'"};

    // X's range counts code points; the offsets returned are for slicing a JavaScript string.
    function displayRange(legacy) {
        const text = legacy.full_text;
        const range = legacy.display_text_range;
        const valid = Array.isArray(range) && range.length === 2
            && Number.isInteger(range[0]) && Number.isInteger(range[1])
            && range[0] >= 0 && range[1] >= range[0]
            && typeof text === 'string';
        if (!valid) return null;
        const characters = Array.from(text);
        if (range[1] > characters.length) return null;
        return range.map(count => characters.slice(0, count).join('').length);
    }

    function replyRecipients(legacy, isReply, range) {
        const recipients = [];
        const seen = new Set();
        const add = name => {
            if (typeof name !== 'string' || !name || seen.has(name.toLowerCase())) return;
            seen.add(name.toLowerCase());
            recipients.push(name);
        };
        const text = legacy.full_text;
        if (isReply && range && range[0] > 0) {
            for (const match of text.slice(0, range[0]).matchAll(/@(\w+)/g)) add(match[1]);
        } else if (isReply && !range && typeof text === 'string') {
            const leading = /^(@\w+\s+)+/.exec(text);
            for (const match of leading?.[0].matchAll(/@(\w+)/g) || []) add(match[1]);
        }
        add(legacy.in_reply_to_screen_name);
        return recipients;
    }

    function postCard(raw) {
        const binding = raw.card?.binding_values;
        const name = raw.card?.name;
        if (!binding || (name !== 'summary' && name !== 'summary_large_image')) return null;
        const title = binding.title?.string_value || null;
        const description = binding.description?.string_value || null;
        if (!title && !description) return null;
        const link = binding.card_url?.string_value;
        const entity = raw.legacy.entities.urls.find(item => item.url === link && item.expanded_url);
        return {
            type: name, title, description, domain: binding.vanity_url?.string_value || null,
            url: entity?.expanded_url || link || null, image: null,
        };
    }

    function postFields(tweet, raw, noteHistory) {
        const legacy = raw.legacy;
        const range = displayRange(legacy);
        const isReply = Boolean(legacy.in_reply_to_screen_name || legacy.in_reply_to_status_id_str);
        let source = tweet.text || legacy.full_text || '';
        if (isReply && range) {
            if (range[0] > 0 && source.startsWith(legacy.full_text.slice(0, range[0]))) source = source.slice(range[0]);
        } else if (isReply) {
            source = source.replace(/^(@\w+\s+)+/, '');
        }
        const attachments = new Set([
            ...legacy.entities.media.map(media => media.url),
            legacy.quoted_status_permalink?.url,
        ].filter(Boolean));
        const visibleBody = body => {
            let text = body.trimEnd();
            for (let tail; attachments.size && (tail = /(?:^|\s)(\S+)$/u.exec(text)) && attachments.has(tail[1]);) {
                text = text.slice(0, tail.index).trimEnd();
            }
            return text.replace(/&(amp|lt|gt|quot|apos);/g, (_, entity) => ENTITY_CHARACTERS[entity]);
        };
        const text = visibleBody(source);
        const short = range ? visibleBody(legacy.full_text.slice(isReply ? range[0] : 0, range[1])) : '';
        let preview = null;
        if (short && short.length < text.length && legacy.full_text !== source && text.startsWith(short)) {
            preview = short;
        } else if (text.length > 280) {
            const prefix = text.slice(0, 280).replace(/[\uD800-\uDBFF]$/u, '');
            const lastSpace = prefix.search(/\s+\S*$/u);
            preview = lastSpace > 200 ? prefix.slice(0, lastSpace) : prefix.trimEnd();
        }
        const links = new Map();
        for (const entity of legacy.entities.urls) {
            if (!entity.url) continue;
            links.set(entity.url, {
                url: entity.url,
                expanded_url: entity.expanded_url || entity.url,
                display_url: entity.display_url || entity.expanded_url || entity.url,
            });
        }
        const note = raw.birdwatch_pivot?.subtitle?.text;
        const replyId = legacy.in_reply_to_status_id_str || null;
        const replyName = legacy.in_reply_to_screen_name || null;
        return {
            text,
            links: [...links.values()],
            reply_to: replyRecipients(legacy, isReply, range),
            in_reply_to: replyId || replyName ? {tweet_id: replyId, username: replyName} : null,
            metrics: {
                replies: legacy.reply_count, reposts: legacy.retweet_count, quotes: legacy.quote_count,
                likes: legacy.favorite_count, bookmarks: legacy.bookmark_count, views: Number(raw.views.count),
            },
            card: postCard(raw),
            note: note ? {text: note, links: [], proposed: false} : null,
            availability: null,
            placeholder: false,
            display: {
                text_preview: preview,
                long_text: source.length > 280,
                has_attachment: Boolean(tweet.media.length || tweet.quoted_tweet?.media?.length || tweet.quoted_tweet
                    || raw.card || legacy.quoted_status_permalink || legacy.entities.media.length),
                expandable: null,
                text_missing: Boolean(tweet.tweet_id) && !tweet.media.length && !tweet.article
                    && !legacy.entities.media.length && !String(tweet.text || legacy.full_text || '').trim(),
                note_history: noteHistory,
            },
        };
    }

    // Collection types as the API names them.
    const COLLECTION_NAMES = {like: 'likes', bookmark: 'bookmarks', tweet: 'tweets'};

    // ISO 8601 UTC to the second, as the server sends post dates.
    function isoDate(value) {
        const timestamp = Date.parse(value);
        return Number.isFinite(timestamp) ? new Date(timestamp).toISOString().replace(/\.\d{3}Z$/, 'Z') : value;
    }

    function createStore(fixture, options = {}) {
        const state = clone(fixture);
        const authors = new Map(state.authors.map(author => [String(author.id), author]));
        const sourceTweets = new Map(state.tweets.map(tweet => [String(tweet.tweet_id), tweet]));
        const nowSeconds = typeof options.now === 'function'
            ? options.now
            : () => Date.now() / 1000;
        const runtime = {
            jobSpecs: clone(options.config?.jobs || []),
            schedule: {
                enabled: true,
                cadence: 'daily',
                every_hours: 6,
                time: '03:00',
                randomize_time: true,
                random_offset_min_hours: 0,
                random_offset_max_hours: 2,
                weekday: 0,
                day_of_month: 1,
                timezone: 'local',
            },
            automatedTagging: {
                enabled: false,
                api_key: 'demo-only',
                api_mode: 'paid',
                model: fixture.demo_metadata?.tagging?.model || 'gemini-3.6-flash',
                thinking_level: 'low',
                google_search: true,
                free_batch_size: 6,
                free_rpm: 10,
                free_rpd: 20,
                processing_tier: 'standard',
                daily_spend_limit_usd: null,
                unlimited_spend: false,
                search_safety_reserve: 100,
                tagging_context: ['local archives', 'software'],
                additional_instructions: null,
                max_media_size_mb: 100,
            },
            // Configuration page: the server's schema and defaults (demo/config.json), saved in this session.
            config: options.config ? {
                schema: clone(options.config.schema),
                defaults: clone(options.config.defaults),
                values: clone(options.config.defaults),
                explicit: [],
            } : null,
            notices: [
                {
                    id: 'demo-activity-replay',
                    severity: 'info',
                    action: 'schedule',
                    dismissed: false,
                    created_at: state.generated_at,
                    title: 'Demo activity replay',
                    message: 'Sync and activity history replay this local demo archive. No Twitter/X or model requests are sent.',
                },
            ],
        };

        // Quotes attach two levels deep: a quote and its own quote, as X nests them.
        function hydrate(source, quoteLevels = 2) {
            if (!source) return null;
            const author = authors.get(String(source.author_id));
            const engagement = source.engagement || {};
            const raw = {
                rest_id: String(source.tweet_id),
                source: source.source || 'Twitter Web App',
                core: {user_results: {result: authorRaw(author)}},
                legacy: {
                    full_text: source.text,
                    ...(Array.isArray(source.display_text_range)
                        ? {display_text_range: clone(source.display_text_range)} : {}),
                    created_at: source.created_at,
                    conversation_id_str: source.conversation_id,
                    in_reply_to_status_id_str: source.reply_to_id,
                    in_reply_to_screen_name: source.reply_to_username,
                    retweeted_status_id_str: source.retweeted_tweet_id || null,
                    quoted_status_id_str: source.quoted_tweet_id,
                    is_quote_status: Boolean(source.quoted_tweet_id),
                    quoted_status_permalink: source.quote_short_url ? {url: source.quote_short_url} : undefined,
                    reply_count: engagement.replies || 0,
                    retweet_count: engagement.retweets || 0,
                    quote_count: source.quoted_tweet_id ? 1 : 0,
                    favorite_count: engagement.likes || 0,
                    bookmark_count: engagement.bookmarks || 0,
                    entities: {
                        media: (source.media_short_urls || []).map(url => ({url})),
                        hashtags: (source.hashtags || []).map(text => ({text})),
                        user_mentions: (source.mentions || []).map(screen_name => ({screen_name})),
                        urls: (source.urls || []).map(url => ({
                            url: url.short_url || url.url || url.expanded_url,
                            expanded_url: url.expanded_url,
                            display_url: url.display_url,
                        })),
                    },
                },
                views: {count: engagement.views || 0},
                card: cardRaw(source.card, source.card_name),
            };
            if (source.community_note) {
                raw.birdwatch_pivot = {
                    subtitle: {
                        text: String(source.community_note),
                        entities: [],
                    },
                };
            }
            const tweet = {
                tweet_id: String(source.tweet_id),
                text: source.text,
                author: {
                    id: author.id,
                    username: author.username,
                    display_name: author.display_name,
                    ...(author.description ? {description: author.description} : {}),
                    ...(author.followers_count ? {followers_count: author.followers_count} : {}),
                    ...(author.following_count ? {following_count: author.following_count} : {}),
                },
                created_at: isoDate(source.created_at),
                synced_at: source.synced_at,
                collections: source.collections.map(type => ({
                    name: COLLECTION_NAMES[type], added_at: isoDate(source.created_at),
                    synced_at: source.synced_at, folder_id: null,
                })),
                media: clone(source.media || []),
                urls: clone(source.urls || []),
                article: clone(source.article || null),
                tags: source.tags?.length || source.description
                    ? {tags: [...(source.tags || [])], description: source.description || ''}
                    : null,
                hidden: Boolean(source.hidden),
                uncaptured: Boolean(source.uncaptured),
                enrichment_state: source.enrichment_state || null,
                _demo: {
                    // Demo search filters read the payload a server would have saved.
                    raw,
                    collections: [...source.collections],
                    sort_index: String(source.liked_order || source.tweet_id),
                    liked_order: source.liked_order,
                    note_tweet_text: source.note_tweet_text || null,
                    card_name: source.card_name || null,
                    verified: Boolean(author.verified),
                    engagement: clone(engagement),
                    hashtags: [...(source.hashtags || [])],
                    mentions: [...(source.mentions || [])],
                },
            };
            tweet.quoted_tweet = quoteLevels > 0 && source.quoted_tweet_id
                ? hydrate(sourceTweets.get(String(source.quoted_tweet_id)), quoteLevels - 1)
                : null;
            tweet.retweeted_tweet = null;
            Object.assign(tweet, postFields(tweet, raw, Boolean(source.note_history)));
            return tweet;
        }

        function currentTweets() {
            return state.tweets.map(tweet => hydrate(tweet));
        }

        function findSource(tweetId) {
            return sourceTweets.get(String(tweetId));
        }

        function tagCounts(query = '') {
            const fragments = query.toLowerCase().split(/\s+/).filter(Boolean);
            const counts = new Map();
            for (const tweet of state.tweets) {
                for (const tag of tweet.tags || []) {
                    const existing = [...counts.keys()].find(value => value.toLowerCase() === tag.toLowerCase()) || tag;
                    counts.set(existing, (counts.get(existing) || 0) + 1);
                }
            }
            return [...counts.entries()]
                .filter(([tag]) => fragments.every(fragment => tag.toLowerCase().includes(fragment)))
                .map(([tag, count]) => ({tag, count}))
                .sort((left, right) => right.count - left.count || left.tag.localeCompare(right.tag));
        }

        const jobsReplay = global.TweetNookDemoJobs.createReplay({
            now: nowSeconds,
            specs: runtime.jobSpecs.length ? runtime.jobSpecs : [
                {key: 'sync', command: 'tweetnook sync', scheduled: true},
                {key: 'check', command: 'tweetnook check', scheduled: true},
            ],
            schedule: scheduleStatus,
            seedLastActivity: options.seedLastActivity,
        });
        const replayResponse = (result, successStatus = 200) => result.error
            ? errorResponse(result.error, result.status, result.code)
            : jsonResponse(result, successStatus);

        const WEEKDAY_PLURALS = ['Mondays', 'Tuesdays', 'Wednesdays', 'Thursdays', 'Fridays', 'Saturdays', 'Sundays'];
        function ordinal(n) {
            const suffix = ['th', 'st', 'nd', 'rd'], v = n % 100;
            return n + (suffix[(v - 20) % 10] || suffix[v] || suffix[0]);
        }
        // Same wording as scheduler.schedule_label() and schedule_description().
        function scheduleLabel(config) {
            if (config.cadence === 'hours') return Number(config.every_hours) === 1 ? 'Every hour' : `Every ${config.every_hours} hours`;
            const [hour, minute] = String(config.time || '03:00').split(':').map(Number);
            const clock = `${hour % 12 || 12}:${String(minute).padStart(2, '0')} ${hour >= 12 ? 'PM' : 'AM'}`;
            if (config.cadence === 'daily') return `Daily at ${clock}`;
            if (config.cadence === 'weekly') return `${WEEKDAY_PLURALS[Number(config.weekday) || 0]} at ${clock}`;
            return `Monthly on the ${ordinal(Number(config.day_of_month) || 1)} at ${clock}`;
        }
        function scheduleDescription(config) {
            if (config.cadence === 'hours') return `Every ${config.every_hours} ${Number(config.every_hours) === 1 ? 'hour' : 'hours'}`;
            const base = {daily: 'Every day', weekly: 'Every week'}[config.cadence] || 'Every month';
            return config.randomize_time ? `${base} · randomized delay` : base;
        }
        // The next run in the browser's time zone, before any random delay.
        function nextScheduledRun(config) {
            const now = new Date(nowSeconds() * 1000);
            if (config.cadence === 'hours') return new Date(now.getTime() + Number(config.every_hours || 6) * 3600000);
            const [hour, minute] = String(config.time || '03:00').split(':').map(Number);
            const next = new Date(now);
            next.setHours(hour, minute, 0, 0);
            const lastDay = date => new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate();
            const matches = () => config.cadence === 'daily'
                || (config.cadence === 'weekly' && (next.getDay() + 6) % 7 === Number(config.weekday))
                || (config.cadence === 'monthly' && next.getDate() === Math.min(Number(config.day_of_month), lastDay(next)));
            for (let guard = 0; guard < 400 && (next <= now || !matches()); guard++) next.setDate(next.getDate() + 1);
            return next;
        }

        function scheduleStatus() {
            const config = clone(runtime.schedule);
            if (!config.enabled) {
                return {
                    configured: false,
                    enabled: false,
                    relative: 'Not configured',
                    date: 'Set up scheduling in Settings',
                    description: 'Scheduled syncs are off',
                    label: scheduleLabel(config),
                    next_run_at: null,
                    config,
                };
            }
            const next = nextScheduledRun(config);
            const hours = Math.max(0, Math.round((next.getTime() / 1000 - nowSeconds()) / 3600));
            return {
                configured: true,
                enabled: true,
                relative: hours < 1 ? 'in less than an hour' : hours < 48 ? `in ${hours} hour${hours === 1 ? '' : 's'}` : `in ${Math.round(hours / 24)} days`,
                date: `${next.toLocaleDateString('en-US', {weekday: 'short', month: 'short', day: 'numeric'})} at ${next.toLocaleTimeString('en-US', {hour: 'numeric', minute: '2-digit'})}`,
                description: scheduleDescription(config),
                label: scheduleLabel(config),
                next_run_at: next.getTime() / 1000,
                config,
            };
        }

        function findRun(runId) {
            return jobsReplay.findRun(runId);
        }
        // The demo has no server process; this stands in for the start of its log
        // (tweetnook/web/server_log.py writes the same shape).
        function serverLog() {
            const stamp = secondsAgo => new Date((nowSeconds() - secondsAgo) * 1000).toISOString().replace(/\.\d+Z$/, '.000Z');
            return [
                'DEMO REPLAY: a sample server log; the demo runs in your browser, without a server.',
                `${stamp(3600)} uvicorn: Started server process`,
                `${stamp(3600)} uvicorn: Waiting for application startup.`,
                `${stamp(3599)} uvicorn: Application startup complete.`,
                `${stamp(3599)} uvicorn: Uvicorn running on http://0.0.0.0:8000 (Press CTRL+C to quit)`,
            ].join('\n') + '\n';
        }
        // Complete lines after a byte offset, like activity_history.read_run_log_since().
        function logSince(text, offset) {
            const bytes = new TextEncoder().encode(text);
            const start = offset > bytes.length ? 0 : offset;
            let end = bytes.length;
            while (end > start && bytes[end - 1] !== 10) end -= 1;
            return {text: new TextDecoder().decode(bytes.slice(start, end)), offset: end};
        }

        // Config values the page edits, in the dotted-path form the server's POST /api/config takes.
        function applyConfigChanges(changes) {
            const config = runtime.config;
            for (const [path, value] of Object.entries(changes || {})) {
                const [section, ...rest] = path.split('.');
                const key = rest.join('.');
                if (!config.values[section] || !(key in config.values[section])) throw new Error(`Unknown setting ${path}`);
                if (path === 'sync.collections') {
                    const order = ['bookmarks', 'likes', 'tweets'];
                    const picked = value === null ? config.defaults.sync.collections : value;
                    if (!Array.isArray(picked) || !picked.length) throw new Error('Choose at least one collection to sync');
                    config.values.sync.collections = order.filter(item => picked.includes(item));
                } else {
                    config.values[section][key] = value === null ? clone(config.defaults[section][key]) : value;
                }
                const explicit = new Set(config.explicit);
                if (value === null) explicit.delete(path);
                else explicit.add(path);
                config.explicit = [...explicit].sort();
            }
        }

        function accounting() {
            const tagged = fixture.demo_metadata?.tagging;
            const recorded = tagged?.accounting;
            const day = tagged?.completed_at?.slice(0, 10);
            const today = new Date(nowSeconds() * 1000).toISOString().slice(0, 10);
            const thisMonth = Boolean(day && day.slice(0, 7) === today.slice(0, 7));
            const isToday = day === today;
            const requests = recorded?.requests || 0;
            const cost = recorded?.estimated_cost_usd || 0;
            const history = day ? [{date: day, requests, estimated_cost_usd: cost}] : [];
            return {
                scope: 'Liked demo posts only. Batch token estimates include retries; Search charges and account-wide usage are unknown.',
                pricing_note: 'This demo uses Gemini-reported tokens and official Gemini 3.6 Flash Batch rates: $0.375 per million input tokens and $1.875 per million output tokens, including thinking. Search cost is excluded because the provider did not report an authoritative call count. This is an estimate, not an invoice.',
                requests, tweets: recorded?.unique_tagged_tweets || 0, estimated_cost_usd: cost,
                today_requests: isToday ? requests : 0, today_estimated_cost_usd: isToday ? cost : 0,
                month_requests: thisMonth ? requests : 0, month_estimated_cost_usd: thisMonth ? cost : 0,
                lifetime_requests: requests, lifetime_estimated_cost_usd: cost,
                search_queries_this_month: thisMonth ? recorded?.reported_search_queries || 0 : 0,
                search_allowance: 5000, search_call_count_known: false,
                spend_history: history.filter(row => (Date.parse(today) - Date.parse(row.date)) / 86400000 < 365),
                lifetime_spend_history: history,
                models: recorded?.models || {}, tweet_types: recorded?.tweet_types || {},
            };
        }

        // The Highlights payload, following the server's rules: saved posts count once,
        // conversation context is totalled apart, the owner's own posts are left out of
        // accounts, and times are UTC.
        function insightsSnapshot() {
            const saved = state.tweets.filter(tweet => tweet.collections.length);
            const author = tweet => authors.get(String(tweet.author_id)) || {};
            const series = () => ({total: 0, by_year: new Map(), week_hours: Array(168).fill(0), days: new Map()});
            const activity = {all: series()};
            const days = new Map();
            const tweetDays = new Set();
            for (const tweet of saved) {
                const at = new Date(tweet.created_at);
                if (Number.isNaN(at.getTime())) continue;
                const year = at.getUTCFullYear();
                const bucket = at.getUTCDay() * 24 + at.getUTCHours();
                const day = Math.floor(at.getTime() / 86400000);
                for (const name of ['all', ...tweet.collections]) {
                    const target = activity[name] ||= series();
                    target.total += 1;
                    target.by_year.set(year, (target.by_year.get(year) || 0) + 1);
                    target.week_hours[bucket] += 1;
                    target.days.set(day, (target.days.get(day) || 0) + 1);
                }
                days.set(day, (days.get(day) || 0) + 1);
                if (tweet.collections.includes('tweet')) tweetDays.add(day);
            }
            const isoDay = day => new Date(day * 86400000).toISOString().slice(0, 10);
            const busiest = [...days].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0];
            let streak = {days: 0, start: null, end: null};
            for (const day of tweetDays) {
                if (tweetDays.has(day - 1)) continue;
                let end = day;
                while (tweetDays.has(end + 1)) end += 1;
                if (end - day + 1 > streak.days) streak = {days: end - day + 1, start: isoDay(day), end: isoDay(end)};
            }
            const byAuthor = new Map();
            for (const tweet of saved) {
                if (String(tweet.author_id) === String(fixture.owner_user_id)) continue;
                const row = byAuthor.get(tweet.author_id) || {author_id: String(tweet.author_id), username: author(tweet).username || '',
                    display_name: author(tweet).display_name || author(tweet).username || '', count: 0, likes: 0, bookmarks: 0};
                row.count += 1;
                row.likes += tweet.collections.includes('like') ? 1 : 0;
                row.bookmarks += tweet.collections.includes('bookmark') ? 1 : 0;
                byAuthor.set(tweet.author_id, row);
            }
            const authorRows = [...byAuthor.values()];
            const top = (counter) => [...counter].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 10);
            const tally = (values) => {
                const counter = new Map();
                for (const value of values) counter.set(value, (counter.get(value) || 0) + 1);
                return counter;
            };
            const likes = tweet => tweet.engagement?.likes || 0;
            const allMedia = saved.flatMap(tweet => tweet.media || []);
            const wordsIn = pool => pool.reduce((sum, tweet) => sum + (tweet.text?.trim() ? tweet.text.trim().split(' ').length : 0), 0);
            const videoSeconds = media => Math.floor(media.filter(item => item.type === 'video')
                .reduce((sum, item) => sum + (item.duration_millis || 0), 0) / 1000);
            const context = state.tweets.filter(tweet => !tweet.collections.length);
            const contextActivity = series();
            for (const tweet of context) {
                const at = new Date(tweet.created_at);
                if (Number.isNaN(at.getTime())) continue;
                const day = Math.floor(at.getTime() / 86400000);
                contextActivity.total += 1;
                contextActivity.by_year.set(at.getUTCFullYear(), (contextActivity.by_year.get(at.getUTCFullYear()) || 0) + 1);
                contextActivity.week_hours[at.getUTCDay() * 24 + at.getUTCHours()] += 1;
                contextActivity.days.set(day, (contextActivity.days.get(day) || 0) + 1);
            }
            const activityPayload = value => ({total: value.total,
                by_year: [...value.by_year].sort((a, b) => a[0] - b[0]).map(([year, count]) => ({year, count})),
                week_hours: value.week_hours, days: [...value.days].sort((a, b) => a[0] - b[0])});
            const contextMedia = context.flatMap(tweet => tweet.media || []);
            const authorOf = new Map(state.tweets.map(tweet => [String(tweet.tweet_id), tweet.author_id]));
            const repliers = new Map();
            for (const tweet of context) {
                if (!tweet.reply_to_id || String(tweet.author_id) === String(fixture.owner_user_id)) continue;
                // Continuing your own thread isn't replying.
                if ([tweet.reply_to_id, tweet.conversation_id].some(id => id && String(authorOf.get(String(id))) === String(tweet.author_id))) continue;
                const row = repliers.get(tweet.author_id) || {author_id: String(tweet.author_id), username: author(tweet).username || '',
                    display_name: author(tweet).display_name || author(tweet).username || '', count: 0};
                row.count += 1;
                repliers.set(tweet.author_id, row);
            }
            return {
                activity: Object.fromEntries(Object.entries(activity).map(([name, value]) => [name, activityPayload(value)])),
                busiest_day: busiest ? {date: isoDay(busiest[0]), count: busiest[1]} : null,
                longest_streak: streak,
                top_authors: authorRows.sort((a, b) => b.count - a.count || a.username.toLowerCase().localeCompare(b.username.toLowerCase())).slice(0, 10),
                authors: {total: authorRows.length, one_time: authorRows.filter(row => row.count === 1).length,
                    regulars: authorRows.filter(row => row.count >= 10).length},
                post_mix: {total: saved.length, replies: saved.filter(tweet => tweet.reply_to_id).length,
                    quotes: saved.filter(tweet => tweet.quoted_tweet_id).length, reposts: 0,
                    verified: saved.filter(tweet => author(tweet).verified).length,
                    with_media: saved.filter(tweet => tweet.media?.length).length, with_links: saved.filter(tweet => tweet.urls?.length).length},
                likes_on_x: saved.reduce((sum, tweet) => sum + likes(tweet), 0),
                hashtags: top(tally(saved.flatMap(tweet => [...new Set((tweet.hashtags || []).map(tag => tag.toLowerCase()))])))
                    .map(([tag, count]) => ({tag, count})),
                mentions: top(tally(saved.flatMap(tweet => [...new Set((tweet.mentions || []).map(name => name.toLowerCase()))])))
                    .map(([username, count]) => ({username, count})),
                media_types: Object.fromEntries(tally(allMedia.map(media => media.type || 'photo'))),
                video_seconds: videoSeconds(allMedia),
                words: wordsIn(saved),
                saved_twice: saved.filter(tweet => tweet.collections.includes('like') && tweet.collections.includes('bookmark')).length,
                viral: saved.filter(tweet => likes(tweet) >= 100000).length,
                // The demo records no availability checks.
                gone: {saved: 0, context: 0, resurrected: 0, reasons: []},
                context: {posts: context.length, words: wordsIn(context),
                    media_types: Object.fromEntries(tally(contextMedia.map(media => media.type || 'photo'))),
                    video_seconds: videoSeconds(contextMedia),
                    activity: activityPayload(contextActivity),
                    reply_authors: [...repliers.values()]
                        .sort((a, b) => b.count - a.count || a.username.toLowerCase().localeCompare(b.username.toLowerCase())).slice(0, 10)},
            };
        }

        // The demo's /status: its replayed jobs, with the schedule and archive as data.
        function serverStatus() {
            const synced = currentTweets().map(tweet => fixtureDate(tweet.synced_at)).filter(value => value !== null);
            const schedule = scheduleStatus();
            const iso = seconds => new Date(seconds * 1000).toISOString().replace(/\.\d{3}Z$/, 'Z');
            return {
                archive: {state: 'ready', last_synced_at: synced.length ? iso(Math.max(...synced)) : null, pending_enrichment: 0},
                ...jobsReplay.status(),
                schedule: {enabled: schedule.enabled, next_run_at: schedule.next_run_at ? iso(schedule.next_run_at) : null},
            };
        }

        function statsSnapshot() {
            const tweets = currentTweets();
            const metadata = fixture.demo_metadata || {};
            const dateLabel = values => {
                const dates = values.map(fixtureDate).filter(value => value !== null);
                return dates.length ? new Date(Math.min(...dates) * 1000).toLocaleDateString('en-US', {
                    month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC',
                }) : '-';
            };
            const latestLabel = values => dateLabel(values.filter(value => fixtureDate(value) !== null)
                .sort((a, b) => fixtureDate(b) - fixtureDate(a)).slice(0, 1));
            const uniqueAuthors = new Set(tweets.map(tweet => tweet.author.id));
            const allMedia = tweets.flatMap(tweet => [...tweet.media, ...(tweet.article?.media || [])]);
            const eligible = state.tweets.filter(tweet => tweet.collections.includes('like'));
            const tagged = eligible.filter(tweet => tweet.tags?.length);
            const counts = new Map();
            for (const tweet of eligible) for (const tag of new Set(tweet.tags || [])) {
                counts.set(tag, (counts.get(tag) || 0) + 1);
            }
            const tags = [...counts].map(([tag, count]) => ({tag, count}))
                .sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag));
            const instances = eligible.reduce((total, tweet) => total + (tweet.tags || []).length, 0);
            const collectionRows = Object.entries({bookmark: 'Bookmarks', like: 'Likes', tweet: 'Authored Tweets'})
                .map(([collection, label]) => {
                    const matches = tweets.filter(tweet => tweet._demo.collections.includes(collection));
                    return {
                        collection: label, count: matches.length,
                        oldest: dateLabel(matches.map(tweet => tweet.created_at)),
                        newest: latestLabel(matches.map(tweet => tweet.created_at)),
                        last_synced: latestLabel(matches.map(tweet => tweet.synced_at)),
                        backfill_status: 'Demo selection',
                    };
                });
            const assetBytes = metadata.asset_bytes || {};
            const groups = {core_media: new Set(), context_media: new Set(), supplementary_media: new Set(), avatars: new Set()};
            const savedOrQuoted = new Set(tweets.filter(tweet => tweet.collections.length).map(tweet => tweet.tweet_id));
            for (const tweet of state.tweets) if (tweet.quoted_tweet_id) savedOrQuoted.add(tweet.quoted_tweet_id);
            for (const tweet of tweets) {
                const target = savedOrQuoted.has(tweet.tweet_id) ? groups.core_media : groups.context_media;
                for (const media of [...tweet.media, ...(tweet.article?.media || [])]) {
                    if (media.url) target.add(media.url);
                    for (const field of ['thumbnail_url', 'poster_url']) if (media[field]) groups.supplementary_media.add(media[field]);
                }
                const avatar = authors.get(String(tweet.author.id))?.avatar_url;
                if (avatar) groups.avatars.add(avatar);
            }
            // Shared assets count once, under their first applicable category.
            const counted = new Set();
            const definitions = [
                ['core_media', 'Saved & Quoted Media', 'Attachments and article images on saved or quoted posts.'],
                ['context_media', 'Conversation Media', 'Attachments and article images on other conversation posts.'],
                ['supplementary_media', 'Video Posters & Thumbnails', 'Supporting images for GIFs and videos.'],
                ['avatars', 'Author Avatars', 'Profile images used by the curated archive.'],
            ];
            const segments = definitions.map(([id, name, description]) => {
                const paths = [...groups[id]].filter(path => !counted.has(path));
                for (const path of paths) counted.add(path);
                return {id, name, description, group: 'media', bytes: paths.reduce((sum, path) => sum + (assetBytes[path] || 0), 0),
                    count: paths.length, unit: 'files', formatted_count: `${paths.length} files`};
            });
            const dataBytes = metadata.fixture_bytes ?? new TextEncoder().encode(JSON.stringify(fixture)).length;
            segments.push({id: 'core_db', name: 'Demo Data (JSON)', group: 'database',
                description: 'The published fixture, including posts, profiles, tags and article text.',
                bytes: dataBytes, count: tweets.length, unit: 'records', formatted_count: `${tweets.length} archive records`});
            const totalBytes = segments.reduce((sum, segment) => sum + segment.bytes, 0);
            const sizeLabel = bytes => bytes >= 1048576 ? `${(bytes / 1048576).toFixed(1)} MiB`
                : bytes >= 1024 ? `${(bytes / 1024).toFixed(1)} KiB` : `${bytes} B`;
            const formatSegment = segment => ({...segment, formatted_size: sizeLabel(segment.bytes),
                percent: totalBytes ? Number((segment.bytes / totalBytes * 100).toFixed(2)) : 0});
            const mediaBytes = totalBytes - dataBytes;
            return {
                generated_at: new Date().toISOString(), age_seconds: 0, stale: false, refreshing: false, refresh_failed: false,
                summary: {
                    owner_user_id: fixture.owner_user_id, unique_posts: tweets.length, archive_tweets: tweets.length,
                    media_rows: allMedia.length, articles: tweets.filter(tweet => tweet.article).length,
                    urls: new Set(tweets.flatMap(tweet => tweet.urls.map(url => url.expanded_url || url.url || url.short_url)).filter(Boolean)).size,
                    profiles: uniqueAuthors.size, oldest_post: dateLabel(tweets.map(tweet => tweet.created_at)),
                    newest_post: latestLabel(tweets.map(tweet => tweet.created_at)), latest_sync: latestLabel(tweets.map(tweet => tweet.synced_at)),
                    missing_archive_tweets: 0, missing_archive_pct: 0,
                    context_posts: tweets.filter(tweet => !tweet.collections.length).length,
                },
                collections: collectionRows,
                health: {
                    threads_expanded: (metadata.expanded_thread_ids || []).filter(id => sourceTweets.has(String(id))).length,
                    enrichment: {details_description: 'Captured posts and demo examples', available: tweets.length, done: tweets.length, incomplete: 0, pending: 0, transient: 0,
                        resurrected: 0, terminal: 0, unavailable: {total: 0, percent_of_archive: 0, retryable: 0, due: 0,
                            delayed: 0, permanent: 0, reasons: []}},
                },
                storage: {
                    total_bytes: totalBytes, formatted_total: sizeLabel(totalBytes),
                    media_sizes_measured: Boolean(metadata.asset_bytes), segments: segments.map(formatSegment),
                    simplified_segments: [
                        formatSegment({id: 'media', name: 'Media Files & Avatars', bytes: mediaBytes, count: counted.size,
                            formatted_count: `${counted.size} files`, description: 'Referenced publication media and avatars.'}),
                        formatSegment({id: 'database', name: 'Demo Data (JSON)', bytes: dataBytes, count: tweets.length,
                            formatted_count: `${tweets.length} archive records`, description: 'Published JSON fixture.'}),
                    ],
                },
                tags: {
                    scope: 'Liked demo posts', eligible_tweets: eligible.length, tagged_tweets: tagged.length,
                    untagged_eligible: eligible.length - tagged.length, unique_tags: tags.length, total_tag_instances: instances,
                    coverage_pct: eligible.length ? Number((tagged.length / eligible.length * 100).toFixed(1)) : 0,
                    avg_tags_per_tweet: tagged.length ? Number((instances / tagged.length).toFixed(1)) : 0,
                    top_tags: tags.slice(0, 20), generation: metadata.tagging || null,
                },
                insights: insightsSnapshot(),
            };
        }

        async function handle(input, init = {}) {
            const requestUrl = input instanceof Request ? input.url : String(input);
            const url = new URL(requestUrl, global.document?.baseURI || global.location?.href || 'http://localhost/');
            const method = String(init.method || (input instanceof Request ? input.method : 'GET')).toUpperCase();
            const path = url.pathname.replace(/\/+$/, '') || '/';
            const bodyText = init.body instanceof String ? String(init.body) : init.body;
            let body = {};
            if (typeof bodyText === 'string' && bodyText) {
                try { body = JSON.parse(bodyText); } catch (_) { body = {}; }
            }

            if ((path.endsWith('/api/v1/tweets') || path.endsWith('/api/v1/tweets/count')) && method === 'GET') {
                try {
                    return jsonResponse(search(currentTweets(), url.searchParams, path.endsWith('/count')));
                } catch (error) {
                    if (error.status) return errorResponse(error.message, error.status);
                    throw error;
                }
            }

            const quotesMatch = path.match(/\/api\/v1\/tweets\/(\d+)\/quotes$/);
            if (quotesMatch && method === 'GET') {
                const quoting = state.tweets.filter(tweet => String(tweet.quoted_tweet_id) === quotesMatch[1]);
                const {page, next_cursor} = cursorPage(quoting, url.searchParams, 20, 100);
                const total = url.searchParams.get('cursor') ? null : quoting.length;
                return jsonResponse({tweets: page.map(tweet => hydrate(tweet)), next_cursor, total});
            }

            const rawMatch = path.match(/\/api\/tweets\/(\d+)\/raw$/);
            if (rawMatch && method === 'GET') {
                const source = findSource(rawMatch[1]);
                if (!source) return errorResponse('Tweet not found', 404);
                return jsonResponse({tweet_id: rawMatch[1], raw_json: hydrate(source, 0)._demo.raw});
            }

            const detailMatch = path.match(/\/api\/v1\/tweets\/(\d+)\/thread$/);
            if (detailMatch && method === 'GET') {
                const source = findSource(detailMatch[1]);
                if (!source) return errorResponse('Tweet not found', 404);
                const parents = [];
                const seen = new Set();
                let parentId = source.reply_to_id;
                while (parentId && !seen.has(parentId)) {
                    seen.add(parentId);
                    const parent = findSource(parentId);
                    if (!parent) break;
                    parents.unshift(hydrate(parent));
                    parentId = parent.reply_to_id;
                }
                const mainAuthorId = String(source.author_id);
                const replies = state.tweets
                    .filter(tweet => String(tweet.reply_to_id || '') === detailMatch[1])
                    .map(childSource => {
                        const descendants = state.tweets
                            .filter(reply => (
                                String(reply.reply_to_id || '') === String(childSource.tweet_id)
                                && String(reply.author_id) === mainAuthorId
                            ))
                            .map(reply => ({tweet: hydrate(reply), depth: 2, parent_tweet_id: String(childSource.tweet_id)}));
                        return {tweet: hydrate(childSource), descendants};
                    })
                    .sort((left, right) => (
                        Number(Boolean(right.descendants.length)) - Number(Boolean(left.descendants.length))
                        || Number(right.tweet._demo.engagement.likes || 0) - Number(left.tweet._demo.engagement.likes || 0)
                    ));
                return jsonResponse({
                    main: hydrate(source),
                    saved_quote_count: state.tweets.filter(item => item.quoted_tweet_id === source.tweet_id).length,
                    parents,
                    replies,
                    parents_truncated: false,
                    reply_tree_truncated: false,
                });
            }

            if (path.endsWith('/api/v1/authors') && method === 'GET') {
                const query = (url.searchParams.get('q') || '').replace(/^@/, '').toLowerCase();
                const username = (url.searchParams.get('username') || '').replace(/^@/, '').toLowerCase();
                const limit = Math.min(50, Math.max(1, Number(url.searchParams.get('limit')) || 10));
                const rows = (query || username ? state.authors : [])
                    .filter(author => author.username.toLowerCase().includes(query) || author.display_name.toLowerCase().includes(query))
                    .filter(author => !username || author.username.toLowerCase() === username)
                    .slice(0, limit)
                    .map(author => ({id: author.id, username: author.username, display_name: author.display_name}));
                return jsonResponse({authors: rows});
            }

            const authorMatch = path.match(/\/api\/v1\/authors\/([^/]+)$/);
            if (authorMatch && method === 'GET') {
                const author = authors.get(decodeURIComponent(authorMatch[1]));
                if (!author) return errorResponse('No archived post is by this author.', 404);
                return jsonResponse({
                    id: author.id,
                    username: author.username,
                    display_name: author.display_name,
                    snapshots_truncated: false,
                    snapshots: author.profile_snapshots?.length ? clone(author.profile_snapshots) : [{
                        display_name: author.display_name,
                        username: author.username,
                        description: author.description || '',
                        followers_count: author.followers_count || 0,
                        following_count: author.following_count || 0,
                        fetched_at: state.generated_at,
                    }],
                });
            }

            if (path.endsWith('/api/v1/tags') && method === 'GET') {
                const {page, next_cursor} = cursorPage(tagCounts(url.searchParams.get('q') || ''), url.searchParams, 50, 1000);
                return jsonResponse({tags: page, next_cursor});
            }

            const globalTagMatch = path.match(/\/api\/tags\/(.+)$/);
            if (globalTagMatch && method === 'DELETE') {
                const tag = decodeURIComponent(globalTagMatch[1]).toLowerCase();
                for (const tweet of state.tweets) tweet.tags = (tweet.tags || []).filter(item => item.toLowerCase() !== tag);
                return new Response(null, {status: 204});
            }

            const tagMatch = path.match(/\/api\/v1\/tweets\/(\d+)\/tags$/);
            if (tagMatch && ['PUT', 'DELETE'].includes(method)) {
                const tweet = findSource(tagMatch[1]);
                if (!tweet) return errorResponse('Tweet not found', 404);
                if (method === 'DELETE') {
                    tweet.tags = [];
                    tweet.description = '';
                } else {
                    tweet.tags = Array.isArray(body.tags) ? body.tags.map(tag => String(tag).trim()).filter(Boolean) : [];
                    tweet.description = String(body.description || '').trim();
                }
                if (method === 'DELETE') return new Response(null, {status: 204});
                return jsonResponse({
                    tags: tweet.tags.length || tweet.description
                        ? {tags: clone(tweet.tags), description: tweet.description} : null,
                });
            }

            const hiddenMatch = path.match(/\/api\/v1\/tweets\/(\d+)\/hidden$/);
            if (hiddenMatch && ['PUT', 'DELETE'].includes(method)) {
                const tweet = findSource(hiddenMatch[1]);
                if (!tweet) return errorResponse('Tweet not found', 404);
                tweet.hidden = method === 'PUT';
                return jsonResponse({hidden: tweet.hidden});
            }

            if (path.endsWith('/api/tags/merge') && method === 'POST') {
                const primary = String(body.primary_tag || '').trim();
                const merged = new Set((body.merge_tags || []).map(tag => String(tag).toLowerCase()));
                for (const tweet of state.tweets) {
                    if (!(tweet.tags || []).some(tag => merged.has(tag.toLowerCase()))) continue;
                    tweet.tags = (tweet.tags || []).filter(tag => !merged.has(tag.toLowerCase()));
                    if (!tweet.tags.some(tag => tag.toLowerCase() === primary.toLowerCase())) tweet.tags.push(primary);
                }
                const kept = tagCounts().find(item => item.tag.toLowerCase() === primary.toLowerCase());
                return jsonResponse(kept || {tag: primary, count: 0});
            }

            if (path.endsWith('/api/stats')) return jsonResponse(statsSnapshot());
            if (path.endsWith('/api/stats/status')) {
                const snapshot = statsSnapshot();
                return jsonResponse({generated_at: snapshot.generated_at, age_seconds: 0, stale: false, refreshing: false, refresh_failed: false});
            }
            if (path.endsWith('/api/stats/refresh') && method === 'POST') return jsonResponse(statsSnapshot());

            if (path.endsWith('/api/jobs') && method === 'GET') return jsonResponse(jobsReplay.jobs());
            const jobMatch = path.match(/\/api\/jobs\/([^/]+)\/(run|queue)$/);
            if (jobMatch && jobMatch[2] === 'run' && method === 'POST') {
                return replayResponse(jobsReplay.start(jobMatch[1], body.options ?? {}), 202);
            }
            if (jobMatch && jobMatch[2] === 'queue' && method === 'DELETE') {
                const result = jobsReplay.unqueue(jobMatch[1], url.searchParams.get('run_id'));
                return result.error ? replayResponse(result) : new Response(null, {status: 204});
            }
            if (path.endsWith('/api/v1/status') && method === 'GET') return jsonResponse(serverStatus());
            const stopMatch = path.match(/\/api\/activity\/runs\/([^/]+)\/stop$/);
            if (stopMatch && method === 'POST') return replayResponse(jobsReplay.stop(decodeURIComponent(stopMatch[1])), 202);
            if (path.endsWith('/api/activity/schedule') && method === 'GET') return jsonResponse(scheduleStatus());
            if (path.endsWith('/api/activity/schedule') && method === 'PUT') {
                runtime.schedule = {...runtime.schedule, ...body};
                return jsonResponse(scheduleStatus());
            }

            if (path.endsWith('/api/v1/runs') && method === 'GET') {
                const job = url.searchParams.get('job');
                const runs = jobsReplay.runs().filter(run => !job || run.job === job);
                const {page, next_cursor} = cursorPage(runs, url.searchParams, 50, 200);
                return jsonResponse({runs: page, next_cursor});
            }
            if (path.endsWith('/api/activity/server-log') && method === 'GET') return textResponse(serverLog());
            const runMatch = path.match(/\/api\/v1\/runs\/([^/]+)$/)
                || path.match(/\/api\/activity\/runs\/([^/]+)(\/log)$/);
            if (runMatch && method === 'GET') {
                const found = findRun(decodeURIComponent(runMatch[1]));
                if (!found || (runMatch[2] && found.log == null)) return errorResponse('Run not found.', 404);
                if (!runMatch[2]) return jsonResponse(clone(found.run));
                const offset = url.searchParams.get('offset');
                if (offset === null) return textResponse(found.log);
                const since = logSince(found.log, Math.max(0, Number(offset) || 0));
                return textResponse(since.text, {'X-Log-Offset': String(since.offset)});
            }

            if (path.endsWith('/api/config/schema') && method === 'GET' && runtime.config) return jsonResponse(clone(runtime.config.schema));
            if (path.endsWith('/api/config/defaults') && method === 'GET' && runtime.config) return jsonResponse(clone(runtime.config.defaults));
            if (path.endsWith('/api/config') && ['GET', 'POST'].includes(method) && runtime.config) {
                if (method === 'POST') {
                    try {
                        applyConfigChanges(body.changes);
                    } catch (error) {
                        return errorResponse(error.message, 400);
                    }
                }
                return jsonResponse({values: clone(runtime.config.values), explicit: clone(runtime.config.explicit)});
            }

            // The demo has no server: About shows the release the page was built from and the
            // sample archive's first sync as its archiving date.
            if (path.endsWith('/api/about') && method === 'GET') {
                const synced = currentTweets().map(tweet => tweet.synced_at).filter(Boolean).sort();
                return jsonResponse({
                    version: String(window.TWEETNOOK_DEMO_VERSION || 'demo'),
                    archiving_since: synced[0] || null,
                });
            }
            // Every notices route answers with the inbox. The demo has no event stream, so the
            // version stays put.
            const inbox = () => jsonResponse({notices: clone(runtime.notices), version: 0});
            if (path.endsWith('/api/notices') && method === 'GET') return inbox();
            if (path.endsWith('/api/notices/dismiss-all') && method === 'POST') {
                runtime.notices.forEach(item => { item.dismissed = true; });
                return inbox();
            }
            if (path.endsWith('/api/notices/dismissed') && method === 'DELETE') {
                runtime.notices = runtime.notices.filter(item => !item.dismissed);
                return inbox();
            }
            const dismissMatch = path.match(/\/api\/notices\/([^/]+)\/dismiss$/);
            if (dismissMatch && method === 'POST') {
                const notice = runtime.notices.find(item => item.id === decodeURIComponent(dismissMatch[1]));
                if (notice) notice.dismissed = true;
                return inbox();
            }

            if (path.endsWith('/api/automated-tagging') && method === 'GET') {
                return jsonResponse({installed: true, values: clone(runtime.automatedTagging), accounting: accounting()});
            }
            if (path.endsWith('/api/automated-tagging') && method === 'PUT') {
                runtime.automatedTagging = {...runtime.automatedTagging, ...(body.values || {})};
                return jsonResponse({installed: true, values: clone(runtime.automatedTagging), accounting: accounting()});
            }
            if (path.endsWith('/api/automated-tagging/models') && method === 'POST') {
                return jsonResponse({models: [{id: 'gemini-demo', display_name: 'Gemini Demo', description: 'Deterministic browser-only model'}]});
            }
            if (path.endsWith('/api/automated-tagging/tweets') && method === 'GET') {
                const query = (url.searchParams.get('q') || '').trim();
                const tweets = currentTweets()
                    .filter(tweet => !query || tweet.tweet_id === query || searchableText(tweet).includes(query.toLowerCase()))
                    .slice(0, 8)
                    .map(tweet => ({tweet_id: tweet.tweet_id, author_display_name: tweet.author.display_name, author_username: tweet.author.username, text: tweet.text, has_media: Boolean(tweet.media.length)}));
                return jsonResponse({tweets});
            }
            if (path.endsWith('/api/automated-tagging/test') && method === 'POST') {
                const tweet = hydrate(findSource(String(body.tweet_id || '')));
                if (!tweet) return errorResponse('Tweet not found', 404);
                const mediaType = tweet.media[0]?.type || 'text_only';
                return jsonResponse({
                    success: true,
                    result: {
                        tweet_id: tweet.tweet_id,
                        model: 'gemini-demo',
                        content_type: mediaType,
                        description: 'A synthetic result describing local archive tooling.',
                        tags: ['demo', 'archive', mediaType === 'text_only' ? 'tooling' : mediaType],
                    },
                    output: 'Browser-only demo result. No external model was called.',
                    accounting: accounting(),
                    notice: 'Settings and generated tags were not saved outside this browser session.',
                });
            }

            return errorResponse(`The static demo does not implement ${method} ${path}`, 404);
        }

        return {
            handle,
            parseQuery,
            matchesQuery: (tweet, query) => matchesQuery(tweet, parseQuery(query)),
            hydrate: tweetId => hydrate(findSource(tweetId)),
            avatarUrl: userId => authors.get(String(userId))?.avatar_url || '',
            snapshot: () => clone(state),
        };
    }

    const api = {
        createStore,
        parseQuery,
        store: null,
        ready: Promise.resolve(null),
        avatarUrl(userId) {
            return api.store?.avatarUrl(userId) || '';
        },
        async handle(input, init) {
            await api.ready;
            return api.store.handle(input, init);
        },
        installFromData(data) {
            api.store = createStore(data);
            api.ready = Promise.resolve(api.store);
            return api.store;
        },
    };

    global.TweetNookDemo = api;
    if (global.TWEETNOOK_DEMO === true) {
        if (!nativeFetch) throw new Error('TweetNook demo requires the Fetch API');
        const base = global.document?.baseURI || global.location.href;
        const load = (fileUrl, label) => nativeFetch(new URL(fileUrl, base)).then(response => {
            if (!response.ok) throw new Error(`Could not load demo ${label} (${response.status})`);
            return response.json();
        });
        api.ready = Promise.all([
            load(global.TWEETNOOK_DEMO_DATA_URL || 'demo/data.json', 'fixture'),
            load(global.TWEETNOOK_DEMO_CONFIG_URL || 'demo/config.json', 'configuration'),
        ]).then(([data, config]) => {
            api.store = createStore(data, {seedLastActivity: true, config});
            return api.store;
        });
        global.fetch = async function demoFetch(input, init = {}) {
            const url = new URL(input instanceof Request ? input.url : String(input), global.document?.baseURI || global.location.href);
            if (url.pathname.includes('/api/')) return api.handle(input, init);
            return nativeFetch(input, init);
        };
    }
})(window);
