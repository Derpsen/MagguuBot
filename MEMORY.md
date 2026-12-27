# MEMORY.md

Helper memory for MagguuBot. Guards, channels, commands, Retail packs, locks, overrides, and required checks are in `AGENTS.md`. Dated waves, image digests, and rollback branches are in `docs/MEMORY-ARCHIVE.md` and `docs/AGENTS-ARCHIVE.md`. Read the archives only for a dated decision. Nothing still in force lives only there.

## Facts in force

- Forever starter (5): EllesmereUI, MagguuUI, BigWigs, BigWigs Forever, LittleWigs (Northern Sky left 2026-12-19, BigWigs Forever joined 2026-12-25, MagguuUI `f4db0f6`). Forever optional (10): Auctionator, Whisper Messenger, Waypoint UI, Talent Tree Tweaks, GTFO, BugSack, BugGrabber, Polestar Guides, OneForAll - Forever, Layer-Swap. HandyNotes is not on Forever (removed 2026-11-30). Forever has no MapNotes import.
- Public Forever QoL names: Smart Tab, class keybinds, Boost, MagguuUI BigWigs bar style. Retail-only modules stay off Forever.

## Open

- `downloads` as team-only is still Marco's decision. It stays visible to Plex-User. Removing CREATE_INSTANT_INVITE from `@everyone` is not in the default role plan.
- `parseDuration` bugs stay pinned, behaviour unchanged: remindme can return Infinity; none of the three parsers caps the result; remindme treats `5ms` as 5 minutes. A fix updates `tests/parse-duration.test.ts` in the same change. Do not unify the copies until then, or until a fourth copy exists.
- An empty announced-tag cache still uses the shipped FAQ fallback, and the card text stays unchanged. The readers log one warning (`announced-tag cache has no usable version`).
- No live check has been run for members who still hold a dangerous Raider.IO role from before the allowlist. A read-only `/rio-config pruefen` was only proposed.
- Archive dry-run extras (an explicit found/not-found line, skipping obfuscated channels) are not built. Channel deletion still needs Marco's yes. The 2026-11-02 dry-run found nothing left to delete.
- Discord admin smoke without a session is **BLOCK**, never a guessed success.

## Decisions that stay

- `hono` 5.0.3 is the security floor for major 5 (GHSA-4g8q-x826-x59j, GHSA-j3r2-rrfw-mq2r).
- Webhook guard variables are typed per route (`WebhookEnv`, `c: Context<WebhookEnv>` in the GitHub route). A `declare module 'hono'` augmentation of `ContextVariableMap` stops working with `hono/secure-headers` from hono 5.0.4 on, because the built-in middleware types now merge into `hono/dist/context`.
- Score roles grant no powerful permission bits. Fail closed. No Rio background sync and no character-ownership proof. The bot creates no score roles.
- The unseen report never sends Tautulli `refresh=true`. Playback never posts one card per event. Welcome is a counter, not a per-join card. FAQ stats store no user id. The server-health HMAC key stays in memory; a restart may over-count, and that is accepted. The weekly FAQ embed could theoretically match a tiny cohort; counters and the 3-use minimum are the accepted mitigation.
- `DOCS_DRIFT_MODE` is `warn`. Do not set `fail` without Marco.
- One done note to Master. This profile does not message Marco directly.

## Not scheduled

Unify `parseDuration`, coalesce scheduler timers, or re-post the FAQ card on announce only when the trigger in `AGENTS.md` hits. Role-tool and archive-CLI proposals stay in the archive until a real delete or a role change needs them.

## Hard-refactor ROI backlog

Base `628fe50`, 2026-12-21.

- `src/server/webhooks/sonarr.ts` / `radarr.ts` build the dedupe identity inline up to three times per file. Pull it into one local constant when a payload field changes.
- `decidePlexActivityEvent` (`src/utils/plex-activity.ts`) is only used by `tests/maintenance.test.ts`. Remove both with the next Plex activity change.
- `src/discord/interactions/ticket-buttons.ts` (517 lines): move the transcript builders out when the transcript changes, with a test first.

## One card, one path

Edit in place. Repost only on 10008/50005. 10003/50001/50013 pauses 30 min, one warn, no alarm, no repost. `allowedMentions` parses nothing.

- **Plex per user:** playback never posts. New message only for a new user, a gone message, or five real edit failures. Cap 25 (`PLEX_CARD_MAX_USERS`). Logs are an 8-hex tag, never a name. Optional `PLEX_CARD_USER_ALIASES` / `PLEX_CARD_USER_EXCLUDE`. Debounce 4 s, max wait 15 s.
- **Plex cleanup:** once, after cards are in sync; former bot Plex cards only; one delete, never `bulkDelete`; never user/weekly/digest/`/neu`/foreign. `done` is final unless the run hit `PLEX_CARD_CLEANUP_SCAN_LIMIT` and the limit was later raised. Dry-run first.
- **`/neu`:** Tautulli recently-added only. Ephemeral, invoker pages. Posters only via `safePosterUrl` (https tmdb/tvdb/fanart, no query). Fail cache 45 s. No new env, secret, or table.
- **Weekly:** one embed, `weeklyDigest` or `DISCORD_CHANNEL_PLEX_WEEKLY`. `/wochenstatistik` (Manage Server) refreshes and unpauses.
- **Digest:** one weekly embed; empty week posts nothing. Friday 18:00 `TIME_ZONE` (Europe/Berlin). First run 15 min window; later catch-up until Sunday 23:59 local, once. Channel: `DISCORD_CHANNEL_NEW_ADDED`, else `newOnPlex`, else `weeklyDigest`. No new channel key.
- **FAQ week:** anonymous counts, minimum 3, else remember the slot and skip. Monday 10:00. `DISCORD_CHANNEL_FAQ_TOP` else `weeklyDigest`, not `faq`.
- **FAQ stats:** day, id, source, count. No user, channel, message, or text. Count only a successful resolved reply. Keep 90 days. Field `faq` on `/api/status`. No helpfulness ratio. Tiny-cohort guesswork is accepted.
- **`/erinnerung`:** user times, no Blizzard API, max 5. `next_due_at` is truth. DST: first occurrence, or shift past a gap. Send a miss only within 15 min. Re-check View+Send at send time. `#updates` refused. Lost access pauses once, no ping. Mods may list/delete others' reminders (accepted).
- **Welcome:** no per-join public post. One counter. Joins coalesce to 60 s. Buttons stay in the default DM and the pinned roles card. Cleanup CLI is dry-run until `--execute` (not reversible): bot `welcome.png` join/rejoin text, not pinned, not stored, not the counter.
- **Server health:** in-memory weekly HMAC, only the count stored. Restart may over-count (accepted). No ids in DB/logs/git. No boot tick. `DISCORD_CHANNEL_SERVER_HEALTH` else `health`.
- **Raider.IO:** opt-in, no OAuth, no background sync, no ownership proof. Display roles only; unreadable bits are refused. Bot creates no roles. Raw `bot_settings` keys; empty stored value overrides env. No thresholds is not an alarm. Unknown character is HTTP 400. Refused tiers stay stored.
- **Unseen:** read-only Tautulli, never `refresh=true`. Movies and shows. Cached `unseen` field. No user/player/history. Failure keeps the old report.
- **Lifecycle:** one card per stable Seerr issue, GitHub issue/PR, or typed *arr health. Not imports, releases, RSS, or mod logs.
- **Bursts:** deletes always one summary; grabs/imports/new-on-Plex five then one summary; import de-dupe 30 min; SAB complete waits 3 min and drops if Arr already reported it. Plex removals never post.
- **Status:** off without `STATUS_API_TOKEN`. Ignore replay rows. Stale after `STATUS_STALE_HOURS` (24). Admin `build` on `GET /api/admin/stats` is additive, same source, no new route. FAQ version: announced-tag cache, else `FALLBACK_ADDON_VERSION`. `src/embeds/cards.ts` has no hardcoded addon version. Pinned card updates on rollout, not on announce.
- **FAQ bot:** hourly public FAQ cache, always on. Auto-answer only in `FAQ_AUTOANSWER_CHANNEL_IDS` (empty = off), question-like, score ≥0.6, cooldowns, else silence. Autocomplete is offline.
- **Poller:** off without `MAGGUUUI_READ_TOKEN`. Never creates a tag. Empty store seeds latest and posts no history. Dedupe with the release webhook. No drafts/prereleases.
- **Version check** (`scripts/check-versions.mjs`): a line that says live/latest/current/aktuell/reference/known and a `vX.Y.Z` must match the MagguuUI release. Do not put an older tag on such a line.
- **GitHub:** push; completed non-success workflows; release published/released (dedupe repo+tag); PR opened/closed/reopened/ready; issues opened/closed/reopened; ping. `ADDON_REPO_FULL_NAMES` default `Derpsen/MagguuUI`: only those releases go to `addonUpdates`. No auto threads.
- **Watches** in `version-check.yml` only report. They do not bump. The undici 8 lock stays until Marco says otherwise. **Issue route** uses the title only, then one escalation and `needs-triage`.
