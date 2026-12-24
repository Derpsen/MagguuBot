# AGENTS.md

Discord bot for downloads + Plex only: Sonarr, Radarr, Seerr, Tautulli, SABnzbd, Prowlarr. Not Bazarr, Uptime Kuma, Twitch, or host metrics. One Unraid container. Image `ghcr.io/derpsen/magguu-bot` via GitHub Actions. Install: `README.md`.

Dated history (waves, digests, rollback branches) is in `docs/AGENTS-ARCHIVE.md` and `docs/MEMORY-ARCHIVE.md`. Read those only for a dated decision. Nothing still in force lives only there.

## Live ops

- Auto-deploy after a green App-Image publish: Unraid cron `magguu-autoupdate`, every 5 minutes. `magguu-pull` is the manual path. Do not write a live image digest in this file. `/status` and Bearer `GET /api/status` (`STATUS_API_TOKEN`) show the running build.
- Merge reports say **Actions-only** or **App-Image**. Pull only an app image; skip recreate when live already matches. Docs, hooks, `renovate.json`, and tests-only pushes publish no image.
- uid 99 (`PUID=99` / `PGID=100`; `PUID=0` stays root). Cosign keyless, plus SBOM and provenance. MIT, copyright holder Magguu; GitHub owner, GHCR path, and git identity stay Derpsen. `THIRD-PARTY-NOTICES.md` ships with `LICENSE`. No GPL/AGPL in production. Never drop third-party attributions.
- Contact `contact@magguu.xyz`. Magguu copy names only Magguu / MagguuUI. Keep foreign product names. Never set Magguu as author of a foreign addon. FAQ embeds name no foreign authors.
- WIM is removed. Whisper Messenger is the whisper chat. Button: **Apply Magguu profiles** / **Magguu-Profile übernehmen**. Player FAQ never says bake, dump, or recapture. Never re-add WIM, Maintainerr, WindTools, KeystoneLoot, or MagguuKSL.
- After an App-Image wave: Done-Wave Capture. No new specialist bots. No Discord admin session means Admin-Smoke **BLOCK**. Do not invent success.
- VM checkout `~/Projekte/MagguuBot`. Marco's PC is only the WoW AddOns deploy and may be off. Report only to Master, one done note.

## Working rules

- Small diffs. Never publish unrelated dirty work. Never commit `.env` (except `.env.example`), secrets, `data/`, or `dist/`. Never expose port 3000. Never skip shared-secret auth. Never compare the webhook token with `===`.
- Local runs: `tools/run-limited.sh` (nice 19, own session, child sweep; 124/137 = limit). No automated watch mode. `npm run dev` is manual. Afterwards no leftover node, tsx, bwrap, or mut/rv temps. Do not touch `~/bin/kill-stuck-tests.sh`. `npm test` and the pre-push tests use `--test-concurrency=2` (limits: drift 120 s, typecheck 600 s, tests 900 s). A docs-only diff still runs the `typecheck (node 26)` job and skips npm. Trivy always rebuilds the `runtime` image stage (no stale apk cache findings). `image scan gate` runs on every PR and only builds and scans when `Dockerfile`, `.dockerignore`, `package.json` or `package-lock.json` changed. `node tools/override-drift.mjs <ref>` prints override differences and does not merge.
- Straight to `main`. No pull request, no pre-review, no force-push. Identity Derpsen / `184863268+Derpsen@users.noreply.github.com`. Only Renovate pull requests are merged, locally with `gh pr merge --squash --delete-branch`. No cloud agent for dependency updates. A MagguuUI tag needs Marco's yes for that release.
- WowUp or copy changes update `AGENTS.md` and `MEMORY.md` with Website and Magguu-Dashboard the same round. That is not a tag.

## Stack and locks

Node 26 LTS (Lithium, Active LTS since 2026-10-28). `engines.node` `>=26`. TypeScript 7 native `tsc` is `@typescript/native`; `typescript` is the TS 6 shim for vue-tsc until TS 7.1 has an API vue-tsc can use. Vue 3.5, Vite 8, discord.js 14, Hono 5, better-sqlite3 13, Drizzle 0.45, Zod 4, Pino 10. No ESLint/Prettier. node:test. On Windows use the Alpine image.

Overrides, inside parent ranges: esbuild 0.28.2; undici 6.29.2 (discord.js, `@discordjs/rest`, `^6.27`); source-map-js 1.3.0; fast-copy 4.3.6; ws 8.23.3. Renovate blocks undici >=8, undici majors, and a 6.x override crossing to 7 (`matchCurrentVersion` `/^6./`, `allowedVersions` `<7`). undici 8 was rolled back: file uploads reject Node's FormData. Unblock only with stable discord.js 15. Never `npm audit fix --force`. HTML in feed text goes through `htmlToText` (`src/utils/html.ts`, parse5; at most 200,000 elements, iterative at any depth). Do not add cheerio back (domutils <=4.0.2 advisories). Blue Tracker cards use the RSS text only (Marco 2026-12-23): bluetracker.gg answers page requests with 403, so do not load topic pages or work around the block. The repo is public: never commit copies of third-party pages; HTML tests use small own examples (`tests/html.test.ts`). Do not downgrade hono below 5.0.3.

Renovate is the only updater (Dependabot version updates are retired). Age gate 3 days; security PRs bypass it; lockfile maintenance never automerges. Automerge is a green pull request, never a bare branch: patch/pin/digest and non-0.x minor only. Majors never automerge. Locks: discord.js `<15`, `@types/node` `<27` (on 26), undici `<8`. h3 2 and js-yaml 5 are absent here and stay locked (Marco's yes). satori is absent. Node majors are manual. Keep `# renovate: image=node:26-alpine` next to the Dockerfile ARG lines. Shared rule changes also update `docs/templates/renovate/renovate.base.json`.

Actions are one line: full SHA pin plus version comment. CodeQL init and analyze share one commit SHA; merge the sister pin before calling main green. Scorecard upload-sarif SHA matches CodeQL. Rulesets: no force-push or deletion of main; required checks `typecheck (node 26)`, `quality`, `drift guard`, `Analyze (javascript-typescript)`, `image scan gate` (admin bypass); `refs/tags/v*` admins only.

## Flow and commands

Webhook → embed → `postEmbed()` → `webhook_events`. Tautulli playback does not post. Clients return `null` if unconfigured. Unmapped channel = `skipped`. Builders return `EmbedBuilder`. Only `postEmbed()` sends. `truncate()` and colors live in `src/embeds/colors.ts` (accent `#0CD29D`). 25 fields, value 1024, description 4096. Activity rows are append-only except retries. `getChannel` is process-local. Schema is created on boot.

`npm run dev`, `npm run build`, `npm run start`, `npm run typecheck`, `npm test`, `npm run check`, `npm run db:generate`, `npm run db:push`. Verify typecheck, tests, and build. Docker changes: `docker build .`. Hook: `.githooks/pre-push`.

## Hard guards

- **Auth** (`src/server/app.ts`): `X-Magguu-Token`, except GitHub HMAC (`GITHUB_WEBHOOK_SECRET`) and Prowlarr Bearer or query token (LAN-only). `src/server/webhook-guard.ts`: 300 unauthenticated req/min/IP before the body, then 600/min per identity (route + 12-hex of the credential; GitHub after HMAC). A valid secret is not starved. Never log the token. Forwarded IP headers count only when the socket peer is in `TRUSTED_PROXIES`. `TRUST_PROXY` is ignored. In-process limiter. No public port 3000 without mTLS, an edge limit, and an allowlist.
- **Moderation:** no self/bot/owner target; invoker role strictly above the target; bot must be able to act (`src/discord/moderation-guard.ts`). Announce, schedule-announce, purge, purge-user, slowmode check the invoker's channel perms. `ping-role` needs a mentionable role or MentionEveryone. `/warn` always stores the warning; a denied step is skipped with a German reason. Gate is fail-closed and logs only command plus reason (`src/discord/command-gate.ts`, `src/discord/command-dispatch.ts`). New mod commands reuse this and add a row in `tests/mod-permissions.test.ts`. Webhook matrix: `tests/webhook-auth.test.ts`.
- **Retries:** 1m, 5m, 15m, 1h, 6h for Sonarr, Radarr, Seerr, Tautulli, SABnzbd, GitHub, Prowlarr. Replays do not reschedule themselves, post directly (no burst gate, no dedupe, no SAB deferral), and never overwrite a card a newer event already changed. A transient card edit failure is retried as an edit, never posted as a second card (`tests/webhook-retry-delivery.test.ts`). RSS and Blue Tracker retry next poll. One `automatic-*.db` per local day after `AUTOMATIC_BACKUP_HOUR`. Retention never deletes a manual backup.
- **Logs** (`src/utils/scrub.ts`): `{ err }` only. Redact keys, tokens, URL userinfo, bearer values, GitHub PATs, JWTs, Discord bot and webhook tokens. Cap 256 KiB. New regexes need `tests/scrub-perf.test.ts`. Never log a raw URL or config.
- **Commands:** per-guild only (`DISCORD_GUILD_ID`). Re-register when the live set differs. No variation selectors or ZWJ. Ephemeral is `MessageFlags.Ephemeral`. Never global commands. Seerr buttons stay Administrator. SABnzbd uses `scripts/sabnzbd-webhook.sh`.
- **Intents:** Guilds, GuildMembers, GuildMessages, GuildMessageReactions, GuildVoiceStates, MessageContent (privileged ones stay on in the portal). Partials Message, Channel, Reaction. No `GuildPresences`.
- **Health:** `GET /healthz` is open and secret-free. 200 `ok`/`degraded` inside `GATEWAY_GRACE_SECONDS` (300). 503 only for DB failure or a longer outage. No autoheal. Invalidated sessions still exit.
- **CI alarm** (`.github/workflows/ci-alarm.yml`) posts on failed main pushes of ci, docker, quality. Secrets stay out of git and logs.
- **Publish** (`.github/workflows/docker.yml`): immutable tag, Cosign keyless sign (no `--key`) and provenance, then floating tags on that digest, then verify. Editing `docker.yml` publishes.

## One card, one path

Each feed below has exactly one post path. Edit in place; repost only on Discord 10008/50005; 10003/50001/50013 pauses 30 min with one warn and no alarm. The full per-feed rules are in `MEMORY.md` under the same heading, and they are in force.

## Channels

`getChannel` (`src/discord/channel-store.ts`), keys in `src/discord/server-layout.ts`. `src/utils/routing.ts` feeds doctor, self-check, acceptance. `DISCORD_CHANNEL_BLUE_TRACKER` aliases `DISCORD_CHANNEL_BLIZZARD`.

| Event | Key → channel |
|---|---|
| Grab, import, SAB, live queue | `grabs` / `imports` / `downloadLive` → `📡・downloads` |
| Failures, *arr health, GitHub | `failures` / `health` / `github` → `🩺・status` |
| Seerr pending / decided | `approvals` → `⏳・freigaben`; `requests` → `📝・anfragen` |
| New on Plex, weekly | `newOnPlex` / `weeklyDigest` → `✨・neu-auf-plex` |
| Playback | `plexActivity` → `🎬・plex-aktivität` (team-only) |
| Welcome / audit / mod | `welcome` → `👋・willkommen`; `auditLog` / `modLog` → `📋・logs` |
| Addon / FAQ / suggestions | `addonUpdates` → `📰・updates`; `faq` → `❓・hilfe`; `suggestions` → `💡・vorschläge` |
| Tickets / Blue Tracker | `ticketLogs` → `📋・logs`; `blizzard` → `🟦・blizzard-updates` |
| RSS / starboard / movie night | per-feed; `starboard` → `💬・chat`; `movieNight` → `🎬・movie-night` |

Downloads carries only Sonarr/Radarr/SABnzbd plus one pinned live card. XP posts nothing. `/remindme` is a DM. Maintainerr was removed. Doctor posts to modLog only on failure. The public updates channel is never patched.

## Layout and deletion

5 categories, 17 channels, 11 roles. `/setup-server` renames and archives, never deletes. `/cleanup-server` only archives. Startup deletes only JTC rooms and closed tickets. Idempotent. Legacy ping names still resolve.

Deleting archived channels needs `node dist/rollout/discord-rollout.js --delete-archived --apply` and `DELETE_APPROVED=yes`, after a clean dry-run, empty retry queue, fresh backup, green `/doctor`, and Marco's yes. Snapshot first. The 2026-11-02 dry-run was empty (not re-checked). Restart after apply. Two renames per channel per 10 min. Topics come from `STRUCTURE`; counters append ` · `.

Tickets: `@everyone` hidden; opener, Admin, Moderator, bot allowed. Bot role is below Admin/Moderator, so their edits stay manual. Cards: `src/embeds/cards.ts`; evict only the oldest bot pin. Card and acceptance CLIs touch only bot messages. A non-release bot post in updates is an error.

Role CLIs (`dist/rollout/discord-roles-*.js`) are dry-run and REST-only. `--execute` must not touch managed roles, roles at/above the bot, referenced roles, owner/admin/mod rights, or the bot's View/Send/Embed/History. `@everyone` loses only whitelisted dangerous bits. Backup <1 h, checksum, same guild and fingerprint. `plexActivity` is team-only. `downloads` stays visible to Plex-User until Marco says otherwise. Bot has ADMINISTRATOR, so hidden-channel omission is not live. If the role changes, CLIs refuse `--execute` when known channel ids are missing.

## Slash commands (59)

- **Downloads:** `/queue` `/arr-status` `/calendar` `/plex-top` `/plex-now-playing` `/neu` `/search`
- **Moderation:** `/warn` `/timeout` `/kick` `/ban` `/unban` `/purge` `/purge-user` `/slowmode` `/lockdown`
- **Utility:** `/help` `/announce` `/poll` `/profile` `/wrapped` `/movie-night` `/countdown` `/remindme` `/erinnerung` `/rank` `/leaderboard` `/userinfo` `/serverinfo` `/avatar` `/botinfo` `/status` `/tag` `/faq` `/rep` `/suggest` `/afk` `/snipe` `/editsnipe` `/quote` `/giveaway` `/birthday` `/rio-link` `/rio-unlink`
- **Admin:** `/setup-server` `/cleanup-server` `/doctor` `/downloads-live` `/wochenstatistik` `/sticky` `/db-backup` `/db-restore` `/roles-panel` `/autoresponder` `/schedule-announce` `/ticket-panel` `/suggestion-status` `/jtc` `/rio-config`

`/setup-server` is dry-run unless asked. `full:true` re-renders pins and still never deletes.

## MagguuUI facts

Addon live **v12.1.10**. EllesmereUI TOC min **9.0.6+**. The tested EllesmereUI version lives in the MagguuUI repo (EUI_BUNDLE_SOURCE) and is never a raised minimum. Bake stays out of player FAQ. Four folders: MagguuUI, MagguuUI_Data, MagguuUI_EUI, MagguuUI_Media. One package; Forever via `AllowLoadGameType`. No separate Forever folders. Shared changelog is the only mixed product text. "Ready for" is WoW patch 12.1.7, not the addon tag. Tools unlock is five banner clicks, not ten.

Magguu Settings is overlay/QoL only. Load profiles does not re-import, except one missing companion and per-character class layouts. Targeted Spell Bars on; EXBoss MythicCast off. Boiling Point stays. TopBar, Hearth picker, and Magguu FPS stay removed. AuraBuff counts centered. Do not join, leave, or hide Services. Names/colors are DualRow. Do not restore an EXBoss name-split. Retail Setup import buttons (10, when installed): BigWigs, Northern Sky, EXBoss, Smart Reminders, Whisper Messenger, Waypoint UI, HandyNotes, Talent Tree Tweaks, GTFO, BugSack; LittleWigs uses BigWigs (MagguuUI `cb50ff0` README/store drafts). No MagguuKSL, no WindTools, no KeystoneLoot. Do not name Devourer as an include.

- **Starter:** EllesmereUI, MagguuUI, BigWigs, LittleWigs, Northern Sky, EXBoss, EXCore.
- **Optional:** BugGrabber, BugSack, HandyNotes, HandyNotes MapNotes, MDT, Raider.IO, Simulationcraft, Talent Tree Tweaks, Whisper Messenger, Waypoint UI, GTFO, Auctionator, Smart Reminders. Premade Groups Filter was removed 2026-11-19.
- Forever packs (5 starter / 10 optional, BigWigs Forever since 2026-12-25, no Northern Sky since 2026-12-19, no HandyNotes since 2026-11-30) and Forever QoL names are in `MEMORY.md` and are in force. Never name Zygor or RXP in public text: Bot, FAQ, website, changelog, or packs.

Store pastes are MagguuUI `docs/store-descriptions/` (not this repo). Refresh FAQ with `/setup-server` full. Two-tone names keep `SPLIT_NAMES`.

## Code shape

`getClient` is `src/discord/client-ref.ts`, not `src/discord/client.ts`. Only the `/help` cycle with `src/discord/commands/index.ts` is allowed (`tests/import-cycles.test.ts`). REST error helpers: `src/discord/discord-errors.ts` only (`src/discord/pin.ts` keeps its own). Formatters: `src/utils/format.ts`. `src/server/admin/index.ts` keeps `requireAdmin` and the 45 pinned routes (`tests/admin-routes.test.ts`); handlers sit by `src/server/admin/helpers.ts`. Do not unify the three `parseDuration` copies until a bugfix or a fourth copy (`tests/parse-duration.test.ts`). Do not coalesce scheduler timers unless overlap-skip warnings persist. A new tick is one line in `TICKS` (`src/discord/scheduler.ts`). Shutdown waits for running ticks and stays below Docker's 10 s stop timeout (`src/index.ts`).

`bash tools/docs-drift.sh`, `python3 tools/docs-sync.py`. `DOCS_DRIFT_MODE=warn` (not `fail` without Marco). No public health URL. `docs/**` is public to `tools/magguu-drift.py`. `tools/drift-allow.txt` allow-lists only the two archive files. Do not put WIM, WindTools, KeystoneLoot, or an EXBoss name-split in any other public doc. WIM is removed.


See also `.env.example`, `src/config.ts`, `unraid/magguu-bot.xml`, `SECURITY.md`, `renovate.json`.
