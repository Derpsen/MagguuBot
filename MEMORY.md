# MEMORY.md

Helper memory for MagguuBot. Guards, channels, and commands are in `AGENTS.md`. Dated waves, image digests, and rollback branches are in `docs/MEMORY-ARCHIVE.md` and `docs/AGENTS-ARCHIVE.md`. Read the archives only for a dated decision. Nothing still in force lives only there.

## Facts in force

- MagguuUI addon live **v12.1.10** (tagged 2026-12-03). `FALLBACK_ADDON_VERSION` is 12.1.10. The FAQ card prefers the announced-tag cache. Retail and WoW Forever ship as one package with one shared changelog.
- EllesmereUI TOC minimum stays 9.0.6+. Fixture/gate target is 9.8.2. A data pin of 10.0.7 is not a raised minimum.
- The player line is WoW-Patch 12.1.7. That is the client, not an addon tag. `scripts/check-versions.mjs` fails when a docs line both claims the addon (live, latest, current, aktuell, reference, known) and names another `vX.Y.Z`.
- WIM is removed. Whisper Messenger is the whisper addon. Button text is Apply Magguu profiles / Magguu-Profile übernehmen. Contact is contact@magguu.xyz. Magguu-owned names are only Magguu / MagguuUI.
- **Starter:** EllesmereUI, MagguuUI, BigWigs, LittleWigs, Northern Sky, EXBoss, EXCore.
- **Optional:** BugGrabber, BugSack, HandyNotes, HandyNotes MapNotes, MDT, Raider.IO, Simulationcraft, Talent Tree Tweaks, Whisper Messenger, Waypoint UI, GTFO, Auctionator, Smart Reminders. Premade Groups Filter was removed 2026-11-19.
- Forever starter (4): EllesmereUI, MagguuUI, BigWigs, LittleWigs (Northern Sky left 2026-12-19, MagguuUI `099ab09`). Forever optional (10): Auctionator, Whisper Messenger, Waypoint UI, Talent Tree Tweaks, GTFO, BugSack, BugGrabber, Polestar Guides, OneForAll - Forever, Layer-Swap. HandyNotes is not on Forever (removed 2026-11-30). Forever has no MapNotes import.
- Public Forever QoL names: Smart Tab, class keybinds, Boost, MagguuUI BigWigs bar style. Tools unlock is five EllesmereUI banner clicks, not ten. Retail-only modules stay off Forever.
- Zygor and RXP never appear in public Bot text, FAQ, the website, the changelog, or packs.
- Container uid 99, Cosign keyless, Node 26 live (`engines.node >=26`, LTS Lithium). Maintainerr was removed.
- A MagguuUI git tag still needs Marco's yes.

## Open

- css-what is overridden to 8.1.0 (Marco 2026-12-12, GHSA-2xp8-p559-r942, GHSA-4x64-245j-54h4, GHSA-9j36-46c5-8qff). cheerio stays 1.2.0; css-select stays 5.2.2. No other major. Do not run `npm audit fix --force` (it would downgrade cheerio).
- parse5 8 override under cheerio (Marco 2026-12-22): compared 7.3.0 with 8.1.1 on 30 bluetracker topics and 7 RSS feeds; card output was identical. Only `$.html()` differs (escapes `<` and `>` in attributes), which the bot does not use. Removal condition: AGENTS.md.
- `downloads` as team-only is still Marco's decision. It stays visible to Plex-User. Removing CREATE_INSTANT_INVITE from `@everyone` is not in the default role plan.
- `parseDuration` bugs stay pinned, behaviour unchanged: remindme can return Infinity; none of the three parsers caps the result; remindme treats `5ms` as 5 minutes. A fix updates `tests/parse-duration.test.ts` in the same change. Do not unify the copies until then, or until a fourth copy exists.
- An empty announced-tag cache still uses the shipped FAQ fallback, and the card text stays unchanged. The readers log one warning (`announced-tag cache has no usable version`).
- No live check has been run for members who still hold a dangerous Raider.IO role from before the allowlist. A read-only `/rio-config pruefen` was only proposed.
- Archive dry-run extras (an explicit found/not-found line, skipping obfuscated channels) are not built. Channel deletion still needs Marco's yes. The 2026-11-02 dry-run found nothing left to delete.
- Discord admin smoke without a session is **BLOCK**, never a guessed success.

## Decisions that stay

- Webhook compare is constant-time. GitHub is HMAC. Prowlarr is Bearer or query token and LAN-only. `TRUSTED_PROXIES` is the allowlist. `TRUST_PROXY` is ignored.
- undici 8 stays blocked. `@discordjs/rest` file uploads reject Node's FormData. A 6.x override must not cross to 7. discord.js stays below 15. `@types/node` stays below 27 and is on 26. TypeScript stays the dual install (native 7, TS 6 shim for vue-tsc). h3 2 and js-yaml 5 are not packages in this repo and are not done here. satori is not in this lockfile.
- `hono` 5.0.3 is the security floor for major 5 (GHSA-4g8q-x826-x59j, GHSA-j3r2-rrfw-mq2r). Overrides in force: esbuild 0.28.2, undici 6.29.2 / 7.30.5, source-map-js 1.3.0, fast-copy 4.3.6, ws 8.23.3.
- Push straight to main. Renovate is the only updater (Dependabot version updates are retired). It automerges patch, pin, digest, and non-0.x minor via pull request after green checks. Majors never automerge. Required checks: `typecheck (node 26)`, `quality`, `drift guard`, `Analyze (javascript-typescript)`, `image scan gate`. Actions are SHA-pinned on one line. The image is signed on the immutable tag before floating tags move.
- Score roles grant no powerful permission bits. Fail closed. No Rio background sync and no character-ownership proof. The bot creates no score roles.
- The unseen report never sends Tautulli `refresh=true`. Playback never posts one card per event. Welcome is a counter, not a per-join card. FAQ stats store no user id. The server-health HMAC key stays in memory; a restart may over-count, and that is accepted. The weekly FAQ embed could theoretically match a tiny cohort; counters and the 3-use minimum are the accepted mitigation.
- `DOCS_DRIFT_MODE` is `warn`. Do not set `fail` without Marco.
- `getClient` stays in `src/discord/client-ref.ts`. Discord error helpers stay in `src/discord/discord-errors.ts`. Admin route lines stay in `src/server/admin/index.ts` (`tests/admin-routes.test.ts`).
- One done note to Buddy. This profile does not message Marco directly.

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
